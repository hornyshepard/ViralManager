# Model router: plan

9 Dec 2026. One of the ideas Dumitru picked when the freeze was lifted (VETTO.md §14): "a token router that picks the model per task (Haiku, Sonnet, Kling, Seedance…)". This is the plan only. Nothing is built until Dumitru answers the decisions at the end.

The standing rules this follows: quality first (the best model from any provider, a bake-off when unsure, VETTO.md §3.7 and §12); a cost estimate and a person's yes before every paid call; every cost written into Vetto.

## 1. Where the engine picks a model today

Model choices are made in about 15 places, with 4 price tables that do not agree.

**Text (Claude)**, all through `lib/claude/client.js` `ask()`:

| Where | Tasks | Model today |
|---|---|---|
| `config.js` `claude.model` (the default for every `ask()`) | script, rewrite, headlines, ads, overlay, remix, swap, parts, iterate, judge, inspect_image, daily_carousel, cover_directions, brand_suggest, hook_matrix, lines, trend_scan, adapt_chat, **talk** (effort low) | `claude-sonnet-5`, an older Sonnet |
| `config.js` `claude.synthModel` | profile, compare, tensions | `claude-opus-5-5` |
| `prompts/stage.js` (`ENGINE_STAGE_MODEL`) | stage recommendations | the default (`claude-sonnet-5`) |
| `kb-pick.js` | kb_pick | `claude-sonnet-5-5` |
| `textcheck.js` | proofread | `claude-haiku-4-5`: an old Haiku that costs 10× today's |
| `prompts/learning.js` (`routeModel`) | learning_rank | `anthropic/claude-haiku-5.5`, through OpenRouter only |
| `claude/openrouter.js` | **every** text call when `OPENROUTER_API_KEY` is set | `OPENROUTER_MODEL` (Haiku 5.5): one model overrides every choice above |

The guard: `spend.guard('text')` in `ask()` stops a call when the brand is at its cap. Text calls do not stop for a yes; their cost goes into `generations` (with the model) and counts under the cap.

**Pictures, video, voice:**

| Where | What | Model and price today |
|---|---|---|
| `flows.js` `VIDEO_MODELS`, `MODEL_CHOICES`, `offerOf` | the plan's cost stop for videos (C34) | best Seedance 2.0 (0.15 USD/s, not confirmed), cheaper Seedance 2.0 mini (0.09); a character: Kling only (0.168) |
| `flows.js` `MADE_WITH` | what the deep app really uses | Seedance 2.0 mini and Kling. **The pick at the plan's cost stop is not passed on**: the plan says so in words |
| `production.js` `RATES` + `hypit.runtime.json` bindings | Productions (through Hypit) | `seedance-2-mini` 0.09 USD/s, `nano-banana-pro` 0.14 a picture |
| `character-swap.js` `routeFor`, `MODELS`, `RATES` | swaps | photo → Nano Banana; no real person → Seedance mini **at 0.182 USD/s** (measured with a video as input); real person → Kling V3 Omni 0.168 (Pruna animate/replace as choices) |
| `production/hypit/.../gate.js` `estimateUsd` | Hypit's own money gate | Seedance mini/fast/2.0 per s at 720p/480p, Nano Banana 0.15 (4K 0.30), TTS per character |
| `images.js` | carousel and cover pictures | `black-forest-labs/flux-3-image-klein` through OpenRouter |
| `voice.js`, `real-background.js` | voice, background cut-out | `inworld/tts-2`, `bria/v-rmbg-3.0` |

**Prices that disagree or are missing** (to fix in the one table):
- Seedance mini is 0.09 in three places and 0.182 in the swap. Both may be right: the price depends on the input (text or picture → video vs video → video). The table must price by input, not by model alone.
- Seedance 2.0's 0.15 USD/s is not on its Cloudflare page in any of the three places that use it.
- `trace.js` `PRICES` has no `claude-haiku-5-5` or `claude-fable-5-2` (a call on them would count at the highest rate), and lists Sonnet 5.5's cache read at 0.20 where Anthropic's list says 0.10.

## 2. One router module

New file `engine/lib/router.js`, plus `engine/lib/models.js`, the one model and price table.

```
route(task, { brand, qty, seconds, input, pick }) →
  { model, provider, usd, unit, confirmed, why, source, alternatives: [ {model, usd, why, confirmed} ] }
```

