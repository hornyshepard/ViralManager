# Vetto engine

The web app of Vetto. Vetto is a **taste suite**: with skills and agents ordered into one system, it helps one person do the job of a social media manager, a GTM engineer and a brand manager, for any brand. The person approves every stage; Vetto spends no money and posts nothing on its own. What Vetto is, its method and its words are in [VETTO.md](../VETTO.md), which wins over this file.

The app is ordered in seven spaces (VETTO.md §10), each answering one question:
- **Hub**: everything in one place (people, brands, settings, logs).
- **Core**: who are we? (brand brain, kit, book, goals, strategies, decision log, precedents).
- **Lens**: what does our audience already see? (references, trends, research, profiles, ads library).
- **Studio**: what are we making? (batches, pieces, productions).
- **Signal**: did it work? (results, goal numbers, the transparency view).
- **Stage**: how do we make it bigger? (ads, boosts, campaigns, activations, PR).
- **Atlas**: where does it all sit? (the map of the system, the accounts).

Some sections below still use the older page names, which stay as addresses: the Radar (`/radar`) is in Lens, Ideas is in Studio, the Brand brain (`/brand`) is in Core, and Posting is split between Studio (To post), Signal (Posted, Numbers), Stage (Campaigns) and Atlas (the accounts). Sprints, gates and drops are tests, not part of the content flow. Each brand has its own kit, so where a section names FeedMe (the first brand, still live) it is the example, not a rule.

The live app runs on Cloudflare: `https://vetto.world` (production) and `https://staging.vetto.world` (the test copy, with its own data); see [system/CLOUDFLARE.md](../system/CLOUDFLARE.md) and the root [AGENTS.md](../AGENTS.md). On a Mac the engine runs only to try a change, on its own port with a copy of the data: never as the live app. Without keys, TikTok and Claude run in **demo mode**: the same screens and steps, with simulated answers marked `[demo]`.

## Start

You need Node 24 or newer.

```sh
cd engine
npm install
npm start
```

Open http://localhost:8787 (or the port set with `PORT`) and log in with your own password. Until you have one, the team's shared password from `.env` (`APP_PASSWORD`) still works, and the app asks you to set your own right after (see "Logins and passwords").

The Home page has **The test flow, end to end**: a list of 14 steps. Each one ticks itself when you do it and links to where it is done.

**`npm run up` starts the app and an ngrok tunnel together.** It was how the app ran on the Mac before Cloudflare (28 Oct 2026); do not use it for the live app now, because its database is not the live one (AGENTS.md, "Where the app runs"). It restarts the app if it ever crashes and keeps the Mac awake while it runs; Ctrl-C stops everything. The lid has to stay open: on battery a closed lid still puts the Mac to sleep. `ENGINE_ALLOW_SLEEP=1` turns the stay-awake part off.

```sh
cd engine
npm run up
```

On a server, systemd starts the app with `npm start` and Caddy gives it its https address: see [system/DEPLOY.md](../system/DEPLOY.md). `npm run up` also works there: it starts no tunnel unless `PUBLIC_BASE_URL` is an ngrok address (`ENGINE_TUNNEL=off` skips it anyway), and the stay-awake part runs on macOS only.

## Running by itself

While the app is running:
- **TikTok metrics** for the live sprints' linked posts are pulled every 6 hours.
- **Tensions** are grouped on Monday mornings (from 08:00), when there are at least 3 new saves.
- **The database is backed up** every day to `data/backups/`, keeping the last 14 days.
- **New saves get the video research pack** automatically.

The Home page shows when each of these last ran.

## Protection on the public address

The app is reachable from the internet, so the public routes are limited:
- 5 wrong passwords for one person from one address lock that pair for 10 minutes; 20 from one address, whoever they try, lock the address for 15 minutes;
- the Shortcut API allows 60 saves per minute;
- a drop page takes 20 reservations per hour per address;
- a panel link takes 200 votes per hour.

Behind a proxy on the same machine (Caddy, or ngrok on the Mac) the limits count the visitor's address, not the proxy's (`ENGINE_TRUST_PROXY`, `loopback` by default). The login cookie is always HttpOnly and SameSite=Lax, and Secure when `PUBLIC_BASE_URL` is https. With `ENGINE_SECRET_KEY` set, the TikTok tokens are encrypted in the database (AES-256-GCM); tokens stored before it was set are encrypted at the next start. Without it the app works as before and the start-up log warns.

## Logins and passwords

- **Everyone has a password of their own**, stored as a scrypt hash with a salt of its own. **Account → Password** changes it; a new password logs that person out on every other device.
- **Dumitru sets or resets** anyone's password on **Account → Users**. On the machine itself, `npm run password -- <name>` does the same, for the first login on a server or a forgotten password.
- **The shared password** (`APP_PASSWORD`) still works for whoever has no password of their own yet, and the app asks them to set one right after. Once everyone has theirs, `ENGINE_SHARED_PASSWORD=off` turns it off.
- **Approving a spend and the Users page need Dumitru's own password**, not the shared one.

## On a server

[system/DEPLOY.md](../system/DEPLOY.md) moves the engine from the Mac to Ubuntu 24.04: packages, Node, Hypit, the env names, copying the data, systemd, Caddy, TikTok's redirect URI, a daily backup and a first-day checklist.

`npm run doctor` prints what the machine has and lacks: every tool with its version, the env names that are set or missing (never their values), whether the data folders are writable, Hypit's readiness, Chrome for carousels, Whisper, logins and the tokens. **Account → This machine** shows the same list to Dumitru.

On Linux:
- carousels are drawn by Google Chrome (`google-chrome-stable`) or a Chromium that is not a snap; `ENGINE_CHROME` points to another one;
- Chrome runs without its sandbox only as root or with `ENGINE_CHROME_NO_SANDBOX=1`;
- iPhone HEIC pictures are converted with `heif-convert` (`libheif-examples`) where macOS has `sips`; without either, the upload says to export a JPEG.

## From demo mode to your TikTok account

### 1. An https address (tunnel)

TikTok only accepts redirect URIs that start with `https`. The phone (iOS Shortcut) and the panel also need to reach the machine.

**Quick, no account (for testing): Cloudflare quick tunnel**
1. Install it: `brew install cloudflared`.
2. Run: `cloudflared tunnel --no-autoupdate --url http://localhost:8787`
3. Copy the `https://….trycloudflare.com` address it prints into `.env` as `PUBLIC_BASE_URL`, then restart the app.

The address changes every time the tunnel restarts. When it does, update it in `.env` and in the TikTok developer portal.

**Stable, with a free account: ngrok static domain**
1. Create an account on ngrok.com and take the free static domain.
2. Run `ngrok http 8787 --url=<your-domain>`.
3. Put `https://<your-domain>` in `.env`.
4. In the iOS Shortcut, add the header `ngrok-skip-browser-warning: 1`.

**Whichever tunnel you use, open the app at the tunnel address, not at localhost.** Otherwise the app will not recognise you when TikTok sends you back.

### 2. The app in TikTok for Developers

1. developers.tiktok.com → Manage apps → Connect an app.
2. Add the products **Login Kit** (Web platform), **Display API** and **Content Posting API**.
3. Fill in:
   - **Redirect URI:** `<PUBLIC_BASE_URL>/auth/tiktok/callback`
   - **Terms of Service URL:** `<PUBLIC_BASE_URL>/legal/terms`
   - **Privacy Policy URL:** `<PUBLIC_BASE_URL>/legal/privacy`
   - **Scopes:** `user.info.basic`, `video.list`, `video.upload`
4. Create a **Sandbox** and add your personal account as a **target user**. It can take up to an hour to show up.
5. Copy the Client key and Client secret into `.env` (`TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`) and restart the app.
6. On the app's **TikTok** page: **Disconnect** the demo account, then **Connect with TikTok**.

