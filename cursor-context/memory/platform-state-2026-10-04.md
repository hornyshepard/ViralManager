---
name: platform-state-2026-10-04
description: "Where the work stood at the end of 4 Oct 2026: what is merged, how the app runs, local-only setup, unverified bits, open next steps"
metadata:
  node_type: memory
  type: project
  originSessionId: 7c5b2e6e-f383-4f7e-93e0-80eea34f4128
  modified: 2026-10-04T19:30:00.000Z
---

**Merged on 4 Oct 2026.** These PRs are on `main`:
- #8: skills test and generation log;
- #9: integration plan with status;
- #10: swap test;
- #11: shot list;
- #12: Hypit + Cloudflare Provider + first trial video;
- #13: Productions (Radar adaptations → shot list → video; uploads → design over footage or photo; downloads).

The main checkout is up to date with `main`.

**How the app runs.**
- Since 4 Oct 2026, 21:15, the live app runs from the main checkout: `npm run up` in the Claude Terminal panel tab "FeedMe Engine" (server on 8787 plus the ngrok tunnel). Before it, the 1 Oct copy ran from `.claude/worktrees/fix-concepts/engine`, whose `.env` and `data` are symlinks to the main checkout.
- A backup taken just before that restart is `engine/data/backups/engine-before-main-restart-2026-10-04.db`.
- Restarting the app cuts off any running Produce job: `recover()` marks it "Interrupted by a restart", but the Hypit build keeps running in the worker and is not picked up again. Check `hypit activity` in `production/hypit` before stopping the app.

**Local-only setup.** In the main checkout, `production/hypit` has these, all gitignored:
- `hypit.runtime.json` with the Cloudflare account id;
- `assets/blob-sheet.png`, a copy of `~/Documents/blob-framework/ref/source-sheet.png`;
- `assets/fonts/` with Barlow Condensed;
- `node_modules`;
- the runtime selected and prepared with `hypit runtime up`.

The Hypit CLI 0.2.17 and the /hypit skill are installed globally.

**Verified on 4 Oct 2026.** The `use_virtual_avatar` route works: production #1 ("Budget Flex Walk", no mascot, a person in both shots, estimate $1.18) built two Seedance clips from person first frames (build `bld_20261004T191414943Z_FC71E9ABB0`). The user approved it in the app. The restart interrupted the engine's tracking, so its MP4 was exported by hand to `engine/data/uploads/prod-1-6ff80eec5e68.mp4` and the production row still says error until it is linked.

The concept #19 trial MP4 is only in `.claude/worktrees/hypit-trial/production/hypit/productions/fm-s02-c19/drafts/` (not versioned). Move it before deleting that worktree.

**Skills test #1 (for the 5 Oct pitch).** Started on 4 Oct 2026 at 21:23 on sprint 2, lines, three sides (none / slip-box / full), one run, 36 items, cost $0.384. Voting is open until 6 Oct 21:28 local; close it by hand before the pitch. Swap test, share "only FeedMe": none 5/12, slip-box 2/12, full 1/12 (opposite of the hypothesis, Fisher p about 0.16). The full side cited 3 of 15 offered ADC notes and took 3x the time and cost of the side without skills. The panel had no members, so only Dumitru and Alina could vote. Do not show the lines by side before the vote closes.

**Unverified.**
- Real Cloudflare spend cannot be read: the token lacks AI Gateway Read. The trial video was estimated at about $1.49.

