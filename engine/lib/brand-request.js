// The brand of every request (multi-brand plan, PR1, decision D6): the address names it, /b/<slug>/…, and the server
// checks on every request that the person may open it. Runs right after the session (server.js), before any page.
//   /b/<slug>/<rest>   the brand by its slug. Not signed in: to the sign-in page. A brand that does not exist, is
//                      archived, or that this person is not in: 404, the same answer, so a brand's existence never
//                      shows. Staff (users.platform_admin) open every live brand. The rest of the request sees <rest>
//                      (req.url), runs inside withBrand (lib/brand-context.js) with req.brand and req.membership set,
//                      and the brand becomes the person's last-used one (users.last_brand_id, sessions.brand_id).
//   an old address     a page opened in the browser (GET, Sec-Fetch-Mode: navigate) goes to /b/<last brand>/<same path>.
//                      Anything else (a form post, a fetch, JSON) is answered in the last-used brand, still checked:
//                      the pages rewrite their own links (public/fx/brand-path.js), so this is what old tabs, bookmarks
//                      and scripts send.
//   PUBLIC             no session, or not a brand page: each finds its brand from the object it serves, never a default.
// The list of public routes and how each finds its brand is PUBLIC_ROUTES below; test/brand-request.test.js checks it.
import { one, all, run, addColumn } from './db.js';
import { withBrand } from './brand-context.js';

addColumn('users', 'last_brand_id', 'INTEGER REFERENCES brands(id)');
// Phase 3, PR C (decision of 7 Dec 2026): money over the cap, public posts and any character or real person are approved
// by the brand's owner, or by a member the owner names as an approver, for that brand only. A Vetto admin who is not a
// member of the brand does not approve there.
addColumn('memberships', 'approver', 'INTEGER NOT NULL DEFAULT 0');

