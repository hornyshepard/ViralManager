// Batches and one-click variants (lib/batch.js, lib/static-variants.js, routes/batch.js, the hook axis in claude.js):
// generate the ticked drafts one after another under the monthly cap, adapt several Radar saves two at a time, "Try 5
// hooks" on a finished piece, and "5 headlines" on a finished static. Claude runs in demo mode or answers from a stub;
// Hypit is a fake runner that hands back a clip made with ffmpeg. Nothing here is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-batch-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '3', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const clip = path.join(dir, 'clip.mp4');
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', '-pix_fmt', 'yuv420p', '-shortest', clip);

const production = await import('../lib/production.js');
const batch = await import('../lib/batch.js');
const adapt = await import('../lib/adapt.js');
const claude = await import('../lib/claude.js');
const statics = await import('../lib/statics.js');
const carousel = await import('../lib/carousel.js');
const jobs = await import('../lib/jobs.js');
const { modes, UPLOAD_DIR } = await import('../lib/config.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

// The fake Hypit: each build waits a moment, so two at once would show.
const started = [];
let inFlight = 0;
let mostAtOnce = 0;
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => {
    inFlight++; mostAtOnce = Math.max(mostAtOnce, inFlight);
    started.push(runFile);
    onBuild(`bld_${started.length}`);
    await new Promise(r => setTimeout(r, 40));
    inFlight--;
    return `bld_${started.length}`;
  },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base, sharedStatus;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // Dumitru with the shared password first, then with his own: only the own login approves a spend.
  const shared = await login(1);
  sharedStatus = (await fetch(`${base}/batch/generate`, { method: 'POST', redirect: 'manual', headers: { cookie: shared, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'id=1' })).status;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) cookies[uid] = await login(uid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body, cookie = cookies[1]) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(body).toString() });
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const save = () => Number(run(`INSERT INTO radar_items (url, platform, territory, why, signal) VALUES (?, 'tiktok', 'Group chat chaos', 'the group chat never decides', 'save')`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`).lastInsertRowid);
const ids = list => list.map(id => ['id', String(id)]);
// An older save keeps the adaptations its analysis wrote before 6 Oct 2026; new ones are adapted part by part.
const OLD_ADAPTATIONS = [
  { title: '[demo] FeedMe version', hook: '[demo] POV: the group chat says "anything"', beats: '[demo] setup · twist · FeedMe end card', why: '[demo] Fits.', mascot: false },
  { title: '[demo] BLOB version', hook: '[demo] BLOB stares at an empty fridge', beats: '[demo] fridge · swipe · food arrives', why: '[demo] The mascot carries the deadpan.', mascot: true },
];
const withOldAdaptations = id => run('UPDATE radar_items SET analysis = ? WHERE id = ?',
  JSON.stringify({ ...JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis), adaptations: OLD_ADAPTATIONS }), id);
const DIRECTIONS = [['p_style', 'keep'], ['p_layout', 'keep'], ['p_copy', 'mine'], ['n_copy', 'say the €10 voucher'], ['p_strategy', 'vetto'], ['format', 'video'], ['use', 'ad']];

// Three drafts with their shot lists written: two from one save, one from another, one of them human.
const drafts = [];
test('setup: three drafts are ready to generate', async () => {
  const a = save();
  const b = save();
  await jobs.analyzeRadar(a);
  await jobs.analyzeRadar(b);
  withOldAdaptations(a);
  withOldAdaptations(b);
  for (const [item, n, branding] of [[a, 0, 'human'], [a, 1, null], [b, 0, null]]) {
    const id = production.develop(item, n, { branding });
    await production.writeScript(id);
    drafts.push(id);
  }
  assert.deepEqual(batch.readyDrafts().map(p => p.id), drafts, 'the oldest first');
  for (const id of drafts) assert.equal(batch.notReady(production.get(id)), null);
});

test('the ready list shows each draft with a tick, its estimate, its branding and a link', async () => {
  const page = (await get('/productions')).text;
  assert.match(page, /Ready to generate <span class="count">3<\/span>/);
  for (const id of drafts) {
    assert.match(page, new RegExp(`name="id" value="${id}" data-usd="${batch.costOf(production.get(id))}"`));
    assert.match(page, new RegExp(`href="/productions/${id}"`));
  }
  assert.match(page, /<td>Human, no brand<\/td>/);
  assert.match(page, /Generate the ticked ones/);
  assert.doesNotMatch((await get('/productions', 2)).text, /<button class="primary">Generate the ticked ones/, 'Alina sees the list, Dumitru starts it');
});

test('the batch needs the admin\'s own login', async () => {
  assert.equal((await post('/batch/generate', ids(drafts), cookies[2])).status, 403, 'not for an editor');
  assert.equal(sharedStatus, 403, 'not with the shared password');
});

test('the total comes first: the videos, the sum and this month against the cap; nothing starts', async () => {
  const each = drafts.map(id => batch.costOf(production.get(id)));
  const sum = Math.round(each.reduce((x, y) => x + y, 0) * 100) / 100;
  const r = await post('/batch/generate', ids(drafts));
  assert.equal(r.status, 200);
  const page = await r.text();
  assert.match(page, new RegExp(`3 videos, about \\$${sum.toFixed(2).replace('.', '\\.')}; this month \\$0\\.00 of the \\$3 cap`));
  assert.match(page, /I approve spending about/);
  // In two steps: only the pictures now, the clips after each video's yes (lib/production.js 1.5).
  const steps = drafts.map(id => batch.stepsOf(production.get(id)));
  for (const [k, s] of steps.entries()) assert.equal(Math.round((s.pictures + s.clips) * 100) / 100, each[k]);
  const sumOf = key => `\\$${(Math.round(steps.reduce((a, s) => a + s[key], 0) * 100) / 100).toFixed(2).replace('.', '\\.')}`;
  assert.match(page, new RegExp(`Now only the pictures are made: about ${sumOf('pictures')}\\. Each video then waits for a yes on its pictures, on its own page; its clips \\(about ${sumOf('clips')} in all\\) are paid only after that yes\\.`));
  assert.equal(started.length, 0, 'nothing starts before the approval');
  const t = batch.generateTotal(drafts);
  assert.equal(t.count, 3);
  assert.equal(t.usd, sum);
  assert.ok(t.fit < 3, 'the $3 cap has no room for all three');
  if (t.fit < t.count) assert.match(page, /The cap leaves room for/);
  const noTick = await post('/batch/generate', [...ids(drafts), ['confirm', '1']]);
  assert.match(msg(noTick), /Tick the box to approve the spend/);
});

test('they start one after another, in the order ticked, and the one that would pass the cap waits and says so', async () => {
  const order = [drafts[2], drafts[0], drafts[1]];
  const t = batch.generateTotal(order);
  const r = await post('/batch/generate', [...ids(order), ['confirm', '1'], ['approve', '1']]);
  assert.equal(r.status, 302);
  assert.match(msg(r), /3 videos in the queue/);
  assert.match((await get('/productions')).text, /Generate queue/);
  await batch.idle();
  assert.equal(mostAtOnce, 1, 'never two Hypit builds at once');
  const made = order.slice(0, t.fit);
  assert.deepEqual(started.map(f => Number(/p(\d+)/.exec(f)[1])), made, 'in the order given');
  // Each makes its pictures and waits for a yes before its clips (test/two-step.test.js).
  for (const id of made) assert.equal(production.get(id).status, 'pictures');
  // The queue says so, not "It did not finish"; Home lists each for a yes, and it is Dumitru's next step.
  for (const id of made) assert.deepEqual(['state', 'note'].map(k => batch.jobs().find(j => j.id === id)[k]), ['pictures', 'Its pictures wait for a yes: the clips are paid only after it.']);
  assert.match((await get('/productions')).text, /<span class="pill ok">pictures ready<\/span>/);
  const next = await import('../lib/next.js');
  const f = await next.contentFlow();
  const waiting = f.attention.filter(x => x.yes);
  assert.deepEqual(waiting.map(x => x.href).sort(), made.map(id => `/productions/${id}#pictures`).sort());
  assert.match(waiting[0].label, /^#\d+ .*: its pictures wait for a yes$/);
  assert.match(waiting[0].why, /^Look at them, then make the clips \(about \$\d+\.\d\d\), or redo the pictures\. Nothing more is paid until then\.$/);
  if (!f.ready.length) assert.equal(next.flowNext(f, true).label, `Look at the pictures · ${made.length}`);
  // Alina gives that yes too while the piece stays within her limit (lib/approval.js, $3); with the limit off, Dumitru.
  if (!f.ready.length) assert.match(next.flowNext(f, false).why, /pictures wait for a yes/, 'within her limit');
  process.env.ENGINE_EDITOR_APPROVAL_USD = '0';
  try { assert.doesNotMatch(next.flowNext(await next.contentFlow(), false).why, /pictures wait for a yes/, 'with the limit off, the yes is Dumitru\'s'); }
  finally { delete process.env.ENGINE_EDITOR_APPROVAL_USD; }
  const held = order[t.fit];
  assert.equal(production.get(held).status, 'draft', 'it was not started');
  const job = batch.jobs().find(j => j.id === held);
  assert.equal(job.state, 'held');
  assert.match(job.note, /^Waits: it needs about \$\d+\.\d\d and this month is at \$\d+\.\d\d of the \$3 cap\.$/);
  assert.match(production.get(held).queue_note, /^Waits:/);
  assert.match((await get('/productions')).text, /waits for the cap/);
  assert.ok(production.monthSpent() <= production.MONTHLY_CAP_USD, 'the cap holds');

  // After a restart, what waited is marked and never started by itself.
  batch.recover();
  assert.equal(batch.jobs().length, 0);
  assert.equal(production.get(held).queue_note, batch.RESTARTED);
  assert.equal(production.get(held).status, 'draft');
  assert.match((await get('/productions')).text, /was not started: the app restarted/);
});

test('"Try 5 hooks" on a finished piece: five free variants, only the first beat changes, the branding stays', async () => {
  await production.approveClips(drafts[0], 1);
  const piece = production.get(drafts[0]);
  assert.equal(piece.status, 'done', 'its pictures made in the batch above, then its clips');
  assert.equal(piece.branding, 'human');
  const page = (await get(`/productions/${piece.id}`)).text;
  assert.match(page, /<input type="hidden" name="axis" value="hook"><input type="hidden" name="count" value="5">/);
  assert.match(page, /Try 5 hooks/);
  const r = await post(`/productions/${piece.id}/iterate`, { axis: 'hook', count: '5' }, cookies[2]);
  assert.equal(r.status, 302, 'anyone logged in: one Claude call, renders free');
  await until(() => production.variantsOf(piece.id).length === 5 && production.variantsOf(piece.id).every(v => v.status === 'done'));
  const words = production.wordsOf(piece);
  for (const v of production.variantsOf(piece.id)) {
    assert.equal(v.variant_axis, 'hook');
    assert.equal(v.kind, 'variant');
    assert.equal(v.branding, piece.branding, 'the parent\'s branding level');
    const o = JSON.parse(v.overlay);
    assert.equal(o.beats.length, words.beats.length);
    assert.notEqual(o.beats[0].text, words.beats[0].text, 'a new opening line');
    assert.equal(o.beats[0].start, words.beats[0].start);
    assert.equal(o.beats[0].end, words.beats[0].end);
    assert.deepEqual(o.beats.slice(1).map(b => b.text), words.beats.slice(1).map(b => b.text), 'every other beat word for word');
    assert.equal(o.cta, words.cta);
    assert.equal(o.caption, words.caption);
  }
  assert.equal(new Set(production.variantsOf(piece.id).map(v => JSON.parse(v.overlay).beats[0].text)).size, 5, 'five different hooks');
});

// Claude's answer in real mode, from a stub; every prompt is kept.
async function stubbed(answer, fn) {
  const realFetch = globalThis.fetch;
  const calls = [];
  modes.claude = 'real';
  globalThis.fetch = async (url, opts = {}) => {
    if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
    const c = JSON.parse(opts.body).messages[0].content;
    const prompt = typeof c === 'string' ? c : c.at(-1).text;
    calls.push(prompt);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer(prompt)) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
  };
  try { await fn(); } finally { modes.claude = 'demo'; globalThis.fetch = realFetch; }
  return calls;
}

