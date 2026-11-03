// Onboarding (.claude/board/PLAN-CONTURI-BRANDURI.md, stage S7; approved design creative/brand-book/round16/start.js,
// decisions of 3 Nov 2026 in DECIZII.md). Three parts, in this order:
//   1. the ACCOUNT onboarding, once per person: who you are (name, optional photo), your role at the brand (read-only,
//      from memberships), what you will do in Vetto (one or more of five, at least one). Kept on the person:
//      users.onboarded_at, users.photo, users.work. A person is not a brand, and user_settings rows need a brand
//      (brand_id NOT NULL), so a person who has no brand yet (an invited newcomer, stage S6) still has a place for it;
//      the gate also reads it on every page, and a column is one read with the user row the session already loads.
//   2. the BRAND onboarding, only for an owner whose current brand has brands.onboarded_at NULL: logo and name, headline,
//      niche, audience (each written, or from files: only the files' names and sizes are kept for now), then what Vetto
//      will start from, with Edit and Veto per row. Saved to brands (name, onboarded_at) and brand_settings (link, logo,
//      headline, niche, audience). FeedMe (brand 1) was made before onboarding existed: it is marked onboarded here.
//   3. the tour on the Hub (public/fx/tour.js), offered once per person and brand after the onboarding, replayable from
//      the account menu. Kept in user_settings (user, brand, 'tour'): { offered, finished }.
// Existing people were onboarded before this existed: the column is filled for them once, when it is added.
import { db, one, all, run } from './db.js';
import { config } from './config.js';
import { FEEDME_BRAND_ID } from './brand.js';

