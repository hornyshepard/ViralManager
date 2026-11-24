// Adds the short summaries (system/BRAND-BRAIN-SUMMARIES.json) to a Brand brain as suggestions, one per entry.
// It writes no entry: each summary waits in Review until the owner uses, edits or dismisses it (lib/proposals.js), and a
// used one only shows on the page; the prompts keep reading the full text. Run it again and it adds nothing twice.
//
// Run from the engine folder:
//   node scripts/brand-summaries.js --db <file> --brand <slug> [--from <summaries.json>] [--dry-run]
//
// --db       the database. Required, so the live one (data/engine.db) is never changed by accident. A backup comes first.
// --brand    the brand's slug, whose Brand brain gets the suggestions. Required.
// --from     the summaries. Default: ../system/BRAND-BRAIN-SUMMARIES.json.
// --dry-run  prints what it would add and changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brandIdOf } from './brand-arg.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FROM = path.resolve(HERE, '../../system/BRAND-BRAIN-SUMMARIES.json');
export const MAX_WORDS = 20;
const WHY = 'A short line for the page, from the entry\'s own text.';
const words = s => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;

export function loadSummaries(file = DEFAULT_FROM) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = j.rows || [];
  if (!rows.length) throw new Error(`No summaries in ${file}.`);
  for (const r of rows) if (!r.section || !String(r.summary || '').trim()) throw new Error('Each row needs a section and a summary.');
  const long = rows.filter(r => words(r.summary) > MAX_WORDS);
  if (long.length) throw new Error(`Longer than ${MAX_WORDS} words: ${long.map(r => r.section).join(', ')}.`);
  return { source: String(j.source || 'vetto-brand').slice(0, 80), rows };
}

const columns = (conn, table) => new Set(conn.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));

// What would be added, row by row. Nothing is written here.
export function plan(conn, { rows }, brand) {
  const hasKind = columns(conn, 'brand_proposals').has('kind');
  const hasSummary = columns(conn, 'brand_rules').has('summary');
  return rows.map(r => {
    const rule = conn.prepare('SELECT * FROM brand_rules WHERE brand_id = ? AND section = ? ORDER BY position LIMIT 1').get(brand, r.section);
    if (!rule) return { section: r.section, skip: 'no such entry' };
    if (hasSummary && rule.summary === r.summary) return { section: r.section, skip: 'already on the page' };
    if (hasKind && conn.prepare(`SELECT id FROM brand_proposals WHERE brand_id = ? AND kind = 'summary' AND rule_id = ? AND text = ?`).get(brand, rule.id, r.summary)) {
      return { section: r.section, skip: 'already suggested' };
    }
    return { section: r.section, ruleId: rule.id, summary: r.summary, words: words(r.summary) };
  });
}

export function backup(conn, dbFile, now = new Date()) {
  const dir = path.join(path.dirname(path.resolve(dbFile)), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `engine-before-brand-summaries-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  conn.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

export function apply(dbFile, summaries, { brand, dryRun = false } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    for (const t of ['brand_rules', 'brand_proposals']) {
      if (!conn.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t)) throw new Error(`${dbFile} has no ${t}: start the app on it once first.`);
    }
    const brandId = brandIdOf(conn, brand);
    const steps = plan(conn, summaries, brandId);
    const todo = steps.filter(s => !s.skip);
    if (dryRun || !todo.length) return { steps, added: 0, backup: null };
    const file = backup(conn, dbFile);
    conn.exec('BEGIN');
    try {
      // The same column the app adds at start (lib/proposals.js), for a database the new code has not opened yet.
      if (!columns(conn, 'brand_proposals').has('kind')) conn.exec('ALTER TABLE brand_proposals ADD COLUMN kind TEXT');
      const add = conn.prepare(`INSERT INTO brand_proposals (brand_id, rule_id, section, text, yes_example, no_example, why, evidence, source, kind)
        VALUES (?, ?, ?, ?, '', '', ?, ?, ?, 'summary')`);
      for (const s of todo) add.run(brandId, s.ruleId, s.section, s.summary, WHY, 'vetto-brand text proposal, 8 Oct 2026 (text.md 4.2).', summaries.source);
      conn.exec('COMMIT');
      return { steps, added: todo.length, backup: file };
    } catch (e) {
      conn.exec('ROLLBACK');
      throw e;
    }
  } finally {
    conn.close();
  }
}

function args(argv) {
  const out = { dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (['--db', '--brand', '--from'].includes(a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`);
      out[a.slice(2)] = v;
    } else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.db) throw new Error('Say which database with --db <file>. The live one is data/engine.db; try a copy first.');
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  const res = apply(path.resolve(o.db), loadSummaries(o.from ? path.resolve(o.from) : DEFAULT_FROM), { brand: o.brand, dryRun: o.dryRun });
  for (const s of res.steps) console.log(s.skip ? `${s.section}: skipped, ${s.skip}.` : `${s.section}: "${s.summary}" (${s.words} words)`);
  if (o.dryRun) console.log('Dry run: nothing was changed.');
  else if (res.added) console.log(`Added ${res.added} summary suggestion${res.added === 1 ? '' : 's'}; they wait in Review. Backup: ${res.backup}`);
  else console.log('Nothing to add.');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
