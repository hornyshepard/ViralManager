# Port: AI Carousels, Judge Test and the Daily Set Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Studio gains AI cover drafts (flux-3-image-klein) with a newest-round pick bar and a hidden checker's pick, a hard-rule checker that repaints failing AI finals up to 3 times and then flags "Check before posting", a per-brand judge blind test ranked by Spearman correlation with views, and a daily set of N carousel options (1 always a labelled new angle) shown in Hub as "Today's 3 options".

**Architecture:** Five new lib modules hold the logic:
- `hard-rules.js`: pure rule checks.
- `images.js`: one image client with a provider seam and a spend row per call.
- `cover-drafts.js`: rounds, the pick and the checker's pick.
- `finals.js`: paint, inspect, repaint, flag.
- `judge.js` and `judge-run.js`: maths, then the run.
- `daily-set.js`: the per-brand daily build.

Their prompts live in one new prompt file, `prompts/carousel-ai.js`. Vetto's carousel stays as it is. Slides, layouts, text looks and real photos are untouched. An AI picture is just another slide picture (`carousel.setGenerated`). Only AI-made pictures are ever repainted. Screens are server-rendered like the carousel editor. The Hub card is drawn by the round 16 client from `/r16/data.json`. Every rule value comes from the brand kit through `brandCtx()`.

**Tech Stack:** Node 24 ESM, Express 5, `node:sqlite`, `node:test`, headless Chrome and ffmpeg (already used by `lib/carousel.js`). Text goes through `lib/claude/client.js` `ask()`. Images use OpenRouter `flux-3-image-klein` (PO decision 1). No new dependency.

**Spec:**
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`, section 5 (rows "Carousels" and "Judge test") and section 6 (Q55, Q62, Q63, Q70 "hard rules are only money, safety and brand marks", "a no stays a no"). It wins over the other briefs.
- The Reel Mill reference is read only. Never edit it.
  - Commit `62515ce` and `docs/DECISIONS.md` D130-D134 (:138-142), plus D76, D106, D120-D122, D125 and D127.
  - Commit `289635e` and D88, D136 and D137 (:96, :145, :146).
  - File cites below are to Reel Mill HEAD `96d9585`.
- The ledger API, on branch `claude/learning-ledger` (#214): `engine/lib/ledger.js` `record({userId, vetto}, {kind, action, subject, payload, parent, dedupeKey})`.

## Global Constraints

- **Brand values come only from the kit.**
  - Read them through `brandCtx()` / `getBrandContext` (`lib/brand-kit-store.js`). New fields are validated in `lib/brand-kit.js` with the existing Spec types, and every text has a `max`.
  - No FeedMe, €, Amsterdam or person name enters runtime code. `test/leftover.test.js` stays green with **no new allow-list entry**.
- **The 55 files in `engine/test/snapshots/prompts/` stay byte-identical.**
  - New prompts add new snapshot files only. After `npm run test:snapshots`, `git status engine/test/snapshots` must list only added (`??`) files. Any `M` is a bug: revert it.
  - New prompts are not re-exported from `lib/claude.js`, so `exports.txt` does not change.
- **Multi-brand rules.**
  - Every SQL statement names `brand_id`, or carries `/* every brand */` with a reason.
  - Every new table is in `lib/brand.js` `BRAND_TABLES` and `lib/spaces.js` `TABLE_SPACE` (space `studio`, or `hub` for daily tables).
  - Every new GET page route is in `lib/space-pages.js` `PAGES` and `TYPES`.
- **Round 16 kit.** New UI follows `docs/design/ARHITECTURA-REBRAND.md` and passes `test/design-system.test.js`:
  - the 8px grid and the six sizes
  - Spectrum colour on the primary action only
  - no coloured glow
  - honest zeros: "0 saves are ready", never a blank
- **Models.**
  - Text uses `ask()` with no `model` override. Dev sets it to OpenRouter `anthropic/claude-haiku-5.5`.
  - Images use `images.paint()` only.
  - No video model. Motion is ffmpeg pan and zoom.
- **Money.**
  - Every paid call is checked first against `production.MONTHLY_CAP_USD` with `spend.month().total`. The refusal message has the same shape as `lib/pictures.js:301-304`.
  - Every image and judge call writes a cost row that `spend.countAlso` counts.
  - Caps: OpenRouter key $25/month, trend data $25/month.
- **Hard rules flag; they never forbid.** This follows `lib/db.js:218` ("the machine warns, it never forbids"). A failed final is kept and flagged "Check before posting". A person can still render and send it.
- **Never post to TikTok.** Nothing here sends anything.
- **Git.**
  - Never push. Nothing goes to production. No attribution lines.
  - Never read `engine.env`, `*.env` or `*secret*`.
- **Commands**, from the worktree root:
  - one file: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`
  - snapshots: `cd engine && node --test --import ./test/setup.js test/prompts-snapshot.test.js`
  - leftover check: `cd engine && node --test --import ./test/setup.js test/leftover.test.js`
  - full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`
  - Timing tests can flake under load. Re-run a failing file alone first.

## Review Focus

1. **A real photo on a slide.** Vetto keeps real photos. Expected:
   - `finals.paint` never repaints or inspects a slide whose picture is not AI-made (`!s.ai`).
   - Text rules (money, rival) still run on its words and can flag it.
   - Task 7 tests this with a carousel that mixes one uploaded photo and two empty slides.
2. **The inspector does not answer, or answers without a boolean.** Expected:
   - The check fails closed: `passed: false`, with detail "no answer".
   - The slide is repainted, then flagged.
   - A thrown `ask()` counts as a failed attempt, never as a crash of the whole finals run.
   - Task 2 tests `checkImage(null)`. Task 7 tests an `ask` stub that throws on every call.
3. **A pick on a draft from an earlier round, or a double submit.** Expected:
   - 400 "That draft is from an earlier round", the same as Reel Mill `worker/lib/db.ts:147-152`.
   - A second pick on the same round is refused, not recorded twice.
   - The checker's pick stays hidden in HTML until the person's pick exists.
   - Task 6 (lib) and Task 8 (route and HTML) test this.
4. **A brand with too few saves, or with no `daily_options`.** Expected:
   - Brand 1 (`daily_options: 0`) never builds a set, and Hub shows no card.
   - A brand with 1 ready save gets a `partial` set of 1 option. The card says "1 of 3 options: only 1 save is ready".
   - A save offered in 2 earlier sets is not offered again ("a no stays a no").
   - Task 11 and Task 12 test this.
5. **The month's cap is reached partway.** Expected:
   - A draft round, a finals run, a daily build or a judge run that would cross the cap is refused before any call, with the cap message.
   - Nothing half-paid is left as `running`.
   - Tasks 6, 7, 9 and 11 each test the refusal with `ENGINE_PRODUCE_MONTHLY_USD=0`.

## Decisions taken in this plan (justified; no PO input needed)

- **Hard rules are split by what a repaint can fix.**
  - *Image rules* are judged by a vision call through `ask({images})` and fail closed: `no_text_in_image` (this also catches painted prices), `no_brand_marks` (logos and trademarks; the brand's own logo is placed from its file, never painted), `no_unrequested_people` (unless `hard_rules.ai_people === 'allowed'` or the slide asks for people) and `safety` (each kit `hard_rules.safety` line).
  - *Text rules* are deterministic: `money_offer` and `rival_mark`. A repaint cannot fix words, so a text failure flags at once and is never repainted.
  - The soft rule `matches_slide` triggers a repaint but never the flag. This is Reel Mill `rules.ts:108`, minus D106's voice and hook rules, which are not money, safety or brand marks (Q70).
- **The money rule.** An amount (`ads.MONEY(ctx)`) in a slide that also matches `OFFER_WORDS = /\b(voucher|discount|off|deal|code|coupon|bonus|free|save)\b/i` fails when:
  - `!ctx.capabilities.vouchers`, or
  - the amount is not in `ctx.offer.vouchers.amounts`.

  News amounts ("raised $40B") pass. This reuses the logic of `statics.js:338-341` without its UI.
- **Rounds are an explicit column** (`cover_drafts.round`), not Reel Mill's `idx/100`.
  - `MAX_ROUNDS = 3`: the first round plus 2 redrafts (D134).
  - `DRAFTS_PER_ROUND = 4` (`config/models.json` `draft_image.count`).
  - Only the newest round can be picked.
- **The checker's pick is Reel Mill's shadow pick** (`db.ts:155-164`):
  - Among the newest round's drafts with `passed = 1` and a non-null `score`, it is the highest score, with ties going to the lower `idx`.
  - It is computed and stored when the round finishes, so it is a real prediction made before the person sees the drafts.
  - It is revealed only after the pick (D125).
  - The scores use Reel Mill's rubric weights: stopping_power .3, fits_hook .25, brand_fit .2, text_space .15, image_quality .1 (`rules.ts:121`).
- **The repaint changes the seed only.** The formula is `seed = (base + n + attempt * 7919) % 2147483647`, with `FINAL_ATTEMPTS = 3` (Reel Mill `workflow.ts:16, :349`). The prompt is the same each time. The failed rule ids are recorded, not fed back. Reel Mill's choice is kept because it is proven. Feeding the failures back is a later experiment.
- **The flag is derived, not stored.** `finals.flagOf(p)` reads `slide.check` (stored in the slide JSON, so no migration) and the text rules. It returns `null` or `'Check before posting: slide 2 (text in the picture), slide 4 (names a competitor)'`.
- **Image size** comes from the carousel frame, rounded up to a multiple of 16: 3:4 gives 1088×1440 and 9:16 gives 1088×1920. The renderer's `fill` crops. This is D127's 1088 width.
- **Judge posts are the brand's own** `tiktok_videos` with a views snapshot, `boosted = 0` (D100; Reel Mill did not filter, vetto has the column).
  - `MIN_POSTS = 10`.
  - The image is the production's first slide file when there is one. Otherwise it is TikTok's fresh `cover_image_url` from `tiktok.queryVideos` (never stored, D136). Otherwise the post is scored on its caption only, and `had_image = 0` is stored.
  - The radar corpus as a source is Task 15, which waits for the radar port.
- **Daily set candidates** are analysed, non-archived, non-duplicate saves with a done remix set.
  - They are ordered by the radar port's `radarFocus.ranked(list)` when it exists. Until then the newest come first.
  - A save that already appeared in 2 sets is left out.
  - The exploration option takes the next candidate and the remix axis least picked in the brand's last 14 days (ties go to `'odd'`). Its label is `New angle: <REMIX_AXES[axis].label>`.
  - Option order: the best ones first, the exploration option last. The ledger records the shown order.
- **The daily carousel is written by one `ask()` per option** (`writeDailyCarousel`) instead of the remix-use-chat-plan chain. That chain needs 2 calls and a chat turn. The new prompt is snapshot-tested.
- **Motion is opt-in per option** with `carousel.makeVideo(id, {motion: 'panzoom'})`. Each slide gets an ffmpeg `zoompan` from 1.0 to 1.08 over its hold, the same push-in as `hypit-source.js:685-700`. It never runs automatically.

## Decisions for the product owner (recommended default first; the plan builds the default)

1. **Image provider for `flux-3-image-klein`.** Default: OpenRouter, with model id `ENGINE_IMAGE_MODEL` (default `black-forest-labs/flux-3-image-klein`), on the same key and the same $25 limit as text. Task 3 confirms the slug with a free `GET https://openrouter.ai/api/v1/models` before any paid call. Alternative: Cloudflare Workers AI through `character-swap.js` `cloudflare.generate`, which needs a Cloudflare AI token that dev does not have.
2. **Drafts per daily option.** Default: 4 per round, as in Reel Mill. That is about 12 images a day before finals, with an estimated cost (unverified) of about $0.25 a day. Alternative: 2 per round on daily options only.
3. **Judge candidate models.** Default: `ENGINE_JUDGE_MODELS`, falling back to `[config.claude.model]`. Toyesh adds 2-3 cheaper OpenRouter slugs once `ask()` routes through OpenRouter (see Risks). The test refuses to run with 1 model and says so.
4. **When the daily set is built.** Default: 06:00 in the brand's `market.timezone`, via the 15-minute scheduler. Alternative: on demand only.
5. **Can a Hub pick be changed?** Default: no. The pick is final for the day, and the losers stay as editable drafts. Undo is a later ledger feature.

