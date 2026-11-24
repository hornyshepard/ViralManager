// Ledger capture, decide actions (Task 4): taste, hooks, store page, proposals, precedents write keep/veto/why/undo rows.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-decide-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

await import('../server.js');
const { db, run } = await import('../lib/db.js');
const { B } = await import('../lib/brand-context.js');
const ledger = await import('../lib/ledger.js');
const taste = await import('../lib/taste.js');
const hooks = await import('../lib/hooks.js');
const store = await import('../lib/store-page.js');
const proposals = await import('../lib/proposals.js');
const precedents = await import('../lib/precedents.js');

const rows = () => db.prepare('SELECT * FROM learning_events ORDER BY id').all();
const brief = r => r.map(x => `${x.kind}/${x.action}`);

test('a taste veto, its why, and its withdraw make three linked events', () => {
  const before = rows().length;
  const id = taste.record({ kind: 'radar_save', refId: 41, verdict: 'no', what: 'Chart post', userId: 1 });
  assert.equal(taste.explain(id, 'off brand', { userId: 1 }), true);
  assert.equal(taste.withdraw('radar_save', 41), true);
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/veto', 'decide/why', 'decide/undo']);
  assert.equal(r[1].parent_id, r[0].id); assert.equal(r[2].parent_id, r[0].id);
  assert.equal(r[0].subject_type, 'radar_item'); assert.equal(r[0].subject_id, '41');
  assert.deepEqual(JSON.parse(r[0].payload), { what: 'Chart post', taste_kind: 'radar_save' });
  assert.equal(JSON.parse(r[1].payload).reason, 'off brand');
  assert.equal(JSON.parse(r[2].payload).undid, 'veto');
  assert.equal(r[0].subject_id, r[2].subject_id);
});

const cells = [{ segment: 0, format: 0, hear: 'Okay so', read: 'x' }];
test('choosing a hook cell keeps it; choosing again records undo', () => {
  const mid = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', B(), 'b', 'done', JSON.stringify({ cells })).lastInsertRowid);
  const before = rows().length;
  assert.equal(hooks.choose(mid, 'A1', 'keep', 1), true);
  assert.equal(hooks.choose(mid, 'A1', 'keep', 1), true);
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/keep', 'decide/undo']);
  assert.equal(r[0].subject_type, 'hook_cell'); assert.equal(r[0].subject_id, String(mid * 100));
  assert.equal(r[1].parent_id, r[0].id);
  assert.equal(JSON.parse(r[1].payload).undid, 'keep');
  // a veto comes from the taste hook only, and its undo too
  const b2 = rows().length;
  hooks.choose(mid, 'A1', 'veto', 1); hooks.choose(mid, 'A1', 'veto', 1);
  assert.deepEqual(brief(rows().slice(b2)), ['decide/veto', 'decide/undo']);
});

test('store page choose', () => {
  const rid = Number(run('INSERT INTO store_reads (brand_id, app_id, country, data) VALUES (?, ?, ?, ?)', B(), '1', 'nl', '{}').lastInsertRowid);
  const aid = Number(run('INSERT INTO store_audits (brand_id, read_id, status, result) VALUES (?, ?, ?, ?)', B(), rid, 'done', JSON.stringify({ texts: [{ field: 'title', next: 'New title' }] })).lastInsertRowid);
  const before = rows().length;
  store.choose(aid, 'title', 'keep', 1); store.choose(aid, 'title', 'keep', 1);
  store.choose(aid, 'title', 'veto', 1); store.choose(aid, 'title', 'veto', 1);
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/keep', 'decide/undo', 'decide/veto', 'decide/undo']);
  assert.equal(r[0].subject_type, 'store_cell'); assert.equal(r[1].parent_id, r[0].id); assert.equal(r[3].parent_id, r[2].id);
});

test('using a proposal records keep; dismissing records veto once', () => {
  const a = proposals.propose({ section: 'Voice', text: 'Short and lowercase.', why: 't', source: 'test' });
  const b = proposals.propose({ section: 'Voice', text: 'Use emoji.', why: 't', source: 'test' });
  const before = rows().length;
  proposals.use(a, 1);
  proposals.dismiss(b, 1, 'not us');
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/keep', 'decide/veto']);
  assert.equal(r[0].subject_type, 'proposal'); assert.equal(r[0].subject_id, String(a));
  assert.equal(r[1].subject_type, 'proposal'); assert.equal(r[1].subject_id, String(b));
  assert.equal(JSON.parse(r[1].payload).reason, 'not us');
});

