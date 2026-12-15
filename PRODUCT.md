# Product

<!-- impeccable:product-schema 1 -->

Vetto's product record: who uses it, what it is for, and what must not change without the team. It is written in the format of [Impeccable](https://github.com/pbakaus/impeccable) (`PRODUCT.md`), so any agent or tool reads the same facts. Read it, with `DESIGN.md`, before every change to Vetto's interface. It is drawn from [VETTO.md](VETTO.md), the charter, which wins when the two disagree. The visual system is in `DESIGN.md`. Decisions are dated in `.claude/board/DECIZII.md`; what is not decided is marked **Open**.

## Platform

web (vetto.world), plus the Vetto MCP for people who work in Claude or another agent.

## Users

Both first, equally (VETTO.md §2):
- **An internal team**, for example a Prosus team with one designer.
- **A small owner without a team**, for example a restaurant.

With Vetto, one person does the job of three roles: social media manager, GTM engineer and brand manager. Engineers who prefer Claude or another agent use the same Vetto through the MCP.

- **Roles at a brand:** owner, editor, viewer, and agent (a key for the API and the MCP). The owner sets the caps and confirms the goal, the number, the deadline and the strategy.
- **Devices:** a laptop for planning, reading numbers and long sessions (the keyboard, ⌘K); a phone for the daily work (saving a video, filming, approving, posting, typing a number), often with one hand. Both must work.
- **Language:** many users read English as a second language, so the interface's words must be plain and short.
- **Today's team:** Dumitru (founder, the `admin` account) approves money, merges and the fixed points; Alina (editor) does the content flow, mostly on her phone. They speak Romanian with each other; the interface is in English.
- Other people meet Vetto only at the edges (a panel vote, a drop's reservation page). They are not a design target.

## Product Purpose

Vetto is a **taste suite**. With skills and agents ordered into one system, it helps one person do the work of those three roles, the way a person in each role would, step by step. It is not an autopilot: it works like the perfect colleague, asks the right questions, shows the path it takes and the steps it does, and the person approves each stage.

Vetto exists so that people **make money with it**, not so that they spend money in it. It is judged by what comes back, in money and time.

**Everything starts from a goal.** A brand can have several goals, each with its own number, baseline and deadline; one is the main one. The number is any measurable outcome of the three roles (views, reviews, sign-ups, orders, sales, downloads…), never hard-coded. Vetto proposes the workflows that reach it, the person picks, and what comes next is always a recommendation with a reason: what moves the main goal's number most before its deadline.

**Vetto is also where the work is shown.** Work may happen anywhere (the platform, Claude, the MCP, skills), but the charts, numbers and documents land in Vetto, so a manager or a client who never works in Vetto has one place to see the results. What is not saved in Vetto does not exist.

## Positioning

Other tools generate from half a brief, add things nobody asked for and leave the person re-editing for hours. Vetto first understands, through short questions, then writes the long brief itself. In one line: *they generate; Vetto understands first.*

Generation is something Vetto buys (partner models on Cloudflare and Replicate); its own part is the loop around it: the brand brain, the questions before making, the person's veto at every stage, the trace of what was done and what it cost, and learning from the person's choices and results.

## Operating Context

- **The steps:** 1 Intake → 2 Research → 3 Strategy → 4 Ideas → 5 Production → 6 Check and veto → 7 Post → 8 Measure → 9 Learn, then back to 4. Not one fixed loop: Vetto proposes which steps a goal needs and the person confirms.
- **Intake is short and adapts:** 3 or 4 questions split the paths, then only the questions that matter for that goal, like a game where each choice shapes the path, not a 40-question form. It also asks for the two caps. Each space has its own short onboarding the first time it is needed.
- **The seven spaces** (VETTO.md §10). A thing lives in the space whose question it answers:
  - **Hub**: everything in one place (people, brands, settings, logs).
  - **Core**: who are we? (brand brain, kit, book, goals, strategies, decision log, precedents).
  - **Lens**: what does our audience already see? (references, trends, research, profiles, ads library).
  - **Studio**: what are we making? (batches, pieces, productions).
  - **Signal**: did it work? (results, goal numbers, the transparency view).
  - **Stage**: how do we make it bigger? (ads, boosts, campaigns, activations, PR).
  - **Atlas**: where does it all sit? (the map of the system).

  Each space may have its own interactions and motion, on the same base way of working. "+ Create" and ⌘K work on every page.
- **Pieces:** a piece (video, static, carousel, story, page) always lands in a batch with a code, and shows an exact state: *script written · reference found · sent to generation · generated · approved · posted · boosted · measured (24 h, 48 h, 7 days)*.
- **Formats:** a named way of making a piece that a brand repeats, with its own workflow. Vetto offers to make one the first time, and proposes it when the person repeats a style.
- **Where it runs:** in the cloud. `https://vetto.world` is production and `https://staging.vetto.world` the test copy, both behind Cloudflare Access; everything goes to staging first. The Mac is only for heavy production, with the result uploaded to Vetto.

## Capabilities and Constraints

- **Stack:** Node 24, Express, SQLite, on Cloudflare (one Container behind a Worker, data on R2). Pages are rendered on the server as HTML; small plain scripts in `engine/public/` and `engine/public/fx/` make them live (in-place updates, ⌘K, Undo). No build step for the pages; the alive parts load pre-built libraries from `engine/public/vendor/`.
- **One system.** The platform and the MCP use the same engine and the same data. Everything the platform does, the MCP does under the same name; the platform adds buttons and motion.
- **Money only with a yes.** Before every paid call Vetto shows the cost estimate. Each brand has a monthly cap, asked at intake, set separately for generation and for ads, plus a small standing yes per day; anything above it asks. Quality first: Vetto recommends the best model for the brief and may offer a cheaper one next to it, never chosen for the person.
- **The person always does the last step.** Nothing is launched, posted or paid automatically. A person's yes is needed for money above the cap, every public post, a character or a real person in a piece, and the goal, number, deadline and strategy.
- **Unsure means ask, never generate.** Vetto works only from the person's input and asks when something is missing. Every request gets one right kind of answer: do it, ask, infer (and say so), or say clearly that it cannot.
- **Reasoning with every yes and no.** Every recommendation says why; every no gets a short reason, kept in the decision log.
- **No real person in a video, and no change to a video with a real person, without consent.**
- **Precedents, not rules.** In content nothing is fixed: a precedent can be followed, adapted or broken. The brand is not the content: each piece can be branded or unbranded, and the person chooses.
- **Transparency.** At every step the person can see what was done, what it read, what it saved and what it cost (the trace, in a readable view).
- **Interface language:** English, always. Team talk: Romanian.
- **No vague words.** Every label names an exact state ("script written", not "done"). Each word has one meaning, the same in pages, MCP tools, skills and the database (glossary in VETTO.md §9).

## Brand Commitments

- **Vetto's own identity** lives in the wordmark, the monogram and the display letters; the interface around the work stays neutral and calm (details in `DESIGN.md`).
- **Binding visual constraints from Dumitru:** no black fills (grey instead), the Spectrum gradient only on the page's primary action and the menu's current line, no gradient on data, motion that is calm. Changing them needs his yes.
- **Client brands are not Vetto's.** A brand's book (colours, fonts, mascot, logo) is knowledge Vetto looks up for a job, never a rule and never the colours of Vetto's interface.
- **Open:** Marino (head creative, 8 Oct 2026) asked for a more generic, elegant interface so that Vetto's colours do not colour the judgement of the work. The "Mono" variant (#114) is a preview only; Dumitru: "not changing yet" (8 Oct).

## Evidence on Hand

- `VETTO.md`: the charter (what Vetto is, its method, words, spaces and order of work).
- `engine/`: the working app and its tests (`npm test --prefix engine`).
- `tools/vetto-mcp/`: the MCP.
- `.agents/skills/`: the skills (methods) agents follow; each ends by saving into Vetto.
- `system/`: specs (Cloudflare, deploy, content brain, brand brain) and the characters' sheets (`system/characters/`).
- The live data (brands, goals, pieces, posts, numbers, the decision log) is on Cloudflare, per environment, not in git.
- **Absent, do not invent:** customers, testimonials, case studies, benchmarks, results. Read real numbers from Signal on the live app.

## Product Principles

1. **People decide.** Vetto proposes with its reason; the person confirms, changes or vetoes. Nothing is applied, posted or paid without them.
2. **Simple wins.** Fewer steps and fewer choices beat more features. Every screen says the one thing to do now; the rest is one click away.
3. **Phone and laptop both.** If a person cannot do the daily work on a phone with one hand, it is not done. Check every page at 375 px and at desktop width.
4. **The piece is the hero.** Show the work as the audience will see it, before any data about it.
5. **Show the path.** The person can always see what Vetto did, why, and what it cost.
6. **Vetto learns, it does not legislate.** It turns the person's choices and results into precedents and proposes updates; it never turns them into rules.

## Accessibility & Inclusion

- Text contrast at least 4.5:1; controls, icons and the focus ring at least 3:1.
- Every target at least 44 × 44 px on a touch screen.
- Everything works with the keyboard, with a visible focus ring and a "Skip to content" link.
- Reduced motion is honoured: movement stops, fades stay.
- Plain English for people who read it as a second language: short sentences, no internal jargon on the surface, every internal term explained on the spot (an "i" or the glossary).
