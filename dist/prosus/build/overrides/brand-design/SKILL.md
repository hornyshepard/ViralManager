---
name: brand-design
description: 'Graphic and brand design that ends in Figma (logo, identity, ad creatives, statics, banners, carousels, landing designs, merch) through 8 gates, aesthetics included. Use for "make it in Figma", "design a", "a logo", "creatives in the style of X", "the batch in Figma", "check this design", "is it too generic?", "in the X aesthetic", "Y2K vibe", "a brand from scratch in an aesthetic", "what aesthetic is this", "fă-mi în Figma", "verifică designul". Not app UI or video.'
---

# Brand design

Eight gates, in order, for every graphic or brand piece that ends in Figma. This copy is the one in the Vetto plugin:
where a gate names a library you do not have on your machine, say so in one line and go on with the rest.

| The team asks | Go to |
|---|---|
| A piece or a set made in Figma: logo, identity, ad, banner, static, carousel, landing, poster, merch, brand kit | Gates 1-8 below, in order |
| A piece "in the X aesthetic", "a Y2K / 90s vibe", "make it look like 2002", "what aesthetic is this", a mood word hiding a period look ("cosy", "retro tech", "vintage"), an invented brand in an aesthetic | Gate 3, "Name the aesthetic"; the piece still takes every gate |
| A check on a piece already made: "verifică designul", "e prea generic?" | Gate 2 (the default named), Gate 7 (checks, blind critic) |
| Real examples of how studios solved something close | Gate 3, the design library fed by the separate `design-doomscroll` skill |
| A real brand's existing look | `reverse-brand-identity` first (look part); its `VISUAL.md` feeds Gate 1 |
| A website or landing page built as a working page | `vetto-studio` (its landing-page route); a static landing design in Figma stays here |

Brand-specific notes (colours, faces, kits, what is never redrawn) live in the job folder's `brand.md`, never in the
gates.

Every graphic or brand design piece goes through the same eight gates, in order. Each gate has a job, a source and a line it leaves in the
job's `filter.md`, so the team can see *why* the piece looks the way it does. A gate can be short. It is never skipped
in silence: if it does not apply, write one line saying why.

**Who wins.** The person's words in the chat, then the brand's own book, then this skill, then the libraries it
points to. The libraries are knowledge, never
rules: a list of what is typical is something to push away from, not the answer.

**The job folder.** `figma-artworks/<yyyy-mm-dd>-<brand>-<piece>/` in your work folder (`VETTO_HOME`, default
`~/Vetto`) with `filter.md` (one section per gate), `sources.md` (every material with its licence), `brand.md` (the
brand's fixed facts) and `picks.json` (the person's yes and no, with reasons). Paths under `external/` below are
optional local copies of public repositories; skip a step whose copy you do not have, and say so.

## Gate 1. Brief: what, for whom, where it lives

- The piece, the format and size, the brand, the one thing the viewer must do or remember, where it is seen
  (feed, story, billboard, tee, web).
- **Everything visual the brand already has comes first** (team decision, 24 Nov 2026): its brand book, posts, ads,
  landing page, uploads, and the brand's facts. A brand with a reverse-engineered book (`reverse-brand-identity`)
  starts from its `VISUAL.md` and `tokens.json`. Never invent a visual identity for a real brand; use what was found
  or uploaded.
- No logo, no face, no mascot unless the person asks for it.
- **A static or a carousel has a full brief in Vetto, approved by the person, before anything is made** (since 9 Dec
  2026). Save the piece (`vetto_new_piece`), then fill its brief with `vetto_piece_brief`: Vetto fills what it knows
  and gives the next question; ask it, **one at a time**, and write the answer back. The visual part needs at least 3
  references the person picked (`vetto_references`, then `vetto_reference_pick` with their words; a pasted Pinterest
  link is kept as a link), or their reason for none. When it is complete, the person's yes in their own words:
  `vetto_piece_brief` with `approve: true` and `said_by: "person"`. Until then Vetto refuses to move the piece to
  generation. A piece already made by hand and only saved afterwards passes `skip_brief` with the reason.
- An identity is not a piece in Vetto: ask **one** short question first when its brief is thin. Web pages and landing
  pages: Vetto does not make them yet; say so and offer the statics or a carousel for it.

## Gate 2. Anti-default: name the obvious pick and leave it

- Load the `antialgorithm` skill (read its `VETTO.md` first). Write in `filter.md`: "The default here is X."
- Then the **Refuse list** from impeccable (github.com/pbakaus/impeccable, `reference/craft-floor.md`, section
  Refuse): same-size icon cards, eyebrow above a heading, gradient text, decorative glass, hard offset
  shadows, emoji as icons, geometric masks in place of real cut-outs, a system font as the display voice.
