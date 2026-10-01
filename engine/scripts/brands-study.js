// Studies TikTok accounts from the terminal: lists each account's latest videos, analyses the new ones (one at a
// time), writes each account's profile, then compares the accounts. The same as Radar → Brands, without the browser.
// Run from the engine folder: npm run brands:study -- @nederlandsespoorwegen @fristinederland --count 12
import * as brands from '../lib/brands.js';
import { one, json } from '../lib/db.js';
import { modes } from '../lib/config.js';

const args = process.argv.slice(2);
const at = args.indexOf('--count');
const count = at >= 0 ? Number(args[at + 1]) || 12 : 12;
const handles = args.filter((a, i) => !a.startsWith('--') && i !== at + 1);
if (!handles.length) { console.log('Usage: npm run brands:study -- @account [@account …] [--count 12]'); process.exit(1); }
const userId = one(`SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`)?.id ?? null;
console.log(`Studying ${handles.length} account${handles.length === 1 ? '' : 's'}, last ${count} videos each (Claude: ${modes.claude}).`);

const keys = [], pending = [];
for (const h of handles) {
  try {
    const r = await brands.study(h, count, userId);
    console.log(`${r.key}: ${r.listed} listed, ${r.added} new to analyse`);
    keys.push(r.key);
    pending.push(...r.jobs);
  } catch (e) { console.log(`${h}: ${e.message}`); }
}
let done = 0;
await Promise.all(pending.map(j => j.then(() => { done++; if (done % 3 === 0 || done === pending.length) console.log(`analysed ${done}/${pending.length}`); })));

for (const key of keys) {
  try { await brands.startProfile(key); } catch (e) { console.log(`${key}: ${e.message}`); }
  const pr = one('SELECT * FROM brand_profiles WHERE key = ?', key);
  const p = json(pr?.profile, null);
  console.log(`\n== ${key} · ${pr?.status}${pr?.error ? ` · ${pr.error}` : ''}`);
  if (p) {
    console.log(p.summary);
    for (const w of p.how_they_win) console.log(`  + ${w.claim} [${w.ids.map(i => `#${i}`).join(' ')}]`);
    console.log(`  only they do: ${p.signature}\n  never do: ${p.never_do}`);
  }
}
if (keys.length >= 2) {
  try {
    const id = brands.startComparison(keys);
    await brands.lastComparison;
    const c = one('SELECT * FROM brand_comparisons WHERE id = ?', id);
    console.log(`\n== Comparison #${id} · ${c.status}${c.error ? ` · ${c.error}` : ''}`);
    for (const t of json(c.result, {}).take || []) console.log(`  take: ${t.move} (from ${t.from.join(', ')}): ${t.why_for_feedme}`);
  } catch (e) { console.log(`Comparison: ${e.message}`); }
}
console.log('\nDone. Radar → Brands shows the profiles and the comparison.');
