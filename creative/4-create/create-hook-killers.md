---
id: create-hook-killers
title: Four ways a hook dies
stage: create
use: concepts, iterate, lines
links: create-hook-tests, create-hook-types, create-language-qa, refine-iterate
source: artemnovitckii/content-skills viral-hooks (MIT); rewritten for FeedMe
---
A hook has one second to do two jobs: the viewer knows what it is about, and an open question pulls them in. It dies in one of four ways. These are the `hook_audit`. Every flag quotes the exact words that cause it, so the fix is obvious.

| killer | The hook fails when | FeedMe fix |
|---|---|---|
| delay | the subject arrives late: a greeting, "okay so", "let me explain" | cut everything before the subject: "02:47. Fridge: empty." |
| confusion | it needs a second read: nested clauses, abstract words | one idea per line, in words a friend would say |
| irrelevance | it is about us, not the viewer: "We made dinner easier" | name their moment: "“Anything is fine.” The group chat, 45 minutes later." |
| disinterest | clear and relevant, but nothing is left open | put what they believe (A) against what the video shows (B): "The group chat won't decide. Your thumb will." |

Rules:
- The A-against-B contrast must stay believable. A claim outside what the viewer can believe reads as bait.
- An empty wrapper is a delay: "POV:" or "Story time:" with no situation in the same line. Dead openers are flagged in code ([[create-language-qa]]).
- A hook may take two lines: the subject first, the contrast second.
- When iterating, fix the flagged killer first ([[refine-iterate]]).
- Like the hook tests ([[create-hook-tests]]), the audit is Claude's own check and stays hidden until the Gate 1 vote.
