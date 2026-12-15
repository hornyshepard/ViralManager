// What a person removed on the brand page (Remove on an almanac card or on a scan image), read by everything that offers
// the same things to the chat: vetto_almanac, vetto_scan, vetto_references, the stage cards.
//
// How a removal is stored and keyed (routes/brand-page.js, POST /brand/page/feedback): one row in brand_page_items, section
// 'fb', ref = "kn<card id>" for an almanac card ("strategy.goals", "sent-12") and "sc<content id>" for a scan image, data
// { act: 'removed' }. The key is the item's own stable id, never its text and never the scan or the stage version, so:
//  - a later scan or a saved stage that writes the same card or finds the same image does not bring it back;
//  - the way back is "Undo" on the page (act 'undo' drops the row); nothing else, no agent, restores it.
// Only act 'removed' hides. "Keep" and "Don't do this" (a precedent) do not.
import { all } from './db.js';
import { B } from './brand-context.js';

const keys = prefix => {
  try { return new Set(all("SELECT ref, data FROM brand_page_items WHERE brand_id = ? AND section = 'fb' AND ref LIKE ?", B(), `${prefix}%`)
    .filter(r => { try { return JSON.parse(r.data)?.act === 'removed'; } catch { return false; } }).map(r => r.ref.slice(prefix.length))); } catch { return new Set(); }
};
export const removedCards = () => keys('kn');
export const removedScanIds = () => keys('sc');

// The links (page and picture) of the removed scan images, from this brand's finished scans, so an image that shows up
// in another list (the references the chat offers) is hidden too.
export function removedScanLinks(contentOf) {
  const ids = removedScanIds();
  if (!ids.size) return { ids, links: new Set() };
  const links = new Set();
  try {
    for (const r of all("SELECT id FROM brand_scans WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 5", B())) {
      for (const c of contentOf(r.id)) if (ids.has(String(c.id))) { if (c.url) links.add(c.url); if (c.thumb) links.add(c.thumb); }
    }
  } catch { /* nothing to resolve: the ids still hide */ }
  return { ids, links };
}
// "N hidden because you removed them", for the answer.
export const hiddenSay = (n, what) => (n ? `${n} ${what}${n === 1 ? ' was' : 's were'} hidden because the person removed ${n === 1 ? 'it' : 'them'} on the brand page. Do not bring ${n === 1 ? 'it' : 'them'} back; they can restore ${n === 1 ? 'it' : 'them'} there.` : undefined);
