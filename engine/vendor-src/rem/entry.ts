// What Vetto uses from REM (reverse-engineer-marketing): the evidence collection and what reads it.
// Not the report writer (analyze/synthesize.ts): Vetto writes with its own Claude client (lib/claude.js).
export { reverseEngineer, VERSION, AREAS } from "rem-src/index.ts";
export { parseTarget } from "rem-src/target.ts";
export { renderMarkdown } from "rem-src/report/markdown.ts";
export { validateReport } from "rem-src/report/validate.ts";
export { diffRuns, renderDiff } from "rem-src/report/diff.ts";
export { loadHarness } from "rem-src/harness.ts";
export { extractSocials, extractAppIds, linksInScripts } from "rem-src/sources/html.ts";
export { ScrapeCreators, scrapeCreatorsFromEnv } from "rem-src/sources/scrapecreators.ts";
