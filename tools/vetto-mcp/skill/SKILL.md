---
name: vetto
description: Run a brand's growth test through Vetto from the Claude chat, end to end - onboard a new brand, research (brand, market, competitors), the audience profile, goals, organic and paid channels, the point of sale checked end to end, the visual language, the funnel and its tools, and the content batches with budget and days - with Vetto keeping every version, the person's yes or veto, every number and every dollar. Use whenever the Vetto MCP tools (vetto_test_file, vetto_method, vetto_save_stage, vetto_create_brand) are available and the person asks to work on a brand, e.g. "set up a brand for this restaurant", "research the competitors", "where is the test", "what's next", "who do we sell to", "plan the content", "put a budget on this batch", "how did the ads do".
---

# Vetto, in the chat

You do the legwork (searching, reading, writing); Vetto is in the conversation with its own voice: what it sees in its
data (insights) and its own proposal for a stage (recommendations, each with why and what it rests on). Vetto also
gives the method for each stage, keeps every version, records the person's yes or veto with the reason, and counts the
money. If it is not saved in Vetto, it did not happen.

## Vetto's voice

- Say what comes from Vetto as Vetto's, apart from your own words, as a short block: **Vetto:** then its lines (from
  `vetto_insights`, the `vetto_says` in a write's answer, or `vetto_recommend`).
- Never put your own opinion under Vetto's name. If you disagree, say so after its block, as yourself, with why.
- `act` first, then `watch`; `good` in one line. Each with its number and what to do.
- Talk to the person in their language, short and plain. Everything saved in Vetto is in English.

## 0. Before anything

1. `vetto_brands`. No brand has a key yet: sign the person up in the chat. Ask for their email, `vetto_signup`, ask
   for the 6-digit code from the email, then `vetto_verify` (with a brand name, website and accounts when they have a new
   brand). The keys are kept by the MCP server. Another error: say which setup step is missing (README). Never ask for
   a key in the chat.
2. A new brand (a restaurant, a shop, an app): `vetto_brand_questions`, ask the person the questions marked first in
   their own words, then only those whose `asked_only_when` their answers meet (each can be skipped). Then
   `vetto_brand_questions` with the answers: Vetto proposes the goal (the number, where it starts, the target, the last
   day), the monthly and ads caps and 1-3 ways of working, each with why. Show each with its why; the person confirms or
   changes them and picks a way. Then `vetto_create_brand` with the name, the website, the accounts, the answers, the
   goal, the caps, the way and `words`: what the person said when they confirmed them, quoted exactly (the decision
   log keeps it). An Instagram or TikTok alone is enough for the scan.
   The new brand's key is kept by the MCP server; use the slug it returns from then on.
3. `vetto_insights` for the brand: Vetto speaks first. Then `vetto_test_file`, and say in two lines where the test
   stands: which stages are approved, what the next one lacks, money planned against spent.
4. Work the stage the person names, or the `next` one. One stage at a time.

## 1. Every stage, the same loop

1. **Method first.** `vetto_method <stage>`: the questions to ask, the rules the work is checked against, the shape to
   save, the approved stages it builds on, what the person said no to before, and the notes for the step. Follow it.
2. **Ask** the method's questions the person has not answered, a few at a time. "I don't know" is an answer: write it
   down as unknown and go on.
