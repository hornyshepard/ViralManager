// The hook matrix (Studio → Hooks, 4 Nov 2026): the ad-creative skill (.agents/skills/ad-creative) writes the hooks of
// the brand's next ad as a grid, 3 people × 3 formats, and every hook as three parts that never repeat each other: what you
// see in seconds 0-3, what you hear, what you read. The ADC notes say why a hook works; this says how to write one.
//   start(brief)  → a matrix that waits (pending) while the job writes it; one Claude call, its cost shown before
//   make(id)      → the job: the skill, the product marketing context, the audience sheets the team uses (lib/audience.js,
//                   only the used ones), the account's most and least viewed posts, the confirmed offer facts
//   choose(...)   → keep or veto one cell; a veto goes to the taste log
// The people come from guesses (the audience sheets); the matrix says so. Nothing is filmed, posted or paid from here.
import { db, one, all, run, json, pieceRows } from './db.js';
import { B } from './brand-context.js';
import { modes } from './config.js';
import * as skills from './marketing-skills.js';
import * as audience from './audience.js';
import * as taste from './taste.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';
import { hookMatrix } from './prompts/marketing.js';

export const HOOKS_USD = 0.15;
export const BRIEF_MAX = 600;
export const STALE_MIN = 10;
// How many of the account's posts the prompt sees, from each end (most and least viewed).
export const POSTS_EACH = 3;

db.exec(`CREATE TABLE IF NOT EXISTS hook_matrices (
  id INTEGER PRIMARY KEY, brief TEXT NOT NULL, account_id INTEGER, status TEXT NOT NULL DEFAULT 'pending', result TEXT, cost_usd REAL NOT NULL DEFAULT 0,
  mode TEXT, error TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, done_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS hook_choices (
  matrix_id INTEGER NOT NULL REFERENCES hook_matrices(id), cell TEXT NOT NULL, verdict TEXT NOT NULL, chosen_by INTEGER,
  chosen_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (matrix_id, cell))`);

const stale = m => m.status === 'pending' && Date.now() - Date.parse(`${String(m.created_at).replace(' ', 'T')}Z`) > STALE_MIN * 60000;
const shape = m => (m ? { ...m, result: json(m.result, null), status: stale(m) ? 'error' : m.status, error: stale(m) ? 'The matrix stopped before an answer came. Start it again.' : m.error,
  choices: Object.fromEntries(all('SELECT cell, verdict FROM hook_choices WHERE matrix_id = ? AND brand_id = ?', m.id, B()).map(c => [c.cell, c.verdict])) } : null);
export const get = id => shape(one('SELECT * FROM hook_matrices WHERE id = ? AND brand_id = ?', Number(id), B()));
export const list = (limit = 10) => all('SELECT * FROM hook_matrices WHERE brand_id = ? ORDER BY id DESC LIMIT ?', B(), limit).map(shape);
export const cellKey = (s, f) => `${'ABCDEFGH'[s]}${f + 1}`;

// The account's posts with their last numbers, most viewed first (TikTok, views known).
export function postsOf(accountId) {
  const rows = all(`SELECT m.id, s.name AS account, p.title, p.overlay,
      (SELECT MAX(views) FROM metric_snapshots x WHERE x.production_id = m.production_id AND ${pieceRows('x')}) AS views,
      (SELECT MAX(likes) FROM metric_snapshots x WHERE x.production_id = m.production_id AND ${pieceRows('x')}) AS likes,
      (SELECT MAX(shares) FROM metric_snapshots x WHERE x.production_id = m.production_id AND ${pieceRows('x')}) AS shares
    FROM hand_posts m JOIN productions p ON p.id = m.production_id LEFT JOIN social_accounts s ON s.id = m.account_id
    WHERE p.brand_id = ? AND m.platform = 'tiktok' AND (? IS NULL OR m.account_id = ?)`, B(), accountId ?? null, accountId ?? null)
    .filter(r => r.views !== null).sort((a, b) => b.views - a.views)
    .map(r => ({ account: r.account || '', views: r.views, likes: r.likes, shares: r.shares, caption: (json(r.overlay, {})?.caption || r.title || '').trim() }));
  return rows.length <= POSTS_EACH * 2 ? rows : [...rows.slice(0, POSTS_EACH), ...rows.slice(-POSTS_EACH)];
}

