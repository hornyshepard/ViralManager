# Test runs

The skill gets better run by run. Earlier runs of the two skills it merges:
- `audience-avatars`: LARP set (26-30 Nov, `research/tiktok-audience/`), three cultures (`research/cultural-fluency/`),
  NL students and LARP (`research/audience-avatars/2026-12-01-*`), Toqi Brazil with the humour layer (2 Dec,
  `research/audience-avatars/2026-12-02-toqi-brasil/`, `research/humour-lab/2026-12-02-v0/`).
- `reverse-engineer-marketing` part 2: Toqi (1 Dec, `research/rem/toqi/`). The audience was readable only through 313
  Google Play reviews, 9 App Store reviews and 19 live Meta ads; the ads aim at working parents (12 of 19), the
  reviewers are WhatsApp-heavy young adults, students, one-person businesses (1 of 169 reviews after the parent ads
  began). Lessons kept: check whose accounts they are first, reviews as a first source for an app, closed doors go to
  "what we do not know", test the aimed-vs-showed-up gap against time.

## Dry run 0 · Toqi · 3 Dec 2026 (no paid call, nothing saved in Vetto)

| Step | Inputs there? | Result |
|---|---|---|
| 2 Direction 1 | `research/rem/toqi/` stands in for `market-brand.json` (ads aimed at, review files, strangers) | enough for a brand run |
| 3-4 Brand pieces | `selection.tsv` of the REM run | `fetch_posts.mjs` skips a01-a20, r01-r04, t01 without network, leaves LinkedIn to read by hand |
| 3-4 Culture posts | Toqi Brazil run (zap, escola, clt, mei) already downloaded | no download needed |
| 8 Check, page | its `avatars.json` | `build_page.py --check`: 0 errors, 1 warning (8 summary lines); `prefill.py` runs |
| 9 Block | `vetto_block.py` | 4 segments, 14 avatars, 8 AI avatars, 44.8 KB; **warns that pain, trigger, where, alternative are empty in all 4 segments** (the old schema had no such fields): fill them before Strategy |
| 9 Merge | `merge_research.py --direction culture-audience` | rules pass, direction 1's part untouched |
| 9 Save | no Toqi key on this Mac | `vetto_save_stage` not called |

No step needed a paid call. Open: a run made from the start with the new segment fields, and the page with an
"aimed at vs showed up" block (today the page builder ignores `aimed_vs_showed_up`; it lives in `profile.md` and
the Vetto block).
