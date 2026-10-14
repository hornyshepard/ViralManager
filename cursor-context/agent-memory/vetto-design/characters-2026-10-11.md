---
name: characters-2026-10-11
description: Character mockups (Fred May PS2 / Frank Mey real) of 11 Oct 2026 - where they live, the design decisions, the contract handed to vetto-production, the 3 open questions
metadata:
  type: project
---

On 11 Oct 2026 HQ asked for static mockups ($0, no engine code) so vetto-production can build the characters feature to the same form. Dumitru named two characters (DECIZII 11 oct): **Fred May** = PS2 airbrushed low-poly, **Frank Mey** = realistic; two characters, not one man in two looks. Mockups in the session scratchpad `vetto-design/characters/` (index.html, characters.html, character.html?c=fred|frank, put.html, plan.html, c.css/c.js, img/, shots/, work/ with shoot/audit/walk scripts). Color (Option B as live), not Mono.

**Decisions I took (my domain):** no 6th menu place: Characters = tab under Brand brain (Brain · Characters), "+ Create" gets "Put a character in" (not "our character": there are two); never the name alone (face circle + PS2/Real look, names are confusable); approval per picture (Approve / Leave out + Undo, no "approve all"); flow reads like a chat, one thing per turn, prompt in any language; phone flow is full-screen focus mode (no tab bar, × closes, job waits on Now); real cost on the button ($0.50 for 11 s = $0.02 Claude + $0.15 first frame + 11 × $0.03; HQ's "$0.60" = 15 s), lines in "i", "$X of $Y" for the unset monthly cap; other creator's video = one warn line, not a block; refusal = plain words + "Nothing was charged" + remake route with price, code hidden; result = original and result same size, synced, one sound button (original sound), "AI-generated" pill, QA as 3 ok chips, Use / Try again with "Not quite? Say what to change"; plan chat: cast chip (face, name, look, ×), face on each shot, Make it gets a Cast row + AI label.

**Why:** Dumitru wants to "send video + prompt and get video" inside Vetto; Alina must do it on a phone.

**Built:** 12 Oct 2026 in PR #123, see [[characters-build]].

**How to apply:** when vetto-production's PRs land (lib/characters.js, /characters, the swap flow), review them against these screens; offer to build `.cast`, `.face`, the chat bubble and the synced compare as shared components in style.css / lib/html.js. Open for Dumitru: other creators' videos default (swap with warning vs remake), monthly cap for character clips, Characters under Brand brain vs own menu place. Flag for vetto-brand: Frank clean-shaven in the portrait prompt vs light stubble in the video-swap prompts. Related: [[option-b-build]], [[mockup-tooling]], [[feedback-no-gradient-on-data]].
