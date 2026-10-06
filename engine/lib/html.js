import { modes } from './config.js';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { one, all } from './db.js';
import { sprintNext, currentSprint } from './next.js';

// The logo on the panel and drop pages: FeedMe's face as the app icon (public/feedme/app-icon.png; it is the logo, not
// BLOB), unless a file is dropped in public/brand/ (logo.svg or logo.png). A drop page shows it only when ticked.
export const LOGO = ['logo.svg', 'logo.png'].map(f => path.join(ROOT, 'public', 'brand', f)).filter(f => fs.existsSync(f))
  .map(f => `/static/brand/${path.basename(f)}`)[0] || '/static/feedme/app-icon.png';

// Vetto marks, exported from Figma as outlined paths (fill = currentColor), inlined so they take the text colour.
const brandSvg = f => { try { return fs.readFileSync(path.join(ROOT, 'public', 'brand', f), 'utf8').replace(/<svg /, '<svg aria-hidden="true" focusable="false" '); } catch { return ''; } };
const WORDMARK = brandSvg('wordmark.svg');

// Follows the newest CSS/JS file, so browsers pick up a design edit on the next reload (the server does not restart for CSS).
const ASSETS = ['theme.css', 'style.css', 'app.js', 'vetto-fx.js'].map(f => path.join(ROOT, 'public', f));
const assetV = () => Math.max(...ASSETS.map(f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } })).toString(36).replace('.', '');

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

// The sections in the order of the work, as plain links: one click to any of them, the current one marked.
// Radar and Content units are the content flow (save, adapt, make); Sprints, Gates and Learnings the tests.
// The pages inside a section are tabs on its pages (Radar: saves, tensions, patterns...). Settings sit in the account menu.
const NAV = [['radar', '/radar', 'Radar'], ['units', '/units', 'Content units'], ['sprints', '/sprints', 'Sprints'], ['gates', '/gates', 'Gates'],
  ['learnings', '/learnings', 'Learnings'], ['brand', '/brand', 'Brand brain']];
const ACCOUNT = [['/connect', 'TikTok'], ['/account', 'Password'], ['/help', 'Glossary'], ['/design', 'Design system']];
const ADMIN_ACCOUNT = [['/admin/users', 'Users'], ['/admin/doctor', 'This machine']];
const sectionOf = path => (/^\/radar/.test(path) ? 'radar' : /^\/(units|productions|library)/.test(path) ? 'units' : /^\/(sprints|concepts|variants|skill-tests)/.test(path) ? 'sprints' : /^\/gates/.test(path) ? 'gates'
  : /^\/(learnings|drops)/.test(path) ? 'learnings' : /^\/brand(\/|$)/.test(path) ? 'brand' : /^\/(connect|design|help|account|admin)/.test(path) ? 'account' : 'home');
const CHEVRON = raw('<svg class="chev" width="8" height="5" viewBox="0 0 8 5" aria-hidden="true"><path d="M1 1l3 3 3-3"/></svg>');

