# The three roles Vetto stands in for, mapped to Vetto (9 Dec 2026)

VETTO.md §1 says Vetto "follows the real workflows and KPIs of the three roles, step by step, as a human in that role
would". This folder checks that claim: what a social media manager (SMM), a GTM engineer (GTME) and a brand manager
(BM) really produce, what they are judged on, their weekly rhythm and their tools, and, for each, what Vetto does today
and what is missing.

**Files**
- `sources-web.md`: 14 job posts and 17 practitioner and pricing pages, read 9 Dec 2026, numbered. Cited here as
  **[W n]**.
- `sources-adc-kb.md`: the ADC knowledge base (English edition), notes per role, PR, activation and measurement. Cited
  here by note id (**SOC-003**, **BRD-057**…).
- `vetto-today.md`: what main `94f803a1` does, with file and line. Cited here as **[V]** plus the file.

**How to read the tables.** *Vetto today*: **Yes** = a stage, page or MCP tool does it; **Part** = some of it, or by
hand only; **No** = nothing in the code or skills. Every "No" was searched for in `engine/lib` and `.agents/skills`.

---

## 1. Social media manager

The posts judge the SMM on engagement, followers, reach and sentiment; the vendor guides push revenue and CAC instead
(**[W1][W2][W3]** vs **[W4][W5]**). The ADC base says the same work starts from people and objectives, never from the
platform (**SOC-001**, **SOC-003**).

### Outputs

| Output | Source | Vetto today | Gap |
|---|---|---|---|
| Content calendar across channels, tied to launches | [W1][W4], STO-023 | **Yes**: Content stage batches with dates and channels; Board batches with codes ([V] `stages.js:254`) | Calendar view across weeks is the Board, not a calendar |
| Monthly/quarterly content themes (pillars) | [W1], STO-027 | **Part**: ad-ladder ideas and formats (VETTO.md §7a); no "pillar" object | Pillars are not a saved thing |
| Short video, captions, scripts | [W1][W3] | **Yes**: vetto-studio, video engine, piece states | — |
| Repurposed assets (blog → social) | [W1] | **No** | Not asked for yet |
| Content experiments with written findings | [W1], DIG-076 | **Yes**: Experiments (arms, A/B rule before start), ab-testing skill ([V] `experiments.js`) | — |
| New brand: positioning, voice, pillars, channel plan | [W2] | **Yes**: Profile, Visual language (voice), Channels stages | — |
| Monthly report + social audit | [W5][W6] | **Part**: goal view, measuring week, checkpoints ([V] `goal-view.js`, `measure.js`) | No monthly report a manager can be sent |
| Listening queries, crisis plan | [W4], SOC-022, INS-087 | **Part**: Lens trends and saves; no brand-mention listening, no crisis plan | Mentions of the brand itself are not watched |
| Influencer and paid-social programmes | [W4], SOC-025, SOC-033 | **Part**: ads arms, boosts; no creator list | Creators/influencers have no place |

### KPIs

| KPI | Definition | Source | Vetto today |
|---|---|---|---|
| Engagement rate | (likes+comments+saves+shares) ÷ followers | [W5], SOC-042 | **Part**: checkpoint numbers are kept, the rate is not computed ([V] `post-checkpoints.js`) |
| Audience growth rate | net new followers ÷ followers | [W5] | **Yes**: goal metric `followers` ([V] `goal-metrics.js`) |
| Reach, impressions, views, watch time | — | [W2][W5] | **Part**: views per checkpoint; TikTok views as a goal metric |
| Share of voice | brand mentions ÷ category mentions | [W5], PR §1 | **No** |
| Response time, response rate, sentiment | first-reply time; replies ÷ queries | [W1][W5] | **No** (no comments inbox) |
| Content hit rate | share of posts above the average ER | [W5] | **No**, but every input is already in checkpoints |
| CTR, conversions, CPA, ROAS | — | [W4][W5] | **Yes**: tracked links, experiments, ROAS on ad arms |
| Advocacy / recommendation | — | SOC-039, ADV-013 | **No** |

### Rhythm