test('the hook axis changes only beat 1, whatever Claude writes, and keeps the branding level in the prompt', async () => {
  const parent = { title: 'Street race', cta: 'just eat.', caption: 'pov: dinner at full speed. #feedme', beats: [
    { start: 0.2, end: 2.5, text: 'pov: your order just entered a street race', style: 'white' },
    { start: 2.7, end: 5, text: 'the courier takes the last corner', style: 'white' },
    { start: 5.2, end: 8, text: 'swipe. eat.', style: 'pink' }] };
  let out;
  const calls = await stubbed(() => [
    { title: 'q', hook: 'who decides dinner tonight?', variant_note: 'a question', beats: [{ start: 0, end: 9, text: 'new beats are ignored' }], cta: 'new end card', caption: 'new caption' },
    { title: 'long', hook: 'one two three four five six seven eight nine ten eleven', variant_note: 'too long' },
    { title: 'same', hook: 'POV: your order just entered a street race' },
    { title: 'empty', hook: '' },
    { title: 'n', hook: '3 people, 0 answers', variant_note: 'a number' }], async () => {
    out = await claude.writeVariants({ brand: '- Voice: lowercase', axis: 'hook', count: 5, duration: 10, parent, branding: 'human' });
  });
  assert.equal(out.length, 5);
  assert.equal(out[2], null, 'the same hook again is no variant');
  assert.equal(out[3], null, 'nor an empty one');
  for (const v of [out[0], out[1], out[4]]) {
    assert.equal(v.axis, 'hook');
    assert.deepEqual(v.beats.slice(1), parent.beats.slice(1), 'beats 2 and 3 word for word, at their times');
    assert.equal(v.beats[0].start, 0.2);
    assert.equal(v.beats[0].end, 2.5);
    assert.equal(v.cta, parent.cta);
    assert.equal(v.caption, parent.caption);
  }
  assert.equal(out[0].beats[0].text, 'who decides dinner tonight?');
  assert.equal(out[1].beats[0].text.split(' ').length, 8, 'within the first beat\'s own length: its 8 words');
  assert.equal(out[0].variant_note, 'a question');
  assert.match(calls[0], /Only the opening line changes/);
  assert.match(calls[0], /Branding: human, no brand/);
  assert.match(calls[0], /hook \(the new opening line: at most 8 words\)/);
  // A piece with no words on screen gets the line as its first beat.
  const bare = claude.cleanHook({ hook: 'nobody picks' }, { parent: { beats: [], cta: '', caption: 'c' }, duration: 8 });
  assert.deepEqual(bare.beats, [{ start: 0.2, end: 3, text: 'nobody picks', style: 'white' }]);
});

