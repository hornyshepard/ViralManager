# Vetto content method

How we make any piece of content: a photo, a talking head, a 15-second ad, a long story, an animation, a carousel, a copy of a viral idea, one that tries to travel or one that is simply fine. One connected set of small notes, with recipes, fill-in sheets and a checker.

It was built on 12 Oct 2026 from six tutorial videos, five skill files (four are copies of one), an 85-file project package and two repositories ([sources/](sources/)), compared with what we already do in `creative/` and in the engine. The method **proposes; the team decides.** Nothing here is a rule about content: every note is a starting point with a stated strength, and a test card turns what we try into a precedent.

A second batch (15 Oct 2026, sources S14 to S20: three live writing sessions, a writing course text, a PS2 work session, an AI UGC tutorial and a prompt pack) added the craft of writing a script from a remix, UGC with an AI person and a stylised world video. Its map is [MAP-REMIX-AND-UGC.md](MAP-REMIX-AND-UGC.md).

## The spine

Every piece goes through the same stages. Each note is filed under the stage it helps.

| Stage | Question it answers |
|---|---|
| **S0 Intent** | What are we making, for whom, in which look, with how much money? |
| **S1 Reference** | What already works, and what exactly will we take from it? |
| **S2 Story** | What happens, what is said, what is the hook and the payoff? |
| **S3 Lock** | What must stay identical in every shot: faces, clothes, places, props, light, voice? |
| **S4 Plates** | The reference images: sheets, locations, scene stills, photos. |
| **S5 Frames** | A still for each shot, or a storyboard sheet, checked before video. |
| **S6 Clips** | The video prompts and what each shot may contain. |
| **S7 Sound** | Lines, voice, ambience, music. |
| **S8 Edit** | Takes become footage: cut, fix for free, caption, reframe, upscale. |
| **S9 Check** | A rubric on the video, a repair protocol, a manifest. |
| **S10 Post and learn** | Accounts, labels, cadence, tests, costs, debriefs. |

## Three ways in

1. **By what you are making** → a playbook in [playbooks/](playbooks/):
   P01 persona from zero · P02 talking-head reel · P03 short ad or sketch · P04 story or long piece · P05 storyboard to video · P06 static ads and carousels · P07 adapt a viral piece · P08 animated or stylised · P09 meme or comedy · P10 food, product, ASMR · P11 photo sets · P12 music or dance · P13 our character in place of a person (photo or video) · P14 script from a remix · P15 AI UGC product clip · P16 stylised world video from a master sheet.
2. **By stage** → [INDEX.md](INDEX.md) lists all 251 notes in order. **By theme** → [MAP-REMIX-AND-UGC.md](MAP-REMIX-AND-UGC.md) groups the 70 newest.
3. **By problem** → the failure notes: [INDEX.md#failures-and-fixes](INDEX.md#failures-and-fixes). Each one is symptom, likely cause, one fix.

To start something new, fill [templates/01-brief.md](templates/01-brief.md), then follow the playbook it points to.

## What is inside

| Folder | What |
|---|---|
| `notes/` | 251 atomic notes in 15 folders (S0 to S10, failures, formats, routes, swap). |
| `playbooks/` | 16 end-to-end recipes with steps, cost on our route, gates. |
| `templates/` | 23 fill-in sheets: brief, lock card, sheet prompts, location, stills, clips, timed clip, storyboard, shot plan, reframe, QA, manifest, edit log, post plan, test card, requests to a chat model, swap brief, script card, comment sheet, master sheet, prose clip, script session, UGC clip. |
| `sources/` | One note per source (S01 to S20): what it argues, what we took, what we left, caveats. |
| `MAP-REMIX-AND-UGC.md` | The map of the second batch: clusters, what is new, tensions, what we do not import. |
| `tools/` | `check-prompt.mjs` (checks a timed clip prompt before you pay), `lint-notes.mjs` (keeps the notes consistent and builds the index), tests. |
| `GHID-RO.md` | One page in Romanian for the team. |
| `COVERAGE.md` | Where every source idea went, what was left out and why, what is missing. |
| `TESTS.md` | 16 cheap experiments that settle the places where sources disagree, and a second batch of 8 (not yet in the engine's list). |
| `ENGINE-MAP.md` | What could move into the engine later (not done). |

## How the notes are written (slip-box method)

- **One idea per note.** If a title needs "and", it is two notes.
- **Starting point, example, why, watch.** Short, in our own words, with a source line in the frontmatter.
- **Links carry a reason.** A link sits in a sentence (a note id in double brackets, like `[[skin-detail-block]]`), and the `links:` list says what else to read.
- **Sources are separate notes** (`sources/S01` to `S12`), so a claim can be traced and re-weighed.
- **Structure notes** (INDEX, playbooks, formats) give entry points; they do not repeat the notes.
- **Status is honesty.**

| Status | Meaning |
|---|---|
| converged | two or more independent sources agree |
| one source | one creator or repo says it; treat as a hypothesis |
| CONTESTED | sources disagree; the experiment is in TESTS.md |
| ours | from our own work (house notes, provider limits, memory) |
| dated | vendor facts and prices that will age |

- **The box grows by tests.** When we try something, write a test card ([templates/15-test-card.md](templates/15-test-card.md)) and edit the note it changes.

## Our limits today (details in [route-cloudflare-today](notes/routes/route-cloudflare-today.md))

Video 4 to 12 s per request, 480p or 720p, at most four reference images, a first frame or references (not both); images take three references. Seedance cannot take real-person footage and we do not work around that. Any paid call needs an estimate and a yes.

## Fixed guardrails (the team's own, not content rules)

- Money only with a yes. No automatic retries.
- Logo, mascot and brand fonts are optional and off until ticked.
- Original adults only; AI label on realistic content.
- The team can always veto; the system never changes a part marked "keep".

## Working with it

- In a session, ask for the skill: **vetto-content-method** (`.agents/skills/vetto-content-method/SKILL.md`). It routes a request to a playbook and runs the checks.
- Check the box: `node method/tools/lint-notes.mjs --index` and `node --test method/tools/`.
- Relation to `creative/`: that folder holds concepts, hooks, scripts and tests of FeedMe copy and is read by the engine. This folder holds how to produce the picture, the video and the post. They link. The engine reads `method/` only to show it: a piece's page proposes a recipe from `playbooks/` with steps to tick, a review grid (T11, filled by a person), the run manifest (T12) and a retries line; every [[note]] opens at `/method`. No note is sent to a model.
