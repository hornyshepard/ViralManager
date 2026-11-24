// Brands, stage S1 (.claude/board/PLAN-CONTURI-BRANDURI.md, sections 1.1, 2 and 2.1): the data foundation. Nothing
// changes on screen. When lib/db.js opens the database (for the tables it has then), and again at engine start
// (server.js createApp, once every module has made its tables), migrateBrands:
//   1. copies the database first (VACUUM INTO backups/engine-before-brands-<time>.db), only when there is work to do;
//   2. makes brands (FeedMe is id 1, slug feedme), memberships, invitations, brand_settings, user_settings;
//   3. gives every brand table (lib/brand.js, B and PB) brand_id, set to 1 on every old row, an index, and two triggers
//      that refuse a row without a brand (PR1f; until then a transitional one gave such a row to FeedMe, now dropped);
//      a brand_id with a default (DEFAULT 1) is rebuilt without it, so a row that names no brand is refused there too;
//   4. rebuilds the tables whose keys become per brand (and users, whose name is no longer unique): same rows, same ids,
//      one transaction each, foreign keys off during the swap, the table's indexes and triggers made again, then checked;
//   5. makes every person a FeedMe member, once (admin → owner, anyone else → editor), with their Shortcut token;
//   6. copies the brand's and each person's keys of `settings` to brand_settings and user_settings (the old rows stay);
//   7. counts the rows of every brand table still without a brand (0 expected): in the log and on the doctor page.
// It runs again at every start and does nothing when all of it is there. Nothing is dropped: no table, column or row.
// It takes the database as an argument and never imports lib/db.js, which calls createAccountTables when it opens.
import fs from 'node:fs';
import path from 'node:path';
import { importKit } from './brand-kit-write.js';
import { BRAND1_KIT } from '../scripts/brand1-kit.js';
import { FEEDME_BRAND_ID, SCOPED_TABLES, NULLABLE_BRAND_TABLES, ACCOUNT_TABLES, ROLES, BRAND_SETTING_KEYS, PERSON_SETTING_KEYS } from './brand.js';

const B1 = FEEDME_BRAND_ID;
// The start fills brand 1's empty kit fields from scripts/brand1-kit.js once per version, so a value a person cleared later
// stays cleared. Raise it when brand1-kit.js gains fields that stored kits should receive. The version done is the
// brand_settings row KIT_FIELDS_KEY of brand 1 (not a kit:* row, so removeKit leaves it).
export const KIT_FIELDS_VERSION = 4;
export const KIT_FIELDS_KEY = 'kit_fields_version';
// The default brand cap went from $30 to $200 a month (lib/spend.js). The machine `settings` key that says the brands
// still at the old default were moved, once (migrateBrands).
export const CAP_200_KEY = 'brand_cap_default_200';
const roleList = ROLES.map(r => `'${r}'`).join(', ');

