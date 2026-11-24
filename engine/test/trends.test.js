import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearch, outperformance, cleanTerms, searchTrend, TregError, TREND_TOOL, enabled } from '../lib/trends.js';
import * as trends from '../lib/trends.js';

const item = (id, extra = {}) => ({
  aweme_info: {
    aweme_id: id, create_time: 1700000000, desc: `desk setup ${id}`, share_url: `https://example.test/v/${id}`, region: 'NL',
    author: { unique_id: `maker${id}`, follower_count: 5000 },
    text_extra: [{ hashtag_name: 'desksetup' }, { hashtag_name: '' }, {}],
    music: { title: 'original sound' }, video: { duration: 15000 },
    statistics: { play_count: 12000, digg_count: 900, comment_count: 40, share_count: 30, collect_count: 70 },
    ...extra,
  },
});

test('parseSearch keeps videos and skips ads', () => {
  const body = { data: { search_item_list: [item('1'), item('2', { is_ads: true }), item('1')] } };
  assert.deepEqual(parseSearch(body).map(x => x.id), ['1']);
  const v = parseSearch({ data: { search_item_list: [item('1'), item('2', { is_ads: true }), item('1'), item('3')] } });
  assert.deepEqual(v.map(x => x.id), ['1', '3']);
  assert.deepEqual(v[0], {
    id: '1', author: 'maker1', followers: 5000, desc: 'desk setup 1', hashtags: ['desksetup'], music: 'original sound', duration: 15000,
    created_at: 1700000000, share_url: 'https://example.test/v/1', region: 'NL', plays: 12000, likes: 900, comments: 40, shares: 30, saves: 70,
  });
  assert.deepEqual(parseSearch({}), []);
});

test('outperformance', () => {
  const now = 1700000000;
  assert.equal(outperformance({ plays: 0, followers: 10, created_at: now }, now), 0);
  assert.equal(outperformance({ plays: 10000, followers: 10, created_at: now }, now), 10);
  assert.equal(outperformance({ plays: 10000, followers: 10, created_at: now - 7 * 86400 }, now), 5);
});

test('cleanTerms', () => {
  const more = Array.from({ length: 12 }, (_, i) => `term ${i}`);
  const out = cleanTerms([' Desk Setup ', 'desk setup', 'x', 'a'.repeat(61), ...more]);
  assert.equal(out[0], 'Desk Setup');
  assert.ok(out.length <= 10);
  assert.ok(!out.includes('x'));
  assert.equal(out.filter(t => t.toLowerCase() === 'desk setup').length, 1);
});

const res = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test('searchTrend sends the token header and reads cost', async () => {
  const calls = [];
  const fetcher = async (url, opts) => { calls.push({ url, opts }); return res(200, { data: { search_item_list: [item('1')] } }, { 'X-Treg-Cost-Micro': '4000', 'X-Treg-Call-Id': 'c1' }); };
  const r = await searchTrend({ token: 'tok-secret', term: 'desk setup', region: 'NL', idempotencyKey: 'k1' }, fetcher);
  assert.equal(r.costUsd, 0.004);
  assert.equal(r.callId, 'c1');
  assert.equal(r.videos.length, 1);
  assert.ok(calls[0].url.includes(`/call/${TREND_TOOL}?`));
  assert.ok(calls[0].url.includes('region=NL&count=20'));
  assert.equal(calls[0].opts.headers['X-Treg-Token'], 'tok-secret');
  assert.equal(calls[0].opts.headers['Idempotency-Key'], 'k1');
  assert.equal(calls[0].opts.headers['X-Treg-Route-Max-Cost'], '0.01');
});

test('searchTrend without a cost header costs 0', async () => {
  const r = await searchTrend({ token: 't', term: 'desk setup', region: 'NL', idempotencyKey: 'k' }, async () => res(200, {}));
  assert.equal(r.costUsd, 0);
});

