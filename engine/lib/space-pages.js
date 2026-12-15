// Which space each page belongs to (rebrand, PLAN-REBRAND.md). Kept apart from lib/spaces.js, which reads the tables:
// the menu (lib/html.js) needs only this, and must not load the database modules before their tables exist.
// Every page, by its route. A route not listed takes the space of the longest listed route it starts with
// (/productions/:id/file/:n is a file of /productions/:id). Hub also holds the public pages and the machine's own paths.
export const PAGES = {
  hub: ['/', '/hub', '/now', '/r16/data.json', '/r16/layout/:space', '/veil.json', '/login', '/join/:token', '/account', '/help', '/admin/users', '/admin/people', '/admin/doctor', '/admin/spaces.json', '/design', '/legal/privacy', '/legal/privacy.html',
    '/legal/terms', '/legal/terms.html', '/radar/shortcut', '/welcome', '/d/:slug', '/p/:token', '/health', '/search.json', '/status.json', '/files/:name', '/static',
    '/swap-tmp/:name', '/go/:code', '/auth/tiktok/start', '/auth/tiktok/callback', '/auth/instagram/start', '/auth/instagram/callback', '/today/pick', '/today/build',
    '/connections/tiktok-ads/start', '/connections/tiktok-ads/callback', '/connections/tiktok-business/start', '/connections/tiktok-business/callback', '/onboarding/account', '/onboarding/brand', '/onboarding/tour.json', '/onboarding/tour',
    '/onboarding/brand.json', '/onboarding/new-brand', '/onboarding/scan', '/onboarding/scan/:id.json', '/light', '/flows', '/flows/:id', '/flows/api/:id'], // Vetto light (routes/flows.js)
  core: ['/core', '/core/almanac', '/core/rules', '/core/scan', '/core/test', '/core/steps', '/team', '/brand', '/brand/book', '/brand/end-clip', '/brand/method/:id', '/method', '/method/:kind/:id', '/characters', '/characters/:id'],
  lens: ['/lens', '/radar', '/radar/:id', '/radar/trends', '/radar/patterns', '/radar/tensions', '/radar/brands', '/radar/brands/:platform/:handle',
    '/radar/brands/compare/:id', '/library', '/radar/download'],
  studio: ['/studio', '/units', '/ideas', '/ideas/:id', '/units/:id', '/batches', '/batches/:id', '/batches/calendar', '/batches/status',
    '/productions', '/productions/:id', '/footage', '/characters/put', '/characters/swaps/:id', '/concepts/:id', '/to-post', '/posting', '/studio/hooks', '/studio/judge', '/publications/:id'], // /posting: the old address of /to-post
  signal: ['/signal', '/to-post/posted', '/to-post/tonight', '/downloads', '/learnings', '/sprints', '/sprints/new', '/sprints/:id',
    '/sprints/:id/lab', '/variants/:id', '/gates', '/gates/panel', '/skill-tests/:id', '/skill-tests/:id/vote', '/paid', '/links', '/signal/diagnosis', '/tiktok/target.json', '/tiktok', '/experiments', '/experiments/boost-tests', '/coverage', '/report', '/report.txt'],
  stage: ['/stage', '/campaigns', '/campaigns/new', '/campaigns/:id', '/outreach', '/drops', '/drops/new', '/units/:id/ad-plan', '/stage/store', '/stage/tests', '/stage/spend'],
  atlas: ['/atlas', '/to-post/accounts', '/connect', '/account-plans'],
};
const pattern = route => new RegExp(`^${route.replace(/[.]/g, '\\.').replace(/:[a-z]+/gi, '[^/]+')}`);
// The most specific first: a fixed word beats a :param at the same place (/radar/patterns before /radar/:id).
const ROUTES = Object.entries(PAGES).flatMap(([s, rs]) => rs.map(r => ({ r, s, exact: new RegExp(`${pattern(r).source}$`), prefix: new RegExp(`${pattern(r).source}(/|$)`) })))
  .sort((a, b) => b.r.split('/').length - a.r.split('/').length || (a.r.match(/:/g) || []).length - (b.r.match(/:/g) || []).length);

export function pageSpace(path) {
  const p = String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (p === '/') return 'hub';
  const hit = ROUTES.find(x => x.exact.test(p)) || ROUTES.filter(x => x.r !== '/').find(x => x.prefix.test(p));
  return hit ? hit.s : null;
}

