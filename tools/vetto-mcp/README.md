# Vetto MCP

Vetto as tools for Claude (version 0.49.0). Vetto keeps a brand's growth test: a file of eight stages from research
to content, each with Vetto's method, every version, the person's yes or veto, the tracked links, the A/B experiments
and their daily numbers, and every dollar under a monthly cap. Claude does the work in the chat; Vetto checks it,
remembers it and speaks up about what it sees. Vetto never posts anything or starts an ad.

One file, no dependencies: Node 18 or later. It talks to Vetto's brand API (`/api/v1`) over HTTPS and to Claude over
stdio.

## Start in one line

```bash
curl -fsSL https://staging.vetto.world/api/v1/mcp/install.sh | sh
```

It puts the server in `~/.vetto` and sets Vetto up in every app it finds: Claude Code (with the Lens skill), Claude
Desktop and Cursor, with the Lens tools (`VETTO_TOOLS=lens`). Node 18 or later. Then it signs you up right there:
Enter takes your email (from git), type the 6-digit code from the email, Enter skips a new brand, arrows and Enter pick
the brand to work on. It ends with what you can ask Claude now, each question with the data Vetto has behind it. No key
to copy: the server keeps it. Run it again to pick another brand.

No terminal to type in (`VETTO_SIGNUP=0`): open the app and say *"Vetto, sign me up"* (`vetto_signup`, `vetto_verify`).

Remove it all (the server, the skill, the keys, its place in each app):

```bash
curl -fsSL https://staging.vetto.world/api/v1/mcp/install.sh | sh -s -- uninstall
```

Staging (`https://staging.vetto.world`) is the test copy, with its own data; the line from `https://vetto.world` sets up
production.

### By hand, or with a key you already have

In a brand, **Signal → Experiments → Claude's key → Make my key** gives a key for that one brand (making a new one ends
the old). Then:

```bash
mkdir -p ~/.vetto && curl -fsSL https://staging.vetto.world/api/v1/mcp/server.mjs -o ~/.vetto/vetto-mcp.mjs
claude mcp add vetto --scope user -e VETTO_URL=https://staging.vetto.world -e VETTO_KEYS="your-brand=YOUR_KEY" -- node ~/.vetto/vetto-mcp.mjs
```

## Settings

| Variable | What it is |
|---|---|
| `VETTO_URL` | `https://staging.vetto.world` (default) or `https://vetto.world` |
| `VETTO_KEYS` | one key per brand, `slug=key,slug=key`. With one brand, the tools need no `brand` |
| `VETTO_TOOLS` | `lens` (what the install line sets): Lens, sign-up and the scan; unset or `all`: every tool |
| `VETTO_KEYS_FILE` | where the keys of brands made from the chat are kept (`vetto_create_brand`); default `~/.config/vetto/keys.json`, readable by you only, for that `VETTO_URL` only. `VETTO_KEYS` wins for a slug in both |
| `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` | only if the Vetto team gives you a Cloudflare Access service token; not needed today (`/api/v1/*` is public, the key is the lock) |

Keys stay in your Claude settings and the keys file. The server never puts a key in a tool's answer or an error.

## An example session

```
You:    Set up a brand for Pizza Nonna, pizzanonna.nl, on Instagram as @pizzanonna.
Claude: vetto_brand_questions → asks you the first questions, then only the ones your answers bring in (each can be skipped)
        vetto_brand_questions { answers } → Vetto proposes the goal, the two caps and 1-3 ways of working, each with why
        vetto_create_brand { name, website, accounts, answers, goal, caps, way, words } → brand "pizza-nonna", you own it, key kept
        vetto_scan_start { brand: "pizza-nonna" } → Vetto reads the website and the accounts (free)
You:    Who are the competitors?
Claude: vetto_insights, vetto_test_file → "Vetto: next is Research, nothing saved yet"
        vetto_method { stage: "research" } → the questions and rules; web search; vetto_recommend
        vetto_save_stage → "Vetto: 2 things missing: …"
You:    Good, approve it.
Claude: vetto_decide { stage: "research", verdict: "approved", version: 1, words: "Da, aprob" }
...
You:    Run two ads, price vs taste, $5 a day each.
Claude: vetto_start_experiment, vetto_add_arm ×2 → two tracked links to put in the ads
        every evening: vetto_save_day per arm; vetto_scoreboard → the main goal against its target, then ROAS and the A/B call
```

