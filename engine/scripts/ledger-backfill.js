// The learning ledger's backfill (lib/ledger-backfill.js): writes the history from before capture went live (taste, votes,
// picks, chat, posting, sprint decisions, generations) as ledger events marked source "backfill", at their original time.
// It never doubles what live capture wrote, and running it twice adds nothing.
//   npm run ledger:backfill -- --brand <slug> --dry-run    counts what it would write per source and writes nothing
//   npm run ledger:backfill -- --brand <slug>              writes it
// --brand names the brand whose rows it reads, by its slug. Required. It runs on the app's database (ENGINE_DATA_DIR,
// engine/data by default): look with --dry-run first, and keep a backup. Run it with the server stopped, or at a quiet
// time: it writes one source at a time, each in its own short transaction, and the app's writes wait for those. If it
// stops part way (exit code 1 names the source), run it again: it only writes what is missing.
const dry = process.argv.includes('--dry-run');
const { backfill } = await import('../lib/ledger-backfill.js');
const { DATA_DIR } = await import('../lib/config.js');
const { enterBrand } = await import('../lib/brand-context.js');
const { brandArg } = await import('./brand-arg.js');
enterBrand(await brandArg());

const r = backfill({ dryRun: dry });
console.log(`${DATA_DIR}: ${dry ? 'dry run, nothing written' : 'written'}.`);
for (const [name, s] of Object.entries(r.sources)) console.log(`${name.padEnd(18)} ${dry ? 'would write' : 'wrote'} ${s.new}, skipped ${s.skipped}${s.failed ? `, FAILED ${s.failed}` : ''}`);
console.log(`Total ${dry ? 'to write' : 'written'}: ${r.total}.`);
console.log('Lost for good (no row remembers these, so they cannot be backfilled):');
for (const l of r.lost) console.log(`  - ${l}`);

const bad = Object.entries(r.sources).filter(([, s]) => s.failed > 0).map(([n, s]) => `${n} (${s.failed} rows not written)`);
for (const e of r.errors) console.error(`FAILED ${e.source}: ${e.message}`);
if (bad.length) console.error(`FAILED to write rows in: ${bad.join(', ')}. Run it again to finish.`);
if (bad.length || r.errors.length) process.exit(1);
