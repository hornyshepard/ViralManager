---
name: chat-plan-no-hook
description: "PR #50 (10:46) and #53 (10:59) live 5 Oct 2026: chat plans with no words are kept and the AI-footage build skips the empty words track; chat never claims it renders"
metadata:
  type: project
---

On 5 Oct 2026, Radar #69 (the Lidl vans racing remake), Dumitru asked the chat for a 15 s AI remake with no caption. Claude wrote a full plan with an empty hook. `cleanDeep` dropped plans without a hook, so the answer had no plan and no "Save as adaptation" button. The reply still said "Sending to render now". Nothing was made.

Fixed in PR #50 (merged a5f3c50). A chat plan may have an empty hook. The prompt says the reply never claims rendering: the chat only writes plans; the team saves one and starts the video with a button. The swap test skips a set with no hook.

Live at 10:46 together with #47 (brand book, 8aedc1c), 215 tests pass. Backup: `engine/data/backups/engine-before-chat-plan-no-hook-2026-10-05.db`.

Then production #20 (the same remake, adaptation 7) failed before any paid step: the AI-footage build (`generatedSource`) always wrote a words track, and Hypit refuses an empty `typo:Track`. Fixed in PR #53 (1edc2be), live at 10:59 with #51/#52 from another session; 226 tests pass. Backup: `engine-before-generate-no-words-2026-10-05.db`. `hypit check <run>` validates a source for free and reproduces such errors. #20's shot list still says coral-and-cream vans, not pink; Dumitru was told before re-generating (about $2.68).

Production #25 (Radar #27) was then refused before any request: "Nano Banana Pro takes at most 3 reference images, not 4". The Cloudflare Provider counted a reference still to be made twice (its port slot plus pendingInputs). Fixed in PR #59 (branch nano-refs-count): the limit checks now live in `packages/provider-cloudflare/src/support.js`. Hypit checks the limits in the CLI, before a Build. The calls themselves run inside Hypit's long-lived worker (`hypit _worker`, started 4 Oct 22:45). So a change to the Provider needs a `git pull`, then `hypit runtime down` while `hypit activity` shows 0 builds; the engine's next build starts a new worker with the engine's environment. The engine needs no restart. To check it for free, run `hypit plan <run> --runtime hypit.runtime.json`; without `--runtime` the Provider is never consulted.

Then #25 ran at 21:12 (4 first frames made), and shot 1 failed at exactly 300 s with "fetch failed". Node's fetch has undici's 300 s headersTimeout, whatever the AbortSignal says; Seedance took longer than 5 min that evening (about 2 min earlier that day). Fixed in PR #60 (branch long-post): `post.js` sends the generation POST through node:https with the call's own timeout.

**How to apply:** after `kill -TERM` of the server.js child, `scripts/up.js` waits up to 30 s before it respawns, because its attempt counter never resets. Wait for it; do not start a second server. The permission system blocks merging PRs and writing to the live DB from this session: Dumitru merges on GitHub. Related: [[team-decides-in-chat]], [[feedme-brand-book]], [[watermark-free-downloads]].
