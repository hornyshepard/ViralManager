// Writing the kit rows: no database import, so lib/brand-migrate.js (which lib/db.js loads) can use it at start without a
// cycle. lib/brand-kit-store.js re-exports importKit and removeKit.
import { isDeepStrictEqual } from 'node:util';
import { validateKit, validateGroup } from './brand-kit.js';

export const put = (conn, brandId, group, value) => conn.prepare(
  'INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value',
).run(brandId, `kit:${group}`, JSON.stringify(value));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Empty: '', [], absent, or an object whose keys are all empty. false and 0 are set values.
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (isObj(v) && Object.values(v).every(isEmpty));

// The lists whose elements have a stable key (lib/brand-kit.js SCHEMA), by dotted path: merged element by element.
const LIST_KEYS = { 'content.territories': 'key', characters: 'name' };

// Deep-merges the stored value under the kit value: a stored value wins wherever it is non-empty. A keyed list (LIST_KEYS)
// gets, on each stored element, the fields it lacks from the kit element with the same key; stored elements stay, kit
// elements the row lacks are not added (a person may have deleted them). Any other non-empty list wins whole.
// filled gets the dotted path of each key taken from the kit.
function mergeFields(stored, kit, path, filled) {
  if (isEmpty(stored)) { if (!isEmpty(kit)) filled.push(path); return structuredClone(kit); }
  const id = LIST_KEYS[path];
  if (id && Array.isArray(stored) && Array.isArray(kit)) {
    const byKey = new Map(kit.filter(isObj).map((e) => [e[id], e]));
    return stored.map((e, i) => {
      const src = isObj(e) ? byKey.get(e[id]) : undefined;
      if (!src) return e;
      const out = { ...e };
      for (const k of Object.keys(src)) if (e[k] === undefined) { out[k] = structuredClone(src[k]); filled.push(`${path}[${i}].${k}`); }
      return out;
    });
  }
  if (!isObj(stored) || !isObj(kit)) return stored;
  const out = { ...stored };
  for (const k of Object.keys(kit)) out[k] = mergeFields(stored[k], kit[k], path ? `${path}.${k}` : k, filled);
  return out;
}

// Validates the whole kit first. mode 'missing' skips the groups that already have a row; 'fields' fills the empty fields of
// each stored group from the kit (and creates absent groups), writing only the groups that change. One transaction.
// marker: { key, value }, a brand_settings row written in that same transaction even when no group changes (the start's
// kit-fields version, lib/brand-migrate.js).
export function importKit(conn, brandId, kit, { dryRun = false, mode = 'replace', marker = null } = {}) {
  if (!['replace', 'missing', 'fields'].includes(mode)) throw new Error(`importKit: unknown mode ${mode}`);
  const valid = validateKit(kit);
  const rows = new Map(conn.prepare(`SELECT key, value FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`).all(brandId).map((r) => [r.key, r.value]));
  const written = [];
  const skipped = [];
  const filled = [];
  const invalid = [];
  const values = {};
  for (const g of Object.keys(valid)) {
    const stored = rows.get(`kit:${g}`);
    if (mode === 'fields' && stored !== undefined) {
      // Read as the readers do (unknown keys dropped); a row that is still invalid is left as it is and reported, never thrown at.
      let old; let next;
      const f = [];
      try {
        old = validateGroup(g, JSON.parse(stored), { drop: true });
        next = validateGroup(g, mergeFields(old, valid[g], g, f));
      } catch (e) { invalid.push(`${g}: ${e.message}`); continue; }
      if (isDeepStrictEqual(next, JSON.parse(stored))) { skipped.push(g); continue; }
      filled.push(...f);
      values[g] = next;
      written.push(g);
    } else if (mode === 'missing' && stored !== undefined) skipped.push(g);
    else {
      if (mode === 'fields' && !isEmpty(valid[g])) filled.push(g);
      values[g] = valid[g];
      written.push(g);
    }
  }
  const report = mode === 'fields' ? { written, skipped, filled, invalid } : { written, skipped };
  if (dryRun || (!written.length && !marker)) return report;
  conn.exec('BEGIN');
  try {
    for (const g of written) put(conn, brandId, g, values[g]);
    if (marker) conn.prepare('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value').run(brandId, marker.key, String(marker.value));
    conn.exec('COMMIT');
  }
  catch (e) { conn.exec('ROLLBACK'); throw e; }
  return report;
}

// The rollback: deletes the kit rows of a brand and returns how many.
export const removeKit = (conn, brandId) => Number(conn.prepare(`DELETE FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`).run(brandId).changes);
