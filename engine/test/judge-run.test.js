// The judge blind test (lib/judge-run.js, routes/judge.js): each candidate model scores the cover of past posts from the
// picture and caption alone; Spearman's rho with the real views says which one orders them best. Fetch is stubbed.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-judge-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', ENGINE_JUDGE_MODELS: 'model-a,model-b' });

const sent = [];
let answer = () => '{}';
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('http://127.0.0.1:')) return realFetch(url, opts);   // the app's own pages
  if (!String(url).startsWith('https://api.anthropic.com')) throw new Error(`unexpected fetch ${url}`);
  const body = JSON.parse(opts.body);
  sent.push(body);
  const text = answer(body);
  return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 20 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { modes, config } = await import('../lib/config.js');
modes.claude = 'real';
const J = await import('../lib/judge-run.js');
const store = await import('../lib/tiktok-store.js');
const spend = await import('../lib/spend.js');
const auth = await import('../lib/auth.js');
const { run, one, all } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { createApp } = await import('../server.js');

let server, base, admin;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await auth.setPassword(1, 'a-long-test-password-1');
  const body = Buffer.from(JSON.stringify({ uid: 1, via: 'own', sv: one('SELECT session_version FROM users WHERE id = 1').session_version, exp: Date.now() + 3600e3 })).toString('base64url');
  admin = `fm_session=${body}.${crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url')}`;
});
after(() => { globalThis.fetch = realFetch; server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const VIEWS = k => 10000 + k * 137;   // five digits, never in a prompt by chance
const LIKES = k => 3300 + k;
function seed(n, brandId = 1) {
  for (let k = 1; k <= n; k++) {
    store.upsertVideo(brandId, { video_id: `v${k}`, caption: `Post ${k} caption`, format: 'photo' });
    store.addSnapshot(brandId, `v${k}`, { source: 'demo', views: VIEWS(k), likes: LIKES(k), comments: 5, shares: 2 });
  }
}
const rankOf = body => Number(/Post (\d+) caption/.exec(JSON.stringify(body.messages))?.[1]);
const scores = v => JSON.stringify({ scores: { stopping_power: v, fits_hook: v, brand_fit: v, text_space: v, image_quality: v }, notes: 'ok' });
// A is perfect (higher views, higher score); B is a fixed scramble.
const SCRAMBLE = [7, 2, 9, 1, 8, 3, 10, 4, 6, 5, 2, 7];
const judge = body => (body.model === 'model-a' ? scores(rankOf(body) * 0.8) : scores(SCRAMBLE[rankOf(body) - 1]));
const wipe = () => { run('DELETE FROM judge_scores WHERE brand_id = 1'); run('DELETE FROM judge_runs WHERE brand_id = 1'); run('DELETE FROM tiktok_video_snapshots WHERE brand_id = 1'); run('DELETE FROM tiktok_videos WHERE brand_id = 1'); };
beforeEach(() => { wipe(); sent.length = 0; answer = judge; });

test('posts without views and boosted posts are left out', () => {
  seed(3);
  store.upsertVideo(1, { video_id: 'noviews', caption: 'x' });
  store.addSnapshot(1, 'noviews', { source: 'demo', views: null });
  store.upsertVideo(1, { video_id: 'boosted', caption: 'y' });
  store.addSnapshot(1, 'boosted', { source: 'demo', views: 99999 });
  store.markBoosted(1, 'boosted');
  store.upsertVideo(1, { video_id: 'nosnap', caption: 'z' });
  assert.deepEqual(J.postsFor().map(p => p.video_id).sort(), ['v1', 'v2', 'v3']);
  assert.equal(J.postsFor()[0].views !== null, true);
});

test('fewer than 10 posts refuses with the count', () => {
  seed(4);
  assert.throws(() => J.start({ models: ['model-a', 'model-b'], userId: 1 }), /Only 4 posts have views; the test needs 10\./);
  assert.throws(() => J.start({ models: ['model-a'], userId: 1 }), /The test needs at least 2 models\./);
  assert.equal(sent.length, 0);
});

test('the model never sees a number', async () => {
  seed(12);
  await J.run(J.start({ models: ['model-a', 'model-b'], userId: 1 }));
  assert.ok(sent.length >= 24);
  for (const b of sent) {
    const text = JSON.stringify(b.messages);
    for (let k = 1; k <= 12; k++) assert.ok(!text.includes(String(VIEWS(k))) && !text.includes(String(LIKES(k))), `post ${k} numbers in the prompt`);
  }
});

test('a perfect judge gets rho 1 and wins', async () => {
  seed(12);
  const id = J.start({ models: ['model-a', 'model-b'], userId: 1 });
  await J.run(id);
  const r = JSON.parse(one('SELECT * FROM judge_runs WHERE id = ? AND brand_id = 1', id).result);
  const a = r.models.find(m => m.model === 'model-a'), b = r.models.find(m => m.model === 'model-b');
  assert.ok(Math.abs(a.rho_views - 1) < 1e-9);
  assert.ok(b.rho_views < 0.9);
  assert.equal(a.n, 12);
  assert.equal(r.winner, 'model-a');
  assert.equal(one('SELECT status FROM judge_runs WHERE id = ? AND brand_id = 1', id).status, 'done');
  assert.equal(one('SELECT COUNT(*) AS n FROM judge_scores WHERE run_id = ? AND brand_id = 1 AND ok = 1', id).n, 24);
  // each candidate was asked for by name
  assert.deepEqual([...new Set(sent.map(b => b.model))].sort(), ['model-a', 'model-b']);
});

test('a failing call is counted, not fatal', async () => {
  seed(12);
  answer = body => (body.model === 'model-b' && rankOf(body) <= 2 ? 'I cannot rate this.' : judge(body));
  const id = J.start({ models: ['model-a', 'model-b'], userId: 1 });
  await J.run(id);
  const r = JSON.parse(one('SELECT result FROM judge_runs WHERE id = ? AND brand_id = 1', id).result);
  const b = r.models.find(m => m.model === 'model-b');
  assert.equal(b.failed, 2);
  assert.equal(b.n, 10);
  const bad = all('SELECT * FROM judge_scores WHERE run_id = ? AND brand_id = 1 AND ok = 0', id);
  assert.equal(bad.length, 2);
  assert.ok(bad.every(x => x.error));
  assert.equal(one('SELECT status FROM judge_runs WHERE id = ? AND brand_id = 1', id).status, 'done');
});

test('the cap refuses before any call', () => {
  seed(12);
  // The judge's calls are text (spend.guard('text')): a brand at its cap is refused.
  spend.setLimits(1, { cap: 0.5 });
  const g = Number(run("INSERT INTO generations (brand_id, task, cost_usd) VALUES (1, 'judge-cap-test', 0.6)").lastInsertRowid);
  try {
    assert.throws(() => J.start({ models: ['model-a', 'model-b'], userId: 1 }), /cap/i);
    assert.equal(sent.length, 0);
    assert.equal(one('SELECT COUNT(*) AS n FROM judge_runs WHERE brand_id = 1').n, 0);
  } finally { run('DELETE FROM generations WHERE id = ?', g); spend.setLimits(1, { cap: null }); }
});

test('a second test cannot start while one runs', async () => {
  seed(12);
  const id = J.start({ models: ['model-a', 'model-b'], userId: 1 });
  assert.throws(() => J.start({ models: ['model-a', 'model-b'], userId: 1 }), /A test is already running\./);
  await J.run(id);
  assert.doesNotThrow(() => J.start({ models: ['model-a', 'model-b'], userId: 1 }));
});

test('another brand\'s runs are invisible', async () => {
  seed(12);
  await J.run(J.start({ models: ['model-a', 'model-b'], userId: 1 }));
  const other = Number(run("INSERT INTO brands (slug, name) VALUES ('judge-other', 'Judge Other')").lastInsertRowid);
  assert.equal(J.runs().length, 1);
  withBrand(other, () => { assert.deepEqual(J.runs(), []); assert.equal(J.latest(), null); assert.deepEqual(J.postsFor(), []); });
});

test('GET /studio/judge says 0 posts honestly', async () => {
  const r = await fetch(`${base}/studio/judge`, { headers: { cookie: admin } });
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /0 posts have views yet\. The test needs 10\./);
});

test('GET /studio/judge shows the result table and a winner chip', async () => {
  seed(12);
  await J.run(J.start({ models: ['model-a', 'model-b'], userId: 1 }));
  const t = await (await fetch(`${base}/studio/judge`, { headers: { cookie: admin } })).text();
  assert.match(t, /model-a/);
  assert.match(t, /winner/i);
  assert.match(t, /about \$[\d.]+: one call per post per model/);
});