test('searchTrend error carries cost and hides the token', async () => {
  const fetcher = async () => res(402, { error: 'no credit' }, { 'X-Treg-Cost-Micro': '2000', 'X-Treg-Call-Id': 'c2' });
  await assert.rejects(searchTrend({ token: 'tok-secret', term: 'desk setup', region: 'NL', idempotencyKey: 'k2' }, fetcher), err => {
    assert.ok(err instanceof TregError);
    assert.equal(err.status, 402);
    assert.ok(err.costUsd > 0);
    assert.equal(err.callId, 'c2');
    assert.ok(!String(err).includes('tok-secret'));
    return true;
  });
});

test('enabled follows TREG_TOKEN', () => {
  const was = process.env.TREG_TOKEN;
  process.env.TREG_TOKEN = 'tok-secret';
  assert.equal(enabled(), true);
  delete process.env.TREG_TOKEN;
  assert.equal(enabled(), false);
  if (was !== undefined) process.env.TREG_TOKEN = was;
});

// ---------------------------------------------------------------- scan, radar, scheduler
const { db, one, all, run } = await import('../lib/db.js');
const { migrateBrands } = await import('../lib/brand-migrate.js');
const { DATA_DIR } = await import('../lib/config.js');
const { saveKitGroup, brandCtx } = await import('../lib/brand-kit-store.js');
const { setLimits } = await import('../lib/spend.js');
const ledger = await import('../lib/ledger.js');
const { withBrand } = await import('../lib/brand-context.js');
const sch = await import('../lib/scheduler.js');
migrateBrands(db, { backupDir: DATA_DIR + '/backups' });
const BRAND2 = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES ('trend-two', 'Trend two', 'UTC')`).lastInsertRowid);

const setTerms = terms => saveKitGroup(1, 'content', { ...brandCtx().content, watch_terms: terms });
const reset = () => {
  for (const t of ['trend_scans', 'trend_snapshots', 'trend_videos']) run(`DELETE FROM ${t} WHERE brand_id IN (1, ?)`, BRAND2);
  run(`DELETE FROM radar_items WHERE brand_id = 1`);
  run(`DELETE FROM brand_settings WHERE brand_id = 1 AND key = 'last_trend_scan_day'`);
  setLimits(1, { subcaps: { trend: 25 } });
  process.env.TREG_TOKEN = 'tok-secret';
};
const stat = (plays, followers, id) => item(id, { author: { unique_id: `m${id}`, follower_count: followers }, statistics: { play_count: plays } });
// A fetcher that answers each term from a table of { items, cost, status } and counts its calls.
const fakeFetch = (byTerm, cost = '4000') => {
  const calls = [];
  const f = async url => {
    const term = new URL(url).searchParams.get('keyword');
    calls.push(term);
    const a = byTerm[term] ?? { items: [] };
    return res(a.status ?? 200, a.status && a.status !== 200 ? { error: 'boom' } : { data: { search_item_list: a.items } }, { 'X-Treg-Cost-Micro': String(a.cost ?? cost), 'X-Treg-Call-Id': `c-${calls.length}` });
  };
  f.calls = calls;
  return f;
};
const scans = () => all('SELECT * FROM trend_scans WHERE brand_id = 1 ORDER BY id');

test('scan stores videos, snapshots and one scan row per term', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  const f = fakeFetch({ 'desk setup': { items: [item('1'), item('2')] }, 'cable tidy': { items: [item('2'), item('3')] } });
  const r = await trends.scan('manual', f);
  assert.equal(r.stopped, null);
  assert.equal(r.terms, 2);
  assert.equal(scans().length, 2);
  assert.equal(one('SELECT COUNT(*) n FROM trend_videos WHERE brand_id = 1').n, 3);
  assert.equal(one('SELECT COUNT(*) n FROM trend_snapshots WHERE brand_id = 1').n, 4);
  assert.equal(one(`SELECT first_term t FROM trend_videos WHERE brand_id = 1 AND id = '2'`).t, 'desk setup');
  assert.ok(scans().every(x => x.ok === 1 && x.trigger === 'manual' && x.tool === TREND_TOOL));
});

test('same video from two terms is one row', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  const id = '7300000000000000001';
  await trends.scan('manual', fakeFetch({ 'desk setup': { items: [item(id)] }, 'cable tidy': { items: [item(id)] } }));
  assert.equal(one('SELECT COUNT(*) n FROM trend_videos WHERE brand_id = 1').n, 1);
  assert.equal(one('SELECT COUNT(*) n FROM trend_snapshots WHERE brand_id = 1').n, 2);
  assert.equal(trends.radar().length, 1);
});

test('scan sends brand region and a per-brand per-day key, with the term encoded', async () => {
  reset(); setTerms(['café desk']);
  const seen = [];
  const f = async (url, opts) => { seen.push({ url, key: opts.headers['Idempotency-Key'] }); return res(200, {}); };
  await trends.scan('daily', f, new Date('2026-11-19T10:00:00Z'));
  assert.equal(seen[0].key, `trend:1:2026-11-19:daily:${encodeURIComponent('café desk')}`);
  assert.ok(seen[0].url.includes(`region=${brandCtx().market.country}`));
});

test('each manual scan has its own key, so a second Scan now the same day is a new search', async () => {
  reset(); setTerms(['desk setup']);
  const keys = [];
  const f = async (url, opts) => { keys.push(opts.headers['Idempotency-Key']); return res(200, {}); };
  const day = new Date('2026-11-19T10:00:00Z');
  await trends.scan('manual', f, day);
  await trends.scan('manual', f, day);
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
  for (const k of keys) assert.match(k, /^trend:1:2026-11-19:manual:[0-9a-f-]{36}:desk%20setup$/);
});

// Two connected TikTok accounts of brand 1 (and one disconnected, one of another brand): the scan searches every term
// for each connected one, each with its own key and row.
const connect = (brandId, gone = null) => Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name, disconnected_at) VALUES (?, 'demo', ?, 'acct', ?)`,
  brandId, `open-${Math.random()}`, gone).lastInsertRowid);
