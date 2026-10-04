// Vetto identity beta: the design-system page (/design) and a public landing page (/welcome).
// Both exist only on the vetto-design-beta branch, to test the new identity before it reaches the app.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/config.js';
import { html, raw, page, pageHead, flash, copyField } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';

export const vetto = Router();

const mark = f => raw(fs.readFileSync(path.join(ROOT, 'public', 'brand', f), 'utf8').replace(/<svg /, '<svg aria-hidden="true" focusable="false" '));
const SPINNER = raw(`<svg class="spinner" viewBox="0 0 24 24" aria-hidden="true"><defs>
  <linearGradient id="sp1" x1="50%" x2="50%" y1="5.271%" y2="91.793%"><stop offset="0%" stop-color="currentColor"/><stop offset="100%" stop-color="currentColor" stop-opacity=".55"/></linearGradient>
  <linearGradient id="sp2" x1="50%" x2="50%" y1="15.24%" y2="87.15%"><stop offset="0%" stop-color="currentColor" stop-opacity="0"/><stop offset="100%" stop-color="currentColor" stop-opacity=".55"/></linearGradient></defs>
  <g fill="none" transform="translate(1.5 1.625)"><path fill="url(#sp1)" d="M8.749.021a1.5 1.5 0 0 1 .497 2.958A7.5 7.5 0 0 0 3 10.375a7.5 7.5 0 0 0 7.5 7.5v3c-5.799 0-10.5-4.7-10.5-10.5C0 5.23 3.726.865 8.749.021"/>
  <path fill="url(#sp2)" d="M15.392 2.673a1.5 1.5 0 0 1 2.119-.115A10.48 10.48 0 0 1 21 10.375c0 5.8-4.701 10.5-10.5 10.5v-3a7.5 7.5 0 0 0 5.007-13.084a1.5 1.5 0 0 1-.115-2.118"/></g></svg>`);
const BARS = raw(`<span class="bars" role="img" aria-label="Loading">${Array.from({ length: 12 }, (_, n) => `<i style="--n:${n}"></i>`).join('')}</span>`);

const NEUTRALS = [['paper', '#F3F3F3', 'oklch(96.4% 0 0)', 'Background'], ['white', '#FFFFFF', 'oklch(100% 0 0)', 'Cards, fields'], ['ink', '#1E1E1E', 'oklch(23.5% 0 0)', 'Text, primary'], ['night', '#111111', 'oklch(17.8% 0 0)', 'Dark frames'], ['muted', '#646464', 'oklch(50.3% 0 0)', 'Secondary text, 5.3:1']];
const SPECTRUM = [['red', '#FC1D1D'], ['orange', '#FEA048'], ['yellow', '#FCDB1D'], ['green', '#1DFC72'], ['cyan', '#3CE2FF'], ['indigo', '#421DFC'], ['pink', '#FE48B7']];

