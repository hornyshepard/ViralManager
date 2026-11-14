// The skills test: one sprint written with and without the skill system, then voted blind by the panel and the team.
// Every side gets the same rulebook, sprint, Radar saves, test evidence and base instructions. Only the skill system
// differs: the slip-box (the team's writing rules, creative/) and the ADC knowledge base (the 17 skills).
// Voters see one item at a time, in their own order, with no side shown, and answer the Gate 2 question.
// The sides are shown only once the vote is closed, like the pre-score before Gate 1.
import crypto from 'node:crypto';
import { db, one, all, run, tx, json, addColumn, brandText } from './db.js';
import { B } from './brand-context.js';
import * as claude from './claude.js';
import * as jobs from './jobs.js';
import * as trace from './trace.js';
import { lint, LINE_MAX_WORDS } from './copylint.js';
import * as swaptest from './swaptest.js';

db.exec(`
CREATE TABLE IF NOT EXISTS skill_tests (
  id INTEGER PRIMARY KEY, sprint_id INTEGER NOT NULL REFERENCES sprints(id), task TEXT NOT NULL, arms TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 1, hours INTEGER NOT NULL DEFAULT 48, status TEXT NOT NULL DEFAULT 'pending', stage TEXT, error TEXT,
  closes_at TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, closed_at TEXT
);
CREATE TABLE IF NOT EXISTS skill_test_items (
  id INTEGER PRIMARY KEY, test_id INTEGER NOT NULL REFERENCES skill_tests(id), arm TEXT NOT NULL, run INTEGER NOT NULL,
  kind TEXT NOT NULL, text TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}', flags TEXT NOT NULL DEFAULT '[]',
  kb_refs TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS skill_test_votes (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES skill_test_items(id), user_id INTEGER, panel_member_id INTEGER,
  vote INTEGER NOT NULL, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (item_id, user_id), UNIQUE (item_id, panel_member_id)
);`);
addColumn('skill_test_items', 'swap_test', 'TEXT');   // the swap test's verdict (lib/swaptest.js); NULL = not checked
const log = (...a) => console.log('[skills test]', ...a);

export const ARMS = {
  none: { label: 'Without skills', help: 'the rulebook, the sprint and the Radar only', playbook: false, kb: false },
  playbook: { label: 'Slip-box only', help: 'plus the slip-box, the team\'s writing rules', playbook: true, kb: false },
  full: { label: 'With skills', help: 'plus the slip-box and the ADC knowledge base (the 17 skills)', playbook: true, kb: true },
};
export const SETS = { two: ['none', 'full'], three: ['none', 'playbook', 'full'] };
export const TASKS = { lines: 'lines', concepts: 'concepts' };
export const FAMILY_LABELS = { campaign: 'Campaign line', end_card: 'End card', caption_opener: 'Caption opener' };

export const get = id => one('SELECT * FROM skill_tests WHERE id = ? AND brand_id = ?', id, B());
export const forSprint = sprintId => all('SELECT * FROM skill_tests WHERE sprint_id = ? AND brand_id = ? ORDER BY id DESC', sprintId, B());
export const running = () => one(`SELECT id FROM skill_tests WHERE brand_id = ? AND status = 'pending' LIMIT 1`, B());

export function create(sprintId, { task, set, runs, hours }, userId) {
  const arms = SETS[set] || SETS.two;
  const t = TASKS[task] ? task : 'lines';
  const id = Number(run(`INSERT INTO skill_tests (brand_id, sprint_id, task, arms, runs, hours, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    B(), sprintId, t, JSON.stringify(arms), Math.min(3, Math.max(1, Number(runs) || 1)), Math.min(168, Math.max(1, Number(hours) || 48)), userId).lastInsertRowid);
  jobs.spawn(generate(id));
  return id;
}

// One generation per side and run, one at a time, so the times are comparable. The order flips every run.
export async function generate(testId) {
  const t = get(testId);
  const sprint = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', t.sprint_id, B());
  const arms = json(t.arms, []);
  const steps = [];
  for (let r = 1; r <= t.runs; r++) for (const arm of (r % 2 ? arms : [...arms].reverse())) steps.push([r, arm]);
  try {
    for (const [i, [r, arm]] of steps.entries()) {
      run('UPDATE skill_tests SET stage = ? WHERE id = ? AND brand_id = ?', `writing ${i + 1} of ${steps.length} (${t.task})`, testId, B());
      const inputs = await jobs.sprintInputs(sprint, { purpose: t.task, skills: ARMS[arm] });
      const list = await trace.context(jobs.traceFor(t.task, inputs, { arm, test_id: testId }), async () => {
        const out = t.task === 'lines' ? await claude.writeLines({ ...inputs, count: 12 }) : await claude.generateConcepts({ ...inputs, count: 12 });
        trace.finish({ kb_cited: out.flatMap(x => x.kb_refs || []), items: out.length });
        return out;
      });
      if (!list.length) throw new Error(`Claude wrote nothing for "${ARMS[arm].label}".`);
      tx(() => { for (const x of list) insertItem(testId, arm, r, t.task, x); });
    }
    run('UPDATE skill_tests SET stage = ? WHERE id = ? AND brand_id = ?', 'the swap test: could another brand post them?', testId, B());
    await swapCheck(testId, t.sprint_id);
    run(`UPDATE skill_tests SET status = 'voting', stage = NULL, closes_at = datetime('now', ?) WHERE id = ? AND brand_id = ?`, `+${t.hours} hours`, testId, B());
  } catch (e) {
    log(testId, e.message);
    run(`UPDATE skill_tests SET status = 'error', stage = NULL, error = ? WHERE id = ? AND brand_id = ?`, e.message, testId, B());
  }
}

function insertItem(testId, arm, r, task, x) {
  const line = task === 'lines';
  const text = line ? x.text : x.hook;
  const flags = line ? lint(text, { onScreen: x.family !== 'caption_opener', maxWords: LINE_MAX_WORDS[x.family] }) : lint(text, { onScreen: true });
  const { kb_refs, text: _t, hook: _h, ...detail } = x;
  run(`INSERT INTO skill_test_items (brand_id, test_id, arm, run, kind, text, detail, flags, kb_refs) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), testId, arm, r, line ? 'line' : 'concept', text, JSON.stringify(detail), JSON.stringify(flags), JSON.stringify(kb_refs || []));
}

