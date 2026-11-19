# PR3 brand files: PR notes

Branch `claude/pr3-brand-files`, cut from `claude/port-carousel` 19d4baf. Plan: `2026-11-19-pr3-brand-files.md`, Tasks 1-7.

## Summary

Every brand file now lives at `brands/<brand_id>/<kind>/<name>` under the data folder. Only `engine/lib/brand-files.js`
builds these paths (`brandDir`, `brandFile`, `brandFileForRead`, `uploadDir`, `multerDest`). A lint enforces this rule.
Routes that serve a file get the brand from the signed-in brand. Public routes (drop pages, panel media, the media host)
get the brand from the row. For brand 1 only, `brandFileForRead` falls back to the legacy `data/uploads`, so old uploads
still show until the migration runs.

The work also moved code that is not in the plan onto brandDir/brandFile, with no other logic changes:
- radar trend scan (no files);
- `routes/carousel-covers.js`;
- `lib/judge-run.js`;
- the daily set, through `images.js`.

Commits:
- 3a5c7f2 Task 1: brand-files module.
- 4f3e75a: coordinator cherry-pick of 7d14e5e.
- 087d8d4 Task 2: renders, finals, end clips.
- c843f7b Task 3: statics, carousels, pictures, character thumbs.
- 1104be1 Task 4: radar packs, recordings, footage, board and sprints, characters, look.
- d9e9bcf Task 5: drop pages, panels, media host.
- 13881c5 Task 6: isolation test 5 and the path lint.
- 068059c Task 7: the start.sh brands mount and the copy-only migration.

Product-owner decisions (default taken):
1. Brand 1 keeps reading its logo and characters from the image until the one-week check. **Default taken.**
2. A person deletes the old copies one week after the dev migration. **Default taken.**

## Evidence

- Engine: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'` gives **1600 tests, 1600 pass, 0 fail**.
- Cloudflare: `cd cloudflare && npm test` gives **19 tests, 19 pass, 0 fail**.
- The 55 prompt snapshots are byte-identical. `git diff --stat 19d4baf -- engine/test/snapshots engine/test/leftover-allow.json` is empty.
- `UPDATE_SNAPSHOTS` was never set. `leftover-allow.json` is unchanged.

Key tests:
- `engine/test/brand-file-keys.test.js`: path rules, traversal refusal, the brand 1 legacy fallback, and the lint
  "no runtime file builds a brand path by hand".
- `engine/test/brand-file-routes.test.js`: per route, a file is written to and served from the brand's folder.
- `engine/test/publish-send.test.js`: "the publish manifest is v2 under the brand's uploads".
- `cloudflare/test/media-host.test.js`:
  - a slide is served from `brands/<id>/uploads`;
  - a v1 manifest gives 404;
  - a brand_id mismatch gives 404;
  - brand 0, a non-number brand, or the old URL without a brand gives 404.
- `engine/test/brand-files-migrate.test.js`: 8 tests. Each test runs on scratch copies only: temp folders and a
  `VACUUM INTO` copy of the test database.

The 5 review-focus tests:
1. `brand-isolation.test.js` test 5: Test Brand asks for FeedMe's file on each of the 14 FILE_ROUTES, and each request
   gives 404. The names include traversal variants. The test also checks that each route exists in the app.
2. `brand-file-routes.test.js` "a drop page serves its picture from the drop's brand".
3. `brand-file-routes.test.js` "a panel member's media comes from the panel's brand".
4. `media-host.test.js` "a manifest whose brand_id does not match the URL gives 404".
5. `brand-files-migrate.test.js`:
   - "apply copies, never moves, and rewrites recording to a basename";
   - "rollback restores the recording values from the record".

## Merge danger

**The door:** `cloudflare/container/start.sh` changes. A merge deploys it to staging.

**What happens to staging at start:**
1. start.sh mounts a second tigrisfs view, `$R2_BUCKET:brands`, at `/mnt/brands`. It waits for that mount like it waits
   for the files mount. If the mount does not come up, the container stops with "the R2 brands mount did not come up".
2. start.sh replaces `$DATA/brands` with a link to `/mnt/brands`. On an empty prefix, the first write creates the folder.
3. The legacy links stay: `uploads`, `radar`, `clean`, `thumbs`.
4. New writes go to `brands/<id>/...`.
5. Brand 1 uploads still read through the legacy fallback.
6. Until someone runs the migration on staging, these brand 1 files are **missing**:
   - radar pack frames and contact sheets;
   - look files;
   - character files.
   This is because only uploads have a fallback.
7. The publish URL format changes to `/pub/<brand_id>/<public_id>/<token>/<n>.jpg` with a v2 manifest. Old URLs and v1
   manifests give 404. Posting is off by default, so live posts should not be affected. Any TikTok pull still in progress
   with an old URL fails.
8. `cloudflare/wrangler.jsonc` changes the dev `PUB_PREFIX` from `"files/data/uploads/"` to `"brands/"`. Only the dev
   Worker has the media host (media.vetto.world, `PUB_FILES`). Staging and production have no media host, so this change
   does not affect them. The dev Worker is deployed by hand, never by CI.

**Blast radius:**
- One container per environment.
- The bucket is not changed at start: the migration copies and never moves or deletes.
- Revert: revert the merge. The legacy files are still in place.

## Manual steps

Nothing here was run against real data.

1. **Migration on dev:**
   1. Back up the db.
   2. Run `node engine/scripts/brand-files-migrate.js --db <dev db> --from <data> --to <data>/brands --dry-run`.
      Read the plan. Each line says why the file goes to that brand.
   3. Run the same command with `--apply`. It writes `brand-files-migrate-<ts>.json` next to the db.
      Conflicts make it exit 1.
   4. Run the same command with `--check`. It must print "0 missing of M."
   5. If something is wrong, run `--db <db> --rollback <record>`. It restores the `radar_items.recording` values.
      It deletes nothing.
2. **One-week check:** after one week on dev:
   - confirm that brand 1 renders, radar packs, look and characters come from `brands/1`;
   - stop the brand 1 image reads (decision 1);
   - a person deletes the old copies (decision 2).
3. Do the same on staging after the merge.

## Known gaps

- Only uploads have the brand 1 legacy fallback. Radar packs, look and characters for brand 1 are missing until the
  migration runs on an environment. This includes staging after the merge.
- The `voice.make` cache check looks in the brand folder. Before the migration, this can cause paid remakes of voice
  files that already exist in the legacy folder.
- Machine caches (`clean`, `thumbs`) stay shared between brands. Thumbs are rebuilt and are not migrated.
- Hypit assets stay shared.
- Not verified:
  - tigrisfs with two mounts in one container. `sh -n` passes only.
  - the migration against real dev data.
  - a deploy.

Deviations from the plan:
- Task 3 also moved `images.js` and `finals.js`.
- Task 4 added the server.js `BrandFileError` to 404 handler and changed doctor.
- `gates.js` is unchanged. It already used `production.fileOf` from Task 2.
- The publish manifest test is in `publish-send.test.js`, not in `brand-file-routes.test.js`.
- `LEGACY_UPLOAD_DIR` is in `brand-files.js`, not in `config.js`, because the plan's own lint forbids it in config.
- `FILE_ROUTES` is a fixture (`test/fixtures/brand-file-routes.js`), because importing a test file runs its tests.
- The migration scans every text column of each table with brand_id (JSON parsed) for upload names. It does not use a
  hand FILE_COLUMNS list.
- The three cross-brand radar_items statements in the migration are marked `/* every brand */` for the brand-scope lint.
- Several cross-brand tests passed before their fix. They are kept as guards.