// Step 2. lib/db.js calls it right after users, so a table made by any module can already point at brands(id).
export function createAccountTables(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_by INTEGER REFERENCES users(id),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, archived_at TEXT, monthly_cap_usd REAL NOT NULL DEFAULT 200, timezone TEXT,
  onboarded_at TEXT
);
CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), brand_id INTEGER NOT NULL REFERENCES brands(id),
  role TEXT NOT NULL CHECK (role IN (${roleList})), api_token TEXT UNIQUE, invited_by INTEGER REFERENCES users(id),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT, UNIQUE (user_id, brand_id)
);
CREATE INDEX IF NOT EXISTS memberships_brand ON memberships (brand_id);
CREATE TABLE IF NOT EXISTS invitations (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL COLLATE NOCASE, brand_id INTEGER REFERENCES brands(id),
  role TEXT CHECK (role IS NULL OR role IN (${roleList})), token_hash TEXT NOT NULL UNIQUE,
  invited_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP, expires_at TEXT NOT NULL,
  accepted_at TEXT, accepted_by INTEGER REFERENCES users(id), revoked_at TEXT,
  CHECK ((brand_id IS NULL) = (role IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS invitations_open ON invitations (email, IFNULL(brand_id, 0))
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS brand_settings (
  brand_id INTEGER NOT NULL REFERENCES brands(id), key TEXT NOT NULL, value TEXT, PRIMARY KEY (brand_id, key)
);
CREATE TABLE IF NOT EXISTS user_settings (
  user_id INTEGER NOT NULL REFERENCES users(id), brand_id INTEGER NOT NULL REFERENCES brands(id), key TEXT NOT NULL,
  value TEXT, PRIMARY KEY (user_id, brand_id, key)
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY, brand_id INTEGER REFERENCES brands(id), user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL, target TEXT, detail TEXT, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_events_brand_at ON audit_events (brand_id, at);`);
  db.prepare(`INSERT OR IGNORE INTO brands (id, slug, name, timezone) VALUES (?, 'feedme', 'FeedMe', 'Europe/Amsterdam')`).run(B1);
}

// ---------------------------------------------------------------- reading the schema
const q = name => `"${String(name).replace(/"/g, '""')}"`;
const tableExists = (db, t) => Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t));
const columns = (db, t) => db.prepare(`PRAGMA table_info(${q(t)})`).all().map(c => c.name);
const schemaOf = (db, type, name) => db.prepare('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?').get(type, name)?.sql || null;
const count = (db, t) => db.prepare(`SELECT COUNT(*) AS n FROM ${q(t)}`).get().n;

// Every unique key of a table, as sorted column lists: UNIQUE constraints, unique indexes, a non-rowid PRIMARY KEY, and
// an INTEGER PRIMARY KEY (the rowid, which has no index of its own).
function uniqueKeys(db, t) {
  const keys = db.prepare(`PRAGMA index_list(${q(t)})`).all().filter(i => i.unique && !i.partial)
    .map(i => db.prepare(`PRAGMA index_info(${q(i.name)})`).all().map(c => c.name).sort().join(','));
  const pk = db.prepare(`PRAGMA table_info(${q(t)})`).all().filter(c => c.pk);
  if (pk.length === 1 && /^integer$/i.test(pk[0].type)) keys.push(pk[0].name);
  return keys;
}
const hasKey = (db, t, cols) => uniqueKeys(db, t).includes([...cols].sort().join(','));

// ---------------------------------------------------------------- step 3: brand_id, backfill, index, the refusing triggers
export const indexName = t => `${t}_brand`;
// PR1f: a row without a brand is refused, on insert and on update (`<t>_brand_required`, `<t>_brand_kept`). Until then
// a transitional trigger (`<t>_brand_default`) gave such a row to FeedMe; it is dropped. A table where a row may have no
// brand (NULLABLE_BRAND_TABLES: the log of Claude calls, machine work included) gets neither.
export const triggerName = t => `${t}_brand_required`;
export const keptTriggerName = t => `${t}_brand_kept`;
export const oldTriggerName = t => `${t}_brand_default`;
const nullable = t => NULLABLE_BRAND_TABLES.includes(t);

