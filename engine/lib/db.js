import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR } from './config.js';
import { createAccountTables, migrateBrands, scopeNewTables } from './brand-migrate.js';
import { B } from './brand-context.js';
import { FEEDME_BRAND_ID, SCOPED_TABLES } from './brand.js';

// Litestream (system/CLOUDFLARE.md, "Data") briefly locks the database while it syncs: a query waits up to 5 s for it.
export const db = new DatabaseSync(path.join(DATA_DIR, 'engine.db'), { timeout: 5000 });
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
// A brand table gets brand_id the moment it is made (lib/brand-migrate.js scopeNewTables): every module's CREATE goes
// through here.
const execSql = db.exec.bind(db);
db.exec = sql => { const r = execSql(sql); scopeNewTables(db, sql); return r; };
// Every statement on a brand table names brand_id, or says /* every brand */ (multi-brand plan, PR1f). The static check
// (test/brand-scope.test.js) reads the code; this reads each statement as it is prepared, SQL built from pieces too.
// The tests stop on one made by the engine's code (ENGINE_BRAND_GUARD=throw, test/setup.js; a test's own reads may look
// at every brand); the live app writes each one once to the log, so a missed statement shows without breaking a page.
// SQL keywords are in capitals here, as in the static check.
const BRAND_TABLE_SQL = new RegExp(`\\b(?:FROM|JOIN|INTO|UPDATE|DELETE\\s+FROM)\\s+(?:${SCOPED_TABLES.join('|')})\\b`);
const NAMES_BRAND = /\bbrand_id\b|\/\* every brand \*\//;
const guardThrows = process.env.ENGINE_BRAND_GUARD === 'throw';
const warned = new Set();
// Whether the statement comes from a test file: the first caller outside this file.
const fromTest = () => /[\\/]test[\\/][^\\/]+\.js/.test((new Error().stack || '').split('\n').slice(1).find(l => !l.includes('/lib/db.js')) || '');
// The step log (lib/steps.js) sets fn: it watches the statements a request runs (which tables it read, what it wrote).
export const sqlWatch = { fn: null };
const prepareSql = db.prepare.bind(db);
db.prepare = sql => {
  if (BRAND_TABLE_SQL.test(sql) && !NAMES_BRAND.test(sql)) {
    const msg = `A statement on a brand table names no brand: ${String(sql).replace(/\s+/g, ' ').trim().slice(0, 200)}`;
    if (guardThrows) { if (!fromTest()) throw new Error(msg); }
    else if (!warned.has(sql)) { warned.add(sql); console.warn('[brands]', msg); }
  }
  const st = prepareSql(sql);
  return sqlWatch.fn ? sqlWatch.fn(sql, st) : st;
};

