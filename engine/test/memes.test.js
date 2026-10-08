// The daily meme batch (lib/memes.js, routes/memes.js): its own $ budget, the cost said before, the pictures first, Use /
// Skip, the clips only after a yes, nothing paid twice, and the memes in the Meme account's queue. Hypit is replaced by
// the fake of test/two-step.test.js: it reads the Run the engine wrote and plays the paid provider, one call per picture
// or clip it would really send, counted here. The writer (the Claude call) is a fake that records its cost in the
// generation log, as a real call does. No real Hypit, no network, no money.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-memes-'));
const hypitDir = path.join(dir, 'hypit');
fs.mkdirSync(hypitDir, { recursive: true });
fs.writeFileSync(path.join(hypitDir, 'hypit.runtime.json'), 'x');
// A small meme budget, so its edge is reached in a few batches; the general cap is smaller still and stays untouched.
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '1', ENGINE_MEME_MONTHLY_USD: '5', ENGINE_PICKUP_POLL_MS: '20',
  CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const clip = path.join(dir, 'clip.mp4');
const still = path.join(dir, 'still.jpg');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=576x1024', '-frames:v', '1', still]);

const production = await import('../lib/production.js');
const src = await import('../lib/hypit-source.js');
const spend = await import('../lib/spend.js');
const layout = await import('../lib/layout.js');
const memes = await import('../lib/memes.js');
const social = await import('../lib/social-accounts.js');
const posted = await import('../lib/posted.js');
const trace = await import('../lib/trace.js');
const auth = await import('../lib/auth.js');
const prompts = await import('../lib/prompts/production.js');
const { memeCard } = await import('../routes/memes.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

// ---------------------------------------------------------------- the fake Hypit and its paid provider
const calls = [];          // every paid request the provider got: { piece, build, name }
const failAt = new Set();  // "<piece>:<output>": that request fails once, refused at the input, so not billed
let seq = 0;
const resultDir = build => path.join(hypitDir, '.hypit', 'results', '2026-10-08', build);
function writeResult(build, names, outcome) {
  fs.mkdirSync(resultDir(build), { recursive: true });
  const outputs = Object.fromEntries(names.map((n, i) => [n, { displayName: n, value: { kind: 'build-file', path: `files/file-${i + 1}` } }]));
  fs.writeFileSync(path.join(resultDir(build), 'result.json'), JSON.stringify({ format: 'hypit.build-result@1', outcome, outputs }));
}
function playBuild(runFile, build) {
  const projectDir = path.join(hypitDir, path.dirname(path.dirname(runFile)));
  const piece = Number(/p(\d+)$/.exec(projectDir)?.[1]);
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
    if (failAt.delete(`${piece}:${r.name}`)) {
      writeResult(build, [...made, ...Object.keys(kept)], 'failed');
      throw new Error(`Hypit build ${build} did not complete: Seedance refused ${r.name}`);
    }
    calls.push({ piece, build, name: r.name });
    made.push(r.name);
  }
  writeResult(build, [...made, ...Object.keys(kept), ...targets.filter(t => !/^(frame|shot)-/.test(t))], 'complete');
}
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => {
    const build = `bld_20261008T13${String(++seq).padStart(4, '0')}000Z_MEME${seq}`;
    onBuild(build);
    playBuild(runFile, build);
    return build;
  },
  get: async ({ output, to }) => { fs.copyFileSync(/\.image$/.test(output) ? still : clip, to); return to; },
  status: async () => { throw new Error('no pick-up in this test'); },
  outputs: production.defaultRunner.outputs,
});
layout.setFaceDetector(async () => []);

// ---------------------------------------------------------------- the fake writer: the demo memes, paid like a real call
// Each call costs what 5,000 tokens in and 2,000 out cost on Sonnet 5 ($0.03), recorded in the generation log.
const written = [];
memes.setWriter(async args => {
  written.push(args);
  trace.record({ task: 'memes', model: 'claude-sonnet-5', usage: { input_tokens: 5000, output_tokens: 2000 } });
  return prompts.writeMemes({ ...args, n: args.n });
});
const WRITE_USD = trace.cost('claude-sonnet-5', { input_tokens: 5000, output_tokens: 2000 });

