# What could move into the engine (a list, not a plan)

Built so far (12 Oct 2026, vetto-flow): a piece's page shows a proposed **recipe** from `playbooks/` with steps to tick, a **review grid** (row 6 below, filled by a person), the **run manifest** of row 7 from data the engine already has, and a **retries n / 2** line at a new try (repair-protocol). The engine reads `method/` only to show these pages; no note reaches a prompt (that waits for a measured test). Everything else below is not built. Each item says where it would go and who would own it, so the work is not lost. The team decides what is worth building; every item is free to ship except where it adds paid calls.

| # | Idea | Where it would go | Owner | From |
|---|---|---|---|---|
| 1 | Timed-prompt checker (touching times, sum, words per second, handles, one spoken line once) next to the shot-list checks | `engine/lib/shots.js` warnings; logic already in `method/tools/check-prompt.mjs` | vetto-production | timecodes-touch-and-sum, canonical-lines |
| 2 | Warn when a shot names equipment as an object (drone, FPV, phone placed, camera placed) | `engine/lib/shots.js` realism checks | vetto-production | camera-motion-not-equipment |
| 3 | Closing sentence on talking shots ("ends holding a final pose") | clip prompt composer in `shots.js` / `hypit-source.js` | vetto-production | closing-frame (after TESTS 01) |
| 4 | "Relight the person to match the place" in every still that uses a sheet and a plate | `framePrompt` in `hypit-source.js` | vetto-production | relight-the-subject (after TESTS 09) |
| 5 | Seat map and a BACKGROUND line per shot when two or more people share a place | shot-list lock and composer | vetto-production | seat-map-and-backgrounds |
| 6 | Seven-dimension QA record with timestamps, stored with the run | **MVP built:** `engine/lib/method.js`, next to `lib/qa.js` (a person fills it) | vetto-flow, vetto-production | qa-rubric |
| 7 | Run manifest fields (prompt hash, asset hashes, cost, review state) | **MVP built:** `engine/lib/method.js` (`method_manifests`); to record it in `finish()` too | vetto-flow, vetto-ops | run-manifest |
| 8 | Format cards as tags when the Radar reads a save (talking head, product reveal, comedy, commercial, ...) | `engine/lib/anatomy.js` layout part. Not built: it changes the analysis prompt, so it waits for a measured test | vetto-flow | formats/ |
| 9 | Hook rate as the first column of results; one-page debrief after 7 to 14 days | `engine/lib/learnings.js` | vetto-publish | debrief-by-hook-rate |
| 10 | Test cards as the form of a precedent (question, variable, pieces, result, strength) | Brand brain precedents | vetto-brand | templates/15-test-card.md |
| 11 | Persona sheet check: how many faces; offer a one-face variant for clips | `engine/lib/characters.js` | vetto-brand | one-face-per-sheet (after TESTS 10) |
| 12 | Native caption fonts with a one-click shortcut per font | already planned in the native-look work | vetto-design | captions-in-post |

**Not proposed:** a Higgsfield integration, Meta scheduling, a cost-comparison HTML, the vendor skills' command-line steps.
