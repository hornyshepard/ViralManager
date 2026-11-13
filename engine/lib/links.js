// Tracked links (the measuring loop, 3 Nov 2026: "măsurarea întâi"). Each link in a bio or an ad is one short address,
// <PUBLIC_BASE_URL>/go/<code>: Vetto counts the click and sends the person on to the brand's own link with the code as
// its campaign token. For FeedMe that is Gowtham's format (28 Oct 2026): feedmeplzthanks.com/link?pt=128879087&ct=<code>,
// so App Store Connect counts the downloads of each code, and the same code names the link here.
//   - tracked_links: one row per code (tt_fmpt2_bio, tt_fmpt2_p3v1…), with its account and kind (bio, ad, other);
//   - link_clicks: one row per click a person made (bots and link previews are not counted, no IP is kept);
//   - ct_downloads: what App Store Connect says per code for a period (typed, or read from its Campaigns CSV).
// A code is the whole ct value: lower case letters, digits and "_", at most 30 characters (Gowtham's limit).
import { db, one, all, run, today, tx } from './db.js';
import { B } from './brand-context.js';
import { parseCount } from './platforms.js';
import './social-accounts.js';

db.exec(`CREATE TABLE IF NOT EXISTS tracked_links (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), code TEXT NOT NULL UNIQUE, label TEXT,
  account_id INTEGER, kind TEXT NOT NULL DEFAULT 'other', target TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  archived_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS link_clicks (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), link_id INTEGER NOT NULL,
  day TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP, device TEXT)`);
db.exec('CREATE INDEX IF NOT EXISTS link_clicks_link_day ON link_clicks (link_id, day)');
db.exec(`CREATE TABLE IF NOT EXISTS ct_downloads (
  brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), code TEXT NOT NULL, from_day TEXT NOT NULL, until_day TEXT NOT NULL,
  impressions INTEGER, page_views INTEGER, downloads INTEGER NOT NULL, source TEXT, entered_by INTEGER,
  entered_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (brand_id, code, from_day, until_day))`);

export const KINDS = { bio: 'Link in bio', ad: 'Ad', other: 'Other' };
// Where a click goes when the link names no address of its own: the brand's link with {code} as the ct.
export const TARGETS = { 1: 'https://feedmeplzthanks.com/link?pt=128879087&ct={code}' };
const CODE = /^[a-z0-9_]{1,30}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const cleanCode = s => String(s ?? '').trim().toLowerCase();
export function checkCode(code) {
  if (!CODE.test(code)) throw new Error('The code has only lower-case letters, digits and "_", at most 30 characters (e.g. tt_fmpt2_bio).');
  return code;
}
// The address a click is sent on to. A link's own target must be https; {code} in it becomes the code.
export function targetOf(link) {
  const t = link.target || TARGETS[link.brand_id || 1] || null;
  return t ? t.replaceAll('{code}', encodeURIComponent(link.code)) : null;
}

export const get = id => one('SELECT * FROM tracked_links WHERE id = ? AND brand_id = ?', Number(id), B()) || null;
export const byCode = code => one('SELECT * FROM tracked_links WHERE code = ? AND brand_id = ? AND archived_at IS NULL', cleanCode(code), B()) || null;

