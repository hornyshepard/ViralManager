// Automatic remixes at the save (D2, Dumitru 8 Oct 2026: "3 remixuri automat", about $0.05 a save, instead of an
// automatic plan at about $0.07). A new save, once read, gets its 3 remixes by itself (lib/remix.js auto); the plan
// comes only when a person Uses one, as in #113. The guards: a real key, not switched off, the daily cap, nothing for a
// save archived, adapted already, a study, a second copy of a video, or a save with remixes already; one set per save.
// Claude is simulated (real mode, fixed answers), so the prompts can be read. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-auto-remix-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', CLAUDE_MODEL: 'claude-sonnet-5' });

// ---------------------------------------------------------------- the fake Claude
const calls = [];
const taskOf = p => (/WRITE THREE REMIXES/.test(p) ? 'remix' : /THE TEAM'S CHAT/.test(p) ? 'chat' : /saved by the brand's curator/.test(p) ? 'analysis' : 'other');
const ANALYSIS = {
  format_name: 'Bigger-Than-Life Chart', format_definition: 'A tiny daily thing drawn as a huge serious chart. Then the punchline.', mechanics: 'Fake gravity.',
  video_summary: 'A chart rises over a football clip.', hook: { visual: 'a chart', verbal: '', on_screen_text: 'seeing it for the 1st time', why: 'absurd' },
  structure: [{ t: '0-2s', block: 'hook', what: 'the chart appears', job: 'stop the scroll' }, { t: '2-8s', block: 'payoff', what: 'the line shoots up', job: 'release' }],
  keep: 'the chart', avoid: 'the clip', weak_points: [], adaptations: [], fit_score: 4, basis: 'caption', kb_refs: [],
};
const REMIXES = [
  { axis: 'brand', title: 'Dinner decided, live', hook: 'live: the group chat decided', keeps: 'the chart', twist: 'a group chat agreeing on dinner', for_whom: 'friends', why_now: 'rising' },
  { axis: 'odd', title: 'The fridge stock market', hook: 'fridge index hits a low', keeps: 'the chart', twist: 'a Bloomberg ticker for the fridge', for_whom: 'students', why_now: 'exams' },
  { axis: 'audience', title: 'Flat meeting minutes', hook: 'flat meeting: who orders', keeps: 'the chart', twist: 'minutes as a chart', for_whom: 'first-years', why_now: 'October' },
];
const PLAN = { title: 'Fridge index', idea: 'the chart, our fridge', route: 'original', format: 'video', hook: 'fridge index hits a low', caption: 'c', cta: '',
  beats: [{ t: '0-2s', role: 'hook', ours: 'the ticker', on_screen: 'fridge index hits a low' }, { t: '2-8s', role: 'payoff', ours: 'it crashes', on_screen: '' }],
  pacing: { duration_s: 8, cuts: 1, words_per_second: 1 }, sound: { kind: 'ambience', name: 'its own sound' }, film_list: [], mascot: false, funnel: 'TOFU', use: 'organic', why: 'w', risk: '' };
const answers = { analysis: ANALYSIS, remix: { remixes: REMIXES }, chat: { reply: 'Here is the plan.', plan: PLAN, needs: [] } };
// A held answer: the page can be read while Claude is still reading or writing.
const holds = {};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
  const content = JSON.parse(opts.body).messages[0].content;
  const prompt = Array.isArray(content) ? content.at(-1).text : content;
  const task = taskOf(prompt);
  if (holds[task]) await holds[task];
  calls.push({ task, prompt, images: Array.isArray(content) ? content.length - 1 : 0 });
  const answer = typeof answers[task] === 'function' ? answers[task]() : answers[task];
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer ?? {}) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
};
const callsOf = task => calls.filter(c => c.task === task);

const { one, all, run } = await import('../lib/db.js');
const { modes } = await import('../lib/config.js');
const remix = await import('../lib/remix.js');
const jobs = await import('../lib/jobs.js');
const adapt = await import('../lib/adapt.js');
const ideas = await import('../lib/ideas.js');
const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const standing = await import('../lib/standing.js');

