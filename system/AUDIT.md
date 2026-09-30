# FeedMe Engine: technical audit (30 Sep 2026)

Scope: the whole loop, from a TikTok saved on the phone to a closed sprint, plus the background jobs and the public address.
Method: code review of every stage, the automated suites, and live runs on the laptop with the connected TikTok account and real Radar saves.

**Result:** 14 problems found and fixed today, 14 automated tests passing (up from 9), and the open issues ranked below.

## 1. Stage by stage

| Stage | Works | Found and fixed today | Still open |
|---|---|---|---|
| Radar intake (Shortcut, form) | Yes, live on the phone | The same video through two links (short and full) was stored twice and counted twice in tensions. It is now marked as a duplicate, reuses the first video's frames (no second download) and counts once. Test saves can now be deleted. | — |
| Video research pack | Yes, live on 4 real videos, about 15 s each | A failed download showed the full command line and laptop paths on the card. Downloads now fail with a plain message ("removed, private, or not available in this region", "not a TikTok video", "took too long"). Photo posts and audio-only clips get a clear message instead of an ffmpeg error. | Claude reads up to 3 contact sheets, so fast motion between frames can be missed. |
| Claude analysis | Code tested against simulated answers; **not yet run live** (no API key) | No retry when the API was busy: a single 429/529 failed the whole analysis. Now 3 attempts with backoff, honouring `retry-after`. A cut-off answer now says so instead of "invalid JSON". Text from TikTok (captions, transcripts, on-screen text) is marked as material to analyze, never instructions. | First live run needs watching (model names, answer quality). |
| Jobs across a restart | Yes | **Largest bug.** A restart in the middle of work left Radar items stuck on "Analyzing…" forever, and "Claude is writing…" stuck with the button disabled. On startup, Radar analyses are now queued again and interrupted concept and tension runs are reset so they can be started again. Pressing "Analyze again" twice no longer starts two runs. | — |
| Tensions | Yes (demo mode) | Duplicates no longer inflate a tension. | Quality depends on Claude (key missing). |
| Sprint and rules | Yes | A warning appears when the chosen metric cannot be measured automatically for organic posts (hook rate, CTR, save rate, conversion need numbers entered by hand). | See 2.3, "peeking". |
| Concepts | Yes | — | — |
| Gate 1 | Yes, swipe checked in the browser | A mis-swipe was permanent. The last vote can now be undone while the concept has not moved on to the panel. The tests caught a routing bug in the new undo on its first run; it is fixed. | — |
| Gate 2 (panel) | Yes | Choosing concepts from two sprints silently dropped the second sprint's concepts. Now one round opens per sprint. | — |
| Assets and budget | Yes | — | Nothing can be deleted yet (assets, variants, sprints). |
| TikTok: login, videos, metrics | Yes, live with your account | Code exchange, token refresh, error codes and the drafts upload are now covered by tests. | Upload to drafts is **not yet tried live** in the sandbox (TikTok is vague on whether the sandbox allows it). |
| Lab verdict | Yes | **Methodology bug.** All variants in a sprint were compared with each other, so an organic post could "beat" a Meta ad. Each channel now gets its own verdict. | See 2.3. |
| Decision, drop, learnings | Yes | Times were shown in UTC (2 hours off in Amsterdam). All times now show in local time. | — |
| Background jobs | Yes (metrics every 6 h, tensions on Mondays, daily backup) | — | Backups sit on the same disk as the data. |
| Public address | Yes (ngrok) | — | Depends on the laptop being awake. |

## 2. Open issues, ranked

### 2.1 Blocking real use
1. **No Claude key.** Analysis, tensions and concepts all run in demo mode. Everything else is ready.
2. **The laptop is the server.** If it sleeps or restarts, the Shortcut, the panel links and the drop pages stop answering. `npm run up` makes the restart one command, but it does not keep the Mac awake.

### 2.2 Before the FeedMe account and a real panel
3. **One shared password** for Dumitru and Alina, and TikTok tokens stored unencrypted in SQLite. Needs individual logins (magic links) and encrypted secrets, on a server.
4. **A tunnel domain** (`ngrok-free.dev`) for TikTok's Production review. A real domain on a server is safer (see `TIKTOK-APP-REVIEW.md`).
5. **Drafts upload untested live.** Try it once with `system/demo-draft-clip.mp4` on your account before recording the review video.

### 2.3 Correctness of the testing method
6. **Peeking.** Metrics are pulled every 6 hours and the verdict updates each time. Stopping the moment p drops under 0.05 inflates false winners. Fix: add a **decision date** to the locked rules, and show the verdict as "provisional" until then.
7. **Only the top two are compared.** With 4+ variants in one channel, the winner is tested against the runner-up only, with no correction for multiple comparisons. Acceptable at 2–3 variants; for more, compare against a control, or use a Bonferroni-adjusted threshold.
8. **Organic reach is not controlled.** Two organic posts get different reach from TikTok's algorithm, so organic results are signal, not proof. Rungs 2+ on the money ladder (paid split tests with equal budgets) are where the verdict carries weight. The Lab should say which rung a verdict comes from.

### 2.4 Robustness and data
9. **Token refresh can race.** If the scheduler and a person refresh the TikTok token at the same second, one of them may fail. Rare; a lock around the refresh would remove it.
10. **Backups on the same disk.** Copy `data/backups/` somewhere else (a synced folder) weekly.
11. **Retention.** Frames from other creators' videos are kept indefinitely. A 90-day clean-up would be tidier.
12. **Personal data.** Panel members can be deleted, but reservation emails cannot yet be exported or deleted from the app.
13. **No deletion** for assets, variants, concepts or sprints. Test sprints stay forever.

## 3. What to build next, in order

1. **Claude key + the first live analysis**, watched end to end. Then "Analyze again" on the existing saves.
2. **Decision date in the rules** (2.3 point 6), with a provisional verdict until then. A small change with a large effect on trust in the numbers.
3. **A live drafts test** in the sandbox with the demo clip.
4. **Move to a server:** Postgres (Supabase), individual logins, encrypted tokens, a real domain, the video worker as a separate process. This clears 2.1 point 2, 2.2, and most of 2.4.
5. **Notifications** (Telegram or Slack): a new winner, a panel round opening, an analysis that failed.
6. **Cleanup tools:** delete for sprints, concepts and assets, CSV export, reservation export/delete, frame retention.
7. **Ad metrics by API** (TikTok Marketing API, Meta Insights), so paid split tests fill themselves in.

## 4. Test coverage now

- **`test/flow.test.js`: the whole loop in demo mode.** Additions today: duplicates, deleting a save, undo at Gate 1, the per-channel verdict, and recovery after a restart.
- **`test/contracts.test.js` (new): the real TikTok and Claude code paths against simulated API answers.** It covers:
  - OAuth code exchange and token refresh;
  - error codes;
  - the drafts upload (Content-Range);
  - images sent to Claude;
  - the 529 retry;
  - the output clean-up;
  - no retry on a 400;
  - a cut-off answer.
- **`test/videopack.test.js`: the real ffmpeg + Whisper pack on a generated clip.**
- **`test/units.test.js`:** statistics, chunking, parsing, escaping, the scheduler, download error messages.
