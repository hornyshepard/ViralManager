---
name: vetto-pitch-deck
description: "The 15-slide Vetto pitch deck (5 Oct 2026): source in pitch/index.html of the main checkout (untracked), published as a private artifact"
metadata:
  node_type: memory
  type: reference
  originSessionId: 9580d041-f523-4ba8-b669-926643498630
  modified: 2026-10-05T00:47:26.280Z
---

Built on 5 Oct 2026 for the project review: 15 slides, one idea each, in the Vetto design (theme.css tokens, Koh Santepheap Light + Helvetica, Spectrum rings, the Figma art), with kinetic headings, an animated loop diagram and a skills-test slope chart. Arrow keys or click to move, F full screen, N speaker notes; under 760px wide it becomes a scrolling page.

- Source: `pitch/index.html` and `pitch/media/` in the main checkout (untracked). Media are shrunk copies of real outputs: production #7 (Grand Prix, $1.18), #11-13 (voucher variants, $0), carousel #8 slides.
- Published: https://claude.ai/artifact/TraPU9bWRBoCPVEG86FjLK (private; the user shares it).
- Preview locally with launch config `pitch-deck` (port 8797).
- Version 2 (5 Oct, same URL): the user asked for sass in the big idea and the UI/UX, not in the copy (titles stay). It adds story bars, a spectrum WebGL glow, the swipe game on slide 2, real platform screens in tilted browser windows, and slide 7 as a 25 s recording of the real flow on the Grand Prix unit (#69), followed by a live demo the presenter runs in the app.
- Screens and the recording come from an isolated copy of the Engine: worktree `.claude/worktrees/pitch-shots` (origin/main), data copied to the session scratchpad with TikTok tokens deleted, no API keys, port 8802, launch config `pitch-shots`. Capture scripts: `tour.mjs` (scenes, tour) and `deckshots.mjs` in that scratchpad. The browser pane's screenshots were unreliable for the deck; headless Chrome over CDP was used instead.
- Numbers on slide 12 as of 5 Oct morning: 39 PRs (#2-#40), 167 tests, 72 saves, 833 notes, 17 productions, 58 text generations for $4.81 (skills tests included). Video spend is not fully logged (trial videos), so never claim a "total" figure. Refresh before reuse.
- Version 4 (5 Oct): 17 slides. Added "The brief" (slide 4: the 1 Oct asks next to what was built, and a drag before/after of the home page: the 1 Oct FeedMe Engine vs Vetto) and "One engine" (slide 15: today FeedMe on one laptop vs Vetto the product, one core and a workspace per brand). The goal the user set: sell the future system, make the reviewers fall for Vetto as the long-term scenario for FeedMe and as a separate multi-brand product.
- The "before" screens come from a second isolated copy: worktree `.claude/worktrees/pitch-old` at c1ca67a (1 Oct), the 2 Oct backup DB, launch config `pitch-old` (port 8803, forced to 127.0.0.1 by a preload).
- Version 5 (5 Oct): the user asked for an Apple-like keynote, one idea per slide, told as a story. 19 slides in chapters: The problem (context, generic AI) · The idea · The story (how Vetto was born: 23 Sep memes, five hand-made videos, 30 Sep Engine, 1 Oct name, 5 Oct platform) · The proposed system (three levels) · The system we built (five days later before/after, the loop, the persona, the flow film, $1.18, $0) · What we have done (proof, numbers) · What's next (one unit a day, one engine for every brand) · Where it goes · What we need · close. Controls fade out when the pointer is still. Numbers as of 5 Oct midday: 50 PRs (#2-#51), 224 tests, 72 saves, 19 productions, 72 text generations for $5.85.

Related: [[vetto-core-idea-digital-persona]], [[vetto-rename-and-monday-pitch]].
