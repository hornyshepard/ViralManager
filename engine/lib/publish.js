// Post a finished carousel or video to TikTok, now or at a set time, to one or several accounts (D141-D146, and the queue of
// 7 Dec 2026): the rules (what the screen asks, what a post may hold), the `publications` table (one row per account), the
// guards, the send itself, the status check, the cancel / reschedule / retry and the sweep. A row is `scheduled` until the
// due-post job claims it (lib/scheduler.js), then `sending`, `processing`, and `published` / `in_inbox` / `failed`; a
// scheduled row can be `cancelled`. Three modes (POSTING_MODE, lib/secrets.js reads it too): off, inbox (a draft the person
// finishes in TikTok) and direct (posted at once; private until the app is audited, TIKTOK_AUDITED). Carousels need
// PUBLIC_MEDIA_BASE (TikTok pulls the slides). Token values never go into rows or errors. The queue is not TikTok's:
// `platform` names the sender, so another platform can be added next to this one.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { brandDir, brandFileForRead } from './brand-files.js';
import { db, one, all, run, json, addColumn, tx } from './db.js';
import { B, withBrand } from './brand-context.js';
import * as secrets from './secrets.js';
import * as carousel from './carousel.js';
import * as accounts from './tiktok-accounts.js'; // adds productions/variants.tiktok_account_id and publish_at
import * as ailabel from './ailabel.js'; // adds productions.publish_id
import * as tiktok from './tiktok.js';
import * as production from './production.js';
import * as ledger from './ledger.js';
import * as posted from './posted.js';
import { captionOf } from './posted.js';

const { SLIDES_MAX } = carousel;

export const TITLE_MAX = 90; // TikTok photo title limit, UTF-16 units
export const DESCRIPTION_MAX = 4000;
export const VIDEO_CAPTION_MAX = 2200; // TikTok's video caption limit
export const INBOX_PER_24H = 5; // TikTok: at most 5 pending inbox shares per 24 h
// Direct posts per account in 24 h. Not written anywhere in this repository: TikTok's Content Posting API guide says about 15
// posts a day per creator account, shared with every app that posts for it. An estimate to stop early; TikTok's own refusal
// (creator_info, the init error codes) stays the authority.
export const DIRECT_PER_24H = 15;
export const MEDIA_TTL_MS = 2 * 3600 * 1000; // TikTok's pull times out 1 h after it starts
export const SENDING_STUCK_MS = 45 * 60 * 1000; // a row still `sending` after this is given up as uncertain
export const LATE_MS = 30 * 60 * 1000; // a scheduled row this late is not sent: the engine was away
export const SCHEDULE_MAX_MS = 60 * 86400000; // how far ahead a post may be scheduled
export const SENDERS = ['owner', 'editor'];
export const STATES = ['scheduled', 'sending', 'processing', 'in_inbox', 'published', 'failed', 'cancelled'];

