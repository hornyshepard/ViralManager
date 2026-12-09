// Applies approved Brand brain proposals (system/BRAND-BRAIN-PROPOSAL.json or .md) to a rulebook database.
// It works like the Brand brain's Save (routes/brand.js): it fills the text and the YES and NO examples,
// then makes a new rulebook version, as db.snapshotBrand does. It takes a backup first.
//
// Run from the engine folder:
//   node scripts/brand-apply.js --db <file> --brand <slug> --approve 4,11,25 [--from <proposal.json|.md>] [--by <name>] [--dry-run] [--force]
//
// --db       the database to change. Required, so the live one (data/engine.db) is never changed by accident.
// --brand    the brand's slug, whose rulebook it changes. Required.
// --approve  the row ids the brand owner approved, or "all". They get status "ok". The other proposed rows get "to confirm".
//            A row that is already "ok" or "fixed" changes only when it is approved, and it keeps its status.
// --from     the proposal file. Default: ../system/BRAND-BRAIN-PROPOSAL.json.
// --by       the user the new version is saved under (users.name). Default: none, as a migration does.
// --dry-run  prints the plan and changes nothing.
// --force    also applies rows whose text changed in the Brand brain after the proposal was written.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brandIdOf } from './brand-arg.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FROM = path.resolve(HERE, '../../system/BRAND-BRAIN-PROPOSAL.json');
const LOCKED = ['ok', 'fixed'];
const MAX = 2000; // the Save route's limit for the text and each example

