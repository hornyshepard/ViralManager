// Every post's checkpoints (phase 5, part 4: measurement per piece, 8 Dec 2026). A post gets three checkpoints, at
// 24 h, 48 h and 7 days after it went up, however it went out: through social-mcp, by hand, on TikTok, on Instagram or
// on any other channel. Where the numbers come from:
//   pulled  a TikTok video linked to its piece while TikTok is connected: the 6-hour run pulls them (lib/checkpoints.js,
//           post_checkpoints rows with pulled = 1, with the account's rolling median)
//   hand    every other post (a post made by hand, an Instagram post, a test account that exists only in Vetto, a post on
//           LinkedIn…): Vetto cannot fetch them, so the checkpoint asks. It shows as due, and takes the numbers typed
//           on Posting → Numbers, sent to /api/v1/checkpoints or through the MCP (vetto_checkpoint). Its source is "hand"
//           ("import" when they came from a stats file).
// A checkpoint is upcoming before its mark, due (or waiting for the pull) from its mark until the next one, and missed
// after that: numbers typed a week late are not the numbers at 24 h. CLOSE says until when each one stays open.
// Numbers typed for a post on Numbers (metric_snapshots, "typed:<platform>") fill the checkpoint open at that time.
// A taken checkpoint moves the post's piece to measured (24 h, 48 h, 7 days), forward only (lib/pieces.js).
// The reader per piece (forPiece) is what the goal view reads: each post with its three checkpoints and numbers.
import { one, all, run, tx } from './db.js';
import { B } from './brand-context.js';
import { parseCount } from './platforms.js';
import * as ledger from './ledger.js';
import * as tiktok from './tiktok.js';
import * as social from './social-accounts.js';
import * as pieces from './pieces.js';
import * as checkpoints from './checkpoints.js';
import { MARKS, LATE_AFTER } from './checkpoints.js';

// post_checkpoints, the one table of every checkpoint (pulled and typed), is made and migrated by lib/checkpoints.js.

export { MARKS };
// Until when a checkpoint stays open, in hours after the post: until the next mark; the 7 days one for a week more.
export const CLOSE = { '24h': 48, '48h': 168, '7d': 336 };
export const LABELS = { '24h': '24 h', '48h': '48 h', '7d': '7 days' };
export const NUMBERS = { views: 'Views', likes: 'Likes', comments: 'Comments', shares: 'Shares', saves: 'Saves' };
const ON_NUMBERS = ['tiktok', 'instagram'];   // the platforms whose posts are in Numbers (metric_snapshots)
const CHANNEL = { tiktok: 'TikTok', instagram: 'Instagram', linkedin: 'LinkedIn', facebook: 'Facebook', google_business: 'Google Business', youtube: 'YouTube', x: 'X', other: 'another channel' };
const SAID_IN = ['page', 'chat', 'api'];
const HOUR = 3600000;
const MAX = 1e10;

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
// SQLite's "YYYY-MM-DD HH:MM:SS" carries no zone and is UTC; anything else is read as written.
const ms = s => (s == null ? NaN : Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? `${s.replace(' ', 'T')}Z` : s));
const iso = t => new Date(t).toISOString();
const sqlTime = t => iso(t).replace('T', ' ').slice(0, 19);
const hours = (a, b) => Math.round(((a - b) / HOUR) * 100) / 100;

// A mark as people write it: 24h, "24 h", 24, 48h, 7d, "7 days", 1w.
export function markOf(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const m = { '24h': '24h', 24: '24h', '1d': '24h', '48h': '48h', 48: '48h', '2d': '48h', '7d': '7d', '7days': '7d', '168h': '7d', '1w': '7d', '1week': '7d' }[s];
  if (!m) throw bad('mark: one of 24h, 48h or 7d.');
  return m;
}

