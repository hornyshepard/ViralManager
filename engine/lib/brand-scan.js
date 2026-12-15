// Brand scan: what a brand's own website and social accounts already show about its marketing (paid ads, organic
// social, SEO and AI search, apps, founders, community, how its homepage changed over time). Decided 25 Nov 2026:
// the links a brand gives at the onboarding are analysed end to end. The collecting is REM (reverse-engineer-marketing,
// MIT), bundled in vendor/rem; where it comes from and how to rebuild it: vendor-src/rem/README.md.
// Piece 1 of 5 (the plan of 25 Nov 2026): the scan itself, kept per brand, with no page yet. Then: the links at the
// onboarding (piece 2), the summary written with lib/claude.js (3), the full view in Core (4), competitors in Lens (5).
//
// What a scan keeps is evidence, never conclusions: each item is an observation (seen at a web address or an API) or a
// derivation (counted from observations), and what could not be checked is an unknown with a link to check it by hand,
// never "they don't do it". Conclusions are the writer's job (piece 3), and the brand decides what is right.
//
// Two parts:
//   free  the website, its pixels (also inside Google Tag Manager), sitemaps, llms.txt, the Wayback history, the App
//         Store and Google Play, Apple Search Ads (EU), Hacker News, founder names from Wikidata and the site. A few seconds.
//   paid  Meta, Google and LinkedIn ad libraries, TikTok, Instagram, YouTube, X and LinkedIn numbers, founders' audience,
//         Reddit, Product Hunt: Scrape Creators' endpoints, about one call each, 25-50 a brand. Through treg (TREG_TOKEN,
//         25 Nov 2026: one token, priced per call, its dollars in the brand's spend as treg data, like the trend
//         searches) or straight to Scrape Creators (SCRAPECREATORS_API_KEY), and treg first when both are set: a path
//         treg does not list goes straight (vendor-src/rem/vetto-patch.diff). Only with paid: true, never more than
//         SCAN_MAX_CREDITS (50) calls in one scan, and only while the brand's spend cap allows (lib/spend.js guard).
//         Without it no paid call is tried, and those areas come back as unknowns with their manual links.
// One scan runs at a time per brand. A scan still running when the engine stops is marked stopped at the next start.
import fs from 'node:fs';
import path from 'node:path';
import { db, one, all, run, json, addColumn, tx } from './db.js';
import { DATA_DIR, ROOT, modes } from './config.js';
import { withBrand } from './brand-context.js';
import * as scanPrompt from './prompts/scan.js';
// spend.js imports this file for the table: the cycle is safe, neither calls the other while loading
import * as spend from './spend.js';
import * as ledger from './ledger.js';
import * as decisions from './decisions.js';
import * as scanView from './scan-view.js';
import { brandFile, keyOf } from './brand-files.js';

const VENDOR = path.join(ROOT, 'vendor', 'rem');
// REM reads these when its bundle loads: its analysis rules sit next to the bundle, and the responses it keeps for a
// day (so a second scan does not pay twice) go with the engine's data, not into a home folder.
process.env.REM_HARNESS_DIR ||= path.join(VENDOR, 'harness');
process.env.REM_CACHE_DIR ||= path.join(DATA_DIR, 'rem-cache');
let rem = null;
const load = async () => (rem ??= await import('../vendor/rem/rem.js'));

db.exec(`CREATE TABLE IF NOT EXISTS brand_scans (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), input TEXT NOT NULL, handles TEXT,
  paid INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'running', stages TEXT, bundle TEXT, credits INTEGER,
  error TEXT, started_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT)`);
db.exec('CREATE INDEX IF NOT EXISTS brand_scans_brand ON brand_scans (brand_id, id)');
// Piece 3: the scan said plainly (lib/prompts/scan.js), right after it is done. written: { verdict, lines: { key: words },
// unseen, model }; written_status: writing, done, error, or empty when nothing was written (no Claude key, nothing found).
addColumn('brand_scans', 'written', 'TEXT');
addColumn('brand_scans', 'written_status', 'TEXT');
// What the paid part cost in USD (treg reports it per call; straight to Scrape Creators it is credits only), and how it
// went: treg, direct, or both. Counted in the brand's spend as treg data (lib/spend.js).
addColumn('brand_scans', 'cost_usd', 'REAL');
addColumn('brand_scans', 'via', 'TEXT');
// The name the scan searched by (26 Nov 2026): the name the brand goes by, as the team gives it, when the site's title
// says something more common (a two-word title matched strangers' founders, X posts and Reddit threads, while the
// brand goes by its one-word handle). Empty: REM reads the name from the site.
addColumn('brand_scans', 'name', 'TEXT');
// How many yes and veto marks changed since the plain words were last written (Update writes them again).
addColumn('brand_scans', 'marks_changed', 'INTEGER');

