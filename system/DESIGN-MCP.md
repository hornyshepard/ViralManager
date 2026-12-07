# Design MCP: decisions

Design as an MCP: a person gives a page they want better, Vetto asks what it is for and guides them to a better design,
ending in a full mock. Same install and sign-up as Lens (`system/LENS-MCP.md`). Newest decision last.

## What exists (7 Dec 2026, checked with a graphify code graph of engine/lib, engine/routes and tools, and all 302 branches)
- No code reads how a site looks. `brand-scan.js` keeps the logo and the homepage headline; `brandbook.js` reads colours
  and fonts from the brand kit, typed by the team. No branch has more.
- The design know-how is in repo skills a team member's Claude follows, not in the engine: `reverse-brand-identity`
  (read a look), `brand-design` (eight gates, blind critic), `vetto-studio` route D (a landing page).
- The ten onboarding questions (`engine/lib/onboarding.js`, pick or write, each with its why). Six fit design: sell,
  payer, for, why, stage, goals. None asks about the site.

## Decided (7 Dec 2026)
- The proper version, not a skill pasted in as one system prompt: steps with stored output, checks in code, Claude only
  where judgement is needed.
- Who does what: the person's agent (the MCP client) reads the page and writes the mock with its own model; the engine
  takes the inputs and returns the design decisions (findings, plan, checks). The engine does not fetch the page.
- The mock is a local HTML file the MCP writes to `~/vetto/mocks/<site>/`, not a hosted page. Sharing can come later.
- Only the page given is mocked. Then Vetto offers the site's other pages; the person picks which.
- No cost estimate or yes before a mock for now: build it as well as possible. Open sign-up risk as in LENS-MCP.md.
- Questions: the six brand questions that fit plus 2-3 about the page, all tap-only (options, "who it is for" gets
  options from the evidence), as an MCP form with an `AskUserQuestion` fallback.
- Same install line, `VETTO_TOOLS=design` (or `lens,design`).

## Decided (7 Dec 2026, grill)
- Vetto is the design expert: all judgement and guidance comes from the engine. The person's agent only reads the page
  and writes the HTML the engine's plan tells it to.
- The proper version, as above: steps with stored output, checks in code, Claude only where judgement is needed.
- The engine stores the page input and the screenshots of each review, and deletes them after 30 days.
- Every run belongs to the key's brand. The answers to the six brand questions (sell, payer, for, why, stage, goals) are
  saved into that brand's onboarding answers, only where it has none yet, never over one. `GET /api/v1/design/questions`
  then leaves out the brand questions the brand already answered.
- The default look keeps the brand's own: its colours and fonts from the page tokens. Layout, message and hierarchy are
  fixed. A bolder new look is offered afterwards as an option (`look: 'bold'`).
- The mock uses the site's real images, from their original URLs.
- The mock is one responsive file, checked at 1440 and 390 px.
- One mock per page; then the person asks for changes and it is revised (`request` on the plan).
- Daily cap: 20 reviews per key per day, then a quiet 429 with a plain message. No cost estimate is shown.

## Next steps
1. This file.
2. The page input the agent sends (below), with its validator in `engine/lib/design-input.js`.
3. Built (7 Dec 2026): `POST /api/v1/design/review`: the input → findings, each with its evidence, from the `brand-design`
   gates that fit a web page.
4. Built: `POST /api/v1/design/plan`: findings (and the person's request) → the changes, each tied to a finding.
5. Built: `POST /api/v1/design/check`: the finished mock → code checks, a render at 1440 and 390 px, a blind critic.
6. The question form.
7. The design skill: read, ask, review, plan, write the HTML locally, check, offer the other pages.
8. `VETTO_TOOLS=design` in the install line.
9. One end-to-end test against a real page on staging.

## The page input (step 2)
What the person's agent sends after reading one page. Everything it says it saw, nothing concluded.

```
{
  url:          "https://brand.com/pricing"     http or https, required
  captured_at:  ISO time                          optional
  viewport:     { width, height }                 px, optional (default 1440 x 900)
  tokens: {                                       what the page uses, as rendered
    colours: [{ value: "#rrggbb", role?: text|background|accent|border|other, uses?: n }]   at most 40
    fonts:   [{ family, weights?: [100-900], role?: heading|body|other, uses?: n }]         at most 10
    spacing: [px]                                  at most 30
    radii:   [px]                                  at most 20
  }
  sections: [{                                    top to bottom, at least 1, at most 40
    id, kind?: nav|hero|features|social-proof|pricing|faq|cta|footer|other,
    heading?, text?, ctas?: [{ label, href? }], images?: [{ src?, alt? }],
    box?: { x, y, width, height }
  }]
  screenshots: [{ section?: id, image: "data:image/png|jpeg|webp;base64,..." }]   at most 12, each at most 2 MB
  answers:     { key: { pick?: [value], text? } }    the question form, shape of vetto_brand_questions
}
```

## The engine half (steps 3-5)
Code in `engine/lib/design-engine.js`, prompts in `engine/lib/prompts/design.js`, table `design_reviews`.
- `review { page } → { review_id, summary, findings: [{ id, gate, section, issue, severity, evidence }] }`. The page goes
  through `parsePageInput`, its answers through `checkAnswers` (400 with the errors). Claude's findings are kept only if
  the section exists (or is `page`), the gate and severity are in the lists, and at least one evidence item is found in the
  input: a section id, a token value, words quoted from the page, or `screenshot:<section>`. The rest are dropped
  (`dropped` says how many). Computed in code, with no Claude: text-on-background contrast under 4.5:1 (under 3:1 is high),
  more than 3 font families, more than 6 colours besides greys. Gates used: brief, anti-default, craft, checklist; the
  design library, materials, Figma build and veto gates are left out (reasons in the prompt file's header).
- `plan { review_id, request?, look? } → { plan_id, changes, keep, look, tokens }`. A change without a valid finding id is
  dropped, unless a request was given and it cites `request`. `look: keep` always uses the page's own colours and fonts;
  `bold` takes valid colours and fonts from Claude, each with its why.
- `check { review_id, html, plan_id? } → { pass, issues, critic, rendered }`. Code checks: every section still there (by
  heading in the visible text, then id, then landmark for nav, hero and footer, then the first words of its text), colours
  within the plan's tokens (white and black always allowed, 8 per channel of room), images from the page's original URLs and
  never a stand-in, a viewport meta, responsive CSS, contrast of declared colour pairs. The mock is then drawn at 1440 and
  390 px with the engine's headless Chrome and given to a blind critic that has not seen the plan. Without Chrome:
  `rendered: false`, critic `skipped`. `pass` = no issue of severity high and a critic verdict that is not `fail`.
- Storage: page input, findings, plans and checks per review; rows older than 30 days are deleted at startup and on each
  new review. Spend: each Claude call is a generation (tasks `design_review`, `design_plan`, `design_critic`) counted in
  the brand's spend; a call at the cap is refused before it is sent.
