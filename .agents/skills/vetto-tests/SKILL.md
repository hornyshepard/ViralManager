---
name: vetto-tests
description: 'Run a brand''s test through Vetto from the chat, stage by stage (research, profile, goals, channels, sale, look, system, content, the evening numbers), with every version, yes or veto and dollar saved in Vetto. Use for the three tests (Hongry Royalty shop, the affiliate brand, Nine of Cups) or any brand in Vetto: "hai să lucrăm la testul X", "unde suntem cu testul", "ce urmează", "pâlnia", "pune bugetul pe batch", "ce strategii avem", "lista de outreach", "ce a scris presa", or when vetto_test_file is available.'
---

# Vetto tests, in the chat

The team works here, in Claude, and Vetto is in the conversation. Claude does the legwork (searches, reading, making);
Vetto speaks with its own voice: what it sees in its data (insights), and its own proposal for a stage
(recommendations, each with why and what it rests on). Vetto also gives the method for each stage, keeps every
version, records the team's yes or veto with the reason, and counts the money. Nothing a test needs lives only in the
chat: if it is not saved in Vetto, it did not happen.

## Vetto's voice

- Say what comes from Vetto as Vetto's, apart from your own words, as a short block:
  **Vetto:** then its lines (from `vetto_insights`, `vetto_says`, or `vetto_recommend`).
- Never put your own opinion under Vetto's name. If you disagree with Vetto, say so after its block, as Claude, with why.
- `act` first, then `watch`; `good` in one line. Each with its number and what to do.

Talk to the team in plain Romanian, short, no jargon. Everything saved in Vetto is in English.

## 0. Before anything

