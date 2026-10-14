---
name: character-sheet-generation
description: What worked and failed making character reference boards with Nano Banana Pro on Cloudflare (Oct 2026) - mitten hands, height scale, left/right, cost tracking, local fixes
metadata:
  type: reference
---

Learned making 19 boards (+6 retries) for Fred May / Frank Mey, 11 Oct 2026:

- **Cost:** the Cloudflare answer has no token counts; book $0.25 per 4K picture (model page $120/1M output tokens, about $0.24). Keep a running total over all manifests before each call; run only ONE process per manifest file (read-modify-write races).
- **4K sizes:** 21:9 = 6336x2688, 16:9 = 5504x3072, 1:1 = 4096x4096. 4K calls took 40-190 s.
- **Mitten hands (stylised):** the model draws five fingers even with "fused" in the prompt and a mitten crop as reference (2 fails). What worked: describe the hand without the word "finger" - "a palm block, ONE flat paddle block like an oven glove, a separate thumb block" - with a crop of good hands from the same character's own body sheet as first reference. Avoid open-hand poses in body sheets (raised fists instead). Spread fingers can be fused locally (polygon over the four fingers, fill from nearest solid skin, anti-aliased edge).
- **Height:** "head at 88% of the door" is not obeyed (came out 184-193 cm). Generate figure + door, then scale each figure locally to 178 cm about its feet and draw the ruler locally; keep a no-numbers copy for engine refs.
- **Left/right:** a profile facing the RIGHT of the picture shows the character's RIGHT side. Check asymmetric marks (Frank's mole is on his LEFT cheek) before writing side hints.
- **Drift on retries:** body/emotion sheets can flip outfit or style on a retry; the first good-enough take plus a free local fix often beats a third paid try.
- Layout copying: a sheet reference pushes its own layout (a stray hand appeared in an "empty" strip) - clean it locally.
- Realistic sheets (Frank) came out strong first time: identity, stubble, mole, teeth, nails, fabric.
