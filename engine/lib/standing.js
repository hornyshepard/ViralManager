// The standing yes (phase 3, PR D; decision of 7 Dec 2026): a brand's owner, or an approver the owner named, says yes
// once to a small sum a day, and the paid work that starts by itself runs only inside it: the automatic remixes at a
// save (lib/remix.js), the morning's daily set (lib/daily-set.js), the analysis of a save sent from the iOS Shortcut
// (routes/radar.js) and Vetto's own recommendation asked from Claude (routes/api.js). A brand starts at 0 USD a day: nothing
// starts by itself until the owner sets a sum. Every yes keeps its sum, who gave it, when and their words; a new one ends
// the old. Every automatic start writes what it took from the day (auto_spend), so the sum is never passed.
// With Claude in demo mode nothing is paid, so nothing is held back.
import { db, one, all, run, tx } from './db.js';
import { B } from './brand-context.js';
import { modes } from './config.js';
import * as decisions from './decisions.js';

db.exec(`CREATE TABLE IF NOT EXISTS standing_yes (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), usd_per_day REAL NOT NULL,
  given_by INTEGER, words TEXT, said_in TEXT, given_at TEXT DEFAULT CURRENT_TIMESTAMP, ended_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS auto_spend (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), day TEXT NOT NULL, kind TEXT NOT NULL,
  usd REAL NOT NULL, ref_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS auto_spend_day ON auto_spend (brand_id, day)');

// What starts by itself, with its words for the page and the logs.
export const KINDS = {
  remix: 'automatic remixes at a save',
  daily_set: 'the morning\'s daily set',
  save: 'the analysis of a save sent from the Shortcut',
  recommend: 'Vetto\'s recommendation asked from Claude',
  talk: 'Vetto thinking through a request in a talk asked from Claude',
};
export const SAVE_USD = 0.08;   // a save's analysis: one Claude call with its frames (as lib/library-adapt.js ANALYSIS_USD)
export const MAX_PER_DAY = 50;   // USD: a standing yes is for small sums; more is asked each time
const today = () => new Date().toISOString().slice(0, 10);   // UTC, like the monthly cap

// The live yes of a brand, or null (0 USD a day).
export const current = (brandId = B()) => one('SELECT * FROM standing_yes WHERE brand_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1', brandId) || null;
export const perDay = (brandId = B()) => current(brandId)?.usd_per_day ?? 0;
export const history = (brandId = B(), limit = 10) => all('SELECT * FROM standing_yes WHERE brand_id = ? ORDER BY id DESC LIMIT ?', brandId, limit);
export const spentToday = (brandId = B(), day = today()) => one('SELECT COALESCE(SUM(usd), 0) AS usd FROM auto_spend WHERE brand_id = ? AND day = ?', brandId, day).usd;

// A new standing yes: usd a day (0 ends it), by a person, with their words and where they said them (page, chat, api).
export function give(usd, { userId = null, words = '', saidIn = 'page' } = {}, brandId = B()) {
  const n = Number(usd);
  if (!Number.isFinite(n) || n < 0) throw new RangeError('The daily sum must be 0 USD or more.');
  if (n > MAX_PER_DAY) throw new RangeError(`A standing yes is for small sums: at most ${MAX_PER_DAY} USD a day. More is asked each time.`);
  return tx(() => {
    run('UPDATE standing_yes SET ended_at = CURRENT_TIMESTAMP WHERE brand_id = ? AND ended_at IS NULL', brandId);
    const id = Number(run('INSERT INTO standing_yes (brand_id, usd_per_day, given_by, words, said_in) VALUES (?, ?, ?, ?, ?)',
      brandId, Math.round(n * 100) / 100, userId, String(words || '').trim().slice(0, 300) || null, saidIn).lastInsertRowid);
    const row = one('SELECT * FROM standing_yes WHERE id = ? AND brand_id = ?', id, brandId);
    decisions.record({ ...decisions.standingRow(row), at: null, brandId });   // the one decision log (lib/decisions.js)
    return row;
  });
}

// Before paid work that starts by itself: takes usd from today's sum and returns null, or returns why it may not start
// (and takes nothing). real: whether the call is paid (Claude in real mode); a demo call always starts.
export function take(kind, usd, { refId = null, real = modes.claude === 'real' } = {}, brandId = B()) {
  if (!KINDS[kind]) throw new TypeError(`Not an automatic kind: ${kind}`);
  if (!real) return null;
  const n = Math.max(0, Number(usd) || 0);
  return tx(() => {
    const yes = perDay(brandId);
    if (yes <= 0) return 'no standing yes: the owner has not set a daily sum for automatic work (Stage → Spend)';
    const spent = spentToday(brandId);
    if (spent + n > yes + 1e-9) return `today's standing yes is used: ${spent.toFixed(2)} of ${yes.toFixed(2)} USD`;
    run('INSERT INTO auto_spend (brand_id, day, kind, usd, ref_id) VALUES (?, ?, ?, ?, ?)', brandId, today(), kind, n, refId);
    return null;
  });
}

// Today's automatic work, by kind, for the Spend page.
export const todayByKind = (brandId = B()) => all('SELECT kind, COUNT(*) AS n, SUM(usd) AS usd FROM auto_spend WHERE brand_id = ? AND day = ? GROUP BY kind ORDER BY kind', brandId, today());