// ---------------------------------------------------------------- the app
let server, base;
const cookies = {};
before(async () => {
  // the automatic remixes run inside FeedMe's standing yes (lib/standing.js, phase 3 PR D): a day's worth for these tests
  standing.give(5, { userId: 1, words: 'test: automatic remixes on' });
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    cookies[uid] = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async (u, uid = 1) => (await fetch(base + u, { headers: { cookie: cookies[uid] } })).text();
const post = async (u, form = {}, uid = 1) => {
  const r = await fetch(base + u, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form), headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' } });
  const to = new URL(r.headers.get('location'), base);
  return { to: `${to.pathname}${to.search}${to.hash}`, msg: to.searchParams.get('err') || to.searchParams.get('ok') || '', bad: to.searchParams.has('err') };
};
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const url = () => `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e15)}`;
const save = id => one('SELECT * FROM radar_items WHERE id = ?', id);
const setsOf = id => all('SELECT * FROM remix_sets WHERE radar_item_id = ? ORDER BY id', id);
// A save saved through the form, read by the fake Claude; resolves once its analysis is done.
async function saveViaForm(uid = 2) {
  const r = await post('/radar', { url: url(), read: '1' }, uid);
  const id = one('SELECT MAX(id) id FROM radar_items').id;
  await until(() => !['pending'].includes(save(id).analysis_status));
  return { id, msg: r.msg };
}
// An analysed save written straight to the table (the analysis is not what is tested), marked as new when asked.
const analysed = (fields = {}) => Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, analysis, analysis_status, status, saved_by, auto_remix, duplicate_of)
  VALUES (1, ?, 'tiktok', ?, 'Zgeginho', ?, 'done', ?, 2, ?, ?)`, url(), fields.signal || 'save', JSON.stringify(ANALYSIS), fields.status || 'analyzed', 'auto' in fields ? fields.auto : 1, fields.duplicate_of ?? null).lastInsertRowid);

test('a new save gets its 3 remixes by itself once it is read, not a plan; the cost shows at the save', async () => {
  const before = calls.length;
  const { id, msg } = await saveViaForm();
  assert.equal(msg, 'Saved. Vetto reads it, then writes 3 remixes (about $0.05). The plan comes when you Use one.');
  assert.equal(save(id).analysis_status, 'done', save(id).analysis_error);
  await until(() => setsOf(id).length && setsOf(id)[0].status !== 'pending');
  const [s] = setsOf(id);
  assert.equal(s.status, 'done', s.error);
  assert.equal(s.auto, 1, 'marked as written by itself');
  assert.equal(s.created_by, 2, 'for the person who saved it');
  assert.equal(s.note, '');
  assert.deepEqual(JSON.parse(s.remixes).map(x => x.axis), ['brand', 'odd', 'audience']);
  assert.equal(save(id).auto_remix, 0, 'the mark is gone: never a second automatic set');
  // One analysis and one remix call: no plan, no chat.
  assert.deepEqual(calls.slice(before).map(c => c.task), ['analysis', 'remix']);
  assert.equal(all('SELECT * FROM adapt_messages WHERE radar_item_id = ?', id).length, 0, 'no chat message, no plan');
  assert.equal(adapt.deepOf(JSON.parse(save(id).analysis)).length, 0);
  // The same prompt as "Remix it": text only, the trend, no note, nothing earlier to move on from.
  const c = callsOf('remix').at(-1);
  assert.equal(c.images, 0);
  assert.match(c.prompt, /^You remix a TikTok trend the FeedMe team saved\./);
  assert.match(c.prompt, /- Format: Bigger-Than-Life Chart\. A tiny daily thing drawn as a huge serious chart\. Then the punchline\./);
  assert.doesNotMatch(c.prompt, /THE LAST REMIXES|THE TEAM'S NOTE/);
  assert.deepEqual({ ...one(`SELECT task, ref_id FROM generations WHERE task = 'remix' ORDER BY id DESC LIMIT 1`) }, { task: 'remix', ref_id: id });

  // The idea page, Ideas and Now say what comes next: pick one, and the plan comes with Use.
  const page = await get(`/units/${id}`);
  assert.match(page, /<h2 id="h-next">Pick one of 3 remixes<\/h2><p>Each keeps the trend and makes it ours another way\. Use one, and Vetto writes its plan\.<\/p>/);
  assert.match(await get(`/radar/${id}`), new RegExp(`<a href="/units/${id}#remix">Its 3 remixes</a> are written: pick one, and the plan comes when you Use it\\.`));
  const row = ideas.list().find(r => r.id === id);
  assert.equal(row?.label, '3 remixes', 'on Ideas, with its chip');
  const f = await next.contentFlow();
  assert.deepEqual(f.toPick.map(x => x.id), [id]);
  assert.deepEqual(next.pieceStep(f), { label: 'Pick a remix · 1 save', why: 'Each new save got 3 remixes. Use one, and Vetto writes its plan.', href: `/units/${id}#remix`, button: 'See the remixes', tool: null });
  // Start shows the brand's one next step: with the test file's stages done, it is this piece to make.
  const stages = await import('../lib/stages.js');
  for (const k of stages.ORDER) stages.decide(k, { verdict: 'skipped', reason: 'test: the content flow only', role: 'owner' }, 1);
  assert.match(await get('/light'), new RegExp(`Next: <a href="/units/${id}#remix">Pick a remix · 1 save</a>`));

  // Use: now, and only now, the plan is written (one chat call), and it saves itself.
  const r = await post(`/units/${id}/remix/${s.id}/use`, { k: 1 });
  assert.equal(r.msg, 'Vetto is writing its plan. It shows under Plans and saves itself.');
  await until(() => save(id).chat_status !== 'pending');
  assert.equal(callsOf('chat').length, 1);
  assert.equal(adapt.deepOf(JSON.parse(save(id).analysis)).length, 1, 'the plan saved itself');
});

