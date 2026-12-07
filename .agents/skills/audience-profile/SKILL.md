---
name: audience-profile
description: Turn a Vetto test's approved research (both directions - market and brand, culture and audience) into the audience profile at step 3 Strategy - 3-5 segments as people in a situation (who, pain, trigger, where) taken from the culture-and-audience research, the one segment the test aims at (picked by the team), the value proposition, one positioning sentence against the real alternative, the main message in the audience's own words, 3-5 ad angles each with a testable hypothesis on the test's outcome, and the assumptions that would sink it with the cheapest check for each. The method for the profile stage of the vetto-tests loop; it saves in that stage's shape. Use whenever Dumitru or Alina ask for the audience, segments, positioning, the message or ad angles of a brand, e.g. "profilul audienței", "cui vindem", "segmentele", "poziționarea", "mesajul principal", "ce unghiuri de reclamă", "pe cine țintim", "propunerea de valoare", or when the profile stage of a test is next.
---

# Audience profile

> **Vetto note.** Written 26 Nov 2026 for the three tests; made brand-generic 7 Dec 2026 (phase 3): the outcome is
> the brand's own main goal (`vetto_scoreboard`, `vetto_test_file`), whatever it counts. Built from
> [phuryn/pm-skills](https://github.com/phuryn/pm-skills) (MIT, © 2026 Pawel Huryn): market-segments,
> beachhead-segment (Moore's four tests), value-proposition (the 6-part template by Paweł Huryn and Aatir Abdul Rauf),
> positioning-ideas, brainstorm-experiments-new (Savoia's XYZ hypothesis), strategy-red-team and
> prioritize-assumptions, rewritten for small brands of any kind: consumer brands, local venues (a café, a barber,
> a restaurant) and B2B (a studio, a SaaS, a supplier). For B2B a segment is a buyer in a company in a situation (role,
> company size, the trigger that starts a search), and the outcome is usually a lead or a booked call; for a local
> venue it is a visit, an order or a review. The heavy B2B sales parts (deal size, 60% market share, 90-day sales
> plans) stay out.
> House rules beat this skill: the team decides and can always veto; the owner's own words in the onboarding ("Why
> you") outrank any proposal; Vetto never invents a brand identity; messages borrow a competitor's mechanism, never
> its words; talk to the team in plain Romanian, save in English. The plan is on the private artifact "Piață și
> concurenți" (https://claude.ai/artifact/2mZMrzZr1VyENTW7CJBTN3).

The job: decide **who the test talks to and what it says to them**, from evidence, so the ads start from a reason
and not from a guess. A profile is a set of hypotheses the ads will test, not a portrait.

## 0. Where it runs, and what it reads

Inside the `vetto-tests` loop, as the `profile` stage: `vetto_method profile` (its rules and shape are the contract),
then this, then `vetto_save_stage profile`, then the team's word with `vetto_decide`.

Read first, and use nothing else as fact:
- the **approved research** (`vetto_stage research`, the approved version). Since 3 Dec 2026 research has two
  directions, saved as two parts of that one stage body:
  - **market and brand** (`research-market-brand`): the brand's playbook, competitors, prices, `ad_messages`,
    `voice`, `demand`, `openings`, `unknowns`, and `market_brand` (who the brand's ads aim at, its store reviews);
    the same block is on the Mac at `research/<brand>/market-brand/market-brand.json`;
  - **culture and audience** (`research-culture-audience`): `findings.niche` and `culture_audience` (segments with
    `who`, `pain`, `trigger`, `where`, `alternative`, `rests_on`, `aimed_at_today`; avatar cards; the cultural code;
    AI avatars; humour lessons; `aimed_vs_showed_up`; its page); on the Mac at
    `research/<brand>/culture-audience.json`, with the long cards in the run folder it names.
  If research is not approved, say so and ask whether to go on anyway (Vetto keeps the warning). If one direction is
  missing, say which and what the profile will lack (no culture part: no evidence-based segments, so propose running
  direction 2 first; no market part: no competitors, openings or ad mechanisms);
- the **onboarding answers** (`vetto_brands`): what they sell, "Why you", who they think buys;
- what the team **said no to** before (in the method) and the ADC notes it lists.

General knowledge about "people who like tarot" is not evidence. Every line of the profile points to what it rests
on (`based_on`): a research finding, a quote, a segment or avatar of the culture part, an onboarding answer.

## 1. Segments: take them from the culture part (3-5)

Segments are found in research, not here. Start from `culture_audience.segments` and their avatars: copy each
segment into the stage's shape and keep its `rests_on` pointing to the culture part (`research: culture_audience.
segments[0]`, the avatar ids). Each one is a person in a moment, not an age range:

- `name`, `who`, `pain` (their words, a quote), `trigger`, `where` (for the tests, mainly TikTok and Instagram,
  organic and paid): from the culture part;
- `alternative`: what they do today instead of us, checked against the market part's competitors and substitutes;
- `rests_on`: the research items behind it.

Use the market part to sharpen them, never to invent new ones: `voice` quotes for the pain, `openings` for what nobody
answers, `aimed_vs_showed_up` for the gap between who the ads want and who comes. If a field is empty in the culture
part, fill it only from a research item you can cite, else write "unknown" and say which check would fill it. If the
culture part has fewer than two segments, or none, write what the market part supports, mark the profile as resting
on thin audience evidence, and propose running `research-culture-audience` first.

## 2. Pick one segment for the test (the person decides)

A small test with ads on one number needs one sharp segment, not three blurred ones. Score each segment 1-3 on four
tests, each score with its reason and evidence:

1. **Burning**: how strong and frequent the pain or desire is (consensus in the voice, how often it comes back).
2. **Pays**: do they pay for this today, and does our price fit what they pay (research prices)?
3. **Reachable cheaply**: are they on the channels the test runs, in numbers, and do competitors' long-running ads
   reach them there?
4. **Spreads**: do they share, gift, tag friends or recommend (the voice, comments, the product's nature)?

Show the table and the one you would start with, and why. **The person picks.** "Start absurdly specific" is the rule:
a narrow segment the ads can find beats a wide one they cannot.

## 3. Value proposition, for the chosen segment

Six parts, each one line, each resting on research:

1. **Who**: the segment.
2. **Why**: the job they are trying to get done (the progress they want, not the product).
3. **Before**: what they use today and what is wrong with it (competitor complaints).
4. **How**: what we offer that answers it (only what the brand really has: onboarding answers, the site, the scan).
5. **After**: how their moment is different with it.
6. **Alternatives**: what else they could do, and why us instead.

Then one value statement of one or two sentences. If "How" has nothing the research shows competitors lack, say so
plainly: the profile then rests on price, tone or reach, and the red team (step 7) must test that.

## 4. Positioning: three options, one sentence each

Each option follows the stage's rule: **for whom, what it is, the one reason to believe, against what**:

> For [segment] who [trigger or pain], [brand] is the [category in their words] that [one reason to believe],
> unlike [the real alternative].

- Build each option on a different opening from research, so the three are truly different.
- Use the `antialgorithm` skill to push past the first, average option.
- The owner's "Why you" answer wins: if they named a reason, at least one option uses it as it is.
- For each: why it could work (the evidence) and what would make it fail.

The person picks one, or vetoes all three with a reason (the next version answers it).

## 5. The message

- **Main message**: one line, in the segment's words (from the voice), that says the chosen positioning to a person
  scrolling. No competitor's words.
- **Supporting lines**: two or three, each answering a top objection from the research.
- **Their words**: the words and phrases to use (quoted from the voice).
- **Avoid**: what they mock or find cringe, the competitors' own phrases, claims the brand cannot prove.
- **Consumer line**: how the brand addresses its audience, one line (it feeds the brand kit later).

## 6. Ideas: 3-5 ad angles, each a test

Every idea is an angle the content stage can make and the experiment can count:

- `angle`: the idea in one line;
- `insight`: the voice finding it comes from, with one quote;
- `mechanism`: the competitor ad whose **mechanism** it borrows (format, structure, hook type), with its link; never
  its words;
- `hook`: our own first line, as a draft;
- `hypothesis`: the XYZ form on the test's own outcome: "At least X% of Y will Z", where Y is the chosen segment
  reached by the ad and Z is the outcome of the brand's main goal (read it with `vetto_test_file`: a Buy with an
  email for a shop, a click to the partner for affiliate, a sign-up for an app, a booked call for B2B, an order or a
  visit for a local venue). Pick X from what the research supports and say it is a guess to test;
- `arm`: which A/B arm it could be (A, B), so the content stage can link it to `vetto_add_arm`.

Two angles that differ in one thing make a clean A/B (the `ab-testing` skill sizes it: 1,000 impressions per arm,
1.5 times the clicks per dollar).

## 7. Red team: what would sink this profile

List the 3-5 load-bearing assumptions (if wrong, the test fails) and, for each:

- **Claim**: what we take as true;
- **Strongest case for it**: say it fairly first;
- **Fails if**: the concrete condition;
- **Evidence to get this week**: the cheapest check;
- **Kill point**: the number at which we change course (for the tests, usually a clicks-per-dollar or outcome rate
  after 1,000 impressions);
- **Cheapest test**: the smallest experiment.

Rank them by impact × how likely wrong × how cheap to check. Say plainly what holds up. Do not invent doubt.

## 8. Price (when the test sells something)

Put our price on the competitors' price map from research (same unit, same currency, dated). For Nine of Cups, say
where Start Plus sits against the paid tiers people already accept. A price survey (Van Westendorp's four questions:
too cheap, cheap, expensive, too expensive) is only worth it with real answers; without them, propose a price A/B as
an arm instead. Never claim willingness to pay without behaviour behind it.

## 9. Save it in the stage's shape

`vetto_save_stage profile` with:

- `summary`: two or three plain lines (who, the one sentence, the main message).
- `body` (the stage's shape first; the extra keys are kept by Vetto and read by the next stages and, later, the brand
  kit):

```json
{
  "product": "…", "service": "…", "brand": "…",
  "segments": [{ "name": "…", "who": "…", "pain": "…", "trigger": "…", "where": "…", "alternative": "…",
    "scores": { "burning": 3, "pays": 2, "reachable": 3, "spreads": 2 }, "rests_on": ["research: voice[0]"] }],
  "chosen_segment": "…",
  "value_proposition": { "who": "…", "why": "…", "before": "…", "how": "…", "after": "…", "alternatives": "…", "statement": "…" },
  "positioning": "the option the person picked",
  "positioning_options": [{ "text": "…", "opening": "…", "could_fail_if": "…" }],
  "message": "…",
  "supporting": ["…"],
  "words_use": ["…"], "words_avoid": ["…"],
  "consumer_line": "…",
  "not_for": ["…"],
  "ideas": [{ "angle": "…", "insight": "…", "mechanism": "https://…", "hook": "…", "hypothesis": "At least 2% of … will …", "arm": "A" }],
  "assumptions": [{ "claim": "…", "fails_if": "…", "evidence": "…", "kill_point": "…", "cheapest_test": "…" }],
  "price": { "ours": "…", "map": "…", "test": "…" },
  "kit_proposal": { "audience": { "primary": "…", "segments": ["…"], "not_for": ["…"] },
    "words": { "competitor": "…", "competitors": "…", "consumer_line": "…" } },
  "based_on": ["research v3: openings[0]", "onboarding: why"]
}
```

- `kit_proposal` is a proposal only: today nothing writes it into the brand kit. When that is built (step 5 of the
  plan), Vetto will show each field and write only what the person ticks.
- `sources`: the research items and links used. `notes`: the ADC ids from the method. `cost_usd`: usually 0.
- Then show the person the chosen segment, the positioning, the message and the angles, and what Vetto says is
  `missing`. Ask "e bine așa?" and record their word with `vetto_decide`.

## Never

- Write a segment, a pain or a quote that the research does not hold, or find new segments here instead of in
  `research-culture-audience`.
- Pick the segment or the positioning for the team: propose, show why, let them choose.
- Put a competitor's words in our message, hook or ideas.
- Promise what the brand cannot prove (claims only from the brand's own site, the onboarding or the offer facts).
- Override the owner's "Why you" with a proposal they did not accept.
