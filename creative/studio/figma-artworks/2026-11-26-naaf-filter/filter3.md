# Naaf round 3: deeper through the skills (26 Nov 2026)

Asked: "mai fă, dar de data asta treci mai deep în skillurile trimise". Source: `r3/build3.py`, `r3/boards3.py`,
`diversity.py`. Renders with the real fonts: `r3/preview/`. Example data throughout; nothing paid or downloaded.

## What each sent skill did this round

| Skill / library | What it did here | What it could not do |
|---|---|---|
| **impeccable** `new-work.md` | The whole method for a new visual world: name the mechanism, scene and rut; list 7 things the audience knows by heart across at least 3 material families; roll the assigned direction; add "impeccable's pick"; keep the category standard as a quiet "standing exit" (canon card). Card anatomy per direction: thesis, palette, materials, first viewport, honest risk. | `concept-seed` (the roll and its catalog of challengers) is impeccable's paid service, and its engine binary downloads on first run. Replaced by a local seed (1774738316), disclosed on the board. No challengers, so no "raises". |
| **impeccable** `critique.md` | Design-specificity verdict and P0-P3 issues per direction (below). | The detector (`impeccable detect`) reads HTML/CSS, not Figma, and needs the binary: not run. Nielsen heuristics do not apply to posters. |
| **impeccable** `craft-floor.md` | Refuse list and quality floor checked on every piece. | |
| **ui-ux-pro-max** logo search | `--design-brief -p Naaf` gave the category rut word for word: bold sans, wheel, red/blue. Used as the definition of the default and as the canon card. | `generate.py` (Gemini, paid): not used. |
| **ui-ux-pro-max** CIP references | Identity sheet per direction: primary mark, reversed, mono one ink, icon only at 96/32/16 px, tokens, type roles. | Stationery and signage mockups not made. |
| **BoardUI** `AGENTS.md` | Token discipline: every colour is a named token with one role (`--naaf-stamp: in/out stamp only`). | Components are product UI, not used. |
| **canvas-ui**, **bencho** | Motion line per direction: canvas-ui Peel (ticket stub, patch backing), Ripple (waterline); bencho rolling-counter (ticket number). | Static Figma pieces; motion only specified. |
| **creative-diversity-audit** | Ran before the round to set targets, and after on all 12 Naaf ads: CDS 29 → 57. | Persona not scored (no audience data); PWDS needs spend. |
| **antialgorithm** | Rut named per direction; no seed this time (impeccable's roll replaced it). | |
| **design library** (doom-scroll) | Round 2 used Fluttuo and Nuvion. This round's directions came from the 7-candidate list instead. | 3 projects in the library: still thin. |
| Openverse, 21st.dev, HorizonX, Icons8 | Not used: photos need a download (ask first), 21st needs your login, HorizonX is paid, Icons8 needs a visible link. | The audit's "no photography" gap needs Openverse or a shoot next round. |

## The method, as run

1. **Mechanism:** a walk-in kiosk fixes your bike while you wait, about 20 minutes, no booking.
   **Scene:** a commuter with a flat at 8:10 on the way to the station. **Cultural home:** Dutch everyday cycling.
2. **Rut:** wheel or spanner badge, bold sans, red/blue (the ui-ux-pro-max brief returns exactly this).
   **Predictable opposite:** boutique bike studio, cream, serif, lifestyle photos.
   **Literal reading of the name** (hub): spent in round 2.
3. **Seven things the audience knows by heart**, ordered by resonance:

| # | Candidate | Family | Why it resonates | How it looks |
|---|---|---|---|---|
| 1 | Puncture patch kit | material | everyone patched a tube once; a patch is a repair you can hold | black rubber, feathered orange edge, chalk, a small tin |
| 2 | Tyre sidewall markings | notation | every rider has squinted at "37-622" to buy a tube | black rubber, embossed type around a ring, reflective stripe |
| 3 | Canal bike fishing | place, ritual | Amsterdam's famous oddity: a crane pulls bikes out of the canals | canal green, brick, rust, a grab claw |
| 4 | Station departure board | screen | commuters live by departure times | dark board, white or amber type, rows |
| 5 | Hand-painted bike-shop window | lettering | the fietsenmaker window, half Dutch, half handwritten | gold and black sign-painting on glass |
| 6 | Bike-garage claim ticket | paper | the station bike garage, number on a stub | coloured card, perforation, stamped times |
| 7 | Road marking on red asphalt | paint | built in round 2 | white paint on red asphalt |

4. **Roll:** seed 1774738316 over candidates 1-6 → **6, claim ticket**. Pick (my top): **1, patch kit**.
   Third grounded: **3, canal**. Canon: the rut played straight.

## Critique (impeccable `critique.md` shape)

### T · Claim ticket (assigned)
- **Specificity verdict:** authored. The ticket only works for a service where you leave the bike and come back.
- **Working:** the ticket is both the mark and the proof (number + times); the story's stacked tickets show the queue.
- **[P2]** Copperplate wide caps lean toward legal or wedding stationery. Fix: keep Copperplate only for the
  printed header, or swap for a ticket-printer face.
- **[P2]** Poster lower third is quiet; the headline could sit tighter to the ticket.
- **[P3]** At 16 px the icon is a coloured rectangle; the 32 px stub with "23" holds.

### P · Patch kit (my pick)
- **Specificity verdict:** authored. Street names make it Amsterdam's and the patch makes it repair.
- **Working:** proof by place ("every patch has a street name"); the only direction that asks the viewer to reply
  (engagement objective).
- **[P1]** The orange ring plus flecks reads close to a sticker or a button; a real patch's feathered edge is softer.
  Fix: a thinner, tapered orange edge, irregular outline (antialgorithm `rough.py`).
- **[P2]** Five patches the same size and all horizontal: place them by eye, two tilted, different sizes.

### K · Canal (third)
- **Specificity verdict:** authored and the most surprising; only Amsterdam has this joke.
- **Working:** the number sinking through the waterline is the whole idea in one picture.
- **[P1]** The 12,000 figure must be checked before any use (marked on the pieces).
- **[P2]** Humour about dumped bikes can read as blaming riders; the copy stays on "yours only needs a new tube".
- **[P3]** The sunken bike in the poster is faint; fine as depth, weak at feed size.

### Canon (standing exit)
- Played straight as the method asks: clean badge, bold sans, red/blue, a pill button. Not recommended; it is
  the door if you want Naaf to look like the category.

## Diversity audit (all Naaf ads)
Before (5 ads, direction only): CDS 29; every ad outcome- or proof-led, CTA "walk in", objective traffic.
After (12 ads): **CDS 57**. Angle 0.80, hook 0.73, CTA 0.74 now healthy; **gaps: format 0.31** (no video,
no carousel), **objective 0.33** (9 of 12 traffic); aesthetic 0.42 and proof 0.42 just over the line
(no photography at all). Data: `diversity.json`.

## In Figma (STUDY > Prosus), below round 2
Header 3740:2399 (-1500, 16400) · audit 3740:2451 (1620, 16400) · sheets T 3740:2523, P 3740:2603, K 3740:2840
(y 17520) · T poster 3740:2929, T story 3740:2964, P poster 3740:3047, P story 3740:3640 (y 18680) ·
K poster 3740:3848, K story 3740:3888, canon 3740:3909 (y 20720).

## Veto
Waiting for a yes or no with a reason per direction (T, P, K, canon) in `picks.json`. Round 2 picks are also still open.