// The swap test on every item of a test, once all sides are written: one judge for all of them, the sides mixed in
// a fixed shuffled order and nothing about who wrote what. Logged without a side, so each side's cost stays its own.
// A failed check leaves the items unchecked and the vote opens anyway.
async function swapCheck(testId, sprintId) {
  const order = i => crypto.createHash('sha1').update(`swap:${testId}:${i.id}`).digest('hex');
  const items = all('SELECT * FROM skill_test_items WHERE test_id = ? AND brand_id = ?', testId, B()).sort((a, b) => order(a).localeCompare(order(b)));
  try {
    const verdicts = await trace.context({ task: 'swap', sprint_id: sprintId, test_id: testId }, () => claude.swapTest(items.map(i => {
      const d = json(i.detail, {});
      return { kind: i.kind, text: i.text, format: d.format, mechanism: d.mechanism, family: d.family };
    }), brandText()));
    tx(() => items.forEach((i, k) => verdicts[k] && run('UPDATE skill_test_items SET swap_test = ? WHERE id = ? AND brand_id = ?', JSON.stringify(verdicts[k]), i.id, B())));
  } catch (e) { log(testId, 'swap test:', e.message); }
}

// Tests still generating when the app stopped cannot resume: they are marked, and can be deleted and run again. Runs at
// server start, for every brand; nothing is started again.
export function recover() {
  return Number(run(`UPDATE skill_tests SET status = 'error', stage = NULL, error = 'Interrupted by a restart. Delete it and run it again.' WHERE status = 'pending' /* every brand */`).changes);
}

export function remove(id) {
  tx(() => {
    run('DELETE FROM skill_test_votes WHERE brand_id = ? AND item_id IN (SELECT id FROM skill_test_items WHERE test_id = ? AND brand_id = ?)', B(), id, B());
    run('DELETE FROM skill_test_items WHERE test_id = ? AND brand_id = ?', id, B());
    run('DELETE FROM skill_tests WHERE id = ? AND brand_id = ?', id, B());
  });
}

// ---------------------------------------------------------------- voting
export function closeExpired() {
  run(`UPDATE skill_tests SET status = 'closed', closed_at = datetime('now') WHERE brand_id = ? AND status = 'voting' AND closes_at <= datetime('now')`, B());
}
export const close = id => run(`UPDATE skill_tests SET status = 'closed', closed_at = datetime('now') WHERE id = ? AND brand_id = ? AND status = 'voting'`, id, B());

// A voter is a team member (user_id) or a panel member (their personal link).
const who = v => (v.userId ? ['user_id', v.userId] : ['panel_member_id', v.memberId]);
// Each voter gets the items in an order of their own, so no side comes first for everyone.
const order = (key, id) => crypto.createHash('sha1').update(`${key}:${id}`).digest('hex');

export function nextItem(voter, { testId = null } = {}) {
  closeExpired();
  const [col, id] = who(voter);
  const items = all(`SELECT i.* FROM skill_test_items i JOIN skill_tests t ON t.id = i.test_id
                     WHERE t.brand_id = ? AND t.status = 'voting' ${testId ? 'AND t.id = ?' : ''}
                     AND i.id NOT IN (SELECT item_id FROM skill_test_votes WHERE brand_id = ? AND ${col} = ?)`, B(), ...(testId ? [testId, B(), id] : [B(), id]));
  items.sort((a, b) => order(`${col}:${id}`, a.id).localeCompare(order(`${col}:${id}`, b.id)));
  return { item: items[0] || null, left: items.length };
}

