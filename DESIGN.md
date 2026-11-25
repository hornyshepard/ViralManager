---
name: Vetto
description: A calm, neutral studio for making a brand's content. Grey paper, white cards, ink words; the work brings the colour, and one Spectrum thread points at the next action.

# The values below mirror engine/public/theme.css, which stays the source of truth for code.
# This frontmatter is the portable export (Google Stitch DESIGN.md format, as used by Impeccable).
# If a token changes in theme.css, change it here in the same PR. Hex in the comments is the sRGB equivalent.
colors:
  # neutrals: the whole interface
  paper: "oklch(96.4% 0.004 91.4)"         # #F4F3F0 page ground, warm (rebrand stage 2)
  white: "oklch(100% 0 0)"                  # #FFFFFF cards, fields, buttons
  surface-2: "oklch(97.8% 0 0)"             # #F8F8F8 hover, quiet blocks, disabled
  sunken: "oklch(94.5% 0 0)"                # #EDEDED empty thumbnails, read-only fields, segmented track
  ink: "oklch(22% 0.004 345.6)"             # #1C1A1B text; never a fill
  muted: "oklch(51.9% 0.006 67.7)"          # #6B6865 secondary text, 5.0:1 on paper
  night: "oklch(17.8% 0 0)"                 # #111111 behind video only (letterbox, the login art)
  line: "oklch(23.5% 0 0 / .09)"            # hairlines, card rings
  line-strong: "oklch(23.5% 0 0 / .18)"     # stronger hairlines: a table's head, a chip's ring
  line-field: "oklch(62% 0 0)"              # #868686 the edge of a field, a tick and a secondary button: 3:1 or more on every surface
  line-field-hover: "oklch(50.3% 0 0)"      # #646464 that edge under a mouse
  hover: "oklch(23.5% 0 0 / .05)"           # a step lighter
  press: "oklch(23.5% 0 0 / .09)"           # a step darker
  glass: "oklch(100% 0 0 / .86)"            # menus (with blur)
  glass-bar: "oklch(96.4% 0 0 / .8)"        # the top bar (with blur)

  # "Vetto points at this": selection, focus, suggestion
  v-indigo: "oklch(48.3% 0.289 274.2)"      # #421DFC focus ring, the chosen one, ticks
  tint: "oklch(97.4% 0.014 274)"            # #F3F6FF a suggestion's fill
  tint-ink: "oklch(42% 0.17 274)"           # #353BA7 words on the tint, count badges
  tint-line: "oklch(48.3% 0.289 274.2 / .16)"

  # states: always a dot and a word
  ok: "oklch(48% 0.13 148.9)"               # #0E7130
  ok-bg: "oklch(95.5% 0.035 148.9)"         # #E1F7E4
  warn: "oklch(50% 0.13 60.5)"              # #974D00
  warn-bg: "oklch(95.5% 0.04 75)"           # #FFEDD3
  bad: "oklch(50% 0.16 28.3)"               # #AC3229
  bad-bg: "oklch(95.5% 0.03 28.3)"          # #FFE9E5

  # data: one solid colour on one scale
  data: "oklch(58% 0.11 272)"               # #6475BB bars and meters, 4.4:1 on white
  data-hover: "oklch(52% 0.12 272)"
  data-ref: "oklch(23.5% 0 0 / .28)"        # the 1x hairline

  # Spectrum: the brand's seven colours. Imagery, the primary action's ring, the menu's current line. Never text, never data.
  v-red: "oklch(63% 0.247 28.3)"            # #FC1D1D
  v-orange: "oklch(78.6% 0.15 60.5)"        # #FEA048
  v-yellow: "oklch(89.2% 0.18 97.7)"        # #FCDB1D
  v-green: "oklch(86.7% 0.24 148.9)"        # #1DFC72
  v-cyan: "oklch(84.3% 0.135 212.5)"        # #3CE2FF
  v-pink: "oklch(69.5% 0.239 347.7)"        # #FE48B7

typography:
  statement:
    fontFamily: "Koh Santepheap, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(56px, 9vw, 128px)"
    fontWeight: 300
    lineHeight: 1.02
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Koh Santepheap, Iowan Old Style, Georgia, serif"
    fontSize: "28px"
    fontWeight: 300
    lineHeight: "36px"
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Helvetica Neue, Helvetica, Arial, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: "28px"
  body:
    fontFamily: "Helvetica Neue, Helvetica, Arial, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  label:
    fontFamily: "Helvetica Neue, Helvetica, Arial, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  button:
    fontFamily: "Helvetica Neue, Helvetica, Arial, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
  meta:
    fontFamily: "Helvetica Neue, Helvetica, Arial, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
  figure:
    fontFamily: "Koh Santepheap, Iowan Old Style, Georgia, serif"
    fontSize: "40px"
    fontWeight: 300
    lineHeight: "44px"
    fontFeature: "tnum"