## The tools

| Tool | What it does |
|---|---|
| `vetto_signup`, `vetto_verify` | sign up or sign in from the chat: an emailed code, then the account, a brand and its key (kept, never shown) |
| `vetto_brands` | the brands with a key: name, money, your role, your key's own cap, the A/B rule, the onboarding |
| `vetto_brand_questions`, `vetto_create_brand` | a new brand with its onboarding answers, which branch; Vetto proposes the goal, caps and ways of working, you confirm them; you own it (see "Who may make a brand") |
| `vetto_insights` | what Vetto sees in its own data, worst first, with its numbers, what to do and the tool (free) |
| `vetto_almanac` | the brand's almanac: short cards in six chapters (strategy, research, what people say, market, competitors, culture), each with its source; `q` finds the cards that answer a question (free) |
| `vetto_test_file` | the eight stages (research, profile, goals, channels, sale, look, system, content): state, what each lacks, the next one, content money, spend |
| `vetto_method` | Vetto's method for a stage: what to ask, the rules, the shape to save, what it builds on, past vetoes, the notes |
| `vetto_stage`, `vetto_save_stage`, `vetto_decide` | one stage (an outline when long; `part` for one part); a new version (proposed); the person's yes to the version they saw, or veto with the reason, or the owner's "not needed" (skipped), and their words quoted; an approved Look, Profile or Content hands off to the kit, the prompts and the Board |
| `vetto_decisions` | the decision log: every yes and veto in the brand (stages, pieces, spends, the way of working, goals, proposals, scan findings, warnings gone past), with who, their words, where it was said, when and the step log's request id; filter by `about`, `verdict`, `since`, `until`, one thing (`subject_type`, `subject_id`) |
| `vetto_recommend` | Vetto writes a stage itself: recommendations, insights, questions (one Claude call in Vetto, about $0.15, under the cap; `confirm: true` after the person's yes) |
| `vetto_talk` | before anything is drawn: Vetto reads a request, says what it already knows, asks the one thing missing (answers to tap) or recommends 1-2 ways of working (why, steps, stops, cost); "how are we doing", "what next" and "post it now" are answered from Vetto's data with a link; two requests in one message get "which first?"; a post, poster, static, carousel, banner or logo is a design piece (which piece asked when open, then the brief and Figma or image generation, never video). It thinks with Claude, even on an incomplete brand kit (a missing fact that matters is a side note), under the brand's content cap with a cost line and no stop, and says so when it answers by plain words instead; `said_by` marks whose words they are |
| `vetto_pick_way` | the person's pick of a way: only now is the plan drawn on Start, and the pick goes into the decision log |
| `vetto_plan` | a drawn plan: its steps in running order with their state, settings and what they wait for, its cost against the cap, the steps it may add |
| `vetto_plan_edit` | change a plan by parts (add, take out, set a step's settings, the number of pieces), under the same rules as the canvas: a kept stop is refused with its reason |
| `vetto_plan_change` | a change in the person's words: a before/after with the new cost first, applied only with `confirm` after their yes |
| `vetto_plan_run` | run a plan up to its first stop; every paid step stops for a yes |
| `vetto_plan_answer` | the person's answer at a stop (a pick, their own words, a yes to a cost), with their words quoted |
| `vetto_attach` | the person sends a picture or a document (a path on this machine, up to 6; PNG, JPG, WebP, HEIC up to 10 MB; PDF up to 32 MB and 100 pages; docx, pptx, xlsx up to 20 MB): kept with the brand as A1, A2… in the talk and read with the next `vetto_talk` turn (pass `attachments`), about $0.003 a picture or $0.0045 a PDF page on top of the turn, under the content cap, no stop. A document over 30 pages is read only after the person names the pages (`pages`, or their words). Facts come back with their page or slide. Kept 30 days; the person who sent it may take it out. A `url` to a site is read once, free (never a local or private address; another brand's site is a reference, never brand facts); a TikTok or Instagram link is its Radar save (never analysed twice), and Vetto asks why this one unless `note` says it. Figma links are not read yet |
| `vetto_attachments` | what was sent in a talk: each file's number, its exact state (uploaded, read, held and why, could not read) and what Vetto read from it, with its source |
| `vetto_read_post` | reads a post sent in a talk (its Radar analysis, a paid call) only after the person's yes to its estimate; the yes goes into the decision log |
| `vetto_keep` | what the person keeps of what was read: ticked facts go to the almanac with their source, a file as a reference, or a brand site's or brand book's look as a proposed look version (counts after their yes) |
| `vetto_scan_start`, `vetto_scan`, `vetto_scan_mark`, `vetto_scan_update` | the brand scan: start, what it found, the person's veto on a finding, written again |
| `vetto_rules`, `vetto_set_rule` | the brand's own rules (never, always, prefer; for pictures, clips or words) and its switches (logo, wordmark, mascot, AI-made people): read them, and save, change or remove one on the person's yes (an owner or an editor; a viewer reads) |
| `lens_overview` | Lens: what it has for the brand (saves, trend videos, tensions, accounts, ads library, with dates) and the save in focus (free) |
| `lens_trends`, `lens_saves`, `lens_patterns` | TikTok videos rising in the niche, best score first; the team's saves as Claude read them (one in full by `id`); what the saves share, grouped by a label (free) |
| `lens_tensions`, `lens_accounts`, `lens_ads` | the audience's problems found in the saves, with evidence; the accounts the saves come from (one profile by `key`); winning ads, strongest first (free) |
| `lens_suggest` | watch terms and TikTok accounts the radar could add, each with the Vetto data it rests on (rising videos' hashtags, the brand scan, the kit, the tensions) and its check; nothing is added (free) |
| `lens_watch` | add or remove watch terms and followed accounts in the brand kit, after the person's yes (owner or editor) |
| `lens_scan_now` | a scan now of the watched terms and accounts, or a test search: without `confirm` only the plan and its cost; with `confirm: true` it runs (owner, paid, under the cap) |
| `vetto_links`, `vetto_make_link` | tracked links `/go/<code>` and their taps |
| `vetto_outreach`, `vetto_outreach_list`, `vetto_outreach_people` | Stage → Outreach: the people a push writes to (outlet, tier, where each stands) and the key messages coverage is checked against; Vetto sends nothing |
| `vetto_coverage`, `vetto_coverage_add`, `vetto_coverage_search` | Signal → Coverage: what the press wrote, collected daily from free sources (GDELT, Google News, alert feeds, pasted links), the person's yes/no on unsure items, share of voice against named competitors |
| `vetto_coverage_score` | Pull-through: which mentions carry the key messages (word for word, in other words, lost), the person's check on each "lost"; scoring is paid (Workers AI, cents): the estimate and the cap check first, `confirm: true` after a yes |
| `vetto_strategies`, `vetto_strategy_idea` | Strategies (the answer's `app_url` is its page): Vetto's 3-5 ideas for the goals (PESO mix, criteria fixed before scores; `propose: true`, one Claude call, about $0.15, `confirm: true` after a yes), the team's own idea, pick or veto with a reason (a picked PR idea opens an outreach list, a picked activation a batch) |
| `vetto_start_experiment`, `vetto_update_experiment` | an experiment: what counts as revenue and what one is worth; pause or stop it |
| `vetto_add_arm`, `vetto_stop_arm` | an arm of a round, with its own `/go/` link; stop the loser |
| `vetto_save_day` | one arm, one day: spend, impressions, outcomes, revenue (clicks come from the link) |
| `vetto_experiments`, `vetto_scoreboard` | one brand's experiments in full; every brand's main goal first, then the ROAS of each experiment. `vetto_scoreboard` with `goal` (an id or "main"): that goal's transparency view, the same as its page in Vetto (the latest number and where it came from, its pieces with their numbers, money against the caps, decisions with the person's words, the next step) |
| `vetto_route` | which model a task takes, its price (confirmed or not), why, and the other models the person may pick (free) |
| `vetto_bakeoff` | a bake-off of 2-3 models on the same input: estimate (free, shown before any call), record what each gave and cost, the person's pick in their own words; the winner then serves that kind at this brand |
| `vetto_spend`, `vetto_spend_check`, `vetto_cost` | the month against the cap; may this paid call run (with a task, Vetto prices it); what the chat paid for, and the model it ran on |
| `vetto_generate`, `vetto_generation` | pictures (Nano Banana Pro) and video clips (Seedance 2.0) made and paid by Vetto with its own key, so no provider key on your machine: free estimate first, then `confirm: true` with the person's yes; the job's files downloaded to `~/Vetto/generated/<brand>/<job>/`; counted under the brand's and the key's caps |
| `vetto_batches` | the brand's batches with their name, level and the goal each is for; `id` and `goal` move a batch to another goal (free) |
| `vetto_pieces` | the brand's pieces with their state, files, cost and goal (their batch's), named after their batch ("Ce mâncăm? #2"); `id` for one piece with every change of state and its costs (free) |
| `vetto_new_piece`, `vetto_piece_state`, `vetto_piece_files`, `vetto_piece_cost`, `vetto_piece_post` | save a piece made anywhere into a batch; move it to its next state; add links to its files; what it cost; record its post once it went out (see "Pieces") |
| `vetto_piece_brief`, `vetto_brief` | the brief of a static or carousel before it is made, and of a brand's AI avatar: what is missing, the next question, the person's yes (see "Briefs") |
| `vetto_piece_check` | a piece's Figma frame checked before the team sees it (brand-design Gate 7): pass, warn or fail per check, the layer to fix; step 1 gives the reader for `use_figma`, step 2 checks what it read. Free |
| `vetto_figma_job_make`, `vetto_figma_jobs`, `vetto_figma_job_done`, `vetto_figma_job_drop` | a static or carousel with an approved brief built in the brand's Figma file by your Claude, through the official Figma MCP (see Building in Figma). Free |
| `vetto_references`, `vetto_reference_pick` | references for the person to pick from (with their source and why) and their yes / no, kept with their words; Pinterest only as pasted links |
| `vetto_taste_game`, `vetto_taste_pick` | the taste game: 12 pairs of drawn cards and a grid of 9, the person's picks only; the last pick proposes a Visual language version to approve or veto; free |
| `vetto_piece_numbers`, `vetto_checkpoints`, `vetto_checkpoint` | a piece's posts with their 24 h / 48 h / 7 days checkpoints; the checkpoints that ask for numbers now; numbers entered by hand at one (see "Pieces") |
| `vetto_goal_number` | the goal's number of a day, read or typed by hand (source "hand", the person's name), in the same place as the goal's page (its own name, such as Downloads or Orders a week) |

## Pieces

A piece is one piece of content (video, static, carousel, story, page) in a batch: Brand → Goal → Strategy → Workflow →
Batch → **Piece** → Post → Result. Every skill that makes something ends by saving the piece here, so it shows on
Studio → Batches with its state and cost, wherever it was made (the answers carry `app_url`, the board's link; the files
stay on the person's computer and the card shows their path as text). A piece is a card of that board (a unit of a batch).

| Tool | API | Sends | Answers |
|---|---|---|---|
| `vetto_batches` | `GET /api/v1/batches` (`?goal`, `?limit`); `POST /api/v1/batches/:id` | `goal` (with `id`) | `batches`, or `batch` |
| `vetto_pieces` | `GET /api/v1/pieces` (`?batch`, `?state`, `?made_in`, `?goal`, `?limit`); `GET /api/v1/pieces/:id` | | `pieces` (or `piece` with `history` and `cost_rows`), `states` |
| `vetto_new_piece` | `POST /api/v1/pieces` | `kind`, `made_in`, `made_with?`, `batch?` or `subject` (+ `account?`, `level?`, `batch_code?`, `goal?`), `script?`, `reference?`, `files?`, `state?`, `words?`, `said_by?` | `piece` (`proposed: true` when an approval was only proposed) |
| `vetto_piece_state` | `POST /api/v1/pieces/:id/state` | `state`, `words?`, `reason?`, `said_by?`, `post?`, `account?`, `skip_brief?` | `piece`, and `numbers` when a post link was given; `proposed: true` and `note` when an approval was only proposed (only a person approves: `said_by: "person"` with their quoted words) |
| `vetto_piece_check` | `GET /api/v1/figma/reader?node=` then `POST /api/v1/pieces/:id/check` | `node` (step 1) or `spec` (step 2) | step 1: `code`, `next`; step 2: `check`: `result`, `checks` (12 + brand), `findings` (`check`, `level`, `msg`, `node`, `id`), `by_eye`; `facts` |
| `vetto_piece_brief` | `GET` / `POST /api/v1/pieces/:id/brief` | `fields?`, `approve?`, `words?`, `said_by?` | `brief`: `state`, `fields`, `from`, `missing`, `next` (one question, its options), `approved` |
| `vetto_brief` | `POST /api/v1/briefs` (`target: "avatar"`); `GET` / `POST /api/v1/briefs/:id` | `new: "avatar"` or `id`, `fields?`, `approve?`, `words?`, `said_by?` | `brief` |
| `vetto_references` | `GET /api/v1/references` | `brief?`, `purpose?`, `ask?`, `q?`, `limit?` | `cards`, `ask`, `pinterest` |
| `vetto_reference_pick` | `POST /api/v1/references/picks` | `verdict`, `card_id` / `url`, `source?`, `brief?`, `reason?`, `said_by` | `pick`, `brief?` |
| `vetto_taste_game` | `GET /api/v1/taste` (`start: true`: `POST /api/v1/taste/start`) | `start?` | `playing`, `mode` (`pair`/`grid`), `n`, `of`, `cards`, `play_url`, `how`, `last` |
| `vetto_taste_pick` | `POST /api/v1/taste/pick` | `n` + `pick` (`left`/`right`/`neither` + `reason`), or `grid` (3 ids); `said_by` | the next pair or the grid, or `done` with `proposed` (the Visual language version) |
| `vetto_piece_files` | `POST /api/v1/pieces/:id/files` | `files: [{ url, name?, role? }]` | `piece` |
| `vetto_piece_cost` | `POST /api/v1/pieces/:id/costs` | `usd`, `what`, `provider?` | `cost`, `piece` |
| `vetto_piece_post` | `POST /api/v1/pieces/:id/post` | `platform`, `account`, `url` (or `post_id`), `posted_at?`, `job_id?`, `source?` | `piece`, `post`, `moved`, `measurement`, and `numbers` for a TikTok/Instagram post (`already: true` when the job or link was recorded before) |
| `vetto_piece_numbers` | `GET /api/v1/pieces/:id/measure` | | `piece`, `posts` (each with `checkpoints` and `latest`), `checkpoints` (counts by state), `next`, `says` |
| `vetto_checkpoints` | `GET /api/v1/checkpoints` | | `due` (they ask for numbers now), `waiting` (for the TikTok pull) |
| `vetto_checkpoint` | `POST /api/v1/checkpoints` | `post` (or `piece`), `mark` (`24h`, `48h`, `7d`), `views?`, `likes?`, `comments?`, `shares?`, `saves?` | `checkpoint`, `post`, `piece`, `replaced` |
| `vetto_goal_number` | `GET` / `POST /api/v1/goal/number` | `value?` (leave out to read), `day?` | `goal`, `day`, `typed` (`day` or `total`), `value`, `by`, `source`, `progress` |

- **A piece** answers as `{ id: "pc_…", code: "P1", batch: { id, code, subject, level, account }, kind, made_in,
  made_with, state, state_label, state_at, board_status, script, reference, post, posts, files: [{ url, name, role, at }],
  cost_usd, costs }`.
- **kind**: `video`, `static`, `carousel`, `story`, `page`. **made_in**: `engine`, `claude`, `figma`, `hand` ("by hand", "manual" are `hand` too);
  `made_with` names the skill or tool (`vetto-studio`, `brand-design`…).
- **The states**, in VETTO.md's words (section 8), never "done": `script_written` (script written), `reference_found`
  (reference found), `sent_to_generation` (sent to generation), `generated`, `approved`, `posted`, `boosted`,
  `measured_24h`, `measured_48h`, `measured_7d` (measured at 24 h, 48 h, 7 days). A new piece starts as script written
  when it has a script, reference found when it has only a reference, or in the state it is sent with.
- **The brief** (research/figma-plugin/PLAN.md §2). A static or a carousel goes to *sent to generation* or later only
  with its brief approved; otherwise the move answers 409 with what is missing. Its fields: purpose, funnel, audience,
  action, link, facts, branded, look, marks (logo, face, mascot, character: each yes or no), references (at least 3 the
  person picked, or `{ none: "why" }`), format, slides (a carousel), blocks, copy, language, made_where; avoid and
  options are optional. Vetto fills what it knows (`from`) and asks the rest one at a time (`next`). Only a person
  approves it, with their words; a change after the yes needs a new one. A piece made by hand and saved afterwards may
  pass `skip_brief` (its reason; a default one otherwise), kept in the decision log. A page has no brief: Vetto makes
  no web pages yet (422).
- **The decision log.** Every change of state is kept with who, when, from and to, where it was said (chat or api) and
  the words. `approved` is the person's yes: it needs `words`, what they said, quoted. A step back (approved → generated)
  is a no: it needs `reason`, in their words. Nothing is ever deleted.
- **The board follows.** The board's own four steps (Idea, Scripted, Made, Posted) move forward with the state, never
  back. `posted` with `post` (the TikTok or Instagram link) puts the post on the piece and into Posting → Numbers.
- **Files** are links: https, Figma, or a path on the Mac for a large file (Vetto keeps the link, not the file).
  `role`: `final`, `reference`, `source`, `other`.
- **Cost** is a row of the brand's outside costs that names the piece: it counts under the cap (and the key's own cap)
  the same as `vetto_cost`, so never send the same cost to both. Before the paid call: `vetto_spend_check`, the estimate,
  the person's yes.
- **A batch** is named by its id or its code. Without one, `subject` starts a new batch, on `account` if one is named.
- **The account matters only at posted.** A piece needs no account to be saved and moved up to approved: a batch with
  none is the brand's own (on the board, a tab named "<brand> · no account yet"). When a piece of it moves to `posted`
  (or later), the batch takes the account it went out on: the one sent as `account`, or the brand's only account. If
  the brand has no account, or has several and none is named, the answer is HTTP 409 with what to do, and nothing
  changes: ask the person to add the account on Atlas → Accounts (or to name it).
- **Posts** (`vetto_piece_post`, phase 4 part C). A post is recorded only after it went out: by social-mcp after a
  successful post (`job_id` = its plan id, `source: social-mcp`), or by hand for a post made on any channel
  (`linkedin`, `facebook`, `google_business`, `youtube`, `x`, `other`, with `account` = the page's name). The piece moves
  to `posted` (a piece already boosted or measured keeps its state). On TikTok and Instagram the account is one of the
  brand's accounts in Vetto (named, read from the link's @handle, the batch's, or the brand's only one on that platform);
  with none, HTTP 409 and nothing changes. The first TikTok or Instagram post goes on the piece and into Posting →
  Numbers; on a TikTok account connected through the API it is linked, so its numbers are pulled. The answer's
  `measurement` says when its checkpoints are due and where their numbers come from. The same job, or the same link,
  sent twice is kept once.
- **Checkpoints** (phase 5 part 4). Every post gets three, at 24 h, 48 h and 7 days after it went out, however it went
  out. A TikTok video on a connected account is pulled every 6 hours. Every other post (by hand, Instagram, a test
  account, another channel) asks: its checkpoint is `due` from its mark until the next one (the 7 days one for a week
  more), then `missed`. Numbers for a due checkpoint come from the person (Posting → Numbers, `vetto_checkpoint`) and are
  kept with the source `hand`; numbers typed on Numbers while a checkpoint is open count for it too. A post is named by
  its key: `p<production>:<platform>` for a post in Numbers, `pp<id>` for one that is not. A taken checkpoint moves the
  piece to `measured_24h`, `measured_48h`, `measured_7d` (forward only, in the decision log).
- Every call is in the step log (`vetto_steps`), with its plain sentence, what it saved and what it cost.

## Building in Figma

The Vetto server cannot write into Figma (Figma lets only listed clients use its MCP), so Vetto asks and your own Claude
builds, as a Figma job (route A of research/start-chat/PLAN.md §2.4, 14 Dec 2026). You need, in the same Claude:

1. the Vetto MCP (this one), with a key for the brand;
2. the official Figma MCP (Claude → Settings → Connectors → Figma, or `claude mcp add --transport http figma https://mcp.figma.com/mcp`),
   signed in to a Figma team on a Professional, Organization or Enterprise plan with a Full seat (its `use_figma` writes);
3. the brand's fonts installed on the computer where Figma runs (a missing font stops the job: never another font).

Then: approve the piece's brief (`vetto_piece_brief`, or its sheet on Studio → Batches), press **Make it in Figma** on
its sheet (or ask Claude: `vetto_figma_job_make`), and tell Claude "build my Vetto Figma jobs". It takes the job, runs
its `figma_code` with `use_figma` (the brand's kit as styles and the brief's frames, on a page "Vetto · <batch>", with
the same code as the Vetto plugin for Figma), finishes the frames with `brand-design`, checks them with
`vetto_piece_check`, and links them back with `vetto_figma_job_done`: the piece shows the frames and is *generated*. Only
you approve it.

| Tool | API | Sends | Answers |
|---|---|---|---|
| `vetto_figma_job_make` | `POST /api/v1/figma/jobs` | `piece`, `file?` (Figma link), `page?`, `note?`, `flow?`, `node?` | `job` (`again: true` when one was open) |
| `vetto_figma_jobs` | `GET /api/v1/figma/jobs` (`?state`, `?limit`); `GET /api/v1/figma/jobs/:id`; `take`: `POST /api/v1/figma/jobs/:id/take` | `id?`, `take?`, `file?` | `jobs`, `open`; or `job` with `brief`, `look`, `layout`, `kit`, `pictures`, `figma_code`, `next` (or `cannot_place`) |
| `vetto_figma_job_done` | `POST /api/v1/figma/jobs/:id/done` | `frames: [{ url } \| { node, name? }]`, `file_key?`, `note?` | `job`, `piece`, `plan?`, `next` |
| `vetto_figma_job_drop` | `POST /api/v1/figma/jobs/:id/drop` | `reason` | `job` |

A picture made with `vetto_generate` without a piece goes to its piece afterwards with `vetto_generation` (`id` and
`piece`, `POST /api/v1/generate/:id/piece`): its cost moves to the piece, counted once. Never add it again with
`vetto_piece_cost`. At most 3 picture or clip jobs run at once in a brand.

## Design

A review of one page and a plan of changes, with evidence. Vetto makes no web pages yet (decided 9 Dec 2026), so there is no mock: the person's own team builds the changes. Install it with `VETTO_TOOLS=design` (or `lens,design`) in front
of the install line's `sh`; it adds the `vetto-design` skill to Claude Code. `VETTO_TOOLS` takes a comma list of
`lens`, `design`, `all` (the default for the server alone). The agent reads the page; Vetto gives
the findings, the plan and the check of a new version.

| Tool | What it does |
|---|---|
| `design_questions` | the questions about the page and brand, as taps: a form in a client that supports MCP elicitation, else the questions for the agent's own pick-list tool |
| `design_review` | the page as the agent saw it (tokens, sections, screenshots, answers) in; findings with their evidence out |
| `design_plan` | the changes, each tied to a finding, and what to keep |
| `design_check` | a new version the team built (`html`, or `path` of the file) against contrast, sections kept and a blind critic |

## Money and limits

- Each brand has a monthly cap (USD). A key may also have its own monthly cap: what its person spent in the brand
  this month (costs written from the chat, stages Vetto wrote at their ask, paid scans they started). A paid call past
  either answers with an error (HTTP 402) and spends nothing.
- Only paid things count: `vetto_recommend` and `vetto_strategies { propose: true }` (about $0.15 each, `confirm: true`
  after a yes; `vetto_recommend` also inside the brand's standing yes), pull-through scoring in `vetto_coverage_score`
  (cents on Workers AI, `confirm: true` after the estimate and a yes), the paid part of a scan (about $0.10, the owner or an approver, after a yes), Vetto's thinking in `vetto_talk`
  (under a cent a turn, under the content cap, with a cost line and no stop), and what the chat reports with `vetto_cost` or `vetto_piece_cost`. Everything else is free.
- 120 calls a minute per key; 600 a minute from one address before the key is checked.

## Who may make a brand

`vetto_create_brand` uses the key of a brand you **own**. You become the new brand's owner and get its own key (kept by
the server). Someone outside the Vetto team makes at most 3 brands this way; each starts with a $10 monthly cap and a
key with a $10 cap of its own. The Vetto team raises either one on request.

## For the Vetto team

- The API is `engine/routes/api.js`; the keys' caps and the brand made through the API are `engine/lib/api-keys.js`;
  the tests are `engine/test/api.test.js` and `engine/test/mcp.test.js` (every tool through this server).
- The engine serves this server and its skill at `/api/v1/mcp/server.mjs` and `/api/v1/mcp/SKILL.md` (no key), from
  `tools/vetto-mcp` in the image (`Dockerfile`).
- Cloudflare Access must let `/api/v1/*` through (`system/CLOUDFLARE.md`, the public paths): the key is the lock.
- The team's way of working is the `vetto-tests` skill (`.agents/skills/vetto-tests/SKILL.md`); `skill/SKILL.md` here is
  generated from it (`node tools/vetto-mcp/build-skill.mjs`; the edits that make it the version for anyone, in English,
  with no team names, are in `skill-edits.json`). Never edit it by hand: `mcp.test.js` fails when it drifts.
- Every tool against a real Vetto, on a throwaway brand (it writes test data there; nothing paid unless `--paid`):
  `VETTO_URL=https://staging.vetto.world VETTO_KEYS="smoke=KEY" node tools/vetto-mcp/smoke.mjs --throwaway smoke`.
- Raise a key's own cap: `UPDATE memberships SET api_cap_usd = 25 WHERE id = …` (NULL is none).
