---
id: create-shot-realism
title: Write each shot so it looks filmed, not generated
stage: create
use: script
links: create-shot-list, create-claims
source: Seedance prompt craft rewritten for FeedMe from a Seedance prompt optimizer released under CC0 1.0 (its maker's name is not used), Grégory Beyrouti's seedance-prompting-claude-skill (MIT), Reviral's awesome-ai-ugc-ad-prompts (MIT) and APImage's apimage-skills (MIT); ideas only from claude-ad-studio (no license) and novoads/agent-skills (MIT). Notices in creative/LICENSES-THIRD-PARTY.md.
---
Video models drift toward an advert: smooth skin, even light, a tidy room, a camera on rails. Push the other way. The engine writes the fixed parts; the script writes the rest.

**One order for every clip prompt**, kept by the engine: subject and motion; scene; camera; light; emotion; constraints.

**The script writes, per shot:**
- **Prompt**: the motion only, at most 20 words, with how much and how fast: "shoulders dropping slowly". One action; at most 2 in a shot under 6 s; never "then", "and then" or "followed by";
- **Camera**: the framing and one move: handheld, static, push-in, pull-back, pan, follow or tilt. Add one speed word: slow, gentle, subtle or fast;
- **Emotion**: the feeling and 2 to 4 cues in the eyes, brows, mouth or hands: "delighted, eyes widen, a wide grin";
- Locked names, word for word. Never "the same man" or "as before";
- What is there. A "no" names the thing, and the model draws it. Only words on screen, sound and defects take a "no";
- Plain words. Never beautiful, stunning, epic, amazing, breathtaking, flawless or cinematic.

**The engine adds:**
- To the still: real phone footage; one light, no fill, a visible falloff; uneven exposure; faint grain; deep focus; the named objects; the top third calm for captions; food at true size, not over-styled; packaging blank; "not studio, not commercial";
- A number and a role for each attached image. BLOB's sheet is one character in 12 poses: draw one BLOB, copy nothing else;
- To the clip: the action already underway in shot 1; everything else still, as in the still; phone sway; real-time speed; blinking faces, only when a person is in the shot.

**Checks before money is spent**, as warnings: a camera with no move from the list; more than 2 actions under 6 s; "then"; a clip prompt over 150 words; filler; "no" plus an object; a "Label:" line, which can come back as text; food that renders badly: hands handling food in a close-up, a cheese pull, cut fruit, many identical small items, branded packaging.

**When a clip fails:**
- An action smears: drop clauses until one action is left;
- A glitch: add one named negative, such as "no deformation of the cup";
- At most 2 retries per shot. A 480p draft costs about half; test the motion there.
