// The words a demo-mode reply uses (no Claude key, the "[demo]" answers). They come from the brand's own context: its name,
// what it is, the peers it is compared with, its money and its mascot. With no brand context (a missing kit group or no
// brand at all) they are neutral words, so a demo reply never speaks as another brand.
import { money } from '../market.js';

export function demoWords(ctx) {
  const name = ctx?.core?.name || 'the brand';
  const category = ctx?.words?.category || 'product';
  const cash = (n) => {
    try { if (ctx?.market?.currency && ctx?.market?.locale) return money(n, ctx.market); } catch { /* neutral below */ }
    return `${n} off`;
  };
  return {
    name,
    category,
    peers: ctx?.words?.peers || `another ${category}`,
    mascot: ctx?.identity?.mascot?.name || '',
    cta: ctx?.identity?.end_card || `Try ${name}.`,
    tag: `#${name.replace(/[^\p{L}\p{N}]+/gu, '')}`,
    cash,
  };
}
