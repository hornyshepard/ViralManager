---
name: posting-queue-design
description: Why the "To post today" queue and the downloads page work the way they do (PRs #69/#70, 6 Oct 2026), and the open questions behind them
metadata:
  type: project
---

On 6 Oct 2026 I built `/downloads` (PR #69, daily FeedMe downloads + `summary()`) and `/to-post` (PR #70, the queue + "Mark as posted"). Both are live since 7 Oct 2026. Since 8 Oct the queue is also grouped per account: see [[accounts-model]].

**Choices and why:**
- **Queue order:** own material, then AI-made, then vouchers, then other creators' footage. The reasons:
  - STARE recommended starting with own material (#18, #19, #22, carousel #8).
  - Vouchers are secondary (Floris, 6 Oct: 1-2 voucher posts).
  - The rule for other creators' footage is undecided (STARE decision 2).
  - Within a group: drafts already sent first, then the oldest.
- **Routes:** `posted.routeOf` gives own / ai / original. It is meant to feed the learnings later (item 6 on the board).
- **Numbers:**
  - A post made by hand (Instagram, or a TikTok photo post of a carousel or static) goes in `manual_posts`. Its numbers go in `metric_snapshots` with source `typed:<platform>`.
  - `latest(id, platform)` keeps platforms apart.
  - TikTok videos still go through `link()` and are pulled every 6 h.
- **Downloads:**
  - Counted 1-31 Oct.
  - "days left" counts today until today is typed.
  - An empty field is unknown, never 0.

**Open (asked on the board):** who posts and when; downloads from App Store Connect or FeedMe data; whether to count from 1 Oct; which 1-2 voucher pieces to post.

**How to apply:** for the next PRs, "leave out of the queue" comes first, then batch drafts, then auto-matching of posts. The first weekly report is due Mon 12 Oct.
