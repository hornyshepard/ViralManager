// Productions (lib/production.js, routes/productions.js): a Radar save's adaptation becomes a shot list, then a video
// after Dumitru approves the estimate; someone's own video or photo gets the words and the FeedMe design.
// Claude runs in demo mode; Hypit is replaced by a fake runner that hands back a small generated MP4 (ffmpeg).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-prod-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '3', ENGINE_PICKUP_POLL_MS: '20', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

// A 2 s 9:16 clip and a photo, made locally, stand in for what Hypit and a person would supply.
const clip = path.join(dir, 'clip.mp4');
const photo = path.join(dir, 'photo.jpg');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=600x800', '-frames:v', '1', photo]);
const longClip = path.join(dir, 'long.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6', '-pix_fmt', 'yuv420p', '-shortest', longClip]);

const production = await import('../lib/production.js');
const jobs = await import('../lib/jobs.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

const builds = [];
// What Hypit says about a build that outlived the app: each read takes the next answer, the last one repeats.
const statuses = {};
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild, onProgress }) => { builds.push(runFile); onBuild('bld_test_1'); onProgress('3/12 steps · Generating'); return 'bld_test_1'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async build => {
    const list = statuses[build];
    if (!list) throw new Error(`Hypit cannot read build ${build}`);
    return list.length > 1 ? list.shift() : list[0];
  },
});

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // Approving a spend needs Dumitru's own password; Alina keeps the shared one.
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const post = (u, body, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const postFile = (u, file, type, fields = {}, uid = 1) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append('file', new Blob([fs.readFileSync(file)], { type }), path.basename(file));
  return fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid] }, body: fd });
};
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const msg = r => decodeURIComponent(new URL(r.headers.get('location'), base).searchParams.get('err') || new URL(r.headers.get('location'), base).searchParams.get('ok') || '');

const save = (signal = 'save') => Number(run(`INSERT INTO radar_items (brand_id, url, platform, territory, why, signal) VALUES (1, ?, 'tiktok', 'Group chat chaos', 'the group chat never decides', ?)`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, signal).lastInsertRowid);

// The demo analysis's two adaptations from before 6 Oct 2026, when the analysis still wrote them: older saves keep theirs.
const OLD_ADAPTATIONS = [
  { title: '[demo] FeedMe version', hook: '[demo] POV: the group chat says "anything"', beats: '[demo] setup · twist · FeedMe end card', why: '[demo] Fits.', mascot: false },
  { title: '[demo] BLOB version', hook: '[demo] BLOB stares at an empty fridge', beats: '[demo] fridge · swipe · food arrives', why: '[demo] The mascot carries the deadpan.', mascot: true },
];
let itemId;
test('a new save is analysed with its four parts and nothing is adapted by itself; an older save keeps its adaptations', async () => {
  itemId = save();
  await jobs.analyzeRadar(itemId);
  const a = JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', itemId).analysis);
  assert.deepEqual(a.adaptations, [], 'the analysis writes no FeedMe versions');
  assert.ok(a.parts.style.summary && a.parts.layout.frame && a.parts.copy.hook && a.parts.strategy.goal, 'it reads the four parts');
  await new Promise(r => setTimeout(r, 50));
  assert.equal(one('SELECT COUNT(*) n FROM productions WHERE radar_item_id = ?', itemId).n, 0, 'no shot list is written by itself');

  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify({ ...a, adaptations: OLD_ADAPTATIONS }), itemId);
  const pid = production.develop(itemId, 0, { userId: 1 });
  await production.writeScript(pid);
  const p = production.get(pid);
  assert.equal(p.adaptation, 0);
  assert.equal(p.mascot, 0);
  assert.equal(p.status, 'draft');
  const sc = JSON.parse(p.script);
  assert.ok(sc.locked && sc.shots.length);
  assert.ok(!sc.locked.cast.some(c => c.mascot), 'no mascot when it is off');
  assert.equal(p.estimate_usd, production.estimate(sc).usd);

  const study = save('study');
  await jobs.analyzeRadar(study);
  assert.equal(JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', study).analysis).parts, null, 'an account study is read for its format only');
});

