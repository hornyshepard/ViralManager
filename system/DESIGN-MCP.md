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

## Next steps
1. This file.
2. The page input the agent sends (below), with its validator in `engine/lib/design-input.js`.
3. `design_review`: the input → findings, each with its evidence, from the `brand-design` gates.
4. `design_plan`: findings and goals → the changes, each tied to a finding.
5. `design_check`: the finished mock → contrast, sections kept, blind critic.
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