let server, base, meme, feedme;
const cookies = {};
const login = async (uid, password) => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=${password}` });
  return r.headers.get('set-cookie').split(';')[0];
};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await auth.setPassword(1, 'dumitru-own-password');
  cookies.dumitru = await login(1, 'dumitru-own-password');
  // Alina logs in with the team's shared password first (she has none of her own yet).
  cookies.shared = await login(2, 'test-password-only');
  feedme = social.add({ name: 'FeedMe', ct: 'feedme', daily_target: 1 });
  meme = social.add({ name: 'Meme', ct: 'meme', daily_target: 3 });
});
after(() => { layout.setFaceDetector(null); memes.setWriter(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, who = 'alina') => { const r = await fetch(base + u, { headers: { cookie: cookies[who] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body, who = 'alina') => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 25)); } };
const r2 = x => Math.round(x * 100) / 100;
const callsOf = piece => calls.filter(c => c.piece === piece).map(c => c.name);
const PIC = production.RATES.image;
const CLIP = 8 * production.RATES.second;

test('the shared password never spends: Alina sets her own, then she starts the batch on the Meme account', async () => {
  const page = await get(`/memes?account=${meme}`, 'shared');
  assert.equal(page.status, 200, 'everyone logged in can look');
  assert.match(page.text, /needs your own password, not the shared one/);
  assert.match(page.text, /href="\/account\?next=/);
  const r = await post('/memes/start', { account: meme, n: 3 }, 'shared');
  assert.equal(r.status, 403, 'refused with the shared password');
  assert.equal(written.length, 0, 'nothing written');
  assert.equal(calls.length, 0, 'nothing paid');
  assert.equal(one('SELECT COUNT(*) AS n FROM meme_batches').n, 0);
  // Account → Password, as she would: the shared password as the current one, then her own.
  const set = await post('/account', { current: 'test-password-only', password: 'alina-own-password', again: 'alina-own-password' }, 'shared');
  assert.match(msg(set), /Your password is saved/);
  cookies.alina = await login(2, 'alina-own-password');
  assert.equal((await post('/memes/start', { account: feedme, n: 1 })).status, 302);
  assert.equal(one('SELECT COUNT(*) AS n FROM meme_batches').n, 0, 'not on an account that is not the meme one');
});

let first;
test('the cost is said before; only the pictures are made; then a grid with Use / Skip, and nothing more is paid', async () => {
  const page = (await get(`/memes?account=${meme}`)).text;
  const c = memes.costs(3);
  assert.equal(c.pictures, r2(3 * PIC));
  assert.equal(c.clips, r2(3 * CLIP));
  assert.match(page, new RegExp(`<dt data-meme-now>\\$${c.now.toFixed(2)}</dt><dd data-meme-pics>now · 3 pictures at \\$${PIC.toFixed(2)}</dd>`), 'the pictures, now');
  assert.match(page, new RegExp(`<dt>\\$${CLIP.toFixed(2)}</dt><dd>an 8-second clip, after your yes, only for the memes you keep</dd>`), 'the clips, after the yes');
  assert.match(page, /Meme budget:<\/b> \$0\.00 of \$5 this month/, 'the month on the meme budget, real figures');
  assert.match(page, new RegExp(`Start · 3 memes · \\$${c.now.toFixed(2)} now`));
  assert.doesNotMatch(page, /\$X|\$Y/, 'no placeholder');

  // A button whose cost is no longer the cost: nothing starts.
  assert.match(msg(await post('/memes/start', { account: meme, n: 3, shown: '0.01' })), /The cost changed/);
  assert.equal(written.length, 0);

  assert.match(msg(await post('/memes/start', { account: meme, n: 3, shown: c.now.toFixed(2) })), /Started/);
  first = one('SELECT * FROM meme_batches ORDER BY id DESC LIMIT 1').id;
  await memes.idle();
  const b = memes.latest(meme);
  assert.equal(b.id, first);
  assert.equal(written.length, 1, 'one Claude call wrote the batch');
  assert.equal(written[0].n, 3, 'N is the account\'s posts a day');
  assert.equal(b.pieces.length, 3);
  for (const p of b.pieces) {
    assert.equal(p.status, 'pictures', p.error || '');
    assert.equal(p.account_id, meme, 'made for the Meme account from the start');
    assert.equal(p.branding, 'human', 'no brand colours, TikTok\'s own text');
    assert.equal(production.pieceLook(p), 'tiktok-classic');
    assert.equal(p.end_clip_on, 0, 'no brand end clip');
    assert.deepEqual(callsOf(p.id), ['frame-1.image'], 'one picture each, no clip');
    assert.equal(p.paid_usd, PIC);
    assert.equal(JSON.parse(p.script).locked.cast.length, 0, 'no person in the lock');
  }
  // The money now: the pictures and the writing paid, the three clips held for the yes.
  const m = memes.budget();
  assert.equal(m.reserved, r2(3 * CLIP), 'the clips are held while the pictures wait');
  assert.equal(m.total, r2(3 * PIC + WRITE_USD + 3 * CLIP));
  assert.equal(memes.get(first).write_usd, r2(WRITE_USD), 'what the writing really cost, from the generation log');
  assert.equal(production.monthSpent(), 0, 'nothing on the general cap');

  const grid = (await get(`/memes?account=${meme}`)).text;
  assert.equal(grid.match(/name="c\d+" value="use"/g).length, 3, 'Use on each picture');
  assert.equal(grid.match(/name="c\d+" value="skip"/g).length, 3, 'Skip on each picture');
  assert.match(grid, new RegExp(`Use · \\$${CLIP.toFixed(2)}`));
  assert.match(grid, /class="meme-words"/, 'the words over the picture, in the look');
  assert.doesNotMatch(grid, /Start · \d meme/, 'no new batch while this one waits');
  assert.match(msg(await post('/memes/start', { account: meme, n: 1 })), /still has pictures to choose/);
  assert.equal(written.length, 1);
});

let used, skipped;
test('Skip pays no clip and gives its money back; Use makes the clip after the yes; the meme waits in the Meme queue', async () => {
  const [a, b, c] = memes.piecesOf(memes.get(first));
  used = a.id; skipped = [b.id, c.id];
  const before = calls.length;
  // The yes with a figure that is not the cost: nothing changes.
  assert.match(msg(await post(`/memes/${first}/choose`, { [`c${a.id}`]: 'use', [`c${b.id}`]: 'skip', [`c${c.id}`]: 'skip', shown: '9.99' })), /The clips now cost/);
  assert.equal(production.get(b.id).status, 'pictures');
  assert.match(msg(await post(`/memes/${first}/choose`, { [`c${a.id}`]: 'use', [`c${b.id}`]: 'skip', [`c${c.id}`]: 'skip', shown: CLIP.toFixed(2) })), /Making 1 clip.*2 skipped/);
  await memes.idle();
  assert.deepEqual(calls.slice(before).map(x => [x.piece, x.name]), [[a.id, 'shot-1.video']], 'one clip, for the one marked Use');
  for (const id of skipped) {
    const p = production.get(id);
    assert.equal(p.status, 'skipped');
    assert.equal(p.meme_choice, 'skip');
    assert.deepEqual(callsOf(id), ['frame-1.image'], 'a skipped meme paid its picture only');
  }
  const done = production.get(a.id);
  assert.equal(done.status, 'done', done.error || '');
  assert.equal(done.cost_usd, r2(PIC + CLIP), 'what it cost: its picture and its clip');
  assert.deepEqual(callsOf(a.id), ['frame-1.image', 'shot-1.video'], 'each paid once');
  const m = memes.budget();
  assert.equal(m.reserved, 0, 'nothing held any more: the skipped clips went back to the budget');
  assert.equal(m.total, r2(3 * PIC + CLIP + WRITE_USD), 'the month: three pictures, one clip and the writing');

  const queue = posted.toPost();
  const row = queue.find(x => x.p.id === a.id);
  assert.ok(row, 'the finished meme waits in To post');
  assert.equal(row.account.id, meme, 'on the Meme account');
  assert.equal(row.ai, true, 'AI-made: the AI label is asked for when it is posted');
  assert.ok(!queue.some(x => skipped.includes(x.p.id)), 'a skipped meme is not in the queue');
  assert.equal(production.recipeOf(done), 'meme');
  const page = (await get(`/memes?account=${meme}`)).text;
  assert.match(page, /ready to post/);
  assert.match(page, /1 of 3 made today/);
  assert.match(String(memeCard(meme)), /Today's memes · 1 of 3/);
});

test('the meme budget stops a batch before anything is spent, and says how many fit in what is left', async () => {
  const left = memes.budget().left;
  const fits = memes.fitIn(left);
  assert.ok(fits >= 1 && fits < 6, `${fits} fit in $${left}`);
  const before = { written: written.length, calls: calls.length, batches: one('SELECT COUNT(*) AS n FROM meme_batches').n };
  const r = msg(await post('/memes/start', { account: meme, n: 6 }));
  assert.match(r, /would cost about \$\d+\.\d\d and the meme budget has \$\d+\.\d\d left/);
  assert.match(r, new RegExp(`enough for ${fits} meme`));
  assert.deepEqual({ written: written.length, calls: calls.length, batches: one('SELECT COUNT(*) AS n FROM meme_batches').n }, before, 'no writing, no picture, no batch');
  // The page offers no more than what fits.
  const page = (await get(`/memes?account=${meme}`)).text;
  assert.match(page, new RegExp(`<option value="${fits}"`));
  assert.doesNotMatch(page, new RegExp(`<option value="${fits + 1}"`));

  // The writing estimate is now what the last batch really cost per meme.
  assert.equal(memes.writeEstimate(3), r2(WRITE_USD));
  // What fits starts, and its whole cost (with the clips) fits under the cap.
  const c = memes.costs(fits);
  assert.match(msg(await post('/memes/start', { account: meme, n: fits, shown: c.now.toFixed(2) })), /Started/);
  const id = one('SELECT * FROM meme_batches ORDER BY id DESC LIMIT 1').id;
  await memes.idle();
  assert.ok(memes.budget().total <= spend.CAPS.meme + 1e-9, 'never past the meme budget');
  // Skip them all: the month gives the clips back.
  const pieces = memes.piecesOf(memes.get(id));
  assert.match(msg(await post(`/memes/${id}/choose`, { ...Object.fromEntries(pieces.map(p => [`c${p.id}`, 'skip'])), shown: '0.00' })), /skipped\. No clip is made/);
  assert.ok(pieces.every(p => callsOf(p.id).join() === 'frame-1.image'));
  assert.equal(memes.budget().reserved, 0);
});

test('neither line pays for the other: the general cap ignores the memes, and a general piece cannot spend the meme budget', async () => {
  assert.equal(production.monthSpent(), 0, 'the memes are not on the general cap');
  assert.ok(memes.budget().total > 1, 'though the meme line spent more than the general cap');
  // A general draft over the general cap ($1) is refused, whatever is left on the meme budget.
  const sc = { ...JSON.parse(production.get(used).script) };
  const draft = Number(run(`INSERT INTO productions (kind, title, status, script_status, mascot, duration, script, estimate_usd, branding, outputs)
    VALUES ('generate', 'A general piece', 'draft', 'done', 0, 8, ?, ?, 'human', '[]')`, JSON.stringify({ ...sc, shots: [...sc.shots, { ...sc.shots[0], start: 8, end: 10 }], duration: 10 }), 2).lastInsertRowid);
  assert.throws(() => production.startGenerate(draft, 1), /This month's cap is \$1/);
  // The meme route makes memes only.
  assert.equal((await post(`/memes/piece/${draft}/retry`, {})).status, 302);
  assert.match(msg(await post(`/memes/piece/${draft}/retry`, {})), /nothing to try again/);
  assert.equal(production.get(draft).status, 'draft');
  run('DELETE FROM productions WHERE id = ?', draft);
});

test('a meme tried again pays only for what did not come back: its paid picture is not made again', async () => {
  // A new month's worth of room for this test: the earlier batches move to last month.
  run(`UPDATE productions SET approved_at = datetime('now', 'start of month', '-1 day') WHERE meme_batch_id IS NOT NULL`);
  run(`UPDATE generations SET created_at = datetime('now', 'start of month', '-1 day') WHERE task = 'memes'`);
  assert.match(msg(await post('/memes/start', { account: meme, n: 2 })), /Started/);
  const id = one('SELECT * FROM meme_batches ORDER BY id DESC LIMIT 1').id;
  await memes.idle();
  const [x, y] = memes.piecesOf(memes.get(id));
  failAt.add(`${x.id}:shot-1.video`);
  assert.match(msg(await post(`/memes/${id}/choose`, { [`c${x.id}`]: 'use', [`c${y.id}`]: 'use', shown: r2(2 * CLIP).toFixed(2) })), /Making 2 clips/);
  await memes.idle();
  assert.equal(production.get(y.id).status, 'done');
  const failed = production.get(x.id);
  assert.equal(failed.status, 'error');
  assert.match(failed.error, /Seedance refused shot-1\.video/);
  const page = (await get(`/memes?account=${meme}`)).text;
  assert.match(page, new RegExp(`Try again · \\$${CLIP.toFixed(2)}`), 'the retry says its cost: the clip only, the picture is paid');
  assert.equal(memes.retryCost(failed), r2(CLIP));

  assert.match(msg(await post(`/memes/piece/${x.id}/retry`, { shown: CLIP.toFixed(2) })), /Trying #\d+ again, about \$0\.72/);
  await memes.idle();
  const p = production.get(x.id);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual(callsOf(x.id), ['frame-1.image', 'shot-1.video'], 'the picture once, the clip once: nothing paid twice');
  assert.equal(p.cost_usd, r2(PIC + CLIP));
  // The refused clip stays counted once, at its estimate, as "may have been charged" (lib/spend.js): Cloudflare may bill a
  // request it refused, so the budget is careful. Every picture and clip that came back is counted once.
  const m = memes.budget();
  assert.equal(m.charged, r2(CLIP));
  assert.equal(m.total, r2(2 * PIC + 2 * CLIP + WRITE_USD + CLIP));
});

test('the card for To post and the piece page lead back to the batch', async () => {
  const card = String(memeCard(meme));
  assert.match(card, /Meme budget: \$\d+\.\d\d of \$5 this month/);
  assert.match(card, /href="\/memes\?account=\d+/);
  const piece = (await get(`/productions/${used}`)).text;
  assert.match(piece, /Today&#39;s memes|Today's memes/);
  assert.match(piece, /on the meme budget/);
  const list = (await get('/productions')).text;
  assert.match(list, /The daily meme batch has its own budget, not this cap/);
  assert.match(list, /skipped/);
});
