// Remixes (lib/remix.js, routes/ideas.js; Marino and Dumitru, 8 Oct 2026): three remixes of a saved trend, one per
// axis (the brand, an odd mix, the audience), each saying what it keeps, what is new, for whom and why now. "Use" sends
// one to the chat and its plan saves itself; "Try again" writes three new ones from a note. Make it stays as it is.
// Claude is simulated (real mode, fixed answers), so the prompts can be read. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-remix-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', CLAUDE_MODEL: 'claude-sonnet-5' });

// ---------------------------------------------------------------- the fake Claude
const calls = [];
const answers = {};
// A held answer: the page can be read while Claude is still writing.
let hold = null;
const taskOf = p => (/WRITE THREE REMIXES/.test(p) ? 'remix' : /THE TEAM'S CHAT/.test(p) ? 'chat' : 'other');
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
  const content = JSON.parse(opts.body).messages[0].content;
  const prompt = Array.isArray(content) ? content.at(-1).text : content;
  const task = taskOf(prompt);
  if (task === 'remix' && hold) await hold;
  calls.push({ task, prompt, images: Array.isArray(content) ? content.length - 1 : 0, body: JSON.parse(opts.body) });
  const answer = typeof answers[task] === 'function' ? answers[task]() : answers[task];
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer ?? {}) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
};
const callsOf = task => calls.filter(c => c.task === task);

const { one, all, run } = await import('../lib/db.js');
const remix = await import('../lib/remix.js');
const adapt = await import('../lib/adapt.js');
const ideas = await import('../lib/ideas.js');
const social = await import('../lib/social-accounts.js');
const { cleanRemixes, REMIX_ORDER } = await import('../lib/prompts/radar-adapt.js');
const { createApp } = await import('../server.js');

const ANALYSIS = {
  format_name: 'Bigger-Than-Life Chart', format_definition: 'A tiny daily thing drawn as a huge serious chart. Then the punchline.', mechanics: 'Fake gravity.',
  video_summary: 'A chart rises over a football clip; the caption calls it a once-in-a-century event.',
  hook: { visual: 'a chart', verbal: '', on_screen_text: 'seeing buongiorno a tutti for the 1st time', why: 'absurd' },
  structure: [{ t: '0-2s', block: 'hook', what: 'the chart appears', job: 'stop the scroll' }, { t: '2-8s', block: 'payoff', what: 'the line shoots up', job: 'release' }],
  keep: 'the chart', avoid: 'the clip', weak_points: [], adaptations: [], fit_score: 4, basis: 'frames', kb_refs: [],
  anatomy: { version: 'radar-anatomy-v2', labels: { framework: { value: 'setup-payoff', confidence: 0.8 }, emotion: { value: 'amusement', confidence: 0.8 }, humor: { value: 'absurd', confidence: 0.8 } } },
};
const saveOf = (fields = {}) => Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis, analysis_status, status)
  VALUES (1, ?, 'tiktok', ?, ?, ?, ?, 'done', ?)`, `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, fields.signal || 'save', fields.author || 'Zgeginho',
fields.title ?? 'when it happens', JSON.stringify(fields.analysis || ANALYSIS), fields.status || 'analyzed').lastInsertRowid);
// Other saves in the Radar: one of the same shape and feeling (not offered), others different (offered for the odd mix).
const same = saveOf({ author: 'Twin', analysis: { ...ANALYSIS, format_name: 'Same Shape' } });
const other = (author, format, framework) => saveOf({ author, analysis: { ...ANALYSIS, format_name: format, format_definition: `${format} explained. More.`,
  anatomy: { labels: { framework: { value: framework }, emotion: { value: 'recognition' }, humor: { value: 'none' } } } } });
const oma = other('Thuisbezorgd.nl', 'Oma Tries The Hype', 'other');
other('Thuisbezorgd.nl', 'Guess My Dish', 'pov');
other('Thuisbezorgd.nl', 'Strike day, still fed', 'pov');
const ns = other('NS', 'Ask The Stranger Next To You', 'other');
// Two words of the same format's name: a brand that already uses it (lib/originality.js), told to the prompt.
other('Chart Co', 'Bigger Chart Of Life', 'pov');
const archived = saveOf({ author: 'Gone', status: 'archived', analysis: { ...ANALYSIS, format_name: 'Archived One', anatomy: {} } });
const itemId = saveOf({});
const studyId = saveOf({ signal: 'study', author: 'Fristi' });

