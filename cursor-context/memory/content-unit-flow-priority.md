---
name: content-unit-flow-priority
description: "The user's top priority (whiteboard, 4 Oct 2026): Radar save → content unit → analyse → adapt (photo/video) → produce (AI or own footage) → iterate (style, caption, offer, pain point, ToV) → produce → showcase, plus ad suggestions"
metadata:
  node_type: memory
  type: project
  originSessionId: 6f1d5a01-0366-4910-9606-e980103a2f8d
  modified: 2026-10-04T23:13:39.247Z
---

On 4 Oct 2026 (about 23:00) the user shared a whiteboard photo and said this is the most important thing in the platform: Alina and Dumitru save content in the FeedMe Radar; each save is a **content unit**; it is analysed; then adapted in great detail into photo or video; produced either with generated footage or with footage/photos the team finds or films and sends; then **iterated** (different style, caption, offer, pain point, tone of voice); the variants are produced; then shown in a **showcase**. They also want **ad suggestions** per unit. "I want everything."

Work started the same night as three parallel branches: `unit-adapt` (deep adaptation with timed beats, film list, funnel, anchor), `unit-iterate` (variants on clean footage, free renders; style is a paid new draft) and `unit-ads-showcase` (ad concepts with copy, voucher, test plan; `/units/:radarId` page with a showcase view).

**Live since 4 Oct 2026, 23:36** (PRs #20 adapt + chat, #21 iterate, #22 ads + units/showcase; main d2a11cb; 111 tests). The app was restarted from the main checkout (Terminal tab "FeedMe Engine"). Older generated videos get "Make the footage without text" (clips exported from their Hypit build, free) before free variants. None of the new Claude prompts (adaptDeep, adaptChat, writeVariants, suggestAds) has had a real paid run yet: review the first real outputs with the user. PR #19 (Hypit README: start the worker with the key) was merged the same night (main 22c8cbe).

**First real run, 5 Oct 2026 ~00:00:** "Adapt in detail" was cut off twice (saves #64, #67; $0.20 each): claude-sonnet-5 spent all 16k output tokens thinking. Fixed in PR #23 (main 270da7a): ask() streams when max_tokens > 16k and takes `effort` (output_config); adapt 40k, adapt_chat 32k, ads 32k, iterate 24k at medium effort, 10-minute limit. A 1-cent real smoke call confirmed the stream path and effort work. Watch the next real runs' quality at medium effort; raise to high if they feel thin.

**First real chat, 5 Oct 2026 00:43 (save #69):** the user asked to keep polyphony_digital's footage, wipe the watermark and swap the LIDL logo for FeedMe's. The chat refused (reusing another creator's footage) and offered an original remake ("feedmeplzthanks Grand Prix", 15 s, TOFU) with needs: livery artwork, generic track, voucher on the end card or not. The rule held then; on 5 Oct ~01:20 Dumitru overruled it: the team decides (see [[team-decides-in-chat]], PR #32).

**TikTok photo posts, 5 Oct 2026:** PR #24 (main 1df01b4) reads /photo/ posts from the post page (yt-dlp cannot): up to 20 slides as sheets, sound, saves. Live after the 00:44 restart; #66 and #68 re-analysed (approved, ~$0.15).

**Carousels, 5 Oct 2026 ~01:10:** PR #26 (main 8b0d185) lets a Radar photo post be remade as a TikTok carousel. The team brings the pictures and words; headless Chrome draws each slide in TikTok text style, free. Live after the 01:10 restart, which also put the other session's Vetto design (#25) live; `@paper-design/shaders` is not installed in engine/node_modules yet, so the shader effects show 404s until `npm install`.
- The user wanted #66 kept "as in the original" except the last slide. We do not reuse a creator's pictures. Production #8 rebuilds the same 11 slides with Wikimedia pictures, public domain or CC0, licenses checked on the API: Van Gogh replaces Chaplin, and the Dresden codex replaces the Aztec stone.
- The last slide is BLOB "thinking" with the text "still unsolved: how feedme keeps recommending me great places". It can be swapped for an app screenshot.

**Why:** this is how the team will actually make content daily; everything else serves it.
**How to apply:** judge new work by whether it makes this chain faster or better. Keep each step one click from the Radar save. Related: [[platform-state-2026-10-04]], [[feedme-offer-facts]], [[songs-picked-per-video]].
