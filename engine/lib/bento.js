// The round 5 bento (rebrand, 2 Nov 2026): the block types of the dashboard Dumitru approved on 1 Nov
// (creative/brand-book/round15/cards5.js, with the alive parts of cards5-alive.js he kept), drawn by the server with real
// data. The prototype's sample words and numbers are gone: every block says what the tables say, with an honest empty
// state. Styles: public/bento.css; motion: public/fx/bento.js. The page sets the space on the wrapper (bentoPage).
import fs from 'node:fs';
import { one, all } from './db.js';
import { raw } from './html.js';
import { glyph, iconDefs } from './bento-icons.js';
import { charts, dayLabel } from './bento-charts.js';
import { NOT_ARCHIVED } from './radar-archive.js';
import * as focus from './radar-focus.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n0 = (n) => Number(n || 0).toLocaleString('en');
const plural = (n, one, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`;
const I = {
  right: '<path d="M9.5 6l6 6-6 6"/>', keep: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', veto: '<path d="M6 6l12 12M18 6L6 18"/>', chat: '<path d="M5 6h14v9H9l-4 3z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', out: '<path d="M7 17L17 7M9 7h8v8"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
};
export const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
const ink = (k) => `/static/brand/spaces/${k === 'hub' ? 'vetto' : k}.svg`;
// Atlas's seven colours at t (0..1): a line joining two dots runs from one's colour to the other's (cards5.js specAt)
export const specAt = (t) => { const x = Math.max(0, Math.min(1, t)) * 6, i = Math.min(5, Math.floor(x)), f = x - i;
  return f < 0.01 ? `var(--atlas-${i})` : `color-mix(in srgb, var(--atlas-${i}) ${Math.round((1 - f) * 100)}%, var(--atlas-${i + 1}))`; };
// avatars: shades of the one colour (the space never borrows another hue)
const SHADE = ['var(--k-2)', 'var(--k-3)', 'var(--k-1)', 'var(--k-4)'];
const av = (name, i, cls = '') => `<span class="b-av ${cls}" style="--av:${SHADE[i % SHADE.length]}">${esc(String(name || '?')[0])}</span>`;

// every card: a two-tone title (ink, then grey); the type name rides along for the prototype's switch, hidden here
export const card = (type, title, sub, body, cls = '', extra = '') => `<section class="b-card ${cls}" data-type="${type}">
  ${title ? `<header class="b-h"><h3>${title}${sub ? `<span>${sub}</span>` : ''}</h3>${extra}</header>` : ''}${body}</section>`;

// ---------- Atlas's shaders (cards5.js): a contour map of closed rings, one colour each, through the seven in order ----------
const ring = (cx, cy, r, ph) => { let d = ''; for (let a = 0; a <= 64; a++) { const t = (a / 64) * Math.PI * 2, k = 1 + 0.16 * Math.sin(3 * t + ph) + 0.08 * Math.cos(5 * t - ph * 1.7);
  d += `${a ? 'L' : 'M'}${(cx + Math.cos(t) * r * k * 1.35).toFixed(1)},${(cy + Math.sin(t) * r * k).toFixed(1)} `; } return `${d}Z`; };
export const shader = (small = false) => { const n = small ? 12 : 18, W = 600, H = 300, cx = small ? 300 : 420, cy = small ? 150 : 170;
  return `<svg class="r5-map ${small ? 'small' : ''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g filter="url(#inkf)">${Array.from({ length: n }, (_, i) => {
    const r = (small ? 150 : 210) * (1 - i / n) + 8; return `<path class="r5-ring" style="--i:${i};stroke:${specAt(i / (n - 1))}" d="${ring(cx, cy, r, i * 0.35)}" fill="none" stroke-width="${small ? 1.6 : 1.8}"/>`; }).join('')}</g></svg>`; };
const waves = () => { const n = 21; return `<svg class="r5-waves" viewBox="0 0 300 160" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: n }, (_, i) => {
  const y = 18 + i * 6.2; let d = `M0,${y}`; for (let x = 10; x <= 300; x += 10) d += ` L${x},${(y + Math.sin(x / 38 + i * 0.32) * 9).toFixed(1)}`;
  return `<path class="r5-wave" style="--i:${i};stroke:${specAt(i / (n - 1))}" d="${d}" fill="none" stroke-width="1.4" stroke-linecap="round"/>`; }).join('')}</svg>`; };

// the page's styles and motion, versioned by the files' own time (as routes/ideas.js does), only on the pages that use it
const stamp = (f) => { try { return fs.statSync(new URL(`../public/${f}`, import.meta.url)).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
export const assets = () => raw(`<link rel="stylesheet" href="/static/bento.css?v=${stamp('bento.css')}"><script src="/static/fx/bento.js?v=${stamp('fx/bento.js')}" defer></script>`);

// the gradients the charts paint with (cards5.js render): highlight (cA), deep (cD), the dark ring (gDark), the ink wobble
export const defs = () => raw(`<svg width="0" height="0" class="b5-defs" aria-hidden="true">${[['cA', 'a', 'x1="0" y1="0" x2="0" y2="230"', false], ['cD', 'd', 'x1="0" y1="0" x2="360" y2="0"', false], ['gDark', 'd', 'x1="1" y1="0" x2="0" y2="1"', true]]
  .map(([id, v, xy, back]) => `<linearGradient id="${id}" ${id === 'gDark' ? '' : 'gradientUnits="userSpaceOnUse" '}${xy}>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<stop offset="${(i / 6).toFixed(3)}" style="stop-color:var(--${v}${back ? 6 - i : i})"/>`).join('')}</linearGradient>`).join('')}
  <filter id="inkf" x="-4%" y="-4%" width="108%" height="108%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.8"/></filter></svg>${iconDefs()}`);

