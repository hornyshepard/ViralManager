---
id: qa-rubric
title: Review the video, not the prompt: seven checks, graded 0, 1 or 2
stage: 9-check
kind: recipe
applies: all
status: converged
sources: S11, OURS:qa
links: repair-protocol, run-manifest
---
**Starting point.** Use `templates/11-qa-record.md`. Grade each applicable dimension: 2 passes, 1 works with a visible flaw, 0 fails.
1. Shot sequence: every beat once, in order.
2. Identity and product lock: face, clothes, geometry, colours, logos stay.
3. State handoff: props, hands, positions change only by visible action.
4. Motion and physics: no teleporting, merging, changing counts.
5. Spatial continuity: set, side of a threshold, direction of travel.
6. Audio: lines, ambience, effects match the shot.
7. Output hygiene: duration, ratio, resolution, subtitles, watermark, stray text.

For each 0 or 1 write the time, what was seen, the likely controlling input, and one narrow repair.

**Watch.** A clean prompt is not a pass. One good sample proves nothing; compare matched runs before claiming a method is better.
