// Learning isolation across two brands: brand 1 (learning off) and the test brand (learning on) both have picks, nos,
// posts' metrics and Radar rows; one scheduler tick runs the nightly job. Brand 1 gets no learning rows; nothing the test
// brand learned (memory, learners, rubric, proposals, ladder, the Hub's learning card) carries brand 1's ids or text.
// The proposals route's 404 for another brand's id is in learning-hub.test.js. Nothing is pulled; no model is called.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-isolation-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run, one, all } = await import('../lib/db.js');
const { writePulled } = await import('../lib/checkpoints.js');   // a pulled checkpoint in post_checkpoints, as capture writes it
const { B, withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID } = await import('../lib/brand.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
await import('../lib/posted.js');
const { liveData } = await import('../lib/r16-data.js');
const anatomy = await import('../lib/anatomy.js');
const ledger = await import('../lib/ledger.js');
const sch = await import('../lib/scheduler.js');
const store = await import('../lib/learning/store.js');
const memory = await import('../lib/learning/memory.js');

const NOW = new Date('2026-11-24T10:00:00Z');   // a Tuesday, 11:00 in Berlin
const DAY = 864e5;
const T = await withTestBrand(() => B());
const brand1 = one('SELECT id, slug, name FROM brands WHERE id = ?', FEEDME_BRAND_ID);
const tickDeps = { pullOrganic: async () => ({}), pullReport: async () => ({}), dailyBuild: async () => ({ setId: 0, options: 0 }), learning: {} };
const labels = hook => Object.fromEntries(Object.keys(anatomy.DIMENSIONS).map(k => [k, { value: k === 'hook_type' ? hook : 'unclear', confidence: 0.9 }]));
let n = 0;

// One brand's history: predicted and picked sets, a no, 7d checkpoints of its productions and Radar rows.
function seed({ mark, pidBase, hooks }) {
  const at = t => new Date(NOW.getTime() - t).toISOString();
  for (let i = 0; i < 6; i++) {
    const subject = { type: 'iso_set', id: `${mark}-${i}` };
    const options = ['a', 'b'].map((key, j) => ({ key, what: `${mark} option ${key}`, features: { hook_type: hooks[j] }, piece: { type: 'production', id: pidBase + 2 * i + j } }));
    ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject, at: at(3 * DAY), payload: { set: 'x', top: 'a', options } });
    ledger.record({}, { kind: 'decide', action: 'pick', subject, at: at(3 * DAY - 3600e3), payload: { chosen: 'a', shown: [], losers: [], production_id: pidBase + 2 * i, what: `${mark} option a` } });
    writePulled({ brand_id: B(), production_id: pidBase + 2 * i, video_id: 'v', tiktok_account_id: 1, mark: '7d', posted_at: '2026-11-10 10:00:00', snapshot_id: 0,
      taken_at: '2026-11-17 10:00:00', age_h: 168, views: 1000, likes: 10 + i, shares: 5 + i, median_views: 100, median_n: 6, ratio: 1 });
  }
  ledger.record({}, { kind: 'decide', action: 'veto', subject: { type: 'iso_idea', id: mark }, at: at(2 * DAY), payload: { what: `${mark} vetoed idea` } });
  for (const [hook, outlier] of [[hooks[0], 4], [hooks[1], 1]]) for (let i = 0; i < 5; i++) {
    run(`INSERT INTO radar_items (brand_id, url, author_name, analysis, analysis_status, pack) VALUES (?, ?, ?, ?, 'done', ?)`, B(), `https://www.tiktok.com/@${mark}/video/${++n}`, mark,
      JSON.stringify({ anatomy: { version: anatomy.VERSION, labels: labels(hook) } }), JSON.stringify({ creator: { outlier }, stats: { views: 1000, upload_date: '20261001' } }));
  }
}

test('learning isolation across two brands', async () => {
  withBrand(brand1, () => seed({ mark: 'BRANDONEMARK', pidBase: 610000, hooks: ['identity', 'listicle'] }));
  await withTestBrand(() => { seed({ mark: 'twomark', pidBase: 720000, hooks: ['curiosity', 'proof'] }); store.setLearning(true); });

  await sch.tick(NOW, tickDeps);

  for (const t of ['learning_snapshots', 'learning_proposals', 'learning_prompts']) {
    assert.equal(one(`SELECT COUNT(*) AS n FROM ${t} WHERE brand_id = ?`, FEEDME_BRAND_ID).n, 0, t);
  }
  assert.equal(one(`SELECT COUNT(*) AS n FROM learning_events WHERE brand_id = ? AND kind = 'predict' AND action <> 'rank'`, FEEDME_BRAND_ID).n, 0, 'no scores for brand 1');
  assert.equal(withBrand(brand1, () => store.setting('last_learning_day')), null);
  assert.equal(withBrand(brand1, () => 'learning' in liveData({ now: NOW })), false);

  await withTestBrand(() => {
    assert.ok(store.setting('last_learning_day'), 'the test brand ran');
    const snap = store.snapshot();
    const learned = JSON.stringify({ snap, memory: memory.build({ asOf: NOW.getTime() }), proposals: store.proposals(), card: liveData({ now: NOW }).learning,
      scores: all(`SELECT payload FROM learning_events WHERE brand_id = ? AND kind = 'predict' AND action = 'score'`, T) });
    assert.ok(learned.includes('twomark vetoed idea') && learned.includes('curiosity'), 'control: its own history is there');
    assert.ok(snap.items.ladder && snap.rubric && snap.taste && snap.results, Object.keys(snap).join());
    for (const leak of ['BRANDONEMARK', 'identity', 'listicle']) assert.ok(!learned.includes(leak), `leaked: ${leak}`);
    assert.doesNotMatch(learned, /\b61\d{4}\b/, 'no brand 1 production id');
    assert.equal(snap.items.ladder.gate.sets, 6, 'the gate counts only its own picks');
  });
});
