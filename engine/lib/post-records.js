// ONE RECORD for "this piece went out here, at this link" (phase 6, M3, 9 Dec 2026). Before, it could be written in
// three places: manual_posts (a post kept by hand in Numbers, lib/posted.js), piece_posts (a piece's post on any
// channel, lib/pieces.js) and the posts list of piece_results (lib/precedents.js attachResult). Now every writer writes
// `posts`, one row per post, and every reader reads it:
//   kind 'hand'    a post kept by hand in Numbers (what manual_posts held): an Instagram post, a TikTok photo post, a
//                  TikTok video on an account with no API connection, a post from the daily log or a stats file;
//   kind 'linked'  a TikTok video linked to its production (productions.tiktok_video_id stays the pointer the 6-hour
//                  pull reads); a post kept by hand that gets linked becomes this, instead of being deleted;
//   kind 'piece'   a piece's post that is not in Numbers (LinkedIn, Facebook…, or a TikTok or Instagram post whose
//                  count into Numbers failed);
//   kind 'result'  a link attached to a piece's result (attachResult), that no other row holds.
// THE DUPLICATE RULE. A post is one row, whoever writes it first: a writer that finds a live row for the same post (the
// same platform and post id, else the same platform and link) on no other production and no other piece fills that row
// in instead of adding one. Its kind goes up (result < piece < hand < linked), empty fields are filled, and a piece's
// own word wins for the time (when it really went out) and who recorded it. A row is never deleted: a post marked by
// mistake gets removed_at.
// The readers that read manual_posts read the view hand_posts: the same columns, the same rows (kind 'hand', not removed).
// The old tables stay, unwritten, and are copied in once on every start (migratePosts, guarded by posts_copied).
import { db, one, all, run } from './db.js';
import { B } from './brand-context.js';

db.exec(`CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), kind TEXT NOT NULL DEFAULT 'hand',
  production_id INTEGER, piece TEXT, platform TEXT NOT NULL, account_id INTEGER, account TEXT, post_id TEXT, url TEXT,
  posted_at TEXT DEFAULT CURRENT_TIMESTAMP, posted_by INTEGER, source TEXT NOT NULL DEFAULT 'hand', job_id TEXT,
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, removed_at TEXT)`);
db.exec('CREATE INDEX IF NOT EXISTS posts_production ON posts (brand_id, production_id)');
db.exec('CREATE INDEX IF NOT EXISTS posts_piece ON posts (brand_id, piece)');
db.exec('CREATE INDEX IF NOT EXISTS posts_post ON posts (brand_id, platform, post_id)');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS posts_job ON posts (brand_id, source, job_id) WHERE job_id IS NOT NULL');
// Which old row went into which post: an old row is copied once, even after its post is removed.
db.exec(`CREATE TABLE IF NOT EXISTS posts_copied (
  copied_from TEXT PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), post INTEGER NOT NULL)`);
db.exec(`CREATE VIEW IF NOT EXISTS hand_posts AS SELECT id, brand_id, production_id, platform, post_id, url, posted_by, posted_at, account_id
  FROM posts WHERE kind = 'hand' AND removed_at IS NULL AND production_id IS NOT NULL`);

export const KINDS = ['result', 'piece', 'hand', 'linked'];
const rank = k => KINDS.indexOf(k);
const FIELDS = ['production_id', 'piece', 'platform', 'account_id', 'account', 'post_id', 'url', 'posted_at', 'posted_by', 'source', 'job_id', 'recorded_at'];

// A time as the table keeps it (as manual_posts did, and every reader parses): UTC "YYYY-MM-DD HH:MM:SS".
export function sqlAt(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v);
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s)) return s;
  const t = Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s) ? `${s.replace(' ', 'T')}Z` : s);
  return Number.isFinite(t) ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : s;
}
// ...and back as an ISO time (what the API and the MCP answer with).
export function isoAt(v) {
  if (!v) return null;
  const s = String(v);
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(' ', 'T') : `${s.replace(' ', 'T')}Z`);
  return Number.isFinite(t) ? new Date(t).toISOString() : s;
}

