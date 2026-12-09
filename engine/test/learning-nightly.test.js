// The nightly learning job (lib/learning/nightly.js) and its report (lib/learning/report.js): the scheduler runs it
// once a day per brand with learning on, never for a brand with it off; a failed step leaves the day open and the
// retry writes nothing twice; the metrics pull is skipped while fresh. Nothing is pulled and no model is called.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-nightly-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run, one } = await import('../lib/db.js');
const { writePulled } = await import('../lib/checkpoints.js');   // a pulled checkpoint in post_checkpoints, as capture writes it
const { B, withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID } = await import('../lib/brand.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const ledger = await import('../lib/ledger.js');
await import('../lib/posted.js');   // the productions table and its TikTok columns
const sch = await import('../lib/scheduler.js');
const store = await import('../lib/learning/store.js');
const nightly = await import('../lib/learning/nightly.js');
const report = await import('../lib/learning/report.js');
const cal = await import('../lib/learning/calibration.js');

const T = await withTestBrand(() => B());
const H = 3600000, DAY = 24 * H;
const sql = t => new Date(t).toISOString().replace('T', ' ').slice(0, 19);
const snapshots = id => one('SELECT COUNT(*) AS n FROM learning_snapshots WHERE brand_id = ?', id).n;
// The machine's and the daily set's work, stood in for: the tick only exercises the learning hook here.
const tickDeps = (learning = {}) => ({ pullOrganic: async () => ({}), pullReport: async () => ({}), dailyBuild: async () => ({ setId: 0, options: 0 }), learning });

test('tick runs nightly once per day for a brand with learning on', async () => {
  await withTestBrand(() => store.setLearning(true));
  let reports = 0;
  const deps = tickDeps({ override: { report: () => { reports++; } } });
  const t0 = new Date('2026-11-19T10:00:00Z');   // 11:00 in Berlin
  await sch.tick(t0, deps);
  await sch.tick(new Date(t0.getTime() + H), deps);
  assert.equal(reports, 1, 'once a day');
  assert.equal(await withTestBrand(() => store.setting('last_learning_day')), '2026-11-19');
  await sch.tick(new Date('2026-11-20T01:30:00Z'), deps);   // 02:30 in Berlin: before 03:00
  assert.equal(reports, 1);
  await sch.tick(new Date('2026-11-20T03:00:00Z'), deps);
  assert.equal(reports, 2, 'the next day');
  await withTestBrand(() => store.setLearning(false));
});

test('tick never runs nightly for brand 1 with learning off', async () => {
  const brand1 = one('SELECT id, slug, name FROM brands WHERE id = ?', FEEDME_BRAND_ID);
  assert.equal(withBrand(brand1, () => store.learningOn()), false);
  await sch.tick(new Date('2026-11-21T10:00:00Z'), tickDeps());
  assert.equal(snapshots(FEEDME_BRAND_ID), 0);
  assert.equal(one(`SELECT COUNT(*) AS n FROM learning_events WHERE brand_id = ? AND (kind = 'predict' OR (kind = 'outcome' AND action = 'checkpoint'))`, FEEDME_BRAND_ID).n, 0);
  assert.equal(withBrand(brand1, () => store.setting('last_learning_day')), null);
});

test('nightly retries after failure and does not duplicate', () => withTestBrand(async () => {
  store.setLearning(true);
  const now = Date.UTC(2026, 10, 22, 10);
  const pid = Number(run(`INSERT INTO productions (brand_id, kind, title, status, tiktok_video_id, tiktok_account_id, tiktok_linked_at) VALUES (?, 'carousel', 'p', 'done', '7299', 9, ?)`,
    T, sql(now - 60 * H)).lastInsertRowid);
  for (const h of [25, 50]) run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, taken_at) VALUES (?, ?, 'tiktok', ?, ?)`, T, pid, h * 10, sql(now - (60 - h) * H));
  const checkpoints = () => ledger.count({ kind: 'outcome', action: 'checkpoint', subjectId: pid });
  const day = '2026-11-22';
  store.setSetting('last_learning_day', null);
  const first = await nightly.run(new Date(now), { deps: { override: { score: () => { throw new Error('score down'); } } } });
  assert.equal(first.steps.score, 'score down');
  assert.equal(first.steps.report, 'ok', 'the later steps still run');
  assert.equal(store.setting('last_learning_day'), null);
  assert.equal(nightly.due(new Date(now + H)), true, 'the next tick retries');
  const n = checkpoints();
  assert.equal(n, 2);
  const second = await nightly.run(new Date(now + H));
  assert.ok(Object.values(second.steps).every(v => v === 'ok' || v === 'skipped'), JSON.stringify(second.steps));
  assert.equal(checkpoints(), n);
  assert.equal(store.setting('last_learning_day'), day);
  assert.equal(one('SELECT COUNT(*) AS n FROM learning_snapshots WHERE brand_id = ? AND day = ?', T, day).n, 1);
  assert.equal(nightly.due(new Date(now + 2 * H)), false);
  store.setLearning(false);
}));

test('nightly skips the metrics pull when the last pull is fresh', () => withTestBrand(async () => {
  store.setLearning(true);
  const now = Date.UTC(2026, 10, 23, 10);
  let pulls = 0;
  const pullAllMetrics = async () => { pulls++; return 0; };
  store.setSetting('last_metrics_pull', String(now - H));
  assert.equal((await nightly.run(new Date(now), { deps: { pullAllMetrics } })).steps.metrics, 'skipped');
  assert.equal(pulls, 0);
  store.setSetting('last_metrics_pull', String(now - 7 * H));
  assert.equal((await nightly.run(new Date(now), { deps: { pullAllMetrics } })).steps.metrics, 'ok');
  assert.equal(pulls, 1);
  assert.equal(store.setting('last_metrics_pull'), String(now));
  store.setLearning(false);
}));

test('report says not enough posts below 5', () => {
  const card = report.build({ day: '2026-11-19', outcomes: { reached: 2, judged: 0, beat: 0 }, calibration: { n: 0 }, fortnight: { topMatch: { n: 0, rate: null } } });
  assert.deepEqual(card.lines, ['Not enough posts to judge yet.']);
  assert.equal(card.title, 'What I learned today');
});

// A brand with no earlier rows, so its numbers are only the ones put in here.
test('report numbers match calibration()', async () => {
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES ('nightly-r', 'Nightly R', 'UTC')`).lastInsertRowid);
  await withBrand({ id, slug: 'nightly-r', name: 'Nightly R' }, async () => {
    store.setLearning(true);
    const now = Date.UTC(2026, 10, 24, 10);
    const rows = [['b', 0.8, 1.2], ['b', 0.6, 0.5], ['a', 0.3, 1.4], ['b', 0.9, 2], ['a', 0.2, 0.7]];
    let n = 0;
    for (const [chosen, p, ratio] of rows) {
      const set = { type: 'test_set', id: `r${++n}` };
      const pid = { a: 700000 + 2 * n, b: 700001 + 2 * n };
      const options = ['a', 'b'].map(k => ({ key: k, rank: k === 'b' ? 1 : 2, p: k === chosen ? p : 0.1, piece: { type: 'production', id: pid[k] } }));
      ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: set, at: new Date(now - 10 * DAY).toISOString(), payload: { set: 'x', options, top: 'b' } });
      ledger.record({}, { kind: 'decide', action: 'pick', subject: set, at: new Date(now - 10 * DAY + H).toISOString(), payload: { chosen, shown: [], losers: [] } });
      for (const [mark, age] of [['48h', 48], ['7d', 168]]) {
        writePulled({ brand_id: id, production_id: pid[chosen], video_id: 'v', tiktok_account_id: 1, mark, posted_at: sql(now - 9 * DAY), snapshot_id: 0,
          taken_at: sql(now - 9 * DAY + age * H), age_h: age, views: 100, median_views: 100, median_n: 6, ratio });
      }
    }
    const r = await nightly.run(new Date(now));
    assert.equal(r.failed, false, JSON.stringify(r.steps));
    const c = cal.calibration({ days: 30, checkpoint: '7d', now });
    const f = cal.calibration({ days: 14, checkpoint: '7d', now });
    assert.equal(c.n, 5);
    assert.deepEqual(r.report.numbers.calibration, { n: c.n, brier: c.brier, predicted: c.predicted, observed: c.observed });
    assert.deepEqual(r.report.numbers.topMatch, { n: f.topMatch.n, rate: f.topMatch.rate });
    assert.deepEqual([r.report.numbers.judged48, r.report.numbers.beat48], [5, 3]);
    assert.deepEqual(r.report.lines, [
      '5 posts reached 48h; 3 beat the median.',
      'Top pick matched your pick 3 of 5 times this fortnight.',
      `Calibration: predictions said ${Math.round(c.predicted * 100)}%, 60% happened.`,
    ]);
    assert.deepEqual(store.snapshot('2026-11-24').report, r.report);
  });
});