| When | What | Source | Vetto today |
|---|---|---|---|
| Daily | answer comments, mentions, DMs (within 24 h); listen; schedule tomorrow | [W4][W6] | **No** inbox; posting is by plan and yes (social MCP) |
| Weekly | plan and schedule next week; check goals; refresh ads | [W3][W6] | **Yes**: measuring week rows, the one "next" ([V] `measure.js`, `next.js`) |
| Monthly | report, audit, next month's goals and experiments | [W5][W6] | **Part**: no monthly report |
| Quarterly | themes; reassess the KPIs | [W1][W5] | **No** |

**Tools:** Sprout Social $79-399/seat/month **[W7]**, Hootsuite $69-399 **[W8]**, Later, Buffer, CapCut **[W1][W3][W6]**.
Vetto replaces the scheduler only in part: it posts to Instagram and TikTok after a yes, and does not hold a queue.

---

## 2. GTM engineer

A new role (Clay counts ~100 openings a month; Cleverly says 3,000+, counted differently) **[W15][W19]**. The
deliverable is "a running automated system": clean data, scores, then outreach, routing and alerts **[W15][W19]**.
Every practitioner source sells to this role, so its KPIs are read with care **[W15]-[W19]**. In the ADC base, the
closest notes are demand generation and lead scoring (**DIG-039**) and the B2B buying group (**CLI-001**).

### Outputs

| Output | Source | Vetto today | Gap |
|---|---|---|---|
| ICP, account and persona tables; enrichment waterfalls | [W13][W14] | **Part**: Profile segments; no accounts or contacts | No list of people or companies |
| Signals (intent, triggers) with fit/timing scores | [W14][W15] | **Part**: Lens trends are cultural signals, not buyer signals | No buyer signals |
| Outbound sequences, reply drafting | [W12][W13] | **Part**: the `outreach` way names it ([V] `intake.js:141`); nothing sends or tracks replies | Outreach is a promise without a tool |
| Routing, speed-to-lead, handoffs | [W12][W14] | **No** | Out of scope today (VETTO.md §4: no products for clients) |
| CRM hygiene, warehouse sync | [W12] | **No**; the System stage only names the CRM ([V] `stages.js:230`) | — |
| Attribution and funnel dashboards | [W11][W12], DIG-075 | **Yes**: tracked links per code, funnel rows, experiments, goal view | — |
| Experiments: spec → prototype → scale | [W15][W16], DIG-076 | **Yes**: experiments with arms and the rule written first | — |

### KPIs

