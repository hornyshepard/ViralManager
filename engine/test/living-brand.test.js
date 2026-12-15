// The living Brand brain (5 Oct 2026: the brand is found over time; people decide and always have a veto; 7 Oct: no
// rules, only precedents): every entry has a strength (Strong precedent, Experiment, Open, Didn't work), suggestions wait
// under their entry to be used, edited or dismissed (lib/proposals.js), and what the team chose (lib/decisions.js) reaches
// the prompts as preference and becomes suggestions only when a person clicks. Claude is simulated (real mode, fake
// answers), so the prompts can be read.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-living-brand-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', CLAUDE_MODEL: 'claude-sonnet-5', CLOUDFLARE_API_TOKEN: '',
  CLOUDFLARE_ACCOUNT_ID: '',
});

// ---------------------------------------------------------------- the fake Claude
const calls = [];
let suggestAnswer = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
  const body = JSON.parse(opts.body);
  const content = body.messages[0].content;
  const prompt = Array.isArray(content) ? content.at(-1).text : content;
  calls.push(prompt);
  const answer = /Propose at most \d+ updates to the rulebook/.test(prompt) ? suggestAnswer
    : /THE TEAM'S CHAT/.test(prompt) ? { reply: 'ok', plan: null, needs: [] } : /paid ad concepts/.test(prompt) ? { ads: [] } : [];
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn',
    usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
};

const db = await import('../lib/db.js');
const { one, all, run } = db;
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const proposals = await import('../lib/proposals.js');
const decisions = await import('../lib/decisions.js');
const jobs = await import('../lib/jobs.js');
const { strengthLabel, LEAD } = await import('../routes/brand.js');