// ---------- the data: one read of the tables, shaped as the prototype's D ----------
const n = (sql, ...a) => { try { return Number(one(sql, ...a)?.n || 0); } catch { return 0; } };
const rows = (sql, ...a) => { try { return all(sql, ...a); } catch { return []; } };
const ymd = (d) => d.toISOString().slice(0, 10);
export function data(now = new Date()) {
  const week = ymd(new Date(now.getTime() - 6 * 864e5)), month = ymd(new Date(now.getTime() - 29 * 864e5));
  const saves = n(`SELECT COUNT(*) n FROM radar_items WHERE signal != 'study' AND ${NOT_ARCHIVED}`), saved = n(`SELECT COUNT(*) n FROM radar_items WHERE signal != 'study'`);
  const days = rows(`SELECT substr(created_at, 1, 10) d, COUNT(*) n FROM radar_items WHERE signal != 'study' AND substr(created_at, 1, 10) >= ? GROUP BY d ORDER BY d`, month).map((r) => [r.d, Number(r.n)]);
  const sel = days.reduce((m, d, i) => (d[1] > days[m][1] ? i : m), 0);
  const y = now.getUTCFullYear(), mo = now.getUTCMonth(), monthStart = `${y}-${String(mo + 1).padStart(2, '0')}-01`;
  const byDay = Object.fromEntries(rows(`SELECT substr(created_at, 1, 10) d, COUNT(*) n FROM radar_items WHERE signal != 'study' AND substr(created_at, 1, 10) >= ? GROUP BY d`, monthStart).map((r) => [Number(r.d.slice(8)), Number(r.n)]));
  const topics = rows(`SELECT territory t, COUNT(*) n FROM radar_items WHERE signal != 'study' AND ${NOT_ARCHIVED} AND territory IS NOT NULL AND territory NOT IN ('', 'Other') GROUP BY territory ORDER BY n DESC, territory LIMIT 6`).map((r) => [r.t, Number(r.n)]);
  const units = Object.fromEntries(rows(`SELECT status, COUNT(*) n FROM board_units GROUP BY status`).map((r) => [r.status, Number(r.n)]));
  const accounts = rows(`SELECT a.id, a.name, a.daily_target,
      (SELECT COUNT(*) FROM manual_posts p WHERE p.account_id = a.id AND substr(p.posted_at, 1, 10) >= ?) +
      (SELECT COUNT(*) FROM board_units u JOIN board_batches b ON b.id = u.batch_id WHERE b.account_id = a.id AND u.status = 'posted' AND u.posted_on >= ? AND u.production_id IS NULL) AS done,
      (SELECT COUNT(*) FROM board_batches b WHERE b.account_id = a.id AND b.deleted_at IS NULL) AS batches
    FROM social_accounts a WHERE a.archived_at IS NULL ORDER BY a.position, a.id`, week, week).map((a) => ({ name: a.name, done: Number(a.done), goal: Number(a.daily_target || 0) * 7, batches: Number(a.batches) }));
  const levels = Object.fromEntries(rows(`SELECT level, COUNT(*) n FROM board_batches WHERE deleted_at IS NULL GROUP BY level`).map((r) => [r.level, Number(r.n)]));
  const prods = Object.fromEntries(rows(`SELECT status, COUNT(*) n FROM productions GROUP BY status`).map((r) => [r.status, Number(r.n)]));
  return {
    saves, saved, archived: saved - saves, days, sel, topics, units, accounts, levels, prods,
    month: { year: y, month: mo, byDay, today: now.getUTCDate() },
    savesWeek: n(`SELECT COUNT(*) n FROM radar_items WHERE signal != 'study' AND substr(created_at, 1, 10) >= ?`, week),
    postedWeek: n(`SELECT COUNT(*) n FROM manual_posts WHERE substr(posted_at, 1, 10) >= ?`, week),
    lastSave: one(`SELECT substr(MAX(created_at), 1, 10) d FROM radar_items WHERE signal != 'study'`)?.d || null,
    measured: n('SELECT COUNT(DISTINCT production_id) n FROM metric_snapshots WHERE production_id IS NOT NULL'),
    running: n(`SELECT COUNT(*) n FROM productions WHERE status IN ('running', 'queued')`),
    recentProds: rows(`SELECT id, title, status FROM productions ORDER BY id DESC LIMIT 5`),
    proposals: rows(`SELECT id, section, text FROM brand_proposals WHERE status = 'pending' ORDER BY id DESC LIMIT 2`),
    waiting: n(`SELECT COUNT(*) n FROM brand_proposals WHERE status = 'pending'`),
    people: rows('SELECT id, name, role FROM users ORDER BY id'),
    thumbs: (() => { try { return focus.fan(); } catch { return []; } })(),   // the newest saves with a picture (as Lens's fan)
  };
}

