// The build in two steps (lib/production.js, PLAN-PRODUCTIE.md 1.5): first the pictures, then the team's yes, then the
// clips; and nothing paid twice. Hypit is replaced by a fake that reads the Run the engine wrote, plays the paid
// provider (one call per picture or clip it would really send, counted here), and writes a Result as Hypit does, so
// the engine's own reader (defaultRunner.outputs) finds what each build gave back. No real Hypit, no network, no money.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-two-step-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '30', ENGINE_PICKUP_POLL_MS: '20', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const clip = path.join(dir, 'clip.mp4');
const still = path.join(dir, 'still.jpg');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=576x1024', '-frames:v', '1', still]);

const production = await import('../lib/production.js');
const src = await import('../lib/hypit-source.js');
const spend = await import('../lib/spend.js');
const layout = await import('../lib/layout.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

// ---------------------------------------------------------------- the fake Hypit and its paid provider
const calls = [];          // every paid request the provider got: { build, name }
const gets = [];           // every export: { build, output }
const failAt = new Set();  // a request that fails, once: the build stops there, with what it made before
const statuses = {};
let seq = 0;
const resultDir = build => path.join(hypitDir, '.hypit', 'results', '2026-10-08', build);
function writeResult(build, names, outcome) {
  fs.mkdirSync(resultDir(build), { recursive: true });
  const outputs = Object.fromEntries(names.map((n, i) => [n, { displayName: n, value: { kind: 'build-file', path: `files/file-${i + 1}` } }]));
  outputs['program.timeline'] = { displayName: 'program', value: { kind: 'value', path: 'values/value-0001.json' } };
  fs.writeFileSync(path.join(resultDir(build), 'result.json'), JSON.stringify({ format: 'hypit.build-result@1', outcome, outputs }));
}
// What Hypit demands for a Run: every paid request for a video's targets; for picture targets, those pictures and the
// pictures they are drawn from. A request taken from an earlier build (build-record + satisfy) is not sent.
function playBuild(runFile, build) {
  const projectDir = path.join(hypitDir, path.dirname(path.dirname(runFile)));
  const reqs = src.requests(fs.readFileSync(path.join(projectDir, 'authors', 'main.svml'), 'utf8'));
  const runText = fs.readFileSync(path.join(hypitDir, runFile), 'utf8');
  const targets = [...runText.matchAll(/<target output="([^"]+)"/g)].map(m => m[1]);
  const kept = Object.fromEntries([...runText.matchAll(/<build-record [^>]*build="([^"]+)" output="([^"]+)"/g)].map(m => [m[2], m[1]]));
  let demanded = reqs;
  if (targets.every(t => /^frame-\d+\.image$/.test(t))) {
    const want = new Set(targets);
    for (const r of [...reqs].reverse()) if (want.has(r.name)) r.deps.forEach(d => want.add(d));
    demanded = reqs.filter(r => want.has(r.name));
  }
  const made = [];
  for (const r of demanded) {
    if (kept[r.name]) continue;
    assert.ok(r.deps.every(d => kept[d] || made.includes(d)), `${r.name} is drawn from what this build has`);
    if (failAt.has(r.name)) {
      failAt.delete(r.name);
      writeResult(build, [...made, ...Object.keys(kept)], 'failed');
      throw new Error(`Hypit build ${build} did not complete: Seedance refused ${r.name}`);
    }
    calls.push({ build, name: r.name });
    made.push(r.name);
  }
  writeResult(build, [...made, ...Object.keys(kept), ...targets.filter(t => !/^(frame|shot)-/.test(t))], 'complete');
}
const runner = {
  available: () => true,
  build: async ({ runFile, onBuild }) => {
    const build = `bld_20261008T12${String(++seq).padStart(4, '0')}000Z_TEST${seq}`;
    onBuild(build);
    if (statuses.hold) { statuses[build] = statuses.hold; delete statuses.hold; writeResult(build, [], 'running'); return new Promise(() => {}); }
    playBuild(runFile, build);
    return build;
  },
  get: async ({ build, output, to }) => { gets.push({ build, output }); fs.copyFileSync(/\.image$/.test(output) ? still : clip, to); return to; },
  status: async build => { const list = statuses[build]; if (!list) throw new Error(`Hypit cannot read build ${build}`); return list.length > 1 ? list.shift() : list[0]; },
  // The engine's own reader of a Result, not a fake.
  outputs: production.defaultRunner.outputs,
};
production.setRunner(runner);
// Faces: the fake detector sees one face in picture 2 only.
layout.setFaceDetector(async file => (/-picture-2-/.test(file) ? [{ x: 0.4, y: 0.6, w: 0.2, h: 0.12 }] : []));

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { layout.setFaceDetector(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body, uid = 1, headers = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const settled = id => () => !['running', 'writing'].includes(production.get(id).status);
const callsFor = build => calls.filter(c => c.build === build).map(c => c.name);
const once = () => { const seen = {}; for (const c of calls) seen[c.name] = (seen[c.name] || 0) + 1; return seen; };

// A shot list from the demo writer, in a production of its own.
const ADAPTATION = { title: '[demo] FeedMe version', hook: '[demo] POV: the group chat says "anything"', beats: '[demo] setup · twist · FeedMe end card', why: '[demo] Fits.', mascot: false };
async function piece() {
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, platform, why, analysis, analysis_status) VALUES (1, ?, 'tiktok', 'w', ?, 'done')`,
    `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, JSON.stringify({ format_name: 'x', adaptations: [ADAPTATION] })).lastInsertRowid);
  const id = production.develop(item, 0, { userId: 1 });
  await production.writeScript(id);
  return id;
}

