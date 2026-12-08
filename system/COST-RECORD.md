# One cost record

Status: design of 30 Nov 2026 (task S5 of the week plan "Sistemul în ordine"); built for every path in this repository
on 8 Dec 2026 (phase 4, part D: "the money gate closed for every paid path"; Hypit used by hand closed the same day,
after the audit). The list of paths and where each stands is
at the end, under "Every paid path". The three paths in other repositories wait for their own PRs.

## The problem

Money for generation leaves from six places, and each keeps its own log. Vetto's brand cap (`engine/lib/spend.js`)
sees only two of them: the engine's own work and what a Claude chat reports with `vetto_cost`. So the cap can say
"80 of 200 USD" while the Studio, the video engine and the remakes have spent more on the same brand this month.

## The rule

Vetto is the one record. Every path that pays a provider for a brand does two calls to the brand's API:

1. **Before** the paid call, after the person's yes: `POST /api/v1/spend/check {usd}` (MCP: `vetto_spend_check`).
   `allowed: false` stops the call and shows `why` (the brand's cap is reached).
2. **After** it: `POST /api/v1/costs {what, provider, usd, stage?}` (MCP: `vetto_cost`). It lands in `outside_costs`
   (`engine/lib/stages.js addCost`) and counts in `spend.brandMonth()` under the same cap.

The local logs stay: they are the job's detail (which file, which prompt, which take). They are no longer the money
record.

Details every path follows:

- **What it costs.** The provider's real charge when the answer gives it, else the published-rate estimate. A call that
  failed after it started counts at its estimate, as `spend.js` does for builds that gave no video ("may have been
  charged"). A call refused before it ran (HTTP 4xx, no credit) counts 0 and is not written.
- **`what`.** `<path>: <job> <kind> (<model>)`, e.g. `studio: 20261130-frank-window image (google/nano-banana-pro)`.
  `provider` is who was paid: `cloudflare`, `replicate`, `treg`, `openai`, …
- **The brand.** Each job names its brand slug (the `/b/<slug>/` in Vetto's address). No brand, no paid call.
- **The key.** One Vetto key per brand (Signal → Experiments → Claude's key), given as `VETTO_URL` and
  `VETTO_KEYS="slug=key,slug=key"`, the same two variables as the Vetto MCP (`tools/vetto-mcp/README.md`). Scripts on the
  Mac read them from the environment, then from `engine/.env` of the main checkout (git-ignored). Never in a repository.
  Cloudflare Access: the `/api/v1/*` bypass path, or `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`.
- **When Vetto cannot be reached.** The check is not skipped silently: the paid call stops and says so. The person may
  run it anyway with `VETTO_COST=off`; then the cost is written to `~/.vetto/cost-pending.jsonl` and sent later with
  `vetto_cost.py flush`. A failed write after a paid call goes to the same file; the money is never lost from the record.
- **Never twice.** The engine's own paid work is already counted inside Vetto (below, path 1). It must never also call
  `/costs`.

## The six paths

| # | Path | Where it logs today | Under the cap today | Smallest change |
|---|---|---|---|---|
| 1 | **Engine lib** (`engine/lib`: productions and their Hypit builds, `pictures.js`, `images.js`, `character-swap.js`, Claude text, brand scan through treg, trends) | SQLite: `productions`, `spent_builds`, `pictures`, swaps, the generation log | Yes: `spend.guard()` before, `spend.brandMonth()` counts it | None. This is the record. |
| 2 | **Studio** (`.agents/skills/vetto-studio/scripts/studio.py`) | `creative/studio/spend.jsonl` and each `job.json` `calls` | No | **Built.** `--brand` on paid commands (or `brand` in `job.json`, or `VETTO_BRAND`); with `--go` it asks `check` first and writes `record` in `record()`. |
| 3 | **Video engine** (`~/Projects/vetto-video-engine`: `engine/replicate.py run`, `engine/ailook.py make/redo_shot`, `engine/cartoon.py spend()`) | `cartoon.json` `spend` per cartoon; `ailook` returns `paid` to `server.py`; `replicate.py` nothing of its own | No; `server.py` has its own per-job cap (`cap_usd`) | Copy `tools/vetto-cost/vetto_cost.py` into `engine/`. `check` where the page's yes is taken (`server.py` "Say yes to the cost first", `do_ai_video`), `record` inside `cartoon.spend()` and after each `ailook` paid step. The project picks its brand. Alina's repository: her yes first (S3). |
| 4 | **New-person remake** (`~/Projects/new-person-remake/scripts/new_person.py`) | `<job>/manifest-calls.json` (`spent()` sums it) | No | Same helper, called by path from the main checkout (as `studio.py` reads `engine/.env`): `check` at the `--yes` gate, `record` where a call is appended to `manifest-calls.json`. Own repository: Dumitru's yes. |
| 5 | **Hypit by hand** (`hypit` CLI, `production/hypit`) outside the engine (promo films, cartoons) | Nothing but the Cloudflare dashboard | Yes, since 8 Dec 2026 | **Built.** The Cloudflare Provider asks the cap before each call and writes it after (`packages/provider-cloudflare/src/gate.js`, through `vetto_cost.py`); the brand is `VETTO_BRAND` in the Hypit worker's environment. When the engine runs Hypit (the Container, `HYPIT_SPEND=engine`) it is path 1 and the gate stands aside. |
| 6 | **vetto-creative MCP** (`~/Projects/vetto-creative/mcp/generate.mjs`, `vetto_generate`) | `~/Vetto/spend.jsonl` (`VETTO_OUT`) | Half: it already writes `/costs` after a job, but does not check before | Add `POST /spend/check {usd}` at the yes step, before the provider call. Another session is building it: after that session is done. |

The Claude chat itself (Vetto MCP: `vetto_spend_check`, then `vetto_cost`) already follows the rule.

## The helper

`tools/vetto-cost/vetto_cost.py`, Python standard library only, one file so another repository can copy it:

```bash
python3 tools/vetto-cost/vetto_cost.py check --brand hongry-royalty --usd 0.45
python3 tools/vetto-cost/vetto_cost.py record --brand hongry-royalty --usd 0.45 --provider cloudflare --what "studio: … image (google/nano-banana-pro)"
python3 tools/vetto-cost/vetto_cost.py flush      # send what waited in ~/.vetto/cost-pending.jsonl
```

From Python: `import vetto_cost; vetto_cost.check(brand, usd)`, `vetto_cost.record(brand, what, provider, usd)`.

## Later, in the engine (not built)

- A `ref` on `outside_costs` (unique per brand), so a retried write is not counted twice. Today a retry after a lost
  answer can double a line; the `what` text makes it visible in `vetto_spend`.
- A `source` column (studio, video-engine, remake, hypit, creative, chat) so `/stage/spend` can show the month by path.
  Until then the path is the first word of `what`.

## Every paid path (8 Dec 2026, phase 4 part D)

"Before" is the brand's cap asked before the call; "after" is the cost written after it; "failed" is a call that failed
after the provider took it (it may have been billed), counted at its estimate. A call refused before it ran (an HTTP 4xx,
no connection) counts nothing. Test: `engine/test/money-gate.test.js`.

| Path | Provider | Before | After | Failed |
|---|---|---|---|---|
| Engine: Claude text (`lib/claude/client.js` ask and its callers, `kb-pick.js`, `prompts/design.js`, `prompts/stage.js`, `prompts/scan.js`) | Anthropic / OpenRouter | `spend.guard('text')` | `generations` | a timeout, a cut stream, a stream error: written (`trace.billedFailure`). Was lost. |
| Engine: productions and their Hypit builds (`production.js`, voice through `voice.js`) | Cloudflare | `guard('media', estimate)` | `productions`, `spent_builds` | a build with an id counts its estimate |
| Engine: AI pictures (`pictures.js`) | Cloudflare | `guard('media')` | `picture_jobs` | an error with a build id counts |
| Engine: character swaps (`character-swap.js`) | Cloudflare, Replicate (Kling) | `guard('media')` | `character_swaps.calls` | `unknown` counts, `refused` does not |
| Engine: finals and cover drafts (`images.js`) | OpenRouter images | `guard('media', estimate)` | `image_calls` | ok=0 at its estimate |
| Engine: trend scans (`trends.js`) | treg | `guard('trend')` | `trend_scans` | a timeout now counts at the route's most; was 0 |
| Engine: brand scan, paid part (`brand-scan.js`) | treg / Scrape Creators | `guard('trend', planned)` | `brand_scans.cost_usd` | a failed scan keeps what it spent (else its planned most). Was lost. |
| Engine: automatic work (remix, daily set, Shortcut save, recommend) | Anthropic | `standing.take` + the cap | as above | as above |
| Engine: ad launch (`ad-launch.js`) | TikTok Ads | `guardAds(ceiling)` at the launch and now at turn on (was missing) | ad spend counts from the reports | n/a |
| API / MCP: `vetto_spend_check`, `vetto_cost` | any, from the chat | `/spend/check` (now also `kind: ads`) | `outside_costs` | the tool text says: write it, marked "[failed, may be billed]" |
| Skill: `vetto-studio` `studio.py --go` (image, video, swap) | Cloudflare, Replicate | `vetto_cost.check` | `vetto_cost.after` | Cloudflare failures and lost downloads now written; was only Kling |
| Skill: `character-swap` (`swap_frame.py`, `replace_video.py`, `grok_edit.py`, `aleph_edit.py`) | Cloudflare | none: now `vetto_cost.paid` (`_gate.py`), `--brand` required | was none: now written | now written |
| Skill: `ad-ladder` trend study (`study.mjs` through `sc.mjs`) | treg | none: now `vetto_cost.py check --usd <cap>`, `--brand` required | was a local file only: now written | treg bills failed calls too: written, marked failed |
| Hypit by hand (`hypit build` on the Mac: `production/hypit/packages/provider-cloudflare/src/provider.js`, every image, video and voice call) | Cloudflare | none: now `gate.js` runs `vetto_cost.py check` before each call with its estimate (Nano Banana Pro 0.15, 4K 0.30; Seedance per second at its resolution; voice per character). No `VETTO_BRAND`, no key, no Vetto: the call stops and the Build fails with the reason | was none: now `vetto_cost.py record`, `hypit: <need> <kind> (<model>)` | a timeout, a 5xx, an answer without media, a failed download: written at its estimate, marked failed; an HTTP 4xx or no connection: nothing |
| Skill: `brand-design` (aesthetic-lab) | Cloudflare | through `studio.py --brand --go` only | same | same |
| Dev scripts `engine/scripts/kb-eval/` | Anthropic, Cloudflare | none | none | none: a dev tool with no brand, left out on purpose |

Hypit run by the engine (the Container) is the engine's productions row above: `HYPIT_SPEND=engine` (Dockerfile) keeps
the Provider's gate aside there, so a build is never counted twice. Never set it on the Mac for Hypit used by hand. A
local engine copy on the Mac that builds through Hypit must start its worker with `HYPIT_SPEND=engine` (else the gate
asks for a brand). With `concurrency` above 1 in the Hypit profile, two calls may be checked at once and pass the cap
together by one call; the default is 1.

What is left, outside this repository (a later PR each, with their owner's yes):
- `~/Projects/vetto-creative/mcp/generate.mjs` (`vetto_generate`): writes `/costs` after a job, but does not ask
  `/spend/check` before, and a failed job is not written.
- `~/Projects/new-person-remake/scripts/new_person.py`: no check, no record in Vetto (its own `manifest-calls.json`).
- `~/Projects/vetto-video-engine` (`server.py`, `replicate.py`, `ailook.py`, `cartoon.py`): its own per-job cap only.

Still open in the engine (smaller, listed for a later fix): the ads cap counts reported spend only, not the ceilings of
live launches not yet reported; finals and cover drafts check the cap but do not hold their estimate while they run;
the voice build's cost is in a production's estimate but not in its `paid_usd`; the nightly learning, the daily trend
scan and the weekly tensions run under the caps but outside the standing yes.