1. `vetto_brands`. No brand or an error → the setup in `tools/vetto-mcp/README.md` (a brand per test, its key from
   Signal → Experiments → Claude's key, `claude mcp add vetto …`). Say plainly which step is missing; do not guess keys.
   Outside the team there is no key yet: sign the person up in the chat. Ask for their email, `vetto_signup`, ask for the
   6-digit code from the email, then `vetto_verify` (with a brand name, website and accounts when they have a new brand).
   The keys are kept by the MCP server. Another error: say which setup step is missing (README). Never ask for a key in the chat.
2. A new brand (a restaurant, a shop, an app): `vetto_brand_questions`, ask the person the questions marked first in
   their own words, then only those whose `asked_only_when` their answers meet (each can be skipped). Ask at most 8:
   those with the lowest `rank`; offer the rest as more questions, asked only if the person wants. Then
   `vetto_brand_questions` with the answers: Vetto proposes the goal (the number, where it starts, the target, the last
   day), the monthly and ads caps and 1-3 ways of working, each with why. Show each with its why; the person confirms or
   changes them and picks a way. Then `vetto_create_brand` with the name, the website, the accounts, the answers, the
   goal, the caps, the way, `words`: what the person said when they confirmed them, quoted exactly (the decision
   log keeps it), and `said_by: "person"`. An Instagram or TikTok alone is enough for the scan. The new brand's key is kept by the MCP server;
   use the slug it returns from then on.
3. `vetto_insights` for the brand: Vetto speaks first (its block, worst first). Then `vetto_test_file`, and say in two
   lines where the test stands: which stages are approved, what the next one lacks, money planned against spent.
4. Work the stage the person names, or the one `next_step` names (THE next; `first_open_stage` is only the first
   stage not approved). One stage at a time.

## 1. Every stage, the same loop

1. **Method first.** `vetto_method <stage>`. It gives the questions to ask, the rules the work is checked against,
   the shape to save, the approved stages it builds on, what the team said no to before, and the ADC notes for the
   step. Follow it. Recommendations rest on it and on what the earlier stages found, not on general knowledge.
2. **Ask** the method's questions the person has not answered yet, a few at a time. "Nu știu" is a valid answer:
   write it down as unknown and go on.
3. **Do the work** with the tools below. Every finding has its source (a link, a scan id, an ad url).
4. **Vetto proposes.** `vetto_recommend <stage>` with `material` (everything you found, with sources, as text) and
   `ask` (the person's wish in their words). Vetto writes the stage itself and saves it as its version, with its
   recommendations, insights and questions. Show them as Vetto's block. Ask Vetto's questions to the person.
   Skip this only when the person brings the whole stage themselves; then save their version as below.
5. **Save** a changed version (the person's edits, or yours) with `vetto_save_stage`: `summary` (two or three plain lines), `body` in the method's shape, `sources`,
   `notes` (the ADC ids used), `cost_usd` (what this version cost in the chat, if anything). Vetto answers with what
   is still `missing`, the stages above that are `not_approved_above` (a warning, never a block), and `vetto_says`:
   pass that on as Vetto's block.
6. **Show** the person the summary and what is missing, and ask: e bine așa? They answer yes, or no with why.
7. **Record their word** with `vetto_decide`: `approved`, or `vetoed` with the reason in their own words; pass `words`, what they said, quoted exactly. Never decide
   for them, never from a guess. A veto → a new version that answers the reason, saved again.
   A yes names the `version` the person saw (Vetto refuses a yes to its own version without it). A stage the brand does
   not need (no shop, no SMS, no system to build) is `skipped` by the owner, with why. An approval answers with
   `handed_off`: say what changed (kit colours and fonts, the segment the prompts aim at, batches on the Board), and ask
   for any `fonts_needed` files.

A long stage comes from `vetto_stage` as an outline; read one part with `part`.

Before asking the person anything about the brand, read `vetto_almanac` (and the `almanac` cards in `vetto_method`):
what it already holds is not asked again; cite a card by its id when you use it.

## 2. The stages, and what to use

| Stage | What it holds | Tools |
|---|---|---|
| `research` | the scope picked for this test and why; findings per scope with sources; competitors (offer, price, message, ads); competitor ad messages word for word; what could not be found | `vetto_scan_start` / `vetto_scan` (the brand's own channels; `paid: true` only after a yes, about $0.10, owner only), `vetto_scan_mark` + `vetto_scan_update` for the person's veto on findings; web search; Spyglass (`getAccounts`, `getMedia`, `getBrandCampaigns`, `getBrandLandingPages`) for competitor ads; the onboarding answers in `vetto_brands`/`GET brand` |
| `profile` | product/service, segments (who, pain, trigger, where), one positioning sentence, the main message, ideas, `based_on` | the approved research only; the `antialgorithm` skill for ideas |
| `goals` | the main goal (what, metric, baseline or "unknown", target, by: YYYY-MM-DD), secondary goals (a target and a day make them goals of their own), recommendations that each name the goal they serve | the number is whatever result the brand needs (orders, downloads, sign-ups, leads, reviews, revenue…); ROAS only when revenue from ads is the point. Approving the stage makes the brand's goals; `vetto_scoreboard` leads with the main one. Then the ways to reach them: `vetto_strategies` (§2a) |
| `channels` | organic and paid, each with its account, `connected` (checked today), how it is measured | TikTok Ads MCP (`advertiser_info_get`, `identity_get`) to check the ad account; `vetto_links` for bio links |
| `sale` | each place (landing, affiliate, in_app, shop): url, what counts as one, what one is worth, its tracked link, the end-to-end check | `vetto_make_link`; open the `/go/` link in the browser pane, go through to the action, then `vetto_links` to see the tap counted. `ok: true` only when the count arrived |
| `look` | found (where each colour and font came from) or picked by the owner (what was shown, what was chosen), or none (what a designer needs) | read the website's CSS, a GitHub repo, a Figma file (Figma MCP), a file the person sends. Vetto never invents an identity: with nothing to read, show options made from the brand's own material and let the owner pick |
| `system` | the funnel row by row (stage, what the person does, channel, content, next step, what counts it); tools: email, SMS, CRM, analytics ("none" is an answer); proposals where one is missing (what, why, cost); who does what, how often | the `ab-testing` skill for the A/B design |
| `content` | the batches: name, funnel stage, origin (vetto or team), channel, first day, organic/paid/both, budget and days for paid, the arm's link code, the pieces | `vetto_start_experiment` + `vetto_add_arm` for every paid batch (its code goes in the batch, so Vetto reads what it spent); the `vetto-studio` skill to make the pieces; `ad-creative` for ad copy |

Ask, in `content`, whether the person wants Vetto's recommendations or brings their own ideas, and write it in `origin`.
Every piece of those batches lives in Vetto as a piece with its state (`vetto_pieces` shows them): `ad-ladder` saves the
ideas (*script written*), `vetto-studio`, `brand-design` and `character-swap` move them on (*generated*, *approved* on
the person's words), each with its files and cost. A piece made in the chat without those skills: `vetto_new_piece`.

- **Goal is downloads (an app) → `aso`.** In `goals`, when the main goal is downloads, run the `aso` skill on the
  store listing before `channels`: every paid and organic tap converts or leaks there.
- **An experiment starts → `ab-testing`.** Before `vetto_start_experiment`, design it with the `ab-testing` skill
  (one variable, the metric, how many days and how much), and read it with the same skill when its numbers come in.
- **`look` for a brand that already has one** → the `reverse-brand-identity` skill (look part); new pieces → `brand-design`.

## 2a. After the goals: strategies, outreach, coverage

1. **Strategies.** Once the goals are approved, `vetto_strategies` shows the criteria (strategy fit, distinct, brand
   link, cost, risk), fixed before any score: show them first. For Vetto's ideas, `vetto_strategies { propose: true }`
   with `material` (what the chat found, with sources) and `ask`: it answers `needs_yes` with the estimate and
   `spend_check`; say both, ask, and call again with `confirm: true` only on the yes. Show the PESO mix and the 3-5
   ideas as Vetto's block, each with the goal it serves, its scores and what says it worked. The person may bring their
   own idea: `vetto_strategy_idea` with kind and title.
2. **Their word on each idea.** `vetto_strategy_idea { idea, verdict }`: `picked`, or `vetoed` with the reason in their
   words (required), and `words` quoted. A picked PR idea opens an outreach list with its key messages; a picked
   activation opens a batch on the board (name the `account` when the brand has several). Vetto reads the vetoes the
   next time it proposes.
3. **Outreach.** On the list (`vetto_outreach`), the person adds who they will write to (`vetto_outreach_people`: name,
   outlet, tier) and marks each as they go (written, answered, covered it, declined). Vetto writes to nobody: the person
   does. The key messages (1-4 claims a journalist could repeat, the main one first) are set before anyone is written
   to (`vetto_outreach_list`); a pitch link is a tracked link (`vetto_make_link`).
4. **Coverage.** `vetto_coverage_search` sets what is searched (the name as people write it, up to 4 competitors, the
   alert RSS feeds the person made). Free sources only (GDELT, Google News, the feeds, pasted links); Instagram,
   TikTok, paywalled print and broadcast are not seen, so ask for those links and add them with `vetto_coverage_add`.
   Items `to_check` wait for the person's yes or no (`vetto_coverage_add { item, keep }`), never yours.
5. **Pull-through.** `vetto_coverage_score` reads which mentions carry the key messages. Scoring new mentions is paid
   (cents on Workers AI): show its estimate and `spend_check`, ask, then `confirm: true` on the yes. Every "lost" waits
   for the person's check (`vetto_coverage_score { score, found }`): the model can miss a message. The goal metrics
   `mentions` and `pull_through` read from here.

## 3. Money (always)

- `vetto_recommend` is one Claude call inside Vetto (about $0.15), counted under the cap by Vetto itself: no
  `vetto_cost` for it. Say the cost and ask; call it with `confirm: true` only on their yes. Inside the brand's standing
  yes (a daily sum the owner set) it runs without one; otherwise its answer is `needs_yes` and nothing is paid.
- `vetto_strategies { propose: true }` (about $0.15, one Claude call) and pull-through scoring in
  `vetto_coverage_score` (cents) are counted by Vetto too: no `vetto_cost`. Both answer with the estimate and
  `spend_check` first; `confirm: true` only on the person's yes. Past the cap they refuse and nothing is paid.
- Before any paid call (a paid scan, a picture, a clip, data): estimate it, `vetto_spend_check`, show the person the
  estimate and what the month would be after it, and wait for a yes. A key may have its own monthly cap on top of the brand's: the check says so.
- After it ran: `vetto_cost` (what, provider, usd, stage). The chat's costs then count under the brand's cap.
- Ads are never started or raised without a yes for that amount. Spend is read from the ads report, never guessed.

## 4. Every evening, for each running test

1. Read the ads report (TikTok Ads MCP `report_integrated_get`), the shop's Buy emails, the partner's sales, the app's
   Start Plus taps.
2. `vetto_save_day` for each arm: spend, impressions, outcomes, revenue (clicks come from the link by themselves). Its
   answer has `vetto_says` (a winner, a loser to stop, an arm spending with nothing back): say it as Vetto's.
3. A brand with an open outreach list: `vetto_coverage` (what came in, what waits for a check), and, if there are new
   mentions, offer the pull-through scoring with its estimate.
4. `vetto_scoreboard`: the table for Floris. `vetto_test_file`: what changed in the content money.
   `vetto_update_experiment` pauses or stops a test; `vetto_stop_arm` stops a loser.

## Never

- Save a finding without its source, or present a guess as found.
- Record a yes or a veto the person did not say.
- Copy a competitor's words into our messages: borrow the mechanism, write our own.
- Leave something only in the chat: if it matters for the test, it goes into Vetto.
