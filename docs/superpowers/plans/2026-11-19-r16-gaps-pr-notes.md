# R16 gaps: per-account daily scan, In focus pin, keep/veto/why records (PR notes)

Branch `claude/r16-gaps`, cut from `origin/main` (67436ff). This closes the two gaps in section 5 of the Reel Mill brief
(`reelmill/docs/handoff/vetto-goal-brief.md`).

## Summary

**Gap A, part 1: the daily scan covers every connected TikTok account** (dbe0343)
- `lib/trends.js` `scan()` now loops over the brand's connected TikTok accounts (`tiktok.accounts()`), and for each
  account over the brand's watch terms.
- The watch terms are still set per brand. A brand with no connected account scans once per term, the same as before.
- `trend_scans.account_id` is a new nullable column, added with `addColumn`.
- When an account is set, the idempotency key gets an `a<id>:` segment. With no accounts the key is unchanged.
- These are unchanged:
  - `spend.guard('trend')` and its sub-cap; a cap hit stops the whole scan, across accounts too.
  - the once-a-day guard.
  - one run key for each manual press.
  - `requireAdmin` on the manual scan.
- The scheduler log line now shows how many accounts were scanned.

**Gap A, part 2: "In focus" pinning** (ed3b6a0)
- New module `lib/radar-focus.js`, which stores the pin as `brand_settings` key `focus_pin` (one per brand).
  - `pin` refuses a save that is archived or belongs to another brand.
  - `pick()` puts the pinned save first, together with its look-alike group. If nothing is pinned, the ranking is
    unchanged.
- The save page gets a "Pin to In focus" / "Unpin from In focus" button.
- The Lens In focus block shows "Pinned" and an Unpin button.
- New routes `POST /radar/:id/pin` and `POST /radar/:id/unpin`. They use `requireUser`, the same as the other radar
  changes.

**Gap B: keep/veto/edit records carry the shown order, the checker's pick and before/after** (586b822)
- **Storage choice:** nullable columns on `taste_reasons`, added with `addColumn`: `shown_order` (JSON),
  `checker_pick`, `before_text` and `after_text`.
  - The same values also go into the ledger event that `taste.record()` already writes, so no extra events are added.
  - Why columns and not the ledger alone: the brief names `taste_reasons`, and `taste_reasons` is what the prompts
    and the Brand brain read.
- `taste.record()` takes `shown`, `checker`, `before` and `after`.
  - A veto or keep payload gets these keys only when they are set, so the old payloads are byte-identical.
  - An edit's `changes` now holds the real `before`. It was always `null` before.
- Callers that now pass `shown`:
  - hook matrix keep/veto: the grid order on the page, row by row.
  - store page keep/veto: the field order on the page.
  - remix "Try again": the titles on the page.
  - campaign route reopen/kill: the route titles.
- `proposals.editedIn()`, used when a suggestion is applied with Edit, now records an `edit`:
  - before: the proposal's words.
  - after: the saved entry's same field.
  - It records only on the first save that changes the proposal's status.
  - `routes/brand.js` passes the new rule id, for a proposal that made a new section.

## Evidence

**Test counts**
| Suite | Before (origin/main) | After |
|---|---|---|
| engine (`cd engine && node --test --import ./test/setup.js 'test/*.test.js'`) | 1684 tests, 1684 pass | 1692 tests, 1692 pass, 0 fail |
| cloudflare (`cd cloudflare && npm test`) | 19 tests, 19 pass | 19 tests, 19 pass |

- The prompt snapshots and the leftover check run in the engine suite and pass. `UPDATE_SNAPSHOTS` was never set.

**New tests**, each mutation-checked: the logic was broken and the tests were seen to fail.
- `test/trends.test.js`, 3 tests. Mutation: the account loop was removed, and all 3 failed.
  - the daily scan count and keys per account; a second run on the same day gives the same keys.
  - a manual scan with accounts: one run id per press, distinct across presses.
  - the cap stops the scan between accounts.
- `test/lens-focus.test.js`, 2 tests. Mutation: the pin branch was disabled, and the tests failed.
  - the pin beats both rankings; only one pin at a time; the pinned save keeps its look-alikes; the UI text; unpin
    restores the ranking.
  - an archived save is never pinned; the pin is per brand.
- `test/ledger-decide.test.js`, 3 tests. Mutation: `shown` was dropped from hooks, `before` was nulled in
  `editedIn`, and the column writes in `taste.record` were nulled. All 3 failed.
  - the columns and the ledger payload; a plain record stays unchanged.
  - hook and store keep/veto carry the shown order.
  - a proposal edit records before/after only once.

## Merge danger

- **Duplicate searches cost money.**
  - In vetto, accounts have no watch terms or region of their own. Reel Mill's D139 gives each account its own.
  - So every account runs the same treg searches: the cost of a daily scan is multiplied by the number of accounts
    (about $0.001 a call).
  - Snapshots are duplicated, and the videos total in the last-scan summary is inflated.
  - The spend sub-cap still limits the total.
  - Per-account terms and region would remove the duplicates. That is a separate change.
- **Schema changes.** Five nullable columns are added with `addColumn`; there is no backfill:
  - `trend_scans.account_id`
  - `taste_reasons.shown_order`, `checker_pick`, `before_text` and `after_text`
- **New taste rows.** `proposals.editedIn` now writes a `taste_reasons` row (verdict `edit`) and a `change/edit` ledger
  event. Before, it wrote neither. Anything that counts taste rows per brand will see these.
- **Idempotency key change.** The daily scan's key changes for brands that have connected accounts. On the deploy day a
  brand that already scanned can scan once more.

## Not done

- **Checker pick.** No keep/veto path outside the cover drafts has an automatic checker, so no caller passes `checker`
  yet. `taste.record` supports it. The cover drafts already store their checker's pick in the ledger.
- **Per-account watch terms and region.** These do not exist in vetto. All accounts use the brand's terms and market.
- **Trends page.** `routes/trends.js` does not show `account_id` per scan.
- **Scheduler test.** No test covers a scheduler tick with accounts. The scan logic is tested directly through `scan()`.
- **Edits outside proposals.** The edit paths that do not go through `taste.record` already carried before/after in
  the ledger (`lib/carousel.js`) and were not changed.