function scopeTable(db, t) {
  const added = !columns(db, t).includes('brand_id');
  if (added) db.exec(`ALTER TABLE ${q(t)} ADD COLUMN brand_id INTEGER REFERENCES brands(id)`);
  // Every row made before brands is FeedMe's. In a nullable table, only once: a later row without a brand is the machine's.
  if (added || !nullable(t)) db.prepare(`UPDATE ${q(t)} SET brand_id = ? WHERE brand_id IS NULL`).run(B1);
  db.exec(`CREATE INDEX IF NOT EXISTS ${q(indexName(t))} ON ${q(t)} (brand_id)`);
  db.exec(`DROP TRIGGER IF EXISTS ${q(oldTriggerName(t))}`);
  if (nullable(t)) return;
  db.exec(`CREATE TRIGGER IF NOT EXISTS ${q(triggerName(t))} BEFORE INSERT ON ${q(t)} FOR EACH ROW WHEN NEW.brand_id IS NULL
    BEGIN SELECT RAISE(ABORT, '${t}: a row needs its brand (brand_id)'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS ${q(keptTriggerName(t))} BEFORE UPDATE OF brand_id ON ${q(t)} FOR EACH ROW WHEN NEW.brand_id IS NULL
    BEGIN SELECT RAISE(ABORT, '${t}: a row keeps its brand (brand_id)'); END`);
}
const scopeDone = (db, t) => columns(db, t).includes('brand_id') && Boolean(schemaOf(db, 'index', indexName(t)))
  && !schemaOf(db, 'trigger', oldTriggerName(t))
  && (nullable(t) || (Boolean(schemaOf(db, 'trigger', triggerName(t))) && Boolean(schemaOf(db, 'trigger', keptTriggerName(t)))
    && !db.prepare(`SELECT 1 FROM ${q(t)} WHERE brand_id IS NULL LIMIT 1`).get()));

// A brand_id with a default (NOT NULL DEFAULT 1: the key rebuilds of S1, and tables made since with it) gives a row
// that names no brand to FeedMe without a word, which no trigger can see. PR1f rebuilds such a table without the default.
const DEFAULT_COL = [/\bbrand_id\s+INTEGER\s+NOT\s+NULL\s+DEFAULT\s+1\s+REFERENCES\s+brands\s*\(\s*id\s*\)/i, 'brand_id INTEGER NOT NULL REFERENCES brands(id)'];
const defaultDue = (db, t) => tableExists(db, t) && db.prepare(`PRAGMA table_info(${q(t)})`).all().some(c => c.name === 'brand_id' && c.dflt_value !== null);
const noDefault = t => ({ table: t, edits: [DEFAULT_COL] });

// A brand table a module has just made (a new database, a new table): brand_id, its index, the trigger and its per-brand
// key at once, while it is still empty, so the first query that names brand_id finds it (PR1b: queries name the brand,
// and a module's own start-up code runs before migrateBrands). A table that has rows is left to migrateBrands, which
// copies the database first. lib/db.js calls it after every db.exec. Before brands exists (lib/db.js's own tables, made
// first), it waits: migrateBrands, run by lib/db.js right after, scopes those.
export function scopeNewTables(db, sql) {
  if (db.isTransaction || !tableExists(db, 'brands')) return;
  for (const [, name] of String(sql).matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?/gi)) {
    if (!SCOPED_TABLES.includes(name) || !tableExists(db, name) || count(db, name)) continue;
    if (!scopeDone(db, name)) {
      db.exec('BEGIN');
      try { scopeTable(db, name); db.exec('COMMIT'); } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
    }
    const r = REBUILDS.find(x => x.table === name);
    if (r && rebuildDue(db, r)) rebuild(db, r);
    if (defaultDue(db, name)) rebuild(db, noDefault(name));
  }
}

