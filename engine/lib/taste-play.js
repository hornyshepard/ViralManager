// A brand's plays of the taste game (lib/taste-game.js has the rules; research/visual-onboarding/PLAN.md). Kept in
// brand_settings under `taste_game`: { plays: [{ id, seed, by, started_at, picks: [...], done_at, version }] }, newest
// last. A play is never overwritten: a new one is added, the older ones stay. When the last pick is in, the play
// proposes a look-stage version (lib/stages.js, source "picked"); the owner or an editor approves or vetoes it on the
// test file, like any version. Nothing here calls a model or pays: the picks and the profile are rules.
import { one, run } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as game from './taste-game.js';
import * as stages from './stages.js';

const KEY = 'taste_game', PLAYS_MAX = 20;
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const setting = k => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), k)?.value ?? null;
const read = () => { const v = parse(setting(KEY), null); return v && Array.isArray(v.plays) ? v : { plays: [] }; };
const write = v => run('INSERT OR REPLACE INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?)', B(), KEY, JSON.stringify({ plays: v.plays.slice(-PLAYS_MAX) }));

// The brand's name and its sentence ("What do you sell?"), for the drawn cards.
export function brandFace() {
  const b = one('SELECT id, name FROM brands WHERE id = ?', B()) || { id: B(), name: '' };
  const answers = parse(setting('answers'), {}) || {};
  return { id: b.id, name: b.name || 'Your brand', line: String(answers.sell?.text || '').trim().slice(0, 80) };
}
// The brand already has its own logo and colours: said in the onboarding, a logo uploaded, or colours in its kit.
export function hasLogo() {
  const answers = parse(setting('answers'), {}) || {};
  if ((answers.have?.pick || []).includes('logo') || setting('logo')) return true;
  try { return (brandCtx().look?.colours || []).length > 0; } catch { return false; }
}

export const plays = () => read().plays;
export const current = () => { const p = read().plays.at(-1); return p && !p.done_at ? p : null; };
export const last = () => read().plays.filter(p => p.done_at).at(-1) || null;

export function start(userId = null) {
  const v = read();
  const n = (v.plays.at(-1)?.id || 0) + 1;
  const play = { id: n, seed: `${B()}-${n}-${Date.now().toString(36)}`, by: userId, started_at: new Date().toISOString(), picks: [], done_at: null, version: null };
  v.plays.push(play);
  write(v);
  return play;
}

// What to show now for a play: { play, pair | grid | done, left, cards } with the cards in the shared reference shape.
export function view(play) {
  const d = game.deck(play.seed), nx = game.next(d, play.picks), face = brandFace();
  const ref = c => game.asReference(c, face);
  if (nx.pair) return { play: play.id, n: nx.pair.n, of: d.pairs.length, left: nx.left, mode: 'pair', cards: [ref(nx.pair.left), ref(nx.pair.right)] };
  if (nx.grid) return { play: play.id, mode: 'grid', pick: game.GRID_PICK, cards: nx.grid.map(ref) };
  return { play: play.id, done: true };
}

// One pick into the current play. When it was the last, the play proposes its look-stage version.
export function pick(p, userId = null) {
  const v = read(), play = v.plays.at(-1);
  if (!play || play.done_at) throw new Error('There is no game going on. Start one.');
  const d = game.deck(play.seed);
  const clean = game.checkPick(d, p);
  play.picks.push({ ...clean, at: new Date().toISOString() });
  let proposed = null;
  if (game.next(d, play.picks).done) {
    proposed = propose(d, play, userId);
    play.done_at = new Date().toISOString();
    play.version = proposed.version;
  }
  write(v);
  return { ...view(play), ...(proposed ? { proposed } : {}) };
}

// The look-stage version a finished play proposes: written by Vetto from the person's picks, the voice of the latest
// version kept as it is (the game does not learn a voice).
function propose(d, play, userId) {
  const prof = game.profile(d, play.picks);
  const prev = stages.latest('look');
  const voice = prev?.body?.voice && typeof prev.body.voice === 'object' ? prev.body.voice : null;
  const body = game.lookBody(d, prof, { has_logo: hasLogo(), voice });
  const r = stages.save('look', { summary: game.summaryOf(prof), body, sources: [], notes: [`From the taste game, play ${play.id}: ${prof.picks} picks, nothing paid.`] },
    userId, { author: 'vetto', vetto: { from: 'taste_game', play: play.id, seed: play.seed } });
  return { version: r.saved?.version ?? null, missing: r.missing, line: prof.line, profile: prof };
}

// The profile of the last finished play, for the result page.
export function result() {
  const p = last();
  if (!p) return null;
  const prof = game.profile(game.deck(p.seed), p.picks);
  return { play: p.id, version: p.version, done_at: p.done_at, profile: prof };
}
