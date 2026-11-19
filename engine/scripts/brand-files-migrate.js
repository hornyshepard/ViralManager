// The brand files migration (PR3 "files in R2"): copies the files of the old shared folders into each brand's folder,
// brands/<brand_id>/<kind>/<name> (lib/brand-files.js). It only copies: no source file is deleted, moved or renamed.
//   - data/uploads/<name>: to every brand whose rows name the file (any text column of a table with brand_id, JSON
//     read inside), so a file two brands' rows name goes to both. A file no row names goes to brand 1, the only brand
//     before brands. Sub-folders (pub/, the old send manifests) are not copied.
//   - data/radar/<item id>/...: to the brand of that radar_items row (brand 1 when the row is gone).
//   - data/thumbs: not copied. Thumbs are made again when asked for.
//   - Brand 1's logo folder (engine/public/<look.logo.dir>) and characters (system/<files.characters>): copied to
//     brands/1/look and brands/1/characters. Brand 1 keeps reading them from the image until the one-week check.
//   - radar_items.recording: an absolute path is rewritten to its file name (the job reads it from the brand folder).
//
// Run from the engine folder:
//   node scripts/brand-files-migrate.js --db <engine.db> --dry-run           lists every copy; changes nothing
//   node scripts/brand-files-migrate.js --db <engine.db> --apply             copies, rewrites recording, writes a record
//   node scripts/brand-files-migrate.js --db <engine.db> --check             counts files missing at their new path
//   node scripts/brand-files-migrate.js --db <engine.db> --rollback <record> puts the old recording values back
// --db is required, so the live database is never changed by accident. --from <data folder> (default: the engine's
// data folder, which holds uploads/ and radar/) and --to <brands folder> (default: DATA_DIR/brands).
// --apply skips a file already at its new path with the same size, and reports (exit 1) one there with another size.
// It writes brand-files-migrate-<time>.json next to the database: the copied files and the old recording values.
// Undo: --rollback <that record>. It deletes nothing: the old files were never touched, and the copies are left.
// The old copies are deleted by a person after one confirmed week (D20), once --check reports 0 missing.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../lib/config.js';
import { BRANDS_DIR, LEGACY_UPLOAD_DIR } from '../lib/brand-files.js';

const DATA_FROM = path.dirname(LEGACY_UPLOAD_DIR);
const q = name => `"${String(name).replace(/"/g, '""')}"`;
const tableExists = (conn, t) => Boolean(conn.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t));

// Every file under dir, as paths relative to it.
function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(d => d.isFile())
    .map(d => path.relative(dir, path.join(d.parentPath ?? d.path, d.name))).sort();
}