rounded:
  sm: "8px"        # thumbnails, menu rows (--r-sm)
  md: "16px"       # every surface: card, frame, sheet, field, menu (--r); round 5
  pill: "999px"    # every control: button, chip, tab track, toast (--r-pill)

spacing:
  half: "4px"      # inside a control only, icon to word (--g-half)
  g1: "8px"
  g2: "16px"
  g3: "24px"
  g4: "32px"
  g5: "40px"
  g6: "48px"
  g8: "64px"

components:
  button-primary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 24px"
  button-primary-hover:
    backgroundColor: "{colors.surface-2}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 16px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-2}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 16px"
  button-quiet-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  button-disabled:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.muted}"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  card:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "24px"
  chip:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.muted}"
    typography: "{typography.meta}"
    rounded: "{rounded.pill}"
    height: "24px"
    padding: "0 10px"
  chip-ok:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok}"
  chip-warn:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.warn}"
  chip-bad:
    backgroundColor: "{colors.bad-bg}"
    textColor: "{colors.bad}"
  chip-tint:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.tint-ink}"
  nav-link:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    height: "64px"
    padding: "0 16px"
  nav-link-current:
    textColor: "{colors.ink}"
  tab:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    height: "44px"
    padding: "0 8px"
  tab-current:
    textColor: "{colors.ink}"
  segmented:
    backgroundColor: "{colors.sunken}"
    rounded: "{rounded.pill}"
    padding: "4px"
  segmented-current:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
  tabbar:
    backgroundColor: "{colors.glass}"
    height: "64px"
  next-bar:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "56px"
    width: "min(640px, calc(100vw - 32px))"
  toast:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "52px"
  menu:
    backgroundColor: "{colors.glass}"
    rounded: "{rounded.md}"
    padding: "8px"
  menu-row:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "8px 12px"
  info:
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    size: "24px"
  tooltip:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 16px 10px"
  frame:
    backgroundColor: "{colors.sunken}"
    rounded: "{rounded.md}"
  avatar:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    typography: "{typography.meta}"
    rounded: "{rounded.pill}"
    size: "28px"
---

# Design System: Vetto

This file says how Vetto looks and why, for any person or agent who changes a page. Values live in `engine/public/theme.css` (the source for code); the shared components live in `engine/lib/html.js` and `engine/public/style.css`; the living samples are on `/design` (admin). Product facts (who, what for, constraints) are in `PRODUCT.md`. Decisions are dated in `.claude/board/DECIZII.md`.

Like the content, the design has precedents, not rules: what is written here is what the team chose and what works today. The few hard lines (no black fills, Spectrum only on the primary action and the menu line, no gradient on data) are Dumitru's own decisions; changing them needs his yes.

## Overview

**Creative North Star: "The Calm Studio"** *(proposed by vetto-design, 15 Oct 2026; not yet confirmed by Dumitru)*

Vetto is a studio where a small team turns saved videos into posted pieces, mostly on a phone. The interface is the studio's walls and tables: grey paper, white cards, ink words, hairline edges. The colour belongs to the work (the saved videos, the pieces, the characters) and to one Spectrum thread that points at the next thing to do. Everything else is quiet, so the team can judge the work and not the tool around it.

It is an **operating** surface, not a showcase: the same few components everywhere, one primary action per screen, states in words, motion only to explain a change. The brand shows in the details: the Koh Santepheap titles, the wordmark, the Spectrum ring on the one button that matters, the Figma art on the login, the landing page and empty states. It is light and airy, never black (Dumitru: grey instead of black), and never loud.

**Key Characteristics:**
- Neutral greys on grey paper; no black fills anywhere in the chrome.
- One accent family in two roles: Spectrum (the seven brand colours) for "do this", indigo for "Vetto points at this" (selection, focus, suggestion).
- Six type sizes; a light display serif for page titles and the big figures; Helvetica for everything else.
- An 8 px grid; three radii (16 surfaces, 8 thumbnails, pill controls).
- Flat by default: hairline rings, a breath of shadow, glass only on what floats over scrolling content.
- Few loops, all chosen: the breathing dot of "Vetto is working", the live glow of the places' preview while a panel is open, and the alive parts Dumitru picked for the rebrand (2 Nov 2026, see "The alive parts" below). None runs with reduced motion.

### Motion

Quick and decelerating, on `transform` and `opacity` only. Motion explains a change; it never decorates.
- **Durations** (theme.css): `--dur-1` 120 ms a press or a hover · `--dur-2` 200 ms a fade · `--dur-3` 300 ms a toast, a fold, a new row · `--dur-4` 450 ms a sheet or a panel · `--dur-page` 220 ms one page to the next · `--dur-breathe` 2.4 s the working dot.
- **Easing:** `--ease-out` cubic-bezier(0.23, 1, 0.32, 1) for entrances and presses; `--ease-in-out` only for the breathing dot.
- **Page changes:** a 220 ms crossfade (View Transitions) while the top bar stays still; with reduced motion, a cut.
- **Live pages** update in place (`public/fx/swap.js`): new parts fade in, changed parts do not move, nothing reloads the page.

