// Content units (lib/ads.js): one page per Radar save with the whole chain on it, from the original to the ads.
// - /units: the saves that have adaptations or productions, newest first, with counts; above them, the sprint concepts
//   with productions;
// - /units/:id: THE page of one idea (phase 6, M9, 9 Dec 2026): where it is and its next step, the original, the remixes
//   and plans, the adaptations, every piece and its variants with players and downloads, the ad suggestions, the results;
// - /units/c<id>: the same for a sprint concept (lib/concept-production.js conceptUnit): the concept, its pieces and
//   variants, without ad suggestions for now;
// - /units/:id?view=showcase: only the finished pieces, best first, with their hook and anchor, and the ads: for the team;
// - /units/:id/ad-plan: the TikTok Ads requests for the first split test (lib/tiktok-ads.js), and with the TikTok Ads
//   token, the buttons that create them paused, turn them on and pause them (lib/ad-launch.js).
// Files are served by the production routes (/productions/:id/file/:n) and the Radar's frames (/radar/:id/media/:file).
import { Router } from 'express';
import { html, raw, page, pageHead, flash, localTime, statusLabel } from '../lib/html.js';
import { requireUser, requireApprover, requireOwnLogin } from '../lib/auth.js';
import { json, all } from '../lib/db.js';
import { modes } from '../lib/config.js';
import * as ads from '../lib/ads.js';
import * as conceptProduction from '../lib/concept-production.js';
import * as winning from '../lib/winning.js';
import * as tiktokAds from '../lib/tiktok-ads.js';
import * as adLaunch from '../lib/ad-launch.js';
import { AD_FORMATS, AD_COUNT } from '../lib/claude.js';
import { badge, anchorText, rewriteNote, moreButton, LEAD } from '../lib/swaptest.js';
import { statusPill } from './productions.js';
import { labelText, ticked, skipped } from '../lib/ailabel.js';
import { sourceLabel } from '../lib/production.js';
import { slideViewer, slideCount } from './carousels.js';
import { cleanBox } from './clean.js';
import { staticsButton } from './statics.js';
import * as reframe from '../lib/reframe.js';
import { spawn } from '../lib/jobs.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { mascotOf } from '../lib/shots.js';
import { money as brandMoney } from '../lib/market.js';
import { pinnedBlock } from './library.js';
import * as posted from '../lib/posted.js';
import { videoAdForm, makeAdForm } from './ad-video.js';
import { accountPlans, accountLine } from './account-plans.js';
import { ideasRouter, ideaParts, ideasCss } from './ideas.js';
import { methodRouter, recipeLine } from './method.js';
import * as taste from '../lib/taste.js';
import { askWhy } from './taste.js';
import { levelLabel } from '../lib/board.js';
import { settingsOf } from '../lib/ideas.js';

export const units = Router();
// The account plans: what each account is for, and what its pieces start from (routes/account-plans.js).
units.use(accountPlans);
// Ideas (routes/ideas.js): /ideas and /ideas/:id send here or to Batches (M9); the remix posts; the parts of one idea.
units.use(ideasRouter);
// The content method (routes/method.js): a piece's recipe, its review grid and its run manifest, and the method's pages.
units.use(methodRouter);
// The unit pages' own styles (public/units.css), versioned per start like the main stylesheet.
const CSS_V = Date.now().toString(36);
const css = raw(`<link rel="stylesheet" href="/static/units.css?v=${CSS_V}">`);
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