// ---------------------------------------------------------------- the brand's posts
// Every post of the brand, one per key:
//   p<production>:<platform>   a post in Numbers: a TikTok video linked to its piece, or a post kept by hand (posts, kind 'hand')
//   pp<id>                     a piece's post that is not in Numbers (another channel, or a piece's second post): <id>
//                              is its piece_posts id when it was recorded before M3 (9 Dec 2026, posts_copied keeps it),
//                              else its posts id; post<id> when an older post holds pp<id> already
// Each: { key, production_id, piece, platform, channel, account, url, posted_at (ISO), how: 'pulled' | 'hand' }.
function posts() {
  const map = new Map();
  const pulled = Boolean(tiktok.account());
  const accountName = id => { const a = social.get(id); return a ? (a.handle ? `@${a.handle}` : a.name) : null; };
  const pieceOf = new Map(all('SELECT production_id, uid FROM board_units WHERE brand_id = ? AND production_id IS NOT NULL AND uid IS NOT NULL AND removed_at IS NULL ORDER BY batch_id, n', B())
    .map(r => [r.production_id, r.uid]));
  const put = (key, x) => map.set(key, { key, channel: CHANNEL[x.platform] || x.platform, ...x });
  for (const p of all(`SELECT id, tiktok_video_id, tiktok_linked_at, tiktok_share_url, account_id, tiktok_account_id FROM productions
      WHERE brand_id = ? AND tiktok_video_id IS NOT NULL`, B())) {
    const at = ms(checkpoints.postedAt(p));
    if (!Number.isFinite(at)) continue;
    const acct = p.account_id || social.forApi(p.tiktok_account_id)?.id || null;
    put(`p${p.id}:tiktok`, { production_id: p.id, piece: pieceOf.get(p.id) || null, platform: 'tiktok', account: accountName(acct), url: p.tiktok_share_url || null,
      posted_at: iso(at), how: pulled ? 'pulled' : 'hand' });
  }
  for (const m of all(`SELECT production_id, platform, MIN(posted_at) AS posted_at, MAX(url) AS url, MAX(account_id) AS account_id FROM hand_posts
      WHERE brand_id = ? GROUP BY production_id, platform`, B())) {
    const at = ms(m.posted_at);
    const key = `p${m.production_id}:${m.platform}`;
    if (!Number.isFinite(at) || map.has(key)) continue;
    put(key, { production_id: m.production_id, piece: pieceOf.get(m.production_id) || null, platform: m.platform, account: accountName(m.account_id), url: m.url || null,
      posted_at: iso(at), how: 'hand' });
  }
  // A piece's post says when it really went out; when it is also in Numbers, it is the same post.
  // a post recorded before M3 keeps its piece_posts id in its key; one recorded since takes its posts id, unless an older
  // post holds that key already (then post<id>)
  const oldKey = new Map(all("SELECT copied_from, post FROM posts_copied WHERE brand_id = ? AND copied_from >= 'piece_posts:' AND copied_from < 'piece_posts;'", B())
    .map(r => [r.post, `pp${r.copied_from.slice('piece_posts:'.length)}`]));
  const taken = new Set(oldKey.values());
  const keyOf = id => oldKey.get(id) || (taken.has(`pp${id}`) ? `post${id}` : `pp${id}`);
  for (const pp of all('SELECT * FROM posts WHERE brand_id = ? AND piece IS NOT NULL AND removed_at IS NULL ORDER BY id', B())) {
    const at = ms(pp.posted_at);
    if (!Number.isFinite(at)) continue;
    const key = pp.production_id && ON_NUMBERS.includes(pp.platform) ? `p${pp.production_id}:${pp.platform}` : keyOf(pp.id);
    const had = map.get(key);
    put(key, { production_id: pp.production_id || null, platform: pp.platform, how: 'hand', ...had,
      piece: pp.piece, account: pp.account || had?.account || null, url: pp.url || had?.url || null, posted_at: iso(at) });
  }
  return [...map.values()];
}

// Every post of the brand with its key, as above (the M3 test reads the keys).
export const postKeys = () => posts().map(p => ({ key: p.key, piece: p.piece, production_id: p.production_id, platform: p.platform }));

const NUMBER_COLS = Object.keys(NUMBERS);
const numbersOf = r => Object.fromEntries(NUMBER_COLS.map(k => [k, r?.[k] ?? null]));

// The row a checkpoint was taken with: pulled from TikTok, else typed (or imported). A post can have both at one mark
// (kept by hand while TikTok was not connected, pulled once it was): while it is pulled the pulled row wins, since it is
// TikTok's own count and the one the learning jobs read; while it is kept by hand the typed row shows.
function takenRow(post, mark) {
  if (post.how === 'pulled' && post.production_id) {
    const r = one('SELECT * FROM post_checkpoints WHERE brand_id = ? AND pulled = 1 AND production_id = ? AND mark = ?', B(), post.production_id, mark);
    if (r) {
      return { source: 'tiktok', taken_at: iso(ms(r.taken_at)), age_h: r.age_h, late: Boolean(r.late), numbers: { ...numbersOf(r), saves: null },
        median_views: r.median_views, median_n: r.median_n, ratio: r.ratio };
    }
  }
  const h = one('SELECT * FROM post_checkpoints WHERE brand_id = ? AND post = ? AND mark = ? AND pulled = 0', B(), post.key, mark);
  return h ? { source: h.source, taken_at: h.taken_at, age_h: h.age_h, late: Boolean(h.late), numbers: numbersOf(h), entered_by: h.entered_by } : null;
}

