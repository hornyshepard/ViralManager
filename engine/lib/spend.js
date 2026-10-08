// What generation may have cost this calendar month (UTC), for the monthly caps (lib/production.js canSpend, lib/memes.js)
// and the pages. At published rates: this token cannot read the real spend, which is in the Cloudflare dashboard.
// - a finished video: its cost; a running one: its estimate;
// - a paid build that gave no video: it was approved and started (it has a Hypit build id), then failed or was
//   interrupted. Cloudflare likely billed the shots that ran, so it counts at its estimate: "may have been charged".
//   Picking it up adds nothing: it is the same build.
// - a video made in two steps (lib/production.js): what its builds gave back (`paid_usd`: the pictures, the clips, the
//   pictures made again) counts in every state; a failed step's estimate keeps only what came back with nothing. While
//   its pictures are made, and while they wait for a yes, its clips are held for it too (`held_usd`, then `reserved`):
//   a picture is never paid for a video whose clips the month could not pay.
// A production that is generated again, or deleted, would lose what its earlier build cost from the count, so that
// amount is kept in spent_builds first.
//
// Two budget lines, each with its own cap (Dumitru, 8 Oct 2026: "$40 a month" for the daily meme batch, which Alina
// starts herself):
// - general: every paid build of the team (ENGINE_PRODUCE_MONTHLY_USD, $30), and the AI pictures of statics and carousels;
// - meme: the daily meme batch only (lib/memes.js, ENGINE_MEME_MONTHLY_USD, $40): its pictures and clips, and the Claude
//   call that writes the memes.
// A piece belongs to one line from the moment it is made (productions.meme_batch_id, set only by lib/memes.js) and stays
// there. Each line counts only its own pieces and is checked only against its own cap: the meme batch does not eat the
// general cap, and no piece of the general line can be paid from the meme budget.
import { db, one, run, addColumn } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS spent_builds (
  id INTEGER PRIMARY KEY, production_id INTEGER, build_id TEXT, usd REAL NOT NULL, outcome TEXT NOT NULL,
  approved_at TEXT, kept_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
// The line a kept build belongs to: 'meme', or empty for the general line (every row from before the lines).
addColumn('spent_builds', 'line', 'TEXT');

export const CAPS = {
  general: Number(process.env.ENGINE_PRODUCE_MONTHLY_USD ?? 30),
  meme: Number(process.env.ENGINE_MEME_MONTHLY_USD ?? 40),
};
export const LINE_NAMES = { general: 'the monthly cap', meme: 'the meme budget' };
// A production's line: 'meme' for a piece of the daily meme batch, else 'general'.
export const lineOf = p => (p?.meme_batch_id ? 'meme' : 'general');
export const capOf = line => CAPS[line] ?? CAPS.general;

const THIS_MONTH = "approved_at >= datetime('now', 'start of month')";
// A generated production whose paid build ended without a video.
export const mayBeCharged = p => p?.kind === 'generate' && p.status === 'error' && Boolean(p.build_id);

// Other paid work counted under a line: the AI pictures (lib/pictures.js) under the general one; the meme batch's writing
// and the batches being started (lib/memes.js) under the meme one. Each source gives this month's { made, charged,
// reserved }, charged being what may have been billed for something that never came, reserved what is held for it.
const others = [];
export const countAlso = (fn, { line = 'general' } = {}) => { others.push({ fn, line }); };

const r2 = x => Math.round(x * 100) / 100;
// { total, charged, reserved, cap, left }: everything counted on the line, the part from builds that gave no video, the
// clips held for pictures being made or waiting for a yes, the line's cap and what is left under it.
export function month({ line = 'general' } = {}) {
  const which = line === 'meme' ? 'meme_batch_id IS NOT NULL' : 'meme_batch_id IS NULL';
  const p = one(`SELECT
      COALESCE(SUM(CASE WHEN status = 'done' THEN cost_usd WHEN status = 'running' THEN estimate_usd + COALESCE(paid_usd, 0) ELSE COALESCE(paid_usd, 0) END), 0) AS made,
      COALESCE(SUM(CASE WHEN status = 'error' AND build_id IS NOT NULL THEN estimate_usd ELSE 0 END), 0) AS charged,
      COALESCE(SUM(CASE WHEN status = 'pictures' THEN COALESCE(estimate_usd, 0) WHEN status = 'running' AND step = 'pictures' THEN COALESCE(held_usd, 0) ELSE 0 END), 0) AS reserved
    FROM productions WHERE kind = 'generate' AND ${which} AND ${THIS_MONTH}`);
  const k = one(`SELECT COALESCE(SUM(CASE WHEN outcome = 'done' THEN usd ELSE 0 END), 0) AS made,
      COALESCE(SUM(CASE WHEN outcome = 'done' THEN 0 ELSE usd END), 0) AS charged FROM spent_builds WHERE COALESCE(line, 'general') = ? AND ${THIS_MONTH}`, line);
  const o = others.filter(x => x.line === line).map(x => x.fn())
    .reduce((a, x) => ({ made: a.made + (x.made || 0), charged: a.charged + (x.charged || 0), reserved: a.reserved + (x.reserved || 0) }), { made: 0, charged: 0, reserved: 0 });
  const total = r2(p.made + p.charged + p.reserved + k.made + k.charged + o.made + o.charged + o.reserved);
  const cap = capOf(line);
  return { total, charged: r2(p.charged + k.charged + o.charged), reserved: r2(p.reserved + o.reserved), cap, left: r2(Math.max(0, cap - total)) };
}

// Before a production's row stops showing its last build (generated again, or deleted): keep what that build cost, on the
// production's line. `deleting` also keeps what the earlier steps of a video in two steps paid, which a finished one
// counts in its cost.
export function keep(p, { deleting = false } = {}) {
  if (p?.kind !== 'generate') return;
  const line = lineOf(p) === 'meme' ? 'meme' : null;
  const usd = p.status === 'done' ? p.cost_usd : mayBeCharged(p) ? p.estimate_usd : null;
  if (usd) {
    run('INSERT INTO spent_builds (production_id, build_id, usd, outcome, approved_at, line) VALUES (?, ?, ?, ?, ?, ?)',
      p.id, p.build_id, usd, p.status === 'done' ? 'done' : 'failed', p.approved_at, line);
  }
  if (deleting && p.status !== 'done' && Number(p.paid_usd) > 0) {
    run('INSERT INTO spent_builds (production_id, build_id, usd, outcome, approved_at, line) VALUES (?, ?, ?, ?, ?, ?)', p.id, null, Number(p.paid_usd), 'done', p.approved_at, line);
  }
}
