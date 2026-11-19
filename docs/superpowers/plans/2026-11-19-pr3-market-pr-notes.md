# PR3: the market, the accounts and the goal come from the kit

Source for the PR body. Plan: `docs/superpowers/plans/2026-11-19-pr3-market.md`. Continues
`docs/superpowers/plans/2026-11-18-pr2b-pr-notes.md`.

## What it does

PR2b made the brand's identity come from the kit. PR3 does the same for the brand's market and its accounts: money,
the TikTok ads account, the goal and the downloads, the tracked-link target, the App Store page, the characters folder,
the brand's own logo and fonts, and the native share target. A capability that is off hides its pages (404) and its
tabs. A second brand with only the required minimum in its kit opens every page with no brand 1 word
(`test/brand2-bare-kit.test.js`, the AI News brand).

Brand 1 output is unchanged, except the three copy changes in PO decision 4. The 55 files in
`engine/test/snapshots/prompts/` are untouched (`git diff origin/main...HEAD -- engine/test/snapshots` is empty).
`KIT_FIELDS_VERSION` is 2. No PR3 entry is left in `test/leftover-allow.json`.

## What moved, field by field

| Before | Now (kit) | Reader |
|---|---|---|
| `'EUR'` and `€` in code; `toLocaleString` per file | `market.currency`, `market.locale`, one helper `amount(v, cur, m)` in `lib/market.js` (any ISO 4217 code) | paid, tiktok, sprints, campaigns, ads |
| `ACCOUNT` in `lib/tiktok-ads.js`; `ENGINE_TIKTOK_ADS_BC/APP/ADVERTISER/CAP` | `ads.{advertisers, bc, app, geo_ids, identities, min_daily, daily, days, cap, landing}` | `lib/tiktok-ads.js` `accountOf`, `lib/ad-launch.js` |
| `GOALS` and `ENGINE_GOAL` in `lib/next.js` / `lib/downloads.js` | `goal.target.{metric, label, room, unit, value, from, until}`; no target or `capabilities.downloads` off: no goal | `goalOf(ctx)` in `lib/downloads.js` |
| db `today()` (server time) for the downloads day | `todayIn(market.timezone)` | `lib/downloads.js` `summary` |
| downloads source key `feedme` | `own`, labelled `${core.name} data` | `sourcesOf(ctx)` |
| `TARGETS[1]` in `lib/links.js` | `links.target` (https, `{code}` once); `capabilities.tracked_links` off: `/links` and `/go/<code>` are 404 | `lib/links.js` |
| `APP_ID`, `COUNTRY`, `ENGINE_APP_STORE_*` in `lib/store-page.js` | `store.{app_id, country, lang}` behind `capabilities.analytics` | `storeOf(ctx)`; `/stage/store` 404 and no tab without it |
| plan placeholder, handle example, demo cover in code | `audience.primary`, `@yourbrand`, the kit app icon | `lib/account-plans.js`, `lib/social-accounts.js`, `lib/tiktok.js` |
| brand 1 handles in `scripts/add-test-accounts.js`, `scripts/import-tiktok-stats.js` | `engine/scripts/brand1-accounts.json`, passed with `--accounts <file>` (required) | both scripts |
| one characters folder for every brand | `files.characters` (a folder under `system/`); empty: `DATA_DIR/brands/<id>/characters` | `lib/characters.js` `dir(ctx)` |
| logo and fonts only from `engine/public` | `look.uploaded`; uploads into `DATA_DIR/brands/<id>/look/` | `routes/brand-files.js`, `lib/brandbook.js` |
| nothing read `native_share` | `content.native_share` (default 0.9) | `nativeShare(ctx, days)` in `lib/r16-data.js`, one line on the Hub |

Also in this PR: a per-request brand-context cache (keyed by the context store and `total_changes()`), the brand-scope
lint covers `brand_settings`, a kit field change must raise `KIT_FIELDS_VERSION` (pinned path list in
`test/kit-fields-version.json`), and one `mascotOf`.

### Uploads (Task 14)

- `POST /brand/files/:kind`, kind `logo-face`, `app-icon`, `font-display`, `font-reading`, `font-reading-bold`. Owner or
  editor of the brand only (the `canEdit` check of `routes/tiktok.js`; `routes/brand.js` has only an admin check).
  `.svg .png .jpg .webp` for the logo, `.ttf .otf .woff .woff2` for fonts, 2 MB. The stored name is fixed by kind
  (`face.svg`, `font-display.ttf`, ...). The kit gets the file name and `look.uploaded = true`.