test('Adapt several, part by part, on the Radar list: one set of directions, the total first, two at a time', async () => {
  const reading = JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', drafts.length && production.get(drafts[0]).radar_item_id).analysis).parts;
  const list = Array.from({ length: 5 }, (_, k) => Number(run(`INSERT INTO radar_items (url, platform, why, signal, analysis, analysis_status) VALUES (?, 'tiktok', 'w', 'save', ?, 'done')`,
    `https://www.tiktok.com/@b/video/${Math.floor(Math.random() * 1e12)}`, JSON.stringify({ format_name: 'Relatable pain', adaptations: [], parts: k < 4 ? reading : null })).lastInsertRowid));
  const page = (await get('/radar')).text;
  assert.match(page, /Adapt several, part by part/);
  for (const id of list.slice(0, 4)) assert.match(page, new RegExp(`value="${id}" data-usd="0.07"`));
  assert.match(page, new RegExp(`value="${list[4]}" data-usd="0.12"`), 'a save whose parts are not read yet costs one more call');
  assert.match(page, /name="p_style" value="keep"/);
  assert.doesNotMatch(page, /Adapt in detail/);

  assert.match(msg(await post('/batch/adapt', ids(list), cookies[2])), /Choose a direction for every part first: Style, Layout, Copy, Strategy/);
  assert.match(msg(await post('/batch/adapt', [...ids(list), ['p_style', 'keep'], ['p_layout', 'keep'], ['p_copy', 'mine'], ['p_strategy', 'keep']], cookies[2])), /Write your direction for Copy/);
  const r = await post('/batch/adapt', [...ids(list), ...DIRECTIONS], cookies[2]);
  assert.equal(r.status, 200);
  const confirm = await r.text();
  assert.match(confirm, /5 saves, about \$0\.40 in all/);
  assert.match(confirm, /Style: kept · Layout: kept · Copy: your direction · Strategy: Vetto proposes · A video, an ad/);
  assert.match(confirm, /name="n_copy" value="say the €10 voucher"/, 'the directions go with the confirm');
  assert.equal(one(`SELECT COUNT(*) n FROM adapt_messages WHERE radar_item_id IN (${list.join(',')})`).n, 0, 'nothing starts before the click');

  let now = 0;
  let most = 0;
  const order = [];
  batch.setAdaptRunner(async (id, userId, d) => {
    now++; most = Math.max(most, now); order.push(id);
    const row = one('SELECT chat_status, parts_status FROM radar_items WHERE id = ?', id);
    assert.equal(id === list[4] ? row.parts_status : row.chat_status, 'pending', 'asked, or its parts are being read first');
    assert.equal(d.copy.note, 'say the €10 voucher');
    assert.equal(userId, 2);
    await new Promise(res => setTimeout(res, 30));
    run(`UPDATE radar_items SET chat_status = 'done', parts_status = 'done' WHERE id = ?`, id);
    now--;
  });
  try {
    const go = await post('/batch/adapt', [...ids(list), ...DIRECTIONS, ['confirm', '1']], cookies[2]);
    assert.match(msg(go), /a plan for 5 saves, 2 at a time/);
    await until(() => list.every(id => one('SELECT chat_status FROM radar_items WHERE id = ?', id).chat_status === 'done'));
    assert.equal(most, 2, 'two at a time, never more');
    assert.deepEqual(order, list);
    const said = one('SELECT text, parts FROM adapt_messages WHERE radar_item_id = ? AND role = \'user\'', list[0]);
    assert.match(said.text, /^Adapt it part by part\.\n- Style: keep it exactly as in the original\n- Layout: keep it exactly as in the original\n- Copy: my direction: say the €10 voucher\n- Strategy: Vetto proposes/);
    assert.match(said.text, /Make: a video, as an ad\.$/);
    assert.equal(JSON.parse(said.parts).strategy.choice, 'vetto');
    assert.ok(list.slice(0, 4).every(id => !batch.canAdapt(one('SELECT * FROM radar_items WHERE id = ?', id))), 'asked: they leave the list');
    assert.deepEqual(batch.startAdapt([999999], 2, {}).refused.map(x => x.id), [999999]);
  } finally { batch.setAdaptRunner(null); }
});