**What works in the sandbox:**
- Login Kit and the Display API (your video list and each video's metrics).
- For the Content Posting API, TikTok's documentation only says the sandbox gives no access to public posts, so upload to drafts may or may not work.
- If it does not work: download the file from the posting kit, post it by hand, then link the post to the variant. Metrics are pulled the same way.

### 3. Claude

Put `ANTHROPIC_API_KEY` in `.env` and restart. Each text task has a tier with its own model (`lib/router.js` `TIER_MODELS`): checking on Haiku 5.5, the talk and writing on Sonnet 5.5, thinking on Opus 5.5. `CLAUDE_MODEL` (talk and writing) and `CLAUDE_SYNTH_MODEL` (thinking) override a tier when set; leave them unset to get the defaults.

## Video research in the Radar

As soon as a TikTok lands in the Radar, the app builds a research pack, after the IG-Research pipeline:

1. **Download** with `yt-dlp` (TikTok needs no login; short `vt.tiktok.com` links work).
2. **Frames:** one sheet with the hook at 0.3 / 1 / 2 / 3 s plus 8 frames across the video, and timeline sheets at 1 frame per second (first 2 minutes).
3. **Editing:** scene cuts (`ffmpeg` scene > 0.30) and average shot length.
4. **Audio:** loudness (LUFS) and a music-under-voice check (RMS floor at 50 ms).
5. **Transcript** with Whisper (`whisper-cpp`, model `small`, language detected automatically).
6. **Numbers:** views, likes, comments, shares, share rate, the sound used, the full caption.
7. **Creator baseline:** the median views of the creator's last 30 videos, so you see if this one is an outlier (e.g. 165× their usual).

Claude then reads the frames, the measurements and the transcript together with the curator's note. It writes:
- what happens in the video;
- the format (name, definition, mechanics, hook, beat structure);
- what the numbers suggest;
- what to keep and what not to take;
- three adaptations for the brand;
- whether the note matches the video.

Without `ANTHROPIC_API_KEY` the pack is still built and shown, and the analysis stays in demo mode.

Packs run one at a time. They take about 15–30 seconds per video on a laptop.

**What is kept:** frames (`data/radar/<id>/*.jpg`), the transcript and the numbers. The downloaded video file is deleted right after measuring, and nothing from it is ever used in our own content. The frames are visible only to logged-in team members. A copy to edit, without the watermark, is kept only when someone asks for it (see "Without the watermark").

**Tools:** `brew install ffmpeg yt-dlp whisper-cpp`, plus the model in `data/models/ggml-small.bin` (from the whisper.cpp repository on Hugging Face). If the tools are missing, the Radar falls back to caption + note. `ENGINE_VIDEO_PACK=off` turns the pack off.

## Patterns: the Radar's labels and numbers

Every analysis now carries an **anatomy**: one label per dimension from a fixed vocabulary, each with a confidence, after [creator-lab](https://github.com/artemnovitckii/creator-lab)'s script anatomy (MIT), adapted to short-form brand content (`lib/anatomy.js`).

- **Shared with the concepts:** hook type, angle, awareness and framework use the slip-box lists (`lib/playbook.js`, `creative/4-create/`). What works for others (Patterns) and for us (Learnings) can be read side by side. A test keeps the lists equal.
- **Radar only:** opening (surface form), emotion, humour device, payoff, call to action, **brand role** (no brand, product as hero, in the scene, end card, creator partner, brand voice) and production. Brand role and production are there for brand and ad research (the Spyglass scout in `system/INTEGRATION-PLAN.md`).
- **Blind labels:** Claude labels the video without its views, likes, shares or creator baseline, so success cannot colour the label. Timed beats use fixed roles (hook, setup, escalation, twist, payoff, cta, other).
- **"unclear" over guessing:** a value outside the list becomes "unclear". A label under 65% confidence shows a "?". A save is flagged for review only when a core label (hook, angle, framework) is unclear or under 50%.

**Radar → Patterns** groups the saves by one dimension and joins the numbers: median × creator median, share rate, views and likes, each with the number of saves it rests on. Duplicates, saves younger than 7 days (still gaining views), unclear labels and saves without current labels are left out and counted. A dash means unknown, never zero. Medians describe the sample, not what made a video work; a group of 1-2 saves is an anecdote.

**Anatomy v2** added three ad dimensions, after [ad-pattern-lab](https://github.com/artemnovitckii/ad-pattern-lab) (MIT): **offer** (none, discount, free delivery, bundle, new item, giveaway, loyalty), **proof** (none, demo, testimonial, numbers, comparison, authority, social) and **objection** (none, price, time, quality, trust, choice, fit). A v1 label still counts for its own dimensions. On Patterns, a save labelled with v1 counts as "labeled before this dimension existed" for the three new ones, and **Add them** labels it again. Patterns can also show curator saves only, account studies only, or both.

Saves analyzed before the anatomy show **Label them** on Patterns: one Claude call each, reusing the frames already measured, no new download. The same from the terminal, in `engine`: `npm run radar:relabel` (it prints each save as it goes; add `-- --older` to also add the v2 dimensions to v1 labels).

## Brands: profiles and comparisons

**Radar → Brands** groups every analysed video by the account that posted it (the profile link the analysis stored).

- **Study a TikTok account.** The last 6, 12, 20 or 30 videos of an account are listed with yt-dlp (no download for the list), then each new one is downloaded, measured and analysed like a save: about a minute and one Claude call each, video file deleted after. Studied videos have `signal = 'study'`: they are hidden from the Radar list and stay out of Tensions and of the concepts' inspiration, which keep to the curator's saves. Their analysis has no adaptations: only the curator's saves get them. Instagram accounts cannot be listed without a logged-in session.
- **An account's page** shows its numbers (median × creator median and share rate, with sample sizes), the **label mix** (how often each label appears), its videos and its **profile**.
- **The profile** (one Claude call, the synthesis model) is written from the account's analysed videos only: a summary, **how they win** (3-6 claims, each citing the #ids it rests on), a **playbook** of 2-4 structures with a version for the brand (remade with its own situations and codes, never their footage, sound or characters), what **only they do**, and what they **never do** (white space). Ids outside the account are dropped. Under 5 videos the profile is marked thin. The page says when videos arrived after the profile was written.
- **Compare** 2-4 accounts with profiles: what they share, where they split, what only one does, and what the brand takes. Account keys outside the comparison are dropped.
- **From the terminal**, in `engine`: `npm run brands:study -- @nederlandsespoorwegen @fristinederland --count 12` studies the accounts, writes each profile, then compares them, printing as it goes.

After content-brain's per-creator patterns and playbook (ideas only; that repository has no license).

## Instagram in the Radar

Instagram reels and posts are saved like TikToks (form, Shortcut, API): link, territory, note. The link is stored without the share tracking (`?igsh=`), and `/p/` and `/reel/` links to the same post count once.

Public reels are downloaded with yt-dlp like TikToks, **without a login**: no Instagram account, no cookies, no browser. The analysis starts on its own when the save arrives. Downloads run one at a time with a 4-second pause after each (`ENGINE_IG_PAUSE_MS`). Without a login Instagram gives likes and comments but not views, so there is no share rate or creator baseline for Instagram; Claude is told to judge reach by likes and comments.

Now and then Instagram refuses anonymous downloads, or the post is private, removed or a photo. The save then waits (**Video not downloaded**) with the reason on its page. "Analyze again" later usually works; otherwise add a screen recording on the page, optionally with the numbers shown on the post (`12.3K` and `1,2M` are understood). The recording goes through the same pack: frames, cuts, music, transcript. Claude is told it is a screen recording, so it ignores the app's interface. The recording is deleted after measuring. A TikTok that would not download can be analyzed the same way. `ENGINE_INSTAGRAM_DOWNLOAD=off` turns Instagram downloads off (saves then wait for a recording).

## Without the watermark

A TikTok or Instagram video as a file to edit, with no watermark (`lib/clean.js`, `routes/clean.js`). Free: no service, no login.

- **Where.** Every Radar save has **Download without watermark** under its player (and on its Content unit, under the frames). **Radar → Download** takes any TikTok or Instagram link, saved or not; a link that is already a Radar save gets the save's copy.
- **How.** TikTok serves every video twice: a "download" copy with the moving logo and the @handle burned in, and the playback copies without them. yt-dlp marks the first one `watermarked`; only a clean copy is taken (`-f 'bv*[format_note!*=?watermark]+ba/b[format_note!*=?watermark]'`), in the best quality, often 1080p where the watermarked copy is 576p. If TikTok offers only the watermarked copy, the page says so instead of taking it. Instagram's files never carry a watermark (the logo comes only from the app's own Download button).
- **What you get.** An MP4 (H.264 or HEVC as they came, HEVC tagged for Apple's apps; Instagram's VP9 turned into H.264, since QuickTime and iMovie do not open it) and the sound alone (M4A). A TikTok photo post gives its slides as the original images, the sound, and a ZIP with all of them, named `tiktok-<handle>-<id>`.
- **Kept where.** `data/clean/`: a Radar save's copy (`radar-<id>.*`) until the save is deleted; a pasted link (`link-<hash>.*`) for a day. Nothing is downloaded until someone asks. One download per link at a time; at most 60 an hour.
- **From the phone.** `POST /api/clean` with the personal token and `{ "url": "…" }` returns the file. Radar → Download shows how to build the Shortcut: share from TikTok or Instagram, and the video lands in Photos.

Another creator's video is still theirs: use it as a reference, or ask them before posting their footage.

## Knowledge base (ADC)

The Engine builds on the ADC knowledge base, English edition, [hornyshepard/adc-knowledge-base-en](https://github.com/hornyshepard/adc-knowledge-base-en) (since 1 Nov 2026; before, the Romanian original [hornyshepard/adc-knowledge-base](https://github.com/hornyshepard/adc-knowledge-base), with the same ids, links and maps): atomic notes, one idea each, from advertising, brand, insight, ideation, copy and channel books, organised by skill. The tasks are written in English, and word matching finds more useful notes in the same language (`scripts/kb-eval/README.md`, "English edition"). It works in the backend only: there is no page or menu item for it.

- **Sync.** The base is cloned into `data/knowledge/` (outside git) and pulled every 6 hours, because it keeps growing. To pull it at once: `npm run kb:sync` in `engine`. A running app uses the new notes right away. The repo is private: on Cloudflare the pull uses `ENGINE_KB_TOKEN`, a GitHub token that can only read it (given to git as a header in its environment, never written in the clone); on a laptop, its GitHub login (`gh`). While the English edition cannot be cloned, the engine reads the Romanian one (public), and `npm run doctor` says so. With no clone at all (on Cloudflare the disk is wiped at each start), the first scheduler run clones it. At startup the terminal shows how many notes are indexed.
- **Where Claude uses it.** For **sprint concepts**, Claude gets a shortlist of 30 notes: 6 ideation, 5 insight, 5 copywriting, 4 social, 4 storytelling, 3 brand, 2 art direction, 1 brief. For the **adaptations** of a Radar save, it gets 15: 4 ideation, 4 copy, 3 storytelling, 3 social, 1 art direction. For a sprint's **lines**, 15: 6 copywriting, 3 insight, 3 brand, 2 social, 1 ideation. For a **script**, 15: 5 storytelling, 3 copywriting, 3 art direction, 2 social, 2 ideation.
- **How the shortlist is chosen.** Within each skill, notes are ranked by how well they match the task (BM25 over title, idea, tags and application, words matched by their first 6 letters), then by kind (methods and frameworks first) and maturity. Claude then uses the few that fit and ignores the rest. `ENGINE_KB_PICK=all` lets Claude (Haiku 5.5 since the router's PR 5, the checking tier) pick the shortlist instead (`lib/kb-pick.js`): the AI judge of the 20 Oct 2026 eval saw 63% useful notes against 23%, but Dumitru's own grades on a sample did not show that gap, so content keeps word matching (`scripts/kb-eval/README.md`).
- **The campaign room.** Two calls, per step of MAP-001 (`kb.STEPS`: business problem, insight, positioning, brief, idea, evaluation, words and pictures, channels, paid ads, outdoor, merch, events, creators, measurement, pitch):
  - `kb.forStep(step)`: the notes the base itself curates for the step: the map's section, then each skill's "How an AI agent uses this skill" routes. No call, no cost.
  - `await kb.forCampaign(step, question)`: Claude (Haiku 5.5 since the router's PR 5; the numbers below were measured on Sonnet 5.5) reads the catalogue of the whole base and picks the 10 notes that fit the room's actual question (88% useful for the AI judge, against 64% for the curated list and 33% for word matching). About 2 s; about $0.27 when the cached catalogue has expired, $0.03 when it is warm. In demo mode, with `ENGINE_KB_PICK=off` or when Claude fails, it returns the curated notes. Each pick is in the generation log as task `kb_pick`.
- **Traceable.** Claude lists the ids it used (`kb_refs`); ids it was not offered are dropped. They are stored with the concept (`concepts.kb_refs`), the line (`campaign_lines.kb_refs`), the script (`script.kb_refs`) and the Radar analysis (`analysis.kb_refs`), not shown in the interface. The generation log keeps, for every call, the notes offered and the notes cited: `npm run gen:show -- <id>` prints them with their titles.

`ENGINE_KB_SYNC=off` stops the pulls; `ENGINE_KB_LANG=ro` goes back to the Romanian edition (both parse, the ids are the same); `ENGINE_KB_REPO` and `ENGINE_KB_DIR` point the chosen edition to another repo or folder; `ENGINE_KB_PICK=off` stops Claude picking the campaign room's notes (the curated ones instead); `ENGINE_KB_PICK=all` turns it on for content too.

## The generation log: cost, speed and traces

Every Claude answer is recorded in the `generations` table (`lib/trace.js`), before it is parsed, so a cut-off or refused answer counts too:
- the task (concepts, iterate, lines, script, swap, analysis, tensions, profile, compare), the sprint or item, and the skills side;
- the model, input and output tokens (output includes the thinking), the cost at Anthropic's list prices in US dollars, and the time, retries included;
- the ADC notes offered and the ones Claude cited, and the slip-box notes and version in the prompt;
- the prompt and the answer before cleaning.

**Long answers.** The model thinks before it answers, and the thinking counts against the answer's token limit. Calls that may need more than 16,000 tokens (adapt in detail, the adaptation chat, ad suggestions, variants) stream the answer, so it can be long without waiting five minutes for a reply, and they ask for **medium effort**, so the thinking leaves room for the answer. The other calls stay plain requests at the model's default effort. On 5 Oct 2026, before this, "Adapt in detail" spent all 16,000 tokens thinking and was cut off twice.

From the terminal, in `engine`:
- `npm run gen:report` sums it up by task, skills side and model (median time, slowest, mean tokens and cost, total). Then it gives the swap test by side (see "The swap test") and lists the last 15 generations. `-- --since 2026-10-05` keeps one period; `-- --test 3` keeps one skills test.
- `npm run gen:show -- 42` prints one generation: tokens, cost, time, and the notes offered, with a tick on the ones cited. Add `--prompt` for the prompt and `--response` for the answer.

Demo runs call no model, so they are not logged. Prices are in `lib/trace.js`; a model that is not listed gets no cost rather than a wrong one.

Measured on 4 Oct 2026, on a copy of the database, with `claude-sonnet-5`, for 12 lines of sprint 2: about 80 s and $0.12 with the skills (13,300 tokens in, 9,500 out); 36 s and $0.05 without them (5,600 in, 3,900 out).

## Skills test: with and without

Does the skill system make the work better, and what does it cost? **Sprint → Skills test** writes the same sprint on two or three sides and lets the panel and the team vote blind (`lib/skilltests.js`):
- **Without skills:** the rulebook, the sprint and the Radar only.
- **Slip-box only** (optional third side): plus the team's writing rules.
- **With skills:** plus the slip-box and the ADC knowledge base.

Every side gets the same rulebook, sprint, Radar saves, test evidence, base instructions and model. Without the slip-box, Claude is not asked for tags, hook tests or a hook audit either.

- **What to write:** 12 lines per side (about a minute each) or 12 concepts per side (2-3 minutes each), in 1-3 runs. The sides are written one at a time, and the vote opens by itself.
- **The vote:** the Gate 2 question, "Would you send this to your group chat?". Panel members use their personal links: after any open concepts, they get the test's items. The team votes in the app. Each voter gets the items in an order of their own, and no page shows which side wrote an item.
- **The result**, only once the vote is closed (by Dumitru, or when its time runs out):
  - "yes" per side;
  - items with copy flags per side;
  - ADC notes cited per item;
  - **Only the brand:** the share of items the swap test says no other brand could post;
  - the best-rated items with their side;
  - cost and speed per side, from the generation log.
- **Each voter counts once.** For each pair of sides, every voter either said yes more often to one side or the same to both. A sign test gives how likely that split would be by chance. One person's many votes are still one person.
- **The test stays out of the sprint.** Test items do not enter the sprint's concepts, lines or Gate 1.

## The swap test

Could another brand post this unchanged? If it could, it is generic. The question comes from the quality gates of a content-strategy guide (see `../creative/SOURCES.md`). It runs on every concept, iteration and line Claude writes, and on every item of a skills test (`lib/swaptest.js`, `claude.swapTest`).

- **A judge of its own.** A separate Claude call reads the copy, up to 20 items at a time, without the brief, the scores or who wrote it. The brand's name and handle are shown as `[brand]`: brand codes can be put on anything, so the idea itself has to be ours.
- **Three verdicts:**
  - **only the brand** (it shows the brand's name), with the words only it could say;
  - **any app in its field** could post it (for FeedMe: any food app);
  - **any brand** could post it, e.g. a bank or a gym.
  Like the hook audit, a verdict that another brand could post it counts only with the quoted words; without them it is **unclear**.
- **When it runs:** after the concepts or lines are saved, in a trace of its own (task `swap`, no skills side). A failed check leaves them unchecked and never loses the work. In a skills test, all sides go to the judge mixed, in a fixed shuffled order, before the vote opens.
- **One rewrite.** In a sprint, every concept or line judged "any app in its field" or "any brand" goes back to Claude once, with the quoted words, to be rebuilt on the brand's anchor (task `rewrite`). The judge checks the new version. It replaces the original only when only the brand could post it; otherwise the original stays. Both versions are kept and shown after Gate 1. There is never a second rewrite. Skills tests skip this step, so their sides measure the writing alone.
- **Where it shows:**
  - concepts: hidden until Gate 1, like the pre-score; after the vote, in the confirmation, on the sprint page and on the concept;
  - lines: at once;
  - the Gate 1 page: how often Dumitru rejected what the swap test flagged, over the last 50 concepts it checked;
  - the skills test result and `npm run gen:report`: the share per side.

## Brand brain proposals

`../system/BRAND-BRAIN-PROPOSAL.md` (and the same content in `BRAND-BRAIN-PROPOSAL.json`) proposes text and YES and NO examples for the open rulebook rows. After Dumitru approves, `npm run brand:apply -- --db data/engine.db --approve <ids> --by Dumitru` writes them like the Brand brain's Save: approved rows get "ok", the others "to confirm", a backup goes to `data/backups/` first, and a new rulebook version is saved. `--dry-run` prints the plan; try it on a copy first. A row edited in the Brand brain after the proposal is skipped unless `--force`.

## Productions: adapt from the Radar, generate, download

**Productions** (`lib/production.js`, `routes/productions.js`) is where the platform makes finished posts. Everything is written from what the system knows about the brand: the Brand brain, the ADC knowledge base, the slip-box and what our own tests say (Learnings).

- **From a Radar save.**
  - The analysis gives 3 adaptations for the brand, the strongest first. For each, Claude also says whether BLOB would carry it better than people (the "BLOB fits" label).
  - When a curator's save arrives, the strongest adaptation is written as a shot list at once (`ENGINE_AUTO_DEVELOP=off` turns this off). It is never done for account studies, duplicates or relabelling.
  - On the save's page, any adaptation can be written as a shot list with BLOB on or off, at 8, 10 or 15 s. Claude gets the save's format (keep, avoid, why it holds attention), the adaptation, the rulebook, the ADC notes and the Learnings. With the mascot off, BLOB appears nowhere; with it on, BLOB is in the cast.
- **From a sprint concept** (`lib/concept-production.js`).
  - A concept that passed Gate 1 has a **Video** card with **Make the video**: 8, 10 or 15 s, and a "with BLOB" box. It is never ticked for you; it keeps a person's earlier tick.
  - It makes a generated production with the concept's id. One Claude call (`claude.writeScript`, the same as for a Radar shot list) writes the shot list in the background. Claude gets the concept, its sprint's Core Message, its anchor and the words of its script when one is written. Claims come only from the Offer section, and people on screen are never shown as customers.
  - Then the production's page works as for a Radar adaptation: the estimate, Dumitru's approval and the build. The concept page shows the latest production line.
- **Generate the video.**
  - The page shows the estimate: one Nano Banana Pro first frame per shot (about $0.14) and every shot's Seedance 2.0 Mini seconds at 720p ($0.09/s, at least 4 s a shot). Cloudflare lists no extra charge for the clips' own sound.
  - Only Dumitru starts it, after ticking the amount. The monthly cap (`ENGINE_PRODUCE_MONTHLY_USD`, default $30) blocks the button once this month's spend and running estimates would pass it.
  - A paid build that started and then failed or was interrupted counts at its estimate (`lib/spend.js`): Cloudflare likely billed the shots that ran. /productions shows it as "may have been charged". It stays counted when the production is generated again or deleted. Picking a build up adds nothing.
  - The engine writes a Hypit Source into `production/hypit/productions/engine/p<id>/` (`lib/hypit-source.js`) and runs `hypit build` in the background, so the page shows the live step. It then copies the MP4 into the uploads.
  - With BLOB, every first frame takes the reference sheet. Frames after the first also take the first frame, so the people and the place stay the same.
  - Each clip has its own sound from Seedance (`generate-audio`): the place and the food only, with no speech, no singing and no music. It plays at 0.7 under the words, so a song can go on top.
  - The video renders on a 1080×1920 canvas: the 720p clips are scaled up and the words are typeset at full size, as for uploads.
  - There are no automatic retries.
  - A restart does not stop a paid build: Hypit keeps making it. When the app starts again, it picks the build up by itself and exports the video when Hypit has finished it. If that does not work, the page shows **Pick up the video**. It costs nothing. "Generate the video" comes back only when Hypit reports that the build failed.
- **Gate 2 shows the video.** When a concept in a panel round has a finished production, the panel votes on its video (with the song when it is mixed in) or its image.
  - The team sees it on the Gate 2 page. A panel member sees it above the idea on their personal link.
  - Uploads stay private. The link serves one file, read-only: only for a concept in an open round, and never the footage without text, the contact sheet or the song file. A wrong token gets a 404.
  - **Gate 2 waits for the video** (decided on 5 Oct 2026). While a concept's video is being made (Claude writes the shot list, the draft waits for approval, or the build runs), the round form shows "video in production" and the concept cannot join a round. A concept with no production can, as before.
- **Voice with word captions** (`lib/voice.js`, `routes/voice.js`). Off until its first real test passes: `ENGINE_VOICE=on` turns it on (see "Voice" in `production/hypit/README.md`).
  - A generated production's **Voice** card lists the shot list's voice lines. A person picks a voice from a short list of Inworld's preset voices; there is none by default. The estimate adds the voice: `inworld/tts-2` costs $0.000025 per character, so a meme's lines cost under a cent.
  - "Generate" then makes the voice first, in its own small Hypit build (`p<id>-voice/`). Each line is exported and measured, then placed at its time in the shot list, never over the line before. A voice longer than the video stops here, before the video is paid for. A new attempt with the same lines and voice uses the voice again.
  - The video build plays the lines over the shots, with the clips' own sound at 0.35 under them. The captions show at most 3 words at a time in the lower middle of the frame, the word being said in coral. They follow the word timings from the voice model, or, when it sends none, the words spread over the speech heard in the file. The page says which.
  - The footage without text has neither the voice nor the captions, so a variant's new words still fit it.
- **TikTok draft and the AI label** (`lib/ailabel.js`, `routes/posting.js`). A finished video's **TikTok draft** card sends it to the TikTok inbox (the video with the song, when one is mixed in).
  - A TikTok draft cannot carry the AI label. For an AI-made piece (generated footage, a variant of it, a carousel with an AI slide), the card asks for the tick "I will turn on TikTok's AI label for this post". The server refuses without it.
  - The card, the unit page and the showcase say who ticked it and when. A sprint variant's posting kit asks for the same tick when its asset was uploaded as "Made with AI".
  - A draft only has a publish_id: TikTok gives the video id once a person posts it. Then they paste the post's link on the card (the link, a short vm.tiktok.com link or the id). The scheduler pulls its views, likes, comments and shares into `metric_snapshots` every 6 hours (`lib/posted.js`), and the unit page shows views and share rate per piece. In demo mode the card has "Demo: post the draft".
- **Your own footage or photo.**
  - Upload a video (up to 15 s, its sound kept) or a photo, from a Radar save (with an adaptation) or from Productions.
  - Claude looks at it and writes 1-3 beats, the end card and the caption; it says when the picture cannot carry the chosen adaptation.
  - Hypit puts the brand's design over it (its kit's fonts and colours, for FeedMe Lilita One and Onest with cream, ink and pink; the end card in the last 1.6 s) and renders it locally, with no charge.
  - A photo becomes a 7 s video with a slow push-in and a 9:16 static.
- **The song.** A person picks a specific song on the production's **Song** card. Anyone logged in may set it. Generated music is only a later fallback.
  - **TikTok sound:** its name and a link. The export keeps no music, only its own sound. The page and the download area say "Add this sound in TikTok when posting". A business account can only use TikTok's Commercial Music Library.
  - For a Radar save, the card suggests the save's own sound: the track and artist that yt-dlp read into the video pack.
  - **Song file:** an mp3, m4a, wav or aac (up to 500 MB), with a start point in the song and a level. The tick "We have the rights to use this song" is required.
  - **Mix the song** makes a second output, "Video with song", on the machine with ffmpeg, at no charge. The song starts at its start point, fades in over 0.3 s and out over 0.8 s, and is cut to the video's length. The picture is copied as it is.
  - The level is "song on top" (the clip's own sound 10 dB under it) or "under a voice" (the song at about 0.18, and it dips while the clip's sound is loud). The mix is brought to about -14 LUFS, true peak -1.5 dB.
  - The video without the song stays. Mixing again replaces the earlier "Video with song"; another song file or another kind of song deletes it.
- **Loudness after every export** (`lib/loudness.js`). Every exported video and its footage without text are brought to -14 LUFS, true peak -1.5 dB, with two ffmpeg loudnorm passes on the machine, at no charge. The picture is copied as it is. A video without sound or with a silent track is left as it is, and so is one already within 0.5 LU.
- **Checks after every export** (`lib/qa.js`), on the machine with ffmpeg, at no charge. They run after every finished video: generated, uploaded, picked up and mixed with the song.
  - One ffmpeg pass measures black frames, a picture that stands still, silence, loudness and true peak. ffprobe gives the size and the length.
  - The page shows a short checklist per video: pass, warn or fail, with the reason. Black for 2 s or more, or for more than 10% of the video, fails. A still picture for 4 s, a silence of 2.5 s, loudness more than 4 LU from -14 LUFS, a true peak above -0.5 dB, a size under 1080×1920 or a wrong length warn. Silence counts only when the video should have sound: a photo has none of its own.
  - A **contact sheet** (6 frames: the hook, the cuts and evenly spaced frames, with their times under it) is saved as the output "Contact sheet".
  - A warning or a failure never blocks the video. It is shown.
- **Iterate: variants of a finished video.** A finished production's page has an **Iterate** card. Pick what changes, how many (1 to 5, 3 by default) and an optional note. Each variant changes one thing and keeps what worked (`creative/5-refine/refine-iterate.md`).
  - **The axes:**
    - **caption**: a new hook and new beats, with the same picture and timing;
    - **offer**: the end card and one beat carry the sign-up voucher, €5, €10 or €15. Each variant names only its own value, never "up to", and the values are spread over the batch. Another amount in Claude's answer is replaced by the variant's own; a missing voucher is shown as a warning;
    - **pain point**: each variant leads with another pain point or false belief from the rulebook's ICP and Audience sections;
    - **tone of voice**: each variant is in another tone that still fits the Voice, for example lowercase meme, deadpan, hype or wholesome;
    - **style**: a new look needs new footage, so it is not rendered here.
  - **One Claude call per batch** (`claude.writeVariants`, task `iterate`, about $0.05 to $0.10). Claude gets the rulebook first, the parent's words with their timing, its end card and caption, the adaptation, the axis and a sheet of frames of the footage. Then the swap test judges the variants' hooks once, and each variant shows its verdict.
  - **Free axes** (caption, offer, pain point, tone) put the new words over the parent's own footage and render on the machine, at no charge. For an upload that is its file. For a generated video it is its **Footage without text**: every generated video now asks Hypit for a second render of the same timeline without the words (the `clean` target). The clips are made once, so it costs nothing more. A video made before this gets it back with **Make the footage without text**: its clips are exported from its own Hypit build and cut together here on the shot list's timing, at 1080×1920. It costs nothing.
  - **Style** becomes a generated draft per variant, with its shot list in that style and its estimate. Dumitru approves the spend like any generated video. The page says "paid: shows an estimate first".
  - **A variant is a production of its own** (`kind = 'variant'`, or a generated draft for a style). It keeps its parent's Radar save and adaptation, so it belongs to the same content unit. It is checked like any video and gets the parent's song: the same TikTok sound, or the same song file mixed in. Its page says "Variant of #N (axis)", and the parent's page shows all its variants with the player, the axis, the note, the swap verdict, the checks, the song and the downloads.
  - **Files:** each variant has its own link to the footage and the song file. Deleting the parent or a variant never takes the other's files.
  - **A restart:** a variant being rendered by Hypit is picked up, like any build. One being written or waiting to render is marked. Its page then offers **Write it again** or **Render it again**; a style variant offers **Write the shot list again**.
- **Everything stays in the platform.** The Productions list shows each production's source, status, cost and files. Each page shows the shot list or the words, the progress, the player and **Download** buttons with readable file names.
- **Words on screen** are broken into lines at spaces in code, because Hypit's own wrapping can split a word ("decid / e").

What it needs on the machine:
- the Hypit CLI;
- ffmpeg and ffprobe, for uploads, the checks and the song mix;
- in `production/hypit`: `npm install`, the local `hypit.runtime.json`, `hypit runtime use hypit.runtime.json` and `hypit runtime up`;
- BLOB's sheet in `production/hypit/assets/` (see `production/hypit/README.md`); the brand fonts are copied there by the engine;
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `.env`.

The pages say what is missing. `ENGINE_HYPIT_DIR` and `ENGINE_HYPIT_BIN` point elsewhere.

## Content units, showcase and ad suggestions

A **content unit** is one Radar save and everything made from it: the original, its adaptations, every production and its variants, and the ads suggested for it (`lib/ads.js`, `routes/units.js`).

- **Content units** (`/units`, under Outputs) lists the saves that have adaptations or productions, newest first, with counts. Account studies show only once something was made from them. Each Radar save links to its unit.
- **A sprint concept with productions is a unit too** (`/units/c<concept id>`, `lib/concept-production.js` conceptUnit), listed first under "From sprint concepts". Its page shows the concept, its pieces and their variants, and its showcase. Ad suggestions are written for Radar saves only, for now. The concept's page links to it.
- **The unit page** (`/units/<save id>`) shows the whole chain:
  - the original: its link, the curator's note, the format, a short summary, the timed structure and the contact sheet of its frames;
  - the adaptations, the deep ones marked, with their funnel, use, anchor and route when the Adapt step wrote them. Each links to the pieces made from it;
  - every piece, with its player or image, kind, status, checks, song, cost and **Download** buttons. Variants sit under the piece they come from, with their axis and note;
  - the ad suggestions.
- **Showcase** (`/units/<save id>?view=showcase`) is a clean page for the team, inside the login. It shows only the finished pieces, best first (checks passed, then warnings, then not checked), with big players, the hook and the anchor under each, and the ads.
- Fields from the Adapt and Iterate steps are read when they exist (`parent_id`, `variant_axis`, `variant_note` on a production). Units made before those steps still show.

**Suggest ads** writes 6 ad concepts (4 to 10; `ENGINE_ADS_COUNT` sets the default). It runs in the background: the page shows that it is running and updates by itself. A restart marks a running one as interrupted, so the button works again.
- **What Claude reads, in this order:**
  - the rulebook, which comes first and wins: its Offer and Audience sections decide every claim, deal, objection and pain;
  - the claims note (`creative/4-create/create-claims.md`) and the Learnings;
  - the ADC notes for ads (strategy, performance, copy). Claude cites them, and the citations stay in the generation log, never on a page;
  - the winning ads that fit the unit (below);
  - the unit: the original's format, mechanics, hook and timed structure, the adaptations, and every piece and variant with its title, hook, axis, note and status.
- **Each ad has:**
  - the funnel stage (MOFU or BOFU), the objective (app installs, sign-ups or traffic), the angle, and the objection or pain from the rulebook it answers;
  - the hook, the primary text (at most 125 characters, what shows before "see more"), the headline (at most 40) and a standard button (Download, Install now, Sign up, Order now or Learn more), with a copy block to paste;
  - the voucher: €5, €10, €15 or none. An ad names only its own value;
  - the creative: a piece of this unit (a finished organic piece first, boosted as a Spark Ad) or a new one with a one-line brief; the 9:16 (TikTok, Reels, Stories) and 4:5 (Meta feed) formats with their safe zones; whether it needs the AI label;
  - the anchor, and the swap test's verdict on the hook (run once over all the hooks);
  - the test: the one variable it isolates, what it is tested against, equal budgets, the metric (hook rate, CTR, cost per sign-up or cost per install) and a kill rule;
  - the winning ads it is based on, with their picture, brand, days run or views, hook and a link, and why.
- **Checked in code.** A voucher other than €5, €10 or €15 is removed; text longer than its placement is cut at a word; an unknown button becomes the standard one for the objective; a piece outside the unit becomes a new creative. Each card lists what to read before use: a competitor's name, another money value than the ad's own, "up to", a claim the Offer section does not verify (free delivery, a time, a price, "#1", a user count, a rating), anything that sounds like a review, an AI person in a brief, and the usual copy checks.
- **The test plan** names the 2 or 3 ads to launch first as one split test and the order of the rest. The card adds the rules for after the launch (fatigue and budget, from `creative/5-refine/`) and a checklist for before it: create the ads paused, turn off Meta's automatic creative enhancements, set the EU DSA beneficiary and payer, and turn on the AI label where needed.
- **Cost:** one Claude call, about $0.05 to $0.15, plus one swap check. In demo mode the ads are marked `[demo]` and nothing is paid. Nothing is published: the team copies what it uses into TikTok Ads or Meta.

**The winning-ads library** (`lib/winning.js`) holds real ads that ran long or reached many people. It comes from Spyglass, which the team reads through Claude Code (the Spyglass MCP server); the engine cannot call it yet. A person refreshes it by hand, about weekly.
- It is a file in the data folder, `data/winning-ads.json` (`ENGINE_WINNING_ADS` points elsewhere). It never goes into git.
- `npm run ads:library -- import <export.json>` checks an export and merges it in. The same ad (same media link) is kept once, with its stronger record. `--replace` starts over; `npm run ads:library -- show` prints the counts by brand, channel and category and the strongest ads.
- For each unit, the 12 ads that fit it best go to Claude: the overlap of the unit's words with each ad's title, hook, categories and search, plus the strength of its proof (days run first, then the reach percentile; views for organic posts). At most 3 come from one brand. The brands' patterns (their most common hooks, angles and personas) come with them.
- Claude learns their mechanism and never copies their words, footage or brand. Without a library, the page says so and the ads are written without it.
- Check Spyglass's terms before automating the refresh.

**The Ads library page** (`/library`, in the Content units menu next to Productions; `routes/library.js`, `lib/library.js`) shows the library in the browser.
- Every example is a card: its thumbnail (or the video, or a quiet box), a link to the original, the brand, the channel, the format and the proof (days run, reach percentile, views). Under it: the hook, the pattern and why it works. "Why it works" is the mechanism the export wrote, else a line on what its pattern does.
- Filters: channel, pattern, format, funnel stage (only when the export has stages), and a search over every word. The cards are sorted by strength, strongest first. A phone gets 48 cards and a "Show all" link.
- The patterns section shows each pattern with its strongest examples, and what each brand repeats (Spyglass's counts).
- The page says when the library was collected and how old it is: fresh up to a week, then due for a refresh, then stale after a month.
- **Use for a content unit** pins an example to a unit (a Radar save with adaptations). The pins live in the `library_pins` table, with a copy of the example. When the unit's ads are suggested, its pinned examples go to Claude first, then the best fits, up to 12. The unit page lists its pins next to the ad suggestions, each with Unpin, and links to `/library?unit=<id>`, where one click pins or unpins.
- **Import** (admin only) uploads the JSON export. It goes through the same check and merge as `npm run ads:library -- import` (`winning.importExport`), and "Start over" replaces the library. The page says what changed: added, updated, unchanged, kept and removed. Each upload is kept in `library_imports`. The script stays, and prints the same counts.
- The optional fields `funnel` (TOFU, MOFU or BOFU) and `mechanism` (one line) are kept when an export has them.

## Ad formats: 4:5, 1:1 and statics

Both are made on the machine at no charge (`lib/reframe.js`, `lib/statics.js`, `routes/statics.js`).

- **4:5 and 1:1 versions of a finished video.** **Make 4:5 and 1:1** is on the video's page (the **Ad formats** card) and on its piece card in the content unit.
  - It makes 1080×1350 and 1080×1080 from the video with the song when there is one, else the finished video. ffmpeg only: no drawtext or libass.
  - **Whole video on a blurred fill** (the default): the 9:16 sits in the middle at full height, over a blurred, darkened copy of itself. No word burned into the video is cut.
  - **Centre crop:** the middle fills the frame; words near the top or the bottom are cut.
  - The versions are outputs of the same production ("Video 4:5", "Video 1:1"), downloaded as `<brand>-<id>-<name>-4x5.mp4` and `<brand>-<id>-<name>-1x1.mp4`. Each is checked like any video, against its own frame. Making them again replaces them.
- **Static ads.** A static is a production of kind `static`, with images and a zip, in the unit, the downloads and delete like any production.
  - **Make statics** on each ad card of a unit's ad suggestions takes the ad's hook as the headline, its headline as the line under it, its button and its voucher. When the ad runs on a finished piece, a still of that piece is taken at once, from its footage without words when there is one. **Make a static ad** on Productions starts from typed words and an optional photo; a video's **Ad formats** card starts from a still of it.
  - 8 layouts of our own: big headline over a photo, voucher badge, before and after, three reasons, one big number, a phone around an app screenshot, a reply to a real comment, and minimal words on a brand colour. Each in 9:16 (1080×1920), 4:5 (1080×1350) and 1:1 (1080×1080).
  - The brand's codes from its brand book (`lib/brandbook.js`; for FeedMe: ink #16100C, cream #FCF1D4 and pink #FF2F89), with three ticks, none required: **Show the name** (ticked by default), **Sign with the face** (the brand book's logo, off by default: as it is on a light ground, on its cream app-icon tile over a photo or on ink) and **Add BLOB** (off by default; BLOB is FeedMe's mascot). BLOB stays separate from the face. The type is the book's (for FeedMe): Lilita One for the headline, the big number, the name, the button and the labels on pictures; Onest for the line under the headline, the reasons, the comment and the voucher's meaning. Each is measured with its own widths.
  - **Safe zones:** in 9:16 the words stay out of the top 14% and the bottom 35%, and clear of the buttons on the right; 4:5 and 1:1 keep a margin of 72 and 64 px.
  - The person edits the words, picks the pictures (an upload, or a still from a finished video of ours: never from another creator's original), the layouts and the sizes, then **Draw**. Headless Chrome draws each one, like a carousel slide: a second or two each.
  - **What stops a draw:** another money value than the static's own voucher, "up to" with an amount, words that sound like a review or a testimonial, a comment reply without the tick that the comment is real, a comment reply over an AI-made photo, and an AI-made picture without the tick that it shows no AI person as a customer. A claim the Offer section does not list, a competitor's name and the usual copy checks only warn.
  - With a voucher, every image says: "€10 voucher when you create your account in the app. Activate it right away." with its own value.
  - **BLOB** is drawn only when a person ticks **Add BLOB**: a sticker of its last pose on the reference sheet (`production/hypit/assets/blob-sheet.png`).
  - An AI-made picture (an AI-generated upload, or a still from generated footage) gives the static the AI label.

## Adapt in detail and the adaptation chat

A Radar save is a content unit: analyse, adapt, produce. **Adapt in detail** (`lib/adapt.js`, `claude.adaptDeep`) writes adaptations in a Claude call of their own, after the analysis.

- **What Claude reads**, in this order: the rulebook (it wins); the slip-box notes for scripts, with "Only say what is true"; Learnings; the save and the curator's note; the whole analysis (format, mechanics, the timed structure, the hook, keep and avoid); the adaptations the save already has; the original's pacing (length, cuts, seconds per shot, words per second) and its sound; the video pack without views, with the transcript and up to 3 contact sheets; the ADC notes.
- **2-3 at a time.** "Adapt in detail" writes 2-3, the strongest first. **More ideas** writes 2-3 more, different from the ones before, only when someone clicks it.
- **Each adaptation has:**
  - title, idea, anchor, funnel stage (TOFU, MOFU or BOFU) and use (organic, ad or both);
  - format (video, photo or carousel) and how it is made: AI footage, filmed by the team, or the team's photo;
  - the beats, timed on the original's structure: the original beat's job, what happens in ours, the exact on-screen text;
  - the hook, the caption and the end card;
  - the pacing, matched to the original;
  - the sound: the original's song as the TikTok sound to add when posting, or an ambience (a creator's own "original sound" is not reused);
  - a film list for what the team shoots: the shot, framing, length, who, props and a tip, as a checklist for a phone;
  - BLOB or not, why it works and the risk.
- **Brand check.** The hooks get the swap test; what another brand could post gets one rewrite, kept only when it passes and keeps its length. Both versions show on the card, with the copy checks.
- **Stored with the analysis.** New adaptations are appended to the save's adaptations, never replacing one, so a production keeps pointing to the same one. "Analyze again" and relabelling keep them at their index.
- **The adaptation chat.** On the save's page, Dumitru or Alina say what they want: what, how, and from which material ("our office lunch footage, BOFU, the €10 voucher, deadpan").
  - Claude answers with one plan in the same fields, and with what it needs from the team: what to film or send, facts to confirm, a decision.
  - The team answers and Claude refines; it reads the last 10 messages and the adaptations by number.
  - **Save as adaptation** appends the plan, so "Write the shot list" and the upload work on it. Its hook gets the swap test, without a rewrite: the team chose the words.
  - **Your own files** (`lib/material.js`). A message can carry up to 4 photos (JPG, PNG, WebP), videos (MP4, MOV, WebM) or sounds (MP3, M4A, WAV, AAC), 300 MB each. Each gets a number per save, M1, M2…, shown under the message. Claude sees a photo, six frames of a video, and a sound by its name and length, and places them in the plan's `media`: which file, from when to when, where (a card in a corner, the centre, or a full-frame cut-in), how big, and how loud.
  - The files go **on top of** the footage: the original video, the team's own footage or the AI footage stays underneath and keeps its sound, and the words stay above the files. Hypit renders them on the machine (`hypit-source.js` layerParts), free. The production page lists them; a variant keeps them. Deleting the save deletes its files.
  - **The chat is the team's editor** (5 Oct 2026). Its prompt is short: the save, the team's files, the brand notes for what the team leaves open, and the chat. The last message wins; nothing is refused or swapped; a legal or platform risk is named in one sentence. The playbook and the analysis's "keep" and "avoid" are not in it.
  - **Replace things in the original's picture.** The platform finds what is in a frame of the original (photos, labels, lines: `material.findRegions`) and marks them R1, R2… on a frame with a 5% grid (`material.gridFrame`, drawn by headless Chrome). Claude puts a file or new words "over" a region: the file fills its box, new words take the old words' colours and place.
  - **A picture with the original's sound** (`still_at`): the original frozen at one second for its whole length, the old words painted out in the frame itself, the new ones on top; it also exports a PNG.
  - **Make it now**: on a plan on the original video, one click saves it and makes it; the result shows under the message, and "Make it again" after a change in the chat.
- **Production gets the detail.** The shot list and the words over an upload get the timed beats, the on-screen texts, the pacing target, the sound and the anchor. The beats are scaled to the length being made. A card for filmed footage or a photo shows the upload first. The shot list length starts at the one closest to the pacing target.
- **Jobs.** Both run in the background with a status on the save; the page updates by itself. A restart marks them interrupted, and the button works again. Adaptations already appended stay.
- **Cost per click:** one Claude call, about $0.10-0.20 with the frames, plus a swap test of a few cents. A chat message is one call. A cap of 60 clicks an hour stops a runaway loop. Demo mode writes `[demo]` adaptations and answers with every field.

## The Radar iOS Shortcut

The app's **Radar → iOS Shortcut** page has the exact steps, with your address and personal token already filled in. The Shortcut carries the brand's name ("<brand> Radar"). From TikTok: Share → More → <brand> Radar. From Instagram: Share → Share to… → <brand> Radar. Then pick the territory and write the "why".

## Concepts, scripts and lines

Every Claude generation follows the creative slip-box in `../creative/`. Each note's `use:` field says whether it goes into concepts, iterations, scripts or lines. Edits take effect immediately, and everything records the `playbook_version` it was written with.

The two note systems do different jobs:
- The ADC knowledge base (backend only, see "Knowledge base (ADC)") supplies principles. The engine picks notes by relevance, and Claude cites them in `kb_refs`.
- The slip-box supplies the team's own rules. They always go in for the task, and their vocabularies are checked in code.

- **Brand first** (`../system/CONTENT-BRAIN.md`, section 2). Skills test #1 found the lines written with the slip-box more generic than those without, because they copied its example lines. So:
  - the rulebook comes first in every prompt and wins when a note disagrees;
  - the slip-box gives shapes and methods, never lines to reuse;
  - every concept and line names its **anchor**: what only the brand has that it is built on (for FeedMe: what the app does, the name play, the mascot, the common enemy, an Offer feature), and the words that carry it. It shows on the sprint page, the concept page and at Gate 1;
  - the Brand brain has empty **Offer** and **Audience** sections, each with a guide. An empty section never reaches a prompt, and the page lists what is still empty;
  - demo text never goes into the rulebook from Gate 1, and any already there is removed at start.
- **The brand book** (`lib/brandbook.js`): each brand's own brand book, read from its kit, as a **knowledge base, never a rule**. For FeedMe it is the book printed on 5 Oct 2026 (feedmeplzthanks.com).
  - It holds the colours, the typefaces, the face (the brand's mark and monogram), the name and the tagline, where the mascot lives (BLOB is the team's, not the book's), and what the book says, chapter by chapter, with its pages.
  - It is not in the rulebook, and no prompt gets it by default, so it never steers how a save is analysed, adapted or produced. The rulebook stays what the team writes.
  - The platform takes from it only what a job needs. The drawings take the colours, fonts and face. The adaptation chat gets the kit's facts (`kitText`) only when the team's message asks about colours, fonts, the logo, the mascot or the brand book (`asksForKit`), as reference for that request.
  - People read it on **Brand brain → Brand book** (`/brand/book`); other tools fetch `/brand/book.json`.
  - The statics and the video words take their colours from it (for FeedMe: cream, ink and the book's pink #FF2F89; coral is gone, and a saved "coral" beat or static is drawn in pink). The statics add the original face from the book (`public/feedme/face.svg`) beside the name only when a person ticks **Sign with the face**.
  - The typefaces (FeedMe's): Lilita One for headlines, the name, buttons and the video words; Onest for the rest of the text (`public/fonts`, from Google Fonts, SIL Open Font License). Onest is variable for Chrome; `Onest-Bold.ttf` is its weight 700 as a static file for Hypit. Lines are broken with the fonts' own widths (`emWidth`), and a tagline too long for one line breaks after its first sentence ("Stop scrolling." / "Just eat."). Every video build copies the fonts to `production/hypit/assets/fonts`, so nothing is copied by hand.
- **Every concept and line is tied to the brief:**
  - the sprint angle it serves, in the sprint's own words;
  - one sentence on how it carries the Core Message;
  - the rulebook sections it leans on, checked against the Brand brain.

  They show on the sprint page and the concept page, and the Core Message link also shows at Gate 1.
- **Concepts** are tagged with `angle_type`, `hook_type`, `awareness_stage`, seven hook tests and a **hook audit**: the four ways a hook dies (delay, confusion, irrelevance, disinterest, from `create-hook-killers`), each flag quoting the words that cause it. A flag without quoted words does not count. Like the pre-score, the tests, the audit and the swap test (see "The swap test") stay hidden until Gate 1. A copy check flags generic words, dashes, exclamation marks and hashtags in on-screen text, dead openers ("let me explain", "you won't believe"), an empty "POV:", a hollow "it's not X, it's Y" and bait ("read that again").
- **Iterate ×5** makes one variation per move: new hook type, new situation, new format, one awareness step, new territory. Each one records what it `changed` and what it `kept`. When the winner's hook audit flagged something, the variations that change the hook start by fixing it.
- **Scripts** follow `create-story-beats`: beats turn on "but" and "so", and the last beat is written first.
- **Write the script**, on a concept that passed Gate 1, gives:
  - a timed 8, 10 or 15 s script: on-screen beats, voice, shots and a silent footage prompt for one continuous take;
  - **the shot list** (`create-shot-list`, `lib/shots.js`), so the video can be made shot by shot:
    - the lock, what looks the same in every shot: at most 3 cast, one scene, at most 3 dishes;
    - for every shot of 1.5–10 s: what the camera sees, the camera, the emotion, the locked names it uses and its direction for the video model.
  - The code composes each shot's prompt: Claude's direction, the looks of what the shot uses (word for word from the lock), the scene and the fixed rules (9:16, natural sound of the place and the food only, no text, logos or screens, no celebrities). The mascot is BLOB: Claude names it but does not describe it, because its look comes from the reference sheet. A locked name that a shot says (BLOB, a dish) counts as used even when Claude left it out, so its look is never missing. The voice lines are matched to shots by their timing.
  - **Video to generate:** the seconds a video model bills. It renders at least 4 s per shot, so a shorter shot is cut from a 4 s clip and paid as one.
  - timing and copy checks, including the shot list: from 0 to the end, no gaps or overlaps, 1.5–10 s per shot, a prompt for each;
  - **Download the shot list**: `shots.json` with the lock, every shot with its composed prompt and voice, the beats, the end card and any open issues. Production starts from it;
  - `/concepts/<id>/campaign.json` still gives the script in the old `make_videos.py` shape, with no button: **Make the video** makes the video.
  - Scripts written before the shot list still show; writing them again adds the lock and the shot prompts.
- **Write 12 lines**, on a sprint, gives campaign lines, end cards and caption openers.
- **The test rules** show how many views each variant needs for the chosen bar, at 95% confidence and 80% power.
- **Learnings** shows "What works, by tag": the share rate of organic variants with at least 500 views. The same table goes into the next concept generation.

## Tests

```sh
npm test
```

`test/flow.test.js` runs the whole flow automatically in demo mode, on a temporary database:
- TikTok connection, 4 saves through the Shortcut API, analysis, tensions;
- sprint, locked rules, 12 concepts, Gate 1 (including a "no" without a reason), a panel of 3 students, a closed round;
- assets with a budget cap, variants, a TikTok draft, a simulated post, linking, pulled metrics, the statistical verdict;
- a rule changed after locking, a drop with a reservation, iterate ×5, closing the sprint, the dashboard at 14/14.

It also checks permissions (Alina cannot run Gate 1 or make decisions), text escaping, and that uploaded files stay private.

It also covers the creative steps: tagged concepts, campaign lines, a script with its `campaign.json` export and shot list, variations that record what they changed, and the tag evidence on Learnings.

Twelve more suites:
- `test/creative.test.js` checks the slip-box notes and the code that enforces them:
  - every note has frontmatter, a source and working links;
  - the vocabularies in code match the notes;
  - the copy and timing checks;
  - the sample-size formula.
- `test/videopack.test.js` runs the real video pack (ffmpeg + Whisper) on a generated clip: one cut at 3 s, a tone under it, and no video file left behind.
- `test/instagram.test.js` saves Instagram links (canonical link, duplicates), uploads a generated screen recording with typed numbers, and checks the analysis, the deleted recording, "Analyze again" and the restart recovery.
- `test/brands.test.js` covers anatomy v2 next to v1 labels, account keys and the yt-dlp listing parser, the label mix, a profile citing only its own videos, a comparison citing only its accounts, the pages, and studies kept out of the Radar list.
- `test/skills-test.test.js` covers:
  - the generation log: tokens, cost, the notes offered and cited, and a cut-off answer counted as failed;
  - the knowledge base in lines and scripts;
  - the brief link, checked against the angles and the rulebook;
  - that the sides of a skills test differ only in the skill system;
  - the blind vote through panel links and in the app;
  - the swap test, given both sides mixed, without naming them;
  - the result: hidden until the vote closes, one count per voter, the sign test, and the swap test per side.
- `test/swap-test.test.js` checks the swap test:
  - a verdict counts only with quoted words;
  - the brand's name is hidden from the judge;
  - the verdict stays hidden until Gate 1;
  - a failed check keeps the work;
  - the one rewrite: only what failed goes back, a rewrite that fails again leaves the original, one that passes replaces it, and both show;
  - batches and answer numbering;
  - the totals in `npm run gen:report`.
- `test/brand-first.test.js` checks the Offer and Audience sections (empty, kept out of prompts until filled), the demo text clean-up, the brand-first prompt headers and the anchor, and that the slip-box no longer holds the copied example lines.
- `test/shot-list.test.js` covers the shot list:
  - the lock: at most three people, no duplicates, and BLOB on top, with its look from the reference sheet, also when only a shot names it;
  - the billed seconds;
  - the composed prompt per shot;
  - the voice matched by timing;
  - the shot checks;
  - the concept page and `shots.json`, with `campaign.json` keeping its shape;
  - scripts written before the shot list.
- `test/productions.test.js` uses demo Claude and a fake Hypit runner that hands back an MP4 made with ffmpeg. It covers:
  - the shot list written automatically for a new save, but not for studies or relabelling;
  - the Radar page's forms;
  - BLOB on and off;
  - the estimate and the monthly cap;
  - generation by Dumitru only, after the tick;
  - the written Hypit Source;
  - the downloads;
  - a photo becoming a video and a static;
  - a video keeping its sound;
  - text broken at spaces and escaped;
  - a restart picking up a paid build without a new one, the **Pick up the video** button, a failed build, and delete.
- `test/concept-units.test.js` covers a concept's content unit (its pieces, variants found through `parent_id`, the showcase), Gate 2 waiting for a video still being made, and account studies analysed without adaptations.
- `test/concept-production.test.js` covers Make the video and Gate 2, with the same fake Hypit runner:
  - the button only after Gate 1, and BLOB never ticked for you;
  - the shot list from the concept, in the background, and the draft written again with or without BLOB;
  - what Claude gets: the sprint, the anchor, the script's words and the two rules;
  - the usual estimate, approval and build;
  - the video at Gate 2 for the team and through a panel link, with seeking;
  - a wrong token, another concept, a closed round: all 404;
  - which file the panel sees.
- `test/production-sound.test.js` covers sound and finish, with the same fake Hypit runner:
  - the Source asks Seedance for sound with no "Silent", puts the clips' sound in the Film and renders on a 1080×1920 canvas;
  - the checks and the contact sheet on a sharp video, and a video that opens on 2.5 s of black (a failure that does not block);
  - silence, a still picture and loudness read from ffmpeg's output;
  - a TikTok sound, suggested from a save and said in the download area;
  - a song file: the rights tick, the file type, the start point, then a mix with sound of the video's length at about -14 LUFS, mixed again and removed;
  - a video without sound getting the song as its only sound.
- `test/unit-iterate.test.js` covers Iterate, with the same fake Hypit runner:
  - the clean target in a generated Source and its Run, and "Footage without text" among the outputs;
  - caption variants of a generated video rendered over that footage, with the same timing and no paid node;
  - tone, pain point and offer variants of an upload, with their notes, swap verdicts and the parent's song;
  - the offer axis: one voucher per variant, only €5, €10 or €15, and no other amount;
  - the prompt, with a faked Claude answer;
  - a variant of a photo, with its static and the song file mixed in;
  - style variants as drafts with an estimate and no build;
  - a restart while variants are written or rendered, and "again";
  - one batch at a time, and a deleted parent.
- `test/unit-adapt.test.js` covers adapt in detail and the chat, with a simulated Claude:
  - the prompt: the rulebook first, the timed structure, the pacing, the song, the frames, no views;
  - the parse keeps every field and drops bad values and bad adaptations; demo mode fills every field;
  - 2-3 by default, "More ideas" appends, nothing is replaced, and a new analysis keeps them;
  - the swap test and the one rewrite; a failed job and the restart;
  - the page: the beats, pacing, sound, film list and the upload first for filmed footage;
  - the shot list and an upload getting the beats, timing, sound and anchor;
  - a chat message, its plan and needs, the history in the next prompt, "Save as adaptation", then the shot list and an upload from it.
- `test/hook-audit.test.js` checks that a killer counts only with quoted words, the new copy checks (and that an earned contrast passes), that an iteration starts from what the audit flagged, and that the audit stays hidden until Gate 1.
- `test/anatomy.test.js` checks that the shared lists match the slip-box, that labels stay in the vocabulary, that Claude's prompt has no views, likes, shares or baseline, the Patterns medians and exclusions, and relabelling.
- `test/knowledge.test.js` indexes a small fixture base, checks which notes a task gets, that Claude's citations are kept only for notes it was given, and that nothing of it shows in the interface.
- `test/unit-ads-showcase.test.js` checks the content unit page (variants under their parent), the showcase (finished pieces only, best first), the ads prompt (the rulebook first, the unit's pieces, the notes and the winning ads), the checks on vouchers, lengths and buttons, the stored swap verdicts, the job and its recovery after a restart, the library import, and that every page needs a login.
- `test/ad-formats.test.js` covers the 4:5 and 1:1 versions (sizes, the caption kept by the blurred fill and cut by the crop, the checks, the download names) and the statics with real Chrome: the words inside the safe zones, the voucher shown only as its own value, the rules that stop a draw, the zip, BLOB only when ticked, and delete. It is skipped where Chrome or ffmpeg is missing.
- `test/server-ready.test.js` covers the move to a server:
  - own passwords (scrypt, a salt each), the shared password only until a person has their own, and turning it off;
  - the admin's own login for spending and for the Users page;
  - login limits per address and person, counted on the visitor's address behind a proxy;
  - the cookie's Secure, HttpOnly and SameSite flags;
  - TikTok tokens sealed at rest, the start-up migration and the app without the key;
  - the doctor, which never prints a value, `npm run password`, Chrome's sandbox rule, HEIC on Linux, and `npm run up` without ngrok.
- `test/units.test.js` covers the statistics, TikTok upload chunking, parsing, escaping and the scheduler (a fixed clock: tensions once a week, a daily backup).

## Where the data lives

In `engine/data/`: the SQLite database (`engine.db`) and uploaded files (`uploads/`). The TikTok tokens are stored there too, encrypted when `ENGINE_SECRET_KEY` is set. The folder is in `.gitignore`. To reset everything: stop the app and delete `data/`.

## What it does not do yet

- **The old `make_videos.py` pipeline stays unavailable** (`video_pipeline/` is missing). Productions make the videos instead (see above).
- **A concept's unit has no ad suggestions**, because they are keyed by Radar save. To test a concept's video as a variant, download it and upload it as the concept's asset.
- **Claude reads frames, not motion.** It sees contact sheets (up to 3 images per video), the transcript and the measurements, not the moving video. Fast animations between frames can be missed.
- **Ad metrics** (TikTok Ads, Meta) are entered by hand. Organic metrics are pulled from TikTok automatically.
- **One machine.** Logins, encrypted tokens and Linux support are ready (system/DEPLOY.md), but the database is still SQLite on one server, and the video worker runs beside the app, not as a separate service.