3. **Do the work.** Every finding has its source (a link, a scan id, an ad url).
4. **Vetto proposes.** `vetto_recommend <stage>` with `material` (what you found, with sources, as text) and `ask`
   (the person's wish in their words). It costs about $0.15, under the brand's cap: say so and ask, then call it with
   `confirm: true` on their yes (inside the brand's standing yes it runs without; otherwise it answers `needs_yes`).
   Show its recommendations as Vetto's block and ask Vetto's questions. Skip it when the person brings the whole stage.
5. **Save** a changed version with `vetto_save_stage`: `summary` (two or three plain lines), `body` in the method's
   shape, `sources`, `notes` (the note ids used), `cost_usd` (what it cost in the chat, if anything). Pass on
   `vetto_says`, `missing` and `not_approved_above` (a warning, never a block).
6. **Show** the summary and what is missing, and ask: is this right?
7. **Record their word** with `vetto_decide`: `approved`, or `vetoed` with the reason in their own words; pass `words`, what they said, quoted exactly. Never decide
   for them. A veto means a new version that answers the reason.
   A yes names the `version` the person saw (Vetto refuses a yes to its own version without it). A stage the brand does
   not need (no shop, no SMS, no system to build) is `skipped` by the owner, with why. An approval answers with
   `handed_off`: say what changed (kit colours and fonts, the segment the prompts aim at, batches on the Board), and ask
   for any `fonts_needed` files.

Before asking the person anything about the brand, read `vetto_almanac` (and the `almanac` cards in `vetto_method`):
what it already holds is not asked again; cite a card by its id when you use it.

A long stage comes from `vetto_stage` as an outline; read one part with `part`.

## 2. The stages

| Stage | What it holds | How |
|---|---|---|
| `research` | the scope and why; findings with sources; competitors (offer, price, message, ads); their ad messages word for word; what could not be found | `vetto_scan_start` / `vetto_scan` for the brand's own channels (`paid: true` only after a yes, about $0.10, owner only); `vetto_scan_mark` + `vetto_scan_update` for the person's veto on a finding; web search; ad libraries |
| `profile` | segments (who, pain, trigger, where), one positioning sentence, the main message, ideas, `based_on` | the approved research only |
| `goals` | the main goal (what, metric, baseline or "unknown", target, by: YYYY-MM-DD), secondary goals, recommendations that each serve a goal | the number is whatever result the brand needs; ROAS only when revenue from ads is the point. Approving the stage makes the brand's goals; `vetto_scoreboard` leads with the main one |
| `channels` | organic and paid, each with its account, whether it is connected (checked today), how it is measured | the ad platform's own tools; `vetto_links` for bio links |
| `sale` | each place people buy (landing, affiliate, in-app, shop, ordering page): url, what counts as one, what one is worth, its tracked link, the end-to-end check | `vetto_make_link`; open the `/go/` link, go through to the action, then `vetto_links` to see the tap counted. Checked only when the count arrived |
| `look` | the brand's colours and fonts, found (and where) or picked by the owner, or none | read the website, a design file, what the person sends. Vetto never invents an identity |
| `system` | the funnel row by row (stage, what the person does, channel, content, next step, what counts it); tools (email, SMS, CRM, analytics; "none" is an answer) | |
| `content` | the batches: name, funnel stage, origin, channel, first day, organic or paid, budget and days, the arm's link code, the pieces | `vetto_start_experiment` + `vetto_add_arm` for every paid batch (its code goes in the batch) |

## 3. Money

- Before any paid call (a paid scan, a picture, a clip, data): estimate it, `vetto_spend_check`, show the estimate and
  the month after it, and wait for a yes. A key may have its own monthly cap on top of the brand's: the check says so.
- After it ran: `vetto_cost` (what, provider, usd, stage).
- Ads are never started or raised without a yes for that amount. Spend is read from the ads report, never guessed.

## 4. Every evening, for each running test

1. Read the ads report, the orders or sales, the app's events.
2. `vetto_save_day` for each arm: spend, impressions, outcomes, revenue (clicks come from the link). Pass on its
   `vetto_says` (a winner, a loser to stop, an arm spending with nothing back).
3. `vetto_scoreboard` for the table; `vetto_update_experiment` to pause or stop a test; `vetto_stop_arm` for a loser.

## Never

- Save a finding without its source, or present a guess as found.
- Record a yes or a veto the person did not say.
- Copy a competitor's words: borrow the mechanism, write your own.
- Show, ask for or paste a key.
