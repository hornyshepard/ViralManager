# Prompts: one file per owner

`lib/claude.js` was one file of 1,519 lines with every prompt in it. Since 7 Oct 2026 it is a facade: it re-exports
the same names, and the code lives here. Each agent changes only its own file, so two PRs no longer meet in one file.

| File | Owner | What is in it |
|---|---|---|
| `../claude/client.js` | vetto-ops | The API client: `ask`, the stream, retries, effort, the generation log (`lib/trace.js`). |
| `shared.js` | shared (announce first) | The system prompt, the text helpers, the knowledge-base block, team choices, the branding levels, the video lengths, the sign-up vouchers, the ad formats. |
| `brand.js` | vetto-brand | How the brand enters every prompt (`RULEBOOK(ctx)`, `PLAYBOOK`, `ANCHOR_SPEC(ctx)`, `ANCHOR_RULE(ctx)`, `anchorRule`; the first three read the brand context), the swap test, "Make it more <brand>", account profiles and comparisons, the brand brain's suggestions. |
| `radar-adapt.js` | vetto-flow | The Radar analysis, the four parts, the adaptation chat and its plans. |
| `production.js` | vetto-production | The shot list, the words over the team's footage and photos, the variants, the headlines of a static. |
| `ads.js` | vetto-ads | The paid ad suggestions, their checks, the winning ads from the library. |
| `legacy-sprints.js` | none (vetto-lead decides) | The sprint tests: tensions, concepts, iterations, campaign lines. |
| `campaign.js` | none yet (vetto-lead decides) | The campaign room (`lib/campaigns.js`): one prompt per step of the 8-step structure, the idea step's diverge and critic-converge, the confirmed offer facts. |
| `carousel-ai.js` | studio | The photo carousel: cover directions, the picture inspector (facts for `lib/hard-rules.js`), the cover judge (`judge-v1`), the daily carousel. |
| `scan.js` | vetto-brand | The brand scan said plainly (`lib/brand-scan.js`, 25 Nov 2026): the lines of "What we found" at the onboarding and how the brand seems to get customers, with REM's evidence rules. It calls the API itself, without the brand's system prompt (a brand at its onboarding has no kit yet); snapshot `scan-write`. |
| `design.js` | vetto-brand | The Design MCP's three calls (`lib/design-engine.js`, 7 Dec 2026): the review of a web page, the plan of changes, the blind critic of the finished mock, built from the `brand-design` gates that fit a page. It calls the API itself, without the brand's system prompt, with screenshots as images; snapshots `design-review`, `design-plan`, `design-plan-bold-revision`, `design-critic`. |
| `../kb-pick.js` | shared (announce first) | Claude picking the ADC notes for a step of the campaign room (`kb.forCampaign`; content only with `ENGINE_KB_PICK=all`). It calls the API itself, without the brand's system prompt; snapshot `kb-pick`. |

Each prompt's demo answer sits next to it, in the same file.

## How to change a prompt
1. Change it in your own file. Import from `shared.js`, `brand.js` and `../claude/client.js`; do not copy their text.
2. A change to `shared.js` or `brand.js` reaches other agents' prompts: write it on your board first, and on theirs.
3. Run `npm test`. `test/prompts-snapshot.test.js` keeps every prompt exactly as sent, in `test/snapshots/prompts/`.
   When you meant to change a prompt, run `npm run test:snapshots` and read the diff of `test/snapshots/` before you
   commit. The diff goes in the PR, so the prompt change is reviewed like code.
4. A new prompt gets a case in `test/prompts-snapshot.test.js`.

New code may import from these files directly. `lib/claude.js` keeps the old names, so older imports keep working.
