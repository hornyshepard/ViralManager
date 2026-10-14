---
name: human-crafted-native-look
description: "Dumitru, 7 Oct 2026: about 90% of content must look human-crafted, with native TikTok and Instagram fonts and no brand fonts or colours; brand fonts and colours only for elaborate campaigns. Wants every native font, with a shortcut for each"
metadata:
  node_type: memory
  type: feedback
  originSessionId: d4253511-29d2-4b5b-825d-b5ecdec66c88
  modified: 2026-10-07T12:30:54.853Z
---

On 7 Oct 2026 Dumitru sent GRWM examples, each with a different native text look:
- TikTok Classic, white with a black outline;
- a serif italic with a shadow;
- a thin plain serif;
- a pink text with a white outline and ✨;

He also sent the "Instagram fonts matched in Canva" list:

| Instagram style | Canva font |
|---|---|
| Modern | Decalotype |
| Classic | Neue Montreal |
| Signature | Zing Rust Script |
| Editor | Space Mono |
| Poster | Calistoga |
| Bubble | Coiny |
| Deco | Century Gothic |
| Squeeze | Anton |
| Typewriter | Courier New |
| Strong | Montserrat |
| Meme | Comic Sans |
| Elegant | Bauer Bodoni |
| Directional | Nunito Sans Cond. |
| Literature | Source Serif Pro |

What he said: content does not always need FeedMe's colours or fonts. Each content unit should feel like effortless content: relevant, interesting, funny. For more elaborate campaigns, yes, use the brand pieces (fonts, colours). For content, in about 90% of cases, no: it must look human-crafted. "This is important to remember." This is why production and adaptation need flexibility.

**What he wants built:** the generic TikTok and Instagram fonts in the engine, with **a shortcut for each font**, so the team can switch the look in one click and the piece feels hand-made.

**Why:** a native look reads as a person posting. Brand typography on every piece reads as an ad. Today the engine puts Lilita One in pink or white on every video beat, even on "Human" pieces (`lib/hypit-source.js:177`). The brand colour and typeface rows also go into every prompt (`lib/db.js:200-201`).

**How to apply:**
- The default text look for organic content is native: TikTok Classic or an Instagram style, or matched to the original's lettering.
- Brand fonts, colours, end card and closer apply only on "Branded" pieces and on elaborate campaigns or ads. The team can still choose them on any piece.
- Never report the absence of brand fonts or colours as a defect on organic content.
- Use freely licensed look-alikes of the native fonts, and check each licence.
- Related: [[not-everything-branded]], [[brand-book-is-knowledge-not-rule]], [[adapt-by-parts]].
