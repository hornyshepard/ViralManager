// Names from before the "more <brand>" rename (phase 6, R5, 9 Dec 2026), kept in one place so old rows and old links
// still work. New code writes only the new names; these are read next to them, never written.
//   OLD.more         the route /…/<old>[/undo] → /…/more-brand (a POST to the old address reaches the same handler)
//   OLD.rewriteKind  the taste kind → brand_rewrite (old rows keep their kind and read with the same label)
//   OLD.version      a profile playbook entry's field → brand_version
//   OLD.why          a comparison move's field → why_for_brand
//   OLD.wordsTag     the comment tag a voice file's word timings sit under → vetto-words: (lib/voice.js, the Hypit Provider)
export const OLD = Object.freeze({
  more: 'more-feedme',
  rewriteKind: 'feedme_rewrite',
  version: 'feedme_version',
  why: 'why_for_feedme',
  wordsTag: 'feedme-words:',
});

export const MORE = 'more-brand';
export const REWRITE_KIND = 'brand_rewrite';

// A playbook entry's "<brand> version" and a comparison move's "why for <brand>", from the new field or the old one.
export const brandVersionOf = s => s?.brand_version ?? s?.[OLD.version] ?? '';
export const whyForBrandOf = t => t?.why_for_brand ?? t?.[OLD.why] ?? '';

// Express middleware: a POST to an old "more" address goes on as if it had been sent to the new one (same handler, same
// body, no redirect), so a page opened before the rename still works.
const OLD_PATH = new RegExp(`/${OLD.more}(?=(?:/undo)?(?:\\?|$))`);
export function oldMoreAddresses(req, res, next) {
  if (req.method === 'POST' && OLD_PATH.test(req.path)) req.url = req.url.replace(OLD_PATH, `/${MORE}`);
  next();
}
