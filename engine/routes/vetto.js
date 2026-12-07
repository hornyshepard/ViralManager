// Vetto identity beta: the design-system page (/design) and a public landing page (/welcome).
// Both exist only on the vetto-design-beta branch, to test the new identity before it reaches the app.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/config.js';
import { html, raw, page, pageHead, flash, copyField, lookBar, lookText, working, errorText, info, chip, stepBar, undoToast } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { KIT_SPACES, spaceHead, spaceHero, figures, spaceAction, bento, spaceName, spaceQuestion } from '../lib/space-kit.js';
import { all } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { status } from '../lib/status.js';
import { brandCtx } from '../lib/brand-kit-store.js';

export const vetto = Router();

const mark = f => raw(fs.readFileSync(path.join(ROOT, 'public', 'brand', f), 'utf8').replace(/<svg /, '<svg aria-hidden="true" focusable="false" '));
const SPINNER = raw(`<svg class="spinner" viewBox="0 0 24 24" aria-hidden="true"><defs>
  <linearGradient id="sp1" x1="50%" x2="50%" y1="5.271%" y2="91.793%"><stop offset="0%" stop-color="currentColor"/><stop offset="100%" stop-color="currentColor" stop-opacity=".55"/></linearGradient>
  <linearGradient id="sp2" x1="50%" x2="50%" y1="15.24%" y2="87.15%"><stop offset="0%" stop-color="currentColor" stop-opacity="0"/><stop offset="100%" stop-color="currentColor" stop-opacity=".55"/></linearGradient></defs>
  <g fill="none" transform="translate(1.5 1.625)"><path fill="url(#sp1)" d="M8.749.021a1.5 1.5 0 0 1 .497 2.958A7.5 7.5 0 0 0 3 10.375a7.5 7.5 0 0 0 7.5 7.5v3c-5.799 0-10.5-4.7-10.5-10.5C0 5.23 3.726.865 8.749.021"/>
  <path fill="url(#sp2)" d="M15.392 2.673a1.5 1.5 0 0 1 2.119-.115A10.48 10.48 0 0 1 21 10.375c0 5.8-4.701 10.5-10.5 10.5v-3a7.5 7.5 0 0 0 5.007-13.084a1.5 1.5 0 0 1-.115-2.118"/></g></svg>`);
const BARS = raw(`<span class="bars" role="img" aria-label="Loading">${Array.from({ length: 12 }, (_, n) => `<i style="--n:${n}"></i>`).join('')}</span>`);

