# Integration plan: the full loop

Status on 1 Oct 2026, after the creative slip-box and the ADC knowledge base landed.

Goal: one loop from analysis to iteration, creation, publishing and back. The machine does the work, and people click at the gates (APP-SPEC principle 1).

Related documents:
- [APP-SPEC.md](APP-SPEC.md): what the app is;
- [AUDIT.md](AUDIT.md): what was checked and fixed;
- [../creative/SOURCES.md](../creative/SOURCES.md): what was taken from which external repository.

## 1. The loop today

| # | Stage | Works now | Where | Still missing |
|---|---|---|---|---|
| 1 | Capture | Radar saves (Shortcut, form, API); video pack (frames, cuts, audio, Whisper); format analysis with ADC notes | `engine/routes/radar.js`, `engine/lib/videopack.js`, `engine/lib/knowledge.js` | An automatic Spyglass scan into the Radar; comments as a source of verbatim phrases |
| 2 | Question | Tensions, sprints, locked rules, decision date, sample size per variant | `engine/lib/evaluate.js`, `creative/3-question/` | A correction when one channel has 3 or more variants (AUDIT 2.3 #7) |
| 3 | Create | Tagged concepts with hook tests and ADC citations; Iterate ×5 with changed/kept; timed scripts; campaign lines; static ads | `engine/lib/claude.js`, `engine/lib/playbook.js`, `creative/4-create/`, `production/statics/` | Video production: `video_pipeline/` is missing, so `make_videos.py` cannot run, and there is no **Produce** button |
| 4 | Gates | Gate 1 (swipe), Gate 2 (panel link) | `engine/routes/gates.js` | Nothing |
| 5 | Publish | TikTok organic through Content Posting API drafts | `engine/lib/tiktok.js` | Spark Ads, Meta and Instagram, names and UTMs applied automatically |
| 6 | Measure | Display API every 6 h (views, likes, comments, shares); everything else entered by hand | `engine/lib/scheduler.js` | Ad reports, so hook rate, CTR and spend fill in themselves |
| 7 | Decide | One verdict per channel, provisional until the decision date | `engine/lib/evaluate.js` | A monitor for fatigue and budget that proposes draft plans |
| ↺ | Learn | Share rate by tag, fed into the next concepts; closed sprints on Learnings | `engine/lib/learnings.js`, `creative/6-connect/` | Sprint notes in `creative/6-connect/learnings/` are written by hand |

## 2. Next, in order

| Phase | Build | Done when | Size |
|---|---|---|---|
| A. Unblock | Bring back `video_pipeline/` (Runway, ElevenLabs, edit, Gemini review). Add the Claude key, then run concepts, scripts and lines live once and watch them | `make_videos.py status` runs; one sprint gets live concepts, a script and lines | S |
| B. Produce | `engine/lib/production.js` and a `production_jobs` table. A script becomes a campaign item, the estimated cost is checked against the sprint cap, the `make_videos.py` worker runs, and the MP4 comes back as an asset with its provenance | From an approved script to a video asset with no manual step | M |
| C. TikTok Ads | First move to a server (AUDIT §3 #4): individual logins and encrypted tokens. Then `engine/lib/tiktok-ads.js`: port the six reads of `tiktok-ads-mcp`, pull ad reports into `metric_snapshots` (`source = tiktok_ads`), and boost a winning organic post as Spark Ads with equal budgets | The top 2 organic posts run as a paid split test; hook rate and CTR appear by themselves | L |
| D. Monitor | `engine/lib/monitor.js` implements `creative/5-refine/refine-fatigue.md` and `refine-budget.md`. Every move is a draft plan: before and after, ceiling, approver, idempotency key, rollback. No automatic retry on create calls | The monitor proposes "cut 30%" or "new hook on the same picture", and one click applies it | M |
| E. Spyglass scout | The engine as an MCP client with its own OAuth login, like the TikTok login. A daily scan with fixed filters (NL, video, food) puts outliers into the Radar with `signal = spyglass` | New market creatives reach the Radar without anyone saving them | M |
| F. Meta and Instagram | The Meta Marketing API (Insights, ads) and Instagram publishing. None of the external repositories covers this | The same loop runs on Reels | L |

## 3. Verify before building

- **TikTok write and Spark Ads endpoints.** `/tt_video/authorize/`, `/ad/create/` with `tiktok_item_id`, the budget and status updates, and the names of the video metrics in reports all come from general knowledge, not from code. Check them in the TikTok for Business docs.
- **Post ids.** Does the Display API video `id` equal the `tiktok_item_id` that Spark Ads use?
- **Organic metrics.** Organic hook rate and completion need the Business account and `/business/video/list/`. Until then they come only from Spark Ads.
- **Spyglass terms.** Check what the plan allows for automated use, and what data may be kept.
- **The model.** `CLAUDE_MODEL=claude-sonnet-5` is valid but a generation behind; `claude-sonnet-5-5` is current. This is a choice, not a bug.

## 4. Open decisions

1. `video_pipeline/`: bring back the original, or rewrite it?
2. Paid: TikTok Spark Ads first, Meta later? Recommended, because Spark Ads boost the organic posts we already test.
3. Autonomy: keep the approval click on Produce and on every spend. After the evaluator reaches 80% agreement with Gate 1, allow automatic moves only when they reduce risk (pause, cut).
4. Server: move before phase C, or run phases A and B on the laptop first?