// A post's three checkpoints at `now`: each upcoming, due (asks for numbers), waiting (for the pull), taken or missed.
export function checkpointsOf(post, now = Date.now()) {
  const start = ms(post.posted_at);
  return Object.entries(MARKS).map(([mark, h]) => {
    const due = start + h * HOUR, close = start + CLOSE[mark] * HOUR;
    const taken = takenRow(post, mark);
    const state = taken ? 'taken' : now < due ? 'upcoming' : now >= close ? 'missed' : post.how === 'pulled' ? 'waiting' : 'due';
    return { mark, label: LABELS[mark], due_at: iso(due), closes_at: iso(close), state, asks: state === 'due', ...(taken || { source: null, numbers: null }) };
  });
}

// ---------------------------------------------------------------- numbers typed on Numbers fill the open checkpoint
// For each post kept by hand that is in Numbers, the first numbers typed (or imported) while a checkpoint was open
// become that checkpoint's, source "hand" ("import" for a stats file). Then every taken checkpoint moves its piece
// forward to measured. Returns how many checkpoints it filled.
export function settle({ now = Date.now(), list = posts() } = {}) {
  let filled = 0;
  for (const post of list) {
    if (post.how === 'hand' && post.production_id && ON_NUMBERS.includes(post.platform)) {
      const start = ms(post.posted_at);
      const snaps = all(`SELECT * FROM metric_snapshots WHERE brand_id = ? AND production_id = ? AND source IN (?, ?) ORDER BY taken_at, id`,
        B(), post.production_id, `typed:${post.platform}`, `import:${post.platform}`).map(s => ({ ...s, at: ms(s.taken_at) })).filter(s => Number.isFinite(s.at));
      for (const [mark, h] of Object.entries(MARKS)) {
        const due = start + h * HOUR, close = start + CLOSE[mark] * HOUR;
        if (now < due || takenRow(post, mark)) continue;
        const s = snaps.find(x => x.at >= due && x.at < close && x.at <= now && NUMBER_COLS.some(k => x[k] !== null && x[k] !== undefined));
        if (!s) continue;
        const source = s.source.startsWith('import:') ? 'import' : 'hand';
        if (save(post, mark, numbersOf(s), { source, at: s.at, snapshotId: s.id, vetto: true })) filled++;
      }
    }
    if (post.piece) advance(post);
  }
  return filled;
}

// Writes a checkpoint (replacing one typed before). Returns true when written.
function save(post, mark, n, { source, at, snapshotId = null, userId = null, vetto = false, said_in = null }) {
  const start = ms(post.posted_at);
  const age_h = hours(at, start);
  const late = age_h - MARKS[mark] > LATE_AFTER[mark] ? 1 : 0;
  const had = one('SELECT 1 FROM post_checkpoints WHERE brand_id = ? AND post = ? AND mark = ? AND pulled = 0', B(), post.key, mark);
  run(`INSERT INTO post_checkpoints (brand_id, post, mark, production_id, piece, platform, posted_at, views, likes, comments, shares, saves, source, taken_at, age_h, late, snapshot_id, entered_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (brand_id, post, mark, pulled) DO UPDATE SET views = excluded.views, likes = excluded.likes, comments = excluded.comments, shares = excluded.shares,
      saves = excluded.saves, source = excluded.source, taken_at = excluded.taken_at, age_h = excluded.age_h, late = excluded.late,
      snapshot_id = excluded.snapshot_id, entered_by = excluded.entered_by, piece = excluded.piece`,
  B(), post.key, mark, post.production_id, post.piece, post.platform, post.posted_at, n.views, n.likes, n.comments, n.shares, n.saves,
  source, iso(at), age_h, late, snapshotId, userId);
  ledger.record({ userId, vetto }, { kind: 'outcome', action: 'checkpoint', subject: post.piece ? { type: 'piece', id: post.piece } : { type: 'production', id: post.production_id ?? post.key },
    payload: { post: post.key, platform: post.platform, mark, source, age_h, late: Boolean(late), ...n, ...(had ? { replaced: true } : {}), ...(said_in ? { said_in } : {}) } });
  return true;
}