test('the Radar page offers every adaptation, with or without BLOB, and the upload', async () => {
  const page = (await get(`/radar/${itemId}`)).text;
  assert.match(page, /FeedMe adaptations/);
  assert.match(page, /<span class="pill">BLOB fits<\/span>/, 'the second demo adaptation suggests BLOB');
  assert.match(page, new RegExp(`action="/radar/${itemId}/adaptations/1/develop"`));
  const form1 = page.split(`action="/radar/${itemId}/adaptations/1/develop"`)[1].split('</form>')[0];
  assert.match(form1, /name="mascot" value="1"  ?>/, 'BLOB is never ticked for you, even when Claude says it fits');
  assert.match(page, /Write the shot list again/, 'the auto-written one can be rewritten');
  assert.match(page, /about \$\d+\.\d\d to generate/);
  assert.match(page, /Adapt your own footage or photo/);

  const r = await post(`/radar/${itemId}/adaptations/1/develop`, { mascot: '1', duration: '8' }, 2);
  assert.equal(r.status, 302, 'Alina can write a shot list');
  const pid = Number(r.headers.get('location').split('/').pop());
  await until(() => production.get(pid).script_status === 'done');
  const p = production.get(pid);
  assert.equal(p.mascot, 1);
  assert.equal(p.duration, 8);
  assert.ok(JSON.parse(p.script).locked.cast.some(c => c.mascot), 'BLOB is in the cast when it is on');
  assert.deepEqual(production.checks(p).blocking, []);
  // only a person's tick puts BLOB in: Claude's "BLOB fits" never does, nor an automatic shot list
  const fits = Number(run(`INSERT INTO radar_items (brand_id, url, platform, why, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'tiktok', 'w', ?, 'done')`,
    JSON.stringify({ format_name: 'x', adaptations: [{ title: 't', hook: 'h', beats: 'b', why: 'w', mascot: true }] })).lastInsertRowid);
  const auto = production.develop(fits, 0, { auto: true });
  assert.equal(production.get(auto).mascot, 0, 'no BLOB without a yes');
  production.remove(auto);
});

test('words are broken into lines at spaces, never inside a word', async () => {
  const src = await import('../lib/hypit-source.js');
  assert.deepEqual(src.wrap("it's just extra garlic sauce"), ["it's just extra", 'garlic sauce']);
  assert.deepEqual(src.wrap("The fridge won't decide.\nYour thumb will."), ["The fridge won't", 'decide.', 'Your thumb will.']);
  assert.deepEqual(src.wrap('SWIPE. DECIDE.'), ['SWIPE. DECIDE.'], 'what fits stays on one line');
  assert.deepEqual(src.wrap('SWIPE. DECIDE. EAT.'), ['SWIPE.', 'DECIDE.', 'EAT.'], 'too long for one line: a line per sentence');
  assert.deepEqual(src.wrap('Stop scrolling. Just eat.', src.ROOM.end), ['Stop scrolling.', 'Just eat.'], 'the tagline breaks after its first sentence');
  assert.deepEqual(src.wrap('an extraordinarilylongwordthatcannotbreak here'), ['an', 'extraordinarilylongwordthatcannotbreak', 'here']);
  const { svml } = src.suppliedSource({ kind: 'photo', src: '../assets/upload.jpg', width: 600, height: 800 },
    { duration: 7, beats: [{ start: 0.2, end: 3, text: 'Fish & <chips> "now"' }], cta: 'Just eat.' }, { assets: '../a' });
  assert.match(svml, /<typo:P>Fish &amp; &lt;chips&gt;(<typo:Break\/>| )&quot;now&quot;<\/typo:P>/, 'text is escaped');
  const t = src.textLayers([{ start: 0, end: 6.5, text: 'a' }, { start: 6, end: 7, text: 'b' }, { start: 1, end: 2, text: 'Just eat.' }], 'Just eat.', 7);
  assert.deepEqual(t.beats.map(b => [b.start, b.end, b.text]), [[0.1, 5.4, 'a']], 'beats stop before the end card; the end card is not repeated');
  assert.deepEqual(t.end, { start: 5.4, end: 7, text: 'Just eat.' });
});

test('the estimate, and what blocks a paid generation', async () => {
  const sc = { shots: [{ start: 0, end: 2.5 }, { start: 2.5, end: 8.2 }] };
  assert.deepEqual(production.estimate(sc), { images: 2, seconds: 10, usd: 1.18 }, '2 images at $0.14, 4 + 6 billed seconds at $0.09');
  const p = one(`SELECT * FROM productions WHERE radar_item_id = ? AND adaptation = 0`, itemId);
  const withBlob = { ...p, script: JSON.stringify({ ...JSON.parse(p.script), locked: { ...JSON.parse(p.script).locked, cast: [{ name: 'BLOB', look: 'x', mascot: true }] } }) };
  assert.match(production.checks(withBlob).blocking.join(), /BLOB appears though the mascot is off/);
  assert.equal(production.progressOf('  · Working · 3/12 steps complete · 1 Generating with bytedance/seedance-2.0-mini (one call) · 1m 47s'),
    '3/12 steps · Generating with bytedance/seedance-2.0-mini (one call)');
  assert.equal(production.progressOf('✓ Build complete'), null);
});

