---
name: winning-ads-library-spyglass
description: The user's "library of ads that work" is Spyglass (MCP, installed 1 Oct 2026); a curated cache lives in engine/data/winning-ads.json and grounds ad suggestions
metadata:
  type: reference
---

When the user says "biblioteca de ads / librarie cu exemple de ads care functioneaza / winning ads", they mean **Spyglass** (https://app.spyglass.so/api/mcp), which they asked to install on 1 Oct 2026 ("vedem in timp real reclame"). It is a live corpus of Meta ads and organic TikTok/Instagram posts with hook, format, categories, days run and impression percentile. The same day they also sent six ad-skill repos (realkimbarrett/advertising-skills, zubair-trabzada/ai-ads-claude, irinabuht12-oss/marketing-skills, AgriciDaniel/claude-ads, ysntony/tiktok-ads-mcp, tenfoldmarc/meta-ads-generator-skill), which became the creative/ slip-box notes. artemnovitckii/ad-pattern-lab (MIT) is a tool for building such a library, not a library itself; the engine's anatomy labels come from it.

The engine cannot call MCP, so a curated cache is filled from a Claude Code session: `engine/data/winning-ads.json` (gitignored). First fill on 4 Oct 2026: 37 consumer items (30 Meta, 7 TikTok outliers) + Uber Eats ad-angle patterns; courier recruitment, restaurant-partner and job ads excluded (DoorDash, Picnic and Deliveroo's longest runners are mostly recruitment). Thuisbezorgd/Just Eat are not indexed in Spyglass.

**How to apply:** ad suggestions must cite library items (`based_on`) besides the ADC base. Refresh the cache weekly with the Spyglass tools (getMedia sorted LONGEST_RUN / MOST_IMPRESSIONS for META_AD, HIGHEST_OUTLIER for TikTok); getComments is charged, avoid it. Related: [[content-unit-flow-priority]].

**The library page, 6 Oct 2026** (PR #65, main 8bbd6f7, live):
- /library is a gallery of the ads themselves.
- A click opens the ad in a viewer on the page (public/library.js). The video plays with sound, and the detail and actions sit beside it.
- The arrow keys and ← → step through the ads. Links to #ex-<id> open one.
- Dumitru asked for this because a click used to download the file: the Spyglass CDN serves pictures as binary/octet-stream.
- Since #64 the library holds 332 ads.
