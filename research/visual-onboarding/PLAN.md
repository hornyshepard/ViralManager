# Visual onboarding: the taste game (plan, 9 Dec 2026)

Idea from VETTO.md §14: "a 2-minute game where the person picks between many references so Vetto learns their taste fast". **Dumitru accepted all 5 decisions as recommended on 9 Dec 2026** ("Yes, both", passed on by the coordinator). The picker that shows references and takes picks is one piece shared with the visual brief (figma-plugin-brief session), agreed with that session before it is written.

## What exists today (read before writing this)
- **Intake** (`engine/lib/onboarding.js`, `lib/intake.js`): at most 8 questions, then "What we understood" (6 lines; the look line says Vetto uses your logo or the platform's own style, never designs one), then "What Vetto would start with" (Brand, Content, Growth). No visual question, on purpose (plan of 24 Nov).
- **Look stage** (stage 6 of the test file, `lib/stages.js`): `source` is `found`, `picked` or `none`. `picked` already has the slot this game needs: `picked: { shown, chosen }`, plus `references`, `dos`, `donts`. Rule: "Vetto never invents a visual identity: it reads what exists, or the owner picks." Approved, it hands colours and fonts to the brand kit (`lib/stage-handoff.js`), so the pieces use them.
- **Almanac** (`lib/almanac.js`): reads only. It already shows a "Look and voice" card from the look stage and "What the team said no to" from the taste log (`lib/taste.js`).
- **MCP**: `vetto_brand_questions` / `vetto_create_brand` for intake, `vetto_save_stage` for the look stage, `vetto_almanac` to read.
- **References we hold**: Radar saves (`radar_items`: url, thumbnail, author), the Spyglass winning-ads cache (`winning-ads.json`, team-imported), the design library from `design-doomscroll` (23 projects; its screenshots are for the team's private page only, by that skill's own rules), 20+ OFL fonts in `engine/public/fonts`, the text looks (`lib/text-looks.js`).

## 1. What the game shows
- **12 pairs, then one grid.** Each screen shows two cards: "Which feels more like you?" One tap, next. A third button, "Neither", asks for one tap of why (Too loud · Too cheap · Too cold · Not us), because a no always carries a reason. The last screen is a grid of 9: "Pick the 3 you would post." About 2 minutes in all; a bar shows how much is left; it can be stopped and picked up later.
- **Each card varies on known axes**, so a pick teaches something: colour (warm/cool, muted/bright, light/dark), type (serif, sans, condensed, script, mono; quiet/loud), layout (airy/dense, centred/off-centre), picture (photo, illustration, type only; polished or raw native), energy (calm/loud), era (classic, now, retro). A pair differs on one or two axes, never all of them.
- **Where the cards come from, in this order:**
  1. **Drawn cards (default).** Built in the browser from code: a palette, a font from our own OFL fonts, a layout, with the brand's own name and the sentence from "What do you sell?" on it. No image files, no licence question, $0. This is the whole game when the brand has nothing else.
  2. **The brand's own references**, when there are any: its Radar saves and the posts the brand scan found. Shown as their thumbnail, linked to the original, only inside that brand. These rounds teach "which of the things you saved is most you".
  3. **Not used by default:** the design library screenshots (private to the team, not licensed for showing to a client) and Spyglass ads (another brand's work). They can feed a team-only round later (decision 2).
- **Licences**: fonts are OFL (licence files sit next to them); drawn cards are ours; Radar and scan thumbnails are shown as links to the original, never copied or published. Nothing from the game is ever posted.

## 2. What one pick teaches, and where it is saved
- Each pick adds a point to the winning side of each axis the pair differs on. "Neither" adds a soft minus to both, with its reason. Two pairs come back flipped (left and right swapped) to check the picks are not random; if they disagree, the profile says "not sure yet" on that axis instead of guessing.
- The result is a **taste profile**: per axis, the lean, how sure (number of picks, agreement), and the cards behind it. Written by rules, the same picks give the same profile, no Claude call.
- **Saved in three places, nothing new to learn for the reader:**
  - the raw picks and the profile in `brand_settings` (key `taste_game`, one row per play, kept, never overwritten);
  - each pick in the taste log (`taste.record`, kind `taste_game`, verdict yes or no with the reason), so "What Vetto learned" shows it like any other choice;
  - a **proposed look-stage version** with `source: "picked"`: `picked.shown` = the cards shown, `picked.chosen` = the profile in one line, `references` = the 3 grid picks, `dos` / `donts` from the strongest leans, and colours and fonts only from cards the person actually picked. The owner approves or vetoes it like any stage version.
- The almanac shows it in its existing "Look and voice" card (plus a "Taste" line with the leans), reading the look stage. No new chapter.

## 3. How it feeds the look stage and the pieces
- Approved, the look stage hands off as today: colours and fonts into the kit, so pieces are drawn in them.
- The leans become **precedents, not rules** (VETTO.md, "precedents not rules"): "picked calm over loud 7 of 8 times" reaches the prompts of ideas and production the way the taste log's nos do today.
- The type lean picks the default **text look** for new pieces (e.g. serif lean → `serif`, raw native lean → `native`); the person can still change any piece's look.
- **A brand that already has a logo and colours keeps them.** For it the game only shapes the content style (layout, picture, energy, type for words over video), never the logo or the brand colours. That keeps the 18 Nov rule: Vetto does not design an identity. Making a whole identity (§12: styles, previews, 3 Figma versions) is a separate, later skill; this game is its first step, not the identity itself.

## 4. When it is offered
- At the end of the brand onboarding, after "What Vetto would start with": one line, "Want Vetto to learn your taste? A 2-minute game." Skippable, never blocking, not one of the 8 questions.
- From the look stage (and the one "next" rule) when the look is empty and the brand has nothing to read it from.
- Again any time from Core, to play another round; the newest play is a new proposed version, the older ones stay.
- It does not touch the Start or talk pages (other sessions are working there).

## 5. The same flow in the MCP
- `vetto_taste_game` (new): returns the next pair or the grid, each card as a short description (palette hexes, font, layout, the axes) plus a **link to the same card drawn on the page**, and a play link to do the whole game in the browser.
- `vetto_taste_pick` (new): one pick (`left`, `right`, `neither` + reason), or the grid's 3. The same picks give the same profile as the page.
- The result lands with the same proposed look-stage version; Claude shows it and the person approves with `vetto_decide` as for any stage. Parity is tested: the same picks through the page and the MCP give the same steps in the step log.

## 6. Cost
- **$0 by default.** Cards are drawn in the browser from code and our fonts; thumbnails are ones we already hold; the profile is computed by rules. No model call, no generation.
- Possible later, only with an estimate and a yes: a round of the brand's own product shot in 2 styles (nano-banana-pro, about 16 pictures; the price is checked and shown before any yes, under the brand's cap). Off unless the person asks.

## 7. Test cases (`npm test`)
1. The deck: 10 fresh pairs + 2 flipped repeats; every axis appears in at least 3 fresh pairs (6 axes × 2 per pair leaves no room for 4 each); each pair differs on exactly 2 axes; the same seed gives the same deck.
2. Scoring: fixed picks → fixed profile; the two flipped pairs disagreeing → that axis says "not sure yet".
3. "Neither" without a reason is refused; with one, it reaches the taste log.
4. The profile → a look-stage body that passes `check()` for `source: "picked"`; status proposed, not approved.
5. A brand with a logo and colours: the proposal carries no colours, no logo; the kit is untouched after approval.
6. Approval hands colours and fonts to the kit only from picked cards; veto keeps the kit as it was.
7. Stopping half-way and coming back resumes at the same pair.
8. Brand isolation: one brand's picks and Radar thumbnails never appear in another brand's game, through the page or a key.
9. MCP parity: the same 12 picks + grid through `/api/v1` and the page give the same profile and the same step-log steps.
10. No paid call anywhere in the game (the spend ledger is unchanged after a full play).
11. The page passes the design detector, and works at 375 px and desktop (screenshots in the PR).
12. A drawn card never shows a font we have no licence file for.

## 8. How it is built (after a yes), small PRs into main
1. `lib/taste-game.js`: the deck, the axes, scoring, the profile → look-stage body. Tests 1-6, 10, 12. No UI.
2. The page (`/core/taste`, its own file, not Start) and routes; the offer at the end of onboarding; save and resume. Tests 7, 11.
3. The own-references round (Radar saves, scan posts). Test 8.
4. MCP tools + `/api/v1` routes. Test 9.
5. Precedents and default text look from the approved profile.

## 9. Decisions for Dumitru
1. **Pairs or grids?** *Recommend: 12 pairs, then one grid of 9 (pick 3).* Pairs are fast and each teaches one or two things; the grid at the end catches what the pairs missed.
2. **Which references by default?** *Recommend: drawn cards plus the brand's own Radar saves and scan posts.* The design library and Spyglass ads stay out of a client's game (licence and other brands' work); a team-only round can come later.
3. **Where the result lands?** *Recommend: a proposed look-stage version (`source: "picked"`) that the owner approves, read by the almanac's existing card.* No new chapter, no new stage, and nothing reaches the pieces without the owner's yes.
4. **A brand that already has a logo and colours?** *Recommend: the game shapes only the content style (layout, picture, energy, words over video) and never touches the logo or brand colours.* Making a whole identity (§12) stays a separate, later skill.
5. **When is it offered?** *Recommend: one optional line after "What Vetto would start with", and from the look stage when the look is empty.* Never one of the 8 questions, never blocking.