test('setStrength records decide/approve with from/to', () => {
  const { id } = precedents.propose({ kind: 'method_test', value: 'T99', description: 'Does it?' });
  const before = rows().length;
  assert.equal(precedents.setStrength(id, 'strong', 1), true);
  assert.equal(precedents.setStrength(id, 'strong', 1), false);
  const r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(`${r[0].kind}/${r[0].action}`, 'decide/approve'); assert.equal(r[0].subject_type, 'precedent');
  const p = JSON.parse(r[0].payload);
  assert.equal(p.from, 'open'); assert.equal(p.to, 'strong');
});

test('a failing ledger never breaks the user action', () => {
  const w = console.warn; console.warn = () => {};
  try {
    ledger._failNext();
    const id = taste.record({ kind: 'radar_save', refId: 99, what: 'x' });
    assert.ok(Number.isInteger(id) && id > 0);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM learning_events WHERE subject_id = '99'").get().n, 0);
  } finally { console.warn = w; }
});

test('a why or undo on an older row attaches to that row, not to a newer row on the same subject', () => {
  const older = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, user_id) VALUES (?, 'radar_save', 8801, 'no', 'Older', 1)`, B()).lastInsertRowid);
  const newer = taste.record({ kind: 'radar_save', refId: 8801, verdict: 'yes', what: 'Newer', userId: 1 });
  const keep = rows().filter(r => r.subject_id === '8801')[0];
  assert.equal(taste.explain(older, 'because', { userId: 1 }), true);
  const why = rows().filter(r => r.subject_id === '8801' && r.action === 'why')[0];
  assert.notEqual(why.parent_id, keep.id, 'not the newer row\'s event');
  assert.ok(!why.dedupe_key.startsWith(`taste_reasons:${newer}:`));
  assert.ok(why.dedupe_key.startsWith(`taste_reasons:${older}:`));
});

test('a reused taste id still records: record, withdraw, record again', () => {
  const before = rows().length;
  const a = taste.record({ kind: 'radar_save', refId: 71, what: 'A' });
  taste.withdraw('radar_save', 71);
  const b = taste.record({ kind: 'radar_save', refId: 71, what: 'A' });
  assert.equal(a, b, 'the id is reused');
  taste.explain(b, 'again no', { userId: null });
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/veto', 'decide/undo', 'decide/veto', 'decide/why']);
  assert.equal(Number(r[2].dedupe_key.split(':')[2]), Number(r[0].dedupe_key.split(':')[2]) + 1, 'the second veto is a later generation');
  assert.equal(r[3].parent_id, r[2].id); assert.equal(r[1].parent_id, r[0].id);
});

test('a failing ledger count never breaks hooks.choose', () => {
  const mid = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', B(), 'c', 'done', JSON.stringify({ cells })).lastInsertRowid);
  ledger._failNextCount();
  assert.equal(hooks.choose(mid, 'A1', 'keep', 1), true);
  assert.equal(ledger.countSafe({ kind: 'decide' }) > 0, true);
});

test('why and undo find their veto even after other undos moved the generation', () => {
  const before = rows().length;
  const first = taste.record({ kind: 'radar_save', refId: 81, what: 'F' });
  const other = taste.record({ kind: 'radar_save', refId: 82, what: 'G' });
  taste.record({ kind: 'radar_save', refId: 83, what: 'H' });
  taste.withdraw('radar_save', 83);
  assert.equal(taste.explain(first, 'later why', { userId: null }), true);
  assert.equal(taste.withdraw('radar_save', 81), true);
  const r = rows().slice(before);
  const veto = r[0], why = r.find(x => x.action === 'why'), undo = r.filter(x => x.action === 'undo')[1];
  assert.equal(why.parent_id, veto.id); assert.equal(undo.parent_id, veto.id);
  assert.equal(why.dedupe_key, `${veto.dedupe_key}:why:1`); assert.equal(undo.dedupe_key, `${veto.dedupe_key}:undo`);
  assert.ok(other);
});

// ---------------------------------------------------------------- Task 5: gates, brand routes, saved chat plan
const { createApp } = await import('../server.js');
const server = createApp().listen(0);
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
const cookie = login.headers.get('set-cookie').split(';')[0];
const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
test.after(() => server.close());

test('a Gate 1 vote records decide with reason; undo records undo', async () => {
  const sprint = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (?, 5, 'x')`, B()).lastInsertRowid);
  const cid = Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, source, status, anchor, anchor_words)
    VALUES (?, ?, 'a', 'The chat cannot decide', 'm', 'POV', 'demo', 'proposed', 'x', 'y')`, B(), sprint).lastInsertRowid);
  const before = rows().length;
  assert.equal((await post(`/gates/1/${cid}`, { vote: '0', score: '2', reason: 'too generic' })).status, 302);
  assert.equal((await post('/gates/1/undo')).status, 302);
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/veto', 'decide/undo']);
  assert.equal(r[0].subject_type, 'gate1'); assert.equal(r[0].subject_id, String(cid));
  assert.equal(r[0].actor_id, 1);
  assert.equal(JSON.parse(r[0].payload).reason, 'too generic');
  assert.equal(JSON.parse(r[0].payload).what, 'The chat cannot decide');
  assert.equal(r[1].parent_id, r[0].id); assert.equal(JSON.parse(r[1].payload).undid, 'veto');
  // the vote's row id is reused after the undo: voting again is a new event, not a lost one
  assert.equal((await post(`/gates/1/${cid}`, { vote: '1', score: '4' })).status, 302);
  assert.deepEqual(brief(rows().slice(before)), ['decide/veto', 'decide/undo', 'decide/keep']);
});

test('rule strength change from the brand route records decide', async () => {
  const rid = Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (?, 99, 'Voice', 'Say it short.', 'to fill')`, B()).lastInsertRowid);
  const before = rows().length;
  assert.equal((await post(`/brand/rules/${rid}/strength`, { status: 'fixed' })).status, 302);
  assert.equal((await post(`/brand/rules/${rid}/strength`, { status: 'fixed' })).status, 302);
  const r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(`${r[0].kind}/${r[0].action}`, 'decide/approve');
  assert.equal(r[0].subject_type, 'brand_rule'); assert.equal(r[0].subject_id, String(rid)); assert.equal(r[0].actor_id, 1);
  const p = JSON.parse(r[0].payload);
  assert.equal(p.to, 'strong'); assert.notEqual(p.from, p.to);
});

