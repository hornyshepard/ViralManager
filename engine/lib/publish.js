// Send a finished carousel to TikTok's inbox (D141-D146). Nothing here sends: it holds the rules (what the screen
// asks, what a post may hold), the `publications` table and the guards. Off unless POSTING_MODE=inbox (lib/secrets.js
// reads the same variable) and PUBLIC_MEDIA_BASE is set. Token values never go into rows or errors.
import fs from 'node:fs';
import path from 'node:path';
import { UPLOAD_DIR } from './config.js';
import { db, one, json } from './db.js';
import { B } from './brand-context.js';
import * as secrets from './secrets.js';
import { SLIDES_MAX } from './carousel.js';
import './tiktok-accounts.js'; // adds productions/variants.tiktok_account_id and publish_at
import './ailabel.js'; // adds productions.publish_id

export const TITLE_MAX = 90; // TikTok photo title limit, UTF-16 units
export const DESCRIPTION_MAX = 4000;
export const INBOX_PER_24H = 5; // TikTok: at most 5 pending inbox shares per 24 h
export const MEDIA_TTL_MS = 2 * 3600 * 1000; // TikTok's pull times out 1 h after it starts
export const SENDERS = ['owner', 'editor'];

db.exec(`
CREATE TABLE IF NOT EXISTS publications (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), public_id TEXT NOT NULL UNIQUE,
  production_id INTEGER NOT NULL, tiktok_account_id INTEGER NOT NULL, mode TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending','processing','in_inbox','published','failed')),
  title TEXT NOT NULL, description TEXT NOT NULL, privacy_level TEXT, allow_comment INTEGER NOT NULL DEFAULT 0,
  disclose INTEGER NOT NULL DEFAULT 0, your_brand INTEGER NOT NULL DEFAULT 0, branded_content INTEGER NOT NULL DEFAULT 0,
  is_aigc INTEGER NOT NULL, declaration TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, creator_nickname TEXT,
  slide_count INTEGER NOT NULL, publish_id TEXT, tiktok_status TEXT, fail_reason TEXT, tiktok_post_ids TEXT,
  media_token_sha256 TEXT, media_expires_at TEXT, error TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS publications_account ON publications (brand_id, tiktok_account_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS publications_one_live ON publications (brand_id, production_id) WHERE status != 'failed';
`);

export class PublishError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const postingMode = () => (secrets.postingOn() ? 'inbox' : 'off');

// What is still missing before a send can work, by name. Never a value.
export function setupMissing() {
  const missing = ['POSTING_MODE', 'PUBLIC_MEDIA_BASE', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET']
    .filter(n => (n === 'POSTING_MODE' ? !secrets.postingOn() : !String(process.env[n] ?? '').trim()));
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

// The publish screen's rules. body is a form (booleans arrive as '1'); creator is TikTok's answer, or null.
export function checkChoices(body, creator) {
  const b = body ?? {};
  const on = v => v === '1' || v === true;
  const p = [];
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  if (title.length > TITLE_MAX) p.push(`Title is ${title.length} characters; TikTok allows ${TITLE_MAX}`);
  if (description.length > DESCRIPTION_MAX) p.push(`Caption is ${description.length} characters; TikTok allows ${DESCRIPTION_MAX}`);
  const privacy = typeof b.privacy_level === 'string' && b.privacy_level ? b.privacy_level : null;
  if (privacy && creator && !creator.privacy_level_options.includes(privacy)) p.push(`This account cannot post as ${privacy}`);
  const allow = on(b.allow_comment);
  if (allow && creator?.comment_disabled) p.push('Comments are turned off for this TikTok account');
  const disclose = on(b.disclose);
  const yourBrand = disclose && on(b.your_brand);
  const branded = disclose && on(b.branded_content);
  if (disclose && !yourBrand && !branded) p.push('You need to indicate if your content promotes yourself, a third party, or both.');
  if (branded && privacy === 'SELF_ONLY') p.push('Branded content visibility cannot be set to private.');
  if (!on(b.consent)) p.push('Confirm the declaration to send');
  if (b.needs_check && !on(b.checked)) p.push('Tick that you checked the slides');
  return { choices: { title, description, privacy_level: privacy, allow_comment: allow, disclose, your_brand: yourBrand, branded_content: branded }, problems: p };
}

export const canSend = role => SENDERS.includes(role);

// The live publication of a post: a non-failed row, or a pseudo-row when the post was sent as a draft before this table.
export function liveFor(productionId) {
  const row = one(`SELECT * FROM publications WHERE brand_id = ? AND production_id = ? AND status != 'failed' ORDER BY id DESC LIMIT 1`, B(), Number(productionId));
  if (row) return row;
  const p = one('SELECT publish_id FROM productions WHERE id = ? AND brand_id = ?', Number(productionId), B());
  return p?.publish_id ? { status: 'draft sent' } : null;
}

// Every inbox send of the account in the last 24 hours, video and photo: productions, variants, and sends still going.
export function recentSends(accountId) {
  const n = (sql, ...a) => one(sql, ...a).n;
  const id = Number(accountId);
  return n(`SELECT COUNT(*) n FROM productions WHERE brand_id = ? AND tiktok_account_id = ? AND publish_at >= datetime('now', '-1 day')`, B(), id)
    + n(`SELECT COUNT(*) n FROM variants v WHERE v.brand_id = ? AND v.tiktok_account_id = ? AND v.publish_at >= datetime('now', '-1 day')`, B(), id)
    + n(`SELECT COUNT(*) n FROM publications WHERE brand_id = ? AND tiktok_account_id = ? AND status = 'sending' AND created_at >= datetime('now', '-1 day')`, B(), id);
}

// Whether a post can go: a finished carousel with 1 to 35 slides, every file there.
export function sendable(p) {
  const no = why => ({ ok: false, why, slides: [] });
  if (!p || p.kind !== 'carousel') return no('Only a carousel can be sent.');
  if (p.status !== 'done') return no('Draw the slides first: the carousel is not finished.');
  const slides = json(p.outputs, []).filter(o => o.slide);
  if (!slides.length) return no('The carousel has no slides.');
  if (slides.length > SLIDES_MAX) return no(`TikTok takes up to ${SLIDES_MAX} slides; this has ${slides.length}.`);
  if (slides.some(o => !fs.existsSync(path.join(UPLOAD_DIR, path.basename(o.file))))) return no('A slide file is missing. Draw the slides again.');
  return { ok: true, why: null, slides };
}

// Throws PublishError, in this order: 503 off or not set up, 403 role, 409 not sendable or already live, 429 cap.
export function guard({ p, role, accountId }) {
  if (postingMode() === 'off') throw new PublishError(503, 'Posting is off: POSTING_MODE is not inbox.');
  const missing = setupMissing();
  if (missing.length) throw new PublishError(503, `Posting is not set up: ${missing.join(', ')}.`);
  if (!canSend(role)) throw new PublishError(403, 'Only an owner or an editor can send a post to TikTok.');
  const s = sendable(p);
  if (!s.ok) throw new PublishError(409, s.why);
  if (liveFor(p.id)) throw new PublishError(409, 'This post was already sent.');
  if (recentSends(accountId) >= INBOX_PER_24H) throw new PublishError(429, `TikTok allows ${INBOX_PER_24H} inbox sends per account in 24 hours. Try again later.`);
}