const dropAccounts = () => run('DELETE FROM tiktok_accounts WHERE brand_id IN (1, ?)', BRAND2);

test('the daily scan searches every term once per connected account, each with its own key', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']); dropAccounts();
  const a1 = connect(1), a2 = connect(1);
  connect(1, '2026-11-01'); connect(BRAND2);
  const keys = [];
  const f = async (url, opts) => { keys.push(opts.headers['Idempotency-Key']); return res(200, {}); };
  const r = await trends.scan('daily', f, new Date('2026-11-19T10:00:00Z'));
  assert.equal(r.accounts, 2);
  assert.equal(r.terms, 4, '2 terms x 2 connected accounts');
  assert.deepEqual(keys, [a1, a2].flatMap(a => ['desk%20setup', 'cable%20tidy'].map(t => `trend:1:2026-11-19:daily:a${a}:${t}`)));
  assert.deepEqual(scans().map(x => x.account_id), [a1, a1, a2, a2]);
  // the same day again: the same keys, so treg replays instead of charging twice
  const again = [];
  await trends.scan('daily', async (url, opts) => { again.push(opts.headers['Idempotency-Key']); return res(200, {}); }, new Date('2026-11-19T18:00:00Z'));
  assert.deepEqual(again, keys);
  dropAccounts();
});

test('a manual scan with accounts: one fresh run id shared by its calls, a new one per press', async () => {
  reset(); setTerms(['desk setup']); dropAccounts();
  const a1 = connect(1), a2 = connect(1);
  const keys = [];
  const f = async (url, opts) => { keys.push(opts.headers['Idempotency-Key']); return res(200, {}); };
  await trends.scan('manual', f); await trends.scan('manual', f);
  assert.equal(keys.length, 4);
  assert.equal(new Set(keys).size, 4);
  const run1 = keys.slice(0, 2).map(k => k.split(':')[4]), run2 = keys.slice(2).map(k => k.split(':')[4]);
  assert.equal(run1[0], run1[1]); assert.notEqual(run1[0], run2[0]);
  assert.match(keys[0], new RegExp(`:a${a1}:desk%20setup$`)); assert.match(keys[1], new RegExp(`:a${a2}:desk%20setup$`));
  dropAccounts();
});

