// The team decides and always has a veto (Dumitru, 5 Oct 2026): the machine warns, it never forbids. When the team goes
// ahead past a warning ("Draw anyway" on a static, a TikTok draft sent without the AI label tick), the engine records
// who did it, when and what the warning said. The history stays visible, and "learn from decisions" can read it later.
// Kinds: 'static_draw' (ref_id: the static's production), 'ai_label' (a production), 'variant_ai_label' (a sprint variant).
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';
import { localTime } from './html.js';
import * as decisions from './decisions.js';

db.exec(`CREATE TABLE IF NOT EXISTS overrides (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref_id INTEGER, user_id INTEGER, note TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
db.exec('CREATE INDEX IF NOT EXISTS overrides_ref ON overrides (kind, ref_id)');

export function recordOverride({ kind, refId = null, userId = null, note = '' } = {}) {
  if (!kind) throw new Error('An override needs its kind.');
  const id = Number(run('INSERT INTO overrides (brand_id, kind, ref_id, user_id, note) VALUES (?, ?, ?, ?, ?)',
    B(), String(kind).slice(0, 60), refId === null ? null : Number(refId), userId, String(note || '').slice(0, 2000)).lastInsertRowid);
  // going past a warning is a yes: the one decision log (lib/decisions.js)
  const o = one('SELECT * FROM overrides WHERE id = ? AND brand_id = ?', id, B());
  if (o) decisions.record({ ...decisions.overrideRow(o), at: null });
  return id;
}

// The overrides of one thing, the newest first, with the person's name.
export const overridesOf = (kind, refId) => all(`SELECT o.*, u.name FROM overrides o LEFT JOIN users u ON u.id = o.user_id
  WHERE o.brand_id = ? AND o.kind = ? AND o.ref_id = ? ORDER BY o.id DESC`, B(), kind, Number(refId));
export const recent = (limit = 50) => all(`SELECT o.*, u.name FROM overrides o LEFT JOIN users u ON u.id = o.user_id
  WHERE o.brand_id = ? ORDER BY o.id DESC LIMIT ?`, B(), limit);
export const last = (kind, refId) => one(`SELECT o.*, u.name FROM overrides o LEFT JOIN users u ON u.id = o.user_id
  WHERE o.brand_id = ? AND o.kind = ? AND o.ref_id = ? ORDER BY o.id DESC LIMIT 1`, B(), kind, Number(refId));

// "Alina, 5 Oct, 14:02", for the pages.
export const byLine = o => (o ? `${o.name || 'someone'}, ${localTime(o.created_at)}` : '');