let server, base, editorUid;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
  (await import('../lib/db.js')).run("UPDATE memberships SET role = 'viewer' WHERE user_id = 2");   // Alina reads: owners and editors edit the Brain now (Dec 2026), a viewer reads only
  // an editor who is not an approver: edits the Brain, but does not spend
  const db = await import('../lib/db.js');
  const uid = Number(db.run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Eddie', 'member', 'tok-eddie', CURRENT_TIMESTAMP)`).lastInsertRowid);
  db.run('INSERT INTO memberships (user_id, brand_id, role, approver, api_token) VALUES (?, 1, \'editor\', 0, ?)', uid, 'm-eddie');
  await (await import('../lib/auth.js')).setPassword(uid, 'test-password-only');
  cookies[uid] = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  editorUid = uid;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const waitFor = async (fn, ms = 3000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const ruleOf = section => one('SELECT * FROM brand_rules WHERE section = ? ORDER BY position LIMIT 1', section);

test('the labels: every entry shows its strength, in the prompts\' words, and the database keeps its values', async () => {
  assert.deepEqual(['to confirm', 'to fill', 'to create', 'ok', 'fixed', 'did not work', ''].map(strengthLabel),
    ['Experiment', 'Open', 'Open', 'Strong precedent', 'Strong precedent', "Didn't work", 'Open']);
  const page = (await get('/brand')).text;
  assert.ok(page.includes(LEAD), 'the plain line at the top');
  assert.match(page, /<option value="to fill" selected>Open<\/option>/, 'a "to fill" row keeps its value');
  assert.match(page, /<option value="fixed" selected>Strong precedent<\/option>/, 'a "fixed" row keeps its value');
  assert.match(page, /<option value="did not work" >Didn&#39;t work<\/option>/, 'a precedent can be marked as one that did not work');
  assert.doesNotMatch(page, /st-to-confirm|st-to-fill|st-to-create|Not filled yet/, 'nothing pushes to confirm or fill');
  assert.doesNotMatch(page, />to confirm<|>to fill<|>to create</);
  assert.doesNotMatch(page, /Trying|Agreed for now|rulebook|Rulebook|Add a rule\b/, 'precedents, not rules');
  assert.match(page, /<h1 class="">Core<\/h1>/, 'one name: the Brand brain');
  assert.match(page, /<a class="button" href="\/brand\/book">Brand book<\/a>/, 'and the Brand book one link away');
  const home = (await get('/')).text;
  assert.doesNotMatch(home, /no "to fill"|st-to-/);
});

test('the 5 Oct proposals: no button any more; loadAudit loads them once and matches their entries', async () => {
  assert.equal(one('SELECT COUNT(*) n FROM brand_proposals').n, 0, 'nothing is loaded at start-up');
  assert.doesNotMatch((await get('/brand')).text, /Load the 5 Oct proposals|proposals\/load/, 'the old button is gone');
  assert.equal((await post('/brand/proposals/load')).status, 404, 'and so is its route');
  const rows = JSON.parse(fs.readFileSync(proposals.AUDIT_FILE, 'utf8')).rows;
  assert.ok(proposals.loadAudit().added > 10);
  const loaded = all('SELECT * FROM brand_proposals');
  assert.ok(loaded.length > 10);
  assert.ok(loaded.every(p => p.source === proposals.AUDIT_SOURCE && p.status === 'pending' && p.rule_id));
  assert.equal(loaded.length + rows.filter(x => !ruleOf(x.section)).length, rows.length, 'a row with no rule here is skipped');
  const voice = loaded.find(p => p.rule_id === ruleOf('Voice').id);
  assert.equal(voice.text, rows.find(x => x.section === 'Voice').rule);
  const offer = loaded.find(p => p.rule_id === ruleOf('Offer: proof').id);
  assert.equal(offer.text, '', 'a confirmed Offer row keeps its text: only examples are proposed');
  assert.deepEqual(proposals.loadAudit(), { added: 0, skipped: 0, already: true }, 'run once');
  assert.equal(one('SELECT COUNT(*) n FROM brand_proposals').n, loaded.length);
  assert.doesNotMatch((await get('/brand')).text, /Load the 5 Oct proposals/);
});

test('a suggestion shows as one line under its entry and as a card in Review; Use writes it as an experiment with a new version, never "ok"', async () => {
  const rule = ruleOf('Offer: proof');
  run(`UPDATE brand_rules SET rule = 'Real numbers only.', status = 'ok' WHERE id = ?`, rule.id);
  const p = proposals.pending().find(x => x.rule_id === rule.id);
  const page = (await get('/brand')).text;
  const block = page.slice(page.indexOf(`id="rule-${rule.id}"`), page.indexOf('</article>', page.indexOf(`id="rule-${rule.id}"`)));
  assert.match(block, new RegExp(`1 suggestion\\s*<a href="/brand\\?g=review#proposal-${p.id}">Review</a>`), 'one line under the entry');
  const review = (await get('/brand?g=review')).text;
  const card = review.slice(review.indexOf(`id="proposal-${p.id}"`), review.indexOf('</article>', review.indexOf(`id="proposal-${p.id}"`)));
  assert.ok(card.includes(`<form method="post" action="/brand/proposals/${p.id}" class="s-acts">`) && card.includes('name="do" value="use"')
    && card.includes(`/brand?edit=${p.id}`) && card.includes('name="do" value="dismiss"'), 'Use, Edit and Dismiss on its card');
  assert.doesNotMatch((await get('/brand?g=review', 2)).text, /value="use"/, 'only Dumitru decides');
  const v = db.brandVersion();
  const r = await post(`/brand/proposals/${p.id}`, { do: 'use' });
  assert.match(decodeURIComponent(r.headers.get('location')), /as an experiment/);
  const after = one('SELECT * FROM brand_rules WHERE id = ?', rule.id);
  assert.equal(after.status, 'to confirm', 'an "ok" rule is Trying again: a proposal never sets "ok"');
  assert.equal(after.rule, 'Real numbers only.', 'an empty proposed text keeps the rule');
  assert.equal(after.yes_example, p.yes_example);
  assert.ok(db.brandVersion() > v, 'a new rulebook version, as Save makes');
  assert.ok(JSON.parse(one('SELECT snapshot FROM brand_versions ORDER BY id DESC LIMIT 1').snapshot).some(x => x.yes_example === p.yes_example));
  assert.equal(proposals.get(p.id).status, 'used');
  assert.equal(proposals.get(p.id).decided_by, 1);
  assert.throws(() => proposals.use(p.id), /already used/);
  // On every path: a new section too, and never "ok".
  const id = proposals.propose({ section: 'Moments: exam week', text: 'We show up in exam week.', source: 'test' });
  const made = proposals.use(id, 1);
  assert.equal(one('SELECT status FROM brand_rules WHERE id = ?', made.ruleId).status, 'to confirm');
  for (const s of all('SELECT status FROM brand_proposals')) assert.ok(['pending', 'used', 'dismissed'].includes(s.status));
});

test('Edit puts the words in the rule\'s form, and a person\'s own save decides the status', async () => {
  const rule = ruleOf('Humour');
  const p = proposals.pending().find(x => x.rule_id === rule.id);
  const page = (await get(`/brand?edit=${p.id}`)).text;
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  assert.ok(page.includes(`>${esc(p.text)}</textarea>`), 'the proposed text is in the form');
  assert.ok(page.includes(`name="from_proposal" value="${p.id}"`));
  assert.equal(proposals.get(p.id).status, 'pending', 'opening the editor changes nothing');
  const form = {};
  for (const r of all('SELECT * FROM brand_rules')) Object.assign(form, { [`section_${r.id}`]: r.section, [`rule_${r.id}`]: r.rule, [`yes_${r.id}`]: r.yes_example, [`no_${r.id}`]: r.no_example, [`status_${r.id}`]: r.status });
  Object.assign(form, { [`rule_${rule.id}`]: `${p.text} Edited by hand.`, [`status_${rule.id}`]: 'ok', from_proposal: String(p.id) });
  await post('/brand', form);
  const after = one('SELECT * FROM brand_rules WHERE id = ?', rule.id);
  assert.equal(after.rule, `${p.text} Edited by hand.`);
  assert.equal(after.status, 'ok', 'only a person\'s own edit makes a rule "ok"');
  assert.equal(proposals.get(p.id).status, 'used');
});

test('Dismiss marks it dismissed and leaves the rule as it was', async () => {
  const rule = ruleOf('Trait 1');
  const before = { ...one('SELECT * FROM brand_rules WHERE id = ?', rule.id) };
  const p = proposals.pending().find(x => x.rule_id === rule.id);
  assert.equal((await post(`/brand/proposals/${p.id}`, { do: 'dismiss' }, 2)).status, 403);
  await post(`/brand/proposals/${p.id}`, { do: 'dismiss' });
  assert.equal(proposals.get(p.id).status, 'dismissed');
  assert.deepEqual({ ...one('SELECT * FROM brand_rules WHERE id = ?', rule.id) }, before);
  assert.throws(() => proposals.dismiss(p.id), /already dismissed/);
  assert.throws(() => proposals.propose({ ruleId: rule.id, source: 'test' }), /a text or an example/);
  const demo = proposals.propose({ ruleId: rule.id, yes: '[demo] a line', source: 'test' });
  assert.throws(() => proposals.use(demo), /Demo text never goes into the brand brain/);
});

// ---------------------------------------------------------------- what the team chose
function fixtures() {
  const analysis = { format_name: 'POV', adaptations: [
    { title: 'Group swipe at lunch', hook: 'group swipes, one order', deep: true, route: 'film', timed_beats: [{ t: '0-2s', on_screen: 'who picks lunch?' }] },
    { title: 'Surprise me at 3am', hook: 'let surprise me pick', deep: true, route: 'original' },
  ] };
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, title, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 't', ?, 'done')`, JSON.stringify(analysis)).lastInsertRowid);
  run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, status, auto) VALUES (1, 'generate', ?, 0, 'auto shot list', 'draft', 1)`, item);
  run(`INSERT INTO productions (brand_id, kind, upload_kind, radar_item_id, adaptation, title, status, created_by) VALUES (1, 'upload', 'video', ?, 1, 'Surprise me at 3am', 'done', 1)`, item);
  const posted = Number(run(`INSERT INTO productions (brand_id, kind, upload_kind, radar_item_id, adaptation, title, status, created_by, tiktok_video_id) VALUES (1, 'upload', 'video', ?, 0, 'Group swipe at lunch', 'done', 2, '7412345678901234567')`, item).lastInsertRowid);
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, shares) VALUES (1, ?, 'tiktok', 2000, 30)`, posted);
  run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, status, brief, slides) VALUES (1, 'carousel', ?, 0, 'Lunch carousel', 'done', ?, ?)`, item,
    JSON.stringify(analysis.adaptations[0]), JSON.stringify([{ text: 'who decides lunch today?' }]));
  run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, user_id, text) VALUES (1, ?, 'user', 1, 'keep the original footage, just new words')`, item);
  run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan, saved_as) VALUES (1, ?, 'assistant', 'done', ?, 1)`, item, JSON.stringify({ title: 'Surprise me at 3am' }));
  const sprint = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (1, 1, 'Choosing is the hard part.')`).lastInsertRowid);
  const yes = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status) VALUES (1, ?, 'feed me pls, thanks', 'claude', 'brand_ok')`, sprint).lastInsertRowid);
  const no = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status) VALUES (1, ?, 'order food fast', 'claude', 'brand_no')`, sprint).lastInsertRowid);
  run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, reason) VALUES (1, ?, 1, 1, 1, '')`, yes);
  run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, reason) VALUES (1, ?, 1, 1, 0, 'too generic, any app could post it')`, no);
  run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status) VALUES (1, ?, '[demo] Hook 1', 'demo', 'brand_no')`, sprint);
  // The overrides table belongs to lib/overrides.js; it is read only when it is there.
  db.db.exec('CREATE TABLE IF NOT EXISTS overrides (id INTEGER PRIMARY KEY, kind TEXT, ref_id INTEGER, user_id INTEGER, note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
  run(`INSERT INTO overrides (brand_id, kind, ref_id, user_id, note) VALUES (1, 'ai_label', ?, 1, 'it is our own drawing')`, posted);
  return { item, posted, sprint };
}
let fx;