## Out of this plan

- Sending to the inbox and the send screen belong to the publishing port. It reads `finals.flagOf(p)` (Interfaces, Task 7) to show the flag.
- The per-brand cap (PR6). Until then the machine-wide `ENGINE_PRODUCE_MONTHLY_USD` cap applies.
- The OpenRouter switch of `ask()`. That is the OpenRouter/spend port.
- Predictions, calibration and the "what I learned" card belong to the learning jobs.
- Seeding brand 2's kit (`content.daily_options: 3`). That is the dev seed script.

---

## Waves and parallelism

| Wave | Tasks | Notes |
|---|---|---|
| A | 1, 2, 3, 4, 10 | Parallel, with disjoint files. Task 2 takes ctx as a literal, with field names fixed in Task 1's Interfaces. |
| B | 5 | Needs 1. Owns the new prompt file and the snapshot test's new cases. |
| C | 6, 9 | Parallel. 6 needs 2, 3 and 5. 9 needs 4 and 5. |
| D | 7 | Needs 6. |
| E | 8, 11 | Parallel. 8 needs 6 and 7. 11 needs 1, 5 and 6. |
| F | 12 | Needs 11. |
| G | 13, 14 | 13 is droppable: it needs #214 merged into this branch's base. 14 is the close-out. |
| H | 15 | Optional. It needs the radar port merged. |

**Shared-file watch (in this plan):**
- `lib/brand.js` `BRAND_TABLES` and `lib/spaces.js` `TABLE_SPACE`: Tasks 3, 6, 9 and 11 each add their own lines. Run them one at a time, or rebase line by line.
- `test/prompts-snapshot.test.js`: Task 5 only.
- `lib/carousel.js`: Task 10 (`makeVideo`) and Task 11 (`fillSlides`), in different waves.
- `routes/carousels.js`: Task 8 only, as two insertions in the editor page.

---

### Task 1: Kit fields for hard rules and the daily set

**Files:**
- Modify: `engine/lib/brand-kit.js` (SCHEMA: a new group `hard_rules`, and `content.daily_options`)
- Modify: `engine/scripts/brand1-kit.js`. Brand 1 gets `hard_rules: {ai_people: 'when_asked', safety: []}` and `content.daily_options: 0`, so nothing changes for brand 1.
- Modify: `engine/test/fixtures/testbrand-kit.js`. Test Brand gets `hard_rules: {ai_people: 'when_asked', safety: ['No weapons', 'No real child shown']}` and `daily_options: 3`.
- Test: `engine/test/brand-kit.test.js`, `engine/test/brand1-import.test.js`

**Interfaces:**
- Produces:
  - `ctx.hard_rules = {ai_people: 'when_asked'|'allowed', safety: string[]}`. `safety` is a list, max 10, of `sentence`.
  - `ctx.content.daily_options: number`, using `{type: 'number', min: 0, max: 5}` with default 0. Readers use `Math.round`.
  - `GROUPS` gains `'hard_rules'`, giving 16 groups.
  - Brand 1's existing rows gain the group at start through PR2b's `importKit` `'fields'` mode. There is no new code for this.