const REMIXES = [
  { axis: 'odd', title: 'The fridge stock market', hook: 'fridge index hits an all-time low', keeps: 'the rising chart, the sound, the caption on top', twist: 'the chart is a Bloomberg ticker for the student fridge, crashing at 11pm',
    for_whom: 'students in shared flats', why_now: 'exam weeks start; fridges empty', from: 'Bloomberg market ticker', avoids: 'a chart of FeedMe orders' },
  { axis: 'brand', title: 'Dinner decided, live', hook: 'live: the group chat decided', keeps: 'the chart and its once-in-a-century caption', twist: 'the rare event is a group chat agreeing on dinner, after one swipe',
    for_whom: 'friends who order together', why_now: 'the trend is still rising', from: 'Positioning: the swipe decides', avoids: 'the same football clip with our logo' },
  { axis: 'audience', title: 'Flat meeting minutes', hook: 'flat meeting: who orders', keeps: 'the serious chart and the payoff beat', twist: 'flat meeting minutes as a chart: hours spent deciding vs. seconds to swipe',
    for_whom: 'first-year students', why_now: 'new flatmates in October', from: 'ICP: they order with friends', avoids: 'a generic POV hunger joke' },
  { axis: 'odd', title: 'a second odd one, dropped' },
  { axis: 'brand', title: '', keeps: 'x', twist: 'y' },
];
const PLAN = { title: 'Fridge index', idea: 'the chart, our fridge', route: 'original', format: 'video', hook: 'fridge index hits an all-time low', caption: 'c', cta: '',
  beats: [{ t: '0-2s', role: 'hook', ours: 'the ticker', on_screen: 'fridge index hits an all-time low' }, { t: '2-8s', role: 'payoff', ours: 'it crashes', on_screen: '' }],
  pacing: { duration_s: 8, cuts: 1, words_per_second: 1 }, sound: { kind: 'ambience', name: 'its own sound' }, film_list: [], mascot: false, funnel: 'TOFU', use: 'organic', why: 'w', risk: '' };
answers.remix = { remixes: REMIXES };
answers.chat = { reply: 'Here is the plan for the fridge index.', plan: PLAN, needs: [] };

