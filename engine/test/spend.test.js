// The monthly cap counts what Cloudflare likely billed (lib/spend.js): a paid build that failed or was interrupted counts
// at its approved estimate, shown on /productions as "may have been charged", and it stays counted when the production
// is generated again or deleted. Picking up a build stays free. Claude runs in demo mode; Hypit is a fake runner.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-spend-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '3', ENGINE_PICKUP_POLL_MS: '20', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const production = await import('../lib/production.js');
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

// The fake Hypit: a build that fails after it got its id (Cloudflare ran some shots), or one that is still running.
const fake = { fail: true, statuses: [] };
const builds = [];
production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => {
    const id = `bld_${builds.length + 1}`;
    builds.push(id);
    onBuild(id);
    if (fake.fail) throw new Error(`Hypit build ${id} did not complete: shot 2 failed`);
    return id;
  },
  get: async () => { throw new Error('no export in this test'); },
  status: async () => (fake.statuses.length > 1 ? fake.statuses.shift() : fake.statuses[0]),
});

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookies[1] = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await fetch(base + u, { headers: { cookie: cookies[1] } })).text();
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const add = (status, { cost = null, est = null, build = null, approved = "CURRENT_TIMESTAMP", error = null } = {}) => Number(run(`INSERT INTO productions
  (brand_id, kind, title, status, cost_usd, estimate_usd, build_id, error, approved_at, outputs) VALUES (1, 'generate', ?, ?, ?, ?, ?, ?, ${approved}, '[]')`,
`${status} ${est ?? cost}`, status, cost, est, build, error).lastInsertRowid);
const draft = async () => {
  const sc = await claude.writeScript({ concept: { hook: 'The group chat never decides.\nFeedMe does.' }, brand: '', duration: 10, mascot: false });
  return Number(run(`INSERT INTO productions (brand_id, kind, title, status, script_status, mascot, duration, script, estimate_usd, outputs)
    VALUES (1, 'generate', 'Draft', 'draft', 'done', 0, 10, ?, ?, '[]')`, JSON.stringify(sc), production.estimate(sc).usd).lastInsertRowid);
};