test('a save adapted from the list gets its plan in its own chat; one without its parts is read first', async () => {
  const id = save();
  await jobs.analyzeRadar(id);
  const a = JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis);
  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify({ ...a, parts: null }), id);
  assert.ok(batch.canAdapt(one('SELECT * FROM radar_items WHERE id = ?', id)));
  const r = await post('/batch/adapt', [['id', String(id)], ...DIRECTIONS, ['confirm', '1']], cookies[2]);
  assert.equal(r.status, 302);
  await until(() => one('SELECT chat_status FROM radar_items WHERE id = ?', id).chat_status === 'done');
  assert.ok(JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis).parts?.style, 'its parts were read first');
  const answer = one('SELECT plan FROM adapt_messages WHERE radar_item_id = ? AND role = \'assistant\'', id);
  const plan = JSON.parse(answer.plan);
  assert.equal(plan.route, 'generate', 'style and layout kept, but no video file to use: a new picture with its look');
  assert.equal(plan.use, 'ad');
  assert.ok(!batch.canAdapt(one('SELECT * FROM radar_items WHERE id = ?', id)), 'adapted: it leaves the list');
});

test('"5 headlines" on a finished static: five new statics, same picture, layouts and sizes, grouped as its variants', async () => {
  const pic = `stat-pic-test-${Date.now()}.jpg`;
  ff('-f', 'lavfi', '-i', 'color=c=0x806040:s=600x800', '-frames:v', '1', path.join(UPLOAD_DIR, pic));
  const id = await statics.create({ title: 'Group order', headline: 'Dinner for the group, sorted', voucher: 10 });
  const d = statics.designOf(production.get(id));
  Object.assign(d, { layouts: ['headline'], sizes: ['1:1'], pictures: { ...d.pictures, main: { file: pic, w: 600, h: 800, ai: false, from: null } } });
  run(`UPDATE productions SET design = ?, status = 'done', outputs = '[]' WHERE id = ?`, JSON.stringify(d), id);
  assert.match((await get(`/productions/${id}`)).text, /<button>5 headlines<\/button>/);

  const r = await post(`/productions/${id}/headlines`, {}, cookies[2]);
  assert.equal(r.status, 302);
  assert.match(msg(r), /5 new headlines/);
  const kids = all(`SELECT * FROM productions WHERE parent_id = ? ORDER BY id`, id);
  assert.equal(kids.length, 5);
  const heads = new Set();
  for (const k of kids) {
    assert.equal(k.kind, 'static');
    assert.equal(k.variant_axis, 'headline');
    assert.equal(k.radar_item_id, null);
    const kd = statics.designOf(k);
    assert.deepEqual(kd.layouts, d.layouts);
    assert.deepEqual(kd.sizes, d.sizes);
    assert.equal(kd.words.voucher, 10);
    assert.equal(kd.words.sub, d.words.sub);
    assert.notEqual(kd.words.headline, d.words.headline);
    heads.add(kd.words.headline);
    assert.notEqual(kd.pictures.main.file, pic, 'its own link to the picture');
    assert.deepEqual(fs.readFileSync(path.join(UPLOAD_DIR, kd.pictures.main.file)), fs.readFileSync(path.join(UPLOAD_DIR, pic)), 'the same picture');
  }
  assert.equal(heads.size, 5);
  if (carousel.ready()) {
    await until(() => all(`SELECT status FROM productions WHERE parent_id = ?`, id).every(k => k.status === 'done'), 120000);
    for (const k of all(`SELECT * FROM productions WHERE parent_id = ?`, id)) assert.equal(JSON.parse(k.outputs).filter(o => o.kind === 'image').length, 1);
  } else {
    await until(() => all(`SELECT error FROM productions WHERE parent_id = ?`, id).every(k => /Chrome/.test(k.error || '')));
  }
  const page = (await get(`/productions/${id}`)).text;
  assert.match(page, /Headlines <span class="count">5<\/span>/);
  for (const k of kids) assert.match(page, new RegExp(`href="/productions/${k.id}"`));
  assert.match((await get(`/productions/${kids[0].id}`)).text, new RegExp(`A headline variant of <a href="/productions/${id}">`));
  // Deleting a variant takes only its own link: the original keeps its picture.
  production.remove(kids[0].id);
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, pic)));
});
