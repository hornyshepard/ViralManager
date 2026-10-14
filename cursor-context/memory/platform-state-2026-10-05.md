---
name: platform-state-2026-10-05
description: "Night of 4-5 Oct 2026: photo posts, carousels, BLOB rule, formats merged; 5 parallel agent PRs for the server move; merge approval given for tonight's batch"
metadata:
  node_type: memory
  type: project
  originSessionId: 6f1d5a01-0366-4910-9606-e980103a2f8d
  modified: 2026-10-04T23:30:30.259Z
---

**Merged on 5 Oct 2026, roughly 00:40-02:00.** These PRs are on main:
- #24: TikTok photo posts in the Radar;
- #25: the Vetto design, from the other session;
- #26: carousels;
- #27: BLOB only with a person's tick;
- #28: the carousel preview pop-up, and a video version with the team's song;
- #29: the slip-box note create-formats.

The live app was restarted at 01:10 with #24-#26. The restart for #27-#29 is still pending; it happens at the end of the batch. On 01:15 `npm install` added @paper-design/shaders for the Vetto design, with the user's approval.

**Data changes in the live DB.**
- The Offer and Audience sections have status "ok", rulebook version 7, with the voucher condition. See [[feedme-offer-facts]].
- Carousel production #8 is Radar #66 remade. Its last slide is plain ink with text; BLOB was removed per [[no-blob-without-confirmation]].

**Final state, 5 Oct 2026, about 02:10.**
- Everything is merged and live: #30 Gate 2 video and concept produce, #31 ads library, #34 server-ready, #35 AI label and voice, #36 ad formats and statics, #37 the carousel taller-window fix. main is 145106b; 166 tests pass.
- The app is supervised by `npm run up` in terminal tab "FeedMe Engine". The other session restarts it by killing the app child; up.js respawns it from the main checkout.
- After #34, approving a spend needs Dumitru's own password: Account, then Password.
- Voice (#35) is built but off (ENGINE_VOICE). Dumitru said on 5 Oct to leave the voice for now; the $0.001 test was not run.
- Another Claude session works in parallel (chat-team-decides #32, clean-download #33: "Make it from the original video", downloads without the watermark). Its production #9 failed: a 0.3 s beat gives an empty words track.

**The agents, as briefed at the start.** Each has a worktree and opens a PR without merging.
- gate2-concept-produce: Gate 2 shows the video; "Make the video" on a sprint concept.
- ai-label-voice: the "AI label" tick before a TikTok draft; voice with word-timed captions; a storytime note.
- ad-formats-statics: 4:5 and 1:1 reframes; static ads drawn by headless Chrome.
- ads-library-page: /library of the Spyglass winning ads, with pins per unit and a web import.
- server-ready: individual logins, encrypted TikTok tokens, Linux support, `npm run doctor`, system/DEPLOY.md.

**The user's approval (5 Oct, ~01:40).** Merge every PR of tonight's batch after tests and a browser check on a DB copy, then restart once when no job runs. The approval covers this batch only.

**The user's plan.** The platform moves to a server on 6 Oct 2026. The team wants the ads library with examples, and easy, efficient production. Still open:
- the joint real paid test (adapt, chat, produce, variants, ads);
- rotating the Cloudflare token (the user does it);
- real cost, which needs a token with analytics read;
- Spark Ads, after the server move.