// ---------------------------------------------------------------- step 4: the key rebuilds
// brand_id in a rebuilt table is NOT NULL (a NULL would make every row distinct in a unique key). It had DEFAULT 1 while
// the code did not name the brand yet; since PR1f every statement names it, and the default is gone.
const BRAND_COL = [/\bbrand_id\s+INTEGER\s+REFERENCES\s+brands\s*\(\s*id\s*\)/i, 'brand_id INTEGER NOT NULL REFERENCES brands(id)'];
const NAME_UNIQUE = [/\b(name\s+TEXT\s+NOT\s+NULL)\s+UNIQUE\b/i, '$1'];
const pkToNotNull = (col, type) => [new RegExp(`\\b${col}\\s+${type}\\s+PRIMARY\\s+KEY\\b`, 'i'), `${col} ${type} NOT NULL`];
// table: the key it has today (old), the key it gets (key, null for users), the edits to its CREATE statement, and
// the constraint added at the end.
export const REBUILDS = [
  { table: 'users', old: ['name'], key: null, edits: [NAME_UNIQUE] },
  { table: 'board_angles', old: ['name'], key: ['brand_id', 'name'], edits: [NAME_UNIQUE, BRAND_COL], add: 'UNIQUE (brand_id, name)' },
  { table: 'board_tactics', old: ['level', 'name'], key: ['brand_id', 'level', 'name'],
    edits: [[/\bUNIQUE\s*\(\s*level\s*,\s*name\s*\)/i, 'UNIQUE (brand_id, level, name)'], BRAND_COL] },
  { table: 'board_picks', old: ['user_id'], key: ['user_id', 'brand_id'], edits: [pkToNotNull('user_id', 'INTEGER'), BRAND_COL], add: 'PRIMARY KEY (user_id, brand_id)' },
  { table: 'brand_profiles', old: ['key'], key: ['brand_id', 'key'], edits: [pkToNotNull('key', 'TEXT'), BRAND_COL], add: 'PRIMARY KEY (brand_id, key)' },
  { table: 'daily_downloads', old: ['day'], key: ['brand_id', 'day'], edits: [pkToNotNull('day', 'TEXT'), BRAND_COL], add: 'PRIMARY KEY (brand_id, day)' },
  { table: 'precedents', old: ['kind', 'value'], key: ['brand_id', 'kind', 'value'],
    edits: [[/\bUNIQUE\s*\(\s*kind\s*,\s*value\s*\)/i, 'UNIQUE (brand_id, kind, value)'], BRAND_COL] },
  { table: 'social_account_picks', old: ['user_id'], key: ['user_id', 'brand_id'], edits: [pkToNotNull('user_id', 'INTEGER'), BRAND_COL], add: 'PRIMARY KEY (user_id, brand_id)' },
];
const rebuildDue = (db, r) => tableExists(db, r.table) && hasKey(db, r.table, r.old) && !(r.key && hasKey(db, r.table, r.key));

// The new CREATE statement, from the one SQLite keeps (it holds every column added since, by any stage), or an error
// when the table does not look as expected: better to stop than to change a key that is not the one we think.
export function rebuiltSql(sql, r, name) {
  let out = sql.replace(/^CREATE\s+TABLE\s+(?:"[^"]+"|\w+)/i, `CREATE TABLE ${q(name)}`);
  for (const [re, to] of r.edits) {
    if (!re.test(out)) throw new Error(`brands: ${r.table} does not look as expected (no match for ${re}); nothing changed.`);
    out = out.replace(re, to);
  }
  if (r.add) out = out.replace(/\)\s*$/, `, ${r.add})`);
  return out;
}

function rebuild(db, r) {
  const t = r.table, tmp = `${t}_brands_new`;
  const sql = rebuiltSql(schemaOf(db, 'table', t), r, tmp);
  const cols = columns(db, t).map(q).join(', ');
  const extras = db.prepare(`SELECT sql FROM sqlite_master WHERE tbl_name = ? AND type IN ('index', 'trigger') AND sql IS NOT NULL`).all(t).map(x => x.sql);
  // Keep the rowid too when no column is its alias, so a table keyed by text keeps its row numbers.
  const pk = db.prepare(`PRAGMA table_info(${q(t)})`).all().filter(c => c.pk);
  const aliasOld = pk.length === 1 && /^integer$/i.test(pk[0].type);
  const before = count(db, t);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN');
    db.exec(`DROP TABLE IF EXISTS ${q(tmp)}`);
    db.exec(sql);
    const aliasNew = db.prepare(`PRAGMA table_info(${q(tmp)})`).all().filter(c => c.pk);
    const rowid = aliasOld && aliasNew.length === 1 && /^integer$/i.test(aliasNew[0].type) ? '' : 'rowid, ';
    db.exec(`INSERT INTO ${q(tmp)} (${rowid}${cols}) SELECT ${rowid}${cols} FROM ${q(t)}`);
    db.exec(`DROP TABLE ${q(t)}`);
    db.exec(`ALTER TABLE ${q(tmp)} RENAME TO ${q(t)}`);
    for (const x of extras) db.exec(x);
    const after = count(db, t);
    if (after !== before) throw new Error(`brands: ${t} had ${before} rows and would have ${after}; nothing changed.`);
    const ok = db.prepare(`PRAGMA integrity_check(${q(t)})`).all().map(x => Object.values(x)[0]);
    if (ok.join() !== 'ok') throw new Error(`brands: ${t} failed the integrity check (${ok.join('; ')}); nothing changed.`);
    db.exec('COMMIT');
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw e;
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
}