// ---------------------------------------------------------------- the team's yes and veto (26 Nov 2026)
// After a scan the team says, finding by finding, what is about the brand (yes) and what is not (veto): a channel's
// reading, a post or an ad, a person named as a founder. A veto takes the finding out of the counts, the lists and,
// after Update, the plain words; the team's word beats the scan's. A channel's mark belongs to its scan (the next scan
// reads the channel again). A post, an ad or a person vetoed stays out of every scan of the brand: a stranger found by
// a common name stays a stranger. Every mark also goes to the learning ledger (decide keep, veto, undo).
db.exec(`CREATE TABLE IF NOT EXISTS brand_scan_marks (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), scan_id INTEGER NOT NULL REFERENCES brand_scans(id),
  kind TEXT NOT NULL, key TEXT NOT NULL, label TEXT, mark TEXT NOT NULL, user_id INTEGER REFERENCES users(id),
  at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec('CREATE INDEX IF NOT EXISTS brand_scan_marks_key ON brand_scan_marks (brand_id, kind, key)');
export const MARK_KINDS = ['channel', 'item', 'founder'];
export const MARKS = ['yes', 'veto'];
const personKey = n => String(n ?? '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
function markKey(kind, key) {
  const k = String(key ?? '').trim();
  if (kind === 'channel') return Object.hasOwn(CHANNEL_LABELS, k) ? k : '';
  if (kind === 'item') return /^https?:\/\/\S+$/i.test(k) && k.length <= 600 ? k : '';
  if (kind === 'founder') return personKey(k);
  return '';
}

export const STATUSES = ['running', 'done', 'error', 'stopped'];
// The parts of a scan, in the order REM runs them (website first: it finds the accounts and apps for the rest).
export const STAGES = [
  ['website', 'Website & pixels'], ['seo', 'SEO & AI search'], ['history', 'Positioning history'], ['apps', 'Apps & launches'],
  ['paid', 'Ad libraries'], ['social', 'Organic social'], ['founders', 'Founders'], ['community', 'Community'],
];
export const PAID_STAGES = ['paid', 'social', 'founders', 'community'];
// SCAN_MAX_CREDITS unset or empty: 50. A number outside 0-200 is held inside it.
export const maxCredits = () => { const v = String(process.env.SCAN_MAX_CREDITS ?? '').trim(); return Math.max(0, Math.min(200, v === '' ? 50 : Number(v) || 0)); };
const scKey = () => Boolean(process.env.SCRAPECREATORS_API_KEY || process.env.SCRAPE_CREATORS_API_KEY);
const tregKey = () => process.env.REM_PAID_VIA !== 'direct' && Boolean(process.env.TREG_TOKEN);
export const paidReady = () => scKey() || tregKey();
export const paidVia = () => (tregKey() ? 'treg' : scKey() ? 'direct' : null);
// What a paid scan is planned to cost before it runs, for the spend cap: its calls at a typical treg price. The real
// cost is what treg reports, kept on the scan.
export const CALL_USD = 0.002;
export const plannedUsd = () => (tregKey() ? maxCredits() * CALL_USD : 0);
// What the paid part costs, in the words the pages show next to its button.
export const paidNote = () => (tregKey() ? `up to ${maxCredits()} calls through treg, about $${plannedUsd().toFixed(2)}` : `up to ${maxCredits()} Scrape Creators credits`);
// How a finished scan's paid part reads: "with the paid part through treg, 35 calls, $0.04".
export function paidLine(s) {
  if (!s?.paid) return 'free scan';
  const calls = `${Number(s.credits) || 0} call${Number(s.credits) === 1 ? '' : 's'}`;
  const how = s.via === 'treg' ? ' through treg' : s.via === 'both' ? ' through treg and Scrape Creators' : '';
  return `with the paid part${how}, ${calls}${s.costUsd ? `, $${Number(s.costUsd).toFixed(2)}` : ''}`;
}

// ---------------------------------------------------------------- what a person gives
// A website, or an App Store / Google Play link. Only public web addresses: REM also refuses local and private ones.
const LINK = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#]\S*)?$/i;
export function link(v) {
  const s = String(v ?? '').trim();
  if (!s) throw Object.assign(new Error('Give the brand\'s website, or its App Store or Google Play link.'), { status: 400 });
  if (s.length > 300 || /\s/.test(s) || !LINK.test(s) || /^(?!https?:)\w+:/i.test(s)) throw Object.assign(new Error('The link does not look like a web address.'), { status: 400 });
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

// The brand's own accounts, when a person gives them: links (any order, one per line or in a list) or { platform:
// '@handle' }. They win over what REM finds on the website. Platforms are REM's (tiktok, instagram, youtube, x, linkedin,
// facebook, threads); a handle is kept the way REM writes it (YouTube keeps its @, LinkedIn is the company's slug).
export const PLATFORMS = ['tiktok', 'instagram', 'youtube', 'x', 'linkedin', 'facebook', 'threads'];
const HANDLE = { tiktok: /^[\w.]{2,30}$/, instagram: /^[\w.]{2,30}$/, youtube: /^(@[\w.-]{2,40}|(channel|c|user)\/[\w.-]{2,40})$/,
  x: /^\w{2,15}$/, linkedin: /^[\w.%-]{2,80}$/, facebook: /^[\w.]{2,60}$/, threads: /^[\w.]{2,30}$/ };
export async function handles(v) {
  if (!v) return {};
  const { extractSocials } = await load();
  const out = {};
  const links = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/) : null;
  if (links) Object.assign(out, extractSocials(links.map(String).filter(Boolean).map(l => (/^https?:\/\//i.test(l) ? l : `https://${l}`))));
  else for (const [platform, raw] of Object.entries(v)) {
    if (!PLATFORMS.includes(platform) || !raw) continue;
    const s = String(raw).trim();
    const found = /\.\w/.test(s) ? extractSocials([/^https?:\/\//i.test(s) ? s : `https://${s}`])[platform] : null;
    const h = found || (platform === 'youtube' ? (s.startsWith('@') || s.includes('/') ? s : `@${s}`) : s.replace(/^@/, ''));
    if (!HANDLE[platform].test(h)) throw Object.assign(new Error(`That does not look like a ${platform === 'x' ? 'X' : platform[0].toUpperCase() + platform.slice(1)} account.`), { status: 400 });
    out[platform] = h;
  }
  return Object.fromEntries(Object.entries(out).filter(([p]) => PLATFORMS.includes(p)));
}

// ---------------------------------------------------------------- running
// The collector, swapped in tests (setRunner) so no test reaches the web.
const realRunner = async (input, opts) => (await load()).reverseEngineer(input, opts);
let runner = realRunner;
export const setRunner = fn => { runner = fn || realRunner; };

const pending = new Map(); // scan id → its promise, so a test (or a later piece) can wait for it
export const settled = id => pending.get(String(id)) ?? Promise.resolve();

// What a failed scan leaves in brand_scans.error: short, and never a key.
// A name to search by: one line, at most 60 characters, nothing that is not a name.
export const searchName = v => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const failure = (status, msg) => Object.assign(new Error(msg), { status });
const short = e => String(e?.message || e || 'The scan failed.').replace(/[A-Za-z0-9_-]{32,}/g, '…').slice(0, 300);

// Writes some of a scan's own columns. Only this module's own column names, never a person's words.
const rowPatch = (id, brand) => fields => {
  const keys = Object.keys(fields);
  const set = keys.map(k => k + ' = ?').join(', ') + (fields.status ? ', finished_at = CURRENT_TIMESTAMP' : '');
  run(`UPDATE brand_scans SET ${set} WHERE id = ? AND brand_id = ?`, ...keys.map(k => fields[k]), id, brand);
};

// An onboarding preview (?preview=1) promises that nothing entered is kept, so its scan lives in memory only: an id
// "p<n>", the same row shape, gone after an hour or at a restart. It is always free.
const previews = new Map();
let previewSeq = 0;
const PREVIEW_MS = 60 * 60 * 1000;
const isPreviewId = id => /^p\d+$/.test(String(id));
const prune = () => { const old = Date.now() - PREVIEW_MS; for (const [k, r] of previews) if (r.t < old && r.status !== 'running') previews.delete(k); };

// Starts a scan of a brand and answers at once with its row; the work goes on in the background. A brand with a scan
// still running gets that one back. paid: true only after a yes (the rule for money); without a key it changes nothing.
export async function start(brandId, { link: input, handles: given, name: givenName = '', paid = false, userId = null, preview = false } = {}) {
  const brand = Number(brandId);
  if (!brand) throw new Error('No brand to scan.');
  // a brand known only by its accounts (phase 3, PR E: a café with an Instagram and no website) is scanned from them:
  // the ad libraries, the accounts, founders and community, and no website part
  const accounts = await handles(given);
  const url = !String(input ?? '').trim() && Object.keys(accounts).length ? '' : link(input);
  const name = searchName(givenName);
  const usePaid = Boolean(paid) && !preview && paidReady();
  if (usePaid) spend.guard('trend', plannedUsd(), brand);   // SpendCapError past the brand's cap or its treg data cap
  let id, patch;
  if (preview) {
    prune();
    const busy = [...previews.values()].find(r => r.brand_id === brand && r.started_by === userId && r.status === 'running');
    if (busy) return scan(busy.id, brand);
    id = `p${++previewSeq}`;
    const row = { id, brand_id: brand, input: url, handles: JSON.stringify(accounts), name: name || null, paid: 0, status: 'running', stages: '{}', bundle: null,
      credits: null, error: null, started_by: userId, created_at: new Date().toISOString(), finished_at: null, preview: 1, t: Date.now() };
    previews.set(id, row);
    patch = fields => Object.assign(row, fields, fields.status ? { finished_at: new Date().toISOString() } : {});
  } else {
    const busy = one(`SELECT id FROM brand_scans WHERE brand_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1`, brand);
    if (busy) return scan(busy.id, brand);
    id = Number(run(`INSERT INTO brand_scans (brand_id, input, handles, name, paid, status, stages, started_by) VALUES (?, ?, ?, ?, ?, 'running', '{}', ?)`,
      brand, url, JSON.stringify(accounts), name || null, usePaid ? 1 : 0, userId).lastInsertRowid);
    patch = rowPatch(id, brand);
  }
  const stages = {};
  const onStage = (stage, state, detail) => {
    stages[stage] = { state, ...(detail ? { detail: short(detail) } : {}), at: new Date().toISOString() };
    patch({ stages: JSON.stringify(stages) });
  };
  const work = withBrand(brand, async () => {
    let bundle;
    try { bundle = await runner(url, { handles: accounts, ...(name ? { brandName: name } : {}), maxCredits: usePaid ? maxCredits() : 0, onStage }); }
    catch (e) {
      // A paid scan that failed after it started may have been billed: what the runner says it spent, else its planned
      // most (the treg calls already made are not lost from the brand's month).
      const billed = usePaid ? (Number.isFinite(Number(e?.credits?.usd)) ? Number(e.credits.usd) : Number.isFinite(Number(e?.costUsd)) ? Number(e.costUsd) : plannedUsd()) : null;
      patch({ status: 'error', error: short(e), ...(billed ? { cost_usd: billed } : {}) });
      return;
    }
    // done, and in the same write "being written", so a page never shows the scan's own words and then swaps them
    const lines = found({ summary: summary(bundle), paid: usePaid }).lines;
    const writing = canWrite() && lines.length > 0;
    patch({ status: 'done', bundle: JSON.stringify(bundle), credits: bundle?.credits?.scrapecreators ?? null, cost_usd: bundle?.credits?.usd ?? null,
      via: bundle?.credits?.via ?? null, ...(writing ? { written_status: 'writing' } : {}) });
    // the pictures' addresses expire (Instagram's in days): keep a copy now. Never fails the scan.
    // Off the writer's path: they run beside the write-up, and the scan waits for both at the end, never the writer for them.
    const kept = preview ? null : keepBundleThumbs(id, brand, bundle).catch(e => console.warn('scan thumbnails not kept:', short(e)));
    if (writing) await writeUp(bundle, lines, patch);
    await kept;
  }).finally(() => pending.delete(String(id)));
  pending.set(String(id), work);
  return scan(id, brand);
}

// ---------------------------------------------------------------- the pictures (kept in the brand's files)
export const THUMBS_PER_PLATFORM = 12;
// Stores the newest 12 Instagram and 12 TikTok thumbnails of a bundle as small JPEGs under brands/<id>/thumbs/ and writes the key
// on each item (thumb_key). Changes the bundle in place; answers { kept, already, failed }. A failed picture is counted, never thrown.
async function pictures(scanId, brand, bundle) {
  const n = { kept: 0, already: 0, failed: 0 };
  for (const platform of ['instagram', 'tiktok']) {
    const posts = (bundle?.content || []).filter(c => c.platform === platform && c.kind !== 'ad' && (c.thumb || c.thumb_key))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, THUMBS_PER_PLATFORM);
    for (const [i, c] of posts.entries()) {
      if (c.thumb_key && scanView.storedPicture(c.thumb_key, brand)) { n.already++; continue; }
      const name = `scan${scanId}-${platform}-${i + 1}.jpg`;
      try {
        const got = c.thumb ? await scanView.fetchPicture(c.thumb) : { why: 'no address' };
        const small = got.raw ? await scanView.smallPicture(got.raw) : null;
        if (!small) { n.failed++; continue; }
        fs.writeFileSync(brandFile('thumbs', name, brand), small);
        c.thumb_key = keyOf('thumbs', name, brand);
        n.kept++;
      } catch { n.failed++; }
    }
  }
  return n;
}
async function keepBundleThumbs(id, brand, bundle) {
  const n = await pictures(id, brand, bundle);
  if (n.kept) rowPatch(id, brand)({ bundle: JSON.stringify(bundle) });
  return n;
}
// For a scan made before pictures were kept: stores them where the addresses still work. An address that has expired cannot be recovered.
export async function keepThumbs(scanId, brandId) {
  const brand = Number(brandId);
  const row = one(`SELECT id, status, bundle FROM brand_scans WHERE id = ? AND brand_id = ?`, Number(scanId), brand);
  if (!row || row.status !== 'done' || !row.bundle) throw failure(404, 'No such scan.');
  const bundle = json(row.bundle);
  const n = await keepBundleThumbs(row.id, brand, bundle);
  return { scan_id: row.id, ...n, note: n.failed ? `${n.failed} picture(s) could not be fetched; if their addresses have expired, they cannot be recovered.` : undefined };
}

// ---------------------------------------------------------------- said plainly (piece 3)
// One Claude call after the scan (lib/prompts/scan.js), with REM's evidence rules. No key: nothing is written and the
// lines keep the scan's own words. A failed call keeps them too, and says why in written.error.
let writer = null;   // swapped in tests (setWriter), like the runner
export const setWriter = fn => { writer = fn || null; };
const canWrite = () => Boolean(writer) || modes.claude === 'real';
let rules = null;
const guardrails = () => (rules ??= (() => { try { return fs.readFileSync(path.join(VENDOR, 'harness', 'guardrails.md'), 'utf8'); } catch { return ''; } })());
async function writeUp(bundle, lines, patch, team = null) {
  try {
    const w = await (writer || scanPrompt.writeScan)({ bundle, lines, guardrails: guardrails(), ...(team ? { team } : {}) });
    patch(w ? { written: JSON.stringify(w), written_status: 'done' } : { written_status: null });
  } catch (e) {
    patch({ written: JSON.stringify({ error: short(e) }), written_status: 'error' });
  }
}

// After a restart: a scan that was running has stopped, and words being written were not. Called once at start (server.js).
export function recover() {
  run(`UPDATE brand_scans /* every brand */ SET written_status = 'error', written = '{"error":"Stopped by a restart."}' WHERE written_status = 'writing'`);
  return run(`UPDATE brand_scans /* every brand */ SET status = 'stopped', error = 'Stopped by a restart.', finished_at = CURRENT_TIMESTAMP WHERE status = 'running'`).changes;
}

// ---------------------------------------------------------------- reading
// A scan as pages and later pieces read it: the row, its stages, and a short summary. The whole evidence bundle
// (bundle: true) is large (tens to hundreds of KB): only the Core page and the writer need it.
function shape(row, { bundle = false } = {}) {
  if (!row) return null;
  const marks = row.preview || isPreviewId(row.id) ? null : marksFor(row.brand_id, row.id);
  const { b, vetoed } = withMarks(json(row.bundle), marks);
  return {
    id: row.id, brandId: row.brand_id, input: row.input, handles: json(row.handles, {}), name: row.name || '', paid: Boolean(row.paid),
    status: row.status, stages: json(row.stages, {}), credits: row.credits, costUsd: row.cost_usd ?? null, via: row.via || null, error: row.error,
    written: json(row.written), writtenStatus: row.written_status || null, marks: marks || { channel: {}, item: {}, founder: {} },
    marksChanged: Number(row.marks_changed) || 0,
    vetoed: { channels: vetoed.channels, founders: vetoed.founders.map(f => f.name), content: vetoed.content.length },
    startedBy: row.started_by, createdAt: row.created_at, finishedAt: row.finished_at,
    summary: b ? summary(b) : null, ...(bundle ? { bundle: b, vetoedContent: vetoed.content, vetoedFounders: vetoed.founders } : {}),
  };
}
export function scan(id, brandId, opts) {
  if (isPreviewId(id)) { const r = previews.get(String(id)); return r && r.brand_id === Number(brandId) ? { ...shape(r, opts), preview: true } : null; }
  return shape(one('SELECT * FROM brand_scans WHERE id = ? AND brand_id = ?', Number(id), Number(brandId)), opts);
}
export const latest = (brandId, opts) => shape(one('SELECT * FROM brand_scans WHERE brand_id = ? ORDER BY id DESC LIMIT 1', Number(brandId)), opts);
export const list = (brandId, limit = 20) => all(`SELECT id, input, paid, status, credits, created_at, finished_at FROM brand_scans
  WHERE brand_id = ? ORDER BY id DESC LIMIT ?`, Number(brandId), Math.min(100, Number(limit) || 20));

// The marks a scan reads: its own channel marks, and the brand's marks on posts, ads and people. { kind: { key: mark } }
export function marksFor(brandId, scanId) {
  const out = { channel: {}, item: {}, founder: {} };
  for (const r of all(`SELECT kind, key, mark FROM brand_scan_marks WHERE brand_id = ? AND ((kind = 'channel' AND scan_id = ?) OR kind IN ('item', 'founder'))
    ORDER BY id`, Number(brandId), Number(scanId))) if (out[r.kind]) out[r.kind][r.key] = r.mark;
  return out;
}
// A bundle as the team left it: the posts, ads and people they vetoed out (with the posts of a vetoed person), the
// channels they vetoed flagged. vetoed: what was taken out, for the page and the writer.
export function withMarks(b, m) {
  const vetoed = { channels: [], founders: [], content: [] };
  if (!b || !m) return { b, vetoed };
  const people = b.identity?.founders || [];
  vetoed.founders = people.filter(f => m.founder[personKey(f.name)] === 'veto');
  const names = vetoed.founders.map(f => personKey(f.name)).filter(Boolean);
  const out = c => m.item[c.url] === 'veto' || (c.author && names.some(n => personKey(c.author).startsWith(n)));
  const content = b.content || [];
  vetoed.content = content.filter(out);
  vetoed.channels = Object.keys(m.channel).filter(k => m.channel[k] === 'veto');
  return { vetoed, b: { ...b, content: content.filter(c => !out(c)),
    ...(b.identity ? { identity: { ...b.identity, founders: people.filter(f => !names.includes(personKey(f.name))) } } : {}),
    scorecard: (b.scorecard || []).map(c => (m.channel[c.channel] === 'veto' ? { ...c, vetoed: true } : c)) } };
}
// One mark: yes, veto, or '' to take it back. Only on a finished scan of the brand (never a preview). Answers with the
// mark and how many changed since the words were written.
export function mark(scanId, brandId, { kind, key, mark: value = '', label = '', userId = null } = {}) {
  const brand = Number(brandId);
  const s = one(`SELECT id, status, marks_changed FROM brand_scans WHERE id = ? AND brand_id = ?`, Number(scanId), brand);
  if (!s || s.status !== 'done') throw failure(404, 'No such scan.');
  if (!MARK_KINDS.includes(kind)) throw failure(400, 'Mark a channel, a post or an ad, or a person.');
  const k = markKey(kind, key);
  if (!k) throw failure(400, 'That is not a finding of this scan.');
  const v = MARKS.includes(value) ? value : '';
  const own = kind === 'channel' ? ' AND scan_id = ?' : '';
  const where = [brand, kind, k, ...(own ? [s.id] : [])];
  const was = one(`SELECT id, mark FROM brand_scan_marks WHERE brand_id = ? AND kind = ? AND key = ?${own} ORDER BY id DESC LIMIT 1`, ...where);
  if ((was?.mark || '') === v) return { kind, key: k, mark: v, changed: Number(s.marks_changed) || 0 };
  const what = String(label || k).replace(/\s+/g, ' ').trim().slice(0, 200);
  let markId = null;
  tx(() => {
    run(`DELETE FROM brand_scan_marks WHERE brand_id = ? AND kind = ? AND key = ?${own}`, ...where);
    if (v) markId = Number(run('INSERT INTO brand_scan_marks (brand_id, scan_id, kind, key, label, mark, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)', brand, s.id, kind, k, what, v, userId).lastInsertRowid);
    run('UPDATE brand_scans SET marks_changed = COALESCE(marks_changed, 0) + 1 WHERE id = ? AND brand_id = ?', s.id, brand);
  });
  // the one decision log (lib/decisions.js): the mark before is taken back, the new one is a yes or a veto
  if (was?.mark) decisions.undo({ subjectType: `scan_${kind}`, subjectId: k }, { userId, brandId: brand });
  if (markId) decisions.record({ ...decisions.markRow({ id: markId, kind, key: k, label: what, mark: v, user_id: userId }), at: null, brandId: brand });
  const subject = { type: 'scan_finding', id: `${kind}:${k}`.slice(0, 300) };
  ledger.record({ userId }, v ? { kind: 'decide', action: v === 'yes' ? 'keep' : 'veto', subject, payload: { what, kind, scan: s.id } }
    : { kind: 'decide', action: 'undo', subject, payload: { undid: was?.mark || '', what, kind, scan: s.id } });
  return { kind, key: k, mark: v, changed: (Number(s.marks_changed) || 0) + 1 };
}
// What the team said, for the writer: the vetoed channels, people and posts (a few named), and the channels they confirmed.
function teamSaid(s) {
  const posts = s.vetoedContent || [];
  return {
    vetoed: { channels: s.vetoed.channels.map(k => CHANNEL_LABELS[k] || k), people: s.vetoed.founders, posts: posts.length,
      examples: posts.slice(0, 6).map(c => `${CONTENT_LABELS[c.platform] || c.platform}${c.author ? ` by ${c.author}` : ''}: ${String(c.title || c.text || c.url).slice(0, 100)}`) },
    kept: Object.keys(s.marks.channel).filter(k => s.marks.channel[k] === 'yes').map(k => CHANNEL_LABELS[k] || k),
  };
}
// Update: the plain words written again from what the team kept. Without a Claude key (or with nothing left to say)
// the words are cleared: the scan's own, already without the vetoed findings, show instead.
export function rewrite(scanId, brandId) {
  const brand = Number(brandId);
  const s = scan(scanId, brand, { bundle: true });
  if (!s || s.preview || s.status !== 'done' || !s.bundle) throw failure(404, 'No such scan.');
  if (s.writtenStatus === 'writing') return s;
  const lines = found({ ...s, writtenStatus: null }).lines;
  const patch = rowPatch(s.id, brand);
  const writing = canWrite() && lines.length > 0;
  patch({ marks_changed: 0, ...(writing ? { written_status: 'writing' } : { written: null, written_status: null }) });
  if (writing) {
    const work = withBrand(brand, () => writeUp(s.bundle, lines, patch, teamSaid(s))).finally(() => pending.delete(String(s.id)));
    pending.set(String(s.id), work);
  }
  return scan(s.id, brand);
}

// REM writes for a developer when a key is missing ("SCRAPECREATORS_API_KEY not set"); a person reads what it means.
export function plain(s) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (/^Account found but SCRAPE_?CREATORS_API_KEY not set/i.test(t)) return 'Account found; its numbers need the paid part of a scan.';
  return t.replace(/^SCRAPE_?CREATORS_API_KEY not set\s*(?:[—-]\s*(.+))?$/i, (m, rest) => (rest ? `Needs the paid part of a scan: ${rest}` : 'Needs the paid part of a scan.'))
    .replace(/SCRAPE_?CREATORS_API_KEY/g, 'the Scrape Creators key').replace(/ANTHROPIC_API_KEY/g, 'a Claude key');
}