// The post's piece, moved forward to its latest taken checkpoint (measured 24 h, 48 h, 7 days).
function advance(post, { userId = null, said_in = 'vetto' } = {}) {
  const taken = Object.keys(MARKS).filter(m => takenRow(post, m));
  if (!taken.length) return;
  try { pieces.markMeasured(post.piece, taken.at(-1), { userId, said_in }); } catch { /* a piece removed since: its post stays measured */ }
}

// ---------------------------------------------------------------- numbers entered by hand
// Numbers as typed ("1,204", "1.2K"); empty is unknown, never 0. One that cannot be read is an error.
function readNumbers(body = {}) {
  const src = body.numbers && typeof body.numbers === 'object' ? { ...body, ...body.numbers } : body;
  const n = Object.fromEntries(Object.entries(NUMBERS).map(([k, label]) => {
    const v = src[k];
    if (v === undefined || v === null || String(v).trim() === '') return [k, null];
    const c = typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : parseCount(v);
    if (c === null || c > MAX) throw bad(`${k}: ${label.toLowerCase()} as a whole number, such as 1,204 or 1.2K.`);
    return [k, c];
  }));
  if (Object.values(n).every(v => v === null)) throw bad(`Send at least one number: ${NUMBER_COLS.join(', ')}.`);
  return n;
}

// The post a call names: its key (post), else the piece's one post kept by hand.
function postNamed({ post, piece }, list) {
  if (post) {
    const p = list.find(x => x.key === String(post).trim());
    if (!p) throw bad(`No post ${String(post).slice(0, 40)} in this brand. GET /api/v1/checkpoints lists the posts whose checkpoints are due.`, 404);
    return p;
  }
  if (!piece) throw bad('post: the post (its key, from GET /api/v1/checkpoints), or piece: the piece it belongs to.');
  const pc = pieces.get(piece, { history: false });
  const mine = list.filter(x => x.piece === pc.id);
  if (!mine.length) throw bad(`Piece ${pc.code} has no post yet. Record its post first (POST /api/v1/pieces/${pc.id}/post, or vetto_piece_post).`, 409);
  const hand = mine.filter(x => x.how === 'hand');
  if (hand.length === 1) return hand[0];
  if (!hand.length) return mine[0];   // refused below: its numbers are pulled
  throw bad(`Piece ${pc.code} has ${hand.length} posts: send post, one of ${hand.map(x => `${x.key} (${x.channel}${x.account ? ` ${x.account}` : ''})`).join(', ')}.`, 409);
}

// Numbers entered by hand at a checkpoint: { post | piece, mark, views, likes, comments, shares, saves }. The checkpoint
// must be open (due, or taken already: then they replace the earlier ones). For a post in Numbers they are typed there
// too. Returns { checkpoint, post, piece, replaced }.
export function enter(body = {}, userId = null, { now = Date.now(), said_in = 'api' } = {}) {
  const list = posts();
  const post = postNamed(body, list);
  const mark = markOf(body.mark);
  const n = readNumbers(body);
  if (post.how === 'pulled') {
    throw bad(`This post's numbers are pulled from TikTok every 6 hours (${post.account || 'its account'} is connected), so its ${LABELS[mark]} checkpoint is not typed. Nothing was changed.`, 409);
  }
  const cp = checkpointsOf(post, now).find(c => c.mark === mark);
  if (cp.state === 'upcoming') throw bad(`The ${LABELS[mark]} checkpoint of this post is not due yet: it opens at ${cp.due_at}. Nothing was saved.`, 409);
  if (cp.state === 'missed') {
    const open = checkpointsOf(post, now).find(c => c.state === 'due' || c.state === 'upcoming');
    throw bad(`The ${LABELS[mark]} checkpoint closed at ${cp.closes_at}: numbers typed now are not its numbers.${open ? ` The ${open.label} one is ${open.state === 'due' ? 'open now' : `due at ${open.due_at}`}.` : ''} Nothing was saved.`, 409);
  }
  const where = SAID_IN.includes(said_in) ? said_in : 'api';
  tx(() => {
    let snapshotId = null;
    if (post.production_id && ON_NUMBERS.includes(post.platform)) {
      snapshotId = Number(run(`INSERT INTO metric_snapshots (brand_id, production_id, source, ${NUMBER_COLS.join(', ')}, taken_at) VALUES (?, ?, ?, ${NUMBER_COLS.map(() => '?').join(', ')}, ?)`,
        B(), post.production_id, `typed:${post.platform}`, ...NUMBER_COLS.map(k => n[k]), sqlTime(now)).lastInsertRowid);
    }
    save(post, mark, n, { source: 'hand', at: now, snapshotId, userId, said_in: where });
  });
  if (post.piece) advance(post, { userId, said_in: where });   // its own transaction (lib/pieces.js markMeasured)
  const checkpoint = checkpointsOf(post, now).find(c => c.mark === mark);
  return { checkpoint, post: postOut(post, now), replaced: cp.state === 'taken', ...(post.piece ? { piece: pieceOut(post.piece) } : {}) };
}

