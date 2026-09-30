# FeedMe Engine: app specification (v1)

One web app that every idea goes through: from a video Alina saved to the "kill / iterate / scale" decision and, when it earns it, to merch and print.

This document is written so it can be handed to a developer or to Claude Code to build the app.

> **Status (28 Sep 2026):** the first version runs locally in `engine/` (see `engine/README.md`). For the laptop test it uses Node + SQLite instead of Next.js + Supabase: one start command, no external accounts. The modules, rules and data model are the ones below. Moving to Supabase and a server comes before the FeedMe account.

---

## 1. Principles (not negotiable in code)

1. **People decide, the machine executes.** No post, budget or print starts without an approval click from a person.
2. **Rules are locked before the data.** The hypothesis, metric, bar, minimum sample and kill rule are saved and locked when the test starts. A later change creates a new, visibly flagged version.
3. **We keep the mechanism, not the footage.** The app never re-uploads another creator's clip. From saved clips it extracts the mechanism (setup, payoff, comic mechanism) and production is original.
4. **Everything has provenance and cost.** Every asset knows which Radar video it comes from, which model made it, what it cost and whether it is AI (the AI label is mandatory on realistic content).
5. **Manual first, then automatic.** Every module works with manual input first. Integration comes after.

## 2. Users

| Role | Who | Can |
|---|---|---|
| Admin / brand | Dumitru | Everything. Edits the Brand brain, approves Gate 1, locks rules, approves spend, has a brand veto. |
| Editor | Alina | Radar, Gate 2, production, posting, entering metrics. |
| Panel | 8–10 UvA students | Only the Gate 2 vote, through a personal link, no account. They see nothing else. |
| System | Claude + workers | Analyzes, pre-scores, generates, calculates. Does not decide. |

## 3. Modules and screens

### 3.1 Radar
The inbox of videos Alina saved from the radar account.