// The strings in a stored value: the value itself, or every string inside it when it is JSON.
function strings(v, out = []) {
  if (typeof v === 'string') {
    const t = v.trim();
    if (/^[[{]/.test(t)) { try { return strings(JSON.parse(t), out); } catch { /* not JSON */ } }
    out.push(t);
  } else if (Array.isArray(v)) v.forEach(x => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach(x => strings(x, out));
  return out;
}

// name -> Map(brand -> 'table.column') for every upload a brand's row names.
function namedUploads(conn, names) {
  const named = new Map();
  const tables = conn.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all().map(r => r.name);
  for (const t of tables) {
    const cols = conn.prepare(`PRAGMA table_info(${q(t)})`).all().map(c => c.name);
    if (!cols.includes('brand_id')) continue;
    for (const col of cols.filter(c => c !== 'brand_id')) {
      for (const row of conn.prepare(`SELECT brand_id, ${q(col)} AS v FROM ${q(t)} WHERE typeof(${q(col)}) = 'text'`).iterate()) {
        if (!Number.isInteger(row.brand_id) || row.brand_id <= 0) continue;
        for (const s of strings(row.v)) {
          const n = path.basename(s);
          if (!names.has(n)) continue;
          if (!named.has(n)) named.set(n, new Map());
          if (!named.get(n).has(row.brand_id)) named.get(n).set(row.brand_id, `${t}.${col}`);
        }
      }
    }
  }
  return named;
}

// A group of brand 1's kit, or {} when it is not stored.
function kitGroup(conn, group) {
  if (!tableExists(conn, 'brand_settings')) return {};
  const raw = conn.prepare(`SELECT value FROM brand_settings WHERE brand_id = 1 AND key = ?`).get(`kit:${group}`)?.value;
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

// Every copy to make: [{src, dst, brand, why}]. Reads only.
export function plan(conn, { from = DATA_FROM, to = BRANDS_DIR, publicDir = path.join(ROOT, 'public'), systemDir = path.resolve(ROOT, '..', 'system') } = {}) {
  const out = [];
  const add = (src, brand, kind, rel, why) => out.push({ src, dst: path.join(to, String(brand), kind, rel), brand, why });

  const uploads = path.join(from, 'uploads');
  const names = fs.existsSync(uploads) ? fs.readdirSync(uploads, { withFileTypes: true }).filter(d => d.isFile()).map(d => d.name).sort() : [];
  const named = namedUploads(conn, new Set(names));
  for (const n of names) {
    const brands = named.get(n);
    if (!brands) { add(path.join(uploads, n), 1, 'uploads', n, 'no row names it'); continue; }
    for (const [brand, where] of [...brands].sort((a, b) => a[0] - b[0])) add(path.join(uploads, n), brand, 'uploads', n, `named by ${where}`);
  }

  const radar = path.join(from, 'radar');
  const hasItems = tableExists(conn, 'radar_items');
  for (const rel of filesUnder(radar)) {
    const item = rel.split(path.sep)[0];
    if (!/^\d+$/.test(item) || rel === item) continue;
    const brand = hasItems ? conn.prepare('SELECT brand_id FROM radar_items WHERE id = ?').get(Number(item))?.brand_id : null;
    add(path.join(radar, rel), brand || 1, 'radar', rel, brand ? `radar_items ${item}` : `radar_items ${item} is gone`);
  }

  // Brand 1's image-held assets (product owner decision 1, default taken).
  const logoDir = kitGroup(conn, 'look').logo?.dir;
  if (logoDir && /^[a-z0-9-]+$/.test(logoDir)) {
    const d = path.join(publicDir, logoDir);
    for (const rel of filesUnder(d).filter(r => !r.includes(path.sep))) add(path.join(d, rel), 1, 'look', rel, `brand 1 logo folder public/${logoDir}`);
  }
  const chars = kitGroup(conn, 'files').characters;
  if (chars && !path.isAbsolute(chars) && !chars.split(/[\\/]/).includes('..')) {
    const d = path.join(systemDir, chars);
    for (const rel of filesUnder(d)) add(path.join(d, rel), 1, 'characters', rel, `brand 1 characters system/${chars}`);
  }
  return out;
}

// Copies what is not there yet and rewrites radar_items.recording; writes the record next to the database.
export function apply(conn, entries, { dbFile, log = console.log } = {}) {
  const copied = [], conflicts = [];
  let skipped = 0;
  for (const e of entries) {
    fs.mkdirSync(path.dirname(e.dst), { recursive: true });
    if (fs.existsSync(e.dst)) {
      if (fs.statSync(e.dst).size === fs.statSync(e.src).size) skipped++;
      else { conflicts.push(e); log(`conflict: ${e.dst} is already there with another size; left as it is`); }
      continue;
    }
    fs.copyFileSync(e.src, e.dst, fs.constants.COPYFILE_EXCL);
    copied.push({ src: e.src, dst: e.dst });
  }
  const recordings = tableExists(conn, 'radar_items')
    ? conn.prepare(`SELECT id, recording FROM radar_items WHERE recording LIKE '%/%' /* every brand */`).all().map(r => ({ id: r.id, recording: r.recording }))
    : [];
  if (recordings.length) {
    const set = conn.prepare('UPDATE radar_items SET recording = ? WHERE id = ? /* every brand */');
    conn.exec('BEGIN');
    try { for (const r of recordings) set.run(path.basename(r.recording), r.id); conn.exec('COMMIT'); } catch (e) { conn.exec('ROLLBACK'); throw e; }
  }
  const record = path.join(path.dirname(path.resolve(dbFile)), `brand-files-migrate-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(record, JSON.stringify({ db: path.resolve(dbFile), at: new Date().toISOString(), copied, recordings, conflicts }, null, 2));
  return { copied, skipped, conflicts, recordings, record };
}

// The copies whose file is not at its new path.
export const missing = entries => entries.filter(e => !fs.existsSync(e.dst));

// Puts the old recording values back. Deletes nothing.
export function rollback(conn, recordFile) {
  const r = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
  const set = conn.prepare('UPDATE radar_items SET recording = ? WHERE id = ? /* every brand */');
  conn.exec('BEGIN');
  try { for (const x of r.recordings || []) set.run(x.recording, x.id); conn.exec('COMMIT'); } catch (e) { conn.exec('ROLLBACK'); throw e; }
  return { restored: (r.recordings || []).length, left: (r.copied || []).map(c => c.dst) };
}

function args(argv) {
  const out = { from: DATA_FROM, to: BRANDS_DIR };
  const value = (a, i) => { const v = argv[i]; if (!v || v.startsWith('--')) throw new Error(`${a} needs a value.`); return v; };
  const modes = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--db') out.db = value(a, ++i);
    else if (a === '--from') out.from = path.resolve(value(a, ++i));
    else if (a === '--to') out.to = path.resolve(value(a, ++i));
    else if (['--dry-run', '--apply', '--check'].includes(a)) modes.push(a.slice(2));
    else if (a === '--rollback') { modes.push('rollback'); out.record = value(a, ++i); }
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.db) throw new Error('Say which database with --db <file>. Try a copy of the live one first.');
  if (modes.length !== 1) throw new Error('Pick one: --dry-run, --apply, --check or --rollback <record.json>.');
  out.mode = modes[0];
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = args(process.argv.slice(2));
    if (!fs.existsSync(o.db)) throw new Error(`No database at ${o.db}.`);
    const conn = new DatabaseSync(o.db, { readOnly: o.mode === 'dry-run' || o.mode === 'check' });
    try {
      if (o.mode === 'rollback') {
        const r = rollback(conn, o.record);
        console.log(`Restored ${r.restored} recording value${r.restored === 1 ? '' : 's'}. Left in place, ${r.left.length} copied file${r.left.length === 1 ? '' : 's'}:`);
        for (const f of r.left) console.log(`  ${f}`);
      } else {
        const entries = plan(conn, { from: o.from, to: o.to });
        if (o.mode === 'dry-run') {
          for (const e of entries) console.log(`${e.src} -> ${e.dst} (${e.why})`);
          console.log(`Would copy ${entries.length} file${entries.length === 1 ? '' : 's'}; ${missing(entries).length} not at their new path yet.`);
        } else if (o.mode === 'check') {
          const m = missing(entries);
          for (const e of m.slice(0, 50)) console.log(`missing: ${e.dst} (${e.why})`);
          console.log(`${m.length} missing of ${entries.length}.`);
          if (m.length) process.exitCode = 1;
        } else {
          const r = apply(conn, entries, { dbFile: o.db });
          console.log(`Copied ${r.copied.length}, already there ${r.skipped}, conflicts ${r.conflicts.length}; rewrote ${r.recordings.length} recording value${r.recordings.length === 1 ? '' : 's'}. Record: ${r.record}`);
          if (r.conflicts.length) process.exitCode = 1;
        }
      }
    } finally { conn.close(); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