// ---------- the blocks (cards5.js T), real words ----------
const STATUS = { done: 'Made', draft: 'Draft', error: 'Stopped', running: 'Making', queued: 'Queued' };
export const T = {
  // Hero (delivery cards): Atlas's flowing map with the big words on it; a white body with the status, the step line
  // (five dots, one colour each, the line between them runs from one to the next) and the one action
  hero: ({ big, status, p, toLabel, action, line }) => card('Hero', '', '', `<div class="r5-hero-top">${shader()}<h2 id="h-next">${big}</h2></div>
    <div class="r5-hero-body"><small>status</small><b>${status}</b><div class="r5-dots" style="--p:${p};--bs:${p > 0 ? 100 / p : 100}%;--seg:linear-gradient(90deg, ${[0, 1, 2, 3, 4].map((i) => `${specAt(i / 4)} ${i * 25}%`).join(', ')})">${[0, 1, 2, 3, 4].map((i) => `<i class="${i / 4 <= p ? 'on' : ''}" style="--c:${specAt(i / 4)}"></i>`).join('')}<span></span></div>
    <small>${toLabel}</small><div class="r5-to">${action}<span>${line}</span></div></div>`, 'span5 r5-hero flush'),

  // KPI group (Homa): one block cut in five cells, a big one and four small, each with a thin progress line on top
  kpis: (cells, line) => { const max = Math.max(1, ...cells.map((c) => (typeof c[1] === 'number' ? c[1] : 0)));
    const cell = ([l, v, d, href], big) => `<${href ? `a href="${href}"` : 'div'} class="r5-kc ${big ? 'big' : ''}"><div class="r5-kh"><span>${l}</span>${d ? `<em>${svg(String(d).startsWith('-') ? 'down' : 'arrow', 'r5-up')}${d}</em>` : ''}</div><div class="r5-line"><i style="--w:${Math.max(3, ((typeof v === 'number' ? v : 0) / max) * 100)}%"></i></div><b data-count="${typeof v === 'number' ? v : ''}">${typeof v === 'number' ? n0(v) : v}</b>${big ? `<p>${line}</p>` : ''}</${href ? 'a' : 'div'}>`;
    return `<section class="r5-kpis span7" data-type="KPI group">${cell(cells[0], true)}${cells.slice(1).map((c) => cell(c)).join('')}</section>`; },

  // Flow (canvas): the steps of the content flow, each with what waits at it; the one Vetto points at is "Now"
  flow: (title, sub, steps) => { const step = ([g, t, s, st, href]) => `<a class="b-step ${st || ''}" href="${href}"><span class="b-glb">${glyph(g)}</span><span class="b-grow"><b>${t}</b><small>${s}</small></span>${st === 'done' ? `<span class="b-ok">${svg('keep')}</span>` : st === 'now' ? '<span class="b-now">Now</span>' : ''}</a>`;
    const nd = () => '<span class="b-link"><i></i><span class="b-nd"><i></i><i></i><i></i><i></i></span><i></i></span>';
    return card('Flow', title, sub, `<div class="b-canvas"><div class="b-lane">${steps.slice(0, 3).map(step).join(nd())}${nd()}</div><div class="b-lane">${nd()}${steps.slice(3).map(step).join(nd())}</div></div>`, 'span8 rows2 flow'); },

  // Checklist: what needs you, in order; nothing left = every box ticked
  // (each row one link; its why rides along as the link's title)
  checklist: (h, p, items, id = '') => card('Checklist', '', '', `<div class="b-check"${id ? ` id="${id}"` : ''}><h4>${h}</h4><p>${p}</p><ol>${items.map(([l, st, href, why = '']) => `<li class="${st}"><a href="${href}"${why ? ` title="${why}"` : ''}><span class="b-cb">${st === 'done' ? svg('keep') : ''}</span><span class="b-grow">${l}</span>${svg('right', 'b-chev')}</a></li>`).join('')}</ol></div>`, 'span4 rows2 flush'),

  // Decide: one proposal at a time, Keep and Veto (Use and Dismiss of the Brand brain; only the admin decides)
  deck: (d, admin) => { const p = d.proposals[0];
    if (!p) return card('Decide', 'Decide, one at a time', 'Nothing waits', '<p class="b-empty"><b>No proposal waits.</b> <span>When Vetto learns something from your choices, it asks here first.</span></p>', 'span4 rows2');
    const first = String(p.text).split('\n')[0].replace(/^Who: /, '');
    return card('Decide', 'Decide, one at a time', `1 of ${n0(d.waiting)}`, `<div class="b-deck"><i></i><i></i><a class="b-dcard" href="/brand?g=review#proposal-${p.id}"><small>${esc(p.section)}</small><p>${esc(first.slice(0, 84))}${first.length > 84 ? '…' : ''}</p></a></div>
      ${admin ? `<form class="b-deck-act" method="post" action="/brand/proposals/${p.id}"><button class="b-pill" name="do" value="dismiss">${svg('veto')}Veto</button><button class="b-pill solid" name="do" value="use">${svg('keep')}Keep</button></form>`
        : `<div class="b-deck-act"><a class="b-pill solid" href="/brand?g=review#proposal-${p.id}">${svg('eye')}See it</a></div>`}`, 'span4 rows2'); },

  // People: the team, what each one does here
  people: (list, cls = 'span6') => card('People', 'Your team', 'Who decides, who posts', `<div class="b-mates">${list.map((u, i) => `<div class="b-mate">${av(u.name, i, 'lg')}<span class="b-grow"><b>${esc(u.name)}</b><small>${u.role === 'admin' ? 'Decides, approves what is paid' : 'Plans, makes and posts'}</small></span></div>`).join('')}</div>`, cls),

  // Empty state: what is missing, why it matters, the one way out
  empty: (title, why, what, act, href) => card('Empty state', title, 'Waiting', `<p class="b-empty"><b>${what}.</b> <span>${why}</span></p><div class="b-empty-act"><a class="b-pill solid" href="${href}">${act} ${svg('arrow')}</a></div>`, 'span4'),

  // a chart from the gallery: its structure, this page's colours
  gc: (C, id, title, sub, cls) => card(`Chart · ${id}`, title, sub, `<div class="r5ch">${C[id]()}</div>`, `${cls} r5-chart`),

  // Insight (energy dashboard): what Vetto noticed, and three numbers
  insight: (text, split) => card('Insight', '', '', `<div class="r5-ih">${glyph('listen')}<b>Vetto noticed</b></div><div class="r5-panel"><small>From your tables</small><p>${text}</p></div>
    <div class="r5-split">${split.map(([l, v]) => `<div><small>${l}</small><b>${n0(v)}</b></div>`).join('')}</div>`, 'span4'),

  // Numbers (the alive dashboard): the measurement in words; the terrain was taken out (1 Nov, "oribil")
  numbers: (measured, sub) => card(measured ? 'Measured' : 'Waiting', 'Numbers', sub, `<p class="al-say">${measured ? `${plural(measured, 'post')} measured` : 'Nothing measured yet'}</p>`, 'span12 al-terrain'),

  // Line fields (the voice cards): three moods, each a line of what it does now
  pulse: (three) => `<section class="r5-pulses span12" data-type="Line fields">${three.map(([name, state, tone, shape, foot, href], i) => `<a class="r5-pulse ${tone}" href="${href}"><div class="r5-ph"><b>${name}</b><small>${state}…</small></div>
    <div class="r5-lf ${shape}">${shape === 'wave' ? Array.from({ length: 46 }, (_, j) => `<i style="--j:${j};--sc:var(--atlas-${Math.floor((j / 46) * 7)})"></i>`).join('') : ''}</div>${i === 1 ? shader(true) : ''}${i === 2 ? waves() : ''}<div class="r5-pf"><span>${foot}</span><span class="r5-play">${svg('arrow')}</span></div></a>`).join('')}</section>`,

  // Calendar (Homa): the newest saves as photo cards with a glass date badge
  calendar: (thumbs) => { if (!thumbs.length) return ''; const ds = thumbs.map((x) => String(x.created_at).slice(0, 10));
    return `<section class="r5-cal span12" data-type="Calendar"><div class="r5-calh"><b>${dayLabel(ds[ds.length - 1])} – ${dayLabel(ds[0])}</b></div><div class="r5-calrow">${thumbs.map((x, i) => { const d = new Date(`${ds[i]}T12:00:00Z`);
      return `<a href="/radar/${x.id}"><figure><img src="/radar/${x.id}/cover" alt="${esc(x.territory || x.author_name || 'A saved post')}" loading="lazy"><span class="r5-ic">${svg(i === 0 ? 'clock' : 'keep')}</span><span class="r5-date"><b>${d.getUTCDate()}</b>${d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span></figure></a>`; }).join('')}</div></section>`; },

  chips: (topics) => card('Chips', 'Topics in the saves', 'What they are about', topics.length ? `<div class="b-chips">${topics.map(([tp, c], i) => `<a href="/radar?t=${encodeURIComponent(tp)}"><span class="${i === 0 ? 'on' : ''}">${esc(tp)}<em>${c}</em></span></a>`).join('')}</div>`
    : '<p class="b-empty"><b>No topic yet.</b> <span>A save gets its topic when it is read.</span></p>', 'span4'),

  table: (list) => card('Table', 'Productions', 'The newest five', `<table class="b-tbl"><thead><tr><th>Title</th><th class="on">Status</th></tr></thead><tbody>${list.map((p) => { const tl = String(p.title || `Production #${p.id}`).split('\n')[0];
    return `<tr><td><a href="/productions/${p.id}">${esc(tl.length > 44 ? `${tl.slice(0, 42)}…` : tl)}</a></td><td><span class="b-st ${esc(p.status)}">${STATUS[p.status] || esc(p.status)}</span></td></tr>`; }).join('')}</tbody></table>`, 'span8', '<a class="b-tabs" href="/productions"><b>All</b></a>'),

  doors: (list, here) => card('Doors', 'Where do you want to work?', 'Six spaces', `<div class="b-doors">${list.map((d) => `<a class="b-door ${d.space === here ? 'here' : ''}" href="${d.href}" data-space="${d.space}"><img src="${ink(d.space)}" alt=""><b>${d.name}</b><small>${esc(d.line)}</small></a>`).join('')}</div>`, 'span12'),
};

// a section with its title outside the cards (round 5)
export const section = (id, h, p, body) => `<section class="r5-sec" aria-labelledby="b5-${id}"><header class="r5-sh"><h2 id="b5-${id}">${h}</h2><p>${p}</p></header><div class="b-grid">${body}</div></section>`;