test('realism checks show with the copy checks on the production page, as warnings that do not block', async () => {
  const p = one(`SELECT * FROM productions WHERE radar_item_id = ? AND adaptation = 0`, itemId);
  const sc = JSON.parse(p.script);
  assert.deepEqual(production.checks(p).warnings, [], 'the demo shot list is clean');
  const busy = { ...sc, shots: sc.shots.map((s, i) => (i ? s : { ...s, camera: 'medium shot', prompt: 'Sam opens the fridge, then grabs a fry and grins' })) };
  const id = Number(run(`INSERT INTO productions (brand_id, kind, status, script_status, mascot, duration, script, outputs) VALUES (1, 'generate', 'draft', 'done', 0, ?, ?, '[]')`,
    sc.duration, JSON.stringify(busy)).lastInsertRowid);
  const { blocking, warnings } = production.checks(production.get(id));
  assert.deepEqual(blocking, []);
  assert.deepEqual(warnings, ['shot 1: the camera "medium shot" names no move (handheld, static, push-in, pull-back, pan, follow, tilt)',
    'shot 1: 3 actions in 4s (at most 2 under 6 s)', 'shot 1: "then" chains actions; one action per shot']);
  const page = (await get(`/productions/${id}`)).text;
  assert.match(page, /3 copy and realism checks/);
  assert.match(page, /<li>shot 1: &quot;then&quot; chains actions; one action per shot<\/li>/);
  assert.match(page, /<dt>Light<\/dt><dd>\[demo\] one warm desk lamp from camera-left<\/dd>/);
  assert.match(page, /<dt>Props<\/dt><dd>a coral mug, a phone charger cable, a folded tea towel<\/dd>/);
  assert.match(page, /Opens on: \[demo\] Sam already sits at the desk/);
  assert.match(page, /Ends: \[demo\] Sam still at the desk/);
  assert.match(page, /<b>Clip \(Seedance\)<\/b>/);
  run('DELETE FROM productions WHERE id = ?', id);
});

