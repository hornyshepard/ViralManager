// The daily set: each morning a brand with content.daily_options (its kit) gets that many carousel options, built from
// its radar saves, and a person picks one on the Hub. The best saves come first; the last option is always a new angle,
// on the remix axis the brand picked least in the last 14 days. Each option is one ask() (writeDailyCarousel), a
// carousel with the written slides, and a round of cover drafts (lib/cover-drafts.js) in the background.
// The scheduler (lib/scheduler.js) builds it from DAILY_HOUR in the brand's time zone; the unique day makes two ticks
// harmless. A brand with daily_options 0 never builds one.
import { one, all, run } from './db.js';
import { B, withBrand } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { todayIn } from './market.js';
import * as spend from './spend.js';
import * as standing from './standing.js';
import * as shelf from './radar-archive.js';
import * as trends from './trends.js';
import * as remix from './remix.js';
import * as production from './production.js';
import * as carousel from './carousel.js';
import * as coverDrafts from './cover-drafts.js';
import { flagOf } from './finals.js';
import { writeDailyCarousel } from './prompts/carousel-ai.js';
import { record } from './ledger.js';
import * as predict from './learning/predict.js';

const { REMIX_AXES, REMIX_ORDER } = remix;
export { REMIX_AXES };

run(`CREATE TABLE IF NOT EXISTS daily_sets (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'partial', 'error')), error TEXT,
  picked_k INTEGER, picked_by INTEGER, picked_at TEXT, why TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (brand_id, day)
)`);
run(`CREATE TABLE IF NOT EXISTS daily_options (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), set_id INTEGER NOT NULL REFERENCES daily_sets(id),
  k INTEGER NOT NULL, production_id INTEGER, radar_item_id INTEGER, axis TEXT, exploration INTEGER NOT NULL DEFAULT 0,
  label TEXT, caption TEXT, UNIQUE (brand_id, set_id, k)
)`);

export const DAILY_HOUR = Number(process.env.ENGINE_DAILY_HOUR ?? 6);
export const REPEAT_MAX = 2;      // a save is shown in at most this many sets
export const EXPLORE_DAYS = 14;   // the picks that decide the new angle's axis
const TEXT_USD = 0.01;            // one writeDailyCarousel call, planned
const WHY_MAX = 200;
const log = (...a) => console.log('[daily-set]', ...a);

export const count = (ctx = brandCtx()) => Math.round(Number(ctx?.content?.daily_options) || 0);

const hourIn = (tz, d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', hour: 'numeric', hourCycle: 'h23' })
  .formatToParts(d).find(p => p.type === 'hour').value);
const dayOf = (now, ctx = brandCtx()) => todayIn(ctx.market?.timezone, now);
const setOn = day => one('SELECT * FROM daily_sets WHERE brand_id = ? AND day = ?', B(), day);
const optionsOf = setId => all('SELECT * FROM daily_options WHERE set_id = ? AND brand_id = ? ORDER BY k', setId, B());

// True once a day: the brand has options, it is DAILY_HOUR or later where the brand is, and today has no set yet.
export function due(now = new Date()) {
  const ctx = brandCtx();
  if (!count(ctx)) return false;
  if (hourIn(ctx.market?.timezone, now) < DAILY_HOUR) return false;
  return !setOn(dayOf(now, ctx));
}

const tiktokIdOf = i => String(i.url || '').match(/\/(video|photo)\/(\d+)/)?.[2];

// The saves ready for a set: analysed, not archived, not a duplicate, with a done remix set, shown in fewer than
// REPEAT_MAX sets. Best outperformance of the save's own TikTok video first (trends.scoresFor) when any has a score,
// else the newest first.
export function candidates(now = new Date()) {
  const rows = all(`SELECT * FROM radar_items WHERE brand_id = ? AND analysis_status = 'done' AND ${shelf.NOT_ARCHIVED} AND duplicate_of IS NULL
      AND id IN (SELECT radar_item_id FROM remix_sets WHERE brand_id = ? AND status = 'done')
      AND id NOT IN (SELECT radar_item_id FROM daily_options WHERE brand_id = ? AND radar_item_id IS NOT NULL GROUP BY radar_item_id HAVING COUNT(*) >= ?)
    ORDER BY id DESC`, B(), B(), B(), REPEAT_MAX);
  const ids = rows.map(tiktokIdOf).filter(Boolean);
  const sc = ids.length ? trends.scoresFor(ids, Math.floor(now.getTime() / 1000)) : new Map();
  const score = i => sc.get(tiktokIdOf(i)) || 0;
  return rows.some(i => score(i) > 0) ? [...rows].sort((a, b) => score(b) - score(a) || b.id - a.id) : rows;
}

