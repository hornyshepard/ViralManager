---
name: meme-line
description: The daily meme batch (PR #106, 8 Oct 2026) - its own $40 budget line, how the cap reads "do not mix, do not bypass", who gives the yes, real cost per batch and what $40 buys
metadata:
  type: project
---

The Meme account's daily batch (`/memes`, lib/memes.js, PR #106, not merged on 8 Oct): Alina starts N food memes (N = what is left of the account's posts a day), Vetto writes them in one Claude call and makes only the pictures; Use / Skip per picture; one yes makes the clips of the Use ones. Each meme = a 'generate' piece with one 8 s shot (1 Nano picture $0.14 + 8 s Seedance $0.72), branding human, TikTok Classic, account set from the start.

**Budget (Dumitru, 8 Oct: "$40 a month" for the meme batch):** I read "nu se amestecă cu plafonul general și nu-l ocolește" as two separate lines in lib/spend.js (general $30 via ENGINE_PRODUCE_MONTHLY_USD, meme $40 via ENGINE_MEME_MONTHLY_USD); a piece's line is fixed at creation by `productions.meme_batch_id`, and `canSpend` checks each piece against its own line, so neither pays for the other. The meme line also counts its Claude writing (generations task 'memes'). Told HQ this interpretation; if Dumitru meant one shared pot, it is a small change.

**Who spends:** meme routes need own-password login (requireOwnLogin), admin or editor, NOT requireAdmin. Alina gives the clip yes herself on the grid (my reading of "the yes between pictures and clips stays"); one line to make it Dumitru-only. Alina had no own password on live on 8 Oct: she sets it at /account (shared pw as current).

**Money:** a batch of 3: pictures $0.42 + writing ~$0.05-0.12 + $0.72 per clip kept → ~$2.70 all kept, ~$2.00 two kept. $40 ≈ 2 memes/day with clips from 13 to 31 Oct; 3/day runs out ~27 Oct. A photo-only meme ($0.14, free render) is the obvious cheaper route to propose.

**Why:** PLAN-CONTURI asks 2-3 memes a day on the Meme account from 13 Oct; the test is whether an account with no person can grow.
**How to apply:** when the meme budget or permissions come up, start from these choices; side fix in the same PR: `held_usd` holds a video's clips under the cap while its pictures are being made (both lines). Related: [[phase0-learnings]], [[free-local-verification]].
