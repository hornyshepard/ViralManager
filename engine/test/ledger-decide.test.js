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
