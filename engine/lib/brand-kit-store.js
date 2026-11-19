// The kit store: each kit group is one JSON row in brand_settings under `kit:<group>`. getBrandContext reads them with the
// brands columns and the Voice rule into one validated, frozen context. A broken row throws and names the brand and the
// group: no half-filled context, no fallback to defaults. Cached per withBrand scope until a write on the same connection (total_changes() moves); inside a transaction or outside a scope every call reads (ROLLBACK does not move total_changes()).
import { db } from './db.js';
import { B, currentBrand } from './brand-context.js';
import { GROUPS, SCHEMA, KitError, validateGroup, deepFreeze } from './brand-kit.js';
import { put } from './brand-kit-write.js';

export { importKit, removeKit } from './brand-kit-write.js';

// The empty value of a spec: its default when it has one, else '' for text, 0 for a number, false for a bool, [] for a list,
// an object of empties for an object.
function empty(spec) {
  if (spec.default !== undefined) return structuredClone(spec.default);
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

function readBrandContext(brandId, conn) {
  const brand = conn.prepare('SELECT id, slug, name, archived_at, monthly_cap_usd, timezone FROM brands WHERE id = ?').get(brandId);
  if (!brand) throw new Error(`unknown brand ${brandId}`);
  const rows = new Map(conn.prepare(`SELECT key, value FROM brand_settings WHERE brand_id = ? AND key LIKE 'kit:%'`).all(brandId).map((r) => [r.key, r.value]));
  const ctx = {
    core: { id: brand.id, slug: brand.slug, name: brand.name, status: brand.archived_at ? 'archived' : 'active', monthly_cap_usd: brand.monthly_cap_usd },
  };
  for (const g of GROUPS) {
    const raw = rows.get(`kit:${g}`);
    if (raw === undefined) { ctx[g] = emptyGroup(g); continue; }
    try { ctx[g] = fill(g, validateGroup(g, JSON.parse(raw), { drop: true })); }
    catch (e) { throw new KitError(`brand ${brand.slug} (${brandId}): ${e instanceof KitError ? e.message : `kit:${g}: ${e.message}`}`); }
  }
  const tz = brand.timezone || '';
  if (tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { throw new KitError(`brand ${brand.slug} (${brandId}): timezone "${tz}" is not a valid time zone`); } }
  ctx.market = { ...ctx.market, timezone: tz };
  const voice = conn.prepare(`SELECT rule FROM brand_rules WHERE brand_id = ? AND section = 'Voice' ORDER BY position, id`).all(brandId);
  ctx.brain = { voice: voice.map((r) => r.rule).join('\n') };
  return deepFreeze(ctx);
}

const cache = new WeakMap();
export function getBrandContext(brandId, conn = db) {
  const scope = currentBrand();
  if (!scope || conn.isTransaction) return readBrandContext(brandId, conn);
  const changes = conn.prepare('SELECT total_changes() AS n').get().n;
  let byBrand = cache.get(scope);
  if (!byBrand) cache.set(scope, byBrand = new Map());
  const hit = byBrand.get(brandId);
  if (hit && hit.conn === conn && hit.changes === changes) return hit.ctx;
  const ctx = readBrandContext(brandId, conn);
  byBrand.set(brandId, { conn, changes, ctx });
  return ctx;
}

export const brandCtx = () => getBrandContext(B());

export function saveKitGroup(brandId, group, value, conn = db) {
  put(conn, brandId, group, validateGroup(group, value));
}
