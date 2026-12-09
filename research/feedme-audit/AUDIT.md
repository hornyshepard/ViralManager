# FeedMe audit, 9 Dec 2026

What is left of FeedMe (brand 1) and of food examples in the shipped code, the MCP, the plugin build, the skills and the
`system/` docs, after the phase 6 cleanup (PRs 336-358). Asked by Dumitru on 9 Dec 2026 (VETTO.md §15: "everything
written only for FeedMe or food goes").

Source: `origin/main` at `23ccb2de` (PR 366). Line numbers are from that commit. Searched for `FeedMe`, `feedme`,
`Feed Me`, `FEEDME`, `feedmeplzthanks`, `FMPT2`, `Hongry`, `Fred May`, `Frank Mey`, the team's names, and the food words
`food, meal, dinner, lunch, restaurant, pizza, burger, hungry, fridge, snack, takeaway, delivery` (whole words, any case).

The groups:
- **A · Keep**: brand 1's own data, its migration, or a name kept only to read old rows and files.
- **B · Remove or make generic**: written as if FeedMe were the only brand.
- **C · Food without the name**: an example or default that assumes every brand sells food.

"Done" means the cleanup PR of this audit (branch `claude/feedme-audit-ecf1f7`) changes it. "Later" means a PR of its
own, with the reason.

## Summary

- The leftover allow list (`engine/test/leftover-allow.json`) goes from **49 to 26 entries**. Every entry left is group A.
- The leftover test now also scans `engine/server.js` and `engine/package.json`, which it skipped: `server.js` printed
  "FeedMe Engine is running" and named Dumitru in a hint, and the package was called `feedme-engine`.
- A new check, `engine/test/leftover-food.test.js` with `leftover-food-allow.json` (21 entries), catches food words in
  `engine/lib`, `engine/routes`, `engine/public`, `engine/scripts`, `engine/server.js`, the MCP server and its skills.
  Each entry left says why it stays (a feature that acts only when a piece shows food, a detector, old stored text, or a
  note of what happened) and only goes down, like the other list.
- Brand 1 keeps its data, names, pages and the prompts that make its content. What it sees change: the console line of
  a local start ("Vetto engine is running"), the voice files' new tag (the engine reads both spellings), neutral
  placeholders and demo answers, and two category labels of the video analysis (`anatomy.js`: "something you want now",
  "bundle deal"), which describe other people's videos, not brand 1's.
- Not touched (held by other sessions): `engine/lib/talk.js`, `engine/routes/flows.js` (Start / talk pages,
  start-attachments), `vetto_goal_number` in `tools/vetto-mcp/server.mjs` and its copy (strategy-research).

## A · Keep (brand 1's data, migration, compatibility)

| Where | What | Why it stays |
|---|---|---|
| `engine/lib/brand.js:10-11` | `FEEDME_BRAND_ID = 1` and its comment | brand 1's id; every row made before brands is its own |
| `engine/lib/brand-migrate.js:5-283` (12 lines) | creates brand 1 (`feedme`, `FeedMe`, `Europe/Amsterdam`), makes the first people its members, its check | the migration of the live database; permanent |
| `engine/lib/legacy-names.js:8-11` | `more-feedme`, `feedme_rewrite`, `feedme_version`, `why_for_feedme`; now also `feedme-words:` | read only, so old rows, voice files and open pages keep working |
| `engine/lib/onboarding.js:17, 23, 39` | brand 1 marked onboarded | it predates onboarding |
| `engine/lib/scheduler.js:16, 29` | brand 1 falls back to the old global settings | its settings were global before brands |
| `engine/lib/db.js:7, 351-379` | brand 1's rulebook seed (colours, typefaces, "Stop scrolling. Just eat.", offer and audience rows), `tidyRulebook`, `softenRedLines` | seeded only when brand 1 has no rulebook; its data. Moving it into `scripts/brand1-kit.js` is a possible later PR, no behaviour change |
| `engine/lib/db.js` users seed (Dumitru, Alina) | the first admin and editor of brand 1 | allow-list entry, slice PR4 |
| `engine/lib/doctor.js:201` | `@feedme/provider-cloudflare` | the npm scope of the Hypit Provider package; renamed only with that package |
| `engine/public/feedme/face.svg` | brand 1's logo | its file |
| `engine/scripts/brand1-kit.js`, `brand1-import.js`, `brand1-accounts.json` | brand 1's kit, importer and accounts | the one place its words may live (skipped by both checks) |
| `engine/lib/brandview.js:118-127` | regexes for "any food app", "any restaurant", "every food brand" | they label stored suggestions written before brands |
| `engine/lib/brand-context.js`, `engine/test/as-feedme.js` and all of `engine/test/` | tests use brand 1 as their fixture | tests are not shipped; brand 1 is the realistic case |
| `engine/vendor-src/rem/README.md:34-35`, `vetto-patch.diff:14-15` | why REM searches the slug and not the site title "Feed Me" | a record of the patch; the code is generic |
| `€`, `EUR`, `NL`, `Netherlands`, `Amsterdam` entries of the allow list | currency formatters, font metrics, intake country data | data, not a brand word |
| `engine/public/vendor/hazeglow/core.js` `BLOB` | the shader's blob shape | vendored, not the mascot |
| `dist/prosus/build/banned.json`, `replace.json`, `edits/*.json` | the leak check and the rewrites that strip FeedMe, Hongry Royalty and the characters from the Prosus plugin | they exist to remove the names; they must name them |
| `.agents/skills/brand-design/examples/feedme.md` | brand 1's worked brand note | a per-brand example file, the pattern `examples/<brand>.md`; stripped from the plugin |
| `.agents/skills/ad-ladder/data/ladder.json:6, 773, 2856, 3087, 3212`, `references/framework.md:69-227`, `references/sources/trend-jacking.md:156-161`, `post-analysis-brief.md:62` | Hongry Royalty as the worked example of test 1 | the team's own test brand, now a brand of its own in Vetto; `dist/prosus/build/edits/ad-ladder.json` and `replace.json` swap it for the plugin |
| `.agents/skills/research-market-brand/SKILL.md:38, 55`, `TESTS.md:9, 18`, `vetto-tests/SKILL.md:3` | Hongry Royalty, Nine of Cups, Toqi as the team's tests | same: the team's brands, rewritten for the plugin |
| `.agents/skills/character-swap/*`, `vetto-studio/*`, `research-culture-audience/*`, `antialgorithm/VETTO.md:31`, `brand-design/checklist.md:50` | Frank Mey and Fred May | the team's two AI characters (`system/characters/`); a brand may have its own; the plugin build rewrites them |
| `.agents/skills/character-swap/*:53, 6, 44` | the git tag `feedme-legacy-2026-11` | a tag name |
| `.agents/skills/design-doomscroll/tags.md:23` | old entries tagged `fit-feedme` | stored history; new entries use `fit-brand` |
| `.agents/skills/ad-ladder/references/craft-notes.md:3-23` | says which archived notes are FeedMe-only | a reading guide that keeps FeedMe out of other brands |
| `tools/vetto-mcp/README.md:59-63` | "Pizza Nonna" walkthrough | an invented brand, named as such: an example of one brand, not an assumption about all |
| `tools/vetto-mcp/skill/SKILL.md:28` | "A new brand (a restaurant, a shop, an app)" | a restaurant among other kinds |

## B · Remove or make generic

| Where | What | Done / later |
|---|---|---|
| `engine/lib/board.js:94-98` | the five angles (Cringe, Dark humour, Fun, PS2 / Y2K nostalgia, This vs that) written in the board's code | **Done**: moved to `BRAND1_BOARD_ANGLES` in `scripts/brand1-kit.js`; the board still seeds them for brand 1 once, as before. A new brand starts with none |
| `engine/lib/voice.js:9, 90` | the word-timing tag `feedme-words:` | **Done**: the engine and the Hypit Provider (`production/hypit/packages/provider-cloudflare/src/speech.js:14, 96`) use `vetto-words:`; the engine still reads the old tag (`legacy-names.js OLD.wordsTag`). New test in `test/voice.test.js` |
| `engine/server.js:93, 143, 147, 153` | "FeedMe Engine could not start / is running", "npm run password -- Dumitru", "more-feedme" in a comment | **Done**: "Vetto engine", `<name>`; `server.js` added to the leftover check |
| `engine/package.json:2, 5`, `package-lock.json` | `feedme-engine`, "FeedMe Engine: radar, brand brain, gates, lab and publish in one local web app" | **Done**: `vetto-engine`, a Vetto description; added to the leftover check |
| `engine/lib/links.js:5, 34, 65`, `engine/routes/links.js:68` | example codes `tt_fmpt2_bio`, `tt_fmpt2_p3v1`, `fmpt2` (FeedMe's account) | **Done**: `tt_brand_bio` |
| `engine/lib/db.js:190, 235` | comments "what only FeedMe has", "FeedMe's rulebook" | **Done**: "the brand", "brand 1's" |
| `engine/lib/brand-context.js:31` | comment names `test/as-feedme.js` | **Done** |
| `engine/lib/prompts/README.md:10` | "Make it more FeedMe" (renamed in R5) | **Done**: "Make it more <brand>" |
| `engine/scripts/*.js` (14 files: archive-old-saves, audience-context, audit-ui, board-to-numbers, brand-apply, brand-summaries, brands-refuse-rollback, link-emails, method-tests, password, precedents, radar-relabel, relevel, tiles-gray) | `--brand feedme` as the usage example; "Dumitru's yes", "Alina's iPhone" | **Done**: `--brand <slug>`, "the brand owner's yes"; 22 allow-list entries gone |
| `tools/vetto-mcp/skill/lens/SKILL.md:3` | trigger example "what's trending for FeedMe" | **Done**: "for my brand" |
| `tools/vetto-mcp/server.mjs:291`, `dist/prosus/plugin/mcp/server.mjs:291`, `tools/vetto-mcp/README.md:109` | `vetto_goal_number`: "Downloads for FeedMe" | **Later**: strategy-research's PR. Note: `dist/prosus/plugin/mcp/server.mjs:291` also trips `banned.json` on the next plugin build |
| `engine/lib/brand.js:10` | comment "FeedMe, the first brand" | keep (A): it names brand 1 over its id |
| `engine/README.md:257, 310, 411, 465, 468, 473-474` | "for FeedMe: …" worked examples in the engine's guide | **Later**, docs PR (cleanup list R2 rewrites `engine/README.md`) |
| `system/DEPLOY.md` (53), `system/BRAND-BRAIN-PROPOSAL.md` (58) + `.json` (53), `system/CONTENT-BRAIN.md` (14), `system/GROWTH-DASHBOARD.md` (14), `system/TIKTOK-ADS.md` (7), `system/AUDIENCE-CONTEXT.json` (9), `system/COST-RECORD.md` (2), `system/BRAND-BRAIN-SUMMARIES.json` (1) | FeedMe's October design docs and data: the Ubuntu deploy with a `feedme-engine` systemd unit (superseded by `CLOUDFLARE.md`), the rulebook proposals of 5 Oct, the audience sheets | **Later**: a docs PR. `DEPLOY.md` and the BRAND-BRAIN / AUDIENCE files are history (move under `research/feedme/` or drop, with a yes); `CONTENT-BRAIN.md`, `GROWTH-DASHBOARD.md`, `TIKTOK-ADS.md` need their FeedMe examples made generic |
| `system/characters/*/character.json` | "FeedMe" in the two characters' sheets | **Later**, with the per-brand characters (they are the team's, not every brand's) |
| `.agents/skills/brand-design/SKILL.md:41-42`, `materials.md:53`, `checklist.md:49`, `antialgorithm/VETTO.md:25` | "(FeedMe: `examples/feedme.md`)" pointers | **Later**, skills PR: point to `examples/<brand>.md` without naming one; the plugin build already strips them |
| `.agents/skills/vetto-studio/references/video-from-reference.md:73` | "AI-only content did badly in an early test (FeedMe, 12 Oct 2026)" | keep as a record, or reword in the skills PR |
| `.agents/skills/aso/SKILL.md:10` | Vetto note naming FeedMe's downloads goal | **Later**, skills PR |
| `.agents/skills/ad-ladder/references/trend-jacking/precedents-wn-robert-2026-12.json` (45) | precedents written for the team's brands | keep: a dated precedent file; the plugin rewrites names |

## C · Food examples without the name

| Where | What | Done / later |
|---|---|---|
| `engine/lib/prompts/campaign.js:117-118, 124-125, 151, 153, 243` | demo answers: "We all want to eat together", "Hungry? Order now.", "Dinner decided in one swipe", "Group ordering: everyone swipes, one order", "dinner, decided." | **Done**: neutral demo words, the brand's name from `demoWords` |
| `engine/lib/prompts/marketing.js:55-56, 105, 107` | demo answers: "a first video frame with food", "Food delivery, picked", "Everyone swipes, one order", "Group ordering beats…" | **Done** |
| `engine/lib/account-plans.js:21` | placeholder "food memes in native fonts" | **Done**: "memes in native fonts" |
| `engine/lib/anatomy.js:44, 62` | the craving feeling "food you want now"; the bundle offer "meal deal" | **Done**: "something you want now", "bundle deal" (the analysis prompt's wording; brand 1's snapshots updated) |
| `engine/lib/api-keys.js:2` | "so a restaurant starts without the pages" | **Done**: "a new brand" |
| `engine/lib/material.js:116` | example file name `lunch.mov` | **Done**: `take2.mov` |
| `engine/lib/swaptest.js:7` | comment "any food app could" | **Done**: the label is already the brand's own field (`ctx.words.domain`) |
| `engine/lib/tiktok.js:183` | the demo TikTok account's three videos: fridge, "what we eat", "Same 3 orders" | **Done**: neutral titles (demo mode only) |
| `engine/routes/sprints.js:186` | "any food app" in the swap-test help | **Done**: reads `swaptest.labels(ctx).category` |
| `engine/routes/footage.js:97` | placeholder "dorm lunch, 3 takes" | **Done**: "desk setup, 3 takes" |
| `engine/routes/pictures.js:71` | placeholder "friends ordering food at home" | **Done** |
| `engine/routes/campaigns.js:143` | placeholder "Dinner, decided" | **Done**: "Spring drop" |
| `engine/routes/radar.js:504` | example "our office lunch footage" | **Done**: "our office footage" |
| `engine/routes/links.js:109` | placeholder "Chief Food Decider" | **Done**: "Bio link" |
| `engine/routes/vetto.js:57, 173` | the `/design` page's preview "can't pick dinner" and placeholder "The hardest part of food is choosing." | **Done** |
| `engine/public/r16/spaces/lens.js:42` | the quick veto reason "not food" | **Done**: "off topic" (stored vetoes keep their words) |
| `tools/vetto-mcp/server.mjs:337` + `dist/prosus/plugin/mcp/server.mjs:337` | search example "meal kit" | **Done**: "phone case" |
| `engine/lib/prompts/legacy-sprints.js:30, 168` | "food" as the bad topic, the "Fridge: empty", "Dinner, decided" demo lines | **Later**: the old FeedMe sprints go with the merge of the test systems (cleanup M13) |
| **C7** `engine/lib/shots.js` (17), `engine/lib/hypit-source.js:10, 189, 197-198, 213, 227, 232`, `engine/lib/prompts/production.js:17, 43, 69, 104`, `engine/routes/productions.js:232`, `engine/lib/method-checks.js:175-176` | the shot list's food lock (true size, steam, close-ups, the sound "of the place and the food", the "Food" row) | **Later**: a feature that acts only when a piece's shot list locks food, so another brand never sees it. Making it brand-aware (a product lock read from the kit) changes brand 1's prompts and wants its own PR with snapshot review |
| **C8** `engine/lib/pictures.js:6, 93, 131-132, 158-159` | the picture prompt's FOOD rule and its default subject "an everyday moment with food" | **Later**: the default subject is a real assumption for every brand. Read it from the brand kit; brand 1 keeps its words in its kit. Changes brand 1's prompt text, so its own PR |
| **C9** `engine/lib/prompts/ads.js:194`, `prompts/marketing.js:13`, `prompts/campaign.js:68` | claim rules: "no … delivery times … restaurant names", "No price, delivery time, minimum order" | **Later**: word the never-claim list from the kit (category words); brand 1's prompt changes |
| **C10** `engine/lib/audience.js:3, 26, 105`, `engine/scripts/audience-context.js:24` | the audience sheet's "Food in their life" field | **Later**: rename to a brand-neutral field (e.g. "The category in their life") with the old label still read; stored sheets have it |
| `engine/lib/onboarding.js:98-100` | "How they buy": walk-in, delivery apps, online, phone | keep: options among others; fits shops and cafés alike |
| `engine/lib/method.js:139` | the product/ASMR recipe picked for "food or a product" | keep: food is one topic of the detector |
| `engine/lib/paid-metrics.js`, `engine/routes/paid.js` "delivery" | ad delivery (the auction) | not food |
| `engine/routes/flows.js:62` | comment on the round-1 fix of the first brand's food example | **Later**: held for start-attachments; it is only a comment |
| `engine/lib/talk.js` | (held for start-attachments) | **Later**: not audited in this PR; re-run both leftover checks once it lands |

## The 49 entries of `leftover-allow.json`

| Entry | Group | After this PR |
|---|---|---|
| `brand-context.js` feedme | B | removed (comment reworded) |
| `brand-migrate.js` Amsterdam, feedme, FeedMe | A | kept |
| `brand.js` FeedMe | A | kept |
| `brandview.js` € | A (data) | kept |
| `db.js` Alina, Dumitru, FeedMe, "Stop scrolling. Just eat." | A (brand 1's seed) | kept |
| `doctor.js` feedme | A (package scope) | kept |
| `font-widths.js` €, `font-widths.py` € | A (data) | kept |
| `legacy-names.js` feedme | A | kept, max 4 → 5 (the old voice tag moved here from `voice.js`) |
| `onboarding.js` FeedMe, NL, Netherlands | A | kept |
| `paid.js` €, EUR | A (data) | kept |
| `prompts/README.md` FeedMe | B | removed |
| `voice.js` feedme | B | removed (tag renamed, old one read via `legacy-names.js`) |
| `public/feedme/face.svg` ×4 | A | kept |
| `vendor/hazeglow/core.js` BLOB | A | kept |
| `intake.js` EUR, NL, Netherlands | A (data) | kept |
| `scripts/*` (22 entries: archive-old-saves ×2, audience-context ×2, audit-ui, board-to-numbers ×2, brand-apply ×2, brand-summaries ×2, brands-refuse-rollback, link-emails, method-tests, password, precedents, radar-relabel, relevel ×2, tiles-gray) | B | all removed |

49 → 26 entries.

## Later PRs, in a suggested order

1. **Prompts for any brand (C7-C9)**: the shot list's food lock, the pictures' default subject and the never-claim list
   read from the brand kit; brand 1's kit carries its current words so its prompts stay the same; snapshot review.
2. **Audience sheet field (C10)**: brand-neutral field, old label read.
3. **Docs**: `engine/README.md`, `system/DEPLOY.md`, `CONTENT-BRAIN.md`, `GROWTH-DASHBOARD.md`, `TIKTOK-ADS.md`, the
   October BRAND-BRAIN / AUDIENCE files.
4. **Skills**: the "(FeedMe: …)" pointers in brand-design and antialgorithm, the aso note.
5. After start-attachments lands: `talk.js` and `flows.js`; after strategy-research lands: add `tools/vetto-mcp/` to
   the FeedMe leftover check (its `vetto_goal_number` line is the last FeedMe word there).
6. With the merge of the test systems (M13): `prompts/legacy-sprints.js`.
