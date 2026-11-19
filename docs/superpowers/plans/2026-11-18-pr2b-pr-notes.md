# PR2b: brand identity (look, book, mascot, copy) comes from the kit

Source for the PR body. Plan: `docs/superpowers/plans/2026-11-18-pr2b-brand-identity.md`. Continues
`docs/superpowers/plans/2026-11-18-pr2a-pr-notes.md`.

## What it does

PR2a made every prompt read a brand context. PR2b does the same for everything that is not a prompt: the palette, fonts,
logo, brand book page, mascot, statics, money, name spellings, route UI copy, drop pages, legal pages and the round 16
client copy. Brand 1's text and values live in `scripts/brand1-kit.js` and are backfilled at start in a new `'fields'`
import mode. A missing kit value takes a neutral fallback (`NEUTRAL_LOOK`, `core.name`, hide the control) or throws a
`KitError` naming the brand and the dotted path. No FeedMe literal is left in runtime code outside the allow-list.

Brand 1 output is unchanged (prompts, statics HTML, Hypit SVML, `/brand/book`, `book.json`, drop pages, download names,
`/static/feedme/` URLs) except the UI wording changes listed below. The 55 files in `engine/test/snapshots/prompts/` are
untouched.

## New kit fields and groups

New groups: `look` (colours with roles, fonts, logo) and `book` (pages, chapters, rules). `identity.mascot` grows from a
name to a full mascot.

| Where | Fields |
|---|---|
| `identity` | `name_tails` (sign-offs that still spell the name, e.g. the 5 forms of the old regex), `mascot.{name, look, sheet, in_book, shot_look, draw, motion, sheet_role}` |
| `look` | `colours[{name, hex, role, note, look}]` (roles: ground, structure, impulse, lift, accent), `fonts.{display, reading, reading_bold}`, `logo.{dir, face, app_icon, ink, accent, ratio, alt, noun, shows, accent_name}` |
| `book` | `source`, `pages`, `chapters`, `name_rule`, `colour_rule`, `type_samples.{display, reading}` |
| `words` | `example_brief`, `panel_who`, `panel_note` (new in PR2b); `competitors` and `domain` already existed in the PR2a schema and PR2b code now reads them |
| `characters[]` | `tag` |

Every text has a `max`, writes reject unknown keys, reads drop them. Font `family` has a pattern at the kit boundary (a
family with an apostrophe must be entered without it). Brand 1 values exceeding a plan `max` raised the limit to the
smallest round number that fits; no brand 1 data was truncated.

## Data migration

- `importKit` has a `'fields'` mode. At start it fills only empty fields of an existing kit row, keeps values already
  set, and leaves other brands' rows alone. A stored row that is still invalid after dropping unknown keys is left
  untouched, reported as `invalid` and logged loudly (readers throw `KitError` at use time).
- Dry run on a copy of the live database before deploy, from `engine/`:
  `node scripts/brand1-import.js --db <copy.db> --mode=fields --dry-run` (lists what it would write, changes nothing).
- Rollback: `removeKit` then a re-import (`node scripts/brand1-import.js --db <copy.db> --rollback`, then `--apply`).
  `--rollback --dry-run` only counts the `kit:*` rows.
- Brand 1's stored `characters[].role` keeps `'Brand character'` under a fields import. It is unused; a replace import
  clears it.
- Assets do not move: `public/feedme/face.svg` and `app-icon.png` stay, named by `look.logo.dir`.

## Brand 1 UI copy changes

All taken from PO decisions 3, 4 and 6 (the only differences in brand 1 output):

- `CAPTION_HINT` "15 € off" becomes "€15 off" (ICU form, matches the rest of the app).
- The legal pages and the doctor title say Vetto (PO 3). The bare `<title>` suffix is `currentBrand()?.name || 'Vetto'`:
  "Vetto" appears only where no brand is in session; a brand page keeps its brand name.
- r5charts topic labels use the territory short labels (PO 4): "Exams and deadlines" becomes "Exams", and the Indecision
  label becomes "What do we eat?".
- Onboarding example placeholders lose "Amsterdam" and "student" and become neutral. The `@feedme` placeholders become
  `@${slug}` (identical for brand 1).
- The "Make it more `${core.name}`" copy (PO 6): the button, the swap-test labels and the "already made more ..." error.
  Route and function names are unchanged.
- The `/brand` edit form's textarea placeholder fallback uses the brand's name (identical for brand 1).

## Decisions for the product owner

All 7 took the plan's default.

