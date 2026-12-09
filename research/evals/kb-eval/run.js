// The knowledge-base eval: which way of choosing ADC notes gives a task the notes that help it. Offline, a script; the
// app never runs it. It works on a COPY of the live database, in its own data folder, so the live app is never touched:
//   mkdir -p /tmp/kb-eval && sqlite3 "file:<main checkout>/engine/data/engine.db?mode=ro" ".backup /tmp/kb-eval/engine.db"
//   export ENGINE_DATA_DIR=/tmp/kb-eval ENGINE_KB_DIR=<main checkout>/engine/data/knowledge/adc-knowledge-base ENGINE_KB_SYNC=off
//   export ENGINE_ENV_FILE=<main checkout>/engine/.env      (the keys, for the paid steps only; never printed)
//   export KB_EVAL_EN_DIR=<a clone of hornyshepard/adc-knowledge-base-en>   (bm25-en, bm25-en-bi: the English edition)
// Then, from the repo root (every path below is relative to it):
//   (every command takes --brand <slug>; the picks are written for that brand)
//   node research/evals/kb-eval/run.js estimate           what each paid step would cost, from the real texts (free)
//   node research/evals/kb-eval/run.js prepare --yes      once: the English index (Claude Haiku 5.5) and the note vectors (bge-m3)
//   node research/evals/kb-eval/run.js run [--yes]        every approach on every query -> results/runs.json
//                                              (without --yes only the free approaches run)
//   node research/evals/kb-eval/run.js judge --yes        Claude Opus 5.5 grades every (query, note) pair, blind -> judgments.json
//                                              (--query <id>: that query only, at once, to check the answer first;
//                                              --sync: every pair still to grade, at once, at full price)
//   node research/evals/kb-eval/run.js report             precision, nDCG, reach, cost, time -> results/REPORT.md
//   node research/evals/kb-eval/run.js sample             40 blind pairs for a person to grade -> results/sample.json
//   node research/evals/kb-eval/run.js agreement <file>   a person's grades against the judge's
// Every paid step stops at the estimate unless --yes is given (AGENTS.md: the cost first, then a yes).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, ROOT } from '../../../engine/lib/config.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'results');
if (!process.env.ENGINE_DATA_DIR || /ViralManager\/engine\/data\/?$/.test(DATA_DIR)) {
  console.log('Set ENGINE_DATA_DIR to a folder holding a COPY of engine.db (see the top of this file). The live database is never used.');
  process.exit(1);
}
// The notes are picked for one brand (lib/kb-pick.js reads its context): --brand <slug>, always said.
const { enterBrand } = await import('../../../engine/lib/brand-context.js');
const { brandArg } = await import('../../../engine/scripts/brand-arg.js');
enterBrand(await brandArg());
const kb = await import('../../../engine/lib/knowledge.js');
const vectors = await import('./vectors.js');
const A = await import('./approaches.js');
const claude = await import('./claude.js');

