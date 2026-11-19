// The daily set (lib/daily-set.js): each morning a brand with content.daily_options gets that many carousel options built
// from its radar saves, the last one a labelled new angle, and a person picks one. Claude runs in demo mode and the
// painter is stubbed: nothing is paid and no network is used.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';

const images = await import('../lib/images.js');
const daily = await import('../lib/daily-set.js');
const spend = await import('../lib/spend.js');
const sch = await import('../lib/scheduler.js');
const { run, one, all } = await import('../lib/db.js');
const { B } = await import('../lib/brand-context.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
let paints = 0;
images.setPainter(async () => { paints++; return { bytes: PNG, mediaType: 'image/png', usd: 0.01 }; });
after(() => images.setPainter(null));

const T = await withTestBrand(() => B());
// Berlin is UTC+1 in November: 05:00 UTC is 06:00 there.
const NOON = new Date('2026-11-20T11:00:00Z');
const REMIXES = JSON.stringify(['brand', 'odd', 'audience'].map(axis => ({ axis, title: `${axis} remix`, hook: 'Stop raking wrong', twist: 'a twist', for_whom: 'small gardens' })));
let vid = 7000;

// A save ready for the daily set: analysed, not archived, not a duplicate, with a done remix set. Returns its id.
function save({ remix = true, status = 'new', duplicateOf = null, analysis = 'done' } = {}) {
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, title, why, signal, analysis, analysis_status, status, duplicate_of)
    VALUES (?, ?, 'Rake test', 'it works', 'save', '{}', ?, ?, ?)`, T, `https://www.tiktok.com/@maker/video/${++vid}`, analysis, status, duplicateOf).lastInsertRowid);
  if (remix) run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes) VALUES (?, ?, 'done', ?)`, T, id, REMIXES);
  return id;
}
const carousels = () => one(`SELECT COUNT(*) AS n FROM productions WHERE brand_id = ? AND kind = 'carousel'`, T).n;
const optionsOf = setId => all('SELECT * FROM daily_options WHERE set_id = ? AND brand_id = ? ORDER BY k', setId, T);

beforeEach(() => {
  paints = 0;
  for (const t of ['daily_options', 'daily_sets', 'cover_drafts', 'remix_sets', 'radar_items', 'trend_snapshots', 'trend_videos']) run(`DELETE FROM ${t} WHERE brand_id = ?`, T);
  run(`DELETE FROM productions WHERE brand_id = ? AND kind = 'carousel'`, T);
});

test('brand 1 never builds', () => {
  assert.equal(daily.count(brandCtx()), 0);
  assert.equal(daily.due(NOON), false);
});

test('three options, the last one a labelled new angle', () => withTestBrand(async () => {
  for (let i = 0; i < 3; i++) save();
  assert.equal(daily.count(brandCtx()), 3);
  assert.equal(daily.due(NOON), true);
  const r = await daily.build(NOON);
  await r.done;
  assert.equal(r.options, 3);
  const set = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', r.setId, T);
  assert.deepEqual([set.day, set.status, set.error], ['2026-11-20', 'done', null]);
  const opts = optionsOf(r.setId);
  assert.deepEqual(opts.map(o => o.k), [0, 1, 2]);
  assert.deepEqual(opts.map(o => o.exploration), [0, 0, 1]);
  assert.ok(opts[2].label.startsWith('New angle: '), opts[2].label);
  assert.equal(opts[2].label, `New angle: ${daily.REMIX_AXES[opts[2].axis].label}`);
  assert.equal(new Set(opts.map(o => o.radar_item_id)).size, 3, 'one save per option');
  for (const o of opts) {
    const p = one('SELECT * FROM productions WHERE id = ? AND brand_id = ?', o.production_id, T);
    const slides = JSON.parse(p.slides);
    assert.equal(p.kind, 'carousel');
    assert.equal(p.radar_item_id, o.radar_item_id);
    assert.equal(slides.length, 5);
    assert.ok(slides.every(s => s.text.startsWith('[demo] slide') && s.bg.startsWith('[demo]') && s.fit === 'auto'));
    assert.ok(o.caption);
  }
  assert.equal(one('SELECT COUNT(DISTINCT production_id) AS n FROM cover_drafts WHERE brand_id = ?', T).n, 3, 'a cover round per option');
  assert.ok(paints > 0);
  assert.equal(daily.due(NOON), false, 'today has its set');
  const t = daily.today(NOON);
  assert.equal(t.set.id, r.setId);
  assert.deepEqual(t.options.map(o => o.href), opts.map(o => `/productions/${o.production_id}`));
  assert.ok(t.options.every(o => o.title && 'cover' in o && 'flag' in o));
}));

test('a second tick on the same day adds nothing', () => withTestBrand(async () => {
  for (let i = 0; i < 3; i++) save();
  const a = await daily.build(NOON);
  await a.done;
  const n = carousels();
  const b = await daily.build(new Date(NOON.getTime() + 3600 * 1000));
  await b.done;
  assert.equal(b.setId, a.setId);
  assert.equal(b.options, 0);
  assert.equal(carousels(), n);
  assert.equal(one('SELECT COUNT(*) AS n FROM daily_sets WHERE brand_id = ?', T).n, 1);
}));

test('one ready save gives a partial set of 1', () => withTestBrand(async () => {
  const ready = save();
  save({ remix: false });
  save({ status: 'archived' });
  save({ duplicateOf: ready });
  save({ analysis: 'pending' });
  const r = await daily.build(NOON);
  await r.done;
  const set = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', r.setId, T);
  assert.deepEqual([set.status, set.error], ['partial', 'Only 1 save is ready.']);
  const opts = optionsOf(r.setId);
  assert.deepEqual(opts.map(o => [o.radar_item_id, o.exploration]), [[ready, 0]]);
}));

test('no ready save is an error set with an honest zero', () => withTestBrand(async () => {
  save({ remix: false });
  const r = await daily.build(NOON);
  const set = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', r.setId, T);
  assert.deepEqual([set.status, set.error, r.options], ['error', '0 saves are ready.', 0]);
}));

test('a save shown in 2 sets is not offered again', () => withTestBrand(async () => {
  const oldest = save();
  for (let i = 0; i < 3; i++) save();
  const day = n => new Date(NOON.getTime() + n * 86400 * 1000);
  for (const n of [0, 1]) { const r = await daily.build(day(n)); await r.done; assert.equal(r.options, 3); }
  const r = await daily.build(day(2));
  await r.done;
  assert.deepEqual(optionsOf(r.setId).map(o => o.radar_item_id), [oldest], 'the three shown twice are left out');
  assert.equal(daily.REPEAT_MAX, 2);
}));

test('exploration takes the least-picked axis', () => withTestBrand(() => {
  assert.equal(daily.explorationAxis(), 'odd', 'no picks: a tie, which goes to odd');
  const pickOn = (axis, daysAgo, day) => {
    const s = Number(run(`INSERT INTO daily_sets (brand_id, day, status, picked_k, picked_at) VALUES (?, ?, 'done', 0, datetime('now', ?))`, T, day, `-${daysAgo} days`).lastInsertRowid);
    run(`INSERT INTO daily_options (brand_id, set_id, k, axis) VALUES (?, ?, 0, ?)`, T, s, axis);
  };
  pickOn('odd', 1, '2026-01-01');
  assert.equal(daily.explorationAxis(), 'brand', 'brand and audience tie at 0, odd is not in the tie: the first in order');
  pickOn('brand', 2, '2026-01-02');
  pickOn('brand', 3, '2026-01-03');
  pickOn('audience', 20, '2026-01-04');
  assert.equal(daily.explorationAxis(), 'audience', 'a pick older than 14 days does not count');
  pickOn('audience', 4, '2026-01-05');
  assert.equal(daily.explorationAxis(), 'odd', 'odd and audience tie at 1: odd');
}));

test('candidates rank by outperformance, else newest first', () => withTestBrand(() => {
  const ids = [save(), save(), save()];
  assert.deepEqual(daily.candidates(NOON).map(i => i.id), [...ids].reverse(), 'no scores: newest first');
  const nowSec = Math.floor(NOON.getTime() / 1000);
  const score = (id, plays) => {
    const tid = one('SELECT url FROM radar_items WHERE id = ? AND brand_id = ?', id, T).url.match(/video\/(\d+)/)[1];
    run('INSERT INTO trend_videos (brand_id, id, created_at, followers) VALUES (?, ?, ?, 1000)', T, tid, nowSec - 86400);
    run('INSERT INTO trend_snapshots (brand_id, video_id, plays, followers, taken_at) VALUES (?, ?, ?, 1000, ?)', T, tid, plays, nowSec);
  };
  score(ids[0], 50000);
  score(ids[1], 9000);
  assert.deepEqual(daily.candidates(NOON).map(i => i.id), [ids[0], ids[1], ids[2]], 'best outperformance first, no score last');
}));

test('the cap refuses the build before any call', () => withTestBrand(async () => {
  for (let i = 0; i < 3; i++) save();
  spend.setLimits(T, { cap: 0.01 });
  try {
    const r = await daily.build(NOON);
    const set = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', r.setId, T);
    assert.equal(set.status, 'error');
    assert.match(set.error, /Spend cap reached for this brand/);
    assert.equal(r.options, 0);
    assert.equal(carousels(), 0, 'no carousel written');
    assert.equal(paints, 0, 'nothing painted');
    assert.equal(one('SELECT COUNT(*) AS n FROM generations WHERE brand_id = ? AND task = ?', T, 'daily_carousel')?.n ?? 0, 0);
  } finally { spend.setLimits(T, { cap: null }); }
}));

test('pick returns shown order and losers; a second pick throws', () => withTestBrand(async () => {
  for (let i = 0; i < 3; i++) save();
  const r = await daily.build(NOON);
  await r.done;
  const opts = optionsOf(r.setId);
  assert.throws(() => daily.pick(r.setId, 7, { userId: null }), /This option does not exist\./);
  const got = daily.pick(r.setId, 1, { userId: null, why: '  Funny hook ' });
  assert.deepEqual(got, {
    productionId: opts[1].production_id, key: 1,
    shown: [{ key: 0, production_id: opts[0].production_id }, { key: 1, production_id: opts[1].production_id },
      { key: 2, production_id: opts[2].production_id, exploration: true }],
    losers: [0, 2],
  });
  const set = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', r.setId, T);
  assert.deepEqual([set.picked_k, set.why], [1, 'Funny hook']);
  assert.ok(set.picked_at);
  assert.throws(() => daily.pick(r.setId, 0, { userId: null }), /Today's pick is already made\./);
  assert.deepEqual(daily.whyChips(), ['Funny hook']);
}));

test('another brand cannot pick this brand\'s set', async () => {
  const setId = await withTestBrand(async () => { save(); const r = await daily.build(NOON); await r.done; return r.setId; });
  assert.throws(() => daily.pick(setId, 0, { userId: null }), /This option does not exist\./);
});

test('the scheduler builds at 06:00 local, not before', () => withTestBrand(async () => {
  for (let i = 0; i < 3; i++) save();
  const deps = { pullOrganic: async () => ({}), pullReport: async () => ({}) };
  await sch.tick(new Date('2026-11-25T04:45:00Z'), deps);   // 05:45 in Berlin
  assert.equal(one(`SELECT COUNT(*) AS n FROM daily_sets WHERE brand_id = ? AND day = '2026-11-25'`, T).n, 0);
  await sch.tick(new Date('2026-11-25T05:00:00Z'), deps);   // 06:00 in Berlin
  const set = one(`SELECT * FROM daily_sets WHERE brand_id = ? AND day = '2026-11-25'`, T);
  assert.ok(set, 'built at 06:00');
  assert.equal(optionsOf(set.id).length, 3);
  assert.equal(one(`SELECT COUNT(*) AS n FROM daily_sets WHERE brand_id = 1`).n, 0, 'brand 1 has no set');
}));