test('a paid build that ended without a video counts at its estimate, shown as "may have been charged"', async () => {
  add('done', { cost: 1, est: 1, build: 'bld_a' });
  add('running', { est: 0.5, build: 'bld_b' });
  const failed = add('error', { est: 0.9, build: 'bld_c', error: 'Hypit build bld_c did not complete: shot 3 failed' });
  add('error', { est: 0.7, error: 'Interrupted by a restart.' });
  add('error', { est: 2, build: 'bld_old', approved: "datetime('now', 'start of month', '-1 day')" });
  add('draft', { est: 3 });
  assert.equal(production.monthSpent(), 2.4, 'done $1, running $0.50 and the failed build $0.90; no build, last month and drafts are free');
  assert.equal(production.monthCharged(), 0.9);
  assert.equal(production.mayBeCharged(production.get(failed)), true);

  const list = await get('/productions');
  assert.match(list, /\$2\.40<\/b><span>generated this month, of the \$3\.00 cap, with \$0\.90 that may have been charged for builds that gave no video/);
  assert.match(list, /~\$0\.90<span class="meta">may have been charged<\/span>/);
  assert.equal(list.match(/may have been charged<\/span>/g).length, 2, 'this month\'s and last month\'s failed builds');
  const page = await get(`/productions/${failed}`);
  assert.match(page, /About \$0\.90 may have been charged for this build: Cloudflare bills the shots that ran\. It counts toward this month's cap\./);
  run(`DELETE FROM productions`);
});

test('a build that fails after it started counts toward the cap, also once it is generated again', async () => {
  const id = await draft();
  const est = production.get(id).estimate_usd;
  const r2 = x => Math.round(x * 100) / 100;
  // The first step pays for the pictures only (test/two-step.test.js); a failed one counts at that estimate.
  const pictures = production.stepPlan(production.get(id)).usd.pictures;
  assert.ok(pictures > 0 && pictures < est, `the pictures ($${pictures}) are a part of the video ($${est})`);
  await production.startGenerate(id, 1);
  let p = production.get(id);
  assert.deepEqual([p.status, p.build_id, p.step], ['error', 'bld_1', 'pictures']);
  assert.equal(production.monthSpent(), pictures, 'the failed build counts');

  await production.startGenerate(id, 1);
  p = production.get(id);
  assert.deepEqual([p.status, p.build_id], ['error', 'bld_2']);
  assert.equal(production.monthSpent(), r2(pictures * 2), 'the first try is kept when it is generated again');
  assert.equal(one('SELECT COUNT(*) n FROM spent_builds WHERE production_id = ?', id).n, 1);
  // The cap is checked for the whole video, pictures and clips, so no picture is paid for a video the month cannot finish.
  const near = add('done', { cost: r2(Math.max(0.01, 3 - pictures * 2 - est + 0.01)), build: 'bld_near' });
  assert.throws(() => production.startGenerate(id, 1), /This month's cap is \$3/);
  assert.equal(builds.length, 2, 'the cap stopped the third try');
  run('DELETE FROM productions WHERE id = ?', near);

  // Deleting it does not give the money back.
  production.remove(id);
  assert.equal(production.monthSpent(), r2(pictures * 2));
  assert.equal(production.monthCharged(), r2(pictures * 2));
  const done = add('done', { cost: 0.4, est: 0.4, build: 'bld_d' });
  production.remove(done);
  assert.equal(production.monthSpent(), r2(pictures * 2 + 0.4), 'a deleted finished video still counts');
  assert.equal(production.monthCharged(), r2(pictures * 2), 'it was a video, not a failed build');
  run('DELETE FROM spent_builds');
});

test('picking up an interrupted build stays free: no cap check, no second charge', async () => {
  // The month is already at the cap.
  add('done', { cost: 2.5, est: 2.5, build: 'bld_e' });
  const id = add('error', { est: 0.5, build: 'bld_slow', error: 'Interrupted by a restart. Hypit may still finish build bld_slow.' });
  assert.equal(production.monthSpent(), 3);
  fake.statuses = [{ done: false, phase: 'Generating' }, { done: true, outcome: 'failed' }];
  const before = builds.length;
  const job = production.pickUp(id, { pollMs: 10 });
  await until(() => production.get(id).status === 'running');
  assert.equal(production.monthSpent(), 3, 'the same build, counted once');
  await job;
  assert.equal(builds.length, before, 'no new build');
  assert.match(production.get(id).error, /ended failed/);
  assert.equal(production.monthSpent(), 3, 'the failed build still counts once');
  assert.equal(production.monthCharged(), 0.5);
});

// ---------------------------------------------------------------- per brand (lib/spend.js brandMonth, limits, guard)
// The brand cap counts text (Claude calls), media (videos, pictures, swaps) and trend data for one brand and month.
const spend = await import('../lib/spend.js');
const trace = await import('../lib/trace.js');
const trends = await import('../lib/trends.js');
trends.ensureTables((await import('../lib/db.js')).db);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
const reset = () => {
  for (const t of ['generations', 'spent_builds', 'productions', 'trend_scans', 'picture_jobs']) run(`DELETE FROM ${t}`);
  run(`DELETE FROM brand_settings WHERE key IN ('spend_warn_share', 'spend_subcaps')`);
  run('UPDATE brands SET monthly_cap_usd = 200');
};
const gen = (usd, brand = 1, tokens = [null, null]) => run(`INSERT INTO generations (brand_id, task, model, cost_usd, input_tokens, output_tokens)
  VALUES (?, 'test', 'any/model', ?, ?, ?)`, brand, usd, tokens[0], tokens[1]);
const built = (usd, brand = 1) => run(`INSERT INTO spent_builds (brand_id, production_id, usd, outcome, approved_at) VALUES (?, NULL, ?, 'done', CURRENT_TIMESTAMP)`, brand, usd);
const scanned = (usd, brand = 1) => run(`INSERT INTO trend_scans (brand_id, term, cost_usd, ok, created_at) VALUES (?, 'desk setup', ?, 1, unixepoch())`, brand, usd);
let brand2;
const second = () => brand2 ??= Number(run(`INSERT INTO brands (slug, name) VALUES ('spend-two', 'Spend Two')`).lastInsertRowid);

test('brand month adds text, media and trend', () => {
  reset();
  gen(0.40); gen(0.10); built(1.00); scanned(0.02);
  const m = spend.brandMonth(1);
  near(m.parts.text, 0.5); near(m.parts.media, 1); near(m.parts.trend, 0.02); near(m.total, 1.52);
  assert.deepEqual(m.unpriced, { calls: 0, usd: 0 });
});

test('unpriced calls count at the highest known rate', () => {
  reset();
  gen(null, 1, [1000, 1000]);
  const m = spend.brandMonth(1);
  const rate = trace.unpricedRate();
  assert.ok(rate.input > 0 && rate.output > 0 && rate.output < 1, 'per-token rates');
  assert.equal(m.unpriced.calls, 1);
  assert.equal(m.unpriced.usd, 1000 * rate.input + 1000 * rate.output);
  near(m.parts.text, m.unpriced.usd);
});

test('guard blocks text at the cap with a clear message', () => {
  reset();
  spend.setLimits(1, { cap: 1 });
  gen(1.00);
  assert.throws(() => spend.guard('text'), e => e instanceof spend.SpendCapError && /\$1\.00 of \$1\.00.*Stage → Spend/.test(e.message)
    && e.kind === 'brand' && e.spent === 1 && e.cap === 1);
});

test('media guard counts the planned cost', () => {
  reset();
  spend.setLimits(1, { cap: 1 });
  gen(0.90);
  spend.guard('media', 0.05);
  assert.throws(() => spend.guard('media', 0.2), spend.SpendCapError);
});

// Proof of phase 4, gap 4: under the cap, a call that would pass it is "over what is left", not "cap reached".
test('a call over what is left says so; "reached" only at the cap', () => {
  reset();
  spend.setLimits(1, { cap: 1 });
  gen(0.90);
  assert.throws(() => spend.guard('media', 0.2), e => e instanceof spend.SpendCapError && !e.reached && !/reached/.test(e.message)
    && /^This call \(~\$0\.20\) is over what is left of the spend cap for this brand: \$0\.10 of \$1\.00 left this month\. Raise it in Stage → Spend\.$/.test(e.message));
  gen(0.10);
  assert.throws(() => spend.guard('media', 0.2), e => e.reached && /^Spend cap reached for this brand: \$1\.00 of \$1\.00 this month/.test(e.message));
  spend.setLimits(1, { adsCap: 10 });
  assert.throws(() => spend.guardAds(25), e => /This call \(~\$25\.00\) is over what is left of the ads cap for this brand: \$10\.00 of \$10\.00 left/.test(e.message));
});

test('trend sub-cap blocks trend only', () => {
  reset();
  spend.setLimits(1, { subcaps: { trend: 0.01 } });
  scanned(0.01);
  assert.throws(() => spend.guard('trend'), e => e instanceof spend.SpendCapError && /Trend data cap/.test(e.message) && e.kind === 'trend');
  spend.guard('text');
});

test('brand 2 spend does not block brand 1', () => {
  reset();
  const b2 = second();
  spend.setLimits(1, { cap: 1 });
  spend.setLimits(b2, { cap: 1 });
  gen(50, b2); built(25, b2);
  run(`INSERT INTO picture_jobs (brand_id, production_id, target, status, usd) VALUES (?, 0, 'slide', 'done', 25)`, b2);
  spend.guard('text', 0, 1);
  assert.equal(spend.brandMonth(1).total, 0);
  near(spend.brandMonth(b2).parts.media, 50);
  near(spend.brandMonth(b2).total, 100);
  assert.throws(() => spend.guard('text', 0, b2), spend.SpendCapError);
});

test('no cap of its own means the $200 default cap', () => {
  reset();
  spend.setLimits(1, { cap: null });
  assert.equal(spend.limits(1).cap, 200);
  run('UPDATE brands SET monthly_cap_usd = 0 WHERE id = 1');
  assert.equal(spend.limits(1).cap, 200, 'a stored 0 reads as the default');
  gen(199);
  spend.guard('media', 1);
  assert.throws(() => spend.guard('media', 1.01), e => e instanceof spend.SpendCapError && e.cap === 200);
  reset();
});

test('production canSpend reports the brand cap before any build', async () => {
  reset();
  const id = await draft();
  spend.setLimits(1, { cap: 0.01 });
  gen(0.02);
  const n = builds.length;
  assert.throws(() => production.startGenerate(id, 1), e => e instanceof spend.SpendCapError && /Stage → Spend/.test(e.message));
  assert.equal(builds.length, n, 'nothing was built');
  run('DELETE FROM productions');
  reset();
});

test('guard outside a brand (machine work) blocks nothing', () => {
  reset();
  spend.setLimits(1, { cap: 1 });
  gen(5);
  spend.guard('text', 0, null);
});

test('status levels', () => {
  reset();
  spend.setLimits(1, { cap: 10, warnShare: 0.8 });
  gen(7.9);
  assert.equal(spend.status(1).level, 'ok');
  gen(0.1);
  assert.equal(spend.status(1).level, 'warn');
  gen(2);
  const s = spend.status(1);
  assert.equal(s.level, 'over');
  assert.deepEqual(s.limits, { cap: 10, warnShare: 0.8, subcaps: { trend: 25 } });
  assert.deepEqual(s.sub.trend, { spent: 0, cap: 25, level: 'ok' });
});

test('setLimits rejects bad values', () => {
  reset();
  assert.throws(() => spend.setLimits(1, { warnShare: 0 }), RangeError);
  assert.throws(() => spend.setLimits(1, { cap: -1 }), RangeError);
  assert.throws(() => spend.setLimits(1, { cap: 0 }), /Leave the field empty for the default, \$200/);
  assert.throws(() => spend.setLimits(1, { subcaps: { trend: -1 } }), RangeError);
  assert.deepEqual(spend.limits(1), { cap: 200, warnShare: 0.8, subcaps: { trend: 25 } }, 'the default brand cap, nothing stored');
});

test("cost prefers the provider's usage.cost", () => {
  assert.equal(trace.cost('any/model', { cost: 0.0123 }), 0.0123);
  assert.equal(trace.cost('any/model', { cost: NaN }), null, 'not a number: no price for an unknown model');
  reset();
});
