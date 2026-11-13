// Labels the analyzed Radar saves that have no labels from the current anatomy schema: the Patterns
// "Label them" button, from the terminal. One Claude call per save, from the frames already measured; no download.
// Run from the engine folder: npm run radar:relabel -- --brand feedme
// Add --older to also relabel saves labelled with v1 (they lack offer, proof and objection).
// --brand names the brand whose saves it labels, by its slug. Required.
import { rows, outdated, older } from '../lib/patterns.js';
import * as jobs from '../lib/jobs.js';
import { one } from '../lib/db.js';
import { modes } from '../lib/config.js';
const { enterBrand, B } = await import('../lib/brand-context.js');
const { brandArg } = await import('./brand-arg.js');
enterBrand(await brandArg());

const list = rows();
const ids = [...outdated(list), ...(process.argv.includes('--older') ? older(list) : [])];
console.log(`${ids.length} save${ids.length === 1 ? '' : 's'} to label (Claude: ${modes.claude}).`);
let n = 0;
for (const id of ids) {
  const t = Date.now();
  await jobs.relabelRadar(id);
  const err = one('SELECT analysis_error FROM radar_items WHERE id = ? AND brand_id = ?', id, B())?.analysis_error;
  console.log(`#${id} · ${++n}/${ids.length} · ${Math.round((Date.now() - t) / 1000)}s${err ? ` · ${err}` : ''}`);
}
console.log('Done. Radar → Patterns shows the groups.');
