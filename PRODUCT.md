# Product

<!-- impeccable:product-schema 1 -->

Vetto's product record: who uses it, what it is for, and what must not change without the team. It is written in the format of [Impeccable](https://github.com/pbakaus/impeccable) (`PRODUCT.md`), so any agent or tool reads the same facts. The visual system is in `DESIGN.md`. Every fact here comes from the team's decisions (`.claude/board/DECIZII.md`, dated); what is not decided is marked **Open**.

## Platform

web

## Users

- **Dumitru** (founder, the `admin` account). Works on a laptop and moves fast: many pages in a session, the keyboard (⌘K, look keys), several pieces at once. He approves money, merges and the brand's fixed points, and he decides.
- **Alina** (editor, the `editor` account). Does the whole content flow on her phone, often with one hand: saves videos from TikTok and Instagram, films her own clips, picks and edits pieces, posts and types the evening numbers. She writes the plan for each TikTok account. Dumitru agreed (8 Oct 2026) that she starts the daily meme batch herself, inside its monthly cap; that meme line (#106) is not live yet.
- Both speak Romanian with each other; the interface is in English, so its words must be plain and short.
- Other people meet Vetto only at the edges (a panel vote, a drop's reservation page). They are not a design target this month.

## Product Purpose

Vetto, together with a person who understands the brand and digital culture, builds the **digital persona of a brand**. From that persona come content, ads and campaigns that bring results with little effort. Later: activations, merch ideas, replies to comments (not built yet).

**This month (October 2026) Vetto is judged on one proof with FeedMe: 1,500 app downloads by 31 Oct 2026** (about 60 a day). The product decision is taken at the start of November. Every change is weighed against one question: does it help the proof? Pieces posted and measured count; the number of features does not.

## Positioning

Vetto is not a content generator. Generation is something Vetto buys (Cloudflare partner models); its own part is the loop around it: what the team saves and why, a plan that remixes a trend instead of copying it, the brand's memory (Brand brain, precedents), the team's veto on every step, and learning from the team's choices and results.

**Open:** the strategy proposal of 8 Oct 2026 ("Vetto is the judgement above generation": context, originality, brand memory, assisted veto, learning) waits for Dumitru's decision.

## Operating Context

- **The flow:** Save (Radar: a TikTok or Instagram link, shared from the phone or the iOS Shortcut) → analysis and three remixes → a plan (a chat) → **Make it** (the account is chosen here and stays on the piece) → a piece (video, carousel, static) → **To post today** → mark as posted → the evening numbers (views, followers, vouchers, downloads).
- **Five places:** Now · Radar · Ideas · Posting · Brand brain. "+ Create" (Save a video, Drop footage, Put a character in, Download a video) and ⌘K work on every page. Tests (sprints, gates, learnings, drops) sit in the account menu: they are not part of the content flow.
- **The October test:** four TikTok accounts (FeedMe, a brand double, a meme account, Alina's own account), each with a plan Alina writes in Vetto (for whom, what we test, formats, how often, how we measure).
- **Our characters:** two AI people, Fred May (PS2 look) and Frank Mey (real look), approved by Dumitru; "Put a character in" places one in a video or a photo.
- **Where it runs:** today on Dumitru's laptop (port 8787), reachable through an ngrok tunnel; the team opens it in a browser on a laptop or a phone.

## Capabilities and Constraints

- **Stack:** Node 24, Express, SQLite. Pages are rendered on the server as HTML; small plain scripts in `engine/public/` and `engine/public/fx/` make them live (in-place updates, ⌘K, Undo). No build step. **No React in October 2026** (decided 7 Oct); React islands are evaluated in November, only for a timeline editor.
- **Money only with a yes.** Every paid call (image, video, voice, Claude in production, ads) shows its cost first and waits for an explicit yes from Dumitru or Alina. Caps: generation $30 a month, the meme batch $40 a month, character clips $30 a month.
- **People decide and can always veto.** Vetto proposes with a reason and never imposes. Its checks are warnings with an override, not rules (5 Oct 2026).
- **Precedents, not rules.** In content and marketing nothing is fixed: a precedent can be followed, adapted or broken, and breaking one is an experiment. Fixed are only: money with a yes, BLOB and the logo only when ticked, technical safety.
- **90/10 starting point:** about 90% of pieces should look made by a person, with native TikTok and Instagram text looks and no FeedMe colours or fonts; the brand look is for elaborate campaigns and pieces marked Branded.
- **Interface language:** English, always. Team talk: Romanian.
- **Name:** the platform is Vetto. Some code and files still say "FeedMe Engine"; nothing is renamed until Dumitru asks (1 Oct 2026).
- **Words in use** (glossary at `/help`): Save, Idea, Plan, Remix, Make it, Piece, Variant, Precedent, Brand brain, Character.
- **Open:** "Idea" has two meanings today (the place in the menu, and one way to adapt a save in vetto-brand's glossary).

## Brand Commitments

- **Vetto's own identity** lives in the wordmark, the monogram and the display letters; the interface around the work stays neutral and calm (details in `DESIGN.md`).
- **Binding visual constraints from Dumitru:** no black fills (grey instead), the Spectrum gradient only on the page's primary action and the menu's current line, no gradient on data, motion that is calm.
- **FeedMe is the client brand**, not Vetto's: its brand book (pink, Lilita One, Onest, the mascot) is knowledge Vetto looks up for a job, never a rule and never the colours of Vetto's interface.
- **Open:** Marino (head creative, 8 Oct 2026) asked for a more generic, elegant interface so that Vetto's colours do not colour the judgement of the work. The "Mono" variant (#114) answers it as a preview only; Dumitru: "not changing yet" (8 Oct), and #114 is not merged (14 Oct).

## Evidence on Hand

- `engine/`: the working app and its tests (`npm test --prefix engine`).
- `system/`: specs, the audience context, the two characters' sheets (`system/characters/`).
- `method/`: the content method (notes, playbooks, templates).
- `creative/persona/`: character pictures, tests and the swap scripts.
- The live data (saves, pieces, posts, numbers) is in `engine/data/engine.db`, not in git; the cache of winning ads (Spyglass) is `engine/data/winning-ads.json`.
- **Absent, do not invent:** download results, customers, testimonials, case studies, benchmarks. Read real numbers from Posting → Numbers on the live app.

## Product Principles

1. **People decide.** Vetto suggests with its reason ("Suggested, because …"); the team uses, edits or ignores it. Nothing is applied, posted or paid without them.
2. **Simple wins.** Fewer steps and fewer choices beat more features. Every screen says the one thing to do now; the rest is one click away.
3. **The phone is the main stage.** If Alina cannot do it on her phone with one hand, it is not done.
4. **The piece is the hero.** Show the work as the audience will see it, before any data about it.
5. **Vetto learns, it does not legislate.** It turns the team's choices and results into precedents and proposes updates; it never turns them into rules.

## Accessibility & Inclusion

- Text contrast at least 4.5:1; controls, icons and the focus ring at least 3:1.
- Every target at least 44 × 44 px on a touch screen.
- Everything works with the keyboard, with a visible focus ring and a "Skip to content" link.
- Reduced motion is honoured: movement stops, fades stay.
- Plain English for people who read it as a second language: short sentences, no internal jargon on the surface, every internal term explained on the spot (an "i" or the glossary).
