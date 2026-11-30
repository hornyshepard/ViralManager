# Naaf, run through the brand design filter (26 Nov 2026)

A before/after test. The "before" is the Naaf identity made earlier the same day from the Dear Designers episode
(`../dear-designers/`, Figma STUDY > Prosus, Naaf row at y 4300). The "after" is a new round of 3 options made through
the 8 gates of `.agents/skills/brand-design-filter`. Naaf is an invented brand: all data is example data.

## Before: the old Naaf through Gate 7 (checklist)

Renders: `old/*.png`.

| Check | Result | What |
|---|---|---|
| Idea from the subject | pass | Spokes = repairs today, colour = frame paint fixed most this week. Good, from the episode's conclusions. |
| **Default pick (Gate 2)** | **fail** | The typical bike-service logo, per the ui-ux-pro-max baseline: bold modern sans, a wheel, red/blue. Round letters turned into wheels is the first idea anyone has for a bike brand. |
| **Name's meaning** | **miss** | *Naaf* means **hub** in Dutch, yet the mark draws the whole wheel. The meaning of the name was left unused. |
| Overused font | fail | Instrument Sans Bold everywhere, one weight; it is on impeccable's overused list. No type contrast. |
| Label above a headline | fail | Poster opens with a small uppercase line "NAAF · BIKE REPAIR KIOSKS · AMSTERDAM" above the mark. |
| Small size | weak | 36 spokes inside the a's read as a sunburst or an eye at poster size and turn into a grey dot at icon size. Only the story (one big a) reads as a wheel. |
| Same-size cards | fail | The six-kiosk board is a 2×3 grid of identical rounded cards. |
| Repeated message | weak | The repair count is said twice on each card (spokes and text). |
| One word alone | fail | Story: "lunch." alone on the last line; "booking." alone in the body. |
| Composition | weak | Poster: a dead band between mark and headline; everything left-aligned by habit. Story: the bottom quarter is empty. |
| Colour | pass/weak | The rule is good (frame paint), but it is drawn as flat stock colours with no sign of paint. |
| Facts | pass | Example data is marked. |
| Licences | pass | Vector and type only. |

**In short:** the reasoning behind the system was good, but the form was the category default (wheel plus bold
sans), and the name's own meaning was not used.

## After: the 8 gates

### Gate 1. Brief
Naaf: six walk-in bike repair kiosks in Amsterdam, about 20 minutes a repair, no booking, open 7:00 to 21:00
(invented). Pieces to compare like for like: a 4:5 poster and the repair tag that hangs on the fixed bike. The viewer
must remember one thing: **you walk in with a broken bike and ride out the same morning.** No real brand assets exist.

