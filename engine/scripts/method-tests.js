// The content method's tests (method/TESTS.md) as proposed experiments on the Brand brain (lib/methodtests.js).
//   npm run method:tests -- --brand feedme --dry-run   says what it would add, and adds nothing
//   npm run method:tests -- --brand feedme             adds each test that is not there yet, Open; updates a changed question
// --brand names the brand whose Brand brain gets them, by its slug. Required.
// Safe to run any number of times: nothing is added twice, and a strength or a result is never touched. It runs nothing
// and pays nothing. On the live database it runs only after the team's yes (it writes 16 new precedents).
// It runs on the app's database (ENGINE_DATA_DIR, engine/data by default).
const dry = process.argv.includes('--dry-run');
const tests = await import('../lib/methodtests.js');
const { DATA_DIR } = await import('../lib/config.js');
const { enterBrand } = await import('../lib/brand-context.js');
const { brandArg } = await import('./brand-arg.js');
enterBrand(await brandArg());

const r = tests.seed({ dryRun: dry });
if (r.error) { console.error(r.error); process.exit(1); }
console.log(`${DATA_DIR}: ${r.tests} tests in method/TESTS.md.`);
if (r.added.length) console.log(`${dry ? 'Would add' : 'Added'}: ${r.added.join(', ')}`);
if (r.changed.length) console.log(`${dry ? 'Would update' : 'Updated'}: ${r.changed.join(', ')}`);
if (r.kept.length) console.log(`Already there: ${r.kept.length}.`);
if (!r.added.length && !r.changed.length) console.log('Nothing to add.');
