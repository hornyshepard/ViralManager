// The one list of words that belong to brand 1 (FeedMe) and to no other brand's kit, prompt or fixture. Matching is
// case-sensitive substring, except NL and EUR, which match only as whole words. Used by the Test Brand check here and by
// the later tasks that scan a built prompt for a leaked FeedMe word.
export const FORBIDDEN = ['FeedMe', 'feedme', 'Feed Me', 'feedmeplzthanks', 'Amsterdam', 'Netherlands', 'NL', 'student', '€', 'EUR', 'BLOB',
  'Fred May', 'Frank Mey', 'Dumitru', 'Alina', 'Stop scrolling. Just eat.', 'FMPT2', 'Hongry', 'hongry'];
const WHOLE = new Set(['NL', 'EUR']);

export function findForbidden(text) {
  const s = String(text);
  return FORBIDDEN.filter(w => (WHOLE.has(w) ? new RegExp(`\\b${w}\\b`).test(s) : s.includes(w)));
}
