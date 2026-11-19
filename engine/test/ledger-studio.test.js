// Ledger capture, studio (Task 6): remix picks, develop picks, slide edits and moves, picture repaints, regenerations.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-studio-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '50', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef' });

await import('../server.js');
const { db, run } = await import('../lib/db.js');
const ledger = await import('../lib/ledger.js');
const remix = await import('../lib/remix.js');
const production = await import('../lib/production.js');
const carousel = await import('../lib/carousel.js');
const statics = await import('../lib/statics.js');
const pictures = await import('../lib/pictures.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_studio_1'); return 'bld_studio_1'; },
  get: async ({ to }) => { fs.writeFileSync(to, PNG); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

const rows = () => db.prepare('SELECT * FROM learning_events ORDER BY id').all();
const pl = r => JSON.parse(r.payload);
const ADS = [0, 1, 2].map(i => ({ title: `Adaptation ${i}`, hook: `hook ${i}`, beats: 'b' }));
const saveOf = () => Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis, analysis_status, status)
  VALUES (1, ?, 'tiktok', 'save', 'a', 't', ?, 'done', 'analyzed')`, `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`,
JSON.stringify({ format_name: 'Chart', adaptations: ADS })).lastInsertRowid);

test('using remix k records pick with shown order and losers', () => {
  const item = saveOf();
  const remixes = [0, 1, 2].map(i => ({ axis: 'brand', title: `Remix ${i}`, hook: 'h', keeps: 'k', twist: 't' }));
  const set = Number(run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes) VALUES (1, ?, 'done', ?)`, item, JSON.stringify(remixes)).lastInsertRowid);
  const before = rows().length;
  remix.use(item, set, 1, 1);
  const r = rows().slice(before).filter(x => x.action === 'pick');
  assert.equal(r.length, 1);
  assert.equal(r[0].subject_type, 'remix_set'); assert.equal(r[0].subject_id, String(set));
  assert.equal(r[0].actor_type, 'person'); assert.equal(r[0].actor_id, 1);
  const p = pl(r[0]);
  assert.deepEqual(p.shown.map(x => x.key), [0, 1, 2]);
  assert.equal(p.chosen, 1);
  assert.deepEqual(p.losers, [0, 2]);
  assert.equal(r[0].dedupe_key, `remix_sets:${set}:use:1`);
});

test('develop(n) records pick of adaptation n with the other adaptations as losers; auto develop records actor vetto', () => {
  const item = saveOf();
  const before = rows().length;
  const pid = production.develop(item, 1, { userId: 1 });
  const r = rows().slice(before).filter(x => x.action === 'pick');
  assert.equal(r.length, 1);
  assert.equal(r[0].subject_type, 'production'); assert.equal(r[0].subject_id, String(pid));
  assert.equal(r[0].actor_type, 'person');
  assert.equal(pl(r[0]).chosen, 1); assert.deepEqual(pl(r[0]).losers, [0, 2]);
  assert.deepEqual(pl(r[0]).shown.map(x => x.key), [0, 1, 2]);
  const b2 = rows().length;
  const auto = production.develop(item, 2, { auto: true });
  const a = rows().slice(b2).filter(x => x.action === 'pick');
  assert.equal(a.length, 1); assert.equal(a[0].actor_type, 'vetto'); assert.equal(a[0].subject_id, String(auto));
});

test('saving carousel slide text records edit with before and after; no change writes no row', () => {
  const id = carousel.create({ count: 2, userId: 1 });
  const body = { text_0: 'first', text_1: 'second' };
  carousel.save(id, body);
  const before = rows().length;
  carousel.save(id, body);
  assert.equal(rows().length, before, 'no change, no row');
  carousel.save(id, { text_0: 'first', text_1: 'second, better' });
  const r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(r[0].kind, 'change'); assert.equal(r[0].action, 'edit');
  assert.equal(r[0].subject_type, 'carousel'); assert.equal(r[0].subject_id, String(id));
  assert.deepEqual(pl(r[0]).changes, [{ field: 'slides[1].text', before: 'second', after: 'second, better' }]);
});

