// The one brand page (UX/UI proposal v10, Dec 2026): /brand/page is a dashboard of what Vetto knows about the brand, and
// each part is its own subpage (/brand/page/precedents, /pieces, /identity …) with a breadcrumb and no side list.
// The page is for the web app and for the Vetto MCP: each item says where it came from (via chat (MCP), on the page,
// by a scan). A precedent is a choice with options and a default for the brand; a batch can choose another option.
// Precedents, not rules: any can be broken for one batch. No money, no posting, no launching here. Data: lib/brandpage.js.
import { Router } from 'express';
import { html, raw, page, flash, tabs, BRAND_TABS } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as bp from '../lib/brandpage.js';

export const brandPage = Router();
const BASE = '/brand/page';
const NAMES = Object.fromEntries(bp.SECTIONS);
const canWrite = req => req.membership?.role !== 'viewer';
const who = req => ({ by: req.user?.name || '', how: 'page' });
const back = (res, to, msg, bad = false) => res.redirect(`${BASE}${to ? `/${to}` : ''}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

// ---------------------------------------------------------------- small parts
const via = how => html`<span class="bp-via ${how === 'chat' ? 'chat' : ''}">${bp.VIA[how] || how}</span>`;
const pill = (text, kind = '', dot = false) => html`<span class="bp-pill ${kind}">${dot ? html`<i></i>` : ''}${text}</span>`;
const none = text => html`<p class="bp-quiet">${text}</p>`;
const art = kind => raw(bp.artSvg(kind));
const thumb = k => html`<div class="bp-th">${art(k)}</div>`;
const when = at => bp.day(at);
const ld = (label, value) => html`<div class="bp-ld"><span>${label}</span><b>${value}</b></div>`;
const go = (id, label, text) => html`<a class="button quiet" href="${BASE}/${id}" aria-label="${label}">${text || 'Open'}</a>`;
const sourceLine = it => html`<span class="bp-src">${it.by ? html`<b>${it.by}</b> ` : ''}${via(it.how)}${it.at ? ` · ${when(it.at)}` : ''}</span>`;
function post(action, fields, label, cls = 'button') {
  return html`<form class="bp-form" method="post" action="${BASE}${action}">${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="${cls}">${label}</button></form>`;
}
// An option switch: a precedent's default, or a batch's pick. One form per option, so it works without a script.
function optSwitch(action, fields, opts, current, label) {
  return html`<div class="bp-three" role="group" aria-label="${label}">${opts.map(o => html`<form method="post" action="${BASE}${action}">${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<input type="hidden" name="o" value="${o}"><button aria-pressed="${o === current}">${o}</button></form>`)}</div>`;
}
// Adjust on any saved item: keep it, remove it, or "don't do this" (which becomes a precedent, default Avoid).
function adjust(S, key, label, can) {
  const fb = S.fb.get(key)?.act;
  if (fb === 'removed') return html`<div class="bp-fbo">${pill('Removed. Vetto stops using it', '', true)}${can ? post('/feedback', { key, act: 'undo', label }, 'Undo', 'button quiet') : ''}</div>`;
  if (fb === 'never') return html`<div class="bp-fbo">${pill('Now a precedent: don’t do this', 'tint', true)}<a class="button quiet" href="${BASE}/precedents">See it in Precedents</a>${can ? post('/feedback', { key, act: 'undo', label }, 'Undo', 'button quiet') : ''}</div>`;
  if (fb === 'kept') return html`<div class="bp-fbo">${pill('Kept by you', 'ok', true)}${can ? post('/feedback', { key, act: 'undo', label }, 'Undo', 'button quiet') : ''}</div>`;
  if (!can) return '';
  return html`<details class="bp-adjust"><summary>Adjust</summary><div class="bp-fbo" role="group" aria-label="Adjust: ${label}"><span class="bp-quiet">${label}</span>
    ${post('/feedback', { key, act: 'kept', label }, 'Keep')}${post('/feedback', { key, act: 'removed', label }, 'Remove')}${post('/feedback', { key, act: 'never', label }, 'Don’t do this')}</div></details>`;
}

// ---------------------------------------------------------------- the dashboard
function dashboard(S, can) {
  const nk = bp.count(S, 'knowledge'), needs = bp.needs(S);
  const sp = S.ps, ai = sp.filter(p => p.rec?.kind === 'ai').length, ad = sp.filter(p => p.rec?.kind === 'adapted').length, re = sp.filter(p => p.rec?.kind === 'real').length;
  const nd = S.bs.filter(b => bp.differs(S, b).length).length;
  const refs = S.refs, picked = refs.filter(r => r.st === 'picked');
  const stat = (id, label, n, caption) => html`<a class="bp-stat" href="${BASE}/${id}" aria-label="${label}: ${n}. Open"><small>${label}</small><b>${n}</b><em>${caption}</em></a>`;
  const card = (id, title, n, body, span = '') => html`<section class="bp-card ${span}" aria-labelledby="bp-${id}"><div class="bp-card-h"><h2 id="bp-${id}">${title} <span>${n}</span></h2>${go(id, `Open ${title}`)}</div>${body}</section>`;
  const thumbs = (arr, cap) => html`<div class="bp-thumbs">${arr.slice(0, 4).map(x => html`<figure>${x.thumb ? html`<div class="bp-th"><img src="${x.thumb}" alt="" loading="lazy"></div>` : thumb(x.k)}<figcaption>${cap(x)}</figcaption></figure>`)}</div>`;
  const I = S.id, colours = I.get('colours')?.list || [];
  const pieceThumbs = sp.length ? thumbs(sp.map(p => ({ k: p.rec?.src?.k || p.rec?.k || 'street', thumb: p.rec?.src?.url || '', kind: p.rec?.kind })), x => (bp.KINDS[x.kind] || ['Not recorded'])[0]) : none('No pieces yet. Each one keeps a record of how it was made.');
  const identity = (I.get('logo') || I.get('monogram') || colours.length || I.get('fonts')) ? html`
    <div class="bp-sw">${colours.map(([n, c]) => html`<i style="background:${c}" title="${n}"></i>`)}</div>
    ${I.get('fonts') ? ld('Fonts', I.get('fonts').display.split(',')[0]) : ''}${ld('Logo', I.get('logo') ? 'added' : 'none')}${ld('Monogram', I.get('monogram') ? 'added' : 'none')}`
    : none('No logo, colours or fonts yet. Vetto works in each platform’s own style and never draws a logo.');
  const precBody = S.precs.length ? S.precs.slice(0, 5).map(p => ld(p.t, pill(p.def))) : none('No precedents yet. Add one, like the logo: No logo, Monogram or Big logo.');
  const batBody = S.bs.length ? S.bs.slice(0, 5).map(b => ld(b.n, html`${pill(b.lv, 'lvl')} ${pill(b.state, b.state === 'Posted' ? 'ok' : '', b.state === 'Posted')}${bp.differs(S, b).length ? html` ${pill(`${bp.differs(S, b).length} differ`, 'tint', true)}` : ''}`)) : none('No batches yet. A batch asks which precedents it follows when it is made.');
  const refBody = refs.length ? thumbs(picked, x => x.src) : none('No pictures yet. The ones you pick in the chat or in Lens appear here, each with its source.');
  const scanBody = S.scan.length ? thumbs(S.scan, x => x.src) : none('No scan images yet. A scan keeps the pictures it takes, each with its source.');
  const ideaBody = S.ideas.length ? S.ideas.slice(0, 4).map(i => ld(i.t, html`${i.lv ? html`${pill(i.lv, 'lvl')} ` : ''}${pill(i.st, i.st === 'Made' ? 'ok' : i.st === 'In a batch' ? 'tint' : '')}`)) : none('No ideas yet. Ask in the chat for a plan, or add your own.');
  const chgBody = S.log.length ? S.log.slice(0, 5).map(c => html`<div class="bp-ld"><span>${c.t}</span><span class="bp-r"><span class="bp-src">${when(c.at)}</span>${via(c.how)}</span></div>`) : none('Changes from the chat and from the page appear here.');
  const chat = S.log.filter(l => l.how === 'chat').length;
  const read = !nk && !S.precs.length ? 'Vetto knows nothing about this brand yet. Start with one of the three ways above.' : `${chat} of the last ${S.log.length} changes came from the chat.`;
  return html`${!nk && !S.precs.length && !S.bs.length ? startCard(S) : ''}
  <div class="bp-bento">
    <section class="bp-card bp-hero ${needs.length ? 'bp-s8' : 'bp-s12'}" aria-labelledby="bp-hero"><div class="bp-card-h"><h2 id="bp-hero">What Vetto knows</h2>${go('knowledge', 'Open What Vetto knows')}</div>
      <div class="bp-hero-b"><div><span class="bp-big">${nk}</span><p class="bp-hero-l">things Vetto knows about ${S.name}</p><p class="bp-quiet">${read}</p></div>
        <div>${S.chapters.map(c => ld(c.name, bp.liveCards(c).length))}</div></div></section>
    ${needs.length ? html`<section class="bp-need bp-s4" aria-labelledby="bp-need"><h2 id="bp-need">Needs you · ${needs.length}</h2>${needs.map(([t, to, a]) => html`<div class="bp-nr"><span>${t}</span><a class="button" href="${BASE}/${to}">${a}</a></div>`)}</section>` : ''}
    ${stat('precedents', 'Precedents', S.precs.length, S.precs.length ? `${nd} batches differ${bp.HAS_WRITER.learnedPrecedents ? ` · ${S.precs.filter(p => p.soft).length} learned from picks` : ''}` : 'None set yet')}
    ${stat('batches', 'Batches', S.bs.length, S.bs.length ? `${S.bs.filter(b => b.state === 'Posted').length} posted · ${S.bs.filter(b => !b.made).length} planned` : 'None yet')}
    ${stat('pieces', 'Pieces made', sp.length, sp.length ? `${ai} AI-generated · ${ad} adapted · ${re} real photo` : 'None yet')}
    ${stat('references', 'Pictures picked', picked.length, refs.length ? `${bp.HAS_WRITER.suggestedPictures ? `${refs.filter(r => r.st === 'suggested').length} suggested · ` : ''}${refs.filter(r => r.st === 'no').length} said no` : 'None yet')}
    ${card('precedents', 'Precedents', S.precs.length, precBody, 'bp-s6')}
    ${card('references', 'Pictures', bp.count(S, 'references'), refBody, 'bp-s6')}
    ${card('identity', 'Identity', bp.count(S, 'identity'), identity, 'bp-s6')}
    ${card('scan', 'Images from the scan', bp.count(S, 'scan'), scanBody, 'bp-s6')}
    ${card('pieces', 'Pieces', sp.length, pieceThumbs, 'bp-s6')}
    ${card('batches', 'Batches', S.bs.length, batBody, 'bp-s6')}
    ${card('ideas', 'Ideas', S.ideas.length, ideaBody, 'bp-s6')}
    ${card('changes', 'Changes', S.log.length, chgBody, 'bp-s6')}
  </div>`;
}
const startCard = S => html`<section class="bp-start" aria-labelledby="bp-start"><div><h2 id="bp-start">Start with one of these</h2><p class="bp-quiet">Nothing here needs to be perfect. What you add in the chat appears on this page, marked “via chat (MCP)”; what you change here, the chat reads.</p></div>
  <div class="bp-ways">
    <div class="bp-way"><b>Tell Vetto in the chat</b><p>Say what the brand sells, who it is for, and one choice it usually makes, like no logo in pictures. Vetto writes it here.</p><span class="bp-copy">“Open the brand file for ${S.name.toLowerCase()}”</span></div>
    <div class="bp-way"><b>Give it a website or an Instagram</b><p>Vetto reads it and fills What Vetto knows and Identity, with the source on each card. A paid scan shows its price first.</p><a class="button" href="/core/scan">Paste a link</a></div>
    <div class="bp-way"><b>Answer ten short questions</b><p>What you sell, where, in which language, how you want to look. About three minutes.</p><a class="button" href="/onboarding">Start the questions</a></div>
  </div></section>`;

// ---------------------------------------------------------------- the subpages
const head = (id, sub, extra = '') => html`<header class="bp-sec-h"><div><h2 id="bp-h">${NAMES[id]}</h2><p class="bp-sub">${sub}</p></div>${extra}</header>`;
const empty = (text, why = '') => html`<div class="bp-empty"><p>${text}</p>${why ? html`<span class="bp-src">${why}</span>` : ''}</div>`;

function precedents(S, can) {
  const rows = S.precs.map(p => html`<div class="bp-prow"><div><div class="bp-t">${p.t}</div>
    <div class="bp-m">${pill(p.strength || 'Open', p.strength === 'Strong precedent' ? 'ok' : p.strength === 'Experiment' ? 'tint' : '', p.strength === 'Strong precedent')}${sourceLine(p)}<span class="bp-src">Different from the default in ${bp.usedIn(S, p)} of ${S.bs.length} batches</span>${p.soft ? pill('Learned from picks. Keep it, or not', 'tint', true) : ''}</div>
    ${p.why ? html`<p class="bp-src">${p.why}</p>` : ''}</div>
    <div><div class="bp-lbl">Default for ${S.name}</div>${can ? optSwitch('/precedents/default', { ref: p.ref }, p.opts, p.def, p.t) : pill(p.def)}</div></div>`);
  const form = can ? html`<details class="bp-addline"${S.precs.length ? '' : raw(' open')}><summary class="button">Add a precedent</summary><form method="post" action="${BASE}/precedents" class="bp-stack">
    <label class="bp-field"><span class="bp-lbl">What is the choice?</span><input name="t" placeholder="The logo in a picture" autocomplete="off" required></label>
    <label class="bp-field"><span class="bp-lbl">Its options, separated by commas. The first is the default.</span><input name="opts" placeholder="No logo, Monogram, Big logo" autocomplete="off" required></label>
    <div class="bp-r"><button class="button primary">Save the precedent</button><span class="bp-src">Saved here, read by the chat on its next move.</span></div></form></details>` : '';
  const tried = S.tried.length ? html`<h3 class="bp-subh">What we tried</h3><div class="bp-card flush"><div class="bp-rows">${S.tried.map(r => html`<div class="bp-row">${pill(r.status === 'did not work' ? 'Didn’t work' : 'Strong precedent', r.status === 'did not work' ? 'bad' : 'ok', true)}<div><div class="bp-t">${r.section}</div><div class="bp-m"><span class="bp-src">${r.rule.slice(0, 140)}</span></div></div><a class="button quiet" href="/brand">Edit</a></div>`)}</div></div>` : '';
  return html`${head('precedents', 'The choices this brand makes, each with a default for the whole brand. A batch can follow the default or choose another option, because it depends on the brief. Precedents, not rules: any can be broken for a batch, and Vetto says so when one is.')}
    ${S.precs.length ? html`<div class="bp-card flush"><div class="bp-rows">${rows}</div></div>` : empty('No precedents yet. A precedent is a choice this brand makes, with a default (for example, the logo: No logo, Monogram or Big logo). Each batch can follow the default or choose another. Nothing is a rule: any precedent can be broken for one batch, and breaking one is an experiment.')}
    <div class="bp-gap">${form}</div>${tried}`;
}

function batches(S, can) {
  const cards = S.bs.map(b => {
    const d = bp.differs(S, b), same = S.precs.length - d.length;
    const editor = !b.made && can && S.precs.length ? html`<details class="bp-bed"><summary class="button">Choose precedents</summary><div class="bp-bed-b"><p class="bp-src">Choose for this batch. Anything you leave follows the brand’s default.</p>
      ${S.precs.map(p => html`<div class="bp-brow"><div><div class="bp-t sm">${p.t}</div><div class="bp-src">Default: ${p.def}</div></div>${optSwitch('/batches/pick', { batch: b.id, prec: p.ref }, p.opts, bp.valueOf(b, p), p.t)}</div>`)}
      <div class="bp-r">${post('/batches/reset', { batch: b.id }, 'Use all defaults', 'button quiet')}</div></div></details>` : '';
    return html`<div class="bp-bcard"><div class="bp-bh"><div><div class="bp-t">${b.n}</div><div class="bp-m">${pill(b.lv, 'lvl')}${pill(b.state, b.state === 'Posted' ? 'ok' : b.state === 'Planned' ? '' : 'tint', b.state === 'Posted')}<span class="bp-src">${b.pieces} pieces</span></div></div>
      ${b.made ? html`<span class="bp-src">Kept as it was made</span>` : editor}</div>
      <div class="bp-used"><span class="bp-lbl">${b.made ? 'Used when it was made' : 'Will use when made'}</span><div class="bp-chips">${d.map(p => pill(`${p.t}: ${bp.valueOf(b, p)}`, 'tint', true))}${pill(same ? (d.length ? `Follows ${same} default${same > 1 ? 's' : ''}` : `Follows all ${same} defaults`) : 'No defaults')}</div></div></div>`;
  });
  return html`${head('batches', 'Which precedents each batch uses. What you choose here is what the batch follows, in the chat and in Studio → Batches. After a batch is made, this shows what it used, so a result can be read against it.')}
    ${S.bs.length ? html`<div class="bp-card flush"><div class="bp-rows">${cards}</div></div>` : empty('No batches yet. When a batch is made, in the chat or in Studio → Batches, it asks which precedents it follows, with the brand’s defaults already chosen, and keeps what it used.')}`;
}

function pieces(S, can) {
  const filter = S.q.kind || 'all';
  const list = S.ps.filter(p => filter === 'all' || (p.rec?.kind || 'none') === filter);
  const filt = [['all', 'All'], ['ai', 'AI-generated'], ['adapted', 'Adapted from your photo'], ['real', 'Your photo, not changed'], ['none', 'Not recorded']].map(([k, n]) =>
    html`<a class="bp-chipbtn" aria-pressed="${filter === k}" href="${BASE}/pieces?kind=${k}">${n} <span>${k === 'all' ? S.ps.length : S.ps.filter(p => (p.rec?.kind || 'none') === k).length}</span></a>`);
  const card = p => {
    const r = p.rec, b = S.bs.find(x => x.id === p.batch), [aw, ac] = r ? bp.KINDS[r.kind] || ['Not recorded', ''] : ['Not recorded', ''];
    // the precedents it followed are the ones written when it was recorded; a piece with none falls back to its batch's choices now
    const precs = r?.applied?.length ? r.applied.map(a => { const d = a.v !== a.def; return pill(`${a.t}: ${a.v}${d ? '' : ' (default)'}`, d ? 'tint' : '', d); })
      : b ? S.precs.map(q => { const v = bp.valueOf(b, q), d = v !== q.def; return pill(`${q.t}: ${v}${d ? '' : ' (default)'}`, d ? 'tint' : '', d); }) : [];
    const refK = id => S.refs.find(x => x.ref === String(id));
    const refList = (r?.refs || []).map(id => refK(id) ? html`<div class="bp-mini">${thumb(refK(id).k)}</div>` : html`<span class="bp-src">${id}</span>`);
    const srcPic = r?.src?.url ? html`<div class="bp-mini"><div class="bp-th"><img src="${r.src.url}" alt="" loading="lazy"></div></div>` : r?.src?.k ? html`<div class="bp-mini">${thumb(r.src.k)}</div>` : '';
    const detail = r ? html`<dl>
      <dt>Authenticity</dt><dd>${pill(aw, ac, true)} ${r.shows}</dd><dt>Route</dt><dd>${r.route}</dd>
      <dt>Source photo</dt><dd>${r.src ? html`${srcPic}<span class="bp-src">${r.src.label}</span>` : 'None. Nothing real was used as a base.'}</dd>
      <dt>Inspirations</dt><dd>${(r.refs || []).length ? html`<div class="bp-chips">${refList}</div>` : 'None'}</dd>
      <dt>Precedents applied</dt><dd><div class="bp-chips">${precs}</div></dd><dt>The brief</dt><dd>${r.brief || 'Not written'}</dd>
      <dt>Made with</dt><dd>${[r.model, r.cost].filter(Boolean).join(' · ') || 'Not recorded'} · <b>${r.by}</b> ${via(r.how)} · ${when(r.at)}</dd></dl>
      <div class="bp-lbl">Wrong source or a wrong choice? Adjust it:</div>${adjust(S, `pc${p.id}`, p.t, can)}`
      : html`<p class="bp-src">Not recorded. This piece was made before records, or outside Vetto. Vetto does not guess how it was made.</p>`;
    return html`<div class="bp-pcard"><div class="bp-ph">${r?.src?.url ? html`<div class="bp-th"><img src="${r.src.url}" alt="" loading="lazy"></div>` : thumb(r?.src?.k || r?.k || 'street')}<div><div class="bp-t">${p.t}</div><div class="bp-m">${pill(aw, ac, Boolean(r))}<span class="bp-src">${b?.n || ''}</span></div></div></div>
      <details class="bp-how"><summary class="button">How it was made</summary><div class="bp-how-b">${detail}</div></details></div>`;
  };
  return html`${head('pieces', 'Every piece Vetto made, in the chat or here, with a plain record: generated or from a real photo, the pictures it took inspiration from, the precedents it followed and the brief. So you can judge how real it is and where it came from.')}
    ${S.ps.length ? html`<div class="bp-chips" role="group" aria-label="Filter">${filt}</div><div class="bp-card flush">${list.map(card)}${list.length ? '' : html`<div class="bp-pcard"><p class="bp-quiet">Nothing here.</p></div>`}</div>` : empty('No pieces yet. Each piece Vetto makes keeps a record: whether what it shows is generated or from a real photo, which pictures it took inspiration from, which precedents it followed, and the brief.')}`;
}

function knowledge(S, can) {
  const cur = S.chapters.find(c => c.id === S.q.chapter) || S.chapters[0];
  const chips = S.chapters.map(c => html`<a class="bp-chipbtn" aria-pressed="${c.id === cur.id}" href="${BASE}/knowledge?chapter=${c.id}">${c.name} <span>${bp.liveCards(c).length}</span></a>`);
  const cards = cur.cards.length ? html`<div class="bp-facts">${cur.cards.map(k => html`<article class="bp-fact ${S.fb.get(`kn${k.ref}`)?.act === 'removed' ? 'gone' : ''}"><h3>${k.t}</h3>${k.p ? html`<p>${k.p}</p>` : ''}${(k.items || []).length ? html`<ul class="bp-src">${k.items.map(x => html`<li>${x}</li>`)}</ul>` : ''}
    <div class="bp-f"><span class="bp-src">${k.by ? html`<b>${k.by}</b> ` : ''}${via(k.how)} · ${k.src || when(k.at)}</span></div>${adjust(S, `kn${k.ref}`, k.t, can)}</article>`)}</div>`
    : empty(`Nothing in ${cur.name.toLowerCase()} yet.`, cur.why);
  return html`${head('knowledge', 'Short cards in six chapters, with research inside. Each says who wrote it and where it came from. Correct a card and the chat reads the correction; it is never asked twice.')}
    <div class="bp-chips" role="group" aria-label="Chapters">${chips}</div>${cards}
    ${cur.id === 'research' ? html`<p class="bp-src bp-gap">A new scan shows its price first and waits for a yes. <a class="button quiet" href="/core/scan">Open the scan</a></p>` : ''}`;
}

function identity(S, can) {
  const I = S.id, def = S.precs.find(p => p.ref === 'logo'), colours = I.get('colours')?.list || [], fonts = I.get('fonts'), look = I.get('look')?.text;
  const file = (name, f) => html`<div class="bp-logobox">${f ? f.name : `No ${name} added`}</div>`;
  const prop = f => (f?.proposed ? html`<p class="bp-src">${pill('Proposed in the chat', 'tint', true)} It is not in the Brand book yet: it goes there when the person says yes in the chat.</p>` : '');
  return html`${head('identity', 'The Brand book, in this page: logo, monogram, colours, fonts, look. Whatever the chat learns about them shows here, marked as such. All optional.')}
  <div class="bp-idgrid">
    <section class="bp-dc"><h3>Logo and monogram</h3><div class="bp-two">${file('logo', I.get('logo'))}${file('monogram', I.get('monogram'))}</div>
      ${def ? html`<p class="bp-src">The brand’s default in a picture is <b>${def.def}</b>. Each batch can choose another (see Batches). Vetto never draws a logo; it uses the file.</p>` : html`<p class="bp-src">The logo and monogram go into a piece only when a precedent or a person asks for them.</p>`}
      <div class="bp-r"><a class="button" href="/brand/book">${I.get('logo') ? 'Replace the logo' : 'Add a logo'}</a></div></section>
    <section class="bp-dc"><h3>Colours</h3>${colours.length ? html`<div class="bp-swatches">${colours.map(([n, c]) => html`<div class="bp-swb ${S.fb.get(`col${n}`)?.act === 'removed' ? 'gone' : ''}"><i style="background:${c}"></i><span>${n}</span></div>`)}</div>
      ${colours.map(([n]) => adjust(S, `col${n}`, `The colour ${n}`, can))}<p class="bp-src">Last change ${via(I.get('colours').how)}</p>${prop(I.get('colours'))}` : html`<p class="bp-src">No colours yet. Vetto works in each platform’s own style and does not design one for you.</p>`}</section>
    <section class="bp-dc"><h3>Fonts</h3>${fonts ? html`<p><b>Display:</b> ${fonts.display}</p><p><b>Reading:</b> ${fonts.reading}</p><p class="bp-src">Last change ${via(fonts.how)}</p>${prop(fonts)}${adjust(S, 'font', 'The fonts', can)}` : html`<p class="bp-src">No fonts yet.</p>`}</section>
    <section class="bp-dc"><h3>The look</h3>${look ? html`<p>${look}</p><p class="bp-src">The pictures you picked decide this. Change the look by changing them.</p>${adjust(S, 'look', 'The look', can)}` : html`<p class="bp-src">Appears once you pick a few pictures. One line, in plain words.</p>`}
      <p class="bp-src">${I.get('chars')?.text || 'AI characters are on their own tab.'} <a href="/characters">Characters</a></p></section>
  </div>`;
}

function scan(S, can) {
  const cards = S.scan.map(i => html`<figure class="bp-si ${S.fb.get(`sc${i.ref}`)?.act === 'removed' ? 'gone' : ''}">${i.thumb ? html`<div class="bp-th"><img src="${i.thumb}" alt="" loading="lazy"></div>` : thumb(i.k)}<div class="bp-b">${pill(i.what)}<span class="bp-src">${i.src}</span> ${via(i.how)}${i.url ? html` <a href="${i.url}" rel="noopener">Open</a>` : ''}</div>${adjust(S, `sc${i.ref}`, `${i.what} from ${i.src}`, can)}</figure>`);
  return html`${head('scan', 'The brand’s own pictures that Vetto took from its scan, with where each came from. Remove one and Vetto stops using it; “Don’t do this” makes a precedent.')}
    ${S.scan.length ? html`<div class="bp-scanimgs">${cards}</div>` : empty('No scan images yet. When Vetto scans the website, Instagram and Google, it keeps the pictures it takes here, each with its source. Vetto uses them as the brand’s real photos.', 'A scan shows its price first and waits for a yes.')}`;
}

function references(S, can) {
  const filter = S.q.state || 'all';
  const list = S.refs.filter(r => (filter === 'all' ? r.st !== 'no' : r.st === filter));
  const filt = [['all', 'All'], ['picked', 'Picked'], ...(bp.HAS_WRITER.suggestedPictures ? [['suggested', 'Suggested']] : []), ['no', 'Said no']].map(([k, n]) => html`<a class="bp-chipbtn" aria-pressed="${filter === k}" href="${BASE}/references?state=${k}">${n} <span>${k === 'all' ? S.refs.filter(r => r.st !== 'no').length : S.refs.filter(r => r.st === k).length}</span></a>`);
  const cards = list.map(r => html`<figure class="bp-ref ${r.st === 'no' ? 'no' : ''}">${r.thumb ? html`<div class="bp-th wide"><img src="${r.thumb}" alt="" loading="lazy"></div>` : art(r.k)}<div class="bp-b"><div class="bp-chips">${pill(r.src)}${r.st === 'picked' ? pill('Picked', 'ok', true) : r.st === 'no' ? pill('Said no', 'bad', true) : pill('Suggested', 'tint', true)}${r.flag ? pill(r.flag, 'warn', true) : ''}</div>
    <p>${r.why}</p>${r.reason ? html`<p class="bp-src">Why no: ${r.reason}</p>` : ''}<p class="bp-src">${via(r.how)}</p></div>
    ${can && !r.real ? html`<div class="bp-acts">${r.st === 'suggested' ? html`${post('/references', { ref: r.ref, to: 'picked' }, 'Keep')}${post('/references', { ref: r.ref, to: 'no' }, 'No', 'button quiet')}` : r.st === 'picked' ? post('/references', { ref: r.ref, to: 'no' }, 'Remove', 'button quiet') : post('/references', { ref: r.ref, to: bp.HAS_WRITER.suggestedPictures ? 'suggested' : 'picked' }, 'Undo')}</div>` : ''}</figure>`);
  return html`${head('references', 'Every picture Vetto looks at, with where it came from and why. The ones you pick set the look. The chat shows the same pictures.')}
    ${S.refs.length ? html`<div class="bp-chips" role="group" aria-label="Filter">${filt}</div>${list.length ? html`<div class="bp-refs">${cards}</div>` : empty('Nothing here.')}` : empty('No pictures yet. The pictures you pick, in the chat or in Lens, appear here with where they came from and why. A picture you say no to is never shown again.', 'Each picture keeps its source and the reason you chose it.')}`;
}

function ideas(S) {
  return html`${head('ideas', 'Posts and ads to try, by level of the funnel. When one goes into a batch it moves to Studio → Batches and keeps a link here.')}
    ${S.ideas.length ? html`<div class="bp-card flush"><div class="bp-rows">${S.ideas.map(i => html`<div class="bp-row">${i.lv ? pill(i.lv, 'lvl') : html`<span></span>`}<div><div class="bp-t">${i.t}</div><div class="bp-m">${pill(i.st, i.st === 'Made' ? 'ok' : i.st === 'In a batch' ? 'tint' : '', i.st === 'Made')}</div></div><a class="button quiet" href="/batches">Open in Studio</a></div>`)}</div></div>`
      : empty('No ideas yet. Ask in the chat for a plan, or add your own. Ideas wait here until they go into a batch.')}`;
}

function changes(S) {
  return html`${head('changes', 'Everything written here, by anyone, in the chat or on the page.')}
    ${S.log.length ? html`<div class="bp-card flush bp-log">${S.log.map(c => html`<div class="bp-e"><span class="bp-when">${when(c.at)}</span><span>${c.t}</span>${via(c.how)}</div>`)}</div>` : empty('Changes appear here, from the chat and from the page, with who made them.')}`;
}
const SUB = { precedents, batches, pieces, knowledge, identity, scan, references, ideas, changes };

// ---------------------------------------------------------------- routes
function model(req) {
  const S = bp.load();
  S.fb = new Map(bp.items('fb').map(f => [f.ref, f]));
  S.q = req.query;
  S.precs = S.precs.filter(p => S.fb.get(`pr${p.ref}`)?.act !== 'gone');
  return S;
}
const shell = (req, title, body) => page(req, title, html`<link rel="stylesheet" href="/static/brandpage.css?v=${bp.version()}">${tabs(BRAND_TABS, '/brand/page')}${flash(req)}${body}`);

brandPage.get(BASE, requireUser, (req, res) => {
  const S = model(req), can = canWrite(req);
  res.send(shell(req, S.name, html`<header class="bp-head"><div><h1>${S.name}</h1>${S.lede ? html`<p class="bp-lede">${S.lede}</p>` : ''}</div>${can ? html`<a class="button primary" href="${BASE}/precedents">Add a precedent</a>` : ''}</header>
    <div class="bp-wrap">${dashboard(S, can)}</div>`));
});

brandPage.get(`${BASE}/:section`, requireUser, (req, res, next) => {
  const id = req.params.section;
  if (!bp.SECTION_IDS.includes(id)) return next();
  const S = model(req), can = canWrite(req);
  res.send(shell(req, NAMES[id], html`<div class="bp-wrap solo" aria-labelledby="bp-h">${SUB[id](S, can)}</div>`));
});

// writes: owner and editor; a viewer reads. Each one is logged as "on the page", so the chat can read it back.
const guard = (req, res, next) => (canWrite(req) ? next() : res.status(403).send('Viewers read this page; an owner or editor changes it.'));
const text = v => String(v ?? '').trim().slice(0, 300);

const tryBack = (res, to, fn, okMsg) => { try { return back(res, to, typeof okMsg === 'function' ? okMsg(fn()) : (fn(), okMsg)); } catch (e) { if (e.status) return back(res, to, e.message, true); throw e; } };
brandPage.post(`${BASE}/precedents`, requireUser, guard, (req, res) => {
  tryBack(res, 'precedents', () => bp.addPrecedent({ t: text(req.body.t), opts: text(req.body.opts) }, who(req)), 'Saved. The chat reads it on its next move.');
});
brandPage.post(`${BASE}/precedents/default`, requireUser, guard, (req, res) => {
  tryBack(res, 'precedents', () => bp.setDefault(req.body.ref, req.body.o, who(req)), p => `Default for ${p.t}: ${p.def}.`);
});
brandPage.post(`${BASE}/batches/pick`, requireUser, guard, (req, res) => {
  const p = bp.item('precedent', req.body.prec);
  tryBack(res, 'batches', () => bp.pickFor(req.body.batch, req.body.prec, req.body.o, who(req)), r => `${p.t}: ${r.value}.`);
});
brandPage.post(`${BASE}/batches/reset`, requireUser, guard, (req, res) => {
  bp.resetBatch(req.body.batch);
  back(res, 'batches', 'This batch follows all the defaults.');
});
brandPage.post(`${BASE}/feedback`, requireUser, guard, (req, res) => {
  const key = text(req.body.key), act = text(req.body.act), label = text(req.body.label) || 'an item';
  if (!key || !['kept', 'removed', 'never', 'undo'].includes(act)) return back(res, '', 'Nothing changed.', true);
  if (act === 'undo') { bp.drop('fb', key); bp.drop('precedent', `no-${key}`); }
  else {
    bp.put('fb', key, { act }, who(req));
    if (act === 'never' && !bp.item('precedent', `no-${key}`)) bp.put('precedent', `no-${key}`, { t: `Don’t: ${label}`, opts: ['Avoid', 'Allowed'], def: 'Avoid', strength: 'Open', why: 'You said not to, on the page. A batch can still allow it.' }, who(req));
  }
  bp.logChange(`${req.user.name} ${act === 'undo' ? 'undid a change on' : act === 'never' ? 'said don’t do this on' : act === 'removed' ? 'removed' : 'kept'} ${label}`, who(req));
  res.redirect(req.get('referer') ? new URL(req.get('referer')).pathname + new URL(req.get('referer')).search : BASE);
});
brandPage.post(`${BASE}/references`, requireUser, guard, (req, res) => {
  const r = bp.item('ref', req.body.ref), to = text(req.body.to);
  if (!r || !['picked', 'no', 'suggested'].includes(to)) return back(res, 'references', 'Nothing changed.', true);
  bp.merge('ref', r.ref, { st: to, reason: to === 'no' ? r.reason || 'Not for this brand' : '' }, who(req));
  bp.logChange(`${req.user.name} ${to === 'no' ? 'said no to' : 'kept'} a picture`, who(req));
  back(res, 'references', to === 'no' ? 'Said no. It is not shown again.' : 'Saved.');
});
