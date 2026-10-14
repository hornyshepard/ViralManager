---
name: test-isolation-and-refactor-proof
description: How the engine's test isolation works (node --test --import setup) and how to prove a "structure only" refactor changed nothing (snapshots + fn.toString); traps met on 7 Oct 2026 (PRs #77, #78)
metadata:
  type: project
---

**Test isolation (PR #77, 7 Oct 2026).** `npm test` = `node --test --import ./test/setup.js test/`.
- Node 26: the `--import` module runs in each test-file child, not in the `--test` parent. Each child gets its own temp folder.
- A root-level `beforeEach` registered from the `--import` module does block every test when it throws. A root-level `before` does NOT (tests still ran). So the "refuse" guard lives in `beforeEach`.
- Spawning a nested `node --test` from inside a test: delete `NODE_TEST_CONTEXT` from its env, or it reports in the child protocol.
- Importing setup.js outside a test run (e.g. `node --import ./test/setup.js script.mjs`) prints a test summary to stdout, which pollutes JSON output. For one-off scripts, pass the env by hand (`env -i PATH=... ENGINE_DATA_DIR=...`).
- `ENGINE_HYPIT_BIN` pointing at a missing path makes `defaultRunner.available()` false: no real Hypit build can start in tests. A test that needs Hypit must call `production.setRunner(fake)`.

**Proving zero change in a split (PR #78, lib/claude.js).**
1. Before moving anything, commit a snapshot test: call every builder with fixtures, stub `fetch`, store model/options/system/user text/cleaned answer, and flip `modes.claude` to 'demo' for the demo answer (the `modes` object is shared and mutable). Point `ENGINE_CREATIVE_DIR` at fixtures so creative/ edits do not churn snapshots.
2. Move code with a script that slices line ranges and asserts every original line lands exactly once.
3. Compare: snapshot hashes before/after, and every export's `fn.toString()` + constant JSON before/after (`cmp`).
4. Mutation-check the snapshot test (one space in a prompt must fail it), then revert.
5. Tests that read source text (claude-stream.test.js regex over lib/claude.js) break on moves: grep tests for `readFileSync` of lib files first.

**Traps.**
- zsh: `$C:refs/...` applies the `:r` modifier to `$C`. Write `"${C}:refs/heads/x"` in git refspecs.
- `preview_start` may open a tab still showing another agent's port (8850): navigate to my own URL explicitly before clicking.

**Why:** "0 lost work" and "merges repaired by hand → 0" are my measures; these keep tests away from live data and make big moves reviewable.
**How to apply:** any future shared-file split (`server.js`, `lib/db.js`) or test-setup change. See [[release-checks]] for the merge/restart side.