test('moving a slide records reorder with before/after order', () => {
  const id = carousel.create({ count: 3, userId: 1 });
  const before = rows().length;
  carousel.move(id, 0, 'down', 1);
  const r = rows().slice(before);
  assert.equal(r.length, 1); assert.equal(r[0].action, 'reorder');
  assert.equal(r[0].subject_type, 'carousel');
  assert.deepEqual(pl(r[0]).before, [0, 1, 2]); assert.deepEqual(pl(r[0]).after, [1, 0, 2]);
  const b2 = rows().length;
  carousel.addSlide(id, 1); carousel.remove(id, 0, 1);
  assert.deepEqual(rows().slice(b2).map(x => x.action), ['add', 'remove']);
});

test('a picture repaint records repaint with its instruction and usd', async () => {
  const id = await statics.create({ headline: 'Dinner, decided' });
  const before = rows().length;
  await (await pictures.start(id, [{ target: 'main', note: 'warmer light' }], { userId: 1 })).done;
  const r = rows().slice(before).filter(x => x.action === 'repaint');
  assert.equal(r.length, 1);
  const p = pl(r[0]);
  assert.equal(p.instruction, 'warmer light'); assert.equal(p.mode, 'new'); assert.equal(p.target, 'main');
  assert.equal(typeof p.usd, 'number');
  assert.equal(r[0].subject_type, 'picture_job');
  assert.match(r[0].dedupe_key, /^picture_jobs:\d+$/);
  assert.equal(r[0].actor_id, 1);
});

test('remix start with a note records regenerate with instruction', () => {
  const item = saveOf();
  const before = rows().length;
  const set = remix.start(item, 1, { note: 'less corporate' });
  const r = rows().slice(before).filter(x => x.action === 'regenerate');
  assert.equal(r.length, 1);
  assert.equal(r[0].subject_type, 'remix_set'); assert.equal(r[0].subject_id, String(set));
  assert.equal(pl(r[0]).instruction, 'less corporate');
  assert.equal(pl(r[0]).what, 'remixes');
});

test('"accepted unchanged" is derivable', () => {
  const item = saveOf();
  const pid = production.develop(item, 0, { userId: 1 });
  assert.equal(ledger.count({ kind: 'decide', action: 'pick', subjectType: 'production', subjectId: pid }), 1);
  assert.equal(ledger.count({ kind: 'change', subjectType: 'production', subjectId: pid }), 0);
});

test('saving a static records edit with flat field names; the same form again writes no row', async () => {
  const id = await statics.create({ headline: 'Dinner, decided' });
  statics.save(id, { headline: 'Dinner, decided', title: 'My static' }, 1);
  const before = rows().length;
  statics.save(id, { headline: 'Dinner, decided', title: 'My static' }, 1);
  assert.equal(rows().length, before);
  statics.save(id, { headline: 'Lunch, decided', title: 'My static' }, 1);
  const r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(r[0].subject_type, 'static');
  assert.deepEqual(pl(r[0]).changes, [{ field: 'words.headline', before: 'Dinner, decided', after: 'Lunch, decided' }]);
});

test('a production id reused by a carousel still records its pick', () => {
  const item = saveOf();
  const pid = production.develop(item, 0, { userId: 1 });
  production.remove(pid);
  const cid = carousel.create({ radarItemId: item, adaptation: 1, userId: 1 });
  assert.equal(cid, pid, 'the id was reused');
  const picks = rows().filter(x => x.action === 'pick' && /^productions:\d+:pick:/.test(x.dedupe_key) && x.dedupe_key.startsWith(`productions:${pid}:pick:`));
  assert.deepEqual(picks.map(x => x.subject_type), ['production', 'carousel']);
});