// The remix axis the brand picked least in the last EXPLORE_DAYS days; a tie goes to 'odd', else to the first in order.
export function explorationAxis() {
  const n = Object.fromEntries(REMIX_ORDER.map(a => [a, 0]));
  const rows = all(`SELECT o.axis, COUNT(*) AS n FROM daily_sets s JOIN daily_options o ON o.set_id = s.id AND o.brand_id = s.brand_id AND o.k = s.picked_k
    WHERE s.brand_id = ? AND s.picked_at >= datetime('now', ?) GROUP BY o.axis`, B(), `-${EXPLORE_DAYS} days`);
  for (const r of rows) if (r.axis in n) n[r.axis] = r.n;
  const least = Math.min(...Object.values(n));
  const tied = REMIX_ORDER.filter(a => n[a] === least);
  return tied.includes('odd') ? 'odd' : tied[0];
}

// Builds today's set. The set row goes in first (a second tick finds it and adds nothing), then the cap is checked on
// the whole set, then each option in turn: one failing does not stop the next. done: the cover rounds, painting in the
// background.
export async function build(now = new Date(), { userId = null } = {}) {
  const ctx = brandCtx();
  const n = count(ctx);
  if (!n) throw new Error('This brand has no daily options.');
  const made = run(`INSERT INTO daily_sets (brand_id, day, status) VALUES (?, ?, 'running') ON CONFLICT (brand_id, day) DO NOTHING`, B(), dayOf(now, ctx));
  if (!made.changes) return { setId: setOn(dayOf(now, ctx)).id, options: 0, done: Promise.resolve() };
  const setId = Number(made.lastInsertRowid);
  const finish = (status, error = null) => run('UPDATE daily_sets SET status = ?, error = ? WHERE id = ? AND brand_id = ?', status, error, setId, B());
  // Whatever throws from here on ends the set as an error: it is never left running.
  try {
    return await fill(setId, n, now, { ctx, userId, finish });
  } catch (e) {
    finish('error', String(e.message).slice(0, 600));
    return { setId, options: 0, done: Promise.resolve() };
  }
}

