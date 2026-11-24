// Asking for access (decision of 24 Nov 2026: people make their own account, an admin accepts them). Vetto is by invitation; a
// person without one asks on the sign-in page (/login?step=ask): email, name, a line about their brand. The request
// waits on People (routes/people.js) until a platform admin accepts it, which sends an invitation (lib/invitations.js),
// or declines it, which sends nothing. One open request per email: asking again updates it. The page answers the same
// words whatever happens (a known email, a repeat), so it never says who is in Vetto.
import { db, one, all, run } from './db.js';
import { normEmail, okEmail, liveUserByEmail } from './auth.js';

db.exec(`
CREATE TABLE IF NOT EXISTS access_requests (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL COLLATE NOCASE, name TEXT NOT NULL, note TEXT,
  created_at TEXT NOT NULL, ip TEXT, decided_at TEXT, decided_by INTEGER REFERENCES users(id), decision TEXT,
  invitation_id INTEGER REFERENCES invitations(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS access_requests_open ON access_requests (email) WHERE decided_at IS NULL;
`);

export const NOTE_MAX = 300;
const iso = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function requestProblem({ email, name }) {
  const e = normEmail(email);
  if (!e) return 'Type your email.';
  if (!okEmail(e)) return 'That does not look like an email. Check it and try again.';
  if (!clean(name, 60)) return 'Type your name.';
  return null;
}

// Keeps the request. Returns { id, fresh } for a new or updated request, or { known: true } when the email already has
// an account (nothing kept: the person signs in instead; the page does not say so).
export function requestAccess({ email, name, note = '', ip = null, now = Date.now() }) {
  const problem = requestProblem({ email, name });
  if (problem) throw new Error(problem);
  const e = normEmail(email);
  if (liveUserByEmail(e)) return { known: true };
  const open = one('SELECT id FROM access_requests WHERE email = ? AND decided_at IS NULL', e);
  if (open) {
    run('UPDATE access_requests SET name = ?, note = ?, created_at = ?, ip = ? WHERE id = ?', clean(name, 60), clean(note, NOTE_MAX) || null, iso(now), ip ? String(ip).slice(0, 64) : null, open.id);
    return { id: open.id, fresh: false };
  }
  const id = run('INSERT INTO access_requests (email, name, note, created_at, ip) VALUES (?, ?, ?, ?, ?)',
    e, clean(name, 60), clean(note, NOTE_MAX) || null, iso(now), ip ? String(ip).slice(0, 64) : null).lastInsertRowid;
  return { id: Number(id), fresh: true };
}

export const waitingRequests = () => all('SELECT * FROM access_requests WHERE decided_at IS NULL ORDER BY id DESC');
export const waitingCount = () => one('SELECT COUNT(*) AS n FROM access_requests WHERE decided_at IS NULL')?.n || 0;
export const requestById = id => one('SELECT * FROM access_requests WHERE id = ? AND decided_at IS NULL', Number(id)) || null;

// The decision: 'accepted' (with the invitation it made) or 'declined'. false when someone decided it already.
export function decide(id, { decision, by, invitationId = null, now = Date.now() }) {
  if (!['accepted', 'declined'].includes(decision)) throw new Error('A decision is accepted or declined.');
  return run('UPDATE access_requests SET decided_at = ?, decided_by = ?, decision = ?, invitation_id = ? WHERE id = ? AND decided_at IS NULL',
    iso(now), by, decision, invitationId, Number(id)).changes > 0;
}

// The platform admins who hear about a new request by email.
export const admins = () => all(`SELECT name, email FROM users WHERE platform_admin = 1 AND disabled_at IS NULL AND email IS NOT NULL`);
