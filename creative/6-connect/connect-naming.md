---
id: connect-naming
title: Names that join results back to the variant
stage: connect
use:
links: connect-learnings
source: irinabuht12-oss/marketing-skills utm-tracking-generator and campaign-naming-convention-builder (MIT declared); rewritten
---
**One name pattern everywhere:** campaign and ad names, asset files, exports and statics.

```
fm-{sprint}-{concept}-{variant}-{angle_type}-{hook_type}
fm-s01-c1-vA-pain-identity
```

Rules:
- Lowercase, hyphens only, no spaces.
- Never rename after launch. Make a new variant instead.

**UTM on every link out:**
- `utm_source`: tiktok, instagram or meta.
- `utm_medium`: organic or paid.
- `utm_campaign`: the sprint, such as fm-s01.
- `utm_content`: v{variant id}.

Drop pages already count reservations by `utm=v{id}`, so a reservation lands on the right variant without manual work.

**Why it matters:** platform reports export by name. A name that carries the angle and hook type can be grouped by tag without opening the app ([[connect-learnings]]).
