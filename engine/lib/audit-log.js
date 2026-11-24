// Audit events: who changed a brand's people, its settings, an approval or the archive, and when. One row per change,
// per brand; the owner reads the last ones on the Members page. `detail` is short text: never a token, an invitation
// link or a code. (lib/store-page.js has its own `audit`, a different thing: keep the names apart.)
import { all, run } from './db.js';

export const ACTIONS = ['invite', 'invite_revoked', 'role_changed', 'member_removed', 'joined', 'settings_changed', 'approved', 'archived', 'restored', 'brand_created'];
const iso = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

export function record({ brandId, userId, action, target = null, detail = null, now = Date.now() }) {
  if (!ACTIONS.includes(action)) throw new Error(`Not an audit action: ${action}`);
  return Number(run('INSERT INTO audit_events (brand_id, user_id, action, target, detail, at) VALUES (?, ?, ?, ?, ?, ?)',
    brandId ?? null, userId ?? null, action, target, detail == null ? null : String(detail).slice(0, 200), iso(now)).lastInsertRowid);
}

export const LIMIT = 50;
export const recent = (brandId, { limit = LIMIT } = {}) => all(`SELECT e.*, u.name AS user_name FROM audit_events e LEFT JOIN users u ON u.id = e.user_id
  WHERE e.brand_id = ? ORDER BY e.at DESC, e.id DESC LIMIT ?`, Number(brandId), Number(limit));
