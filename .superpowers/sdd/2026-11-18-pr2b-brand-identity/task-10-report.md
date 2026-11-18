# Task 10 report: production-side route UI copy names the active brand

Commit: 6b6ba5c "Production-side routes name the active brand" (branch claude/pr2b-brand-identity, not pushed).

## What was built
- productions.js: `mascotBox(ctx, checked)` helper (hidden when `mascotOf(ctx)` is null); developForm, produceForm, adScriptForm, adBrief, uploadForm and kindLabel take `ctx`. Voucher select and placeholder come from kit amounts and `money()`, hidden when the vouchers capability is off. More-hook flash and download name use `core.name`.
- ad-video.js, batch.js, pictures.js: mascot tick box / label shows the kit mascot name and is hidden for a brand with none. pictures.js `coloursNote` reads the palette (impulse colour name, `core.name`); a brand with no palette says every picture keeps the place's own colours.
- radar.js: Shortcut name `${core.name} Radar`, headings, mascot pill, chat example voucher from kit amounts.
- sprints.js: default caption `${hook}\n\n${everyday}. ${end_card}\n${tags}` (empty end card and empty tags drop their part); budget currency symbol and label from `market`; mascot sentence hidden with no mascot.
- units.js: DSA line, voucher pills (`money`), mascot pills, eyebrow, button copy.
- posting.js: `@${core.slug}` placeholders, `${core.slug}-${id}` file names, app fieldset names.
- end-clip.js: "the real ${core.name} app".
- lib/swaptest.js (outside the brief, flagged): the two button/label strings "Make it more FeedMe" and "made more FeedMe on request" use `core.name`.

## TDD evidence
New test file engine/test/brand-production-routes.test.js (9 tests: one Test Brand request per route file, the two named tests, an ad-video and a pictures unit call).
- RED: `git stash push -- routes lib/swaptest.js` then `node --test --import ./test/setup.js test/brand-production-routes.test.js`: 7 fail, 2 pass (the brand 1 caption test passes by design, it guards unchanged output; the posting test passed before I added the `data-name="testbrand-<id>"` assertion, which makes it fail before the fix).
- GREEN: same command after the fix: 9 pass.
- Brand 1 byte check: a 37-page capture of brand 1 before any edit (scratchpad t10/before) vs after all edits (t10/after2): `diff -r` identical.
- Focused (leftover, new file, productions, units, batch, ad-video, pictures): 51 pass. Full `npm test`: 1147 pass, 0 fail, 0 skipped. Snapshots: no diff in engine/test/snapshots; UPDATE_SNAPSHOTS never run.

## Allow-list changes (leftover-allow.json, only my files)
- Removed (count 0): ad-video BLOB; batch BLOB; end-clip FeedMe; pictures BLOB, FeedMe; posting feedme, FeedMe; productions €, BLOB; radar €, BLOB; sprints €, BLOB, EUR, Feed Me, "Stop scrolling. Just eat."; units €, BLOB.
- Lowered: productions Dumitru 13->9, Alina 6->2, FeedMe 9->5; radar FeedMe 12->2; sprints FeedMe 7->3; units FeedMe 8->3; swaptest FeedMe 11->9.
- Re-sliced to PR5 "rename pending (PR5)": the remaining FeedMe hits in productions, radar, sprints, units (moreFeedMe, undoFeedMe, canMoreFeedMe identifiers). Lowercase feedme entries (/more-feedme routes, feedme_rewrite) unchanged at PR5.

## Self-review and concerns
- The new test ignores "Dumitru" and "Alina" in `findForbidden` results: those names are in the copy of these pages until PR4/PR5 (still allow-listed). Everything else on the list must be absent.
- /downloads is not in the Test Brand test: it shows "FeedMe data" from lib/downloads.js SOURCES (not a route file in this task).
- The concept page demo shot list (lib/claude.js demo) contains student/BLOB/tagline; the test seeds its own small script instead. Not my files.
- Not verified: batch.js "with <mascot>" label for a Test Brand piece with mascot set is covered only through the page being clean, not an explicit assertion; units ad-card pill and radar adaptation pill only checked through brand 1 diff and clean Test Brand pages.
- Brand 1 output unchanged; no PO decision 4 differences surfaced in these pages' capture (CAPTION_HINT is not on them).

## Fix round 1

- units.js: mascot read once in adaptationsSection; the "fits" pill and the outer tags guard both need `a.mascot && mascot`. New Test Brand test (unit with an adaptation flagged `mascot: true`) asserts no "fits" pill and no empty tags row; confirmed it fails with the old guard.
- One `brandCtx()` read per handler or page builder, passed down: units (adsSection, adSet, piecesSection, showcasePage, pieceCard, adCard, madeView, kindText, beforeLaunch), sprints (`cur(ctx)` and every handler), radar (shortcut, adaptationsView), posting (/to-post and tonightPage read once; queueRow, nextCard, kit, actionButton, postBlock take ctx; draftCard defaults it). The more-feedme POST flash in sprints.js still calls `brandCtx()` (no ctx in that handler).
- sprints.js caption: `everyday` filtered before the period is added. New test: no tags gives no tags line and no trailing newline.
- Batch: the existing batches test already requests a mascot-flagged Test Brand piece; added an assertion that no "with <Name>" label appears.
- Brand 1: 37-page capture diff IDENTICAL. Snapshots untouched. leftover-allow.json unchanged and passing.
- Tests: brand-production-routes 10/10; leftover, productions, prompts-snapshot pass; full suite 1148/1148.
- Not verified: batch assertion is a generic "with <Capitalised word>" pattern, not tied to a specific mascot name (Test Brand has none). Untracked graphify-out/ dirs are not mine and not committed.