// ---------------------------------------------------------------- /design: the system on one page
vetto.get('/design', requireUser, (req, res) => {
  res.send(page(req, 'Design system', html`
    ${flash(req)}
    ${pageHead({ title: 'Design system', lead: 'Vetto beta. Tokens and components from the Figma STUDY board (page Prosus), tried on the real app.' })}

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
      <h3>Spectrum: gradients, shaders and art only</h3>
      <div class="ds-spectrum">${SPECTRUM.map(([n, hex]) => html`<div><i style="${raw(`background:var(--v-${n})`)}"></i><span>${n} ${hex}</span></div>`)}</div>
      <div class="bar ds-bar"><i style="width:100%"></i></div>
      <h3>States</h3>
      <div class="row"><span class="pill ok">passed Gate 1</span><span class="pill warn">in test</span><span class="pill bad">failed the panel</span><span class="pill">draft</span></div>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Type</h2><span class="muted small">Koh Santepheap Light for statements and big titles; Helvetica Regular and Light for the rest</span></div>
      <p class="statement ds-display">Taste is a veto</p>
      <p class="ds-h1">Page title · Koh Santepheap Light 44</p>
      <h2>Section title · Helvetica 24</h2>
      <h3>Card title · Helvetica 17</h3>
      <p class="lead">Lead · Helvetica Light 20. You decide, AI follows.</p>
      <p>Body · Helvetica 15. Vetto reads the videos the team saves, learns the brand rules, and drafts concepts against them. People approve at every gate.</p>
      <p class="small muted">Small · 13, muted 5.3:1 on the background</p>
      <p class="stat-sample"><b>63</b> numbers · Helvetica Light, tabular</p>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Motion</h2><button type="button" class="small" data-replay>Play again</button></div>
      <p class="small muted">In the app, motion only answers what you do. These effects live on the login, the landing and this page.</p>
      <dl class="dl ds-motion">
        <dt>Kinetic reveal<br><span class="small">componentry · character, centre wave</span></dt><dd><p class="statement ds-kt" data-kinetic>Signal</p></dd>
        <dt>Words stagger<br><span class="small">spell-ui</span></dt><dd><p class="lead" data-words>The last ten percent is always yours.</p></dd>
        <dt>Highlighted text<br><span class="small">spell-ui</span></dt><dd><p class="lead">Taste is a <span class="hl"><span>veto</span></span>, not a vote.</p></dd>
        <dt>Special text<br><span class="small">spell-ui · scramble</span></dt><dd><p class="lead"><span data-scramble="28">SPRINT-0002</span> · <span data-scramble="28">GATE-1</span></p></dd>
        <dt>Shimmer<br><span class="small">spell-ui · status lines</span></dt><dd><p class="muted">Claude is reading the 12 analysed videos…</p></dd>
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
        <button type="button" class="rich">Rich</button>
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

    <section class="card ds">
      <div class="card-head"><h2>Feedback</h2></div>
      <div class="row">${SPECTRUM.map(([n]) => html`<span class="badge ${n}">${n}</span>`)}<span class="badge neutral">neutral</span></div>
      <h3>Loading</h3>
      <div class="row ds-load">${SPINNER} ${BARS} <span class="muted small">Spinner and bars · spell-ui</span></div>
      <h3>Messages</h3>
      <div class="flash bad" role="alert">Wrong password. Errors stay in the page.</div>
      <a class="button" href="/design?ok=Saved. A success message is a toast.">Show a toast</a>
      <h3>Avatar</h3>
      <p class="row"><span data-avatar="Dumitru">Dumitru</span> <span data-avatar="Alina">Alina</span> <span data-avatar="Oliver">Oliver</span></p>
    </section>

    <section class="card ds">
      <div class="card-head"><h2>Art</h2><span class="muted small">Exported from Figma with their shaders. Imagery only, never behind body text.</span></div>
      <div class="ds-arts">${[['rosette', 'Rosette · Gates, login, landing'], ['flow', 'Flow · Home, Sprints'], ['ripple', 'Ripple · Radar'], ['tiles', 'Tiles · Library, empty states'], ['rosette-night', 'Rosette at night · login, closing panel']].map(([a, label]) =>
        html`<figure><div class="ds-art ${a === 'rosette-night' ? 'dark' : ''}" style="${raw(`--art:var(--art-${a})`)}"></div><figcaption>${label}</figcaption></figure>`)}</div>
    </section>

    <p class="small muted">Sources: Figma STUDY → Prosus · Halden nav spec · componentry kinetic-text-reveal · LiquidMetalButton on Paper Shaders · spell-ui (all but tilt card; landing-only pieces live on <a href="/welcome">/welcome</a>).</p>
  `));
});

// ---------------------------------------------------------------- /help: the words Vetto uses, in plain English
const GLOSSARY = [
  ['The loop', [
    ['Radar', 'The videos the team saves from TikTok and Instagram, each with a note on why it is "about us".'],
    ['Tension', 'A problem people live that keeps coming back across the saves. A sprint starts from one.'],
    ['Sprint', 'One test of one Core Message: ideas, two gates, a test on TikTok or in ads, then a decision.'],
    ['Core Message', 'The one thing the sprint wants people to feel: a tension plus what FeedMe promises.'],
    ['Concept', 'One idea for a video: a hook, an angle and a format.'],
    ['Gate 1', 'Dumitru decides if an idea sounds like FeedMe: a score from 1 to 5 and a yes or no. A no needs a reason.'],
    ['Gate 2', 'A student panel votes on the ideas that passed Gate 1: would they send it to their group chat?'],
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
  ['Other', [
    ['Patterns', 'The saves grouped by one label (hook type, angle…) with their numbers.'],
    ['Accounts', 'Brands and creators studied video by video: how they win and what FeedMe can remake.'],
    ['Asset', 'The video or image made for a concept.'],
    ['Drop', 'A reservation page for merch with a winning line. No money is taken.'],
    ['Demo mode', 'Without API keys, TikTok and Claude give simulated answers marked [demo]. Nothing is posted or billed.'],
  ]],
];
vetto.get('/help', requireUser, (req, res) => {
  res.send(page(req, 'Glossary', html`
    ${pageHead({ title: 'Glossary', lead: 'The words Vetto uses, in plain English.' })}
    ${GLOSSARY.map(([group, terms]) => html`<section class="card"><h2>${group}</h2>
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
