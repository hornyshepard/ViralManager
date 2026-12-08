// The store page (Stage → Store page, 4 Nov 2026): every TikTok viewer who wants the app lands on its App Store page
// before a download, and nothing in Vetto looked at it. Two steps, the first free:
//   read()      → the public page as Apple serves it today: Apple's lookup API (title, description, ratings, version,
//                 screenshots counted) plus the page itself for what the API leaves out (the subtitle, a preview video).
//                 Free, no key. Kept in store_reads, one row per read.
//   audit(id)   → the aso skill (.agents/skills/aso) scores the read on its six parts and proposes texts within Apple's
//                 limits (lib/prompts/marketing.js). One Claude call, its cost shown before the click and kept after.
// Every proposed text is kept or vetoed by a person (store_choices; a veto goes to the taste log). Vetto never changes the
// App Store: a person does, in App Store Connect. iPhone only: the brand kit holds no Google Play page.
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { modes } from './config.js';
import * as skills from './marketing-skills.js';
import * as taste from './taste.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';
import { storeAudit, STORE_FIELDS } from './prompts/marketing.js';

// The brand's App Store page, from its kit (store group): null when the kit turns analytics off or has no app id.
// lang: the page's language, e.g. 'en-GB'; the lookup API takes it as en_gb.
export function storeOf(ctx = brandCtx()) {
  const s = ctx.store || {};
  if (!ctx.capabilities?.analytics || !s.app_id) return null;
  return { appId: s.app_id, country: (s.country || 'us').toLowerCase(), lang: s.lang || 'en-US' };
}
// The rough cost of one audit: the skill and two references in (about 15,000 tokens), the scores and texts out.
export const AUDIT_USD = 0.15;
// An audit still "running" after this is shown as stopped (a restart, a lost answer).
export const STALE_MIN = 10;

db.exec(`CREATE TABLE IF NOT EXISTS store_reads (
  id INTEGER PRIMARY KEY, app_id TEXT NOT NULL, country TEXT NOT NULL, data TEXT NOT NULL, read_by INTEGER, read_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS store_audits (
  id INTEGER PRIMARY KEY, read_id INTEGER NOT NULL REFERENCES store_reads(id), status TEXT NOT NULL DEFAULT 'pending', result TEXT,
  cost_usd REAL NOT NULL DEFAULT 0, mode TEXT, error TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, done_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS store_choices (
  audit_id INTEGER NOT NULL REFERENCES store_audits(id), field TEXT NOT NULL, verdict TEXT NOT NULL, chosen_by INTEGER,
  chosen_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (audit_id, field))`);

// lang: the categories and the price in the kit's language, whatever the store
export function lookupUrl(ctx = brandCtx()) {
  const { appId, country, lang } = storeOf(ctx);
  return `https://itunes.apple.com/lookup?id=${encodeURIComponent(appId)}&country=${encodeURIComponent(country)}&lang=${encodeURIComponent(lang.replace('-', '_').toLowerCase())}`;
}
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
export function pageUrl(ctx = brandCtx()) {
  const { appId, country, lang } = storeOf(ctx);
  return `https://apps.apple.com/${encodeURIComponent(country)}/app/id${encodeURIComponent(appId)}?l=${encodeURIComponent(lang)}`;
}
const decode = s => String(s).replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// What the page adds to the API: the subtitle and whether a preview video plays. Missing → null, never a guess.
export function fromPage(html) {
  const h = String(html || '');
  const sub = h.match(/<p class="subtitle[^"]*">([^<]*)<\/p>/);
  return { subtitle: sub ? decode(sub[1]).trim() : null, previewVideo: h ? /"\$kind":"Video"/.test(h) : null };
}