| KPI | Source | Vetto today |
|---|---|---|
| Revenue / pipeline sourced (68% / 59% of posts) | [W17] | **Part**: experiment revenue typed or counted; no pipeline |
| MQL/SQL, conversion rate | [W17], DIG-039 | **Part**: a custom goal "leads a month" ([V] `intake.js:105`) |
| Meetings booked (Clay's own measure, 2% of posts) | [W15][W17] | **Part**: a custom number typed by hand |
| Reply rate, bounce rate, domain health | [W12][W18] | **No** |
| Hours saved, tools cut | [W12][W15] | **Part**: the trace shows time and money per step (VETTO.md §13) |
| CAC, cost per converted lead | [W11], DIG-039 | **Part**: spend per arm; no CAC line |

### Rhythm

| When | What | Source | Vetto today |
|---|---|---|---|
| Daily | enrichment QA, scoring review, sequence monitoring, approve AI drafts | [W18] | **No** (no lists, no sequences) |
| Weekly | Mon triage by revenue impact; Tue-Wed build; Thu QA; Fri measure and report | [W18] | **Yes** in spirit: the one "next" picks by the goal's number ([V] `next.js`) |
| Monthly / quarterly | tune scoring; refresh the TAM list; prune signals | [W18] | **No** |

**Tools:** Clay $0-446/month on its plan cards ($185/$495 in its own FAQ: the page disagrees with itself) **[W20]**,
Apollo $49-119/user, n8n, Zapier **[W19]**, HubSpot/Salesforce **[W11][W12]**. Claude or Claude Code is named in 38%
of recent posts **[W17]**: the GTME already works in Claude, which is where the Vetto MCP lives (VETTO.md §2).

---

## 3. Brand manager

Two styles: CPG owns a P&L, distribution and retail, judged on offtake, velocity, share and penetration **[W21][W22][W26]**;
tech/SaaS owns identity, governance and a brand-health scorecard, with no P&L in the posts **[W23][W25]**. Vetto's users
(an internal team, a small owner: VETTO.md §2) are closer to the tech style.

### Outputs

| Output | Source | Vetto today | Gap |
|---|---|---|---|
| Diagnosis first: secondary data, qual, a category survey | [W28], BRD-004, BRD-058 | **Yes** for the desk part: Research and the two research skills; **No** survey | No survey of people |
| Segmentation, targeting, positioning | [W28], BRD-006, BRD-014 | **Yes**: Profile stage, audience-profile skill | — |
| Brand plan for the year, campaign briefs | [W21][W24][W27], BRD-047 | **Part**: goals, ways, the campaign room's brief gate ([V] `campaigns.js`) | No yearly plan object |
| Visual and verbal identity, its rollout and audits | [W25], BRD-048 | **Yes**: Visual language stage, reverse-brand-identity, brand-design | Compliance audit of others' pieces: **No** |
| Brand-health scorecard, tracking study | [W25][W29], ADV-082, BRD-057 | **No** | The biggest gap for this role |
| Innovation/launch plans, post-launch review | [W22][W26], ADV-081 | **Part**: experiments and the learn step | — |
| Integrated plans: creative, social, events, partnerships, PR | [W24], ADV-069 | **Part**: campaign room covers content and ads; **No** events, partnerships or PR | See `../strategy-next/` |

### KPIs

| KPI | Source | Vetto today |
|---|---|---|
| Aided/unaided awareness, consideration, preference, NPS | [W26][W29], BRD-057, ADV-013 | **No** |
| Salience proxy: brand search volume weekly | [W30] | **No** (search volume is in the research skills once, not tracked) |
| Share of voice, buzz, word of mouth | [W29], ADV-019 | **No** |
| Sales, offtake, share, penetration (CPG) | [W21][W22] | **Part**: the goal's number typed by the team |
| Marketing ROI | [W21] | **Yes**: spend report, ROAS where the outcome has a money value (VETTO.md §12) |

### Rhythm

| When | What | Source | Vetto today |
|---|---|---|---|
| Weekly | sales/POS dashboards; brand search as salience | [W26][W30] | **Part**: the goal's number typed each day |
| Annual | brand plan; brand-health tracking timed to feed it (Ritson) | [W28] | **No** |
| Quarterly or continuous | tracking (Kantar quarterly, YouGov daily: both sell trackers) | [W29][W30] | **No** |

**Tools:** mostly Excel and PowerPoint in the posts **[W22]**; trackers are custom-priced except Tracksuit from £15k/year,
GWI £120/user/month, Semrush $139.95/month **[W31]**.

---

## 4. What this means for Vetto

1. **Vetto is strongest where the three roles overlap: research → positioning → content → measured number.** Every
   role's outputs in that line have a stage, a skill and a page (tables above, rows marked Yes).
2. **Three gaps recur across roles and are cheap to close in Vetto's own way:**
   - **Earned media and mentions** (SMM share of voice and listening; BM buzz and word of mouth; the `outreach` way
     that measures nothing but clicks). This is the PR-coverage idea: `../strategy-next/pr-coverage.md`.
   - **Activation, events, partnerships, PR as strategies** (BM integrated plan **[W24]**; VETTO.md §5 "strategies are
     not only ads"; `event_activation` notes already wired but unused, [V] `knowledge.js:261`):
     `../strategy-next/activation-pr-ideas.md`.
   - **A monthly report a manager can be sent** (SMM **[W5][W6]**; VETTO.md §1 "Vetto is also where the work is
     shown"): the goal view exists, the monthly page does not.
3. **Two gaps are real but not Vetto's job today**, by VETTO.md §4 or by cost:
   - The GTME's outbound machine (lists, enrichment, sequences, routing, CRM). Clay and Apollo own it **[W19][W20]**;
     Vetto's piece is to measure the `outreach` way and keep the list of the people written to.
   - A brand-health survey tracker (£15k+/year tools **[W31]**). A cheap proxy is possible: brand search volume weekly
     **[W30]** and share of voice from the coverage tracker.
4. **A community inbox** (comments and DMs, the SMM's daily work **[W4][W6]**) is the largest gap by hours. It needs
   the platforms' comment APIs and a reply flow with a yes per reply (VETTO.md §3.2). It is a project of its own,
   listed as a decision in `../strategy-next/PLAN.md`.