test('the Edit form records a rule strength change once, and none when the status is the same', async () => {
  const rid = Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (?, 98, 'Voice', 'Keep it plain.', 'to fill')`, B()).lastInsertRowid);
  const form = status => ({ [`section_${rid}`]: 'Voice', [`rule_${rid}`]: 'Keep it plain.', [`status_${rid}`]: status });
  const before = rows().length;
  assert.equal((await post('/brand', form('fixed'))).status, 302);
  assert.equal((await post('/brand', form('fixed'))).status, 302);
  const r = rows().slice(before).filter(x => x.action === 'approve');
  assert.equal(r.length, 1);
  assert.equal(r[0].subject_type, 'brand_rule'); assert.equal(r[0].subject_id, String(rid)); assert.equal(r[0].actor_id, 1);
  assert.equal(JSON.parse(r[0].payload).to, 'strong');
});

test('the Edit form records the submitted text of the rule, not the row it replaced', async () => {
  const rid = Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (?, 97, 'Voice', 'Old wording.', 'to fill')`, B()).lastInsertRowid);
  const before = rows().length;
  assert.equal((await post('/brand', { [`section_${rid}`]: 'Tone', [`rule_${rid}`]: 'New wording.', [`status_${rid}`]: 'fixed' })).status, 302);
  const r = rows().slice(before).filter(x => x.action === 'approve');
  assert.equal(r.length, 1);
  assert.equal(JSON.parse(r[0].payload).what, 'Tone: New wording.');
});

test('savePlan records keep on adapt_plan', async () => {
  const adapt = await import('../lib/adapt.js');
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, why, signal, analysis, analysis_status, analysis_mode) VALUES (?, 'https://www.tiktok.com/@a/video/77', 'us', 'save', ?, 'done', 'claude')`,
    B(), JSON.stringify({ adaptations: [] })).lastInsertRowid);
  const mid = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan, needs, mode) VALUES (?, ?, 'assistant', 'here', ?, '[]', 'claude')`,
    B(), item, JSON.stringify({ title: 'Chat plan', hook: 'one swipe, dinner picked' })).lastInsertRowid);
  const before = rows().length;
  const { n } = adapt.savePlan(item, mid, 1);
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['decide/keep']);
  assert.equal(r[0].subject_type, 'adapt_plan'); assert.equal(r[0].subject_id, String(mid)); assert.equal(r[0].actor_id, 1);
  assert.equal(JSON.parse(r[0].payload).what, 'one swipe, dinner picked'); assert.equal(JSON.parse(r[0].payload).adaptation, n);
  assert.throws(() => adapt.savePlan(item, mid, 1));
  assert.equal(rows().length, before + 1);
});