// ---------------------------------------------------------------- page types (rebrand stage 0a, 2 Nov 2026)
// Every page route has one of the twelve types of .claude/board/ROUND16-PAGE-SYSTEM.md §3 (A–E drawn in round 16, F–L
// proposals). The type decides which round 16 parts a page wears: only A–E show "Customize"; the head is for A only.
// Machine paths (no page for a person) are listed apart. A test keeps the two lists covering every route of PAGES.
export const PAGE_TYPES = {
  A: 'Space dashboard', B: 'Tab view', C: 'Collection', D: 'Calendar or board', E: 'Detail', F: 'Editor', G: 'Flow',
  H: 'Reader', I: 'Settings', J: 'Threshold', K: 'Public', L: 'Notice',
};
export const TYPES = {
  // Hub, settings and public
  '/': 'A', '/now': 'B', '/hub': 'J', '/login': 'J', '/join/:token': 'J', '/account': 'I', '/help': 'H', '/admin/users': 'I', '/admin/people': 'I', '/admin/doctor': 'I', '/design': 'H',
  '/legal/privacy': 'K', '/legal/terms': 'K', '/legal/privacy.html': 'K', '/legal/terms.html': 'K', '/radar/shortcut': 'H', '/welcome': 'K', '/d/:slug': 'K', '/p/:token': 'K',
  '/onboarding/account': 'J', '/onboarding/brand': 'J',
  '/light': 'C', '/flows': 'C', '/flows/:id': 'G',
  // Core
  '/core': 'A', '/core/almanac': 'H', '/core/rules': 'I', '/core/scan': 'H', '/core/test': 'H', '/core/steps': 'H', '/team': 'I', '/brand': 'H', '/brand/book': 'H', '/brand/method/:id': 'H', '/method': 'H', '/method/:kind/:id': 'H',
  '/characters': 'B', '/characters/:id': 'E',
  // Lens
  '/lens': 'A', '/radar': 'C', '/radar/:id': 'E', '/radar/trends': 'C', '/radar/patterns': 'C', '/radar/tensions': 'C', '/radar/brands': 'C',
  '/radar/brands/:platform/:handle': 'E', '/radar/brands/compare/:id': 'E', '/library': 'C', '/radar/download': 'F',
  // Studio
  '/studio': 'A', '/units': 'C', '/ideas': 'C', '/ideas/:id': 'E', '/units/:id': 'E', '/batches': 'D', '/batches/:id': 'E',
  '/batches/calendar': 'D', '/batches/status': 'D', '/productions': 'C', '/productions/:id': 'G', '/footage': 'C',
  '/characters/put': 'F', '/characters/swaps/:id': 'G', '/concepts/:id': 'E', '/to-post': 'C', '/posting': 'C', '/studio/hooks': 'B', '/studio/judge': 'B',
  // Signal
  '/signal': 'A', '/to-post/posted': 'C', '/to-post/tonight': 'F', '/downloads': 'F', '/learnings': 'H', '/sprints': 'C',
  '/sprints/new': 'F', '/sprints/:id': 'G', '/sprints/:id/lab': 'G', '/variants/:id': 'E', '/gates': 'G', '/gates/panel': 'G',
  '/skill-tests/:id': 'E', '/skill-tests/:id/vote': 'F', '/paid': 'C', '/links': 'C', '/signal/diagnosis': 'B', '/tiktok': 'B', '/experiments': 'B', '/experiments/boost-tests': 'B', '/coverage': 'C', '/report': 'C',
  // Stage
  '/stage': 'A', '/campaigns': 'C', '/campaigns/new': 'F', '/campaigns/:id': 'G', '/outreach': 'C', '/drops': 'C', '/drops/new': 'F', '/units/:id/ad-plan': 'G',
  '/stage/store': 'B', '/stage/tests': 'B', '/stage/spend': 'B',
  // Atlas
  '/atlas': 'A', '/to-post/accounts': 'C', '/connect': 'I', '/account-plans': 'F',
};
// Paths that draw no page for a person (files, JSON, the TikTok handshake): outside the design.
export const MACHINE = ['/admin/spaces.json', '/health', '/search.json', '/status.json', '/files/:name', '/static', '/swap-tmp/:name', '/go/:code',
  '/auth/tiktok/start', '/auth/tiktok/callback', '/auth/instagram/start', '/auth/instagram/callback', '/connect/instagram/disconnect', '/connections/tiktok-ads/start', '/connections/tiktok-ads/callback',
  '/connections/tiktok-business/start', '/connections/tiktok-business/callback', '/tiktok/target.json', '/today/pick', '/today/build', '/brand/end-clip', '/r16/data.json', '/r16/layout/:space', '/veil.json', '/onboarding/tour.json', '/onboarding/tour', '/onboarding/brand.json', '/onboarding/new-brand', '/onboarding/scan', '/onboarding/scan/:id.json',
  '/publications/:id', '/flows/api/:id', '/report.txt'];
// The page types that show the Customize button (§3: dashboards, tabs, collections, boards, details).
export const CUSTOMIZABLE = new Set(['A', 'B', 'C', 'D', 'E']);

// The route a path is drawn by ('/radar/12' → '/radar/:id'): exact first, then the longest route it starts with.
export function pageRoute(path) {
  const p = String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (p === '/') return '/';
  const hit = ROUTES.find(x => x.exact.test(p)) || ROUTES.filter(x => x.r !== '/').find(x => x.prefix.test(p));
  return hit ? hit.r : null;
}
export const pageType = (path, route = null) => TYPES[route] || TYPES[pageRoute(path)] || null;

// The tab an adjacent page sits under, when its address does not start with the tab's own (§4.3).
export const TAB_OF = {
  '/brand/book': '/brand', '/brand/method/:id': '/brand', '/method': '/brand', '/method/:kind/:id': '/brand',
  '/radar/download': '/radar', '/units': '/batches', '/ideas': '/batches', '/ideas/:id': '/batches', '/units/:id': '/batches', '/concepts/:id': '/batches',
  '/footage': '/productions', '/characters/put': '/productions', '/characters/swaps/:id': '/productions', '/posting': '/to-post',
  '/variants/:id': '/sprints', '/gates': '/sprints', '/gates/panel': '/sprints', '/skill-tests/:id': '/sprints', '/skill-tests/:id/vote': '/sprints',
  '/units/:id/ad-plan': '/campaigns', '/account-plans': '/to-post/accounts',
};