const usd = x => (x === null || x === undefined ? '–' : `$${Number(x).toFixed(2)}`);
const platformName = i => (i.platform === 'instagram' ? 'Instagram' : i.platform === 'web' ? 'web video' : 'TikTok');
const CHANNEL = { META_AD: 'Meta ad', TIKTOK: 'TikTok', INSTAGRAM: 'Instagram' };
const QA = { pass: ['checks passed', 'ok'], warn: ['checks: warnings', 'warn'], fail: ['checks failed', 'bad'] };
const qaPill = q => (q ? html`<span class="pill ${QA[q][1]}">${QA[q][0]}</span>` : html`<span class="pill muted">not checked</span>`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const firstLine = t => String(t || '').split('\n')[0].trim();
const titleOf = u => (u.concept ? firstLine(u.concept.hook) || `Concept #${u.concept.id}` : u.analysis.format_name || u.item.author_name || `Radar save #${u.id}`);
const anchorLine = a => (a?.anchor ? anchorText(a) : '');
const kindText = (x, ctx) => (x.variant ? `Variant${x.axis ? ` · ${x.axis}` : ''}`
  : x.p.kind === 'generate' ? `Generated${x.p.mascot && mascotOf(ctx) ? ` · with ${mascotOf(ctx).name}` : ''}` : x.p.kind === 'upload' ? sourceLabel(x.p)
  : x.p.kind === 'carousel' ? `Carousel · ${x.outputs.filter(o => o.slide).length || (json(x.p.slides, []) || []).length} slides`
  : x.p.kind === 'static' ? `Static ad · ${plural(x.outputs.filter(o => o.kind === 'image').length, 'image')}` : String(x.p.kind));
const song = p => (p.song_kind === 'tiktok' ? `TikTok sound: ${p.song_title}` : p.song_kind === 'file' ? `Song file: ${p.song_title}` : 'No song yet');
const cost = p => (p.status === 'done' ? usd(p.cost_usd) : p.kind === 'generate' && p.estimate_usd !== null && p.estimate_usd !== undefined ? `about ${usd(p.estimate_usd)}` : '–');

// The player, or the image, of a finished piece; a quiet box with the status otherwise. "#t=0.1" shows the first frame
// before it plays, instead of a black box.
function media(x, { big = false } = {}) {
  // A carousel shows its first slide; a click opens every slide in a pop-up (routes/carousels.js slideViewer).
  if (x.p.kind === 'carousel' && x.image !== null) {
    return html`<button type="button" class="piece-cover" data-slides="slides-${x.id}" aria-label="Preview the ${slideCount(x.p)} slides">
      <img class="${big ? 'show-media' : 'piece-media'} slides" src="/productions/${x.id}/file/${x.image}" width="1080" height="1440" alt="${x.title}" loading="lazy">
      <span class="pill media">${slideCount(x.p)} slides · preview</span></button>${slideViewer(x.p)}`;
  }
  if (x.video !== null) return html`<video class="${big ? 'show-media' : 'piece-media'}" src="/productions/${x.id}/file/${x.video}#t=0.1" width="1080" height="1920" controls playsinline preload="metadata"></video>`;
  if (x.image !== null) return html`<img class="${big ? 'show-media' : 'piece-media'}" src="/productions/${x.id}/file/${x.image}" width="1080" height="1920" alt="${x.title}" loading="lazy">`;
  return html`<div class="piece-empty small muted">${x.p.status === 'done' ? 'No file' : x.p.stage || (x.p.script_status === 'pending' ? 'Claude is writing the shot list' : 'Not made yet')}</div>`;
}

// A carousel offers its preview, the zip and its videos, not one button per slide; a static, its zip (its page has each image).
const shown = x => x.outputs.map((o, k) => ({ ...o, k })).filter(o => (x.p.kind !== 'carousel' || o.kind === 'zip' || o.kind === 'video')
  && (x.p.kind !== 'static' || o.kind === 'zip'));
const downloads = x => html`<div class="row downloads">${x.p.kind === 'carousel' && x.image !== null ? html`<button type="button" class="button small" data-slides="slides-${x.id}">Preview slides</button>` : ''}${shown(x).map(({ k, ...o }) => html`<a class="button small" href="/productions/${x.id}/file/${k}?download=1">${o.kind === 'sheet' ? 'Contact sheet' : `Download ${String(o.label || o.kind).toLowerCase()}`}</a>`)}</div>`;

// A posted piece's last numbers from TikTok (lib/posted.js): its views and its share rate.
const tiktokLine = p => {
  const m = posted.latest(p.id);
  return html`${p.tiktok_share_url ? html`<a href="${p.tiktok_share_url}" target="_blank" rel="noopener noreferrer">posted</a>` : 'posted'} · ${posted.metricsText(m)}${m ? html`<span class="meta">${localTime(m.taken_at)}</span>` : ''}`;
};

function pieceCard(x, u, ctx) {
  return html`<article class="card piece ${x.variant ? 'variant' : ''}" id="piece-${x.id}">
    ${media(x)}
    <div class="row between"><a class="piece-title" href="/productions/${x.id}">#${x.id} ${x.title}</a>${statusPill(x.p)}</div>
    <p class="small muted">${kindText(x, ctx)}${x.variant && x.parent !== null ? html` of <a href="#piece-${x.parent}">#${x.parent}</a>` : ''}${x.adaptation ? ` · adaptation ${x.adaptation.n + 1}` : ''}</p>
    ${x.note ? html`<p class="small"><b>${x.axis || 'Note'}:</b> ${x.note}</p>` : ''}
    ${x.hook ? html`<p class="hook small-hook">${x.hook}</p>` : ''}
    <dl class="dl small">
      ${x.p.kind === 'carousel' && !x.qa ? '' : html`<dt>Checks</dt><dd>${qaPill(x.qa)}</dd>`}
      ${x.p.account_id ? html`<dt>Account</dt><dd>${accountLine(x.p)}</dd>` : ''}
      ${settingsOf(x.p) ? html`<dt>Looks</dt><dd>${settingsOf(x.p)}</dd>` : ''}
      <dt>Song</dt><dd>${song(x.p)}</dd>
      <dt>Cost</dt><dd>${cost(x.p)}</dd>
      <dt>AI label</dt><dd>${labelText(x.p, x.ai)}</dd>
      ${recipeLine(x.p)}
      ${x.anchor?.anchor ? html`<dt>Anchor</dt><dd>${anchorLine(x.anchor)}</dd>` : ''}
      ${x.p.tiktok_video_id ? html`<dt>On TikTok</dt><dd>${tiktokLine(x.p)}</dd>` : ''}
    </dl>
    ${x.outputs.length ? downloads(x) : ''}
    ${reframe.can(x.p) ? reframe.button(x.p, { back: `/units/${u.id}#piece-${x.id}` }) : ''}
    ${reframe.can(x.p) ? makeAdForm(x.p, `/units/${u.id}#piece-${x.id}`) : ''}
  </article>`;
}

// ---------------------------------------------------------------- the ads
const beforeLaunch = ctx => [
  'Create every ad paused. Read it back in Ads Manager, then switch it on.',
  'Turn off Meta\'s automatic creative enhancements (Advantage+ creative), so Meta does not change the words or the picture.',
  `EU ads (DSA): name ${ctx.core.name} as the beneficiary and the payer.`,
  'Turn on the AI label wherever a card says "AI label: yes".',
  'Put the voucher\'s conditions in the primary text or on the end card once the Offer section lists them.',
  'A Spark Ad boosts the organic post: post the piece on TikTok first, then use its post code.',
];
const AFTER_LAUNCH = [
  'Equal daily budgets inside one split test, one variable per ad, and no change before the decision date.',
  'A creative is tired when two of these hold for 3 days: CTR 20% under its first 7 days, frequency above 3, CPM up 30%, cost per result 30% over the target. First fix: a new hook on the same picture.',
  'Budget: +20% only after 7 days at or under 70% of break-even; cut 30-50% after 5 days above it; pause at 2× for 3 days. Every move waits for an approval.',
];

const exampleView = w => html`<li class="example">
  ${w.thumbnail_url ? html`<img src="${w.thumbnail_url}" alt="" width="54" height="96" loading="lazy" referrerpolicy="no-referrer">` : html`<span class="example-blank"></span>`}
  <div><b>${w.brand || 'Unknown brand'}</b> <span class="small muted">${CHANNEL[w.channel] || w.channel}${w.format ? ` · ${w.format.toLowerCase()}` : ''}</span>
    <span class="meta">${winning.proofText(w) || w.why_winner}</span>
    ${w.hook || w.title ? html`<span class="meta">"${String(w.hook || w.title).slice(0, 160)}${String(w.hook || w.title).length > 160 ? '…' : ''}"</span>` : ''}
    ${w.media_url ? html`<a class="small" href="${w.media_url}" target="_blank" rel="noopener noreferrer">Open the ad</a>` : ''}</div></li>`;

const copyText = a => `${a.primary_text}\n\nHeadline: ${a.headline}\nButton: ${a.cta_button}`;

// What was made from one ad (lib/ad-video.js and lib/statics.js): its video, with the 4:5 and 1:1, and its statics.
const madeFor = (u, setId, i) => u.pieces.filter(x => (x.p.ad_set_id === setId && x.p.ad_n === i)
  || (x.p.kind === 'static' && json(x.p.design, null)?.ad?.set === setId && json(x.p.design, null)?.ad?.n === i));
const madeView = (list, ctx) => (list.length ? html`<div class="ad-made"><p class="small"><b>Made from this ad</b></p>
  <div class="ad-made-grid">${list.map(x => html`<div class="ad-made-item" id="ad-piece-${x.id}">${media(x)}
    <p class="small"><a href="/productions/${x.id}">#${x.id} ${kindText(x, ctx)}</a> ${statusPill(x.p)}${x.p.kind === 'generate' && x.p.status === 'draft' && x.p.script_status === 'done' ? ` · about ${usd(x.p.estimate_usd)} to generate` : ''}</p>
    ${x.outputs.length ? downloads(x) : ''}</div>`)}</div></div>` : '');

function adCard(a, n, verdict, examples, u, setId, ctx) {
  const piece = a.creative.use === 'new' ? null : u.pieces.find(x => x.id === a.creative.use);
  const based = a.based_on.map(id => examples.get(id)).filter(Boolean);
  return html`<article class="card ad" id="ad-${n}">
    <div class="row between"><b>Ad ${n}</b><span class="tags"><span class="pill ${a.funnel === 'BOFU' ? 'warn' : ''}">${levelLabel(a.funnel)}</span><span class="pill">${a.objective}</span><span class="pill">${a.angle}</span></span></div>
    <p class="small muted">${a.objection ? `Objection: ${a.objection}` : a.pain ? `Pain: ${a.pain}` : 'Answers no named objection or pain'}</p>
    <p class="hook small-hook">${a.hook}</p>
    <label class="small">Copy: click to select it
      <textarea class="copy" readonly rows="5">${copyText(a)}</textarea></label>
    <dl class="dl small">
      <dt>Voucher</dt><dd>${a.voucher ? html`<span class="pill ok">${brandMoney(a.voucher, ctx.market)} sign-up voucher</span>` : 'none'}</dd>
      <dt>Creative</dt><dd>${piece ? html`<a href="#piece-${piece.id}">#${piece.id} ${piece.title}</a>${piece.finished ? '' : ' (not finished yet)'}${a.creative.spark ? html` <span class="pill ok">Spark Ad</span>` : ''}`
        : a.creative.use === 'new' ? html`new: ${a.creative.brief}` : html`#${a.creative.use} (no longer in this unit)`}</dd>
      <dt>Formats</dt><dd>${AD_FORMATS.filter(f => (a.creative.formats || []).includes(f.ratio)).map(f => html`<b>${f.ratio}</b> ${f.placements}<br>`)}
        ${a.creative.safe_zone ? html`<span class="muted">${a.creative.safe_zone}</span>` : ''}</dd>
      <dt>AI label</dt><dd>${a.disclosure.ai_label ? html`<span class="pill warn">yes</span> AI-generated footage` : 'no'}</dd>
      ${a.anchor ? html`<dt>Anchor</dt><dd>${anchorLine(a)}</dd>` : ''}
      <dt>${LEAD}</dt><dd>${verdict ? badge(verdict) : 'not checked'}${a.swap_rewrite ? html`<br>${rewriteNote(a.swap_rewrite)}` : ''}
        ${verdict || a.swap_rewrite ? moreButton(`/units/${u.id}/ads/${setId}/${n - 1}/more-brand`, a.swap_rewrite, verdict) : ''}</dd>
      <dt>Test</dt><dd>${a.test.variable} against ${a.test.against}, equal budgets · ${a.test.metric}<br><span class="muted">Kill: ${a.test.kill_rule}</span></dd>
    </dl>
    ${based.length ? html`<div class="based"><p class="small"><b>Based on</b>${a.why_based ? `: ${a.why_based}` : ''}</p><ul class="examples">${based.map(exampleView)}</ul></div>`
      : examples.size ? html`<p class="small muted">Based on no winning ad from the library.</p>` : ''}
    ${a.issues.length ? html`<details><summary class="warn-text">${plural(a.issues.length, 'check')} to read</summary><ul class="small plain">${a.issues.map(x => html`<li>${x}</li>`)}</ul></details>` : ''}
    ${madeView(madeFor(u, setId, n - 1), ctx)}
    ${videoAdForm(u.id, setId, n - 1, a, piece)}
    ${staticsButton(setId, n - 1)}
  </article>`;
}

function libraryLine(set = null) {
  if (set) {
    const n = (set.data.winning || []).length;
    return n ? `Written with the ${plural(n, 'winning ad')} from the library that fit this unit best${set.data.library?.collected_at ? ` (library collected ${localTime(set.data.library.collected_at)})` : ''}.`
      : 'Written without the winning-ads library: there was none yet.';
  }
  const st = winning.status();
  if (st.error) return st.error;
  return st.count ? `Winning-ads library: ${plural(st.count, 'example')} from ${st.source}${st.collected_at ? `, collected ${localTime(st.collected_at)}` : ''}. The ${Math.min(st.count, ads.WINNING_LIMIT)} that fit this unit best go to Claude with the ads.`
    : 'No winning-ads library yet: the ads build on the rulebook, this unit and the ADC notes only. Import one on the Ads library page.';
}

function adSet(set, u, ctx) {
  const list = set.data.ads || [];
  const swap = json(set.swap, []);
  const examples = new Map((set.data.winning || []).map(w => [w.id, w]));
  const plan = set.data.plan || { first: [], order: [] };
  const link = n => html`<a href="#ad-${n}">ad ${n}</a>`;
  const join = l => l.map((n, k) => html`${k ? (k === l.length - 1 ? ' and ' : ', ') : ''}${link(n)}`);
  return html`<div class="ad-plan">
      <h3>Test plan</h3>
      <p><b>Launch first, as one split test:</b> ${join(plan.first)}.${plan.why ? ` ${plan.why}` : ''}</p>
      ${plan.first.length ? html`<p class="small"><a class="button small" href="/units/${u.id}/ad-plan?set=${set.id}">Ad plan</a> ${adLaunch.enabled() ? 'The TikTok Ads campaign for this split test: created paused, turned on only after an admin approves.' : 'The TikTok Ads requests for this split test, all paused. Nothing is sent.'}</p>` : ''}
      ${plan.order.length ? html`<p><b>Then, in this order:</b> ${plan.order.map((n, k) => html`${k ? ' → ' : ''}${link(n)}`)}.</p>` : ''}
      <ul class="small plain">${AFTER_LAUNCH.map(x => html`<li>${x}</li>`)}</ul>
      <details><summary>Before launch</summary><ul class="small plain">${beforeLaunch(ctx).map(x => html`<li>${x}</li>`)}</ul></details>
    </div>
    <div class="ad-cards">${list.map((a, i) => adCard(a, i + 1, swap[i] || null, examples, u, set.id, ctx))}</div>
    <p class="small muted">${libraryLine(set)} Written ${localTime(set.finished_at)}${set.mode === 'demo' ? ' in demo mode' : ''}.</p>`;
}

// `primary`: false on an idea's page, where the Next card holds the one primary button.
function adsSection(u, set, req, { primary = true } = {}) {
  const ctx = brandCtx();
  const busy = ads.pending(u.id);
  const last = ads.lastRun(u.id);
  const older = ads.history(u.id).filter(h => h.id !== set?.id);
  return html`<section class="card" id="ads">
    <div class="card-head"><h2>Ad suggestions</h2>
      <form method="post" action="/units/${u.id}/ads" class="row">
        <label class="inline">Ads <select name="count">${[4, 6, 8, 10].filter(n => n >= AD_COUNT.min && n <= AD_COUNT.max).map(n => html`<option value="${n}" ${n === ads.DEFAULT_COUNT ? raw('selected') : ''}>${n}</option>`)}</select></label>
        <button${primary ? raw(' class="primary"') : ''} ${busy ? raw('disabled') : ''}>${set ? 'Suggest ads again' : 'Suggest ads'}</button></form></div>
    <p class="small muted">${modes.claude === 'demo' ? 'Claude is in demo mode: the ads are placeholders, at no cost.' : `One Claude call, about $0.05-0.15, plus a swap check that says how branded each hook is. Nothing is rewritten unless you click "Make it more ${ctx.core.name}" on an ad.`}
      Claude reads the rulebook first (its Offer and Audience sections win), the claims note, the Learnings, the ADC notes, the winning ads that fit, the original and every piece of this unit. Nothing is published: copy what you use into TikTok Ads or Meta.</p>
    <p class="small">${libraryLine()}</p>
    ${pinnedBlock(u)}
    ${busy ? html`<div class="flash-inline">Claude is writing ${plural(busy.count, 'ad suggestion')} (started ${localTime(busy.created_at)}). The page updates by itself.</div>` : ''}
    ${!busy && last?.status === 'error' ? html`<p class="bad-text">The last suggestion failed: ${last.error}</p>` : ''}
    ${set ? adSet(set, u, ctx) : busy ? '' : html`<p class="muted">No ad suggestions yet.</p>`}
    ${older.length ? html`<details><summary>Earlier suggestions (${older.length})</summary><ul class="small plain">${older.map(h => html`<li><a href="/units/${u.id}?set=${h.id}#ads">${localTime(h.finished_at)}</a> · ${plural(h.count, 'ad')}${h.mode === 'demo' ? ' · demo' : ''}</li>`)}</ul></details>` : ''}
    ${req.query.set && set ? html`<p class="small"><a href="/units/${u.id}#ads">Back to the latest suggestions</a></p>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- the original and the adaptations
function originalSection(u) {
  const i = u.item;
  const a = u.analysis;
  const pack = u.pack && !u.pack.failed ? u.pack : null;
  const sheet = pack?.sheets?.hook ? `/radar/${pack.from_item || i.id}/media/${pack.sheets.hook}` : null;
  return html`<section class="card" id="original">
    <div class="card-head"><h2>The original</h2><a class="button" href="${i.url}" target="_blank" rel="noopener noreferrer">${i.platform === 'web' ? 'Open the original' : `Open on ${platformName(i)}`}</a></div>
    <div class="${sheet ? 'pack' : ''}">
      ${sheet ? html`<div class="stack"><figure><img src="${sheet}" alt="Frames of the original" loading="lazy">
        <figcaption class="small muted">Frames of the original, measured when it was saved${pack.duration ? `: ${pack.duration} s, ${plural(pack.cuts ?? 0, 'cut')}` : ''}.</figcaption></figure>
        ${cleanBox(i, { back: 'unit' })}</div>` : cleanBox(i, { back: 'unit' })}
      <div>
        <dl class="dl">
          <dt>Creator</dt><dd>${i.author_name || '–'}</dd>
          <dt>${i.signal === 'library' ? 'Note' : 'Curator\'s note'}</dt><dd class="why">"${i.why || '–'}"</dd>
          ${i.library_id ? html`<dt>From</dt><dd>a winning ad in <a href="/library?all=1#ex-${i.library_id}">the Ads library</a></dd>` : ''}
          <dt>Format</dt><dd>${a.format_name ? html`<b>${a.format_name}</b>${a.fit_score ? ` · fit ${a.fit_score}/5` : ''}<br><span class="muted">${a.format_definition || ''}</span>` : i.mechanism || '–'}</dd>
          ${a.video_summary ? html`<dt>What happens</dt><dd>${a.video_summary}</dd>` : ''}
          ${a.hook?.on_screen_text || a.hook?.visual ? html`<dt>Hook</dt><dd>${[a.hook.on_screen_text && `On screen: "${a.hook.on_screen_text}"`, a.hook.visual && `Visual: ${a.hook.visual}`].filter(Boolean).join(' · ')}</dd>` : ''}
        </dl>
        ${a.structure?.length ? html`<h3>Timed structure</h3><ol class="beats">${a.structure.map(b => html`<li><span class="pill">${b.t}</span> <b>${b.block}</b> ${b.what}${b.job ? html`<span class="meta">${b.job}</span>` : ''}</li>`)}</ol>` : ''}
      </div>
    </div>
    ${!u.item.analysis ? html`<p class="muted">Not analyzed yet: <a href="/radar/${i.id}">open the Radar save</a>.</p>` : ''}
  </section>`;
}

function adaptationsSection(u) {
  const mascot = mascotOf(brandCtx());
  const made = n => u.pieces.filter(x => x.adaptation?.n === n);
  return html`<section class="card" id="adaptations">
    <div class="card-head"><h2>Adaptations</h2><a class="button" href="/radar/${u.id}#adaptations">Write a shot list or adapt footage</a></div>
    ${u.adaptations.length ? html`<div class="cards">${u.adaptations.map(a => html`<div class="card adaptation-card ${a.deep ? 'deep' : ''}">
      <div class="row between"><b>${a.n + 1}. ${a.title}</b>${a.deep ? html`<span class="pill ok">deep</span>` : ''}</div>
      ${a.funnel || a.use || a.route || (a.mascot && mascot) ? html`<div class="tags">${a.funnel ? html`<span class="pill">${levelLabel(ads.textOf(a.funnel))}</span>` : ''}${a.use ? html`<span class="pill">use: ${ads.textOf(a.use)}</span>` : ''}${a.route ? html`<span class="pill">route: ${ads.textOf(a.route)}</span>` : ''}${a.mascot && mascot ? html`<span class="pill">${mascot.name} fits</span>` : ''}</div>` : ''}
      <p class="hook small-hook">${a.hook}</p>
      ${a.beats ? html`<p class="small">${ads.textOf(a.beats)}</p>` : ''}
      ${ads.anchorOf(a)?.anchor ? html`<p class="small"><b>Anchor:</b> ${anchorLine(ads.anchorOf(a))}</p>` : ''}
      ${a.why ? html`<p class="small muted">${a.why}</p>` : ''}
      <p class="small">${made(a.n).length ? html`Made: ${made(a.n).map((x, k) => html`${k ? ', ' : ''}<a href="#piece-${x.id}">#${x.id}</a>`)}` : html`<span class="muted">Nothing made from it yet.</span>`}</p>
    </div>`)}</div>` : html`<p class="muted">No adaptations yet.</p>`}
  </section>`;
}

function piecesSection(u) {
  const ctx = brandCtx();
  const done = u.pieces.filter(x => x.finished).length;
  return html`<section class="card" id="pieces">
    <div class="card-head"><h2>Pieces</h2><span class="small muted">${done} of ${plural(u.pieces.length, 'piece')} finished</span></div>
    ${u.families.length ? u.families.map(f => html`<div class="family">
      ${f.variants.length ? html`<h3 class="family-head">#${f.root.id} ${f.root.title} <span class="small muted">and ${plural(f.variants.length, 'variant')}</span></h3>` : ''}
      <div class="unit-grid">${[f.root, ...f.variants].map(x => pieceCard(x, u, ctx))}</div></div>`)
    : u.concept ? html`<p class="muted">Nothing made yet. Make the video on <a href="/concepts/${u.concept.id}#video">the concept's page</a>.</p>`
    : html`<p class="muted">Nothing made yet. Write a shot list for an adaptation, or adapt your own footage, on <a href="/radar/${u.id}#adaptations">the Radar save</a>.</p>`}
  </section>`;
}

// A sprint concept's unit shows the concept where a Radar save's shows the original and its adaptations.
function conceptSection(u) {
  const c = u.concept;
  return html`<section class="card" id="concept">
    <div class="card-head"><h2>The concept</h2><a class="button" href="/concepts/${c.id}">Open the concept</a></div>
    <p class="hook small-hook">${c.hook}</p>
    <dl class="dl">
      <dt>Sprint</dt><dd>${u.sprint ? html`<a href="/sprints/${u.sprint.id}">Sprint ${u.sprint.number}</a>${u.sprint.core_message ? `: "${u.sprint.core_message}"` : ''}` : '–'}</dd>
      <dt>Status</dt><dd>${statusLabel(c.status)}</dd>
      <dt>Angle</dt><dd>${c.angle || '–'}</dd>
      <dt>Mechanism</dt><dd>${c.mechanism || '–'}</dd>
      <dt>Format</dt><dd>${c.format || '–'}</dd>
      ${anchorText(c) ? html`<dt>Anchor</dt><dd>${anchorText(c)}</dd>` : ''}
    </dl>
  </section>`;
}

// ---------------------------------------------------------------- pages
units.get('/units/:id', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const u = ads.unit(req.params.id);
  if (!u) return res.status(404).send('Not found');
  const asked = req.query.set ? ads.get(req.query.set) : null;
  const row = asked && asked.radar_item_id === u.id && asked.status === 'done' ? asked : ads.latest(u.id);
  const set = row ? { ...row, data: json(row.data, { ads: [] }) } : null;
  if (req.query.view === 'showcase') return res.send(showcasePage(req, u, set));
  const busy = Boolean(ads.pending(u.id)) || u.pieces.some(x => ['running', 'writing'].includes(x.p.status) || x.p.script_status === 'pending');
  const i = u.item;
  // The idea's own parts (routes/ideas.js ideaParts): none for an archived save, which still has its unit.
  const idea = ideaParts(req, u.id);
  res.send(page(req, `Unit · ${titleOf(u)}`, html`${css}${idea ? ideasCss() : ''}
    ${flash(req)}
    ${pageHead({ back: ['/batches', 'Batches'], title: titleOf(u),
      actions: html`<a class="button" href="/radar/${u.id}">Radar save</a><a class="button${idea ? '' : ' primary'}" href="/units/${u.id}?view=showcase">Showcase</a>`,
      lead: `A ${platformName(i)} ${i.author_name ? `by ${i.author_name}, ` : ''}saved ${localTime(i.created_at)}: ${plural(u.adaptations.length, 'adaptation')}, ${plural(u.pieces.length, 'piece')}, ${set ? plural(set.data.ads?.length || 0, 'ad suggestion') : 'no ads yet'}.` })}
    ${idea ? idea.head : ''}
    <nav class="seg sticky" aria-label="Sections"><a href="#original">Original</a>${idea ? html`<a href="#plans">Plans <span class="n">${idea.counts.plans}</span></a>` : ''}<a href="#adaptations">Adaptations <span class="n">${u.adaptations.length}</span></a>
      <a href="#pieces">Pieces <span class="count">${u.pieces.length}</span></a><a href="#ads">Ads <span class="count">${set?.data.ads?.length || 0}</span></a>${idea ? html`<a href="#results">Results <span class="n">${idea.counts.results}</span></a>` : ''}</nav>
    <div class="unit">
      ${originalSection(u)}
      ${idea ? idea.plans : ''}
      ${adaptationsSection(u)}
      ${piecesSection(u)}
      ${adsSection(u, set, req, { primary: !idea })}
      ${idea ? idea.results : ''}
    </div>${idea ? idea.sheet : ''}`, { refresh: busy ? 5 : idea?.refresh || 0 }));
});

// A sprint concept's unit: the concept, then its pieces and variants. Ad suggestions are keyed by Radar save, so none here yet.
units.get('/units/:id', requireUser, (req, res, next) => {
  const m = /^c(\d+)$/.exec(req.params.id);
  if (!m) return next();
  const u = conceptProduction.conceptUnit(m[1]);
  if (!u) return res.status(404).send('Not found');
  if (req.query.view === 'showcase') return res.send(showcasePage(req, u, null));
  const busy = u.pieces.some(x => ['running', 'writing'].includes(x.p.status) || x.p.script_status === 'pending');
  const c = u.concept;
  res.send(page(req, `Unit · ${titleOf(u)}`, html`${css}
    ${flash(req)}
    ${pageHead({ back: ['/batches', 'Batches'], title: titleOf(u),
      actions: html`<a class="button" href="/concepts/${c.id}">Concept</a><a class="button primary" href="/units/${u.id}?view=showcase">Showcase</a>`,
      lead: `A sprint ${u.sprint?.number ?? '?'} concept (${statusLabel(c.status)}): ${plural(u.pieces.length, 'piece')}.` })}
    <nav class="seg sticky" aria-label="Sections"><a href="#concept">Concept</a><a href="#pieces">Pieces <span class="n">${u.pieces.length}</span></a><a href="#ads">Ads</a></nav>
    <div class="unit">
      ${conceptSection(u)}
      ${piecesSection(u)}
      <section class="card" id="ads"><h2>Ad suggestions</h2>
        <p class="muted">For now, ad suggestions are written in the content unit of a Radar save, not of a concept.</p></section>
    </div>`, { refresh: busy ? 5 : 0 }));
});

// ---------------------------------------------------------------- the ad plan (dry run)
// The requests lib/tiktok-ads.js would send for the set's first split test. Read-only: no form, no call, no spend.
const STEPS = { find: 'Find first', authorize: 'Post codes', button: 'The button, once per ad account', create: 'Create, paused', read: 'Read back', 'turn on': 'Turn on, after approval', rollback: 'Rollback' };
const requestView = r => html`<li class="ad-request">
  <p class="small"><b>${r.method} ${r.path}</b>${r.ad ? ` · ad ${r.ad}` : ''}${r.note ? html` <span class="muted">${r.note}</span>` : ''}</p>
  <pre>${JSON.stringify(r.body ?? r.query, null, 2)}</pre>
  ${r.check ? html`<p class="small warn-text">To check: ${r.check}.</p>` : ''}</li>`;
const stepList = list => Object.entries(STEPS).map(([k, label]) => {
  const rs = list.filter(r => r.step === k);
  return rs.length ? html`<h3>${label}</h3><ol class="plain">${rs.map(requestView)}</ol>` : '';
});

// The ad set the plan is for (?set=, else the unit's latest), and the choices typed in the form above it.
function planFor(req, u) {
  const q = { ...req.query, ...req.body };
  const asked = q.set ? ads.get(q.set) : null;
  const row = asked && asked.radar_item_id === u.id && asked.status === 'done' ? asked : ads.latest(u.id);
  const set = row ? { ...row, data: json(row.data, { ads: [] }) } : null;
  const opts = { advertiserId: tiktokAds.accountOf().advertisers[q.advertiser] ? q.advertiser : undefined, daily: q.daily, days: q.days };
  return { set, opts, plan: set ? tiktokAds.build(u, set, opts) : null };
}

// A sent plan: its state, and the one next step it allows.
function launchView(l) {
  const money = n => `${l.currency} ${n}`;
  return html`<li class="ad-launch">
    <p><span class="pill ${l.status === 'live' ? 'ok' : l.status === 'failed' ? 'bad' : 'warn'}">${adLaunch.STATUS[l.status] || l.status}</span>
      ${tiktokAds.accountOf().advertisers[l.advertiser_id] || l.advertiser_id}${l.campaign_id && l.status !== 'failed' ? html` · campaign <code>${l.campaign_id}</code>` : ''}
      · ${money(l.daily)} a day per ad group, ${plural(l.adgroup_ids.length || l.plan?.budget?.ad_groups || 0, 'ad group')}, ${plural(l.days, 'day')}, at most <b>${money(l.ceiling)}</b>
      · sent ${localTime(l.created_at)}${l.turned_on_at ? html` · turned on ${localTime(l.turned_on_at)}` : ''}${l.paused_at ? html` · paused ${localTime(l.paused_at)}` : ''}</p>
    ${l.error ? html`<p class="small bad-text">${l.error}</p>` : ''}
    ${l.status === 'paused' || l.status === 'stopped' ? html`<form method="post" action="/units/${l.radar_item_id}/ad-plan/launches/${l.id}/on" class="row">
      <label class="inline small"><input type="checkbox" name="approve" value="${l.ceiling}" required> I approve spending up to ${money(l.ceiling)} from the ad account</label>
      <button class="primary">Turn it on</button></form>` : ''}
    ${l.status === 'live' ? html`<form method="post" action="/units/${l.radar_item_id}/ad-plan/launches/${l.id}/pause" class="row">
      <button class="danger">Pause it</button> <span class="small muted">Stops all spend at once.</span></form>` : ''}
    ${l.log.length ? html`<details><summary class="small">${plural(l.log.length, 'step')}</summary><ol class="small plain">${l.log.map(x => html`<li>${localTime(x.at)} · ${x.path}${x.ad ? ` · ad ${x.ad}` : ''}</li>`)}</ol></details>` : ''}</li>`;
}

units.get('/units/:id/ad-plan', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const u = ads.unit(req.params.id);
  if (!u) return res.status(404).send('Not found');
  const { set, opts, plan } = planFor(req, u);
  const b = plan?.budget;
  const on = adLaunch.enabled();
  const launches = adLaunch.forUnit(u.id);
  const advertiser = plan?.requests[0].query.advertiser_id;
  res.send(page(req, `Ad plan · ${titleOf(u)}`, html`${css}
    ${pageHead({ back: [`/units/${u.id}#ads`, titleOf(u)], title: 'Ad plan', pill: on ? html`<span class="pill">TikTok Ads connected</span>` : html`<span class="pill warn">nothing is sent</span>`,
      lead: on ? 'The TikTok Ads requests (Upgraded Smart+) for the first split test of this unit\'s ad set. "Create it in TikTok" makes everything paused and reads it back; nothing spends until an admin turns it on below.'
        : 'The TikTok Ads requests (Upgraded Smart+) for the first split test of this unit\'s ad set, as a dry run. Sending needs the TikTok Ads token on this server (ENGINE_TIKTOK_ADS_TOKEN); staging never has it.' })}
    ${launches.length ? html`<section class="card" id="launches"><h2>Sent to TikTok</h2><ul class="plain">${launches.map(launchView)}</ul></section>` : ''}
    ${!plan ? html`<p class="empty">No ad suggestions yet, so there is no split test to plan. <a href="/units/${u.id}#ads">Suggest ads</a> first.</p>` : html`
    <section class="card">
      <h2>The plan</h2>
      <form method="get" action="/units/${u.id}/ad-plan" class="row">
        <input type="hidden" name="set" value="${set.id}">
        <label class="inline">Ad account <select name="advertiser"><option value="">Choose</option>${Object.entries(tiktokAds.accountOf().advertisers).map(([id, name]) => html`<option value="${id}" ${id === advertiser ? raw('selected') : ''}>${name}</option>`)}</select></label>
        <label class="inline">${b.currency} a day per ad group <input name="daily" type="number" min="${tiktokAds.minDaily()}" step="1" value="${b.daily_per_ad_group}"></label>
        <label class="inline">Days <input name="days" type="number" min="1" max="30" step="1" value="${b.days}"></label>
        <button>Update the plan</button></form>
      <dl class="dl small">
        <dt>Split test</dt><dd>${plan.test.ads.length ? plan.test.ads.map(n => `ad ${n}`).join(' and ') : 'none'}${plan.test.why ? ` · ${plan.test.why}` : ''}</dd>
        <dt>Objective</dt><dd>${plan.objective} · identity ${plan.identity}</dd>
        <dt>Ad account</dt><dd>${plan.advertiser || 'not chosen yet'}</dd>
        <dt>Budget</dt><dd>${b.currency} ${b.daily_per_ad_group} a day per ad group × ${plural(b.ad_groups, 'ad group')} × ${plural(b.days, 'day')}</dd>
        <dt>Ceiling</dt><dd><b>${b.currency} ${b.ceiling}</b> (cap ${b.currency} ${b.cap}) ${b.within_cap ? html`<span class="pill ok">within the cap</span>` : html`<span class="pill bad">above the cap</span>`}</dd>
        <dt>Before</dt><dd>${plan.before.note}</dd>
        <dt>After</dt><dd>${plural(plan.after.campaigns, 'campaign')}, ${plural(plan.after.ad_groups, 'ad group')}, ${plural(plan.after.ads, 'ad')}, ${plan.after.status}. Once turned on: ${plan.after.after_turn_on}.</dd>
        <dt>Approver</dt><dd>${plan.approver.name || 'an admin'} (${plan.approver.role}), logged in with their ${plan.approver.login}</dd>
        <dt>Idempotency key</dt><dd><code>${plan.key}</code>, in the campaign name: <code>${plan.name}</code></dd>
      </dl>
      ${plan.blockers.length ? html`<h3>Blocked</h3><ul class="small plain">${plan.blockers.map(x => html`<li class="bad-text">${x}</li>`)}</ul>` : ''}
      ${plan.skipped.length ? html`<h3>Left out</h3><ul class="small plain">${plan.skipped.map(x => html`<li>${x}</li>`)}</ul>` : ''}
      ${plan.notes.length ? html`<ul class="small plain">${plan.notes.map(x => html`<li>${x}</li>`)}</ul>` : ''}
      ${on ? html`<form method="post" action="/units/${u.id}/ad-plan/launch" class="row">
        <input type="hidden" name="set" value="${set.id}"><input type="hidden" name="advertiser" value="${opts.advertiserId || ''}">
        <input type="hidden" name="daily" value="${b.daily_per_ad_group}"><input type="hidden" name="days" value="${b.days}">
        <button class="primary" ${plan.blockers.length || !plan.advertiser ? raw('disabled') : ''}>Create it in TikTok, paused</button>
        <span class="small muted">${plan.advertiser ? 'Spends nothing: the campaign, the ad groups and the ads are made paused and read back.' : 'Choose the ad account and update the plan first.'}</span></form>` : ''}
      <details><summary>${plural(plan.checks.length, 'field')} to check in the docs before the first real call</summary><ul class="small plain">${plan.checks.map(x => html`<li>${x}</li>`)}</ul>
        <p class="small muted">See system/TIKTOK-ADS.md.</p></details>
    </section>
    <section class="card" id="requests">
      <h2>Requests</h2>
      <p class="small muted">${raw('{{slots}}')} are filled at send time: ids TikTok returns, the button and the ad account.</p>
      ${stepList([...plan.requests, ...plan.turn_on, ...plan.rollback])}
    </section>`}`));
});

// Create the plan in TikTok, paused. An admin with their own password: it is the step before any spend.
units.post('/units/:id/ad-plan/launch', requireUser, requireApprover, requireOwnLogin, async (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const u = ads.unit(req.params.id);
  if (!u) return res.status(404).send('Not found');
  const { set, opts } = planFor(req, u);
  const here = `/units/${u.id}/ad-plan?set=${set?.id ?? ''}&advertiser=${opts.advertiserId || ''}&daily=${encodeURIComponent(req.body.daily || '')}&days=${encodeURIComponent(req.body.days || '')}`;
  if (!set) return back(res, here, 'No ad set to send.', true);
  try {
    await adLaunch.create(u, set, opts, req.user.id);
    back(res, `${here}#launches`, 'Created in TikTok, paused, and read back. Nothing spends until you turn it on.');
  } catch (e) { back(res, `${here}#launches`, e.message, true); }
});

// Turn on: the admin ticks the ceiling they approve; it must be the launch's own.
units.post('/units/:id/ad-plan/launches/:launch/on', requireUser, requireApprover, requireOwnLogin, async (req, res) => {
  const l = adLaunch.get(req.params.launch);
  const here = `/units/${req.params.id}/ad-plan#launches`;
  if (!l || String(l.radar_item_id) !== req.params.id) return res.status(404).send('Not found');
  if (Number(req.body.approve) !== l.ceiling) return back(res, here, `Tick the approval of ${l.currency} ${l.ceiling} first.`, true);
  try {
    await adLaunch.turnOn(l.id, req.user.id);
    back(res, here, `On: it spends up to ${l.currency} ${l.daily * l.adgroup_ids.length} a day, ${l.currency} ${l.ceiling} at most.`);
  } catch (e) { back(res, here, e.message, true); }
});

// Pause: anyone logged in may stop the spend.
units.post('/units/:id/ad-plan/launches/:launch/pause', requireUser, async (req, res) => {
  const l = adLaunch.get(req.params.launch);
  const here = `/units/${req.params.id}/ad-plan#launches`;
  if (!l || String(l.radar_item_id) !== req.params.id) return res.status(404).send('Not found');
  try {
    await adLaunch.pause(l.id, req.user.id);
    back(res, here, 'Paused: nothing spends.');
  } catch (e) { back(res, here, e.message, true); }
});

// For the team: only what is finished, best first, big, with the hook and the anchor; then the ads. Inside the login.
function showcasePage(req, u, set) {
  const ctx = brandCtx();
  const list = ads.showcase(u);
  const i = u.item;
  const plan = set?.data.plan;
  return page(req, `Showcase · ${titleOf(u)}`, html`${css}<div class="showcase">
    <header class="show-head">
      <a class="crumb" href="/units/${u.id}">← The content unit</a>
      <span class="eyebrow">${ctx.core.name} content unit</span>
      <h1>${titleOf(u)}</h1>
      ${u.concept ? html`<p class="lead">From a sprint ${u.sprint?.number ?? '?'} concept: "${u.concept.hook}" <a href="/concepts/${u.concept.id}">See the concept</a>.</p>`
      : html`<p class="lead">From a ${platformName(i)}${i.author_name ? ` by ${i.author_name}` : ''}: "${i.why || '–'}" <a href="${i.url}" target="_blank" rel="noopener noreferrer">See the original</a>.</p>`}
      <p class="small muted">${plural(list.length, 'finished piece')}, best first${set ? ` · ${plural(set.data.ads?.length || 0, 'ad')} suggested` : ''}.</p>
    </header>
    ${list.length ? html`<section class="show-grid">${list.map(x => html`<figure class="show-piece" id="piece-${x.id}">
      ${media(x, { big: true })}
      <figcaption>
        <div class="row between"><b>${x.title}</b><span class="tags"><span class="pill">${kindText(x, ctx)}</span>${qaPill(x.qa)}</span></div>
        ${x.variant && x.note ? html`<p class="small muted">${x.axis || 'Variant'}: ${x.note}</p>` : ''}
        ${x.hook ? html`<p class="hook">${x.hook}</p>` : ''}
        ${x.anchor?.anchor ? html`<p class="small"><b>Anchor:</b> ${anchorLine(x.anchor)}</p>` : ''}
        ${x.ai ? html`<p class="small muted">${skipped(x.p) ? `Made with AI: the AI label was not ticked (${skipped(x.p)}).` : `Made with AI: it carries the AI label when posted${ticked(x.p) ? ` (${ticked(x.p)})` : ''}.`}</p>` : ''}
      </figcaption></figure>`)}</section>`
    : html`<p class="empty">No finished piece yet. The unit page shows what is being made.</p>`}
    ${set?.data.ads?.length ? html`<section class="show-ads">
      <h2>Ads to run</h2>
      ${plan?.first?.length ? html`<p class="lead">First split test: ${plan.first.map(n => `ad ${n}`).join(' and ')}.${plan.why ? ` ${plan.why}` : ''}</p>` : ''}
      <div class="ad-cards">${set.data.ads.map((a, k) => html`<article class="card ad compact">
        <div class="row between"><b>Ad ${k + 1}</b><span class="tags"><span class="pill">${levelLabel(a.funnel)}</span>${a.voucher ? html`<span class="pill ok">${brandMoney(a.voucher, ctx.market)}</span>` : ''}</span></div>
        <p class="hook small-hook">${a.hook}</p>
        <p>${a.primary_text}</p>
        <div class="row between"><b>${a.headline}</b><span class="pill">${a.cta_button}</span></div>
        <p class="small muted">${a.creative.use === 'new' ? `New creative: ${a.creative.brief}` : `Runs on piece #${a.creative.use}${a.creative.spark ? ' as a Spark Ad' : ''}`} · tests the ${a.test.variable} on ${a.test.metric}</p>
      </article>`)}</div></section>` : ''}
  </div>`, { bare: true });
}

// "Make it more <brand>" on one ad's hook (lib/ads.js moreBrand): one Claude call, on request, and "Undo". The page waits.
units.post('/units/:id/ads/:set/:i/more-brand', requireUser, async (req, res) => {
  const to = `/units/${Number(req.params.id)}?set=${Number(req.params.set)}#ad-${Number(req.params.i) + 1}`;
  try { await ads.moreBrand(Number(req.params.set), Number(req.params.i)); back(res, to, `A more ${brandCtx().core.name} hook is in. Undo brings the original back.`); } catch (e) { back(res, to, e.message, true); }
});
units.post('/units/:id/ads/:set/:i/more-brand/undo', requireUser, (req, res) => {
  const to = `/units/${Number(req.params.id)}?set=${Number(req.params.set)}#ad-${Number(req.params.i) + 1}`;
  try {
    // Undo is a no to Claude's rewrite (lib/taste.js): the page asks "Why? (optional)".
    const r = ads.undoBrand(Number(req.params.set), Number(req.params.i));
    back(res, askWhy(to, taste.record({ kind: 'brand_rewrite', refId: Number(req.params.set), userId: req.user.id, what: r.to })), 'The original hook is back.');
  } catch (e) { back(res, to, e.message, true); }
});

units.post('/units/:id/ads', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const id = Number(req.params.id);
  try {
    const before = ads.latest(id);
    const sid = ads.start(id, { count: req.body.count, userId: req.user.id });
    spawn(ads.suggest(sid));
    // "Suggest ads again" is a no to the set on the page (lib/taste.js), named by its first hooks.
    const hooks = before ? (json(before.data, {})?.ads || []).map(a => a?.hook).filter(Boolean) : [];
    const why = hooks.length ? taste.record({ kind: 'ad', refId: before.id, userId: req.user.id, what: hooks.slice(0, 3).join(' / ') }) : null;
    back(res, askWhy(`/units/${id}#ads`, why), 'Writing the ad suggestions. The page updates by itself.');
  } catch (e) { back(res, `/units/${id}#ads`, e.message, true); }
});
