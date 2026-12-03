# ViralManager

FeedMe's content system. It finds what spreads, turns it into original concepts, produces them, publishes, measures and learns. People approve at every gate.

## Repository map

| Path | What it is | Start here |
|---|---|---|
| `engine/` | The FeedMe Engine web app: Radar, Brand brain, Sprints, Gates, Lab, Drops, Learnings, Knowledge | [engine/README.md](engine/README.md) |
| `creative/` | The creative slip-box: the atomic notes the engine and agents write with | [creative/00-index.md](creative/00-index.md) |
| `system/` | Specs: Cloudflare, deploy, content brain, brand brain, characters | [system/CLOUDFLARE.md](system/CLOUDFLARE.md) |
| `production/hypit/` | Hypit, the video production engine, with the Cloudflare Provider | [production/hypit/README.md](production/hypit/README.md) |
| `.agents/skills/` | Agent workflows: one source for the team's skills (`ad-ladder`, `brand-design`, `reverse-brand-identity`, the video and research skills, the marketing skills) | [ad-ladder](.agents/skills/ad-ladder/SKILL.md) |

## Creative slip-box

[creative/](creative/00-index.md) holds the rules for ideas, concepts, Iterate ×5, scripts, campaign lines and tests. They are atomic, linked notes, arranged as Capture → Explain → Question → Create → Refine → Connect.
- The engine injects them into every Claude generation and enforces their vocabularies.
- Agents use them through [ad-ladder's notes kept from feedme-creative](.agents/skills/ad-ladder/examples/feedme-creative-notes.md) (the `feedme-creative` skill was archived on 3 Dec 2026).
- Where each idea came from is in [creative/SOURCES.md](creative/SOURCES.md).

The old video pipeline (`make_videos.py`), the meme research snapshot and the early specs were removed from `main` in Nov 2026. They are kept in git under the tag `feedme-legacy-2026-11`.
