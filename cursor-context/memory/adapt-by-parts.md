---
name: adapt-by-parts
description: "Dumitru, 6 Oct 2026: every ad or piece has 4 parts (style, layout, copy, strategy); the system reads them from the original and adapts only after the user gives a direction for every part; applies to Radar content too"
metadata:
  node_type: memory
  type: feedback
  originSessionId: b83b52cc-2365-4b76-9f53-8575711743cd
  modified: 2026-10-06T10:00:57.935Z
---

Dumitru, 6 Oct 2026: every ad has several important parts:
1. **Style:** the artistic part, meaning the visual direction.
2. **Layout:** the visual structure.
3. **Copy:** the texts.
4. **Strategy:** the product's strategic structure. That means:
   - what the ad is for;
   - which audience it reaches;
   - which pain point it uses;
   - what we want to sell;
   - what output we want.

Generation needs maximum flexibility. Examples:
- one case adapts an ad by changing only its style;
- another changes only its message.

The system must recognise these parts in the ad at hand. It adapts only after the user has given directions on every part. The same principle holds for adapting content from the Radar, not only for ads.

**Why:** the team wants to steer each part on its own. It does not want the system to remake everything at once, or to guess which part to change. This follows from [[humans-decide-veto]].

**How to apply:**
- Any adaptation (a Radar save, an ad from the library, an ad idea) first shows the original split into the 4 parts.
- Then the user gives a direction for each part. Generate stays locked until all 4 have one.
- Never change a part the user said to keep.
- Related: [[not-everything-branded]], [[team-decides-in-chat]], [[content-unit-flow-priority]].

**Decided on 6 Oct 2026:** everything goes through the 4 parts. "Adapt in detail", the 3 automatic ideas in the analysis and the automatic shot list are removed.

**Live since 6 Oct 2026, ~12:56:** PR #64, main eb94228, 270 tests. Backup: engine-before-adapt-by-parts-2026-10-06.db. What it does:
- lib/parts.js holds the parts and the three choices: Keep it, Vetto proposes, My direction.
- The analysis reads the parts. "Read the 4 parts" covers older saves, about $0.05.
- The directions become one chat message, and Claude answers with a plan, about $0.07.
- Picture ads from the library are read from their own picture.
- /radar has "Adapt several, part by part".

**Next:** the same 4-part form for iterating finished pieces (today they change one axis at a time) and for ad ideas.