- [ ] **Step 1: Write the failing tests.**
  - `hard_rules rejects an unknown ai_people`: `validateGroup('hard_rules', {ai_people: 'never'})` throws `/hard_rules.*ai_people/`.
  - `hard_rules safety over 10 lines throws`.
  - `empty hard_rules is valid`: `validateGroup('hard_rules', {})` gives `ai_people: 'when_asked'` and `safety: []`.
  - `daily_options above 5 throws`.
  - In `brand1-import.test.js`, `brand 1 has no daily set`: `BRAND1_KIT.content.daily_options === 0`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-kit.test.js test/brand1-import.test.js`. Expected: FAIL on the unknown group.
- [ ] **Step 3: Implement** with the existing `enum`, `list`, `sentence` and `number` Spec types.
- [ ] **Step 4: Run** the same command, then `test/prompts-snapshot.test.js`, `test/brand-migrate.test.js` and `test/leftover.test.js`. Expected: PASS. If `SYSTEM` prints all groups and the snapshots change, stop: the group must not reach `SYSTEM`.
- [ ] **Step 5: Commit**: `git add engine/lib/brand-kit.js engine/scripts/brand1-kit.js engine/test/fixtures/testbrand-kit.js engine/test/brand-kit.test.js engine/test/brand1-import.test.js && git commit -m "Kit: hard_rules group and content.daily_options"`

### Task 2: The hard-rule checker (pure)

**Files:**
- Create: `engine/lib/hard-rules.js`. It may import `ads.MONEY`, `ads.rivalIn` and `market.money`. It does no DB writes.
- Test: `engine/test/hard-rules.test.js`

**Interfaces:**
- Produces:
  - `RuleResult = {rule: string, passed: boolean, detail: string}`.
  - `IMAGE_HARD = ['no_text_in_image', 'no_brand_marks', 'no_unrequested_people', 'safety']`, `SOFT = ['matches_slide']`, `TEXT = ['money_offer', 'rival_mark']`.
  - `checkImage(facts, {ctx, peopleAsked = false}) -> {passed, matches, repaint, results: RuleResult[]}`.
    - `facts = {contains_text, contains_logo, contains_people, breaks_safety: number[], matches_description, notes}`.
    - `repaint = !passed || !matches`.
    - A missing boolean, or a `breaks_safety` that is not an array, fails that rule with detail `'no answer'`.
  - `checkText(slides, ctx) -> Array<RuleResult & {slide: number}>`, failures only, with 0-based `slide`.
  - `LABEL = {no_text_in_image: 'text in the picture', no_brand_marks: 'a logo or brand mark', no_unrequested_people: 'a person nobody asked for', safety: 'a safety line', money_offer: 'an offer amount the kit does not list', rival_mark: 'names a competitor'}`.
  - `flagLine(fails: Array<{slide, rule}>) -> string|null`. It returns `'Check before posting: slide 2 (text in the picture), slide 4 (names a competitor)'`, uses 1-based slides with one entry per slide joining its labels with `', '`, and returns `null` when empty.
  - `rubricScore(scores) -> number|null`, with the weights from "Decisions". It returns null when any key is missing or outside 0-10.

- [ ] **Step 1: Write the failing tests**, using ctx literals:
  - `NOV = {capabilities: {vouchers: false}, offer: {vouchers: {amounts: []}}, market: {currency: 'USD', locale: 'en-US'}, words: {competitor_names: ['big ai news'], competitor_codes: []}, hard_rules: {ai_people: 'when_asked', safety: ['No weapons']}}`.
  - `V5` is the same with `vouchers: true` and `amounts: [5]`.
  - Tests:
    - `a clean image passes`
    - `text in the picture fails and repaints`
    - `a wrong subject repaints but stays passed` (`matches_description: false` gives `passed: true, repaint: true`)
    - `people fail unless allowed or asked`: three cases, `ai_people: 'allowed'`, `peopleAsked: true`, and neither.
    - `a broken safety line fails with its text in detail` (`breaks_safety: [0]`, detail includes `'No weapons'`)
    - `no answer fails closed` (`checkImage(null, …)` gives `passed: false`, and every hard rule's detail is `'no answer'`)
    - `news money passes` (`checkText([{text: 'OpenAI raised $40B'}], NOV)` is `[]`)
    - `an offer amount fails without vouchers` (`'Get $5 off today'` with NOV gives one `money_offer`)
    - `a listed voucher passes, another fails` (V5: `'$5 off'` passes, `'$7 off'` fails)
    - `a competitor name fails` (`'Better than Big AI News'`)
    - `flagLine joins per slide`, with the exact string above
    - `rubricScore weights` (`{stopping_power: 10, fits_hook: 0, brand_fit: 0, text_space: 0, image_quality: 0}` gives `3`, and a missing key gives `null`)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/hard-rules.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the interfaces above. The money rule uses `OFFER_WORDS` from "Decisions".
- [ ] **Step 4: Run** the same command, plus `test/leftover.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/hard-rules.js engine/test/hard-rules.test.js && git commit -m "Hard-rule checker: money, safety, brand marks"`

### Task 3: The image client

**Files:**
- Create: `engine/lib/images.js`
- Modify: `engine/lib/brand.js` (`BRAND_TABLES` gains `image_calls`), `engine/lib/spaces.js` (`TABLE_SPACE.image_calls = 'studio'`)
- Modify: `engine/lib/doctor.js` (`ENV` lists `OPENROUTER_API_KEY` and `ENGINE_IMAGE_MODEL`, by name only)
- Test: `engine/test/images.test.js`

**Interfaces:**
- Produces:
  - The table `image_calls(id, brand_id NOT NULL, production_id, purpose TEXT CHECK IN ('draft','final'), model, seed, usd REAL NOT NULL, ok INTEGER, error TEXT, ms INTEGER, created_at DEFAULT CURRENT_TIMESTAMP)`.
  - `MODEL = process.env.ENGINE_IMAGE_MODEL || 'black-forest-labs/flux-3-image-klein'`.
  - `IMAGE_USD = Number(process.env.ENGINE_IMAGE_USD ?? 0.02)`, the estimate used for cap checks.
  - `sizeFor(frame) -> [w, h]`, with `'3:4'` giving `[1088, 1440]` and `'9:16'` giving `[1088, 1920]`.
  - `paint({prompt, seed, frame, productionId, purpose}) -> Promise<{file: string, usd: number}>`.
    - It writes the image into `UPLOAD_DIR` as `ai-<hex>.<ext>` and one `image_calls` row, even on failure (`ok = 0`, `usd` = the estimate when the outcome is unknown).
    - It retries 3 times with backoff `ENGINE_IMAGE_RETRY_MS ?? 2000` × 3^(n-1).
    - It throws `ImageError` after the last try.
  - `setPainter(fn | null)` is a test seam, the same pattern as `character-swap.js` `setProvider`. `fn({model, prompt, seed, width, height}) -> {bytes, mediaType, usd?}`.
  - `monthUsd()` is registered with `spend.countAlso(() => ({made, charged}))`. `made` sums the `ok = 1` rows this month and `charged` the `ok = 0` rows. It counts every brand (`/* every brand */`, one key).
  - `IMAGE_SUFFIX = 'Leave calm empty space in the upper third for words. No text, no letters, no numbers, no words, no logos, no watermarks, no signs.'` and `NO_PEOPLE = 'No people, no faces, no hands, no characters.'`, adapted from Reel Mill `config/prompts.json` `image.suffix` and `no_people_suffix`.
  - `imagePrompt(text, {people = false}) -> string`.
- The real painter POSTs to `https://openrouter.ai/api/v1/chat/completions` with `{model, modalities: ['image'], messages: [{role: 'user', content: prompt}]}`. It decodes the first returned image data URL. It reads `usage.cost` when present, else uses `IMAGE_USD`. Before writing it, check the live request and response shape against OpenRouter's image-generation docs, and check the slug in `/api/v1/models` (free GET). Record what you found in the commit message. If the shape differs, follow the docs and keep the `setPainter` contract.

