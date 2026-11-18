// The learning ledger (lib/ledger.js): an append-only, brand-scoped record of what people and Vetto decided.
// Task 1: the table, its triggers, and its place in the brand and space registries.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

await import('../server.js');
const { db } = await import('../lib/db.js');
const brand = await import('../lib/brand.js');
const spaces = await import('../lib/spaces.js');
const mig = await import('../lib/brand-migrate.js');

const insert = () => db.prepare(`INSERT INTO learning_events (brand_id, kind, action, subject_type, subject_id, actor_type) VALUES (1, 'decide', 'keep', 'idea', '7', 'person')`).run();

test('learning_events exists, is scoped, and is in core', () => {
  assert.ok(brand.SCOPED_TABLES.includes('learning_events'), 'the isolation test reads SCOPED_TABLES');
  assert.equal(brand.CLASS_OF.learning_events, 'B');
  assert.equal(spaces.TABLE_SPACE.learning_events, 'core');
  assert.equal(spaces.spaceOf('learning_events').home, 'core');
});

test('rows cannot be updated or deleted', () => {
  insert();
  assert.throws(() => db.prepare(`UPDATE learning_events SET action='x' WHERE brand_id = ?`).run(1), /append-only/);
  assert.throws(() => db.prepare('DELETE FROM learning_events WHERE brand_id = ?').run(1), /append-only/);
});

test('an insert with no brand is refused by the brand trigger, not NOT NULL', () => {
  assert.throws(() => db.exec('INSERT INTO learning_events DEFAULT VALUES /* every brand */'), /a row needs its brand/);
});

test('migrateBrands leaves the ledger alone', () => {
  assert.doesNotThrow(() => mig.migrateBrands(db, { backupDir: path.join(dir, 'backups'), log: () => {} }));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM learning_events').get().n, 1);
});

// ---- Task 2: record() ----
const ledger = await import('../lib/ledger.js');
const { runWithoutBrand } = await import('../lib/brand-context.js');
const rows = () => db.prepare('SELECT * FROM learning_events ORDER BY id').all();
const last = () => db.prepare('SELECT * FROM learning_events ORDER BY id DESC LIMIT 1').get();
const ok = (over = {}) => ({ kind: 'decide', action: 'keep', subject: { type: 'hook_cell', id: '9' }, payload: { what: 'x' }, ...over });
const quiet = (fn) => { const w = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };

test('record writes one row with defaults', () => {
  const before = rows().length;
  const id = ledger.record({ userId: 5 }, ok());
  assert.ok(Number.isInteger(id));
  assert.equal(rows().length, before + 1);
  const r = last();
  assert.equal(r.kind, 'decide'); assert.equal(r.action, 'keep');
  assert.equal(r.subject_type, 'hook_cell'); assert.equal(r.subject_id, '9');
  assert.equal(r.actor_type, 'person'); assert.equal(r.actor_id, 5); assert.equal(r.source, 'live');
  assert.match(JSON.parse(r.provenance).prompts_version, /^[0-9a-f]{12}$/);
  assert.match(r.at, /^\d{4}-\d\d-\d\dT/);
  assert.equal(ledger.record({ vetto: true }, ok({ action: 'veto' })) > 0, true);
  assert.equal(last().actor_type, 'vetto');
});

test('record never throws', () => {
  const cyc = {}; cyc.self = cyc;
  const bad = [
    () => ledger.record({}, ok({ kind: 'nope' })),
    () => ledger.record({}, ok({ subject: null })),
    () => ledger.record({}, ok({ payload: cyc })),
    () => ledger.record({}, ok({ payload: { what: 1n } })),
    () => runWithoutBrand(() => ledger.record({}, ok())),
    () => ledger.record({}, ok({ subject: { type: 't', id: {} } })),
    () => ledger.record({}, ok({ payload: {} })),          // decide/keep requires "what"
  ];
  const before = rows().length;
  quiet(() => bad.forEach((f, i) => assert.equal(f(), null, `case ${i}`)));
  assert.equal(rows().length, before);
  ledger._failNext();
  quiet(() => assert.equal(ledger.record({}, ok()), null));
  assert.ok(ledger.record({}, ok()) > 0, '_failNext fires once');
});

