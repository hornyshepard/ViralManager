---
id: question-hypothesis
title: One bet, one variable, locked before the data
stage: question
use:
links: question-sample-size, refine-iterate, connect-learnings
source: AgriciDaniel/claude-ads experiment-artifact (MIT); rewritten
---
Write each test as one sentence:

> If we change **[one variable]** for **[territory or audience]**, **[primary metric]** rises by at least **[minimum effect]** against **[control]**, because **[insight]**.

Then fill in the rest of the test:
- the decision it informs;
- the minimum sample per variant ([[question-sample-size]]);
- the decision date;
- the kill rule.

These map one-to-one to the sprint's locked test rules.

The variable is exactly one of: hook, visual, format, awareness. Two variants that differ in two things teach nothing, even when one of them wins.

Example (sprint s01, concept c1):

> If we change the hook from identity ("“Anything is fine.”") to contrarian ("The group chat won't decide. Your thumb will.") on the same picture, share rate rises by at least 20%, because naming the fix gives people a reason to send it to the chat.

- Primary metric: share rate.
- Decision date: day 7.
- Kill rule: under 0.5% share rate after the minimum sample.

Rules:
- Lock the rules before the first post.
- A change after locking creates a new, visible version.
- Until the decision date, every verdict is provisional.
