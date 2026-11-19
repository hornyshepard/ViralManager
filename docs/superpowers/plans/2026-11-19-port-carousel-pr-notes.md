# Port carousel: PR notes

Branch `claude/port-carousel`, stacked on `claude/port-radar` (merged in at `d5d7930`; radar carries main with the learning ledger #214 and OpenRouter #217). Full suite at the final commit: 1477 pass, 0 fail. Against `claude/port-radar` the only snapshot change is 4 added files (`exports.txt` differs from main in radar already, not here).

All 15 tasks are in. Tasks 9, 13 and 15 were done after the radar merge; the task-9 stash was popped, finished and dropped.

## What shipped, task by task

1. **Kit fields.** New `hard_rules` group (`ai_people`: when_asked or allowed; `safety`: up to 10 lines) and `content.daily_options` (0 to 5). `KIT_FIELDS_VERSION` 3 to 4, pin regenerated. Brand 1 keeps defaults, so it has no daily set.
2. **Hard-rule checker.** Checks money, safety lines and brand marks on text and images. It flags and never forbids. A safety index that cannot be mapped fails closed.
3. **Image client** (`lib/images.js`). Model `black-forest-labs/flux-3-image-klein` through the same OpenRouter key. One `image_calls` row per try, 3 tries with backoff, 4xx is not retried and costs 0. It checks no cap itself; `spend.guard('media', usd)` is the only cap (ruling P1), and image calls count toward each brand's month.
4. **Judge maths.** Ranks, Spearman, winner.
5. **Prompts.** Cover directions, image inspector, judge, daily carousel. 4 new snapshot files, written without UPDATE_SNAPSHOTS.
6. **Cover drafts.** Rounds of drafts, a pick from the newest round only, the checker's pick. A pick is refused while a round is painting. The slide gets its own file copy.
7. **Finals.** Inspect each final, repaint up to 3 times, keep the last and flag "Check before posting". A picture the person added or moved during a run is never replaced.
8. **Studio covers.** Drafts, pick bar, finals and the flag in the carousel page. Auto-refresh while painting. The pick button is disabled after the pick. Honest "not scored" state.
9. **Judge run** (`lib/judge-run.js`, `routes/judge.js`, Studio → `/studio/judge`, admin only; start needs the person's own login). Each candidate in `ENGINE_JUDGE_MODELS` scores every post through `ask()` with `routeModel` (the named OpenRouter model for that call; without OpenRouter the `model` goes to the Messages API). 2 models at least, 10 posts at least, one run at a time, interrupted runs marked failed at start-up. A failing call is a failed row, not a failed run.
10. **Carousel video pan and zoom** (`videoArgs`, `makeVideo` motion option).
11. **Daily set.** N carousel options a day from the brand's saves, ordered by trend outperformance (ruling P7), the last one labelled as a new angle. The scheduler does not wait for the build. A failure after the set row ends it as an error, so it does not stay "running".
12. **Hub card "Today's options"** with a pick and a quick why. Before the pick, a tile shows the first draft that passed in the newest round (never the checker's pick); once slide 0 has a file, that file. A check is kept with the picture it was made on, so a picture the person puts on a flagged slide clears its "Check before posting" flag.
13. **Ledger capture** (`learning_events`): the checker's cover pick (`decide/pick`, vetto, `cover_drafts:<pid>:<round>:checker`), the person's cover pick and its why (`:pick`, `why` parented to it), each checker repaint of a final (`change/repaint`, `finals:<pid>:<slide>:<attempt>`), and the Hub pick and its why (`daily_sets:<set>:pick`). Ruling: the `daily_options.k` option key is the key everywhere: `chosen`, `shown[].key`, `losers` and `exploration_k`; the new angle is last in `shown` with `exploration: true`. The pick also carries `production_id`.
14. This file.
15. **Judge on the radar corpus.** `postsFor({source: 'radar'})`: the brand's saves (not archived, not a study, not a duplicate) whose TikTok video has trend numbers with plays, ranked against plays ÷ max(followers, 1000). The picture is the save's cover (`radarFocus.coverFile`). The result says `rho_target` and the column reads "ρ outperformance". Radar is the default source while own posts are fewer than 10; the page has a source select. `judge_runs.source` is a new column (default `own`).

## Decisions and defaults

- `content.daily_options` default 0: no daily set until a brand turns it on.
- `hard_rules.ai_people` default `when_asked`; `safety` default empty.
- Drafts per round: 4 (`ENGINE_COVER_DRAFTS`).
- Daily set is made at 06:00 (`ENGINE_DAILY_HOUR`).
- Image price assumed at 0.02 USD per picture (`ENGINE_IMAGE_USD`); the model id can be overridden with `ENGINE_IMAGE_MODEL`.
- Hard rules flag, they never forbid. A failed final is kept and flagged.
- Spend: `lib/spend.js` `guard()` per brand is the only cap (ruling P1). Images: the draft round, the finals run and the daily build each ask `guard('media', estimate)` before any paint; `image_calls` count as media in `spend.status()` per brand (`countAlso` with the brand filter). The judge's calls are text: `start()` asks `guard('text')`, and `ask()` asks it again on every call.
- The judge run is refused when the brand is already at its cap, not when the run's estimate would cross it: `guard('text')` ignores a planned cost. The plan asked for "would cross"; the ruling "text is 'text'" won. A run that reaches the cap midway ends with its remaining calls failed (counted, not fatal).
- `spend.countAlso` does not count `judge_scores.cost_usd` (the plan asked for it): the judge's calls are already in `generations`, so a second count would double it.
- `KIT_FIELDS_VERSION` is 4: radar's 3 plus this branch's one bump.
- New tables are registered in `lib/brand.js` BRAND_TABLES and `lib/spaces.js` BY_SPACE.
- Nothing here posts to TikTok.

## Not verified

- The OpenRouter painter POSTs to `/api/v1/images` and reads `data[].b64_json` and `usage.cost`. Its response shape and the real price have never been checked with a live call. Tests stub the network.
- Real vision quality of the inspector on klein output.
- The judge run on real posts or real radar saves, and real `routeModel` calls through OpenRouter.
- The judge page and the Hub card in a browser at desktop width.
- The new Hub card has no "Make today's set now" button. An admin can reach the build only by POST to `/today/build`.
- The pan motion is not wired into any route or UI.

## Gaps added with tasks 9, 13 and 15

- `/studio/judge` is not in the Studio tabs (`STUDIO_TABS`); it is reached by its address.
- No ledger event for a judge run (not in the plan's list; the old TODO was removed).
- The checker's pick is recorded only when a draft passed; a round with none has no checker event.
- The estimate on the judge button uses the default source's count, not the source picked in the select.

## Grep check (image model id in one place)

`grep -rn "flux\|klein\|openrouter" engine/lib engine/routes | grep -v images.js | grep -v doctor.js` is not empty. All hits are pre-existing OpenRouter text code (their match counts at `56f0d1b` equal the counts now), not the image model path:

- `lib/claude/client.js`, `lib/claude/openrouter.js`, `lib/kb-pick.js`, `lib/config.js`: the OpenRouter text route.
- `lib/trace.js` line 28: a price-table row for the klein model id. This also predates the branch.

No code was changed to satisfy the grep.

## Known small gaps

- A person's note can be stored as the round error when the directions come back empty.
- Paid redraft and finals controls are shown to non-admins, who then get a 403.
- Picking a draft whose file is missing throws a raw ENOENT.
- `judge-v1` blindness test and a few cover/finals tests cannot fail (weak assertions).
- Deleting a carousel leaves its cover draft files, its `cover_drafts` rows and any `daily_options` row.
- An admin build button, and why-chips that repeat per tile, are not done.
- A cap refusal on the daily build locks that day; there is no retry.
- `ENGINE_IMAGE_USD=''` makes the estimate 0, which weakens the cap check.
