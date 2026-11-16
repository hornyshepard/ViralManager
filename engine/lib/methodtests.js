// The content method's tests as proposed experiments (method/TESTS.md, 12 Oct 2026). Where the sources of the method
// disagree, a small test settles it, and its result becomes a precedent on a test card (method/templates/15-test-card.md):
// what we tried, on which pieces, how it went, how strong that makes it. Nothing here is a rule, and nothing here pays:
// a test runs only after the team's yes, and recording its result costs nothing.
//
// - parseTests(markdown): the table in TESTS.md, read by its column names, so a reordered or extra column still reads.
//   TESTS.md stays the one source of truth; there is no second copy to keep in step.
// - seed(): each test becomes a precedent of kind `method_test` (its value is "T08"), Open until someone tries it.
//   Safe to run again: nothing is added twice, and a strength or a result is never touched (precedents.propose).
//   It runs by hand (npm run method:tests), never by itself on the live database.
// - list(): the tests with their state, their notes and their results, for the Brand brain's Tests group.
// - recordResult(): a person writes what came out (precedents.record, as evidence with the source 'result') and sets
//   the strength (precedents.setStrength). Vetto never sets a strength by itself.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { one, all, tx } from './db.js';
import { B } from './brand-context.js';
import * as precedents from './precedents.js';

export const KIND = 'method_test';
// The method folder sits next to engine/ (ENGINE_METHOD_DIR for a test's own copy).
export const methodDir = () => process.env.ENGINE_METHOD_DIR || path.resolve(ROOT, '..', 'method');

// The test card's own words for the four strengths (method/templates/15-test-card.md): worked, being tested, did not
// work; and a test nobody has run yet.
export const STATES = { open: 'Untried', experiment: 'Being tested', strong: 'Worked', didnt_work: "Didn't work" };
// What a person may set with a result (a result means it is no longer untried).
export const RESULT_STRENGTHS = ['experiment', 'strong', 'didnt_work'];
export const NEXT = { follow: 'Follow it', adapt: 'Adapt it', break: 'Break it on purpose' };
// The notes' status words (method/tools/lint-notes.mjs), as INDEX.md says them.
const NOTE_STATUS = { converged: 'converged', 'single-source': 'one source', contested: 'contested', ours: 'ours', 'time-sensitive': 'dated' };

