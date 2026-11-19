// Adds the audience context sheets (system/AUDIENCE-CONTEXT.json: Jane, Nico, Andrew and the public of the four
// October accounts) to a Brand brain as suggestions, one per sheet: a new entry "Audience context: …" in "Who we talk
// to". It writes no entry: each sheet waits in Review until the owner uses, edits or dismisses it (lib/proposals.js); a
// used one is an experiment and reaches a prompt only through lib/audience.js contextFor(). Run it again and it adds
// nothing twice; a sheet already in the Brand brain, or suggested before (waiting, used or dismissed), is skipped.
//
// Run from the engine folder:
//   node scripts/audience-context.js --db <file> --brand <slug> --dry-run     lists what it would add; changes nothing
//   node scripts/audience-context.js --db <file> --brand <slug> --apply       makes a backup of the database, then adds them
//
// --db     the database. Required, so the live one (data/engine.db) is never changed by accident.
// --brand  the brand's slug, whose Brand brain gets the suggestions. Required.
// --from   the sheets. Default: ../system/AUDIENCE-CONTEXT.json.
// Free: no Claude call, no other call.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brandIdOf } from './brand-arg.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FROM = path.resolve(HERE, '../../system/AUDIENCE-CONTEXT.json');
const PREFIX = /^audience context:\s*\S/i;
const FIELD = /^(Who|Week|Watch|Listen|Scroll|Words|Cringe|Food|Saves):\s*\S/;
const MAX = 2000; // the Brand brain's limit for an entry's text and each example

export function loadSheets(file = DEFAULT_FROM) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = j.rows || [];
  if (!rows.length) throw new Error(`No sheets in ${file}.`);
  for (const r of rows) {
    if (!PREFIX.test(String(r.section || ''))) throw new Error(`"${r.section}": a sheet's name starts with "Audience context: ".`);
    const lines = String(r.text || '').split('\n').filter(l => l.trim());
    if (!lines.some(l => /^Who:\s*\S/.test(l))) throw new Error(`${r.section}: a sheet starts from "Who:".`);
    const odd = lines.filter(l => !FIELD.test(l) && !/^\(Source:/.test(l));
    if (odd.length) throw new Error(`${r.section}: a line in no field: "${odd[0].slice(0, 40)}".`);
    for (const k of ['text', 'yes', 'no']) if (String(r[k] || '').length > MAX) throw new Error(`${r.section}: ${k} is longer than ${MAX} characters.`);
  }
  const names = rows.map(r => r.section.trim().toLowerCase());
  if (new Set(names).size !== names.length) throw new Error('Two sheets have the same name.');
  return { source: String(j.source || 'vetto-brand').slice(0, 80), why: String(j.why || ''), rows };
}

const hasTable = (conn, t) => Boolean(conn.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t));

// What would be added, sheet by sheet. Nothing is written here.
export function plan(conn, { rows }, brand) {
  return rows.map(r => {
    const section = r.section.trim();
    if (conn.prepare('SELECT id FROM brand_rules WHERE brand_id = ? AND lower(trim(section)) = lower(?)').get(brand, section)) return { section, skip: 'already in the Brand brain' };
    const before = conn.prepare('SELECT status FROM brand_proposals WHERE brand_id = ? AND rule_id IS NULL AND lower(trim(section)) = lower(?) ORDER BY id DESC LIMIT 1').get(brand, section);
    if (before) return { section, skip: before.status === 'pending' ? 'already waiting in Review' : `suggested before (${before.status})` };
    return { section, row: r, words: r.text.trim().split(/\s+/).length };
  });
}

export function backup(conn, dbFile, now = new Date()) {
  const dir = path.join(path.dirname(path.resolve(dbFile)), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  let file = path.join(dir, `engine-before-audience-context-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  for (let n = 2; fs.existsSync(file); n++) file = file.replace(/(-\d+)?\.db$/, `-${n}.db`);
  conn.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

export function apply(dbFile, sheets, { brand, dryRun = false } = {}) {
  if (!fs.existsSync(dbFile)) throw new Error(`No database at ${dbFile}.`);
  const conn = new DatabaseSync(dbFile);
  try {
    for (const t of ['brand_rules', 'brand_proposals']) if (!hasTable(conn, t)) throw new Error(`${dbFile} has no ${t}: start the app on it once first.`);
    const brandId = brandIdOf(conn, brand);
    const steps = plan(conn, sheets, brandId);
    const todo = steps.filter(s => !s.skip);
    if (dryRun || !todo.length) return { steps, added: 0, backup: null };
    const file = backup(conn, dbFile);
    conn.exec('BEGIN');
    try {
      const add = conn.prepare(`INSERT INTO brand_proposals (brand_id, rule_id, section, text, yes_example, no_example, why, evidence, source)
        VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`);
      for (const { row: r } of todo) {
        add.run(brandId, r.section.trim(), r.text.trim(), String(r.yes || '').trim(), String(r.no || '').trim(), sheets.why.slice(0, 1000),
          String(r.evidence || '').slice(0, 1000), sheets.source);
      }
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
  const out = { dryRun: false, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--apply') out.apply = true;
    else if (['--db', '--brand', '--from'].includes(a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`);
      out[a.slice(2)] = v;
    } else throw new Error(`Unknown option: ${a}`);
  }
  if (out.dryRun === out.apply) throw new Error('Pick one: --dry-run or --apply.');
  if (!out.db) throw new Error('Say which database with --db <file>. The live one is data/engine.db; try a copy first.');
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  const res = apply(path.resolve(o.db), loadSheets(o.from ? path.resolve(o.from) : DEFAULT_FROM), { brand: o.brand, dryRun: o.dryRun });
  for (const s of res.steps) console.log(s.skip ? `${s.section}: skipped, ${s.skip}.` : `${s.section}: to suggest (${s.words} words)`);
  if (o.dryRun) console.log('Dry run: nothing was changed.');
  else if (res.added) console.log(`Added ${res.added} suggestion${res.added === 1 ? '' : 's'}; they wait in Review on the Brand brain. Backup: ${res.backup}`);
  else console.log('Nothing to add.');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
