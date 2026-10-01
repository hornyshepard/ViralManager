---
id: create-script-budget
title: Timing budget for a short video
stage: create
use: script
links: create-script-frameworks, create-language-qa
source: zubair-trabzada/ai-ads-claude ads-video word budgets (MIT), tightened to the ViralManager renderer limits in PRODUCTION.md
---
**Speech**
- Each spoken line: at most 2.5 words per second of its slot.
- The whole video: at most 2.2 spoken words per second of runtime.
- The renderer refuses any line that needs more than 1.35× compression. Shorter is safer.

**Picture and text**
- First on-screen text at 0.1–1.0 s. The premise is clear by 2 s.
- The payoff lands by about 70% of the runtime.
- On-screen beats: 2–4 for 8–10 s, 4–6 for 15 s.
- At most 7 words per beat, one idea each.

**Sound off first**
- The joke lands from text and picture alone. Voice adds to it and never carries it.

**Length**
- 8–10 s is the default for FeedMe memes: one Runway take, one joke.
- 15 s needs two takes and a turn in the story.
- Longer than 15 s only for a story with three or more turns.

**Safe zone (9:16)**
- Text sits between 15% and 75% of the height.
- Text stays out of the right 12%, where the platform buttons are.
- The end card is the last 1.5–2 s: logo, slogan, nothing else.

| Duration | Max spoken words | On-screen beats |
|---|---|---|
| 8 s | 17 | 2–3 |
| 10 s | 22 | 3–4 |
| 15 s | 33 | 4–6 |
