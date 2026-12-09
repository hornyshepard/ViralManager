# Vetto

Vetto is a **taste suite**: with skills and agents ordered into one system, it helps one person do the job of a social media manager, a GTM engineer and a brand manager, for any brand. It asks before it makes, shows every step and its cost, and the person approves each stage; nothing is paid, posted or launched on its own. Everything done in Claude or through the MCP lands in Vetto, so the results are in one place.

The app is ordered in seven spaces: **Hub** (everything in one place), **Core** (who are we?), **Lens** (what does our audience already see?), **Studio** (what are we making?), **Signal** (did it work?), **Stage** (how do we make it bigger?) and **Atlas** (where does it all sit?).

Read [VETTO.md](VETTO.md) first: what Vetto is, its method, its words and the order of work. Coding agents then read [AGENTS.md](AGENTS.md).

## Repository map

| Path | What it is | Start here |
|---|---|---|
| `engine/` | The Vetto web app (the seven spaces), its API and its tests; it runs on Cloudflare | [engine/README.md](engine/README.md) |
| `creative/` | The creative slip-box: the atomic notes the engine and agents write with | [creative/00-index.md](creative/00-index.md) |
| `cloudflare/`, `Dockerfile` | The engine on Cloudflare: one Container behind a Worker, data on R2 | [system/CLOUDFLARE.md](system/CLOUDFLARE.md) |
| `system/` | Specs: Cloudflare, deploy, content brain, brand brain, characters | [system/CLOUDFLARE.md](system/CLOUDFLARE.md) |
| `tools/vetto-mcp/` | The Vetto MCP: the same engine and data, from Claude or another agent | [tools/vetto-mcp/README.md](tools/vetto-mcp/README.md) |
| `production/hypit/` | Hypit, the video production engine, with the Cloudflare Provider | [production/hypit/README.md](production/hypit/README.md) |
| `.agents/skills/` | Agent workflows: `ad-ladder` (ideas), `vetto-studio` (production), their tools and the marketing skills | [ad-ladder](.agents/skills/ad-ladder/SKILL.md) |

## Creative slip-box

[creative/](creative/00-index.md) holds the rules for ideas, concepts, Iterate ×5, scripts, campaign lines and tests. They are atomic, linked notes, arranged as Capture → Explain → Question → Create → Refine → Connect.
- The engine injects them into every Claude generation and enforces their vocabularies.
- Agents use them through [.agents/skills/ad-ladder/references/craft-notes.md](.agents/skills/ad-ladder/references/craft-notes.md).
- Where each idea came from is in [creative/SOURCES.md](creative/SOURCES.md).

The old video pipeline (`make_videos.py`), the meme research snapshot and the early specs were removed from `main` in Nov 2026. They are kept in git under the tag `feedme-legacy-2026-11`.