// The look picker on a small fixture, until the font kit's registry lands in lib/text-looks.js (production plan, step 1.8).
// Same shape as its entries. The key map: digits for TikTok's looks, an initial for Instagram's, 0 for Brand.
// TikTok Sans and Lilita One are the engine's own files (public/fonts); Courier Prime, Caveat and DM Serif Display come
// from Google Fonts (SIL Open Font License), for this page only.
const LOOK_FIXTURE = [
  { id: 'tiktok-classic', label: 'TikTok Classic', group: 'tiktok', key: '1', font: { family: 'TikTok Sans', weight: 700 }, fill: '#FFFFFF', stroke: { color: '#000000', width: 5 } },
  { id: 'tiktok-typewriter', label: 'TikTok Typewriter', group: 'tiktok', key: '2', font: { family: 'Courier Prime', weight: 700 }, fill: '#FFFFFF', box: { color: '#000000', opacity: 0.55, radius: 10 } },
  { id: 'tiktok-handwriting', label: 'TikTok Handwriting', group: 'tiktok', key: '3', font: { family: 'Caveat', weight: 700 }, fill: '#FFFFFF', shadow: { color: 'rgba(0,0,0,.55)', y: 2, blur: 6 } },
  { id: 'tiktok-neon', label: 'TikTok Neon', group: 'tiktok', key: '4', font: { family: 'Caveat', weight: 700 }, fill: '#FFFFFF', glow: { color: '#2FD4FF', blur: 16 } },
  { id: 'tiktok-serif', label: 'TikTok Serif', group: 'tiktok', key: '5', font: { family: 'DM Serif Display', weight: 400 }, fill: '#FFFFFF', shadow: { color: 'rgba(0,0,0,.5)', y: 3, blur: 10 } },
  { id: 'instagram-classic', label: 'Instagram Classic', group: 'instagram', key: 'c', font: { family: 'TikTok Sans', weight: 700 }, fill: '#FFFFFF', shadow: { color: 'rgba(0,0,0,.35)', y: 2, blur: 8 } },
  { id: 'instagram-strong', label: 'Instagram Strong', group: 'instagram', key: 's', font: { family: 'TikTok Sans', weight: 700 }, upper: true, fill: '#111111', box: { color: '#FFFFFF', radius: 6 } },
  { id: 'instagram-typewriter', label: 'Instagram Typewriter', group: 'instagram', key: 't', font: { family: 'Courier Prime', weight: 700 }, fill: '#FFFFFF', shadow: { color: 'rgba(0,0,0,.45)', y: 2, blur: 6 } },
  { id: 'brand', label: 'Brand', group: 'brand', key: '0', font: { family: 'Lilita One', weight: 400 }, fill: '#FFFFFF', stroke: { color: '#1E1E1E', width: 6 }, shadow: { color: 'rgba(30,30,30,.6)', y: 4, blur: 10 } },
];
const LOOK_FONTS = raw(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Courier+Prime:wght@700&family=DM+Serif+Display&display=swap">
<style>@font-face { font-family: 'TikTok Sans'; src: url(/static/fonts/TikTokSans-Bold.ttf) format('truetype'); font-weight: 700; font-display: swap; }
@font-face { font-family: 'Lilita One'; src: url(/static/fonts/LilitaOne-Regular.ttf) format('truetype'); font-weight: 400; font-display: swap; }</style>`);
// What each person last picked on this page, by target. Kept in memory: a demo, gone on restart.
const LOOK_TARGETS = ['piece', 'beat:1'];
const demoLooks = new Map();
const lookById = id => LOOK_FIXTURE.find(l => l.id === id);
function looksDemo(req, name) {
  const mine = demoLooks.get(req.user.id) || {};
  const piece = lookById(mine.piece) || LOOK_FIXTURE[0];
  const hook = lookById(mine['beat:1']) || piece;
  return html`<section class="card ds" id="looks">${LOOK_FONTS}
    <div class="card-head"><h2>Text looks</h2><span class="muted small">The look picker: one key per look</span></div>
    <p class="small muted">Tap or click a look. On a keyboard, press its key anywhere on the page except while typing: digits for TikTok, an initial for Instagram, 0 for Brand. Only the preview changes, and the message that comes up can undo it. The looks here are a small sample until the font kit lands.</p>
    <div class="ds-looks">
      <figure class="look-demo" id="look-preview" data-look-preview aria-label="Preview">
        <div class="look-frame">
          <p class="ld-hook">${lookText(hook, 'when the group chat can\'t pick dinner')}</p>
          <p class="ld-beat">${lookText(piece, 'so the app picks for all five of us')}</p>
          <p class="ld-end">${lookText(piece, `${name} · link in bio`)}</p>
        </div>
        <figcaption class="small muted">${piece.label}${hook !== piece ? html` · the hook in ${hook.label}` : ''}</figcaption>
      </figure>
      <div class="ds-looks-bars">
        ${lookBar({ looks: LOOK_FIXTURE, current: piece.id, action: '/design/look', target: 'piece' })}
        <details class="look-one" data-look-scope ${mine['beat:1'] ? raw('open') : ''}><summary>One text only: the hook</summary>
          ${lookBar({ looks: LOOK_FIXTURE, current: hook.id, action: '/design/look', target: 'beat:1', where: 'the hook only' })}
          <p class="small muted">Click in here first: the keys then change the hook only.</p></details>
      </div>
    </div>
  </section>`;
}

const NEUTRALS = [['paper', '#F3F3F3', 'oklch(96.4% 0 0)', 'Background'], ['white', '#FFFFFF', 'oklch(100% 0 0)', 'Cards, fields'], ['ink', '#1E1E1E', 'oklch(23.5% 0 0)', 'Text, primary'], ['night', '#111111', 'oklch(17.8% 0 0)', 'Dark frames'], ['muted', '#646464', 'oklch(50.3% 0 0)', 'Secondary text, 5.3:1']];
const SPECTRUM = [['red', '#FC1D1D'], ['orange', '#FEA048'], ['yellow', '#FCDB1D'], ['green', '#1DFC72'], ['cyan', '#3CE2FF'], ['indigo', '#421DFC'], ['pink', '#FE48B7']];

// ---------------------------------------------------------------- the space kit (rebrand stage 4)
// Each part of a space's page, in one space at a time (?space=…), with the chosen motion on top (public/fx/kit.js),
// and the main action in all six. No page uses the kit yet: the space stages (5 to 9) bring it in. Sample words.
function spaceKit(asked) {
  const k = KIT_SPACES.includes(asked) ? asked : 'core';
  return html`<section class="card ds" id="kit">
    <div class="card-head"><h2>Space kit</h2><span class="muted small">Rebrand stage 4: the parts of a space's page. Sample words; no page uses them yet</span></div>
    <nav class="tabs" aria-label="Space">${KIT_SPACES.map(s => html`<a href="/design?space=${s}#kit" ${s === k ? raw('aria-current="page"') : ''}>${spaceName(s)}</a>`)}</nav>
    <h3>Page head · the title drawn, then inked</h3>
    ${spaceHead({ space: k, label: spaceQuestion(k), title: spaceName(k), line: 'The space’s question above, one line under the title.' })}
    <h3>Hero · the space’s slow fluid, white words</h3>
    ${spaceHero({ space: k, eyebrow: 'Today', title: 'No post is measured yet', line: 'Link one posted piece, or type yesterday’s downloads.', action: spaceAction(k, 'Link a post') })}
    <h3>Figures · four numbers, the first on the Chromatic material; honest zeros</h3>
    ${figures(k, [['0', 'posts measured', 'of 46 posted'], ['46', 'posted'], ['8', 'saves this week'], ['0', 'downloads typed']])}
    <h3>Bento · one height, the last block stretches</h3>
    ${bento(k, [['Saves', 'From Radar', html`<p class="small muted">3 new since yesterday.</p>`], ['In focus', 'Today’s pick', html`<p class="small muted">A question in the first second.</p>`], ['What you vetoed', 'Every no, kept as taste', html`<p class="small muted">Nothing vetoed yet.</p>`]])}
    <h3>The main action, in every space · plain buttons stay as they are</h3>
    <div class="row">${KIT_SPACES.map(s => spaceAction(s, spaceName(s)))}<button type="button">Back</button><button type="button">Undo</button><button type="button">Veto</button></div>
  </section>`;
}

// ---------------------------------------------------------------- /design: the system on one page
vetto.get('/design', requireUser, (req, res) => {
  res.send(page(req, 'Design system', html`
    ${flash(req)}
    ${pageHead({ title: 'Design system', lead: 'Vetto beta. Tokens and components from the Figma STUDY board (page Prosus), tried on the real app.' })}
    ${spaceKit(String(req.query.space || 'core'))}

    <section class="card ds">
      <div class="card-head"><h2>Marks</h2><span class="muted small">Koh Santepheap Light, outlined from Figma</span></div>
      <div class="ds-marks">
        <figure><div class="ds-tile">${mark('wordmark.svg')}</div><figcaption>Small text logo</figcaption></figure>
        <figure><div class="ds-tile">${mark('wordmark-capital.svg')}</div><figcaption>Logo</figcaption></figure>
        <figure><div class="ds-tile mono">${mark('monogram.svg')}</div><figcaption>Monogram</figcaption></figure>
        <figure><div class="ds-tile dark">${mark('wordmark.svg')}</div><figcaption>On night</figcaption></figure>
      </div>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Colour</h2><span class="muted small">The UI is neutral. Colour lives in imagery.</span></div>
      <div class="ds-swatches">${NEUTRALS.map(([name, hex, ok, use]) => html`<div class="ds-sw"><i style="${raw(`background:var(--${name === 'muted' ? 'muted' : name})`)}"></i><b>${name}</b><span>${hex} · ${ok}</span><span>${use}</span></div>`)}</div>
      <h3>Spectrum: art, the page's one primary action and the menu's current line. Nowhere else</h3>
      <div class="ds-spectrum">${SPECTRUM.map(([n, hex]) => html`<div><i style="${raw(`background:var(--v-${n})`)}"></i><span>${n} ${hex}</span></div>`)}</div>
      <h3>Data: one solid colour on one scale (#6475bb, 4.4:1 on white)</h3>
      <div class="bar ds-bar"><i style="width:62%"></i></div>
      <h3>Indigo: Vetto points at this (a suggestion, a count, the focus ring, a tick, the chosen one)</h3>
      <div class="row">${chip('tint', 'Suggested')}<input type="checkbox" checked aria-label="A tick"><a class="button" href="#">Tab to me</a></div>
      <h3>States: a dot and a word, never colour alone</h3>
      <div class="row">${chip('ok', '5 ready')}${chip('warn', 'Needs footage')}${chip('bad', 'Failed')}${chip('', 'Draft')}</div>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Type</h2><span class="muted small">Six sizes, two weights (400, 500). Koh Santepheap Light only for page titles and statements, never for numbers</span></div>
      <p class="statement ds-display">Taste is a veto</p>
      <p class="stat-sample"><b>63</b> 40 / 44 · a figure, Helvetica, tabular in columns</p>
      <h1>28 / 36 · Page title</h1>
      <h2>20 / 28 · Section, medium</h2>
      <p>16 / 24 · Body and the titles of rows. Vetto reads the videos the team saves, learns the brand, and drafts pieces against it. People decide at every step.</p>
      <p class="small">14 / 20 · Secondary text, buttons, labels</p>
      <p class="meta">12 / 16 · Meta, chips, captions; muted is 5.3:1 on the background</p>
      <h3>Space: an 8 px grid · Corners: 12 surfaces, 8 thumbnails, a pill on controls</h3>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Motion</h2><button type="button" class="small" data-replay>Play again</button></div>
      <p class="small muted">In the app, motion only answers what you do. These effects live on the login, the landing and this page.</p>
      <dl class="dl ds-motion">
        <dt>Kinetic reveal<br><span class="small">componentry · character, centre wave</span></dt><dd><p class="statement ds-kt" data-kinetic>Signal</p></dd>
        <dt>Words stagger<br><span class="small">spell-ui</span></dt><dd><p class="lead" data-words>The last ten percent is always yours.</p></dd>
        <dt>Highlighted text<br><span class="small">spell-ui</span></dt><dd><p class="lead">Taste is a <span class="hl"><span>veto</span></span>, not a vote.</p></dd>
        <dt>Special text<br><span class="small">spell-ui · scramble</span></dt><dd><p class="lead"><span data-scramble="28">SPRINT-0002</span> · <span data-scramble="28">GATE-1</span></p></dd>
        <dt>Shimmer<br><span class="small">spell-ui · status lines</span></dt><dd><p class="muted" data-shimmer>Claude is reading the 12 analysed videos…</p></dd>
      </dl>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Buttons</h2><span class="muted small">One primary per area. The ring is still at rest and moves under the pointer.</span></div>
      <div class="ds-variants">
        <div><button type="button" class="primary">Get started</button><b>Primary (Spectrum)</b><span>A 2px ring of the seven gradient colours on a white pill.</span></div>
        <div class="dark"><button type="button" class="primary">On night</button><b>On dark</b><span>The same button on the night background.</span></div>
        <div><button type="button" class="flow-demo">Secondary</button><b>Secondary</b><span>Here with the spell-ui flow outline, which the app does not use: in a working tool it reads as loading.</span></div>
      </div>
      <h3>The rest</h3>
      <div class="row ds-row">
        <a class="button primary" href="/sprints/new">New sprint</a>
        <button type="button">Secondary · flow on hover</button>
        <button type="button" class="danger">Delete</button>
        <button type="button" class="small">Small</button>
        <button type="button" class="link">Link</button>
      </div>
      <h3>Copy</h3>
      ${copyField(html`<input class="copy" readonly value="https://vetto.local/p/7f3a9c">`)}
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Forms</h2></div>
      <div class="grid-form">
        <label>Core message <input placeholder="The hardest part of food is choosing."></label>
        <label class="float"><input placeholder=" "><span>Floating label · spell-ui</span></label>
        <label>Rung <select><option>0 Idea</option><option>1 Concept</option></select></label>
        <div class="stack">
          <label class="check"><input type="checkbox" checked> Add the hook to the rulebook</label>
          <label class="todo"><input type="checkbox"><span>Lock the test rules</span></label>
        </div>
      </div>
      <h3>Colour selector</h3>
      <fieldset class="swatches" aria-label="Territory colour">${SPECTRUM.map(([n], i) => html`<input type="radio" name="sw" id="sw-${n}" ${i === 5 ? raw('checked') : ''}><label for="sw-${n}" style="${raw(`--c:var(--v-${n})`)}" title="${n}"></label>`)}</fieldset>
      <h3>Keys</h3>
      <p class="row small muted"><kbd data-key="ArrowLeft">←</kbd> no <kbd data-key="ArrowRight">→</kbd> yes <kbd data-key="Escape">esc</kbd> close menu. Press them.</p>
    </section>

    ${looksDemo(req, brandCtx().core.name)}

    <section class="card ds">
      <div class="card-head"><h2>Feedback</h2></div>
      <div class="row"><span class="pill">neutral</span><span class="pill ok">ok</span><span class="pill warn">warn</span><span class="pill bad">bad</span><span class="pill tint">tint</span><span class="pill media">on a picture</span></div>
      <h3>Loading</h3>
      <div class="row ds-load">${SPINNER} ${BARS} <span class="muted small">Spinner and bars · spell-ui</span></div>
      <h3>Vetto is working</h3>
      <p class="small muted">The one waiting state: what Vetto does now, for how long, and what it costs. The note at the bottom of a working page says the same step.</p>
      ${working({ step: 'writing the shot list', since: new Date(Date.now() - 42e3), cost: 0.4 })}
      <h3>Messages</h3>
      <div class="flash bad" role="alert">Wrong password. Errors stay in the page.</div>
      <div class="flash bad" role="alert">${errorText('Seedance refused the input image for shot 4: InputImageSensitiveContentDetected.PrivacyInformation')}</div>
      <a class="button" href="/design?ok=Saved. A success message is a toast.">Show a toast</a>
      <h3>Avatar</h3>
      <p class="row"><span data-avatar="Dumitru">Dumitru</span> <span data-avatar="Alina">Alina</span> <span data-avatar="Oliver">Oliver</span></p>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Components</h2><span class="muted small">Option B, shared by every page (lib/html.js, public/fx/)</span></div>
      <h3>"i": a short explanation, on the Popover API ${info('ds', 'What this is', 'At most 25 words. Esc or a click elsewhere closes it; the keyboard reaches it.')}</h3>
      <h3>Steps in words: the current one is named by what is happening</h3>
      ${stepBar(['Saved', 'Planned', 'Making', 'To post', 'Results'], 2, 'Where this idea is')}
      <h3>Rank by: a choice of a few views</h3>
      <nav class="seg" aria-label="Rank by (example)"><a href="#" aria-current="true">vs. usual</a><a href="#">Shared</a><a href="#">Views</a><a href="#">Table</a></nav>
      <h3>Undo, with the seconds counting</h3>
      <p class="small muted">Full width on a phone, above the bottom bar; “6 s” never wraps. <a href="/design?undo=1">Show it</a>.</p>
      ${req.query.undo ? undoToast({ text: 'Archived #72 Bigger-Than-Life Chart', action: '/design' }) : ''}
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Art</h2><span class="muted small">Exported from Figma with their shaders. Imagery only, never behind body text.</span></div>
      <div class="ds-arts">${[['rosette', 'Rosette · Gates, login, landing'], ['flow', 'Flow · Home, Sprints'], ['ripple', 'Ripple · Radar'], ['tiles', 'Tiles · Library, empty states'], ['rosette-night', 'Rosette at night · login, closing panel']].map(([a, label]) =>
        html`<figure><div class="ds-art ${a === 'rosette-night' ? 'dark' : ''}" style="${raw(`--art:var(--art-${a})`)}"></div><figcaption>${label}</figcaption></figure>`)}</div>
      <h3>Ceramic tiles · the places' preview</h3>
      <p class="small muted">Dumitru's patterns in grey (saturation 0, engine/scripts/tiles-gray.py), one per row beside the rows of the menu's preview, under the live glow.</p>
      <div class="ds-tiles">${Array.from({ length: 13 }, (_, i) => `tile-${String(i + 1).padStart(2, '0')}`).map(t => html`<img src="/static/brand/art/tiles/${t}.webp" alt="" width="72" height="72" loading="lazy">`)}</div>
    </section>

    <p class="small muted">Sources: Figma STUDY → Prosus · Halden nav spec · componentry kinetic-text-reveal · LiquidMetalButton on Paper Shaders · spell-ui (all but tilt card; landing-only pieces live on <a href="/welcome">/welcome</a>).</p>
  `));
});

// The look picker's demo: the same answer a production page gives (back to the page, with a message), so the picker's
// background send and preview refresh are tried here end to end.
vetto.post('/design/look', requireUser, (req, res) => {
  const look = lookById(String(req.body?.look || ''));
  const target = String(req.body?.target || '');
  if (!look || !LOOK_TARGETS.includes(target)) return res.redirect(`/design?err=${encodeURIComponent('That look or text is not in the sample.')}#looks`);
  demoLooks.set(req.user.id, { ...demoLooks.get(req.user.id), [target]: look.id });
  res.redirect(`/design?ok=${encodeURIComponent(`Look: ${look.label}`)}#looks`);
});