test('the waits say the remixes come by themselves: while it is read, while they are written', async () => {
  let readIt, writeThem;
  holds.analysis = new Promise(r => { readIt = r; });
  holds.remix = new Promise(r => { writeThem = r; });
  await post('/radar', { url: url(), read: '1' }, 2);
  const id = one('SELECT MAX(id) id FROM radar_items').id;
  await until(() => save(id).analysis_status === 'pending');
  const reading = await get(`/units/${id}`);
  assert.match(reading, /<h2 id="h-next">Vetto is reading the video<\/h2><p>About a minute\. Then it writes 3 remixes by itself\.<\/p>/);
  assert.match(reading, /They come by themselves once Vetto has read it\./);
  assert.doesNotMatch(reading, /Remix it · about/, 'no button for what comes by itself');
  assert.match(reading, /<meta name="vetto-refresh" content="4">/);
  assert.equal(ideas.list().find(r => r.id === id)?.label, 'Reading it', 'on Ideas from the save');
  assert.ok((await next.contentFlow()).remixing.some(x => x.id === id), 'Now counts it as being remixed');
  holds.analysis = null;
  readIt();
  // Read; the remixes are being written.
  await until(() => setsOf(id)[0]?.status === 'pending');
  const writing = await get(`/units/${id}`);
  assert.match(writing, /<h2 id="h-next">Vetto is writing 3 remixes<\/h2><p>About half a minute\. Then pick one: its plan comes when you Use it\.<\/p>/);
  assert.match(writing, /<meta name="vetto-refresh" content="4">/);
  assert.equal(ideas.list().find(r => r.id === id)?.label, 'Remixing');
  holds.remix = null;
  writeThem();
  await until(() => setsOf(id)[0]?.status === 'done');
});

test('never twice: Analyze again, a second call, a save that has remixes, the same link saved again, the same video', async () => {
  const id = one(`SELECT radar_item_id id FROM remix_sets WHERE auto = 1 ORDER BY id DESC LIMIT 1`).id;   // the last test's save: remixes, no plan
  const n = setsOf(id).length;
  const remixCalls = callsOf('remix').length;
  // Analyze again: read again, no new set.
  await post(`/radar/${id}/analyze`);
  await until(() => save(id).analysis_status !== 'pending');
  await new Promise(r => setTimeout(r, 100));
  assert.equal(setsOf(id).length, n);
  assert.deepEqual(await remix.auto(id), { skipped: 'not a new save' });
  // Marked again by hand: it has remixes, so none.
  run('UPDATE radar_items SET auto_remix = 1 WHERE id = ?', id);
  assert.deepEqual(await remix.auto(id), { skipped: 'it has remixes' });
  assert.equal(save(id).auto_remix, 0);
  // The same link again: "Already in the Radar", nothing new.
  const link = save(id).url;
  const again = await post('/radar', { url: link }, 2);
  assert.equal(again.msg, 'Already in the Radar');
  assert.equal(one('SELECT COUNT(*) n FROM radar_items WHERE url = ?', link).n, 1);
  // The same video saved under another link: counted once, its first copy has the remixes.
  const copy = analysed({ duplicate_of: id });
  assert.deepEqual(await remix.auto(copy), { skipped: `the same video as #${id}` });
  assert.equal(setsOf(copy).length, 0);
  // Two finishing together: one set.
  const twice = analysed();
  await Promise.all([remix.auto(twice), remix.auto(twice)]);
  assert.equal(setsOf(twice).length, 1);
  assert.equal(callsOf('remix').length, remixCalls + 1);
});