test('the trend cap stops a per-account scan between accounts', async () => {
  reset(); setTerms(['desk setup']); dropAccounts();
  connect(1); connect(1);
  setLimits(1, { subcaps: { trend: 0.004 } });
  const f = fakeFetch({ 'desk setup': { items: [item('1')] } });
  const r = await trends.scan('manual', f);
  assert.equal(r.stopped, 'cap');
  assert.equal(f.calls.length, 1, 'the second account is not searched once the cap is reached');
  dropAccounts();
});

test('scan writes one cost event per term', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  const events = () => all(`SELECT subject_id, dedupe_key, payload FROM learning_events WHERE brand_id = 1 AND kind = 'cost' AND action = 'trend_scan' ORDER BY id`);
  // reset() deletes trend_scans, so ids would restart where earlier tests' events already hold trend_scans:<id> (and be
  // deduped away). Production never deletes scan rows; here a row of the other brand moves the next id past them.
  run(`INSERT INTO trend_scans (id, brand_id, term, ok, created_at) VALUES (10000000, ?, 'x', 1, 0)`, BRAND2);
  const was = events().length;
  await trends.scan('manual', fakeFetch({ 'desk setup': { items: [item('1')] }, 'cable tidy': { status: 500 } }));
  const got = events().slice(was);
  assert.equal(got.length, 2);
  const ids = scans().map(x => String(x.id));
  assert.deepEqual(got.map(e => e.subject_id), ids);
  assert.deepEqual(got.map(e => e.dedupe_key), ids.map(id => `trend_scans:${id}`));
  const [a, b] = got.map(e => JSON.parse(e.payload));
  assert.deepEqual(a, { task: 'trend_scan', usd: 0.004, term: 'desk setup', tool: TREND_TOOL, videos: 1, ok: true });
  assert.equal(b.ok, false, 'a failed term still records what it cost');
  ledger.record({ vetto: true }, { kind: 'cost', action: 'trend_scan', subject: { type: 'trend_scan', id: ids[0] }, dedupeKey: `trend_scans:${ids[0]}`, payload: { task: 'trend_scan' } });
  assert.equal(events().length, was + 2, 'the same dedupeKey adds no row');
});

test('scan stops at the trend cap mid-run and keeps paid rows', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  setLimits(1, { subcaps: { trend: 0.004 } });
  const f = fakeFetch({ 'desk setup': { items: [item('1')] }, 'cable tidy': { items: [item('2')] } });
  const r = await trends.scan('manual', f);
  assert.equal(r.stopped, 'cap');
  assert.equal(scans().length, 1);
  assert.equal(f.calls.length, 1);
  assert.equal(one(`SELECT COUNT(*) n FROM trend_videos WHERE brand_id = 1 AND id = '1'`).n, 1);
});

test('failed call still records its cost', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  const f = fakeFetch({ 'desk setup': { items: [item('1')] }, 'cable tidy': { status: 500, cost: 1000 } });
  const r = await trends.scan('manual', f);
  assert.equal(r.errors.length, 1);
  const bad = scans()[1];
  assert.equal(bad.ok, 0);
  assert.equal(bad.cost_usd, 0.001);
  assert.ok(bad.error.startsWith('TregError 500'));
  assert.ok(!bad.error.includes('tok-secret'));
});

test('a call that times out is an ok=0 row and the scan goes on', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  const ok = fakeFetch({ 'cable tidy': { items: [item('2')] } });
  let calls = 0;
  const f = async (url, opts) => {
    calls++;
    assert.ok(opts.signal instanceof AbortSignal, 'a timeout signal is passed');
    if (calls === 1) throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    return ok(url, opts);
  };
  const r = await trends.scan('manual', f);
  assert.equal(r.errors.length, 1);
  assert.equal(scans().length, 2);
  assert.equal(scans()[0].ok, 0);
  assert.match(scans()[0].error, /timeout/);
  assert.equal(scans()[1].ok, 1);
});

