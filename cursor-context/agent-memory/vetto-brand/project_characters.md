---
name: characters-fred-frank
description: Vetto's two AI characters (Fred May = PS2, Frank Mey = realistic), what is approved, where their vetto.character/1 sheets and 11 Oct reference boards live, open ticks for Dumitru
metadata:
  type: project
---

Dumitru, 11 Oct 2026: the pink-buzzcut persona became **two characters with their own names**, not one man in two looks. **Fred May** = PS2 airbrush low-poly (draft v5 + sheet v2). **Frank Mey** = realistic (`realistic_twin`). Sheets must never say "the same man" or mention each other.

- PR #116 (`vetto-brand/characters`, open, no merge): `system/characters/<id>/character.json` in `vetto.character/1` (contract owned by vetto-production's `lib/characters.js`; never rename fields). Base refs face/full/waist/sheet first, then new roles: turnaround, head, height, hands, nails, details, emotions, emotions-body. Extra fields: `in_frame_precedents`, `sources`.
- Approved: only Frank's 4 photos of 8 Oct. Fred has NO approved image. All 11 Oct boards are `approved: false`.
- Decided 11 Oct by Dumitru: both 178 cm; Fred has fused "mitten" fingers (thumb apart) but has emotions; more realistic detail for Frank.
- 11 Oct paid boards (cap $8, spent ~$6.25, 25 calls): originals + manifests + contact.jpg in `creative/persona/fred-may|frank-mey/` (untracked), tools in `creative/persona/tools-2026-10-11/`.
- Open ticks: Fred whole sheet (4 base + 9 boards); Frank 10 boards; Frank `full.jpg`.

**Why:** the platform (Characters page, "Put our character in", character as cast in plans) only uses approved refs.
**How to apply:** when a tick arrives, flip `approved`/`status` in a PR (with Dumitru's yes); originals stay in untracked `creative/persona/`, never move or edit them. Generation lessons: [[character-sheet-generation]]. Related: [[precedents-not-rules]].
