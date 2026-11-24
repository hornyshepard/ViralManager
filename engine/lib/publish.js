// Send a finished carousel to TikTok's inbox (D141-D146): the rules (what the screen asks, what a post may hold), the
// `publications` table, the guards, the send itself, the status check and the give-up. Off unless POSTING_MODE=inbox (lib/secrets.js
// reads the same variable) and PUBLIC_MEDIA_BASE is set. Token values never go into rows or errors.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { brandDir, brandFileForRead } from './brand-files.js';
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { atLeast } from './brand-request.js';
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
export const INBOX_PER_24H = 5; // TikTok: at most 5 pending inbox shares per 24 h
export const MEDIA_TTL_MS = 2 * 3600 * 1000; // TikTok's pull times out 1 h after it starts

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

// An owner or an editor sends (PR4 roles); a platform admin counts above the owner, a viewer never sends.
export const canSend = role => atLeast(role, 'editor');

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
  if (slides.some(o => !fs.existsSync(brandFileForRead('uploads', path.basename(o.file), p.brand_id)))) return no('A slide file is missing. Draw the slides again.');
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

// ---------------------------------------------------------------- the send
const FILE_NAME = /^[\w.-]+\.jpe?g$/;
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
// Next to the brand's slides, where the media host looks: brands/<id>/uploads/pub/<public_id>.json.
export const manifestPath = (publicId, brandId = B()) => path.join(brandDir('uploads', brandId), 'pub', `${publicId}.json`);
const mediaBase = () => String(process.env.PUBLIC_MEDIA_BASE || '').trim().replace(/\/+$/, '');
const userName = id => (id ? one('SELECT name FROM users WHERE id = ?', id)?.name : null) || 'someone';
export const publicationById = id => one('SELECT * FROM publications WHERE id = ? AND brand_id = ?', Number(id), B()) || null;
const setRow = (id, fields) => {
  const keys = Object.keys(fields);
  const set = keys.map(k => k + ' = ?').join(', ');
  run(`UPDATE publications SET ${set}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
    ...keys.map(k => fields[k]), Number(id), B());
};
const needsCheckOf = p => Boolean(carousel.needsCheck?.(p)); // the carousel port's "Check before posting", when present

// The account a send goes to (picked, else the person's default), or null with the reason.
function pickAccount(accountId, userId) {
  try { return { account: accounts.chosen(accountId, userId), why: null }; } catch (e) { return { account: null, why: e.message }; }
}

// What the send screen shows. TikTok's creator_info is asked only when a send could go (guideline 1a/1b).
export async function screen(id, { userId = null, role = null, accountId = null } = {}) {
  const p = production.get(id);
  if (!p) throw new PublishError(404, 'This production does not exist.');
  const mode = postingMode();
  const missing = setupMissing();
  const { account, why: accountError } = pickAccount(accountId, userId);
  let creator = null, creatorError = null;
  if (mode === 'inbox' && !missing.length && account && tiktok.hasScope(account, 'video.publish')) {
    try { creator = await tiktok.creatorInfo(account); } catch (e) { creatorError = e.message; }
  }
  const recent = account ? recentSends(account.id) : 0;
  const publications = all(`SELECT pb.*, u.name AS sender FROM publications pb LEFT JOIN users u ON u.id = pb.created_by
    WHERE pb.brand_id = ? AND pb.production_id = ? ORDER BY pb.id DESC`, B(), p.id);
  return {
    p, mode, setupMissing: missing, account, accountError, creator, creatorError, sendable: sendable(p), canSend: canSend(role),
    needsCheck: needsCheckOf(p), live: liveFor(p.id), ai: carousel.anyAi(p),
    defaults: { title: String(p.title || '').slice(0, TITLE_MAX), description: String(captionOf(p) || '').slice(0, DESCRIPTION_MAX) },
    limits: { title: TITLE_MAX, description: DESCRIPTION_MAX, perDay: INBOX_PER_24H }, recent, publications,
  };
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

// One send, in this order (Reel Mill publish.ts:146-236): every check, the row (the unique index stops a second live
// send), then in real mode the manifest and a preflight through the public host, then one init call, never retried.
// A TikTokError (TikTok said no) fails the row, so the post can be sent again; any other error after the init call
// started leaves it 'sending' until an approver gives it up. deps: { fetch, now, sleep } for tests.
export async function sendCarousel(id, { userId = null, role = null, accountId = null, body = {} } = {}, deps = {}) {
  const f = deps.fetch || globalThis.fetch;
  const now = deps.now || Date.now;
  const sleep = deps.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const p = production.get(id);
  if (!p) throw new PublishError(404, 'This production does not exist.');
  const { account, why } = pickAccount(accountId, userId);
  guard({ p, role, accountId: account?.id ?? 0 });
  if (!account) throw new PublishError(409, why);
  try { secrets.requireKeyWhenPosting(); } catch (e) { throw new PublishError(503, e.message); }
  const real = account.mode !== 'demo';
  if (real && !tiktok.hasScope(account, 'video.upload')) throw new PublishError(409, 'The TikTok login has no video.upload permission: connect the account again.');
  let creator = null;
  if (tiktok.hasScope(account, 'video.publish')) {
    try { creator = await tiktok.creatorInfo(account); } catch (e) { throw new PublishError(409, `TikTok says this account cannot post now: ${e.message}`); }
  }
  const needsCheck = needsCheckOf(p);
  const { choices, problems } = checkChoices({ ...body, needs_check: needsCheck ? '1' : undefined }, creator);
  if (problems.length) throw new PublishError(400, problems.join('; '));
  const files = sendable(p).slides.map(o => path.basename(o.file));
  if (files.some(n => !FILE_NAME.test(n))) throw new PublishError(409, 'A slide is not a JPEG. Draw the slides again.');

  const ai = carousel.anyAi(p);
  const publicId = `pub_${crypto.randomBytes(8).toString('hex')}`;
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(now() + MEDIA_TTL_MS).toISOString();
  let pubId;
  try {
    pubId = Number(run(`INSERT INTO publications (brand_id, public_id, production_id, tiktok_account_id, mode, status, title, description,
        privacy_level, allow_comment, disclose, your_brand, branded_content, is_aigc, declaration, checked, creator_nickname, slide_count,
        media_token_sha256, media_expires_at, created_by)
      VALUES (?, ?, ?, ?, 'inbox', 'sending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), publicId, p.id, account.id, choices.title, choices.description, choices.privacy_level, choices.allow_comment ? 1 : 0,
    choices.disclose ? 1 : 0, choices.your_brand ? 1 : 0, choices.branded_content ? 1 : 0, ai ? 1 : 0, declaration(choices.branded_content),
    needsCheck ? 1 : 0, creator?.creator_nickname ?? accounts.label(account), files.length, sha256(token), expiresAt, userId).lastInsertRowid);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new PublishError(409, 'This post is already being sent.');
    throw e;
  }
  const clean = msg => String(msg ?? '').split(token).join('[token]');

  const imageUrls = files.map((_, n) => `${mediaBase()}/pub/${B()}/${publicId}/${token}/${n}.jpg`);
  if (real) {
    writeManifest(publicId, { v: 2, brand_id: B(), token_sha256: sha256(token), expires_at: expiresAt, files });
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
      const error = `The public media host did not serve the slides (HTTP ${status}). Nothing was sent to TikTok.`;
      setRow(pubId, { status: 'failed', error });
      removeManifest(publicId);
      throw new PublishError(502, error);
    }
  }

  let publishId;
  try {
    publishId = await tiktok.initPhotoPost(account, { title: choices.title, description: choices.description, imageUrls, isAigc: ai });
  } catch (e) {
    const refused = e instanceof tiktok.TikTokError;
    setRow(pubId, { status: refused ? 'failed' : 'sending', error: clean(e.message) });
    if (refused) removeManifest(publicId);
    throw refused ? new PublishError(502, clean(e.message)) : Object.assign(new Error(clean(e.message)), { unknown: true });
  }
  setRow(pubId, { status: 'processing', publish_id: publishId, error: null });
  accounts.recordSend('productions', p.id, { publishId, accountId: account.id, userId });
  if (ai) ailabel.record('productions', p.id, userId, body.ai_label === '1');
  ledger.record({ userId }, { kind: 'decide', action: 'send', subject: { type: 'production', id: p.id }, dedupeKey: `productions:${p.id}:send:${publishId}`,
    payload: { channel: 'tiktok_inbox', publish_id: publishId, account_id: account.id, media: 'photo', slides: files.length } });
  return publicationById(pubId);
}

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

// A send whose outcome is unknown blocks a resend until an approver has checked TikTok and gives up on it.
export function abandon(publicationId, { userId = null, role = null } = {}) {
  if (!canSend(role)) throw new PublishError(403, 'Only an owner or an editor can give up a send.');
  const row = publicationById(publicationId);
  if (!row) throw new PublishError(404, 'This send does not exist.');
  if (row.status !== 'sending' || row.publish_id) throw new PublishError(409, 'Only a send TikTok never confirmed can be given up.');
  run(`UPDATE publications SET status = 'failed', error = TRIM(COALESCE(error, '') || ' (given up by ' || ? || ')'), updated_at = CURRENT_TIMESTAMP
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
