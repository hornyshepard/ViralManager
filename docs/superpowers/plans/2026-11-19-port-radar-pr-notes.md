# Port radar: PR notes

## What

- Trend radar: a treg TikTok search per watch term, outperformance score, ranked Lens → Trends page, Save to ideas with lineage, a daily scan.
- Per-brand spend (`lib/spend.js`): the one spend cap for the product. Every paid call asks `guard()` first: text (`claude/client.js` ask, `kb-pick.js`), media (production, pictures, character swap) and trend (each scan term). Over the cap: `SpendCapError`, nothing sent. The machine cap `ENGINE_PRODUCE_MONTHLY_USD` stays as a second ceiling.
- Stage → Spend page: brand month against the cap, trend sub-cap, cap form.
- Ledger cost events (`cost/trend_scan`, dedupe key `trend_scans:<id>`) for every scan row, ok or failed.
- Merged origin/main (#214 ledger, #217 OpenRouter); main's versions of those files are kept.

## Product rulings (differ from the plan)

- A brand with no `monthly_cap_usd` has the $200 default cap, not "no cap". A cap of 0 is refused.
- Only the approver runs a scan: `POST /radar/trends/scan` needs `requireAdmin` + `requireOwnLogin`; the button is shown only to the admin. There is no "approver" role; admin is how every other paid route reads it.
- Each manual scan has its own Idempotency-Key (a run id); the daily scan keeps one key per brand, day and term.

## Not done

- No `cost/image` ledger event: `pictures.js` already records the cost (`usd`) in its `change/repaint` event with the same dedupe key `picture_jobs:<id>`. A second event would double count and would be deduped away.

## Tests

- `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`: 1348 pass, 0 fail on the last run.
- Under heavy machine load `tiktok-dashboard-load` (2 s timing) and `batch.test.js` "Try 5 hooks" (wait timeout) failed in some runs; both pass when run alone, unchanged.
- Cloudflare tests: not touched, not run.

## Risks

- `spend.media()` counts pictures and swaps through `countAlso` sources that those modules register on import. A process that does not import them undercounts media. The server imports all of them.
- The `guard()` in `ask()` blocks every text call once a brand is over its cap (including judges and helpers). This is intended; watch for flows that do not catch `SpendCapError`.
- `trend_scans` row ids are reused if rows are deleted; a reused id's cost event would be dropped by the dedupe key. Nothing deletes scan rows today.
- The live treg response and price, and the real haiku-5.5 price through OpenRouter, are not checked live.
