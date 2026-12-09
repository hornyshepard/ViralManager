# Tracking PR coverage of a campaign's message (9 Dec 2026)

VETTO.md §5: "let us write to the top 15 journalists in this field, then track through Vetto how much newspapers and
pages repeat the campaign's brand message". Today the `outreach` way promises this and measures only clicks on a
tracked link (`engine/lib/intake.js:141`). Sources: `pr-coverage-sources.md`, cited as **[P n]**; ADC notes by id.

## 1. What to track

The frame most PR measurement follows is AMEC's: goals first, then outputs → out-takes → outcomes → impact; and
"AVEs are not the value of communication" **[P1][P3]**. Mapped to Vetto words:

| Measure | Meaning | AMEC level | In Vetto | Source |
|---|---|---|---|---|
| **Mentions** | items naming the brand or the campaign in a window, deduplicated | output | a count per day | [P15] |
| **Earned placements** | mentions that came from the outreach (a journalist written to) | output | a mention linked to a person on the outreach list | [P4] |
| **Message pull-through** | how much of the campaign's key messages the item carries | out-take | a score 0-3 per message per item; rate = items scoring 2-3 ÷ relevant items | [P4][P5][P6] |
| **Share of voice** | our mentions ÷ mentions of us plus 2-4 competitors | output | same query for the competitors already in Research | [P9][P11] |
| **Tone** | positive / neutral / negative | out-take | GDELT tone, else the judge's label | [P15] |
| **Outlet tier** | T1 = the outlets the outreach aimed at | output | a tier on each outlet, set by the person | [P9][P11] |
| **Links and visits** | backlinks and visits that came from coverage | outcome | tracked links in the pitch; Search Console links, typed | [P37] |
| **AVE** | coverage priced as ads | — | **never** (AMEC rejects it) | [P1][P2] |

The ADC base agrees on the why and has no how: PR is credible because the space is not bought, and loses control of
the message (**ADV-064**); paid, owned and earned feed each other (**ADV-062**, **DIG-022**); spread needs a mass seed
first (**ADV-067**). There is no PR-measurement note in the base (`../three-roles/sources-adc-kb.md`, "Gaps").

**Pull-through rules from practice, kept as Vetto rules:**
- the messages are written before the outreach: 1 main and 2-4 supporting, each a concrete claim ("opens 7 Mar in
  Lisbon", not "innovative") **[P4][P6]**;
- each verdict is *verbatim*, *paraphrase* or *lost*, with the quote and the link **[P6]**;
- a person checks every "lost" before it counts (VETTO.md §3.1);
- keep one strong, one partial and one miss as examples **[P4]**.

## 2. Sources, and what each costs

Only sources whose terms allow use in a commercial product carry Vetto's backbone. Prices from the vendors' pages,
9 Dec 2026.

| Source | Covers | Cost | Use in Vetto? | Source |
|---|---|---|---|---|
| **GDELT DOC 2.0** | online news, 65 languages, tone, volume; 3 months back; 250 items a call | free, no key; commercial use allowed with credit | **Yes, the backbone** | [P15][P16] |
| **Google News RSS search** | Google News results by query, `when:7d`, `site:` | free, no key; undocumented by Google | **Yes, second source**; may break without notice | [P13][P14] |
| Google Alerts, Talkwalker Alerts | web, news, blogs; Talkwalker also X and forums; by RSS | free; terms not checked | **Yes**, the person pastes the RSS link | [P12][P22] |
| Hacker News (Algolia) | HN stories and comments | free, 10,000 calls/hour | **Yes**, for tech brands | [P30] |
| YouTube Data API | video titles and descriptions | free 10,000 units/day, 100 searches/day | **Later** | [P31] |
| Podcast Index | podcast feeds by term | free key | **Later** | [P33] |
| The 15 journalists' articles | what the outreach produced | free, pasted by hand | **Yes, always** | VETTO.md §5 |
| NewsAPI, GNews, Mediastack free | news APIs | free tiers forbid commercial use | **No** | [P17][P19][P20] |
| Mediastack Standard | news API, commercial | $24.99/month | only with an estimate and a yes | [P20] |
| Reddit API | posts, comments | non-commercial only without a contract | **No** | [P29] |
| X API | posts | $0.005 per post read | **No** (paid; ask first if ever) | [P34] |
| Brand24 / CoverageBook / Meltwater / Cision / Muck Rack | full suites | $99-249+/month, or quote only | **No** | [P24][P25][P26][P27][P28] |
| Bing News Search | — | retired 11 Aug 2025 | — | [P21] |

**Not covered at this price:** Instagram and TikTok mentions, paywalled print, broadcast (`pr-coverage-sources.md`, section 4). They are added by
hand (a link pasted with its outlet), and the page says plainly what was not searched (VETTO.md §3.5).

## 3. Scoring pull-through cheaply

1. **Collect** every 24 h for the campaign's window: GDELT `artlist`, Google News RSS, the alert feeds the person gave,
   plus pasted links. Deduplicate by canonical URL **[P15][P13]**.
2. **Fetch the text**, keep URL, title, outlet, date, author; keep short quotes, never republish the whole text **[P18]**.
3. **Gate**: keep only items that name the brand (string match, then a yes/no from the model).
4. **Score** each message × item: embeddings pick the 3 closest sentences (`bge-small-en-v1.5`, $0.02 per million
   tokens), a small model returns `{message, score 0-3, verbatim|paraphrase|lost, quote, prominence, tone}`
   (Llama 3.1 8B, $0.282 per million input tokens; 10,000 free units a day) **[P36]**. Both run on Cloudflare Workers
   AI, which Vetto already pays through (AGENTS.md, "Image and video generation").

**Cost estimate** (mine, from [P36]): a campaign with 100 relevant items × 4 messages × ~1,500 tokens judged ≈
600k input tokens ≈ **0.17 USD**, before the daily free units; the embeddings are under 0.01 USD. It still goes
through the money gate: the estimate on the button, a yes, the cost recorded (VETTO.md §12).

How vendors do it, for comparison: Muck Rack matches phrases and keywords per message, not meaning **[P7][P8]**;
Truescope sorts verbatim / paraphrase / lost but does not disclose how **[P6]**.

## 4. Where it sits in Vetto

**Recommendation: coverage is a measurement source, read by Signal and the scoreboard, started from a strategy in
Stage.** Not a new space and not a new stage of the test file.

- **Stage** (VETTO.md §10: "ads, boosts, campaigns, activations, PR") holds the **outreach list**: the people written
  to, the outlet, the tier, the date, the pitch's tracked link. This turns the `outreach` way from a promise into a
  record. Nothing is sent by Vetto (VETTO.md §3.2): the person sends, Vetto keeps the list.
- **Signal → 8 Measure** holds the **coverage list**: each item with its source, its scores and the person's check.
  It runs with the measuring week (`engine/lib/measure.js`): one more row, "Coverage read", red when the campaign is
  live and nothing was collected for 7 days.
- **The goal and the scoreboard** read it as **two new goal metrics** next to the ones in
  `engine/lib/goal-metrics.js`: `mentions` (earned items in the window) and `pull_through` (the rate, %). A brand
  whose goal is reach or awareness can pick them as its main number, and the goal view explains each one with its
  items (`engine/lib/goal-view.js`), so `vetto_scoreboard` says it without new tools.
- **The MCP** gets the same in parity (VETTO.md §11): `vetto_coverage` (read; add a pasted link) and
  `vetto_outreach` (the list).

Why not only the scoreboard: the scoreboard shows one number, but a pull-through rate is not believable without its
items and quotes; the person must be able to veto a verdict.
