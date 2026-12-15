// Where a brand API answer can be seen in the web app (Dec 2026, "break #2": Claude invented app places to look in).
// Every API answer whose subject has a page carries app_url, the full link: the environment's public address
// (PUBLIC_BASE_URL) + /b/<slug> + the page. An answer with no page gets none, and Claude says it does not know
// where it is in the app (tools/vetto-mcp/server.mjs, instructions). Only pages that exist: test/app-links.test.js
// checks each of them against the app's own routes.
import { config } from './config.js';
import { STAGES } from './stages.js';

// API path (after /api/v1) -> page. A function gets the match.
export const APP_PAGES = [
  [/^\/(pieces|batches|generate|briefs|figma\/jobs)(\/|$)/, () => '/batches'],   // a piece is a unit on Studio → Batches (lib/pieces.js); the board opens by account only
  [/^\/links$/, () => '/links'],
  [/^\/experiments(\/|$)/, () => '/experiments'],
  [/^\/arms\//, () => '/experiments'],
  [/^\/days$/, () => '/experiments'],
  [/^\/outreach(\/|$)/, () => '/outreach'],
  [/^\/coverage(\/|$)/, () => '/coverage'],
  [/^\/report$/, () => '/report'],
  [/^\/brand(\/kit)?$/, () => '/brand'],
  [/^\/rules(\/|$)/, () => '/core/rules'],   // the brand's own rules: Core → Rules
  [/^\/stages\/([a-z_]+)(\/|$)/, m => (STAGES[m[1]] ? `/core/test?open=${m[1]}` : '/core/test')],
  [/^\/stages$/, () => '/core/test'],
  [/^\/scan(\/|$)/, () => '/core/scan'],
  [/^\/steps$/, () => '/core/steps'],
  [/^\/almanac$/, () => '/core/almanac'],
  [/^\/strategies(\/|$)/, () => '/core/test/strategies'],
  [/^\/lens\/trends$/, () => '/radar/trends'],
  [/^\/lens\/(saves|suggest)(\/|$)/, () => '/radar'],
  [/^\/lens\/patterns$/, () => '/radar/patterns'],
  [/^\/lens\/tensions$/, () => '/radar/tensions'],
  [/^\/lens\/accounts(\/|$)/, () => '/radar/brands'],
  [/^\/lens\/ads$/, () => '/library'],
];

// The path of a page for an API path, or null.
export function appPage(apiPath) {
  const p = String(apiPath || '').replace(/^\/api\/v1/, '').replace(/\/+$/, '') || '/';
  for (const [re, page] of APP_PAGES) { const m = re.exec(p); if (m) return page(m); }
  return null;
}

// The full link: <public address>/b/<slug><page>, or null with no page or no brand.
export function appUrl(apiPath, slug) {
  const page = slug ? appPage(apiPath) : null;
  return page ? `${config.baseUrl}/b/${slug}${page}` : null;
}
