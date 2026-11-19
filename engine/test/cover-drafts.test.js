// Cover drafts (lib/cover-drafts.js): rounds of painted backgrounds, the checker's hidden pick, the person's pick on the
// newest round. The painter is stubbed and Claude runs in demo mode: nothing is paid and no network is used.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const images = await import('../lib/images.js');
const drafts = await import('../lib/cover-drafts.js');
const carousel = await import('../lib/carousel.js');
const production = await import('../lib/production.js');
const spend = await import('../lib/spend.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { run, one, all } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
let paints = 0;
let failOn = new Set();
const stub = async () => { paints++; if (failOn.has(paints)) throw Object.assign(new Error('boom'), { retry: false }); return { bytes: PNG, mediaType: 'image/png', usd: 0.01 }; };

let id;
beforeEach(() => {
  paints = 0; failOn = new Set();
  images.setPainter(stub);
  run('DELETE FROM cover_drafts'); run('DELETE FROM image_calls');
  id = carousel.create({ count: 3, title: 'Cover test' });
});
after(() => images.setPainter(null));

const round = async note => { const r = drafts.startRound(id, { note }); await r.done; return r.round; };

test('a round paints 4 drafts and stores scores', async () => {
  assert.equal(await round(), 1);
  const rows = all('SELECT * FROM cover_drafts WHERE production_id = ? AND brand_id = 1 ORDER BY idx', id);
  assert.equal(rows.length, 4);
  assert.equal(paints, 4);
  for (const r of rows) {
    assert.ok(r.file && r.passed === 1 && r.score === 5 && JSON.parse(r.scores).brand_fit === 5 && JSON.parse(r.check_json).passed);
  }
  assert.equal(drafts.estimate(), 4 * images.IMAGE_USD + 4 * 0.004 + 0.005);
});

test('the checker picks the top passed score, hidden until the pick', async () => {
  await round();
  const r = drafts.roundsOf(id);
  const p = production.get(id);
  assert.equal(r.current.length, 4);
  assert.equal(p.cover_checker_id, r.current[0].id, 'equal scores: the lower idx');
  assert.equal(drafts.revealed(p), false);
  assert.equal(drafts.checkerPick([
    { id: 1, idx: 0, passed: 1, score: 6 }, { id: 2, idx: 1, passed: 0, score: 9 }, { id: 3, idx: 2, passed: 1, score: 7.5 },
    { id: 4, idx: 3, passed: 1, score: 7.5 }, { id: 5, idx: 4, passed: 1, score: null }]), 3);
  assert.equal(drafts.checkerPick([{ id: 1, idx: 0, passed: 0, score: 9 }]), null);
});

test('only the newest round can be picked', async () => {
  await round();
  const first = drafts.roundsOf(id).current[0];
  await round('warmer');
  const r = drafts.roundsOf(id);
  assert.equal(r.newest, 2);
  assert.equal(r.earlier.length, 4);
  assert.throws(() => drafts.pick(id, first.id, {}), /earlier round/);
});

test('a failed draft cannot be picked', async () => {
  failOn = new Set([1]);
  await round();
  const bad = drafts.roundsOf(id).current[0];
  assert.deepEqual([bad.file, bad.passed], [null, 0]);
  assert.match(bad.note, /boom/);
  assert.throws(() => drafts.pick(id, bad.id, {}), /broke a hard rule/);
  assert.notEqual(production.get(id).cover_checker_id, bad.id);
});

test('a second pick in a round is refused', async () => {
  await round();
  const [a, b] = drafts.roundsOf(id).current;
  const r = drafts.pick(id, a.id, { why: 'x'.repeat(300) });
  assert.equal(r.agrees, true);
  assert.equal(production.get(id).cover_why.length, 200);
  assert.equal(drafts.revealed(production.get(id)), true);
  assert.throws(() => drafts.pick(id, b.id, {}), /already picked for this round/);
});

test('no fourth round', async () => {
  await round(); await round(); await round();
  assert.equal(drafts.roundsOf(id).redraftsLeft, 0);
  assert.throws(() => drafts.startRound(id, {}), /No redrafts left\./);
});

test('a round already running is refused', async () => {
  const r = drafts.startRound(id, {});
  assert.equal(drafts.roundsOf(id).running, true);
  assert.throws(() => drafts.startRound(id, {}), /Drafts are being painted\./);
  await r.done;
  assert.equal(drafts.roundsOf(id).running, false);
});

test('the cap refuses a round before any paint', async () => {
  const before = spend.limits(1).cap;
  spend.setLimits(1, { cap: 0.01 });
  try {
    assert.throws(() => drafts.startRound(id, {}), e => e.name === 'SpendCapError');
  } finally { spend.setLimits(1, { cap: before }); }
  assert.equal(paints, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM cover_drafts WHERE brand_id = 1').n, 0);
});

test('a pick puts the draft on slide 1 as AI', async () => {
  await round();
  const d = drafts.roundsOf(id).current[2];
  drafts.pick(id, d.id, { userId: 1 });
  const s = carousel.slidesOf(production.get(id))[0];
  assert.deepEqual([s.file !== d.file, s.ai], [true, true]);
  assert.deepEqual(fs.readFileSync(path.join(UPLOADS, s.file)), PNG);
  assert.equal(production.get(id).cover_draft_id, d.id);
});

test('another brand cannot see or pick the drafts', async () => {
  await round();
  const d = drafts.roundsOf(id).current[0];
  const b2 = Number(run(`INSERT INTO brands (slug, name) VALUES ('cover-two', 'Cover Two')`).lastInsertRowid);
  await withBrand(b2, async () => {
    const r = drafts.roundsOf(id);
    assert.deepEqual([r.newest, r.current.length, r.earlier.length], [0, 0, 0]);
    assert.throws(() => drafts.pick(id, d.id, {}), /does not exist/);
  });
});

test('a pick is refused while a round is running', async () => {
  await round();
  const d = drafts.roundsOf(id).current[0];
  const r = drafts.startRound(id, {});
  assert.throws(() => drafts.pick(id, d.id, {}), /Drafts are being painted\./);
  await r.done;
});

test('a later pick keeps the earlier draft file', async () => {
  await round();
  const a = drafts.roundsOf(id).current[0];
  drafts.pick(id, a.id, {});
  await round();
  drafts.pick(id, drafts.roundsOf(id).current[1].id, {});
  assert.ok(fs.existsSync(path.join(UPLOADS, a.file)));
});