// The listing as the audit reads it, from Apple's lookup answer and the page.
export function listingOf(r, page = {}) {
  const days = r.currentVersionReleaseDate ? Math.round((Date.now() - Date.parse(r.currentVersionReleaseDate)) / 86400000) : null;
  return {
    title: r.trackName || '', subtitle: page.subtitle ?? null, developer: r.sellerName || '', category: r.primaryGenreName || '', genres: r.genres || [],
    description: r.description || '', whats_new: r.releaseNotes || '', version: r.version || '', updated: r.currentVersionReleaseDate || null, days_since_update: days,
    released: r.releaseDate || null, rating: r.averageUserRating ?? null, ratings: r.userRatingCount ?? 0, price: r.formattedPrice || (r.price === 0 ? 'Free' : null),
    languages: r.languageCodesISO2A || [], age_rating: r.contentAdvisoryRating || '', min_ios: r.minimumOsVersion || '', size_mb: r.fileSizeBytes ? Math.round(Number(r.fileSizeBytes) / 1e5) / 10 : null,
    screenshots: (r.screenshotUrls || []).length, ipad_screenshots: (r.ipadScreenshotUrls || []).length, preview_video: page.previewVideo ?? null,
    // supportedDevices lists iPads for any iPhone app; iPad screenshots mean a page made for the iPad
    devices: (r.ipadScreenshotUrls || []).length ? 'iPhone and iPad' : 'iPhone',
    url: r.trackViewUrl || pageUrl(), promo: null, // the promotional text is not in Apple's public answers
  };
}

// Reads the page now and keeps it. Throws with a sentence a person can act on.
export async function read(userId = null, { fetchFn = fetch } = {}) {
  const at = storeOf();
  if (!at) throw new Error('This brand has no App Store page in its kit.');
  let r;
  try {
    const res = await fetchFn(lookupUrl(), { signal: AbortSignal.timeout(15000) });
    r = (await res.json()).results?.[0];
  } catch (e) { throw new Error(`Apple did not answer (${e.message}). Try again in a minute.`); }
  if (!r) throw new Error(`Apple has no app ${at.appId} in the ${at.country.toUpperCase()} store.`);
  // The page, twice at most: the API alone leaves the subtitle and the video unknown.
  let page = {};
  for (let i = 0; i < 2 && !page.subtitle; i++) {
    try {
      const res = await fetchFn(pageUrl(), { headers: { 'user-agent': BROWSER, 'accept-language': `${at.lang},${at.lang.split('-')[0]};q=0.9` }, signal: AbortSignal.timeout(20000) });
      page = fromPage(await res.text());
    } catch (e) { console.log('[store] the App Store page did not load:', e.message); }
  }
  return Number(run('INSERT INTO store_reads (brand_id, app_id, country, data, read_by) VALUES (?, ?, ?, ?, ?)', B(), at.appId, at.country, JSON.stringify(listingOf(r, page)), userId).lastInsertRowid);
}

export const lastRead = () => { const r = one('SELECT * FROM store_reads WHERE brand_id = ? ORDER BY id DESC LIMIT 1', B()); return r ? { ...r, data: json(r.data, {}) } : null; };
export const getRead = id => { const r = one('SELECT * FROM store_reads WHERE id = ? AND brand_id = ?', Number(id), B()); return r ? { ...r, data: json(r.data, {}) } : null; };

const stale = a => a.status === 'pending' && Date.now() - Date.parse(`${String(a.created_at).replace(' ', 'T')}Z`) > STALE_MIN * 60000;
const shape = a => (a ? { ...a, result: json(a.result, null), status: stale(a) ? 'error' : a.status, error: stale(a) ? 'The audit stopped before an answer came. Start it again.' : a.error,
  choices: Object.fromEntries(all('SELECT field, verdict FROM store_choices WHERE audit_id = ? AND brand_id = ?', a.id, B()).map(c => [c.field, c.verdict])) } : null);
export const lastAudit = () => shape(one('SELECT * FROM store_audits WHERE brand_id = ? ORDER BY id DESC LIMIT 1', B()));
export const getAudit = id => shape(one('SELECT * FROM store_audits WHERE id = ? AND brand_id = ?', Number(id), B()));
export const history = (limit = 8) => all(`SELECT a.id, a.status, a.result, a.cost_usd, a.created_at, r.read_at FROM store_audits a JOIN store_reads r ON r.id = a.read_id AND r.brand_id = a.brand_id
  WHERE a.brand_id = ? ORDER BY a.id DESC LIMIT ?`, B(), limit).map(a => ({ ...a, result: json(a.result, null) }));

