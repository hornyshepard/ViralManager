---
name: feedmeplzthanks-shop
description: "FeedMe merch shop mock (feedmeplzthanks.shop) built 12 Oct 2026 in shop/, 90s Win95 style in web pink/yellow, private artifact"
metadata:
  node_type: memory
  type: project
  originSessionId: 54b47340-d783-413d-9fbc-cf36a9818c94
  modified: 2026-10-11T23:33:31.698Z
---

12 Oct 2026: built a merch shop mock for feedmeplzthanks.shop in `shop/` (index.html + assets/), published as a private artifact https://claude.ai/artifact/VssLLPubL7SDjiGw33SAhk. Preview server `feedme-shop` (port 8841) in .claude/launch.json.

- Style: Dumitru's pasted "Retro / 90s" design system (bevels, Win95 windows, marquee, hit counter, construction stripes) recoloured with the FeedMe web colours from the Figma STUDY slides: pink #FD47B7, yellow #FCE802, tight Times serif like the slides. Note: the slides' web pink differs from the brand-book pink #FF2F89 ([[feedme-brand-book]]).
- Source material: Desktop folder "pagina web magazin online" (backgrounds + 6 mockups: 3 tees, 3 caps). Products cut out with macOS Vision (swift script); each tile = wallpaper + 18% black veil + product, zoom on hover, 3 per row.
- Page order (Dumitru's choice, 12 Oct): hero → totes → README → tees → customers ("Hongry royalty") → caps → construction band. 9 products: 3 yellow totes = Dumitru's own transparent PNGs used as-is over a wallpaper (never re-cut them and never flatten to JPG: black background looked horrible), 3 tees, 3 caps; items cropped flat at the top are pinned to the tile's top edge.
- Product names and prices (25/39/45/29 EUR) were placeholders chosen by Claude; the team has not decided them.

- Click on a product opens a big Win95-style viewer (hi-res copies in assets/products/lg/); click the picture to zoom 2.6x into the print.
- Working bag (12 Oct): qty, tee sizes XS-XXL (default M), remove, free shipping from 50 EUR else 4,95 EUR, then a demo checkout form that sends nothing and takes no payment (says so on the page). Bag kept in the viewer's localStorage only. Real payments would need a real shop backend (e.g. Shopify) and a team decision.
- Hero = PowerPoint-2007 showcase (12 Oct): the animated beach gif filling the frame (a GTA Vice City video was tried and Dumitru switched back to the gif) + a new product every 5 s with a different entrance effect; the slide text/photo were removed at Dumitru's request.
- Fixed bottom bar "Download the app now, or regret forever" opens a store picker. App Store link is real (apps.apple.com/app/id6778014184, from feedmeplzthanks.com); no Google Play link known, button shows "coming soon" until PLAY_STORE_URL is set.
- Uniform code gate at checkout: codes come from the app into a Google Sheet; check via Apps Script web app (shop/uniform-codes/Code.gs + README). UNIFORM_API empty until the sheet exists, demo code ROYAL-0001. Unknown code or "no app" opens the store picker. claude.ai artifacts cannot call Google (CSP), so the real check only works on the shop's own domain.

**Why:** merch as a fun brand piece next to the FeedMe content test.
**How to apply:** republish the same file path to update; ask before adding real checkout or making it public (photos of real people from Pinterest are in it).
