# Activation and PR ideas inside strategy (9 Dec 2026)

VETTO.md §5: "Strategies are not only ads. Some goals call for GTM and paid; some for brand; some for PR." Step 3 of
VETTO.md §7 is Strategy, and VETTO.md §10 puts activations and PR in Stage. Today the test file proposes only content,
ads and an `outreach` way (`../three-roles/vetto-today.md`). ADC notes are cited by id; their paths and summaries are
in `../three-roles/sources-adc-kb.md`.

## 1. What the ADC method says, in the order a strategy stage would use it

| # | Step | Notes | What Vetto would save |
|---|---|---|---|
| 1 | Start from the action wanted and plan backwards | MAP-001 step 1, ADV-010, ADV-011 | the goal already chosen (Goals stage) |
| 2 | Read the brand's place first: awareness, liking, share; where awareness leaks | BRD-004, BRD-057, ADV-013 | one line: "the job of activation/PR here is awareness / relationship / repositioning" |
| 3 | Decide where influence comes from: own, others (word of mouth, press, creators) or outer (ads) | ADV-019, ADV-062, DIG-022, MKT-034 | the PESO mix: which of paid, owned, earned, shared this goal leans on, and why |
| 4 | One-page brief with the measure written in | BRF-016 (Get/To/By), BRF-014, DIG-074 | Get/To/By sentence and the KPI per idea |
| 5 | One central idea, then the "long idea" across channels | IDE-003, IDE-005, ADV-047, ADV-069, STO-031 | the idea, and its role per channel |
| 6 | Give it talk value for earned media; build the brand link into the story; seed it with paid | ADV-064, STO-001, INS-072, STO-036, IDE-020, ADV-067 | for each PR idea: the story a journalist would write, in one headline |
| 7 | Translate into activation formats | EXP-001, EXP-003, EXP-011, EXP-016, ADV-065, ADV-071, SOC-026, SOC-033, SOC-010, IDE-021 | 3-5 ideas, each with its format (event, stunt, sampling, sponsorship, creators, livestream, contest, cultural moment) |
| 8 | Score with criteria fixed before: serves the strategy, stands out, linked to the brand; plus cost and a strategic-risk heading | IDE-023, IDE-022, BRF-026, CPY-024, SOC-026 | a score per idea, with the criteria shown before the scores |
| 9 | The risk side | STO-033, SOC-022, ADV-075, STO-037, BRD-041 | what could go wrong, said once per idea |
| 10 | Measure and learn | DIG-074, SOC-039, ADV-081, INS-081 | the measure per idea, including coverage (`pr-coverage.md`) |

Cases the base holds for "activation built for earned media": Whopper Detour (**ADV-072**), Share a Coke (**ADV-073**),
the Badoit subway dinner the press amplified (**EXP-031**).

Gaps in the base: no media-relations how-to, no press-release note, no guerrilla note, no "media-neutral idea" note
(`../three-roles/sources-adc-kb.md`, "Gaps"). So the PR ideas lean on ADV-064 and the shareworthiness notes; the
how-to of writing to journalists would need a new source.

## 2. How the strategy stage could propose them

What exists to reuse:
- the ADC routes per step are already wired, including `event_activation` (`engine/lib/knowledge.js:261`), unused by
  any stage;
- the campaign room already runs **diverge → critic → converge into 3 routes**, with every no in the taste log
  (`engine/lib/campaigns.js:1-13`, `engine/lib/prompts/campaign.js:207-248`);
- a stage can carry Vetto's own recommendations with reasons (`engine/lib/stages.js:424-430`, `recommend`).

**Proposal (smallest change that fits VETTO.md):** add a `strategies` part to the test file's Goals stage, or a ninth
stage "Strategies" between Goals and Channels (decision 3 in `PLAN.md`). Its shape:

```
{ peso: { paid, owned, earned, shared, why },
  ideas: [ { kind: "content"|"ads"|"activation"|"pr"|"partnership"|"creators",
             title, headline_if_pr, format, serves: "primary"|<goal>, why, notes: ["ADV-064", …],
             score: { strategy, distinct, brand_link, cost, risk }, measure,
             decision: "picked"|"vetoed"|"open", reason } ],
  criteria_fixed_at }
```

Rules the stage would carry (as its `rules`, the same way every stage does):
1. Vetto proposes 3-5 ideas across at least two kinds, only for a goal that can use them; a brand whose goal is
   in-app downloads with no PR angle gets none, and says so (VETTO.md §5: "recommend only what moves the goals").
2. Each idea names the goal it serves and the notes it rests on; one that serves none is dropped (the Goals rule).
3. The criteria and their weights are shown before the scores (**IDE-023**: fix the criteria first, keep a
   strategic-risk heading so bold ideas survive).
4. A PR idea carries the headline a journalist would write and the 1-4 key messages that the coverage tracker will
   score later (`pr-coverage.md` §1).
5. Nothing is sent, booked or paid: an activation's cost is an estimate, and money goes through the gate (VETTO.md §12).
6. An idea that is a product for the client (a site, an app, a shop) is out of scope (VETTO.md §4).

## 3. How the person picks or vetoes

The same way as everywhere else, so nothing new to learn:
- each idea is a card with **Pick** and **Veto**; a veto asks "tell me why, so I know next time" (VETTO.md §3.11);
- the words go to the decision log with `vetto_decide` (only the person's own words) and every no to the taste log,
  as in the campaign room (`engine/lib/campaigns.js:10-11`);
- the person may write their own idea; it is saved with `origin: "team"` and scored the same way, never ranked below
  Vetto's by default (VETTO.md §3.9);
- a picked PR idea creates an **outreach list** and its **key messages** in Stage, which the coverage tracker reads
  (`pr-coverage.md` §4); a picked activation becomes a batch with a code, like any content (VETTO.md §7, "a piece can
  start from anything");
- vetoes are read back at the next proposal (`vetto_decisions`), so a vetoed kind of idea is not proposed again
  without a new reason.

## 4. What it costs

One proposal is one Claude call of the size of today's stage recommendation (`recommend` in
`engine/lib/stages.js:424`, counted in the brand's spend). The ADC notes are read from the base for free
(`knowledge.forStep`). No new provider.
