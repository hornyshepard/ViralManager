// Radar → Patterns, the page (Option B, 8 Oct 2026, vetto-design; the numbers come from lib/patterns.js, vetto-flow's).
// A ranked list: one solid bar per row on one scale, the number at the bar's tip, a hairline at 1× ("usual"). Rows that
// rest on fewer than 5 saves with numbers get no bar: they sit at the end, quieter, under "Too few saves to tell", with
// their numbers in words. "Table" shows every number with the n it rests on (the chart's twin, for a screen reader and
// for anyone who wants the detail). One "Group by", the filters folded under "Filters"; a changed filter shows as a chip
// that removes it. The words are vetto-brand's (propunere-2026-10-08/brand/text.md §5.3).
import { html, raw, pageHead, flash, tabs, RADAR_TABS } from '../lib/html.js';
import { all, json } from '../lib/db.js';
import * as anatomy from '../lib/anatomy.js';

export const MIN_SAVES = 5; // a pattern needs at least 5 saves with numbers; below that it is a hint

// One number format everywhere (Option B): 2.1× · <0.1× · 0.31% · <0.01% · 1,154 · 16.8K · 1.0M. A dash: unknown, not zero.
export const times = v => (v === null || v === undefined ? '–' : v < 0.05 ? '<0.1×' : `${v.toFixed(1)}×`);
export const percent = v => { // share rate as a fraction (0.0031 = 0.31%)
  if (v === null || v === undefined) return '–';
  const p = v * 100;
  return p > 0 && p < 0.01 ? '<0.01%' : `${p < 1 ? p.toFixed(2) : p.toFixed(1)}%`;
};
export const count = v => {
  if (v === null || v === undefined) return '–';
  const n = Math.round(v);
  if (n < 10000) return n.toLocaleString('en-US');
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e5 ? 1 : 0)}K`;
  return `${(n / 1e6).toFixed(1)}M`;
};
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// What "Rank by" can rank by: the stat in a group, its format, the words after it, the scale's top.
const METRICS = {
  med: { key: 'outlier', f: times, label: 'vs. usual', word: 'usual', ref: 1 },
  share: { key: 'shareRate', f: percent, label: 'Shared', word: 'shared' },
  views: { key: 'views', f: count, label: 'Views', word: 'views' },
};
// A round top for the scale, so the ticks read easily (4×, 1%, 1.2M…).
function niceMax(v, floor) {
  const top = Math.max(v || 0, floor);
  const e = 10 ** Math.floor(Math.log10(top));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * e >= top) return m * e;
  return 10 * e;
}

// The examples' small frames: the hook sheet of each save's video pack, cropped like the Radar list does.
function frames(ids) {
  if (!ids.length) return new Map();
  return new Map(all(`SELECT id, pack FROM radar_items WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map(r => {
    const p = json(r.pack, null);
    return [r.id, p && !p.failed && p.sheets?.hook ? `/radar/${p.from_item || r.id}/media/${p.sheets.hook}` : null];
  }));
}

const INFO = { // "i": at most 25 words each (vetto-brand §2)
  page: 'Numbers describe these saves. They don’t prove what made a video work.',
  usual: 'Views compared with the creator’s last 30 videos: 2× is double. Instagram shows no views without a login.',
  few: 'A pattern needs at least 5 saves with numbers. Below that it is a hint, not a pattern.',
};
const info = (id, label, text) => html`<button type="button" class="info" popovertarget="tip-${id}" aria-label="${label}">i</button><div popover id="tip-${id}" class="tip" role="tooltip">${text}</div>`;

