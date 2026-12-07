// The brand scan (lib/brand-scan.js has the why and the rules): the page in Core (piece 4 of 5) and its JSON.
//   GET  /core/scan            the page: how the brand seems to get customers, every channel with its evidence, the posts
//                              and ads found, what could not be seen with how to check it by hand, what changed since the
//                              scan before, and Scan again (?id=<n>: a past scan; ?platform=<p>: the library on one platform)
//   POST /core/scan/:id/mark   { kind: channel|item|founder, key, mark: yes|veto|'' , label? }: the team's word on one
//                              finding (26 Nov 2026); JSON in and out, or a form that comes back to the page
//   POST /core/scan/:id/update the plain words written again without what the team vetoed
//   POST /core/scan            { link, name?, handles? | accounts?, paid? }: a scan in the background. JSON in, JSON out
//                              ({ scan } or { error }); the page's form is sent back to the page.
//   GET  /core/scan.json       the latest scan with its summary, the past ones, and whether the paid part can run
//   GET  /core/scan/:id.json   one scan with its whole evidence bundle
// Starting one: an owner or an editor (or Vetto staff). The paid part (treg calls or Scrape Creators credits) is money: an owner
// or staff, and the brand's spend cap must allow it (lib/spend.js).
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { B } from '../lib/brand-context.js';
import { html, raw, page, tabs, BRAND_TABS, flash, chip, working, localTime, icon } from '../lib/html.js';
import { json } from '../lib/db.js';
import { brandSetting } from '../lib/onboarding.js';
import * as scans from '../lib/brand-scan.js';

export const brandScanRouter = Router();

const roleOf = req => req.membership?.role ?? null;
const canStart = req => ['owner', 'editor', 'staff'].includes(roleOf(req));
const canPay = req => ['owner', 'staff'].includes(roleOf(req));
const wantsJson = req => req.is('application/json') || /application\/json/.test(req.get('accept') || '');
const back = (res, kind, msg) => res.redirect(`/core/scan?${kind}=${encodeURIComponent(msg)}`);

brandScanRouter.post('/core/scan', requireUser, async (req, res) => {
  const asJson = wantsJson(req);
  const fail = (status, msg) => (asJson ? res.status(status).json({ error: msg }) : back(res, 'err', msg));
  if (!canStart(req)) return fail(403, 'Only the brand\'s owner or an editor starts a scan.');
  const b = req.body || {};
  const paid = b.paid === true || b.paid === 'on' || b.paid === '1';
  if (paid && !canPay(req)) return fail(403, 'Only the brand\'s owner turns on the paid part of a scan.');
  try {
    const scan = await scans.start(B(), { link: b.link, handles: b.handles || b.accounts || null, name: b.name, paid, userId: req.user.id });
    if (asJson) return res.json({ scan });
    res.redirect('/core/scan');
  } catch (e) {
    if (e.name === 'SpendCapError') return fail(402, e.message);
    fail(e.status || 500, e.status ? e.message : 'The scan could not start.');
  }
});

// Yes or veto on one finding: an owner or an editor, like starting a scan. A viewer sees the marks.
const scanPage = id => (Number(scans.latest(B())?.id) === Number(id) ? '/core/scan' : `/core/scan?id=${encodeURIComponent(id)}`);
brandScanRouter.post('/core/scan/:id/mark', requireUser, (req, res) => {
  const asJson = wantsJson(req);
  const to = `${scanPage(req.params.id)}${req.body?.at ? `#${String(req.body.at).replace(/[^\w-]/g, '')}` : ''}`;
  const fail = (status, msg) => (asJson ? res.status(status).json({ error: msg }) : res.redirect(`${scanPage(req.params.id)}${scanPage(req.params.id).includes('?') ? '&' : '?'}err=${encodeURIComponent(msg)}`));
  if (!canStart(req)) return fail(403, 'Only the brand\'s owner or an editor marks what the scan found.');
  try {
    const b = req.body || {};
    const m = scans.mark(req.params.id, B(), { kind: b.kind, key: b.key, mark: b.mark, label: b.label, userId: req.user.id });
    if (asJson) return res.json(m);
    res.redirect(to);
  } catch (e) { fail(e.status || 500, e.status ? e.message : 'The mark was not saved.'); }
});
brandScanRouter.post('/core/scan/:id/update', requireUser, (req, res) => {
  if (!canStart(req)) return back(res, 'err', 'Only the brand\'s owner or an editor updates what we found.');
  try { scans.rewrite(req.params.id, B()); res.redirect(scanPage(req.params.id)); }
  catch (e) { back(res, 'err', e.status ? e.message : 'What we found could not be updated.'); }
});

