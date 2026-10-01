# Sources

What this slip-box took from each external repository, and where it lives now. All notes are rewritten in our own words for FeedMe. No text was copied from the repositories without a license.

| Repository | License | What we took | Where it lives |
|---|---|---|---|
| [AgriciDaniel/claude-ads](https://github.com/AgriciDaniel/claude-ads) | MIT | The contracts: a pre-registered experiment, a creative brief with hypotheses, a generation manifest (provenance, prompt hash, cost, review state), a change plan (before/after, ceiling, approval, rollback). The guardrails: observation before diagnosis, fatigue only from time series, no fabricated UGC. | [[question-hypothesis]], [[refine-fatigue]], [[refine-budget]], [[create-claims]], `production/statics/generate.py` (manifest) |
| [zubair-trabzada/ai-ads-claude](https://github.com/zubair-trabzada/ai-ads-claude) | MIT | The video script matrix (frameworks × durations, words per second, beat timing), the seven hook tests, the fatigue thresholds, the scale/cut/pause budget rules. | [[create-script-budget]], [[create-script-frameworks]], [[create-hook-tests]], [[refine-fatigue]], [[refine-budget]] |
| [ysntony/tiktok-ads-mcp](https://github.com/ysntony/tiktok-ads-mcp) | MIT | The six read calls of the TikTok Business API (accounts, campaigns, ad groups, ads, reports). Read-only, so writes are ours to build. | Not in this folder. Planned as `engine/lib/tiktok-ads.js` for paid metrics. |
| [irinabuht12-oss/marketing-skills](https://github.com/irinabuht12-oss/marketing-skills) | "MIT" declared, no license file | The sample-size formula for A/B tests, the rule "change one or two elements and keep what won", the naming and UTM convention, the competitor tag taxonomy, the weekly review shape. Its plugin is **not** installed: it connects a vendor MCP server that would read ad accounts. | [[question-sample-size]], [[refine-iterate]], [[connect-naming]], [[capture-market-scan]], [[connect-learnings]] |
| [realkimbarrett/advertising-skills](https://github.com/realkimbarrett/advertising-skills) | "MIT" declared, no license file | The tag vocabularies: angle types, hook types, awareness stages, and the rule that awareness decides what a message may say. | [[create-angles]], [[create-hook-types]], [[explain-awareness]] |
| [tenfoldmarc/meta-ads-generator-skill](https://github.com/tenfoldmarc/meta-ads-generator-skill) | No license | Ideas only, reimplemented: approval before any paid generation, pillars grounded in verbatim quotes, pillars scored by emotional charge × how little competitors cover them, text typeset locally instead of generated. | [[capture-verbatim]], [[question-pillars]], `production/statics/` |
| [artemnovitckii/content-skills](https://github.com/artemnovitckii/content-skills) | MIT | The four hook killers with quoted evidence and the believable A-against-B contrast; beats joined by "but" and "so" with the last beat written first and four lens moves; the dead openers, empty "POV:", hollow "not X, it's Y" and bait lists. Not taken: dumbify (nothing to simplify in an 8-second skit) and voice-dna (planned for the Brand brain's Voice rule). | [[create-hook-killers]], [[create-story-beats]], [[create-language-qa]], `engine/lib/copylint.js` |
| [artemnovitckii/creator-lab](https://github.com/artemnovitckii/creator-lab) | MIT | The "script anatomy": one controlled label per dimension with "unclear" and a confidence, labels given before the numbers are joined, beat roles, and the research view (medians with sample sizes, unknown stays unknown, young posts left out). Adapted to short-form brand content; the hook, angle, awareness and framework lists stay ours. | `engine/lib/anatomy.js`, `engine/lib/patterns.js`, Radar → Patterns |
| [Spyglass](https://app.spyglass.so) (MCP) | Service | Live ad and organic creative research. The first NL scan is summarised in [[capture-market-scan]]. | [[capture-market-scan]] |

Left out on purpose:
- Google Search, SEO, B2B, LinkedIn and landing-page skills, because they do not fit a short-video loop.
- Release and eval machinery.
- Benchmarks without a source.
- PDF report generators.
