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
import * as references from './references.js';
import { idOf, localId } from './references-drawn.js';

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
  // the shared reference shape, its id naming the deck (lib/references-drawn.js idOf), so two plays never share a card
  const ref = c => ({ ...game.asReference(c, face), id: idOf(play.seed, c.id) });
  if (nx.pair) return { play: play.id, n: nx.pair.n, of: d.pairs.length, left: nx.left, mode: 'pair', cards: [ref(nx.pair.left), ref(nx.pair.right)] };
  if (nx.grid) return { play: play.id, mode: 'grid', pick: game.GRID_PICK, cards: nx.grid.map(ref) };
  return { play: play.id, done: true };
}

// One pick into the current play. Each is also a row of the shared reference picks (lib/references.js recordPick,
// purpose taste, set taste:<seed>): the card picked in a pair (yes), a "neither" with its reason, the grid's three (yes).
// said: { said_in: 'page'|'chat'|'api', said_by, request }, passed to recordPick (only the person's own picks are kept).
// When it was the last, the play proposes its look-stage version.
export function pick(p, userId = null, said = { said_in: 'page' }) {
  const v = read(), play = v.plays.at(-1);
  if (!play || play.done_at) throw new Error('There is no game going on. Start one.');
  const d = game.deck(play.seed);
  const clean = game.checkPick(d, Array.isArray(p?.grid) ? { grid: p.grid.map(id => localId(play.seed, id)) } : p);
  const set = `taste:${play.seed}`, ref = id => idOf(play.seed, id);
  // the shared picks first: a pick it refuses (not the person's own) is not kept in the play either
  if (clean.grid) clean.grid.forEach(id => references.recordPick({ purpose: 'taste', set_id: set, card_id: ref(id), source: 'drawn', verdict: 'yes', round: d.pairs.length + 1 }, userId, said));
  else {
    const pair = d.pairs.find(x => x.n === clean.n);
    const card = clean.pick === 'neither' ? `pair:${pair.left.id}|${pair.right.id}` : (clean.pick === 'left' ? pair.left : pair.right).id;
    references.recordPick({ purpose: 'taste', set_id: set, card_id: ref(card), source: 'drawn', verdict: clean.pick === 'neither' ? 'neither' : 'yes', reason: clean.reason || '', round: clean.n }, userId, said);
  }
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