export function vote(itemId, voter, value, reason = '') {
  closeExpired();
  const item = one(`SELECT i.id FROM skill_test_items i JOIN skill_tests t ON t.id = i.test_id WHERE i.id = ? AND t.brand_id = ? AND t.status = 'voting'`, Number(itemId), B());
  if (!item) return false;
  run('INSERT OR IGNORE INTO skill_test_votes (brand_id, item_id, user_id, panel_member_id, vote, reason) VALUES (?, ?, ?, ?, ?, ?)',
    B(), item.id, voter.userId || null, voter.memberId || null, value ? 1 : 0, String(reason || '').slice(0, 300));
  return true;
}

// Shown while the vote is open: how far it is, nothing about the sides.
export function progress(testId) {
  const v = one(`SELECT COUNT(*) votes, COUNT(DISTINCT COALESCE('u' || v.user_id, 'p' || v.panel_member_id)) voters
                 FROM skill_test_votes v JOIN skill_test_items i ON i.id = v.item_id WHERE i.test_id = ? AND v.brand_id = ? AND i.brand_id = ?`, testId, B(), B());
  return { ...v, items: one('SELECT COUNT(*) n FROM skill_test_items WHERE test_id = ? AND brand_id = ?', testId, B()).n };
}

// ---------------------------------------------------------------- results
// Two-sided exact sign test: how likely a split this uneven would be if neither side were better.
export function signTest(wins, losses) {
  const n = wins + losses;
  if (!n) return null;
  let tail = 0, c = 1;
  for (let i = 0; i <= Math.min(wins, losses); i++) { if (i) c = c * (n - i + 1) / i; tail += c; }
  return Math.min(1, 2 * tail / 2 ** n);
}

export function results(testId) {
  const t = get(testId);
  const arms = json(t.arms, []);
  const items = all(`SELECT i.*, COUNT(v.id) n, COALESCE(SUM(v.vote), 0) yes FROM skill_test_items i
                     LEFT JOIN skill_test_votes v ON v.item_id = i.id AND v.brand_id = i.brand_id WHERE i.test_id = ? AND i.brand_id = ? GROUP BY i.id ORDER BY i.id`, testId, B())
    .map(i => ({ ...i, detail: json(i.detail, {}), flags: json(i.flags, []), kb_refs: json(i.kb_refs, []), swap_test: json(i.swap_test, null), share: i.n ? i.yes / i.n : null }));
  const votes = all(`SELECT v.*, i.arm FROM skill_test_votes v JOIN skill_test_items i ON i.id = v.item_id WHERE i.test_id = ? AND v.brand_id = ? AND i.brand_id = ?`, testId, B(), B());
  const gen = trace.summary({ testId });
  const byArm = arms.map(arm => {
    const its = items.filter(i => i.arm === arm);
    const vs = votes.filter(v => v.arm === arm);
    const g = gen.filter(x => x.arm === arm);
    return {
      arm, ...ARMS[arm], items: its.length, votes: vs.length, yes: vs.filter(v => v.vote).length,
      share: vs.length ? vs.filter(v => v.vote).length / vs.length : null,
      flagged: its.filter(i => i.flags.length).length, swap: swaptest.rate(its.map(i => i.swap_test)),
      cited: its.length ? its.reduce((a, i) => a + i.kb_refs.length, 0) / its.length : 0,
      generations: g.reduce((a, x) => a + x.n, 0), ms: g[0]?.ms ?? null, cost: g[0]?.cost ?? null,
      input: g[0]?.input ?? null, output: g[0]?.output ?? null,
    };
  });
  // Each voter counts once per pair of sides: did they say yes more often to one side? One person's many votes are still one person.
  // A panel member whose data was deleted leaves anonymous votes, which cannot be paired and are left out here.
  const voters = new Map();
  for (const v of votes) {
    const key = v.user_id ? `u${v.user_id}` : v.panel_member_id ? `p${v.panel_member_id}` : null;
    if (!key) continue;
    const s = voters.get(key) || voters.set(key, {}).get(key);
    const a = (s[v.arm] ||= { n: 0, yes: 0 });
    a.n++; a.yes += v.vote;
  }
  const pairs = [];
  for (let i = arms.length - 1; i > 0; i--) for (let j = i - 1; j >= 0; j--) {
    const [a, b] = [arms[i], arms[j]];
    let wins = 0, losses = 0, ties = 0;
    for (const s of voters.values()) {
      if (!s[a]?.n || !s[b]?.n) continue;
      const d = s[a].yes / s[a].n - s[b].yes / s[b].n;
      if (d > 0) wins++; else if (d < 0) losses++; else ties++;
    }
    pairs.push({ a, b, wins, losses, ties, p: signTest(wins, losses) });
  }
  const top = items.filter(i => i.n).sort((x, y) => y.share - x.share || y.n - x.n).slice(0, 10);
  const judge = gen.filter(x => x.task === 'swap');
  const swapCost = { n: judge.reduce((a, x) => a + x.n, 0), total: judge.some(x => x.total === null) ? null : judge.reduce((a, x) => a + x.total, 0) };
  return { test: t, arms, items, byArm, pairs, voters: voters.size, top, gen, swapCost };
}
