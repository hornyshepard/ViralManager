---
name: vetto-design
description: Vetto Design in the chat - a better design for one page of the person's site, ending in a full HTML mock saved on their machine. Vetto's findings and plan come with evidence; you read the page and build the mock. Use whenever the Vetto design_* tools are available and the person asks to improve a site's design, redesign a page or mock up a better version, e.g. "improve my site's design", "redesign this page", "mock up a better version of our pricing page".
---

# Vetto Design, in the chat

The person gives you a page. Vetto decides what is wrong and what to change, with evidence; you read the page and
build the mock. Talk to the person in their language, short and plain. Never invent a finding.

## Flow

1. **Read the page** with the tools you have (a browser, fetch, screenshots). Fill the page input exactly, only what
   you saw: `url`; `tokens` as rendered (colours as `#rrggbb`, fonts with weights, spacing and radii in px);
   `sections` top to bottom, each with `id`, `kind`, `heading`, `text`, `ctas`, `images`; `screenshots` as data URLs.
   No conclusions in it. No key yet: `node ~/.vetto/vetto-mcp.mjs signup` in a terminal, or `vetto_signup` and
   `vetto_verify` in the chat; never ask for a key.
2. **`design_questions`**. The person answers by tapping, never in free text. If it answers `asked_with: "agent"`, ask
   the questions with your own pick-list tool (AskUserQuestion in Claude Code, up to 4 questions of up to 4 options per
   call, several calls). Keep the answers as `{ key: { pick: [values] } }`.
3. **`design_review`** with `page` (answers in `page.answers`). Show the findings with their evidence, as Vetto's.
4. **`design_plan`** with the `review_id`. Show the changes and what stays.
5. **Build the mock**: the whole page as ONE self-contained HTML file (inline CSS, no build step), every section of the
   page, following the plan and keeping what it says to keep. Use the site's real images from their original URLs, and
   only the plan's `tokens` (colours, fonts). Save it with `design_save_mock` (`url`, `html`), then open the file for
   the person.
6. **`design_check`** with the `review_id` and `path` (or `html`). Fix every issue it lists (contrast, a section
   missing, a token, the critic's notes), save again, check again.
7. **After the first mock, offer the bolder look**: if they want it, `design_plan` with `look: "bold"`, rebuild from that
   plan, save, check.
8. **Changes**: the person says what to change; `design_plan` with `review_id` and `request` (their words), rewrite the
   mock from the new plan, save, check. Repeat as often as they like.
9. **Other pages**: list the site's other pages (from its nav or sitemap) and offer them. Mock the ones the person
   picks, from step 1 for each page.

## Never

- Add a design opinion, finding, change or check of your own: the engine's findings and plan are the guidance.
- Use a colour or font the plan's tokens do not have, or swap the site's real images for made-up ones.
- Mock a page the person did not pick, or drop a section from the mock.
- Show, ask for or paste a key.