- [ ] **Step 1: Write the failing tests**, with `setPainter` stubbed to return a 4×4 PNG buffer and `usd: 0.013`:
  - `paint writes the file and one ok row`
  - `a failing painter writes ok=0 rows and throws after 3 tries`, with `ENGINE_IMAGE_RETRY_MS=1`
  - `spend.month counts image calls`
  - `sizeFor rounds to 16`
  - `imagePrompt adds no-people unless asked`
  - `rows carry the brand` (inside `withBrand(2)`, the row has `brand_id = 2`)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/images.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above. Without a key, `paint` throws `ImageError('No OpenRouter key on this machine.')` before any row is written.
- [ ] **Step 4: Run** `images`, `spend`, `brand-scope` and `brand-isolation`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/images.js engine/lib/brand.js engine/lib/spaces.js engine/lib/doctor.js engine/test/images.test.js && git commit -m "Image client: flux-3-image-klein via OpenRouter, cost rows under the cap"`

### Task 4: Judge maths (pure)

**Files:**
- Create: `engine/lib/judge.js`
- Test: `engine/test/judge.test.js`

**Interfaces:**
- Produces, ported from Reel Mill `worker/lib/judge.ts`:
  - `ranks(xs) -> number[]` (`:4-15`). Ties get the average rank.
  - `spearman(xs, ys) -> number|null` (`:18-34`). It is the Pearson correlation of the ranks, and returns null if n < 3 or either side is constant.
  - `engagement({views, likes, comments, shares}) -> number|null` (`:39-42`).
  - `pickWinner(models: Array<{model, rho_views, cost_usd}>) -> string|null` (`:74-80`). Within 0.05 of the best, the cheapest wins. On equal cost, the higher rho wins.
  - There is no `groupedSpearman`, because a run is one brand and one group.

- [ ] **Step 1: Write the failing tests** by copying the cases of Reel Mill `test/returnpipe.test.ts:155-190` "judge maths" verbatim, values included. That covers "averages tied ranks", "spearman: perfect, reversed, tied, and too few" (the tie case expects `0.82078` at 5 decimals), "engagement needs views", and "price breaks near-ties, a clear winner stays". Leave out the per-account case.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/judge.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions above.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/judge.js engine/test/judge.test.js && git commit -m "Judge maths: ranks, Spearman, winner"`

### Task 5: The prompts

**Files:**
- Create: `engine/lib/prompts/carousel-ai.js` (owner: studio; add one row to `lib/prompts/README.md`)
- Modify: `engine/test/prompts-snapshot.test.js` (4 new cases), `engine/lib/prompts/README.md`
- Test: the 4 new snapshot files, `engine/test/prompts-carousel-ai.test.js`

**Interfaces:**
- Consumes: `ask` (client.js), `imagePrompt` (Task 3, used only as text), `ctx.hard_rules` (Task 1).
- Produces. Each function has a demo answer used when `modes.claude === 'demo'`, as the other prompt files do, and each runs inside `trace.context({task})`:
  - `writeCoverDirections({title, slides: [{text}], note = '', n}) -> Promise<Array<{prompt: string, why: string}>>`.
    - Task `'cover_directions'`. It returns n different visual directions for a background with no text. `note` is the redraft note (D134).
  - `inspectImage({image: {data, media_type}, slideText, background, ctx, rubric = false}) -> Promise<{facts, scores|null}>`.
    - Task `'inspect_image'`. It asks for the `facts` shape of Task 2. The safety lines are numbered from `ctx.hard_rules.safety`.
    - With `rubric`, it also asks for `scores` 0-10 on the 5 rubric keys.
    - Bad JSON gives `{facts: null, scores: null}` and never throws. A thrown `ask` is rethrown.
  - `judgePost({image|null, caption}) -> Promise<{scores, notes}>`.
    - Task `'judge'`. This is Reel Mill `prompts.judge` (`judge-v1`), with fits_hook asked as "cover and caption tell one clear story" and text_space as "words on the cover are easy to read". It never mentions views, likes or dates.
  - `writeDailyCarousel({item, remix, exploration}) -> Promise<{title, caption, slides: [{text, bg}]}>`.
    - Task `'daily_carousel'`. It returns 5-8 slides with `text` of 22 words or fewer (D134 `SLIDE_MAX_WORDS`) and a `bg` background description with no text.
    - It cleans the answer: slides are cut to 8, text to 300 chars, empty slides dropped. Fewer than 3 slides throws "The writer gave too few slides."