// The status check was a CHECK constraint before the queue; a table made then is rebuilt once without it (as lib/drops.js
// does), with every row and column kept. Statuses are held by this file.
{
  const sql = one(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'publications'`)?.sql || '';
  const relaxed = sql.replace(/\s*CHECK \(status IN \([^)]*\)\)/i, '');
  if (sql && relaxed !== sql) {
    const cols = db.prepare('PRAGMA table_info(publications)').all().map(c => c.name).join(', ');
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      db.exec(relaxed.replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`]?publications["`]?/i, 'CREATE TABLE publications_new'));
      db.exec(`INSERT INTO publications_new (${cols}) SELECT ${cols} FROM publications /* every brand */`); // the rebuild at start: every row
      db.exec('DROP TABLE publications');
      db.exec('ALTER TABLE publications_new RENAME TO publications');
      db.exec('COMMIT');
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }
}
db.exec(`
CREATE TABLE IF NOT EXISTS publications (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), public_id TEXT NOT NULL UNIQUE,
  production_id INTEGER NOT NULL, tiktok_account_id INTEGER NOT NULL, mode TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL, description TEXT NOT NULL, privacy_level TEXT, allow_comment INTEGER NOT NULL DEFAULT 0,
  disclose INTEGER NOT NULL DEFAULT 0, your_brand INTEGER NOT NULL DEFAULT 0, branded_content INTEGER NOT NULL DEFAULT 0,
  is_aigc INTEGER NOT NULL, declaration TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, creator_nickname TEXT,
  slide_count INTEGER NOT NULL, publish_id TEXT, tiktok_status TEXT, fail_reason TEXT, tiktok_post_ids TEXT,
  media_token_sha256 TEXT, media_expires_at TEXT, error TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
// The queue (7 Dec 2026). scheduled_for is UTC, "YYYY-MM-DD HH:MM:SS". The media token and its expiry are written when the
// row is sent, never at schedule time. claim_token is set by the one tick that claimed the row.
for (const [c, t] of [
  ['platform', "TEXT NOT NULL DEFAULT 'tiktok'"], ['media', "TEXT NOT NULL DEFAULT 'photo'"], ['group_id', 'TEXT'],
  ['scheduled_for', 'TEXT'], ['claim_token', 'TEXT'], ['claimed_at', 'TEXT'], ['sent_at', 'TEXT'],
  ['uncertain', 'INTEGER NOT NULL DEFAULT 0'], ['allow_duet', 'INTEGER NOT NULL DEFAULT 0'], ['allow_stitch', 'INTEGER NOT NULL DEFAULT 0'],
  ['ai_tick', 'INTEGER NOT NULL DEFAULT 0'],
]) addColumn('publications', c, t);
db.exec(`
CREATE INDEX IF NOT EXISTS publications_account ON publications (brand_id, tiktok_account_id, created_at);
CREATE INDEX IF NOT EXISTS publications_due ON publications (status, scheduled_for);
DROP INDEX IF EXISTS publications_one_live;
CREATE UNIQUE INDEX IF NOT EXISTS publications_one_live_per_account ON publications (brand_id, production_id, tiktok_account_id) WHERE status NOT IN ('failed', 'cancelled');
`);

export class PublishError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// off, inbox or direct. Anything else is off.
export const postingMode = () => (['inbox', 'direct'].includes(process.env.POSTING_MODE) ? process.env.POSTING_MODE : 'off');
// TikTok lets an app that has not passed its audit post only as SELF_ONLY. TIKTOK_AUDITED=on says it has passed.
export const audited = () => ['on', '1', 'true', 'yes'].includes(String(process.env.TIKTOK_AUDITED ?? '').trim().toLowerCase());
export const PRIVATE_NOTE = "Private until TikTok's audit: until the app is audited, TikTok only lets it post to the account alone (SELF_ONLY).";

// What is still missing before a send can work, by name. Never a value. A video goes by file upload: no media host.
export function setupMissing(media = 'photo') {
  const missing = ['POSTING_MODE', 'PUBLIC_MEDIA_BASE', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET']
    .filter(n => (n === 'POSTING_MODE' ? !secrets.postingOn() : n === 'PUBLIC_MEDIA_BASE' && media === 'video' ? false : !String(process.env[n] ?? '').trim()));
  if (secrets.keyStatus() !== 'set') missing.push('ENGINE_SECRET_KEY');
  return missing;
}

/** TikTok's content sharing guidelines, declarations (exact wording). */
export function declaration(brandedContent) {
  return brandedContent
    ? "By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation."
    : "By posting, you agree to TikTok's Music Usage Confirmation.";
}

/** What the disclosure turns into on TikTok, shown under the checkboxes. */
export function disclosureLabel(yourBrand, brandedContent) {
  if (brandedContent) return "Your photo/video will be labeled as 'Paid partnership'";
  if (yourBrand) return "Your photo/video will be labeled as 'Promotional content'";
  return null;
}

// ---------------------------------------------------------------- time
export const sqlTime = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
export const fromSql = s => Date.parse(`${String(s).replace(' ', 'T')}Z`);
// "2026-12-10T10:00" read in a time zone (the brand's), as milliseconds. NaN when it is not a time.
export function zonedToUtc(local, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local ?? '').trim());
  if (!m) return NaN;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let f;
  try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  catch { return NaN; }
  const offset = at => { const x = Object.fromEntries(f.formatToParts(new Date(at)).map(q => [q.type, q.value])); return Date.UTC(+x.year, +x.month - 1, +x.day, +x.hour, +x.minute, +x.second) - at; };
  return wall - offset(wall - offset(wall));
}

// ---------------------------------------------------------------- the rules
// The publish screen's rules. body is a form (booleans arrive as '1'); creator is TikTok's answer, or null.
// opts: mode ('inbox' | 'direct'), media ('photo' | 'video'), durationSec (a video's length). In direct mode the privacy is
// required (never preset) and, until the app is audited, forced to SELF_ONLY.
export function checkChoices(body, creator, opts = {}) {
  const b = body ?? {};
  const { mode = 'inbox', media = 'photo', durationSec = 0 } = opts;
  const on = v => v === '1' || v === true;
  const p = [];
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  if (media === 'photo' && title.length > TITLE_MAX) p.push(`Title is ${title.length} characters; TikTok allows ${TITLE_MAX}`);
  const cap = media === 'video' ? VIDEO_CAPTION_MAX : DESCRIPTION_MAX;
  if (description.length > cap) p.push(`Caption is ${description.length} characters; TikTok allows ${cap}`);
  let privacy = typeof b.privacy_level === 'string' && b.privacy_level ? b.privacy_level : null;
  if (mode === 'direct' && !audited()) privacy = 'SELF_ONLY';
  if (mode === 'direct' && !privacy) p.push('Choose who can see this post');
  if (privacy && creator && !creator.privacy_level_options.includes(privacy)) p.push(`This account cannot post as ${privacy}`);
  const allow = on(b.allow_comment);
  if (allow && creator?.comment_disabled) p.push('Comments are turned off for this TikTok account');
  const duet = media === 'video' && on(b.allow_duet);
  const stitch = media === 'video' && on(b.allow_stitch);
  if (duet && creator?.duet_disabled) p.push('Duets are turned off for this TikTok account');
  if (stitch && creator?.stitch_disabled) p.push('Stitches are turned off for this TikTok account');
  const max = Number(creator?.max_video_post_duration_sec) || 0;
  if (media === 'video' && max && durationSec > max) p.push(`This video is ${Math.round(durationSec)} s; this TikTok account can post up to ${max} s`);
  const disclose = on(b.disclose);
  const yourBrand = disclose && on(b.your_brand);
  const branded = disclose && on(b.branded_content);
  if (disclose && !yourBrand && !branded) p.push('You need to indicate if your content promotes yourself, a third party, or both.');
  if (branded && privacy === 'SELF_ONLY') p.push(mode === 'direct' && !audited() ? "Branded content cannot be private, and until TikTok's audit every direct post is private." : 'Branded content visibility cannot be set to private.');
  if (!on(b.consent)) p.push('Confirm the declaration to send');
  if (b.needs_check && !on(b.checked)) p.push('Tick that you checked the slides');
  return { choices: { title, description, privacy_level: privacy, allow_comment: allow, allow_duet: duet, allow_stitch: stitch, disclose, your_brand: yourBrand, branded_content: branded }, problems: p };
}

export const canSend = role => SENDERS.includes(role);

// What a post is made of: a carousel's slides (photo post), or a finished video (file upload).
export const mediaOf = p => (p?.kind === 'carousel' ? 'photo' : 'video');

// The live publication of a post: a non-failed, non-cancelled row, or a pseudo-row when the post was sent as a draft before
// this table. With an account: that account's row (a draft from before accounts went to the account noted on the piece).
export function liveFor(productionId, accountId = null) {
  const row = accountId
    ? one(`SELECT * FROM publications WHERE brand_id = ? AND production_id = ? AND tiktok_account_id = ? AND status NOT IN ('failed', 'cancelled') ORDER BY id DESC LIMIT 1`, B(), Number(productionId), Number(accountId))
    : one(`SELECT * FROM publications WHERE brand_id = ? AND production_id = ? AND status NOT IN ('failed', 'cancelled') ORDER BY id DESC LIMIT 1`, B(), Number(productionId));
  if (row) return row;
  const p = one('SELECT publish_id, tiktok_account_id FROM productions WHERE id = ? AND brand_id = ?', Number(productionId), B());
  return p?.publish_id && (!accountId || !p.tiktok_account_id || p.tiktok_account_id === Number(accountId)) ? { status: 'draft sent' } : null;
}

// Every inbox send of the account in the last 24 hours, video and photo: productions, variants, and sends still going.
// A direct post leaves its mark on the production too; it is counted by recentDirect, not here. `exceptId`: a row being sent.
export function recentSends(accountId, exceptId = 0) {
  const n = (sql, ...a) => one(sql, ...a).n;
  const id = Number(accountId);
  return n(`SELECT COUNT(*) n FROM productions WHERE brand_id = ? AND tiktok_account_id = ? AND publish_at >= datetime('now', '-1 day')
      AND COALESCE(publish_id, '') NOT IN (SELECT publish_id FROM publications WHERE brand_id = ? AND mode = 'direct' AND publish_id IS NOT NULL)`, B(), id, B())
    + n(`SELECT COUNT(*) n FROM variants v WHERE v.brand_id = ? AND v.tiktok_account_id = ? AND v.publish_at >= datetime('now', '-1 day')`, B(), id)
    + n(`SELECT COUNT(*) n FROM publications WHERE brand_id = ? AND tiktok_account_id = ? AND mode = 'inbox' AND status = 'sending' AND created_at >= datetime('now', '-1 day') AND id != ?`, B(), id, Number(exceptId));
}

// Every direct post of the account in the last 24 hours, and the ones going now.
export function recentDirect(accountId, exceptId = 0) {
  return one(`SELECT COUNT(*) n FROM publications WHERE brand_id = ? AND tiktok_account_id = ? AND mode = 'direct' AND status IN ('sending', 'processing', 'published')
      AND COALESCE(sent_at, created_at) >= datetime('now', '-1 day') AND id != ?`, B(), Number(accountId), Number(exceptId)).n;
}

// Whether a post can go: a finished carousel with 1 to 35 slides, or a finished video; every file there.
export function sendable(p) {
  const no = why => ({ ok: false, why, slides: [], media: null, file: null });
  if (!p) return no('Only a carousel or a video can be sent.');
  if (p.kind === 'carousel') {
    if (p.status !== 'done') return no('Draw the slides first: the carousel is not finished.');
    const slides = json(p.outputs, []).filter(o => o.slide);
    if (!slides.length) return no('The carousel has no slides.');
    if (slides.length > SLIDES_MAX) return no(`TikTok takes up to ${SLIDES_MAX} slides; this has ${slides.length}.`);
    if (slides.some(o => !fs.existsSync(brandFileForRead('uploads', path.basename(o.file), p.brand_id)))) return no('A slide file is missing. Draw the slides again.');
    return { ok: true, why: null, slides, media: 'photo', file: null };
  }
  const file = ailabel.draftFile(p);
  if (!file) return no('Only a finished carousel or video can be sent.');
  if (!fs.existsSync(brandFileForRead('uploads', path.basename(file.file), p.brand_id))) return no('The video file is missing. Make the video again.');
  return { ok: true, why: null, slides: [], media: 'video', file };
}

// 503 when posting is off or not set up. A video draft goes by file upload and needs neither POSTING_MODE nor the media host.
function ready(media, mode) {
  if (media === 'video' && mode !== 'direct') return;
  if (postingMode() === 'off') throw new PublishError(503, 'Posting is off: POSTING_MODE is not inbox or direct.');
  const missing = setupMissing(media);
  if (missing.length) throw new PublishError(503, `Posting is not set up: ${missing.join(', ')}.`);
}

// The system's checks, the same at schedule time and at send time. Throws PublishError, in this order: 503 off or not set
// up, 409 not sendable, 429 cap.
export function guardSystem({ p, accountId, mode = postingMode(), media = mediaOf(p), exceptId = 0 }) {
  ready(media, mode);
  const s = sendable(p);
  if (!s.ok) throw new PublishError(409, s.why);
  if (mode === 'direct') {
    if (recentDirect(accountId, exceptId) >= DIRECT_PER_24H) throw new PublishError(429, `At most ${DIRECT_PER_24H} direct posts per account in 24 hours. Try again later.`);
  } else if (recentSends(accountId, exceptId) >= INBOX_PER_24H) throw new PublishError(429, `TikTok allows ${INBOX_PER_24H} inbox sends per account in 24 hours. Try again later.`);
  return s;
}

// Throws PublishError, in this order: 503 off or not set up, 403 role, 409 not sendable or already live, 429 cap.
export function guard({ p, role, accountId, mode = postingMode() === 'direct' ? 'direct' : 'inbox' }) {
  ready(mediaOf(p), mode);
  if (!canSend(role)) throw new PublishError(403, 'Only an owner or an editor can send a post to TikTok.');
  const s = sendable(p);
  if (!s.ok) throw new PublishError(409, s.why);
  if (liveFor(p.id, accountId)) throw new PublishError(409, 'This post was already sent.');
  guardSystem({ p, accountId, mode });
}

// ---------------------------------------------------------------- the send
const FILE_NAME = /^[\w.-]+\.jpe?g$/;
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
// Next to the brand's slides, where the media host looks: brands/<id>/uploads/pub/<public_id>.json.
export const manifestPath = (publicId, brandId = B()) => path.join(brandDir('uploads', brandId), 'pub', `${publicId}.json`);
const mediaBase = () => String(process.env.PUBLIC_MEDIA_BASE || '').trim().replace(/\/+$/, '');
const userName = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name : null) || 'someone';
// Any row of a group, for the way back from a group action; null when the group is not this brand's.
export const groupRow = groupId => one('SELECT * FROM publications WHERE group_id = ? AND brand_id = ? ORDER BY id LIMIT 1', String(groupId), B()) || null;
export const publicationById = id => one('SELECT * FROM publications WHERE id = ? AND brand_id = ?', Number(id), B()) || null;
const setRow = (id, fields) => {
  const keys = Object.keys(fields);
  const set = keys.map(k => k + ' = ?').join(', ');
  run(`UPDATE publications SET ${set}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
    ...keys.map(k => fields[k]), Number(id), B());
};
const needsCheckOf = p => Boolean(carousel.needsCheck?.(p)); // the carousel port's "Check before posting", when present
const durationOf = p => (mediaOf(p) === 'video' ? production.lengthOf(p) : 0);

