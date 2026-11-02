// Which space each page belongs to (rebrand, PLAN-REBRAND.md). Kept apart from lib/spaces.js, which reads the tables:
// the menu (lib/html.js) needs only this, and must not load the database modules before their tables exist.
// Every page, by its route. A route not listed takes the space of the longest listed route it starts with
// (/productions/:id/file/:n is a file of /productions/:id). Hub also holds the public pages and the machine's own paths.
export const PAGES = {
  hub: ['/', '/hub', '/now', '/r16/data.json', '/r16/layout/:space', '/login', '/account', '/help', '/admin/users', '/admin/doctor', '/admin/spaces.json', '/design', '/legal/privacy',
    '/legal/terms', '/radar/shortcut', '/welcome', '/d/:slug', '/p/:token', '/health', '/search.json', '/status.json', '/files/:name', '/static',
    '/swap-tmp/:name', '/auth/tiktok/start', '/auth/tiktok/callback'],
  core: ['/core', '/brand', '/brand/book', '/brand/end-clip', '/brand/method/:id', '/method', '/method/:kind/:id', '/characters', '/characters/:id'],
  lens: ['/lens', '/radar', '/radar/:id', '/radar/patterns', '/radar/tensions', '/radar/brands', '/radar/brands/:platform/:handle',
    '/radar/brands/compare/:id', '/library', '/radar/download'],
  studio: ['/studio', '/units', '/ideas', '/ideas/:id', '/units/:id', '/batches', '/batches/:id', '/batches/calendar', '/batches/status',
    '/productions', '/productions/:id', '/footage', '/characters/put', '/characters/swaps/:id', '/concepts/:id', '/to-post', '/posting'], // /posting: the old address of /to-post
  signal: ['/signal', '/to-post/posted', '/to-post/tonight', '/downloads', '/learnings', '/sprints', '/sprints/new', '/sprints/:id',
    '/sprints/:id/lab', '/variants/:id', '/gates', '/gates/panel', '/skill-tests/:id', '/skill-tests/:id/vote', '/paid'],
  stage: ['/stage', '/campaigns', '/campaigns/new', '/campaigns/:id', '/drops', '/drops/new', '/units/:id/ad-plan'],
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