// ---------------------------------------------------------------- /help: the words Vetto uses, in plain English
const glossary = ({ core, characters, words }) => [
  ['The loop', [
    ['Radar', 'The videos the team saves from TikTok and Instagram, each with a note on why it is "about us".'],
    ['Tension', 'A problem people live that keeps coming back across the saves. A sprint starts from one.'],
    ['Sprint', 'One test of one Core Message: ideas, two gates, a test on TikTok or in ads, then a decision.'],
    ['Core Message', `The one thing the sprint wants people to feel: a tension plus what ${core.name} promises.`],
    ['Concept', 'One idea for a video: a hook, an angle and a format.'],
    ['Gate 1', `The owner or an approver decides if an idea sounds like ${core.name}: a score from 1 to 5 and a yes or no. A no needs a reason.`],
    ['Gate 2', `A ${words.panel_who ? `${words.panel_who} ` : ''}panel votes on the ideas that passed Gate 1: would they send it to their group chat?`],
    ['Variant', 'One version of a concept in the test, on one channel (a TikTok post or an ad).'],
    ['Lab', 'The numbers of the variants and the verdict under the locked test rules.'],
    ['Decision', 'What happens after the test: Kill, Iterate ×5 (5 more ideas like the winner), Scale, or Graduate → merch.'],
    ['Learnings', 'What each closed sprint taught about the audience, and what works by tag.'],
    ['Brand brain', 'The rulebook Gate 1 and Claude judge against. Every save makes a new version.'],
  ]],
  ['Test rules', [
    ['Primary metric', 'The one number that decides the winner, such as the share rate.'],
    ['Bar', 'How much better the winner must be than the runner-up, such as +20%.'],
    ['Minimum sample', 'How many views (or clicks) each variant needs before anything is decided.'],
    ['Decision date', 'Until this date every verdict is provisional: early winners are often wrong.'],
    ['Rung', 'How far the test goes, from 0 (an idea) through organic posts and paid tests to merch and the big bet.'],
    ['Kill rule', 'What happens if no variant clears the bar.'],
    ['Locked', 'The rules cannot change quietly once the test starts; a change makes a new, visible version.'],
  ]],
  ['Numbers', [
    ['× creator median', "A video's views divided by the median views of the creator's last 30 videos. 10× means ten times their usual."],
    ['Share rate', 'Shares divided by views. It shows what people pass on, not only what they watch.'],
    ['n', 'How many videos a number rests on. With 1 or 2 it is an anecdote, not a pattern.'],
    ['Pre-score, hook tests, hook audit', "Claude's checks on a concept. They stay hidden until Gate 1, so they do not sway the vote."],
  ]],
  ['Batch board', [
    ['Batch', 'One subject at one level of the funnel, for one account, with an angle, made as three units (P1, P2, P3). Planned on Ideas → Batches.'],
    ['Unit', 'One piece of a batch: its type, format and tactic, a reference, the script adapted to the account, the final content, an owner and a status.'],
    ['Type', 'Why a piece is made, the answer to “why am I making this?”: educational, inspirational, entertainment, promotional, community (social proof) or newsworthy. Pick it first.'],
    ['Format', 'The form a piece ships in, the answer to “in what form?”: video (Reels, TikTok, YouTube, live), visual (carousel, meme, infographic, poster), text, audio or interactive. One type can ship in many formats, and one format can carry many types.'],
    ['Tactic', 'How a unit works at its level of the funnel: a meme or a trend for TOFU, UGC, a utility or a lifehack for MOFU, an offer or a sign-up for BOFU. The team adds its own.'],
    ['Type mix', 'The share of each type among an account’s units. A rough guide for social media: about 35–40% educational, 20–25% entertainment, 10–15% promotional. A reference, not a rule.'],
    ['TOFU, MOFU, BOFU', 'The levels of the funnel. TOFU: they know you exist (views, shares). MOFU: they like you (follows, saves). BOFU: they are fans (link clicks, sign-ups).'],
    ['Angle', 'The way a batch looks at its subject, such as nostalgia or this vs that. One list for every batch.'],
    ['Ready', 'A unit that is Made or Posted. The calendar compares the ready units of a batch with the videos planned from it.'],
    ['Planned for', 'The day a unit is meant to be made and posted. Set it on the unit or on Ideas → Batches → Status; the calendar lists the unit on that day.'],
    ['Late', 'A unit whose planned day has passed and that is not posted yet. Status puts it first and says by how many days.'],
    ['In Numbers', 'A unit marked Posted, with the link of its TikTok or Instagram post as its final content, goes into Posting → Numbers on its own, on its batch’s account, and its numbers are typed there like any post’s. Once per post: a post added on Numbers before is not counted twice.'],
  ]],
  ['Characters', [
    ['Character', `One of our AI people, with fixed pictures that the owner approved: ${characters.map(c => c.tag ? `${c.name} (${c.tag})` : c.name).join(' and ') || 'none yet'}. Every piece with one is marked AI.`],
    ['Put a character in', 'One of our characters takes the place of a person in a video or a photo, and everything else stays. Vetto shows the price before it spends.'],
    ['In every frame', 'The approved pictures that say who he is. They go with every frame he is in, so he looks the same everywhere.'],
    ['Real background', 'After a swap, the original street or room is kept and only the character is laid over it. Optional, with its own price.'],
  ]],
  ['Other', [
    ['Patterns', 'The saves grouped by one label (hook type, angle…) with their numbers.'],
    ['Accounts', `Brands and creators studied video by video: how they win and what ${core.name} can remake.`],
    ['Asset', 'The video or image made for a concept.'],
    ['Drop', 'A reservation page for merch with a winning line. No money is taken.'],
    ['Demo mode', 'Without API keys, TikTok and Claude give simulated answers marked [demo]. Nothing is posted or billed.'],
  ]],
];
// ⌘K (public/fx/cmdk.js, lib/html.js): the saves (an idea's page) and the pieces, newest first, to find by #, name or
// title. Loaded on the first open of the search, so no page carries the list. Read only.
vetto.get('/search.json', requireUser, (req, res) => {
  const saves = all(`SELECT id, author_name, title, platform, CASE WHEN json_valid(analysis) THEN json_extract(analysis, '$.format_name') END AS fmt
    FROM radar_items WHERE brand_id = ? AND archived_at IS NULL AND duplicate_of IS NULL ORDER BY id DESC LIMIT 400`, B());
  const pieces = all('SELECT id, title, kind, radar_item_id FROM productions WHERE brand_id = ? ORDER BY id DESC LIMIT 400', B());
  const clip = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  res.set('Cache-Control', 'no-store').json({
    saves: saves.map(x => ({ href: `/units/${x.id}`, n: `#${x.id}`, title: clip(x.fmt || x.title || x.author_name) || `Save #${x.id}`,
      sub: [clip(x.author_name), x.platform === 'instagram' ? 'Instagram' : x.platform === 'web' ? 'Web' : 'TikTok'].filter(Boolean).join(' · ') })),
    pieces: pieces.map(x => ({ href: `/productions/${x.id}`, n: `Piece ${x.id}`, title: clip(x.title) || `Piece ${x.id}`,
      sub: [x.kind, x.radar_item_id ? `from #${x.radar_item_id}` : ''].filter(Boolean).join(' · ') })),
  });
});

