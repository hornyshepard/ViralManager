# Text audit, raw numbers · 8 Oct 2026 · preview 8860 on main 4aee7ae, DB copy of live 11:18, as Dumitru (admin)

Script: `scratchpad/vetto-design/audit-text.js` (same as engine/public/zz-audit.js, temporary).
Words = visible text words (closed <details> excluded). "help" = text in .muted/.meta/.small/small/.lede/.note.
"fold" = words visible on the first screen. fieldWords = words inside visible textareas/inputs (Brand brain).

## Desktop 1440×900
| page | screens | words total | above fold (no nav) | help words | controls words | field words | repeated words | buttons | primaries | chips | images | raw codes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| / (Home) | 2.1 | 314 | 77 | 109 | 11 | 0 | 0 | 2 | 1 | 4 | 0 | InputImageSensitiveContentDetected.PrivacyInformation |
| /brand | 23.1 | 4416 | 166 | 2488 | 162 | 2006 (67 fields) | 1121 | 78 | 2 | 26 | 0 | - |
| /units | 3.6 | 1151 | 211 | 363 | 0 | 0 | 0 | 0 | 0 | 79 | 0 | 4 account handles |
| /radar/72 | 13.1 | 3239 | 306 | 1438 | 452 | 0 | 1360 | 15 | 5 | 47 | 6 | - |
| /units/72 | 10.3 | 1507 | 235 | 927 | 127 | 0 | 33 | 32 | 2 | 26 | 6 | - |
| /productions/23 | 7.5 | 1158 | 1 | 691 | 272 | 6 | 12 | 35 | 3 | 19 | 4 | v_inbox_file, TikTok id |
| /to-post | 6.6 | 1000 | 99 | 466 | 338 | 100 (11) | 163 | 44 | 8 | 0 | 12 | - |
| /downloads | 1.3 | 148 | 100 | 63 | 13 | 0 | 0 | 1 | 1 | 0 | 0 | - |

## Phone 375×812 (touch emulation)
| page | screens | words total | above fold (no nav) | help words | buttons | chips | images |
|---|---|---|---|---|---|---|---|
| / (Home) | 2.9 | 303 | 73 | 109 | 2 | 4 | 0 |
| /brand | 44.8 | 4324 (+2006 in fields) | 113 | 2488 | 78 | 26 | 0 |
| /units | 10.0 | 1140 | 67 | 363 | 0 | 79 | 0 |
| /radar/72 | 23.9 | 3210 | 14 | 1438 | 15 | 47 | 6 |
| /units/72 | 15.2 | 1496 | 89 | 927 | 32 | 26 | 6 |
| /productions/23 | 11.4 | 1141 | 1 | 691 | 35 | 19 | 4 |
| /to-post | 18.4 | 989 (+100 in fields) | 78 | 466 | 44 | 0 | 12 |
| /downloads | 1.7 | 137 | 64 | 63 | 1 | 0 | 0 |

## /radar/patterns (added on HQ's request, 8 Oct ~11:40)
- Desktop: 1.5 screens, 363 words, 193 of them help (63 w note at the end, 33 w summary sentence); 24 controls before the first number (6 sub-tabs + 14 label tabs + 4 selects), plus the top bar.
- Phone: 2.3 screens; the table starts at 552 px (2/3 of the first screen is navigation and lead); table 661 px wide in 375 → side scroll; "n=26" under every number.

## Navigation (desktop top bar + menus, phone sheet), 8 Oct
- Top bar: Radar · Content units · To post today · Downloads · Brand brain · Tests ▾ · Save a video · account ▾.
- Each top item opens a menu of sub-pages with a description line (Radar ▾ 5, Content units ▾ 3, Brand brain ▾ anchors, Tests ▾ 4). Account menu 7.
- Levels before content on /radar/patterns: top bar → Radar sub-tabs (6) → label tabs (14) → filters (4) → table. 4 levels.
- Brand brain: one flat column of 35 anchors, with duplicates ("Caution" ×3, "The pieces" ×3) and opaque names ("Trait 1/2/3").
- Same word, two things: "Download" (Radar sub-tab: download any video without watermark) and "Downloads" (top bar: the app's download numbers). "Saves" is a Radar sub-tab and the Home counter.
- One save has two addresses: /radar/:id and /units/:id.

Biggest blocks, desktop:
- /brand: ICP "Jane, 19, student…" 181 w in one <p>; TOFU 157 w; named formats 132 w; BLOB 126 w.
- /radar/72: lead analysis 114 w; adaptation paragraphs 92 w, 91 w; chat help 78 w (".small").
- /units/72: the same 114 w analysis again (dd); hook brief 83 w.
- /productions/23: "Iterate" card 153 w; "Ad formats" 84 w; cost note 74 w.
- /to-post: each card ~40 w; "Sound: the video keeps its own sound." 7×; "A person picks one in the app." 3×.
- /units: every card has a 25-28 w quoted "why"; 79 chips on 1 screen-ish list, 0 images.
- Home: "Free pick-up #1 …: its video may be ready in Hypit" 35 w; raw provider code on "Error #25".