- **task in**: one of the task kinds below (`text.write`, `video.from_brief`, …), with what sets the price: how many, how many seconds, what goes in (text, a picture, a video, a real person).
- **out**: the model, the price estimate (and whether that price is confirmed on the provider's page), the reason in one plain sentence, where the choice came from (`source`: `default`, `bakeoff`, `brand`, `person`, `env`), and the cheaper or other choices with their price and why.
- `models.js` holds each model once: id, provider (Anthropic, Cloudflare, Replicate, OpenRouter), unit (tokens, second, picture, character), rate per input kind, confirmed yes/no, the source of the price and the date read. `trace.js PRICES`, `flows.js VIDEO_MODELS`, `production.js RATES`, `character-swap.js RATES` and `voice.js RATE` read from it. Hypit's `gate.js` is a separate package: it gets a copy checked by a test that fails when the two differ.
- The router never calls a model and never spends. It only answers "which model, how much, why". The guard (`spend.guard`) stays where it is and is still asked before every call.

## 3. Task kinds and default models

Text has three tiers. "Quality first" means the right model for the job: proofreading does not get better on Opus, a brand profile does. A task moves to a cheaper tier only after a bake-off shows the same quality.

| Task kind | What | Default proposed | Today |
|---|---|---|---|
| `text.check` | proofread, kb_pick, learning_rank, judge, inspect_image (sorting, checking, classing) | **Haiku 5.5** | Haiku 4.5 / Sonnet 5.5 / Sonnet 5 |
| `text.talk` | the talk on Start, each turn (effort low) | **Sonnet 5.5** | Sonnet 5 |
| `text.write` | script, rewrite, headlines, ads, overlay, remix, hooks, carousel words, lines, adapt_chat | **Sonnet 5.5** | Sonnet 5 |
| `text.think` | profile, compare, tensions, campaign_diverge/converge, analysis, store_audit, stage recommendations | **Opus 5.5** | Opus 5.5 for 3 of them, Sonnet 5 for the rest |
| `text.top` | only when a bake-off or the person asks | Fable 5.2 (8/40 USD per million tokens, 2× Opus) | not used |
| `image.picture` | a static, a frame, a swap photo | Nano Banana Pro | same |
| `image.carousel` | carousel and cover pictures | Flux 3 Klein (OpenRouter) | same |
| `video.from_brief` | a video from words or pictures | Seedance 2.0 best, Seedance 2.0 mini cheaper | Seedance mini only |
| `video.swap_real` | our character in a clip with a real person | Kling V3 Omni; Pruna animate/replace as choices | same |
| `video.swap_other` | our character in a game or animation clip | Seedance 2.0 mini with the video as input | same |
| `voice` | spoken lines | Inworld TTS-2; ElevenLabs v3 as a choice | Inworld only |
| `cutout` | background cut-out | Bria RMBG 3.0 | same |

Prices from Anthropic's list (Nov 2026), USD per million tokens in/out: Haiku 5.5 0.10/0.50, Sonnet 5.5 2/10, Opus 5.5 4/20, Fable 5.2 8/40. A talk turn on Sonnet 5.5 is about 0.01-0.03 USD.

## 4. How the person sees the choice and changes it

C34 already shows two Seedance prices at a plan's cost stop. That becomes the rule for every paid step, from `route().alternatives`:

- **The cost stop** (plan, Productions, character page, Studio): "Vetto recommends *Seedance 2.0*, 0.15 USD a second (price not confirmed): about 3.60 USD, *the most detail and the steadiest motion*. Cheaper: *Seedance 2.0 mini*, about 2.16 USD, *less detail, simpler motion*; 1.44 USD less. You pick." The best first, at most two others, never picked for the person.
- **The pick is passed on**: what the person picked at the stop is the model the deep app makes it with. Today's sentence "your pick is not passed on yet" goes away once each maker takes a model.
- **Text calls do not stop for a yes** (they are cents, under the cap, as today). Their model is shown in the trace and the spend list ("Sonnet 5.5, 0.02 USD, why"). A brand owner can change a text tier in Stage → Spend ("models" setting), recorded as a decision with their words.
- Every pick that is not the recommended one goes into the decision log with its reason (as `flow_model` does today), so the taste log learns which brands choose cheaper and why.

## 5. How a bake-off is recorded

When it is unclear which model is best for a task, the same input goes to 2-3 models, side by side, and a person picks. The judge blind test (`judge-run.js`, rho against real views) is the precedent.

- New table `model_bakeoffs`: brand, task kind, the input (or a link to it), each candidate's model, output (text or file link) and cost, who judged (a person, or a judge model with its score), the winner, the person's words, date.
- A bake-off is paid: its full cost is shown first and waits for a yes (one yes for all candidates), and each candidate's cost is written like any other.
- The pick is recorded with `decisions.record` (about `model`). From then on `route()` for that task at that brand returns the winner, with `source: bakeoff` and a link to it.
- A winner at one brand stays at that brand (VETTO.md §12: what Vetto learns at one brand is not used directly at another). Dumitru can promote it to the default for all, by a PR to `models.js`.

## 6. The same in the MCP

- New free tool `vetto_route` {task, qty, seconds, input}: the model, the estimate, why, the choices. Skills (vetto-studio, character-swap, new-person-remake) ask it instead of keeping their own price lines.
- `vetto_spend_check` takes an optional `task` and `model`: with them it works out the estimate itself, so the chat cannot quote a different price from the platform.
- `vetto_cost` and `vetto_piece_cost` take an optional `model` and `task`.
- New tool `vetto_bakeoff` to record a bake-off and its winner (the pick only with the person's own words, as `vetto_decide`).
- Hypit's `gate.js` reads the same rates (section 2).

## 7. What changes in spend records

- `outside_costs` (the chat's costs) and the piece costs get `model`, `task` and `route_source` columns (empty for old rows, nothing deleted).
- `generations` already has `model`; it gets `route_source`.
- Productions and swaps write the model they ran on with their cost.
- The spend report (`vetto_spend`, Stage → Spend) can then say "this month: 31 USD on Seedance 2.0, 4 USD on Sonnet 5.5…" and which choices were cheaper picks.

## 8. Migration with no change on day one

1. **PR 1, the router and the one table.** `router.js` + `models.js`, with defaults equal to today's choices, model by model (Sonnet 5 as the text default, Opus 5.5 for profile/compare/tensions, Sonnet 5.5 for kb_pick, Haiku 4.5 for proofread, Seedance mini in Productions, the swap routes as they are). Nothing calls it yet. A test pins that every task returns today's model and today's price.
2. **PR 2, the callers ask the router.** `client.js`, `kb-pick.js`, `textcheck.js`, `flows.js`, `production.js`, `character-swap.js`, `images.js`, `voice.js` take their model and price from `route()`. Same models, same prices: the test from PR 1 still passes, and so does every existing test. The OpenRouter override stays as it is (`source: env`).
3. **PR 3, records and MCP.** The new columns, `vetto_route`, the optional fields in `vetto_spend_check` / `vetto_cost` / `vetto_piece_cost`. Still no model changes.
4. **PR 4, the cost stop for every paid step, and the pick passed on.** The first change people see.
5. **PR 5, the new defaults** of section 3, only after Dumitru's yes (decision 1), each tier change listed with its price difference.
6. **PR 6, bake-offs** (`model_bakeoffs`, `vetto_bakeoff`, the side-by-side page).
7. **Last: `talk.js`**, after the attachments session's PR on talk.js and the Start pages is merged. Until then talk keeps calling `ask()` with the default, which PR 2 already routes.

Each PR: `npm test` green, the leftover list only shrinks, no paid call, the coordinator tests and merges.

## 9. Test cases

- Every task kind returns a model, a price, a reason and a source; an unknown task throws.
- Day-one snapshot: each task returns today's model and price (PR 1-3).
- Prices: 5 Seedance mini seconds from a picture = 0.45 USD; from a video = 0.91 USD; 10 s Kling = 1.68; one Nano Banana 2K = 0.14; text priced from tokens as `trace.cost` does.
- An unconfirmed price says "not confirmed" in the reason and at the cost stop.
- The cost stop lists the best first, at most two others, each with price and why; a pick outside the offer is refused.
- The picked model is the one the maker runs (a test double for Hypit and Replicate; no paid call).
- A brand's own text tier and a bake-off winner beat the default, at that brand only; another brand still gets the default.
- With `OPENROUTER_API_KEY` set, text routes to the OpenRouter model with `source: env`, as today.
- `spend.guard` is still asked before every paid call; the router never spends.
- The `models.js` rates and Hypit's `gate.js` rates are the same (test fails if not).
- MCP: `vetto_route` and the platform give the same model and price; `vetto_spend_check` with `task` computes the same estimate.
- Spend records carry the model, task and source; old rows read as before.

## 10. Decisions for Dumitru

1. **The new text defaults** (section 3: Haiku 5.5 for checking, Sonnet 5.5 for the talk and writing, Opus 5.5 for thinking). *Recommendation: yes, as PR 5.* Moving Sonnet 5 → Sonnet 5.5 costs the same per token and is the newer model. Proofread moves from Haiku 4.5 to Haiku 5.5, newer and 10× cheaper. The rest of the "thinking" tasks move up to Opus 5.5 (2× Sonnet's price, on few calls).
2. **Fable 5.2 as a default for any task?** *Recommendation: no.* Twice Opus's price; only where a bake-off shows a clear gain, or when the person asks for it.
3. **Who picks a text model?** (a) only Vetto's defaults; (b) the brand owner per tier in Stage → Spend; (c) per call. *Recommendation: (b).* Text calls are cents and stopping every one for a yes would make the talk unusable; the owner can still change the tier, and every change is logged.
4. **Seedance 2.0's unconfirmed 0.15 USD/s.** *Recommendation: keep offering it first, marked "price not confirmed", and confirm it from the first real bill* (one short clip, after your yes for its cost). The alternative, mini first until confirmed, puts cost over quality.
5. **Bake-off winners across brands.** *Recommendation: a winner stays at its brand; you promote it to everyone by a PR.* That keeps VETTO.md §12 (no direct learning across brands) and leaves the call to you.
