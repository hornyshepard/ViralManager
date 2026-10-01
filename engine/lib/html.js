import { modes } from './config.js';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { one } from './db.js';

// The logo: a file dropped in public/brand/ (logo.svg or logo.png) replaces the mascot everywhere.
export const LOGO = ['logo.svg', 'logo.png'].map(f => path.join(ROOT, 'public', 'brand', f)).filter(f => fs.existsSync(f))
  .map(f => `/static/brand/${path.basename(f)}`)[0] || '/static/mascot.png';

// Changes on every server start, so browsers pick up new CSS/JS after an update.
const ASSET_V = Date.now().toString(36);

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

const NAV = [
  ['/', 'Home'], ['/radar', 'Radar'], ['/brand', 'Brand brain'], ['/sprints', 'Sprints'],
  ['/gates', 'Gates'], ['/drops', 'Drops'], ['/learnings', 'Learnings'], ['/knowledge', 'Knowledge'], ['/connect', 'TikTok'],
];

export function page(req, title, body, { refresh = 0, bare = false } = {}) {
  const user = req.user;
  const acct = one('SELECT mode FROM tiktok_accounts ORDER BY id DESC LIMIT 1');
  const banner = [
    (acct ? acct.mode === 'demo' : modes.tiktok === 'demo') && 'TikTok in demo mode',
    modes.claude === 'demo' && 'Claude in demo mode',
  ].filter(Boolean);
  const path = req.path;
  return String(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${refresh ? raw(`<meta http-equiv="refresh" content="${Number(refresh)}">`) : ''}
<title>${title} · ${bare ? 'FeedMe' : 'FeedMe Engine'}</title>
<link rel="stylesheet" href="/static/theme.css?v=${ASSET_V}">
<link rel="stylesheet" href="/static/style.css?v=${ASSET_V}">
<link rel="icon" href="${LOGO}">
</head><body>
${bare ? '' : html`<header class="top">
  <a class="brand" href="/"><img src="${LOGO}" alt=""><span>FEED ME</span><small>engine</small></a>
  <nav>${NAV.map(([href, label]) => html`<a href="${href}" class="${(href === '/' ? path === '/' : path.startsWith(href)) ? 'on' : ''}">${label}</a>`)}</nav>
  ${user ? html`<form method="post" action="/logout" class="who"><span>${user.name}</span><button class="link">Log out</button></form>` : ''}
</header>
${banner.length ? html`<div class="demo">${banner.join(' · ')}. <a href="/connect">What this means</a></div>` : ''}`}
<main class="${bare ? 'bare' : ''}">${body}</main>
<script src="/static/app.js?v=${ASSET_V}" defer></script>
</body></html>`);
}

export function flash(req) {
  const m = req.query.ok ? ['ok', req.query.ok] : req.query.err ? ['bad', req.query.err] : null;
  return m ? html`<div class="flash ${m[0]}">${m[1]}</div>` : '';
}
