// The library of winning ads (lib/winning.js), filled by hand from Spyglass through Claude Code.
//   npm run ads:library -- import <export.json>             merge an export into data/winning-ads.json
//   npm run ads:library -- import <export.json> --replace   start the library over from this export
//   npm run ads:library -- show                             counts by brand, channel and category, and the strongest ads
// An import checks every ad, keeps the same ad (same media link) once with its stronger record, and writes the file
// atomically, so the app can stay running. The file stays in the data folder and never goes into git.
// The Ads library page (/library) imports the same way, for the admin, from the browser.
import fs from 'node:fs';
import * as winning from '../lib/winning.js';

const [cmd, file, ...flags] = process.argv.slice(2);
const table = (title, rows, n = 12) => {
  console.log(`\n${title}`);
  for (const [k, v] of rows.slice(0, n)) console.log(`  ${String(v).padStart(4)}  ${k}`);
  if (rows.length > n) console.log(`  … ${rows.length - n} more`);
};

function show(lib = winning.load()) {
  const st = winning.status(lib);
  if (st.error) { console.error(st.error); process.exit(1); }
  console.log(`${winning.LIBRARY_FILE}\n${st.count} ads from ${st.source || '–'}, collected ${st.collected_at || '–'}, ${st.patterns} brand patterns.`);
  if (!st.count) return;
  table('By brand', st.brands);
  table('By channel', st.channels);
  table('By category', st.categories);
  console.log('\nStrongest');
  for (const x of lib.items.slice(0, 10)) console.log(`  ${winning.strength(x).toFixed(1).padStart(4)}  ${x.brand} · ${x.channel} · ${x.why_winner} · "${(x.hook || x.title).slice(0, 70)}"`);
}

if (cmd === 'import') {
  if (!file || !fs.existsSync(file)) { console.error('Usage: npm run ads:library -- import <export.json> [--replace]'); process.exit(1); }
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`Not valid JSON: ${e.message}`); process.exit(1); }
  let r;
  try {
    r = winning.importExport(raw, { replace: flags.includes('--replace') });
  } catch (e) {
    console.error(e.code === 'BROKEN' ? `${e.message}. Fix or move the file, or import with --replace.` : e.message);
    process.exit(1);
  }
  const { given, valid, before, lib, changes: c } = r;
  console.log(`Read ${given} ads: ${valid} valid${given > valid ? `, ${given - valid} dropped (no id, or no title or hook)` : ''}.`);
  console.log(`The library had ${before.items.length} and now has ${lib.items.length} (the same ad is kept once, with its stronger record).`);
  console.log(`${c.added.length} added, ${c.updated.length} updated, ${c.unchanged.length} unchanged${c.kept.length ? `, ${c.kept.length} others kept` : ''}${c.removed.length ? `, ${c.removed.length} removed` : ''}.`);
  show(lib);
} else if (cmd === 'show') {
  show();
} else {
  console.error('Usage: npm run ads:library -- import <export.json> [--replace] | show');
  process.exit(1);
}