export function patternsPage(req, { d, platform, source, age, conf, g, outdated, older }) {
  const shown = anatomy.shown(d);
  const r = ['med', 'share', 'views', 'table'].includes(req.query.r) ? req.query.r : 'med';
  const q = (o = {}) => `/radar/patterns?${new URLSearchParams({ d, p: platform, s: source, age, conf, r, ...o })}`;
  const def = anatomy.DIMENSIONS[d];
  // the filters: one chip per filter that is not "all", each removes itself
  const FILTERS = [
    ['p', platform, [['all', 'TikTok and Instagram'], ['tiktok', 'TikTok only'], ['instagram', 'Instagram only']], 'all'],
    ['s', source, [['all', 'Saves and account studies'], ['save', 'Our saves only'], ['study', 'Account studies only']], 'all'],
    ['age', age, [[0, 'Any age'], [7, 'Older than 7 days'], [30, 'Older than 30 days']], 0],
    ['conf', conf, [['all', 'All labels'], ['sure', `Only confident labels (${Math.round(anatomy.REVIEW_BELOW * 100)}%+)`]], 'all'],
  ];
  const on = FILTERS.filter(([, v, , off]) => v !== off).map(([k, v, opts, off]) => ({ k, off, label: opts.find(([o]) => o === v)?.[1] || String(v) }));
  const left = [[g.excluded.duplicate, 'duplicates'], [g.excluded.unlabeled, 'not labeled yet'], [g.excluded.older, 'labeled before this dimension existed'],
    [g.excluded.young, `newer than ${age} days`], [g.excluded.unsure, conf === 'sure' ? 'unclear or unsure' : 'unclear'],
    [g.excluded.platform, 'other platform'], [g.excluded.source, source === 'save' ? 'from account studies' : 'our saves']].filter(([n]) => n);
  const leftText = [left.length ? `Left out: ${left.map(([n, why]) => `${n} ${why}`).join(', ')}.` : '', g.ageUnknown ? `${g.ageUnknown} ${g.ageUnknown === 1 ? 'has' : 'have'} no date.` : ''].filter(Boolean).join(' ');

  // rows with enough saves get a bar; the others go under "Too few saves to tell"
  const m = METRICS[r] || METRICS.med;
  const stat = row => row[m.key];
  const thin = row => stat(row).n < MIN_SAVES || stat(row).median === null;
  const ranked = g.groups.filter(row => !thin(row)).sort((a, b) => stat(b).median - stat(a).median);
  const few = g.groups.filter(thin);
  const top = niceMax(Math.max(0, ...ranked.map(row => stat(row).median)), r === 'med' ? 2 : 0);
  const pos = v => Math.max(0, Math.min(100, (v / top) * 100));
  const ticks = r === 'med' ? [...new Set([0, 1, top / 2, top])].sort((a, b) => a - b) : [0, top / 2, top];
  const second = r === 'share' ? METRICS.med : METRICS.share;
  const tick = t => (!t ? '0' : r === 'med' ? (t === 1 ? '1× usual' : `${Number.isInteger(t) ? t : t.toFixed(1)}×`) : m.f(t));
  const ids = [...new Set(g.groups.flatMap(row => row.items.slice(0, 3).map(i => i.id)))];
  const pic = frames(ids);
  const thumbs = row => row.items.slice(0, 3).map(i => (pic.get(i.id)
    ? html`<span class="pt-frame" style="${raw(`background-image:url(${pic.get(i.id)})`)}"></span>`
    : html`<span class="pt-frame none"></span>`));
  const saves = row => html`<ul class="pt-saves">${row.items.map(i => html`<li><a href="/radar/${i.id}">#${i.id}${i.author ? ` ${i.author}` : ''}</a><span>${times(i.outlier)} usual · ${percent(i.shareRate)} shared</span></li>`)}</ul>`;

  const chart = html`<div class="card pt-chart">
    <div class="pt-cols" aria-hidden="true"><span>${shown.name}</span><span class="pt-scale">${ticks.map(t => html`<span style="${raw(`left:${pos(t)}%`)}">${tick(t)}</span>`)}</span><span class="r">${second.label}</span><span class="r">Examples</span></div>
    ${r === 'med' ? html`<p class="pt-legend" aria-hidden="true"><i></i>The line is 1×, the creator’s usual</p>` : ''}
    <ol class="pt-ranks">${ranked.map(row => html`<li><details class="pt-row">
      <summary aria-label="${cap(anatomy.label(row.value))}: ${m.f(stat(row).median)} ${m.word}, ${plural(row.n, 'save')}. ${second.f(row[second.key].median)} ${second.word}. Show the saves.">
        <span class="pt-lab"><b>${cap(anatomy.label(row.value))}</b><span class="n">${plural(row.n, 'save')}</span><span class="d">${def.values[row.value] || ''}</span></span>
        <span class="pt-plot" aria-hidden="true">${m.ref ? html`<i class="ref" style="${raw(`left:${pos(m.ref)}%`)}"></i>` : ''}<i class="bar" style="${raw(`width:${pos(stat(row).median)}%`)}"></i><span class="val" style="${raw(`left:${pos(stat(row).median)}%`)}">${m.f(stat(row).median)}</span></span>
        <span class="pt-second" aria-hidden="true">${second.f(row[second.key].median)}<small> ${second.word}</small></span>
        <span class="pt-ex" aria-hidden="true">${thumbs(row)}<span class="more">${row.n > 3 ? `+${row.n - 3}` : ''}</span></span>
      </summary>${saves(row)}</details></li>`)}</ol>
    ${ranked.length ? '' : html`<p class="pt-none">No group has ${MIN_SAVES} saves with numbers yet. They are all below, one line each.</p>`}
  </div>`;

  const fewList = few.length ? html`<section class="pt-few" aria-labelledby="h-few">
    <h3 id="h-few">Too few saves to tell ${info('few', 'Why these have no bar', INFO.few)}</h3>
    <ul>${few.map(row => html`<li><details class="pt-row thin"><summary><span><b>${cap(anatomy.label(row.value))}</b> · ${plural(row.n, 'save')}</span>
      <span class="vals">${times(row.outlier.median)} usual · ${percent(row.shareRate.median)} shared · ${row.items.slice(0, 3).map(i => `#${i.id}${i.author ? ` ${i.author}` : ''}`).join(', ')}</span></summary>${saves(row)}</details></li>`)}</ul>
  </section>` : '';

  const table = html`<div class="card pt-table"><div class="table-wrap"><table class="tbl">
    <caption class="sr-only">${shown.name}: the saves grouped by ${shown.name.toLowerCase()}, with their medians and how many saves each number rests on</caption>
    <thead><tr><th scope="col">${shown.name}</th><th class="num" scope="col">Saves</th><th class="num" scope="col">vs. usual</th><th class="num" scope="col">Shared</th><th class="num" scope="col">Views</th><th class="num" scope="col">Likes</th><th scope="col">Examples</th></tr></thead>
    <tbody>${g.groups.map(row => html`<tr class="${thin(row) ? 'thin' : ''}"><th scope="row"><b>${cap(anatomy.label(row.value))}</b><span class="n">${thin(row) ? 'too few to tell' : def.values[row.value] || ''}</span></th>
      <td class="num" data-h="Saves">${row.n}</td>
      <td class="num" data-h="vs. usual">${times(row.outlier.median)}<span class="n">n=${row.outlier.n}</span></td>
      <td class="num" data-h="Shared">${percent(row.shareRate.median)}<span class="n">n=${row.shareRate.n}</span></td>
      <td class="num" data-h="Views">${count(row.views.median)}<span class="n">n=${row.views.n}</span></td>
      <td class="num" data-h="Likes">${count(row.likes.median)}<span class="n">n=${row.likes.n}</span></td>
      <td class="small" data-h="Examples">${row.items.slice(0, 3).map(i => html`<a href="/radar/${i.id}">#${i.id}${i.author ? ` ${i.author}` : ''}</a> `)}${row.n > 3 ? html`<span class="muted">+${row.n - 3}</span>` : ''}</td></tr>`)}</tbody></table></div></div>`;

  const empty = html`<div class="card pt-state" role="status"><h3>No saves match these filters</h3>
    <p>${on.length ? `${on.map(f => f.label).join(', ')}: 0 saves.` : 'Nothing is labelled yet.'}${leftText ? ` ${leftText}` : ''}</p>
    ${on.length ? html`<a class="button" href="${q(Object.fromEntries(on.map(f => [f.k, f.off])))}">Clear filters</a>` : ''}</div>`;

  return html`
    ${pageHead({ title: 'Patterns', pill: info('page', 'How to read this page', INFO.page), lead: 'Our saves, grouped by what they do.' })}
    ${tabs(RADAR_TABS, req.path)}
    ${flash(req)}
    <form method="get" action="/radar/patterns" class="pt-controls" data-auto>
      <input type="hidden" name="r" value="${r}">
      <label class="groupby">Group by <select name="d" aria-label="Group by">${anatomy.GROUPS.map(([name, keys]) => html`<optgroup label="${name}">${keys.map(k => html`<option value="${k}" ${k === d ? raw('selected') : ''}>${anatomy.shown(k).name}</option>`)}</optgroup>`)}</select></label>
      ${on.map(f => html`<a class="fchip" href="${q({ [f.k]: f.off })}" aria-label="Remove the filter: ${f.label}">${f.label}<span aria-hidden="true">×</span></a>`)}
      <span class="spacer"></span>
      <details class="menu pt-filters"><summary class="button">Filters${on.length ? html` <span class="muted tnum">${on.length}</span>` : ''}</summary>
        <div class="menu-pop">${FILTERS.map(([k, v, opts]) => html`<label>${{ p: 'Platform', s: 'Source', age: 'Age', conf: 'Labels' }[k]}<select name="${k}">${opts.map(([o, l]) => html`<option value="${o}" ${o === v ? raw('selected') : ''}>${l}</option>`)}</select></label>`)}
          <button>Apply</button></div></details>
    </form>
    ${outdated.length ? html`<section class="card"><form method="post" action="/radar/patterns/relabel" class="row between">
      <span>${outdated.length} analyzed save${outdated.length === 1 ? ' has' : 's have'} no labels from the current schema yet. Labelling reuses the frames already measured: one Claude call each, no new download.</span>
      <button class="primary">Label them</button></form></section>` : ''}
    ${older.length && anatomy.ADDED_V2.includes(d) ? html`<section class="card"><form method="post" action="/radar/patterns/relabel?scope=older" class="row between">
      <span>${older.length} save${older.length === 1 ? ' was' : 's were'} labeled before offer, proof and objection existed. Labelling them again adds the three (one Claude call each, from the frames already measured).</span>
      <button>Add them</button></form></section>` : ''}
    ${g.all.n ? html`<p class="pt-summary"><b>${g.all.n}</b> ${g.all.n === 1 ? 'save' : 'saves'} · usually <b>${times(g.all.outlier.median)}</b> the creator’s views · <b>${percent(g.all.shareRate.median)}</b> shared${leftText ? info('left', 'What is left out', leftText) : ''}</p>` : ''}
    <section class="pt-section" aria-labelledby="h-chart">
      <div class="pt-head"><div><h2 id="h-chart">${shown.name}</h2><p>${shown.question}</p></div>
        ${g.groups.length ? html`<nav class="seg" aria-label="Rank by">${[['med', 'vs. usual'], ['share', 'Shared'], ['views', 'Views'], ['table', 'Table']].map(([k, l]) => html`<a href="${q({ r: k })}" ${k === r ? raw('aria-current="true"') : ''}>${l}</a>`)}</nav>${r === 'med' ? info('usual', 'What vs. usual means', INFO.usual) : ''}` : ''}</div>
      ${g.groups.length ? (r === 'table' ? table : html`${chart}${fewList}`) : empty}
    </section>`;
}