test('only Dumitru generates, after ticking the estimate, within the monthly cap; the video comes back to download', async () => {
  const p = one(`SELECT * FROM productions WHERE radar_item_id = ? AND adaptation = 1`, itemId);
  assert.equal((await post(`/productions/${p.id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' }, 2)).status, 403);
  assert.match(msg(await post(`/productions/${p.id}/generate`, {})), /Tick the box/);
  const page = (await get(`/productions/${p.id}`)).text;
  assert.match(page, /I approve spending about \$/);

  // The cap: $3 this month, with $2.50 already spent.
  run(`INSERT INTO productions (brand_id, kind, status, cost_usd, approved_at, outputs) VALUES (1, 'generate', 'done', 2.5, CURRENT_TIMESTAMP, '[]')`);
  assert.match(msg(await post(`/productions/${p.id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /This month's cap is \$3/);
  run(`DELETE FROM productions WHERE cost_usd = 2.5`);

  builds.length = 0;
  const r = await post(`/productions/${p.id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' });
  assert.match(msg(r), /Started/);
  // Two steps (test/two-step.test.js): the pictures first, then the clips after a yes.
  await until(() => production.get(p.id).status === 'pictures');
  assert.equal(builds[0], path.join('productions', 'engine', `p${p.id}`, 'runs', 'pictures.svrun'));
  assert.match(msg(await post(`/productions/${p.id}/clips`, { confirm: '1' })), /Making the clips/);
  await until(() => production.get(p.id).status === 'done');
  const done = production.get(p.id);
  assert.equal(done.build_id, 'bld_test_1');
  assert.equal(done.cost_usd, production.estimate(JSON.parse(done.script)).usd, 'the pictures and the clips, each paid once');
  assert.equal(builds[1], path.join('productions', 'engine', `p${p.id}`, 'runs', 'final.svrun'));
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${p.id}`, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /<asset:Image id="blob-sheet" src="\.\.\/\.\.\/\.\.\/\.\.\/assets\/blob-sheet\.png"\/>/);
  assert.match(svml, /<seedance:FrameVideo id="shot-1" model="mini"/);
  assert.match(svml, /<nano:Reference image=\{blob-sheet\}\/>/);
  // The prompts in the Source are the ones the pages show (one builder), and the attachments are numbered as attached.
  const src = await import('../lib/hypit-source.js');
  const sc = JSON.parse(done.script);
  const unesc = t => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const value = id => unesc(svml.match(new RegExp(`<text:Value id="${id}">([\\s\\S]*?)</text:Value>`))[1]);
  sc.shots.forEach((s, i) => {
    assert.equal(value(`shot-${i + 1}-prompt`), src.shotPrompt(sc, s));
    assert.equal(value(`frame-${i + 1}-prompt`), src.framePrompt(sc, s, { mascot: true, index: i }));
  });
  assert.equal(sc.shots[0].uses.includes('BLOB'), false, 'the demo opens on Sam alone');
  assert.match(svml, /<nano:ProImage id="frame-1" [^>]*\/>/, 'so shot 1 attaches nothing');
  assert.match(value('frame-2-prompt'), /^Attached image 1 is BLOB's reference sheet/m);
  assert.match(value('frame-2-prompt'), /^Attached image 2 is the first frame of shot 1, the shot just before this one\./m);
  assert.doesNotMatch(svml, /second attached image/);
  assert.match(svml, /generate-audio="true"/, 'the clips bring their own sound');
  assert.doesNotMatch(svml, /Silent/);
  assert.match(svml, /<space:Canvas id="vertical" width="1080" height="1920"\/>/);

  const out = JSON.parse(done.outputs);
  assert.deepEqual(out.map(o => o.kind), ['video', 'footage', 'sheet'], 'the video, its footage without text and its contact sheet');
  const checked = JSON.parse(done.qa).videos[out[0].file];
  assert.equal(checked.checks.find(c => c.name === 'Size').note, '360×640: below 1080×1920, so text looks soft', 'the fake clip is small');
  assert.equal(checked.checks.find(c => c.name === 'Sound').note, 'no sound track', 'a generated video is expected to have sound');
  const dl = await get(`/productions/${p.id}/file/0?download=1`, 2);
  assert.equal(dl.status, 200, 'anyone logged in can download');
  assert.match(dl.headers.get('content-disposition'), new RegExp(`attachment; filename="FeedMe-${p.id}-.+\\.mp4"`));
  assert.equal((await get(`/productions/${p.id}/file/5`)).status, 404);
  assert.match((await get('/productions')).text, new RegExp(`#${p.id} `));
  assert.match(msg(await post(`/productions/${p.id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /already made/);
});

test('your own photo gets the words and the design: a video and a static, with no charge', async () => {
  builds.length = 0;
  const r = await postFile('/productions/upload', photo, 'image/jpeg', { radar_item_id: String(itemId), adaptation: '0' }, 2);
  assert.equal(r.status, 302, 'Alina can adapt her own photo');
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => ['done', 'error'].includes(production.get(id).status));
  const p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  assert.equal(p.cost_usd, 0);
  assert.equal(p.duration, production.PHOTO_SECONDS);
  const overlay = JSON.parse(p.overlay);
  assert.ok(overlay.beats.length && overlay.cta);
  assert.ok(overlay.beats.every(b => b.end <= p.duration - 1.6), 'the words stop before the end card');
  assert.deepEqual(JSON.parse(p.outputs).map(o => o.kind), ['video', 'image', 'sheet']);
  assert.equal(JSON.parse(p.qa).videos[JSON.parse(p.outputs)[0].file].checks.find(c => c.name === 'Sound').status, 'info', 'a photo has no sound of its own');
  assert.ok(fs.statSync(production.fileOf(p, JSON.parse(p.outputs)[1].file)).size > 0, 'the static was taken from the video');
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /<asset:Image id="upload" src="\.\.\/assets\/upload\.jpg"\/>/);
  assert.match(svml, /<space:Extent id="upload-extent" width="600" height="800"\/>/);
  assert.ok(fs.existsSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'assets', 'upload.jpg')));
  assert.match((await get(`/radar/${itemId}`)).text, /Your footage, adapted/);
});

test('your own video keeps its sound and at most 15 s; a clip too short is refused', async () => {
  const r = await postFile('/productions/upload', longClip, 'video/mp4');
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => ['done', 'error'].includes(production.get(id).status));
  const p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  assert.equal(p.duration, 6);
  assert.equal(JSON.parse(p.upload_meta).audio, true);
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /source-audio="content"/);
  assert.match(svml, /<film:Track source=\{shots\.audio\}\/>/);

  const short = path.join(dir, 'short.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', short]);
  assert.match(msg(await postFile('/productions/upload', short, 'video/mp4')), /shorter than 3 seconds/);
});

test('a restart picks up a paid build by itself; what had no build is marked; delete removes the files', async () => {
  const working = { done: false, outcome: null, phase: 'Generating with bytedance/seedance-2.0-mini' };
  statuses.bld_x = [working, working, { done: true, outcome: 'complete' }];
  const id = Number(run(`INSERT INTO productions (brand_id, kind, status, build_id, outputs, estimate_usd) VALUES (1, 'generate', 'running', 'bld_x', '[]', 1.18)`).lastInsertRowid);
  const early = Number(run(`INSERT INTO productions (brand_id, kind, status, stage, outputs) VALUES (1, 'generate', 'running', 'starting', '[]')`).lastInsertRowid);
  const builtBefore = builds.length;
  assert.equal(production.recover(), 2);
  assert.equal(production.get(early).status, 'error');
  assert.equal(production.get(early).error, 'Interrupted by a restart.');
  await until(() => production.get(id).stage?.startsWith('Hypit is still making it'));
  await until(() => production.get(id).status === 'done');
  const p = production.get(id);
  assert.equal(JSON.parse(p.outputs)[0].kind, 'video');
  assert.ok(fs.existsSync(production.fileOf(p, JSON.parse(p.outputs)[0].file)));
  assert.equal(p.cost_usd, 1.18, 'the estimate that was approved, not a second charge');
  assert.equal(builds.length, builtBefore, 'no new build was started');

  const photo = one(`SELECT * FROM productions WHERE kind = 'upload' AND upload_kind = 'photo'`);
  const files = JSON.parse(photo.outputs).map(o => production.fileOf(photo, o.file));
  assert.equal((await post(`/productions/${photo.id}/delete`, {}, 2)).status, 403);
  await post(`/productions/${photo.id}/delete`, {});
  assert.equal(production.get(photo.id), undefined);
  assert.ok(files.every(f => !fs.existsSync(f)));
});

test('an interrupted build waits behind "Pick up the video", which costs nothing; a failed build offers Generate again', async () => {
  const shotList = one(`SELECT script FROM productions WHERE kind = 'generate' AND script_status = 'done' AND script IS NOT NULL LIMIT 1`).script;
  const insert = build => Number(run(`INSERT INTO productions (brand_id, kind, status, script, script_status, build_id, estimate_usd, error, outputs)
    VALUES (1, 'generate', 'error', ?, 'done', ?, 0.9, ?, '[]')`, shotList, build, `Interrupted by a restart. Hypit may still finish build ${build}.`).lastInsertRowid);

  statuses.bld_y = [{ done: true, outcome: 'complete' }];
  const id = insert('bld_y');
  let page = await get(`/productions/${id}`);
  assert.match(page.text, /Pick up the video/);
  assert.doesNotMatch(page.text, /Generate the video/, 'no second payment is offered while the first may still finish');
  const r = await post(`/productions/${id}/pick-up`, {}, 2);
  assert.match(msg(r), /Picking it up/);
  await until(() => production.get(id).status === 'done');
  assert.match(msg(await post(`/productions/${id}/pick-up`, {})), /no build to pick up/);
  page = await get(`/productions/${id}`);
  assert.doesNotMatch(page.text, /Pick up the video/);

  statuses.bld_z = [{ done: true, outcome: 'failed' }];
  const failed = insert('bld_z');
  await post(`/productions/${failed}/pick-up`, {});
  await until(() => production.get(failed).status === 'error' && !production.canPickUp(production.get(failed)));
  assert.match(production.get(failed).error, /ended failed\. Generating it again pays again/);
  page = await get(`/productions/${failed}`);
  assert.match(page.text, /Generate the video/);
  assert.doesNotMatch(page.text, /Pick up the video/);

  const unknown = insert('bld_unknown');
  await post(`/productions/${unknown}/pick-up`, {});
  await until(() => production.get(unknown).status === 'error' && !production.canPickUp(production.get(unknown)));
  assert.match(production.get(unknown).error, /cannot read build bld_unknown/);
});
