// The space kit (rebrand stage 4, 2 Nov 2026; .claude/board/PLAN-REBRAND.md and PLAN-ALIVE.md). The parts a space's
// page is made of, in that space's own colours (the --space-* ramps of theme.css, picked up as --k-0 … --k-4 from the
// nearest data-kit, or the page's data-space). data-kit, not data-space: a link with data-space plays the space switch. No page uses them yet; /design shows each one in all six spaces. The server always draws the
// still version; public/fx/kit.js adds the motion Dumitru picked on top (data-alive), never with reduced motion:
//   title     the space's title, drawn by a line of its base colour, then inked (version J)
//   fluid     the hero's ground, the space's slow fluid (Fluid Glass Gradient), white words over it
//   chromatic the big number and the one main action, in the moving Chromatic material of the space
import { html, raw } from './html.js';

export const KIT_SPACES = ['core', 'lens', 'studio', 'signal', 'stage', 'atlas'];
const drawing = space => `/static/brand/spaces/${space === 'hub' ? 'vetto' : space}.svg`;

// The head of a space's page: its drawing, a small label, the title in the display serif, one line.
export const spaceHead = ({ space, label = '', title, line = '' }) => html`<header class="sk-head" data-kit="${space}">
  <img class="sk-draw" src="${drawing(space)}" alt="" width="56" height="56">
  <div>${label ? html`<p class="sk-label">${label}</p>` : ''}<h1 class="sk-title" data-alive="title">${title}</h1>${line ? html`<p class="sk-line">${line}</p>` : ''}</div>
</header>`;

// The hero: the first block of a space, its sentence on the space's deep colour (the fluid moves over it).
export const spaceHero = ({ space, eyebrow = '', title, line = '', action = '', id = '' }) => html`<section class="sk-hero" data-kit="${space}" data-alive="fluid">
  <div class="sk-fluid" aria-hidden="true"></div>
  <div class="sk-hero-in">${eyebrow ? html`<p class="sk-eyebrow">${eyebrow}</p>` : ''}<h2${id ? raw(` id="${id}"`) : ''}>${title}</h2>${line ? html`<p>${line}</p>` : ''}${action}</div>
</section>`;

// The figures strip: four key numbers, the first the big one (chromatic). Honest zeros: a 0 is shown as 0.
export const figures = (space, list) => html`<div class="sk-figs" data-kit="${space}">${list.map(([n, label, sub = ''], i) => html`<div class="sk-fig ${i === 0 ? 'big' : ''}" ${i === 0 ? raw('data-alive="chromatic"') : ''}>
  ${i === 0 ? html`<div class="sk-mat" aria-hidden="true"></div>` : ''}<b>${n}</b><span>${label}</span>${sub ? html`<small>${sub}</small>` : ''}</div>`)}</div>`;

// The one main action of a space: the Chromatic material in its colours, words white. A link or a button.
export const spaceAction = (space, label, href = '') => (href
  ? html`<a class="sk-action" data-kit="${space}" data-alive="chromatic" href="${href}"><span class="sk-mat" aria-hidden="true"></span><span class="sk-word">${label}</span></a>`
  : html`<button type="button" class="sk-action" data-kit="${space}" data-alive="chromatic"><span class="sk-mat" aria-hidden="true"></span><span class="sk-word">${label}</span></button>`);

// A bento row: blocks of one height, the last one stretches. Each block: [title, sub, body].
export const bento = (space, blocks) => html`<div class="sk-bento" data-kit="${space}">${blocks.map(([title, sub, body]) => html`<section class="sk-block">
  <header><h3>${title}</h3>${sub ? html`<span>${sub}</span>` : ''}</header>${body}</section>`)}</div>`;

// names and questions as lib/spaces.js has them (kept here: that module loads the database modules)
const NAMES = { core: ['Core', 'Who are we?'], lens: ['Lens', 'What does our audience already see?'], studio: ['Studio', 'What are we making?'],
  signal: ['Signal', 'Did it work?'], stage: ['Stage', 'How do we make it bigger?'], atlas: ['Atlas', 'Where does it all sit?'] };
export const spaceName = space => NAMES[space]?.[0] || space;
export const spaceQuestion = space => NAMES[space]?.[1] || '';
