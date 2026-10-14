---
name: swap-cuts
description: Clips with cuts in "Put our character in" (PR #122, 11 Oct 2026) - why one call over a cut failed, how cuts are detected (spike vs neighbours, not 0.3), parts/billing, the short prompt budget, what is untested
metadata:
  type: project
---

PR #122 (11 Oct 2026 evening, $0, merge by HQ on Dumitru's "pune-le pe astea live"): a swap video is cut at its cuts, one call per shot, joined with the original sound.

- **Why:** the paid GTA test (Fred, Seedance, $1.82) went as ONE call over 3 cuts: after the first cut the new dancer kept his own shirt + watch, PS2 look absent, prompt 2,879 chars. HQ thought the cut was at ~7 s; the real cuts are 4.06/7.94/9.56 s (7 s is the 8 Oct segment join, mid-shot). Check frames before trusting a stated cut time.
- **Detection:** ffmpeg `select='gte(scene,0)',metadata=print` per frame; a cut = score >= 0.1 and >= 4x the 80th percentile of the 12 frames each side (+0.08), or >= 0.4 and 2x; local peak within 0.3 s. Fixed 0.3 missed every GTA cut (same dark skyline: 0.17-0.21 vs 0.005). A median baseline gave false cuts on doubled-frame/alternating clips (a crop pan in the real-background test). Verified: 17/17 cuts on the 60 s original (radar-76), none on 8 other Radar saves incl. fast dancing at 0.2-0.3 every frame.
- **Parts:** < 1 s joins shorter neighbour; Seedance bills 4-12 whole s per part, so cuts cost more (GTA 10 s: $2.37 vs $1.82); reference held on last frame to the billed length (untested whether Seedance then follows exactly). Pruna: whole seconds per part (assumed), one anchor per part ($0.14), redo per part.
- **Short prompt:** characters.describeShort fits the whole Seedance/Pruna prompt in ~1,400 (Fred 1,367): age+hair, face features not already in keep (word-overlap >= 50%), style (ps2), whole outfit, first 3 keep/avoid; drop order: features, avoid, keep. Nano keeps the full sheet.
- **Default `others: 'all'`** unless Claude says keep.

**How to apply:** after merge, the paid retest (~$2.37, new yes) tells whether short prompt + per-shot calls bring back the outfit and PS2 look; watch alignment of held references. Related: [[characters]], [[real-background]], [[free-local-verification]].
