// Writing the kit rows: no database import, so lib/brand-migrate.js (which lib/db.js loads) can use it at start without a
// cycle. lib/brand-kit-store.js re-exports importKit and removeKit.
import { validateKit } from './brand-kit.js';

export const put = (conn, brandId, group, value) => conn.prepare(
  'INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value',
).run(brandId, `kit:${group}`, JSON.stringify(value));

// Validates the whole kit first. mode 'missing' skips the groups that already have a row. One transaction.
export function importKit(conn, brandId, kit, { dryRun = false, mode = 'replace' } = {}) {
  const valid = validateKit(kit);
  const have = new Set(conn.prepare(`SELECT key FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`).all(brandId).map((r) => r.key));
  const written = [];
  const skipped = [];
  for (const g of Object.keys(valid)) (mode === 'missing' && have.has(`kit:${g}`) ? skipped : written).push(g);
  if (dryRun || !written.length) return { written, skipped };
  conn.exec('BEGIN');
  try { for (const g of written) put(conn, brandId, g, valid[g]); conn.exec('COMMIT'); }
  catch (e) { conn.exec('ROLLBACK'); throw e; }
  return { written, skipped };
}

// The rollback: deletes the kit rows of a brand and returns how many.
export const removeKit = (conn, brandId) => Number(conn.prepare(`DELETE FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`).run(brandId).changes);