// The few lines a page shows first: who it found, which channels look active and how strong, the accounts and the
// founders it found, and how much it could not see. Every channel row keeps its evidence ids, so a line can be checked.
export function summary(b) {
  const strength = s => Math.max(0, Math.min(3, Number(s) || 0));
  return {
    brand: b.brand || b.target?.domain || null,
    domain: b.target?.domain || null,
    logo: b.identity?.logo || null,
    generatedAt: b.generatedAt || null,
    channels: (b.scorecard || []).map(c => ({ channel: c.channel, status: c.status, strength: strength(c.strength), seen: plain(c.signal), evidence: c.evidence || [],
      ...(c.vetoed ? { vetoed: true } : {}) })),
    active: (b.scorecard || []).filter(c => c.status === 'active' && !c.vetoed).map(c => c.channel),
    accounts: Object.fromEntries(Object.entries(b.discovered?.socials || {}).filter(([p]) => PLATFORMS.includes(p))),
    founders: (b.identity?.founders || []).slice(0, 3).map(f => ({ name: f.name, role: f.role || null, confidence: f.confidence || null })),
    counts: { evidence: (b.evidence || []).length, unknowns: (b.unknowns || []).length, content: (b.content || []).length },
    credits: b.credits?.scrapecreators ?? null,
  };
}