// The form of a stored row, for checkChoices at send time.
const bodyOfRow = (r, needsCheck) => ({
  title: r.title, description: r.description, privacy_level: r.privacy_level, allow_comment: r.allow_comment ? '1' : '', allow_duet: r.allow_duet ? '1' : '',
  allow_stitch: r.allow_stitch ? '1' : '', disclose: r.disclose ? '1' : '', your_brand: r.your_brand ? '1' : '', branded_content: r.branded_content ? '1' : '',
  consent: '1', checked: r.checked ? '1' : '', needs_check: needsCheck ? '1' : undefined,
});

// The account a send goes to (picked, else the person's default), or null with the reason.
function pickAccount(accountId, userId) {
  try { return { account: accounts.chosen(accountId, userId), why: null }; } catch (e) { return { account: null, why: e.message }; }
}

// What the send screen shows. TikTok's creator_info is asked only when a send could go (guideline 1a/1b), once per connected
// account: the screen cannot know yet which ones the person ticks.
export async function screen(id, { userId = null, role = null, accountId = null } = {}) {
  const p = production.get(id);
  if (!p) throw new PublishError(404, 'This production does not exist.');
  const mode = postingMode();
  const media = mediaOf(p);
  const missing = setupMissing(media);
  const { account, why: accountError } = pickAccount(accountId, userId);
  const asks = mode === 'direct' || (mode === 'inbox' && media === 'photo');
  const creators = [];
  if (!missing.length && asks) {
    for (const a of tiktok.accounts()) {
      if (!tiktok.hasScope(a, 'video.publish')) { creators.push({ account: a, creator: null, error: mode === 'direct' ? 'Connect this account again: direct posting needs the video.publish permission.' : null }); continue; }
      try { creators.push({ account: a, creator: await tiktok.creatorInfo(a), error: null }); } catch (e) { creators.push({ account: a, creator: null, error: e.message }); }
    }
  }
  const mine = creators.find(c => c.account.id === account?.id);
  const creator = mine?.creator ?? null;
  const creatorError = mine?.error ?? null;
  const recent = account ? recentSends(account.id) : 0;
  const publications = all(`SELECT pb.*, u.name AS sender FROM publications pb LEFT JOIN users u ON u.id = pb.created_by
    WHERE pb.brand_id = ? AND pb.production_id = ? ORDER BY pb.id DESC`, B(), p.id);
  return {
    p, mode, media, audited: audited(), setupMissing: missing, account, accountError, creator, creatorError, creators, sendable: sendable(p), canSend: canSend(role),
    needsCheck: needsCheckOf(p), live: liveFor(p.id), liveOn: tiktok.accounts().filter(a => liveFor(p.id, a.id)).map(a => a.id), ai: media === 'photo' ? carousel.anyAi(p) : ailabel.isAi(p),
    defaults: { title: String(p.title || '').slice(0, TITLE_MAX), description: String(captionOf(p) || '').slice(0, media === 'video' ? VIDEO_CAPTION_MAX : DESCRIPTION_MAX) },
    limits: { title: TITLE_MAX, description: media === 'video' ? VIDEO_CAPTION_MAX : DESCRIPTION_MAX, perDay: mode === 'direct' ? DIRECT_PER_24H : INBOX_PER_24H }, recent, publications,
    comingUp: comingUp(),
  };
}