export function add({ code, label, account_id, kind, target } = {}, userId = null) {
  const c = checkCode(cleanCode(code));
  // the code is the public address /go/<code>, unique across brands: taken in any brand is taken
  if (one('SELECT 1 FROM tracked_links WHERE code = ? /* every brand */', c)) throw new Error(`${c} is already a link. Pick another code.`);
  const t = String(target ?? '').trim();
  if (t && !/^https:\/\/[^\s]+$/.test(t)) throw new Error('The address it sends to starts with https:// and has no spaces.');
  const acc = Number(account_id) || null;
  if (acc && !one('SELECT 1 FROM social_accounts WHERE id = ? AND brand_id = ?', acc, B())) throw new Error('That account is not in Vetto.');
  const k = KINDS[kind] ? kind : 'other';
  const id = Number(run(`INSERT INTO tracked_links (brand_id, code, label, account_id, kind, target, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    B(), c, String(label ?? '').trim().slice(0, 80) || null, acc, k, t || null, userId).lastInsertRowid);
  return get(id);
}

// Archived links stop sending people on (the address answers "not found"); their clicks stay.
export const archive = id => run('UPDATE tracked_links SET archived_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND archived_at IS NULL', Number(id), B()).changes > 0;

// The bio link of every account that has none yet: tt_<account's ct>_bio (the account's ct is set on Accounts, e.g.
// fmpt2), else tt_<handle>_bio cut to fit. Returns the links made.
export function makeBioLinks(userId = null) {
  const made = [];
  const accounts = all(`SELECT * FROM social_accounts WHERE brand_id = ? AND archived_at IS NULL AND platform = 'tiktok' ORDER BY position IS NULL, position, id`, B());
  for (const a of accounts) {
    if (one(`SELECT 1 FROM tracked_links WHERE account_id = ? AND brand_id = ? AND kind = 'bio' AND archived_at IS NULL`, a.id, B())) continue;
    const base = cleanCode(a.ct || a.handle || a.name).replace(/[^a-z0-9_]/g, '').slice(0, 30 - 'tt__bio'.length);
    if (!base) continue;
    const code = `tt_${base}_bio`;
    if (one('SELECT 1 FROM tracked_links WHERE code = ? /* every brand */', code)) continue; // a public address: taken in any brand
    made.push(add({ code, label: `${a.name}, link in bio`, account_id: a.id, kind: 'bio' }, userId));
  }
  return made;
}

// ---------------------------------------------------------------- clicks
// Link previews, crawlers and scripts are not people. The in-app browsers of TikTok and Instagram are.
const BOT = /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|bytespider|headless|curl\/|wget|python-requests|httpclient|monitor/i;
export const isBot = ua => !ua || BOT.test(String(ua));
export const deviceOf = ua => (/iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Android/i.test(ua) ? 'android' : 'other');

// One person tapping again and again counts a few times, not hundreds: per address and link, at most 5 an hour.
// The address is only kept in memory for that hour, never written.
const recent = new Map();
const PER_HOUR = 5;
function fresh(key, now) {
  const hour = 3600 * 1000, b = recent.get(key);
  if (!b || b.reset <= now) { recent.set(key, { n: 1, reset: now + hour }); if (recent.size > 5000) for (const [k, v] of recent) if (v.reset <= now) recent.delete(k); return true; }
  return ++b.n <= PER_HOUR;
}

// Records a click when it is a person's; returns whether it was counted.
export function click(link, { ua = '', ip = '', now = new Date() } = {}) {
  if (isBot(ua) || !fresh(`${ip}|${link.id}`, now.getTime())) return false;
  run('INSERT INTO link_clicks (brand_id, link_id, day, device) VALUES (?, ?, ?, ?)', link.brand_id || 1, link.id, today(now), deviceOf(ua));
  return true;
}

const daysAgo = (n, now) => { const d = new Date(now); d.setDate(d.getDate() - n); return today(d); };
// Clicks per link: in the last 7 days, the 7 days before and in all; with each link's ASC downloads (latest period).
export function list({ now = new Date(), archived = false } = {}) {
  const from = daysAgo(6, now), prev = daysAgo(13, now);
  return all(`SELECT l.*, s.name AS account_name,
      (SELECT COUNT(*) FROM link_clicks c WHERE c.link_id = l.id AND c.brand_id = l.brand_id AND c.day >= ?) AS clicks7,
      (SELECT COUNT(*) FROM link_clicks c WHERE c.link_id = l.id AND c.brand_id = l.brand_id AND c.day >= ? AND c.day < ?) AS clicksPrev,
      (SELECT COUNT(*) FROM link_clicks c WHERE c.link_id = l.id AND c.brand_id = l.brand_id) AS clicks,
      (SELECT MAX(day) FROM link_clicks c WHERE c.link_id = l.id AND c.brand_id = l.brand_id) AS lastClick
    FROM tracked_links l LEFT JOIN social_accounts s ON s.id = l.account_id AND s.brand_id = l.brand_id
    WHERE l.brand_id = ? AND ${archived ? 'l.archived_at IS NOT NULL' : 'l.archived_at IS NULL'}
    ORDER BY l.kind = 'bio' DESC, s.position IS NULL, s.position, l.code`, from, prev, from, B())
    .map(l => ({ ...l, downloads: latestDownloads(l.code) }));
}

// Clicks per day over the last `days` days, all links together: [[day, n], …], oldest first.
export function clicksByDay({ days = 14, now = new Date() } = {}) {
  const rows = Object.fromEntries(all('SELECT day, COUNT(*) AS n FROM link_clicks WHERE brand_id = ? AND day >= ? GROUP BY day', B(), daysAgo(days - 1, now)).map(r => [r.day, r.n]));
  return Array.from({ length: days }, (_, i) => { const d = daysAgo(days - 1 - i, now); return [d, rows[d] || 0]; });
}

// ---------------------------------------------------------------- downloads per code (App Store Connect, Campaigns)
export const latestDownloads = code => one(`SELECT * FROM ct_downloads WHERE code = ? AND brand_id = ? ORDER BY until_day DESC, from_day DESC LIMIT 1`, code, B()) || null;
export const periods = (n = 12) => all(`SELECT from_day, until_day, COUNT(*) AS codes, SUM(downloads) AS downloads, MAX(entered_at) AS entered_at
  FROM ct_downloads WHERE brand_id = ? GROUP BY from_day, until_day ORDER BY until_day DESC, from_day DESC LIMIT ?`, B(), n);
export const ofPeriod = (from, until) => all('SELECT * FROM ct_downloads WHERE from_day = ? AND until_day = ? AND brand_id = ? ORDER BY downloads DESC, code', from, until, B());

function countOf(v, label) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseCount(v);
  if (n === null || n > 1e8) throw new Error(`${label}: type a whole number, such as 52.`);
  return n;
}
function checkPeriod(from, until, now) {
  if (!DAY.test(String(from)) || !DAY.test(String(until))) throw new Error('Pick the first and the last day of the period, as on the calendar.');
  if (from > until) throw new Error('The first day comes before the last one.');
  if (until > today(now)) throw new Error('That period has not ended yet.');
}

// Saves the numbers of a period, one row per code; a code typed again for the same period replaces it.
// rows: [{ code, impressions, page_views, downloads }]. Returns { saved, replaced }.
export function saveDownloads({ from, until, rows = [], source = 'asc' } = {}, userId = null, { now = new Date() } = {}) {
  checkPeriod(from, until, now);
  const clean = rows.map(r => ({ code: cleanCode(r.code), impressions: countOf(r.impressions, 'Impressions'), page_views: countOf(r.page_views, 'Page views'), downloads: countOf(r.downloads, 'Downloads') }))
    .filter(r => r.code && !(r.downloads === null && r.impressions === null && r.page_views === null));
  if (!clean.length) throw new Error('Type the downloads of at least one code.');
  for (const r of clean) {
    if (!CODE.test(r.code)) throw new Error(`${r.code}: a code has only lower-case letters, digits and "_", at most 30 characters.`);
    if (r.downloads === null) throw new Error(`${r.code}: type its downloads (0 if there were none).`);
  }
  let replaced = 0;
  tx(() => {
    for (const r of clean) {
      if (one('SELECT 1 FROM ct_downloads WHERE code = ? AND from_day = ? AND until_day = ? AND brand_id = ?', r.code, from, until, B())) replaced++;
      run(`INSERT INTO ct_downloads (brand_id, code, from_day, until_day, impressions, page_views, downloads, source, entered_by, entered_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT (brand_id, code, from_day, until_day) DO UPDATE SET impressions = excluded.impressions, page_views = excluded.page_views,
          downloads = excluded.downloads, source = excluded.source, entered_by = excluded.entered_by, entered_at = excluded.entered_at`,
      B(), r.code, from, until, r.impressions, r.page_views, r.downloads, source === 'csv' ? 'csv' : 'asc', userId);
    }
  });
  return { saved: clean.length, replaced };
}
export const removePeriod = (from, until) => run('DELETE FROM ct_downloads WHERE from_day = ? AND until_day = ? AND brand_id = ?', String(from), String(until), B()).changes;

// App Store Connect's Campaigns table, exported as CSV (or copied as tab-separated text): one row per campaign token,
// with columns such as "Campaign", "Impressions", "Product Page Views", "First-Time Downloads" or "Total Downloads".
// The column names are matched loosely, since Apple renames them; lines before the header row are skipped.
const CELLS = line => {
  const sep = line.includes('\t') ? '\t' : ',';
  const out = []; let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
};
const COL = {
  code: /^(campaign|campaign token|ct|source)$/i,
  impressions: /impressions/i,
  page_views: /page views/i,
  downloads: /first[- ]time downloads|total downloads|^downloads$|^units$|app units/i,
};
export function parseCampaigns(text) {
  const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
  const at = lines.findIndex(l => CELLS(l).some(c => COL.code.test(c)) && CELLS(l).some(c => COL.downloads.test(c)));
  if (at < 0) throw new Error('No header with a campaign column and a downloads column. Export Sources → Campaigns from App Store Connect as CSV.');
  const head = CELLS(lines[at]);
  // the first column that matches each field; "First-Time Downloads" wins over "Total Downloads" when both are there
  const pick = re => head.findIndex(c => re.test(c));
  const idx = { code: pick(COL.code), impressions: pick(COL.impressions), page_views: pick(COL.page_views),
    downloads: head.findIndex(c => /first[- ]time downloads/i.test(c)) >= 0 ? head.findIndex(c => /first[- ]time downloads/i.test(c)) : pick(COL.downloads) };
  return lines.slice(at + 1).map(CELLS).filter(c => c[idx.code] && !/^total/i.test(c[idx.code]))
    .map(c => ({ code: c[idx.code], impressions: idx.impressions >= 0 ? c[idx.impressions] : null, page_views: idx.page_views >= 0 ? c[idx.page_views] : null, downloads: c[idx.downloads] }));
}
