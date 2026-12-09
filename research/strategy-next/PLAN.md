# Strategy next: what to build, in what order (9 Dec 2026)

On 9 Dec 2026 Dumitru lifted the freeze (VETTO.md §14) for four waiting ideas: research on the three roles, tracking
PR coverage, activation and PR ideas in strategy, public skills for Prosus colleagues. This plan rests on four notes,
each with its sources:

- `../three-roles/README.md`: the SMM, GTM engineer and brand manager mapped to Vetto, row by row (14 job posts,
  17 practitioner pages, the ADC base, the code);
- `pr-coverage.md`: what to track, the free sources and their terms, cheap scoring, where it sits;
- `activation-pr-ideas.md`: how the strategy step proposes them from the ADC method, and how the person picks;
- `public-skills.md`: what is already shared, what is broken today, what is left.

**Nothing below is built yet.** Each line is one small PR into `main`, merged by the coordinator, never by its author.

## What the research says, in five lines

1. Vetto already covers the line the three roles share: research → positioning → content → a measured number
   (`../three-roles/README.md` §4).
2. The gap that comes back in all three roles is **earned media**: mentions, share of voice, word of mouth, PR. Today
   the `outreach` way promises it and counts only clicks (`engine/lib/intake.js:141`).
3. It can be tracked for **about 0 USD a month**: GDELT (free, commercial use allowed) and Google News RSS for news,
   the person's alert feeds and pasted links, and a cheap judge on Workers AI; a campaign's scoring is about
   **0.17 USD** (`pr-coverage.md` §2-3).
4. The ADC method gives a 10-step way to propose activation and PR ideas and a fixed set of criteria to score them
   (IDE-023); Vetto already has the diverge → critic → 3 routes machinery in the campaign room
   (`activation-pr-ideas.md` §1-2).
5. Public skills are mostly done; the Prosus build is **blocked today** by one brand name in the MCP, and the plugin
   has no feedback path (`public-skills.md` §2).

## Build order

| # | PR | What | Why this order | Cost to run |
|---|---|---|---|---|
| 1 | `plugin-unblock` | Remove the brand name from `vetto_goal_number` (`tools/vetto-mcp/server.mjs:291`, README:109); rebuild `dist/prosus`; add Feedback and Vetto-access lines to the plugin README | Fixes a broken build on main; no new feature; the distributed-skills session reviews it | 0 |
| 2 | `outreach-list` | Stage: the outreach list of a strategy (person, outlet, tier, date, the pitch's tracked link) and its 1-4 key messages; the `outreach` way writes into it; MCP `vetto_outreach` | Turns the promise in the intake into a record; coverage needs the messages first | 0 |
| 3 | `coverage-collect` | Signal: the coverage list. Collect daily from GDELT and Google News RSS, the alert RSS the person gives, and pasted links; deduplicate; brand-name gate; the measuring week gets a "Coverage read" row; MCP `vetto_coverage` | Mentions and share of voice need no model, so they come first and free | 0 |
| 4 | `coverage-score` | Pull-through: embeddings + a small judge on Workers AI, 0-3 and verbatim/paraphrase/lost with the quote; the person checks every "lost"; two goal metrics `mentions` and `pull_through` read by the goal view and `vetto_scoreboard` | Paid (cents): behind the money gate with an estimate and a yes | ~0.17 USD per campaign of 100 items |
| 5 | `strategy-ideas` | The strategy step proposes 3-5 ideas across kinds (content, ads, activation, PR, partnership, creators), with the PESO mix, criteria shown before scores, notes cited; Pick/Veto with a reason to the decision and taste logs; a picked PR idea opens an outreach list (PR 2), a picked activation a batch | Needs PR 2 to land its PR ideas somewhere | one Claude call per proposal, like a stage recommendation |
| 6 | `skills-update` | `vetto-tests` method and the plugin rebuilt for PRs 2-5, so colleagues get the same | Same PR rule as every shared skill | 0 |

Each PR: tests for its logic, `npm test --prefix engine` green, screenshots at 375 px and desktop for any page
(VETTO.md §13), staging first.

**Not in this plan, on purpose** (from `../three-roles/README.md` §4): the GTM engineer's outbound machine (lists,
enrichment, sequences, CRM: Clay and Apollo own it; VETTO.md §4) and a survey-based brand-health tracker (£15k+/year
tools). A comments-and-DMs inbox and a monthly report are real gaps; they are decision 5.

## Decisions for Dumitru

1. **Where coverage lives.**
   - (a) Outreach list in Stage, coverage list in Signal, two goal metrics in the scoreboard. **Recommended**: a
     pull-through rate is believable only with its items and quotes, and the person must be able to veto a verdict.
   - (b) Only a number in the scoreboard: faster, but nobody can see why.
2. **Sources.**
   - (a) Free only: GDELT, Google News RSS, the person's alert feeds, pasted links (~0 USD/month). **Recommended.**
   - (b) Also Mediastack Standard, the cheapest news API allowed in a product, 24.99 USD/month. Instagram and TikTok
     mentions, paywalled print and broadcast are not covered by either; they are pasted by hand.
3. **Where activation and PR ideas sit in the test file.**
   - (a) A `strategies` part of the Goals stage, next to its recommendations. **Recommended**: no change to "8
     stages" in the pages, the MCP and the docs, and the Goals rule "every recommendation names the goal it serves"
     already fits.
   - (b) A ninth stage "Strategy" between Goals and Channels: closer to VETTO.md §7's step names, but every count and
     test of 8 stages changes.
4. **Prosus org library.** After PR 1:
   - (a) Publish the plugin `vetto` to the Prosus org plugin library, with one feedback place that you name (a Slack
     channel or a form). **Recommended**: feedback is the reason to publish (VETTO.md §11).
   - (b) Keep it in the private repo for invited colleagues only, as today.
   - The internet release of the four open-source skills stays waiting for Prosus's approval either way.
5. **The next role gap after this plan.**
   - (a) A monthly report page a manager can be sent (the SMM's monthly report and audit; "Vetto is also where the
     work is shown", VETTO.md §1). **Recommended**: it reuses the goal view and the measuring week.
   - (b) A comments-and-DMs inbox: the SMM's biggest daily task, but it needs the platforms' comment APIs and a yes
     per reply.
   - (c) Neither for now.

When you answer, I build PR 1 first and the others in order, one at a time.