test('record redacts secrets', (t) => {
  process.env.TEST_SECRET_TOKEN = 's3cr3tvalue';
  process.env.TEST_NUM_SECRET = '1234567890';
  t.after(() => { delete process.env.TEST_SECRET_TOKEN; delete process.env.TEST_NUM_SECRET; });
  const skKey = 'sk-' + 'a1b2c3d4e5f6g7h8i9';
  ledger.record({}, ok({ payload: { what: 'w', access_token: 'abc12345', note: 'Bearer xyz.abc', nested: { apiKey: skKey, s: `has ${skKey} and s3cr3tvalue` }, img: 'data:image/png;base64,AAAA', 's3cr3tvalue': 'keyed', n: 'pin 1234567890', pre: 'xs3cr3tvalue' } }));
  const p = last().payload;
  for (const raw of ['abc12345', 'xyz.abc', skKey, 's3cr3tvalue', 'base64,AAAA', '1234567890']) assert.equal(p.includes(raw), false, 'leaked a raw value');
  assert.match(p, /\[redacted\]/);
});

test('record caps size', () => {
  ledger.record({}, ok({ payload: { what: 'x'.repeat(5000), list: Array.from({ length: 200 }, (_, i) => i) } }));
  const p = JSON.parse(last().payload);
  assert.equal(p.what.length, 2000);
  assert.equal(p.list.length, 50);
  const big = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, 'y'.repeat(1000)]));
  big.what = 'w';
  ledger.record({}, ok({ payload: big }));
  const t = JSON.parse(last().payload);
  assert.equal(t.truncated, true);
  assert.ok(Array.isArray(t.keys));
});

test('dedupeKey makes a second record a no-op', () => {
  const before = rows().length;
  assert.ok(ledger.record({}, ok({ dedupeKey: 'dk1' })) > 0);
  assert.equal(ledger.record({}, ok({ dedupeKey: 'dk1' })), null);
  assert.equal(rows().length, before + 1);
});

test('parent as a dedupe key resolves to the parent id', () => {
  const pid = ledger.record({}, ok({ dedupeKey: 'par1' }));
  const c1 = ledger.record({}, ok({ action: 'why', payload: { reason: 'r' }, parent: 'par1' }));
  assert.equal(db.prepare('SELECT parent_id FROM learning_events WHERE id=?').get(c1).parent_id, pid);
  const c2 = ledger.record({}, ok({ action: 'why', payload: { reason: 'r' }, parent: pid }));
  assert.equal(db.prepare('SELECT parent_id FROM learning_events WHERE id=?').get(c2).parent_id, pid);
  const c3 = quiet(() => ledger.record({}, ok({ action: 'why', payload: { reason: 'r' }, parent: 'missing' })));
  assert.equal(db.prepare('SELECT parent_id FROM learning_events WHERE id=?').get(c3).parent_id, null);
});

test('a CHECK failure warns and returns null; a duplicate stays quiet', () => {
  const warns = []; const w = console.warn; console.warn = (m) => warns.push(String(m));
  const realPrepare = db.prepare;
  try {
    ledger.record({}, ok({ dedupeKey: 'quiet1' }));
    assert.equal(ledger.record({}, ok({ dedupeKey: 'quiet1' })), null);
    assert.equal(warns.filter((m) => /constraint/.test(m)).length, 0, 'duplicate is silent');
    db.prepare = (sql) => /ON CONFLICT/.test(sql)
      ? { run: () => realPrepare.call(db, `INSERT INTO learning_events (brand_id, kind, action, subject_type, subject_id, actor_type, source) VALUES (1,'decide','keep','a','b','person','bogus')`).run() }
      : realPrepare.call(db, sql);
    assert.equal(ledger.record({}, ok()), null);
  } finally { db.prepare = realPrepare; console.warn = w; }
  assert.equal(warns.filter((m) => /CHECK constraint/.test(m)).length, 1);
  assert.equal(rows().some((r) => r.source === 'bogus'), false);
});

test('provenance: junk is ignored and source always matches the column', () => {
  for (const bad of [null, 'str', ['a']]) ledger.record({}, ok({ provenance: bad }));
  ledger.record({}, ok({ provenance: { source: 'evil', model: 'm' } }));
  const pv = JSON.parse(last().provenance);
  assert.equal(pv.source, 'live'); assert.equal(pv.model, 'm');
});

// ---- Task 3: read API ----
const { withBrand } = await import('../lib/brand-context.js');
const mkBrand = (slug) => Number(db.prepare(`INSERT INTO brands (slug, name, timezone, onboarded_at) VALUES (?, ?, 'UTC', CURRENT_TIMESTAMP)`).run(slug, slug).lastInsertRowid);