// The queue of the brand for the "Coming up" list: scheduled posts by time, then the sends of the last 7 days.
export function comingUp(now = Date.now()) {
  const since = sqlTime(now - 7 * 86400000);
  const base = `SELECT pb.*, u.name AS sender, COALESCE(pr.title, 'Production #' || pb.production_id) AS piece FROM publications pb
    LEFT JOIN users u ON u.id = pb.created_by LEFT JOIN productions pr ON pr.id = pb.production_id AND pr.brand_id = pb.brand_id`;
  const scheduled = all(`${base} WHERE pb.brand_id = ? AND pb.status = 'scheduled' ORDER BY pb.scheduled_for, pb.id`, B());
  const recent = all(`${base} WHERE pb.brand_id = ? AND pb.status != 'scheduled' AND pb.created_at >= ? ORDER BY pb.id DESC LIMIT 40`, B(), since);
  return [...scheduled, ...recent].map(r => ({ ...r, account: tiktok.knownAccount(r.tiktok_account_id) }));
}

// The manifest the media host reads (cloudflare/src/media-host.js): the token's hash, the expiry, the slide files.
function writeManifest(publicId, m) {
  fs.mkdirSync(path.dirname(manifestPath(publicId)), { recursive: true });
  const fd = fs.openSync(manifestPath(publicId), 'w');
  try { fs.writeSync(fd, JSON.stringify(m)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
export function removeManifest(publicId) {
  try { fs.rmSync(manifestPath(publicId), { force: true }); } catch { /* gone already */ }
}

// ---------------------------------------------------------------- the queue: one row per account
// The choices of a post are stored with each row, when it is scheduled. Nothing reaches TikTok here, except creator_info (a
// read) to hold the choices to the account's own options. The media token is not made here: it is made when the row is sent.
// `at` is a time in ms, or null for now. Returns the rows, which share one group id. deps: { now }.
async function queue(id, { userId = null, role, accountIds = [], body = {}, at = null }, deps = {}) {
  const now = (deps.now || Date.now)();
  const p = production.get(id);
  if (!p) throw new PublishError(404, 'This production does not exist.');
  const media = mediaOf(p);
  const env = postingMode();
  const mode = env === 'direct' ? 'direct' : 'inbox';
  ready(media, mode);
  if (role !== undefined && !canSend(role)) throw new PublishError(403, 'Only an owner or an editor can send a post to TikTok.');
  const picked = [...new Set((accountIds.length ? accountIds : [null]).map(a => (a ? Number(a) : null)))];
  const list = [];
  for (const a of picked) {
    const { account, why } = pickAccount(a, userId);
    if (!account) throw new PublishError(409, why);
    if (!list.some(x => x.id === account.id)) list.push(account);
  }
  if (at !== null && !(at >= now + 60000)) throw new PublishError(400, 'Pick a time at least a minute from now.');
  if (at !== null && at > now + SCHEDULE_MAX_MS) throw new PublishError(400, 'Pick a time within the next 60 days.');
  try { secrets.requireKeyWhenPosting(); } catch (e) { throw new PublishError(503, e.message); }
  const s = sendable(p);
  const needsCheck = needsCheckOf(p);
  const ai = media === 'photo' ? carousel.anyAi(p) : ailabel.isAi(p);
  const asks = mode === 'direct' || media === 'photo';
  const problems = [];
  const prepared = [];
  for (const account of list) {
    guardSystem({ p, accountId: account.id, mode, media });
    const real = account.mode !== 'demo';
    if (real && !tiktok.hasScope(account, 'video.upload')) throw new PublishError(409, `${accounts.label(account)}: the TikTok login has no video.upload permission: connect the account again.`);
    if (mode === 'direct' && real && !tiktok.hasScope(account, 'video.publish')) throw new PublishError(409, `${accounts.label(account)}: the TikTok login has no video.publish permission, which a direct post needs: connect the account again.`);
    let creator = null;
    if (asks && tiktok.hasScope(account, 'video.publish')) {
      try { creator = await tiktok.creatorInfo(account); } catch (e) { throw new PublishError(409, `TikTok says ${accounts.label(account)} cannot post now: ${e.message}`); }
    }
    const r = checkChoices({ ...body, needs_check: needsCheck ? '1' : undefined }, creator, { mode, media, durationSec: durationOf(p) });
    for (const m of r.problems) problems.push(list.length > 1 ? `${accounts.label(account)}: ${m}` : m);
    prepared.push({ account, creator, choices: r.choices });
    if (liveFor(p.id, account.id)) throw new PublishError(409, list.length > 1 ? `This post was already sent to ${accounts.label(account)}.` : 'This post was already sent.');
    if (one(`SELECT id FROM publications WHERE brand_id = ? AND production_id = ? AND tiktok_account_id = ? AND status = 'failed' AND uncertain = 1`, B(), p.id, account.id)) {
      throw new PublishError(409, `An earlier send to ${accounts.label(account)} may have reached TikTok. Check TikTok, then retry that send and confirm, or give it up.`);
    }
  }
  if (problems.length) throw new PublishError(400, problems.join('; '));
  if (media === 'photo' && s.slides.map(o => path.basename(o.file)).some(n => !FILE_NAME.test(n))) throw new PublishError(409, 'A slide is not a JPEG. Draw the slides again.');
  const group = `grp_${crypto.randomBytes(8).toString('hex')}`;
  const due = sqlTime(at ?? now);
  const ids = [];
  try {
    tx(() => {
    for (const { account, creator, choices } of prepared) {
      ids.push(Number(run(`INSERT INTO publications (brand_id, public_id, production_id, tiktok_account_id, mode, status, title, description,
          privacy_level, allow_comment, allow_duet, allow_stitch, disclose, your_brand, branded_content, is_aigc, declaration, checked, ai_tick,
          creator_nickname, slide_count, created_by, platform, media, group_id, scheduled_for)
        VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'tiktok', ?, ?, ?)`,
      B(), `pub_${crypto.randomBytes(8).toString('hex')}`, p.id, account.id, mode, choices.title, choices.description, choices.privacy_level,
      choices.allow_comment ? 1 : 0, choices.allow_duet ? 1 : 0, choices.allow_stitch ? 1 : 0, choices.disclose ? 1 : 0, choices.your_brand ? 1 : 0,
      choices.branded_content ? 1 : 0, ai ? 1 : 0, declaration(choices.branded_content), needsCheck ? 1 : 0, body.ai_label === '1' ? 1 : 0,
      creator?.creator_nickname ?? accounts.label(account), s.slides.length, userId, media, group, due).lastInsertRowid));
    }
    });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new PublishError(409, 'This post is already queued or being sent.');
    throw e;
  }
  writeNextDue();
  return ids.map(publicationById);
}

// Schedules a post (at: ms, or null for now) for one or several accounts. Checks the role and the choices; returns the rows.
export const schedule = (id, { userId = null, role = null, accountIds = [], body = {}, at = null } = {}, deps = {}) => queue(id, { userId, role, accountIds, body, at }, deps);

// A row, claimed: the tick that moves it from scheduled to sending is the only one that sends it. Two ticks, or a person
// pressing Send while the job runs, cannot both win (one UPDATE decides). Returns whether this caller won.
export function claim(id, now = Date.now()) {
  const r = run(`UPDATE publications SET status = 'sending', claim_token = ?, claimed_at = ?, sent_at = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND brand_id = ? AND status = 'scheduled' AND claim_token IS NULL`, crypto.randomBytes(12).toString('hex'), sqlTime(now), sqlTime(now), Number(id), B());
  return Number(r.changes) === 1;
}

// One claimed row, sent. Every guard and creator_info are checked again now (the choices were made earlier, the account's
// state may have changed), and the media token is made now. A TikTok refusal and every check that fails before the call
// leave the row `failed`, which a person may retry; an error after the init call started, with no answer from TikTok (network,
// timeout, 5xx), leaves it `failed` and `uncertain`: the post may have gone. Never retried here. Throws what it left in the row.
async function deliver(row, deps) {
  const f = deps.fetch || globalThis.fetch;
  const now = deps.now || Date.now;
  const sleep = deps.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const p = production.get(row.production_id);
  if (!p) throw new PublishError(404, 'This production does not exist.');
  const account = tiktok.accountById(row.tiktok_account_id);
  if (!account) throw new PublishError(409, 'This TikTok account is not connected any more. Connect it again, then retry.');
  const media = row.media;
  if (row.mode === 'direct' && postingMode() !== 'direct') throw new PublishError(409, 'Direct posting is off now (POSTING_MODE is not direct).');
  const s = guardSystem({ p, accountId: account.id, mode: row.mode, media, exceptId: row.id });
  try { secrets.requireKeyWhenPosting(); } catch (e) { throw new PublishError(503, e.message); }
  const real = account.mode !== 'demo';
  if (real && !tiktok.hasScope(account, 'video.upload')) throw new PublishError(409, 'The TikTok login has no video.upload permission: connect the account again.');
  if (row.mode === 'direct' && real && !tiktok.hasScope(account, 'video.publish')) throw new PublishError(409, 'The TikTok login has no video.publish permission: connect the account again.');
  let creator = null;
  if ((row.mode === 'direct' || media === 'photo') && tiktok.hasScope(account, 'video.publish')) {
    try { creator = await tiktok.creatorInfo(account); } catch (e) { throw new PublishError(409, `TikTok says this account cannot post now: ${e.message}`); }
  }
  const needsCheck = needsCheckOf(p);
  const { choices, problems } = checkChoices(bodyOfRow(row, needsCheck), creator, { mode: row.mode, media, durationSec: durationOf(p) });
  if (problems.length) throw new PublishError(409, `These choices do not work now: ${problems.join('; ')}`);
  const ai = Boolean(row.is_aigc);
  const direct = row.mode === 'direct' ? {
    title: media === 'video' ? (choices.description || choices.title).slice(0, VIDEO_CAPTION_MAX) : choices.title, privacy: choices.privacy_level, allowComment: choices.allow_comment,
    allowDuet: choices.allow_duet, allowStitch: choices.allow_stitch, brandedContent: choices.branded_content, yourBrand: choices.your_brand, isAigc: ai,
  } : null;

  let publishId;
  let clean = m => String(m ?? '');
  if (media === 'photo') {
    const files = s.slides.map(o => path.basename(o.file));
    if (files.some(n => !FILE_NAME.test(n))) throw new PublishError(409, 'A slide is not a JPEG. Draw the slides again.');
    // The media token, made now: it lives 2 hours from this moment, and only its hash is kept.
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(now() + MEDIA_TTL_MS).toISOString();
    setRow(row.id, { media_token_sha256: sha256(token), media_expires_at: expiresAt, slide_count: files.length });
    clean = m => String(m ?? '').split(token).join('[token]');
    const imageUrls = files.map((_, n) => `${mediaBase()}/pub/${B()}/${row.public_id}/${token}/${n}.jpg`);
    if (real) {
      writeManifest(row.public_id, { v: 2, brand_id: B(), token_sha256: sha256(token), expires_at: expiresAt, files });
      let status = null;
      for (let i = 0; i < 10; i++) {
        try {
          const r = await f(imageUrls[0], { signal: AbortSignal.timeout(10000) });
          status = r.status;
          await r.body?.cancel?.().catch(() => {});
          if (r.ok) break;
        } catch { status = 'no answer'; }
        if (i < 9) await sleep(1500);
      }
      if (status !== 200) {
        removeManifest(row.public_id);
        throw new PublishError(502, `The public media host did not serve the slides (HTTP ${status}). Nothing was sent to TikTok.`);
      }
    }
    try {
      publishId = await tiktok.initPhotoPost(account, { title: choices.title, description: choices.description, imageUrls, isAigc: ai, direct });
    } catch (e) { throw sendError(e, clean, row); }
  } else {
    try {
      publishId = await tiktok.uploadVideo(brandFileForRead('uploads', path.basename(s.file.file), p.brand_id), s.file.mime, direct ? direct.title : p.title, account, direct);
    } catch (e) { throw sendError(e, clean, row); }
  }
  setRow(row.id, { status: 'processing', publish_id: publishId, error: null });
  accounts.recordSend('productions', p.id, { publishId, accountId: account.id, userId: row.created_by });
  if (ai) ailabel.record('productions', p.id, row.created_by, row.ai_tick === 1);
  ledger.record({ userId: row.created_by }, { kind: 'decide', action: 'send', subject: { type: 'production', id: p.id }, dedupeKey: `productions:${p.id}:send:${publishId}`,
    payload: { channel: row.mode === 'direct' ? 'tiktok_direct' : 'tiktok_inbox', publish_id: publishId, account_id: account.id, media: media === 'photo' ? 'photo' : 'video', ...(media === 'photo' ? { slides: s.slides.length } : {}) } });
}

// What a failed call becomes: TikTok said no (refused: the post can be retried), or no answer / a 5xx (uncertain).
function sendError(e, clean, row) {
  const unknown = tiktok.outcomeUnknown(e);
  if (!unknown && row.media === 'photo') removeManifest(row.public_id);
  return unknown ? Object.assign(new Error(clean(e.message)), { unknown: true }) : new PublishError(502, clean(e.message));
}

// Claims a row and sends it. Returns { claimed, row, error }: claimed false when another caller got it first (nothing is sent).
export async function sendRow(id, deps = {}) {
  if (!claim(id, (deps.now || Date.now)())) return { claimed: false, row: publicationById(id), error: null };
  const row = publicationById(id);
  try {
    await deliver(row, deps);
    writeNextDue();
    return { claimed: true, row: publicationById(id), error: null };
  } catch (e) {
    const unknown = Boolean(e.unknown);
    setRow(id, { status: 'failed', error: String(e.message ?? e), uncertain: unknown ? 1 : 0 });
    if (!unknown) removeManifest(row.public_id);
    writeNextDue();
    return { claimed: true, row: publicationById(id), error: e };
  }
}

// One send now, to one account: the old call of the send screen. Throws PublishError for a refusal, and an Error with
// `unknown` when TikTok never answered (the row is then `failed` and `uncertain`, and needs a confirmed retry).
export async function sendCarousel(id, { userId = null, role = null, accountId = null, body = {} } = {}, deps = {}) {
  const [row] = await schedule(id, { userId, role, accountIds: accountId ? [accountId] : [], body }, deps);
  const r = await sendRow(row.id, deps);
  if (r.error) throw r.error;
  return r.row;
}

// A finished video to the TikTok inbox as a draft, through the queue (the "Send to TikTok drafts" button, lib/ailabel.js).
// No role check: that button never had one. Returns the row.
export async function sendVideoDraft(id, { userId = null, accountId = null, tick = false } = {}, deps = {}) {
  const [row] = await queue(id, { userId, accountIds: accountId ? [accountId] : [], body: { title: production.get(id)?.title || '', description: '', consent: '1', ai_label: tick ? '1' : '' } }, deps);
  const r = await sendRow(row.id, deps);
  if (r.error) throw r.error;
  return r.row;
}

// Sends what the form chose now: every row of the group, one after the other. Returns { rows, errors } (a failed row is
// in the rows with its error; the others still go).
export async function sendGroup(ids, deps = {}) {
  const errors = [];
  for (const id of ids) {
    const r = await sendRow(id, deps);
    if (r.error) errors.push({ id, error: r.error });
  }
  return { rows: ids.map(publicationById), errors };
}

// ---------------------------------------------------------------- cancel, reschedule, retry
const mustCan = role => { if (!canSend(role)) throw new PublishError(403, 'Only an owner or an editor can change a send.'); };
function mustFind(id) {
  const row = publicationById(id);
  if (!row) throw new PublishError(404, 'This send does not exist.');
  return row;
}

// While it is scheduled. If the due-post job has claimed it already, it is being sent and cannot be cancelled.
export function cancel(id, { role = null } = {}) {
  mustCan(role);
  const row = mustFind(id);
  const r = run(`UPDATE publications SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND status = 'scheduled'`, row.id, B());
  if (Number(r.changes) !== 1) throw new PublishError(409, 'This post is not waiting any more, so it cannot be cancelled.');
  writeNextDue();
  return publicationById(row.id);
}

// While it is scheduled: a new time (ms), at least a minute ahead.
export function reschedule(id, at, { role = null } = {}, deps = {}) {
  mustCan(role);
  const row = mustFind(id);
  const now = (deps.now || Date.now)();
  if (!(at >= now + 60000)) throw new PublishError(400, 'Pick a time at least a minute from now.');
  if (at > now + SCHEDULE_MAX_MS) throw new PublishError(400, 'Pick a time within the next 60 days.');
  const r = run(`UPDATE publications SET scheduled_for = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND status = 'scheduled' AND claim_token IS NULL`, sqlTime(at), row.id, B());
  if (Number(r.changes) !== 1) throw new PublishError(409, 'This post is not waiting any more, so its time cannot change.');
  writeNextDue();
  return publicationById(row.id);
}

// A failed row, made ready to send again now. A row that may have reached TikTok (uncertain) needs `confirm`: someone has
// looked at TikTok and says it is not there.
function reopen(row, confirm, now) {
  if (row.status !== 'failed') throw new PublishError(409, 'Only a send that failed can be retried.');
  if (row.uncertain && !confirm) throw new PublishError(409, 'This send may have reached TikTok. Check the TikTok app first; retry only when the post is not there, and confirm.');
  removeManifest(row.public_id);
  try {
    setRow(row.id, { status: 'scheduled', scheduled_for: sqlTime(now), claim_token: null, claimed_at: null, error: null, uncertain: 0, media_token_sha256: null, media_expires_at: null, publish_id: null, fail_reason: null });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new PublishError(409, 'This post is already queued or sent to this account.');
    throw e;
  }
}

// Retries one failed row now. Returns { row, error }.
export async function retry(id, { role = null, confirm = false } = {}, deps = {}) {
  mustCan(role);
  const row = mustFind(id);
  reopen(row, confirm, (deps.now || Date.now)());
  const r = await sendRow(row.id, deps);
  return { row: r.row, error: r.error };
}

// Retries the failed rows of a group: the rows that went, or wait, are left alone. Needs `confirm` if any failed row is uncertain.
export async function retryGroup(groupId, { role = null, confirm = false } = {}, deps = {}) {
  mustCan(role);
  const failed = all(`SELECT * FROM publications WHERE brand_id = ? AND group_id = ? AND status = 'failed' ORDER BY id`, B(), String(groupId));
  if (!failed.length) throw new PublishError(409, 'Nothing failed in this group.');
  if (failed.some(r => r.uncertain) && !confirm) throw new PublishError(409, 'Some of these sends may have reached TikTok. Check the TikTok app first; retry only when the post is not there, and confirm.');
  const now = (deps.now || Date.now)();
  for (const r of failed) reopen(r, confirm, now);
  return sendGroup(failed.map(r => r.id), deps);
}

// ---------------------------------------------------------------- the due-post job
// Rows stuck in `sending` for 45 minutes are given up as failed and uncertain (the engine stopped mid-send: the post may
// have gone); scheduled rows 30 minutes late or more are failed, retryable (the engine was away: a late post is not sent
// without a person's yes). Every brand's rows.
export function sweep(now = Date.now()) {
  const stuck = run(`UPDATE publications SET status = 'failed', uncertain = 1, updated_at = CURRENT_TIMESTAMP,
      error = 'The engine stopped while sending, so TikTok may have the post. Check the TikTok app before sending again.'
    WHERE /* every brand */ status = 'sending' AND COALESCE(claimed_at, created_at) < ?`, sqlTime(now - SENDING_STUCK_MS));
  const late = run(`UPDATE publications SET status = 'failed', uncertain = 0, updated_at = CURRENT_TIMESTAMP,
      error = 'Not sent: it was more than 30 minutes late (the engine was away). Retry it if it is still wanted.'
    WHERE /* every brand */ status = 'scheduled' AND scheduled_for < ?`, sqlTime(now - LATE_MS));
  return { stuck: Number(stuck.changes), late: Number(late.changes) };
}

// Sweeps, then sends every row that is due, each inside its own brand. One failing does not stop the next. The claim makes
// a second tick (or a second caller) skip what the first took. deps: { now, fetch, sleep }.
export async function sendDue(deps = {}) {
  const now = (deps.now || Date.now)();
  const swept = sweep(now);
  const due = all(`SELECT id, brand_id FROM publications /* every brand */ WHERE status = 'scheduled' AND scheduled_for <= ? ORDER BY scheduled_for, id`, sqlTime(now));
  let sent = 0;
  for (const d of due) {
    try {
      const r = await withBrand(d.brand_id, () => sendRow(d.id, deps));
      if (r.claimed && !r.error) sent++;
      else if (r.error) console.log('[publish]', `send #${d.id} failed:`, r.error.message);
    } catch (e) { console.log('[publish]', `send #${d.id} failed:`, e.message); }
  }
  writeNextDue();
  return { ...swept, due: due.length, sent };
}

// The next time a scheduled post is due, for the Worker (cloudflare/src/due.js): it wakes the container only when this has
// passed. A small file on the R2 mount (container/start.sh links it); only written when it changes.
export const nextDuePath = () => path.join(DATA_DIR, 'next-due.json');
let lastDue;
export function writeNextDue() {
  const t = one(`SELECT MIN(scheduled_for) t FROM publications /* every brand */ WHERE status = 'scheduled'`)?.t;
  const text = JSON.stringify({ next_due_at: t ? new Date(fromSql(t)).toISOString() : null });
  if (text === lastDue) return;
  try { fs.writeFileSync(nextDuePath(), text); lastDue = text; } catch (e) { console.log('[publish]', 'could not write the next due time:', e.message); }
}

// Whether the engine has something to do now or soon (a row sending, or a post due within 10 minutes): it must not sleep.
export const busyCount = () => one(`SELECT COUNT(*) n FROM publications /* every brand */ WHERE status = 'sending' OR (status = 'scheduled' AND scheduled_for <= ?)`, sqlTime(Date.now() + 10 * 60000)).n;

// TikTok's status → ours (Reel Mill publish.ts:243-248).
export function mapStatus(s) {
  if (s === 'SEND_TO_USER_INBOX') return 'in_inbox';
  if (s === 'PUBLISH_COMPLETE') return 'published';
  if (s === 'FAILED') return 'failed';
  return 'processing';
}

// Asks TikTok where a send is, and mirrors it on the production.
export async function refresh(publicationId) {
  const row = publicationById(publicationId);
  if (!row) throw new PublishError(404, 'This send does not exist.');
  if (!row.publish_id) throw new PublishError(409, 'TikTok never confirmed this send, so there is nothing to check.');
  const st = await tiktok.publishStatus(row.publish_id, row.tiktok_account_id);
  const ids = Array.isArray(st.publicaly_available_post_id) && st.publicaly_available_post_id.length // TikTok's spelling
    ? JSON.stringify(st.publicaly_available_post_id.map(String)) : row.tiktok_post_ids;
  setRow(row.id, { status: mapStatus(st.status), tiktok_status: st.status ?? null, fail_reason: st.fail_reason ?? null, tiktok_post_ids: ids });
  // A send TikTok failed frees the piece: its publish_id goes (the publications row keeps it as history), so liveFor
  // and the "in the drafts" checks no longer see a draft that does not exist, and the post can be sent again.
  const failed = mapStatus(st.status) === 'failed';
  run(`UPDATE productions SET publish_status = ?, publish_error = ?, publish_id = CASE WHEN ? THEN NULL ELSE publish_id END
       WHERE id = ? AND brand_id = ? AND publish_id = ?`, st.status ?? null, st.fail_reason ?? null, failed ? 1 : 0, row.production_id, B(), row.publish_id);
  return publicationById(row.id);
}

// A send whose outcome is unknown (failed and uncertain, or an old row still `sending`) blocks a new send to the same account
// until an approver has checked TikTok and gives up on it. The row stays as history; its uncertainty is cleared.
export function abandon(publicationId, { userId = null, role = null } = {}) {
  if (!canSend(role)) throw new PublishError(403, 'Only an owner or an editor can give up a send.');
  const row = publicationById(publicationId);
  if (!row) throw new PublishError(404, 'This send does not exist.');
  const open = (row.status === 'sending' && !row.publish_id) || (row.status === 'failed' && row.uncertain);
  if (!open) throw new PublishError(409, 'Only a send TikTok never confirmed can be given up.');
  run(`UPDATE publications SET status = 'failed', uncertain = 0, error = TRIM(COALESCE(error, '') || ' (given up by ' || ? || ')'), updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND brand_id = ?`, userName(userId), row.id, B());
  removeManifest(row.public_id);
  return publicationById(row.id);
}

// The 6-hour run (lib/scheduler.js pullAllMetrics): asks TikTok about this brand's open sends of the last 7 days, one at
// a time (one failure is logged and the rest go on, Reel Mill publish.ts:286-292), links the post when TikTok published
// it and the piece has none yet, and deletes the manifests no pull needs any more. deps: { refresh } for tests.
export async function refreshOpen({ now = Date.now() } = {}, deps = {}) {
  const done = { checked: 0, linked: 0, cleaned: 0 };
  if (postingMode() === 'off') return done;
  const check = deps.refresh || refresh;
  const since = new Date(now - 7 * 86400000).toISOString().replace('T', ' ').slice(0, 19);
  const open = all(`SELECT id FROM publications WHERE brand_id = ? AND status IN ('processing', 'in_inbox') AND publish_id IS NOT NULL
                    AND created_at >= ? ORDER BY id`, B(), since);
  for (const { id } of open) {
    let row;
    try { row = await check(id); done.checked++; } catch (e) { console.error(`[publish] status of send #${id} failed: ${e.message}`); continue; }
    const ids = json(row?.tiktok_post_ids, []);
    if (row?.status !== 'published' || !ids.length) continue;
    if (one('SELECT tiktok_video_id FROM productions WHERE id = ? AND brand_id = ?', row.production_id, B())?.tiktok_video_id) continue;
    try { await posted.link(row.production_id, ids[0], { accountId: null, userId: null }); done.linked++; }
    catch (e) { console.error(`[publish] linking the post of send #${id} failed: ${e.message}`); }
  }
  for (const r of all('SELECT public_id, status, media_expires_at FROM publications WHERE brand_id = ?', B())) {
    const stale = !['sending', 'processing'].includes(r.status) || (r.media_expires_at && Date.parse(r.media_expires_at) < now);
    if (stale && fs.existsSync(manifestPath(r.public_id))) { removeManifest(r.public_id); done.cleaned++; }
  }
  return done;
}