1. Identifier hits (`moreFeedMe`, `feedme_version`, `why_for_feedme`, `'@feedme'`, `WORDS_TAG` ...) stay and move to PR5.
2. Brand 1's logo files stay in `public/feedme/`, named by `look.logo.dir`.
3. "FeedMe Engine" in the legal pages, the doctor and the bare title becomes "Vetto".
4. Brand 1 UI-only wording changes accepted and listed above.
5. `lib/db.js` `SEED_RULES`, `BRAND_SECTIONS_ADDED` and the FeedMe section names stay PR4.
6. The button copy is "Make it more `${core.name}`".
7. A brand whose fonts are not in the library uses the `native` face for Branded videos until PR3 adds font upload.

## TikTok legal-name check (for the PO)

The legal page URLs (`/legal/privacy`, `/legal/terms`) are registered with TikTok (D147). The URLs do not change, only the
owner name in the page text (now Vetto). Before merge, confirm the TikTok app review does not quote the old owner name.

## Allow-list (`engine/test/leftover-allow.json`)

The PR2b slice is empty (checked with `node -e`: 0 entries). The last entry, `routes/brand.js` "FeedMe", is gone: the
textarea placeholder reads the brand name and the comment is neutral. (The entry said max 3; the test counted 2.)
Totals below are the sum of the entries' `max`, generated by script:

| Slice | Entries | Max total | What |
|---|---|---|---|
| PR5 | 176 | 329 | comments that name brand 1 or a person, the identifier renames (20 entries, 85 hits, reason "rename pending (PR5)") |
| import-data | 44 | 284 | kb-eval query set and recorded runs, the brand 1 migration, brand 1's `face.svg` (4 entries, 5 hits: data, not code; per-brand upload is PR3) |
| PR4 | 39 | 130 | Dumitru and Alina in UI copy, the users seed, the permission message |
| PR3 | 25 | 55 | accounts and goals, money formatters in paid/tiktok routes |
| demo | 15 | 49 | `[demo]` placeholder replies in `lib/prompts/` |
| permanent | 6 | 31 | not brand words: euro glyphs in `font-widths.js` (now 23), SQLite `BLOB`, export parser, character classes |
| PR2b | 0 | 0 | |
| Total | 305 | 878 | |

## Follow-ups

- PR4: `lib/db.js` `SEED_RULES`, `BRAND_SECTIONS_ADDED`, FeedMe section names, the users seed (Dumitru, Alina), the
  permission message.
- PR3: per-brand asset upload (logo, mascot sheet, fonts) to R2; tiktok-ads `ACCOUNT`, downloads `GOAL`, store page; the
  r5charts and lens static territory copies beyond the new `/r16/data.json` brand block.
- PR5: the identifier renames (`moreFeedMe`, `undoFeedMe`, `canMoreFeedMe`, `/more-feedme`, `feedme_version`,
  `why_for_feedme`, `'@feedme'`, `WORDS_TAG`) and the comment-only brand 1 mentions.
