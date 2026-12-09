// Brings the sound of videos exported before the loudness pass (lib/loudness.js) to TikTok's level, -14 LUFS: #7, #11-13
// and their 4:5 and 1:1 versions measured about -24 LUFS (production plan step 0.7). Free and local: two ffmpeg passes
// per file, the picture copied as it is. Run from the engine folder; it works on ENGINE_DATA_DIR (engine/data by default):
//   node scripts/relevel.js --brand <slug>                  says what it would change, file by file; changes nothing
//   node scripts/relevel.js --brand <slug> --apply          keeps a copy of each file it changes in data/backups/relevel-<date>/,
//                                                           levels it, then checks it again (the production's Checks)
//   node scripts/relevel.js --brand <slug> --apply 7 11 12  only these productions
// --brand names the brand whose productions it levels, by its slug. Required.
// On the live data it runs only after the merge, with the brand owner's yes, while nothing is being made: with a production
// running, --apply stops before touching anything.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_DIR } from '../lib/config.js';
import { brandFileForRead } from '../lib/brand-files.js';
import { all, run, json } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import * as loudness from '../lib/loudness.js';
import * as qa from '../lib/qa.js';
import { expectFor } from '../lib/production.js';

const SETTLED_LU = 1;
const SETTLED_PEAK = -1;

// Every finished video file, with the production it belongs to: the video, with its song, the footage without text, and
// the 4:5 and 1:1 versions. `ids` limits it to some productions.
export function filesToLevel(ids = []) {
  const rows = all(`SELECT * FROM productions WHERE brand_id = ? AND status = 'done' ORDER BY id`, B()).filter(p => !ids.length || ids.includes(p.id));
  return rows.flatMap(p => json(p.outputs, []).filter(o => ['video', 'footage'].includes(o.kind) && o.file)
    .map(o => ({ p, o, file: brandFileForRead('uploads', path.basename(o.file), p.brand_id) })));
}

export async function relevel({ apply = false, ids = [], log = console.log, today = new Date().toISOString().slice(0, 10) } = {}) {
  const busy = all(`SELECT id FROM productions WHERE brand_id = ? AND status = 'running'`, B());
  if (apply && busy.length) {
    log(`Production${busy.length > 1 ? 's' : ''} ${busy.map(b => `#${b.id}`).join(', ')} ${busy.length > 1 ? 'are' : 'is'} being made: run it again when nothing is running. Nothing changed.`);
    return { changed: [], kept: [], stopped: true };
  }
  const backup = path.join(DATA_DIR, 'backups', `relevel-${today}`);
  const changed = [];
  const kept = [];
  for (const { p, o, file } of filesToLevel(ids)) {
    const name = `#${p.id} ${o.label} (${path.basename(file)})`;
    if (!fs.existsSync(file)) { kept.push({ id: p.id, file: o.file, why: 'the file is missing' }); log(`${name}: missing, left out`); continue; }
    const first = await loudness.measure(file);
    // A file levelled once can sit a little under -14 (the true peak ceiling holds it back): within 1 LU it stays as it
    // is, so a second run encodes nothing again.
    if (!first.skipped && Math.abs(first.m.i - loudness.TARGET.lufs) <= SETTLED_LU && first.m.tp <= SETTLED_PEAK) first.skipped = `already at ${first.m.i} LUFS`;
    if (first.skipped) { kept.push({ id: p.id, file: o.file, why: first.skipped }); log(`${name}: kept, ${first.skipped}`); continue; }
    if (!apply) { changed.push({ id: p.id, file: o.file, before: first.m.i }); log(`${name}: ${first.m.i} LUFS, true peak ${first.m.tp} dBTP; would go to ${loudness.TARGET.lufs} LUFS`); continue; }
    fs.mkdirSync(backup, { recursive: true });
    fs.copyFileSync(file, path.join(backup, path.basename(file)));
    const r = await loudness.normalize(file);
    changed.push({ id: p.id, file: o.file, before: r.before ?? first.m.i });
    // The production's Checks see the new level; the footage without text is not one of them.
    if (o.kind === 'video') {
      const rec = json(p.qa, null);
      if (rec?.videos?.[o.file]) {
        rec.videos[o.file] = { ...rec.videos[o.file], ...await qa.check(file, expectFor(p, o)) };
        run('UPDATE productions SET qa = ? WHERE id = ? AND brand_id = ?', JSON.stringify(rec), p.id, B());
        p.qa = JSON.stringify(rec);
      }
    }
    log(`${name}: from ${r.before ?? first.m.i} to ${loudness.TARGET.lufs} LUFS; the old file is in ${path.relative(DATA_DIR, backup)}`);
  }
  log(`${apply ? 'Levelled' : 'Would level'} ${changed.length} file${changed.length === 1 ? '' : 's'}; ${kept.length} kept as they are.${apply ? '' : ' Run with --apply to change them.'}`);
  return { changed, kept, stopped: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { enterBrand } = await import('../lib/brand-context.js');
  const { brandArg } = await import('./brand-arg.js');
  enterBrand(await brandArg());
  const args = process.argv.slice(2);
  console.log(`Data: ${DATA_DIR}`);
  await relevel({ apply: args.includes('--apply'), ids: args.filter(a => /^\d+$/.test(a)).map(Number) });
}