- [ ] **Step 1: Write the failing tests.**
  - Add the 4 snapshot cases to `prompts-snapshot.test.js`, with fixed inputs: Test Brand values only, no FeedMe word.
  - In `prompts-carousel-ai.test.js`, cover the cleaners on a stubbed `fetch`:
    - `inspectImage returns null facts on prose`
    - `daily carousel drops empty slides and refuses under 3`
    - `judge prompt carries no number from the post` (the prompt text has no `views` or digits from a passed stats object)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/prompts-carousel-ai.test.js test/prompts-snapshot.test.js`. Expected: FAIL (no snapshot for the 4 new names).
- [ ] **Step 3: Implement** the prompts. Then run `cd engine && npm run test:snapshots` and `git status --short engine/test/snapshots`. Expected: exactly 4 `??` lines and no `M`. Read the 4 new files.
- [ ] **Step 4: Run** the same command as Step 2, plus `test/leftover.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/prompts/carousel-ai.js engine/lib/prompts/README.md engine/test/prompts-snapshot.test.js engine/test/snapshots/prompts engine/test/prompts-carousel-ai.test.js && git commit -m "Prompts: cover directions, image inspector, judge, daily carousel"`

### Task 6: Cover drafts, rounds and the checker's pick

**Files:**
- Create: `engine/lib/cover-drafts.js`
- Modify: `engine/lib/brand.js`, `engine/lib/spaces.js` (the `cover_drafts` table, space `studio`)
- Test: `engine/test/cover-drafts.test.js`

**Interfaces:**
- Consumes: `images.paint`, `imagePrompt`, `IMAGE_USD` (3); `writeCoverDirections`, `inspectImage` (5); `checkImage`, `rubricScore` (2); `carousel.setGenerated(id, key, pic)` and `slideKey` (existing, `carousel.js:133,141`).
- Produces:
  - The table `cover_drafts(id, brand_id NOT NULL, production_id NOT NULL, round INTEGER NOT NULL, idx INTEGER NOT NULL, prompt TEXT, why TEXT, seed INTEGER, file TEXT, usd REAL, passed INTEGER, score REAL, scores TEXT, check_json TEXT, note TEXT, created_at)`, with `UNIQUE(brand_id, production_id, round, idx)`.
  - Columns `productions.cover_draft_id INTEGER`, `productions.cover_checker_id INTEGER` and `productions.cover_why TEXT`, added with `addColumn`.
  - `MAX_ROUNDS = 3`, `DRAFTS_PER_ROUND = Number(process.env.ENGINE_COVER_DRAFTS ?? 4)`.
  - `estimate(n = DRAFTS_PER_ROUND) -> number`, which is `n × IMAGE_USD` plus `n × INSPECT_USD` (0.004) plus the directions call (0.005).
  - `startRound(productionId, {note = '', userId = null}) -> {round}`. It refuses when:
    - the carousel is missing;
    - a round is running ("Drafts are being painted.");
    - `rounds >= MAX_ROUNDS` ("No redrafts left.");
    - the cap would be crossed (the `pictures.js:301-304` message).

    It then runs `draftRound` on the in-memory queue, the same one-at-a-time pattern as `pictures.js:353`.
  - `draftRound(productionId, round, note) -> Promise<void>`.
    - It paints each direction with a random seed and inspects it with `rubric: true`.
    - It stores `passed` (the hard rules from `checkImage`), `score` (`rubricScore`) and `check_json`.
    - A draft whose paint throws is stored with `file = null, passed = 0`. A round where every draft failed stores its error.
    - At the end it computes the checker's pick and stores it in `productions.cover_checker_id`.
  - `roundsOf(productionId) -> {newest: number, current: Draft[], earlier: Draft[], redraftsLeft: number, running: boolean}`.
  - `checkerPick(drafts) -> id|null`: the highest score among `passed = 1` with a non-null score, ties going to the lower `idx`.
  - `pick(productionId, draftId, {userId, why = ''}) -> {draft, checker, agrees}`. It throws:
    - `'That draft is from an earlier round'`
    - `'This draft broke a hard rule'` (`passed = 0`)
    - `'A cover is already picked for this round'`

    Otherwise it sets slide 0's picture through `carousel.setGenerated(id, slideKey(id, 0), {file, ai: true})`. It writes `cover_draft_id` and `cover_why` (max 200).
  - `revealed(p) -> boolean`, which is `Boolean(p.cover_draft_id)`. Scores and the checker's pick may be shown only when this is true.

- [ ] **Step 1: Write the failing tests**, with `setPainter` stubbed and `ask` demo mode or a stubbed `fetch`:
  - `a round paints 4 drafts and stores scores`
  - `the checker picks the top passed score, hidden until the pick` (`roundsOf` returns drafts, and `revealed(p)` is false before the pick)
  - `only the newest round can be picked` (start round 2, then picking a round 1 draft throws)
  - `a failed draft cannot be picked`
  - `a second pick in a round is refused`
  - `no fourth round` (after 3 rounds, `startRound` throws `'No redrafts left.'`)
  - `the cap refuses a round before any paint` (`ENGINE_PRODUCE_MONTHLY_USD=0`, the painter is never called)
  - `a pick puts the draft on slide 1 as AI`
  - `another brand cannot see or pick the drafts` (inside `withBrand(2)`, `roundsOf` is empty and `pick` throws)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/cover-drafts.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `cover-drafts`, `carousel`, `brand-scope` and `brand-isolation`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/cover-drafts.js engine/lib/brand.js engine/lib/spaces.js engine/test/cover-drafts.test.js && git commit -m "Cover drafts: rounds, newest-round pick, checker's pick"`

### Task 7: Finals, the repaint and the flag

**Files:**
- Create: `engine/lib/finals.js`
- Test: `engine/test/finals.test.js`

**Interfaces:**
- Consumes: Tasks 2, 3, 5 and 6, plus `carousel.slidesOf` and `setGenerated`.
- Produces:
  - `FINAL_ATTEMPTS = 3`.
  - `estimate(p) -> number`: the slides to paint × `FINAL_ATTEMPTS` × (`IMAGE_USD` + `INSPECT_USD`), which is the worst case.
  - `start(productionId, {userId}) -> void`. It refuses when there is no picked cover ("Pick a cover first."), when finals are already running, and when the cap would be crossed (checked on the worst case).
  - `paintFinals(productionId) -> Promise<{painted: number, flagged: number[]}>`.
    - It paints only slides with **no picture**. A real photo (`file && !ai`) is never touched.
    - Slide 0 already holds the picked cover. It is inspected once, with no repaint, because the draft check passed.
    - Prompt: `imagePrompt(`${s.bg || `A background that fits: ${s.text}`}. Same visual style as: ${draft.prompt}`)`.
    - Seed: `(draft.seed + n + attempt * 7919) % 2147483647`.
    - For each attempt: paint, then `inspectImage`, then `checkImage`. It stops when `!repaint`.
    - A paint or `ask` that throws counts as a failed attempt. On the last attempt the last painted image is kept. If none was painted, the slide stays empty and gets `check.error`.
    - It writes `slide.check = {passed, matches, results, attempts, error?}` into the slide JSON through `carousel.js`'s save path.
  - `flagOf(p) -> string|null`. It is `flagLine` over the slides with `check.passed === false`, plus `checkText(slidesOf(p), brandCtx())`. The publishing port and Hub read it.
  - `onRepaint` is a hook point used by Task 13: `onRepaint({productionId, slide, attempt, failed: string[], usd})`. It defaults to a no-op.

- [ ] **Step 1: Write the failing tests**, with stubbed painter and inspector answers given as a queue:
  - `a clean first paint stops at 1 attempt`
  - `text in the picture repaints, then passes on attempt 2` (`attempts === 2`, and the seeds differ by 7919)
  - `three failures keep the last image and flag` (`flagOf(p) === 'Check before posting: slide 3 (text in the picture)'`)
  - `a wrong subject repaints but does not flag`
  - `a real photo is never repainted` (one uploaded slide, the painter called 0 times for it, and its file unchanged)
  - `an inspector that always throws flags, never crashes`
  - `money in the words flags without a repaint` (a slide text `'Get $5 off'` on Test Brand with amounts `[5]` passes; on a ctx without vouchers it is flagged and the painter call count is unchanged)
  - `the cap refuses before any paint`
  - `no picked cover refuses`
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/finals.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above. If `carousel.js` has no exported way to write one slide's `check`, add `export function setCheck(id, n, check)` next to `setGenerated`. It is a single function. Name it in the commit.
- [ ] **Step 4: Run** `finals`, `cover-drafts`, `carousel` and `hard-rules`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/finals.js engine/test/finals.test.js engine/lib/carousel.js && git commit -m "Finals: inspect, repaint up to 3, flag Check before posting"`

### Task 8: Studio screens for covers, the pick bar and the flag

**Files:**
- Create: `engine/routes/carousel-covers.js` (router and view helpers `coversView(p)` and `checkChip(p)`), `engine/public/covers.css`
- Modify: `engine/routes/carousels.js` (the editor at `:172` imports and renders `checkChip(p)` next to the pill, and `coversView(p)` before `#slides`; nothing else)
- Modify: `engine/server.js` (`app.use` the new router)
- Test: `engine/test/carousel-covers.test.js`

**Interfaces:**
- Consumes: Tasks 6 and 7.
- Produces routes. All take `requireUser`; paid actions also take `requireAdmin` and `requireOwnLogin`, as `carousels.js:274` does:
  - `POST /productions/:id/covers/draft` with body `note`, max 200. It calls `startRound` and redirects to `#covers`.
  - `POST /productions/:id/covers/pick` with body `draft` and `why`. It calls `pick`. A thrown error is a 400 with a flash.
  - `POST /productions/:id/finals`. It calls `finals.start`.
