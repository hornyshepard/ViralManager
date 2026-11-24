// Archived Radar saves (the owner, 7 Oct 2026: "the 26 old saves, not adapted, are archived; they can be brought back at
// any time"). An archived save is put away, never deleted: its analysis, frames, chat and pieces stay. It leaves the
// lists of work and Home's numbers (the saves to adapt, "Adapt several", the Radar's grid, the content units, the
// errors in "Needs attention") and waits under Radar → Archived, where one click restores it.
// - The mark is radar_items.status = 'archived' (the status a person could already pick in "Edit the save"). The status
//   it had is kept in archived_from, so Restore puts it back; archived_at and archived_by say when and who (none for
//   the script).
// - oldToAdapt is what scripts/archive-old-saves.js archives: the saves to adapt (batch.canAdapt) saved on or before a
//   day. The script lists them first (--dry-run) and archives only with --apply, after a backup.
import { one, all, run, tx, addColumn } from './db.js';
import { B } from './brand-context.js';

addColumn('radar_items', 'archived_at', 'TEXT');
addColumn('radar_items', 'archived_from', 'TEXT');
addColumn('radar_items', 'archived_by', 'INTEGER');

export const ARCHIVED = 'archived';
export const isArchived = i => i?.status === ARCHIVED;
// The SQL filter for the lists of work: every save that is not archived.
export const NOT_ARCHIVED = `status != '${ARCHIVED}'`;

// Puts saves away. Returns the ids archived now (one already archived is left as it is).
export function archive(ids, userId = null) {
  const done = [];
  tx(() => {
    for (const id of [...new Set([].concat(ids).map(Number))]) {
      const i = one('SELECT id, status FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
      if (!i || isArchived(i)) continue;
      run(`UPDATE radar_items SET archived_from = status, status = ?, archived_at = CURRENT_TIMESTAMP, archived_by = ? WHERE id = ? AND brand_id = ?`, ARCHIVED, userId, id, B());
      done.push(id);
    }
  });
  return done;
}

// Brings saves back, with the status they had. A save archived as "new" whose analysis has finished since comes back
// as "analyzed", as the analysis would have marked it. Returns the ids restored.
export function restore(ids) {
  const done = [];
  tx(() => {
    for (const id of [...new Set([].concat(ids).map(Number))]) {
      const i = one('SELECT id, status, archived_from, analysis_status FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
      if (!isArchived(i)) continue;
      const back = !i.archived_from || i.archived_from === ARCHIVED ? 'new' : i.archived_from;
      run(`UPDATE radar_items SET status = ?, archived_at = NULL, archived_from = NULL, archived_by = NULL WHERE id = ? AND brand_id = ?`,
        back === 'new' && i.analysis_status === 'done' ? 'analyzed' : back, id, B());
      done.push(id);
    }
  });
  return done;
}

// The archived saves, the latest archived first.
export const archived = () => all(`SELECT r.*, u.name AS saver FROM radar_items r LEFT JOIN users u ON u.id = r.saved_by
  WHERE r.brand_id = ? AND r.status = ? ORDER BY r.archived_at DESC, r.id DESC`, B(), ARCHIVED);
export const archivedCount = () => one(`SELECT COUNT(*) n FROM radar_items WHERE brand_id = ? AND status = ?`, B(), ARCHIVED).n;

// The saves to adapt (analysed, nothing adapted, nothing running) saved on or before `until` (a day, YYYY-MM-DD, on
// the database's UTC clock), oldest first. The ones the script archives.
export async function oldToAdapt({ until }) {
  const { adaptable } = await import('./batch.js');
  return adaptable(all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal != 'study' AND ${NOT_ARCHIVED} AND date(created_at) <= ? ORDER BY id`, B(), until));
}