**Later on 4 Oct 2026.**
- Worktrees of merged branches and 12 merged local branches were deleted. Left: `vetto-design` (other session), `claude-streaming` (undecided), and the open PR worktrees `production-pickup` and `content-brain-plan`.
- PR #14 (`production-pickup`): the engine picks up a paid Hypit build after a restart, plus a "Pick up the video" button. After merging and restarting, click it on production #1.
- PR #15 (`content-brain-plan`): `system/CONTENT-BRAIN.md`, the plan after skills test #1 and the review of the four sources. Phase 1 "brand first" is next.
- PR #16 (`brand-first`): phase 1 of CONTENT-BRAIN: rulebook first, anchor per concept/line, one rewrite after a failed swap test, slip-box examples turned into shapes, empty Offer/Audience sections, `[demo]` cleanup. After merge: user fills Offer/Audience, then skills test #2 (about $0.40, ask first).
- PR #17 (`production-sound`, on #14): Seedance clip sound, a Song card (TikTok sound or a song file mixed locally), 1080x1920, local QA + contact sheet; plus a Provider guard that adds a silent track to a clip without audio (a free local render proved the build otherwise fails after the clips are paid).
- PR #18 (`shot-realism`): one prompt builder, motion-only clip prompts, reference roles, realism warnings, prompt limit 200 words; it already contains #17 and #16 merged in. Merge order: #14, #17, #16, #15, #18. Combined: 84 tests pass.
- After merging: restart the app from the main checkout and the Hypit worker (`hypit runtime down` / `up`) when `hypit activity` shows no build.
- The 7 repos reviewed that evening and their licenses are in CONTENT-BRAIN section 8 (PR #15). ClipForge is AGPL (ideas only); claude-ad-studio has no license.
- The concept #19 MP4 now also sits in the main checkout at `production/hypit/productions/fm-s02-c19/drafts/` (gitignored).

**Merged and live, 4 Oct 2026 at 22:41.** PRs #14, #17, #16, #15 and #18 are on `main` (b50fae9); 84 tests pass. The app was restarted from the main checkout in the Terminal panel tab "FeedMe Engine", and the Hypit worker was restarted for the new Provider. The live rulebook migration ran: `[demo]` gone, the 7 empty Offer/Audience sections added (rulebook version 5). Backup before it: `engine/data/backups/engine-before-brand-first-2026-10-04.db`. Their worktrees and local branches are deleted. Next for the user: click "Pick up the video" on production #1, paste the Offer/Audience text. Paid tests still waiting for a yes: Seedance sound (~$0.16), skills test #2 (~$0.40).

**Paid tests after the merge (4 Oct 2026, 22:43-22:50, approved by the user).**
- Seedance sound: Cloudflare's Seedance 2.0 Mini returns a real audio track with `generate_audio` (clip mean -40 dB, peak -18 dB; no silent track was needed). 4 s at 480p, about $0.16 estimated. Video kept at `production/hypit/productions/engine/tests/seedance-sound-test-2026-10-04.mp4`. The new realism prompt gave a clean slow push-in and a consistent person.
- Skills test #3 (after brand-first; same setup as #1): only-FeedMe lines none 2/12, slip-box 2/12, full 3/12; cost $0.574. Before: test #1 none 5, slip-box 2, full 1; test #2 (created by the user at 21:33, two sides, $0.356) none 3, full 1. So the skills side went from worst to best, but most lines are still generic, and every line names an anchor that the judge often does not accept. Next lever: fill Offer/Audience with product truths. Tests #1-#3 are open for votes until 6 Oct.

**Hypit worker and the Cloudflare key.** The Provider reads `CLOUDFLARE_API_TOKEN` from the worker's own environment. A worker started from a shell without `engine/.env` loaded makes every generated build fail ("credential apiToken is unavailable from env"). It happened on 4 Oct 2026 after a manual `hypit runtime up`; caught by the sound test before any cost. Restart it only as: `cd production/hypit && hypit runtime down && set -a && . ../../engine/.env && set +a && hypit runtime up` (or let the engine's first build start it).

**Saved aside.** Branch `claude-streaming` holds uncommitted streaming work found in the main checkout. It does not apply on top of the generation log.

**Why:** a new chat needs these facts to continue without re-deriving them. See [[vetto-rename-and-monday-pitch]] and [[generation-provider-cloudflare]].
**How to apply:**
- Check that the app was restarted from the main checkout before debugging "missing" features.
- Ask before any paid generation.
- Work in `.claude/worktrees/<branch>` and open a PR per change.