- The view:
  - `coversView(p)` is a `<section class="card" id="covers">`.
    - Before any round: one button, "Draft 4 covers (about $X)", where X is `estimate()`.
    - The newest round's drafts are radio cards showing the image with slide 1's text in the carousel's look. A failed draft shows its failed labels and has no radio.
    - Earlier rounds sit in a collapsed `<details>`.
    - A redraft box (a note plus "Ask for new drafts", shown only when `redraftsLeft > 0`).
    - A `.pickbar` with `position: sticky; bottom: 16px`. It shows the chosen draft, the optional why, what is missing ("Pick a draft"), and the primary button "Use this cover", which is disabled while something is missing. The disabling is done server-side by state and client-side by a few lines of inline JS on change.
    - After the pick: scores on every draft, and the line "Vetto's checker would have picked draft N" or "Vetto's checker picked the same draft". Then the button "Paint the other slides in this style (up to about $Y)".
  - `checkChip(p)` is `flagOf(p)` in a `.bad-text` chip, or empty.
  - `covers.css` uses only tokens and spacing that `design-system.test.js` accepts. It is linked from the editor page the same way `posting.css` is (`routes/posting.js:472`).

- [ ] **Step 1: Write the failing tests** with `createApp` and supertest-style requests, as `test/carousel.test.js` does:
  - `the editor shows the draft button with its price`
  - `the checker's pick and scores are absent before the pick` (the HTML has no `data-score` and no "checker")
  - `an earlier-round pick is a 400 with the message`
  - `after a pick the editor shows the checker line and the finals button`
  - `a flagged carousel shows Check before posting`
  - `a viewer without admin cannot start a paid round` (403)
  - `the design check passes`: run the `design-lint` helper the same way `design-system.test.js` does, with `covers.css` included
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/carousel-covers.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the routes and the view.
- [ ] **Step 4: Run** `carousel-covers`, `carousel`, `design-system`, `page-types`, `nav` and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/routes/carousel-covers.js engine/public/covers.css engine/routes/carousels.js engine/server.js engine/test/carousel-covers.test.js && git commit -m "Studio: cover drafts, newest-round pick bar, finals and the flag"`

### Task 9: The judge blind test, run and page

**Files:**
- Create: `engine/lib/judge-run.js`, `engine/routes/judge.js`
- Modify: `engine/lib/brand.js` and `engine/lib/spaces.js` (`judge_runs` and `judge_scores`, space `studio`), `engine/lib/space-pages.js` (`studio` gains `'/studio/judge'`, `TYPES['/studio/judge'] = 'B'`), `engine/server.js`
- Test: `engine/test/judge-run.test.js`

**Interfaces:**
- Consumes: `spearman`, `engagement`, `pickWinner` (4); `judgePost` (5); `rubricScore` (2); `tiktok.queryVideos` (existing, `lib/tiktok.js:201`).
- Produces:
  - Tables:
    - `judge_runs(id, brand_id NOT NULL, status CHECK IN ('running','done','error'), models TEXT, n INTEGER, result TEXT, cost_usd REAL DEFAULT 0, error TEXT, created_by INTEGER, created_at, finished_at)`
    - `judge_scores(run_id, brand_id NOT NULL, model, video_id, score REAL, scores TEXT, notes TEXT, had_image INTEGER, ok INTEGER, error TEXT, cost_usd REAL, ms INTEGER, PRIMARY KEY(run_id, model, video_id))`
  - `CANDIDATES()`: `ENGINE_JUDGE_MODELS` split on commas, or `[config.claude.model]`.
  - `MIN_POSTS = 10`, `PARALLEL = 4`, `CALL_USD = 0.004` (the estimate).
  - `postsFor() -> Array<{video_id, caption, production_id, views, likes, comments, shares}>`. These are the current brand's `tiktok_videos` with `boosted = 0`, each joined to its latest snapshot with views not null.
  - `estimate(models, n) -> number`.
  - `start({models, userId}) -> runId`. It throws:
    - `'The test needs at least 2 models.'`
    - `'Only N posts have views; the test needs 10.'`
    - `'A test is already running.'`
    - the cap message
  - `run(runId) -> Promise<void>`.
    - For each model and post it calls `judgePost` with a model override. The `ask` `model` option is passed through `judgePost`'s `{model}` option; add that option in this task, and it changes no snapshot.
    - The image is the first slide file of the production, else `queryVideos` → `cover_image_url` fetched (8 MB or less, never stored), else none.
    - It never throws per post (`ok = 0` and an error).
    - At the end it writes `result = {models: [{model, rho_views, rho_engagement, n, failed, cost_usd}], winner, cost_usd}`.
  - `spend.countAlso` counts `judge_scores.cost_usd` this month.
  - Routes, both `requireUser` and `requireAdmin`:
    - `GET /studio/judge`: the start form, with candidates ticked, the post count and the estimate "about $X: one call per post per model". Also the runs list and the latest result table: model, ρ views, ρ engagement, n/failed, cost, and a "winner" chip.
    - `POST /studio/judge`: start a run.
  - Honest zero: "0 posts have views yet. The test needs 10."

- [ ] **Step 1: Write the failing tests:**
  - `posts without views and boosted posts are left out`
  - `fewer than 10 posts refuses with the count`
  - `the model never sees a number` (spy on the prompt, which has none of the seeded view or like counts)
  - `a perfect judge gets rho 1 and wins` (a stub answer whose score is monotonic in seeded views for model A and random for model B; A wins)
  - `a failing call is counted, not fatal`
  - `the cap refuses before any call`
  - `another brand's runs are invisible`
  - `GET /studio/judge says 0 posts honestly`
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/judge-run.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `judge-run`, `judge`, `page-types`, `nav`, `brand-scope`, `brand-isolation`, `design-system` and `prompts-snapshot`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/judge-run.js engine/routes/judge.js engine/lib/brand.js engine/lib/spaces.js engine/lib/space-pages.js engine/server.js engine/lib/prompts/carousel-ai.js engine/test/judge-run.test.js && git commit -m "Judge blind test per brand: Spearman with views, within the cap"`

### Task 10: Pan-and-zoom motion

**Files:**
- Modify: `engine/lib/carousel.js` (`makeVideo` at `:362`)
- Test: `engine/test/carousel-motion.test.js`

**Interfaces:**
- Produces: `makeVideo(id, {seconds = 2.5, motion = 'none'|'panzoom'})`. With `'panzoom'`, each slide is a `-loop 1 -t seconds` input with the filter `scale=2160:-1,zoompan=z='min(zoom+ZSTEP,1.08)':d=FRAMES:s=1080x1920:fps=30`. Here `FRAMES = round(seconds × 30)` and `ZSTEP = 0.08 / FRAMES`. Even slides zoom in to the centre; odd slides pan from left to right at zoom 1.08. They are joined with the concat filter. Encoding stays libx264 crf 20 with `production.mixSong`. `'none'` keeps today's output byte for byte.

- [ ] **Step 1: Write the failing tests.** Skip when ffmpeg is missing, as `carousel.test.js` does.
  - `panzoom makes a 1080x1920 video of slides × seconds` (ffprobe width, height and duration within ±0.2 s)
  - `the first and last frames differ` (a frame grab at 0.1 s and at 2.3 s differs)
  - `default motion is unchanged` (the ffmpeg args for `'none'` equal today's: assert the built argument list through an exported `videoArgs(slides, opts)`)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/carousel-motion.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement**: extract `videoArgs(slides, {seconds, motion, out})` from `makeVideo` and add the panzoom branch.
- [ ] **Step 4: Run** `carousel-motion` and `carousel`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/carousel.js engine/test/carousel-motion.test.js && git commit -m "Carousel video: ffmpeg pan and zoom"`

### Task 11: The daily set

**Files:**
- Create: `engine/lib/daily-set.js`
- Modify: `engine/lib/carousel.js` (add `fillSlides(id, slides: [{text, bg}])`: it sets the text and `bg` of slides 0..n-1 and keeps the other fields), `engine/lib/scheduler.js` (`brandWork` calls `dailySet.due(now) && dailySet.build(now)` after the metrics block), `engine/lib/brand.js`, `engine/lib/spaces.js` (`daily_sets` and `daily_options`, space `hub`)
- Test: `engine/test/daily-set.test.js`

