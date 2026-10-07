// Home and "Next" (lib/next.js, routes/core.js): the content flow from a Radar save to a post, for Dumitru and for
// Alina. What waits at each step, what needs attention, the one next step, and the sprints folded off the main path.
// Claude runs in demo mode; no Hypit build runs. Nothing here is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-next-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_AUTO_DEVELOP: 'off', ENGINE_CREATOR_BASELINE: 'off',
  APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

// lib/next.js first: lib/html.js imports it, so it must load on its own, before the modules it reads.
const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const jobs = await import('../lib/jobs.js');
const production = await import('../lib/production.js');
const batch = await import('../lib/batch.js');
const adapt = await import('../lib/adapt.js');

let server, base;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) cookies[uid] = await login(uid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const home = async uid => (await fetch(`${base}/`, { headers: { cookie: cookies[uid] } })).text();
const heroNext = page => /<div class="hero-next">([\s\S]*?)<\/section>/.exec(page)?.[1] || '';
const save = (signal = 'save') => Number(run(`INSERT INTO radar_items (url, platform, territory, why, signal, author_name) VALUES (?, 'tiktok', 'Group chat chaos', 'the group chat never decides', ?, 'creator')`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, signal).lastInsertRowid);
const piece = (fields = {}) => {
  const f = { kind: 'upload', status: 'done', outputs: JSON.stringify([{ kind: 'video', file: 'x.mp4', label: 'Video 9:16' }]), ...fields };
  const cols = Object.keys(f);
  return Number(run(`INSERT INTO productions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(f)).lastInsertRowid);
};
const iso = ms => new Date(ms).toISOString();
const sql = ms => iso(ms).replace('T', ' ').slice(0, 19);
const HOUR = 60 * 60 * 1000;

test('an empty platform: nothing waits, and the next step is a save', async () => {
  const f = await next.contentFlow();
  assert.deepEqual([f.saves, f.toAdapt.length, f.waiting.length, f.toMake.length, f.drafts.list.length, f.ready.length, f.posted, f.attention.length],
    [0, 0, 0, 0, 0, 0, 0, 0]);
  for (const admin of [true, false]) assert.deepEqual(next.flowNext(f, admin).href, '/radar?add=1');
});

let fresh;
test('an analysed save with nothing adapted is a save to adapt; an account study is not a save', async () => {
  fresh = save();
  await jobs.analyzeRadar(fresh);
  save('study');
  const f = await next.contentFlow();
  assert.equal(f.saves, 1, 'the study is not counted');
  assert.deepEqual(f.toAdapt.map(i => i.id), [fresh], 'the same list as "Adapt several" on the Radar');
  const n = next.flowNext(f, true);
  assert.equal(n.label, 'Adapt a save · 1 waiting');
  assert.equal(n.href, `/radar/${fresh}#parts`);
});

let film, ai, chatMsg, chatSave;
test('plans: footage or photos to send wait for material, an AI plan is ready to make', async () => {
  const s = save();
  await jobs.analyzeRadar(s);
  const old = iso(Date.now() - 2 * HOUR);
  [film, ai] = adapt.append(s, [
    { title: 'We film it', route: 'film', film_list: [{ shot: 'walk in' }, { shot: 'the swipe' }], deep: true, source: 'chat', set: old },
    { title: 'AI makes it', route: 'generate', needs: [{ kind: 'confirm', item: 'the van colours' }], deep: true, source: 'chat', set: old },
  ]);
  // A plan still in the chat, not saved yet, that asks the team to send a photo.
  chatSave = save();
  await jobs.analyzeRadar(chatSave);
  chatMsg = Number(run(`INSERT INTO adapt_messages (radar_item_id, role, text, plan, needs) VALUES (?, 'assistant', 'Here is the plan.', ?, ?)`, chatSave,
    JSON.stringify({ title: 'Our photo, their words', route: 'photo' }), JSON.stringify([{ kind: 'send', item: 'a photo of the group order screen' }])).lastInsertRowid);

  const f = await next.contentFlow();
  assert.deepEqual(f.waiting.map(x => [x.title, x.what, x.href, x.saved]), [
    ['We film it', '2 shots to film', `/radar/${s}#adaptation-${film + 1}`, true],
    ['Our photo, their words', 'Send: a photo of the group order screen', `/radar/${chatSave}#msg-${chatMsg}`, false],
  ], 'a "confirm" is a decision, not material');
  assert.deepEqual(f.toMake.map(x => [x.title, x.href]), [['AI makes it', `/radar/${s}#adaptation-${ai + 1}`]]);
  assert.ok(!f.toAdapt.some(i => i.id === s || i.id === chatSave), 'a save with a plan or a chat is not "to adapt"');
  for (const admin of [true, false]) assert.equal(next.flowNext(f, admin).label, 'Make “AI makes it”');

  // A piece made from the AI plan: that plan is made, and the older film plan of the same save is passed over.
  piece({ radar_item_id: s, adaptation: ai, status: 'draft', outputs: '[]' });
  const g = await next.contentFlow();
  assert.deepEqual(g.toMake, []);
  assert.deepEqual(g.waiting.map(x => x.title), ['Our photo, their words'], 'the film plan stays on its save, not on Home');
  assert.equal(adapt.deepOf(JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', s).analysis)).length, 2, 'nothing is deleted');
  assert.equal(next.flowNext(g, false).label, 'Film or send for “Our photo, their words”');
});

let draft;
test('a draft waits for Dumitru\'s approval with its estimate; Alina is not asked to approve', async () => {
  const s = save();
  await jobs.analyzeRadar(s);
  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify({ ...JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', s).analysis),
    adaptations: [{ title: 'FeedMe version', hook: 'POV: the group chat says "anything"', beats: 'setup · twist · end card', why: 'Fits.', mascot: false }] }), s);
  draft = production.develop(s, 0);
  await production.writeScript(draft);
  assert.equal(batch.notReady(production.get(draft)), null);
  const f = await next.contentFlow();
  const usd = batch.costOf(production.get(draft));
  assert.deepEqual(f.drafts, { list: [{ id: draft, title: production.get(draft).title, usd }], usd });
  const n = next.flowNext(f, true);
  assert.equal(n.label, 'Approve the drafts · 1');
  assert.equal(n.href, '/productions#ready');
  assert.match(n.why, new RegExp(`About \\$${usd.toFixed(2).replace('.', '\\.')} in all`));
  assert.notEqual(next.flowNext(f, false).href, '/productions#ready', 'approving a spend is Dumitru\'s');
});

let ready;
test('ready pieces come first for both; a linked post moves a piece to posted', async () => {
  ready = piece({ title: 'Group chat relief' });
  piece({ title: 'Made, no file', outputs: '[]' });
  let f = await next.contentFlow();
  assert.deepEqual(f.ready.map(x => x.id), [ready], 'a piece is ready when it has a video or an image');
  for (const admin of [true, false]) {
    const n = next.flowNext(f, admin);
    assert.equal(n.label, 'Post the ready pieces · 1');
    assert.equal(n.href, next.POST_QUEUE);
  }
  run(`UPDATE productions SET publish_id = 'v_inbox_1' WHERE id = ?`, ready);
  assert.equal((await next.contentFlow()).ready[0].inDrafts, true, 'in the TikTok drafts is not posted yet');
  run(`UPDATE productions SET tiktok_video_id = '7550000000000000001' WHERE id = ?`, ready);
  f = await next.contentFlow();
  assert.deepEqual([f.ready.length, f.posted], [0, 1]);
});

test('needs attention: a free pick-up first, errors in plain words, a replaced error and a dead column left out', async () => {
  const s = save();
  const now = Date.now();
  const pick = piece({ kind: 'generate', status: 'error', outputs: '[]', build_id: 'bld_a', estimate_usd: 1.18, approved_at: sql(now - 50 * HOUR),
    error: 'Interrupted by a restart. Hypit may still finish build bld_a (hypit status bld_a in production/hypit).' });
  const refused = piece({ kind: 'generate', status: 'error', outputs: '[]', build_id: 'bld_b', estimate_usd: 2, approved_at: sql(now - HOUR), title: 'GIF remix',
    error: 'Hypit build bld_b did not complete: × Build failed · Reason Command need:need:author%3A%2F…: Cloudflare returned HTTP 400: {"error":{"code":"InputImageSensitiveContentDetected.PrivacyInformation","message":"The request fa' });
  // An upload that failed, then made again from the same save and adaptation: the error is history.
  const failed = piece({ radar_item_id: s, adaptation: 3, status: 'error', outputs: '[]', error: 'Hypit build did not complete: × Command failed' });
  piece({ radar_item_id: s, adaptation: 3 });
  run(`UPDATE radar_items SET chat_status = 'error', chat_error = 'Claude: the answer was cut off (too long). Try again.', adapt_status = 'error', adapt_error = 'old' WHERE id = ?`, s);
  const broken = save();
  run(`UPDATE radar_items SET analysis_status = 'error', analysis_error = 'oEmbed failed' WHERE id = ?`, broken);
  const stuck = save();
  run(`UPDATE radar_items SET analysis_status = 'pending', created_at = ? WHERE id = ?`, sql(now - 2 * HOUR), stuck);
  run(`UPDATE productions SET publish_id = NULL, publish_error = 'The TikTok token expired.' WHERE id = ?`, ready);

  const f = await next.contentFlow({ now });
  const by = href => f.attention.find(x => x.href === href);
  assert.equal(f.attention[0].kind, 'pickup', 'the free pick-up comes first');
  assert.equal(f.attention[0].href, `/productions/${pick}`);
  assert.equal(by(`/productions/${refused}`).why, 'The provider refused it: InputImageSensitiveContentDetected.PrivacyInformation. About $2.00 may have been charged.');
  assert.equal(by(`/productions/${failed}`), undefined, 'a newer piece from the same save and adaptation replaced it');
  assert.equal(by(`/radar/${s}#chat`).why, 'Claude: the answer was cut off (too long). Try again.');
  assert.equal(f.attention.filter(x => x.href === `/radar/${s}`).length, 0, 'adapt_status is no longer written: not shown');
  assert.equal(by(`/radar/${broken}`).kind, 'error');
  assert.equal(by(`/radar/${stuck}`).kind, 'stuck');
  assert.equal(by(`/productions/${ready}#tiktok`).why, 'The TikTok token expired.');
  assert.equal(f.attention.some(x => x.kind === 'cap'), false, 'the drafts fit under the cap');

  const n = next.flowNext({ ...f, ready: [] }, false);
  assert.equal(n.label, 'Pick up a paid video');
  assert.equal(n.href, `/productions/${pick}`);
});

test('the cap: a draft that cannot start this month is named, once', async () => {
  // This month's spend, close to the cap: a finished video with no file, so it is not a piece.
  piece({ kind: 'generate', status: 'done', outputs: '[]', cost_usd: production.MONTHLY_CAP_USD - 0.5, approved_at: sql(Date.now()) });
  const f = await next.contentFlow();
  const cap = f.attention.filter(x => x.kind === 'cap');
  assert.equal(cap.length, 1);
  assert.equal(cap[0].label, '1 draft over this month\'s cap');
  assert.equal(cap[0].href, '/productions#ready');
  assert.match(cap[0].why, /of the \$30\.00 cap is spent or running; it needs about \$/);
});

test('Home: the flow for Dumitru, with the sprints folded at the bottom; the same flow for Alina, without them', async () => {
  // A sprint with no locked rules used to put "Lock the test rules" on Home.
  run(`INSERT INTO sprints (number, core_message, status) VALUES (1, 'One swipe decides', 'draft')`);
  const d = await home(1);
  assert.match(d, /saves in the Radar/);
  assert.match(d, /ready to post/);
  assert.match(d, />posted</);
  assert.match(d, /Where the work waits/);
  assert.match(d, /saves? to adapt/);
  assert.match(d, /for footage or photos/);
  assert.match(d, /draft to approve, about \$/);
  assert.match(d, /id="attention"/);
  assert.match(d, /Free pick-up/);
  assert.match(d, /id="plans"/);
  assert.match(d, /not saved yet/);
  assert.doesNotMatch(heroNext(d), /Lock the test rules|Sprint|Gate/, 'the next step is the content flow');
  assert.match(d, /<details class="card steps" id="tests">[\s\S]*Lock the test rules[\s\S]*<\/details>/, 'the sprint is folded in the tests');
  const g = next.goal();
  if (g.daysLeft >= 0) assert.match(d, /left to reach 1,500 FeedMe downloads\./);

  const a = await home(2);
  assert.match(a, /draft wait for Dumitru, about \$/);
  assert.doesNotMatch(a, /id="tests"|Lock the test rules|ideas the panel is voting on/);
  assert.match(a, /Where the work waits/);
  assert.match(a, /id="attention"/);
});

test('the goal: days left to 31 Oct 2026, then nothing', () => {
  assert.deepEqual(next.goal(new Date(2026, 9, 6, 12)), { target: 1500, by: '2026-10-31', daysLeft: 25, downloads: null });
  assert.equal(next.goal(new Date(2026, 9, 31, 9)).daysLeft, 0);
  assert.ok(next.goal(new Date(2026, 10, 2)).daysLeft < 0);
});

test('readable errors and timestamps', () => {
  assert.equal(next.readable('fix the shot list first: shot 1: 1.4s (min 1.5s)'), 'Fix the shot list first: shot 1: 1.4s (min 1.5s)');
  assert.equal(next.readable(''), '');
  assert.equal(next.readable(`a\n${'b'.repeat(10)}`), 'A');
  assert.equal(next.readable('x'.repeat(300)).length, 158);
  assert.equal(next.at('2026-10-04 19:14:14'), Date.parse('2026-10-04T19:14:14Z'));
  assert.equal(next.at('2026-10-05T12:03:57.114Z'), Date.parse('2026-10-05T12:03:57.114Z'));
  assert.equal(next.at(null), 0);
  assert.equal(next.needsMaterial({ route: 'generate', needs: [{ kind: 'decide' }] }), false);
  assert.equal(next.needsMaterial({ route: 'original', needs: [{ kind: 'send' }] }), true);
});
