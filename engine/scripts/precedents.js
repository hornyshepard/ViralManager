// The voice precedents, read from the pieces (lib/precedents.js syncPieces): how each finished or posted piece starts its
// lines, how it writes the name, how long its hook is, recorded as evidence on the Brand brain. The app does the same by
// itself on its own database whenever the pieces change; this is to look first, or to run it after a restore.
//   npm run precedents:sync -- --brand feedme              records what differs, then prints what the Brand brain shows
//   npm run precedents:sync -- --brand feedme --dry-run    says what it would record and records nothing
// --brand names the brand whose pieces it reads, by its slug. Required.
// It runs on the app's database (ENGINE_DATA_DIR, engine/data by default). It never changes a brand brain entry, a
// strength, or what a person recorded. On a database without them it creates the precedents' empty tables first.
const dry = process.argv.includes('--dry-run');
const precedents = await import('../lib/precedents.js');
const { DATA_DIR } = await import('../lib/config.js');
const { enterBrand } = await import('../lib/brand-context.js');
const { brandArg } = await import('./brand-arg.js');
enterBrand(await brandArg());

const r = precedents.syncPieces({ dryRun: dry });
console.log(`${DATA_DIR}: ${r.pieces} finished or posted piece${r.pieces === 1 ? '' : 's'}.`);
if (!r.changes.length) console.log('Nothing to record: the evidence is up to date.');
for (const c of r.changes) {
  const to = c.to.length ? c.to.map(v => `"${v}"`).join(', ') : 'nothing';
  console.log(`${dry ? 'Would record' : 'Recorded'} #${c.piece} ${precedents.kindLabel(c.kind).toLowerCase()}: ${to}${c.measure ? ` (${c.measure} words)` : ''}${c.from.length ? `, was ${c.from.join(', ')}` : ''}`);
}
if (!dry) for (const k of ['casing', 'name', 'hook_length']) console.log(`${precedents.kindLabel(k)}: ${precedents.evidenceFor(k, { sync: false }).summary}`);