async function fill(setId, n, now, { ctx, userId, finish }) {
  try {
    spend.guard('media', n * (TEXT_USD + coverDrafts.estimate()));
  } catch (e) { finish('error', e.message); return { setId, options: 0, done: Promise.resolve() }; }
  // built by the scheduler, with no person: only inside the brand's standing yes (lib/standing.js, phase 3 PR D);
  // a person's "Build it" is a yes of its own
  if (!userId) {
    const held = standing.take('daily_set', n * (TEXT_USD + coverDrafts.estimate()), { refId: setId });
    if (held) { finish('error', `Not built by itself: ${held}.`); return { setId, options: 0, done: Promise.resolve() }; }
  }
  const ready = candidates(now).slice(0, n);
  if (!ready.length) { finish('error', '0 saves are ready.'); return { setId, options: 0, done: Promise.resolve() }; }
  // The best ones first; the last is the new angle, when there is at least one other option.
  const explore = ready.length > 1 ? explorationAxis() : null;
  const errors = [], rounds = [], titles = new Map();
  let options = 0;
  for (const [k, item] of ready.entries()) {
    const exploring = explore && k === ready.length - 1;
    try {
      const remixes = remix.sets(item.id).find(s => s.status === 'done')?.remixes || [];
      const rx = exploring ? remixes.find(x => x.axis === explore) || null : remixes[0] || null;
      const axis = exploring ? explore : rx?.axis || null;
      const exploration = exploring ? { angle: REMIX_AXES[explore].label, direction: REMIX_AXES[explore].ask(ctx) } : null;
      const w = await writeDailyCarousel({ item, remix: rx, exploration, ctx });
      const pid = carousel.create({ radarItemId: item.id, title: w.title, count: w.slides.length, userId });
      carousel.fillSlides(pid, w.slides);
      titles.set(k, w.title);
      run(`INSERT INTO daily_options (brand_id, set_id, k, production_id, radar_item_id, axis, exploration, label, caption)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), setId, k, pid, item.id, axis, exploring ? 1 : 0,
      exploring ? `New angle: ${REMIX_AXES[explore].label}` : REMIX_AXES[axis]?.label || null, w.caption || null);
      options++;
      try { rounds.push(coverDrafts.startRound(pid, { userId }).done); } catch (e) { log(`set ${setId} option ${k}: no cover drafts:`, e.message); }
    } catch (e) {
      errors.push(`option ${k + 1}: ${e.message}`);
      log(`set ${setId} option ${k}:`, e.message);
    }
  }
  const short = ready.length < n ? (ready.length === 1 ? 'Only 1 save is ready.' : `Only ${ready.length} saves are ready.`) : null;
  const error = [short, ...errors].filter(Boolean).join(' ').slice(0, 600) || null;
  finish(!options ? 'error' : error ? 'partial' : 'done', error);
  // Vetto's prediction of the set, before anyone picks (lib/learning/predict.js): only where learning is on for the
  // brand, never awaited here. The option key is daily_options.k, the key the pick records.
  const predicted = predict.forSet({ set: { type: 'daily_set', id: setId }, options: optionsOf(setId).map(o => ({ key: o.k,
    what: [titles.get(o.k), o.label, o.caption].filter(Boolean).join('. '), piece: { type: 'production', id: o.production_id },
    exploration: Boolean(o.exploration) })) }, { userId }).catch(e => { log(`set ${setId}: no prediction:`, e.message); return null; });
  return { setId, options, done: Promise.all(rounds), predicted };
}

// Today's set with its options, each with its carousel's title, cover picture, flag and editor link. null: no set yet.
export function today(now = new Date()) {
  const ctx = brandCtx();
  const set = setOn(dayOf(now, ctx));
  if (!set) return null;
  const options = optionsOf(set.id).map(o => {
    const p = o.production_id ? production.get(o.production_id) : null;
    // The cover: the picked one when slide 0 has a file, else the first draft that passed in the newest round. The
    // checker's pick stays hidden until the person picks.
    const file = carousel.slidesOf(p)[0]?.file;
    const rounds = p ? coverDrafts.roundsOf(p.id) : null;
    const draft = file ? null : rounds?.current.find(d => d.passed === 1 && d.file);
    return { ...o, title: p?.title || '', flag: p ? flagOf(p, ctx) : null, href: `/productions/${o.production_id}`,
      cover: file ? `/files/${file}` : draft ? `/productions/${p.id}/covers/${draft.id}/picture` : null,
      nocover: rounds?.running ? 'Covers being painted' : 'No cover drafts' };
  });
  return { set, options };
}

// The person's pick, final for the day. shown: every option in its order, the new angle last and marked; losers: the
// keys not picked.
export function pick(setId, k, { userId = null, why = '' } = {}) {
  const set = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', Number(setId), B());
  if (!set) throw new Error('This option does not exist.');
  if (set.picked_k !== null) throw new Error('Today\'s pick is already made.');
  const opts = optionsOf(set.id);
  // The key is a whole number: '' and 'x' are not option 0.
  const key = typeof k === 'string' ? (/^\d+$/.test(k) ? Number(k) : NaN) : k;
  const chosen = Number.isInteger(key) ? opts.find(o => o.k === key) : null;
  if (!chosen) throw new Error('This option does not exist.');
  const reason = String(why || '').trim().slice(0, WHY_MAX) || null;
  const r = run(`UPDATE daily_sets SET picked_k = ?, picked_by = ?, picked_at = CURRENT_TIMESTAMP, why = ?
    WHERE id = ? AND brand_id = ? AND picked_k IS NULL`, chosen.k, userId, reason, set.id, B());
  if (!r.changes) throw new Error('Today\'s pick is already made.');
  const shown = opts.map(o => ({ key: o.k, production_id: o.production_id, ...(o.exploration ? { exploration: true } : {}) }));
  const losers = opts.filter(o => o !== chosen).map(o => o.k);
  // The option key (daily_options.k) is the key everywhere: chosen, shown[].key, losers and exploration_k.
  const explore = opts.find(o => o.exploration);
  const keyOf = `daily_sets:${set.id}:pick`;
  const subject = { type: 'daily_set', id: set.id };
  record({ userId }, { kind: 'decide', action: 'pick', subject, dedupeKey: keyOf,
    payload: { chosen: chosen.k, production_id: chosen.production_id, shown, losers, exploration_k: explore ? explore.k : null, exploration_chosen: Boolean(chosen.exploration) } });
  if (reason) record({ userId }, { kind: 'decide', action: 'why', subject, parent: keyOf, dedupeKey: `${keyOf}:why`, payload: { reason } });
  return { productionId: chosen.production_id, key: chosen.k, shown, losers };
}

// The Hub card: today's set for this brand, in words the card shows as they are. null: the brand makes no daily options.
// No set yet is said as that (status 'none'); a set with fewer options than asked says so and why.
export function hubCard(brandId, now = new Date()) {
  return withBrand(brandId, () => {
    const at = now instanceof Date ? now : new Date(now);
    const ctx = brandCtx();
    const n = count(ctx);
    if (!n) return null;
    const day = dayOf(at, ctx);
    const t = today(at);
    const hh = String(DAILY_HOUR).padStart(2, '0');
    if (!t) return { count: n, day, set: null, status: 'none', note: `No set yet today. It is made at ${hh}:00.`, options: [], picked: null, chips: whyChips() };
    const options = t.options.map(o => ({ k: o.k, title: o.title, label: o.label, exploration: Boolean(o.exploration),
      cover: o.cover, nocover: o.nocover, flag: o.flag, href: `${o.href}#covers` }));
    const { status, error } = t.set;
    const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
    const note = status === 'running' ? 'Being made now.'
      : !options.length ? `Today's set could not be made${error ? `: ${lower(error)}` : '.'}`
        : options.length < n ? `${options.length} of ${n} options${error ? `: ${lower(error)}` : '.'}`
          : null;
    return { count: n, day, set: t.set.id, status, note, options, picked: t.set.picked_k, chips: whyChips() };
  });
}

// The reasons given with earlier picks, newest first, each once: the Hub offers them as quick answers.
export function whyChips(n = 6) {
  const out = [];
  for (const r of all(`SELECT why FROM daily_sets WHERE brand_id = ? AND why IS NOT NULL AND why != '' ORDER BY picked_at DESC, id DESC LIMIT 100`, B())) {
    if (!out.includes(r.why)) out.push(r.why);
    if (out.length >= n) break;
  }
  return out;
}
