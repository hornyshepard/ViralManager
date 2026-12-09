// The brand a piece of work runs for (multi-brand plan, PR1; .claude/board/PLAN-CONTURI-BRANDURI.md 3.1). An
// AsyncLocalStorage holds { id, slug, name } for the request, the job or the scheduler round that runs inside
// withBrand(). Node keeps it across await, timers and promises, so a job started from a request carries its brand.
// Queries name the brand themselves (`WHERE … AND brand_id = ?` with B()): the context only says which one.
// No database import here: lib/db.js and the scripts can read it without opening the database.
import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage();

export class NoBrand extends Error {}

// Runs fn with this brand as the current one. brand: { id, slug?, name? } or a brand id.
export function withBrand(brand, fn) {
  const b = typeof brand === 'object' && brand ? brand : { id: brand };
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) throw new NoBrand(`Not a brand: ${b.id}`);
  return store.run(Object.freeze({ id, slug: b.slug ?? null, name: b.name ?? null }), fn);
}

// The current brand ({ id, slug, name }), or null outside withBrand.
export const currentBrand = () => store.getStore() ?? null;

// The current brand's id. Throws outside withBrand: a brand query with no brand is a bug, never "all brands".
export function B() {
  const b = store.getStore();
  if (!b) throw new NoBrand('No brand for this work: it runs outside withBrand().');
  return b.id;
}

// The rest of this synchronous run, and everything it starts, works for this brand. For a hand-run script that works
// for one brand, and for the tests (their brand-1 helper in test/); a request or a job uses withBrand.
export function enterBrand(brand) {
  const id = Number(typeof brand === 'object' && brand ? brand.id : brand);
  if (!Number.isInteger(id) || id <= 0) throw new NoBrand(`Not a brand: ${brand}`);
  store.enterWith(Object.freeze({ id, slug: brand?.slug ?? null, name: brand?.name ?? null }));
}

// Runs fn with no current brand (the tests use it to prove that brandless work fails loud, not wide).
export const runWithoutBrand = (fn) => store.exit(fn);
