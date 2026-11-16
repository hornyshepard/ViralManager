// Short summaries on the Brand brain (Option B, 8 Oct 2026; vetto-brand text.md §4.1-4.2): 20 words or fewer per long
// entry, only as suggestions Dumitru uses one at a time. A summary is display only: the entry's text, its strength, the
// versions and the prompts stay as they are; the page says when the text changed after it.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const db = await import('../lib/db.js');
const { one, all, run } = db;
const { DATA_DIR } = await import('../lib/config.js');
const proposals = await import('../lib/proposals.js');
const script = await import('../scripts/brand-summaries.js');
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
  // The live brand brain's long entries, as on 8 Oct (the seed has only some of them).
  let pos = one('SELECT MAX(position) AS p FROM brand_rules').p;
  for (const s of ['Positioning', 'Personality: the brand as a person', 'Big idea', 'ICP: who we talk to', 'Content: test and scale']) {
    if (!one('SELECT id FROM brand_rules WHERE section = ?', s)) run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (1, ?, ?, ?, 'to confirm')`, ++pos, s, `${s}: the long text. (Source: FeedMe Brand deck.)`);
  }
});
after(() => server.close());
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const ruleOf = section => one('SELECT * FROM brand_rules WHERE section = ? ORDER BY position LIMIT 1', section);
const entry = (page, id) => { const at = page.indexOf(`id="rule-${id}"`); return page.slice(at, page.indexOf('</article>', at)); };
const card = (page, id) => { const at = page.indexOf(`id="proposal-${id}"`); return page.slice(at, page.indexOf('</article>', at)); };
const dbFile = path.join(DATA_DIR, 'engine.db');

test('the 7 summaries: 20 words or fewer each; the script adds them once, as suggestions, with a backup and a dry run', () => {
  const s = script.loadSummaries();
  assert.equal(s.rows.length, 7);
  assert.ok(s.rows.every(r => r.summary.split(/\s+/).length <= 20 && !/\b(never|must)\b/i.test(r.summary)), 'short, and no rule words');
  const dry = script.apply(dbFile, s, { brand: 'feedme', dryRun: true });
  assert.equal(dry.added, 0);
  assert.equal(dry.steps.filter(x => !x.skip).length, 7);
  const rulesBefore = all('SELECT id, section, rule, yes_example, no_example, status FROM brand_rules ORDER BY id');
  const v = db.brandVersion();
  const res = script.apply(dbFile, s, { brand: 'feedme' });
  assert.equal(res.added, 7);
  assert.ok(fs.existsSync(res.backup), 'a backup first');
  assert.equal(script.apply(dbFile, s, { brand: 'feedme' }).added, 0, 'run again: nothing twice');
  const made = all(`SELECT * FROM brand_proposals WHERE kind = 'summary' ORDER BY id`);
  assert.equal(made.length, 7);
  assert.ok(made.every(p => p.status === 'pending' && p.rule_id && p.source === 'vetto-brand, 8 Oct 2026'));
  assert.deepEqual(all('SELECT id, section, rule, yes_example, no_example, status FROM brand_rules ORDER BY id'), rulesBefore, 'no entry changes');
  assert.equal(db.brandVersion(), v, 'no new version');
  assert.throws(() => proposals.propose({ ruleId: ruleOf('Voice').id, text: Array(21).fill('word').join(' '), source: 'test', kind: 'summary' }), /20 words or fewer/);
  assert.throws(() => proposals.propose({ section: 'New', text: 'A line.', source: 'test', kind: 'summary' }), /an entry that exists/);
});

test('in Review: a summary is a card of its own; Use puts it on the page and changes nothing else', async () => {
  const icp = ruleOf('ICP: who we talk to');
  const p = one(`SELECT * FROM brand_proposals WHERE kind = 'summary' AND rule_id = ?`, icp.id);
  const c = card((await get('/brand?g=review')).text, p.id);
  assert.match(c, /<h3><a href="\/brand\?g=who#rule-\d+">Audience<\/a><\/h3><span class="muted">Summary for the page<\/span>/);
  assert.match(c, /Vetto, 8 Oct/);
  assert.match(c, /<p class="add"><span class="sr-only">Added: <\/span><span><ins>Three young people who want good food fast, without losing time choosing\.<\/ins><\/span><\/p>/);
  assert.match(c, /the AI still reads the full text/);

  const promptBefore = db.brandText();
  const v = db.brandVersion();
  const r = await post(`/brand/proposals/${p.id}`, { do: 'use' });
  assert.match(decodeURIComponent(r.headers.get('location')), /ok=Used\. The summary is on the page; the AI still reads the full text\./);
  const after = ruleOf('ICP: who we talk to');
  assert.equal(after.summary, p.text);
  assert.equal(after.summary_of, proposals.textSig(after.rule));
  assert.deepEqual([after.rule, after.status], [icp.rule, icp.status], 'the entry and its strength stay');
  assert.equal(db.brandVersion(), v, 'no new version');
  assert.equal(db.brandText(), promptBefore, 'the prompts do not change');
  assert.deepEqual(proposals.recent(50).filter(x => x.kind === 'summary'), [], 'summaries are not "decided" for the suggestion prompt');

  const e = entry((await get('/brand?g=who')).text, icp.id);
  assert.match(e, /<p class="bb-summary">Three young people who want good food fast, without losing time choosing\.<\/p>/);
  assert.match(e, /<div class="bb-text" data-folded>[\s\S]*<summary><span class="o">Read all · \d+ words/, 'the full text one tap away');
  const alina = entry((await get('/brand?g=who', 2)).text, icp.id);
  assert.match(alina, /bb-summary/, 'Alina reads it too');
});

test('a summary says when its text changed after it; Edit from a summary suggestion fills only the summary', async () => {
  const icp = ruleOf('ICP: who we talk to');
  run('UPDATE brand_rules SET rule = ? WHERE id = ?', `${icp.rule} One more line.`, icp.id);
  assert.match(entry((await get('/brand?g=who')).text, icp.id), /<span class="pill">may be out of date<\/span>/);

  const voice = ruleOf('Voice');
  const p = one(`SELECT * FROM brand_proposals WHERE kind = 'summary' AND rule_id = ?`, voice.id);
  const page = (await get(`/brand?edit=${p.id}`)).text;
  const form = page.slice(page.indexOf(`id="rule-${voice.id}"`) - 80, page.indexOf('</form>', page.indexOf(`id="rule-${voice.id}"`)));
  assert.ok(form.includes(`name="summary_${voice.id}" value="${p.text}"`), 'the words in the summary field');
  assert.ok(form.includes(`>${voice.rule}</textarea>`), 'the entry\'s own text stays in its field');
  const mine = 'Sounds like a Gen-Z intern made it: short and lowercase.';
  const r = await post('/brand', { g: 'sound', from_proposal: String(p.id), [`section_${voice.id}`]: voice.section, [`rule_${voice.id}`]: voice.rule,
    [`yes_${voice.id}`]: voice.yes_example, [`no_${voice.id}`]: voice.no_example, [`status_${voice.id}`]: voice.status, [`summary_${voice.id}`]: mine });
  assert.equal(r.status, 302);
  assert.equal(ruleOf('Voice').summary, mine);
  assert.equal(proposals.get(p.id).decided_how, 'edit');
  const long = await post('/brand', { [`section_${voice.id}`]: voice.section, [`rule_${voice.id}`]: voice.rule, [`summary_${voice.id}`]: Array(21).fill('word').join(' ') });
  assert.match(decodeURIComponent(long.headers.get('location')), /err=A summary has 20 words or fewer\./);
  assert.equal(ruleOf('Voice').summary, mine, 'nothing saved');
  await post('/brand', { [`section_${voice.id}`]: voice.section, [`rule_${voice.id}`]: voice.rule, [`yes_${voice.id}`]: voice.yes_example,
    [`no_${voice.id}`]: voice.no_example, [`status_${voice.id}`]: voice.status, [`summary_${voice.id}`]: '' });
  assert.equal(ruleOf('Voice').summary, null, 'an empty field takes it off the page');
});
