// Phase 6, M4 (9 Dec 2026): one reader for an account's followers and link clicks per day (lib/followers.js).
// The data is built as main stores it before this change: followers typed in account_days (by social account id) and
// pulled in tiktok_account_days (by account_ref), with nothing that ties the two. Then every reader is asked before
// (main's own queries, copied here) and after (the code now), and the answers must be equal except where a pulled
// number now wins over a typed one, or a linked account's pulled days now count. Those cases are listed in the PR:
//   B  linked through its TikTok connection: 205 and 250 pulled win over 200 and 260 typed on D-3 and D, and its
//      pulled-only day D-2 counts;
//   C  a Business account, tied by its @handle once the pull tells it: its pulled days count;
// and never: a typed-only account (A), a demo pull (Dm), an account two social accounts claim (E), a ref tied to no
// account (X), or another brand. Nothing is deleted: both tables keep every row. A typed link_clicks stays, and the
// counted clicks of a tracked link are shown over it.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-followers-merge-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_ENV_FILE: path.join(dir, 'none.env'),
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { one, all, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const accountNumbers = await import('../lib/account-numbers.js');
const store = await import('../lib/tiktok-store.js');
await import('../lib/links.js');
const followers = await import('../lib/followers.js');
const { progressOf } = await import('../lib/goal-metrics.js');
const { week } = await import('../lib/measure.js');
const { tonightAccounts } = await import('../lib/r16-data.js');
const outcomes = await import('../lib/learning/outcomes.js');

const NOW = new Date('2026-12-09T12:00:00Z');
const [D3, D2, D1, D] = ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'];
const GOAL = { metric: 'followers', from: D2, until: D };

// ---------------------------------------------------------------- the data, as main stores it
run(`INSERT OR IGNORE INTO brands (id, slug, name) VALUES (2, 'other-brand', 'Other brand')`);
const acc = (name, handle, api = null, archived = null, brand = 1) => Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle, tiktok_account_id, archived_at)
  VALUES (?, ?, 'tiktok', ?, ?, ?)`, brand, name, handle, api, archived).lastInsertRowid);
const conn = (mode, openId, brand = 1) => Number(run('INSERT INTO tiktok_accounts (brand_id, mode, open_id, display_name) VALUES (?, ?, ?, ?)', brand, mode, openId, openId).lastInsertRowid);
const typed = (id, day, n, brand = 1) => withBrand(brand, () => accountNumbers.save(id, day, n, null, { now: NOW }));
const pulled = (ref, day, f, source = 'display', brand = 1) => store.upsertAccountDay(brand, ref, day, { source, followers: f, followers_gained: 5, followers_lost: 1 });

const apiB = conn('display', 'open-b'), apiDemo = conn('demo', 'demo-open-id'), apiE = conn('display', 'open-e');
const A = acc('Typed only', 'typedonly');
const Bk = acc('Both, connected', 'bothb', apiB);
const C = acc('Business, by handle', 'handlec');
const Dm = acc('Demo connection', 'demod', apiDemo);
const E1 = acc('Claims E', 'e1', apiE), E2 = acc('Also claims E', 'e2', apiE);
const O = acc('Other brand account', 'otherb', null, null, 2);
const N = { link_clicks: null, vouchers: null };

typed(A, D3, { ...N, followers: 100 }); typed(A, D1, { ...N, followers: 110 }); typed(A, D, { followers: 130, link_clicks: 7, vouchers: 2 });
typed(Bk, D3, { ...N, followers: 200 }); typed(Bk, D, { followers: 260, link_clicks: 4, vouchers: null });    // 260 typed, 250 pulled: they disagree
typed(Dm, D, { ...N, followers: 50 });
typed(O, D3, { ...N, followers: 10 }, 2); typed(O, D, { ...N, followers: 90 }, 2);
pulled('open-b', D3, 205); pulled('open-b', D2, 220); pulled('open-b', D, 250);
pulled('biz-c', D3, 1000, 'business'); pulled('biz-c', D, 1040, 'business');
pulled('demo-open-id', D, 999, 'demo');
pulled('open-e', D, 777);
pulled('biz-x', D, 5000, 'business');
pulled('open-o', D, 42, 'display', 2);
// A's tracked link with 3 clicks on D (and one on D1); B has none.
const link = Number(run(`INSERT INTO tracked_links (brand_id, code, account_id, kind) VALUES (1, 'tt_a_bio', ?, 'bio')`, A).lastInsertRowid);
for (const day of [D, D, D, D1]) run('INSERT INTO link_clicks (brand_id, link_id, day) VALUES (1, ?, ?)', link, day);

const typedRows = all('SELECT * FROM account_days ORDER BY brand_id, account_id, day');
const pulledRows = all('SELECT * FROM tiktok_account_days ORDER BY brand_id, account_ref, day');

// ---------------------------------------------------------------- the answers before: main's own queries
function oldGoal(brandId, from, to) {
  let total = null;
  for (const { account_id: a } of all('SELECT DISTINCT account_id FROM account_days WHERE brand_id = ? AND followers IS NOT NULL', brandId)) {
    const end = one('SELECT followers FROM account_days WHERE brand_id = ? AND account_id = ? AND followers IS NOT NULL AND day BETWEEN ? AND ? ORDER BY day DESC LIMIT 1', brandId, a, from, to);
    if (!end) continue;
    const start = one('SELECT followers FROM account_days WHERE brand_id = ? AND account_id = ? AND followers IS NOT NULL AND day < ? ORDER BY day DESC LIMIT 1', brandId, a, from)
      || one('SELECT followers FROM account_days WHERE brand_id = ? AND account_id = ? AND followers IS NOT NULL AND day BETWEEN ? AND ? ORDER BY day LIMIT 1', brandId, a, from, to);
    total = (total ?? 0) + Math.max(0, end.followers - start.followers);
  }
  return total;
}
const oldGoalViewAt = (b, from, to) => one('SELECT MAX(day) AS last FROM account_days WHERE brand_id = ? AND followers IS NOT NULL AND day BETWEEN ? AND ?', b, from, to)?.last || null;
const oldMeasureDays = (b, from, to) => one('SELECT COUNT(*) AS n FROM account_days WHERE brand_id = ? AND day BETWEEN ? AND ?', b, from, to).n;
const oldTonight = (b, day) => Object.fromEntries(all('SELECT account_id, followers, vouchers FROM account_days WHERE day = ? AND brand_id = ?', day, b).map(r => [r.account_id, { followers: r.followers, vouchers: r.vouchers }]));
function oldTotals(b) {
  const out = new Map();
  for (const r of all(`SELECT d.account_id, d.followers, d.day FROM account_days d WHERE d.followers IS NOT NULL AND d.brand_id = ?
      AND d.day = (SELECT MAX(day) FROM account_days WHERE account_id = d.account_id AND followers IS NOT NULL AND brand_id = ?)`, b, b)) out.set(r.account_id, { followers: r.followers, day: r.day });
  return out;
}
const oldPulled = (b, from = null, to = null) => all(`SELECT * FROM tiktok_account_days WHERE brand_id = ? AND (? IS NULL OR day >= ?) AND (? IS NULL OR day <= ?)`, b, from, from, to, to).map(r => ({ ...r }));
const before = {
  goal1: oldGoal(1, D2, D), goal2: oldGoal(2, D2, D),
  goalViewAt: oldGoalViewAt(1, D2, D),
  measureDays: oldMeasureDays(1, '2026-12-02', D),
  tonight: oldTonight(1, D),
  totals: oldTotals(1),
  learning: oldPulled(1, '2026-11-25', '2026-12-09').filter(r => r.followers != null).map(r => `followers:${r.account_ref}:${r.day}`).sort(),
};
const strip = rows => rows.map(({ account_id, ...r }) => r);
const byRefDay = (x, y) => (x.account_ref + x.day < y.account_ref + y.day ? -1 : 1);

// ---------------------------------------------------------------- the account mapping
test('a pulled account is tied to a social account only where it is certain', () => {
  const links = Object.fromEntries(followers.refreshLinks(1).map(l => [l.account_ref, l]));
  assert.deepEqual([links['open-b'].account_id, links['open-b'].how], [Bk, 'api'], 'B: its own TikTok connection');
  assert.deepEqual([links['demo-open-id'].account_id, links['demo-open-id'].how], [Dm, 'api'], 'the demo connection is tied too, its days never win');
  assert.equal(links['open-e'].account_id, null);
  assert.match(links['open-e'].why, /linked from 2 accounts/);
  assert.equal(links['biz-c'].account_id, null, 'C: a Business ref with no @username yet is not guessed from its name');
  assert.equal(links['biz-x'].account_id, null);
  assert.ok(!('open-o' in links), 'another brand\'s refs are not this brand\'s');
  assert.deepEqual(followers.unmatched(1).map(l => l.account_ref).sort(), ['biz-c', 'biz-x', 'open-e'], 'the unmatched ones are listed (demo refs only when they have real days)');
  // the next Business pull tells the @username: C is tied by its handle, X stays unmatched
  followers.noteHandle(1, 'biz-c', '@HandleC');
  followers.noteHandle(1, 'biz-x', 'nobodyhere');
  const again = Object.fromEntries(followers.refreshLinks(1).map(l => [l.account_ref, l]));
  assert.deepEqual([again['biz-c'].account_id, again['biz-c'].how], [C, 'handle']);
  assert.match(again['biz-x'].why, /no TikTok account here has @nobodyhere/);
  assert.equal(followers.refreshLinks(1).length, Object.keys(again).length, 'a second run changes nothing');
  assert.equal(one('SELECT COUNT(*) AS n FROM tiktok_account_links WHERE brand_id = 1').n, Object.keys(again).length);
});

test('an archived claim gives way to the live account; two links to one account keep the api one', () => {
  const apiF = conn('display', 'open-f');
  const F1 = acc('Old F', 'oldf', apiF, '2026-11-01 10:00:00'), F2 = acc('New F', 'newf', apiF);
  pulled('open-f', D, 10);
  const f = followers.refreshLinks(1).find(l => l.account_ref === 'open-f');
  assert.deepEqual([f.account_id, f.how], [F2, 'api']);
  assert.notEqual(f.account_id, F1);
  // a Business ref with B's handle while B is linked by its connection: B keeps open-b, the other stays unmatched
  followers.noteHandle(1, 'biz-b', 'bothb');
  pulled('biz-b', D, 9999, 'business');
  const links = Object.fromEntries(followers.refreshLinks(1).map(l => [l.account_ref, l]));
  assert.equal(links['open-b'].account_id, Bk);
  assert.equal(links['biz-b'].account_id, null);
  assert.match(links['biz-b'].why, /already reads open-b/);
  // undo, so the rest reads the fixture above
  run(`DELETE FROM tiktok_account_days WHERE account_ref IN ('open-f', 'biz-b')`);
  run(`DELETE FROM tiktok_account_links WHERE account_ref IN ('open-f', 'biz-b')`);
  run('DELETE FROM social_accounts WHERE id IN (?, ?)', F1, F2);
  run('DELETE FROM tiktok_accounts WHERE id = ?', apiF);
});

// ---------------------------------------------------------------- every reader, before and after
test('the followers goal: equal, except where a linked account\'s pulled number now counts', () => {
  assert.equal(before.goal1, 90, 'before: A 130-100 = 30, B 260-200 = 60, Dm 50-50 = 0');
  const after = progressOf(GOAL, { brandId: 1, today: D, now: NOW });
  // A 30 (typed only, unchanged) + B 250-205 = 45 (pulled wins on D3 and D) + C 1040-1000 = 40 (now tied) + Dm 0 (demo never wins)
  assert.equal(after, 30 + 45 + 40 + 0);
  assert.equal(progressOf(GOAL, { brandId: 2, today: D, now: NOW }), before.goal2, 'another brand: the same');
  assert.equal(before.goal2, 80);
});

test('the per-day reader: pulled wins on a day with both, typed otherwise, demo never', () => {
  assert.deepEqual(followers.followersOn(1, Bk, D), { account_id: Bk, day: D, typed: 260, pulled: 250, followers: 250, source: 'pulled' });
  assert.deepEqual(followers.followersOn(1, Bk, D2), { account_id: Bk, day: D2, typed: null, pulled: 220, followers: 220, source: 'pulled' });
  assert.equal(followers.followersOn(1, Bk, D1), null, 'nothing that day');
  assert.deepEqual(followers.followersOn(1, A, D), { account_id: A, day: D, typed: 130, pulled: null, followers: 130, source: 'typed' });
  assert.deepEqual(followers.followersOn(1, Dm, D), { account_id: Dm, day: D, typed: 50, pulled: null, followers: 50, source: 'typed' });
  assert.equal(followers.followersOn(1, E1, D), null, 'an account two accounts claim reads nothing pulled');
});

test('the goal\'s view and the week\'s account days', () => {
  const { followerDays } = followers;
  const at = followerDays(1, { from: D2, to: D }).reduce((m, r) => (m && m > r.day ? m : r.day), null);
  assert.equal(at, before.goalViewAt, 'the last day stays D');
  const row = week({ now: NOW }).rows.find(r => r.key === 'accounts');
  // before: 6 typed rows from 2 to 8 Dec (A D3, D1, D; B D3, D; Dm D); after: + B D2 pulled, + C D3 and D pulled
  assert.equal(before.measureDays, 6);
  assert.equal(row.got, 6 + 3);
});

test('tonight on Signal: the typed values stay the form\'s, the pulled count is added beside them', () => {
  const after = tonightAccounts(D);
  for (const [id, v] of Object.entries(before.tonight)) assert.deepEqual({ followers: after[id].followers, vouchers: after[id].vouchers }, v, `account ${id} keeps its typed values`);
  assert.deepEqual(after[Bk], { followers: 260, vouchers: null, pulled: 250, counted: 250 });
  assert.deepEqual(after[C], { followers: null, vouchers: null, pulled: 1040, counted: 1040 }, 'C has nothing typed: only its pulled count');
  assert.deepEqual(Object.keys(after).map(Number).sort((x, y) => x - y), [A, Bk, C, Dm].sort((x, y) => x - y));
});

test('the Accounts page totals: the last count, from TikTok where it won', () => {
  const after = accountNumbers.totals();
  assert.deepEqual([after.get(A).followers, after.get(A).followersDay, after.get(A).followersFrom], [before.totals.get(A).followers, before.totals.get(A).day, 'typed']);
  assert.deepEqual([after.get(Dm).followers, after.get(Dm).followersFrom], [before.totals.get(Dm).followers, 'typed']);
  assert.deepEqual([before.totals.get(Bk).followers, after.get(Bk).followers, after.get(Bk).followersFrom], [260, 250, 'pulled']);
  assert.deepEqual([after.get(C).followers, after.get(C).followersFrom], [1040, 'pulled']);
});

test('the TikTok dashboard and the learning jobs read the same pulled rows as before', () => {
  assert.deepEqual(strip(followers.pulledDays(1)).sort(byRefDay), oldPulled(1).sort(byRefDay), 'the dashboard: every pulled row, demo included');
  assert.deepEqual(strip(followers.pulledDays(2)).sort(byRefDay), oldPulled(2).sort(byRefDay));
  outcomes.followers(NOW.getTime());
  const keys = all(`SELECT dedupe_key FROM learning_events WHERE brand_id = 1 AND action = 'followers'`).map(r => r.dedupe_key).sort();
  assert.deepEqual(keys, before.learning, 'one event per pulled account and day, the same keys');
  const ev = one(`SELECT payload, subject_id FROM learning_events WHERE brand_id = 1 AND dedupe_key = ?`, `followers:open-b:${D}`);
  assert.deepEqual([JSON.parse(ev.payload), ev.subject_id], [{ day: D, account_ref: 'open-b', followers: 250, gained: 5 }, 'open-b'], 'the same payload');
});

test('link clicks: the counted clicks of a tracked link are shown over a typed number, which is kept', () => {
  assert.deepEqual(followers.clicksOn(1, A, D), { shown: 3, from: 'tracked', tracked: 3, typed: 7, links: 1 });
  assert.deepEqual(followers.clicksOn(1, A, D3), { shown: 0, from: 'tracked', tracked: 0, typed: null, links: 1 });
  assert.deepEqual(followers.clicksOn(1, Bk, D), { shown: 4, from: 'typed', tracked: null, typed: 4, links: 0 });
  assert.deepEqual(followers.clicksOn(1, Dm, D), { shown: null, from: null, tracked: null, typed: null, links: 0 });
});

test('nothing is deleted: both tables keep every row', () => {
  assert.deepEqual(all('SELECT * FROM account_days ORDER BY brand_id, account_id, day'), typedRows);
  assert.deepEqual(all('SELECT * FROM tiktok_account_days ORDER BY brand_id, account_ref, day'), pulledRows);
});

test.after?.(() => fs.rmSync(dir, { recursive: true, force: true }));