// Hover previews (after the Halden nav): with a mouse, a section's pages appear in one container that morphs between sections.
// Only a shortcut: the section links still open their page on click, and every page in a preview is also a tab on that section.
function menus(admin, g1) {
  const s = currentSprint();
  const sprint = s ? [`/sprints/${s.id}`, `Sprint ${s.number}`, s.status === 'closed' ? 'Closed. See what it taught.' : `Next: ${sprintNext(s, admin).label}`]
    : admin ? ['/sprints/new', 'New sprint', 'Start from a tension.'] : ['/learnings', 'Learnings', 'What each sprint taught.'];
  const rules = all('SELECT id, section FROM brand_rules ORDER BY position LIMIT 7');
  return {
    radar: { kind: 'media', items: [
      ['/radar', 'Saves', 'What the team saved from TikTok and Instagram.', 'rosette'],
      ['/radar/tensions', 'Tensions', 'What people feel, grouped weekly.', 'flow'],
      ['/radar/patterns', 'Patterns', 'Labels and numbers, side by side.', 'tiles'],
      ['/radar/brands', 'Accounts', 'Studied accounts and comparisons.', 'ripple'],
      ['/radar/download', 'Download', 'Any TikTok or Instagram video, without the watermark.', 'download'],
    ] },
    units: { kind: 'rows', items: [
      ['/units', 'Content units', 'Each Radar save and everything made from it.'],
      ['/productions', 'Productions', 'The videos and statics, with what they cost.'],
      ['/library', 'Ads library', 'Winning ads to learn from, by pattern.'],
    ] },
    sprints: { kind: 'cards', items: [sprint, ['/sprints', 'All sprints', 'Core message, rules and concepts.']] },
    gates: admin ? { kind: 'rows', items: [
      ['/gates', 'Gate 1', g1 ? `${g1} waiting. Does it sound like FeedMe?` : 'Does it sound like FeedMe?'],
      ['/gates/panel', 'Gate 2', 'The panel votes on what passed.'],
    ] } : null,
    learnings: { kind: 'rows', items: [
      ['/learnings', 'Learnings', 'What each closed sprint taught.'],
      ['/drops', 'Drops', 'Merch reservations for the winners.'],
    ] },
    // The rules by name only: no status marker, so nothing reads as a row still to confirm or fill (5 Oct 2026).
    brand: rules.length ? { kind: 'toc', items: rules.map(r => [`/brand#rule-${r.id}`, r.section]) } : null,
  };
}
function panel(id, m) {
  const head = html`class="dd-panel p-${m.kind}" id="p-${id}" data-panel="${id}"`;
  if (m.kind === 'media') return html`<div ${head}>
    <div class="d-list">${m.items.map(([href, label, desc], i) => html`<a class="d-item ${i === 0 ? 'is-active' : ''}" data-img="${i}" href="${href}"><strong>${label}</strong><span>${desc}</span></a>`)}</div>
    <div class="d-media" aria-hidden="true">${m.items.map(([, , , art], i) => html`<i class="${i === 0 ? 'is-active' : ''}" data-img="${i}" data-art="${art}"></i>`)}</div>
  </div>`;
  if (m.kind === 'cards') return html`<div ${head}>${m.items.map(([href, label, desc], i) =>
    html`<a class="card-link" href="${href}"><i data-art="${i}" aria-hidden="true"></i><strong>${label}</strong><span>${desc}</span></a>`)}</div>`;
  if (m.kind === 'toc') return html`<div ${head}>${m.items.map(([href, label]) => html`<a class="r-link" href="${href}">${label}</a>`)}</div>`;
  return html`<div ${head}>${m.items.map(([href, label, desc]) => html`<a class="d-item" href="${href}"><strong>${label}</strong><span>${desc}</span></a>`)}</div>`;
}

// A person's avatar: a colour pair from the name's hash, taken from the brand spectrum. Rendered with the page, so the bar never shifts.
const SPECTRUM = ['--v-red', '--v-orange', '--v-yellow', '--v-green', '--v-cyan', '--v-indigo', '--v-pink'];
export function avatar(name) {
  const h = [...String(name)].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const a = h % 7, b = (h >>> 3) % 7 === a ? (h + 3) % 7 : (h >>> 3) % 7;
  return html`<span class="avatar-g" aria-hidden="true" style="${raw(`--a1:var(${SPECTRUM[a]});--a2:var(${SPECTRUM[b]})`)}"></span>`;
}

// A read-only field with its copy button, rendered with the page (vetto-fx.js makes the button work; without it the button stays hidden).
const ICON = (cls, inner) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const COPY_BTN = raw(`<button type="button" class="copy-btn" aria-label="Copy">${ICON('i-copy', '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>')}${ICON('i-check', '<path d="M20 6 9 17l-5-5"/>')}</button>`);
export const copyField = field => html`<span class="copy-wrap">${field}${COPY_BTN}</span>`;