// ---------------------------------------------------------------- PR1f's rollback
// For scripts/brands-refuse-rollback.js: the refusing triggers go, the transitional one comes back (a row without a
// brand is FeedMe's), and a NOT NULL brand_id gets DEFAULT 1 again, so code from before PR1f works on this database.
// Each table in its own transaction. Returns what it changed, as short labels.
const NO_DEFAULT_COL = [/\bbrand_id\s+INTEGER\s+NOT\s+NULL\s+REFERENCES\s+brands\s*\(\s*id\s*\)/i, `brand_id INTEGER NOT NULL DEFAULT ${B1} REFERENCES brands(id)`];
export function undoRefusal(db) {
  const done = [];
  for (const t of SCOPED_TABLES) {
    if (!tableExists(db, t) || !columns(db, t).includes('brand_id')) continue;
    if (schemaOf(db, 'trigger', triggerName(t)) || schemaOf(db, 'trigger', keptTriggerName(t)) || !schemaOf(db, 'trigger', oldTriggerName(t))) {
      db.exec('BEGIN');
      try {
        db.exec(`DROP TRIGGER IF EXISTS ${q(triggerName(t))}`);
        db.exec(`DROP TRIGGER IF EXISTS ${q(keptTriggerName(t))}`);
        db.exec(`CREATE TRIGGER IF NOT EXISTS ${q(oldTriggerName(t))} AFTER INSERT ON ${q(t)} FOR EACH ROW WHEN NEW.brand_id IS NULL
          BEGIN UPDATE ${q(t)} SET brand_id = ${B1} WHERE rowid = NEW.rowid; END`);
        db.exec('COMMIT');
      } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
      done.push(`transitional trigger on ${t}`);
    }
    if (NO_DEFAULT_COL[0].test(schemaOf(db, 'table', t) || '')) { rebuild(db, { table: t, edits: [NO_DEFAULT_COL] }); done.push(`default brand on ${t}`); }
  }
  return done;
}
// What undoRefusal would change, without changing it.
export function refusalSteps(db) {
  return SCOPED_TABLES.filter(t => tableExists(db, t) && columns(db, t).includes('brand_id')).flatMap(t => [
    ...(schemaOf(db, 'trigger', triggerName(t)) || schemaOf(db, 'trigger', keptTriggerName(t)) || !schemaOf(db, 'trigger', oldTriggerName(t)) ? [`transitional trigger on ${t}`] : []),
    ...(NO_DEFAULT_COL[0].test(schemaOf(db, 'table', t) || '') ? [`default brand on ${t}`] : [])]);
}

// ---------------------------------------------------------------- steps 5 and 6: memberships and settings
// Once: when nobody is a member of any brand yet. Later people (invitations, stage 6) are never added to FeedMe here.
const membershipsDue = db => !db.prepare('SELECT 1 FROM memberships LIMIT 1').get() && Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get());
function makeMemberships(db) {
  db.prepare(`INSERT INTO memberships (user_id, brand_id, role, api_token)
    SELECT id, ?, CASE role WHEN 'admin' THEN 'owner' ELSE 'editor' END, api_token FROM users ORDER BY id`).run(B1);
}