test('events filters by kind, action, subject and since, in id order', () => {
  const T = mkBrand('readbrand');
  withBrand(T, () => {
    const a = ledger.record({}, ok({ subject: { type: 'idea', id: '1' }, at: '2026-01-01T00:00:00Z' }));
    const b = ledger.record({}, ok({ action: 'veto', subject: { type: 'idea', id: '1' }, at: '2026-02-01T00:00:00Z' }));
    const c = ledger.record({}, { kind: 'say', action: 'message', subject: { type: 'chat', id: '2' }, payload: { channel: 'c', text: 't' }, at: '2026-03-01T00:00:00Z' });
    assert.deepEqual(ledger.events().map((r) => r.id), [a, b, c]);
    assert.deepEqual(ledger.events({ kind: 'decide' }).map((r) => r.id), [a, b]);
    assert.deepEqual(ledger.events({ action: 'veto' }).map((r) => r.id), [b]);
    assert.deepEqual(ledger.events({ subjectType: 'idea', subjectId: 1 }).map((r) => r.id), [a, b]);
    assert.deepEqual(ledger.events({ since: '2026-01-15T00:00:00Z' }).map((r) => r.id), [b, c]);
    assert.equal(ledger.count({ kind: 'decide' }), 2);
    assert.equal(ledger.count(), 3);
    assert.deepEqual(ledger.events({ kind: 'say' })[0].payload, { channel: 'c', text: 't' });
    assert.match(ledger.events()[0].provenance.prompts_version, /^[0-9a-f]{12}$/);
  });
});

test('events and count see only the current brand', () => {
  const T = mkBrand('otherbrand');
  assert.ok(ledger.events().length > 0 && ledger.count() > 0, 'FeedMe has rows');
  withBrand(T, () => {
    assert.deepEqual(ledger.events(), []);
    assert.equal(ledger.count(), 0);
    assert.deepEqual(ledger.generationsFor('t', 1), []);
  });
});

test('afterId pages, and limit is capped at 1000', () => {
  const T = mkBrand('pagebrand');
  withBrand(T, () => {
    const ids = Array.from({ length: 5 }, (_, i) => ledger.record({}, ok({ subject: { type: 'p', id: String(i) } })));
    assert.deepEqual(ledger.events({ limit: 2 }).map((r) => r.id), ids.slice(0, 2));
    assert.deepEqual(ledger.events({ afterId: ids[1], limit: 2 }).map((r) => r.id), ids.slice(2, 4));
    assert.deepEqual(ledger.events({ afterId: ids[4] }), []);
    for (let i = 0; i < 1005; i++) db.prepare(`INSERT INTO learning_events (brand_id, kind, action, subject_type, subject_id, actor_type) VALUES (?, 'decide', 'keep', 'bulk', ?, 'person')`).run(T, String(i));
    assert.equal(ledger.events({ limit: 99999 }).length, 1000);
    assert.equal(ledger.events().length, 500);
  });
});

test('bad JSON in a stored row does not throw', () => {
  const T = mkBrand('badjson');
  withBrand(T, () => {
    db.exec('PRAGMA ignore_check_constraints = ON');
    try { db.prepare(`INSERT INTO learning_events (brand_id, kind, action, subject_type, subject_id, actor_type, payload, provenance) VALUES (?, 'decide', 'keep', 'x', '1', 'person', '{oops', 'nope')`).run(T); }
    finally { db.exec('PRAGMA ignore_check_constraints = OFF'); }
    const [r] = ledger.events();
    assert.equal(r.payload, '{oops'); assert.equal(r.provenance, 'nope');
  });
});

test('generationsFor returns the newest ids for this brand, task and ref', () => {
  const ins = (task, ref, brandId) => Number(db.prepare('INSERT INTO generations (task, ref_id, brand_id) VALUES (?, ?, ?)').run(task, ref, brandId).lastInsertRowid);
  const T = mkBrand('genbrand');
  const g1 = ins('judge', 7, 1), g2 = ins('judge', 7, 1); ins('judge', 8, 1); ins('judge', 7, T);
  assert.deepEqual(ledger.generationsFor('judge', 7), [g2, g1]);
  assert.deepEqual(ledger.generationsFor('judge', 7, 1), [g2]);
});
