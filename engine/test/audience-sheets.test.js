// The audience context sheets (system/AUDIENCE-CONTEXT.json): seven guesses to test, added to the Brand brain only as
// suggestions (scripts/audience-context.js), then read on the page and, once used, by contextFor().
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const db = await import('../lib/db.js');
const { one, all, run } = db;
const { DATA_DIR } = await import('../lib/config.js');
await import('../lib/social-accounts.js');
const audience = await import('../lib/audience.js');
const textcheck = await import('../lib/textcheck.js');
const copylint = await import('../lib/copylint.js');
const script = await import('../scripts/audience-context.js');
const { createApp } = await import('../server.js');

let server, base, MEME;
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
  MEME = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, ct) VALUES (1, 'Meme', 'tiktok', 'meme')`).lastInsertRowid);
});
after(() => server.close());
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const card = (page, id) => { const at = page.indexOf(`id="proposal-${id}"`); return page.slice(at, page.indexOf('</article>', at)); };
const entry = (page, id) => { const at = page.indexOf(`id="rule-${id}"`); return page.slice(at, page.indexOf('</article>', at)); };
const dbFile = path.join(DATA_DIR, 'engine.db');
const pendingFor = section => one(`SELECT * FROM brand_proposals WHERE section = ? AND status = 'pending'`, section);

test('the seven sheets: three persons and four accounts, each with its fields, 3-5 saves, and no mistakes in the words', () => {
  const s = script.loadSheets();
  assert.equal(s.rows.length, 7);
  assert.deepEqual(s.rows.map(r => audience.whoOf(r.section)).map(w => `${w.kind}:${w.key}`),
    ['person:jane', 'person:nico', 'person:andrew', 'account:feedme', 'account:dublura', 'account:meme', 'account:alina']);
  for (const r of s.rows) {
    const p = audience.parse(r.text);
    assert.deepEqual(Object.keys(p.fields), audience.FIELDS.map(([k]) => k), `${r.section}: every field, in order`);
    assert.deepEqual(p.rest, [], `${r.section}: no line outside a field`);
    assert.ok(p.from.length, `${r.section}: says where it comes from`);
    const saves = audience.saveIds(p.fields.saves);
    assert.ok(saves.length >= 3 && saves.length <= 5, `${r.section}: ${saves.length} saves`);
    assert.ok(r.yes && r.no && /\(.+\)$/.test(r.no), `${r.section}: a Yes, and a No with its reason`);
    assert.match(r.evidence, /Confidence: low/, `${r.section}: a guess, said so`);
    assert.doesNotMatch(`${r.text} ${r.yes}`, /\b(never|must|always)\b/i, `${r.section}: no rule words`);
    assert.ok(r.text.split(/\s+/).length <= 230, `${r.section}: short`);
    const lines = [...r.text.split('\n'), r.yes].map((text, i) => ({ text, where: `${r.section} ${i}` }));
    assert.deepEqual(textcheck.localCheck(lines, { hints: false }).warnings, [], `${r.section}: no spelling or grammar mistakes`);
    assert.ok(lines.every(l => !copylint.lint(l.text).some(x => /dash|generic/.test(x))), `${r.section}: no dashes, no generic words`);
  }
});

test('the script: a dry run changes nothing; --apply adds seven suggestions once, with a backup; no entry, no version, no prompt changes', () => {
  const s = script.loadSheets();
  const rulesBefore = all('SELECT * FROM brand_rules ORDER BY id');
  const v = db.brandVersion();
  const prompt = db.brandText();
  const dry = script.apply(dbFile, s, { brand: 'feedme', dryRun: true });
  assert.equal(dry.added, 0);
  assert.equal(dry.steps.filter(x => !x.skip).length, 7);
  assert.equal(one(`SELECT COUNT(*) AS n FROM brand_proposals WHERE section LIKE 'Audience context:%'`).n, 0);
  const res = script.apply(dbFile, s, { brand: 'feedme' });
  assert.equal(res.added, 7);
  assert.ok(fs.existsSync(res.backup), 'a backup first');
  assert.equal(script.apply(dbFile, s, { brand: 'feedme' }).added, 0, 'run again: nothing twice');
  assert.deepEqual(script.apply(dbFile, s, { brand: 'feedme', dryRun: true }).steps.map(x => x.skip), Array(7).fill('already waiting in Review'));
  const made = all(`SELECT * FROM brand_proposals WHERE section LIKE 'Audience context:%' ORDER BY id`);
  assert.ok(made.every(p => p.status === 'pending' && p.rule_id === null && p.kind === null && p.source === 'vetto-brand, 8 Oct 2026' && p.yes_example && p.no_example));
  assert.deepEqual(all('SELECT * FROM brand_rules ORDER BY id'), rulesBefore, 'no entry changes');
  assert.equal(db.brandVersion(), v, 'no new version');
  assert.equal(db.brandText(), prompt);
  assert.equal(audience.contextFor({ accountId: MEME }), null, 'waiting in Review: not in any prompt');
  assert.throws(() => script.loadSheets(path.join(DATA_DIR, 'nothing.json')), /ENOENT/);
});

test('in Review: a sheet reads as it will on the page, under its plain name and group; Alina sees only how many wait', async () => {
  const p = pendingFor('Audience context: Meme account');
  const c = card((await get('/brand?g=review')).text, p.id);
  assert.match(c, /<h3>Context: Meme account<\/h3><span class="muted">New precedent · Who we talk to<\/span>/);
  assert.match(c, /Vetto, 8 Oct · Low confidence/);
  assert.match(c, /<div class="bb-diff wide">/);
  assert.match(c, /<p class="add"><span class="sr-only">Added: <\/span><span class="k">Who<\/span><span><ins>16-24, English-speaking meme scrollers/);
  assert.match(c, /<span class="k">Saves<\/span><span><ins>#67 a cow walking a power line;/);
  assert.match(c, /<p class="ctx"><span class="sr-only">Unchanged: <\/span><span>From: PLAN-CONTURI, 8 Oct 2026, Brand brain Voice and Humour/);
  assert.match(c, /<span class="k">No<\/span><span><ins>Hungry\? FeedMe has you covered! 🍔 #food #delivery<\/ins> <span class="pill">Marketing voice/);
  const alina = (await get('/brand?g=who', 2)).text;
  assert.doesNotMatch(alina, /Context: Meme account/, 'not on her page while it waits');
  assert.match(alina, /\d+ suggestions wait for the owner or an editor/);
});

test('Use: the sheet is an experiment in "Who we talk to", its first three fields on view, its saves linked; then in the prompt', async () => {
  const p = pendingFor('Audience context: Meme account');
  const r = await post(`/brand/proposals/${p.id}`, { do: 'use' });
  assert.match(decodeURIComponent(r.headers.get('location')), /Used\. It is in the brand brain as an experiment/);
  const rule = one(`SELECT * FROM brand_rules WHERE section = 'Audience context: Meme account'`);
  assert.equal(rule.status, 'to confirm');
  const page = (await get('/brand?g=who')).text;
  const e = entry(page, rule.id);
  assert.match(e, /<h3>Context: Meme account<\/h3>/);
  assert.match(e, /<span class="pill">Experiment<\/span>|<option value="to confirm" selected>Experiment<\/option>/);
  assert.match(e, /<dl class="bb-ctx"><dt>Who<\/dt><dd>16-24, English-speaking[^<]*<\/dd><dt>Week<\/dt><dd>[^<]*<\/dd><dt>Watch<\/dt><dd>[^<]*<\/dd><\/dl>/);
  assert.match(e, /<dl class="bb-ctx" data-folded><dt>Listen<\/dt>/);
  assert.match(e, /<dt>Saves<\/dt><dd><a href="\/radar\/67">#67<\/a> a cow walking a power line; <a href="\/radar\/70">#70<\/a>/);
  assert.match(e, /Read all · \d+ words/);
  assert.match(e, /<span class="k">Yes<\/span><span class="clip" tabindex="0">breaking: local student says/);
  assert.match(e, /From: PLAN-CONTURI, 8 Oct 2026/);
  // The group: Audience and Topics first, the sheet after them.
  const g = page.slice(page.indexOf('id="g-who"'), page.indexOf('</section>', page.indexOf('id="g-who"')));
  assert.match(g, /The people a piece speaks to, what they like, and the moments it talks about\./);

  const c = audience.contextFor({ accountId: MEME });
  assert.match(c, /^- \[experiment\] Meme account$/m);
  assert.match(c, /Saves that caught them: #67 a cow walking a power line/);
  assert.equal(db.brandText().includes('Audience context'), false, 'only through contextFor');

  const alina = entry((await get('/brand?g=who', 2)).text, rule.id);
  assert.match(alina, /<span class="pill">Experiment<\/span>/);
  assert.doesNotMatch(alina, /Edit|<form/, 'Alina reads');
});

test('Edit: the sheet opens in "Add a precedent" with its Yes and No; saving adds it as an experiment, by her own words', async () => {
  const p = pendingFor('Audience context: Jane');
  const page = (await get(`/brand?edit=${p.id}`)).text;
  const add = page.slice(page.indexOf('<details class="bb-add"'), page.indexOf('</details>', page.indexOf('<details class="bb-add"')));
  assert.match(add, /<details class="bb-add" open>/);
  assert.match(add, /value="Audience context: Jane"/);
  assert.match(add, /<textarea name="new_yes"[^>]*>pov: you said &quot;anything is fine&quot; and it&#39;s been 40 minutes<\/textarea>|<textarea name="new_yes"[^>]*>pov: you said "anything is fine" and it's been 40 minutes<\/textarea>/);
  assert.match(add, /<textarea name="new_no"[^>]*>Discover the best restaurants in Amsterdam with FeedMe! \(Marketing voice\.\)<\/textarea>/);
  const text = p.text.replace('Thursday is the night out', 'Thursday or Friday is the night out');
  const r = await post('/brand', { g: 'who', new_section: p.section, new_rule: text, new_yes: p.yes_example, new_no: p.no_example, from_proposal: p.id });
  assert.equal(r.status, 302);
  const rule = one(`SELECT * FROM brand_rules WHERE section = 'Audience context: Jane'`);
  assert.deepEqual([rule.status, rule.yes_example, rule.no_example], ['to confirm', p.yes_example, p.no_example]);
  assert.match(rule.rule, /Thursday or Friday/);
  const after = one('SELECT * FROM brand_proposals WHERE id = ?', p.id);
  assert.deepEqual([after.status, after.decided_how], ['used', 'edit']);
  assert.match(audience.contextFor({ persona: 'Jane' }), /Their week: lectures, study sessions in cafés and the library, Thursday or Friday/);
  // A precedent of a person's own (no suggestion) still starts open.
  await post('/brand', { g: 'more', new_section: 'Moments: Sunday reset', new_rule: 'Sunday is for the reset.' });
  assert.equal(one(`SELECT status FROM brand_rules WHERE section = 'Moments: Sunday reset'`).status, 'to fill');
});

test('Dismiss: the sheet stays out, and the script does not bring it back', async () => {
  const p = pendingFor('Audience context: Nico');
  await post(`/brand/proposals/${p.id}`, { do: 'dismiss' });
  assert.equal(one('SELECT status FROM brand_proposals WHERE id = ?', p.id).status, 'dismissed');
  assert.equal(audience.contextFor({ persona: 'Nico' }), null);
  const steps = script.apply(dbFile, script.loadSheets(), { brand: 'feedme', dryRun: true }).steps;
  assert.equal(steps.find(x => x.section === 'Audience context: Nico').skip, 'suggested before (dismissed)');
  assert.equal(steps.find(x => x.section === 'Audience context: Jane').skip, 'already in the Brand brain');
  assert.equal(script.apply(dbFile, script.loadSheets(), { brand: 'feedme' }).added, 0);
});