// ---------------------------------------------------------------- what we found (piece 2, the onboarding)
// The channels in plain names. REM's own words for what it saw (its scorecard "signal") stay as they are until the
// writer (piece 3) says them plainly.
export const CHANNEL_LABELS = {
  paid_meta: 'Meta ads', paid_google: 'Google ads', paid_linkedin: 'LinkedIn ads', paid_reddit: 'Reddit ads', paid_tiktok: 'TikTok ads',
  paid_apple: 'Apple Search Ads', organic_tiktok: 'TikTok', organic_instagram: 'Instagram', organic_youtube: 'YouTube', organic_x: 'X',
  organic_linkedin: 'LinkedIn', seo: 'Search (SEO)', geo: 'AI search', founder_led: 'Founders posting', reddit_marketing: 'Reddit',
  community: 'Community', launches: 'Launches', app_store: 'App stores', lifecycle: 'Email and CRM', affiliate: 'Affiliates', sales_led: 'Sales team',
};
const PLATFORM_LABELS = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn', facebook: 'Facebook', threads: 'Threads' };
// how an account reads: @name; a LinkedIn page by its name; a YouTube channel known only by its id, just "channel"
const at = (p, h) => (p === 'linkedin' ? h : p === 'youtube' ? (h.startsWith('@') ? h : 'channel') : `@${h}`);
export const FOUND_MAX = 6;
// The lines "What we found" shows, each a thing a person can say is not right: the channels that look active or
// likely (strongest first), the accounts and the founders found. Each keeps its evidence ids. unseen: how many things
// could not be checked; paidChecked: whether the ad libraries and social numbers were looked at.
export function found(s) {
  const sum = s?.summary;
  if (!sum) return { lines: [], unseen: 0, paidChecked: Boolean(s?.paid) };
  const lines = sum.channels.filter(c => (c.status === 'active' || c.status === 'likely') && !c.vetoed)
    .sort((a, b) => b.strength - a.strength || (a.status === 'active' ? -1 : 1))
    .slice(0, FOUND_MAX)
    .map(c => ({ key: c.channel, label: CHANNEL_LABELS[c.channel] || c.channel, text: c.seen, strength: c.strength, likely: c.status === 'likely', evidence: c.evidence }));
  const accounts = Object.entries(sum.accounts);
  if (accounts.length) lines.push({ key: 'accounts', label: 'Your accounts', text: accounts.map(([p, h]) => `${PLATFORM_LABELS[p] || p} ${at(p, h)}`).join(' · '), accounts: sum.accounts });
  const people = sum.founders.filter(f => f.confidence !== 'low');
  if (people.length) lines.push({ key: 'founders', label: 'Founders', text: people.map(f => (f.role ? `${f.name} (${f.role})` : f.name)).join(' · ') });
  // said plainly (piece 3): Claude's words where it wrote them, the scan's own words kept as `seen`
  const w = s.writtenStatus === 'done' ? s.written : null;
  if (w?.lines) for (const l of lines) if (w.lines[l.key]) Object.assign(l, { seen: l.text, text: w.lines[l.key] });
  return { lines, unseen: sum.counts.unknowns, paidChecked: Boolean(s.paid), verdict: w?.verdict || '', unseenText: w?.unseen || '',
    writing: s.writtenStatus === 'writing' };
}

