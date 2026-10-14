---
name: chat-material-overlays
description: "PR #49 + #55 live 5 Oct 2026: chat files (M1…) go over the footage; regions R1… replace things in the original's picture; still picture with original sound; Make it now. Hypit, not Remotion"
metadata:
  node_type: memory
  type: project
  originSessionId: 5912046d-1644-4416-8ce2-975453a3038a
  modified: 2026-10-05T09:19:50.982Z
---

On 5 Oct 2026 Dumitru asked to attach his own audio, video or photo in the Radar adaptation chat, added **on top of** the existing footage. He suggested Remotion.

- **PR #49** (live 10:04): `lib/material.js`, up to 4 files a message, numbered M1, M2… per save. Claude places them in `plan.media`; `hypit-source.js` layerParts draws them over the footage, under the words, locally and free.
- **PR #55** (live 11:19, backup `engine-before-chat-simple-2026-10-05.db`). This came after Alina's test on Radar #72 went wrong: Claude rebuilt the chart from scratch and put her photo in a corner.
  - The chat prompt is now short: the last message wins and nothing is added unasked.
  - `material.findRegions` finds the photos and labels in a frame of the original and marks them R1, R2… on a grid frame drawn by Chrome. Claude covers a region by id with "over".
  - `still_at` makes a picture from the original, keeping the original's sound; the old words are painted out in the frame.
  - The "Make it now" button sits under the plan.
- **Verified with real Claude** on a DB copy, using Alina's exact message. Her photo replaced the player's photo, the label was replaced, and no patch was visible.

**Why Hypit, not Remotion:** Hypit already layers media and mixes sound. Remotion would be a new stack, and its company license is paid for companies over 3 people.

**How to apply:**
- Claude's own pixel boxes were 10-15% off, so detect regions in code and let Claude pick by id.
- Hypit takes a video trim in the appearance Recipe, not on the Item. Text align is start/center/end.
- The one-sentence risk note in the chat stays. Removing the risk notes and the likeness questions was blocked by the safety check, and Dumitru was told it is his decision.

Related: [[team-decides-in-chat]], [[content-unit-flow-priority]].