**Interfaces:**
- Consumes: `ctx.content.daily_options` (1); `writeDailyCarousel` (5); `coverDrafts.startRound` and `estimate` (6); `remix.latest` and `REMIX_AXES` (existing); `carousel.create` (existing `:48`); `radarFocus.ranked` if it is exported (the radar port), else newest first.
- Produces:
  - Tables:
    - `daily_sets(id, brand_id NOT NULL, day TEXT NOT NULL, status CHECK IN ('running','done','partial','error'), error TEXT, picked_k INTEGER, picked_by INTEGER, picked_at TEXT, why TEXT, created_at, UNIQUE(brand_id, day))`
    - `daily_options(id, brand_id NOT NULL, set_id NOT NULL, k INTEGER NOT NULL, production_id INTEGER, radar_item_id INTEGER, axis TEXT, exploration INTEGER NOT NULL DEFAULT 0, label TEXT, caption TEXT, UNIQUE(set_id, k))`
  - `DAILY_HOUR = Number(process.env.ENGINE_DAILY_HOUR ?? 6)`. `REPEAT_MAX = 2`, so a save is shown in at most 2 sets.
  - `count(ctx) -> number`, which is `Math.round(ctx.content.daily_options || 0)`.
  - `due(now) -> boolean`. It is true when `count > 0`, the local hour in `ctx.market.timezone` is `DAILY_HOUR` or later, and today (`todayIn(tz)`) has no set.
  - `candidates() -> radar_items[]`, filtered and ordered as in "Decisions".
  - `explorationAxis() -> axis`.
  - `build(now, {userId = null} = {}) -> Promise<{setId, options: number}>`.
    - It inserts the set row first; the unique key makes two ticks harmless.
    - It checks the cap on `count × (0.01 + coverDrafts.estimate())`.
    - For each option, the best ones first and the exploration option last: `writeDailyCarousel`, then `carousel.create({radarItemId, title, count: slides.length})`, then `fillSlides`, then a `daily_options` row, then `coverDrafts.startRound(pid)`.
    - Its status is `partial` (error `'Only N saves are ready.'`) when there are fewer candidates than `count`, and `error` when none. One option failing does not stop the next.
  - `today(now) -> {set, options: Array<option & {title, cover: file|null, flag: string|null, href: '/productions/:id'}>}|null`.
  - `pick(setId, k, {userId, why = ''}) -> {productionId, shown: number[], losers: number[]}`. It throws `'Today\'s pick is already made.'` and `'This option does not exist.'`.
  - `whyChips(n = 6) -> string[]`: the last distinct non-empty `why`s, newest first.

