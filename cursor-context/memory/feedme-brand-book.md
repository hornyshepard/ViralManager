---
name: feedme-brand-book
description: "FeedMe's official brand book (5 Oct 2026) is in the engine via PR #47 - pink #FF2F89 not coral, Lilita One + Onest not Barlow, the wink face as signature; open questions for Dumitru"
metadata:
  node_type: memory
  type: project
  originSessionId: ac73154f-845d-467d-8fb9-b46f567ef523
  modified: 2026-10-05T07:49:46.542Z
---

On 5 Oct 2026 Dumitru gave the FeedMe brand book (PDF printed from feedmeplzthanks.com/kitchen/pantry/print.html, 44 pages) and asked that the platform know the brand and its visual identity. Built as PR #47 (branch brand-book, worktree .claude/worktrees/brand-book). Dumitru asked me to merge it, and it was merged at 10:44 on 5 Oct 2026 (8aedc1c, on top of #50). It went live when up.js respawned server.js at 10:46.

What the book says (now the source of truth):
- colours: cream #FCF1D4, ink #16100C, pink #FF2F89, paper #FFFFF6, plus accents for tags. Coral #FF5C5C was a guess from the site and is wrong;
- type: Lilita One for display, Onest for reading. Barlow Condensed is not a FeedMe font;
- the face (one eye, a wink, a pink tongue #FF5087) is the signature and the app icon. It is not BLOB;
- names: "Feed Me" every day; "feedmeplzthanks" is the full name, always spelled "plz";
- the tagline "Stop scrolling. Just eat." stays exactly as written.

What PR #47 does:
- `engine/lib/brandbook.js` holds the book as data;
- after the audit, the book is not written into the rulebook ([[brand-book-is-knowledge-not-rule]]). It is a knowledge base: the Brand book tab at /brand/book and /brand/book.json, with the kit given to the chat only when asked;
- statics and video captions use pink;
- fonts are in `engine/public/fonts`: Lilita One, Onest-Variable for Chrome, and Onest-Bold as a static cut for Hypit. Dumitru approved the download on 5 Oct. Lines break by measured width (`emWidth` in brandbook.js). Every build copies the fonts to production/hypit/assets/fonts. Barlow is removed from the engine;
- statics: "Feed Me" is typeset; the face (`engine/public/feedme/face.svg`, vectors from page 5 of the PDF) is added only when a person ticks "Sign with the face", which is off by default (Dumitru, 5 Oct);
- live rulebook v8 (5 Oct, done directly with a backup at engine/data/backups/engine-before-codes-and-plz-2026-10-05.db):
  - "Code: colours" and "Code: typeface" now hold the book's facts in one line each, status ok;
  - every "pls" is now "plz", as Dumitru decided;
- the proposal (system/BRAND-BRAIN-PROPOSAL) drops rows 8 and 9 and uses plz; its 25 other rows still apply.

**Why:** the platform judged and drew FeedMe with guessed codes. The brand book replaces the guesses.

**How to apply:**
- Still open, waiting for Dumitru:
  - the book's 124 illustrations. They are in https://feedmeplzthanks.com/kitchen/pantry/feed-me-illustrations.zip, behind Cloudflare Access (team flumeai), so I cannot fetch it. Dumitru will download it himself; on 5 Oct he said "until I have it, it's fine as it is". The PDF holds only the burger, the 4 household roles and the capsule art. When the zip arrives, the plan is:
    - keep the original files unchanged under engine/public/feedme/illustrations/ by category;
    - add a gallery to the Brand book tab;
    - add an optional "Add an illustration" pick on statics, off by default;
    - let the chat see them only when asked.
- Decided 5 Oct: BLOB stays separate from the face, and both are always optional (PR #54, merged by Dumitru; live when server.js restarted at 10:59 on e9f1398: statics ticks, drop page logo tick, prompts never offer them by default; live rulebook v10).
- Never redraw or let AI draw the face. See [[no-blob-without-confirmation]] and [[vetto-core-idea-digital-persona]].
