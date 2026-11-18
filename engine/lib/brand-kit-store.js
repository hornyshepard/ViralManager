// The kit store: each kit group is one JSON row in brand_settings under `kit:<group>`. getBrandContext reads them with the
// brands columns and the Voice rule into one validated, frozen context. A broken row throws and names the brand and the
// group: no half-filled context, no fallback to defaults. No cache: every call reads the database.
import { db } from './db.js';
import { B } from './brand-context.js';
import { GROUPS, SCHEMA, KitError, validateGroup, validateKit, deepFreeze } from './brand-kit.js';

// The empty value of a spec: '' for text, 0 for a number, false for a bool, [] for a list, an object of empties for an object.
function empty(spec) {
  switch (spec.type) {
    case 'number': return 0;
    case 'bool': return false;
    case 'list': return [];
    case 'obj': return Object.fromEntries(Object.entries(spec.fields).map(([k, s]) => [k, empty(s)]));
    default: return '';
  }
}
const emptyGroup = (g) => (SCHEMA[g]._list ? [] : empty({ type: 'obj', fields: SCHEMA[g] }));

// Stored rows are partial: a missing key, at any depth, keeps its empty default. Lists and scalars come whole from the stored value.
function fillObj(fields, v) {
  return Object.fromEntries(Object.entries(fields).map(([k, spec]) => [k, v[k] === undefined ? empty(spec) : spec.type === 'obj' ? fillObj(spec.fields, v[k]) : v[k]]));
}
const fill = (g, v) => (SCHEMA[g]._list ? v : fillObj(SCHEMA[g], v));

export function getBrandContext(brandId, conn = db) {
  const brand = conn.prepare('SELECT id, slug, name, archived_at, monthly_cap_usd, timezone FROM brands WHERE id = ?').get(brandId);
  if (!brand) throw new Error(`unknown brand ${brandId}`);
  const rows = new Map(conn.prepare(`SELECT key, value FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`).all(brandId).map((r) => [r.key, r.value]));
  const ctx = {
    core: { id: brand.id, slug: brand.slug, name: brand.name, status: brand.archived_at ? 'archived' : 'active', monthly_cap_usd: brand.monthly_cap_usd },
  };
  for (const g of GROUPS) {
    const raw = rows.get(`kit:${g}`);
    if (raw === undefined) { ctx[g] = emptyGroup(g); continue; }
    try { ctx[g] = fill(g, validateGroup(g, JSON.parse(raw))); }
    catch (e) { throw new KitError(`brand ${brand.slug} (${brandId}): ${e instanceof KitError ? e.message : `kit:${g}: ${e.message}`}`); }
  }
  ctx.market = { ...ctx.market, timezone: brand.timezone || '' };
  const voice = conn.prepare(`SELECT rule FROM brand_rules WHERE brand_id = ? AND section = 'Voice' ORDER BY position, id`).all(brandId);
  ctx.brain = { voice: voice.map((r) => r.rule).join('\n') };
  return deepFreeze(ctx);
}

export const brandCtx = () => getBrandContext(B());

const put = (conn, brandId, group, value) => conn.prepare(
  'INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value',
).run(brandId, `kit:${group}`, JSON.stringify(value));

export function saveKitGroup(brandId, group, value, conn = db) {
  put(conn, brandId, group, validateGroup(group, value));
}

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