- **The five looks AI design falls into** (Anthropic's `frontend-design` skill, Apache-2.0, read 1 Dec 2026). Each is
  fine when the brief or the brand book asks for it; none is a choice when it shows up on its own:
  1. warm cream ground (near #F4F1EA) + high-contrast serif display + a terracotta accent (near #D97757);
  2. near-black ground with one acid-green or vermilion accent;
  3. broadsheet: hairline rules, zero corner radius, dense newspaper columns;
  4. the card kit: identical rounded cards, one radius everywhere, the same soft grey shadow, gradient washes;
  5. template chrome: a tracked ALL-CAPS label over every heading, "A · B · C" meta lines, "WORD — fragment" labels,
     #111 standing in for black, a mono face for small labels, "→" after button text, one word of a headline picked
     out in italic, bold or colour.
  When the brand's own book sets one of these (a cream ground, say), it stays; what to watch for is the rest of the
  look arriving by habit with it (cream + serif + clay).
- **Idea first: a moment from the viewer's day, then the brand as the answer** (lesson of the blind test, 1 Dec
  2026: the best piece, a to-do list with everything crossed out and one line circled, came from the team *without*
  this skill; the skill's own pick, the app screen with a fan of cards, ranked 5 of 6). Before the plan:
  1. Write **five concrete moments** where the viewer feels the problem, each as something you could photograph or
     hold: an object, a screen, a place, a note, a time on a clock (not a feeling, not a word like "overwhelm").
     Take them from the brief, the audience profile or avatars, real comments and the brand's posts.
  2. For each, the **answer** from the brand that fits inside that moment: a real line from the product, a fact, the
     offer, said in the moment's own form (the circled line on the list, the reply in the chat).
  3. Pick the strongest. The picture is the moment; the brand comes in as the answer, not as the subject.
  4. **The product screen, the pack shot or the category's hero** (a fan of tarot cards, a phone mockup, a food
     flat-lay) is not an idea: it may be the quiet canon option, never the one you recommend.
  5. The three options start from three different moments or mechanisms, not one moment in three styles.
- **Plan first, check it, then build.** Before any frame, write a short plan in `filter.md`: 4-6 named colours with
  hex, the faces and their roles, the layout in one sentence and a rough sketch, and the one thing this piece is
  remembered by. Then ask: would a similar brief for another brand land on the same plan? Every part that would is
  changed, and `filter.md` says what changed and why. Only then build.
- Overused faces to avoid unless the brand owns them: Inter, Roboto, Open Sans, Lato, Montserrat, Arial, Helvetica,
  Fraunces, Instrument Sans/Serif, Geist. (A brand's own book beats this list: a brand face is the brand.)
- **The typical baseline**, to know what to move away from: the ui-ux-pro-max database, if you have a local copy in
  `external/ui-ux-pro-max-skill` (stdlib, safe to run):
  ```
  python3 -I external/ui-ux-pro-max-skill/src/ui-ux-pro-max/scripts/search.py "<sector, mood>" --domain style|color|typography -n 3
  python3 external/ui-ux-pro-max-skill/.claude/skills/design/scripts/logo/search.py "<sector>" --domain style|color|industry
  ```
  Whatever it returns first is, by design, the average for that sector. Say it, then go elsewhere for a reason.
  `logo/search.py "<sector>" --design-brief -p "<Name>"` prints the whole category rut in one go.
- **For a new identity or a replaced one, run impeccable's new-world method**
  (`reference/new-work-world.md` in impeccable). Read its text only; its `concept-seed` and `build-phase` steps call impeccable's own program,
  which we do not run:
  1. one sentence each: the brand's unique mechanism, the audience's real scene, its cultural home;
  2. the rut (what the category always ships) and its predictable opposite; the literal reading of the name may take
     at most one candidate;
  3. **seven** things the audience knows by heart (objects, places, rituals, notations, signage, publications), each
     with why it resonates and how it looks, spanning **at least three material families**;
  4. roll the assigned direction among them (impeccable's `concept-seed` is a paid service: use
     `random.Random(<printed seed>)` and say so), add your own top pick if the roll missed it, and keep the
     category standard as a quiet **canon** option, played straight, never recommended;
  5. give every direction the same card: thesis, palette, materials, first piece, honest risk.

## Gate 3. Real examples: how good studios solved something close

- Search the design library, filled by the `design-doomscroll` skill (a separate design-research system that feeds
  this one). The library lives in `research/design-feed/` of your work folder; the search and the tags are in that
  skill's folder:
  ```
  python3 <design-doomscroll skill dir>/scripts/feed.py search --tags <output>,<sector or move> --text "<words>"
  ```
  Use the tags in that skill's `tags.md`. If nothing fits, drop a tag or use `--min 6`. An empty library: run one
  scroll first, or look at the showcase sites the doom-scroll reads, by hand.
- Pick 2 or 3 projects. For each, write the **move worth stealing** (the principle, not the look) and how it
  translates to this brand. Never copy a project's look, mark or layout; take the reasoning.
- For ads and social pieces also look at what already works in the category: an ads library you have access to
  (the Meta Ad Library is free; Spyglass if you have its MCP), longest-running ads first.
- **Name the aesthetic, then use it by parts.**
  - When a direction leans on a period or a look ("Y2K", "90s", "retro tech", "cosy"), find its exact name (an
    aesthetics wiki, a dated design source), not just the decade: "Y2K" covers several looks with different palettes
    and audiences. Write the name and its source in `filter.md`. A precise, dated source beats a decade filter.
  - Take parts, not the whole costume: say which parts come from which aesthetic (style from A, layout from B,
    palette from C).
  - Check how it reads today before betting on it: a look that has reached mass retail reads late.
  - Name the one move that would tip it into costume, and keep it out; name its nearest neighbour look and how yours
    differs, so it does not slide into the wrong one.

## Gate 4. Craft rules for this format

- **Sizes and safe zones** (banners, social, display ads): the `ad-creative` skill's `references/platform-specs.md`,
  or `external/ui-ux-pro-max-skill/.claude/skills/banner-design/references/banner-sizes-and-styles.md` if you have it.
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
  sign).
- **Native look stays an option** on organic social: about 90% of content uses native TikTok or Instagram text on
  purpose. Do not "design it up" to look less average.
- **A website or landing page built as HTML** (animated, working): the `vetto-studio` skill's landing-page route
  (`references/page.md`). These gates still apply to its look.
- For app or product-UI pieces only: `external/boardui/AGENTS.md` as a model of strict token wording (its SaaS look is
  itself a default for brand pieces).

## Gate 5. Materials, with the licence written down

Every material goes into `sources.md` with link, author, licence and the attribution line if one is needed. No
material without a known licence. Nothing paid without the cost and a yes.

| Need | First choice | Notes |
|---|---|---|
| Fonts | The **fontpool** MCP to look (2,168 families: Fontshare, Fontsource, Google, with the foundry's own description), then a family that **Figma hosts** to build | See "Fonts: choose wide, build with what Figma has" below. |
| Photos, illustrations, audio | Openverse (commands in `materials.md`) | Filter to commercial + modification; keep the attribution. |
| Icons, illustrations | Icons8 (through Lunacy or icons8.com) | Free use only with a visible link to icons8.com in the work; for ads that usually means skip or pay. Ask first. |
| Web components, landing sections | 21st.dev, canvasui.dev, BoardUI, bencho (see `materials.md`) | Only for landing pages or motion built as HTML. canvas-ui: Commons Clause, use inside a site, never resell. |
| Generated pictures | nano-banana-pro on Cloudflare, on your own key (`vetto-studio`) | Paid: show the cost and wait for a yes. |
| Brand assets | the brand's own files | A brand face, mascot or logo only on request. |
| Period references | public galleries and archives | Reference only. Never a material in the piece and never an input image for a paid generation; credit the original creators if a reference is shown to anyone. |

**Fonts: choose wide, build with what Figma has** (tested 1 Dec 2026):
- The official Figma MCP runs in Figma's cloud and sees only the fonts Figma hosts: 1,938 families (the Google
  catalogue and a few more). It sees **no Mac fonts and no Fontshare
  faces** (Satoshi, Clash Display, General Sans, Switzer, Cabinet Grotesk, Helvetica Neue, Rockwell, Didot: no).
  Check a family with `figma.listAvailableFontsAsync()` through `use_figma` before planning around it.
- So: search with fontpool (`search`, then read the foundry's description), and prefer a family Figma hosts. It
  works on the first route and for anyone who opens the file.
- A face Figma does not host (a Fontshare face, a system font, a brand's own file) is used only when it is the
  reason the piece works, or it is the brand's. Then it is installed on your machine, built through the **DesignAgent
  route** (the desktop plugin sees installed fonts), and the caption says that every person who opens the file needs
  it installed, or they see a missing font. Fontshare's licence (ITF FFL) allows ads, social, print and logos, but
  each person downloads their own copy from fontshare.com: never pass the files on.
- The exact brand font beats every rule above.

**Photos: whose, and how many** (after taste-skill's photo rules, MIT, read 1 Dec 2026; real objects in every slot,
never placeholders):
1. **The brand's own pictures first**: its posts, site, packaging, uploads. Each one named in `sources.md`.
2. **Free library pictures** (Openverse, Wikimedia Commons, CC0 first) are someone else's place, so they fill
   **detail and object slots**: hands, tools, food, materials, objects cut out. Never the brand's shop, room, product
   or a recognisable person, and at most **1 in 3** of a piece's pictures when the brand has its own. When the brand
   has none, say so in the caption and the piece may run on library objects.
3. **Generated pictures** only after the person said the brief was understood, with the cost and a yes.
4. **Nothing** before a near fit: type alone or a flat colour, never a picture of the wrong thing, never an empty
   slot shown to the team.
Every picture is looked at full size before it goes in: soft, grainy, a readable logo of another brand, a
recognisable face without a release all mean out. When the brand needs its own shoot, add the shot list to the
caption: the place from the door, the counter or bench, three products on one surface, hands at work, one detail;
phone 1x lens, window light, no flash, no filter, upright and wide.

## Gate 6. Build in Figma

- Editable layers and live text, never screenshots. Build in a Figma team where you have an edit seat (a view seat
  cannot write).
- **First route: the official Figma MCP.** Check it with `whoami`. Build each frame as one SVG (text as SVG
  `<text>` with the font's family or PostScript name, pictures as `data:` URIs), then `upload_assets` with
  `currentPageId` and POST the SVG as multipart (`type=image/svg+xml`, an ASCII filename). It lands as an editable
  frame with live text in the right Google fonts, works on any page of any file, and has no first-load font bug.
  Name layers and fix weights afterwards with `use_figma` (load the `figma-use` skill before every `use_figma`).
  Upload URLs are single-use: on a 404, ask for a fresh one.
- **Second route: the DesignAgent bridge** (`mcp__plugin_designagent_designagent__*`), only when the official MCP is
  not signed in, for small edits, or when the piece needs a font installed on your machine that Figma does not host
  (Gate 5, fonts). Call `status` right before every write: it follows the Figma window where the
  plugin was last started, so with the plugin open in two files it writes into the wrong one. Its quirks: SVG `<text>`
  for fonts (plain HTML text lands in Inter), at most 50 ops a batch, clone rather than create with x/y. It cannot
  make pages.
- **A project with no page yet gets a new page** (`figma.createPage()` through `use_figma`; check
  `figma.root.children` first) and everything for it goes there. Inside a page, place new frames in a free slot near
  the centre of the other frames with 2000 px clear around, never far off and never on top of other frames, then
  tell the person where. Name frames `<brand> · <piece> · option A|B|C`.
- A brand that has a kit file in Figma (`<Brand> · Kit`) is built from what the kit holds (variables,
  text styles, format frames), not from hand-typed values.
- Put the three options side by side, each with a one-line caption: "The usual pick here is X. This goes to Y because
  <a fact about this brand, audience, past results or the reference>."

## Gate 7. Checks before the team sees it

**First, the automatic check on every option in Figma** (free, read-only in Figma): `vetto_piece_check` with the
frame's `node` gives a reader; run it with the Figma MCP's `use_figma`, then `vetto_piece_check` again with `spec` =
what it returned. It checks fonts (missing, silent Inter, outside the kit), contrast, white words over pictures with a
fade or outline, one paint per element, the format's safe zone, cut or stacked text, big black blocks, an accent colour
used as the ground, face/logo/mascot without a tick, visible guides, copy, facts (amounts, "up to", features not built)
and the export weight, with the brand's facts Vetto holds. Fix every fail before the person sees the piece. With no
piece in Vetto, read every option back with `use_figma` and check the same by eye.

Then run `checklist.md` (in this folder) on every option and write the result in `filter.md`. A failed check is fixed,
not explained. Look at renders made with the **real fonts** (headless Chrome with `@font-face`: `scripts/preview.py`); antialgorithm's `check.py` falls back to Helvetica for fonts it does not know, so its
overflow warnings are then false.

Then a short critique per option in impeccable's shape (`reference/critique.md`): a design-specificity verdict
(authored for this brand, or interchangeable?), 2 things that work, and issues tagged P0 to P3 with the fix.

**A blind critic before any recommendation.** You are the worst judge of your own options: you know why you made
them. Once the options pass the checks, render each as a PNG at full size, name them 1-3 in a random order, and start
a **fresh agent** with `blind-critic.md` (in this folder): it sees only the brief and the PNGs, never `filter.md`, the
captions or your reasoning. It scores and ranks them. Fix what it calls the biggest weakness when the fix is quick.
Recommend its first pick; if you disagree, show both picks to the team and say why in one line. Save its answer as
`critic.md` in the job folder.

**Creative diversity** (once the brand has 10 or more ad pieces): look at all of them, not only this round, and say
which of angle, hook, CTA, format, objective, picture type, person and offer barely vary. Do it **before** a round, to
choose what the new pieces must vary, and after, to show the change; the gaps become the next round's brief.

## Gate 8. Veto

- Show the three options (Figma link and frame names) with their caption lines. Ask for a yes or no **with a reason**.
- Record every answer in the job's `picks.json`: `{"option":"B","verdict":"no","reason":"...","by":"<name>","date":"..."}`.
  A "no" with its reason is the most useful thing the job produces: read past `picks.json` files in
  `figma-artworks/*/` at Gate 2 of the next job.
- **Turn the round's corrections into rules** (after Emil Kowalski's `learn-taste`, MIT, read 1 Dec 2026). At the end
  of a round, read the whole conversation and list every sign of taste: a "no" with its reason, a "smaller... still
  too big... ok" (record where it landed, not the steps), an option picked over another, a frame the team changed or
  deleted by hand in Figma, a non-obvious choice the team confirmed. For each: the exact words, what was made, what
  was wanted.
  - Keep only what would repeat on a **different** piece; one campaign's colour or one headline is not a rule.
  - Check the brand's notes and this skill first: if a rule already says it, it failed, so propose it stricter (a
    number, a never), not a second copy. If it contradicts, show both and the person picks.
  - **Never invent the why.** With no reason given, write a guess marked *inferred* and ask.
  - **A check beats a sentence:** when a break can be found by reading the Figma layers (a font, a hex, a size, a
    position), write it as a check to run at Gate 7 next time, as well as the sentence.
  - Show the list and stop. Write only what the person approves, where it belongs (the brand's `brand.md`, the job).
- If a reason turns out to be a lasting preference, say so and propose where to keep it; do not save it on your own.

## Save the piece in Vetto (with a brand in Vetto)

Each piece asked for (one static, one carousel, one landing design) is one piece in Vetto; its options are its files.
The Figma frames stay in Figma; Vetto keeps the links.

| When | Vetto MCP tool |
|---|---|
| Gate 1, the piece saved | `vetto_new_piece`: `kind` static, carousel or story; `made_in: figma`, `made_with: brand-design`; the batch or a `subject`; the idea as `script` |
| Gate 1, the brief | `vetto_piece_brief` one answer at a time; references with `vetto_references` / `vetto_reference_pick`; then `approve: true` with the person's words and `said_by: "person"` |
| Gate 3/5, material or a reference picked | `vetto_piece_files` (role `reference`), `vetto_piece_state` `reference_found` |
| Gate 5, a generated picture (paid) | through `vetto-studio`: `studio.py new ... --brand SLUG --piece pc_...`, so the call and its cost land on this piece |
| Gate 6, the options built | `vetto_piece_files` with each frame's Figma link, then `vetto_piece_state` `generated` |
| Gate 8, the person's yes | `vetto_piece_state` `approved` with `words`, what they said, quoted, and `said_by: "person"` (only a person approves; without it the approval is only proposed) |

### A Figma job from Vetto

When the team pressed "Make it in Figma" on a piece (or asked for it in the chat: `vetto_figma_job_make`), the work
waits in Vetto as a Figma job. `vetto_figma_jobs` lists them; `vetto_figma_jobs` with `id` and `take: true` takes one
(ask which Figma file when it has none) and gives its approved brief, the approved look, the pictures and `figma_code`. Run
`figma_code` with `use_figma` on that file (load `figma-use` first): it adds the brand's kit as styles and places the frames on
the job's page, with the same code as the Vetto plugin for Figma, so the plugin's Send and Check know them. Then go
through Gates 5-7 on those frames, never on a new layout of your own, and end with `vetto_figma_job_done` and the frames'
links: it links them to the piece and moves it to generated. Gate 8 stays the person's.

Without a brand in Vetto or without the Vetto MCP, say plainly that the piece is not saved in Vetto and why, and how
to save it once there is one (the tools above). Never end a job without saying the piece's state or that it is not
saved.

## What this skill never does

- Pay, sign up, log in or download from an unknown source without a yes (21st.dev login is the user's own step).
- Run code from `external/` other than the stdlib search scripts named above. impeccable's detector downloads a binary
  on first run: ask before using it, and it only reads HTML/CSS, not Figma.
- Copy another studio's work, or redraw a photo reference as vector art.
- Publish or post anything.
