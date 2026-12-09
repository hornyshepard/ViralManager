// The taste game's drawn cards as a source of the shared reference picker (lib/references.js): registerSource('drawn').
// A drawn card is made here from our own palettes and OFL fonts (lib/taste-game.js), with the brand's name and sentence
// on it: no picture, nothing fetched, nothing paid. Its id names the deck it comes from (drawn:<seed>:<card>), so the
// same card in two plays stays two cards. Only the taste game asks for them: for any other purpose it gives none.
//   taste, with a play going on: the cards that play shows now (a pair, or the grid)
//   taste, no play going on: the grid of a deck made for the brand, to look at
import { registerSource } from './references.js';
import * as game from './taste-game.js';
import * as play from './taste-play.js';

export const idOf = (seed, cardId) => `drawn:${seed}:${cardId}`;
// 'drawn:<seed>:g4' → 'g4' when it is of this deck; anything else as it is
export const localId = (seed, id) => { const s = String(id ?? ''), p = `drawn:${seed}:`; return s.startsWith(p) ? s.slice(p.length) : s; };

registerSource('drawn', {
  cards(brandId, { purpose = 'brief', limit = 9 } = {}) {
    if (purpose !== 'taste') return [];
    const now = play.current();
    if (now) return play.view(now).cards || [];
    const seed = `${brandId}-look`, face = play.brandFace();
    return game.deck(seed).grid.slice(0, limit).map(c => ({ ...game.asReference(c, face), id: idOf(seed, c.id) }));
  },
});