brandScanRouter.get('/core/scan.json', requireUser, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ latest: scans.latest(B()), past: scans.list(B()), stages: scans.STAGES, paidReady: scans.paidReady(), maxCredits: scans.maxCredits() });
});

brandScanRouter.get('/core/scan/:id.json', requireUser, (req, res) => {
  const s = scans.scan(req.params.id, B(), { bundle: true });
  if (!s) return res.status(404).json({ error: 'No such scan.' });
  res.set('Cache-Control', 'no-store');
  res.json({ scan: s });
});

// ---------------------------------------------------------------- the page
const CSS_FILE = path.join(import.meta.dirname, '..', 'public', 'scan.css');
const cssVersion = () => { try { return Math.round(fs.statSync(CSS_FILE).mtimeMs).toString(36); } catch { return '0'; } };
const css = () => raw(`<link rel="stylesheet" href="/static/scan.css?v=${cssVersion()}">`);
const num = n => (Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-US') : '');
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const dots = n => `${'●'.repeat(n)}${'○'.repeat(3 - n)}`;
const statusChip = s => chip({ active: 'ok', likely: 'tint', dormant: 'warn' }[s] || '', scans.STATUS_LABELS[s] || s);
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const ext = (href, label) => html`<a href="${href}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
const evLinks = ids => (ids || []).map(id => html`<a class="ev" href="#${id}">${id}</a>`);
const JS_FILE = path.join(import.meta.dirname, '..', 'public', 'scan.js');
const jsVersion = () => { try { return Math.round(fs.statSync(JS_FILE).mtimeMs).toString(36); } catch { return '0'; } };
const script = () => raw(`<script src="/static/scan.js?v=${jsVersion()}" defer></script>`);
// The yes and the veto of one finding (26 Nov 2026). Pressed again, a mark is taken back. Each saves at once
// (public/scan.js); without JavaScript the form comes back to the same place. A viewer sees the team's word only.
const MARK_WORDS = { yes: 'Relevant', veto: 'Vetoed' };
function markForm(req, s, kind, key, label, at) {
  const cur = s.marks?.[kind]?.[kind === 'founder' ? String(key).toLowerCase().replace(/\s+/g, ' ').trim() : key] || '';
  if (!canStart(req)) return cur ? chip(cur === 'yes' ? 'ok' : '', MARK_WORDS[cur]) : '';
  const b = (m, inner, cls, name) => html`<button type="submit" class="small ${cls}" name="mark" value="${cur === m ? '' : m}" data-mark="${m}" aria-pressed="${cur === m ? 'true' : 'false'}" aria-label="${name}: ${cut(label, 60)}" title="${name}">${inner}</button>`;
  return html`<form class="scan-mark" method="post" action="/core/scan/${s.id}/mark">
    <input type="hidden" name="kind" value="${kind}"><input type="hidden" name="key" value="${key}"><input type="hidden" name="label" value="${cut(label, 200)}"><input type="hidden" name="at" value="${at}">
    ${b('yes', icon('check'), 'icon', 'Relevant')}${b('veto', 'Veto', '', 'Veto, not about the brand')}</form>`;
}
const marked = (s, kind, key) => s.marks?.[kind]?.[key] || '';
// Marks not yet in the words: Update writes them again (public/scan.js shows it as soon as a mark changes).
function updateBar(req, s) {
  if (!canStart(req)) return '';
  const n = s.marksChanged;
  const v = s.vetoed || {};
  const out = (v.channels?.length || 0) + (v.founders?.length || 0) + (v.content || 0);
  return html`<form class="card scan-update" method="post" action="/core/scan/${s.id}/update" data-scan-update ${n ? '' : raw('hidden')}>
    <p><b data-n>${plural(n, 'mark')}</b> since what we found was written. ${out ? `${plural(out, 'finding')} vetoed so far. ` : ''}Update puts it together again without what you vetoed.</p>
    <button type="submit" class="small">Update</button></form>`;
}

// The accounts as links again, for the Scan again form.
const ACCOUNT_URL = { tiktok: h => `tiktok.com/@${h}`, instagram: h => `instagram.com/${h}`, youtube: h => `youtube.com/${h}`, x: h => `x.com/${h}`,
  linkedin: h => `linkedin.com/company/${h}`, facebook: h => `facebook.com/${h}`, threads: h => `threads.net/@${h}` };
const accountLinks = handles => Object.entries(handles || {}).map(([p, h]) => (ACCOUNT_URL[p] ? ACCOUNT_URL[p](h) : '')).filter(Boolean).join('\n');

function startForm(req, s) {
  if (!canStart(req)) return '';
  const paidOk = canPay(req) && scans.paidReady();
  const site = s?.input || brandSetting(B(), 'link') || '';
  const have = json(brandSetting(B(), 'answers'), {})?.have || {};
  return html`<form class="card scan-form" method="post" action="/core/scan">
    <h2>${s ? 'Scan again' : 'Scan the brand'}</h2>
    <p class="muted small">Vetto reads what is public: the website, its pixels, search, apps, the accounts${paidOk ? ', and with the paid part, the ad libraries and the accounts\' numbers' : ''}. A scan takes a minute.</p>
    <label class="field"><span>Website <em class="muted">or only the accounts below</em></span><input name="link" value="${site.replace(/^https?:\/\//, '')}" placeholder="brand.com" autocomplete="off" spellcheck="false"></label>
    <label class="field"><span>Searched as <em class="muted">the name the brand goes by</em></span><input name="name" value="${s ? s.name : req.brand?.name || ''}" placeholder="${s?.summary?.brand || 'The name on the website'}" maxlength="60" autocomplete="off" spellcheck="false">
      <small class="muted">The ad libraries, founders and Reddit are searched by this name. Empty: the name on the website.</small></label>
    <label class="field"><span>Accounts <em class="muted">optional, links or @names</em></span><textarea name="accounts" rows="2" placeholder="tiktok.com/@yourbrand, instagram.com/yourbrand">${s ? accountLinks(s.handles) : have.accounts || ''}</textarea></label>
    ${paidOk ? html`<label class="check"><input type="checkbox" name="paid"> <span>Also the ad libraries and the accounts' numbers · ${scans.paidNote()}</span></label>` : ''}
    <div class="row-acts"><button type="submit" class="button">${s ? 'Scan again' : 'Scan'}</button></div>
  </form>`;
}

function channelsCard(req, s, f, off) {
  const plain = new Map(f.lines.map(l => [l.key, l]));
  const rows = [...s.summary.channels].sort((a, b) => {
    const rank = x => (x.vetoed ? 9 : { active: 0, likely: 1, dormant: 2, none: 3, unknown: 4 }[x.status] ?? 5);
    return rank(a) - rank(b) || b.strength - a.strength;
  });
  return html`<section class="card scan-card"><h2>Channels</h2>
    <p class="muted small">How much each channel looks like a way they get customers, from what was seen. The numbers link to the evidence below.</p>
    <ul class="scan-rows">${rows.map(c => {
      const l = plain.get(c.channel), o = off[c.channel], m = marked(s, 'channel', c.channel);
      const name = scans.CHANNEL_LABELS[c.channel] || c.channel;
      return html`<li class="scan-row is-${c.status} ${m === 'veto' ? 'is-vetoed' : m === 'yes' ? 'is-kept' : ''}" id="ch-${c.channel}" data-finding>
        <span class="scan-row-h"><b>${scans.CHANNEL_LABELS[c.channel] || c.channel}</b>${statusChip(c.status)}<span class="strength" title="${c.strength} of 3">${dots(c.strength)}</span></span>
        <span class="scan-row-text">${l?.seen ? l.text : c.seen}${l?.seen ? html`<small class="muted">${c.seen}</small>` : ''}
          ${o ? html`<small class="said">You said: ${[...(o.why || []), o.text].filter(Boolean).join(' · ')}</small>` : ''}</span>
        <span class="scan-row-ev">${evLinks(c.evidence)}${markForm(req, s, 'channel', c.channel, name, `ch-${c.channel}`)}</span></li>`;
    })}</ul></section>`;
}

function libraryCard(req, s) {
  const platform = scans.CONTENT_LABELS[req.query.platform] ? req.query.platform : '';
  const every = s.bundle.content || [];
  const out = s.vetoedContent || [];
  const showOut = req.query.vetoed === '1' && out.length;
  if (!every.length && !out.length) return html`<section class="card scan-card"><h2>Posts and ads</h2><p class="muted">None found${s.paid ? '' : ': the ads and the accounts\' posts come with the paid part of a scan'}.</p></section>`;
  const counts = {};
  for (const c of every) counts[c.platform] = (counts[c.platform] || 0) + 1;
  const items = scans.content(s.bundle, platform).slice(0, 24);
  const q = req.query.id ? `id=${encodeURIComponent(req.query.id)}&` : '';
  const shown = [...items.map(c => [c, false]), ...(showOut ? out.filter(c => !platform || c.platform === platform).map(c => [c, true]) : [])];
  return html`<section class="card scan-card" id="library"><h2>Posts and ads <span class="muted">${num(every.length)}</span></h2>
    <nav class="chips" aria-label="Platform"><a class="pill ${platform ? '' : 'tint'}" href="/core/scan?${q}#library">All</a>${Object.entries(counts).map(([p, n]) =>
      html`<a class="pill ${p === platform ? 'tint' : ''}" href="/core/scan?${q}platform=${p}#library">${scans.CONTENT_LABELS[p] || p} · ${num(n)}</a>`)}</nav>
    <ul class="scan-lib">${shown.map(([c, isOut], i) => {
      const m = c.metrics || {};
      const at = `it-${i}`;
      const facts = [m.runningDays ? `ran ${plural(m.runningDays, 'day')}` : '', m.views ? `${num(m.views)} views` : '', m.likes ? `${num(m.likes)} likes` : '',
        m.variants ? plural(m.variants, 'variant') : '', m.score ? `${num(m.score)} points` : '', c.date ? localTime(c.date) : ''].filter(Boolean).join(' · ');
      return html`<li class="scan-item ${isOut || marked(s, 'item', c.url) === 'veto' ? 'is-vetoed' : marked(s, 'item', c.url) === 'yes' ? 'is-kept' : ''}" id="${at}" data-finding>
        ${c.thumb ? html`<span class="scan-thumb"><img src="${c.thumb}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>` : ''}
        <span class="scan-item-h">${scans.CONTENT_LABELS[c.platform] || c.platform}${c.kind === 'ad' && c.status ? chip(c.status === 'active' ? 'ok' : '', c.status === 'active' ? 'Live' : 'Stopped') : ''}</span>
        <p>${cut(c.title || c.text || host(c.url), 160)}</p>
        ${facts ? html`<span class="meta">${facts}</span>` : ''}
        <span class="scan-item-f"><span class="meta">${ext(c.url, 'Open')}</span>${isOut && c.author && !marked(s, 'item', c.url) ? html`<span class="meta">by a vetoed person</span>` : markForm(req, s, 'item', c.url, `${scans.CONTENT_LABELS[c.platform] || c.platform}: ${c.title || c.text || host(c.url)}`, at)}</span></li>`;
    })}</ul>
    ${out.length ? html`<p class="muted small">${plural(out.length, 'post or ad', 'posts and ads')} vetoed: not counted, not in the words after Update. <a href="/core/scan?${q}${platform ? `platform=${platform}&` : ''}${showOut ? '' : 'vetoed=1'}#library">${showOut ? 'Hide them' : 'Show them'}</a></p>` : ''}
    ${items.length < scans.content(s.bundle, platform).length ? html`<p class="muted small">The ${items.length} that ran longest or were seen most. Every one is in the evidence.</p>` : ''}
  </section>`;
}

// The people the scan names as founders, each with its yes and veto. A vetoed person's posts leave the library too.
function foundersCard(req, s) {
  const people = [...(s.bundle.identity?.founders || []), ...(s.vetoedFounders || [])];
  if (!people.length) return '';
  const conf = { high: 'sure', medium: 'fairly sure', low: 'unsure' };
  return html`<section class="card scan-card" id="people"><h2>People found <span class="muted">${num(people.length)}</span></h2>
    <p class="muted small">Named as founders or leaders. A common name can bring strangers: veto them, and their posts go too.</p>
    <ul class="scan-rows">${people.map((p, i) => {
      const key = String(p.name).toLowerCase().replace(/\s+/g, ' ').trim();
      const m = marked(s, 'founder', key);
      const facts = [p.x?.handle ? `X @${p.x.handle}${p.x.followers ? ` · ${num(p.x.followers)} followers` : ''}` : '', p.linkedinFollowers ? `LinkedIn ${num(p.linkedinFollowers)} followers` : ''].filter(Boolean).join(' · ');
      return html`<li class="scan-row ${m === 'veto' ? 'is-vetoed' : m === 'yes' ? 'is-kept' : ''}" id="pp-${i}" data-finding>
        <span class="scan-row-h"><b>${p.name}</b>${p.role ? html`<span class="muted">${p.role}</span>` : ''}</span>
        <span class="scan-row-text">${facts || 'No account found'}<small class="muted">The scan is ${conf[p.confidence] || 'unsure'}${p.linkedin ? html` · ${ext(p.linkedin, 'LinkedIn')}` : ''}${p.x?.url ? html` · ${ext(p.x.url, 'X')}` : ''}</small></span>
        <span class="scan-row-ev">${markForm(req, s, 'founder', p.name, p.name, `pp-${i}`)}</span></li>`;
    })}</ul></section>`;
}

function unseenCard(s, f) {
  const u = s.bundle.unknowns || [];
  if (!u.length) return '';
  return html`<section class="card scan-card"><h2>Could not see <span class="muted">${num(u.length)}</span></h2>
    <p class="muted small">${f.unseenText || 'Not checked from outside. That is not the same as "they don\'t do it".'} Each one can be checked by hand.</p>
    <ul class="scan-rows">${u.map(x => html`<li class="scan-row"><span class="scan-row-h"><b>${scans.CHANNEL_LABELS[x.channel] || x.channel}</b></span>
      <span class="scan-row-text">${scans.plain(x.reason)}</span><span class="scan-row-ev">${x.manualCheck ? ext(x.manualCheck, 'Check') : ''}</span></li>`)}</ul></section>`;
}

function changedCard(prev, diff) {
  if (!prev) return html`<section class="card scan-card"><h2>What changed</h2><p class="muted">This is the first scan. The next one shows what changed: numbers, channels, the homepage, new and stopped ads.</p></section>`;
  if (!diff) return '';
  const moved = diff.metrics.filter(m => m.delta);
  const fresh = diff.content.filter(c => c.added.length || c.removed);
  const nothing = !moved.length && !diff.channels.length && !diff.positioning && !fresh.length;
  return html`<section class="card scan-card"><h2>What changed <span class="muted">since ${localTime(prev.createdAt)}</span></h2>
    ${nothing ? html`<p class="muted">Nothing that can be measured.</p>` : ''}
    ${moved.length ? html`<ul class="scan-rows">${moved.map(m => html`<li class="scan-row"><span class="scan-row-h"><b>${m.name}</b></span>
      <span class="scan-row-text">${num(m.before) || '–'} → ${num(m.after) || '–'}</span><span class="scan-row-ev delta ${m.delta > 0 ? 'up' : 'down'}">${m.delta > 0 ? '+' : ''}${num(m.delta)}</span></li>`)}</ul>` : ''}
    ${diff.channels.length ? html`<h3>Channels</h3><ul class="scan-rows">${diff.channels.map(c => html`<li class="scan-row"><span class="scan-row-h"><b>${c.channel}</b></span>
      <span class="scan-row-text">${c.before} → ${c.after}</span><span></span></li>`)}</ul>` : ''}
    ${diff.positioning ? html`<h3>The homepage's headline</h3><p><span class="muted">Before:</span> ${diff.positioning.before || '–'}<br><span class="muted">Now:</span> ${diff.positioning.after || '–'}</p>` : ''}
    ${fresh.length ? html`<h3>Posts and ads</h3><ul class="scan-rows">${fresh.map(c => html`<li class="scan-row"><span class="scan-row-h"><b>${scans.CONTENT_LABELS[c.platform] || c.platform}</b></span>
      <span class="scan-row-text">${plural(c.added.length, 'new one')}${c.removed ? ` · ${num(c.removed)} no longer seen` : ''}</span><span></span></li>`)}</ul>
      <p class="muted small">"No longer seen" means not in the newer sample, not always stopped.</p>` : ''}
  </section>`;
}

function evidenceCard(s) {
  const ev = s.bundle.evidence || [];
  return html`<details class="card scan-card" id="evidence"><summary>Evidence <span class="muted">${num(ev.length)} items, each where it was seen</span></summary>
    <ol class="scan-ev">${ev.map(e => html`<li id="${e.id}"><b>${e.id}</b> <span>${e.title}</span>
      <span class="meta">${e.kind === 'derivation' ? 'Counted from what was seen' : 'Seen'}${e.url ? html` · ${ext(e.url, host(e.url) || 'Source')}` : ''}</span></li>`)}</ol></details>`;
}

function pastCard(s) {
  const past = scans.list(B()).filter(p => p.id !== s.id);
  if (!past.length) return '';
  return html`<details class="card scan-card"><summary>Past scans <span class="muted">${num(past.length)}</span></summary>
    <ul class="scan-rows">${past.map(p => html`<li class="scan-row"><span class="scan-row-h"><a href="/core/scan?id=${p.id}">${localTime(p.created_at)}</a></span>
      <span class="scan-row-text">${host(p.input) || p.input || 'Accounts only'}${p.paid ? ' · with the paid part' : ''}</span><span class="scan-row-ev">${scans.STATUS_LABELS[p.status] || p.status}</span></li>`)}</ul></details>`;
}

brandScanRouter.get('/core/scan', requireUser, async (req, res) => {
  const s = req.query.id ? scans.scan(req.query.id, B(), { bundle: true }) : scans.latest(B(), { bundle: true });
  if (req.query.id && !s) return res.status(404).send(page(req, 'Not found', html`<p>No such scan.</p>`));
  const head = html`${css()}${script()}${tabs(BRAND_TABS, req.path)}
  <header class="page-head"><div class="page-head-row"><h1>What we found</h1></div>
    <p class="lead">What the brand's website and accounts show from outside: the channels it seems to grow on, its posts and ads, and what could not be seen. Public data only.</p></header>
  ${flash(req)}`;
  if (!s) {
    return res.send(page(req, 'What we found', html`${head}
      <div class="empty"><p><b>No scan yet.</b></p><p class="small">${canStart(req) ? 'Give the website below. It is free and takes a minute.' : 'An owner or an editor starts one.'}</p></div>
      ${startForm(req, null)}`));
  }
  const running = s.status === 'running' || s.writtenStatus === 'writing';
  if (running) {
    const st = s.stages || {};
    return res.send(page(req, 'What we found', html`${head}
      ${working({ label: s.status === 'running' ? `Scanning ${host(s.input)}` : 'Putting it in plain words', since: s.createdAt })}
      <ul class="card scan-rows scan-stages">${scans.STAGES.map(([k, l]) => html`<li class="scan-row"><span class="scan-row-h"><b>${l}</b></span>
        <span class="scan-row-text muted">${st[k] ? { start: 'Looking…', done: 'Done', error: 'Could not read' }[st[k].state] || st[k].state : 'Waiting'}</span><span></span></li>`)}</ul>
      <script>setTimeout(() => location.reload(), 2500)</script>`));
  }
  if (s.status !== 'done' || !s.summary) {
    return res.send(page(req, 'What we found', html`${head}
      <div class="empty"><p><b>The scan of ${host(s.input)} did not finish.</b></p><p class="small">${s.status === 'stopped' ? 'The app restarted while it ran.' : 'Some sites keep robots out.'} Try again below.</p></div>
      ${startForm(req, s)}${pastCard(s)}`));
  }
  const f = scans.found(s);
  const kept = json(brandSetting(B(), 'found'), null);
  const off = kept && Number(kept.scan) === Number(s.id) ? kept.off || {} : {};
  const prev = scans.previous(s);
  const diff = prev ? await scans.compare(prev, s).catch(() => null) : null;
  const sum = s.summary;
  const body = html`${head}
  <section class="scan-top">
    ${sum.logo ? html`<img class="scan-logo" src="${sum.logo}" alt="" referrerpolicy="no-referrer">` : ''}
    <div><h2>${sum.brand}</h2><p class="muted small">${host(s.input)} · ${localTime(s.createdAt)} · ${scans.paidLine(s)}${req.query.id ? html` · <a href="/core/scan">the latest</a>` : ''}</p></div>
  </section>
  ${f.verdict ? html`<p class="scan-verdict">${f.verdict}</p>` : ''}
  <div class="stats">
    <div class="stat"><b>${num(sum.active.length)}</b><span>channels active</span></div>
    <div class="stat"><b>${num(sum.counts.content)}</b><span>posts and ads found</span></div>
    <div class="stat"><b>${num(sum.counts.evidence)}</b><span>pieces of evidence</span></div>
    <div class="stat"><b>${num(sum.counts.unknowns)}</b><span>things not seen</span></div>
  </div>
  ${updateBar(req, s)}
  ${channelsCard(req, s, f, off)}
  ${foundersCard(req, s)}
  ${libraryCard(req, s)}
  ${changedCard(prev, diff)}
  ${unseenCard(s, f)}
  ${evidenceCard(s)}
  ${startForm(req, s)}
  ${pastCard(s)}`;
  res.send(page(req, 'What we found', body));
});