### Gate 2. Anti-default
- **The default here:** a wheel or a gear made from the letters, a bold geometric sans, red/blue/black, speed lines
  (ui-ux-pro-max baseline: "bold modern sans-serif", symbols "wheel, speed lines", colours #DC2626 #3B82F6 #000000).
  The old Naaf sits right on it.
- Avoid: Instrument Sans and Inter, a label above the headline, same-size cards, a sunburst.
- Seed (antialgorithm, `seed.py visual --keep region=Netherlands`): **e-ink display**, the method's own colours,
  low and off-centre layout, letters built from the subject, verb *stack*, scale *two rivals*, the industrial edge
  of town.

### Gate 3. Real examples (design library)
`feed.py search --tags logo` and `--text identity`:
- **Fluttuo (Sublimio):** let the name's meaning set the form. → Option A: *naaf* = hub, so the mark is the hub,
  not the wheel.
- **Nuvion (Verve):** flip a familiar picture so the belief can be seen. → Option B: in the Netherlands you fix a flat
  with the bike **upside down**, on its saddle and bars. The brand is the upside-down bike.
- **Lebara (Verve):** a dial with named levels. Not used for a single option; noted for the next round.
- The library holds only 3 projects for now, so Gate 3 is thin. It gets better every weekday.

### Gate 4. Craft rules
- 4:5 feed poster 1080×1350: keep the text inside a 72 px margin, nothing important in the bottom 120 px (the
  caption overlay on some feeds).
- Logo rules (ui-ux-pro-max `logo-design.md`): the mark must read in one colour and at 24 px.
- Impeccable craft floor: a clear size step between headline and body, no straggler, one authored moment, no
  decoration without a job.

### Gate 5. Materials
- Fonts that land as live text in Figma (memory `figma-designagent-bridge-quirks`): **DIN Condensed Bold**
  (engineering parts, Dutch workshop signage), **Futura Condensed ExtraBold**, **Courier Prime** (repair tickets),
  **Menlo** (e-ink data). No Instrument Sans.
- Colours from the place, not from a palette tool:
  - A: hub aluminium and the frame-paint idea kept from before;
  - B: Amsterdam's red cycle-path asphalt with white road-marking paint;
  - C: e-ink greys.
- No photos, no icons from libraries, nothing paid. See `sources.md`.

### Gate 6. Build
`build.py` writes 3 options × (4:5 poster + repair tag) and a header board as SVG with live text, plus Chrome renders
in `preview/` with the real fonts. Figma: see the end of this file.

| Option | Idea | Poster | Tag |
|---|---|---|---|
| **A · Hub (safe)** | *naaf* = hub. The mark is a hub seen from the side, with the word on the barrel. Holes with a spoke = bikes fixed today (17 of 24). | Aluminium ground, ink hub, oxblood holes, spokes running to the edges. | Ink tag: "Fixed. You filled hole 17 today." |
| **B · Upside down** | You fix a Dutch flat with the bike on its saddle and bars. The brand is that picture, painted like a road marking. | Red cycle-path asphalt, white road paint, "NAAF" as lane text. | The same bike upright again: "Back on its wheels." |
| **C · Kiosk board** | The kiosk's own e-ink board: two kiosks as rivals, letters made of tyre rings, the last screen ghosting through. | "WEST 36 / OOST 23", "Oost is behind. Bring it your flat." | A reusable e-ink label, with the last bike's text faintly underneath. |

### Gate 7. Checks (`checklist.md`)
| Check | A | B | C |
|---|---|---|---|
| One job in two seconds | pass | pass | pass (the rivalry needs a second look) |
| Default avoided | pass | pass | pass |
| Small size (mark at 64 px) | pass: reads as a word in brackets | pass: the bike pictogram | weak: the dot-matrix wordmark blurs under 80 px |
| Contrast | pass | pass (white on red, about 5:1) | pass for ink; the grey note is intentionally quiet |
| Label above a headline | none | none | the "NAAF KIOSK BOARD" status line sits at the top of the screen, far from the headline: kept, it is the display's own UI |
| One word alone | none | none | none |
| Overused font | none | none | Menlo is the display's own type (data), not a costume |
| AI finish | flat vector, but every shape is a real part | grain and road-paint dashes carry the method | dither band and ghosting are the e-ink's own marks |
| Facts | example data marked | marked on the tag only (repair data) | marked |
| Licences | `sources.md` | `sources.md` | `sources.md` |

Note: `antialgorithm/scripts/check.py` renders without these fonts (it falls back to Helvetica), so its "runs off the
edge / covered" warnings are false here; the Chrome renders in `preview/` use the real fonts and show no overflow.

### Gate 8. Veto
Waiting for Dumitru: yes or no with a reason per option, recorded in `picks.json`.

## In Figma (STUDY > Prosus), below the first Naaf round
Header 3740:1431 at (-1500, 13000). Row at y 14120: A poster 3740:1482 (x -1500), A tag 3740:1539 (x -380),
B poster 3740:87 (x 320), B tag 3740:1018 (x 1440), C poster 3740:1607 (x 2140), C tag 3740:2242 (x 3260).