// Gate 1 and Gate 2, each with what waits there.
export function gateTabs() {
  const g1 = one(`SELECT COUNT(*) n FROM concepts c JOIN sprints s ON s.id = c.sprint_id WHERE c.status = 'proposed' AND s.status != 'closed'`).n;
  const g2 = one(`SELECT COUNT(*) n FROM concepts WHERE status IN ('brand_ok', 'panel')`).n;
  return [['/gates', `Gate 1${g1 ? ` · ${g1}` : ''}`], ['/gates/panel', `Gate 2${g2 ? ` · ${g2}` : ''}`]];
}

// Tabs for the pages of one section. Quiet, one row, scrolls on a phone.
export const RADAR_TABS = [['/radar', 'Saves'], ['/radar/tensions', 'Tensions'], ['/radar/patterns', 'Patterns'], ['/radar/brands', 'Accounts'], ['/radar/download', 'Download'], ['/radar/shortcut', 'iOS Shortcut']];
export const UNIT_TABS = [['/units', 'Content units'], ['/productions', 'Productions'], ['/library', 'Ads library']];
export const LEARN_TABS = [['/learnings', 'Learnings'], ['/drops', 'Drops']];
export const sprintTabs = s => [[`/sprints/${s.id}`, `Sprint ${s.number}`], [`/sprints/${s.id}/lab`, 'Lab']];
export function tabs(list, path) {
  // The most specific tab wins: /gates/panel is Gate 2, not Gate 1.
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

// Page header: optional back link, title, status, actions on the right, and a lead line.
export function pageHead({ back, title, pill = '', actions = '', lead = '', titleClass = '' }) {
  return html`<header class="page-head">
    ${back ? html`<a class="crumb" href="${back[0]}">← ${back[1]}</a>` : ''}
    <div class="page-head-row"><h1 class="${titleClass}">${title}</h1>${pill ? html`<div class="page-head-pill">${pill}</div>` : ''}
      ${actions ? html`<div class="page-head-actions">${actions}</div>` : ''}</div>
    ${lead ? html`<p class="lead">${lead}</p>` : ''}
  </header>`;
}

export function page(req, title, body, { refresh = 0, bare = false, auth = false, landing = false } = {}) {
  const user = req.user;
  const acct = one('SELECT mode FROM tiktok_accounts ORDER BY id DESC LIMIT 1');
  const banner = [
    (acct ? acct.mode === 'demo' : modes.tiktok === 'demo') && 'TikTok in demo mode',
    modes.claude === 'demo' && 'Claude in demo mode',
  ].filter(Boolean);
  const path = req.path;
  const ASSET_V = assetV();
  // What waits for this person at the gates: Gate 1 for Dumitru, their own Gate 2 votes for anyone else.
  const admin = user?.role === 'admin';
  const waiting = !user ? 0 : admin ? one(`SELECT COUNT(*) n FROM concepts c JOIN sprints s ON s.id = c.sprint_id WHERE c.status = 'proposed' AND s.status != 'closed'`).n
    : one(`SELECT COUNT(*) n FROM concepts c WHERE c.status = 'panel' AND NOT EXISTS (SELECT 1 FROM gate_votes g WHERE g.concept_id = c.id AND g.gate = 2 AND g.user_id = ?)`, user.id).n;
  const section = sectionOf(path);
  const navHref = (id, href) => (id === 'gates' && user && !admin ? '/gates/panel' : href);
  const menu = user && !bare && !auth && !landing ? menus(admin, admin ? waiting : 0) : {};
  const account = admin ? [...ACCOUNT, ...ADMIN_ACCOUNT] : ACCOUNT;
  return String(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="theme-color" content="#f3f3f3">
${refresh ? raw(`<meta name="vetto-refresh" content="${Number(refresh)}"><noscript><meta http-equiv="refresh" content="${Number(refresh)}"></noscript>`) : ''}
<title>${title} · ${bare && !auth ? 'FeedMe' : 'Vetto'}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Koh+Santepheap:wght@300;400&display=swap">
<link rel="stylesheet" href="/static/theme.css?v=${ASSET_V}">
<link rel="stylesheet" href="/static/style.css?v=${ASSET_V}">
<link rel="icon" href="/static/brand/monogram.svg" type="image/svg+xml">
<link rel="modulepreload" href="/static/vetto-fx.js?v=${ASSET_V}">
<script>document.documentElement.classList.add('fx');</script>
</head><body class="${landing ? 'landing' : auth ? 'auth' : bare ? 'bare' : 'app'}">
${landing ? body : auth ? html`<div class="auth-art" aria-hidden="true"></div><main class="auth-main">${body}</main>`
  : bare ? html`<main class="bare">${body}</main>` : html`<header class="header" id="header">
  <div class="topbar">
    <a class="logo" href="/" aria-label="Vetto, home">${raw(WORDMARK)}</a>
    <nav class="desktop-nav" aria-label="Main">
      <ul class="links">${NAV.map(([id, href, label]) => html`<li><a class="nav-link ${section === id ? 'on' : ''}" href="${navHref(id, href)}" ${menu[id] ? raw(`data-menu="${id}"`) : ''} ${section === id ? raw('aria-current="true"') : ''}>${label}${id === 'gates' && waiting ? html`<span class="count" aria-label="${waiting} waiting">${waiting}</span>` : ''}</a></li>`)}</ul>
      <div class="dd" id="dd">${NAV.filter(([id]) => menu[id]).map(([id]) => panel(id, menu[id]))}</div>
    </nav>
    <div class="actions">
      ${banner.length ? html`<a class="demo-chip" href="/connect" title="${banner.join(' · ')}. Nothing is posted or billed."><i aria-hidden="true"></i>Demo</a>` : ''}
      ${!user ? '' : admin ? html`<a class="button primary cta" href="/sprints/new">New sprint</a>` : html`<a class="button primary cta" href="/radar?add=1">Save a video</a>`}
      ${user ? html`<details class="acct"><summary aria-label="Account">${avatar(user.name)}<span class="acct-name">${user.name}</span>${CHEVRON}</summary>
        <div class="acct-menu">${account.map(([href, label]) => html`<a href="${href}">${label}</a>`)}
          <form method="post" action="/logout"><button class="link">Log out</button></form></div></details>` : ''}
      <button type="button" class="menu-btn" id="menu-btn" aria-label="Open menu" aria-expanded="false" aria-controls="sheet"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path class="l1" d="M2 5.5h12"/><path class="l2" d="M2 10.5h12"/></svg></button>
    </div>
  </div>
  <div class="sheet" id="sheet">
    <a href="/" ${section === 'home' ? raw('aria-current="true"') : ''}>Home</a>
    ${NAV.map(([id, href, label]) => html`<a href="${navHref(id, href)}" ${section === id ? raw('aria-current="true"') : ''}>${label}${id === 'gates' && waiting ? ` · ${waiting}` : ''}</a>`)}
    <h3>Account</h3>${account.map(([href, label]) => html`<a href="${href}">${label}</a>`)}
    ${user ? html`<form method="post" action="/logout" class="sheet-out">${avatar(user.name)}<span>${user.name}</span><button class="link">Log out</button></form>` : ''}
  </div>
</header>
<main>${body}</main>`}
<script src="/static/app.js?v=${ASSET_V}" defer></script>
<script type="module" src="/static/vetto-fx.js?v=${ASSET_V}"></script>
</body></html>`);
}

// A missing record still gets the app around it, with a way back.
export const notFound = req => page(req, 'Not found', html`<div class="empty"><p><b>This page does not exist.</b></p>
  <p>The link may be old, or the item was deleted.</p><a class="button" href="${req.user ? '/' : '/login'}">${req.user ? 'Back to Home' : 'Log in'}</a></div>`, { bare: !req.user });

export function flash(req) {
  const m = req.query.ok ? ['ok', req.query.ok] : req.query.err ? ['bad', req.query.err] : null;
  // A short "Saved" leaves by itself; a message with instructions or numbers stays until it is closed.
  const stays = m && m[0] === 'ok' && (String(m[1]).length > 48 || /\d/.test(m[1]));
  return m ? html`<div class="flash ${m[0]} ${stays ? 'stays' : ''}" role="${m[0] === 'bad' ? 'alert' : 'status'}">${m[1]}${stays ? html`<button type="button" class="flash-x" aria-label="Close">×</button>` : ''}</div>` : '';
}
