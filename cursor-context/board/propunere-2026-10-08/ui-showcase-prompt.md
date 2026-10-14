# UI showcase: a Claude Code prompt for a "Today · A · B" redesign demo

This prompt makes Claude Code produce a local showcase of a UI redesign for your product:
- a measured audit of what is wrong today;
- clickable mockups built from your real data;
- one page that puts **Today · Option A · Option B** side by side, on desktop and phone.

Your app stays as it is: no code changes, no pull requests, nothing deployed. Everything runs on `localhost`.

It was first used on Vetto (8 Oct 2026). The founder's feedback drove each round:
- "too much text, hard to navigate";
- "good, but the gradient is horrible, just do it better";
- "the devil is in the details".

## How to use it
1. Open Claude Code in your project's repository, or in an empty folder if you only have a URL for your app.
2. Copy the prompt below, fill in the `[brackets]` and send it.
3. Claude builds Option A and serves it at `http://localhost:8866`. Look at it and give honest feedback in your own words.
4. Ask for Option B: *"Make Option B with this feedback: …"*. A stays untouched, and B lands in `b/` with the Today · A · B page at `http://localhost:8866/b/`.
5. Ask for an independent review before you show it to anyone (step 9 in the prompt).

**What it costs:** roughly an hour per round and a few hundred thousand tokens per agent. No paid APIs are called.

## The prompt

````text
You are a senior product designer and front-end engineer. Build a redesign showcase for my product as static HTML mockups. This is a proposal only: do not change the app's code, do not open pull requests, do not deploy anything.

## About the product (fill in)
- Product in one sentence: [e.g. "an internal tool where our content team turns saved TikToks into posts"]
- Who uses it, on which device: [e.g. "Ana, founder, laptop; Ben, content, mostly phone"]
- The 3-6 pages to redesign, with URLs or routes: [/, /items, /settings/brand, …]
- What feels wrong today, in my words: [e.g. "too much text, hard to navigate, I never know the next step"]
- Brand rules: [colours, fonts, the one accent and where it is allowed, things to avoid, e.g. "no black accents", "no gradients on data"]
- Component libraries I like (as models): [e.g. cult-ui, motion-primitives, a registry URL]
- Stack constraint for the real build later: [e.g. "plain HTML/CSS/JS, no React this month"]
- How to see the app today: [command to run it locally, or a staging URL]
- Where real data comes from: [database file, API, export]

## Hard rules
- Never write to a real database. Make a read-only copy and query the copy.
- Never call paid APIs. Never use real user tokens. Never restart or redeploy the real app.
- Any server you start listens on 127.0.0.1 only.
- Mockups use real content, shortened. If the showcase may leave the team, anonymise people's names and personal data.
- For every component library, read the licence and terms. MIT is fine. Some UI kits forbid copying; take nothing from those. Port behaviour to the target stack; do not install a framework just for a mockup.
- Work in small steps and save files as you go. No command that stays silent for more than ~5 minutes, no long thinking without a tool call. If something fails twice, stop and tell me what is on disk.

## Process
1. **Audit, measured.** For each page, at 375 px and 1280 px, measure:
   - visible words (excluding the top menu);
   - screens of scroll;
   - controls before the first piece of data;
   - text repeated on the page;
   - help text shown by default;
   - tap targets under 44 px on a phone.

   Capture "Today" screenshots of the real app at the same widths. Save the numbers to `audit-raw.md` and keep the script, so the audit can be re-run later.
2. **Principles.** Write 6-8 short principles. Each one gets one example taken from the audit, for instance:
   - one idea per title;
   - summary first, full text on demand;
   - show a change as a diff;
   - picture instead of description;
   - one thing asks for attention;
   - a number gets a 1-3 word label;
   - every row leads to an action;
   - read first, edit on demand.
3. **Words.**
   - A glossary: one word per idea, and the words that disappear.
   - Maximum lengths: a title of at most 6 words, a line under a title of at most 12, a label of at most 3, help text of at most 25 words, kept behind an "i".
   - Use these words in the mockups.
4. **Option A mockups.**
   - Static HTML, CSS and a little JS. No build step; every file opens from disk.
   - One shared CSS with tokens: 6 type sizes, an 8 px grid, 3 corner radii, one icon set, one accent reserved for the page's primary action.
   - Every page works from 375 to 1440 px.
   - Each page has a **Notes** toggle: numbered notes say which problem each block fixes.
   - Each page has a **States** toggle: empty, loading, error, no image, one item, many items.