// ---------------------------------------------------------------- the Core view (piece 4)
// The scan before this one of the same brand, finished: what "What changed" compares with. null for the first.
export function previous(s) {
  if (!s || s.preview) return null;
  const r = one(`SELECT id FROM brand_scans WHERE brand_id = ? AND id < ? AND status = 'done' ORDER BY id DESC LIMIT 1`, s.brandId, s.id);
  return r ? scan(r.id, s.brandId, { bundle: true }) : null;
}
// What changed between two scans, with REM's own comparison (report/diff.ts): numbers that moved, channels that changed,
// the homepage's headline, and the posts and ads that are new or no longer seen. null when either has no bundle.
export async function compare(older, newer) {
  if (!older?.bundle || !newer?.bundle) return null;
  return (await load()).diffRuns(older.bundle, newer.bundle);
}
export const CONTENT_LABELS = {
  meta_ads: 'Meta ads', google_ads: 'Google ads', linkedin_ads: 'LinkedIn ads', apple_ads: 'Apple Search Ads', tiktok: 'TikTok',
  instagram: 'Instagram', youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit',
};
export const STATUS_LABELS = { active: 'Active', likely: 'Likely', dormant: 'Quiet', none: 'Not seen', unknown: 'Could not check' };
// The posts, videos, ads and threads a scan kept, for the library: live ads that ran longest first, then the most seen.
export function content(bundle, platform = '') {
  const all = (bundle?.content || []).filter(c => c && c.url && (!platform || c.platform === platform));
  const score = c => (c.kind === 'ad' && c.status === 'active' ? 1e9 : 0) + (c.metrics?.runningDays || 0) * 1e5 + (c.metrics?.views || c.metrics?.score || 0);
  return all.sort((a, b) => score(b) - score(a));
}