test('teamChoices reads the real choices: developed, saved, written, judged, edited, overridden, posted', () => {
  assert.equal(decisions.teamChoices(), '', 'nothing chosen yet, nothing in the prompt');
  fx = fixtures();
  const t = decisions.teamChoices();
  assert.ok(t.length > 0 && t.length <= decisions.MAX_CHARS);
  assert.match(t, /They developed: "Group swipe at lunch" as a carousel and their own footage; "Surprise me at 3am" as the original video/);
  assert.doesNotMatch(t, /auto shot list/, 'a shot list written automatically is not a choice');
  assert.match(t, /They saved from the chat: "Surprise me at 3am"/);
  assert.match(t, /They wrote in the chat: "keep the original footage, just new words"/);
  assert.match(t, /Gate 1: rejected "order food fast" because too generic, any app could post it; passed "feed me pls, thanks"/);
  assert.match(t, /They changed the words: changed "who picks lunch\?" to "who decides lunch today\?" on a carousel/);
  assert.match(t, /They went past warnings: "ai label" warning: it is our own drawing/);
  assert.match(t, /They posted: "Group swipe at lunch" \(2,000 views, share rate 1\.50%\)/);
  assert.doesNotMatch(t, /\[demo\]/);
  for (let i = 0; i < 12; i++) run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, user_id, text) VALUES (1, ?, 'user', 1, ?)`, fx.item, `a long request ${'x'.repeat(1900)}`);
  assert.ok(decisions.teamChoices({ limit: 12 }).length <= decisions.MAX_CHARS, 'it stays under 1,200 characters');
  run(`DELETE FROM adapt_messages WHERE text LIKE 'a long request%'`);
});

test('the main prompts carry the team choices as preference, filled by their callers', async () => {
  const t = decisions.teamChoices();
  assert.equal((await jobs.sprintInputs(one('SELECT * FROM sprints WHERE id = ?', fx.sprint))).teamChoices, t, 'concepts and lines get it from jobs.js');
  calls.length = 0;
  const sprint = { number: 1, core_message: 'c', hypothesis: 'h', angles: '["a"]' };
  const item = { id: fx.item, url: 'u', platform: 'tiktok' };
  const analysis = { format_name: 'POV', adaptations: [] };
  await claude.generateConcepts({ sprint, rules: {}, angles: ['a'], brand: '- Voice: lowercase', radar: [], teamChoices: t });
  await claude.writeLines({ sprint, brand: '- Voice: lowercase', teamChoices: t });
  await claude.adaptChat({ item, analysis, brand: '- Voice: lowercase', teamChoices: t, messages: [{ role: 'user', name: 'Dumitru', text: 'make it' }] });
  await claude.suggestAds({ brand: '- Voice: lowercase', unit: 'a unit', teamChoices: t });
  await claude.writeVariants({ brand: '- Voice: lowercase', axis: 'caption', parent: { title: 'p', beats: [{ start: 0.2, end: 2, text: 'x' }] }, duration: 10, teamChoices: t });
  assert.equal(calls.length, 5);
  for (const p of calls) {
    assert.ok(p.includes(`RECENT TEAM CHOICES (follow their direction; these are preferences, not rules):\n${t}`));
    assert.ok(p.indexOf('RECENT TEAM CHOICES') > p.indexOf('FeedMe brand brain'), 'after the brand brain, which still comes first');
  }
  calls.length = 0;
  await claude.writeLines({ sprint, brand: '- Voice: lowercase' });
  assert.doesNotMatch(calls[0], /RECENT TEAM CHOICES/, 'no section without choices');
});

test('"What we\'re learning" lists the patterns with links, and the suggest button makes proposals with their evidence', async () => {
  const page = (await get('/brand')).text;
  assert.match(page, /What we're learning/);
  assert.match(page, /Gate 1: 1 yes, 1 no\. Why no: too generic, any app could post it\./);
  assert.match(page, new RegExp(`<a href="/productions/${fx.posted}">Best share rate so far: &quot;Group swipe at lunch&quot; \\(2,000 views, share rate 1\\.50%\\)\\.</a>`));
  assert.match(page, /Suggest updates from our choices/);
  assert.match(page, /One Claude call, about \$0\.05\./, 'the cost before the click');
  assert.doesNotMatch((await get('/brand', 2)).text, /Suggest updates from our choices/);
  assert.equal((await post('/brand/suggest', {}, 2)).status, 403, 'only Dumitru spends');
  assert.doesNotMatch((await get('/brand', editorUid)).text, /Suggest updates from our choices/, 'an editor who is not an approver has no paid button');
  assert.equal((await post('/brand/suggest', {}, editorUid)).status, 403, 'an editor who is not an approver does not spend either');

  const voice = ruleOf('Voice');
  const before = { ...one('SELECT * FROM brand_rules WHERE id = ?', voice.id) };
  suggestAnswer = [
    { rule_id: voice.id, section: 'Voice', text: '', yes: 'who decides lunch today?', no: 'order food fast (any app could post it)', why: 'They rewrote the hook as a question.', evidence: 'changed "who picks lunch?" to "who decides lunch today?"' },
    { rule_id: null, section: 'Moments: the 3am order', text: 'We show up at 3am.', yes: '', no: '', why: 'They made it twice.', evidence: 'developed "Surprise me at 3am"' },
    { rule_id: voice.id, section: 'Voice', text: 'no evidence', yes: '', no: '', why: 'w', evidence: '' },
    ...Array.from({ length: 4 }, (_, i) => ({ rule_id: voice.id, section: 'Voice', yes: `extra ${i}`, why: 'w', evidence: 'e' })),
  ];
  calls.length = 0;
  const r = await post('/brand/suggest');
  assert.match(decodeURIComponent(r.headers.get('location')), /Claude is reading your choices/);
  await waitFor(() => !proposals.suggestState().running);
  assert.equal(calls.length, 1, 'one Claude call');
  assert.match(calls[0], /RECENT TEAM CHOICES/);
  assert.match(calls[0], new RegExp(`#${voice.id} Voice \\[`), 'the rulebook, with its ids');
  assert.match(calls[0], /do not propose a dismissed one again/);
  const made = all(`SELECT * FROM brand_proposals WHERE source = ? ORDER BY id`, proposals.LEARNED_SOURCE);
  assert.equal(made.length, 4, 'at most 5 kept by Claude\'s cleaning, and one without evidence dropped');
  assert.ok(made.every(p => p.evidence && p.status === 'pending'));
  assert.equal(made[0].rule_id, voice.id);
  assert.equal(made[1].rule_id, null);
  assert.equal(made[1].section, 'Moments: the 3am order');
  assert.deepEqual({ ...one('SELECT * FROM brand_rules WHERE id = ?', voice.id) }, before, 'nothing changes until a person uses one');
  const after = (await get('/brand?g=review')).text;
  assert.match(after, /who decides lunch today\?/);
  assert.match(after, /<h3>Moments: the 3am order<\/h3><span class="muted">New precedent<\/span>/, 'a new precedent is a card in Review');
  assert.match(after, /The last try added 4 suggestions\./);
});

test('in demo mode the suggestion costs nothing and its placeholder never reaches the rulebook', async () => {
  const { modes } = await import('../lib/config.js');
  const was = modes.claude;
  modes.claude = 'demo';
  try {
    calls.length = 0;
    const n = await proposals.suggest();
    assert.equal(calls.length, 0, 'no call');
    assert.equal(n, 1);
    const p = one(`SELECT * FROM brand_proposals WHERE yes_example LIKE '[demo]%' ORDER BY id DESC LIMIT 1`);
    assert.throws(() => proposals.use(p.id), /Demo text/);
  } finally { modes.claude = was; }
});