let id, shots;
test('Generate makes the pictures only, and the piece waits for a yes with nothing more paid, across a restart', async () => {
  id = await piece();
  shots = JSON.parse(production.get(id).script).shots.length;
  assert.ok(shots >= 2, 'the demo shot list has several shots');
  const page0 = (await get(`/productions/${id}`)).text;
  assert.match(page0, /Two steps: the first frames now, <b>\$[\d.]+<\/b>/);
  assert.match(page0, /Make the pictures/);

  assert.match(msg(await post(`/productions/${id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /Started/);
  await until(settled(id));
  const p = production.get(id);
  assert.equal(p.status, 'pictures', p.error || '');
  assert.equal(p.step, 'pictures');
  const first = p.build_id;
  assert.deepEqual(callsFor(first), Array.from({ length: shots }, (_, i) => `frame-${i + 1}.image`), 'one picture per shot, and no clip');
  assert.equal(p.paid_usd, Math.round(shots * production.RATES.image * 100) / 100, 'the pictures are paid');
  assert.equal(p.estimate_usd, production.stepPlan(p).usd.clips, 'what is left to pay: the clips');
  assert.ok(p.estimate_usd > 0);
  const pics = JSON.parse(p.pictures);
  assert.equal(pics.frames.length, shots);
  assert.ok(pics.frames.every(f => fs.existsSync(production.pictureOf(p, f.n)) && f.width === 576 && f.height === 1024), 'every picture is on this machine');
  assert.ok(gets.filter(g => g.build === first).every(g => /^frame-\d+\.image$/.test(g.output)), 'the pictures are exported from the build that made them');
  assert.equal(fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'runs', 'pictures.svrun'), 'utf8').match(/<target /g).length, shots);

  // The page: the pictures, the hints, what was paid and what the clips cost, and the two answers.
  const page = (await get(`/productions/${id}`)).text;
  assert.match(page, /<h2>The pictures<\/h2>/);
  assert.match(page, new RegExp(`src="/productions/${id}/pictures/1"`));
  assert.match(page, /Looks good, make the clips/);
  assert.match(page, /Redo these pictures/);
  assert.match(page, new RegExp(`Paid so far: <b>\\$${p.paid_usd.toFixed(2)}</b>`));
  assert.equal((await get(`/productions/${id}/pictures/1`)).status, 200);
  assert.equal((await get(`/productions/${id}/pictures/99`)).status, 404);
  assert.match(page, /pictures to check/);
  assert.doesNotMatch(page, /<h2>Generate the video<\/h2>/, 'no second payment is offered for the pictures');

  // A restart leaves it waiting: it is in the database, nothing runs and nothing is paid.
  const before = calls.length;
  production.recover();
  assert.equal(production.get(id).status, 'pictures');
  assert.equal(calls.length, before);
  assert.throws(() => production.startGenerate(id, 1), /waiting for a yes/);
});

test('the picture checks: a face in a picture whose shot has no person, and the words over it before any clip', async () => {
  const p = production.get(id);
  const sc = JSON.parse(p.script);
  const hints = production.pictureHints(p, sc, [{ n: 2, faces: [{ x: 0.4, y: 0.6, w: 0.2, h: 0.12 }] }]);
  const person = src.personFlag(sc, sc.shots[1], { mascot: false, index: 1 });
  assert.equal(hints.length, person ? 0 : 1, 'only a shot without a person is warned about its face');
  const noPerson = { ...sc, locked: { ...sc.locked, cast: [] } };
  assert.match(production.pictureHints(p, noPerson, [{ n: 2, faces: [{ x: 0.4, y: 0.6, w: 0.2, h: 0.12 }] }])[0].what, /Picture 2 seems to show a face, but shot 2 has no person/);
  const frames = JSON.parse(p.pictures).frames;
  assert.deepEqual(frames.find(f => f.n === 2).faces, [{ x: 0.4, y: 0.6, w: 0.2, h: 0.12 }], 'the faces found are kept with the picture');
  const layoutHints = await production.layoutCheck(p);
  assert.ok(Array.isArray(layoutHints), 'the layout check reads the pictures before the clips');
});

test('the yes makes the clips only, on the pictures that were seen: each paid request is sent once', async () => {
  assert.equal((await post(`/productions/${id}/clips`, { confirm: '1' }, 2)).status, 403, 'only Dumitru approves the spend');
  assert.match(msg(await post(`/productions/${id}/clips`, {})), /Tick the box/);
  const pictures = production.get(id).build_id;
  const r = await post(`/productions/${id}/clips`, { confirm: '1' }, 1, { accept: 'application/json' });
  const body = await r.json();
  assert.equal(body.ok, true);
  assert.equal(body.status, 'running');
  assert.equal(body.step, 'clips');
  await until(settled(id));
  const p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual(callsFor(p.build_id), Array.from({ length: shots }, (_, i) => `shot-${i + 1}.video`), 'the clips, and no picture again');
  const runText = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'runs', 'final.svrun'), 'utf8');
  for (let n = 1; n <= shots; n++) assert.match(runText, new RegExp(`<build-record id="kept-${n}" build="${pictures}" output="frame-${n}.image"/>`));
  assert.deepEqual(Object.values(once()).filter(x => x > 1), [], 'no paid request was sent twice');
  const clipsUsd = production.paidRequests(p).filter(x => x.kind === 'video').reduce((a, x) => a + x.seconds * production.RATES.second, 0);
  assert.equal(p.cost_usd, Math.round((shots * production.RATES.image + clipsUsd) * 100) / 100, 'the video cost its pictures and its clips');
  assert.deepEqual(JSON.parse(p.outputs).map(o => o.kind), ['video', 'footage', 'sheet']);
  assert.deepEqual(production.attemptsOf(p).map(a => [a.step, a.outcome]), [['pictures', 'done'], ['clips', 'done']]);
  assert.match((await post(`/productions/${id}/clips`, { confirm: '1' }, 1, { accept: 'application/json' })).status.toString(), /400/);
});

test('a failure in either step keeps what came back: the retry pays only for the rest, and the reason stays in the history', async () => {
  const id2 = await piece();
  const sentBefore = calls.length;
  // Step A stops at picture 2: picture 1 came back.
  failAt.add('frame-2.image');
  await production.startGenerate(id2, 1);
  let p = production.get(id2);
  assert.equal(p.status, 'error');
  assert.match(p.error, /refused frame-2\.image/);
  assert.equal(p.paid_usd, production.RATES.image, 'picture 1 came back and is paid');
  assert.equal(p.estimate_usd, Math.round((shots - 1) * production.RATES.image * 100) / 100, 'the rest may have been charged');
  // The retry: picture 1 is taken from the failed build, the others are made.
  await production.startGenerate(id2, 1);
  p = production.get(id2);
  assert.equal(p.status, 'pictures', p.error || '');
  assert.deepEqual(callsFor(p.build_id), Array.from({ length: shots - 1 }, (_, i) => `frame-${i + 2}.image`), 'picture 1 is not paid again');

  // Step B stops at the last clip: the others came back.
  failAt.add(`shot-${shots}.video`);
  await production.approveClips(id2, 1);
  p = production.get(id2);
  assert.equal(p.status, 'error');
  assert.equal(p.step, 'clips');
  // Starting again: the pictures are all kept (nothing paid, they wait for a yes again), then only the last clip is made.
  const beforeRetry = calls.length;
  await production.startGenerate(id2, 1);
  p = production.get(id2);
  assert.equal(p.status, 'pictures', p.error || '');
  assert.equal(calls.length, beforeRetry, 'no picture is paid again, and no build was needed for them');
  await production.approveClips(id2, 1);
  p = production.get(id2);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual(callsFor(p.build_id), [`shot-${shots}.video`], 'only the clip that did not come back');
  const mine = calls.slice(sentBefore);
  assert.equal(mine.length, shots * 2, 'every picture and clip was sent once, with two failures on the way');
  assert.equal(new Set(mine.map(c => c.name)).size, shots * 2);
  const history = production.attemptsOf(p);
  assert.deepEqual(history.map(a => [a.step, a.outcome]), [['pictures', 'failed'], ['pictures', 'done'], ['clips', 'failed'], ['pictures', 'done'], ['clips', 'done']]);
  assert.match(history[0].error, /refused frame-2\.image/, 'the reason of a failure stays after the retry clears the error');
  assert.match((await get(`/productions/${id2}`)).text, /5 builds of this piece/);
});

test('the money: every build counts once this month, what came back as paid and what failed as "may have been charged"', async () => {
  const total = spend.month().total;
  const paid = one(`SELECT SUM(paid_usd) s FROM productions WHERE step IS NOT NULL`).s;
  const kept = one(`SELECT COALESCE(SUM(usd), 0) s FROM spent_builds`).s;
  // The two failed estimates were kept when the piece started again: the pictures still to come and the last clip.
  assert.equal(Math.round((paid + kept) * 100) / 100, total);
  const p2 = one(`SELECT * FROM productions WHERE step IS NOT NULL ORDER BY id DESC LIMIT 1`);
  assert.equal(p2.cost_usd, p2.paid_usd, 'a finished video costs what its builds gave back');
});

test('"Redo these pictures" pays for new pictures, which wait for a yes again; their clips are new too', async () => {
  const id3 = await piece();
  await production.startGenerate(id3, 1);
  const firstPics = JSON.parse(production.get(id3).pictures).frames.map(f => f.file);
  assert.match(msg(await post(`/productions/${id3}/pictures/redo`, {})), /Tick the box/);
  const r = await post(`/productions/${id3}/pictures/redo`, { confirm: '1' });
  assert.match(msg(r), /Making new pictures/);
  // A no to the pictures on the page (lib/taste.js): the page asks "Why? (optional)" after it.
  const why = new URL(r.headers.get('location'), base).searchParams.get('why');
  assert.deepEqual(Object.values(one('SELECT kind, ref_id, verdict, reason FROM taste_reasons WHERE id = ?', Number(why))), ['pictures', id3, 'no', '']);
  await until(settled(id3));
  let p = production.get(id3);
  assert.equal(p.status, 'pictures');
  assert.equal(callsFor(p.build_id).length, shots, 'every picture again');
  assert.ok(firstPics.every(f => !fs.existsSync(path.join(path.dirname(production.pictureOf(p, 1)), f))), 'the old picture files are gone');
  assert.equal(p.paid_usd, Math.round(2 * shots * production.RATES.image * 100) / 100, 'both sets of pictures are counted');
  await production.approveClips(id3, 1);
  p = production.get(id3);
  assert.equal(callsFor(p.build_id).length, shots, 'a clip per new picture');
  assert.ok(callsFor(p.build_id).every(n => /^shot-/.test(n)));
});

test('a shot list written again keeps the pictures whose requests did not change, and the yes refuses pictures that changed', async () => {
  const id4 = await piece();
  await production.startGenerate(id4, 1);
  const p = production.get(id4);
  // The last shot's first instant changes, as if the shot list were written again: its picture is no longer the one seen.
  const sc = JSON.parse(p.script);
  const last = sc.shots[sc.shots.length - 1];
  if (last.opening) last.opening += ' The steam rises slowly.';
  else last.prompt += ' The steam rises slowly.';
  run('UPDATE productions SET script = ? WHERE id = ?', JSON.stringify(sc), id4);
  assert.throws(() => production.approveClips(id4, 1), /shot list changed since these pictures were made/);
  run(`UPDATE productions SET status = 'draft' WHERE id = ?`, id4);
  const plan = production.stepPlan(production.get(id4));
  assert.deepEqual(plan.make.filter(r => r.kind === 'image').map(r => r.name), [`frame-${shots}.image`], 'only the changed picture is made again');
});

test('a video from before the two steps: a done one is left as it was; a failed one gives back what it paid for', async () => {
  const sc = JSON.parse(production.get(id).script);
  const done = Number(run(`INSERT INTO productions (brand_id, kind, status, script, script_status, build_id, estimate_usd, cost_usd, outputs, approved_at)
    VALUES (1, 'generate', 'done', ?, 'done', 'bld_20261005T100000000Z_OLD', 1.5, 1.5, '[]', CURRENT_TIMESTAMP)`, JSON.stringify(sc)).lastInsertRowid);
  const page = (await get(`/productions/${done}`)).text;
  assert.doesNotMatch(page, /The pictures<\/h2>|Looks good, make the clips/);
  assert.equal(production.get(done).step, null);

  // A one-build video that failed at its last clip (as #25 did): its Source and Run are still on disk.
  const legacyBuild = 'bld_20261008T090000000Z_LEGACY';
  const failed = Number(run(`INSERT INTO productions (brand_id, kind, status, script, script_status, mascot, build_id, estimate_usd, error, outputs, approved_at)
    VALUES (1, 'generate', 'error', ?, 'done', 0, ?, 2.0, 'Hypit build did not complete: refused', '[]', CURRENT_TIMESTAMP)`, JSON.stringify(sc), legacyBuild).lastInsertRowid);
  const projectDir = path.join(hypitDir, 'productions', 'engine', `p${failed}`);
  fs.mkdirSync(path.join(projectDir, 'authors'), { recursive: true });
  fs.mkdirSync(path.join(projectDir, 'runs'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'authors', 'main.svml'), src.generatedSource(sc, { mascot: false, assets: '../../../../assets' }).svml);
  fs.writeFileSync(path.join(projectDir, 'runs', 'final.svrun'), src.CLEAN_RUN);
  const made = [...Array.from({ length: shots }, (_, i) => `frame-${i + 1}.image`), ...Array.from({ length: shots - 1 }, (_, i) => `shot-${i + 1}.video`)];
  writeResult(legacyBuild, made, 'failed');
  const charged = spend.month().total;
  const sent = calls.length;
  await production.startGenerate(failed, 1);
  let p = production.get(failed);
  assert.equal(p.status, 'pictures', p.error || '');
  assert.equal(calls.length, sent, 'its pictures are taken, not paid again');
  const m = spend.month();
  assert.equal(Math.round((m.total - m.reserved) * 100) / 100, charged, 'what it may have cost is counted once');
  assert.equal(m.reserved, production.get(failed).estimate_usd, 'and the clip it still needs is held for it until the yes');
  await production.approveClips(failed, 1);
  p = production.get(failed);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual(callsFor(p.build_id), [`shot-${shots}.video`], 'only the clip it never got');
  assert.equal(production.attemptsOf(p)[0].build, legacyBuild, 'the old build and its reason are in the history');
});

test('a step that outlived the app is picked up by itself: pictures go to the page, and nothing is sent again', async () => {
  const id5 = await piece();
  statuses.hold = [{ done: false, outcome: null, phase: 'Generating with nano-banana' }, { done: true, outcome: 'complete' }];
  production.startGenerate(id5, 1);
  await until(() => production.get(id5).build_id);
  const build = production.get(id5).build_id;
  playBuild(path.join('productions', 'engine', `p${id5}`, 'runs', 'pictures.svrun'), build);
  const sent = calls.length;
  assert.equal(production.recover() >= 1, true);
  assert.match(production.get(id5).error || production.get(id5).stage || '', /Hypit may still finish build|picking up|still making/);
  await until(() => production.get(id5).status === 'pictures');
  assert.equal(calls.length, sent, 'picking up sends nothing');
  assert.equal(JSON.parse(production.get(id5).pictures).frames.length, shots);
});

test('the cost stop for the clips: both models offered, none ticked, a pick outside the offer refused, and the pick is the model Hypit gets', async () => {
  const id6 = await piece();
  const page = (await get(`/productions/${id6}`)).text;
  const radios = [...page.matchAll(/<input type="radio" name="model" value="([^"]+)" required\s*>/g)].map(m => m[1]);
  assert.deepEqual(radios, ['seedance-2.0', 'seedance-2.0-mini'], 'the best first, then the cheaper one, and nothing ticked for the person');
  assert.match(page, /<b>Seedance 2\.0<\/b> \(Vetto recommends it\): about \$[\d.]+ for the video, the clips \$[\d.]+ at \$0\.15\/s \(price not confirmed\)/);
  assert.match(page, /<b>Seedance 2\.0 mini<\/b>: about \$[\d.]+ for the video, the clips \$[\d.]+ at \$0\.09\/s, \$[\d.]+ less\./);

  assert.match(msg(await post(`/productions/${id6}/generate`, { confirm: '1' })), /Pick the model for the clips/);
  assert.match(msg(await post(`/productions/${id6}/generate`, { confirm: '1', model: 'kling-v3-omni' })), /Pick one of the models offered: seedance-2\.0, seedance-2\.0-mini/);
  assert.equal(production.get(id6).status, 'draft', 'nothing started');

  assert.match(msg(await post(`/productions/${id6}/generate`, { confirm: '1', model: 'seedance-2.0' })), /Started/);
  await until(settled(id6));
  let p = production.get(id6);
  assert.equal(p.status, 'pictures', p.error || '');
  assert.equal(p.video_model, 'seedance-2.0');
  const seconds = production.clipsOf(p).seconds;
  assert.equal(p.estimate_usd, Math.round(seconds * 0.15 * 100) / 100, 'the clips are priced at the model picked');
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id6}`, 'authors', 'main.svml'), 'utf8');
  assert.equal((svml.match(/<seedance:FrameVideo [^>]*model="standard"/g) || []).length, shots, 'every clip goes to Hypit as Seedance 2.0 (standard)');
  assert.doesNotMatch(svml, /model="mini"/);
  assert.match((await get(`/productions/${id6}`)).text, /s of Seedance 2\.0[^ ]/, 'the pictures card names the model picked');
  assert.equal(one(`SELECT COUNT(*) AS n FROM decision_log WHERE kind = 'production_model' AND subject_id = ?`, String(id6)).n, 0, 'the best one picked: nothing to explain');

  await post(`/productions/${id6}/clips`, { confirm: '1' });
  await until(settled(id6));
  p = production.get(id6);
  assert.equal(p.status, 'done', p.error || '');
  assert.match(fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id6}`, 'authors', 'main.svml'), 'utf8'), /<seedance:FrameVideo [^>]*model="standard"/, 'the clips are made on the pick');

  // the cheaper pick goes into the decision log with what it saved
  const id7 = await piece();
  production.startGenerate(id7, 1, { model: 'seedance-2.0-mini' });
  await until(settled(id7));
  assert.equal(production.get(id7).video_model, 'seedance-2.0-mini');
  const row = one(`SELECT * FROM decision_log WHERE kind = 'production_model' AND subject_id = ?`, String(id7));
  assert.ok(row, 'the cheaper pick is in the decision log');
  assert.match(row.what, /the clips on Seedance 2\.0 mini, [\d.]+ s at 0\.09 USD\/s \(the cheaper choice; the best was Seedance 2\.0 at 0\.15 USD\/s, price not confirmed\)/);
});
