---
id: create-script-frameworks
title: Four script shapes
stage: create
use: script
links: create-script-budget, explain-awareness, create-claims
source: zubair-trabzada/ai-ads-claude ads-video frameworks (MIT); the setup-payoff shape from ViralManager campaign.json; rewritten
---
Pick the shape from the awareness stage ([[explain-awareness]]). The `framework` field names it.

**setup-payoff** (unaware, problem-aware; 8–10 s). This is the FeedMe default.
- 0–2.5 s: the premise, written on screen ("Me: I'm full.").
- 2.5–5 s: the turn ("Also me:").
- 5 s to 2 s before the end: the payoff, the biggest word on screen ("DIFFERENT STOMACH."), with a visual reaction.
- The last 1.5–2 s: the end card.

**pov** (problem-aware; 8–12 s)
- "POV:" plus the situation on screen. The camera is the viewer.
- One reaction from a person or the character, one payoff, the end card.

**problem-solution-proof** (solution-aware; 15 s)
- Problem: about 25% of the runtime.
- Solution: about 45%. The app does one verified thing (swipe, Surprise me).
- Proof: about 30%. A real screen and a real dish nearby, then the CTA.

**hook-demo-cta** (product-aware; 10–15 s)
- Hook: 0–2 s.
- Demo: one feature in one continuous take.
- CTA: the last 3 s, at most 5 words.

Rules for every shape:
- The footage prompt describes silent action only: no text, logos or phone screens. Words are added locally.
- One location and one continuous action per take.
- People are original adults, never celebrities. An AI person is never presented as a real customer, and no shape is a testimonial ([[create-claims]]).
