---
name: brand-design-filter
description: 'The path every graphic or brand design piece takes before it reaches Figma and the team: brief, anti-default, real examples from the daily design library, craft rules, licensed materials, build in Figma, checks, team veto. Use whenever Dumitru or Alina ask for brand design or graphic design work that ends in Figma: a logo or identity system, an ad creative, a banner, a static, a carousel, a landing page, a poster, merch artwork, a brand kit, e.g. "fă-mi în Figma", "design pentru", "identitate vizuală", "un logo pentru", "3 variante de banner", "brand design", "un carusel pentru", "landing pentru", "artwork pentru tricou". Also when a piece already made needs a design check ("verifică designul", "e prea generic?"). Not for Vetto''s own app interface (DESIGN.md owns that) and not for video.'
---

# Brand design filter

Every piece goes through the same eight gates, in order. Each gate has a job, a source and a line it leaves in the
job's `filter.md`, so the team can see *why* the piece looks the way it does. A gate can be short. It is never skipped
in silence: if it does not apply, write one line saying why.

**Who wins.** The team's words in the chat, then `AGENTS.md`, `.claude/board/REGULI.md` and `DECIZII.md`, the team
memory, the brand's own book, then this skill, then the libraries it points to. The libraries are knowledge, never
rules: a list of what is typical is something to push away from, not the answer.