test('a database failure after a paid search records its real cost once', async () => {
  reset(); setTerms(['desk setup']);
  db.exec(`CREATE TRIGGER IF NOT EXISTS t_fail BEFORE INSERT ON trend_videos BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
  try {
    const r = await trends.scan('manual', fakeFetch({ 'desk setup': { items: [item('1')], cost: 4000 } }));
    assert.equal(r.errors.length, 1);
    assert.equal(scans().length, 1);
    assert.equal(scans()[0].ok, 0);
    assert.equal(scans()[0].cost_usd, 0.004);
    assert.match(scans()[0].error, /disk full/);
  } finally { db.exec('DROP TRIGGER t_fail'); }
});

test('scan needs a token and terms', async () => {
  reset(); setTerms(['desk setup']);
  const f = fakeFetch({});
  delete process.env.TREG_TOKEN;
  assert.equal((await trends.scan('manual', f)).stopped, 'no_token');
  assert.equal(f.calls.length, 0);
  process.env.TREG_TOKEN = 'tok-secret';
  setTerms([]);
  assert.equal((await trends.scan('manual', f)).stopped, 'no_terms');
  assert.equal(f.calls.length, 0);
});

test('radar ranks by outperformance and marks saved', async () => {
  reset(); setTerms(['desk setup']);
  const nowSec = 1700000000;
  await trends.scan('manual', fakeFetch({ 'desk setup': { items: [stat(1000, 1000, 'a'), stat(50000, 1000, 'b'), stat(9000, 100000, 'c')] } }));
  const rows = trends.radar({ nowSec });
  assert.deepEqual(rows.map(r => r.id), ['b', 'a', 'c']);
  assert.equal(rows[0].score, 50);
  assert.equal(rows[0].term, 'desk setup');
  assert.ok(rows.every(r => r.saved === false));
  assert.equal(trends.radar({ nowSec, limit: 2 }).length, 2);
  assert.equal(trends.scoresFor(['b', 'zzz'], nowSec).get('b'), 50);
  assert.equal(trends.scoresFor(['zzz'], nowSec).size, 0);
  run(`INSERT INTO radar_items (brand_id, url, source) VALUES (1, 'https://example.test/x', 'trend:b')`);
  run(`INSERT INTO radar_items (brand_id, url) VALUES (1, 'https://example.test/@m/video/a')`);
  const after = Object.fromEntries(trends.radar({ nowSec }).map(r => [r.id, r.saved]));
  assert.deepEqual(after, { a: true, b: true, c: false });
});

test('radar and lastScan are per brand', async () => {
  reset(); setTerms(['desk setup']);
  await trends.scan('manual', fakeFetch({ 'desk setup': { items: [item('1')] } }));
  await withBrand(BRAND2, async () => {
    assert.deepEqual(trends.radar(), []);
    assert.equal(trends.lastScan(), null);
    assert.equal(trends.scoresFor(['1']).size, 0);
  });
  assert.equal(trends.radar().length, 1);
  const l = trends.lastScan();
  assert.equal(l.costUsd, 0.004);
  assert.equal(l.videos, 1);
});

test('daily scan runs once per day', async () => {
  reset(); setTerms(['desk setup', 'cable tidy']);
  const f = fakeFetch({});
  const now = new Date('2026-11-19T10:00:00Z');
  await sch.tick(now, { trendFetch: f, pullOrganic: async () => ({}), pullReport: async () => ({}) });
  await sch.tick(new Date(now.getTime() + 3600e3), { trendFetch: f, pullOrganic: async () => ({}), pullReport: async () => ({}) });
  assert.equal(f.calls.length, 2);
  assert.equal(one(`SELECT value v FROM brand_settings WHERE brand_id = 1 AND key = 'last_trend_scan_day'`).v, '2026-11-19');
});