const args = process.argv.slice(2);
const cmd = args[0];
const yes = args.includes('--yes');
const only = (() => { const i = args.indexOf('--only'); return i >= 0 ? args[i + 1].split(',') : null; })();
const QUERIES = JSON.parse(fs.readFileSync(path.join(HERE, 'queries.json'), 'utf8'));
A.useQueries(QUERIES);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, f), `${JSON.stringify(v, null, 1)}\n`); };
const usd = x => (x === null || x === undefined ? '–' : x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(2)}`);
const tok = s => Math.ceil(String(s).length / 3.2);   // Claude tokens, roughly, for Romanian and English mixed
const notes = kb.zettels();
const byId = new Map(notes.map(n => [n.id, n]));
const seeded = (seed, x) => crypto.createHash('sha1').update(`${seed}:${x}`).digest('hex');

// ---------------------------------------------------------------- the judge
const JUDGE_SYSTEM = 'You grade how useful notes from an advertising knowledge base (written in Romanian) are for one task of a creative team. You are strict and consistent, and you grade every note on its own.';
const RUBRIC = `Grade every note 0 to 3:
3 = directly useful: a senior strategist doing this task would open this note and apply it; it changes or sharpens what gets made for this exact task.
2 = relevant: about the problem of this task and usable with light adaptation, but not the first note one would reach for.
1 = tangential: the same broad field (advertising, social, copy), but it would not change what gets made for this task.
0 = not relevant, or misleading here (a different channel or problem, or agency-internal topics for a consumer piece).
Judge what the note says, not its wording or language: shared words with the task earn nothing. A famous general note (what a big idea is, what an insight is) gets 3 only when the task needs exactly that.
Answer with JSON only: {"grades": {"<id>": <0-3>, ...}} with every id exactly once.`;
const noteForJudge = n => {
  const apply = n.application.split('\n').filter(l => /^\s*([-*]|\d+\.)\s/.test(l)).slice(0, 2).map(l => l.replace(/^\s*(?:[-*]|\d+\.)\s*/, '')).join(' / ');
  return `[${n.id}] (${n.skill}, ${n.kind}) ${n.title} :: ${n.idea}${apply ? ` :: Apply: ${apply.slice(0, 400)}` : ''}`;
};
const judgeUser = (q, ids) => `THE TASK (from the team of FeedMe, a food-delivery app in Amsterdam with swipe-to-choose and group ordering):\n${q.text}\n\nWhat will be made: ${A.whatOf(q)}.\n\nTHE NOTES:\n${ids.map(id => noteForJudge(byId.get(id))).join('\n')}\n\n${RUBRIC}`;
// Every note any approach offered for the query, in an order no approach can be read from.
const poolFor = (runs, q) => [...new Set(Object.values(runs).flatMap(r => r[q.id]?.ids || []))].filter(id => byId.has(id))
  .sort((a, b) => seeded(q.id, a).localeCompare(seeded(q.id, b)));

// ---------------------------------------------------------------- metrics
const gain = g => 2 ** g - 1;
const dcg = gs => gs.reduce((a, g, i) => a + gain(g) / Math.log2(i + 2), 0);
function metrics(runs, judgments, qs, name) {
  const rows = qs.map(q => {
    const r = runs[name]?.[q.id];
    const j = judgments[q.id];
    if (!r || !j) return null;
    const k = A.kOf(q);
    const gs = r.ids.slice(0, k).map(id => j[id] ?? 0);
    while (gs.length < k) gs.push(0);   // an approach that offers fewer notes than k scores zero for the gap
    const ideal = Object.values(j).sort((a, b) => b - a).slice(0, k);
    return { p: gs.filter(g => g >= 2).length / k, p3: gs.filter(g => g === 3).length / k, ndcg: dcg(ideal) ? dcg(gs) / dcg(ideal) : 0,
      mean: gs.reduce((a, b) => a + b, 0) / k, ids: r.ids, cost: r.cost || 0, cold: r.cold ?? r.cost ?? 0, ms: r.ms || 0 };
  }).filter(Boolean);
  if (!rows.length) return null;
  const avg = f => rows.reduce((a, x) => a + f(x), 0) / rows.length;
  const freq = new Map();
  for (const x of rows) for (const id of x.ids) freq.set(id, (freq.get(id) || 0) + 1);
  const ms = rows.map(x => x.ms).sort((a, b) => a - b);
  return { n: rows.length, p: avg(x => x.p), p3: avg(x => x.p3), ndcg: avg(x => x.ndcg), mean: avg(x => x.mean), distinct: freq.size,
    top: Math.max(...freq.values()), cost: avg(x => x.cost), cold: avg(x => x.cold), ms: ms[Math.floor(ms.length / 2)] };
}

// ---------------------------------------------------------------- the commands
if (cmd === 'estimate') {
  const en = A.enMissing();
  const enIn = en.reduce((a, n) => a + tok(A.enInput(n)), 0) + Math.ceil(en.length / 25) * tok(A.EN_PROMPT);
  const enCost = claude.costOf(A.HAIKU, { input_tokens: enIn, output_tokens: en.length * 110 });
  const stale = vectors.stale(notes);
  const vecTok = vectors.tokensOf(stale.map(vectors.textOf));
  const qTok = QUERIES.reduce((a, q) => a + tok(q.text), 0);
  const roCost = claude.costOf(A.HAIKU, { input_tokens: qTok + QUERIES.length * tok(A.TRANSLATE), output_tokens: Math.round(qTok * 1.3) });
  const cat = tok(A.catalogue()) + tok(A.PICK);
  const pick = model => claude.costOf(model, { cache_creation_input_tokens: cat, cache_read_input_tokens: cat * (QUERIES.length - 1),
    input_tokens: QUERIES.reduce((a, q) => a + tok(A.pickUser(q, A.kOf(q))), 0), output_tokens: QUERIES.length * 900 });
  // The judge sees every note any approach offers: about 4.5 distinct notes per offered slot after overlap, measured on the free runs.
  const runs = readJson('runs.json', {});
  const judgeIn = QUERIES.reduce((a, q) => a + tok(judgeUser(q, [])) + Math.min(notes.length, A.kOf(q) * 5) * 75, 0);
  const judgeOut = QUERIES.reduce((a, q) => a + Math.min(notes.length, A.kOf(q) * 5) * 9 + 2500, 0);
  const judge = claude.costOf('claude-opus-5-5', { input_tokens: judgeIn, output_tokens: judgeOut }, { batch: true });
  const lines = [
    ['English index (c): Claude Haiku 5.5, once', `${en.length} notes, ~${enIn.toLocaleString('en')} tokens in`, enCost],
    ['Note vectors (d): bge-m3 on Cloudflare, once', `${stale.length} notes, ~${vecTok.toLocaleString('en')} tokens`, vecTok * vectors.PRICE_PER_M / 1e6],
    ['Query vectors (d): bge-m3', `${QUERIES.length} queries`, qTok * vectors.PRICE_PER_M / 1e6],
    ['Translation (b): Claude Haiku 5.5', `${QUERIES.length} queries`, roCost],
    ['Claude picks (e): Haiku 5.5, catalogue cached', `${QUERIES.length} queries, catalogue ~${cat.toLocaleString('en')} tokens`, pick(A.HAIKU)],
    ['Claude picks (e): Sonnet 5.5, catalogue cached', `${QUERIES.length} queries`, pick(A.SONNET)],
    ['Judge: Claude Opus 5.5, Batch API (half price)', `${QUERIES.length} queries, ~${judgeIn.toLocaleString('en')} tokens in`, judge],
  ];
  for (const [a, b, c] of lines) console.log(`${a.padEnd(50)} ${b.padEnd(46)} ${usd(c)}`);
  console.log(`${'Total'.padEnd(97)} ${usd(lines.reduce((s, l) => s + l[2], 0))}`);
  if (!Object.keys(runs).length) console.log('\n(Run `run` without --yes first for the free approaches; the judge line is an upper estimate until then.)');
} else if (cmd === 'prepare') {
  if (!yes) { console.log('Paid: the English index and the note vectors. Run `estimate` for the cost, then `prepare --yes`.'); process.exit(0); }
  if (!only || only.includes('vectors')) console.log('Vectors:', await vectors.refresh(notes));
  if (!only || only.includes('english')) console.log('English index:', await A.buildEnglish());
} else if (cmd === 'run') {
  const runs = readJson('runs.json', {});
  const names = (only || Object.keys(A.APPROACHES)).filter(n => yes || !A.PAID[n] || (A.PAID[n] === 'prepared' && A.enMissing().length === 0));
  for (const name of names) {
    runs[name] = {};
    for (const q of QUERIES) {
      const r = await A.APPROACHES[name](q);
      if (r) runs[name][q.id] = r;
    }
    const done = Object.values(runs[name]);
    console.log(`${name.padEnd(13)} ${done.length} queries, ${usd(done.reduce((a, r) => a + (r.cost || 0), 0))}, median ${done.map(r => r.ms).sort((a, b) => a - b)[done.length >> 1]} ms`);
  }
  writeJson('runs.json', runs);
} else if (cmd === 'judge') {
  const runs = readJson('runs.json', {});
  const judgments = readJson('judgments.json', {});
  const qid = (() => { const i = args.indexOf('--query'); return i >= 0 ? args[i + 1] : null; })();
  const todo = QUERIES.filter(q => !qid || q.id === qid).map(q => ({ q, ids: poolFor(runs, q).filter(id => judgments[q.id]?.[id] === undefined) })).filter(x => x.ids.length);
  const input = todo.reduce((a, x) => a + tok(judgeUser(x.q, x.ids)), 0);
  const sync = Boolean(qid) || args.includes('--sync');
  const est = claude.costOf('claude-opus-5-5', { input_tokens: input, output_tokens: todo.reduce((a, x) => a + x.ids.length * 9 + 2500, 0) }, { batch: !sync });
  console.log(`${todo.length} queries, ${todo.reduce((a, x) => a + x.ids.length, 0)} (query, note) pairs to grade, ~${input.toLocaleString('en')} tokens in: about ${usd(est)} (Opus 5.5, ${sync ? 'direct calls, full price' : 'Batch API'}).`);
  if (!yes) process.exit(0);
  // With --sync, a few notes come in per query: 6 the batch already graded (2 each at 1, 2 and 3) are mixed in, unsaid,
  // so a drift between grading a few notes alone and grading 50 together shows as changed grades on them.
  const anchorsOf = x => (sync && !qid ? [1, 2, 3].flatMap(g => Object.entries(judgments[x.q.id] || {}).filter(([, v]) => v === g).map(([id]) => id)
    .sort((a, b) => seeded(`anchor:${x.q.id}`, a).localeCompare(seeded(`anchor:${x.q.id}`, b))).slice(0, 2)) : []);
  const anchors = Object.fromEntries(todo.map(x => [x.q.id, anchorsOf(x)]));
  const reqs = todo.map(x => ({ id: x.q.id, model: 'claude-opus-5-5', system: JUDGE_SYSTEM,
    user: judgeUser(x.q, [...x.ids, ...anchors[x.q.id]].sort((a, b) => seeded(x.q.id, a).localeCompare(seeded(x.q.id, b)))), maxTokens: 16000, effort: 'medium' }));
  // One query (--query) or --sync: graded at once, at full price (a check before the batch, or a few new pairs).
  const res = sync ? Object.fromEntries(await Promise.all(reqs.map(async r => [r.id, await claude.call(r).catch(e => ({ error: e.message }))]))) : await claude.batch(reqs, { log: console.log });
  let cost = 0;
  for (const x of todo) {
    const r = res[x.q.id];
    if (!r || r.error) { console.log(`${x.q.id}: ${r?.error || 'no result'}`); continue; }
    cost += r.cost;
    judgments[x.q.id] = { ...judgments[x.q.id] };
    for (const id of x.ids) { const g = Number(r.out.grades?.[id]); if (g >= 0 && g <= 3) judgments[x.q.id][id] = Math.round(g); }
    const missing = x.ids.filter(id => judgments[x.q.id][id] === undefined);
    if (missing.length) console.log(`${x.q.id}: ${missing.length} notes not graded (run judge again for them)`);
  }
  writeJson('judgments.json', judgments);
  const again = todo.flatMap(x => anchors[x.q.id].map(id => ({ was: judgments[x.q.id][id], now: Number(res[x.q.id]?.out?.grades?.[id]) }))).filter(a => a.now >= 0);
  if (again.length) console.log(`Anchors graded again: ${again.length}, same grade ${again.filter(a => a.was === a.now).length}, within one ${again.filter(a => Math.abs(a.was - a.now) <= 1).length}, mean change ${(again.reduce((t, a) => t + a.now - a.was, 0) / again.length).toFixed(2)}.`);
  console.log(`Judged. Cost ${usd(cost)}.`);
} else if (cmd === 'report') {
  const runs = readJson('runs.json', {});
  const judgments = readJson('judgments.json', {});
  const sets = [['Real tasks (25, k = 15)', QUERIES.filter(q => q.kind === 'task')], ['Campaign steps (15, k = 10)', QUERIES.filter(q => q.kind === 'step')]];
  const out = [`# Knowledge-base eval: results\n`, `${QUERIES.length} queries, ${Object.values(judgments).reduce((a, j) => a + Object.keys(j).length, 0)} graded (query, note) pairs. Judge: Claude Opus 5.5, rubric 0-3 (research/evals/kb-eval/run.js). P@k = share of the k notes graded 2 or 3; P3@k = graded 3; nDCG@k against the best notes any approach found; reach = distinct notes over the set; top = how often the most offered note appears. Cost (eval) is what the run paid, with Claude's catalogue mostly read from the prompt cache; cost (cold cache) is the same call when the cache has expired, the app's usual case. Preparation (vectors, English index) is counted once, apart.\n`];
  for (const [title, qs] of sets) {
    out.push(`## ${title}\n`, '| Approach | P@k | P3@k | nDCG@k | mean grade | reach | top | cost / query (eval) | cost / query (cold cache) | median time |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const name of Object.keys(runs)) {
      const m = metrics(runs, judgments, qs, name);
      if (m) out.push(`| ${name} | ${m.p.toFixed(2)} | ${m.p3.toFixed(2)} | ${m.ndcg.toFixed(2)} | ${m.mean.toFixed(2)} | ${m.distinct} | ${m.top}/${m.n} | ${usd(m.cost)} | ${usd(m.cold)} | ${m.ms} ms |`);
    }
    out.push('');
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'REPORT.md'), `${out.join('\n')}\n`);
  console.log(out.join('\n'));
} else if (cmd === 'sample') {
  // 40 pairs, spread over the judge's grades and over both kinds of query, so agreement is tested where it matters.
  const judgments = readJson('judgments.json', {});
  const pairs = QUERIES.flatMap(q => Object.entries(judgments[q.id] || {}).map(([id, g]) => ({ q: q.id, id, g })));
  const pick = [];
  for (const g of [0, 1, 2, 3]) {
    const of = pairs.filter(p => p.g === g).sort((a, b) => seeded('sample', `${a.q}/${a.id}`).localeCompare(seeded('sample', `${b.q}/${b.id}`)));
    const tasks = of.filter(p => p.q.startsWith('g')), steps = of.filter(p => p.q.startsWith('s'));
    pick.push(...tasks.slice(0, 6), ...steps.slice(0, 4));
  }
  const sample = pick.sort((a, b) => seeded('order', `${a.q}/${a.id}`).localeCompare(seeded('order', `${b.q}/${b.id}`))).map((p, i) => {
    const q = QUERIES.find(x => x.id === p.q), n = byId.get(p.id);
    return { n: i + 1, query: q.id, task: q.text, make: A.whatOf(q), note: n.id, title: n.title, idea: n.idea, apply: noteForJudge(n).split(' :: Apply: ')[1] || '' };
  });
  writeJson('sample.json', sample);
  writeJson('sample-key.json', pick.map(p => ({ query: p.q, note: p.id, judge: p.g })));
  console.log(`${sample.length} pairs -> results/sample.json (the judge's grades are in sample-key.json, kept apart).`);
} else if (cmd === 'agreement') {
  const human = JSON.parse(fs.readFileSync(args[1], 'utf8'));   // [{query, note, grade}]
  const key = new Map(readJson('sample-key.json', []).map(k => [`${k.query}/${k.note}`, k.judge]));
  const both = human.map(h => ({ h: Number(h.grade), j: key.get(`${h.query}/${h.note}`) })).filter(x => x.j !== undefined && x.h >= 0);
  const exact = both.filter(x => x.h === x.j).length, near = both.filter(x => Math.abs(x.h - x.j) <= 1).length;
  const bin = both.filter(x => (x.h >= 2) === (x.j >= 2)).length;
  // Cohen's kappa, quadratic weights, on the 0-3 scale.
  const k = 4, obs = Array.from({ length: k }, () => Array(k).fill(0));
  both.forEach(x => obs[x.h][x.j]++);
  const N = both.length, rowS = obs.map(r => r.reduce((a, b) => a + b, 0)), colS = obs[0].map((_, j) => obs.reduce((a, r) => a + r[j], 0));
  let num = 0, den = 0;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const w = ((i - j) / (k - 1)) ** 2; num += w * obs[i][j]; den += w * rowS[i] * colS[j] / N; }
  console.log(`${N} pairs. Same grade ${exact} (${Math.round(100 * exact / N)}%), within one ${near} (${Math.round(100 * near / N)}%), same useful / not useful ${bin} (${Math.round(100 * bin / N)}%). Weighted kappa ${(1 - num / den).toFixed(2)}.`);
} else {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n'));
}