// Starts an audit of a read: the row waits (pending) while the job runs. Returns its id.
export function start(readId, userId = null) {
  if (!getRead(readId)) throw new Error('Read the store page first.');
  if (!skills.has('aso')) throw new Error('The aso skill is not in this copy of the app.');
  const busy = one("SELECT id, created_at, status FROM store_audits WHERE brand_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1", B());
  if (busy && !stale(busy)) throw new Error('An audit is already running. Its answer comes in a minute or two.');
  return Number(run('INSERT INTO store_audits (brand_id, read_id, created_by) VALUES (?, ?, ?)', B(), Number(readId), userId).lastInsertRowid);
}

const lastGeneration = () => one('SELECT COALESCE(MAX(id), 0) AS m FROM generations WHERE brand_id = ?', B()).m;
const costSince = from => one("SELECT COALESCE(SUM(cost_usd), 0) AS s FROM generations WHERE brand_id = ? AND id > ? AND task = 'store_audit'", B(), from).s;

// The background job.
export async function audit(auditId) {
  const a = one('SELECT * FROM store_audits WHERE id = ? AND brand_id = ?', Number(auditId), B());
  if (!a || a.status !== 'pending') return;
  const from = lastGeneration();
  try {
    const listing = getRead(a.read_id).data;
    const result = await storeAudit({ listing, skill: skills.text('aso'), context: skills.context(), refId: a.id });
    run("UPDATE store_audits SET status = 'done', result = ?, cost_usd = ?, mode = ?, done_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?",
      JSON.stringify(result), costSince(from), modes.claude, a.id, B());
  } catch (e) {
    run("UPDATE store_audits SET status = 'error', error = ?, cost_usd = ?, done_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?", String(e.message).slice(0, 400), costSince(from), a.id, B());
  }
}

// Keep or veto one proposed text. A veto is recorded in the taste log; choosing again undoes the earlier choice.
export function choose(auditId, field, verdict, userId = null) {
  const a = getAudit(auditId);
  const t = a?.result?.texts?.find(x => x.field === field);
  if (!t || !['keep', 'veto'].includes(verdict)) return false;
  const was = a.choices[field];
  const ref = a.id * 100 + Object.keys(STORE_FIELDS).indexOf(field);
  // A keep is numbered, so its undo can name it; a veto's undo is the taste log's.
  const subject = { type: 'store_cell', id: ref }, kept = ledger.countSafe({ kind: 'decide', action: 'keep', subjectType: subject.type, subjectId: ref });
  const undoKeep = () => {
    const e = ledger.record({ userId }, { kind: 'decide', action: 'undo', subject, parent: `store_choices:${ref}:keep:${kept}`, dedupeKey: `store_choices:${ref}:undo:${kept}`, payload: { undid: 'keep' } });
    decisions.undo({ subjectType: subject.type, subjectId: ref, verdict: 'yes' }, { userId, origin: e ? `learning_events:${e}` : null });
  };
  if (was === verdict) {
    run('DELETE FROM store_choices WHERE audit_id = ? AND field = ? AND brand_id = ?', a.id, field, B());
    if (was === 'veto') taste.withdraw('store_text', ref);
    else undoKeep();
    return true;
  }
  run(`INSERT INTO store_choices (brand_id, audit_id, field, verdict, chosen_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(audit_id, field) DO UPDATE SET verdict = excluded.verdict, chosen_by = excluded.chosen_by, chosen_at = CURRENT_TIMESTAMP`, B(), a.id, field, verdict, userId);
  if (was === 'keep') undoKeep();
  if (verdict === 'veto') taste.record({ kind: 'store_text', refId: ref, verdict: 'no', userId, what: `${STORE_FIELDS[field]}: ${t.next}` });
  else {
    if (was === 'veto') taste.withdraw('store_text', ref);
    const e = ledger.record({ userId }, { kind: 'decide', action: 'keep', subject, dedupeKey: `store_choices:${ref}:keep:${kept + 1}`, payload: { what: `${STORE_FIELDS[field]}: ${t.next}`, verdict_label: 'keep', taste_kind: 'store_text' } });
    // a keep is a yes: the one decision log (lib/decisions.js)
    decisions.record({ about: 'proposal', kind: 'store_text', subject, what: `${STORE_FIELDS[field]}: ${t.next}`, verdict: 'yes', userId, origin: e ? `learning_events:${e}` : null });
  }
  return true;
}
