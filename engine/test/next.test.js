// Home and "Next" (lib/next.js, routes/core.js): the content flow from a Radar save to a post, for Dumitru and for
// Alina. What waits at each step, what needs attention, the one next step, and the sprints folded off the main path.
// Claude runs in demo mode; no Hypit build runs. Nothing here is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-next-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

// lib/next.js first: lib/html.js imports it, so it must load on its own, before the modules it reads.
const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const jobs = await import('../lib/jobs.js');
const production = await import('../lib/production.js');
const batch = await import('../lib/batch.js');
const adapt = await import('../lib/adapt.js');
const posted = await import('../lib/posted.js');
const downloads = await import('../lib/downloads.js');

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
const nextOf = page => /<section class="card fb-now-next"[\s\S]*?<\/section>/.exec(page)?.[0] || '';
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
  assert.equal(n.label, 'Remix a save · 1 waiting');
  assert.equal(n.href, `/ideas/${fresh}?tab=plan#remix`, 'remixes first; the parts are one link away');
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
test('ready pieces come first for both, the same list as "To post today"; a linked or marked post moves a piece to posted', async () => {
  ready = piece({ title: 'Group chat relief' });
  const slides = piece({ kind: 'carousel', title: 'Five orders, one chat', outputs: JSON.stringify([{ kind: 'image', file: 's1.png', slide: 1 }]) });
  let f = await next.contentFlow();
  assert.deepEqual(f.ready.map(x => x.id), posted.toPost().map(x => x.p.id), 'the same pieces, in the same order, as /to-post');
  assert.deepEqual(f.ready.map(x => x.id).sort(), [ready, slides].sort());
  for (const admin of [true, false]) {
    const n = next.flowNext(f, admin);
    assert.equal(n.label, 'Post 2 ready pieces');
    assert.equal(n.button, 'Open the queue');
    assert.equal(n.href, '/to-post', 'the queue to post from, not /productions');
  }
  run(`UPDATE productions SET publish_id = 'v_inbox_1' WHERE id = ?`, ready);
  assert.equal((await next.contentFlow()).ready.find(x => x.id === ready).inDrafts, true, 'in the TikTok drafts is not posted yet');
  run(`UPDATE productions SET tiktok_video_id = '7550000000000000001' WHERE id = ?`, ready);
  f = await next.contentFlow();
  assert.deepEqual([f.ready.map(x => x.id), f.posted], [[slides], 1]);
  // The carousel, posted by hand on Instagram and marked on /to-post: no longer ready, counted as posted.
  await posted.markPosted(slides, 'https://www.instagram.com/p/DPabc123xyz/');
  f = await next.contentFlow();
  assert.deepEqual([f.ready.length, f.posted], [0, 2], 'a piece marked as posted by hand is posted');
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
  assert.equal(by(`/productions/${refused}`).why, 'The video service refused a photo: it may show a real person. About $2.00 may have been charged.');
  assert.equal(by(`/productions/${refused}`).code, 'InputImageSensitiveContentDetected.PrivacyInformation', 'the code stays, under Details');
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

test('Now: one next step, "Needs you" with one action a row, the target and the work in progress; each person gets theirs', async () => {
  // A sprint with no locked rules used to put "Lock the test rules" on Home.
  run(`INSERT INTO sprints (number, core_message, status) VALUES (1, 'One swipe decides', 'draft')`);
  const d = await home(1);
  const nextCard = nextOf(d);
  assert.equal((nextCard.match(/class="button primary"/g) || []).length, 1, 'one primary button');
  assert.doesNotMatch(nextCard, /Lock the test rules|Sprint|Gate/, 'the next step is the content flow');
  assert.match(d, /<h1>Hi, Dumitru\.<\/h1>/);
  assert.match(d, /id="attention"/);
  const list = /<ul class="card fb-list">([\s\S]*?)<\/ul>/.exec(d)?.[1] || '';
  const rows = (list.match(/<li>/g) || []).length;
  assert.ok(rows > 0);
  assert.equal((list.match(/<a class="button" href=/g) || []).length, rows, 'every row ends in one action');
  assert.match(d, new RegExp(`Needs you <span class="fb-count">${rows}</span>`), 'the count is the rows');
  assert.match(list, /<span class="pill warn">Ready to fetch<\/span>[\s\S]*?Paid video may be ready\. Fetching is free\./);
  assert.match(list, /<summary>Details<\/summary><code>InputImageSensitiveContentDetected\.PrivacyInformation<\/code>/, 'the provider code under Details');
  assert.match(d, /<b>\d+<\/b><span>to approve · \$/);
  assert.match(d, new RegExp(`<b>${posted.toPost().length}</b><span>ready to post</span>`), 'the same number as /to-post');
  assert.match(d, /<a href="\/sprints">Tests · \d+ of 14<\/a>/, 'the tests in one quiet line');
  assert.doesNotMatch(d, /Running by itself|Taste is a veto/);
  const m = downloads.summary();
  if (m.today <= m.until) assert.match(d, /FeedMe downloads<\/h2>[\s\S]*?<b>0<\/b><span class="fb-muted">of 1,500/);

  const a = await home(2);
  assert.match(a, /<h1>Hi, Alina\.<\/h1>/);
  // She approves a draft herself within her limit, or sends it to Dumitru (lib/approval.js); with the limit off, his.
  assert.match(a, /<span>to approve · \$/);
  assert.match(a, /<a href="\/productions#month">This month: \$\d+\.\d\d of \$\d+\.\d\d/, 'the month\'s spend, one quiet line');
  process.env.ENGINE_EDITOR_APPROVAL_USD = '0';
  try { assert.match(await home(2), /<span>with Dumitru · \$/); } finally { delete process.env.ENGINE_EDITOR_APPROVAL_USD; }
  assert.doesNotMatch(a, /Tests ·|Lock the test rules|ideas the panel is voting on/);
  assert.match(a, /id="attention"/);
});

test('Now\'s rows: a failed TikTok pull first, the evening numbers at 21:00; the yes, the footage and the cap are Dumitru\'s', () => {
  const f = { attention: [{ kind: 'waits', yes: true, label: '#9 Van: its pictures wait for a yes', why: 'Look at them.', href: '/productions/9#pictures', at: 1 },
    { kind: 'footage', label: 'Edit for Dublura: 2 clips from Alina', why: 'Make a piece.', href: '/footage#send-a', at: 2 },
    { kind: 'cap', label: '1 draft over this month\'s cap', why: 'It waits.', href: '/productions#ready', at: 3 },
    { kind: 'fix', label: '#20 Grand Prix: convoy: the shot list needs a fix', why: 'Fix the shot list first: shot 1: 1.4s (min 1.5s)', href: '/productions/20', at: 4 }],
  waiting: [{ title: 'Group chat to one swipe', save: { name: 'Grab' }, what: 'Send: a screen recording', href: '/radar/73#adaptation-1', at: 5 }] };
  const d = next.needsYou(f, { admin: true, pull: { error: 'TikTok said no', at: '05:31' }, evening: true });
  assert.deepEqual(d.map(x => [x.kind, x.button]), [['pull', 'See'], ['evening', 'Add numbers'], ['waits', 'Look'], ['footage', 'Edit'], ['cap', 'See'], ['fix', 'Fix'], ['material', 'Upload']]);
  assert.equal(d[0].name, 'TikTok numbers failed at 05:31');
  assert.equal(d[1].href, '/to-post/tonight');
  assert.deepEqual([d[5].name, d[5].why], ['#20 Grand Prix: convoy', 'Shot 1: 1.4s (min 1.5s)']);
  assert.deepEqual(next.needsYou(f, { admin: false }).map(x => x.kind), ['fix', 'material']);
  // A piece within Alina's limit (lib/approval.js): its pictures' yes is hers too.
  const mine = { ...f, attention: f.attention.map(x => (x.yes ? { ...x, editor: true } : x)) };
  assert.deepEqual(next.needsYou(mine, { admin: false }).map(x => x.kind), ['waits', 'fix', 'material']);
  assert.equal(next.flowNext({ ...mine, ready: [], footage: { clips: 0, sends: [] }, drafts: { list: [] }, toMake: [], waiting: [], toAdapt: [] }, false).label, 'Look at the pictures · 1');
  // Her request ("Send to Dumitru"): a card on his Now, first, with the yes on it, in place of that piece's "pictures" row.
  const ask = { id: 4, kind: 'production', ref: 9, step: 'clips', asked: 'Alina', askedAt: '2026-10-15 12:00:00', title: '#9 Van', what: 'the clips', button: 'Make the clips',
    shown: 0.9, usd: 0.9, total: 4.18, href: '/productions/9#pictures' };
  const withAsk = next.needsYou({ ...f, attention: f.attention.map(x => (x.yes ? { ...x, id: 9 } : x)), asks: [ask] }, { admin: true });
  assert.deepEqual(withAsk.map(x => x.kind), ['ask', 'footage', 'cap', 'fix', 'material'], 'the card replaces the pictures row');
  assert.deepEqual([withAsk[0].name, withAsk[0].why, withAsk[0].button], ['Alina asks to make #9 Van', 'The clips · $0.90 now, $4.18 for the piece in all.', 'Open']);
  assert.deepEqual(next.needsYou({ ...f, asks: [ask] }, { admin: false }).map(x => x.kind), ['fix', 'material'], 'not on hers');
});

test('the target from today: downloads from 1 Oct, vouchers from 9 Oct; the one Now shows is a setting', async () => {
  const on = day => ({ now: new Date(`${day}T12:00:00`) });
  const dl = await next.goalOf({ kind: 'downloads', ...on('2026-10-08') });
  assert.deepEqual([dl.total, dl.target, dl.daysLeft, dl.perDay, dl.started, Math.round(dl.pace * 31)], [0, 1500, 24, 63, true, 7]);
  assert.equal(next.daysText(dl.missing), '1-7 Oct');
  const v = await next.goalOf({ kind: 'vouchers', ...on('2026-10-08') });
  assert.deepEqual([v.target, v.daysLeft, v.perDay, v.started, v.pace], [500, 23, 22, false, 0], 'review of B, #10: 23 days, 22 a day');
  assert.equal((await next.goalOf({ kind: 'vouchers', ...on('2026-11-02') })).over, true);
  assert.equal(next.goalKind({}), 'downloads');
  assert.equal(next.goalKind({ ENGINE_GOAL: 'Vouchers' }), 'vouchers');
  assert.equal(next.daysText(['2026-10-01', '2026-10-03']), '1 and 3 Oct');
  assert.equal(next.daysText(['2026-10-01', '2026-10-03', '2026-10-05', '2026-10-07']), '1, 3, 5 Oct and 1 more');
});

test('the goal line: the days left until a day is typed, then the total; nothing after the month', () => {
  const at = (day, rows = 0) => next.goalLine({ ...downloads.summary({ now: new Date(`${day}T12:00:00`) }), days: rows, total: rows ? 412 : 0 });
  assert.equal(at('2026-10-08'), '24 days left to reach 1,500 FeedMe downloads.');
  assert.equal(at('2026-10-08', 3), '412 of 1,500 FeedMe downloads, 24 days left.');
  assert.equal(at('2026-10-31'), '1 day left to reach 1,500 FeedMe downloads.');
  assert.equal(at('2026-11-02'), '');
});

test('Now reads the downloads typed on /downloads', async () => {
  downloads.save({ day: '2026-10-01', downloads: '52' }, 1, { now: new Date('2026-10-08T12:00:00') });
  const d = await home(1);
  const m = downloads.summary();
  if (m.today <= m.until) {
    assert.match(d, /<b>52<\/b><span class="fb-muted">of 1,500<\/span>/);
    assert.match(d, /<b>\d+<\/b> days? left · <b>[\d,]+<\/b> a day/, 'the figure first (review of B, #39)');
  }
  downloads.remove('2026-10-01');
});

test('a save without "why it is about us": the field is optional, and no empty quotes are shown', async () => {
  const form = (await (await fetch(`${base}/radar?add=1`, { headers: { cookie: cookies[2] } })).text())
    .match(/<form method="post" action="\/radar" class="grid-form">[\s\S]*?<\/form>/)[0];
  assert.doesNotMatch(form, /name="why"[^>]*required/);
  assert.match(form, /Territory <span class="meta">The everyday moment/);
  assert.match(form, /Mechanism <span class="meta">What makes it work/);
  const url = `https://www.tiktok.com/@b/video/${Math.floor(Math.random() * 1e12)}`;
  const r = await fetch(`${base}/radar`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ url, territory: '3am hunger' }),
    headers: { cookie: cookies[2], 'content-type': 'application/x-www-form-urlencoded' } });
  assert.match(r.headers.get('location'), /ok=Saved/);
  const id = one('SELECT id FROM radar_items WHERE url = ?', url).id;
  assert.equal(one('SELECT why FROM radar_items WHERE id = ?', id).why, '');
  const p = await (await fetch(`${base}/radar/${id}`, { headers: { cookie: cookies[2] } })).text();
  assert.doesNotMatch(p, /<blockquote class="r-note">“”/);
  assert.doesNotMatch(await (await fetch(`${base}/radar`, { headers: { cookie: cookies[2] } })).text(), /<span class="r-why">“”<\/span>/);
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
