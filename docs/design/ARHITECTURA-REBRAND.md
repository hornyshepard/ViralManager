# Vetto rebrand: UI/UX architecture (read this before touching any screen)

Written 2 Nov 2026 from the decisions Dumitru made on 1–2 Nov (round 15 prototype, `creative/brand-book/round15/`,
pages `cards4.html` … `cards14.html`, `DECISIONS-ALIVE.md`, the memory notes) and what is already in the app.
Published as the private page "Rebrand architecture". If a rule here and an older file disagree, this file wins,
except where Dumitru says otherwise later.

**The reference for every screen is round 5 as approved (1 Nov) with the alive parts he picked:**
`creative/brand-book/round15/cards7.html` (side "Alive" = `cards5.html?mode=alive`). Not a lookalike: the same
blocks, the same order, the same recipes, with real data.

**Since 2 Nov the reference is round 16** (`creative/brand-book/round16/dash.html?space=…`): "runda 16 este exact cum vreau sa arate".

## 0. Corrections of 2 Nov (after the architecture page) — they beat round 5 where they differ

- **Desktop only for now** ("pana cand nu vreau versiunea pentru telefon"). No phone layouts until he asks.
- **The top of each space's dashboard holds that space's own tabs** (e.g. Core: Decide, Proposals, Kept, About, Taste),
  not the row of space pills from round 5's study bar. Switching space stays on the corner drawing (switcher) and menu.
- **Every space has its own dashboard**: only the blocks relevant to that space, with that space's data, animated —
  never the same bento recoloured on every space. Each space's dashboard is also customisable on its own
  (Arrange, Pin, Veto, Add, Reset, saved per space and per person).
- **Only what he approved, everywhere** (2 Nov: "din primele versiuni nu mai pastram nimic"): the dashboard, corner
  radius, buttons and layouts of round 5 (as approved 1 Nov) on every screen. Nothing from the earlier versions (the
  "Vetto OS" prototype app look, study bars, glows) survives. The only things kept from the first version are what he
  asked for by name — the space switch B, the opening logo, and the /hub welcome — and they are drawn in the round 5 look.
- **The dashboard head is for the base page only**: the big title, line and figures show on a space's base page
  (Overview). A tab page (e.g. Core → Characters) opens straight on its content under the top bar.
- **One Customize button**: the top bar shows only "Customize" (right). Pressing it shows Add / Reset / Done in the
  bar and Pin / Veto / move / resize on the blocks; otherwise none of them is drawn (they distract).
- **No coloured blur or glow** anywhere: not behind numbers (status tiles), not the glow card, not the hero sun.
  White frosted glass stays. A state is shown in words and, at most, a Deep duo underline.

## 1. The rules that never bend

1. **Taste is a veto.** Vetto proposes; a person decides. Anything can be vetoed (a block, a proposal, a save, a
   module), a veto is kept with an optional why and can be undone. **A no stays a no**: Vetto may propose the same
   thing once more at most, never does it. A rule learned from vetoes is only a proposal that Dumitru accepts.
2. **Money, posting and production wait for a yes.** Show the cost first.
3. **One space per question.** Hub (everything) + Core (who are we?), Lens (what does our audience already see?),
   Studio (what are we making?), Signal (did it work?), Stage (how do we make it bigger?), Atlas (where does it all
   sit?). A thing belongs to the space whose question it answers; when its state changes, it moves on.
4. **Two typefaces only.** Koh Santepheap (300) for titles and numbers; the sans for everything else. In the app the
   sans is **Helvetica Neue** (decided 2 Nov); Manrope stays only in the prototype. Weights are mixed; light only at
   32 px and up. No monospace, no third face.
5. **Colour.** The interface is neutral (warm paper `#F4F3F0`, white cards, ink `#1C1A1B`). Inside a space, colour
   comes only from that space's **five-stop ramp** (tinted white → light → base → deep → near-black, same hue, drift
   ≤ 4°). The only flat colour is the corner drawing. **Atlas is all seven colours**
   (`#FF2A2A #FF9F45 #FFD81F #1FEA6E #3DDCFF #3D1CFF #FF4CB5`), but only inside gradients and shaders; Atlas's UI is
   neutral. Many-colour gradients are rare.
6. **One element, one paint.** Never a gradient fill plus a stroke of another colour plus a glow on one element.
   **Colour flows**: connected parts (a dot, its line, the next dot) continue in spectrum order.
7. **Words stay readable.** Small words are never coloured or gradient (ink, bold when highlighted). Over any
   gradient, words are white or ink chosen by the **worst** stop; no light-to-dark gradient under text. A drawing
   over colour is all white or all black.
8. **No black accents.** The chosen state is indigo `#421DFC`, never black.
9. **Minimal ink icons**: pen-pressure ink line + one coloured stroke. Keep, veto and add stay colourless.
10. **References inspire, never copy.** His rules beat any reference or library. Never leave a component's default
    colours, assets or fonts; if it cannot take ours, build our own.
11. **Honest numbers.** Say zero as zero ("No post is measured yet"). Never invent numbers on a real screen.
12. **Corners**: 16 px on surfaces, 8 px on thumbnails, pills on controls (round 5; 2 Nov).
13. **Staging only** until the whole rebrand is done (1 Nov). Nothing to vetto.world before that.

