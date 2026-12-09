# What Vetto does today (main `94f803a1`, 9 Dec 2026)

The inventory the role map (`README.md`) is checked against. Every line points to the code or skill that does it. Read
from the repository on 9 Dec 2026; nothing was run against staging or production.

## The test file: 8 stages (`engine/lib/stages.js`)

| # | Stage | What it saves | Source |
|---|---|---|---|
| 1 | Research | scope, findings with a source each, competitors, partners, competitors' ad messages word for word | `engine/lib/stages.js:70-96` |
| 2 | Profile | segments (who, pain, trigger, where), chosen segment, positioning, main message, ideas, based_on | `engine/lib/stages.js:97-122` |
| 3 | Goals | one main goal (metric, baseline, target, by), secondary goals, recommendations that serve a goal | `engine/lib/stages.js:123-152` |
| 4 | Channels | organic and paid channels, each with its account, connected, measured_by | `engine/lib/stages.js:153-175` |
| 5 | Point of sale | places (landing, affiliate, in-app, shop, waitlist, lead form), each checked end to end with a tracked link | `engine/lib/stages.js:176-198` |
| 6 | Visual language | found / picked / none; colours, fonts, logo, voice read from the brand's own material | `engine/lib/stages.js:199-229` |
| 7 | System | funnel rows TOFU→retention, tools (email, SMS, CRM, analytics), proposals, who does what how often | `engine/lib/stages.js:230-253` |
| 8 | Content | batches: funnel stage, channel, dates, organic or paid, budget, arm code, units | `engine/lib/stages.js:254-300` |

Each stage cites ADC notes through `kb` keys (`engine/lib/knowledge.js:250-265`). The key `event_activation` exists
(`engine/lib/knowledge.js:261`, routes `experiential-marketing` 1 and 5) but **no stage uses it**; nor is there a PR key.

## Intake and the ways of working (`engine/lib/intake.js`)

- The intake proposes a goal metric, two caps and 1-3 ways (`engine/lib/intake.js:100-170`).
- The four ways: `format_test`, `local`, `campaign_90`, and **`outreach`**: "Outreach to 15 people who matter.
  Journalists, partners or buyers, written to one by one, with a link we can count" (`engine/lib/intake.js:141`). It is
  proposed for a launch or a business buyer (`engine/lib/intake.js:149`). It is the only PR-shaped thing in Vetto
  today, and it is measured only by clicks on a tracked link.

## Measure and the scoreboard

- Goal metrics Vetto reads: downloads, sign-ups, store visits, vouchers (typed per day), new followers, taps on tracked
  links, TikTok views, or a custom number typed by the team (`engine/lib/goal-metrics.js:12-21`). No metric for
  mentions, coverage, reach of earned media or share of voice.
- The week's measuring rows, worst first: what came back (post links, post numbers, account numbers, downloads, link
  clicks) (`engine/lib/measure.js:1-40`).
- The goal's transparency view (page, `GET /api/v1/goals/:id`, MCP `vetto_scoreboard {goal}`): goal, latest number,
  pieces with state/cost/post/numbers, money vs caps, decisions with words, next step (`engine/lib/goal-view.js:1-15`).
- Post checkpoints at 24 h, 48 h and 7 days (views, likes, comments, shares, saves) (`engine/lib/post-checkpoints.js`,
  MCP `vetto_checkpoint`).
- Experiments: arms with their own tracked link, ROAS on ad arms, the A/B rule written before ads start
  (`engine/lib/experiments.js:1-12`).
- Tracked links `/go/<code>`, clicks counted by Vetto, App Store campaign tokens (`engine/lib/links.js:1-8`).

## Research and listening

- Brand scan (REM): paid ads, organic social, SEO and AI search, apps, founders, community, lifecycle/CRM signals,
  homepage history (`engine/lib/brand-scan.js:1-6`, `:390`).
- Lens: trends radar on TikTok through treg (`engine/lib/trends.js:1`), saves, patterns, tensions, competitor accounts,
  winning ads (MCP `lens_*`).
- Skills: `research-market-brand`, `research-culture-audience`, `audience-profile`, `reverse-brand-identity`
  (`.agents/skills/`).

## Making and posting

- Ideas: `ad-ladder` (26 ideas, ladder rungs, TOFU/MOFU/BOFU). Production: `vetto-studio`, `brand-design` (Figma),
  `video-study`, `character-swap`, `ad-creative`. Choice discipline: `antialgorithm` (`.agents/skills/`).
- Pieces with exact states, batches with codes, the decision log with the person's words (`engine/lib/pieces.js`,
  `engine/lib/decisions.js`).
- Posting to the brand's own Instagram and TikTok through the social MCP, always after a plan and a yes (MCP `social`).
- The campaign room: 8 steps after ADC MAP-001 (proof, objective, insight, strategy, brief, campaign idea with
  diverge/critic/converge into 3 routes, channels, measurement); every no goes to the taste log
  (`engine/lib/campaigns.js:1-13`). It starts only from a posted piece marked "it worked".
- Stage space: campaigns, standing yes, ad suggestions and launches, drops (`engine/lib/spaces.js:26`, `:46`).

## Not in Vetto (searched on 9 Dec 2026)

- No inbox for comments or DMs: no table or route to read and answer comments on the brand's own posts
  (`grep` for reply/comment tables in `engine/lib`: none). Comments arrive only as a count at a checkpoint.
- No CRM, enrichment or outbound sequence (`grep -i "hubspot|apollo|clay|crm"` in `engine/lib`: only the `tools.crm`
  field of the System stage and the scan's "Email and CRM" label).
- No brand health tracking (awareness, consideration, preference over time) and no survey.
- No PR coverage: no mentions source, no earned-media list, no message pull-through.
- No activation or PR ideas in the test file's stages; the campaign room's channels are content, ads, statics and
  drops (`engine/lib/campaigns.js:11-13`).
