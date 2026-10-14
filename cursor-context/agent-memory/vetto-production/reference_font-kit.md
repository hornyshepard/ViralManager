---
name: font-kit
description: The native font kit (step 1.8, PR #82, 7 Oct 2026) - which free face stands for each TikTok/Instagram style and why, licence traps (Dancing Script RFN), emoji, and how Hypit/Chrome draw looks
metadata:
  type: reference
---

**Faces chosen (compared by eye; all from github.com/google/fonts, OFL):**
- TikTok: Classic = TikTok Sans Bold; Typewriter = Courier Prime Bold (TikTok's is a bold mono slab); Handwriting = Dancing Script 700; Neon = Barlow Condensed SemiBold + glow #F2CD46, fill #FFF8E1; Serif = Gelasio Bold (Georgia-metric).
- GRWM presets from Dumitru's examples: "secret event" = Sansita Black Italic (near-exact); thin serif = Source Serif 4 Light; pink = Sansita + #F7D7E9 fill + #CF5F9C outline (the example's outline is deeper pink, not white).
- Instagram: Modern = Instrument Sans Condensed Medium; Classic = Instrument Sans Bold; Signature = Meow Script (weakest match, a bit light); Deco = Didact Gothic; Typewriter = Courier Prime; Meme = Comic Neue Bold; Elegant = Bodoni Moda Italic (opsz 28); Directional = Nunito Sans wdth 75; originals for Space Mono, Calistoga, Coiny, Anton, Montserrat, Source Serif 4.
- TikTok text palette: #FFFFFF #000000 #EA403F #FF933D #F2CD46 #78C25E #77C8A6 #3496F0 #2344B2 #5756D4 #F7D7E9 #A3895B #32523B #2F688C #92979E #333333. TikTok "outline" mode = colour fill + white (or black for white) outline.

**Licence traps:** Dancing Script declares Reserved Font Name -> keep its variable file unmodified, set weight at draw time. Others have no RFN, so static instances (fontTools instancer) may keep the name. Noto Color Emoji in google/fonts is 25 MB (SVG+COLRv1); dropping SVG + WOFF2 = 2 MB, nothing lost for Chrome.

**Hypit facts (0.2.17):** typography-track Style takes Axis (variable weight works), Glow, Shadow, Stroke, Box (continuity joined/isolated), Fill (one required). No author-level font stack from asset fonts (fonts-open Stack is catalog-only and its packages are not installed here) -> draw emoji as `<typo:Span style={emoji-style}>` with Noto as asset:Font; without it Hypit falls back to the Mac's Apple emoji and strokes it. Span style replaces the whole typography, so give it the same recipe. `hypit get --to` refuses an existing file.

**Chrome:** -webkit-text-stroke accepts em; stroke is centred, so 2x the Hypit outside width with paint-order: stroke fill. Variable face: @font-face font-weight range + font-variation-settings.

**Dumitru's picks (7 Oct evening):** TikTok Classic outline 8 px at 72 px (was 5; his "silence" example), counters stay open down to 44 px carousel text; pink preset = white outline, 3 px (5 px made the white join the words).

**Picker (#81 lookBar, lib/html.js):** it renders its own `<form>`, so never inside another form (carousel slide pickers live outside the slides form). Its client posts form-urlencoded {look, target} with Accept text/html and swaps `[data-look-preview][id]` elements from the answer page; errors come back as `?err=`. The route refuses a pick while the piece is running.

**Why:** Dumitru's 90/10 starting point (7 Oct): native TikTok/Instagram text by default, brand look only for Branded/campaigns.
**How to apply:** add a look = entry in `LOOKS` + face in `FACES` + `scripts/font-widths.py` + `scripts/fonts-css.js`; judge on rendered samples next to a real app sample. Related: [[tiktok-sans-font]], [[free-local-verification]], [[feedback-defaults-not-rules]].