// ---------------------------------------------------------------- columns, once
const userCols = () => db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!userCols().includes('onboarded_at')) {
  db.exec('ALTER TABLE users ADD COLUMN onboarded_at TEXT');
  // everyone already here came in before onboarding: they are not asked again (?onboarding=account shows it to them)
  db.exec('UPDATE users SET onboarded_at = CURRENT_TIMESTAMP');
}
for (const [c, type] of [['photo', 'TEXT'], ['work', 'TEXT']]) if (!userCols().includes(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${type}`);
// FeedMe existed before brand onboarding: the team never sees it for FeedMe
run('UPDATE brands SET onboarded_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE id = ? AND onboarded_at IS NULL', FEEDME_BRAND_ID);

// ---------------------------------------------------------------- what the steps say
// The roles (lib/brand.js ROLES), what each can do: shown read-only in the account onboarding.
export const ROLE_INFO = {
  owner: { label: 'Owner', line: 'Everything, and the brand itself', can: ['Makes, decides and posts, like an editor', 'Invites people and changes their roles', 'Sets the money limits, renames or deletes the brand'] },
  editor: { label: 'Editor', line: 'Makes, decides and posts', can: ['Saves, batches, productions, posts and numbers', 'Keeps or vetoes proposals', 'Cannot change people, roles or money limits'] },
  viewer: { label: 'Viewer', line: 'Reads every space', can: ['Sees every space and every number', 'Changes nothing', 'Good for a client or a manager'] },
};
// What a person will mostly do, one per space. Stored; the Hub does not use it yet.
export const WORK = [
  ['core', 'Shaping who the brand is', 'Core · Who are we?'],
  ['lens', 'Saving and reading what the audience sees', 'Lens · What does our audience already see?'],
  ['studio', 'Making the content', 'Studio · What are we making?'],
  ['signal', 'Posting, and typing the numbers', 'Signal · Did it work?'],
  ['stage', 'Campaigns for what worked', 'Stage · How do we make it bigger?'],
];
const WORK_KEYS = new Set(WORK.map(([k]) => k));
export const PARTS = ['headline', 'niche', 'audience'];
const PART_MAX = { headline: 90, niche: 1200, audience: 1200 };

// ---------------------------------------------------------------- reading
// The brand a person works in now, and their role there: the session's brand when it names one they are in (stage S3
// puts it there), else their first brand. null when they have none.
export function membershipOf(user, session = {}) {
  if (!user) return null;
  const rows = all(`SELECT m.brand_id, m.role, b.name, b.slug, b.onboarded_at FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.user_id = ? AND m.removed_at IS NULL AND b.archived_at IS NULL ORDER BY m.brand_id`, user.id);
  return rows.find(r => r.brand_id === Number(session?.bid)) || rows[0] || null;
}

// What this person still has to do: 'account', 'brand' or null.
export function due(user, session = {}) {
  if (!user) return null;
  const row = one('SELECT onboarded_at FROM users WHERE id = ?', user.id);
  if (!row?.onboarded_at) return 'account';
  const m = membershipOf(user, session);
  return m && m.role === 'owner' && !m.onboarded_at ? 'brand' : null;
}

// The previews (?onboarding=account|brand) are for owners, and never on the production address.
export const previewAllowed = () => !/^https:\/\/(www\.)?vetto\.world$/i.test(config.baseUrl);
export function canPreview(user, session = {}) {
  return previewAllowed() && membershipOf(user, session)?.role === 'owner';
}

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export const brandSetting = (brandId, key) => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, key)?.value ?? null;

// What the account onboarding starts from.
export function accountState(user, session = {}) {
  const u = one('SELECT * FROM users WHERE id = ?', user.id);
  const m = membershipOf(user, session);
  return {
    name: u.name || '', email: u.email || '', photo: u.photo || '', work: parse(u.work, []).filter(k => WORK_KEYS.has(k)),
    brand: m ? { id: m.brand_id, name: m.name, line: brandSetting(m.brand_id, 'headline') ? parse(brandSetting(m.brand_id, 'headline'), {}).text || '' : '', empty: !m.onboarded_at } : null,
    role: m ? m.role : null, roles: ROLE_INFO, work_options: WORK,
  };
}

// What the brand onboarding starts from: what the brand already holds.
export function brandState(user, session = {}) {
  const m = membershipOf(user, session);
  if (!m) return null;
  const parts = Object.fromEntries(PARTS.map(k => [k, parse(brandSetting(m.brand_id, k), null) || { mode: 'write', text: '', files: [] }]));
  return { id: m.brand_id, name: m.name, link: brandSetting(m.brand_id, 'link') || '', logo: brandSetting(m.brand_id, 'logo') || '', ...parts };
}

// ---------------------------------------------------------------- checking what comes in
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max);
// A picture as the browser made it: a small PNG, JPEG or WebP data URL (public/onboarding.js draws it at 256 px).
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const IMAGE_MAX = 200 * 1024;
function image(v, what) {
  if (v == null || v === '') return '';
  const s = String(v);
  if (!IMAGE.test(s)) throw new Error(`${what} must be a PNG, JPEG or WebP picture.`);
  if (s.length > IMAGE_MAX) throw new Error(`${what} is too big. Pick a smaller picture.`);
  return s;
}
// A part written or from files. Files: only their names and sizes for now (nothing is uploaded or read yet).
function part(v, k) {
  if (!v || typeof v !== 'object') return null;
  const mode = v.mode === 'files' ? 'files' : 'write';
  const files = mode === 'files' && Array.isArray(v.files)
    ? v.files.slice(0, 20).map(f => ({ name: clean(f?.name, 160), size: Math.max(0, Math.round(Number(f?.size) || 0)) })).filter(f => f.name)
    : [];
  const text = mode === 'write' ? (k === 'headline' ? clean(v.text, PART_MAX[k]) : cleanLong(v.text, PART_MAX[k])) : '';
  return text || files.length ? { mode, text, files } : null;
}
function link(v) {
  const s = clean(v, 200);
  if (!s) return '';
  if (/\s/.test(s) || !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(s)) throw new Error('The link does not look like a web address.');
  return s;
}

// ---------------------------------------------------------------- saving
// The account onboarding. Returns where to go next.
export function saveAccount(user, body = {}, session = {}) {
  const name = clean(body.name, 60);
  if (!name) throw new Error('Your name is needed: it is how the team sees you.');
  const work = [...new Set((Array.isArray(body.work) ? body.work : []).map(String))].filter(k => WORK_KEYS.has(k));
  if (!work.length) throw new Error('Pick at least one thing you will do in Vetto.');
  const photo = image(body.photo, 'The photo');
  run('UPDATE users SET name = ?, photo = ?, work = ?, onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?',
    name, photo || null, JSON.stringify(work), user.id);
  const next = due(user, session);
  if (next === 'brand') return '/onboarding/brand';
  offerTour(user.id, membershipOf(user, session)?.brand_id);
  return '/';
}

// The brand onboarding: the owner's current brand. vetoed: the parts Vetto must not start from (not saved; the name
// cannot be vetoed). Returns where to go next.
export function saveBrand(user, body = {}, session = {}) {
  const m = membershipOf(user, session);
  if (!m || m.role !== 'owner') { const e = new Error('Only the brand\'s owner sets it up.'); e.status = 403; throw e; }
  const name = clean(body.name, 60);
  if (!name) throw new Error('The brand needs a name.');
  const vetoed = new Set(Array.isArray(body.vetoed) ? body.vetoed.map(String).filter(k => k !== 'name') : []);
  const values = {
    link: vetoed.has('link') ? '' : link(body.link),
    logo: vetoed.has('logo') ? '' : image(body.logo, 'The logo'),
    ...Object.fromEntries(PARTS.map(k => [k, vetoed.has(k) ? null : part(body[k], k)])),
  };
  const put = db.prepare('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value');
  const drop = db.prepare('DELETE FROM brand_settings WHERE brand_id = ? AND key = ?');
  db.exec('BEGIN');
  try {
    run('UPDATE brands SET name = ?, onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?', name, m.brand_id);
    for (const [k, v] of Object.entries(values)) {
      if (v === '' || v == null) drop.run(m.brand_id, k);
      else put.run(m.brand_id, k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    db.exec('COMMIT');
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  offerTour(user.id, m.brand_id);
  return '/';
}

// ---------------------------------------------------------------- the tour
const TOUR = 'tour';
export function tourState(userId, brandId) {
  if (!brandId) return { offered: true, finished: false, known: false };
  const row = one('SELECT value FROM user_settings WHERE user_id = ? AND brand_id = ? AND key = ?', userId, brandId, TOUR);
  const v = parse(row?.value, null);
  // no row: a person who was here before the tour existed is not offered it (the account menu has it)
  return v ? { offered: v.offered !== false, finished: Boolean(v.finished), known: true } : { offered: true, finished: false, known: false };
}
export function setTour(userId, brandId, patch = {}) {
  if (!brandId) return null;
  const now = tourState(userId, brandId);
  const v = { offered: patch.offered === undefined ? now.offered : Boolean(patch.offered), finished: patch.finished === undefined ? now.finished : Boolean(patch.finished) };
  run(`INSERT INTO user_settings (user_id, brand_id, key, value) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, brand_id, key) DO UPDATE SET value = excluded.value`, userId, brandId, TOUR, JSON.stringify(v));
  return v;
}
// After an onboarding: the Hub offers the tour once.
export const offerTour = (userId, brandId) => setTour(userId, brandId, { offered: false });
