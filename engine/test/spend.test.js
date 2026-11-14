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
