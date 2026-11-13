// What generation may have cost this calendar month (UTC), for the monthly cap (lib/production.js startGenerate) and
// the /productions page. At published rates: this token cannot read the real spend, which is in the Cloudflare dashboard.
// - a finished video: its cost; a running one: its estimate;
// - a paid build that gave no video: it was approved and started (it has a Hypit build id), then failed or was
//   interrupted. Cloudflare likely billed the shots that ran, so it counts at its estimate: "may have been charged".
//   Picking it up adds nothing: it is the same build.
// - a video made in two steps (lib/production.js): what its builds gave back (`paid_usd`: the pictures, the clips, the
//   pictures made again) counts in every state; a failed step's estimate keeps only what came back with nothing. While
//   its pictures wait for a yes, its clips are held for it too (`reserved`): a picture is never paid for a video whose
//   clips the month could not pay.
// A production that is generated again, or deleted, would lose what its earlier build cost from the count, so that
// amount is kept in spent_builds first.
import { db, one, run } from './db.js';
import { B } from './brand-context.js';

db.exec(`CREATE TABLE IF NOT EXISTS spent_builds (
  id INTEGER PRIMARY KEY, production_id INTEGER, build_id TEXT, usd REAL NOT NULL, outcome TEXT NOT NULL,
  approved_at TEXT, kept_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

const THIS_MONTH = "approved_at >= datetime('now', 'start of month')";
// A generated production whose paid build ended without a video.
export const mayBeCharged = p => p?.kind === 'generate' && p.status === 'error' && Boolean(p.build_id);

// Other paid work counted under the same cap: the AI pictures (lib/pictures.js). Each source gives this month's
// { made, charged }, charged being what may have been billed for a picture that never came.
const others = [];
export const countAlso = fn => { others.push(fn); };

// { total, charged, reserved }: everything counted, the part from builds that gave no video, and the clips held for
// pictures that wait for a yes. One total for the machine, every brand: one Cloudflare account pays it, and
// ENGINE_PRODUCE_MONTHLY_USD caps that account. The per-brand cap comes in PR6.
export function month() {
  const p = one(`SELECT /* every brand */
      COALESCE(SUM(CASE WHEN status = 'done' THEN cost_usd WHEN status = 'running' THEN estimate_usd + COALESCE(paid_usd, 0) ELSE COALESCE(paid_usd, 0) END), 0) AS made,
      COALESCE(SUM(CASE WHEN status = 'error' AND build_id IS NOT NULL THEN estimate_usd ELSE 0 END), 0) AS charged,
      COALESCE(SUM(CASE WHEN status = 'pictures' THEN COALESCE(estimate_usd, 0) ELSE 0 END), 0) AS reserved
    FROM productions WHERE kind = 'generate' AND ${THIS_MONTH}`);
  const k = one(`SELECT /* every brand */ COALESCE(SUM(CASE WHEN outcome = 'done' THEN usd ELSE 0 END), 0) AS made,
      COALESCE(SUM(CASE WHEN outcome = 'done' THEN 0 ELSE usd END), 0) AS charged FROM spent_builds WHERE ${THIS_MONTH}`);
  const o = others.map(fn => fn()).reduce((a, x) => ({ made: a.made + x.made, charged: a.charged + x.charged }), { made: 0, charged: 0 });
  const r = x => Math.round(x * 100) / 100;
  return { total: r(p.made + p.charged + p.reserved + k.made + k.charged + o.made + o.charged), charged: r(p.charged + k.charged + o.charged), reserved: r(p.reserved) };
}

// Before a production's row stops showing its last build (generated again, or deleted): keep what that build cost.
// `deleting` also keeps what the earlier steps of a video in two steps paid, which a finished one counts in its cost.
export function keep(p, { deleting = false } = {}) {
  if (p?.kind !== 'generate') return;
  const usd = p.status === 'done' ? p.cost_usd : mayBeCharged(p) ? p.estimate_usd : null;
  if (usd) {
    run('INSERT INTO spent_builds (brand_id, production_id, build_id, usd, outcome, approved_at) VALUES (?, ?, ?, ?, ?, ?)',
      B(), p.id, p.build_id, usd, p.status === 'done' ? 'done' : 'failed', p.approved_at);
  }
  if (deleting && p.status !== 'done' && Number(p.paid_usd) > 0) {
    run('INSERT INTO spent_builds (brand_id, production_id, build_id, usd, outcome, approved_at) VALUES (?, ?, ?, ?, ?, ?)', B(), p.id, null, Number(p.paid_usd), 'done', p.approved_at);
  }
}