// The keys not copied yet (INSERT OR IGNORE: a copy already there is never overwritten; the old row stays).
function copySettings(db) {
  if (!tableExists(db, 'settings')) return { brand: 0, person: 0 };
  const put = db.prepare('INSERT OR IGNORE INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?)');
  let brand = 0, person = 0;
  for (const s of db.prepare(`SELECT key, value FROM settings WHERE key IN (${BRAND_SETTING_KEYS.map(() => '?').join(', ')})`).all(...BRAND_SETTING_KEYS)) {
    brand += Number(put.run(B1, s.key, s.value).changes);
  }
  const users = new Set(db.prepare('SELECT id FROM users').all().map(u => u.id));
  const putUser = db.prepare('INSERT OR IGNORE INTO user_settings (user_id, brand_id, key, value) VALUES (?, ?, ?, ?)');
  for (const s of db.prepare('SELECT key, value FROM settings').all()) {
    for (const p of PERSON_SETTING_KEYS) {
      const m = p.re.exec(s.key);
      if (m && users.has(Number(m[1]))) person += Number(putUser.run(Number(m[1]), B1, p.key(m), s.value).changes);
    }
  }
  return { brand, person };
}

// ---------------------------------------------------------------- PR4: admins by role become platform admins, once
// With passwords gone (PR4), the admin pages follow users.platform_admin. Every user whose old users.role is 'admin' and
// is not a platform admin yet gets it, once: the settings row ADMIN_GRANT_KEY records when and whom, and its being there
// stops a second run (a later change by hand stands). scripts/platform-admin-rollback.js reads it to take exactly that
// back. Nothing else in the row changes; password_hash keeps its data. Run by lib/auth.js after it adds the column.
// Returns the ids given it now.
export const ADMIN_GRANT_KEY = 'pr4_platform_admin_grant';
export function grantPlatformAdmins(db, { now = new Date() } = {}) {
  const cols = tableExists(db, 'users') ? db.prepare('PRAGMA table_info(users)').all().map(c => c.name) : [];
  if (!cols.includes('platform_admin') || !cols.includes('role')) return [];
  db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
  if (db.prepare('SELECT 1 FROM settings WHERE key = ?').get(ADMIN_GRANT_KEY)) return [];
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT 1 FROM settings WHERE key = ?').get(ADMIN_GRANT_KEY)) { db.exec('COMMIT'); return []; }   // another process was first
    const ids = db.prepare(`SELECT id FROM users WHERE role = 'admin' AND platform_admin = 0 ORDER BY id`).all().map(r => Number(r.id));
    const give = db.prepare('UPDATE users SET platform_admin = 1 WHERE id = ?');
    for (const id of ids) give.run(id);
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(ADMIN_GRANT_KEY, JSON.stringify({ at: now.toISOString(), ids }));
    db.exec('COMMIT');
    return ids;
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
}

// ---------------------------------------------------------------- step 7: the check
// For every brand table: whether it has brand_id, and its rows without one. Tables this database lacks are listed apart.
export function check(db) {
  const tables = {}, missing = [], noColumn = [];
  let nulls = 0;
  for (const t of SCOPED_TABLES) {
    if (!tableExists(db, t)) { missing.push(t); continue; }
    if (!columns(db, t).includes('brand_id')) { noColumn.push(t); continue; }
    if (nullable(t)) continue;   // a row of the machine's own work has no brand, on purpose
    const n = db.prepare(`SELECT COUNT(*) AS n FROM ${q(t)} WHERE brand_id IS NULL`).get().n;
    tables[t] = n;
    nulls += n;
  }
  return { tables: Object.keys(tables).length, nulls, withNulls: Object.entries(tables).filter(([, n]) => n).map(([t]) => t), noColumn, missing };
}

