// Brand brain suggestions as a difference (Option B, 8 Oct 2026; vetto-brand text.md §4.3): "N suggestions · Review" at
// the top; in Review each suggestion shows only what it adds and what it takes out; Use / Edit / Dismiss work as before,
// and Use still writes the whole text.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const db = await import('../lib/db.js');
const { one, run } = db;
const view = await import('../lib/brandview.js');
const proposals = await import('../lib/proposals.js');
const { createApp } = await import('../server.js');

let server, base;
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
});
after(() => server.close());
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const ruleOf = section => one('SELECT * FROM brand_rules WHERE section = ? ORDER BY position LIMIT 1', section);
const card = (page, id) => { const at = page.indexOf(`id="proposal-${id}"`); return page.slice(at, page.indexOf('</article>', at)); };

const ICP = `Jane, 19, student. Goal: discover new places. What helps: the swipe.
Andrew, 21, junior. Goal: order fast. What helps: group orders, offer pop-ups. (Source: FeedMe Brand deck.)`;

test('the difference: what stays folds into one line, a sentence that changes shows its words, a rewrite is out then in', () => {
  assert.deepEqual(view.sentences('"Stop scrolling. Just eat." It stands as is. (Source: FeedMe Brand deck.)'),
    ['"Stop scrolling. Just eat."', 'It stands as is.', '(Source: FeedMe Brand deck.)'], 'no break inside quotes; the source on its own');
  const added = view.diffText(ICP, `${ICP}\nAll three live in the Netherlands. A piece speaks to one of them.`);
  assert.deepEqual(added, [{ op: 'ctx', text: 'What helps: group orders, offer pop-ups.' }, { op: 'add', text: 'All three live in the Netherlands.' }, { op: 'add', text: 'A piece speaks to one of them.' }],
    'only the new sentences, after the last one that stays (not the source note)');
  const changed = view.diffText('We are fun. We laugh at situations, not at people. That is all.', 'We are fun. We laugh at situations, not at people: the fridge, the group chat. That is all.');
  assert.deepEqual(changed, [{ op: 'ctx', text: 'We are fun.' }, { op: 'chg', text: 'We laugh at situations, not at people: the fridge, the group chat.',
    parts: [{ op: 'eq', text: 'We laugh at situations, not at' }, { op: 'del', text: 'people.' }, { op: 'add', text: 'people: the fridge, the group chat.' }] }]);
  const rewrite = view.diffText('From the three ICPs: (1) finding food takes minutes (Jane) → Indecision; (2) office lunch (Nico) → Other; (3) group orders (Andrew) → Group chat chaos.',
    'We talk about choosing food. (1) Jane: Indecision.');
  assert.deepEqual(rewrite.map(x => x.op), ['del', 'add', 'add'], 'a long sentence rewritten into short ones');
  assert.deepEqual(view.diffText('Same. Text.', 'Same. Text.'), []);
  assert.equal(view.diffText('', 'New text.')[0].op, 'add');
});

test('examples: a new Yes or No is added, with the No reason as a label; a longer one shows only its new words', () => {
  assert.deepEqual(view.diffExample('No', '', '"Perfect for students!" (Any app could post it. It narrows the audience to students.)'),
    [{ op: 'add', label: 'No', text: '"Perfect for students!"', reason: 'Any app could post it. It narrows the audience to students.', tag: 'Narrows the audience' }]);
  assert.deepEqual(view.diffExample('Yes', 'a · b', 'a · b · c'), [{ op: 'chg', label: 'Yes', text: 'a · b · c', parts: [{ op: 'eq', text: 'a · b' }, { op: 'add', text: '· c' }] }]);
  assert.deepEqual(view.diffExample('Yes', 'same', 'same'), []);
  assert.deepEqual(view.diffExample('Yes', 'kept', ''), [], 'an empty suggested example keeps the entry\'s own');
  assert.equal(view.suggestionSource({ source: 'audit, 5 Oct 2026', evidence: 'From the Brand deck. Confidence: high.' }), 'Brand deck review, 5 Oct · High confidence');
  assert.equal(view.suggestionSource({ source: 'learned from your choices', evidence: '' }), 'From your choices');
});

