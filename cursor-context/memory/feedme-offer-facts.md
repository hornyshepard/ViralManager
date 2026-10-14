---
name: feedme-offer-facts
description: "Product and offer facts Dumitru confirmed on 4 Oct 2026 (group ordering, adaptive recommendations, Netherlands, sign-up vouchers of 5/10/15 euros)"
metadata:
  node_type: memory
  type: project
  originSessionId: 6f1d5a01-0366-4910-9606-e980103a2f8d
  modified: 2026-10-04T20:30:00.195Z
---

Confirmed by Dumitru on 4 Oct 2026, for the Brand brain's Offer section and `creative/4-create/create-claims.md`:
- group ordering works (everyone swipes, one order for the group);
- recommendations adapt to the user over time;
- FeedMe runs in the Netherlands (since when, and which cities first, still open);
- signing up gives a voucher with real money value: €5, €10 or €15, depending on the ad. The daily ads use these (1,500 vouchers, 1 Oct review).

Voucher condition, confirmed 5 Oct 2026: the voucher appears as soon as someone creates an account in the app, and it can be activated at once. Minimum order and end date are unknown: never claim them.

On 5 Oct 2026 Dumitru confirmed the Offer and Audience texts ("e ok, am discutat deja"). The seven sections are now status "ok" (rulebook version 7). Backup before: `engine/data/backups/engine-before-offer-confirmed-2026-10-05.db`.

On 4 Oct 2026 at about 22:55, at the user's request, the seven Offer/Audience sections of the live rulebook were filled from `brand-brain-offer-audience.md` (main checkout root, untracked), status "to confirm", as rulebook version 6 (by a script using the engine's db.js, like the Brand brain's Save). Backup before: `engine/data/backups/engine-before-offer-audience-2026-10-04.db`.

**Why:** ads may only claim what is confirmed; these facts unlock BOFU ads and anchors.
**How to apply:** treat these as verified claims; an ad names only its own voucher value, never "up to". Ask for the conditions before an ad shows them. Related: [[platform-state-2026-10-04]].
