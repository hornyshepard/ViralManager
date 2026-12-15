import { modes } from './config.js';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { one, all } from './db.js';
import { B, currentBrand } from './brand-context.js';
import * as characters from './characters.js';
import { isOn as paidOn } from './paid.js';
import * as taste from './taste.js';
import { pageSpace, pageRoute, pageType, TYPES, TAB_OF, CUSTOMIZABLE } from './space-pages.js';
import { status as vettoStatus } from './status.js';
import { brandChoices, memberOf, NOT_BRAND_SOURCE } from './brand-request.js';
import { faceOf } from './brandbook.js';
import { brandCtx } from './brand-kit-store.js';
import { goalPageOf } from './goal-page.js';

// The logo on the panel and drop pages: Vetto's own mark when a file is dropped in public/brand/ (logo.svg or logo.png),
// else the brand's app icon from its kit (look.logo), else none (no <img>). A drop page shows it only when ticked.
const VETTO_LOGO = ['logo.svg', 'logo.png'].map(f => path.join(ROOT, 'public', 'brand', f)).filter(f => fs.existsSync(f))
  .map(f => `/static/brand/${path.basename(f)}`)[0] || '';
export const logoUrl = (ctx, own = VETTO_LOGO) => own || faceOf(ctx)?.appIcon || '';

// Vetto marks, exported from Figma as outlined paths (fill = currentColor), inlined so they take the text colour.
const brandSvg = f => { try { return fs.readFileSync(path.join(ROOT, 'public', 'brand', f), 'utf8').replace(/<svg /, '<svg aria-hidden="true" focusable="false" '); } catch { return ''; } };
const WORDMARK = brandSvg('wordmark.svg');

// The text looks' typefaces (@font-face rules, written with the looks' registry in lib/text-looks.js). Linked on every
// page once the file exists, so a look picker (lookBar below) draws each name in its own font.
const FONTS_CSS = path.join(ROOT, 'public', 'fonts.css');

// Follows the newest CSS/JS file, so browsers pick up a design edit on the next reload (the server does not restart for CSS).
const ASSETS = ['theme.css', 'style.css', 'fonts.css', 'fx/toast.js', 'fx/swap.js', 'fx/cmdk.js', 'fx/undo.js', 'fx/compare.js', 'app.js', 'vetto-fx.js',
  'onboarding.css', 'onboarding.js', 'tour.css', 'fx/tour.js', 'signin.css', 'fx/signin.js', 'fx/signin-glass.js', 'fx/glass.js', 'fx/onboarding-glass.js', 'clar.css', 'veil.css', 'fx/veil.js'].map(f => path.join(ROOT, 'public', f));
export const assetV = () => Math.max(...ASSETS.map(f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } })).toString(36).replace('.', '');

class Raw { constructor(s) { this.s = String(s); } toString() { return this.s; } }
export const raw = s => new Raw(s);

export const esc = v => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function render(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

// Tagged template: every interpolation is escaped unless wrapped in raw() or produced by html``.
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += render(v) + strings[i + 1]; });
  return new Raw(out);
}

export const options = (list, selected) => list.map(o =>
  html`<option value="${o}" ${o === selected ? raw('selected') : ''}>${o}</option>`);