- `brand_settings` is missing from the brand-scope lint `SCOPED_TABLES` (PR2a follow-up, not fixed here).
- `claim_patterns` needs a ReDoS check before a kit editor ships (PR2b adds no regex-valued field).
- No kit editor UI yet.
- Checked against brand 1 data in the close-out review, neither changes brand 1 output, so both stay follow-ups: the
  `method.js` manifest file name strips non-ASCII letters from the brand name ("FeedMe" has none, so the name is
  unchanged), and `sprints` `cur()` prefixes the currency symbol (brand 1's euro sign was already a prefix). Both are
  wrong for a brand whose name has non-ASCII letters or whose currency is written after the amount.
- The marketing voucher pill prints `money(..., { grouping: false })`, so a 1000 voucher stays "€1000" for brand 1
  (regression test in `marketing-skills.test.js`).
- Demo-slice replies (`lib/tiktok.js` demo cover URL and the like).

## Rulings

- Ruling: tasks run strictly sequentially 1..13 in this worktree (no waves) — every task edits leftover-allow.json; caller instruction — cost if wrong: wall-clock only.
- Ruling: all 7 PO decisions take the plan's default; T13 PR notes record that — caller instruction — cost if wrong: PO revisits one decision in a follow-up.
- Ruling: Task 12 uses the real paths engine/public/r16/spaces/{core,hub,lens,signal,stage,studio}.js and engine/public/r16/r5charts.js — the plan's short paths do not exist and the allow-list names these — cost if wrong: none.
- Ruling: if a brand 1 value exceeds a plan `max` limit, raise that limit to the smallest round number that fits and note it; never truncate brand 1 data — byte-identical output wins over a guessed limit — cost if wrong: a looser limit.
- Ruling: asksForKit keeps the generic words (colour, palette, hex, font, typeface, logo, monogram, wink, mascot, brand book, identity, merch, sticker ...); brand-specific words (lilita, onest, blob) come from the kit as each word of the font families plus the mascot name, so brand 1 matches exactly the old set — plan test needs blob per brand; "wink" is a generic logo word — cost if wrong: one regex word.
- Ruling: models: implementers sonnet, except Task 4 and Task 6 on opus (byte-identical rewrites across many files); task reviewers sonnet; final review opus.
- Ruling: fields mode reads stored rows with drop-unknown-keys; a still-invalid stored row is left untouched, reported as `invalid` and logged loudly at start, not thrown — readers already fail loud with KitError at use time, and boot must not die on one row — cost if wrong: an invalid row stays silent until a reader hits it.
- Ruling: Task 3 keeps the old widths exactly — font-widths.py gives the two brand 1 font tables the old OTHER character set via a per-file override — brand 1 output unchanged is binding and the plan forbids changing the literal — cost if wrong: Ü/ï etc. keep the 650 fallback width for brand 1 fonts (as today); true widths is a later, visible decision.
- Ruling: accept Task 4's extra look.logo fields (noun, shows, accent_name) in brand-kit.js and brand1-kit.js — the kitText logo line cannot stay byte-identical without FeedMe words in code otherwise; fields mode backfills them — cost if wrong: three more kit fields to edit later.
- Ruling: Branded look colours come from the kit by role via lookOf (NEUTRAL_LOOK fallback); faces stay library-or-native — goal moves the palette into the kit, decision "faces stay in the library" covers faces only — cost if wrong: one more kit read per Branded render.
- Ruling: bare <title> suffix stays `currentBrand()?.name || 'Vetto'` — PO decision 3 read as "no brand -> Vetto"; a literal would change brand 1 drop/export titles (campaigns.test.js:239) — cost if wrong: brand pages without a session show the brand name, not Vetto.
- Ruling: book page brand copy moves to new kit fields book.colour_rule and book.type_samples {display, reading}; the "in the platform (public/fonts, SIL OFL)" line shows only for library fonts — no brand 1 runtime literal, fields mode backfills — cost if wrong: two more kit fields.
- Ruling: font family gets a pattern at the kit boundary — validation at the trust boundary, no effect on brand 1 — cost if wrong: a family with an apostrophe must be entered without it.
- Ruling: full-name tails come from a new kit field identity.name_tails (brand 1: the 5 forms of the old regex); matcher tail = literal rest of full_name ∪ name_tails — no brand 1 rule in generic code, brand 1 behaviour identical — cost if wrong: one more kit field.
- Ruling: adapt.js:169 error "already made more FeedMe" is copy under PO decision 6 (default "more ${core.name}"), not a PR5 identifier — fixed now in a fix round although the review approved — cost if wrong: none (brand 1 text identical).
- Ruling: accept the Task 10 test ignoring exactly 'Dumitru' and 'Alina' in findForbidden — both are allow-listed in PR4/PR5 slices, none in PR2b — cost if wrong: a stray person name in Test Brand copy goes unflagged until PR4.
- Ruling: accept lib/swaptest.js edit outside the brief (two button/label strings, PO decision 6) — copy only, identifiers untouched — cost if wrong: none.
- Ruling: brand 1 output stays byte-identical (caller hard rule) — no PO 4 additions made by the controller.
- Ruling: money() gets an optional grouping option, default unchanged; campaigns sites that printed €1500 pass grouping:false — keeps brand 1 identical incl. the export — cost if wrong: one extra money() argument.
- Ruling: new optional kit fields words.panel_who, words.panel_note, characters[].tag, words.example_brief carry brand 1's /help, /gates/panel and /studio/hooks copy; neutral fallback when empty — brand 1 identical, no brand 1 literal in code — cost if wrong: four more kit fields.
- Ruling: in place of the brief's by-eye /r16 screenshot (no browser in the implementer seat), an executed parity check of old vs new client render for brand 1 data is required — cost if wrong: visual-only regressions (CSS) still unchecked until someone opens /r16.
- Ruling: the parity test's visible named skip when db1c4cf is not in the clone ('old commit not in this clone') is accepted, not a silent pass — it is a one-time migration check and needs git history by design — cost if wrong: after a squash merge or in a shallow CI clone the 6 parity tests show as skipped forever (dead weight, visible in TAP), and the balanced-markup + r5charts tests still run.

## Deferred minors

- Task 1: brand1-import.js:6 comment says 13 groups (now 15)
- Task 1: colours[].hex/name and font family/file not required, so '' validates
- Task 1: characters role 'Brand character' is invented (core.js has no role text); Task 12 to use the real r16 role text if core.js shows one, else ''
- Task 1: common_caps split kept 23 domain words; Task 8 must prove generic ∪ kit == old COMMON_CAPS for brand 1
- Task 1: brand1-import.test.js:455 mid-file import
- Task 2: scripts/brand1-import.js imports lib/db.js, which opens and migrates the worktree's own engine/data/engine.db even when --db names another file (pre-existing)
- Task 2: fields-mode report can say written with filled [] when only normalization/dropped keys changed
- Task 3: OTHER_ONLY comment could say Ü/ï use the 650 fallback for brand 1
- Task 4: camelCase->label duplicated in brandbook.js:208 and routes/brand.js swatchesOf (Task 5 can reuse one)
- Task 4: statics render reads brandCtx() several times per page (pass ctx down later)
- Task 4: look('brand') throws KitError for a palette with colours but no structure/impulse/ground role (label-only callers account-plans.js:82, ideas.js:141 too); no per-role fallback
- Task 4: Branded rooms (7.6/8.8/12.4 em) sized for Lilita One/Onest; LOOKS.brand.why names Lilita One and Onest
- Task 5: kit rows stored before the family pattern are not re-checked (brand 1 families are plain names)
- Task 6: sheet asset id from kit file stem can clash with SVML ids (frame-1, native, clock); mascot.name set with sheet '' emits an empty asset on the estimate path — kit validation should reject reserved stems and require sheet with name
- Task 6: CLI doctor per-brand sheet lines untested; `catch { return [] }` hides a brand whose kit fails to load
- Task 6: pictures.js:3 comment "the brand's Cloudflare Provider" (shared Provider); pictureSource ignores ctx for its default title; no lib test for promptFor({blob:true}) KitError on Test Brand
- Task 7: routes/statics.js:~148 face label "(the brand book's wink, beside …)" is brand 1 copy shown to any brand with a logo — hide or kit field
- Task 7: statics checks(d) reads raw d; stored voucher design on a brand that turned vouchers off passes checks then draws money(null)
- Task 7: USD test lacks assert /\$/; reEsc duplicated in copylint.js and statics.js; copylint uses currencySymbol not moneyPattern; brand-name \b fails for names ending in non-word char
- Task 8: no real-Claude proofread run (ENGINE_TEXTCHECK=proofread) verified; textcheck.js:12 FeedMe comment (PR5)
- Task 9: carousel zip name duplicates statics.fileName (import cycle reason); zip slide name and splitSource non-happy path untested
- Task 9: no Test Brand assertion for the adapt "already made more" error (needs a stored swap_rewrite)
- Task 10: sprints cur() prefixes the symbol (wrong for symbol-after markets; money() exists); ad-video.js:105 builds its own mascot label instead of productions.mascotBox; download-name rule now inlined 3x (statics.js:75, carousel.js:332, productions.js) and gives '' for non-ASCII names
- Task 10: leaf-helper single brandCtx() reads remain (units.js:530, radar.js:228/371/433/526/873, posting.js:195); units page reads ctx once per section builder; batch mascot assertion is a generic "with <Name>" pattern
- Task 11: marketing.js voucher pill now groups (€1,000 for a voucher >= 1000; old ungrouped), unpinned; no Test Brand voting round seeded; skill-test page and manifest name covered by tests not by the capture; method.js manifest name strips non-ASCII letters
- Task 12: brand 1 stored characters[].role keeps 'Brand character' under fields import (unused; replace import clears it) — note in data-migration notes

## Isolation sweep

`engine/test/brand-prompts-isolation.test.js` now also runs, under Test Brand: `kitText`, `lookOf`, two static layouts,
the picture look (`BRAND_LOOK`), the Hypit SVML, a composed shot, `proofreadPrompt`, and over HTTP `/brand/book`,
`/brand/book.json`, `/r16/data.json`, an unauthenticated drop page and the legal pages. Each asserts `findForbidden` is
empty ("Dumitru" and "Alina" are tolerated in the HTTP pages only, as in the Task 10 and 11 tests; both are allow-listed
in PR4 and PR5). Test Brand has no mascot, logo or book, so those surfaces are asserted at their neutral behaviour: no
mascot or "undefined" in a shot, "no brand book yet", `face` and `mascot` null in `book.json`.

## Not verified

- Real LLM calls. Tests run in demo mode and compare built prompt text, not model output.
- Staging start with the backfill on real data. The CLI dry run was done only on a throwaway database.
- Hypit renders. Only the SVML text is compared.
- The visual check of each `public/` page beyond `/r16`.
- No browser render of `/r16`. Parity was checked under node only (`r16-client-parity.test.js`, old commit vs new, with
  stubbed browser globals); the r5charts, onboarding and mount functions were not executed.
- No Chrome draw or zip of carousels or statics.
- The HTTP part of the isolation sweep tolerates the names Dumitru and Alina (allow-listed in PR4 and PR5), so a stray
  one of those names in Test Brand copy is not caught until PR4.
- The 6 r16 parity tests skip (visibly) in a clone without commit `db1c4cf`.
