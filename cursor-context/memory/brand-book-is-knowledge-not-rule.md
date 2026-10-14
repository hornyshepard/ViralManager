---
name: brand-book-is-knowledge-not-rule
description: "Dumitru's call (5 Oct 2026) - the FeedMe brand book is a knowledge base to look up (colours, fonts, mascot, monogram), never a rule for adapting or producing; keep it out of the rulebook and default prompts"
metadata:
  node_type: memory
  type: feedback
  originSessionId: ac73154f-845d-467d-8fb9-b46f567ef523
  modified: 2026-10-05T08:31:34.792Z
---

The FeedMe brand book must be a knowledge base, not a rule. When a job needs colours, fonts, the mascot or the monogram, the system takes them from the book. The book must never steer how content is adapted or produced.

**Why:** on 5 Oct 2026 Dumitru asked for an audit, saying: "nici intr-un caz sa nu fie o regula de adaptare si producere". The first version of PR #47 had written 9 brand-book sections into the Brand brain rulebook. The rulebook comes first in every Claude prompt and wins, so the book's polished product voice and imagery would have pushed against the team's TikTok meme voice.

**How to apply:**
- Never put brand-book text into `brand_rules`, `brandText()` or a default prompt.
- The book lives in `engine/lib/brandbook.js`:
  - the drawings take its colours, fonts and face;
  - the adaptation chat gets `kitText()` only when the team asks (`asksForKit`), marked as reference;
  - people read it on the /brand/book tab.
- Changes to the rulebook remain the team's decision.
- Related: [[feedme-brand-book]], [[team-decides-in-chat]].