// The channel of a link, when none is named.
export function platformOfUrl(url) {
  const u = String(url || '').toLowerCase();
  if (/(^|\/\/|\.)tiktok\.com\//.test(u)) return 'tiktok';
  if (/(^|\/\/|\.)instagram\.com\//.test(u)) return 'instagram';
  if (/(^|\/\/|\.)linkedin\.com\//.test(u)) return 'linkedin';
  if (/(^|\/\/|\.)(facebook\.com|fb\.watch)\//.test(u)) return 'facebook';
  if (/(^|\/\/|\.)(g\.page|business\.google\.com|maps\.app\.goo\.gl)\//.test(u) || /google\.[a-z.]+\/maps/.test(u)) return 'google_business';
  if (/(^|\/\/|\.)(youtube\.com|youtu\.be)\//.test(u)) return 'youtube';
  if (/(^|\/\/|\.)(x\.com|twitter\.com)\//.test(u)) return 'x';
  return null;
}

export const get = (id, brand = B()) => one('SELECT * FROM posts WHERE id = ? AND brand_id = ?', Number(id), brand) || null;

// The live row that already holds this post, on no other production and no other piece: by its id, else by its link.
export function find(x, brand = B()) {
  const fits = r => (r.production_id == null || x.production_id == null || r.production_id === x.production_id)
    && (r.piece == null || x.piece == null || r.piece === x.piece);
  if (x.post_id) {
    const r = all('SELECT * FROM posts WHERE brand_id = ? AND removed_at IS NULL AND platform = ? AND post_id = ? ORDER BY id', brand, x.platform, String(x.post_id)).find(fits);
    if (r) return r;
  }
  if (x.url) return all('SELECT * FROM posts WHERE brand_id = ? AND removed_at IS NULL AND platform = ? AND url = ? ORDER BY id', brand, x.platform, x.url).find(fits) || null;
  return null;
}

// Fills `row` in with what `x` says (the duplicate rule). Returns the row's id.
export function merge(row, x) {
  const set = {};
  if (x.kind && rank(x.kind) > rank(row.kind)) set.kind = x.kind;
  for (const k of ['production_id', 'piece', 'account_id', 'account', 'post_id', 'url', 'posted_by', 'job_id']) if (row[k] == null && x[k] != null) set[k] = x[k];
  const at = sqlAt(x.posted_at);
  if (x.piece && !row.piece) {
    // a piece's own post says when it really went out, and who recorded it
    if (at) set.posted_at = at;
    if (x.source) set.source = x.source;
  } else if (!row.piece && at && (!row.posted_at || at < sqlAt(row.posted_at))) set.posted_at = at;
  const keys = Object.keys(set);
  const sets = keys.map(k => k + ' = ?').join(', ');
  if (keys.length) run(`UPDATE posts SET ${sets} WHERE id = ? AND brand_id = ?`, ...Object.values(set), row.id, row.brand_id);
  return row.id;
}

// WRITE a post. `x`: { kind, production_id, piece, platform, account_id, account, post_id, url, posted_at, posted_by,
// source, job_id }. A post that is already a row fills that row in (the duplicate rule), unless `fresh` (a post kept by
// hand with no link yet is always its own row). Returns { id, merged }.
export function add(x, { brand = B(), fresh = false, id = null } = {}) {
  const row = fresh ? null : find(x, brand);
  if (row) return { id: merge(row, x), merged: true };
  // a time left out is now (the column's default); a time given as null stays null, as the old row had it
  const v = { ...x, kind: x.kind || 'hand', posted_at: x.posted_at === undefined ? undefined : sqlAt(x.posted_at), recorded_at: sqlAt(x.recorded_at) ?? undefined,
    post_id: x.post_id == null ? null : String(x.post_id) };
  const cols = ['kind', ...FIELDS].filter(k => v[k] !== undefined);
  const free = id != null && !one('SELECT id FROM posts WHERE id = ? /* every brand */', id);
  const names = [...(free ? ['id'] : []), ...cols];
  const vals = [...(free ? [id] : []), ...cols.map(k => v[k])];
  const marks = names.map(() => ', ?').join('');
  return { id: Number(run(`INSERT INTO posts (brand_id, ${names.join(', ')}) VALUES (?${marks})`, brand, ...vals).lastInsertRowid), merged: false };
}

// A post marked by mistake: removed, never deleted (its old row stays copied once).
export const remove = (id, brand = B()) => run("UPDATE posts SET removed_at = strftime('%Y-%m-%d %H:%M:%S','now') WHERE id = ? AND brand_id = ? AND removed_at IS NULL", Number(id), brand);

// THE TIKTOK LINK (lib/posted.js link): the production's TikTok video is now `post_id`. The row it becomes: the one
// named (`row`, a post kept by hand getting its link), else the row that already holds this post, else the production's
// earlier linked post (a new post replaces it). An earlier linked post of another video is removed.
// Returns the row's id.
export function linked(productionId, { post_id, url = null, account_id = null, posted_by = null, row = null } = {}, brand = B()) {
  const pid = Number(productionId);
  const vid = String(post_id);
  const earlier = all("SELECT * FROM posts WHERE brand_id = ? AND kind = 'linked' AND production_id = ? AND platform = 'tiktok' AND removed_at IS NULL ORDER BY id", brand, pid);
  const r = (row && get(row, brand)) || find({ platform: 'tiktok', post_id: vid, url, production_id: pid }, brand) || earlier[earlier.length - 1] || null;
  let id;
  if (r && !r.removed_at) {
    const other = r.post_id !== vid;
    run(`UPDATE posts SET kind = 'linked', production_id = ?, post_id = ?, url = ?, account_id = COALESCE(?, account_id),
      posted_at = CASE WHEN ? THEN strftime('%Y-%m-%d %H:%M:%S','now') ELSE COALESCE(posted_at, strftime('%Y-%m-%d %H:%M:%S','now')) END,
      posted_by = COALESCE(posted_by, ?) WHERE id = ? AND brand_id = ?`,
    pid, vid, other ? url : (r.url || url), account_id, other && r.kind === 'linked' ? 1 : 0, posted_by, r.id, brand);
    id = r.id;
  } else id = add({ kind: 'linked', production_id: pid, platform: 'tiktok', post_id: vid, url, account_id, posted_by, source: 'hand' }, { brand, fresh: true }).id;
  for (const e of earlier) if (e.id !== id) remove(e.id, brand);
  return id;
}

// A piece's post that has just been counted into Numbers (lib/pieces.js recordPost): it is on `productionId` now. If
// that production already holds the same post as another row, the piece's row goes into it. Returns the row's id.
export function onProduction(id, productionId, brand = B()) {
  const r = get(id, brand);
  if (!r || r.removed_at) return id;
  const same = all('SELECT * FROM posts WHERE brand_id = ? AND removed_at IS NULL AND production_id = ? AND platform = ? AND id != ? ORDER BY id', brand, productionId, r.platform, r.id)
    .find(o => (r.post_id && o.post_id === r.post_id) || (r.url && o.url === r.url));
  if (!same) {
    run('UPDATE posts SET production_id = ? WHERE id = ? AND brand_id = ?', productionId, r.id, brand);
    return r.id;
  }
  if (same.piece && same.piece !== r.piece) { run('UPDATE posts SET production_id = ? WHERE id = ? AND brand_id = ?', productionId, r.id, brand); return r.id; }
  merge(same, { ...r, kind: r.kind, production_id: productionId });
  run('UPDATE posts SET removed_at = strftime(\'%Y-%m-%d %H:%M:%S\',\'now\'), job_id = NULL WHERE id = ? AND brand_id = ?', r.id, brand);
  if (r.job_id) run('UPDATE posts SET job_id = ? WHERE id = ? AND brand_id = ? AND job_id IS NULL', r.job_id, same.id, brand);
  run('UPDATE posts_copied SET post = ? WHERE post = ? AND brand_id = ?', same.id, r.id, brand);
  return same.id;
}

// ---------------------------------------------------------------- the copy (every start)
const tableExists = t => Boolean(one("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", t));
const hasColumn = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c);
const copied = key => one('SELECT post FROM posts_copied WHERE copied_from = ? /* every brand */', key);
const note = (key, brand, post) => run('INSERT OR IGNORE INTO posts_copied (copied_from, brand_id, post) VALUES (?, ?, ?)', key, brand, post);

// COPIES the old rows that are not here yet, once each, in this order: manual_posts (each keeps its id, so the decision
// log's manual_posts:<id> keys still name it), the linked TikTok videos of productions, piece_posts (a post already
// here is filled in, not added), then the links of piece_results. The old tables are read, never written. Idempotent:
// run on every start (by each module that made an old table), it copies nothing the second time.
// Returns { manual, linked, piece, result }: how many old rows it copied (into a new row or an existing one).
export function migratePosts() {
  const out = { manual: 0, linked: 0, piece: 0, result: 0 };
  db.exec('BEGIN');
  try {
    if (tableExists('manual_posts')) {
      const acct = hasColumn('manual_posts', 'account_id');
      for (const m of all('SELECT * FROM manual_posts ORDER BY id /* every brand */')) {
        const key = `manual_posts:${m.id}`;
        if (copied(key)) continue;
        const id = add({ kind: 'hand', production_id: m.production_id, platform: m.platform, post_id: m.post_id, url: m.url, posted_at: m.posted_at,
          posted_by: m.posted_by, account_id: acct ? m.account_id : null, source: 'hand' }, { brand: m.brand_id, fresh: true, id: m.id }).id;
        note(key, m.brand_id, id);
        out.manual++;
      }
    }
    if (tableExists('productions') && hasColumn('productions', 'tiktok_video_id')) {
      const social = tableExists('social_accounts') && hasColumn('social_accounts', 'tiktok_account_id');
      const acct = hasColumn('productions', 'account_id')
        ? `COALESCE(p.account_id${social ? ', (SELECT s.id FROM social_accounts s WHERE s.tiktok_account_id = p.tiktok_account_id AND s.brand_id = p.brand_id ORDER BY s.id LIMIT 1)' : ''})` : 'NULL';
      for (const p of all(`SELECT p.id, p.brand_id, p.tiktok_video_id, p.tiktok_share_url, p.tiktok_linked_at, ${acct} AS account_id FROM productions p
        WHERE p.tiktok_video_id IS NOT NULL ORDER BY p.id /* every brand */`)) {
        const key = `productions:${p.id}:${p.tiktok_video_id}`;
        if (copied(key)) continue;
        const had = one("SELECT * FROM posts WHERE brand_id = ? AND kind = 'linked' AND production_id = ? AND post_id = ? AND removed_at IS NULL", p.brand_id, p.id, String(p.tiktok_video_id));
        const x = { kind: 'linked', production_id: p.id, platform: 'tiktok', post_id: p.tiktok_video_id, url: p.tiktok_share_url, posted_at: p.tiktok_linked_at, account_id: p.account_id, source: 'hand' };
        // a post kept by hand of the same video is the same post: it becomes the linked one (no longer listed twice)
        const id = had ? had.id : add(x, { brand: p.brand_id }).id;
        note(key, p.brand_id, id);
        out.linked++;
      }
    }
    if (tableExists('piece_posts')) {
      for (const pp of all('SELECT * FROM piece_posts ORDER BY id /* every brand */')) {
        const key = `piece_posts:${pp.id}`;
        if (copied(key)) continue;
        const x = { kind: 'piece', piece: pp.piece, production_id: pp.production_id, platform: pp.platform, account_id: pp.account_id, account: pp.account,
          url: pp.url, post_id: pp.post_id, posted_at: pp.posted_at, job_id: pp.job_id, source: pp.source, posted_by: pp.recorded_by, recorded_at: pp.recorded_at };
        // the same post in Numbers: by its id or link, else (counted into Numbers) the production's post on that platform
        const row = find(x, pp.brand_id) || (pp.production_id ? one(`SELECT * FROM posts WHERE brand_id = ? AND production_id = ? AND platform = ? AND piece IS NULL
          AND kind IN ('hand', 'linked') AND removed_at IS NULL ORDER BY id LIMIT 1`, pp.brand_id, pp.production_id, pp.platform) : null);
        const id = row ? merge(row, x) : add(x, { brand: pp.brand_id, fresh: true }).id;
        note(key, pp.brand_id, id);
        out.piece++;
      }
    }
    if (tableExists('piece_results')) {
      for (const r of all("SELECT brand_id, production_id, posts, updated_by, updated_at FROM piece_results WHERE posts != '[]' ORDER BY production_id /* every brand */")) {
        let urls = [];
        try { urls = JSON.parse(r.posts) || []; } catch { urls = []; }
        for (const url of urls.filter(u => typeof u === 'string' && u)) {
          const key = `piece_results:${r.production_id}:${url}`;
          if (copied(key)) continue;
          const x = { kind: 'result', production_id: r.production_id, platform: platformOfUrl(url) || 'other', url, posted_at: r.updated_at, posted_by: r.updated_by, source: 'result' };
          const had = one('SELECT id FROM posts WHERE brand_id = ? AND production_id = ? AND url = ? AND removed_at IS NULL ORDER BY id LIMIT 1', r.brand_id, r.production_id, url);
          const id = had ? had.id : add(x, { brand: r.brand_id }).id;
          note(key, r.brand_id, id);
          out.result++;
        }
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return out;
}
