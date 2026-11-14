// The scheduler's TikTok dashboard pulls (lib/scheduler.js): organic then paid, per brand, every 6 hours; one brand failing
// does not stop the next; the existing post pull stays. The pulls are injected and TikTok runs in demo mode: no network.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sch = await import('../lib/scheduler.js');
const { db, one, run } = await import('../lib/db.js');
const connections = await import('../lib/connections.js');
const tiktok = await import('../lib/tiktok.js');
const { migrateBrands } = await import('../lib/brand-migrate.js');
const { DATA_DIR } = await import('../lib/config.js');
migrateBrands(db, { backupDir: DATA_DIR + '/backups' });   // server.js does this at start: gives tiktok_accounts its brand_id

const HOUR = 3600 * 1000;
const brandIds = [];
for (const slug of ['sched-a', 'sched-b']) {
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
  connections.saveConnection(id, 'tiktok_business', { config: { demo: true } });
  connections.saveConnection(id, 'tiktok_ads', { config: { demo: true } });
  brandIds.push(id);
}
const [A, B] = brandIds;
const recorder = (failOn = {}) => {
  const calls = [];
  return {
    calls,
    pullOrganic: async id => { calls.push(['organic', id]); if (failOn.organic === id) throw new Error('organic down'); return {}; },
    pullReport: async id => { calls.push(['report', id]); if (failOn.report === id) throw new Error('report down'); return {}; },
  };
};
const forgetGate = () => run(`DELETE FROM settings WHERE key = 'last_dashboard_pull'`);

test('the dashboard pulls run at the first tick, not an hour later, and again after 6 hours', async () => {
  forgetGate();
  const d = recorder();
  const t0 = new Date(2026, 10, 3, 10, 0, 0);
  await sch.tick(t0, d);
  const mine = () => d.calls.filter(([, id]) => brandIds.includes(id));
  assert.deepEqual(mine().filter(([, id]) => id === A), [['organic', A], ['report', A]], 'organic first, then paid');
  assert.ok(mine().some(([, id]) => id === B));
  const n = d.calls.length;
  await sch.tick(new Date(t0.getTime() + HOUR), d);
  assert.equal(d.calls.length, n, 'not again after 1 hour');
  await sch.tick(new Date(t0.getTime() + 6 * HOUR), d);
  assert.equal(d.calls.length, 2 * n, 'again after 6 hours');
});

test('a brand that fails, thrown or rejected, does not stop the next brand', async () => {
  for (const failOn of [{ organic: A }, { report: A }]) {
    forgetGate();
    const d = recorder(failOn);
    await sch.tick(new Date(2026, 10, 4, 10, 0, 0), d);
    assert.ok(d.calls.some(([k, id]) => k === 'organic' && id === B) && d.calls.some(([k, id]) => k === 'report' && id === B), JSON.stringify(failOn));
  }
});

test('the errors an organic pull returns (a failed Display account) are logged', async () => {
  forgetGate();
  const lines = [];
  const realLog = console.log;
  console.log = (...a) => { lines.push(a.join(' ')); };
  try {
    await sch.tick(new Date(2026, 10, 4, 16, 0, 0), { ...recorder(), pullOrganic: async () => ({ errors: [{ account: 'x', error: 'TikTok video list: access_token_invalid' }] }) });
  } finally { console.log = realLog; }
  assert.ok(lines.some(l => l.includes('[schedule]') && l.includes('access_token_invalid')), lines.join('\n'));
});

test('a brand with no ads connection is not asked for a paid report', async () => {
  forgetGate();
  run(`DELETE FROM brand_connections WHERE brand_id = ? AND kind = 'tiktok_ads'`, B);
  const d = recorder();
  await sch.tick(new Date(2026, 10, 5, 10, 0, 0), d);
  assert.ok(d.calls.some(([k, id]) => k === 'organic' && id === B));
  assert.ok(!d.calls.some(([k, id]) => k === 'report' && id === B));
});

test('posted.pullAll still runs on the same tick', async () => {
  forgetGate();
  run(`DELETE FROM settings WHERE key = 'last_metrics_pull'`);
  tiktok.connectDemo();
  const vid = one('SELECT id FROM demo_videos LIMIT 1').id;   // connectDemo seeds the demo account's videos
  const id = Number(run(`INSERT INTO productions (brand_id, kind, title, status, tiktok_video_id) VALUES (1, 'upload', 'sched piece', 'done', ?)`, vid).lastInsertRowid);
  const count = () => one('SELECT COUNT(*) n FROM metric_snapshots WHERE production_id = ?', id).n;
  await sch.tick(new Date(2026, 10, 6, 10, 0, 0), recorder());
  assert.equal(count(), 1);
});

test('real mode: a brand with only an ads connection gets the paid pull; a brand with nothing gets neither', async () => {
  const { modes } = await import('../lib/config.js');
  const saved = { ...modes };
  modes.tiktok = 'real'; modes.tiktokBiz = 'real';
  try {
    forgetGate();
    const mk = slug => Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
    const adsOnly = mk('sched-ads-only'), none = mk('sched-none');
    connections.saveConnection(adsOnly, 'tiktok_ads', { config: { demo: true } });
    const d = recorder();
    await sch.tick(new Date(2026, 10, 7, 10, 0, 0), d);
    assert.ok(d.calls.some(([k, id]) => k === 'report' && id === adsOnly));
    assert.ok(!d.calls.some(([, id]) => id === none));
  } finally { Object.assign(modes, saved); }
});