// The markdown has one "### Row <id> · <section>" block per row, with fenced text blocks for the current text,
// the proposed text, YES and NO. "**Proposed text:** unchanged." keeps the current text.
export function parseMarkdown(md) {
  const blocks = md.split(/^### Row (\d+) · (.+)$/m);
  const fenced = (body, label) => body.match(new RegExp(`\\*\\*${label}\\*\\*\\n\\n\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``))?.[1];
  const rows = [];
  for (let i = 1; i < blocks.length; i += 3) {
    const id = Number(blocks[i]), section = blocks[i + 1].trim(), body = blocks[i + 2];
    const unchanged = /\*\*Proposed text:\*\* unchanged\./.test(body);
    rows.push({ id, section, current: fenced(body, 'Current text'), rule: unchanged ? null : fenced(body, 'Proposed text') ?? null,
      yes: fenced(body, 'YES') ?? '', no: fenced(body, 'NO') ?? '' });
  }
  return rows;
}

export function loadProposals(file) {
  const text = fs.readFileSync(file, 'utf8');
  const rows = file.endsWith('.md') ? parseMarkdown(text) : JSON.parse(text).rows;
  if (!Array.isArray(rows) || !rows.length) throw new Error(`No proposals found in ${file}.`);
  for (const r of rows) {
    for (const k of ['rule', 'yes', 'no']) if (r[k] != null && String(r[k]).length > MAX) throw new Error(`Row ${r.id}: ${k} is longer than ${MAX} characters.`);
  }
  return rows;
}

// What would change, row by row. Nothing is written here.
export function plan(conn, proposals, { approve = [], force = false, brand } = {}) {
  const all = approve.includes('all');
  const ids = new Set(proposals.map(p => p.id));
  const unknown = all ? [] : approve.filter(a => !ids.has(Number(a)));
  if (unknown.length) throw new Error(`Not in the proposal: ${unknown.join(', ')}. Nothing was changed.`);
  const approved = new Set(all ? [...ids] : approve.map(Number));
  return proposals.map(p => {
    const row = conn.prepare('SELECT * FROM brand_rules WHERE id = ? AND brand_id = ?').get(p.id, brand);
    if (!row) return { id: p.id, section: p.section, skip: 'no such row' };
    if (row.section !== p.section && !force) return { id: p.id, section: p.section, skip: `the section is now "${row.section}"` };
    const ok = approved.has(p.id), locked = LOCKED.includes(row.status);
    if (locked && !ok) return { id: p.id, section: row.section, skip: `already "${row.status}"; it changes only when approved` };
    const rule = p.rule ?? row.rule;
    if (p.rule != null && p.current != null && row.rule !== p.current && !force) {
      return { id: p.id, section: row.section, skip: 'its text changed after the proposal was written (use --force to apply anyway)' };
    }
    return { id: p.id, section: row.section, rule, yes: p.yes ?? row.yes_example, no: p.no ?? row.no_example,
      status: locked ? row.status : ok ? 'ok' : 'to confirm', from: row.status, textChanged: rule !== row.rule };
  });
}

// The same rows and order as db.snapshotBrand, so the version history reads the same.
export function snapshot(conn, brand, userId = null) {
  const rules = conn.prepare('SELECT section, rule, yes_example, no_example, status FROM brand_rules WHERE brand_id = ? ORDER BY position').all(brand);
  return Number(conn.prepare('INSERT INTO brand_versions (brand_id, snapshot, created_by) VALUES (?, ?, ?)').run(brand, JSON.stringify(rules), userId).lastInsertRowid);
}

export function backup(conn, dbFile, now = new Date()) {
  const dir = path.join(path.dirname(path.resolve(dbFile)), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  // Not the daily pattern (engine-YYYY-MM-DD.db), so the scheduler never prunes it.
  const file = path.join(dir, `engine-before-brand-apply-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  conn.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

export function apply(dbFile, proposals, { brand, approve = [], by = null, dryRun = false, force = false } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    if (!conn.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'brand_rules'`).get()) throw new Error(`${dbFile} has no rulebook.`);
    const brandId = brandIdOf(conn, brand);
    const steps = plan(conn, proposals, { approve, force, brand: brandId });
    const userId = by ? conn.prepare('SELECT id FROM users WHERE name = ?').get(by)?.id : null;
    if (by && !userId) throw new Error(`No user called "${by}".`);
    const todo = steps.filter(s => !s.skip);
    if (dryRun || !todo.length) return { steps, version: null, backup: null };
    const file = backup(conn, dbFile);
    conn.exec('BEGIN');
    try {
      const update = conn.prepare('UPDATE brand_rules SET rule = ?, yes_example = ?, no_example = ?, status = ? WHERE id = ? AND brand_id = ?');
      for (const s of todo) update.run(s.rule, s.yes, s.no, s.status, s.id, brandId);
      const version = snapshot(conn, brandId, userId);
      conn.exec('COMMIT');
      return { steps, version, backup: file };
    } catch (e) {
      conn.exec('ROLLBACK');
      throw e;
    }
  } finally {
    conn.close();
  }
}

function args(argv) {
  const out = { approve: [], dryRun: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--force') out.force = true;
    else if (['--db', '--brand', '--from', '--by', '--approve'].includes(a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`);
      if (a === '--approve') out.approve.push(...v.split(',').map(s => s.trim()).filter(Boolean));
      else out[a.slice(2)] = v;
    } else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.db) throw new Error('Say which database with --db <file>. The live one is data/engine.db; try a copy first.');
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  const from = o.from ? path.resolve(o.from) : DEFAULT_FROM;
  const res = apply(path.resolve(o.db), loadProposals(from), { brand: o.brand, approve: o.approve, by: o.by, dryRun: o.dryRun, force: o.force });
  for (const s of res.steps) {
    console.log(s.skip ? `#${s.id} ${s.section}: skipped, ${s.skip}.`
      : `#${s.id} ${s.section}: ${s.from} → ${s.status}${s.textChanged ? ', new text' : ''}, examples filled.`);
  }
  if (o.dryRun) console.log('Dry run: nothing was changed.');
  else if (res.version) console.log(`Saved as rulebook version ${res.version}. Backup: ${res.backup}`);
  else console.log('Nothing to apply.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