- Card: embed/cover, creator, date, territory, mechanism, "why" (Alina's text), Claude's analysis.
- **Automatic analysis on arrival**, with a format schema adapted from the IG-Research template:
  - format name and definition;
  - mechanics and hook (visual, verbal, on-screen text);
  - beat structure;
  - what to keep and what not to take;
  - weak points;
  - three FeedMe adaptations.
- **Tensions view:** once a week, Claude groups the saves into recurring tensions (e.g. "the group chat never decides", 14 saves, rising). The Core Message is picked from here.
- Done when: Alina saves from TikTok in ≤ 2 taps plus a tag, and the card shows up with its analysis in under 2 minutes.

### 3.2 Brand brain
The rulebook, editable and versioned.

- Sections: traits ("we are X, not Y"), voice, humour, territories, distinctive codes (mascot, colours, typeface, slogan, recurring formats), red lines, the final test.
- Every rule has YES and NO examples. Examples can also be added straight from Gate 1 ("add as a NO example").
- The current version is injected into every scoring and generation prompt. Every Claude score records the rulebook version it used.

### 3.3 Studio
Core Message → concepts → prototypes.

- **Sprint:** Core Message, the Radar tension, 2–4 angles (pains), the written hypothesis, the budget cap.
- **Test rules** (locked at start): primary metric, bar (e.g. +20% hook rate), minimum sample per variant, kill rule, the rung on the money ladder.
- **Generation:** Claude proposes 10–15 concepts from the CM + Radar formats + Brand brain. Each has a hook, mechanism, format, codes used, Radar source, and a 1–5 pre-score against the rulebook with its reason.
- **Prototype:** "Produce" sends a job to ViralManager (Runway + voice + render). The estimated cost is shown first. The sprint cap is blocking.

### 3.4 Gates
Human approval, as swipe (FeedMe is a swipe app, so approval is too).

- **Gate 1 (Dumitru):** right = "this is us", left = no, plus a 1–5 score and a short reason that is required for a "no".
  - Claude's pre-score stays hidden until the vote, so it does not sway the judgement and the agreement number stays honest.
- **Gate 2 (Alina + panel):** a mobile link with the question "Would you send this to your group chat?", yes/no plus an optional comment. It closes automatically after 24 hours or when everyone has voted.
- **Agreement dashboard:** how often Claude's pre-score matches Gate 1 (see 3.7).

### 3.5 Lab
Tests, numbers, decisions.

- **Variants:** every approved concept becomes one or more variants on channels (TikTok organic, TikTok Ads, Meta Ads, poster, event), linked to the post or ad ID.
- **Metrics:** pulled automatically (see section 5) or entered by hand until then. Calculated: hook rate, share rate, save rate, CTR, cost per result.
- **Evaluation:** on every update the app compares the variants against the locked rules:
  - below the minimum sample → "not enough data";
  - otherwise a two-proportion test at 95% confidence → "winner / inconclusive / kill".
- **Decision:** a person confirms (Kill / Iterate ×5 / Scale / Graduate → merch). A sprint cannot be closed without a decision and a "what we learned" line.

### 3.6 Publish & drop
- **Posting kit:** video, cover, caption, hashtags, the AI label when needed.
  - "Send to TikTok drafts" uses the Content Posting API in upload mode: Alina gets the notification in TikTok, picks the sound from the Commercial Music Library and posts.
  - Or download to the phone.
- **Drop (merch fake door):** for a winning line, the app generates a "Reserve it for the party" page (product mockup, size, email, no payment), with a UTM per ad. Reservations flow into the Lab as results.

### 3.7 Learnings and the evaluator
- A searchable library: every closed sprint has its hypothesis, result and "what we learned".
- **The evaluator is not a separately trained model.** It is Claude plus the Brand brain plus your history: approved/rejected concepts with their reasons and their performance, given as examples.
- **When it gets more trust:** only once its pre-score matches Gate 1 in ≥ 80% of the last 50 concepts (proposed bar). From then on it may auto-hide concepts scored ≤ 2 (still visible under a filter).

## 4. Data model (Postgres / Supabase; SQLite in the local version)

```
brand_rules      id, position, section, rule, yes_example, no_example, status
brand_versions   id, snapshot, created_by, created_at
radar_items      id, url, video_id, author_name, author_url, title, thumbnail_url, territory, mechanism,
                 why, signal(save|like), analysis, analysis_status, analysis_mode, status, saved_by, created_at
tension_runs     id, status, error, mode, created_at
tensions         id, run_id, label, summary, item_ids, strength
sprints          id, number, core_message, tension_id, hypothesis, angles, budget_cap,
                 status(draft|live|review|closed), learning, closed_at
test_rules       id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung, locked_at, locked_by
concepts         id, sprint_id, parent_id, angle, hook, mechanism, format, codes_used, radar_item_ids,
                 prescore, prescore_reason, brand_version, source,
                 status(proposed|brand_ok|brand_no|panel|panel_ok|panel_no|testing), round_id
gate_votes       id, concept_id, gate(1|2), user_id | panel_member_id, vote, score, reason, created_at
panel_members    id, first_name, email, consent_at, token
panel_rounds     id, sprint_id, status, opened_at, closes_at, pass_share
assets           id, concept_id, kind, filename, mime, size, is_ai, provider, cost_eur
variants         id, sprint_id, concept_id, asset_id, channel, label, caption, publish_id, publish_status,
                 tiktok_video_id, tiktok_share_url, rules_version
metric_snapshots id, variant_id, source(tiktok|manual), impressions, views, views_2s, likes, comments,
                 shares, saves, clicks, results, spend, taken_at
decisions        id, sprint_id, variant_id, outcome, evaluation, note, decided_by
drops            id, concept_id, slug, product, headline, image, sizes, status
reservations     id, drop_id, email, size, utm, consent_at
```

## 5. Integrations: what is officially possible

| Need | Possible? | How | Phase |
|---|---|---|---|
| Alina's saves, in real time | Not through an API | Share sheet → **iOS Shortcut** "FeedMe Radar" → POST to `/api/radar`. Android: the PWA as a share target. Fallback: a Telegram bot. | v0/v1 |
| Full like and favourite history | Yes, with approval, asynchronous | Data Portability API (EEA/UK users). Likes and favourites are only in the "full archive" category. The app goes through a security and privacy review. | Optional, later |
| Metadata of a saved video | Yes | TikTok oEmbed (official, no auth) + the existing Apify scraper for stats | v1 |
| Metrics of our own posts | Yes | TikTok API for Business, business account: `/business/video/list/` (including average watch time and full-view rate). The Display API gives only views, likes, comments, shares. | v3 |
| Ad metrics | Yes | TikTok Marketing API (reports) + Meta Marketing API (Insights) | v3 |
| Posting | Yes, with limits | Content Posting API, **upload to drafts** (`video.upload`): at most 5 pending shares per 24 hours. Direct post without an audit = private only. Recommended: drafts. | v3 |
| The video itself, for analysis | Yes, for research | IG-Research pipeline: yt-dlp download (TikTok needs no login), ffmpeg contact sheets with a hook row at 0.3/1/2/3 s, cut detection, loudness and a music-under-voice check, Whisper transcript. Analysis only, never re-posting. The downloaded file is deleted after measuring. | done (29 Sep) |
| Bot likes/scrolling on an account | No | Breaks TikTok's terms, risk of a ban | Never |

### The "FeedMe Radar" iOS Shortcut
1. Takes input from the share sheet (URL). If there is none, it reads the clipboard.
2. "Choose from Menu": the territory (the Brand brain list).
3. "Ask for Input": why it is about us (one sentence).
4. "Get Contents of URL": POST JSON `{url, territory, why}` to `/api/radar`, with a personal token in the header.
5. Notification: "Saved to the Radar".

## 6. Jobs (workers)

| Job | Trigger | What it does |
|---|---|---|
| `analyze_radar_item` | new item | oEmbed + stats; later the IG-Research video pack (frames, transcript, cuts); Claude structures the format |
| `weekly_tensions` | cron, Monday 08:00 | Claude groups the week's saves into tensions |
| `generate_concepts` | click in Studio | Claude: concepts + pre-score, validated JSON output |
| `produce_prototype` | click + cost confirmation | ViralManager: Runway, voice, render, `render.json` with provenance |
| `pull_metrics` | cron, twice a day | TikTok Business, TikTok Ads, Meta. Saves snapshots, never overwrites. |
| `evaluate_rules` | after `pull_metrics` | Compares against the locked rules and proposes a verdict. It does not decide. |

Models: Claude Sonnet 5 for volume work (analysis, pre-score, concepts), Claude Opus 5.5 for the weekly tension synthesis.

## 7. Proposed stack

- **Frontend + API:** Next.js on Vercel, mobile first (Gates and Radar are used from the phone).
- **Data, auth, files, cron:** Supabase (Postgres, magic links for Dumitru and Alina, storage for assets).
- **Workers:** ViralManager and IG-Research (Python/shell) run as a worker that takes jobs from a queue table. At first it can run on the laptop, later on a small server.
- **Keys:** only on the server, never in the browser. Every paid call has a cap.

## 8. Phases

| Phase | Contents | Done when |
|---|---|---|
| v0 (week 1) | The Ledger in Google Sheets + the iOS Shortcut writing to the sheet | Alina has saved 30+ videos with a tag |
| v1 (weeks 2–3) | Radar + Brand brain + Gates (including the panel link); import from the sheet | One full Gate 2 with the panel, from the phone |
| v2 (weeks 4–5) | Studio + Lab with manual metrics, locked rules, automatic verdict; video pack for the Radar | Sprint 2 run entirely in the app |
| v3 (weeks 6–8) | TikTok/Meta integrations, drafts, drop pages | Metrics appear without manual entry |
| v4 (after 6–8 sprints) | Evaluator on your history + agreement dashboard | Agreement ≥ 80% with Gate 1 |

## 9. To do now (the app cannot do these for you)

1. Switch the FeedMe TikTok account to **Business**, plus a separate **radar account** for Alina.
2. An app in **TikTok for Developers** (Login Kit, Display API, Content Posting API) and one in **TikTok API for Business**. Approvals take time, so apply in week one.
3. **Meta Business Manager** + an app for the Marketing API, if you test on Instagram too.
4. An Anthropic API key; the existing Runway, ElevenLabs, Gemini and Apify keys.
5. **GDPR for the panel:** first name + email only, explicit consent, deletion on request.

## 10. Risks

- **Rights:** the `production/remixes/` folder (creators' original footage and audio) does not go into the app. Original remakes only.
- **AI:** AI-generated people are never presented as real customers. Realistic AI content carries the TikTok label.
- **Research downloads:** IG-Research downloads other creators' videos for analysis. They stay internal and are never posted. The Instagram part uses a logged-in browser session and cookies. That is against Instagram's terms and puts the account at risk, so it stays out of the engine; TikTok needs no login.
- **Data:** panel tokens expire; TikTok accounts connect only through the official OAuth flow, with no stored passwords.
- **Trust in the evaluator:** until the agreement bar is met, the pre-score is only a suggestion.