// Ask Vetto, part A (public/fx/status.js): what Vetto did or is doing, in one line, for the pill at the bottom right.
// Read only, from the productions and the generations log (lib/status.js).
vetto.get('/status.json', requireUser, (req, res) => res.set('Cache-Control', 'no-store').json(status()));

// The Undo demo on /design: nothing to undo, it only comes back with a toast.
vetto.post('/design', requireUser, (req, res) => res.redirect('/design?ok=Undone. This was a demo: nothing changed.'));

vetto.get('/help', requireUser, (req, res) => {
  res.send(page(req, 'Glossary', html`
    ${pageHead({ title: 'Glossary', lead: 'The words Vetto uses, in plain English.' })}
    ${glossary(brandCtx()).map(([group, terms]) => html`<section class="card"><h2>${group}</h2>
      <dl class="glossary">${terms.map(([t, d]) => html`<div id="${t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"><dt>${t}</dt><dd>${d}</dd></div>`)}</dl></section>`)}`));
});

// ---------------------------------------------------------------- /welcome: a landing page laid out after open-design.ai, in Vetto's colours and type
const DECK = [
  ['Radar', 'Save what spreads.', 'Share a TikTok or Instagram video from the phone. Vetto measures the hook, the cuts and the sound, and labels what makes it work.', '18% 8%', 'rosette'],
  ['Brand brain', 'Write the rules once.', 'Positioning, personality, codes and the lines the brand never crosses. Every concept is scored against the version of the rulebook it was written with.', '50% 50%', 'tiles'],
  ['Sprints and gates', 'Decide in a swipe.', 'Twelve concepts a sprint. Swipe yes or no at Gate 1, then a panel votes at Gate 2. A no needs a reason, and the reasons are what Vetto learns from.', '35% 40%', 'ripple'],
  ['Lab and learnings', 'Keep what worked.', 'Variants go out, metrics come back, and a verdict closes the sprint. What worked, by tag, goes into the next round of concepts.', '20% 30%', 'flow'],
];
const LEVELS = [
  ['L1', 'Knowledge', '800+ notes from advertising, brand and copy books, picked for each task.'],
  ['L2', 'Brand brain', 'Your rulebook, versioned. Every score records the rules it used.'],
  ['L3', 'Research and generation', 'What spreads this week, turned into concepts, scripts and lines.'],
  ['10%', 'People', 'The final choices are made by people. Nothing goes out without one.'],
];
const FAQ = [
  ['Does Vetto post on its own?', 'No. It prepares drafts and posting kits. A person publishes, and a person decides what goes to the panel.'],
  ['Where do the ideas come from?', 'From the videos the team saves in the Radar, read together with the brand rules and a knowledge base of advertising principles.'],
  ['What does the AI decide?', 'It proposes and it scores. You keep the veto: every concept passes your gate before anyone else sees it.'],
  ['Does it learn our taste?', 'Every no comes with a reason and every test ends with a verdict. Both go into the next round.'],
];
const SOURCES = ['TikTok', 'Instagram', 'Claude', 'iOS Shortcut', 'Knowledge base', 'Brand brain', 'Panel votes', 'Runway'];