// What a run would change, as short labels; empty when everything is there.
export function pending(db) {
  const out = [];
  for (const t of ACCOUNT_TABLES) if (!tableExists(db, t)) out.push(`table ${t}`);
  if (tableExists(db, 'brands') && !db.prepare('SELECT 1 FROM brands WHERE id = ?').get(B1)) out.push('brand FeedMe');
  for (const t of SCOPED_TABLES) if (tableExists(db, t) && !scopeDone(db, t)) out.push(`brand_id on ${t}`);
  for (const r of REBUILDS) if (rebuildDue(db, r)) out.push(`key of ${r.table}`);
  for (const t of SCOPED_TABLES) if (defaultDue(db, t)) out.push(`no default brand on ${t}`);
  if (tableExists(db, 'memberships') && membershipsDue(db)) out.push('memberships');
  return out;
}

export function backup(db, dir, now = new Date()) {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  let file = path.join(dir, `engine-before-brands-${stamp}.db`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `engine-before-brands-${stamp}-${n}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

// Row counts of every table, for comparing before and after.
export function rowCounts(db) {
  return Object.fromEntries(db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all()
    .map(({ name }) => [name, count(db, name)]));
}

// The downloads source a brand's own data was typed from (lib/downloads.js sourcesOf) is 'own' for every brand (PR3).
// Rows typed before it, in any brand, carry the old key: brand 1's slug. Every start runs it; once no row has the old key it
// changes nothing. dryRun: the rows it would change, nothing written.
export function renameOwnSource(db, { dryRun = false } = {}) {
  const old = db.prepare('SELECT slug FROM brands WHERE id = ?').get(B1)?.slug;
  if (!old || !tableExists(db, 'daily_downloads')) return { rows: [], changed: 0 };
  const ids = db.prepare('SELECT id FROM brands ORDER BY id').all().map((b) => b.id);
  const rows = ids.flatMap((id) => db.prepare('SELECT brand_id, day, source FROM daily_downloads WHERE brand_id = ? AND source = ? ORDER BY day').all(id, old));
  if (dryRun || !rows.length) return { rows, changed: 0 };
  const rename = db.prepare(`UPDATE daily_downloads SET source = 'own' WHERE brand_id = ? AND source = ?`);
  return { rows, changed: ids.reduce((n, id) => n + Number(rename.run(id, old).changes), 0) };
}

// Taste kinds renamed in PR5 (lib/taste.js KINDS), old -> new. Every start moves the reasons still stored under an old
// kind, in one transaction; once none is left it changes nothing. scripts/taste-kinds-rollback.js turns them back.
// The ledger keeps the old name on events written before (learning_events refuses updates).
export const OLD_KINDS = { feedme_rewrite: 'brand_rewrite' };
export function renameTasteKinds(db, pairs = OLD_KINDS) {
  if (!tableExists(db, 'taste_reasons')) return 0;
  const move = db.prepare('UPDATE taste_reasons SET kind = ? WHERE kind = ? /* every brand */');
  db.exec('BEGIN');
  try {
    const n = Object.entries(pairs).reduce((sum, [from, to]) => sum + Number(move.run(to, from).changes), 0);
    db.exec('COMMIT');
    return n;
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
}

// backupDir: where the copy goes (data/backups). log: a function for the lines, console.log by default.
// rebuilds: the key rebuilds to make (REBUILDS; a test hands its own). quiet: no closing count when nothing changed
// (lib/db.js, which runs it in every script that opens the database). kitFieldsVersion: KIT_FIELDS_VERSION (a test raises it).
export function migrateBrands(db, { backupDir, log = (...a) => console.log('[brands]', ...a), rebuilds = REBUILDS, quiet = false, kitFieldsVersion = KIT_FIELDS_VERSION } = {}) {
  const todo = pending(db);
  let file = null;
  if (todo.length) {
    if (backupDir) { file = backup(db, backupDir); log(`backup before the migration: ${file}`); }
    log(`migrating: ${todo.length} step${todo.length === 1 ? '' : 's'} (${todo.slice(0, 6).join(', ')}${todo.length > 6 ? ', …' : ''})`);
    const before = rowCounts(db);
    createAccountTables(db);
    for (const t of SCOPED_TABLES) {
      if (!tableExists(db, t) || scopeDone(db, t)) continue;
      db.exec('BEGIN');
      try { scopeTable(db, t); db.exec('COMMIT'); } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
    }
    for (const r of rebuilds) if (rebuildDue(db, r)) rebuild(db, r);
    for (const t of SCOPED_TABLES) if (defaultDue(db, t)) rebuild(db, noDefault(t));
    if (membershipsDue(db)) makeMemberships(db);
    const after = rowCounts(db);
    const changed = Object.keys(before).filter(t => !ACCOUNT_TABLES.includes(t) && before[t] !== after[t]);
    if (changed.length) throw new Error(`brands: row counts changed in ${changed.join(', ')}.`);
    const ok = db.prepare('PRAGMA integrity_check').all().map(x => Object.values(x)[0]);
    if (ok.join() !== 'ok') throw new Error(`brands: integrity check failed after the migration: ${ok.slice(0, 5).join('; ')}`);
  }
  // Brand 1's kit (scripts/brand1-kit.js). Every start creates the absent groups (insert-missing, as in PR2a). Once per
  // kitFieldsVersion it also fills the empty fields of the stored groups (fields mode) and writes the version in the same
  // transaction; a value a person set, or cleared after that, is never overwritten.
  if (tableExists(db, 'brand_settings') && db.prepare('SELECT 1 FROM brands WHERE id = ?').get(B1)) {
    const done = Number(db.prepare('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?').get(B1, KIT_FIELDS_KEY)?.value) || 0;
    const opts = done < kitFieldsVersion ? { mode: 'fields', marker: { key: KIT_FIELDS_KEY, value: kitFieldsVersion } } : { mode: 'missing' };
    for (const bad of importKit(db, B1, BRAND1_KIT, opts).invalid || []) log(`brand ${B1}: kit row left as it is, it does not validate: ${bad}`);
  }
  // Once per database: a brand still at the old $30 default cap moves to $200. A cap set after that, $30 included, stays.
  // Only where ENGINE_CAP_200_MOVE is "on" (staging and dev in cloudflare/wrangler.jsonc); production keeps its caps.
  if (process.env.ENGINE_CAP_200_MOVE === 'on' && tableExists(db, 'settings') && !db.prepare('SELECT 1 FROM settings WHERE key = ?').get(CAP_200_KEY)) {
    db.exec('BEGIN');
    try {
      const moved = Number(db.prepare('UPDATE brands SET monthly_cap_usd = 200 WHERE monthly_cap_usd = 30 /* every brand */').run().changes);
      db.prepare("INSERT INTO settings (key, value) VALUES (?, '1')").run(CAP_200_KEY);
      db.exec('COMMIT');
      if (moved) log(`brand cap: ${moved} brand${moved === 1 ? '' : 's'} moved from the old $30 default to $200 a month`);
    } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  }
  if (tableExists(db, 'brands')) {
    const renamed = renameOwnSource(db);
    if (renamed.changed) log(`downloads: ${renamed.changed} row${renamed.changed === 1 ? '' : 's'} with the brand's own data now read source 'own'`);
  }
  const kinds = renameTasteKinds(db);
  if (kinds) log(`taste: ${kinds} reason${kinds === 1 ? '' : 's'} moved to the renamed kind`);
  const copied = copySettings(db);
  if (copied.brand || copied.person) log(`settings copied: ${copied.brand} brand key${copied.brand === 1 ? '' : 's'}, ${copied.person} person key${copied.person === 1 ? '' : 's'}`);
  const c = check(db);
  if (!quiet || todo.length || copied.brand || copied.person) log(`${c.tables} brand tables, ${c.nulls} row${c.nulls === 1 ? '' : 's'} without a brand${c.withNulls.length ? ` (${c.withNulls.join(', ')})` : ''}${c.noColumn.length ? `; without brand_id: ${c.noColumn.join(', ')}` : ''}`);
  return { ran: todo.length > 0, steps: todo, backup: file, copied, check: c };
}