// R16: keep/veto/edit records carry what was shown, in order, the checker's pick, and before/after for edits.
const tasteRow = id => db.prepare('SELECT * FROM taste_reasons WHERE id = ?').get(id);
test('a taste record keeps shown order, checker pick and before/after on its row and in its ledger event', () => {
  const before = rows().length;
  const no = taste.record({ kind: 'hook', refId: 9001, what: 'B', shown: ['A', 'B', 'C'], checker: 'A', userId: 1 });
  const ed = taste.record({ kind: 'hook', refId: 9002, verdict: 'edit', what: 'new words', before: 'old words', after: 'new words', userId: 1 });
  const plain = taste.record({ kind: 'hook', refId: 9003, what: 'plain', userId: 1 });
  assert.deepEqual([JSON.parse(tasteRow(no).shown_order), tasteRow(no).checker_pick], [['A', 'B', 'C'], 'A']);
  assert.deepEqual([tasteRow(ed).before_text, tasteRow(ed).after_text], ['old words', 'new words']);
  assert.deepEqual([tasteRow(plain).shown_order, tasteRow(plain).checker_pick, tasteRow(plain).before_text], [null, null, null]);
  const r = rows().slice(before);
  assert.deepEqual(JSON.parse(r[0].payload), { what: 'B', taste_kind: 'hook', shown: ['A', 'B', 'C'], checker: 'A' });
  assert.deepEqual(JSON.parse(r[1].payload).changes, [{ field: 'text', before: 'old words', after: 'new words' }]);
  assert.deepEqual(JSON.parse(r[2].payload), { what: 'plain', taste_kind: 'hook' });
});

test('hook and store keep/veto carry the order the page showed', () => {
  const grid = [{ segment: 1, format: 0, hear: 'b1' }, { segment: 0, format: 1, hear: 'a2' }, { segment: 0, format: 0, hear: 'a1' }];
  const mid = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', B(), 'b', 'done', JSON.stringify({ cells: grid })).lastInsertRowid);
  const rid = Number(run('INSERT INTO store_reads (brand_id, app_id, country, data) VALUES (?, ?, ?, ?)', B(), '1', 'nl', '{}').lastInsertRowid);
  const aid = Number(run('INSERT INTO store_audits (brand_id, read_id, status, result) VALUES (?, ?, ?, ?)', B(), rid, 'done',
    JSON.stringify({ texts: [{ field: 'title', next: 'T' }, { field: 'subtitle', next: 'S' }] })).lastInsertRowid);
  const before = rows().length;
  hooks.choose(mid, 'A2', 'keep', 1); hooks.choose(mid, 'B1', 'veto', 1);
  store.choose(aid, 'subtitle', 'keep', 1); store.choose(aid, 'title', 'veto', 1);
  const r = rows().slice(before).map(x => JSON.parse(x.payload).shown);
  assert.deepEqual(r, [['A1', 'A2', 'B1'], ['A1', 'A2', 'B1'], ['title', 'subtitle'], ['title', 'subtitle']]);
  const veto = db.prepare(`SELECT shown_order FROM taste_reasons WHERE kind = 'hook' AND ref_id = ?`).get(mid * 100 + 10);
  assert.deepEqual(JSON.parse(veto.shown_order), ['A1', 'A2', 'B1']);
});

test('a proposal used by an edit records the proposal\'s words before and the saved entry after', () => {
  const rule = Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, yes_example) VALUES (?, 99, 'Voice', 'Old rule.', 'old yes')`, B()).lastInsertRowid);
  const p = proposals.propose({ ruleId: rule, yes: 'proposed yes', source: 'test' });
  run('UPDATE brand_rules SET yes_example = ? WHERE id = ?', 'their own yes', rule);
  const before = rows().length;
  proposals.editedIn(p, 1);
  proposals.editedIn(p, 1);
  const r = rows().slice(before);
  assert.deepEqual(brief(r), ['change/edit'], 'once: a second save of the form records nothing');
  assert.deepEqual(JSON.parse(r[0].payload).changes, [{ field: 'text', before: 'proposed yes', after: 'their own yes' }]);
  const t = db.prepare(`SELECT before_text, after_text, verdict FROM taste_reasons WHERE kind = 'brand_proposal' AND ref_id = ?`).get(p);
  assert.deepEqual({ ...t }, { before_text: 'proposed yes', after_text: 'their own yes', verdict: 'edit' });
});