// ---------------------------------------------------------------- reading TESTS.md
// One table row's cells. A pipe written as \| stays inside its cell.
function cells(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim());
}
const separator = cs => cs.length > 1 && cs.every(c => /^:?-{2,}:?$/.test(c));
const COLUMNS = [['id', /^(#|no\.?|id|test)$/i], ['question', /^question\b/i], ['change', /^(what (we )?)?change/i],
  ['notes', /^notes?\b/i], ['cost', /^cost\b/i]];
// Markdown out of a cell: **bold**, `code`, [text](link), [[note]].
const plain = s => String(s ?? '').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/(\*\*|__|`)/g, '').replace(/\s+/g, ' ').trim();
const noteIds = s => [...new Set(String(s ?? '').split(/[,;]/).map(x => plain(x).replace(/\.md$/i, '')).filter(Boolean))];
function costOf(s) {
  const t = plain(s);
  const m = /(\d+(?:[.,]\d+)?)/.exec(t);
  if (m) return Number(m[1].replace(',', '.'));
  return /^(free|none|no cost|-|—)$/i.test(t) ? 0 : null;
}
export const keyOf = id => `T${String(id).padStart(2, '0')}`;

// The tests table and the order "if money is tight". Throws when the table is missing or a row cannot be read, so a
// broken TESTS.md is said out loud instead of showing fewer tests.
//   → { tests: [{ id: '08', key: 'T08', question, change, notes: [ids], cost, needsYes }], order: ['T08', ...] }
export function parseTests(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  let at = -1;
  let map = null;
  for (let i = 0; i < lines.length - 1 && at < 0; i++) {
    if (!lines[i].includes('|')) continue;
    const head = cells(lines[i]);
    const m = Object.fromEntries(COLUMNS.map(([k, re]) => [k, head.findIndex(h => re.test(plain(h)))]));
    if (m.id >= 0 && m.question >= 0 && separator(cells(lines[i + 1]))) { at = i + 2; map = m; }
  }
  if (!map) throw new Error('TESTS.md has no table with a "#" and a "Question" column.');
  const tests = [];
  // The table ends at the first line that is not a row (a blank line, a paragraph); outer pipes are optional.
  for (let i = at; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) {
    const cs = cells(lines[i]);
    const get = k => (map[k] >= 0 ? cs[map[k]] ?? '' : '');
    const raw = plain(get('id')).replace(/^T/i, '');
    if (!raw && cs.every(c => !c)) continue;
    if (!/^\d{1,3}$/.test(raw)) throw new Error(`TESTS.md line ${i + 1}: "${get('id')}" is not a test number.`);
    const id = raw.padStart(2, '0');
    if (tests.some(t => t.id === id)) throw new Error(`TESTS.md line ${i + 1}: test ${id} is there twice.`);
    const question = plain(get('question'));
    if (!question) throw new Error(`TESTS.md line ${i + 1}: test ${id} has no question.`);
    // Every test waits for the team's yes: the paid ones for the money, the free ones (accounts, posting) for the team.
    tests.push({ id, key: keyOf(id), question, change: plain(get('change')), notes: noteIds(get('notes')), cost: costOf(get('cost')), needsYes: true });
  }
  if (!tests.length) throw new Error('The tests table in TESTS.md has no rows.');
  const tight = /order if money is tight[^:]*:\**\s*([^\n]*)/i.exec(markdown)?.[1] || '';
  const order = [...new Set((tight.match(/\b\d{1,3}\b/g) || []).map(keyOf))].filter(k => tests.some(t => t.key === k));
  return { tests, order };
}

// TESTS.md, read again only when it changes.
let cache = { sig: null, value: null };
export function read() {
  const file = path.join(methodDir(), 'TESTS.md');
  let st;
  try { st = fs.statSync(file); } catch { return { tests: [], order: [], error: 'method/TESTS.md is not here.' }; }
  const sig = `${file}:${st.mtimeMs}:${st.size}`;
  if (cache.sig !== sig) {
    try { cache = { sig, value: { ...parseTests(fs.readFileSync(file, 'utf8')), error: null } }; } catch (e) { cache = { sig, value: { tests: [], order: [], error: e.message } }; }
  }
  return cache.value;
}

// ---------------------------------------------------------------- the notes a test feeds
const walk = dir => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.md') ? [path.join(dir, e.name)] : []));
  } catch { return []; }
};
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { meta: {}, body: text.trim() };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) { const i = line.indexOf(':'); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  return { meta, body: m[2].trim() };
}
// Every note (notes/<stage>/<id>.md) and playbook (playbooks/P02-….md) by its id; read again when a file changes.
let notesCache = { sig: null, map: new Map() };
function notesIndex() {
  const dir = methodDir();
  const files = [...walk(path.join(dir, 'notes')), ...walk(path.join(dir, 'playbooks'))];
  const sig = files.map(f => { try { return `${f}:${fs.statSync(f).mtimeMs}`; } catch { return f; } }).join('|');
  if (notesCache.sig === sig) return notesCache.map;
  const map = new Map();
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const playbook = /[\\/]playbooks[\\/]/.test(f);
    const { meta, body } = frontmatter(text);
    const id = playbook ? /^(P\d+)/i.exec(path.basename(f))?.[1]?.toUpperCase() : meta.id || path.basename(f, '.md');
    if (!id) continue;
    const title = playbook ? (/^#\s+(?:P\d+\.?\s*)?(.+)$/m.exec(body)?.[1] || id) : meta.title || id;
    map.set(id, { id, title: title.trim(), status: NOTE_STATUS[meta.status] || meta.status || (playbook ? 'playbook' : ''), stage: meta.stage || (playbook ? 'playbook' : ''),
      file: path.relative(dir, f), body: playbook ? body.replace(/^#\s+.+\n?/, '').trim() : body, links: String(meta.links || '').split(',').map(x => x.trim()).filter(Boolean) });
  }
  notesCache = { sig, map };
  return map;
}
// One note by its id, or null when the method has no such note (the page still shows the id, without a link).
export const note = id => notesIndex().get(String(id ?? '').trim()) || null;

// ---------------------------------------------------------------- the database
// SEED the tests as proposed experiments. dryRun says what it would do and writes nothing.
//   → { tests, added: [keys], changed: [keys], kept: [keys], error }
export function seed({ dryRun = false } = {}) {
  const r = read();
  const out = { tests: r.tests.length, added: [], changed: [], kept: [], error: r.error };
  if (r.error) return out;
  const go = () => {
    for (const t of r.tests) {
      const description = describe(t);
      if (dryRun) {
        const row = one('SELECT description FROM precedents WHERE brand_id = ? AND kind = ? AND value = ?', B(), KIND, t.key);
        out[!row ? 'added' : row.description === description ? 'kept' : 'changed'].push(t.key);
        continue;
      }
      const p = precedents.propose({ kind: KIND, value: t.key, description, source: 'proposal' });
      out[p.added ? 'added' : p.changed ? 'changed' : 'kept'].push(t.key);
    }
  };
  if (dryRun) go(); else tx(go);
  return out;
}
// The precedent's own line: the question and what changes (the page reads the rest from TESTS.md).
const describe = t => `${t.question}${t.change ? ` Change: ${t.change}` : ''}`.slice(0, 300);

// A result, as the card has it, kept in the evidence's note one field a line.
const FIELDS = [['tried', 'Tried', 140], ['pieces', 'Pieces', 100], ['result', 'Result', 180], ['cost', 'Cost', 20], ['next', 'Next', 24]];
const oneLine = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function noteOf(card) {
  return FIELDS.map(([k, label, n]) => [label, oneLine(card[k], n)]).filter(([, v]) => v).map(([label, v]) => `${label}: ${v}`).join('\n');
}
export function cardOf(note) {
  const out = {};
  for (const line of String(note ?? '').split('\n')) {
    const m = /^(\w+):\s?(.*)$/.exec(line);
    const f = m && FIELDS.find(([, label]) => label === m[1]);
    if (f) out[f[0]] = m[2]; else if (line.trim()) out.result = [out.result, line.trim()].filter(Boolean).join(' ');
  }
  return out;
}

// RECORD what a test showed (a person, from the Brand brain). Writes the evidence (precedents.record, source 'result')
// and the strength this person chose; the precedent is proposed first if the seed has not run.
//   recordResult({ test: 'T08', tried, pieces, result, cost, next, strength: 'experiment' | 'strong' | 'didnt_work', userId })
export function recordResult({ test, tried = '', pieces = '', result = '', cost = '', next = '', strength, userId = null } = {}) {
  const t = read().tests.find(x => x.key === String(test ?? '').toUpperCase());
  if (!t) throw new Error('This test is not in method/TESTS.md.');
  if (!oneLine(result, 180)) throw new Error('Say how it came out.');
  if (!RESULT_STRENGTHS.includes(strength)) throw new Error('Choose how strong it is: being tested, worked or didn\'t work.');
  const spent = String(cost ?? '').trim();
  if (spent && !/^\d+(?:[.,]\d+)?$/.test(spent)) throw new Error('The cost is a number of USD, such as 1.08.');
  const card = { tried: tried || t.change, pieces, result, cost: spent ? `${Number(spent.replace(',', '.'))} USD` : '', next: NEXT[next] || '' };
  return tx(() => {
    const p = precedents.propose({ kind: KIND, value: t.key, description: describe(t), source: 'proposal' });
    precedents.record({ kind: KIND, value: t.key, source: 'result', note: noteOf(card), userId });
    const set = precedents.setStrength(p.id, strength, userId);
    return { test: t.key, precedent: p.id, strength, changed: set };
  });
}

// ---------------------------------------------------------------- for the page
// The tests in TESTS.md's order, each with its state and results (newest first), and its notes; `gone`: precedents of a
// test no longer in TESTS.md (kept, with their results).
export function list() {
  const r = read();
  const heads = all('SELECT * FROM precedents WHERE brand_id = ? AND kind = ? ORDER BY id', B(), KIND);
  const ev = heads.length ? all(`SELECT e.*, u.name AS by_name FROM precedent_evidence e LEFT JOIN users u ON u.id = e.recorded_by
    WHERE e.brand_id = ? AND e.precedent_id IN (${heads.map(() => '?').join(', ')}) ORDER BY e.id DESC`, B(), ...heads.map(h => h.id)) : [];
  const shape = h => {
    const strength = h?.strength || 'open';
    return { precedentId: h?.id ?? null, seeded: Boolean(h), strength, state: STATES[strength] || strength, setAt: h?.set_at || null,
      results: h ? ev.filter(e => e.precedent_id === h.id).map(e => ({ ...cardOf(e.note), by: e.by_name || null, at: e.created_at, source: e.source })) : [] };
  };
  const tests = r.tests.map(t => ({ ...t, ...shape(heads.find(h => h.value === t.key)), priority: r.order.indexOf(t.key) + 1 || null,
    notes: t.notes.map(id => { const n = note(id); return { id, title: n?.title || null, status: n?.status || null, found: Boolean(n) }; }) }));
  const gone = heads.filter(h => !r.tests.some(t => t.key === h.value)).map(h => ({ key: h.value, description: h.description, ...shape(h) }));
  return { tests, order: r.order, gone, error: r.error, total: r.tests.reduce((s, t) => s + (t.cost || 0), 0) };
}
// Which tests feed a note (for the note's page).
export const feeding = id => read().tests.filter(t => t.notes.includes(id)).map(t => t.key);
