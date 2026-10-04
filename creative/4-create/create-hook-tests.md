---
id: create-hook-tests
title: Seven tests every hook takes
stage: create
use: concepts, iterate, lines
links: create-hook-types, create-claims, capture-verbatim
source: zubair-trabzada/ai-ads-claude ads-hooks quality tests (MIT); rewritten
---
Every hook gets a pass or fail on each test. These are the `hook_checks`. Be strict: a fail tells the team where to work.

| Test | Passes when |
|---|---|
| 3_second | someone scrolling with the sound off understands it in 3 seconds |
| specific | it names a concrete time, place, object, number or phrase, not a category ("food", "hunger") |
| relevant | someone from the rulebook's ICP section recognises their own week in it |
| curiosity_gap | it opens a question that the video answers |
| true | no invented feature, claim, quote, statistic or customer ([[create-claims]]) |
| platform_fit | it reads like a TikTok someone would post, not like an ad |
| say_it_out_loud | a friend would say it in exactly these words |

Rules:
- **true** is a hard gate. A hook that fails it is rewritten or dropped.
- Fewer than 5 passes out of 7: rework the hook before Gate 1.
- The checks are Claude's self-assessment. Like the pre-score, they stay hidden until Gate 1 so they do not sway the vote.