**The Chosen Loops Rule.** What repeats is chosen, by name: the `breathe` dot of "Vetto is working", and the alive parts (below), whose CSS animations are named `alive-*`. Nothing else moves at rest, and nothing shifts after the first paint (avatars, copy buttons and field sizes come from the server or the CSS).

**The alive parts (2 Nov 2026).** The moving parts Dumitru chose in the round 15 prototype, one by one (`creative/brand-book/round15/DECISIONS-ALIVE.md`), and the plan that brings them in, stage by stage, staging only (`.claude/board/PLAN-ALIVE.md`): the opening logo once after sign-in, the space title drawn then inked, the hero and the space switch in the space's moving fluid, the Chromatic material on the big number and the main action, the saves fan, In focus, the stacks of nos, and Ask Vetto's status line.
- They come from one loader, `public/fx/alive.js` (ReactDrops components and GSAP, kept in `public/vendor/`). A part starts only near the screen and stops off it.
- The server always draws the still version; a part only adds motion on top. With reduced motion, or if the library does not load, the still version is what people see.
- A CSS animation that loops for an alive part is named `alive-*`; the design detector allows exactly those besides `breathe`.

**The Reduced Motion Rule.** With `prefers-reduced-motion`, movement, scale, blur and slides stop; fades and colour changes stay; the working dot holds still.

### Open
- **A more generic interface (Marino, 8 Oct 2026).** Vetto sits over other people's creative work, so its own colour may colour the judgement. The "Mono" variant (#114: warm greys, a graphite primary, no Spectrum in the chrome) is a preview only. Dumitru: "not changing yet" (8 Oct); #114 is not merged (14 Oct). Until he decides, this file describes the Color interface (Option B, live since 8 Oct).
- **The North Star name** above is a proposal.
- Where today's CSS still differs from this file (hand-typed colours, sizes and spaces, loops), new work follows this file: the design detector (below, "How the system is guarded") lets nothing of it grow, and vetto-design closes the gaps (tasks U5-U6 of 15 Oct 2026).

## Colors

A neutral grey interface with one accent family: the seven Spectrum colours for imagery and the one primary action, and their indigo for selection, focus and suggestion.

### Primary
- **Spectrum** (`v-red` → `v-orange` → `v-yellow` → `v-green` → `v-cyan` → `v-indigo` → `v-pink`): the brand's seven colours as one gradient. It is the ring of the page's single primary button, the 2 px line under the current place in the menu, the Figma art (rosette, flow, ripple, tiles) on the login, the landing page and empty states, and the live glow over the grey tiles of the places' preview. Never text, never data, never a chip or a card.

