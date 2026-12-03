# Test runs

## Dry run 0 · Toqi · 3 Dec 2026 (no paid call, nothing saved in Vetto)

Inputs reused: `research/rem/toqi/` (the reverse-engineer-marketing run of 1 Dec on Vetto scan 6, paid then, 0.06 USD).

| Step | Inputs there? | Result |
|---|---|---|
| 1 Scope | Onboarding: Toqi has no Vetto key on this Mac (`vetto_brands` lists Hongry Royalty, Affiliate, Nine of Cups, Lebkov) | files mode, as the skill says; scope `brand` for the dry run |
| 2 Scan, playbook | scan 6 on staging; a new free scan needs the Toqi key | **stop: a new paid scan (~5-10 US cents) needs a yes; not run.** No `playbook.md` in the old run (it wrote `profile.md`): the next real run writes it from scan 6 |
| 2 Ownership check | strangers already listed (@mytoqi = cannabis brand, vape threads) | goes to `market_brand.strangers` |
| 3 Listing, reviews | `raw/play-reviews-{us,br,gb,nl}.json`, `raw/appstore-*.json` | present; older files are named per country, the script now names Play files per language |
| 4-5 Competitors | none in the old run | not run (web search and App Store search are free; Spyglass needs a yes) |
| 6 Voice | reviews yes; Reddit blocked in both browsers | Reddit goes to `unknowns` with the manual check |
| 7 Demand | no source in Vetto | Trends link for the person to open |
| 9 Save | `merge_research.py` on a block built from the old run | 1.1 KB alone, 45.8 KB with direction 2's Toqi block; Vetto's research rules pass; merge order does not matter; a second save of one direction leaves the other untouched. `vetto_save_stage` not called (no Toqi key, and a test must not write real data) |

Open for the first real run: a brand with a Vetto space (Hongry Royalty has no research saved yet), competitors with
the team's tick, and `vetto_save_stage` checked against the engine's own rules.