// ---------------------------------------------------------------- readers
const pieceOut = uid => { try { const p = pieces.get(uid, { history: false }); return { id: p.id, code: p.code, state: p.state, state_label: p.state_label }; } catch { return { id: uid }; } };
function postOut(post, now) {
  const cps = checkpointsOf(post, now);
  const last = [...cps].reverse().find(c => c.state === 'taken') || null;
  return { key: post.key, platform: post.platform, channel: post.channel, account: post.account, url: post.url, posted_at: post.posted_at,
    numbers_from: post.how === 'pulled' ? 'pulled from TikTok every 6 hours' : 'typed by hand (Vetto cannot fetch them)',
    how: post.how, checkpoints: cps, latest: last ? { mark: last.mark, label: last.label, ...last.numbers, source: last.source, taken_at: last.taken_at } : null };
}

// The checkpoints that ask for numbers now (due), oldest first, across the brand's posts; and how many wait for the pull.
export function due({ now = Date.now() } = {}) {
  const list = posts();
  settle({ now, list });
  const open = [], waiting = [];
  for (const post of list) {
    for (const c of checkpointsOf(post, now)) {
      if (c.state !== 'due' && c.state !== 'waiting') continue;
      const item = { post: post.key, piece: post.piece ? pieceOut(post.piece) : null, production_id: post.production_id, platform: post.platform, channel: post.channel,
        account: post.account, url: post.url, posted_at: post.posted_at, mark: c.mark, label: c.label, due_at: c.due_at, closes_at: c.closes_at };
      (c.state === 'due' ? open : waiting).push(item);
    }
  }
  const byDue = (a, b) => a.due_at.localeCompare(b.due_at);
  return { due: open.sort(byDue), waiting: waiting.sort(byDue) };
}

// One piece, measured: its posts, each with its three checkpoints (state, due time, numbers and where they came from),
// what is due now and what comes next. This is the reader the goal view uses for a piece.
export function forPiece(uid, { now = Date.now() } = {}) {
  const piece = pieceOut(pieces.get(uid, { history: false }).id);
  const list = posts();
  settle({ now, list });
  const mine = list.filter(x => x.piece === piece.id).sort((a, b) => a.posted_at.localeCompare(b.posted_at)).map(x => postOut(x, now));
  const all0 = mine.flatMap(p => p.checkpoints.map(c => ({ ...c, post: p.key, channel: p.channel })));
  const next = all0.filter(c => c.state === 'due' || c.state === 'waiting' || c.state === 'upcoming').sort((a, b) => a.due_at.localeCompare(b.due_at))[0] || null;
  const counts = Object.fromEntries(['taken', 'due', 'waiting', 'upcoming', 'missed'].map(s => [s, all0.filter(c => c.state === s).length]));
  return { piece: pieceOut(piece.id), posts: mine, checkpoints: counts,
    next: next ? { post: next.post, channel: next.channel, mark: next.mark, label: next.label, state: next.state, due_at: next.due_at } : null,
    says: !mine.length ? 'Not posted yet: its checkpoints start when its post is recorded.'
      : counts.due ? `${counts.due} ${counts.due === 1 ? 'checkpoint asks' : 'checkpoints ask'} for numbers now: type them on Posting → Numbers, or send them with vetto_checkpoint.`
        : next ? `Next: the ${next.label} checkpoint${mine.length > 1 ? ` of the ${next.channel} post` : ''}, ${next.state === 'waiting' ? 'waiting for the next pull from TikTok' : `at ${next.due_at}`}.`
          : 'Every checkpoint is in.' };
}