- `GET /brand/files/:file` serves the current brand's folder only (`path.basename`, dotfiles denied), with
  `Content-Security-Policy: sandbox` so an uploaded SVG runs no script.
- The logo URL is `/brand/files/<face>` for an upload, `/static/<dir>/<face>` otherwise (brand 1 unchanged). Uploaded
  fonts count when all three are uploaded; until then the neutral face is used.
- Uploaded fonts are used by the brand book page, `book.json` and the statics (`fontsOf` gives their path). The look
  picker and the width tables (`lib/text-looks.js`) know only the library faces, so a brand look with uploaded fonts is
  drawn in the native face there, with the native widths.

## PO decisions and the default each took

1. What `analytics` gates: the default, App Store numbers (the store page and the App Store Connect downloads source).
   `app_store` keeps its meaning.
2. The brand 1 vouchers goal: the default, one target per brand; `ENGINE_GOAL` is gone. Switching means editing the kit.
3. USD rows on brand 1: the default, accepted (`en-NL` formats a USD row as `$ 1.234,50`). Not checked against live data.
4. Copy changes for brand 1: the default, all three accepted (plan placeholder from `audience.primary`, `@yourbrand`,
   the demo cover from the kit app icon or none).
5. `native_share`: the default, a read-only Hub line ("90% native of 10 pieces in the last 30 days, against a target of
   50%.", or "No pieces yet ..."). Auto-branding does not change.
6. File uploads: the default, local disk under `DATA_DIR/brands/<id>/` with `multer`. R2 is a later PR.
7. The two one-off scripts: the default, their brand 1 data in `engine/scripts/brand1-accounts.json` (in the leftover
   `SKIP_FILES`), `--accounts <file>` required.

## Data changes

### 1. Kit fields backfill (Task 5, kit fields version 2)

At start, `migrateBrands` runs the `'fields'` import for brand 1 once per version: it fills only the empty new fields
(`goal.target`, `analytics`, `links.target`, `store`, `ads.*`, `files.characters`, `look.uploaded`) and keeps every value
already set.

- Dry run, on a copy of the database: `cd engine && node scripts/brand1-import.js --db <copy.db> --mode=fields --dry-run`.
  It counts the empty fields it would fill and writes nothing.
- Rollback: `node scripts/brand1-import.js --db <engine.db> --rollback` (deletes brand 1's `kit:*` rows only), then the
  version 1 import (`scripts/brand1-import.js --apply` from the PR2b commit).

### 2. Downloads source rename (Task 8)

`renameOwnSource` in `lib/brand-migrate.js` sets `daily_downloads.source` from `feedme` to `own`, per brand. It runs at
start and is a no-op once no row has the old key.

- Dry run, on a copy of the database, read-only: `sqlite3 -readonly <copy.db> "SELECT brand_id, day, source FROM daily_downloads WHERE source = 'feedme'"`
  lists the rows it will change. (`renameOwnSource(db, { dryRun: true })` does the same in code, but importing
  `lib/db.js` runs the start migration, so do not use it on the file you want to inspect.)
- Rollback: `UPDATE daily_downloads SET source = 'feedme' WHERE brand_id = 1 AND source = 'own';` (brand 1 had the only
  rows with the old key).

## Env vars removed

`ENGINE_TIKTOK_ADS_BC`, `ENGINE_TIKTOK_ADS_APP`, `ENGINE_TIKTOK_ADS_ADVERTISER`, `ENGINE_TIKTOK_ADS_CAP`, `ENGINE_GOAL`,
`ENGINE_APP_STORE_ID`, `ENGINE_APP_STORE_COUNTRY`. None is set in `cloudflare/`. `ENGINE_TIKTOK_ADS_TOKEN`,
`ENGINE_TIKTOK_ADS_IDENTITY` and the `ENGINE_CHARACTERS_DIR` test override stay.

## Follow-ups

- Brand files into R2 (the uploads and the per-brand characters folder are on local disk).
- `routes/sprints.js` `cur()` still uses `currencySymbol`, not `amount`.
- A kit editor for the new fields (brand 2's values go through `scripts/brand-apply.js`).
- Auto-branding toward `native_share`.
- Uploaded fonts in the look picker and the width tables (`lib/text-looks.js`).

## Not verified

- Live data currencies (PO 3): no live database was read.
- The uploads on the Cloudflare container disk: nothing was deployed; the tests run on a local temp folder.
- `cd cloudflare && npm test` was not run: no file under `cloudflare/` changed.
