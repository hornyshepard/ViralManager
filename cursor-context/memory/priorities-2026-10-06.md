---
name: priorities-2026-10-06
description: "Dumitru's priorities on 6 Oct 2026: first the Spyglass update (more winning ads), then the video/photo generation system (Radar adaptations, static+video ads, iterations); treg later; meeting with Floris: content plan from existing outputs, vouchers secondary"
metadata:
  node_type: memory
  type: project
  originSessionId: b83b52cc-2365-4b76-9f53-8575711743cd
  modified: 2026-10-06T09:24:17.787Z
---

**6 Oct 2026, morning.** Dumitru set the order:
1. **Spyglass:** many more winning ads in the library. It had 37; "too few ads shown".
2. **Then the generation system, video and photo,** as the main priority:
   - adapting what the team sends through the Radar;
   - ads adapted from what works, as static and video ads;
   - iterations.
3. **treg (treg.to):** later. The token is not in engine/.env yet. He will add it himself as TREG_TOKEN; never paste it in chat.

**Meeting with Floris, Meeting Notes.pdf in Downloads:**
- the pitch storytelling improved;
- the app is live with vouchers, and Jed tracks orders;
- followers are growing, many of them Dutch;
- build a content plan from what the system already made, about 80% polished is fine;
- connect the system end to end;
- vouchers are a secondary fallback, not the main hook: test 1-2 voucher posts and focus on organic interest.

See also [[fleet-review-2026-10-05]]: judged on downloads, 1,500 by 31 Oct; 5-10 posts a day; 3 campaigns for 9-11 Oct.

**Started at ~09:30:** 4 agents.
- Spyglass export to engine/data/spyglass-export-2026-10-06.json. The lead imports it after a check.
- `ads-to-production`: "Make the video ad" from an ad suggestion; "Adapt this ad" from the library into a Radar save with signal library; "Make an ad from this".
- `ai-pictures`: Nano Banana Pro pictures for statics and carousel slides, about $0.14 each, with admin approval.
- `batch-iterate`: approve several drafts at once; adapt several saves at once; "Try 5 hooks" as a hook axis; "5 headlines" for statics.

**Why:** these get pieces made faster for posting toward downloads.
**How to apply:**
- Merge after tests and a browser check on a DB copy, then restart once when no job runs.
- Ask before any paid test.
- **The content plan:** Dumitru made it himself until 8 Oct; since the 8 Oct meeting Alina writes it, one page per account ([[four-accounts-test-oct-2026]]). Don't build a Plan page in the app unless he asks.
- **The voucher deprioritisation:** proposed, not started.
- Related: [[humans-decide-veto]], [[not-everything-branded]].

**Merged and live, 6 Oct 2026, ~12:00** (main 7dbded5, 268 tests). Restarted once. DB backup: engine/data/backups/engine-before-generation-batch-2026-10-06.db.
- Spyglass: the library went from 37 to 332 ads, with 9 patterns. Brands Spyglass lacks: Thuisbezorgd, Flink, Too Good To Go, Gorillas, iFood, Rappi, Bolt Food, New York Pizza.
- #61: AI pictures for statics and carousel slides.
- #62: batch generate on /productions, batch adapt on /radar, "Try 5 hooks", "5 headlines".
- #63: "Make the video ad" from an ad idea, with 4:5 and 1:1; "Adapt this ad" from the library into a Radar save; "Make an ad from this" on finished pieces.
- No paid test has run yet. Each one waits for Dumitru's yes, and spends need his own password, which is not set yet.
- Drafts #3, #5 and #6 still have BLOB ticked from before the rule. Untick them before generating.
