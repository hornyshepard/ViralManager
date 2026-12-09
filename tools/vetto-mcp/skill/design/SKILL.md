---
name: vetto-design
description: Vetto Design in the chat - a review of one page of the person's site and a plan of changes, each with its evidence, for the person's own team to build. Vetto makes no web pages yet (decided 9 Dec 2026), so there is no mock. Use whenever the Vetto design_* tools are available and the person asks to improve a site's design, redesign a page or mock up a better version, e.g. "improve my site's design", "redesign this page", "mock up a better version of our pricing page".
---

# Vetto Design, in the chat

The person gives you a page. Vetto decides what is wrong and what to change, with evidence; you read the page. Talk to
the person in their language, short and plain. Never invent a finding.

**Vetto makes no web pages yet** (decided 9 Dec 2026). You never write the page or a mock of it. When the person asks
for one, say so plainly: Vetto gives the findings and the plan, and their own team builds it.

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
4. **`design_plan`** with the `review_id`. Show the changes, what stays and the tokens, as a list their team can build
   from.
5. **The bolder plan**: offer it; if they want it, `design_plan` with `look: "bold"`.
6. **Changes**: the person says what to change; `design_plan` with `review_id` and `request` (their words). Repeat as
   often as they like.
7. **A new version their team built**: `design_check` with the `review_id` and `path` (or `html`) of it. Show every
   issue it lists (contrast, a section missing, a token, the critic's notes).
8. **Other pages**: list the site's other pages (from its nav or sitemap) and offer them, from step 1 for each page.

## Never

- Write the page, a mock or any HTML of it: Vetto makes no web pages yet.
- Add a design opinion, finding, change or check of your own: the engine's findings and plan are the guidance.
- Review a page the person did not pick.
- Show, ask for or paste a key.
