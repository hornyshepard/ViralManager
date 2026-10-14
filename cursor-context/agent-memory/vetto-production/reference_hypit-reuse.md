---
name: hypit-reuse
description: How Hypit reuse of paid outputs works and how it was proven free (build-record + satisfy, plan on a scratch copy of a real Result, result.json layout)
metadata:
  type: reference
---

Checked 8 Oct 2026 with Hypit 0.2.17, free:
- A Run takes a paid output from an earlier build with `<build-record id="kept-1" build="bld_..." output="frame-1.image"/>` + `<satisfy output="frame-1.image" candidate="kept-1"/>`; picture outputs (`frame-N.image`) can be Targets on their own, so a pictures-only Run sends only the Nano requests.
- Proof without paying: copy a project's Source + one failed Result dir (`.hypit/results/<day>/<build>/`) into a scratch Hypit project whose Profile has a fake accountId and no token, then `hypit check` and `hypit plan <run>`. Plan lists only the remaining paid requests (#25 copy: clips Run with frames 1-4 and shots 1-3 kept = 1 Seedance request, 0 Nano). The token-missing preflight error is expected. Unused `satisfy` lines are harmless ("Run choices" counts only effective ones).
- A Result's `result.json` lists `outputs` by name; paid media are `value.kind === "build-file"` (a failed build keeps the ones that finished). `hypit inspect --json --verbose` truncates the list (omittedOutputs), so read the file.
- A successful build forwards kept outputs into its own Result too: do not count those as paid again.

**How to apply:** any retry or pick-up of a paid build: take what came back, never "generate again" blindly. Related: [[phase0-learnings]], [[free-local-verification]].