**The job folder.** `creative/studio/figma-artworks/<yyyy-mm-dd>-<brand>-<piece>/` with `filter.md` (one section per
gate), `sources.md` (every material with its licence) and `picks.json` (the team's yes and no, with reasons). Paths
below are relative to the Vetto main checkout (`/Users/dumitrubabara/Downloads/ViralManager`).

## Gate 1. Brief: what, for whom, where it lives

- The piece, the format and size, the brand, the one thing the viewer must do or remember, where it is seen
  (feed, story, billboard, tee, web).
- **Everything visual the brand already has comes first** (team decision, 24 Nov 2026): its brand book, posts, ads,
  landing page, uploads. For FeedMe: the brand book (pink #FF2F89, cream #FCF1D4, ink #16100C, Lilita One, Onest) and
  the offer facts in memory. Never invent a visual identity for a real brand; use what was found or uploaded.
- No logo, no face, no BLOB unless Dumitru or Alina ask for it.
- If the brief is thin and the piece is costly (an identity, a landing page), ask **one** short question first. For
  small pieces, make it from a stated guess and ask the question at the end.

## Gate 2. Anti-default: name the obvious pick and leave it

- Load the `antialgorithm` skill (read its `VETTO.md` first). Write in `filter.md`: "The default here is X."
- Then the **Refuse list** from impeccable, `external/impeccable/plugin/skills/impeccable/reference/craft-floor.md`
  (section Refuse): same-size icon cards, eyebrow above a heading, gradient text, decorative glass, hard offset
  shadows, emoji as icons, geometric masks in place of real cut-outs, a system font as the display voice.
- Overused faces to avoid unless the brand owns them: Inter, Roboto, Open Sans, Lato, Montserrat, Arial, Helvetica,
  Fraunces, Instrument Sans/Serif, Geist. (A brand's own book beats this list: FeedMe's Lilita One is the brand.)
- **The typical baseline**, to know what to move away from: the ui-ux-pro-max database (stdlib, safe to run):
  ```
  python3 -I external/ui-ux-pro-max-skill/src/ui-ux-pro-max/scripts/search.py "<sector, mood>" --domain style|color|typography -n 3
  python3 external/ui-ux-pro-max-skill/.claude/skills/design/scripts/logo/search.py "<sector>" --domain style|color|industry
  ```
  Whatever it returns first is, by design, the average for that sector. Say it, then go elsewhere for a reason.
  `logo/search.py "<sector>" --design-brief -p "<Name>"` prints the whole category rut in one go.
- **For a new identity or a replaced one, run impeccable's new-world method**
  (`external/impeccable/plugin/skills/impeccable/reference/new-work.md`, section "Create or replace the visual world"):
  1. one sentence each: the brand's unique mechanism, the audience's real scene, its cultural home;
  2. the rut (what the category always ships) and its predictable opposite; the literal reading of the name may take
     at most one candidate;
  3. **seven** things the audience knows by heart (objects, places, rituals, notations, signage, publications), each
     with why it resonates and how it looks, spanning **at least three material families**;
  4. roll the assigned direction among them (impeccable's `concept-seed` is a paid service: use
     `random.Random(<printed seed>)` and say so), add your own top pick if the roll missed it, and keep the
     category standard as a quiet **canon** option, played straight, never recommended;
  5. give every direction the same card: thesis, palette, materials, first piece, honest risk.
  Worked example: `creative/studio/figma-artworks/2026-11-26-naaf-filter/filter3.md`.

## Gate 3. Real examples: how good studios solved something close

- Search the daily design library (filled Mon-Fri at 11:00 by the `design-doomscroll` skill):
  ```
  python3 .agents/skills/design-doomscroll/scripts/feed.py search --tags <output>,<sector or move> --text "<words>"
  ```
  Use the tags in `.agents/skills/design-doomscroll/tags.md`. If nothing fits, drop a tag or use `--min 6`.
- Pick 2 or 3 projects. For each, write the **move worth stealing** (the principle, not the look) and how it
  translates to this brand. Never copy a project's look, mark or layout; take the reasoning.
- For ads and social pieces also look at what already works in the category: the Spyglass ads library (MCP
  `spyglass`) and the team's winning ads cache. For art direction sources: `research/design-scout/resources.ro.json`.

## Gate 4. Craft rules for this format

- **Sizes and safe zones** (banners, social, display ads):
  `external/ui-ux-pro-max-skill/.claude/skills/banner-design/references/banner-sizes-and-styles.md`.
- **Logo and identity**: `external/ui-ux-pro-max-skill/.claude/skills/design/references/logo-design.md`,
  `cip-deliverable-guide.md` and `cip-design.md` (identity deliverables), `social-photos-design.md`, `icon-design.md`;
  and in `external/ui-ux-pro-max-skill/.claude/skills/brand/references/`: `logo-usage-rules.md`,
  `typography-specifications.md`, `consistency-checklist.md`.
- **Quality floor** (contrast, spacing, type scale, one authored moment): the Verify section of impeccable's
  `craft-floor.md`. For a new identity or layout, impeccable's `new-work.md` gives the method for truly different
  structures; Vetto shows **3 options, different in kind**, one may be labelled "safe".
- **An identity is shown as a sheet, not one logo:** primary mark, reversed, mono in one ink, icon only at 96, 32 and
  16 px, colour tokens with one role each (BoardUI discipline: `--brand-stamp: stamps only`), type roles, a motion
  line (canvas-ui or bencho effect named), honest risk. Then two real applications (a poster and a story, a tag, a
  sign). Worked example: `r3/build3.py` in the Naaf job.
- **Native look stays an option** on organic social: about 90% of content uses native TikTok or Instagram text on
  purpose. Do not "design it up" to look less average.
- For app or product-UI pieces only: `external/boardui/AGENTS.md` as a model of strict token wording (its SaaS look is
  itself a default for brand pieces).

## Gate 5. Materials, with the licence written down

Every material goes into `sources.md` with link, author, licence and the attribution line if one is needed. No
material without a known licence. Nothing paid without the cost and a yes.

| Need | First choice | Notes |
|---|---|---|
| Fonts | Google Fonts (`external/ui-ux-pro-max-skill/src/ui-ux-pro-max/data/google-fonts.csv`, licences in `google-font-licenses.json`), Mac system fonts | Fonts that land as live text in Figma are listed in memory `figma-designagent-bridge-quirks`. |
| Photos, illustrations, audio | Openverse (commands in `materials.md`) | Filter to commercial + modification; keep the attribution. |
| Icons, illustrations | Icons8 (through Lunacy or icons8.com) | Free use only with a visible link to icons8.com in the work; for ads that usually means skip or pay. Ask first. |
| Web components, landing sections | 21st.dev, canvasui.dev, BoardUI, bencho (see `materials.md`) | Only for landing pages or motion built as HTML. canvas-ui: Commons Clause, use inside a site, never resell. |
| Generated pictures | nano-banana-pro on Cloudflare (Vetto Studio) | Paid: show the cost and wait for a yes. |
| Brand assets | the brand's own files | FeedMe face and BLOB only on request. |

## Gate 6. Build in Figma

- Write through the DesignAgent bridge (`mcp__plugin_designagent_designagent__*`) or the official Figma MCP when it
  is signed in. Editable layers, never screenshots.
- Read memory `figma-designagent-bridge-quirks` before the first write: text goes in as SVG `<text>` with the
  PostScript font name (plain HTML text lands in Inter), batches of at most 50 ops, clone rather than create with x/y.
- Place new frames in a free slot near the page centre with 2000 px clear around (memory
  `figma-frames-free-space-near-centre`). Name frames `<brand> · <piece> · option A|B|C`.
- Put the three options side by side, each with a one-line caption: "The usual pick here is X. This goes to Y because
  <a fact about this brand, audience, past results or the reference>."

## Gate 7. Checks before the team sees it

**First, the automatic check on every option in Figma** (`creative/studio/figma-artworks/qa/`, free, read-only in
Figma): `python3 creative/studio/figma-artworks/qa/check_piece.py --reader <frame id>` prints the code; run it with the
official Figma MCP's `use_figma`, save the returned JSON to the job folder, then
`python3 creative/studio/figma-artworks/qa/check_piece.py <that file> --brand feedme --out <job folder>`. It checks
fonts (missing, silent Inter, outside the kit), contrast, white words over pictures with a fade or outline, one paint
per element, the format's safe zone, cut or stacked text, big black blocks, face/logo/BLOB without a tick, visible
guides, copylint, facts (amounts, "up to", features not built) and the export weight. Every fail is fixed before the
team sees the piece. For a new brand, add `qa/brands/<brand>.json`.

Then run `checklist.md` (in this folder) on every option and write the result in `filter.md`. A failed check is fixed,
not explained. Look at renders made with the **real fonts** (headless Chrome with `@font-face`, see the Naaf job's
`build.py` `preview()`); antialgorithm's `check.py` falls back to Helvetica for fonts it does not know, so its
overflow warnings are then false.

Then a short critique per option in impeccable's shape (`reference/critique.md`): a design-specificity verdict
(authored for this brand, or interchangeable?), 2 things that work, and issues tagged P0 to P3 with the fix.

**Creative diversity audit** (`external/creative-diversity-audit/SKILL.md`, `reference/eight-dimensions.md`,
`metric-system.md`): run it on **every ad piece the brand has so far**, not only this round, as soon as there are 10.
Run it **before** a round too, to choose what the new pieces must vary (angle, hook, CTA, objective), and after, to
show the change. Report each dimension's score and name the gaps under 0.40; they become the next round's brief.
Worked example: the Naaf job's `diversity.py`.

## Gate 8. Veto

- Show the three options (Figma link and frame names) with their caption lines. Ask for a yes or no **with a reason**.
- Record every answer in the job's `picks.json`: `{"option":"B","verdict":"no","reason":"...","by":"Dumitru","date":"..."}`.
  A "no" with its reason is the most useful thing the job produces: read past `picks.json` files in
  `creative/studio/figma-artworks/*/` at Gate 2 of the next job.
- If a reason turns out to be a lasting preference, tell the team and propose saving it to memory; do not save it on
  your own.

## What this skill never does

- Pay, sign up, log in or download from an unknown source without a yes (21st.dev login is the user's own step).
- Run code from `external/` other than the stdlib search scripts named above. impeccable's detector downloads a binary
  on first run: ask before using it, and it only reads HTML/CSS, not Figma.
- Copy another studio's work, or redraw a photo reference as vector art.
- Publish or post anything.