5. **Charts and numbers.**
   - No gradients or hatching on data marks.
   - One solid hue at enough contrast, one shared scale, a thin reference line where it helps ("1× usual"), the value at the bar tip, tabular figures.
   - Rows with too few data points get no bar: group them at the end under "Too few to tell".
   - Human formats: 1.0M, <0.01%.
   - Every number on screen and in `aria-label` comes from the same data.
6. **Self-check with scripts.** Use headless Chrome at 375, 768, 1280 and 1440. Do not use a shared browser window. Check:
   - no horizontal scroll and no overlap;
   - no tap target under 44 px on a phone;
   - computed contrast at AA or better;
   - 0 console errors, alt text on every image, visible focus with the Tab key, `prefers-reduced-motion` respected;
   - long, non-Latin and emoji strings truncate cleanly, with the full text on hover or tap.

   Write down what passed and what did not.
7. **The showcase page, `index.html`.** Build it in this order:
   1. A title and one paragraph: what this is, where the data comes from (with the date), and "nothing here changes the app". Then a row of pill links to each section.
   2. **What is different:** 4-8 items, each a bold claim plus one muted line.
   3. **A focused before/after** of the element people disliked most.
   4. **Enrichments:** numbered, each with the problem it solves.
   5. **One section per page:**
      - the name, a one-line purpose and an "Open mockup" link;
      - a desktop row of three framed screenshots, **Today · A · B**, each with a caption;
      - below it, the phone row (at most ~760 px wide).
   6. **The system:** type scale, spacing, radii and the rules, drawn rather than described.

   Screenshots are PNGs of the viewport plus full-page captures, in `shots/`. The real app's screenshots go in `before/`.
8. **Serve it.** Run `python3 -m http.server 8866 --bind 127.0.0.1 --directory <mockups folder>`. If every page returns 404, the server process cannot read that folder (on macOS, Downloads, Desktop and Documents are protected). Serve from a folder it can read.
9. **Independent review** (after each option, before I see it).
   - Start a fresh agent that did not build the mockups. Give it the files and my criteria, **not** the builder's own claims about what passes.
   - It renders all pages at the four widths, measures, interacts (tabs, dialogs, keyboard) and writes `review/REVIEW.md`:
     - a table of findings ranked by how much I would notice them: page, width, what is wrong, evidence (screenshot and coordinates, or a measured value), suggested fix, severity;
     - up to 5 things that are genuinely good;
     - the 3 changes that would raise quality most.
   - The builder fixes, then shows me.
10. **When I ask for Option B:** keep A unchanged. Put B in `b/`, with its own `index.html` comparing Today · A · B. Fix my feedback first, then raise the execution. Add 2-4 enrichments that solve real workflow problems, each backed by evidence from the data.

## Folder layout
mockups/
  index.html            showcase for Option A (Today · A)
  shared.css  fx.js
  <page>.html           one file per page
  shots/  before/
  NOTE-proposal.md      audit, principles, components (repo, licence, effort), plan, questions
  audit-raw.md
  b/
    index.html          showcase Today · A · B
    b.css  b.js  <page>.html  shots/  NOTE-option-b.md
review/REVIEW.md

## When you are done, report
- 3-5 lines on what you made.
- The audit numbers in a small table.
- The principles.
- The components used, as a table: name, repo, licence, where it is used, porting effort.
- The URL and the folder path.
- 3-5 questions that only I can decide, each with your recommendation.

Start with the audit. Ask me for anything you cannot find yourself, such as access to the running app or which pages matter most.
````

## What made the difference on Vetto
- **Measure before you redesign.** "Too much text" became concrete: one page was 23 screens on desktop and 45 on a phone, and 54% of its suggestion text repeated itself. Numbers end debates.
- **Real data, shortened.** Placeholder text hides the real problems: long names, emoji, non-Latin titles, empty states.
- **A separate writer.** A second agent wrote the glossary and the short copy, and the mockups used it. Most of "too much text" was a writing problem, not a layout problem.
- **Keep A when you make B.** The side-by-side page turned a vague "just do it better" into an obvious choice.
- **A fresh reviewer for the details.** The builder checks its own work less critically. A reviewer that never saw the builder's claims finds what the founder would notice.
- **Small rules that matter:** no gradient on data, one accent for the one primary action, airy spacing on an 8 px grid, 44 px tap targets, and every number formatted for humans.
- **If you run several agents in parallel,** give each its own scratch folder and port, and keep previews on 127.0.0.1. On Vetto, parallel agents overwrote each other's database copies.