// users.name is not unique: two people with one name can work in two brands (lib/brand-migrate.js rebuilds an older table).
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, api_token TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS tiktok_accounts (
  id INTEGER PRIMARY KEY, mode TEXT NOT NULL, open_id TEXT, display_name TEXT, avatar_url TEXT,
  access_token TEXT, refresh_token TEXT, expires_at INTEGER, refresh_expires_at INTEGER, scope TEXT,
  connected_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS brand_rules (
  id INTEGER PRIMARY KEY, position INTEGER NOT NULL, section TEXT NOT NULL, rule TEXT NOT NULL DEFAULT '',
  yes_example TEXT NOT NULL DEFAULT '', no_example TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS brand_versions (
  id INTEGER PRIMARY KEY, snapshot TEXT NOT NULL, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS radar_items (
  id INTEGER PRIMARY KEY, url TEXT NOT NULL, video_id TEXT, author_name TEXT, author_url TEXT, title TEXT,
  thumbnail_url TEXT, territory TEXT, mechanism TEXT, why TEXT, signal TEXT NOT NULL DEFAULT 'save',
  analysis TEXT, analysis_status TEXT NOT NULL DEFAULT 'pending', analysis_error TEXT, analysis_mode TEXT,
  status TEXT NOT NULL DEFAULT 'new', saved_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tension_runs (
  id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', error TEXT, mode TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tensions (
  id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES tension_runs(id), label TEXT NOT NULL,
  summary TEXT, item_ids TEXT NOT NULL DEFAULT '[]', strength INTEGER
);
CREATE TABLE IF NOT EXISTS sprints (
  id INTEGER PRIMARY KEY, number INTEGER NOT NULL, core_message TEXT NOT NULL, tension_id INTEGER,
  hypothesis TEXT NOT NULL DEFAULT '', angles TEXT NOT NULL DEFAULT '[]', budget_cap REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft', learning TEXT, concepts_status TEXT, concepts_error TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, closed_at TEXT
);
CREATE TABLE IF NOT EXISTS test_rules (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), version INTEGER NOT NULL,
  primary_metric TEXT NOT NULL, threshold_rel REAL NOT NULL, min_sample INTEGER NOT NULL, kill_rule TEXT NOT NULL,
  rung TEXT NOT NULL, locked_at TEXT, locked_by INTEGER
);
CREATE TABLE IF NOT EXISTS concepts (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), parent_id INTEGER,
  angle TEXT, hook TEXT NOT NULL, mechanism TEXT, format TEXT, codes_used TEXT, radar_item_ids TEXT DEFAULT '[]',
  prescore INTEGER, prescore_reason TEXT, brand_version INTEGER, source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed', round_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS panel_members (
  id INTEGER PRIMARY KEY, first_name TEXT NOT NULL, email TEXT, consent_at TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS panel_rounds (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), status TEXT NOT NULL DEFAULT 'open',
  opened_at TEXT DEFAULT CURRENT_TIMESTAMP, closes_at TEXT NOT NULL, pass_share REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS gate_votes (
  id INTEGER PRIMARY KEY, concept_id INTEGER NOT NULL REFERENCES concepts(id), gate INTEGER NOT NULL,
  user_id INTEGER, panel_member_id INTEGER, vote INTEGER NOT NULL, score INTEGER, reason TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (concept_id, gate, user_id), UNIQUE (concept_id, gate, panel_member_id)
);
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY, concept_id INTEGER NOT NULL REFERENCES concepts(id), kind TEXT NOT NULL,
  filename TEXT NOT NULL, original_name TEXT, mime TEXT, size INTEGER, is_ai INTEGER NOT NULL DEFAULT 0,
  provider TEXT, cost_eur REAL NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS variants (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id),
  concept_id INTEGER NOT NULL REFERENCES concepts(id), asset_id INTEGER REFERENCES assets(id),
  channel TEXT NOT NULL, label TEXT NOT NULL, caption TEXT, publish_id TEXT, publish_status TEXT,
  publish_error TEXT, tiktok_video_id TEXT, tiktok_share_url TEXT, rules_version INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS metric_snapshots (
  id INTEGER PRIMARY KEY, variant_id INTEGER REFERENCES variants(id), production_id INTEGER, source TEXT NOT NULL,
  impressions INTEGER, views INTEGER, views_2s INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
  saves INTEGER, clicks INTEGER, results INTEGER, spend REAL, taken_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS decisions (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), variant_id INTEGER,
  outcome TEXT NOT NULL, evaluation TEXT, note TEXT, decided_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS drops (
  id INTEGER PRIMARY KEY, concept_id INTEGER NOT NULL REFERENCES concepts(id), slug TEXT NOT NULL UNIQUE,
  product TEXT NOT NULL, headline TEXT NOT NULL, image TEXT, sizes TEXT NOT NULL DEFAULT 'S,M,L,XL',
  status TEXT NOT NULL DEFAULT 'live', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER PRIMARY KEY, drop_id INTEGER NOT NULL REFERENCES drops(id), email TEXT NOT NULL, size TEXT,
  utm TEXT, consent_at TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (drop_id, email)
);
`);

// Brands, people's places in them, invitations and settings per brand and per person (lib/brand-migrate.js): made here,
// before any module's tables, so a brand table can point at brands(id). The rest of the migration runs at engine start.
createAccountTables(db);

// The learning jobs (lib/learning/): the daily snapshot of what was learned, proposals that wait for a yes, and the
// competing versions of the ranking prompt. Per brand; brand_id has no DEFAULT (see learning_events).
db.exec(`
CREATE TABLE IF NOT EXISTS learning_snapshots (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), day TEXT NOT NULL,
  memory TEXT NOT NULL DEFAULT '', items TEXT NOT NULL DEFAULT '{}', rubric TEXT NOT NULL DEFAULT '{}', taste TEXT NOT NULL DEFAULT '{}',
  results TEXT NOT NULL DEFAULT '{}', report TEXT NOT NULL DEFAULT '{}', replay TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (brand_id, day)
);
CREATE TABLE IF NOT EXISTS learning_proposals (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), kind TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', evidence TEXT NOT NULL DEFAULT '{}', ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', decided_by INTEGER, decided_at TEXT, dedupe_key TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (brand_id, dedupe_key)
);
CREATE TABLE IF NOT EXISTS learning_prompts (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), task TEXT NOT NULL DEFAULT 'rank',
  label TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'challenger',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// Migrations for databases created before a column existed.
export function addColumn(table, column, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
addColumn('radar_items', 'pack', 'TEXT');
addColumn('radar_items', 'analysis_stage', 'TEXT');
addColumn('radar_items', 'duplicate_of', 'INTEGER');
addColumn('test_rules', 'decide_on', 'TEXT');
addColumn('radar_items', 'platform', "TEXT NOT NULL DEFAULT 'tiktok'");
addColumn('radar_items', 'recording', 'TEXT');      // uploaded screen recording waiting to be measured (deleted after)
addColumn('radar_items', 'source', 'TEXT');        // where the save came from: manual, api, library, study or trend:<video id>
addColumn('radar_items', 'manual_stats', 'TEXT');   // numbers the curator typed from the screen
addColumn('concepts', 'kb_refs', "TEXT NOT NULL DEFAULT '[]'");    // knowledge-base notes a concept is built on
// Creative slip-box tags (creative/4-create) and the script, written per concept.
for (const c of ['angle_type', 'hook_type', 'awareness_stage', 'hook_checks', 'changed', 'kept', 'playbook_version',
  'script', 'script_status', 'script_error', 'hook_audit']) addColumn('concepts', c, 'TEXT');
addColumn('sprints', 'lines_status', 'TEXT');
addColumn('sprints', 'lines_error', 'TEXT');
db.exec(`CREATE TABLE IF NOT EXISTS campaign_lines (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), family TEXT NOT NULL, text TEXT NOT NULL,
  hook_type TEXT, angle_type TEXT, why TEXT, playbook_version TEXT, source TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
// How a concept or a line ties back to the brief: the angle it serves, how it carries the Core Message, the rules it leans on.
for (const c of ['message_link', 'rules_used']) addColumn('concepts', c, 'TEXT');
for (const c of ['angle', 'message_link', 'rules_used']) addColumn('campaign_lines', c, 'TEXT');
addColumn('campaign_lines', 'kb_refs', "TEXT NOT NULL DEFAULT '[]'");
// The swap test (claude.swapTest): could another brand post it unchanged? NULL means not checked.
for (const t of ['concepts', 'campaign_lines']) addColumn(t, 'swap_test', 'TEXT');
// Brand first (system/CONTENT-BRAIN.md): what only the brand has that the piece is built on, and the one rewrite after a failed swap test.
for (const t of ['concepts', 'campaign_lines']) for (const c of ['anchor', 'anchor_words', 'swap_rewrite']) addColumn(t, c, 'TEXT');

// A production's own TikTok post is measured too (lib/posted.js): its snapshots carry production_id and no variant_id.
// A table made before that had variant_id NOT NULL, so it is rebuilt once with the same rows (SQLite cannot drop NOT NULL).
{
  const cols = db.prepare('PRAGMA table_info(metric_snapshots)').all().map(c => c.name);
  if (!cols.includes('production_id')) {
    const keep = ['id', 'variant_id', 'source', 'impressions', 'views', 'views_2s', 'likes', 'comments', 'shares', 'saves', 'clicks',
      'results', 'spend', 'taken_at'].filter(c => cols.includes(c)).join(', ');
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec(`BEGIN;
        CREATE TABLE metric_snapshots_new (
          id INTEGER PRIMARY KEY, variant_id INTEGER REFERENCES variants(id), production_id INTEGER, source TEXT NOT NULL,
          impressions INTEGER, views INTEGER, views_2s INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
          saves INTEGER, clicks INTEGER, results INTEGER, spend REAL, taken_at TEXT DEFAULT CURRENT_TIMESTAMP);
        INSERT INTO metric_snapshots_new (${keep}) SELECT ${keep} FROM metric_snapshots /* every brand */;
        DROP TABLE metric_snapshots;
        ALTER TABLE metric_snapshots_new RENAME TO metric_snapshots;
        COMMIT;`);
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }
  db.exec('CREATE INDEX IF NOT EXISTS metric_snapshots_production ON metric_snapshots (production_id)');
}

// Local calendar date as YYYY-MM-DD (the decision date is a day, not a moment).
export const today = (d = new Date()) => d.toLocaleDateString('sv-SE');
export const addDays = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return today(x); };

export const one = (sql, ...p) => db.prepare(sql).get(...p);
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
export const token = (n = 24) => crypto.randomBytes(n).toString('base64url');
export const json = (s, fallback = null) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Brands (lib/brand-migrate.js): an older database gets brand_id on every table it has now, with a copy first, before
// the seed below reads brand 1's rulebook by brand. server.js runs it again once every module has made its tables.
migrateBrands(db, { backupDir: path.join(DATA_DIR, 'backups'), quiet: true });

// ---------------------------------------------------------------- one table for a post's numbers (phase 6, M1, 9 Dec 2026)
// metric_snapshots holds every post's numbers over time, one row per reading, with where it came from (source):
//   'tiktok'                      the 6-hour pull of a linked piece's TikTok post (lib/posted.js, lib/scheduler.js);
//   'business', 'display', 'demo' the TikTok dashboard's pull of the brand's accounts (lib/tiktok-organic.js);
//   'typed:<platform>'            typed from the app (lib/posted.js, lib/post-checkpoints.js);
//   'import:<platform>'           read from a stats file (lib/stats-import.js);
//   'manual', 'tiktok_ads'...     a retired sprint variant's numbers (routes/sprints.js, lib/tiktok-ads.js).
// A pulled row knows its TikTok video (video_id); a dashboard row knows the piece the video is linked to (production_id).
// taken_at is SQLite's UTC 'YYYY-MM-DD HH:MM:SS' for every row, so rows of different sources sort by time.
// tiktok_video_snapshots (13 Nov to 9 Dec 2026) is the dashboard's older table. It is no longer written: on every start
// its rows are copied here once (copied_from keeps the old id, so a row is never copied twice), and it stays so nothing
// is lost and a revert still finds them.
for (const [c, type] of [['video_id', 'TEXT'], ['reach', 'INTEGER'], ['avg_watch_s', 'REAL'], ['completion_rate', 'REAL'], ['for_you_share', 'REAL'], ['copied_from', 'INTEGER']]) {
  addColumn('metric_snapshots', c, type);
}
db.exec(`CREATE INDEX IF NOT EXISTS metric_snapshots_video ON metric_snapshots (brand_id, video_id, taken_at);
  CREATE INDEX IF NOT EXISTS metric_snapshots_pull ON metric_snapshots (brand_id, production_id, source);
  CREATE UNIQUE INDEX IF NOT EXISTS metric_snapshots_copied ON metric_snapshots (copied_from) WHERE copied_from IS NOT NULL;`);

// The columns metric_snapshots had before M1: what a reader of a piece's numbers gives, so its answer keeps its shape.
export const SNAPSHOT_ROW = ['id', 'brand_id', 'variant_id', 'production_id', 'source', 'impressions', 'views', 'views_2s', 'likes', 'comments', 'shares',
  'saves', 'clicks', 'results', 'spend', 'taken_at'];
// The dashboard's pull, and every pull.
export const DASHBOARD_PULLS = ['business', 'display', 'demo'];
export const PULLS = ['tiktok', ...DASHBOARD_PULLS];
// A moment as metric_snapshots keeps it: 'YYYY-MM-DD HH:MM:SS' (UTC). ISO text, a Date or ms in; null when unreadable.
export function sqlTime(v) {
  const t = v instanceof Date ? v.getTime() : typeof v === 'number' ? v
    : Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d(\.\d+)?)?$/.test(String(v)) ? `${String(v).replace(' ', 'T')}Z` : String(v));
  return Number.isFinite(t) ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : null;
}

// THE CLASH RULE. Two pulls can read the same TikTok post at about the same time and give different counts (the
// dashboard's Display or Business call and the 6-hour pull count a little differently). A reader never mixes the two
// pulls for one post: it keeps the pull it read before M1 and takes the other only for a post its own pull has no row
// of. So nothing is counted twice, no chain of readings jumps between two counters, and a number changes only where it
// was missing before.
// A piece's numbers (Signal, the goal view, Numbers, checkpoints, precedents, measure, learning): every row that is not
// from the dashboard; and the dashboard's rows of the piece only when the 6-hour pull has no row of the piece, Business
// before Display (the dashboard's own order). Demo rows never. A dashboard row carries production_id only while its
// video is the piece's linked post (stampPiece). `a` is the outer table's name or alias.
export const pieceRows = (a = 'metric_snapshots') => `(${a}.source NOT IN ('business', 'display', 'demo')
  OR (${a}.source IN ('business', 'display')
    AND NOT EXISTS (SELECT 1 FROM metric_snapshots o WHERE o.brand_id = ${a}.brand_id AND o.production_id = ${a}.production_id
      AND (o.source = 'tiktok' OR (${a}.source = 'display' AND o.source = 'business')))))`;
// Keeps the dashboard's rows tied to the piece a video is posted as: the rows of `videoId` get the piece, and the piece's
// rows of any other video lose it (a piece linked to a new post). videoId null: the piece has no post any more.
export function stampPiece(brandId, productionId, videoId) {
  run(`UPDATE metric_snapshots SET production_id = NULL WHERE brand_id = ? AND production_id = ? AND source IN ('business', 'display', 'demo')
    AND video_id IS NOT ?`, Number(brandId), Number(productionId), videoId == null ? null : String(videoId));
  if (videoId != null) {
    run(`UPDATE metric_snapshots SET production_id = ? WHERE brand_id = ? AND video_id = ? AND source IN ('business', 'display', 'demo')
      AND production_id IS NOT ?`, Number(productionId), Number(brandId), String(videoId), Number(productionId));
  }
}
// The TikTok dashboard, the judges and the ads pull read by video: the dashboard's own rows (lib/tiktok-dashboard.js
// pickSnapshots: real before demo, Business before Display), and the 6-hour pull's rows only for a video the dashboard's
// pull has no row of.

const tableExists = t => Boolean(one("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", t));
// Copies the rows of tiktok_video_snapshots that are not here yet, with their time in this table's form, the piece the
// video is linked to, and the old id in copied_from. Then gives the 6-hour pull's older rows their video. Idempotent:
// run on every start (here, and by lib/tiktok-store.js once it made the old table), it changes nothing the second time.
// Returns how many rows it copied.
export function migratePostNumbers() {
  const linked = tableExists('productions') && db.prepare('PRAGMA table_info(productions)').all().some(c => c.name === 'tiktok_video_id');
  const piece = s => (linked ? `(SELECT pr.id FROM productions pr WHERE pr.brand_id = ${s}.brand_id AND pr.tiktok_video_id = ${s}.video_id ORDER BY pr.id LIMIT 1)` : 'NULL');
  let copied = 0;
  if (tableExists('tiktok_video_snapshots')) {
    copied = Number(run(`INSERT OR IGNORE INTO metric_snapshots (brand_id, video_id, production_id, source, taken_at, views, likes, comments, shares, saves,
        reach, avg_watch_s, completion_rate, for_you_share, copied_from)
      SELECT t.brand_id, t.video_id, ${piece('t')}, t.source, COALESCE(strftime('%Y-%m-%d %H:%M:%S', t.taken_at), t.taken_at), t.views, t.likes, t.comments,
        t.shares, t.saves, t.reach, t.avg_watch_s, t.completion_rate, t.for_you_share, t.id
      FROM tiktok_video_snapshots t ORDER BY t.id /* every brand */`).changes);
  }
  if (linked) {
    // Each linked piece's dashboard rows carry it (a copy made before productions existed, a link made by older code).
    for (const p of all('SELECT id, brand_id, tiktok_video_id FROM productions WHERE tiktok_video_id IS NOT NULL /* every brand */')) {
      run(`UPDATE metric_snapshots SET production_id = ? WHERE brand_id = ? AND video_id = ? AND source IN ('business', 'display', 'demo') AND production_id IS NULL`,
        p.id, p.brand_id, String(p.tiktok_video_id));
    }
    run(`UPDATE metric_snapshots SET video_id = (SELECT pr.tiktok_video_id FROM productions pr WHERE pr.id = metric_snapshots.production_id AND pr.brand_id = metric_snapshots.brand_id)
      WHERE source = 'tiktok' AND production_id IS NOT NULL AND video_id IS NULL /* every brand */`);
  }
  return copied;
}
migratePostNumbers();

// ---------------------------------------------------------------- seed
if (!one('SELECT id FROM users LIMIT 1')) {
  run('INSERT INTO users (name, role, api_token) VALUES (?, ?, ?)', 'Dumitru', 'admin', token());
  run('INSERT INTO users (name, role, api_token) VALUES (?, ?, ?)', 'Alina', 'editor', token());
}

// The team decides and always has a veto (Dumitru, 5 Oct 2026): the machine warns, it never forbids. Three rows were
// seeded as fixed red lines, went into every prompt, and on 4 Oct made the adaptation chat refuse a clip the team asked
// for. They are cautions now: [the seed's red line, the caution that replaces it].
export const CAUTIONS = [
  ['No footage or audio from other creators. We keep the mechanism and remake it original.',
    'Reusing another creator\'s footage or audio: check the rights first. The team decides.'],
  ['We never present an AI-generated person as a real customer.',
    'An AI-generated person shown as a real customer can mislead viewers. The team decides.'],
  ['Realistic AI content gets the TikTok AI label.',
    'TikTok asks for its AI label on realistic AI content. The team decides.'],
];
const SEED_RULES = [
  ['Trait 1', 'We are ___, not ___.', '', '', 'to fill'],
  ['Trait 2', 'We are ___, not ___.', '', '', 'to fill'],
  ['Trait 3', 'We are ___, not ___.', '', '', 'to fill'],
  ['Voice', 'How we talk: length, language, slang, emoji.', '', '', 'to fill'],
  ['Humour', 'What we laugh at: situations, ourselves, chaos?', '', '', 'to fill'],
  ['Territories', 'What we are allowed to talk about (see the Radar list).', '', '', 'to fill'],
  ['Code: mascot', 'The recurring character. When it shows up and how it reacts.', '', '', 'to confirm'],
  ['Code: colours', 'Cream #FCF1D4, ink #16100C, pink #FF2F89 (from the FeedMe brand book; the whole palette is on the Brand book tab).', '', '', 'ok'],
  ['Code: typeface', 'Lilita One for headlines, Onest for text (from the FeedMe brand book; see the Brand book tab).', '', '', 'ok'],
  ['Code: slogan', '"Stop scrolling. Just eat."', '', '', 'to confirm'],
  ['Code: recurring format', '1–2 named formats that come back every week.', '', '', 'to create'],
  ...[0, 1, 2].map(i => ['Caution', CAUTIONS[i][1], '', '', 'to confirm']),
  ['Red line', 'We laugh at situations, not at people.', '', '', 'to confirm'],
  ['Final test', 'Would you send this to your group chat without feeling used by a brand?', '', '', 'fixed'],
];
// FeedMe's rulebook, as it was seeded before brands. A new brand starts from its own (PR6, brand creation).
if (!one('SELECT id FROM brand_rules WHERE brand_id = ? LIMIT 1', FEEDME_BRAND_ID)) {
  SEED_RULES.forEach((r, i) => run(
    'INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (?, ?, ?, ?, ?, ?, ?)', FEEDME_BRAND_ID, i, ...r));
  snapshotBrand(null, FEEDME_BRAND_ID);
}

// The Offer and Audience sections (system/CONTENT-BRAIN.md, layer 1), added once
// to any rulebook that lacks them. They start empty, with a guide shown in the field: an empty section never reaches a prompt.
addColumn('brand_rules', 'guide', 'TEXT');
export const BRAND_SECTIONS_ADDED = [
  ['Offer: what only FeedMe does', 'The features only FeedMe has, each one checked in the app today. Ads claim nothing that is not here or in the verified features.'],
  ['Offer: proof', 'What shows it works, with real numbers when we have them. Leave it empty rather than guess.'],
  ['Offer: objections', 'What people say before they try it, each with our answer. One per line: objection → answer.'],
  ['Offer: deals and call to action', 'The live vouchers, sign-up bonus or deals, with their conditions, and the exact call-to-action wording. Empty means no deals in any ad.'],
  ['Audience: false beliefs', 'What our people believe that keeps them stuck, in their words.'],
  ['Audience: myths', 'What the market says that we disagree with.'],
  ['Audience: the common enemy', 'What we stand against, in concrete terms: what dull delivery apps make people do.'],
];
// Both run once at start on FeedMe's rulebook, the only one made before 5 Oct 2026.
export function tidyRulebook(brand = FEEDME_BRAND_ID) {
  const have = new Set(all('SELECT section FROM brand_rules WHERE brand_id = ?', brand).map(r => r.section));
  const missing = BRAND_SECTIONS_ADDED.filter(([section]) => !have.has(section));
  if (have.size && missing.length) {
    let pos = one('SELECT COALESCE(MAX(position), 0) AS p FROM brand_rules WHERE brand_id = ?', brand).p;
    for (const [section, guide] of missing) run(`INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status, guide) VALUES (?, ?, ?, '', '', '', 'to fill', ?)`, brand, ++pos, section, guide);
  }
  // Demo text never belongs in the rulebook. A demo hook added from Gate 1 reached every prompt (found on 4 Oct 2026).
  const keep = v => String(v || '').split('\n').filter(l => !l.includes('[demo]')).join('\n').trim();
  const dirty = all(`SELECT id, yes_example, no_example FROM brand_rules WHERE brand_id = ? AND (yes_example LIKE '%[demo]%' OR no_example LIKE '%[demo]%')`, brand);
  for (const r of dirty) run('UPDATE brand_rules SET yes_example = ?, no_example = ? WHERE id = ? AND brand_id = ?', keep(r.yes_example), keep(r.no_example), r.id, brand);
  if ((have.size && missing.length) || dirty.length) snapshotBrand(null, brand);
  return { added: have.size ? missing.length : 0, cleaned: dirty.length };
}
tidyRulebook();

// Once, for a rulebook seeded before 5 Oct 2026: a red line still word for word as seeded, and still 'fixed', becomes
// its caution, 'to confirm'. A row the team has edited is left as it is. A new rulebook version records the change.
export function softenRedLines(brand = FEEDME_BRAND_ID) {
  let changed = 0;
  for (const [was, now] of CAUTIONS) {
    changed += Number(run(`UPDATE brand_rules SET section = 'Caution', rule = ?, status = 'to confirm' WHERE brand_id = ? AND section = 'Red line' AND rule = ? AND status = 'fixed'`, now, brand, was).changes);
  }
  if (changed) snapshotBrand(null, brand);
  return changed;
}
softenRedLines();

export function snapshotBrand(userId, brand = B()) {
  const rules = all('SELECT section, rule, yes_example, no_example, status FROM brand_rules WHERE brand_id = ? ORDER BY position', brand);
  return Number(run('INSERT INTO brand_versions (brand_id, snapshot, created_by) VALUES (?, ?, ?)', brand, JSON.stringify(rules), userId).lastInsertRowid);
}

export const brandVersion = () => one('SELECT MAX(id) AS v FROM brand_versions WHERE brand_id = ?', B()).v;

// Sections with no text yet (a new Offer or Audience section) stay out of the prompts and out of "rules used".
// The brand brain holds precedents, not rules (Dumitru, 7 Oct 2026), so each row reaches a prompt with its strength
// (lib/precedents.js): [strong precedent] (ok, fixed), [experiment] (to confirm), [open] (to fill, to create) or
// [didn't work] (did not work: tried, then dropped). A row still holding the seed's blank ("We are ___, not ___.") says
// nothing yet and stays out. The colours and the typeface go only into prompts for a piece that wears the brand look,
// `look` (branded pieces and campaign ads: the 90/10 starting point, 7 Oct 2026); the rest look hand-made.
export const LOOK_SECTIONS = /^Code: (colou?rs?|typefaces?|fonts?)$/i;
// A precedent's strength, by key, as the prompts say it. The brand brain's rows keep their status values (the Save form,
// scripts/brand-apply.js); strengthOf reads one as a strength.
export const STRENGTHS = { strong: 'strong precedent', experiment: 'experiment', open: 'open', didnt_work: "didn't work" };
const STATUS_STRENGTH = { ok: 'strong', fixed: 'strong', 'to confirm': 'experiment', 'did not work': 'didnt_work' };
export const strengthOf = status => STATUS_STRENGTH[status] || 'open';
// An audience's context ("Audience context: Jane", "Audience context: Meme account"; Marino's creative strategist,
// 8 Oct 2026) reaches a prompt only for the account or person a piece is for (lib/audience.js contextFor), never all
// seven in every prompt.
export const AUDIENCE_SECTIONS = /^audience context:/i;
export function brandText({ look = false } = {}) {
  return all(`SELECT * FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' ORDER BY position`, B())
    .filter(r => !r.rule.includes('___') && (look || !LOOK_SECTIONS.test(r.section.trim())) && !AUDIENCE_SECTIONS.test(r.section.trim())).map(r => {
      const ex = [r.yes_example && `YES: ${r.yes_example}`, r.no_example && `NO: ${r.no_example}`].filter(Boolean).join(' | ');
      return `- [${STRENGTHS[strengthOf(r.status)]}] ${r.section}: ${r.rule}${ex ? ` (${ex})` : ''}`;
    }).join('\n');
}

// The rulebook's section names, in order, so Claude's "rules used" can be checked against them.
export const brandSections = () => all(`SELECT section FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' GROUP BY section ORDER BY MIN(position)`, B()).map(r => r.section)
  .filter(s => !AUDIENCE_SECTIONS.test(s.trim()));

export const MECHANISMS = ['Contrast', 'Absurd escalation', 'POV', 'Reaction', 'Relatable pain', 'Before / after',
  'Ranking / list', 'Skit / dialogue', 'Other'];
export const CHANNELS = ['TikTok organic', 'TikTok Ads', 'Instagram', 'Meta Ads', 'Poster', 'Event'];
export const RUNGS = ['0 Idea', '1 Organic / AI prototype', '2 Paid split test', '3 Real production',
  '4 Merch fake door', '5 Physical (print, posters)', '6 The big bet'];
export const OUTCOMES = ['Kill', 'Iterate ×5', 'Scale', 'Graduate → merch'];
