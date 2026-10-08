// Claude does the text work: format analysis, the adaptation chat, scripts and words on screen, variants, ads, brand
// checks, and the sprint tests. It proposes; people decide. Demo mode returns clearly marked placeholder output.
// This file is a facade (7 Oct 2026): it re-exports the same names as before, so no import elsewhere had to change.
// The code lives in:
// - lib/claude/client.js: the API client (ask, the stream, retries, effort, the generation log);
// - lib/prompts/shared.js: the system prompt, the text helpers, team choices, branding levels and shared constants;
// - lib/prompts/brand.js, radar-adapt.js, production.js, ads.js, legacy-sprints.js: the prompts, one file per owner
//   (lib/prompts/README.md). Each prompt's demo answer sits next to it.
// test/prompts-snapshot.test.js keeps every prompt exactly as sent: a prompt change shows as a diff of test/snapshots/.
export { ClaudeError, readStream, ask, parseJson } from './claude/client.js';
export {
  TEAM_CHOICES, teamBlock, BRANDING, BRANDING_HINT, BRANDING_DEFAULT, brandingOf, wantsBrandLook, brandLookFor, SCRIPT_DURATIONS, VOUCHERS,
  AD_VOUCHERS, AD_FORMATS
} from './prompts/shared.js';
export {
  RULEBOOK, ANCHOR_SPEC, BRAND_CODES, anchorRule, swapTest, rewriteGeneric, brandProfile, compareBrands, SUGGEST_MAX, suggestBrandUpdates
} from './prompts/brand.js';
export {
  analyzeRadarItem, readParts, ADAPT, originalPacing, pacingText, MATERIAL, oneCopy, cleanMedia, cleanDeep, beatSpan, adaptChat
} from './prompts/radar-adapt.js';
export {
  writeScript, OVERLAY_END, cleanOverlay, writeOverlay, VARIANT_AXES, VARIANTS_MAX, fixVoucher, voucherIssues, cleanVariant, offerSlot, offerCaption,
  cleanOffer, cleanHook, writeVariants, HEADLINE_WORDS, writeHeadlines
} from './prompts/production.js';
export {
  AD_FUNNELS, AD_OBJECTIVES, AD_ANGLES, AD_CTAS, AD_VARIABLES, AD_METRICS, AD_LIMITS, AD_COUNT, voucherOf, cleanAds, PINNED, suggestAds
} from './prompts/ads.js';
export { groupTensions, generateConcepts, writeLines } from './prompts/legacy-sprints.js';
