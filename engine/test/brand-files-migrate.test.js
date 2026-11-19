// The copy-only brand files migration (scripts/brand-files-migrate.js, PR3 brand files plan Task 7). Every test works on
// a scratch copy: a temp "from" data folder, a temp "to" brands folder and a copy of the test database. Nothing real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-files-migrate-'));
process.env.ENGINE_DATA_DIR = path.join(dir, 'data');

await import('../server.js'); // every module's tables, as the app has them
const { db, run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { B } = await import('../lib/brand-context.js');
const migrate = await import('../scripts/brand-files-migrate.js');
const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'brand-files-migrate.js');

let T, n = 0;
before(async () => { T = await withTestBrand(() => B()); });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A scratch world: from/uploads and from/radar with a few files, rows naming them, and a copy of the database.
function world() {
  const w = path.join(dir, `w${++n}`);
  const from = path.join(w, 'from'), to = path.join(w, 'to');
  fs.mkdirSync(path.join(from, 'uploads'), { recursive: true });
  const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(from, rel)), { recursive: true }); fs.writeFileSync(path.join(from, rel), body); };
  const tag = `w${n}`;
  put(`uploads/${tag}-tb.mp4`, 'testbrand video');
  put(`uploads/${tag}-both.jpg`, 'both brands');
  put(`uploads/${tag}-orphan.jpg`, 'no row');
  put(`uploads/${tag}-rec.mp4`, 'a recording');
  run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (?, 'upload', 'tb', 'done', ?)`, T,
    JSON.stringify([{ kind: 'video', file: `${tag}-tb.mp4` }, { kind: 'image', file: `${tag}-both.jpg` }]));
  run(`INSERT INTO productions (brand_id, kind, title, status, upload) VALUES (1, 'upload', 'b1', 'done', ?)`, `${tag}-both.jpg`);
  const old = path.join('/app/engine/data/uploads', `${tag}-rec.mp4`);
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, title, recording) VALUES (?, ?, 'save', ?)`, T, `https://x.test/${tag}`, old).lastInsertRowid);
  put(`radar/${item}/sheet.jpg`, 'a contact sheet');
  put(`thumbs/x-96.jpg`, 'a thumb');
  const dbFile = path.join(w, 'engine.db');
  db.exec(`VACUUM INTO '${dbFile}'`);
  return { w, from, to, dbFile, tag, item, old };
}
const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env } });
const listing = d => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).sort() : [];
const recordings = file => { const c = new DatabaseSync(file); try { return c.prepare('SELECT id, recording FROM radar_items ORDER BY id').all().map(r => ({ ...r })); } finally { c.close(); } };
const planOf = ({ dbFile, from, to }) => { const c = new DatabaseSync(dbFile); try { return migrate.plan(c, { from, to }); } finally { c.close(); } };

test('plan maps a file named by a brand 2 row to brands/2 and an unnamed file to brands/1', () => {
  const w = world();
  const p = planOf(w);
  assert.deepEqual(p.filter(e => path.basename(e.src) === `${w.tag}-tb.mp4`).map(e => [e.brand, path.relative(w.to, e.dst)]), [[T, path.join(String(T), 'uploads', `${w.tag}-tb.mp4`)]]);
  assert.deepEqual(p.filter(e => path.basename(e.src) === `${w.tag}-orphan.jpg`).map(e => [e.brand, path.relative(w.to, e.dst)]), [[1, path.join('1', 'uploads', `${w.tag}-orphan.jpg`)]]);
  assert.deepEqual(p.filter(e => e.src.startsWith(path.join(w.from, 'radar'))).map(e => path.relative(w.to, e.dst)), [path.join(String(T), 'radar', String(w.item), 'sheet.jpg')]);
  assert.ok(!p.some(e => e.src.includes(`${path.sep}thumbs${path.sep}`)), 'thumbs are rebuilt, not copied');
  assert.ok(p.every(e => e.why), 'every line says why');
});

test('plan maps a file named by rows of two brands to both', () => {
  const w = world();
  const p = planOf(w);
  const both = p.filter(e => path.basename(e.src) === `${w.tag}-both.jpg`).map(e => e.brand).sort((a, b) => a - b);
  assert.deepEqual(both, [1, T]);
  const r = cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  for (const b of [1, T]) assert.ok(r.stdout.includes(path.join(w.to, String(b), 'uploads', `${w.tag}-both.jpg`)), `dry-run lists brand ${b}`);
});

test('dry-run copies nothing and changes no row', () => {
  const w = world();
  const before = recordings(w.dbFile);
  const r = cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(listing(w.to), []);
  assert.deepEqual(recordings(w.dbFile), before);
});

test('apply copies, never moves, and rewrites recording to a basename', () => {
  const w = world();
  const fromBefore = listing(w.from);
  const r = cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--apply');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(listing(w.from), fromBefore, 'every source is still there');
  const src = path.join(w.from, 'uploads', `${w.tag}-tb.mp4`);
  const dst = path.join(w.to, String(T), 'uploads', `${w.tag}-tb.mp4`);
  assert.deepEqual(fs.readFileSync(dst), fs.readFileSync(src));
  assert.equal(fs.readFileSync(path.join(w.to, String(T), 'radar', String(w.item), 'sheet.jpg'), 'utf8'), 'a contact sheet');
  assert.equal(recordings(w.dbFile).find(x => x.id === w.item).recording, `${w.tag}-rec.mp4`);
  assert.ok(fs.existsSync(path.join(w.to, String(T), 'uploads', `${w.tag}-rec.mp4`)), 'the recording is copied to its brand');
  const records = fs.readdirSync(w.w).filter(f => /^brand-files-migrate-.*\.json$/.test(f));
  assert.equal(records.length, 1, 'a record next to the database');
});

test('apply twice copies nothing the second time', () => {
  const w = world();
  assert.equal(cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--apply').status, 0);
  const c = new DatabaseSync(w.dbFile);
  try {
    const again = migrate.apply(c, migrate.plan(c, { from: w.from, to: w.to }), { dbFile: w.dbFile, log: () => {} });
    assert.equal(again.copied.length, 0);
    assert.ok(again.skipped > 0);
    assert.deepEqual(again.recordings, [], 'no recording left to rewrite');
  } finally { c.close(); }
});

test('check exits 0 after apply and 1 when a copied file is removed from to', () => {
  const w = world();
  assert.equal(cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--apply').status, 0);
  const ok = cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--check');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /\b0 missing\b/);
  fs.rmSync(path.join(w.to, String(T), 'uploads', `${w.tag}-tb.mp4`));
  const bad = cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--check');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /\b1 missing\b/);
});

test('rollback restores the recording values from the record', () => {
  const w = world();
  assert.equal(cli('--db', w.dbFile, '--from', w.from, '--to', w.to, '--apply').status, 0);
  assert.equal(recordings(w.dbFile).find(x => x.id === w.item).recording, `${w.tag}-rec.mp4`);
  const record = path.join(w.w, fs.readdirSync(w.w).find(f => /^brand-files-migrate-.*\.json$/.test(f)));
  const copied = listing(w.to);
  const r = cli('--db', w.dbFile, '--rollback', record);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(recordings(w.dbFile).find(x => x.id === w.item).recording, w.old);
  assert.deepEqual(listing(w.to), copied, 'rollback deletes nothing');
});

test('refuses to run without --db', () => {
  const r = cli('--dry-run');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--db/);
});