### Secondary
- **Vetto Indigo** (`v-indigo`, #421DFC): "Vetto points at this". The focus ring (7.5:1 on white), the chosen tab, chip, look, account or option (`--selected`, `--ring-selected`), a tick, the current step. It replaces black wherever something is chosen.
- **Suggestion Tint** (`tint` with `tint-ink`, 8.3:1): the solid, quiet fill of a suggestion and a count badge. A suggestion is a tint, never a gradient.

### Tertiary
- **Data Slate-Blue** (`data`, #6475BB): the one solid colour of every bar, meter and count of data, on one scale, with a hairline (`data-ref`) for "1×". Validated with the dataviz palette script: 4.4:1 on white.

### Neutral
- **Paper** (`paper`, #F4F3F0): the page ground, a warm white (rebrand stage 2, 2 Nov 2026).
- **White** (`white`): cards, fields, buttons, menus, the primary button's face.
- **Ink** (`ink`, #1C1A1B): all main text (15.6:1 on paper). Text only, never a fill.
- **Muted Grey** (`muted`, #6B6865): secondary text, icons at rest, quiet buttons (5.0:1 on paper, 5.5:1 on white).
- **Hair** (`hair`, #E2E0DC): a solid hairline, where a see-through `line` would mix with a colour behind it.
- **The space ramps** (`--space-<space>-0` … `-4`): each of the six spaces gets five stops from its own hue only (tinted white, light, base, deep, near-black; round 15, approved 1 Nov 2026). Atlas is neutral in the UI; its seven colours stay in gradients and shaders. No page uses the ramps yet: the rebrand's space stages bring them in (`.claude/board/PLAN-REBRAND.md`).
- **Surface-2 and Sunken** (#F8F8F8, #EDEDED): a hover or quiet block; an empty thumbnail, a read-only field, the segmented track.
- **Lines** (`line` 9% ink, `line-strong` 18% ink): hairlines between rows and around cards.
- **Field edge** (`line-field`, #868686): the edge of a field, a tick box and a secondary button, a solid grey at 3:1 or more on white, paper and sunken (WCAG 1.4.11). Darker under a mouse (`line-field-hover`). Grey, never black.
- **Night** (#111111): only behind video (a letterbox) and under the login art. Not a UI fill.
- **States** (`ok`, `warn`, `bad` on their `-bg`): the brand hue at L 48-50% for the word (5.4-5.6:1 on its fill), L 95.5% for the fill.

**The Two Things Rule.** Spectrum goes on two things only: the page's one primary action and the menu's current line. If a third thing on the screen has Spectrum, one of them is wrong.

**The No Black Rule.** No black or near-black fills in the interface: no black toasts, buttons, chips, ticks, rings or bars. The chosen one is indigo; a dark need is grey. (Dumitru: he has used grey instead of black for two years.)

**The Solid Data Rule.** Data is one solid colour on one scale. No gradient, no hatching, no rainbow per category; a low sample is said in words ("4 saves") and moved to the end. (Dumitru on 8 Oct, about gradient bars: "horrible".)

**The Dot And Word Rule.** A state is never colour alone: a dot and a word ("Ready", "Needs you", "Stopped").

## Typography

**Display Font:** Koh Santepheap, weight 300 only (with Iowan Old Style, Georgia, serif)
**Body Font:** Helvetica Neue (with Helvetica, Arial, system-ui, sans-serif)

**Character:** a light, warm serif speaks the page's title like a statement; a plain Swiss sans does the work. The serif carries the identity, so it appears rarely.

### Hierarchy
- **Statement** (300, `clamp(56px, 9vw, 128px)`, 1.02): the one big line of the login and of the landing page (`/welcome`). Nowhere else.
- **Headline** (300 serif, 28/36): the page title (`h1`), a hook, a quote.
- **Title** (500, 20/28): a section or a card title (`h2`).
- **Body** (400, 16/24): reading text, fields, at most 65 characters a line (`--measure`).
- **Label** (400, 14/20; 500 on buttons): secondary text, buttons, menus, tabs, table text.
- **Meta** (400, 12/16): dates, counts under a title, chips, captions.
- **Figure** (300 serif, 40/44, tabular): a number that is the point of its card (the downloads goal), in the display serif since rebrand stage 2.

**The Six Sizes Rule.** 12 · 14 · 16 · 20 · 28 · 40, and the statement on the login and the landing page. A seventh size is a design decision, not a convenience.

**The Serif Is A Voice Rule.** The serif is for titles, statements, quotes and the big figures (rebrand stage 2). Never on buttons, labels or body text. No monospace anywhere: code and references use the body face.

**The Two Weights Rule.** Helvetica in 400 and 500 only; the serif in 300 only.

**The Tabular Figures Rule.** Numbers that are compared or counted (tables, counts, timers, money) use tabular figures.

## Layout

- **Page:** content up to 1120 px wide, centred; 40 px above and 32 px at the sides on a laptop, 24 and 16 on a phone. The top bar is 64 px and sticky (not on a short screen, below).
- **Grid:** 8 px. Gaps are 8, 16, 24, 32, 48, 64. 4 px only inside a control (icon to word).
- **Cards:** 24 px inside on a laptop, 16 on a phone; 24 px between cards.
- **Density:** one idea per title, the summary first and the full text on open, every row ending in an action. Text that explains goes under an "i".
- **Widths** (the bar and the bottom system):
  - 1280 px and up: the full top bar (five places, search with ⌘K, "+ Create", the account with its name).
  - 1024-1279: the search keeps its icon; the account its initial.
  - **Under 1024: the five places move to a bottom tab bar** (64 px plus the safe area), at the thumb. The top bar keeps the logo, search, "+ Create" and the account.
  - **Under 768: a phone** (`max-width: 767px`, the one phone limit in the CSS and the scripts). "+ Create" is an icon; a whole-phone task (Put a character in) opens in focus mode: "× · title" on top, no tab bar.
  - Toasts span the width under 768.
- **Height: "short"** (`max-height: 560px`, the one height condition in the CSS): a phone on its side (about 390 px tall) or a low window. The chrome gives the height back to the page:
  - the top bar is not sticky: it scrolls away with the page;
  - the bottom tab bar keeps its icons only, 48 px plus the safe area (the words stay for a screen reader);
  - "All quiet" (Vetto's status line) is a dot in the top bar, not a pill over the page (as on a phone);
  - titles drop to 40 px (`--t-40`), and nothing else is held under the bar (no sticky contents or filter rows);
  - glass screens (sign-in, onboarding) take nearly the whole height, with a thin visible scrollbar when the step is taller.
- **Phone, "All quiet":** under 768 the status line is a dot in the top bar too, so it never covers the last line of a card.
- **A row that scrolls sideways** (tabs, a choice, a table on a phone) fades at the edge that has more past it. A table of 4 columns or more keeps a width its words fit in on a phone and scrolls; never one word per line.
- **The bottom is one system.** The tab bar takes `--dock`; everything that floats (the next-step bar, a selection bar, the toast tray) sits above it at `--float-bottom`, never on it, and the page leaves room at its end. One floating bar at a time: a selection hides the next step. Toasts (below) share one tray, so none covers another.
- **Touch** is a pointer, not a width: `(pointer: coarse)` gives every target 44 px and every field 16 px, on a phone and on a tablet. A laptop keeps its 40 px buttons.

**The Thumb Rule.** On a phone, the main action and the places sit where a thumb reaches: the bottom.

## Elevation & Depth

Flat by default. Depth comes from the paper/white step and a hairline ring; shadow is a breath, not a lift. Glass (light, blurred) is used only for what floats over scrolling content, so the words under it stay readable: the top bar, menus, the bottom bars. A toast is not glass: it is opaque white, because it is read over any text.

### Shadow Vocabulary
- **Card** (`--shadow-1` + `--card-ring`: `0 1px 2px` at 5% ink, plus a 1 px ring of `line`): every card at rest.
- **Raised** (`--shadow-2`: `0 1px 2px` 4% + `0 18px 40px -18px` 18% ink): a hovered card, a toast, a sticky save button.
- **Pop** (`--shadow-pop`: `0 24px 56px -24px` 30% + `0 2px 8px` 6% ink): menus, ⌘K, dialogs, sheets, tooltips, the next-step bar.
- **Rings** (a hairline, no shadow): `--card-ring` (1 px of `line` outside the edge), `--ring-inset` (1 px of `line` just inside it: a chip, a thumb, a frame), `--ring-inset-strong` (the same in `line-strong`: a chosen chip, a pressed edge) and `--ring-tint` (indigo-tinted, the Brand brain's chosen group). Write the token, never the numbers.

### Layers
One ladder in `theme.css`, lowest to highest; a name, never a number. `-1` to `2` are free inside a component.
`--z-sticky` 4 (the contents of a long page) · `--z-save` 5 (a form's save bar) · `--z-note` 6 (a note over its neighbours) · `--z-groups` 10 (the Brand brain's group bar) · `--z-bar` 20 (the top bar, the focus bar) · `--z-preview` 21 (the places' preview) · `--z-dock` 29 (the next-step bar) · `--z-menu` 30 (menus, the bottom tab bar, the landing bar, the bar for several rows) · `--z-menu-top` 31 (a menu as a sheet over the tab bar) · `--z-toast` 50 (the toast tray) · `--z-skip` 100 ("Skip to content"). A new layer is a change to this ladder, in a PR, with a reason.

**The Ring Before Shadow Rule.** A surface is separated by a 1 px hairline first; a shadow appears for something that floats or answers a pointer.

**The Functional Glass Rule.** Blur only where content scrolls under a layer. No glass as decoration on a page's own blocks. (Open: the login card is dark glass over art, the one exception today; flagged in the 15 Oct analysis.)

## Shapes

- **16 px** on every surface: card, frame, sheet, field, menu, tooltip (round 5, picked by Dumitru 2 Nov 2026).
- **8 px** on thumbnails and menu rows.
- **A pill** on every control: buttons, chips, tabs' tracks, toasts, the next-step bar.
- **Circles** for avatars (an initial on grey), character faces, the "i", icon buttons.
- **6 px** on a tick box (18 px).
- **9:16 frames** for every video and piece, with a 1 px inner hairline and `object-fit: cover`.
- **Icons:** one set on a 24 px grid, drawn at 20 or 16 px with a 1.5 px visual stroke, round caps.

**The Three Radii Rule.** 12, 8 and pill. Any other radius is drift.

## Components

The shared components are functions in `engine/lib/html.js` and classes in `engine/public/style.css`. A page reaches for them before it invents its own.

### Buttons
Three kinds and **two heights**; a pill; 14 px medium words. **40 px** (the default) and **32 px** (`.small`, for a bar, a row of actions, a card's corner); **both 44 px on a touch screen**. The primary is 44 px on every screen: its 2 px Spectrum ring wraps the same 40 px. No other height: a button that is 34, 36 or 46 px is a mistake.
- **Primary** (`.primary`): a white face inside a 2 px Spectrum ring (a still conic gradient, or a WebGL shader that moves only on hover and press). Ink words. 44 px. **One per screen**, on the action that moves the work forward.
- **Secondary** (default `button`, `.button`): white, a `line-field` edge, ink words.
- **Quiet** (`.quiet`): no edge, muted words; for Undo, Close, "Show me".
- **Hover:** a step lighter (surface-2), only with a real pointer. **Pressed:** a step darker and scale .98. **Disabled:** grey (surface-2, muted words, no Spectrum).
- **Danger** (`.danger`): bad-coloured words and edge, for an action that removes something.
- **Icon** (`.icon`): a 40 px circle (44 on touch) with an `aria-label`.
- **Close of a viewer** (`.sv-close`, `.av-close`): one size, a 40 px circle (44 on touch); the colours come with the viewer (white on the dark slide bar, grey on the ad panel).

### Chips
**Labels are two things, both pill-shaped.** A **pill** says something and cannot be pressed; a **chip** is pressed.
- **Pill** (`.pill`, `chip(state, word)`): 24 px, 12 px words. A state has a dot and a word: `ok` (done, ready), `warn` (needs something), `bad` (stopped), `tint` (Vetto suggests), neutral (a count, a tag, a source, "BLOB fits", a precedent's strength: `ok` strong, `tint` experiment, neutral the rest). `.pill.media` sits on a picture ("AI-generated", the Instagram tag, "5 slides · preview"): light glass, white at 92%, never black. A pill that is a link (the Demo one) is `a.pill`.
- **Chip** (`.chip`, or an `<a>` in `.chips`): 32 px (44 on a touch screen), pressed to narrow something. The chosen one is white with a ring (`.on`). A filter that is on is `.chip.on` with a × (`.x`) that removes it.
- (The frontmatter above calls the pill `chip`, `chip-ok`, …; they are the pill's tones.)
- The look picker's `.look-chip` is not a label: it is a tile on a small stage, drawn in the look's own font.
- **Cast chip** (`castChip()`): a character's face, name and look (PS2 / Real); a name never stands alone, because Fred May and Frank Mey sound alike.

### Cards / Containers
- **Card:** white, 16 px, a hairline ring and a breath of shadow, 24 px inside (16 on a phone). No card inside a card.
- **Empty state** (`.empty`): a dashed hairline, the art faintly behind, a sentence that says what goes here and the action that fills it.
- **Sheet** (`<dialog>`, e.g. "Make it"): white, 16 px, pop shadow, a header with × (44 px), a body, a footer with the one primary.

### Inputs / Fields
- **Field:** white, a `line-field` edge (3:1), 16 px, 16 px words (so iOS does not zoom; a smaller field is 16 px on touch), 44 px on touch.
- **Focus:** the edge turns indigo with a soft indigo glow (`--focus`).
- **Error:** bad edge on a bad-bg fill, and a sentence that says how to fix it.
- **Read-only:** surface-2. **Disabled:** surface-2, muted words.
- **Ticks:** an 18 px box with a `line-field` edge, 6 px corners; ticked, a solid indigo box with a white tick. On touch, a tick on its own takes a 44 px tap area (a transparent border), a tick with words makes its row 44 px.
- **Option cards** (`.opts`): a radio as a 56 px card; the chosen one has the indigo ring.

### Navigation
- **Top bar:** the wordmark, the five places (Now · Radar · Ideas · Posting · Brand brain) as icon and word, search with ⌘K, "+ Create", the account. The current place has ink words and the 2 px Spectrum line under it.
- **The places' preview** (`previews()`, `vetto-fx.js`; after the Halden nav, back on 15 Oct 2026 at Dumitru's ask): with a mouse, from 1024 px, hovering Radar, Ideas, Posting or Brand brain shows its pages (its tabs, each with one line) in one light-glass container under the bar. Moving to the next place morphs the container's position and size, and the content slides the way the pointer went. In every panel, beside the rows, a column of art: **a ceramic tile in grey per row** (Dumitru's patterns, 15 Oct 2026: 13 relief tiles at saturation 0, `public/brand/art/tiles/`, made by `engine/scripts/tiles-gray.py`; the map of rows to tiles is `TILES` in `lib/html.js`, with neighbouring rows never sharing a shape), crossfading as the pointer moves down the rows. **The live glow** over the tile (`public/fx/glow.js`, Dumitru's choice): the seven brand colours as soft spots drifting slowly (each colour weighted by the cube of its weight, so overlaps stay saturated; a fine grain; half resolution), blended as `color`, so the light takes the colour and the tile keeps its relief. One canvas, moved to the open panel; it stops when the panel closes. Never under words. With reduced motion or transparency, or without WebGL, the tile keeps a quiet still tint of the Spectrum. A click on a place still opens its page; Now has no preview; the keyboard opens it with ↓ and leaves with Esc. It sits over the page (fixed), so nothing moves; a panel's tiles load only when it is about to open, and the glow on the first approach to the bar.
- **Bottom tab bar** (under 1024 px): the five places, icon over a 12 px word; the current one ink, with a short Spectrum line on top. On a short screen, icons only at 48 px.
- **"+ Create":** a menu of the ways something new starts (Save a video, Drop footage, Put a character in, Download a video), each with a one-line explanation.
- **⌘K:** a native `<dialog>` to go to a place, a save (`#72`) or a piece, or start something.
- **Tabs** (`tabs()`, `.tabs`): the pages of one thing (Radar, an idea, Posting). Words on one line over a hairline, 44 px tall; the current one has an indigo line under it, and a count (`.n`) sits in muted figures after its word. They scroll sideways on a phone, the current one in view.
- **Segmented choice** (`.seg`): a few views or a filter on a grey track; the chosen one on a white thumb with an indigo ring, 40 px tall (44 on a touch screen). With counts (`.n`) it becomes a row of tiles on a phone. `.seg.sticky` is the table of contents of a long page (anchors, none chosen), held under the bar, not on a phone. **Tabs are these two and no more.**
- **Tests and settings** live in the account menu, not in the bar.

### Next Step
Every page of the flow should say the one thing to do now (the 7 Oct plan). Today Now and an idea's page do.
- **On Now and on an idea's page:** a card at the top with the "Next" label over the title, the reason under it, and the step's button (the page's primary).
- **The strip** (`nextBar()`): the step, its reason and Go, in one line; when the step is on the same page, its link is secondary ("Show me"), so the page keeps one primary. Today only the sprint pages use it.
- **The floating bar** (`.dock-bar[data-dock="next"]`): a white pill at the bottom, above the tab bar, for the phone. It is in the CSS, but no page uses it yet.
- **Steps** (`stepBar()`): the steps in words with a 4 px bar under each; done is grey, now is indigo with ink words, next is faint. Never black, never Spectrum.

### Waiting, Feedback, Errors
- **"Vetto is working"** (`working()`): the one waiting state of the app. The breathing indigo dot, what Vetto is doing now, the seconds, and the cost when there is one. Slow forms get `data-busy`; long jobs get the working note at the bottom (`.live-note`): the dot breathes while it works, turns green when done, amber when it stopped.
- **Toast** (`.toast`, in the tray `.toast-tray`, `public/fx/toast.js`): one component for everything that comes up at the bottom: a confirmation (`flash.ok`), an Undo (`undoToast()`), the look picker's message and the "Vetto is working" note. An opaque white pill with a hairline ring and `--shadow-pop`, centred above the bottom bar (full width, 12 px corners, under 768). The tray stacks them, the working note always lowest, so none covers another or the words under it. Without JavaScript each stays fixed at the bottom where the server wrote it.
- **Confirmation** (`flash.ok`): leaves after about 4 s, numbers or not ("#18 is for Alina."); the pointer or focus on it holds the count. It stays until it is closed only when it asks for something next ("Check…", "Next: …") or has more than 12 words (`flashStays()`). Errors are not toasts: they stay in the page.
- **Undo** (`undoToast()`): a toast with the message, the seconds counting down and a real Undo. Undo is preferred to "Are you sure?".
- **Errors in plain words** (`plainError()`, `errorText()`): the sentence a person needs on the surface; provider codes, ids and JSON under "Details". 403, 404, 413 and 500 (`errorPage()`) keep the app around them, say what happened in plain words and give a way back.
- **"i"** (`info()`): a 24 px circle (44 px tap area) that opens a short explanation (at most 25 words) on the Popover API. Every internal term is explained on the spot.

### Look Picker (signature)
`lookBar()`: one chip per text look (TikTok, Instagram, then Brand, quieter), the look's name drawn in its own font and paint on a small dim stage, with its key (TikTok 1-5, Instagram by initial, Brand 0). One click or one key applies it; the preview dims while the new look arrives, and a light toast offers Undo (⌘Z). The chosen chip has the indigo ring. Under 600 px of column it becomes one sideways row.

### Characters
`face()` (a circle, 20-56 px), `castChip()`, the 9:16 `.frame` with an "AI-generated" pill on generated media, and the synced side-by-side compare (`.compare`, `public/fx/compare.js`): the original and the result at the same size, in time, with one sound.

## Do's and Don'ts

### Do:
- **Do** put Spectrum on exactly two things in the interface: the page's one primary action and the menu's current line. One picture of it is allowed besides the art: the live glow in the places' preview (Dumitru, 15 Oct 2026), an image in its own slot, never under words.
- **Do** use indigo (`--selected`, `--ring-selected`, `--focus-ring`) for the chosen one, the focus ring, ticks and the current step.
- **Do** show data in one solid colour (`--data`) on one scale, with the number at the bar's tip and a table twin.
- **Do** say every state with a dot and a word.
- **Do** write errors in plain words, with the technical part under "Details", and give a way back.
- **Do** make every target at least 44 × 44 px on a touch screen (a small mark gets a larger invisible tap area).
- **Do** keep fields at 16 px text (on touch every field is 16 px, whatever its own size).
- **Do** keep motion calm: 120-450 ms, `transform` and `opacity`; loops only where chosen: `breathe`, the preview's glow while a panel is open, and the `alive-*` parts.
- **Do** give every page of the flow a next step, and every slow form `data-busy`.
- **Do** use the shared components (`chip()`, `info()`, `stepBar()`, `nextBar()`, `undoToast()`, `working()`, `tabs()`) and the theme's tokens (`--t-*`, `--g*`, `--r*`, `--dur-*`).
- **Do** put hover styles under `@media (hover: hover) and (pointer: fine)`, so a tap leaves nothing lit.
- **Do** write the interface in plain English.

### Don't:
- **Don't** use black or near-black fills in the interface: no black toasts, buttons, chips, ticks, rings or focus outlines.
- **Don't** make a message at the bottom of its own kind (glass, its own corner, its own layer). It is a `.toast` in the tray: `window.VettoToast.put(el)` from a script.
- **Don't** put a gradient on data, chips, cards, avatars or step bars; no hatching on low-sample rows.
- **Don't** put Spectrum on text, on a second button, or on anything decorative inside a working page.
- **Don't** add a looping or idle animation that was not chosen, a blur entrance, or anything that moves after the page has settled. The chosen exceptions: the preview's glow while the menu is open, and the alive parts (the space title draws itself once, by Dumitru's pick, 2 Nov 2026).
- **Don't** put the art behind working text; the Figma art lives on the login, the landing page, `/design` and empty states, and the grey tiles beside the rows of the places' preview.
- **Don't** add a colour, a shadow, a radius, a font size or a duration that is not a token; add the token first, on purpose.
- **Don't** use colour alone for a state.
- **Don't** show raw ids, provider codes or JSON on the surface.
- **Don't** nest cards, or use glass as decoration.
- **Don't** put a primary path behind hover.

### Where we differ from Impeccable, on purpose
Impeccable is our reference for craft, not a rulebook. Five places where Vetto keeps its own precedent:
- **Helvetica stays.** Impeccable lists it as overused, but it also allows the system's fonts on operating surfaces. Vetto's identity is in the serif titles and the wordmark; the work face stays plain.
- **The "Next" label stays.** Impeccable discourages a small label above a title. On Now, "Next" names the card's job (the one thing to do now), so it stays.
- **The breathing dot stays.** Impeccable allows almost no loops. "Vetto is working" is a loop we chose, because a wait must look alive; it stops with reduced motion. The second is the preview's glow, chosen by Dumitru (15 Oct 2026): it runs only while a panel is open, and not at all with reduced motion.
- **The places' preview keeps its blur crossfade.** Impeccable discourages blur as decoration. The preview's content un-blurs as it slides in, and the tiles crossfade through a blur: that is the menu Dumitru asked to keep (15 Oct 2026). With reduced motion there is no blur, only a fade.
- **The Spectrum glow is imagery.** The art (rosette, flow, ripple, tiles) and the Spectrum ring may trigger Impeccable's glow and halo checks. They are the brand's pictures and its one primary action, not UI decoration, and this is accepted.

### How the system is guarded
`engine/test/design-system.test.js` runs a detector (`engine/test/design-lint.js`, part of `npm test`, about 0.1 s) over the app's CSS (all of `public/`, except `theme.css`, where the tokens live, and `fonts.css`), the scripts in `public/`, and the HTML the routes write (`routes/*.js`, `lib/html.js`). It reads text; it needs no browser.
- **What it finds:** a colour typed by hand; a shadow that is not `--shadow-*`, `--card-ring`, `--ring-inset`, `--ring-inset-strong`, `--ring-tint`, `--focus` or `--ring-selected`; a layer typed by hand (`z-index` above 2 that is not a `--z-*`); a corner off 16 px, 8 px, pill and 50%; a text size off the six (a `clamp()` only on the statements that have it); a space off the 8 px grid (4 px is allowed, for inside a control); a loop other than `breathe` or an `alive-*` animation; hover without `(hover: hover)`; an old phone width (only 767 px); a control under 44 px with no touch size; a `style="…"` written by hand (data is free: anything computed, a CSS variable, an image, a % size); a black fill outside a video scene; a black focus ring. Spectrum stays a hard rule (its own test): the primary action, the place's line, the glow's still tint.
- **The ratchet:** `engine/test/design-baseline.json` holds what leaves the system today, by kind, file and value. The test fails when a count grows, and names the file, the line, the value and what to use instead. When a count goes down the test passes and says so: run `npm run design:baseline --prefix engine` and commit the file, so the gain stays.
- **Raising the baseline** is a change to the system: do it only on purpose, with the same command, and say why in the PR (the diff of `design-baseline.json` shows what grew).
- **One exception, with a reason:** `/* ds-ok: the reason, in words */` on the line of the finding or the line above it (or above its rule); `// ds-ok: …` in a script. A `ds-ok` with no reason excuses nothing, and there may be at most 10 in the app.
- **In a browser:** `npm run audit:ui --prefix engine -- --base <a preview> --cookie <name=value>` measures the pages at five sizes (`--sizes`, width x height: a phone upright 390x844 and on its side 844x390, a tablet 820x1180, a small laptop 1024x768, a laptop 1440x900; touch under 1024 px): targets under 44 px, contrast, fields, field edges, how long a page is, and the layout (a sideways scroll, content cut by main's clip, words one per line or split, text overlapping, a hidden scrollbar, how much the fixed bars cover). It is the tape of the Tuesday pass; it is not part of `npm test`.