export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const PREFIX = /^\/b\/([^/?#]+)(\/[^?#]*)?(\?.*)?$/;

// Paths that are never a brand's page, so they never get /b/<slug>: signing in, the person's own account, the
// onboarding (its brand step works on the session's brand), the files, and the public addresses below. One list, read
// by the server and sent to the page (public/fx/brand-path.js), so the two never disagree.
export const NOT_BRAND_PATHS = ['b', 'static', 'login', 'logout', 'join', 'legal', 'welcome', 'health', 'swap-tmp', 'd', 'p', 'go',
  'auth', 'onboarding', 'account', 'api/radar', 'api/clean', 'api/footage', 'api/v1'];
export const NOT_BRAND_SOURCE = `^/(${NOT_BRAND_PATHS.map(p => p.replace(/[/]/g, '\\/')).join('|')})(?:[/?#]|$)`;
const NOT_BRAND = new RegExp(NOT_BRAND_SOURCE);
// The TikTok domain checks (server.js), served from the site root.
const ROOT_FILE = /^\/tiktok[\w-]+\.txt$/;
export const isBrandPath = p => !NOT_BRAND.test(p) && !ROOT_FILE.test(p);

// ---------------------------------------------------------------- reading
const live = 'archived_at IS NULL';
export const brandBySlug = slug => (SLUG.test(String(slug)) ? one(`SELECT id, slug, name FROM brands WHERE slug = ? AND ${live}`, String(slug)) : null) || null;
export const brandById = id => one(`SELECT id, slug, name FROM brands WHERE id = ? AND ${live}`, Number(id)) || null;
const isStaff = user => Boolean(user?.platform_admin);

// The person's role in a live brand: their membership's role, 'staff' for Vetto staff without one, or null.
export function roleIn(user, brandId) {
  if (!user || !brandId) return null;
  const m = one(`SELECT m.role FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.user_id = ? AND m.brand_id = ? AND m.removed_at IS NULL AND b.${live}`, user.id, Number(brandId));
  if (m) return m.role;
  return isStaff(user) && brandById(brandId) ? 'staff' : null;
}

// The person's membership in a live brand: { role, approver }, the role as roleIn gives it ('staff' without one), or null.
export function memberOf(user, brandId) {
  const role = roleIn(user, brandId);
  if (!role) return null;
  const m = role === 'staff' ? null : one('SELECT approver FROM memberships WHERE user_id = ? AND brand_id = ? AND removed_at IS NULL', user.id, Number(brandId));
  return { role, approver: role === 'owner' || Boolean(m?.approver) };
}
// Who approves money, public posts and people in a brand: its owner, or a member the owner named as an approver.
export const approves = membership => Boolean(membership && membership.role !== 'staff' && membership.role !== 'viewer' && membership.approver);
export const canApprove = req => approves(req?.membership);
// Who edits the brand's own words (the Brain and the Core → Rules tab): its owner and its editors, approver or not. A viewer reads only;
// Vetto staff outside the brand do not edit (as for approving). Money stays with approvers.
export const canEdit = req => ['owner', 'editor'].includes(req?.membership?.role);

// The brands a person can open, for the switcher: their memberships, or every live brand for staff.
export function brandChoices(user) {
  if (!user) return [];
  if (isStaff(user)) return all(`SELECT id, slug, name, onboarded_at, NULL AS role FROM brands WHERE ${live} ORDER BY id`);
  return all(`SELECT b.id, b.slug, b.name, b.onboarded_at, m.role FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.user_id = ? AND m.removed_at IS NULL AND b.${live} ORDER BY b.id`, user.id);
}

// The brand an old address means for this person: this session's brand, then the last-used one, then the first they
// can open. Each is checked again, so a removed membership or an archived brand is never used. null: no brand at all.
export function lastBrand(user, session = {}) {
  if (!user) return null;
  const last = one('SELECT last_brand_id FROM users WHERE id = ?', user.id)?.last_brand_id;
  for (const id of [session?.bid, last]) if (id && roleIn(user, id)) return brandById(id);
  return brandChoices(user)[0] || null;
}

function remember(req, brand) {
  run('UPDATE users SET last_brand_id = ? WHERE id = ? AND last_brand_id IS NOT ?', brand.id, req.user.id, brand.id);
  if (req.session?.sid) run('UPDATE sessions SET brand_id = ? WHERE id = ? AND brand_id IS NOT ?', brand.id, req.session.sid, brand.id);
  if (req.session) req.session.bid = brand.id;
}

// ---------------------------------------------------------------- the public routes
// Every address answered without a member session, and where its brand comes from. brand(req) returns a brand id or
// null (then the route answers 404 as it does today); none of them falls back to a brand.
const bySql = sql => value => one(sql, String(value))?.brand_id ?? null;
const bearer = req => /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1]?.trim() || null;
// A Shortcut token: a membership's own token names its brand; a person's old token (users.api_token) means the brand
// that person last used, checked like any other (the tokens move to memberships in PR4).
function tokenBrand(req) {
  const t = bearer(req);
  if (!t) return null;
  const m = one(`SELECT m.brand_id FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.api_token = ? AND m.removed_at IS NULL AND b.${live}`, t);
  if (m) return m.brand_id;
  const u = one('SELECT * FROM users WHERE api_token = ? AND disabled_at IS NULL', t);
  return u ? lastBrand(u)?.id ?? null : null;
}
// A brand API key (routes/api.js): only a membership's own token, which names one brand. A person's old token does not
// open the API: it would mean "the brand they last used", which changes as they click.
function keyBrand(req) {
  const t = bearer(req);
  if (!t) return null;
  return one(`SELECT m.brand_id FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.api_token = ? AND m.removed_at IS NULL AND b.${live}`, t)?.brand_id ?? null;
}
// The TikTok OAuth return: the brand written into the signed session cookie by /auth/tiktok/start, if the person is
// still in it.
function oauthBrand(req) {
  const id = Number(req.session?.oauthBrand) || null;
  return id && req.user && roleIn(req.user, id) ? id : null;
}

// found: the address names one object; when it matches none, the answer is 404 here, before the page reads anything.
export const PUBLIC_ROUTES = [
  { path: /^\/d\/([^/?#]+)/, what: 'Drop page, its picture and its reservation (/d/<slug>)', found: true, brand: (req, m) => bySql('SELECT brand_id FROM drops WHERE slug = ? /* every brand */')(m[1]) },
  { path: /^\/p\/([^/?#]+)/, what: 'Panel member: their concepts, media and vote (/p/<token>)', found: true, brand: (req, m) => bySql('SELECT brand_id FROM panel_members WHERE token = ? /* every brand */')(m[1]) },
  { path: /^\/go\/([^/?#]+)/, what: 'Tracked link redirect (/go/<code>)', found: true, brand: (req, m) => bySql('SELECT brand_id FROM tracked_links WHERE code = ? /* every brand */')(m[1]) },
  { path: /^\/api\/(radar|clean|footage)$/, what: 'iOS Shortcut: save, clean download, footage (Bearer token)', brand: req => tokenBrand(req) },
  { path: /^\/api\/v1(\/|$)/, what: 'The brand API for Claude and other agents (Bearer: a membership key, routes/api.js)', brand: req => keyBrand(req) },
  { path: /^\/auth\/tiktok\/callback$/, what: 'TikTok OAuth return (brand in the signed state cookie)', brand: req => oauthBrand(req) },
  // No brand data at all.
  { path: /^\/swap-tmp\//, what: 'A file a model fetches during a paid call (random name, no row read)', brand: null },
  { path: /^\/(login|logout|join|legal|welcome|health)(\/|$)/, what: 'Sign-in, sign-out, joining by invitation, legal pages, landing page, health', brand: null },
  { path: /^\/tiktok[\w-]+\.txt$/, what: 'TikTok domain verification files', brand: null },
];
export const publicRoute = p => PUBLIC_ROUTES.find(r => r.path.test(p)) || null;

// ---------------------------------------------------------------- the middleware
// Location headers of a brand page keep its prefix: res.redirect('/productions/5') goes to /b/<slug>/productions/5.
function keepPrefix(res, prefix) {
  const location = res.location.bind(res);
  res.location = url => location(typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && isBrandPath(url) ? prefix + url : url);
}

// A browser opening a page (a link, the address bar, a bookmark) says so in Sec-Fetch-Mode; a script's fetch does not.
const wantsPage = req => (req.method === 'GET' || req.method === 'HEAD') && req.get('sec-fetch-mode') === 'navigate';

export function brandMiddleware(notFound) {
  return (req, res, next) => {
    const m = PREFIX.exec(req.url);
    if (m) {
      if (!req.user) return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
      const brand = brandBySlug(decodeURIComponentSafe(m[1]));
      const role = brand && roleIn(req.user, brand.id);
      if (!role) return res.status(404).send(notFound(req));
      req.url = `${m[2] || '/'}${m[3] || ''}`;
      req.brandPrefix = `/b/${brand.slug}`;
      req.brand = brand;
      req.membership = memberOf(req.user, brand.id);
      remember(req, brand);
      keepPrefix(res, req.brandPrefix);
      return withBrand(brand, next);
    }
    const pub = publicRoute(req.path);
    if (pub) {
      const id = pub.brand ? pub.brand(req, pub.path.exec(req.path)) : null;
      const brand = id ? brandById(id) : null;
      if (!brand) return pub.found ? res.status(404).send(notFound(req)) : next();
      req.brand = brand;
      return withBrand(brand, next);
    }
    if (!req.user) return next();
    const brand = lastBrand(req.user, req.session);
    if (!brand) return next();   // a person with no brand yet: the onboarding and the account pages
    if (isBrandPath(req.path) && wantsPage(req)) return res.redirect(`/b/${brand.slug}${req.originalUrl}`);
    req.brand = brand;
    req.membership = memberOf(req.user, brand.id);
    remember(req, brand);
    return withBrand(brand, next);
  };
}

function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return ''; } }