vetto.get('/welcome', (req, res) => {
  res.send(page(req, 'Taste is a veto', html`
  <header class="l-nav">
    <a class="logo" href="/welcome" aria-label="Vetto">${mark('wordmark.svg')}</a>
    <nav aria-label="Sections"><a href="#how">How it works</a><a href="#levels">Three levels</a><a href="#faq">Questions</a></nav>
    <a class="button primary cta" href="/login">Log in</a>
  </header>
  <main class="l-main">
    <section class="l-hero">
      <h1 class="statement" data-kinetic>Taste is a veto</h1>
      <p class="l-sub" data-reveal style="--reveal-delay:.5s">Vetto finds what spreads, turns it into concepts your brand would make, and leaves the final call to you.</p>
      <div class="l-actions" data-reveal style="--reveal-delay:.6s"><a class="button primary" href="/login">Open Vetto</a><a class="button l-ghost" href="#how">How it works</a></div>
      <div class="l-hero-art" data-reveal style="--reveal-delay:.3s" role="img" aria-label="Seven colour petals behind fluted glass"></div>
    </section>

    <section class="l-about">
      <p class="l-kicker" data-reveal>You decide, AI follows</p>
      <p class="l-fill" data-fill>Vetto reads the videos your team saves, learns the rules your brand lives by, and drafts concepts against them. People approve at every gate, so the last ten percent is always yours.</p>
    </section>

    <section class="l-sec" id="how">
      <div class="l-head" data-reveal><h2>How it works</h2><p>Four rooms, one loop. Each one ends with a person.</p></div>
      <div class="l-deck">${DECK.map(([room, title, text, pos, art], i) => html`<article class="l-card" style="${raw(`--i:${i}`)}">
        <div class="l-card-copy"><span class="l-index">${i + 1}/${DECK.length} · ${room}</span><h3>${title}</h3><p>${text}</p></div>
        <div class="l-card-art" data-art="${art}" style="${raw(`background-position:${pos}`)}" aria-hidden="true"></div></article>`)}</div>
    </section>

    <section class="l-sec l-levels" id="levels">
      <div class="l-head" data-reveal><h2>Three levels, then you</h2><p>General knowledge, your brand, this week's trends. The last call stays human.</p></div>
      <div class="l-grid">${LEVELS.map(([n, t, d], i) => html`<div class="l-level" data-reveal style="${raw(`--reveal-delay:${(i * 0.09).toFixed(2)}s`)}"><b>${n}</b><h3>${t}</h3><p>${d}</p></div>`)}</div>
    </section>

    <section class="l-marquee" aria-label="What Vetto works with">
      <div class="l-track">${[0, 1].map(k => html`<ul ${k ? raw('aria-hidden="true"') : ''}>${SOURCES.map(s => html`<li>${s}</li>`)}</ul>`)}</div>
    </section>

    <section class="l-sec l-faq" id="faq">
      <div class="l-faq-head"><h2>Questions</h2><p>Short answers. The long ones are in the app.</p></div>
      <div>${FAQ.map(([q, a], i) => html`<details><summary><span class="l-n">${String(i + 1).padStart(2, '0')}</span><span>${q}</span><i aria-hidden="true"></i></summary><p>${a}</p></details>`)}</div>
    </section>

    <section class="l-cta">
      <div class="l-cta-plate">
        <p class="statement">You decide, AI follows</p>
        <a class="button primary" href="/login">Open Vetto</a>
      </div>
    </section>
  </main>
  <footer class="l-foot">
    <div><span class="l-foot-mark">${mark('wordmark.svg')}</span><p>Taste is a veto.</p></div>
    <nav aria-label="App"><a href="/login">Log in</a><a href="/design">Design system</a><a href="#faq">Questions</a></nav>
    <p class="small">Beta: visual identity test, October 2026.</p>
  </footer>`, { landing: true }));
});