export function start({ brief, accountId = null }, userId = null) {
  const b = String(brief || '').trim().slice(0, BRIEF_MAX);
  if (!b) throw new Error('Write the brief first: what the ad is for, and for whom.');
  if (!skills.has('ad-creative')) throw new Error('The ad-creative skill is not in this copy of the app.');
  const acc = accountId && one('SELECT id FROM social_accounts WHERE id = ? AND brand_id = ?', Number(accountId), B()) ? Number(accountId) : null;
  return Number(run('INSERT INTO hook_matrices (brand_id, brief, account_id, created_by) VALUES (?, ?, ?, ?)', B(), b, acc, userId).lastInsertRowid);
}

const lastGeneration = () => one('SELECT COALESCE(MAX(id), 0) AS m FROM generations WHERE brand_id = ?', B()).m;
const costSince = from => one("SELECT COALESCE(SUM(cost_usd), 0) AS s FROM generations WHERE brand_id = ? AND id > ? AND task = 'hook_matrix'", B(), from).s;

export async function make(id) {
  const m = one('SELECT * FROM hook_matrices WHERE id = ? AND brand_id = ?', Number(id), B());
  if (!m || m.status !== 'pending') return;
  const from = lastGeneration();
  try {
    const people = audience.sheets().filter(s => s.kind === 'person').map(s => s.key);
    const result = await hookMatrix({ brief: m.brief, skill: skills.text('ad-creative'), context: skills.context(),
      audience: audience.contextFor({ accountId: m.account_id, persona: people }) || '', posts: postsOf(m.account_id) });
    if (!result.cells.length) throw new Error('The answer had no hooks in it. Start it again.');
    run("UPDATE hook_matrices SET status = 'done', result = ?, cost_usd = ?, mode = ?, done_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?",
      JSON.stringify(result), costSince(from), modes.claude, m.id, B());
  } catch (e) {
    run("UPDATE hook_matrices SET status = 'error', error = ?, cost_usd = ?, done_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?", String(e.message).slice(0, 400), costSince(from), m.id, B());
  }
}

// Keep or veto one cell (e.g. "B2"). The same choice again undoes it.
export function choose(id, cell, verdict, userId = null) {
  const m = get(id);
  const c = m?.result?.cells?.find(x => cellKey(x.segment, x.format) === cell);
  if (!c || !['keep', 'veto'].includes(verdict)) return false;
  const ref = m.id * 100 + c.segment * 10 + c.format, was = m.choices[cell];
  // A keep is numbered, so its undo can name it; a veto's undo is the taste log's.
  const subject = { type: 'hook_cell', id: ref }, kept = ledger.countSafe({ kind: 'decide', action: 'keep', subjectType: subject.type, subjectId: ref });
  const undoKeep = () => {
    const e = ledger.record({ userId }, { kind: 'decide', action: 'undo', subject, parent: `hook_choices:${ref}:keep:${kept}`, dedupeKey: `hook_choices:${ref}:undo:${kept}`, payload: { undid: 'keep' } });
    decisions.undo({ subjectType: subject.type, subjectId: ref, verdict: 'yes' }, { userId, origin: e ? `learning_events:${e}` : null });
  };
  if (was === verdict) {
    run('DELETE FROM hook_choices WHERE matrix_id = ? AND cell = ? AND brand_id = ?', m.id, cell, B());
    if (was === 'veto') taste.withdraw('hook', ref);
    else undoKeep();
    return true;
  }
  run(`INSERT INTO hook_choices (brand_id, matrix_id, cell, verdict, chosen_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(matrix_id, cell) DO UPDATE SET verdict = excluded.verdict, chosen_by = excluded.chosen_by, chosen_at = CURRENT_TIMESTAMP`, B(), m.id, cell, verdict, userId);
  if (was === 'keep') undoKeep();
  if (verdict === 'veto') taste.record({ kind: 'hook', refId: ref, verdict: 'no', userId, what: c.hear || c.read });
  else {
    if (was === 'veto') taste.withdraw('hook', ref);
    const e = ledger.record({ userId }, { kind: 'decide', action: 'keep', subject, dedupeKey: `hook_choices:${ref}:keep:${kept + 1}`, payload: { what: c.hear || c.read, verdict_label: 'keep', taste_kind: 'hook' } });
    // a keep is a yes: the one decision log (lib/decisions.js)
    decisions.record({ about: 'proposal', kind: 'hook', subject, what: c.hear || c.read, verdict: 'yes', userId, origin: e ? `learning_events:${e}` : null });
  }
  return true;
}