test('the guards hold: no key, switched off, archived, adapted already, a study; each leaves no set and no mark', async () => {
  const none = async (id, why) => {
    assert.deepEqual(await remix.auto(id), { skipped: why });
    assert.equal(setsOf(id).length, 0, why);
    assert.equal(save(id).auto_remix, 0, `${why}: the mark goes, so it is never tried again by itself`);
  };
  // No key: demo mode writes no remixes on every save; the save message stays as it was.
  modes.claude = 'demo';
  try {
    const { id, msg } = await saveViaForm();
    assert.equal(msg, 'Saved. The analysis is starting.');
    await new Promise(r => setTimeout(r, 100));
    assert.equal(setsOf(id).length, 0);
    assert.equal(save(id).auto_remix, 0);
    assert.match(await get(`/units/${id}`), /<h2 id="h-next">Remix it<\/h2>/, 'a person can still remix it');
    await none(analysed(), 'no key');
  } finally { modes.claude = 'real'; }
  process.env.ENGINE_AUTO_REMIX = 'off';
  try { await none(analysed(), 'switched off'); } finally { delete process.env.ENGINE_AUTO_REMIX; }
  await none(analysed({ status: 'archived' }), 'archived');
  await none(analysed({ signal: 'study' }), 'adapted already, or not ready');
  const chatted = analysed();
  run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text) VALUES (1, ?, 'user', 'our office lunch footage')`, chatted);
  await none(chatted, 'adapted already, or not ready');
  const planned = analysed();
  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify({ ...ANALYSIS, adaptations: [{ ...PLAN, deep: true, source: 'chat' }] }), planned);
  await none(planned, 'adapted already, or not ready');
  // A save from before (no mark) is never remixed by itself.
  const old = analysed({ auto: null });
  assert.deepEqual(await remix.auto(old), { skipped: 'not a new save' });
});

test('the daily cap: over it, the save is marked; the idea page and Now say so, and a click still works', async () => {
  process.env.ENGINE_AUTO_REMIX_DAY = String(remix.autoToday());
  try {
    const id = analysed();
    assert.deepEqual(await remix.auto(id), { skipped: 'cap' });
    assert.equal(setsOf(id).length, 0);
    assert.equal(save(id).auto_remix, 2, 'marked: stopped by the cap');
    const n = remix.autoCap();
    assert.match(await get(`/units/${id}`), new RegExp(`<p>The automatic remixes were held: today&#39;s cap \\(${n}\\) or the owner&#39;s daily sum for automatic work\\. 3 ways to make this trend ours: the brand, an odd mix, the audience\\. About \\$0\\.05\\.</p>`));
    const f = await next.contentFlow();
    const row = f.attention.find(x => x.label.startsWith('Remixes: '));
    assert.equal(row.kind, 'waits');
    assert.match(row.label, /^Remixes: \d+ saves? held for today$/);
    assert.match(row.why, new RegExp(`^Automatic remixes stop at ${n} a day \\(about \\$\\d+\\.\\d\\d\\), or at the owner's daily sum\\. Remix (it|these) by hand: about \\$0\\.05 each\\.$`));
    assert.ok(next.needsYou(f, { admin: false }).some(x => x.name === 'Remixes'), 'Alina sees it too: she can remix by hand');
    // A person's click is not capped.
    const r = await post(`/units/${id}/remix`, {}, 2);
    assert.equal(r.bad, false, r.msg);
    await until(() => setsOf(id)[0]?.status === 'done');
    assert.equal(setsOf(id)[0].auto, 0);
    assert.ok(!(await next.contentFlow()).attention.some(x => x.href === `/units/${id}#remix`), 'remixed: off the list');
  } finally { delete process.env.ENGINE_AUTO_REMIX_DAY; }
});

test('a failure shows as before: "The remixes stopped" on the idea, and in Needs you, since no one was watching', async () => {
  answers.remix = { remixes: [] };
  try {
    const id = analysed();
    await remix.auto(id);
    const [s] = setsOf(id);
    assert.equal(s.status, 'error');
    assert.equal(s.error, 'Claude wrote no remix. Try again.');
    const step = ideas.nextFor(ideas.idea(id));
    assert.deepEqual([step.label, step.button], ['The remixes stopped', 'Try again']);
    assert.equal(ideas.list().find(r => r.id === id)?.label, 'Remixes stopped');
    const row = (await next.contentFlow()).attention.find(x => x.href === `/units/${id}#remix`);
    assert.deepEqual([row.kind, row.label, row.why], ['error', `Radar #${id} Zgeginho: the remixes stopped`, 'The remixes stopped. Claude wrote no remix. Try again.']);
  } finally { answers.remix = { remixes: REMIXES }; }
});

test('a restart between the analysis and the remixes: they start at the next start, still once', async () => {
  const id = analysed();
  assert.ok(remix.autoPending().map(r => r.id).includes(id));
  jobs.recoverInterrupted();
  await until(() => setsOf(id)[0]?.status === 'done');
  assert.equal(setsOf(id).length, 1);
  assert.ok(!remix.autoPending().map(r => r.id).includes(id));
});