// ---------------------------------------------------------------- the app
let server, base;
const cookies = {};
before(async () => {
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
const item = () => one('SELECT * FROM radar_items WHERE id = ?', itemId);

test('one remix per axis, in order: brand, odd mix, audience; an incomplete or second one on an axis is dropped', () => {
  assert.deepEqual(REMIX_ORDER, ['brand', 'odd', 'audience']);
  const out = cleanRemixes({ remixes: REMIXES });
  assert.deepEqual(out.map(x => [x.axis, x.title]), [['brand', 'Dinner decided, live'], ['odd', 'The fridge stock market'], ['audience', 'Flat meeting minutes']]);
  assert.deepEqual(Object.keys(out[0]), ['axis', 'title', 'hook', 'keeps', 'twist', 'for_whom', 'why_now', 'from', 'avoids']);
  assert.deepEqual(cleanRemixes([{ axis: 'ODD ', title: 't', keeps: 'k', twist: 'w' }]).map(x => x.axis), ['odd'], 'an answer as a bare list, the axis in any case');
  assert.deepEqual(cleanRemixes({ remixes: [{ axis: 'other', title: 't', keeps: 'k', twist: 'w' }, null, 'x'] }), []);
  assert.deepEqual(cleanRemixes(null), []);
});

test('the odd mix is offered other saves: a different shape or feeling, two per author at most, none archived', () => {
  const refs = remix.references(item());
  const ids = refs.map(r => r.id);
  assert.ok(!ids.includes(same), 'the same framework, emotion and humour is not an odd pair');
  assert.ok(!ids.includes(archived) && !ids.includes(itemId), 'not archived, not itself');
  assert.ok(ids.includes(ns));
  assert.deepEqual(refs.filter(r => r.author === 'Thuisbezorgd.nl').map(r => r.format), ['Strike day, still fed', 'Guess My Dish'], 'two per author, the newest');
  assert.ok(!ids.includes(oma));
  assert.deepEqual(refs.find(r => r.id === ns), { id: ns, author: 'NS', format: 'Ask The Stranger Next To You', line: 'Ask The Stranger Next To You explained.' });
});

test('the audience: vetto-brand\'s sheet when it exists, else the ICP and the accounts\' "For whom"', async () => {
  const acct = social.add({ name: 'Meme', platform: 'tiktok' });
  social.setPlan(typeof acct === 'object' ? acct.id : acct, { audience: 'students 18-24 who live on memes' });
  const a = await remix.audienceFor(null);
  if (fs.existsSync(new URL('../lib/audience.js', import.meta.url))) assert.ok(a.text, 'the sheet answers');
  else {
    assert.equal(a.source, 'cards');
    assert.match(a.text, /^No audience sheet yet: start from the ICP and Audience notes in the brand notes above\.\n- Meme account, for whom: students 18-24 who live on memes$/);
  }
  assert.equal(remix.sheetText('  a short sheet  '), 'a short sheet');
  assert.equal(remix.sheetText({ summary: 'Students in Amsterdam.', likes: { music: ['Charli xcx', 'Frenna'], films: 'A24' }, examples: [{ title: '#72 the chart' }] }),
    '- In short: Students in Amsterdam.\n- What they like: music: Charli xcx; Frenna; films: A24\n- From the Radar: #72 the chart');
  assert.equal(remix.sheetText(null), '');
});

test('the idea page: Next is "Remix it" (the one primary, with its cost); the Plan tab explains the three axes', async () => {
  const page = await get(`/ideas/${itemId}`);
  assert.match(page, /<h2 id="h-next">Remix it<\/h2><p>3 ways to make this trend ours: the brand, an odd mix, the audience\. About \$0\.05\.<\/p>/);
  assert.match(page, new RegExp(`<form method="post" action="/ideas/${itemId}/remix"><button class="primary" type="submit">Remix it</button></form>`));
  const tab = await get(`/ideas/${itemId}?tab=plan`);
  assert.match(tab, /<h2 id="h-remix">Remixes <button type="button" class="info"/);
  assert.match(tab, /Three ways to make this trend ours, never a copy: the brand, an odd mix, the audience\./);
  assert.equal((tab.match(/class="[^"]*\bprimary\b[^"]*"/g) || []).length, 1, 'one primary button: the Next card\'s; the section does not repeat it');
  assert.match(tab, /No plan yet\. Use a remix, or <a href="\/radar\/\d+#parts">plan it part by part<\/a> yourself\./);
  // From the save's own page, the remixes are one link away.
  assert.match(await get(`/radar/${itemId}`), new RegExp(`<a href="/ideas/${itemId}\\?tab=plan#remix">Or let Vetto remix it</a>: 3 ways to make it ours`));
});

test('"Remix it": one call, text only, with the trend, the brand, the audience, the far saves and the date; three cards come back', async () => {
  let release;
  hold = new Promise(r => { release = r; });
  const r = await post(`/ideas/${itemId}/remix`);
  assert.equal(r.to, `/ideas/${itemId}?tab=plan#remix`);
  assert.equal(remix.latest(itemId).status, 'pending');
  const waiting = await get(`/ideas/${itemId}?tab=plan`);
  assert.match(waiting, /<meta name="vetto-refresh" content="4">/);
  assert.match(waiting, /Vetto is writing 3 remixes/);
  hold = null;
  release();
  await until(() => remix.latest(itemId).status !== 'pending');
  const s = remix.latest(itemId);
  assert.equal(s.status, 'done', s.error);
  assert.deepEqual(s.remixes.map(x => x.axis), ['brand', 'odd', 'audience']);
  assert.equal(s.mode, 'real');

  const [c] = callsOf('remix');
  assert.equal(c.images, 0, 'text only: no frames are sent');
  assert.equal(c.body.output_config?.effort, 'medium');
  assert.match(c.prompt, /^You remix a TikTok trend the FeedMe team saved\./);
  assert.match(c.prompt, /A tool that is 70% right makes no difference; the difference is the other 30%\. So remix the trend, never copy it\./);
  assert.match(c.prompt, /- Format: Bigger-Than-Life Chart\. A tiny daily thing drawn as a huge serious chart\. Then the punchline\./);
  assert.match(c.prompt, /  0-2s · hook · the chart appears\n  2-8s · payoff · the line shoots up/);
  assert.match(c.prompt, /- Its hook: on screen "seeing buongiorno a tutti for the 1st time"/);
  assert.match(c.prompt, /THE AUDIENCE\nNo audience sheet yet: start from the ICP and Audience notes in the brand notes above\.\n- Meme account, for whom: students 18-24 who live on memes/);
  assert.match(c.prompt, new RegExp(`- #${ns} · NS · Ask The Stranger Next To You: Ask The Stranger Next To You explained\\.`));
  assert.match(c.prompt, /Today is \w+day, \d{1,2} \w+ \d{4}\./);
  assert.match(c.prompt, /- How common it is: 2 brands already use this format \(Fristi, Chart Co\): stay away from what they did\./, 'the study of the same video, and a save with two words of its name');
  assert.match(c.prompt, /- brand: the trend's structure plus FeedMe's own angle and story\./);
  assert.match(c.prompt, /- odd: the trend's structure plus one reference from far away/);
  assert.match(c.prompt, /- audience: start from the audience/);
  assert.doesNotMatch(c.prompt, /THE LAST REMIXES|THE TEAM'S NOTE/, 'a first set has nothing to move on from');
  const t = one(`SELECT task, ref_id FROM generations ORDER BY id DESC LIMIT 1`);
  assert.deepEqual({ ...t }, { task: 'remix', ref_id: itemId }, 'in the generation log, so its real cost can be averaged');

  const page = await get(`/ideas/${itemId}?tab=plan`);
  const cards = [...page.matchAll(/<li class="card fb-remix" id="remix-\d+-(\d)">([\s\S]*?)<\/li>/g)];
  assert.equal(cards.length, 3);
  assert.match(cards[0][2], /<span class="pill ">The brand<\/span>[\s\S]*<h3>Dinner decided, live<\/h3>\s*<p class="fb-remix-hook">“live: the group chat decided”<\/p>/);
  for (const [, , body] of cards) {
    for (const dt of ['Keeps', 'New', 'For', 'Why now']) assert.match(body, new RegExp(`<dt>${dt}</dt><dd>`), `${dt} on every card`);
    assert.match(body, /<summary>How original it is<\/summary>/);
    assert.match(body, /<button type="submit" >Use<\/button>/);
  }
  assert.match(cards[1][2], /An odd mix[\s\S]*<b>Built on:<\/b> Bloomberg market ticker/);
  assert.match(page, /Use writes its plan \(about \$0\.07\); it saves itself and shows under Plans\./);
  assert.match(page, /<label for="remix-note">Not quite\? Say what to change<\/label>/);
  assert.match(page, /<button type="submit">Try again · about \$0\.05<\/button>/);
  assert.match(page, /<h2 id="h-next">Pick one of 3 remixes<\/h2>/);
  assert.equal((page.match(/class="[^"]*\bprimary\b[^"]*"/g) || []).length, 1);
});

test('"Use": the remix is the team\'s message in the chat; the plan Claude writes saves itself and can be made', async () => {
  const s = remix.latest(itemId);
  const r = await post(`/ideas/${itemId}/remix/${s.id}/use`, { k: 1 });
  assert.equal(r.msg, 'Vetto is writing its plan. It shows under Plans and saves itself.');
  await until(() => item().chat_status !== 'pending');
  assert.equal(item().chat_status, 'done', item().chat_error);
  const msgs = adapt.messages(itemId);
  const asked = msgs.find(m => m.role === 'user');
  assert.deepEqual(asked.remix, { set: s.id, k: 1, axis: 'odd' });
  assert.equal(asked.text, ['Make this remix (an odd mix): The fridge stock market.', '- Keep from the trend: the rising chart, the sound, the caption on top',
    '- What is new: the chart is a Bloomberg ticker for the student fridge, crashing at 11pm', '- For: students in shared flats', '- Why now: exam weeks start; fridges empty',
    '- Hook: "fridge index hits an all-time low"', "Keep the trend's structure, beats and pace; the new part is what makes it ours."].join('\n'));
  const chat = callsOf('chat').at(-1);
  assert.match(chat.prompt, /Make this remix \(an odd mix\): The fridge stock market\./, 'Claude reads it as the team\'s request');
  const answer = msgs.find(m => m.role === 'assistant');
  assert.equal(answer.saved_as, 0, 'saved by itself, as the first adaptation');
  const saved = adapt.deepOf(JSON.parse(item().analysis))[0].x;
  assert.equal(saved.source, 'chat');
  assert.equal(saved.chat_message_id, answer.id);
  assert.equal(remix.latest(itemId).used[0].k, 1);

  const page = await get(`/ideas/${itemId}?tab=plan`);
  assert.match(page, /<li id="plan-a0">[\s\S]*Fridge index/);
  assert.ok(page.indexOf('id="plan-a0"') < page.indexOf('id="h-remix"'), 'the plans come first once there are some');
  assert.match(page, /<span class="pill ok">An odd mix · used<\/span>/);
  assert.match(page, new RegExp(`<a class="button quiet" href="/ideas/${itemId}\\?tab=plan#plan-a0">See its plan</a>`));
  assert.match(page, /<h2 id="h-next">Make “Fridge index”<\/h2>/, 'Make it as before, with the account');
  assert.match(page, new RegExp(`<form method="post" action="/radar/${itemId}/chat/${answer.id}/make">`));
});

test('"Try again" with a note: three new ones, moving on from the last; the earlier set folds; nothing is lost', async () => {
  answers.remix = { remixes: REMIXES.slice(0, 3).map(x => ({ ...x, title: `${x.title} 2` })) };
  const r = await post(`/ideas/${itemId}/remix`, { note: '  stranger, and for people over 30  ' });
  assert.equal(r.bad, false, r.msg);
  await until(() => remix.latest(itemId).status !== 'pending');
  const [newest, first] = remix.sets(itemId);
  assert.equal(newest.note, 'stranger, and for people over 30');
  const c = callsOf('remix').at(-1);
  assert.match(c.prompt, /THE LAST REMIXES \(the team did not take them as they are\)\n1\. \[brand\] Dinner decided, live: the rare event is a group chat agreeing on dinner, after one swipe \(hook "live: the group chat decided"\)/);
  assert.match(c.prompt, /THE TEAM'S NOTE: "stranger, and for people over 30"\nThe note wins over everything above\./);
  const page = await get(`/ideas/${itemId}?tab=plan`);
  assert.match(page, /After your note: “stranger, and for people over 30”/);
  assert.match(page, /<summary>Earlier remixes · 1 set<\/summary>[\s\S]*Dinner decided, live<\/h3>/);
  assert.equal(first.used.length, 1, 'the used one stays used');
  // Without a note, the next one still moves on from the last.
  await post(`/ideas/${itemId}/remix`);
  await until(() => remix.latest(itemId).status !== 'pending');
  assert.match(callsOf('remix').at(-1).prompt, /Write three new remixes, each different from the last ones\./);
});

test('refused in plain words: a study, an archived save, a second set while one is written, a long note, a Use while a plan is written', async () => {
  assert.throws(() => remix.start(studyId, 1), /An account study is read for its format only\./);
  assert.throws(() => remix.start(archived, 1), /This save is archived\. Bring it back first\./);
  assert.throws(() => remix.start(999999, 1), /This save does not exist\./);
  assert.throws(() => remix.start(itemId, 1, { note: 'x'.repeat(401) }), /Keep the note under 400 characters\./);
  const id = remix.start(itemId, 1);
  assert.throws(() => remix.start(itemId, 1), /Vetto is still writing the last remixes\./);
  assert.equal(remix.recover(), 1, 'a restart stops it, so Try again works again');
  assert.equal(remix.get(id).error, 'Interrupted by a restart. Try again.');
  const page = await get(`/ideas/${itemId}`);
  assert.match(page, /<h2 id="h-next">Make “Fridge index”<\/h2>/, 'an open plan stays the next step');

  const s = remix.sets(itemId).find(x => x.status === 'done');
  run(`UPDATE radar_items SET chat_status = 'pending' WHERE id = ?`, itemId);
  const r = await post(`/ideas/${itemId}/remix/${s.id}/use`, { k: 0 });
  assert.equal(r.msg, 'Claude is still answering the last message.');
  assert.equal(r.bad, true);
  assert.match(await get(`/ideas/${itemId}?tab=plan`), /<button type="submit" disabled>Use<\/button>/);
  run(`UPDATE radar_items SET chat_status = 'done' WHERE id = ?`, itemId);
  assert.equal((await post(`/ideas/${itemId}/remix/${s.id}/use`, { k: 9 })).msg, 'This remix does not exist.');
  assert.equal((await post(`/ideas/${studyId}/remix/${s.id}/use`, { k: 0 })).msg, "These remixes are not this save's.");
});

test('the next step names every wait and every stop: remixes being written, a plan being written, a plan that stopped', () => {
  const fresh = saveOf({ author: 'New' });
  const step = () => ideas.nextFor(ideas.idea(fresh));
  assert.equal(step().label, 'Remix it');
  const id = remix.start(fresh, 1);
  assert.deepEqual([step().label, step().quiet], ['Vetto is writing 3 remixes', true]);
  run(`UPDATE remix_sets SET status = 'error', error = 'Claude: no answer in 3 minutes' WHERE id = ?`, id);
  assert.deepEqual([step().label, step().why, step().button], ['The remixes stopped', 'Claude: no answer in 3 minutes Again: about $0.05.', 'Try again']);
  run(`UPDATE radar_items SET chat_status = 'pending' WHERE id = ?`, fresh);
  assert.equal(step().label, 'Vetto is writing the plan');
  run(`UPDATE radar_items SET chat_status = 'error', chat_error = 'Claude did not return valid JSON.' WHERE id = ?`, fresh);
  assert.deepEqual([step().label, step().button, step().href], ['The plan stopped', 'Ask again', `/radar/${fresh}#chat`]);
  assert.equal(ideas.nextFor(ideas.idea(studyId)).label, 'Plan it part by part', 'a study keeps the parts');
  assert.ok(!all('SELECT * FROM remix_sets WHERE radar_item_id = ?', studyId).length);
});
