// The learning jobs' switch and hand-run (lib/learning/). Learning is off for every brand until staff turn it on here.
// Run from the engine folder:
//   node scripts/learning.js on --brand <slug>              turns learning on for the brand (predictions, the nightly job)
//   node scripts/learning.js off --brand <slug>             turns it off; what was learned stays
//   node scripts/learning.js run --brand <slug> [--force]   runs tonight's job now (--force: even with learning off)
//   node scripts/learning.js replay --brand <slug>          runs the weekly replay test now (paid model calls, under the spend cap)
//   node scripts/learning.js status --brand <slug>          the switch, the last finished night and the last report
// --brand names the brand by its slug. Required. No post is made; the job's only paid calls go through the spend cap.
const { enterBrand, currentBrand } = await import('../lib/brand-context.js');
const { brandArg } = await import('./brand-arg.js');
const store = await import('../lib/learning/store.js');
enterBrand(await brandArg());

const args = process.argv.slice(2);
const cmd = args[0];
const slug = currentBrand().slug;

if (cmd === 'on' || cmd === 'off') {
  store.setLearning(cmd === 'on');
  console.log(`Learning is ${cmd} for ${slug}.`);
} else if (cmd === 'run') {
  const nightly = await import('../lib/learning/nightly.js');
  const { account } = await import('../lib/tiktok.js');
  const { pullAllMetrics } = await import('../lib/scheduler.js');
  const force = args.includes('--force');
  if (!force && !store.learningOn()) { console.error(`Learning is off for ${slug}. Turn it on, or run with --force.`); process.exit(1); }
  const r = await nightly.run(new Date(), { force, deps: { pullAllMetrics: account() ? () => pullAllMetrics() : null } });
  for (const [k, v] of Object.entries(r.steps)) console.log(`${k.padEnd(9)} ${v}`);
  for (const line of r.report?.lines || []) console.log(`  ${line}`);
  if (r.failed) process.exit(1);
} else if (cmd === 'replay') {
  if (!store.learningOn()) { console.error(`Learning is off for ${slug}. Turn it on first.`); process.exit(1); }
  const replay = await import('../lib/learning/replay.js');
  const r = await replay.run(new Date());
  console.log(`replay: ${r.status}, ${r.n} set(s)`);
  for (const s of r.sets) console.log(`  ${s.set}: your pick ranked ${s.oldRank} with last week's memory, ${s.newRank} with today's`);
  if (r.line) console.log(r.line);
} else if (cmd === 'status') {
  const snap = store.snapshot();
  console.log(`learning: ${store.learningOn() ? 'on' : 'off'} for ${slug}`);
  console.log(`last finished night: ${store.setting('last_learning_day') || 'never'}`);
  if (snap?.report?.lines) console.log(`report of ${snap.day}:\n${snap.report.lines.map(l => `  ${l}`).join('\n')}`);
} else {
  console.error('Usage: node scripts/learning.js on|off|run|replay|status --brand <slug> [--force]');
  process.exit(1);
}