test('the page: "N suggestions · Review" on top, a line under the entry, the card with only the difference', async () => {
  const icp = ruleOf('ICP: who we talk to') || { id: Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (1, 90, 'ICP: who we talk to', '', 'to confirm')`).lastInsertRowid) };
  run('UPDATE brand_rules SET rule = ?, yes_example = ?, no_example = ? WHERE id = ?', ICP, '', '', icp.id);
  const p = proposals.propose({ ruleId: icp.id, text: `${ICP}\nAll three live in the Netherlands.`, yes: 'lunch break: 30 min. office group swipe, one order.',
    no: '"Perfect for students on a budget!" (Any app could post it. It narrows the audience to students.)', why: 'A guess: from the deck.',
    evidence: 'From the Brand deck and the facts confirmed on 4 and 5 Oct 2026. Confidence: high.', source: proposals.AUDIT_SOURCE });
  const n = proposals.pending().length;
  const page = (await get('/brand?g=who')).text;
  assert.match(page, new RegExp(`<div class="bb-review"><p><b>${n} suggestions?</b></p><a class="button primary" href="/brand\\?g=review">Review</a></div>`));
  assert.match(page, new RegExp(`<a href="/brand\\?g=review" data-g="review" ><span class="t">Suggestions</span><span class="dot" aria-hidden="true"></span><span class="n">${n}</span></a>`));
  const who = page.slice(page.indexOf('data-group="who"'), page.indexOf('<section class="bb-group"', page.indexOf('data-group="who"') + 10));
  assert.match(who, new RegExp(`1 suggestion\\s*<a href="/brand\\?g=review#proposal-${p}">Review</a>`), 'one line under the entry');
  assert.doesNotMatch(who, /All three live in the Netherlands/, 'no suggestion text in the group');

  const review = (await get('/brand?g=review')).text;
  assert.doesNotMatch(review, /<div class="bb-review">/, 'no Review bar in Review');
  const c = card(review, p);
  assert.match(c, /<h3><a href="\/brand\?g=who#rule-\d+">Audience<\/a><\/h3><span class="muted">Who we talk to<\/span>/);
  assert.match(c, /Brand deck review, 5 Oct · High confidence/);
  assert.match(c, /<div class="bb-note">A guess: from the deck\. Based on: From the Brand deck/, 'why and evidence under the "i"');
  assert.match(c, /<p class="ctx"><span class="sr-only">Unchanged: <\/span><span>What helps: group orders, offer pop-ups\.<\/span><\/p>/);
  assert.match(c, /<p class="add"><span class="sr-only">Added: <\/span><span><ins>All three live in the Netherlands\.<\/ins><\/span><\/p>/);
  assert.match(c, /<span class="k">No<\/span><span><ins>&quot;Perfect for students on a budget!&quot;<\/ins> <span class="pill">Narrows the audience/);
  assert.doesNotMatch(c, /discover new places|Goal: order fast/, 'what stays is not repeated');
  assert.doesNotMatch((await get('/brand?g=review', 2)).text, /bb-sugg|name="do"/, 'Alina has no cards');

  // Use still writes the whole text, as before, and goes to the next suggestion.
  const r = await post(`/brand/proposals/${p}`, { do: 'use' });
  const at = decodeURIComponent(r.headers.get('location'));
  const after = one('SELECT * FROM brand_rules WHERE id = ?', icp.id);
  assert.equal(after.rule, `${ICP}\nAll three live in the Netherlands.`);
  assert.equal(after.status, 'to confirm');
  const next = proposals.pending()[0];
  assert.match(at, next ? new RegExp(`^/brand\\?g=review&ok=Used\\..*#proposal-\\d+$`) : /^\/brand\?g=who&ok=Used\./);
});

test('Dismiss and Edit from Review come back to the next suggestion; the last one goes back to its entry', async () => {
  for (const x of proposals.pending()) proposals.dismiss(x.id, 1);
  const voice = ruleOf('Voice');
  const a = proposals.propose({ ruleId: voice.id, yes: 'no thoughts just swiping', source: 'test' });
  const b = proposals.propose({ ruleId: voice.id, text: `${voice.rule} Hooks of 5-8 words.`, source: 'test' });
  assert.match(decodeURIComponent((await post(`/brand/proposals/${a}`, { do: 'dismiss' })).headers.get('location')), new RegExp(`^/brand\\?g=review&ok=Dismissed\\.&why=\\d+#proposal-${b}$`), 'and "Why? (optional)" (lib/taste.js)');
  const form = { g: 'sound', from_proposal: String(b), [`section_${voice.id}`]: 'Voice', [`rule_${voice.id}`]: `${voice.rule} Hooks of 5 to 8 words.`,
    [`yes_${voice.id}`]: voice.yes_example, [`no_${voice.id}`]: voice.no_example, [`status_${voice.id}`]: voice.status };
  const r = await post('/brand', form);
  assert.match(decodeURIComponent(r.headers.get('location')), new RegExp(`^/brand\\?g=sound&ok=Saved as version \\d+#rule-${voice.id}$`), 'none left: back to the entry');
  assert.equal(proposals.get(b).decided_how, 'edit');
  assert.doesNotMatch((await get('/brand')).text, /bb-review|data-g="review"/, 'nothing waits: no Review');
});
