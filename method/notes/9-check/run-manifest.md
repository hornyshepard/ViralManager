---
id: run-manifest
title: Record what was run, with what, and what it cost
stage: 9-check
kind: recipe
applies: all
status: converged
sources: S11, OURS:claude-ads
links: qa-rubric, cost-ledger
---
**Starting point.** Use `templates/12-run-manifest.json`: model and platform, date, duration, ratio, resolution, seed if any, prompt hash, input assets with hashes, task id, output path, cost, review state. Keep the raw output; record any derived edit with its source hash and the time offset. Mark outputs as AI with a pending human review. No secrets.

**Why.** It makes a piece reproducible and keeps provenance honest.

**Watch.** An edited preview is never presented as a direct model generation.
