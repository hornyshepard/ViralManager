// The generation log from the terminal: what each Claude task costs and how long it takes, and one generation in full.
// Run from the engine folder:
//   npm run gen:report                          every task, by task, skills side and model, the swap test by side, then the last 15 generations
//   npm run gen:report -- --since 2026-10-05    only from that day (UTC)
//   npm run gen:report -- --test 3              one skills test
//   npm run gen:show -- 42                      one generation: tokens, cost, time, the notes offered and the notes cited
//   npm run gen:show -- 42 --prompt             the same, with the prompt Claude received
//   npm run gen:show -- 42 --response           the same, with Claude's answer before it was cleaned
import * as trace from '../lib/trace.js';
import * as kb from '../lib/knowledge.js';
import * as swaptest from '../lib/swaptest.js';
import { all, json } from '../lib/db.js';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const n = x => (x === null || x === undefined ? '–' : Math.round(x).toLocaleString('en'));
const table = (head, rows) => {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => (i ? String(c).padStart(w[i]) : String(c).padEnd(w[i]))).join('  ');
  console.log(line(head));
  console.log(w.map(x => '-'.repeat(x)).join('  '));
  rows.forEach(r => console.log(line(r)));
};

if (args[0] === 'show') {
  const g = trace.get(Number(args[1]));
  if (!g) { console.log(`No generation #${args[1]}. npm run gen:report lists the last ones.`); process.exit(1); }
  const offered = json(g.kb_offered, []);
  const cited = new Set(json(g.kb_cited, []));
  console.log(`#${g.id} · ${g.task}${g.arm ? ` · ${g.arm}` : ''} · ${g.model} · ${g.created_at} UTC${g.error ? ` · FAILED: ${g.error}` : ''}`);
  console.log(`time ${trace.secs(g.ms)}${g.attempts > 1 ? ` (${g.attempts} attempts)` : ''} · tokens in ${n(g.input_tokens)} · out ${n(g.output_tokens)} (thinking included) · cost ${trace.usd(g.cost_usd)}${g.images ? ` · ${g.images} images` : ''}`);
  console.log(`sprint ${g.sprint_id ?? '–'} · item ${g.ref_id ?? '–'} · skills test ${g.test_id ?? '–'} · ${g.items ?? '–'} items back`);
  console.log(`\nADC notes offered: ${offered.length}, cited: ${cited.size}`);
  for (const id of offered) console.log(`  ${cited.has(id) ? '✓' : ' '} ${id}  ${kb.note(id)?.title || '(no longer in the base)'}`);
  const notes = json(g.playbook_notes, []);
  console.log(`\nSlip-box notes in the prompt: ${notes.length ? `${notes.length} (playbook ${g.playbook_version})` : 'none'}`);
  if (notes.length) console.log(`  ${notes.join(', ')}`);
  if (args.includes('--prompt')) console.log(`\n---------------- prompt (${(g.prompt || '').length.toLocaleString('en')} characters)\n${g.prompt}`);
  if (args.includes('--response')) console.log(`\n---------------- answer, before cleaning\n${g.response ?? '(not kept for this generation)'}`);
  if (!args.includes('--prompt') && !args.includes('--response')) console.log('\nAdd --prompt for the prompt Claude received, --response for its answer before cleaning.');
  process.exit(0);
}

const testId = opt('--test') ? Number(opt('--test')) : null;
const since = opt('--since');
const sum = trace.summary({ testId, since });
if (!sum.length) { console.log('No generation logged yet. Demo runs call no model, so they are not logged.'); process.exit(0); }
console.log(`Claude generations${testId ? ` in skills test #${testId}` : ''}${since ? ` since ${since}` : ''} (median time; tokens and cost per generation are means; out includes thinking)\n`);
table(['task', 'side', 'model', 'runs', 'failed', 'time', 'slowest', 'tokens in', 'tokens out', 'cost', 'total', 'items', 'ADC offered', 'ADC cited'],
  sum.map(s => [s.task, s.arm || '–', s.model, s.n, s.failed, trace.secs(s.ms), trace.secs(s.msMax), n(s.input), n(s.output),
    trace.usd(s.cost), trace.usd(s.total), s.items === null ? '–' : s.items.toFixed(1), s.offered === null ? '–' : s.offered.toFixed(0), s.cited === null ? '–' : s.cited.toFixed(1)]));
const total = sum.reduce((a, s) => (a === null || s.total === null ? null : a + s.total), 0);
console.log(`\nTotal: ${sum.reduce((a, s) => a + s.n, 0)} generations, ${trace.usd(total)} at list prices.`);

// The swap test by side: skills-test items by the side that wrote them, and the sprints' own concepts and lines
// (written with the skills). The share is of the clear verdicts; unclear ones are counted apart.
const swapRows = [];
const testItems = all(`SELECT i.arm, i.swap_test FROM skill_test_items i JOIN skill_tests t ON t.id = i.test_id /* every brand */
                       WHERE 1 = 1 ${testId ? 'AND t.id = ?' : ''} ${since ? 'AND t.created_at >= ?' : ''}`, ...[testId, since].filter(Boolean));
for (const arm of ['none', 'playbook', 'full']) {
  const list = testItems.filter(i => i.arm === arm);
  if (list.length) swapRows.push([`skills test, ${arm}`, list.length, swaptest.rate(list.map(i => json(i.swap_test, null)))]);
}
if (!testId) {
  for (const [name, table] of [['sprint concepts', 'concepts'], ['sprint lines', 'campaign_lines']]) {
    const list = all(`SELECT swap_test FROM ${table} /* every brand */ WHERE source = 'claude' ${since ? 'AND created_at >= ?' : ''}`, ...(since ? [since] : []));
    if (list.length) swapRows.push([name, list.length, swaptest.rate(list.map(i => json(i.swap_test, null)))]);
  }
}
if (swapRows.some(([, , r]) => r.checked)) {
  console.log('\nThe swap test: how branded is it? (share of clear verdicts that only this brand could post: a measure, not a goal)\n');
  table(['written by', 'items', 'checked', 'only this brand', 'any in category', 'any brand', 'unclear', 'share'],
    swapRows.map(([name, items, r]) => [name, items, r.checked, r.ours, r.category, r.anyone, r.unclear, r.share === null ? '–' : `${(r.share * 100).toFixed(1)}%`]));
}

const last = all(`SELECT * FROM generations /* every brand */ ${testId ? 'WHERE test_id = ?' : ''} ORDER BY id DESC LIMIT 15`, ...(testId ? [testId] : []));
console.log('\nLast generations (npm run gen:show -- <id> for one in full):\n');
table(['id', 'when (UTC)', 'task', 'side', 'time', 'cost', 'ADC cited/offered', 'error'],
  last.map(g => [g.id, g.created_at, g.task, g.arm || '–', trace.secs(g.ms), trace.usd(g.cost_usd),
    `${json(g.kb_cited, []).length}/${json(g.kb_offered, []).length}`, g.error || '']));
