# VETTO.md: what Vetto is and how it is ordered

Status: **approved by Dumitru on 3 Dec 2026**, glossary included; **updated 4 Dec 2026** from his point-by-point review of the interview conclusions (`research/calls/prosus-nv-15/puncte-transcript.txt`, page https://claude.ai/artifact/M4F9wSYcEwie9ZnUijiGks). Source: Dumitru's interview answers (`research/calls/prosus-nv-15/raspunsuri-transcript.txt`), his comments on the plan (https://claude.ai/artifact/3Dgd4h2J5BfZatGyrohjbq), the Vetto OS audit (25 fixes, main 8f881df) and the call with Toyesh.

Every agent, skill, MCP tool and page follows this file. When code, a skill or an older note says otherwise, this file wins and the other one is the thing to fix. AGENTS.md still covers the repository (layout, where the app runs, secrets). PRODUCT.md and DESIGN.md still cover Vetto's own interface.

---

## 1. What Vetto is

Vetto is a **taste suite**. With skills and agents ordered into one system, it helps **one person** do the job of three roles: **social media manager, GTM engineer and brand manager**.

Vetto is not an autopilot and does not do everything for everyone. It works like the perfect colleague in those three roles: it asks the right questions, shows the path it takes and the steps it does, and the person approves each stage. The person must feel in control: the work is done for them, the way they want it, and done well.

Vetto exists so that people **make money with it**, not so that they spend money in it. People still invest something in Vetto, and it is judged by what comes back: money and time. A whole identity for a new brand (Not a Basic Dutch Lunch) took about 30 minutes of work; think of the hours and the money people spend regenerating in other tools.

**Against generic generators:** other tools generate from half a brief, add a character nobody asked for, change the background, and leave the person re-editing for hours. Nobody sane writes 5,000-character prompts. Vetto first understands, through short yes/no questions ("Change the background? Add a character?"), then writes the long brief itself. In one line: *they generate; Vetto understands first.*

**Vetto is also where the work is shown.** Work can happen anywhere (Claude, the MCP, skills), but the charts, numbers and documents land in Vetto, so a manager or a client who never works in Vetto has one place to see the results.

Vetto follows the real workflows and KPIs of the three roles, step by step, as a human in that role would.

## 2. Who it is for

Both first, equally:
- an **internal team** (for example a Prosus team with one designer);
- a **small owner without a team** (for example a restaurant).

Engineers who prefer to work in Claude or another agent use the same Vetto through the MCP.

## 3. The Vetto method (principles)

1. **Every stage is approved by the person.** Vetto proposes, with a reason; the person confirms, changes or vetoes.
2. **The person always does the last step.** Nothing is launched, posted or paid automatically.
3. **Nothing from zero; the brief is a contract.** Vetto works only from the person's input. It first builds a brief so good that the client answers every question, then works from that brief, and it records every stage. If the client dislikes a result, Vetto can show how, from where and why it got there, so the result can be repaired, not just regenerated. This is how Dumitru already works with every client: form, meeting, every stage approved and recorded.
4. **Unsure means ask, never generate.** Nothing goes to production until Vetto has fully understood the brief. If Vetto does not know the brand's format or method, it asks. It does not generate just because it was told to generate. Five more minutes of questions are better than two hours of re-editing and paying again.
5. **Transparency in numbers.** At any complexity Vetto shows how much was spent, on what, what was made, what went up, what went down, and what is still to do.
6. **The client's word wins.** Vetto informs (for example, that a font is licensed) and asks for confirmation. Then it does exactly what the client asked.
7. **Quality first.** The person should not have to regenerate forty times. A cheaper route is offered as a choice next to the best one, never chosen for them.
8. **No real person in a video, and no change to a video with a real person, without consent.**
9. **Maximum freedom, everything ordered.** Vetto recommends at the important stages; the person may do otherwise at any time. Freedom is a principle, not an exception.
10. **The brand is not the content.** A luxury real-estate brand may post funny trend-jacking content. Vetto never assumes that a luxury brand means luxury, strictly on-brand content. Each piece can be branded or unbranded; the person chooses. Content gets its own onboarding, separate from the brand's.
11. **Reasoning with every yes and no.** This is creative intelligence, not a yes/no button. Every recommendation says why, in the person's own words. Every no gets a short "tell me why, so I know next time".

## 4. What Vetto does not do

- Spend money without a yes or an approved cap.
- Make anything without the person's input (see 3.3).
- Launch, post or publish on its own.
- Put real people in video, or change them, without consent.
- Build products for clients (apps, shops, websites). For now this includes web pages: no landing page either (Dumitru, 9 Dec 2026). Other design pieces only after a full brief: purpose, what it must do, how it looks, which blocks.

## 5. The model: how things hang together

```
Brand
├── Brand brain (a set of sheets, see 6)
├── Goals (several at once; the client marks one as main)
│   └── each: number · baseline · deadline · linked strategies
├── Strategies (GTM / ads, brand, PR…) → linked to one or more goals
│   └── Workflow: the steps Vetto proposed and the person confirmed
│       └── Batches (each with a code)
│           └── Pieces (each with a state, see 8)
│               └── Posts → Results (measured against the baseline)
└── Decision log (every yes, no and reason, with who, where and the exact words)
```

- **Everything starts from the goal.** Vetto reads the goal and generates a workflow for it; the person can change it. A brand can run several workflows at once. Some recur (posts every week), others have an end (a half-year push into Brazil). A 2-week test of a new format on one Instagram page and a 90-day brand campaign in a new country are different workflows.
- **A brand can have several goals at once.** Each has its own number, baseline and deadline. The client chooses the main one and which strategies serve which goal, so the dependencies are visible.
- **The number can be any measurable outcome** of the three roles: impressions, reviews, Google stars, page views, Instagram engagement, sign-ups, sales, downloads, demo requests. Money per dollar of spend is used only where the outcome has a money value. It is never hard-coded.
- **Strategies are not only ads.** Some goals call for GTM and paid; some for brand (an idea pushed to see if it spreads); some for PR. For example: "let us write to the top 15 journalists in this field", then track through Vetto how much newspapers and pages repeat the campaign's brand message. Vetto needs a little of each world.

## 6. The brand brain

What Vetto knows about a brand is a **set of sheets** (an almanac), clear for the person as well as for Vetto:
- brand strategy and brand structure;
- identity: brand kit and brand book (see 9);
- research: what people say about the brand, the market, the brand's place against competitors, cultural fluency;
- offer and products;
- the brand's **formats** (see 7a);
- goals, budgets and caps;
- the decision log.

It is written as short linked notes, the way the ADC knowledge base is: books turned into skills, each skill holding many small ideas. Vetto opens only the skills and the ideas a task needs, like decluttering a house, and never spends two million tokens on one post. Before asking the person, Vetto looks in the brain. After 7 to 14 weeks of work, the brain should answer most questions.

**How the brain looks.** Today's brand-brain page is rejected. The brain is shown on the brand page as an almanac or a map that is clear to the person, not only to an agent: brand kit, brand identity, brand voice and brand persona, each clearly developed, not a list of brand ideas.

## 7. The steps

The steps, in order: **1 Intake → 2 Research → 3 Strategy → 4 Ideas → 5 Production → 6 Check and veto → 7 Post → 8 Measure → 9 Learn**, then back to 4.

- **Not one fixed loop.** Vetto proposes which steps a goal needs and the person confirms. A product without a brand (an affiliate link, for example) needs no identity step. A brand with a strict identity needs no look step.
- **Intake is short and adapts.** 3 or 4 questions split the paths, then only the questions that matter for that goal. It feels like a game where each choice shapes the path, not like a 40-question form. Intake also asks the owner for two caps: one for generation, one for ads.
- **Onboarding goes on along the path.** It does not end at intake: each space (Lens, Studio, Signal, Atlas…) has its own short onboarding, the first time it is needed. Its answers shape that space's dashboard and workflows. The person is told plainly that the answers they give shape the results they get.
- **While research runs**, the person sees useful tips and pictures on screen, with a calm animation, like a game loading ("while you wait").
- **Then Vetto proposes 1 to 3 workflows** for the goal, each with its reason ("I recommend this because it helps with 1, 2, 3"). The person picks.
- **What comes next is always a recommendation with a reason.** It follows one rule: what moves the main goal's number most before its deadline. It is the same rule in the platform and in the MCP. The person is free to pick something else.
- **A piece can start from anything**: a strategy, a reference, a trend, the person's own idea. It always lands in a batch with a code. If Vetto cannot tell why a reference was chosen (its sound, picture, trend, words), it asks: "Why this one? It would help me do 1, 2, 3."

## 7a. Formats

A format is a way of making a piece that a brand repeats. It is the fast path: with a format, Vetto needs no new brief.
- **The first time** a piece is made, Vetto asks: "Shall we make this a format?" The person names it as they like. They can also skip, skip, skip and just post.
- **When the person makes the same style two or more times**, Vetto stops asking the same questions and proposes: "Make it in format X, the one you used this week?"
- **Each format knows its own workflow.** For example: trend-jacking scrapes new content every week and says what to film and what to send; format X is built in Figma; format Y is edited by Vetto from footage the brand already has; format Z uses the AI-cartoon kit, with its brief and style.
- A format is kept in the brand brain as an internal recipe, the way the video engine already knows how each of its formats is edited.

## 8. How Vetto answers a request

Every request has exactly one right kind of answer:
- **Do it**, when it is free and Vetto has everything it needs.
- **Ask**, when something required is missing, or when it costs money.
- **Infer**, from the brand brain, research and skills, and say what it inferred.
- **Say clearly that it cannot**, for requests outside Vetto ("make me a burger").

**Piece states** replace the vague word "done": *script written · reference found · sent to generation · generated · approved · posted · boosted · measured (24 h, 48 h, 7 days)*.

**No vague words anywhere in the interface.** "Done" can mean forty things. Every label names an exact state ("script written", not "done"; "sent to generation", not "in progress"), precise and still short.

## 9. Words

Vetto does not force one word for different things. Each word below has one meaning, and it has the same meaning in pages, MCP tools, skills and the database.

| Word | Means |
|---|---|
| **Brand brain** | The whole set of sheets about a brand (see 6). |
| **Brand kit** | The working values production uses: market, country, language, currency, words, look, fonts, colours, end clip. |
| **Brand book** | The brand's own visual guide (colours, fonts, mascot, logo use). It is knowledge, looked up when a task needs it, not a rule in every prompt. |
| **Brand profile** | What research found about how a brand shows itself and how it is seen. This applies to our brand and to competitors. |
| **Goal** | One thing to reach: a number, a baseline, a deadline. A brand can have several; one is main. |
| **Strategy** | How to reach one or more goals (message, audience, channels, kind of content, GTM, brand, PR). |
| **Workflow** | The steps Vetto proposed for a goal and the person confirmed. |
| **Batch** | A group of pieces made and posted together, with a code. |
| **Piece** | One piece of content (video, static, carousel, story, page), with a state. |
| **Format** | A named way of making a piece that a brand repeats, with its own workflow (see 7a). |
| **Reference** | Something saved as inspiration (a post, an ad, a frame). |
| **Trend** | A pattern many accounts use now (a sound, a format, a joke). |
| **Veto** | A no from the person, always with a short reason. |
| **Precedent** | What was tried, on which pieces, how it went, and how strong the evidence is. Content has precedents, not rules. |
| **Decision log** | Every yes, no and reason, with who, where and the exact words. The client can change position at any time, and the latest position counts. |
| **Cap** | The most a brand may spend in a month, set separately for generation and for ads. |
| **Standing yes** | A small daily amount the owner allows without asking each time. |

## 10. The seven spaces

The spaces stay as they are: no rebrand. They are explained and ordered. A thing lives in the space whose question it answers. Each space may have its own interactions and motion (Lens is more interactive, for example), on the same base way of working.

| Space | Question | What lives there | Steps |
|---|---|---|---|
| **Hub** | Everything in one place | people, brands, settings, logs | n/a |
| **Core** | Who are we? | brand brain, kit, book, goals, strategies, decision log, precedents | 1 Intake, 3 Strategy |
| **Lens** | What does our audience already see? | references, trends, research, profiles, ads library | 2 Research |
| **Studio** | What are we making? | batches, pieces, productions | 4 Ideas, 5 Production, 6 Check, 7 Post |
| **Signal** | Did it work? | results, goal numbers, the transparency view | 8 Measure, 9 Learn |
| **Stage** | How do we make it bigger? | ads, boosts, campaigns, activations, PR | scaling inside a strategy |
| **Atlas** | Where does it all sit? | the map of the system | n/a |

## 11. Platform, MCP, skills, agents

- **One system.** The platform and the MCP use the same engine and the same data. The platform adds buttons and motion; the system underneath is identical.
- **Full parity.** Everything that can be done in the platform can be done through the MCP, under the same name. The MCP is also for engineers who prefer a connector in the cloud.
- **Skills are methods.** An agent follows a skill, and every skill ends by **saving into Vetto**. Some skills are also published for Prosus colleagues so they can give feedback: that is how Vetto becomes known in Prosus without a launch. They are built from the same source and grow inside Vetto.
- **Skills are upgradable.** For example, cultural fluency was upgraded twice: an anthropology layer (how to read a society at its deepest level) and a humour layer (stand-up shows transcribed to find where people laugh, plus comments under news pages). Each upgrade is tested before it stays.
- **Pieces go where people work.** Statics and layouts are exported as editable files to Figma, not only kept in Vetto. Vetto connects to as many of the team's apps as it can.
- **What is not saved in Vetto does not exist.** Research, pieces, yes and no, posts and costs all land in Vetto. Large files may stay on a Mac, with a link in Vetto. Work done in Claude must show up in Vetto as charts, numbers and documents that can be shown.
- **Agents.** The nine October development agents were archived on 3 Dec 2026 (`~/.claude/agents-archive/2026-12-03/`). Helper agents that a skill calls (studio-reader, studio-critic) stay. Whether Vetto needs an agent of its own is decided after the system is ordered (phase 6).
- **Everything runs in the cloud** in the end (vetto.world, staging first). The Mac is for heavy production only, with the result uploaded to Vetto.

## 12. People, yes and money

- **Roles at a brand:** owner, editor, viewer, agent.
- **A person's yes is required for:**
  - any money above the cap;
  - every public post;
  - a character or a real person in a piece;
  - the goal, number, deadline and strategy (Vetto proposes, the person confirms).
- **A no always carries a short reason,** so Vetto can learn from it.
- **Money:** a monthly cap per brand, asked at intake, separately for generation and ads, plus a small standing yes per day. Anything above it asks. Before every paid call Vetto shows the cost estimate.
- **Visual identity:** Vetto can make one, but only through a visual onboarding: questions, research, 3 or 4 styles with previews, then 3 versions in Figma for the client to approve. This follows the recipe of Not a Basic Dutch Lunch. The skill does not exist yet (see 14).
- **Learning across brands:** what Vetto learns at one brand is not used directly at another. It improves the skills. The founder sees these observations and decides what goes into the skills. Once everything is in the cloud, Vetto should get better with every user's experience; what may be seen and how private data is filtered is still open (see 16).
- **Quality and cost:** Vetto always recommends the best model for the brief. Next to it, it may offer "how polished do you want it?" with a cheaper option and the difference said plainly. A white carousel with black text does not need the top model; some videos do. The person chooses.
- **The spend report** answers one sentence: "you spent this much and got this much". For example: 100 USD, 30 pieces, this result; which paid pieces were never used, and why; what to do next time. The readable trace shows time and money spent at every step.

## 13. Engineering rules (kept from the archived agents and AGENTS.md)

- A change reaches the app only through a PR into `main`. A merge deploys **staging**; production gets it only when Dumitru or Toyesh runs Deploy, after staging works.
- One merge at a time, with tests passed and a screenshot from the browser.
- Never delete data, never `push --force` to `main`, never rotate keys or change passwords. Only Dumitru does that; agents prepare the steps.
- UI changes follow PRODUCT.md and DESIGN.md. Check them in the browser at phone width (375 px) and desktop width, with screenshots in the PR.
- Every request leaves a **trace**: which tool or skill ran, what it read, what it saved, what it cost and where it stopped. There are two views of the trace: the full one for Vetto, and a readable one for the person ("here is what I did and why").

## 14. The freeze

**Nothing new is added until the system is clear**: no new engine feature, no new skill and no new agent. Ideas that come up meanwhile are kept as research or a hypothesis, separately, in `research/`. When the order is done (phase 6), they are added at once, as updates to a skill or an agent, or as new ones. Waiting there:
- visual-identity onboarding, including a 2-minute game where the person picks between many references so Vetto learns their taste fast;
- a token router that picks the model per task (Haiku, Sonnet, Kling, Seedance…);
- research on the real outputs, KPIs and workflows of the three roles;
- learning from every user's experience, after the privacy question is settled with Toyesh;
- tracking PR coverage of a campaign's message;
- a Vetto plugin for Figma;
- a brief step for sites and pages;
- multi-model quality at the same level (a talk with Toqan);
- public skills for Prosus colleagues;
- activation and PR ideas inside strategy.

Fixing, merging, renaming and removing what already exists is not "new". That is the order itself.

## 15. The order of work

Each phase has a proof, and the next phase starts only when the proof passes. Everything goes to staging first.

| Phase | What | Proof |
|---|---|---|
| 0 | This file and the glossary | Dumitru's yes |
| 1 | One source per skill; broken links fixed; MCP from `main`; doctor check | Another machine loads the same skills; the check is green |
| 2 | The trace (two views); a parity list of platform actions vs MCP tools | The same request in the platform and in the MCP shows the same steps |
| 3 | Goals (many, any number, baseline, deadline, main); adaptive intake with caps; brand brain as sheets; 1–3 workflows proposed | An invented new brand gets from intake to a chosen plan with no error in the trace, in both platform and MCP |
| 4 | Every skill saves into Vetto; piece states; posts from social-mcp reach Vetto; the money gate closed for every paid path | A piece made in Claude shows in Vetto with its state, cost and post |
| 5 | Transparency view per goal; one "next" rule; one decision log; measurement per piece | The phase 3 brand reaches its first measured number and the view explains it |
| 6 | Test set (every kind of request, two judges plus Dumitru's sample); cleanup list shown and approved; internal hackathon | A new person, on their own laptop, takes a brand from intake to the first measured number without Dumitru's help, through the platform or the MCP |

**Removing** means a PR that can be undone from git. Dumitru sees the list first, with what happens after each item. `/light` (chat and nodes) stays. Everything written only for FeedMe or food goes, as do copies of skills and duplicate pages or tables once they are merged.

## 16. Open

- Learning from all users' work: what Vetto may see, the privacy filter, and whether it is legal. To settle with Toyesh, and legal if needed.

**Closed on 4 Dec 2026.** Six answers from the 3 Dec interview were unclear. Dumitru confirmed each of them as written here:
1. Vetto proposes goal, number, deadline and strategy; the person confirms (12).
2. Everything reaches Vetto: what is not saved in Vetto does not exist (11).
3. The nine October agents stay archived; whether Vetto needs its own agent is decided in phase 6 (11).
4. Removing works list first, then a yes, item by item, with what happens after each; it can be undone from git (15).
5. A full freeze until phase 6 (14).
6. The order of phases in section 15 stays, each phase starting only when the previous proof passes.
- **Phase 1 closed on 4 Dec 2026.** No skill note names an archived agent any more, and the duplicate `vetto-studio` agent is gone (only its `studio-reader` and `studio-critic` helpers remain). A clean clone of `main`, synced and linked into an empty skills folder, loads the same 15 skills and the doctor is green. The Vetto MCP on Dumitru's Mac runs from the clean copy of `main` (`~/.vetto-skills`, MCP 0.7.0), no longer from an old worktree. The same day Alina ran it on her own laptop: a fresh clone, sync and link loaded the same 15 skills at `154f7ee` and the doctor was green (16 with her own `reverse-engineer-anything`). The phase 1 proof passed.
- **Phase 3 closed on 8 Dec 2026.** Two invented brands went from intake to a chosen plan on staging, with no error in the step log. Café Bica (proof), through the platform (Add a brand): a café in Lisbon, Instagram only, Portuguese, its goal "orders a week" from 20 to 30 by 7 Mar 2027, the caps the person changed and confirmed (60 USD content, 120 USD ads), the way "4 weeks local" picked from three. Programo (proof), through the MCP: B2B booking software in Cluj, LinkedIn, Romanian, no SMS asked for, its goal "leads a month" to 20, caps 100 and 150 USD, the way "outreach" picked from three. For both: the goal is in `goals`, the kit is complete (a production does not stop on it), the caps are the confirmed ones, and another brand's key cannot reach their money. Three faults found on the way were fixed in PR 312: Vetto's stage recommendations were always in English, a brand set up from Add a brand logged its steps in the page's brand, and the ways quoted the proposed ads cap after the person changed it. After the fix Vetto's recommendation for Café Bica came out in Portuguese: summary, recommendations, insights and questions (0.02 USD). The phase 3 proof passed. The two brands stay on staging for the phase 4 and 5 proofs.
- **Phase 4 closed on 8 Dec 2026.** A piece made in Claude shows in Vetto with its state, cost and post, on staging. For Café Bica (proof), the Vetto MCP from `main` (0.16.1) saved a new piece and moved it through script written → reference found → sent to generation → generated, with its files and a cost of $0 (nothing paid). Through `/api/v1` it was approved, with the words kept in the decision log, and its post was recorded by hand on the test account Café Bica (test), @cafebica.proof, Instagram, which exists only in Vetto (a fake link; nothing was posted). The answer, the MCP and Studio → Batches show the piece as "posted · made in Claude (vetto-studio)", with the post in Numbers. The same post sent twice is kept once. Every call is in the step log with its request id. The money gate refused a spend check above the cap for generation and for ads, with no money spent. Gaps found on the way, left for later: the board hides a $0 cost, a piece's linked files do not show on its sheet, `source` takes "hand" but not "by hand", the refusal says "cap reached" when the call is only over what is left, and a post made by hand or on Instagram gets no 24 h / 48 h / 7 days checkpoints (that is phase 5, measurement per piece). The phase 4 proof passed. The first four of those gaps (the $0 cost, the linked files, "by hand", the refusal wording) were fixed the same day in PR 321 (commit `01120f7e`, with tests); the checkpoints came with phase 5.
- **Phase 2 closed on 9 Dec 2026.** The same request from the platform and from the MCP shows the same steps in `/core/steps`, on staging, for Café Bica (proof): typing the goal's number (22, note "test value") gave one step each, "Typed the goal's number of a day · 1 thing saved", reading `brand_rules` and `goal_days`, writing `goal_days`; typing a post's 24 h numbers again gave one step each, "Entered a post's numbers at a checkpoint · 3 things saved", writing `metric_snapshots`, `post_checkpoints` and `learning_events`. Both are done, HTTP 200 (the platform's form answers 302). The first typing of a checkpoint also moves the piece to "measured (24 h)", so it saves one more thing (4 in all); that is the piece's state moving, not a different step. The phase 2 proof passed.
- **Phase 5 closed on 9 Dec 2026.** The phase 3 brand reached its first measured number and the view explains it, on staging. Café Bica (proof): its post on @cafebica.proof (a test account that exists only in Vetto) got its 24 h numbers by hand at the minute the checkpoint opened (100 views, 10 likes, 2 comments, 1 share, 3 saves, test values), and the goal "orders a week" (20 → 30 by 7 Mar 2027) has its number of the day typed by hand with the note "test value" (22, up 2 from 20). The goal view, `GET /api/v1/goals/main` and `vetto_scoreboard` say the same: who typed the number and the note, the piece and the post it came with, what the piece cost ($0), what it brought, the decisions with the person's words (goal, caps and way confirmed with "Da, le confirm", written by an agent, the words a person's) and the one next step, the same text in the Hub, Now, the test file, the API and the MCP. Before 11:58 UTC the checkpoint refuses numbers (409 "not due yet", in the code; no early entry was tried). Gaps found on the way and fixed on the way (PRs 334 and 335): the Hub had its own "next", the log held no caps and no words for a brand set up before it, the goal number had no note, the Goals stage stayed "proposed". The phase 5 proof passed. Small gaps left: a post's checkpoint numbers have no note (the goal number has one), the view does not yet say how the number changes the next step, and the platform and the MCP save a goal number with no day under different days.