// SQLite stores UTC ("YYYY-MM-DD HH:MM:SS"); show it in the laptop's local time.
export function localTime(s) {
  if (!s) return '–';
  const d = new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const pct = x => (x === null || x === undefined || Number.isNaN(x)) ? '–' : `${(x * 100).toFixed(1)}%`;

const STATUS = {
  proposed: ['proposed', 'muted'], brand_ok: ['passed Gate 1', 'ok'], brand_no: ['failed Gate 1', 'bad'],
  panel: ['with the panel', 'warn'], panel_ok: ['passed the panel', 'ok'], panel_no: ['failed the panel', 'bad'],
  testing: ['in test', 'warn'], draft: ['draft', 'muted'], live: ['live', 'warn'], review: ['in review', 'warn'],
  closed: ['closed', 'ok'], new: ['new', 'muted'], analyzed: ['analyzed', 'ok'], used: ['used', 'ok'], archived: ['archived', 'muted'],
};
export const statusLabel = s => STATUS[s]?.[0] || s;
export const statusPill = s => html`<span class="pill ${STATUS[s]?.[1] || 'muted'}">${statusLabel(s)}</span>`;

// The menu (Option B, approved 8 Oct 2026): five places, in the order of the work. Now is what needs you today; Radar
// what the team saved; Ideas each save and everything made from it (the old "Content units"); Posting what is ready to
// post and the numbers (To post today, Downloads); Brand brain what they all draw on. The old addresses stay: only the
// words and the links changed. The pages inside a place are tabs on its pages (Radar: Saves · Patterns · Feelings ·
// Accounts). "+ Create" starts something new; search (⌘K) jumps to any page, save or piece; settings and the sprint
// tests sit in the account menu. On a phone and a tablet (under 1024 px) the five places are a bar at the bottom.
const ICON_PATHS = {
  now: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  hub: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  radar: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>',
  ideas: '<path d="M9 17.5h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.5.4.6.9.6 1.4v.3h6v-.3c0-.5.2-1 .6-1.4A6 6 0 0 0 12 3Z"/>',
  posting: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  brand: '<path d="M12 3.5l2.1 5.4 5.4 2.1-5.4 2.1L12 18.5l-2.1-5.4L4.5 11l5.4-2.1Z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  film: '<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 3.5v17M16 3.5v17M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>',
  chart: '<path d="M5 19V5M5 19h14M9 15v-3M13 15V9M17 15v-6"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  // our characters and the flow that puts one in a video (11 Oct 2026)
  character: '<circle cx="12" cy="9" r="4"/><path d="M8.3 7.6c1.6-2.6 5.8-2.6 7.4 0"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  send: '<path d="M12 19V5M6.5 10.5 12 5l5.5 5.5"/>',
  play: '<path d="M8 5.5v13l10-6.5Z"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4.5M12 16h.01"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  shirt: '<path d="M8.5 4 4 6.5l2 4 2-1V20h8V9.5l2 1 2-4L15.5 4a3.5 3.5 0 0 1-7 0Z"/>',
  image: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9.5" cy="9.5" r="1.5"/><path d="m20 15-4.5-4.5L6 20"/>',
  upload: '<path d="M12 15V5M8 9l4-4 4 4M5 19h14"/>',
  back: '<path d="M14.5 6l-6 6 6 6"/>',
  chev: '<path d="m9.5 6 6 6-6 6"/>',
  place: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  arrange: '<rect x="4" y="4" width="7" height="9" rx="2"/><rect x="13" y="4" width="7" height="5" rx="2"/><rect x="13" y="11" width="7" height="9" rx="2"/><rect x="4" y="15" width="7" height="5" rx="2"/>',
};
// The six spaces draw with the icons of the places they took over (rebrand stage 3, 2 Nov 2026).
for (const [space, from] of [['core', 'brand'], ['lens', 'radar'], ['studio', 'ideas'], ['signal', 'chart'], ['stage', 'route'], ['atlas', 'place']]) ICON_PATHS[space] = ICON_PATHS[from];
// One drawn set on a 24 px grid; CSS sets the stroke, so 20 px and 16 px both read as 1.5 px.
export const icon = (name, cls = '') => raw(`<svg class="ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`);
// The menu is the hub and the six spaces (rebrand stage 3, 2 Nov 2026; .claude/board/PLAN-REBRAND.md): each space
// answers one question and holds the pages that answer it (lib/spaces.js). Every old address still works; only the
// names and the grouping changed. Radar is Lens, Ideas is Studio, Brand brain is Core; Posting is split by what each
// page is for: To post in Studio, Posted and Numbers in Signal, Campaigns in Stage, the accounts in Atlas.
// One start page and one place for ideas (phase 6, M9-M10, 9 Dec 2026): the Hub opens Start (/light), Studio its Batches.
const PLACES = [['hub', '/light', 'Hub', 'Hub'], ['core', '/brand', 'Core', 'Core'], ['lens', '/radar', 'Lens', 'Lens'],
  ['studio', '/batches', 'Studio', 'Studio'], ['signal', '/to-post/posted', 'Signal', 'Signal'], ['stage', '/campaigns', 'Stage', 'Stage'],
  ['atlas', '/to-post/accounts', 'Atlas', 'Atlas']];
// The preview of a place's pages (after the Halden nav; back on 15 Oct 2026, the team: "the beautiful menu on hover").
// With a mouse, hovering a place shows its pages in one container that morphs from place to place; beside the rows,
// each row has its own ceramic tile in grey (the team's patterns, engine/scripts/tiles-gray.py), crossfading as the
// pointer moves, under the live glow (data-glow, public/fx/glow.js). Only a shortcut: a click on a place opens its page,
// its pages are also its tabs, and under 1024 px (the bottom bar) there is none. Now is one page, so it has no preview.
// Words from the pages' own leads and tabs.
// TILES: which tile goes with which row. For variety: neighbouring rows never share a shape (lattice, framed circle,
// corner scroll, filigree, cross, rosette), and each panel has one of the three light tiles (01, 03, 09). 15 rows,
// 13 tiles: Brain repeats 01, Campaigns 08. The first row of each panel has a light or mid tile; the five dark ones come later.
const TILES = {
  '/radar': 7, '/radar/patterns': 1, '/radar/tensions': 8, '/radar/brands': 10, '/library': 6,
  '/batches': 4, '/productions': 2, '/to-post': 3,
  '/to-post/posted': 11, '/tiktok': 2, '/to-post/tonight': 13, '/downloads': 5, '/paid': 6,
  '/campaigns': 8, '/drops': 12, '/to-post/accounts': 4, '/connect': 1,
  '/brand': 1, '/characters': 12,
};
// The pages a brand turns off in its kit: the goal's page (lib/goal-page.js: Downloads, or the goal's own) Links (capabilities.tracked_links) and Drops (capabilities.drops). They
// leave the tabs, the doors and the ⌘K list; the routes answer 404. Outside a brand, none.
function offPages() {
  if (!currentBrand()) return new Set();
  const cap = brandCtx().capabilities;
  // the store page: the same test as lib/store-page.js storeOf (analytics on and an app id), read here without its tables
  const store = cap.analytics && brandCtx().store.app_id;
  return new Set([...(goalPageOf(brandCtx()).on ? [] : ['/downloads']), ...(cap.tracked_links ? [] : ['/links']), ...(cap.drops ? [] : ['/drops']), ...(store ? [] : ['/stage/store'])]);
}
// The goal's page carries the goal's own name for a brand whose goal is not downloads (lib/goal-page.js): "Orders a week".
const goalTitle = () => (currentBrand() ? goalPageOf(brandCtx()).title : 'Downloads');
// Each space's preview: its question on top, then its pages (the same as its tabs).
const PREVIEWS = (chars, name) => ({
  core: [['/brand', 'Brain', `${name}’s voice, people and precedents.`],
    ['/characters', 'Characters', chars.length ? `Our AI people: ${chars.map(c => c.name).join(' and ')}.` : 'Our AI people.']],
  lens: [['/radar', 'Saves', 'What the team saved from TikTok and Instagram.'], ['/radar/patterns', 'Patterns', 'Our saves, grouped by what they do.'],
    ['/radar/tensions', 'Feelings', 'The lived problems that keep coming back.'], ['/radar/brands', 'Accounts', `Brands and creators: how they win, what ${name} can remake.`],
    ['/library', 'Ads library', 'Winning ads to learn from, by pattern.']],
  studio: [['/batches', 'Batches', 'Every video by its stage, or by its day of the week.'],
    ['/productions', 'Productions', 'The videos and statics, with what they cost.'], ['/to-post', 'To post', 'Ready pieces, in posting order.']],
  signal: [['/to-post/posted', 'Posted', 'The last 7 days and their numbers.'], ...(tiktokOn() ? [['/tiktok', 'TikTok', 'Views, followers and posts on TikTok, organic and paid.']] : []),
    ['/to-post/tonight', 'Numbers', 'Tonight’s numbers, in one go, at 21:00.'],
    goalTitle() === 'Downloads' ? ['/downloads', 'Downloads', `${name}’s downloads, one number a day.`] : ['/downloads', goalTitle(), `${name}’s goal, one number a day, typed here.`]],
  stage: [['/campaigns', 'Campaigns', 'A post that worked, grown into several channels.'], ['/drops', 'Drops', 'Merch reservations for the winners.']],
  atlas: [['/to-post/accounts', 'Accounts', 'The accounts the pieces are posted on.'], ['/connect', 'TikTok', 'The TikTok link and what it may do.']],
});
// A space's base page until its dashboard comes (stages 1–7): one door per tab, with the tab's one line.
export function tabDoors(space) {
  let chars = [];
  try { chars = characters.list(); } catch { chars = []; }
  const off = offPages();
  const rows = (PREVIEWS(chars, currentBrand()?.name || 'The brand')[space] || []).filter(([href]) => !off.has(href));
  return html`<nav class="r16-doors" aria-label="${SPACE_NAMES[space]}: its tabs">${rows.map(([href, label, sub]) => html`<a class="r16-door" href="${href}"><b>${label}</b><span>${sub}</span></a>`)}</nav>`;
}
export const tileOf = href => `tile-${String(TILES[href] || 1).padStart(2, '0')}`;
function previews(path, v) {
  let chars = [];
  try { chars = characters.list(); } catch { chars = []; }
  // a tile's picture is a custom property: the CSS gives it to the panel only once the panel is about to open (.seen)
  const art = href => raw(` style="--art:url(/static/brand/art/tiles/${tileOf(href)}.webp?v=${v})"`);
  const off = offPages();
  return html`<div class="dd" id="dd">${Object.entries(PREVIEWS(chars, currentBrand()?.name || 'The brand')).map(([id, all]) => [id, all.filter(([href]) => !off.has(href))]).map(([id, rows]) => html`<div class="dd-panel p-media" id="p-${id}" data-panel="${id}" aria-label="${PLACES.find(p => p[0] === id)[2]}: its pages">
    <div class="d-list">${rows.map(([href, label, sub], i) => html`<a class="d-item${i === 0 ? ' is-active' : ''}" href="${href}" data-img="${i}"${path === href ? raw(' aria-current="page"') : ''}><b>${label}</b><small>${sub}</small></a>`)}</div>
    <div class="d-media" data-glow aria-hidden="true">${rows.map(([href], i) => html`<i class="${i === 0 ? 'is-active' : ''}" data-img="${i}" data-art="${tileOf(href)}"${art(href)}></i>`)}</div></div>`)}</div>`;
}
const HAS_PREVIEW = new Set(['core', 'lens', 'studio', 'signal', 'stage', 'atlas']);
// "+ Create": the ways something new starts. Drop footage is the team's own clips, straight to editing (#91). "Put a
// character in" is one of our AI characters in a video or a photo (routes/characters.js, 11 Oct 2026): an action, so it
// lives here and not as a sixth place; the characters themselves are a tab of Brand brain.
const CREATE = [['/radar?add=1', 'link', 'Save a video', 'Paste a TikTok or Instagram link'],
  ['/footage', 'film', 'Drop footage', 'Your own clips, straight to editing'],
  ['/characters/put', 'character', 'Put a character in', 'Our AI characters, in a video or a photo'],
  ['/radar/download', 'download', 'Download a video', 'Without the watermark']];
// Paid ads (routes/paid.js) is an option the team turns on: its line here is the way in, on or off.
// The account icon (the team, 2 Nov: "an icon at the top right"): Account, Settings, Log out.
const ACCOUNT_LINKS = [['/atlas', 'Map of the brand (Atlas)'], ['/account', 'Password'], ['/radar/shortcut', 'iOS Shortcut']];
const SETTINGS_LINKS = (admin, staff = admin) => [['/connect', 'TikTok'], ['/paid', 'Paid ads'], ['/help', 'Glossary'],
  ...(staff ? [['/admin/people', 'People']] : []),
  ...(admin ? [['/design', 'Design system'], ['/admin/users', 'Passwords'], ['/admin/doctor', 'This machine']] : [])];
// The space a page lights in the menu: its space in lib/spaces.js. The hub lights only on its own pages (Now and the
// welcome); its other pages (account, help, admin) light nothing. Pages the space layer does not list fall back to their family.
export const placeOf = path => {
  const s = pageSpace(path);
  if (s === 'hub') return path === '/' || path === '/hub' ? 'hub' : null;
  if (s) return s;
  return /^\/(batch)(\/|$)/.test(path) ? 'lens' : /^\/(statics|carousels)(\/|$)/.test(path) ? 'studio' : null;
};
const SPACE_Q = { core: 'Who are we?', lens: 'What does our audience already see?', studio: 'What are we making?', signal: 'Did it work?',
  stage: 'How do we make it bigger?', atlas: 'Where does it all sit?' };
// The ⌘K list before anything is typed: our characters (by name, with their face), the places, the Radar tabs, what can
// be started. Saves and pieces come from /search.json on the first open (routes/vetto.js), so the page itself stays light.
const JUMPS = [
  ['Go to', [...PLACES.map(([id, href, label]) => [href, id, label, id === 'hub' ? '' : SPACE_Q[id]]),
    ['/radar/patterns', 'lens', 'Lens · Patterns', 'was Radar'], ['/radar/tensions', 'lens', 'Lens · Feelings', 'was Radar'], ['/radar/brands', 'lens', 'Lens · Accounts', 'was Radar'],
    ['/library', 'lens', 'Lens · Ads library', ''], ['/batches', 'studio', 'Studio · Batches', ''],
    ['/studio/judge', 'studio', 'Studio · Judges', 'which model judges covers best'],
    ['/productions', 'studio', 'Studio · Productions', ''], ['/to-post', 'studio', 'Studio · To post', 'was Posting'], ['/characters', 'core', 'Core · Characters', 'was Brand brain'],
    ['/to-post/tonight', 'signal', 'Signal · Numbers', 'was Posting'], ['/downloads', 'signal', 'Signal · Downloads', ''], ['/links', 'signal', 'Signal · Links', 'tracked links'],
    ['/drops', 'stage', 'Stage · Drops', ''], ['/connect', 'atlas', 'Atlas · TikTok', ''],
    ['/light', 'hub', 'Vetto light', 'Flows: say what you want, or build one'], ['/help', 'user', 'Glossary', '']]],
  ['Do', [...CREATE, ['/to-post/tonight', 'chart', 'Type tonight’s numbers', 'Views, followers and vouchers, per account'],
    ['/batches?view=week', 'calendar', 'Plan the week', 'Filming and posting days, from the batches'],
    ['/campaigns/new', 'route', 'Start a campaign', 'From a post that worked']]],
];
const jumpsNow = () => {
  let chars = [];
  try { chars = characters.list(); } catch { chars = []; }
  const off = offPages();
  const go = JUMPS[0][1].filter(([href]) => !off.has(href)).map(j => (j[0] === '/downloads' ? [j[0], j[1], `Signal · ${goalTitle()}`, j[3]] : j));
  const jumps = [[JUMPS[0][0], paidOn() ? [...go, ['/paid', 'signal', 'Signal · Paid ads', '']] : go], ...JUMPS.slice(1)];
  return chars.length ? [['Characters', chars.map(c => [`/characters/${c.id}`, { face: c.id }, c.name, `${lookShort(c.look)} look`])], ...jumps] : jumps;
};
const CHEVRON = raw('<svg class="chev" width="8" height="5" viewBox="0 0 8 5" aria-hidden="true"><path d="M1 1l3 3 3-3"/></svg>');

// A person's avatar: the initial on a neutral disc (Option B: identity by name and letter, never by colour).
// Rendered with the page, so the bar never shifts.
export function avatar(name) {
  const initial = [...String(name || '?').trim()][0]?.toUpperCase() || '?';
  return html`<span class="avatar-g" aria-hidden="true">${initial}</span>`;
}

// A read-only field with its copy button, rendered with the page (vetto-fx.js makes the button work; without it the button stays hidden).
const ICON = (cls, inner) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const COPY_BTN = raw(`<button type="button" class="copy-btn" aria-label="Copy">${ICON('i-copy', '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>')}${ICON('i-check', '<path d="M20 6 9 17l-5-5"/>')}</button>`);
export const copyField = field => html`<span class="copy-wrap">${field}${COPY_BTN}</span>`;
// The length of a video to write, with its word on screen like "Branding" next to it: a select with no label is read
// out as a bare list of numbers ("8 s, 10 s, 15 s"; U2, 15 Oct 2026). For the shot-list forms (routes/productions.js,
// routes/sprints.js), which pass their lengths and the one chosen.
export const lengthSelect = (lengths, chosen, name = 'duration') => html`<label class="inline">Length <select name="${name}">${lengths.map(d =>
  html`<option value="${d}" ${Number(d) === Number(chosen) ? raw('selected') : ''}>${d} s</option>`)}</select></label>`;

// Tabs: the pages of one space (rebrand stage 3, 2 Nov 2026), the same rows as its preview in the menu. Quiet, one row,
// scrolls on a phone. The old names stay as aliases, so a page keeps asking for "its" tabs.
// Lens: what our audience already sees. The Ads library joined it (decided 28 Oct).
export const RADAR_TABS = [['/radar', 'Saves'], ['/radar/trends', 'Trends'], ['/radar/patterns', 'Patterns'], ['/radar/tensions', 'Feelings'], ['/radar/brands', 'Accounts'], ['/library', 'Ads library']];
export const LENS_TABS = RADAR_TABS;
// Studio: what we are making, from the idea to the piece ready to post. Ideas left on 9 Dec 2026 (phase 6, M9): the
// list is Batches, one idea's page is /units/:id. Judges (the judge test, R13/A11) joined the same day.
export const UNIT_TABS = [['/batches', 'Batches'], ['/productions', 'Productions'], ['/to-post', 'To post'], ['/studio/judge', 'Judges']];
export const STUDIO_TABS = [...UNIT_TABS, ['/studio/hooks', 'Hooks']];
export const unitTabs = () => UNIT_TABS;
// Core: who we are. The brain itself and the brand's characters (lib/characters.js).
export const BRAND_TABS = [['/brand', 'Brain'], ['/core/almanac', 'Almanac'], ['/characters', 'Characters'], ['/core/scan', 'What we found'], ['/core/test', 'Test file'], ['/core/steps', 'What Vetto did']];
// Signal: did it work. Paid ads joins it only while the team has it on (lib/paid.js). The TikTok dashboard joins it only
// while the brand has TikTok connected (A13, 9 Dec 2026): a TikTok for Business or ads connection, or a TikTok account.
// Without one, /tiktok still opens by its address and says what to connect. The older sprint tests are retired (A14):
// their tests run in Experiments.
export const SIGNAL_TABS = [['/to-post/posted', 'Posted'], ['/tiktok', 'TikTok'], ['/to-post/tonight', 'Numbers'], ['/downloads', 'Downloads'], ['/links', 'Links'], ['/coverage', 'Coverage'], ['/experiments', 'Experiments'], ['/signal/diagnosis', 'Diagnosis'], ['/report', 'Report']];
// Whether the brand has TikTok connected: what the TikTok dashboard reads (lib/tiktok-dashboard.js sourceList).
export function tiktokOn() {
  if (!currentBrand()) return false;
  try {
    return Boolean(one('SELECT 1 FROM tiktok_accounts WHERE brand_id = ? AND disconnected_at IS NULL LIMIT 1', B())
      || one('SELECT 1 FROM brand_connections WHERE brand_id = ? LIMIT 1', B()));
  } catch { return false; }   // before lib/connections.js made its table
}
export function signalTabs() {
  const off = offPages();
  if (!tiktokOn()) off.add('/tiktok');
  const list = SIGNAL_TABS.filter(([h]) => !off.has(h)).map(([h, l]) => (h === '/downloads' ? [h, goalTitle()] : [h, l]));
  return paidOn() ? [...list, ['/paid', 'Paid ads']] : list;
}
// Stage: how we make it bigger.
// Boost tests moved to Signal → Experiments (/experiments/boost-tests, 9 Dec 2026, M13): one place for a test.
export const STAGE_TABS = [['/campaigns', 'Campaigns'], ['/outreach', 'Outreach'], ['/drops', 'Drops'], ['/stage/store', 'Store page'], ['/stage/spend', 'Spend']];
export const stageTabs = () => { const off = offPages(); return STAGE_TABS.filter(([h]) => !off.has(h)); };
// Atlas: where it all sits.
export const ATLAS_TABS = [['/to-post/accounts', 'Accounts'], ['/connect', 'TikTok']];
// A past sprint's two pages (retired 9 Dec 2026, A14: read by their address, no door leads to them).
export const sprintTabs = s => [[`/sprints/${s.id}`, `Sprint ${s.number}`], [`/sprints/${s.id}/lab`, 'Lab']];

// ---------------------------------------------------------------- the round 16 frame (rebrand stage 0a, 2 Nov 2026)
// .claude/board/ROUND16-PAGE-SYSTEM.md §2 and creative/brand-book/round16/dash.js. Every signed-in page: the space's
// corner drawing (opens the space switcher; a space link plays switch B, public/fx/portal.js), the lockup "vetto <Space>",
// the space's own tabs with Overview first (the space's base page), then on the right one "Customize" (page types A–E
// only) and the account icon (Account, Settings, Log out). Server-drawn: it works without JavaScript.
export const SPACE_NAMES = { hub: 'Hub', core: 'Core', lens: 'Lens', studio: 'Studio', signal: 'Signal', stage: 'Stage', atlas: 'Atlas' };
export const SPACE_ORDER = ['hub', 'core', 'lens', 'studio', 'signal', 'stage', 'atlas'];
export const spaceBase = space => (space === 'hub' ? '/' : `/${space}`);
// The six spaces' drawings in watercolour (dark ink, no paper; painted from public/brand/spaces/ink/drawings.json, the
// same strokes the space switch paints on the dark); the hub has no watercolour yet and keeps its drawing.
export const spaceDrawing = space => (space === 'hub' ? '/static/brand/spaces/vetto.svg' : `/static/brand/spaces/ink/${space}.png`);
// The Hub's own tabs (Today, Veto, Make, Measure) come with its dashboard; until then it has its Overview.
export const spaceTabs = space => [[spaceBase(space), 'Overview'], ...({
  hub: [], core: BRAND_TABS, lens: LENS_TABS, studio: STUDIO_TABS, atlas: ATLAS_TABS,
}[space] || (space === 'signal' ? signalTabs() : space === 'stage' ? stageTabs() : []))];
const FRAME_TAB_HREFS = new Set([...BRAND_TABS, ...LENS_TABS, ...STUDIO_TABS, ...SIGNAL_TABS, ['/paid'], ...STAGE_TABS, ...ATLAS_TABS].map(([h]) => h));
// The hub's pages that are not tabs sit under the account icon: Account (password, iOS Shortcut) or Settings.
const HUB_GROUP = { '/account': 'Account', '/radar/shortcut': 'Account', '/now': '' };
// The hub's pages that belong to Start (What to make, /light): their crumb names Start, never "Settings" (round 2 of the
// phase-6 test set: the talk page read "Hub › Settings › Talk it through").
const HUB_PARENT = { '/flows/talk/:id': ['/light', 'Start'], '/flows/:id': ['/light', 'Start'] };

// Where a page sits in the frame: its space, the lit tab, and whether it is the base page, a tab page or an adjacent page.
export function frameOf(path, route = null) {
  const p = String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const r = route && TYPES[route] ? route : pageRoute(p);
  const space = pageSpace(p) || 'hub';
  const list = spaceTabs(space);
  const type = pageType(p, r);
  if (p === spaceBase(space)) return { space, tab: list[0], kind: 'base', type: type || 'A', route: r };
  // a threshold page (the /hub welcome) keeps its own opening: no crumb, nothing lit
  if (type === 'J' || type === 'K') return { space, tab: null, kind: 'threshold', type, route: r };
  const exact = list.find(([href]) => href === p);
  if (exact) return { space, tab: exact, kind: 'tab', type, route: r };
  const under = list.slice(1).filter(([href]) => p.startsWith(`${href}/`)).sort((a, b) => b[0].length - a[0].length)[0]
    || list.find(([href]) => href === TAB_OF[r]) || null;
  return { space, tab: under, kind: 'adjacent', type, route: r };
}
const crumbs = (f, title) => html`<nav class="r16-crumbs" aria-label="Where you are"><a href="${spaceBase(f.space)}">${SPACE_NAMES[f.space]}</a>
  ${f.tab ? html`<span aria-hidden="true">›</span><a href="${f.tab[0]}">${f.tab[1]}</a>`
    : f.space === 'hub' && HUB_PARENT[f.route] ? html`<span aria-hidden="true">›</span><a href="${HUB_PARENT[f.route][0]}">${HUB_PARENT[f.route][1]}</a>`
    : f.space === 'hub' && f.type !== 'L' && HUB_GROUP[f.route] !== '' ? html`<span aria-hidden="true">›</span><span>${HUB_GROUP[f.route] || 'Settings'}</span>` : ''}
  <span aria-hidden="true">›</span><b aria-current="page">${title}</b></nav>`;

// The head of a space's base page only (Overview): label, the title (drawn then inked, version J), one line in bold and
// one fact. Never on a tab page or an adjacent page.
export const spaceBaseHead = ({ space, line = '', fact = '' }) => html`<section class="r16-head" data-kit="${space === 'hub' ? 'atlas' : space}">
  <div class="r16-head-l"><span class="r16-label">vetto · ${SPACE_NAMES[space]}</span><h1 class="r16-title" data-alive="title">${SPACE_NAMES[space]}</h1></div>
  ${line || fact ? html`<p class="r16-line">${line ? html`<b>${line}</b>` : ''}${line && fact ? html`<br>` : ''}${fact}</p>` : ''}</section>`;

// The clear map (16 Nov 2026 proposal, vetto-clar): five entries, Start first; Understand holds Lens and Core; Atlas is in
// the account. Since 10 Dec 2026 (the team: the tour teaches Lens, Studio, Signal… but the bar said Make, Measure, Grow,
// so nobody knew which was which) the menu and the corner say the space's own name, the one the tour and the colours use;
// what you do there is the small line under it. The keys (start, understand, …) stay: colours and motion hang on them.
const VERBS = [
  ['start', 'Start', '/light', ['hub', 'atlas'], ''],
  ['understand', 'Lens · Core', '/lens', ['lens', 'core'], 'Understand'],
  ['make', 'Studio', '/studio', ['studio'], 'Make'],
  ['measure', 'Signal', '/signal', ['signal'], 'Measure'],
  ['grow', 'Stage', '/stage', ['stage'], 'Grow'],
];
const verbOf = space => VERBS.find(v => v[3].includes(space)) || VERBS[0];
// Index (24 Nov 2026; from the "Vetto Hidden Nav" study, version E, after a first try with A · Veil): no bar. The page
// keeps the wordmark and where you are ("Stage / Overview ›": the page's name unfolds its sibling pages, for a switch inside
// the space), then Demo, Customize, Search and the account. A click on the wordmark opens the map, a native popover, so
// it opens, closes on Esc and on a click outside without JavaScript: the five verbs stacked like a book's index, and the
// pages of each. public/fx/veil.js glides the pages beside the verb you point at, draws the line between them, shows a
// card for the page under the pointer and adds the keys and typing; public/veil.css draws it and blurs the page.
const ARROW = raw('<svg class="veil-arr" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 6h8M6.5 2.5 10 6l-3.5 3.5"/></svg>');
const VEIL_CHEV = raw('<svg class="veil-chev" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2 3.5 5 6.5 8 3.5"/></svg>');
const verbSpace = k => (k === 'start' ? 'hub' : VERBS.find(v => v[0] === k)[3][0]);
// The pages of a verb, as one or two lists: [space or null, label of the list, rows]. Understand holds Lens and Core.
function veilGroups(k) {
  const off = offPages();
  const keep = list => list.filter(([href]) => !off.has(href));
  if (k === 'start') return [[null, 'Start', [['/light', 'What to make']]]];
  if (k === 'understand') return ['lens', 'core'].map(sp => [sp, `${SPACE_NAMES[sp]} tabs`, keep(spaceTabs(sp))]);
  const sp = verbSpace(k);
  return [[null, `${SPACE_NAMES[sp]} tabs`, keep(spaceTabs(sp))]];
}
const veilHere = (f, path, href, k) => {
  if (k === 'start') return f.space === 'hub' && (path === href || (href === '/light' && path !== '/'));
  return Boolean(f.tab && f.tab[0] === href);
};
function veilMap(f, path) {
  const verb = verbOf(f.space)[0];
  let j = 0;
  // data-space: a link into another space plays the space switch (public/fx/portal.js), as the old menu's did
  const row = (k, href, label, sp) => {
    const on = veilHere(f, path, href, k);
    return html`<a class="veil-row${on ? ' cur' : ''}" href="${href}" data-href="${href}" data-space="${sp}" style="--j:${j++}"${on ? raw(` aria-current="${path === href ? 'page' : 'true'}"`) : ''}><span class="veil-n">${label}</span>${on ? html`<small class="veil-here">here</small>` : ''}<span class="veil-m" data-m="${href}"></span>${ARROW}</a>`;
  };
  return html`<div class="veil" id="veil" popover aria-label="Map of Vetto">
    <div class="veil-head"><button type="button" class="veil-corner" popovertarget="veil" popovertargetaction="hide" aria-label="Close the map"><span class="veil-wm">${raw(WORDMARK)}</span><kbd>Esc</kbd></button></div>
    <div class="veil-body" id="veil-body">
      <svg class="veil-wire" aria-hidden="true" focusable="false"><path pathLength="1"/></svg>
      <nav class="veil-stack" aria-label="Verbs">${VERBS.map(([k, label, href], i) => html`<a class="veil-verb${k === verb ? ' cur' : ''}" href="${href}" data-space="${verbSpace(k)}" data-verb="${k}" style="--i:${i}"><span class="veil-w">${label}</span><i class="veil-dot"></i></a>`)}</nav>
      <div class="veil-side">${VERBS.map(([k, label, , , sub], i) => { j = 0; return html`<section class="veil-col${k === verb ? ' cur' : ''}" data-verb="${k}" style="--i:${i}">
        <p class="veil-rh"><i class="veil-dot"></i><b>${label}</b><span class="veil-line" data-line="${k}">${sub || 'Where it starts'}</span></p>
        ${veilGroups(k).map(([group, name, rows]) => html`${group ? html`<p class="veil-group" data-group="${group}" style="--j:${j++}"><i class="veil-dot"></i>${SPACE_NAMES[group]}</p>` : ''}<nav class="veil-rows" aria-label="${name}">${rows.map(([rhref, rlabel]) => row(k, rhref, rlabel, group || verbSpace(k)))}</nav>`)}</section>`; })}</div>
      <div class="veil-third"></div>
    </div>
    <p class="veil-hint"><span>Point at a word</span><span class="veil-js">or just type</span><span class="veil-js"><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></p>
  </div>`;
}
// The other pages of where you are, next to its name in the corner: they unfold under the pointer, or on focus (Tab).
function veilSiblings(f, path, label) {
  const v = verbOf(f.space)[0];
  const groups = veilGroups(v);
  const list = v === 'understand' ? (groups.find(([g]) => g === f.space) || groups[0])[2] : groups[0][2];
  const others = list.filter(([href]) => !veilHere(f, path, href, v));
  if (!label || !others.length) return '';
  const sp = v === 'understand' ? f.space : verbSpace(v);
  return html`<div class="veil-sibs" id="veil-sibs"><button type="button" class="veil-curtab" aria-expanded="false" aria-controls="veil-sib-list">${label}${VEIL_CHEV}</button><span class="veil-sib-list" id="veil-sib-list">${others.map(([href, l], i) => html`<a class="veil-s" href="${href}" data-space="${sp}" style="--j:${i}">${l}</a>`)}</span><i class="veil-sl" aria-hidden="true"></i></div>`;
}

function frameBar(f, user, { banner = [], path = '', brand = null, status = null } = {}) {
  const customize = CUSTOMIZABLE.has(f.type);
  const v = verbOf(f.space);
  // Atlas sits under Start in the map but is not the start: its pages say "Atlas / Accounts", not "Start / What to make"
  const atlas = f.space === 'atlas';
  const tabLabel = v[0] === 'start' && !atlas ? (path === '/' ? 'Today' : 'What to make') : f.tab ? f.tab[1] : '';
  const where = v[0] === 'start' && !atlas ? v[1] : SPACE_NAMES[f.space];
  return html`<header class="header r16-top veil-top" id="header" data-verb="${v[0]}"><div class="topbar">
    <div class="veil-lefty"><button type="button" class="veil-corner" id="veil-open" popovertarget="veil" aria-label="Open the map of Vetto. You are in ${where}${tabLabel ? `, ${tabLabel}` : ''}">
      <span class="veil-wm">${raw(WORDMARK)}</span><span class="veil-place"><i class="veil-dot"></i>${where}${tabLabel ? html`<span class="veil-sep">/</span>` : ''}</span></button>
      ${(!atlas && veilSiblings(f, path, tabLabel)) || (tabLabel ? html`<b class="veil-tabname">${tabLabel}</b>` : '')}</div>
    <div class="r16-acts">
      ${status ? vettoDot(status) : ''}
      ${banner.length ? html`<a class="pill warn demo-chip" href="/connect" title="${banner.join(' · ')}. Nothing is posted or billed."><span class="veil-blabel">Demo</span></a>` : ''}
      ${customize ? html`<button type="button" class="r16-tb" id="r16-arrange" data-customize aria-pressed="false">${icon('arrange')}<span class="veil-blabel">Customize</span></button>` : ''}
      <button type="button" class="r16-tb icon veil-search" data-cmdk aria-label="Search (⌘K)" title="Search ⌘K">${icon('search')}<span class="veil-slabel">Search <kbd>⌘K</kbd></span></button>
      ${accountMenu(user, brand, path)}
    </div></div></header>${veilMap(f, path)}`;
}
// The account menu, "Whisper" (25 Nov 2026, picked from the artifact "Vetto Account Menu"): four words and nothing
// else (Account, Brand, Team, Settings). It opens as a circle from the account button, as Index does from the wordmark,
// and the page softens behind it. The word you point at opens its pages under it and the others go pale; the page you
// point at steps forward with its arrow and a small picture of what is inside shows under the list (public/app.js draws
// it from data-pic). The icon turns into a cross while open. Without a script every group stays open.
// Brand also holds "+ Add a brand", for everyone (25 Nov 2026: each test is its own brand): it opens the brand's
// onboarding as a card over the page you are on (public/fx/add-brand.js). A brand of yours not set up yet waits in the
// list and opens the same card on it ("Finish setting up").
const ME_GROUPS = (user, brand, admin, staff) => {
  const brands = brandChoices(user);
  return [
    ['account', 'Account', [['/account', 'Password', 'password', 'Change the password you sign in with'],
      ['/radar/shortcut', 'iOS Shortcut', 'shortcut', 'Save a TikTok or a Reel from the share sheet']]],
    ['brand', 'Brand', [['/atlas', 'Map of the brand', 'atlas', 'Atlas: the six spaces and how they join'],
      ...(brands.length > 1 ? brands.map(b => (b.role === 'owner' && !b.onboarded_at && b.id !== brand?.id
        ? [`/b/${b.slug}/`, b.name, 'brand', 'Not set up yet: its onboarding opens over this page', false, { unfinished: b.id }]
        : [`/b/${b.slug}/`, b.name, 'brand', b.id === brand?.id ? 'The brand you are in' : 'Open its Hub', b.id === brand?.id])) : []),
      ['/onboarding/new-brand', '+ Add a brand', 'brand', 'A brand of your own: its onboarding opens over this page', false, { add: true }],
      // the owner of this brand answers its questions again, today's answers filled in (phase 3, PR E)
      ...(brand && memberOf(user, brand.id)?.role === 'owner' ? [['/onboarding/brand?again=1', 'Answer the questions again', 'brand', 'Your answers are filled in: change what is new, and the goal']] : []),
      ['/connect', 'TikTok', 'tiktok', 'The accounts Vetto posts to'], ['/paid', 'Paid ads', 'paid', 'What the ads spend and bring']]],
    ['team', 'Team', [...(brand ? [['/team', 'This brand', 'people', 'Who is in it and who approves money']] : []),
      ...(staff ? [['/admin/people', 'People', 'people', 'Who works on the brand; invite someone']] : []),
      ...(admin ? [['/admin/users', 'Passwords', 'keys', 'How each person signs in']] : [])]],
    ['settings', 'Settings', [['/help', 'Glossary', 'glossary', 'What each word in Vetto means'],
      ...(admin ? [['/design', 'Design system', 'design', 'Colours, type and the parts'], ['/admin/doctor', 'This machine', 'machine', 'How the engine is doing']] : []),
      ['/?tour=1', 'Take the tour', 'tour', 'A short walk through Vetto']]],
  ].filter(([, , rows]) => rows.length);
};
function accountMenu(user, brand, path) {
  const admin = user?.role === 'admin';
  const groups = ME_GROUPS(user, brand, admin, admin || Boolean(user?.platform_admin));
  const row = ([href, label, pic, say, cur = path === href, kind = {}], k) => kind.add
    ? html`<form method="post" action="${href}" class="me-form"><button class="me-row" data-pic="${pic}" data-say="${say}" style="--k:${k}"><span class="me-n">${label}</span>${ARROW}</button></form>`
    : kind.unfinished
    ? html`<button type="button" class="me-row" data-onb-brand="${kind.unfinished}" data-pic="${pic}" data-say="${say}" style="--k:${k}"><span class="me-n">${label}</span><small class="me-here">Finish setting up</small>${ARROW}</button>`
    : html`<a class="me-row" href="${href}"${cur ? raw(` aria-current="${path === href ? 'page' : 'true'}"`) : ''}${href === '/?tour=1' ? raw(' data-tour-start') : ''} data-pic="${pic}" data-say="${say}" style="--k:${k}"><span class="me-n">${label}</span>${cur ? html`<small class="me-here">here</small>` : ''}${ARROW}</a>`;
  return html`<details class="menu r16-me"><summary class="r16-tb icon" id="r16-meb" aria-label="Your account: ${user.name}. Account, brand, team, settings, log out" title="${user.name}: account, brand, team, settings, log out">${icon('user', 'me-u')}${icon('x', 'me-x')}</summary>
        <div class="r16-me-pop" id="r16-me">
          <p class="me-who"><b>${user.name}</b><small>${admin ? 'Admin' : 'Member'}${brand?.name ? ` · ${brand.name}` : ''}</small></p>
          <div class="me-list">${groups.map(([id, name, rows], i) => html`<section class="me-grp" data-g="${id}" style="--j:${i + 1}">
            <button type="button" class="me-head" aria-expanded="true" aria-controls="me-g-${id}"><b>${name}</b><svg class="me-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg></button>
            <div class="me-open" id="me-g-${id}"><div><nav class="me-pages" aria-label="${name}">${rows.map(row)}</nav><div class="me-slot" aria-hidden="true"><div></div></div></div></div></section>`)}</div>
          <div class="me-foot" style="--j:${groups.length + 1}"><form method="post" action="/logout"><button class="me-out">Log out</button></form>
            <form method="post" action="/logout/everywhere"><button class="me-out me-all" title="Ends your sessions in every browser and on every device">Log out everywhere</button></form></div></div></details><script src="/static/fx/add-brand.js?v=${assetV()}" defer></script>`;
}

export function tabs(list, path) {
  // A space's own tabs are in the top bar (round 16 frame, stage 0a): the page's copy of them is not drawn again.
  // Sub-tabs (a past sprint and its lab) still are.
  if (list.length && list.every(([href]) => FRAME_TAB_HREFS.has(href))) return '';
  // The most specific tab wins: /sprints/2/lab is the Lab, not the sprint.
  const hits = list.map(([href]) => href).filter(href => path === href || path.startsWith(`${href}/`));
  const best = hits.sort((a, b) => b.length - a.length)[0];
  const on = href => href === best;
  return html`<nav class="tabs" aria-label="Section">${list.map(([href, label]) => html`<a href="${href}" ${on(href) ? raw('aria-current="page"') : ''}>${label}</a>`)}</nav>`;
}

// "Next" bar: the one thing to do now (from lib/next.js). When the step is on this same page, its own primary button
// is already there, so the bar's link stays secondary: one primary per area.
export function nextBar(n, path = '') {
  const here = n.href.startsWith(`${path}#`);
  return html`<div class="next-bar ${n.done ? 'done' : ''}"><div><span>Next</span><b>${n.label}</b><span>${n.why}</span></div>
    ${n.busy ? '' : html`<a class="button ${here ? '' : 'primary'}" href="${n.href}">${here ? 'Show me' : 'Go'}</a>`}</div>`;
}

// ---------------------------------------------------------------- look picker
// The look picker (production plan, step 1.8): one chip per text look, its name drawn in the look's own typeface and
// paint (fill, outline, box, shadow), with its key. One click or one key applies the look to the target, like the font
// row in Instagram's and TikTok's text editors. TikTok's looks come first, then Instagram's; Brand is last and quieter
// (the 90/10 starting point, 7 Oct 2026: most pieces look hand-made, the brand look is for campaigns and Branded pieces).
// - looks: the registry of lib/text-looks.js, an array or an object by id. An entry is
//   { id, label, group: 'tiktok' | 'instagram' | 'brand', key, font: { family, weight, style }, fill, stroke, box, shadow }.
//   stroke { color, width }, box { color, opacity, radius } and shadow { color, x, y, blur } are in the video's pixels
//   (words about 72 px high); a colour alone is accepted for each. `glow` { color, blur } draws a neon light.
// - current: the look the target has now. action: where the choice is posted, as { look, target }.
// - target: 'piece', 'beat:<n>', 'layer:<n>' or 'slide:<n>'. where: the target's name in the head, when the default
//   ("whole piece", "beat 2", "text 1 on the original", "slide 3") does not fit.
// Keys: one letter or digit each, without a modifier, shown on the chip; a key used twice works for the first look only.
// Without JavaScript the bar is a plain form: a chip posts its look and the page comes back. With it (public/app.js),
// the choice goes in the background and the server's answer is merged into the page (public/fx/swap.js): the preview
// changes, the rest stays; elements with data-look-preview are dimmed while the new look is on its way. A wrapper with data-look-scope (a beat's row, a slide's card) sends the keys to
// its own bar after a click or focus inside it; otherwise they go to the last bar used, or the first on the page.
// The bar takes the full width of its column (it is a CSS container): under 600 px it becomes one sideways row.
const LOOK_GROUPS = new Map([['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['brand', 'Brand']]);
const lookGroup = l => String(l.group || /^(tiktok|instagram|brand)\b/i.exec(l.id)?.[1] || 'other').toLowerCase();
const CSS_COLOUR = /^(#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklch|oklab)\([0-9.,%\s/+-]+\)|[a-z]{3,20})$/i;
const colourOf = c => (typeof c === 'string' && CSS_COLOUR.test(c.trim()) ? c.trim() : null);
// A size in the video's pixels as ems of the chip's words: words on screen are about 72 px high (lib/text-looks.js).
const emOf = (px, base, lo, hi) => `${Math.min(hi, Math.max(lo, (Number(px) || 0) / base)).toFixed(3)}em`;
// Light words with no box get a darker stage behind the chip's name, dark words a light one, so every look reads.
function lightColour(c) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(c)?.[1];
  if (!hex) return !/^(black|rgba?\(\s*0\s*,\s*0\s*,\s*0)/i.test(c);
  const full = hex.length === 3 ? [...hex].map(x => x + x).join('') : hex;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35;
}
// A look's paint as CSS variables for .look-text (public/style.css), and the stage its name sits on.
export function lookPaint(l = {}) {
  const p = l.font || !l.beat ? l : { ...l.beat, ...l }; // an older entry keeps its words' paint in `beat`
  const font = l.font || {};
  const out = [];
  const family = String(font.family || '').replace(/[^\w .-]/g, '').trim();
  if (family) out.push(`--lf:'${family}', system-ui, sans-serif`);
  if (Number(font.weight)) out.push(`--lw:${Math.round(Number(font.weight))}`);
  if (font.style === 'italic') out.push('--ls:italic');
  if (l.upper || l.case === 'upper' || font.transform === 'uppercase') out.push('--lt:uppercase');
  const fill = colourOf(p.fill) || '#FFFFFF';
  out.push(`--lc:${fill}`);
  const stroke = typeof p.stroke === 'string' ? { color: p.stroke, width: 5 } : p.stroke;
  // An outline is drawn behind the letters (paint-order), so the stroke is twice the outline it shows.
  if (colourOf(stroke?.color)) out.push(`--lsc:${colourOf(stroke.color)}`, `--lsw:${emOf((Number(stroke.width) || 5) * 2, 72, 0.06, 0.26)}`);
  const box = typeof p.box === 'string' ? { color: p.box } : p.box;
  const boxColour = colourOf(box?.color);
  if (boxColour) {
    const a = Number(box.opacity ?? box.alpha);
    out.push(`--lbg:${a > 0 && a < 1 ? `color-mix(in srgb, ${boxColour} ${Math.round(a * 100)}%, transparent)` : boxColour}`);
    if (box.radius !== undefined) out.push(`--lbr:${emOf(box.radius, 72, 0, 0.6)}`);
  }
  const shadows = [];
  const shadow = typeof p.shadow === 'string' ? { color: p.shadow, y: 3, blur: 8 } : p.shadow;
  if (colourOf(shadow?.color)) shadows.push(`${emOf(shadow.x, 48, -0.2, 0.2)} ${emOf(shadow.y ?? 3, 48, -0.2, 0.2)} ${emOf(shadow.blur ?? 8, 48, 0, 0.5)} ${colourOf(shadow.color)}`);
  const glow = typeof p.glow === 'string' ? { color: p.glow, blur: 18 } : p.glow;
  if (colourOf(glow?.color)) shadows.push(`0 0 ${emOf(glow.blur ?? 18, 72, 0.08, 0.5)} ${colourOf(glow.color)}`, `0 0 ${emOf((glow.blur ?? 18) * 2.4, 72, 0.16, 0.9)} ${colourOf(glow.color)}`);
  if (shadows.length) out.push(`--lsh:${shadows.join(', ')}`);
  return { style: out.join(';'), stage: boxColour || lightColour(fill) ? 'dark' : 'light' };
}
// Words drawn in a look, for a preview built in HTML (the chips use it too).
export const lookText = (l, text, cls = '') => html`<span class="look-text ${cls}" style="${lookPaint(l).style}">${text}</span>`;
const targetName = t => {
  const [kind, n] = String(t).split(':');
  if (kind === 'piece' || !n) return kind === 'piece' ? 'whole piece' : kind;
  return kind === 'layer' ? `text ${n} on the original` : `${kind} ${n}`;
};
export function lookBar({ looks, current, action, target = 'piece', title = 'Text look', where } = {}) {
  const list = (Array.isArray(looks) ? looks : Object.entries(looks || {}).map(([id, l]) => ({ id, ...l }))).filter(l => l?.id && l.label);
  if (!list.length) return '';
  const others = [...new Set(list.map(lookGroup))].filter(g => !LOOK_GROUPS.has(g));
  const groups = ['tiktok', 'instagram', ...others, 'brand'].map(g => [g, LOOK_GROUPS.get(g) || g[0].toUpperCase() + g.slice(1), list.filter(l => lookGroup(l) === g)])
    .filter(([, , ls]) => ls.length);
  const now = list.find(l => l.id === current)?.id || '';
  const here = where || targetName(target);
  const used = new Set();
  const chip = (l, name) => {
    const k = String(l.key ?? '').toLowerCase();
    const key = /^[a-z0-9]$/.test(k) && !used.has(k) ? k : '';
    if (key) used.add(key);
    const label = String(l.label).replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i'), '');
    const { style, stage } = lookPaint(l);
    return html`<button type="submit" name="look" value="${l.id}" class="look-chip" data-stage="${stage}" aria-pressed="${l.id === now ? 'true' : 'false'}" data-label="${label}" data-group="${name}"
      ${key ? html`data-key="${key}" aria-keyshortcuts="${key.toUpperCase()}"` : ''} title="${label === name ? name : `${name} ${label}`}${key ? ` · key ${key.toUpperCase()}` : ''}">
      <span class="look-text" style="${style}">${label}</span>${key ? html`<kbd aria-hidden="true">${key.toUpperCase()}</kbd>` : ''}</button>`;
  };
  return html`<form class="look-bar" method="post" action="${action}" data-look-bar data-target="${target}" data-current="${now}">
    <input type="hidden" name="target" value="${target}">
    <p class="look-head"><b>${title}</b><span>${here}</span></p>
    <div class="look-row" role="toolbar" aria-label="${title}, ${here}">${groups.map(([g, name, ls]) => html`
      <div class="look-group ${g === 'brand' ? 'quiet' : ''}" role="group" aria-label="${g === 'brand' ? 'Brand, for campaigns' : name}">
        <span class="look-group-name" aria-hidden="true">${name}${g === 'brand' ? html`<small>campaigns</small>` : ''}</span>
        <div class="look-chips">${ls.map(l => chip(l, name))}</div></div>`)}
    </div>
  </form>`;
}

// Page header: optional back link, title, status, actions on the right, and a lead line.
export function pageHead({ back, title, pill = '', actions = '', lead = '', titleClass = '' }) {
  return html`<header class="page-head">
    ${back ? html`<a class="crumb" href="${back[0]}">← ${back[1]}</a>` : ''}
    <div class="page-head-row"><h1 class="${titleClass}">${title}</h1>${pill ? html`<div class="page-head-pill">${pill}</div>` : ''}
      ${actions ? html`<div class="page-head-actions">${actions}</div>` : ''}</div>
    ${lead ? html`<p class="lead">${lead}</p>` : ''}
  </header>`;
}

// Ask Vetto, part A (lib/status.js, public/fx/status.js): a pill at the bottom right with one line on what Vetto did or
// is doing, refreshed from /status.json. The server draws the still version (a dot); the orb comes alive in the browser.
// A click opens the search (⌘K), so the pill is also a way in.
// On a phone and on a short screen the pill would cover the page's words: it becomes a dot in the top bar, with the same
// line for a screen reader and in its title. style.css shows one of the two.
const vettoDot = s => html`<button type="button" class="r16-tb icon vstatus-bar" data-cmdk data-state="${s.state}" aria-haspopup="dialog" title="${s.lines.join('\n')}">
  <span class="vstatus-dot" aria-hidden="true"></span><span class="sr-only vstatus-line">${s.line}</span></button>`;
const vettoPill = s => html`<button type="button" class="vstatus" data-cmdk data-state="${s.state}" aria-haspopup="dialog" title="${s.lines.join('\n')}">
  <span class="vstatus-orb" aria-hidden="true"><span class="vstatus-dot"></span></span><span class="vstatus-line">${s.line}</span></button>`;

// focus: a task that takes the whole phone (Put a character in), { close: where × goes, title, label: what × says to a
// screen reader }. Under 768 px the bar becomes "× · title" and the bottom bar steps aside, like the Make it sheet;
// on a laptop the page keeps its bar. Leaving loses nothing: the work goes on and its page stays.
// start: the screens before the frame (the onboarding, routes/onboarding.js): no top bar, no menu, the body as it is.
export function page(req, title, body, { refresh = 0, bare = false, auth = false, landing = false, focus = null, type = null, start = false } = {}) {
  const user = req.user;
  const framed = Boolean(user) && !landing && !auth && !bare && !start;
  // Vetto's status line, drawn twice: a pill at the bottom right, and a dot in the top bar for a phone or a short screen
  const st = framed ? vettoStatus() : null;
  const f = frameOf(req.path, req.route?.path);
  if (type) f.type = type;
  if (type === 'L') f.kind = 'adjacent';
  // An adjacent page (a detail, an editor, a flow…) opens with a quiet crumb "Space › Tab › Page" above its title; the
  // shared page head (pageHead) takes it, so every page follows. A page without that head gets it on top.
  if (framed && f.kind === 'adjacent') {
    const s = String(body), at = s.indexOf('<header class="page-head">');
    const c = String(crumbs(f, title));
    body = raw(at >= 0 ? `${s.slice(0, at + 26)}${c}${s.slice(at + 26)}` : `<div class="page-head r16-crumb-only">${c}</div>${s}`);
  }
  // A page with no brand (login, account, onboarding) has no TikTok connection of its own: the config's mode only.
  const brand = currentBrand()?.id;
  const acct = brand ? one('SELECT mode FROM tiktok_accounts WHERE brand_id = ? ORDER BY id DESC LIMIT 1', brand) : null;
  const banner = [
    (acct ? acct.mode === 'demo' : modes.tiktok === 'demo') && 'TikTok in demo mode',
    modes.claude === 'demo' && 'Claude in demo mode',
  ].filter(Boolean);
  const path = req.path;
  const ASSET_V = assetV();
  const place = placeOf(path);
  return String(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="theme-color" content="#f3f3f3">
${refresh ? raw(`<meta name="vetto-refresh" content="${Number(refresh)}"><noscript><meta http-equiv="refresh" content="${Number(refresh)}"></noscript>`) : ''}
<title>${title} · ${bare && !auth ? currentBrand()?.name || 'Vetto' : 'Vetto'}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Koh+Santepheap:wght@300;400&display=swap">
<link rel="stylesheet" href="/static/theme.css?v=${ASSET_V}">
<link rel="stylesheet" href="/static/style.css?v=${ASSET_V}">
<link rel="stylesheet" href="/static/clar.css?v=${ASSET_V}">
<link rel="stylesheet" href="/static/veil.css?v=${ASSET_V}">
${auth ? raw(`<link rel="stylesheet" href="/static/signin.css?v=${ASSET_V}">
<script src="/static/fx/signin.js?v=${ASSET_V}" defer></script>
<script type="module" src="/static/fx/signin-glass.js?v=${ASSET_V}"></script>`) : ''}
${auth || start ? raw(`<script>/* the glass as the last sign-in or onboarding page left it (public/fx/glass.js), behind this one until it draws */
try{const s=JSON.parse(sessionStorage.getItem('vetto-signin-bg')||'null');if(s&&s.still&&Date.now()-s.at<6e4&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.style.setProperty('--si-still','url('+s.still+')');}catch{}</script>`) : ''}
${fs.existsSync(FONTS_CSS) ? raw(`<link rel="stylesheet" href="/static/fonts.css?v=${ASSET_V}">`) : ''}
<link rel="icon" href="/static/brand/monogram.svg" type="image/svg+xml">
<link rel="modulepreload" href="/static/vetto-fx.js?v=${ASSET_V}">
${req.brandPrefix ? html`<meta name="vetto-brand" content="${req.brandPrefix}" data-skip="${NOT_BRAND_SOURCE}">
<script src="/static/fx/brand-path.js?v=${ASSET_V}"></script>` : ''}
<script>{const r=document.documentElement;r.classList.add('fx');
/* A page change keeps the bar still (View Transitions, style.css). The bar is named only while a change runs (html.vt):
   a named element stops the glass under it from blurring the page. Set here, in the head, so it is in time for pagereveal. */
const vt=e=>{if(!e.viewTransition)return;r.classList.add('vt');e.viewTransition.finished.finally(()=>r.classList.remove('vt'));};
addEventListener('pageswap',vt);addEventListener('pagereveal',vt);addEventListener('pageshow',e=>{if(e.persisted)r.classList.remove('vt');});}</script>
${user && !bare && !start ? raw(`<script>/* arriving from a space switch (public/fx/portal.js): the dark stays on until it sinks away */
try{const s=JSON.parse(sessionStorage.getItem('vetto-switch')||'null');if(s&&Date.now()-s.at<15e3&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const r=document.documentElement;r.classList.add('portal-in');if(/^(core|lens|studio|signal|stage|atlas)$/.test(s.k))r.style.setProperty('--portal-ground','var(--space-'+s.k+'-4)');}}catch{}</script>`) : ''}
</head><body class="${start ? 'start' : landing ? 'landing' : auth ? 'auth' : bare ? 'bare' : focus ? 'app focus' : 'app'}"${place && !landing && !auth && !bare && !start ? raw(` data-space="${place}"`) : ''}${framed ? raw(` data-frame="${f.kind}" data-frame-space="${f.space}"${f.type ? ` data-page-type="${f.type}"` : ''}`) : ''}>
${landing || start ? body : auth ? html`<div class="si" id="signin"><canvas class="si-bg" aria-hidden="true"></canvas>
  <div class="si-glass" data-glass><header class="si-top"><span class="lockup">vetto</span></header>
  <main class="si-side" id="main"><div class="si-card">${body}</div></main></div></div>`
  : bare ? html`<main class="bare">${body}</main>` : html`<a class="skip" href="#main">Skip to content</a>
${focus ? html`<div class="focusbar"><a class="button quiet icon" href="${focus.close}" aria-label="${focus.label || 'Close'}">${icon('x')}</a><b>${focus.title || title}</b><span></span></div>` : ''}
${user ? frameBar(f, user, { banner, path, brand: req.brand, status: st }) : html`<header class="header" id="header"><div class="topbar"><a class="logo" href="/" aria-label="Vetto">${raw(WORDMARK)}</a></div></header>`}
<main id="main" tabindex="-1">${body}</main>
${st ? vettoPill(st) : ''}
${user ? html`<nav class="tabbar" aria-label="Main">${PLACES.map(([id, href, , short]) => html`<a href="${href}" data-space="${id}" ${place === id ? raw(`aria-current="${path === href ? 'page' : 'true'}"`) : ''}>${icon(id)}<span>${short}</span></a>`)}</nav>
<dialog class="cmdk" id="cmdk" aria-label="Search and commands">
  <div class="q">${icon('search')}<input type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list" aria-label="Search pages, saves, pieces or commands" placeholder="Search, #72, or a command…" autocomplete="off" spellcheck="false">
    <button type="button" class="quiet icon" data-close aria-label="Close">${icon('x')}</button></div>
  <div class="list" id="cmdk-list" role="listbox" aria-label="Results">${jumpsNow().map(([group, rows]) => html`<p class="grp" role="presentation">${group}</p>${rows.map(([href, ico, label, sub]) => html`<a class="opt" role="option" href="${href}" data-text="${label.toLowerCase()} ${sub.toLowerCase()}"><span class="gl">${ico?.face ? face(ico.face, { size: 28 }) : icon(ico)}</span><span class="t">${label}</span><span class="sub">${sub}</span></a>`)}`)}</div>
  <p class="none" role="status" hidden></p>
  <p class="foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>esc</kbd> close</span></p>
</dialog>` : ''}`}
<script src="/static/fx/toast.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/swap.js?v=${ASSET_V}" defer></script>
<script src="/static/app.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/cmdk.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/undo.js?v=${ASSET_V}" defer></script>
${user && !bare && !start ? raw(`<script src="/static/fx/compare.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/alive.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/portal.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/kit.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/lens.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/status.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/frame.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/veil.js?v=${ASSET_V}" defer></script>
<script src="/static/fx/tour.js?v=${ASSET_V}" defer></script>`) : ''}
<script type="module" src="/static/vetto-fx.js?v=${ASSET_V}"></script>
</body></html>`);
}

// ---------------------------------------------------------------- shared components (Option B, 8 Oct 2026)
// "i": a short explanation next to a word, on the native Popover API (after Watermelon tooltip-animated, MIT): the
// button opens it, Esc and a click elsewhere close it; app.js places it by its button. At most 25 words (vetto-brand §2).
// id: unique on the page. label: what the button says to a screen reader ("What vs. usual means").
export const info = (id, label, text) => html`<button type="button" class="info" popovertarget="tip-${id}" aria-label="${label}">i</button><div popover id="tip-${id}" class="tip" role="tooltip">${text}</div>`;

// A state chip: always a dot and a word, never colour alone. state: 'ok' (done, ready), 'warn' (needs something),
// 'bad' (stopped), 'tint' (Vetto suggests), or '' (neutral).
export const chip = (state, word) => html`<span class="pill ${['ok', 'warn', 'bad', 'tint'].includes(state) ? state : ''}">${word}</span>`;

// Steps in words, with a bar under each (after Watermelon step-indicator, MIT). The current step is named by what is
// happening now ("To post", not "Posted"), so it never reads as done (review of B, #8). steps: ['Saved', 'Planned', …];
// current: the index of the step under way (the ones before it are done).
export const stepBar = (steps, current, label = 'Steps') => html`<ol class="stepbar" aria-label="${label}">${steps.map((s, i) =>
  html`<li class="${i < current ? 'done' : i === current ? 'now' : ''}" ${i === current ? raw('aria-current="step"') : ''}><span>${s}</span>${i < current ? html`<span class="sr-only"> (done)</span>` : ''}</li>`)}</ol>`;

// Undo, with the seconds counting down (after Watermelon timed-undo-action, MIT): a light toast at the bottom (full
// width on a phone, above the bottom bar), the message, "6 s", and a real Undo button that posts to `action`. It
// leaves by itself at 0 (public/fx/undo.js); without JavaScript it stays, and Undo still works.
export const undoToast = ({ text, action, fields = {}, seconds = 6 }) => html`<div class="undo-toast toast" role="status" data-undo data-seconds="${Math.max(3, Math.min(30, Number(seconds) || 6))}">
  <span class="t">${text}</span><span class="count" aria-hidden="true"></span>
  <form method="post" action="${action}">${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="quiet">Undo</button></form></div>`;

// ---------------------------------------------------------------- our characters (lib/characters.js), as the pages show them
// Two characters may sound alike (brand 1's two do), so a name never stands alone: it comes with the face and the look (PS2 / Real).
// face(): the face in a circle, from /characters/<id>/face (a small copy of the approved face picture). size: 20, 24,
// 28, 40 (default), 56. alt: '' when the name is next to it, which it should always be.
export const lookShort = look => (look === 'ps2' ? 'PS2' : 'Real');
export const lookLong = look => (look === 'ps2' ? 'PS2 look · airbrushed low-poly painting' : 'Real look · photo');
const FACE_W = s => (s <= 28 ? 96 : 160);
export const face = (id, { size = 40, alt = '' } = {}) => html`<span class="face s${size}"><img src="/characters/${id}/face?w=${FACE_W(size)}" alt="${alt}" width="${size}" height="${size}" loading="lazy" decoding="async"></span>`;
// The cast chip: a character in a plan or a piece. Face, name (a link to his sheet), look; × takes him out where the page
// can do that: remove = { action, fields } posts a form, remove = { href } is a link. `c` is a character id or a cast
// member ({ character, name }); without a sheet the chip keeps the member's name.
export function castChip(c, { remove = null, of = '' } = {}) {
  const id = typeof c === 'string' ? c : c?.character;
  const sheet = id ? characters.get(id) : null;
  const name = sheet?.name || c?.name || id || '';
  const say = `Take ${name} out${of ? ` of ${of}` : ''}`;
  const x = remove?.action ? html`<form method="post" action="${remove.action}">${Object.entries(remove.fields || {}).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="x" aria-label="${say}">${icon('x', 's16')}</button></form>`
    : remove?.href ? html`<a class="x" href="${remove.href}" aria-label="${say}">${icon('x', 's16')}</a>` : '';
  return html`<span class="cast">${sheet ? face(id, { size: 24 }) : ''}<span class="nm">${sheet ? html`<a href="/characters/${id}">${name}</a>` : name}</span>${sheet ? html`<span class="look">${lookShort(sheet.look)}</span>` : ''}${x}</span>`;
}

// ---------------------------------------------------------------- "Vetto is working"
// The one waiting state of the app: a breathing dot, what Vetto is doing now (the step), how long it has been at it
// (counted on the page from `since`, a date or an SQLite time) and what it costs, when it costs something. A page
// that shows it also passes { refresh } to page(), so it updates in place (public/fx/swap.js) and the note at the
// bottom names the same step.
export function working({ step = '', since = null, cost = null, label = 'Vetto is working' } = {}) {
  const t = since ? new Date(String(since).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(since)) ? '' : String(since).includes(' ') ? 'Z' : '')) : null;
  const iso = t && !Number.isNaN(t.getTime()) ? t.toISOString() : '';
  const usd = Number(cost);
  return html`<p class="working" role="status" data-working data-step="${step}" ${iso ? html`data-since="${iso}"` : ''}><span class="dot" aria-hidden="true"></span>
    <b>${label}</b>${step ? html`<span>· ${step}</span>` : ''}<span class="since"></span>${usd > 0 ? html`<span>· about $${usd.toFixed(2)}</span>` : ''}</p>`;
}

// ---------------------------------------------------------------- errors in plain words
// An error message often carries a provider's code, an id or a JSON answer. The words stay on the surface; the
// technical part goes under "Details", for whoever has to look into it.
const TECH = String.raw`\{[\s\S]*\}|\b[A-Z][A-Za-z]+(?:\.[A-Z][A-Za-z]+)+\b|\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b|\b[a-z][a-z0-9]*_[a-z0-9_]{3,}\w*|https?:\/\/\S+|\b[0-9a-f]{12,}\b|\b(?:HTTP|status) ?\d{3}\b`;
export function plainError(message) {
  const raw = String(message ?? '').trim();
  if (!new RegExp(TECH).test(raw)) return { text: raw, details: '' };
  let text = raw.replace(/\([^()]*\)/g, m => (new RegExp(TECH).test(m) ? '' : m)).replace(new RegExp(TECH, 'g'), '')
    .replace(/["'`“”‘’]\s*["'`“”‘’]/g, '').replace(/\s+([.,;:!?])/g, '$1').replace(/[:,;]\s*(?=[.,;:!?]|$)/g, '').replace(/\s{2,}/g, ' ').trim();
  if (text.length < 12 || !/[a-z]{3}/i.test(text)) text = 'Something went wrong. Nothing was changed: try again.';
  if (!/[.!?…]$/.test(text)) text += '.';
  return { text, details: raw };
}
export const errorText = message => {
  const { text, details } = plainError(message);
  return html`${text}${details ? html`<details class="flash-details"><summary>Details</summary><code>${details}</code></details>` : ''}`;
};

// A missing record still gets the app around it, with a way back.
export const notFound = req => page(req, 'Not found', html`<div class="empty"><p><b>This page does not exist.</b></p>
  <p>The link may be old, or the item was deleted.</p><a class="button" href="${req.user ? '/' : '/login'}">${req.user ? 'Back to Home' : 'Log in'}</a></div>`, { bare: !req.user, type: 'L' });

// 403, 404, 413 and 500 in the app's own frame, in plain words, with a way back. The server's own sentence is kept when
// it says something ("Only this brand's owner can do this."); its technical part goes under Details.
const ERRORS = {
  403: ['Not for this account', 'This account cannot open this page or do this.'],
  404: ['Not found', 'This page does not exist. The link may be old, or the item was deleted.'],
  413: ['File too large', 'The file is too large to upload here.'],
  500: ['Something went wrong', 'Vetto could not finish this. Nothing was lost: go back and try again.'],
};
export function errorPage(req, status, message = '') {
  const [title, lead] = ERRORS[status] || ERRORS[500];
  const said = String(message || '').trim();
  const own = said && !/^(not found|page not found\.?|forbidden|internal error\b.*)$/i.test(said);
  const when = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return page(req, title, html`<div class="empty error-page"><p class="error-code">${status}</p><h1>${title}</h1>
    ${own ? html`<div class="error-says">${errorText(said)}</div>` : html`<p>${lead}</p>`}
    ${status >= 500 ? html`<details class="flash-details"><summary>Details</summary><code>Error ${status} at ${when}. The full error is in the terminal.</code></details>` : ''}
    <p class="row"><a class="button" href="${req.user ? '/' : '/login'}">${req.user ? 'Back to Home' : 'Log in'}</a>${req.user ? html`<button type="button" class="link" data-back>Go back</button>` : ''}</p></div>`, { bare: !req.user, type: 'L' });
}
// Middleware: a plain-text 403, 404, 413 or 500 sent to a browser page (the routes send short sentences) comes back in
// the app's frame. Anything else (JSON, files, a page already in HTML) passes as it is.
export function appErrors(req, res, next) {
  const send = res.send.bind(res);
  res.send = body => {
    const plain = typeof body === 'string' && !/^\s*</.test(body) && !/json|javascript|csv|xml/.test(String(res.get('Content-Type') || ''));
    if ([403, 404, 413, 500].includes(res.statusCode) && plain && /text\/html/.test(req.get('accept') || '')) {
      res.send = send;
      res.type('html');
      return send(errorPage(req, res.statusCode, body));
    }
    return send(body);
  };
  next();
}

// A confirmation leaves by itself after about 4 s, numbers or not ("#18 is for Sam.", "Saved: 14 Oct, 23 downloads.").
// It stays until it is closed only when it asks for something next ("Check the rules…", "Next: generate…", "Link the
// post below.") or is too long to read in 4 s (more than 12 words). Errors always stay, in the page.
const ASKS = /(?:^|[.!?:]\s+)(?:Check|Lock|Link|Send|Refresh|Open|Pick|Tap|Paste|Set|Add|Choose|Copy|Write|Try|Approve|Tick)\b|\bNext:/;
export const flashStays = text => ASKS.test(String(text)) || String(text).trim().split(/\s+/).length > 12;
// A fetch that wants JSON back (an XHR, an Accept naming JSON, or a JSON body), else a page form that wants a redirect.
export const wantsJson = req => Boolean(req.xhr || /application\/json/.test(req.get('accept') || '') || req.is('application/json'));

export function flash(req) {
  const m = req.query.ok ? ['ok', req.query.ok] : req.query.err ? ['bad', req.query.err] : null;
  const stays = m && m[0] === 'ok' && flashStays(m[1]);
  return html`${m ? html`<div class="flash ${m[0]}${m[0] === 'ok' ? ' toast' : ''}${stays ? ' stays' : ''}" role="${m[0] === 'bad' ? 'alert' : 'status'}">${m[0] === 'bad' ? errorText(m[1]) : m[1]}${stays ? html`<button type="button" class="flash-x" aria-label="Close">×</button>` : ''}</div>` : ''}${whyToast(req)}`;
}

// "What's off?", after a no (lib/taste.js, the taste log; piece 2a of the onboarding plan, 24 Nov 2026). The no is
// already done; a tap on one or more set reasons (in groups, by what was judged: lib/taste.js offGroups), a reason the
// team gave before, or a few words teach Vetto the team's taste. It never blocks: ignored or closed, nothing is lost.
// The route that said no adds ?why=<its taste row> to its answer (routes/taste.js askWhy); only the person who said no
// sees it, and only while the row has no reason. Without JavaScript the taps are tick boxes and Save posts the form.
export function whyToast(req) {
  const r = taste.get(req.query?.why);
  if (!r || r.reason || !req.user || (r.user_id !== null && r.user_id !== req.user.id)) return '';
  const back = new URL(req.originalUrl || req.url || '/', 'http://x');
  back.searchParams.delete('why');
  const groups = taste.offGroups(r.kind), set = new Set(groups.flatMap(([, xs]) => xs.map(x => x.toLowerCase())));
  // the team's own reasons that are not set ones already
  const chips = taste.chips({ kind: r.kind, limit: 6 }).filter(c => !set.has(c.reason.toLowerCase())).slice(0, 4);
  const tag = (name, value) => html`<label class="chip why-tag"><input type="checkbox" name="${name}" value="${value}">${value}</label>`;
  return html`<div class="why-toast toast" role="group" aria-label="What's off? Optional" id="why-${r.id}" data-why="${r.id}">
    <form method="post" action="/taste/${r.id}" class="why-form">
      <input type="hidden" name="back" value="${back.pathname}${back.search}">
      <p class="why-q">What's off? <span class="muted">Optional. Tap what fits, or say it.</span></p>
      <div class="why-groups">${groups.map(([g, xs]) => html`<div class="why-group" role="group" aria-label="${g}"><span class="why-g">${g}</span>${xs.map(x => tag('pick', x))}</div>`)}
        ${chips.length ? html`<div class="why-group" role="group" aria-label="You said before"><span class="why-g">You said before</span>${chips.map(c => tag('chip', c.reason))}</div>` : ''}</div>
      <label class="why-line"><span class="sr-only">In your words</span>
        <input name="reason" maxlength="${taste.REASON_MAX}" autocomplete="off" enterkeyhint="send" placeholder="In your words"></label>
      <button class="small">Save</button>
    </form>
    <button type="button" class="quiet icon why-x" aria-label="Close, without a reason">${icon('x', 's16')}</button>
  </div>`;
}