## 2. How a person moves

`/hub` welcome (after sign-in, the opening logo plays once) → **Enter Vetto** → `/` the Hub dashboard → a space
(menu, a door, a chip) with the **space switch** (spark → arch of the space's fluid with its drawing and
"vetto <Space>" → opens) → the space's own dashboard and tabs.

- **Welcome** (`/hub`, the first version Dumitru made): "Since <last visit>", "Good evening, Dumitru.", one sentence
  where every number is a chip with the space's drawing that opens that space; "Enter Vetto →", "Start with the veto".
- **Menu**: Hub · Core · Lens · Studio · Signal · Stage · Atlas; tabs per space; old addresses kept; `/core` … `/atlas`.

## 3. Every space has its own dashboard, and the team can change it

Each space (and the Hub) has a dashboard made of **blocks**, laid out like round 5:

- **Sections**, titles outside the cards: **Today** (what moved, the one thing to do), **Make**, **Measure**,
  **Listen**, **Spaces**. Head: label · title (drawn then inked) · one line, on one baseline; then four key figures.
- **Grid**: 12 columns; blocks are packed into **full rows**: in a row all blocks share one height and the last one
  stretches to close the row, so there are no holes.
- **Block types** (round 4/5): Hero, KPI group (one big + four), Sentence, Insight, List, People, Doors, Trend, Chart,
  Bars, Staircase, Line fields, Ring, Progress rows, Decide (deck), Saves, In focus, Table, Checklist, Flow (+ Add a
  step), Empty state, Chips, Week, Calendar, Choices, What you vetoed, Numbers.
- **Customisable** (prototype app): **Arrange** (move, resize), **Pin** (pinned first), **Veto** a block (it leaves to
  a tray "Vetoed on this page · bring back"), **+ Add** a block from any space, **Reset** the page, **tabs** that
  filter blocks. Layout per person, kept on the server (`settings`); hiding/pinning is a layout choice, never taste.

## 4. Colour recipes (one mother ramp per space)

Fields for surfaces, recipes for marks: page = **Paper** field; hero head = **Full** (once a page); page title and the
ring = **Dark**; status words underline and KPI lines = **Deep duo**; chosen bar / latest stair = **Middle trio**
through ink hatching; main action = outlined **Airy duo**, word ink; step in progress = **Light** running edge; line
fields = **Mist / Base / Night**; chips, checklist, deck = **Blush / Mist**. Twelve approved fields per space: Mist,
Blush, Rise, Base, Lift, Deep, Dusk, Velvet, Sweep, Band, Paper, Night.

## 5. Charts: the ink system

All marks in ink hatching with a slight wobble; **the one value that matters is in colour** (the space's recipe);
labels ink. Bars = vertical hatching, stairs = horizontal, progress = ticked track + coloured stroke, ring = ticks.
The approved gallery (`charts.html`, `r5charts.js`): line, bullet, lollipops, waffle, tick ring, funnel,
number + spark, month circles, split line, gauge, insight, dumbbell, steps, hatched bars, step line, unit dots,
bubbles, dot ranking. Atlas charts run the seven colours as one gradient, flowing dot to dot.

## 6. The alive layer (what moves, all chosen by Dumitru)

| Part | Decision | In the app |
|---|---|---|
| Opening logo | Liquid glass: the drawing melts into "vetto"; once, after sign-in | on staging (to move to `/hub`) |
| Page title | **J, drawn then inked** (a line of the base colour, then the ink) | on staging |
| Hero | the space's slow fluid (deep end), no drawing on it | kit on staging |
| Big number, main action | Chromatic material, deep stops, white words | kit on staging |
| Space switch | **B**: spark → arch of fluid → opens | on staging |
| Choices | our own switch / slider (Idea→Posted) / Native–Brand look | not built |
| Team on a proposal | **D**: names on the button they pressed, one line | not built |
| What you vetoed | **D**: stacks by reason, tallest → a rule as a proposal | on staging (Core) |
| Numbers | words only; the terrain was dropped ("oribil") | — |
| Latest saves | the fan | on staging (Lens) |
| In focus | **C, Focus**: page behind reeded glass, the save big with why | on staging (Lens) |
| Ask Vetto | **A** status line (real data) + **B** ask bar (waits for the model) | A on staging |
| Phone | same as desktop | — |

Motion: long ease-out `cubic-bezier(.22,1,.36,1)`; 160 hover · 420 fade · 640 move · count-up 1,100 ms quartic (round 5;
the older 900 ms cubic is superseded); open for Dumitru: does title J draw on every load (prototype) or only when
arriving from another space (PR #172)? Full detail, live: the page "Vetto rebrand architecture"; transform and
opacity only; loops only where chosen (`breathe`, `alive-*`); reduced motion = the still version, always drawn by
the server.

## 7. Where things stand (2 Nov)

On staging: #166–#176 (loader, warm paper, 16 px corners, Koh numbers, menu by space, switch, logo, kit, the spaces'
look, vetoes, Lens fan and Focus, Ask Vetto status). Open: **#177** the Hub as round 5 (ported from cards7; two
layouts A "The day" and B "The map" on localhost, waiting for his pick), **`/hub` welcome** (in progress), each
space's own dashboard, Studio's names and choices, layout editing (Arrange/Pin/Veto/Add/Reset) in the app.
