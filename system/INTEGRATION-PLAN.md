# Integration plan: the full loop

Status on 5 Oct 2026: see "Status on 5 Oct 2026" below. First written on 1 Oct 2026, after the creative slip-box and the ADC knowledge base landed. Section 3 (production with Hypit and four external sources) was added on 4 Oct 2026.

Goal: one loop from analysis to iteration, creation, publishing and back. The machine does the work, and people click at the gates (APP-SPEC principle 1).

Related documents:
- [APP-SPEC.md](APP-SPEC.md): what the app is;
- [AUDIT.md](AUDIT.md): what was checked and fixed;
- [../creative/SOURCES.md](../creative/SOURCES.md): what was taken from which external repository;
- [CONTENT-BRAIN.md](CONTENT-BRAIN.md): one content brain for the feed and for ads, and the phases after skills test #1;
- [DEPLOY.md](DEPLOY.md): how to run the engine on a server.

## Status on 5 Oct 2026

What is on `main`, by phase (section 2) and stage (section 3). PR numbers in brackets.

| Phase or stage | Done | Left |
|---|---|---|
| A. Unblock | Replaced by Hypit (open decision 1). `video_pipeline/` does not come back; the concept page's "Download for make_videos.py" button is gone (#48) | The Claude key part (section 2) |
| B. Produce, stages 2 to 4 | **Productions** (#13): a shot list, the estimate, the monthly cap, Dumitru's approval, then a Hypit build on Cloudflare (Seedance 2.0, nano-banana-pro). A build picks itself up after a restart (#14). Uploads of own footage and photos (#13); the original video with our words (#32). "Make the video" on a sprint concept's page (#30). The anchor in the frame and the brand end clip (#44) | The cost comes from fixed rates, not from `hypit plan` |
| Stage 1. Swap test | Flags at Gate 1 (#10); rewrites once in a sprint (#16), and on ads and variants (#45) | Nothing |
| Stage 3. Shot list | One prompt per shot and the lock (#11), realism checks (#18) | Nothing |
| Stage 5. Brand brain sections | Offer and Audience sections (#16), confirmed on 4 Oct 2026. Proposals for the 19 rows still to confirm, and a script to apply them (#42) | Approve and apply the proposals; the voucher conditions |
| Stage 6. Formats and images | Three format notes (#29); carousels (#26, #28); statics in 8 layouts and 4:5 and 1:1 versions of a video (#36) | Statics from generated images: today a static takes an upload or a still |
| Stage 7. Remake from the Radar | A save's adaptation becomes a production (#13); adaptation as its own step (#20); variants (#21) | Nothing |
| Content units | One per Radar save with the showcase and ad suggestions (#22); the ads library (#31); the ad plan as a dry run (#43); one per sprint concept with productions (#48) | Ad suggestions for a concept's unit |
| Gates | Gate 2 shows the video (#30). A concept waits while its video is being made (#48) | Nothing |
| Publish | TikTok drafts with the AI label tick (#35) | Spark Ads, Meta and Instagram |
| C. TikTok Ads | The server part (#34): own logins, the admin's own login for every spend, TikTok tokens encrypted at rest, Linux, `npm run doctor`, [DEPLOY.md](DEPLOY.md). `engine/lib/tiktok-ads.js` in plan-only mode: the dry-run plan and the report mapper, with the docs checked in [TIKTOK-ADS.md](TIKTOK-ADS.md) (#43) | Real calls: an approved TikTok Ads app, the server, and the paths TIKTOK-ADS.md could not confirm |
| D. Monitor | Not started | `engine/lib/monitor.js` |
| E. Spyglass scout | Winning ads from Spyglass in the ads library: `npm run ads:library` (#22) or an import on its page (#31) | The daily scan into the Radar |
| F. Meta and Instagram | Not started. The Radar already takes Instagram saves | The Marketing API and Instagram publishing |

## 1. The loop today

| # | Stage | Works now | Where | Still missing |
|---|---|---|---|---|
| 1 | Capture | Radar saves (Shortcut, form, API); video pack (frames, cuts, audio, Whisper); format analysis with ADC notes | `engine/routes/radar.js`, `engine/lib/videopack.js`, `engine/lib/knowledge.js` | An automatic Spyglass scan into the Radar; comments as a source of verbatim phrases |
| 2 | Question | Tensions, sprints, locked rules, decision date, sample size per variant | `engine/lib/evaluate.js`, `creative/3-question/` | A correction when one channel has 3 or more variants (AUDIT 2.3 #7) |
| 3 | Create | Tagged concepts with hook tests and ADC citations; Iterate ×5 with changed/kept; timed scripts and shot lists; campaign lines. **Productions**: generated videos (Hypit), own footage and photos, the original video with our words, carousels, statics, 4:5 and 1:1 versions, variants. Content units with the showcase and ad suggestions | `engine/lib/claude.js`, `engine/lib/playbook.js`, `engine/lib/production.js`, `engine/lib/ads.js`, `creative/4-create/` | The cost from `hypit plan`; statics from generated images |
| 4 | Gates | Gate 1 (swipe), Gate 2 (panel link) with the concept's video; a concept waits while its video is being made | `engine/routes/gates.js`, `engine/lib/concept-production.js` | Nothing |
| 5 | Publish | TikTok organic through Content Posting API drafts, with the AI label tick | `engine/lib/tiktok.js`, `engine/lib/ailabel.js` | Spark Ads, Meta and Instagram, names and UTMs applied automatically |
| 6 | Measure | Display API every 6 h (views, likes, comments, shares); everything else entered by hand | `engine/lib/scheduler.js` | Ad reports, so hook rate, CTR and spend fill in themselves |
| 7 | Decide | One verdict per channel, provisional until the decision date | `engine/lib/evaluate.js` | A monitor for fatigue and budget that proposes draft plans |
| ↺ | Learn | Share rate by tag, fed into the next concepts; closed sprints on Learnings | `engine/lib/learnings.js`, `creative/6-connect/` | Sprint notes in `creative/6-connect/learnings/` are written by hand |

## 2. Next, in order

| Phase | Build | Done when | Size |
|---|---|---|---|
| A. Unblock | Hypit replaced `video_pipeline/` and `make_videos.py` (section 3). The rest stays: add the Claude key, then run concepts, scripts and lines live once and watch them | One sprint gets live concepts, a script and lines | S |
| B. Produce | Built as **Productions** with Hypit as the worker (section 3, stage 4): `engine/lib/production.js` and the `productions` table. A shot list gets an estimate, the monthly cap blocks, Dumitru approves, Hypit builds, and the MP4 comes back with its checks and provenance | Done: from a shot list to a checked video, the only manual step is the approval click | M |
| C. TikTok Ads | First move to a server (AUDIT §3 #4): individual logins and encrypted tokens. Then `engine/lib/tiktok-ads.js`: port the six reads of `tiktok-ads-mcp`, pull ad reports into `metric_snapshots` (`source = tiktok_ads`), and boost a winning organic post as Spark Ads with equal budgets | The top 2 organic posts run as a paid split test; hook rate and CTR appear by themselves | L |
| D. Monitor | `engine/lib/monitor.js` implements `creative/5-refine/refine-fatigue.md` and `refine-budget.md`. Every move is a draft plan: before and after, ceiling, approver, idempotency key, rollback. No automatic retry on create calls | The monitor proposes "cut 30%" or "new hook on the same picture", and one click applies it | M |
| E. Spyglass scout | The engine as an MCP client with its own OAuth login, like the TikTok login. A daily scan with fixed filters (NL, video, food) puts outliers into the Radar with `signal = spyglass` | New market creatives reach the Radar without anyone saving them | M |
| F. Meta and Instagram | The Meta Marketing API (Insights, ads) and Instagram publishing. None of the external repositories covers this | The same loop runs on Reels | L |

**Phase C on 5 Oct 2026:** the server part is built (#34). It covers:
- individual logins (scrypt), with the shared password only for the move;
- the admin's own login for every spend;
- TikTok tokens encrypted at rest;
- Linux support and `npm run doctor`;
- [DEPLOY.md](DEPLOY.md) for Ubuntu 24.04.

The database stays SQLite on that one server. `tiktok-ads.js` exists in plan-only mode: it builds the requests for an ad set's first split test as a dry run (all paused, with the ceiling, approver, idempotency key and rollback), maps ad reports into `metric_snapshots`, and sends nothing. The unit page shows the plan under Ads → "Ad plan (dry run)". What the docs confirm and what is still open is in [TIKTOK-ADS.md](TIKTOK-ADS.md).

## 3. Production with Hypit, and what the other sources add

On 4 Oct 2026 four external sources were reviewed for the platform:
- [hypit-ai/hypit](https://github.com/hypit-ai/hypit): an open-source video authoring CLI and agent skill. An SVML source (a script anchored to words, generated images and footage, voice, captions, B-roll) gives an estimated cost with `hypit plan` and an MP4 with `hypit build`. Its complete examples cost about $1.10 each. **Integrate it as the Produce worker.**
- [stevenleon30/gossip-pipeline](https://github.com/stevenleon30/gossip-pipeline): three chained Claude calls (research, script, visual direction), then Seedance on Replicate and ElevenLabs. The engine already does the first two better. **Take the storytime format and the per-scene video prompt, not the code.**
- "How To Turn Your AI Into A World-Class Content Strategist", a PDF that sells the Marketing Agent Kit: positioning, voice and offer files, SOPs, quality gates. The Brand brain, the slip-box, the ADC base and the copy checks already cover most of it. **Take the Offer and Audience sections and the swap test.**
- The PYNK "Claude Creative Skill Library" (Notion): nine Claude Code skills that write image and video prompts. **Take the ideas:** lock the character, scene and product before the shot list (The Ad Director), 40 static ad templates (Ad Generator), the talking object and "what happens if" formats (Creative Formats).

Open decision 1 went to Hypit: stages 2 to 4 replaced the video part of phase A and the `make_videos.py` worker of phase B. The Claude key part of phase A stays. Whatever a stage takes from these sources goes into [../creative/SOURCES.md](../creative/SOURCES.md).

**Status on 4 Oct 2026:**
- Stage 0 is done.
- Stage 1, the swap test, is merged (#10).
- Stage 2, the Hypit trial, is merged (#12). The first video cost about $1.49.
- Stage 3, the shot list, is merged (#11).
- Stages 4 and 7 are merged as **Productions** (#13), for Radar adaptations and uploaded footage and photos. Their two open items are built in #30:
  - "Make the video" on a sprint concept's own page;
  - Gate 2 showing the video, served to the panel through their own link.
- Stages 5 and 6 are not started. On 4 Oct 2026 they became phases 1 and 5 of [CONTENT-BRAIN.md](CONTENT-BRAIN.md), after skills test #1 found the lines written with skills more generic than those written without.
- The `use_virtual_avatar` route for people in a first frame works: production #1 used it on 4 Oct 2026.

| Stage | Build | Done when | Size |
|---|---|---|---|
| 0. Decide | Merge PR #8 (skills test, generation log), because every later stage is measured with it. Providers: decided on 4 Oct 2026, everything through the Cloudflare API (see "Generation through Cloudflare" below). Settle the Hypit license (section 4). Download the PYNK zips only if their license allows | Done on 4 Oct 2026: PR #8 is on `main` and the provider is Cloudflare | S |
| 1. Swap test | One Claude check per concept and line: with FeedMe's name and codes taken out, could another brand run it? The flag quotes the generic words, like the hook audit, and stays hidden until Gate 1. The skills test counts it as a metric | Gate 1 shows the flag; `npm run gen:report` shows the pass rate with and without skills | S |
| 2. Hypit trial | Outside the app. Install Hypit and write a project Provider for Cloudflare (below). Take one approved script's `shots.json` and write its SVML by hand with the `/hypit` skill: BLOB from the reference sheet, a voice from Cloudflare's partner models, captions in Barlow Condensed with cream, ink and coral, the food stickers as B-roll. Run `hypit plan`, then `hypit build`. Fix a FeedMe template with slots: hook, beats, voice, shots, end card | One 10 s video, with its real cost and time logged. It is also the generation demo the 1 Oct review asked for | S |
| 3. Production-ready script | `writeScript` gives one video prompt per shot (duration, emotion, the exact voice line) instead of one prompt per script, after gossip-pipeline's visual director. A locked block names the character, the scene and the food, so BLOB stays on-model across shots, after The Ad Director. The `campaign.json` export keeps working | A script holds everything the template needs, with nothing written by hand | S |
| 4. Produce | Phase B with Hypit as the worker: `engine/lib/production.js` and the `productions` table (built in #13). Code fills the template from the script; Claude only fills slots. `hypit plan` gives the cost, the sprint cap blocks, Dumitru approves, then `hypit build` runs as a job. The MP4 comes back as an asset with `is_ai`, the provider, `cost_eur` and the Hypit manifest as provenance. Iterate ×5 reuses the material that does not change. Gate 2 shows the video, served through the panel token because uploads are private. Demo mode without keys; jobs resume after a restart | From an approved script to a variant, the only manual step is the approval click | M |
| 5. Brand brain sections | Two new sections. **Offer:** the vouchers, proof with numbers, objections with their answers, the CTA wording. **Audience:** who they are, their false beliefs, the market's myths, what we stand against. Brands → Study on the FeedMe account proposes voice rules as "to confirm". Concepts get the offer, proof and objection tags from anatomy v2, so Patterns and Learnings line up | Offer and Audience have no "to fill" left, and concepts cite them | S |
| 6. Formats and images | Slip-box notes for storytime (from gossip-pipeline), talking object and "what happens if". Produce also makes statics through Hypit's image providers. The PYNK static templates (offer, testimonial, us versus them, before and after) only if their license allows | A sprint can pick the new formats, and a static comes out of Produce | S |
| 7. Remake from the Radar | On a save, "Make it FeedMe" starts a template from the format analysis (beats, timing, structure), never from the clip. The clip is already deleted, and APP-SPEC §10 allows original remakes only | A Radar save reaches a production job without a written brief | M |

**After stage 7** the loop runs inside the platform: save → concept → script → video → TikTok draft → metrics → decision. People still approve at the gates and on every spend, and post by hand if sandbox drafts fail. Phases C to F, several brands and individual logins stay outside it.

### Generation through Cloudflare

Decided on 4 Oct 2026. The keys are in `engine/.env` (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`), never in git. The account's catalog listing shows only `@cf/` models (images, voice, no video), but the partner models on [developers.cloudflare.com/ai/models](https://developers.cloudflare.com/ai/models/) run at the same `POST /accounts/{id}/ai/run` endpoint and are paid from prepaid credits (the statics' "insufficient balance").

| Need | Model | Price on the model page, 4 Oct 2026 |
|---|---|---|
| Video, default | `bytedance/seedance-2.0-mini`: text or image to video, 9:16, 1-4 reference images, 4-12 s | $0.09 per second at 720p, $0.04 at 480p |
| Video, better | `bytedance/seedance-2.0-fast`; `google/veo-3.1-fast` (4, 6 or 8 s) | $0.12; $0.08 per second at 720p ($0.10 with audio) |
| Character kept across shots | `alibaba/hh1.1-r2v`: 1-9 reference images | $0.14 per second (from the research, not rechecked) |
| Images, BLOB on-model | `google/nano-banana-pro`: up to 3 reference images, 9:16 | per image, as now for the statics |
| Voice | `inworld/tts-2` (cues, word timings) or `elevenlabs/eleven-v3` | about $0.005-0.02 per 10 s voiceover |

A 10 s video in two shots at 720p is about $0.90 of video, plus images and voice. Hypit has no Cloudflare provider: copy `examples/provider-package` from the Hypit repository, map Hypit's Seedance and Nano Banana requests to the Cloudflare model ids, and read the token from the environment. Call synchronously with a 10-minute timeout and no automatic retry, so a shot is never billed twice. Hypit's `plan` shows the rates but does not add up a total, so the engine adds it up (stage 4).

## 4. Verify before building

- **TikTok write and Spark Ads endpoints.** `/tt_video/authorize/`, `/ad/create/` with `tiktok_item_id`, the budget and status updates, and the names of the video metrics in reports all come from general knowledge, not from code. Check them in the TikTok for Business docs. Checked on 5 Oct 2026 in [TIKTOK-ADS.md](TIKTOK-ADS.md): `tiktok_item_id`, the identity types, the budgets and the metric names are confirmed; the `/tt_video/authorize/` path, paused creates and the status update paths are not.
- **Post ids.** Does the Display API video `id` equal the `tiktok_item_id` that Spark Ads use? Not stated in the docs (TIKTOK-ADS.md section 7): check it with one posted video.
- **Organic metrics.** Organic hook rate and completion need the Business account and `/business/video/list/`. Until then they come only from Spark Ads.
- **Spyglass terms.** Check what the plan allows for automated use, and what data may be kept.
- **The model.** `CLAUDE_MODEL=claude-sonnet-5` is valid but a generation behind; `claude-sonnet-5-5` is current. This is a choice, not a bug.
- **Hypit license.** A modified Apache 2.0. FeedMe may use it for its own work, including commercial work. Running it for two or more outside brands, each with its own workspace, counts as a multi-tenant service and needs a commercial license from Hypit.AI. Hypit's name and logo stay in its CLI and run reports.
- **Hypit maturity.** Version 0.2.17. It needs Node 22.15+, pnpm and headless Chromium. Pin the version. It has no Runway provider, so Seedance takes Runway's place.
- **Cloudflare, still open.** How long a synchronous video call may stay open; whether a background job can be polled (the docs only describe a one-time webhook to a public HTTPS address); whether nano-banana-pro takes reference images as URLs or base64; how long result links live (download at once); the request size limit for reference images; the credit balance before paid runs.
- **PYNK license.** The Notion page states none, and the skills come from a paid community (PYNK Society). Until it is clear, they are inspiration for our own notes and are never copied into the repository.

## 5. Open decisions

1. `video_pipeline/`: decided on 4 Oct 2026, Hypit (section 3). It is built as Productions.
2. Paid: TikTok Spark Ads first, Meta later? Recommended, because Spark Ads boost the organic posts we already test.
3. Autonomy: keep the approval click on Produce and on every spend. After the evaluator reaches 80% agreement with Gate 1, allow automatic moves only when they reduce risk (pause, cut).
4. Server: move before phase C, or run phases A and B on the laptop first?
5. Vetto with several brands: ask Hypit.AI for a commercial license, or keep Hypit for FeedMe only?