- [ ] **Step 1: Write the failing tests** on Test Brand (`daily_options: 3`), with stubbed `ask` and painter:
  - `brand 1 never builds` (`due()` is false inside `as-feedme`)
  - `three options, the last one a labelled new angle` (`exploration === 1` only at k=2, and its label starts with `'New angle: '`)
  - `a second tick on the same day adds nothing`
  - `one ready save gives a partial set of 1`
  - `a save shown in 2 sets is not offered again`
  - `exploration takes the least-picked axis`
  - `the cap refuses the build before any call`
  - `pick returns shown order and losers; a second pick throws`
  - `the scheduler builds at 06:00 local, not before` (call `tick` with two `now` values in the brand's timezone)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/daily-set.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `daily-set`, `scheduler-tiktok`, `carousel`, `brand-scope` and `brand-isolation`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/daily-set.js engine/lib/carousel.js engine/lib/scheduler.js engine/lib/brand.js engine/lib/spaces.js engine/test/daily-set.test.js && git commit -m "Daily set: N carousel options a day, one labelled new angle"`

### Task 12: Hub card "Today's 3 options"

**Files:**
- Create: `engine/routes/today.js` (`POST /today/pick`, plus `POST /today/build` for admins as "Make today's set now")
- Modify: `engine/lib/r16-data.js` (`liveData` gains `today: brandId ? safe(() => dailySet.hubCard(brandId, now), null) : null`), `engine/lib/daily-set.js` (add `hubCard`), `engine/public/r16/spaces/hub.js` (the card), `engine/server.js`
- Test: `engine/test/today.test.js`, and an update to `engine/test/r16-client-parity.test.js` only if its fixture needs the `today` key

**Interfaces:**
- Consumes: `today`, `pick`, `whyChips` and `build` (11), and `finals.flagOf` (7).
- Produces:
  - `hubCard(brandId, now) -> {count, day, status, note, options: [{k, title, label, exploration, cover: '/files/<name>'|null, flag, href}], picked: k|null, chips: string[]}|null`. It returns null when `count === 0`.
  - `hub.js` renders the card titled `Today's ${count} options` with one tile per option: the cover, the title, a "New angle" tag on the exploration option, and the flag chip.
    - Each tile has a "Pick this" button inside a `<form method="post" action="/today/pick">`, with hidden `set` and `k`, the why chips as radio labels, and a free-text `why` (max 200, optional, Q63).
    - After the pick it shows "Picked: <title>" with a link to the editor.
    - Honest states: "No set yet today. It is made at 06:00." and "1 of 3 options: only 1 save is ready."
    - The brand prefix: check that `public/fx/brand-path.js` rewrites form `action` (it does at `:37`) and assert it in the test.
  - `POST /today/pick` redirects to the picked option's `/productions/:id#covers`.

- [ ] **Step 1: Write the failing tests:**
  - `data.json carries today for a daily brand and null for brand 1`
  - `the pick posts, records shown order and redirects to the editor`
  - `a second pick is a 400`
  - `another brand's set id is a 404`
  - `the card text is honest when there is no set` (run `hub.js` in the same harness that `r16-client-parity.test.js` uses)
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/today.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `today`, `r16-client-parity`, `hub-welcome`, `design-system`, `page-types`, `nav` and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/routes/today.js engine/lib/r16-data.js engine/lib/daily-set.js engine/public/r16/spaces/hub.js engine/server.js engine/test/today.test.js engine/test/r16-client-parity.test.js && git commit -m "Hub: Today's options with pick and quick why"`

### Task 13 (droppable if #214 is not merged): Ledger capture for the new actions

**Precondition:** `engine/lib/ledger.js` exists on this branch's base: `git merge-base --is-ancestor origin/claude/learning-ledger HEAD`, or main contains it. If not, skip this task and say so in the PR notes.

**Files:**
- Modify: `engine/lib/cover-drafts.js`, `engine/lib/finals.js`, `engine/lib/daily-set.js`
- Test: `engine/test/carousel-ledger.test.js`

**Interfaces:**
- Consumes: `ledger.record({userId, vetto}, ev)`. `REQUIRED` needs `decide/pick` to have `chosen`, `shown` and `losers`, `change/repaint` to have `target`, `mode`, `instruction` and `usd`, and `decide/why` to have `reason`.
- Produces exactly these calls, each after its own transaction returns:
  - **The checker's pick**, at the end of `draftRound`: `record({vetto: true}, {kind: 'decide', action: 'pick', subject: {type: 'cover_round', id: `${pid}:${round}`}, dedupeKey: `cover_drafts:${pid}:${round}:checker`, payload: {chosen, shown: idsInIdxOrder, losers, by: 'checker', scores}})`.
  - **The person's cover pick**, in `pick`: `record({userId}, {kind: 'decide', action: 'pick', subject: {type: 'cover_round', id: `${pid}:${round}`}, dedupeKey: `cover_drafts:${pid}:${round}:pick`, payload: {chosen, shown, losers, checker, agrees}})`. When `why` is given, a second call `{kind: 'decide', action: 'why', parent: `cover_drafts:${pid}:${round}:pick`, payload: {reason: why}}`.
  - **A repaint by the checker**, in `finals` `onRepaint`: `record({vetto: true}, {kind: 'change', action: 'repaint', subject: {type: 'carousel', id: pid}, dedupeKey: `finals:${pid}:${slide}:${attempt}`, payload: {target: slide, mode: 'checker', instruction: failed.join(','), usd}})`.
  - **The Hub pick**, in `dailySet.pick`: `record({userId}, {kind: 'decide', action: 'pick', subject: {type: 'daily_set', id: setId}, dedupeKey: `daily_sets:${setId}:pick`, payload: {chosen: productionId, shown, losers, exploration_k, exploration_chosen}})`, plus `why` as above.

- [ ] **Step 1: Write the failing tests**: one test per call above, each asserting one `learning_events` row with the payload keys. Also `a repeated pick adds no second row` (dedupe).
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/carousel-ledger.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the four call sites.
- [ ] **Step 4: Run** `carousel-ledger`, `cover-drafts`, `finals`, `daily-set` and the ledger branch's `ledger*.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add engine/lib/cover-drafts.js engine/lib/finals.js engine/lib/daily-set.js engine/test/carousel-ledger.test.js && git commit -m "Ledger: checker's pick, cover and Hub picks, checker repaints"`

### Task 14: Close-out

**Files:**
- Create: `docs/superpowers/plans/2026-11-19-port-carousel-pr-notes.md`

- [ ] **Step 1: Run** the full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`. Expected: PASS. Re-run any timing flake alone.
- [ ] **Step 2: Run** `git status --short engine/test/snapshots`, then `git diff origin/main --stat -- engine/test/snapshots`. Expected: only the 4 added files.
- [ ] **Step 3: Grep**: `grep -rn "flux\|klein\|openrouter" engine/lib engine/routes | grep -v images.js | grep -v doctor.js` returns nothing. The model id lives in one place.
- [ ] **Step 4: Write the PR notes.** Include:
  - what shipped, task by task
  - the PO decisions and their defaults
  - what was not verified:
    - the live OpenRouter image call and its real price
    - real vision quality on klein output
    - the judge run on real posts (there are none on dev yet)
    - the Hub card in a browser at desktop width
  - whether Task 13 was dropped
  - the follow-ups (Task 15, the per-brand cap in PR6, the `ask()` OpenRouter switch)
- [ ] **Step 5: Commit**: `git add docs/superpowers/plans/2026-11-19-port-carousel-pr-notes.md && git commit -m "Port carousel: PR notes"`

### Task 15 (optional; after the radar port merges): The judge on the radar corpus

**Files:**
- Modify: `engine/lib/judge-run.js` (`postsFor({source: 'own'|'radar'})`), `engine/routes/judge.js` (a source select)
- Test: `engine/test/judge-run.test.js` (new cases)

**Interfaces:**
- Consumes: the radar port's stored plays and followers per radar item. Use its exported names, read from its plan or code at the time.
- Produces:
  - `source: 'radar'` targets outperformance = plays ÷ max(followers, 1000), the brief's formula. The image is the save's cover, `radarFocus.coverFile`.
  - `rho_views` becomes `rho_target`, with the column label "ρ outperformance" for radar.
  - The default source is `'radar'` when own posts number fewer than `MIN_POSTS`.

- [ ] **Step 1:** Write the failing test `radar source ranks by outperformance`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `judge-run`. Expected: PASS.
- [ ] **Step 5:** Commit: "Judge test on the radar corpus".

---

## Shared files (outside this plan's new files)

The controller uses this list to sequence this plan against the radar, publishing, learning-jobs and PR3-market plans.

| File | Tasks | What changes |
|---|---|---|
| `engine/lib/brand-kit.js` | 1 | New group `hard_rules`, and `content.daily_options` |
| `engine/scripts/brand1-kit.js` | 1 | The two brand 1 values |
| `engine/test/fixtures/testbrand-kit.js` | 1 | Test Brand values |
| `engine/test/brand-kit.test.js`, `engine/test/brand1-import.test.js` | 1 | New cases |
| `engine/lib/brand.js` (`BRAND_TABLES`) | 3, 6, 9, 11 | 7 table names |
| `engine/lib/spaces.js` (`TABLE_SPACE`) | 3, 6, 9, 11 | 7 entries |
| `engine/lib/space-pages.js` | 9 | `/studio/judge` in PAGES and TYPES |
| `engine/lib/doctor.js` (`ENV`) | 3 | 2 env names |
| `engine/lib/carousel.js` | 7 (maybe `setCheck`), 10 (`makeVideo`/`videoArgs`), 11 (`fillSlides`) | The ledger branch #214 also edits it (`:19` import, `:181` edit capture), so expect a small merge |
| `engine/routes/carousels.js` | 8 | Two insertions in the editor page |
| `engine/server.js` | 8, 9, 12 | Three `app.use` lines. The publishing port also adds routes |
| `engine/lib/scheduler.js` (`brandWork`) | 11 | One call. The radar port (daily search) and the learning jobs (nightly) add calls here too |
| `engine/lib/r16-data.js` | 12 | The `today` key. The learning jobs' "what I learned" card likely adds a key too |
| `engine/public/r16/spaces/hub.js` | 12 | A new card. The learning jobs also add a Hub card |
| `engine/test/r16-client-parity.test.js` | 12 | Only if its fixture needs `today` |
| `engine/test/prompts-snapshot.test.js` | 5 | 4 new cases (append only) |
| `engine/lib/prompts/README.md` | 5 | One row |

Read but not changed: `lib/radar-focus.js`, which the radar port changes; this plan only calls `ranked` if it exists. Also read only: `lib/remix.js`, `lib/tiktok.js`, `lib/spend.js`, `lib/production.js`, `lib/pictures.js` and `lib/ads.js`.

Interfaces offered to other plans:
- `finals.flagOf(p) -> string|null`, for the publishing port's send screen.
- `dailySet.today(now)` and the `daily_sets`/`daily_options` tables, for the learning jobs (losers, exploration and the replay test).
- `cover_drafts.score` and `productions.cover_checker_id`, for calibration.

## Risks

- **`ask()` calls Anthropic directly today** (`client.js:58`). The judge's "candidate models" are only Claude ids until the OpenRouter/spend port switches `ask()`. A run with 1 candidate is refused (PO decision 3). Until then, vision runs on whatever `config.claude.model` is.
- **The flux-3-image-klein slug and its OpenRouter request shape are unverified.** Task 3 checks them first with free calls. The per-image price is an estimate (`ENGINE_IMAGE_USD`) until `usage.cost` is seen.
- **The cap is machine-wide** (`ENGINE_PRODUCE_MONTHLY_USD`, default $30). It is not the $25 OpenRouter key limit, and not per brand (PR6). The key's own limit is the hard stop. The daily cost estimate (about $0.3-0.5 a day) is unverified.
- **The judge on dev has no posts until the account has posted at least 10 times.** Task 15 (radar corpus) is what makes it useful in week 1.
- **Merge friction.** `carousel.js` is shared with #214. `scheduler.js`, `server.js`, `r16-data.js` and `hub.js` are shared with the radar and learning-jobs plans. Each change here is a small, additive insertion.
- **Vision quality.** Klein may paint pseudo-letters, so `no_text_in_image` may fail often and spend 3 paints per slide. Watch the attempts in `slide.check` during week 1.
