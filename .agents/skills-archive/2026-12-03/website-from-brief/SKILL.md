---
name: website-from-brief
description: Make an animated one-page website (landing page) for a brand from a short brief, the way the team made Mareel and Sixteen on 26 Nov 2026 - one living image, two colours and an accent, huge tight titles, a staged entrance, one loop - delivered as a working HTML page (an Artifact) and, when asked, as a static copy with live text in Figma. Use whenever someone asks for a website, landing page, site for a brand, "fă un site", "landing pentru", "pagina de prezentare", "website animat", "ca pe motionsites", or a page to test an offer.
---

# Website from a brief

The recipe comes from reading six free motionsites.ai builds (Prisma, Health Portal, Aura, Innovation, Portfolio
Cosmic, USD Halo) and two pages made on it for invented brands: `examples/mareel.html` (night swims, dark sea that
lights up under the pointer) and `examples/sixteen.html` (a light meter app, an exposure dial that turns). Read one of
them before writing (`vetto_skill` name website-from-brief, file examples/sixteen.html).

## 1. Brief (ask, in a few short questions, only what you do not know)

What the brand sells and to whom, the one action the page wants (download, buy, sign up, book), the brand's colours
and fonts if it has them (the brand book is knowledge, not a rule), and what the team already said no to.

## 2. The recipe

- **One living image** at the top: something that moves or answers the pointer and belongs to this brand only
  (Mareel's sea, Sixteen's dial). Not a stock hero, not a gradient blob.
- **Two colours and one accent.** One paint per element; colour may flow along a shape but never splits into stripes.
  No black accents. Words over a picture or glass are white with good contrast, in light mode too.
- **Huge, tight titles** in one voice, a second type voice for small labels (two families at most).
- **Staged entrance**: elements come in about 0.2 s apart, ease `cubic-bezier(.16,1,.3,1)`, moves of 20-24 px, once.
  One loop on the whole page, no more. Respect `prefers-reduced-motion`.
- **Inset rounded containers** (bento 7/5 or 8/4), real content in each (a table, a log, plans with prices), not filler.
- **Exact copy**: the brand's own words, numbers only from the brief (anything else marked illustrative).
- Before you pick the concept, run the `antialgorithm` skill: name the obvious page first, then move away from it with
  a reason from the brand, audience or results.

## 3. Build

One HTML file, no build step, fonts from Google Fonts. Works at phone width (16 px side gutter, no sideways scroll).
Publish it as a private Artifact when the app has them, or send the file. The team decides; record every yes and no
with its reason.

## 4. Static copy in Figma (when asked)

Mark boxes with `data-fig="box"` and drawings with `svg[data-fig="svg"]`, add a `?dump#still` mode that writes the
layout into `<pre id="dump">` with entrance transitions switched off (or text exports at opacity 0), save the page
from the browser, then:

    python3 scripts/build_static_generic.py dom.html out.html [--shift "Family=0.18"]

and import `out.html` with the Figma tools you have (DesignAgent `html_to_design`, which draws Inter only; or the
official Figma MCP). Put the frame in free space near the centre of the page, never on top of other frames.
Known: Figma draws some 500 weights as regular; centred SVG text must be placed from its left edge.
