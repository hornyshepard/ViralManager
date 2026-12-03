# Faza 1: diferențele dintre copiile skill-urilor și ce am păstrat

3 dec 2026, branch `claude/skills-single-source-dd77fb` (din main `cf3cb5b`).
Regula: la fiecare schimbare câștigă fișierul mai nou; nicio regulă nu se pierde.
Cele 4 skill-uri de research (reverse-engineer-marketing, market-research, audience-avatars, audience-profile)
nu sunt atinse: le face sesiunea de research.

Trei locuri comparate:
- **main** = `.agents/skills` pe origin/main;
- **checkout** = `~/Downloads/ViralManager/.agents/skills` (branch vechi `claude/feedme-accounts-numbers`, foldere netrackuite);
- **plugin** = `~/Projects/vetto-creative/skills`.

Am verificat și cele 9 worktree-uri care au brand-design-filter și vetto-studio: toate sunt identice cu main.

## 1. Skill-uri care erau doar pe Mac → intră pe main (copia din checkout, neschimbată)

| Skill | Fișiere | Cel mai nou fișier |
|---|---|---|
| ad-ladder | 46 | 1 dec 11:39 |
| aesthetic-lab | 9 | 1 dec 14:42 |
| reverse-copy-identity | 20 | 1 dec 11:05 |
| reverse-visual-identity | 27 | 2 dec 15:48 |
| story-placement | 9 | 2 dec 18:17 |
| trend-jacking | 9 | 3 dec 14:50 |

Singura schimbare: descrierea (frontmatter) scurtată sub 1024 de caractere la trei din ele, ca s-o încarce Claude
întreagă; am scos doar exemple din liste, toate frazele-declanșator au rămas:
- aesthetic-lab 1074 → 1021 (am scos 3 din cele 5 exemple de estetici și „cute”);
- reverse-copy-identity 1169 → 999 (lista de trăsături și de surse spusă mai scurt);
- reverse-visual-identity 1224 → 1018 (lista de surse, „Not for…” spus mai scurt).

## 2. Skill-uri care erau doar în plugin → intră pe main (copia din plugin, neschimbată)

video-clone (1 fișier), video-study (4), website-from-brief (4).

new-person-remake rămâne în repo-ul lui, `~/Projects/new-person-remake` (neatins). Cum ajunge la Claude și în plugin:
- `~/.claude/skills/new-person-remake` → link spre `~/Projects/new-person-remake` (cum e acum; `skills-sync.sh link` nu-l atinge, pentru că nu e pe main);
- în plugin, `tools/skills-sync.sh plugin` îl copiază din `~/Projects/new-person-remake`, fără `.git`, `config.json`, `out/`, `jobs/`.

## 3. brand-design-filter: checkout vs main → **checkout câștigă tot** (1 dec, main e din 30 nov)

Copia din checkout doar adaugă; nicio regulă de pe main nu dispare (regulile vechi din Gate 6 sunt toate în textul nou).

| Fișier | Diferență | Păstrat |
|---|---|---|
| SKILL.md, Gate 2 | + „The five looks AI design falls into” (cele 5 capcane) | checkout |
| SKILL.md, Gate 2 | + „Idea first: a moment from the viewer's day” (lecția testului orb, 1 dec) | checkout |
| SKILL.md, Gate 2 | + „Plan first, check it, then build” | checkout |
| SKILL.md, Gate 2 | calea impeccable `new-work.md` → `new-work-world.md` (s-a mutat la update-ul din 1 dec) | checkout |
| SKILL.md, Gate 3 | + „Name the aesthetic, then use it by parts” (CARI, aesthetic-lab) | checkout |
| SKILL.md, Gate 5 | rândul Fonts: Google Fonts CSV → fontpool + ce găzduiește Figma (CSV-ul a rămas în materials.md) | checkout |
| SKILL.md, Gate 5 | + rândul „Period references” (CARI doar ca referință) | checkout |
| SKILL.md, Gate 5 | + „Fonts: choose wide, build with what Figma has” | checkout |
| SKILL.md, Gate 5 | + „Photos: whose, and how many” | checkout |
| SKILL.md, Gate 6 | rescris: Figma MCP oficial = prima rută, DesignAgent = a doua; păstrate: straturi editabile, quirks, 50 ops, clone, loc liber lângă centru 2000 px, numele cadrelor | checkout |
| SKILL.md, Gate 7 | + `accent_only` în `qa/brands/<brand>.json` | checkout |
| SKILL.md, Gate 7 | + „A blind critic before any recommendation” | checkout |
| SKILL.md, Gate 8 | + „Turn the round's corrections into rules” (learn-taste) | checkout |
| checklist.md | + 3 bife: cele 5 look-uri AI, îndrăzneala într-un singur loc, pozele | checkout |
| materials.md | + fontpool MCP | checkout |
| blind-critic.md | fișier nou (doar în checkout) | checkout |
| scripts/ | folder gol în checkout și plugin, inexistent pe main | nimic de păstrat |

## 4. vetto-studio: checkout vs main → **main câștigă tot** (30 nov, checkout e din 18 nov)

Checkout-ul e versiunea veche, fără nimic în plus. Main are în plus verificarea costului în Vetto:
`--brand SLUG`, plafonul brandului verificat înainte de `--go`, costul scris în Vetto după apel
(`system/COST-RECORD.md`, `tools/vetto-cost`), `VETTO_COST=off` doar după un da, swap-ul taxat numărat și când pică
după start. Toate păstrate.

## 5. Copiile din plugin vs main (cele 5 skill-uri) → **unite: textul și regulile de pe main + ce e portabil din plugin**

Plugin-ul (30 nov 18:37) a făcut skill-urile să meargă și pe alt calculator: folderul echipei din `VETTO_HOME` și
cheile din `~/.vetto/config.env`. Main (30 nov 18:46) a adăugat costul în Vetto. Sunt schimbări diferite, așa că le
păstrez pe amândouă.

Unde plugin-ul zicea „`VETTO_HOME`, altfel folderul din care rulezi”, versiunea unită zice „`VETTO_HOME`, altfel
checkout-ul principal de pe Mac-ul lui Dumitru (`~/Downloads/ViralManager`), altfel folderul din care rulezi”. Motivul:
după ce linkurile trec pe copia curată `~/.vetto-skills`, scripturile nu trebuie să scrie date acolo (s-ar pierde la
următorul sync); pe Mac merg exact ca azi, pe alt calculator exact ca în plugin.

| Skill / fișier | Diferență | Păstrat |
|---|---|---|
| antialgorithm/VETTO.md | „Run them from the main checkout” vs „in the team's Vetto folder (VETTO_HOME; vetto_run)” | unit: VETTO_HOME, pe Mac checkout-ul principal, cu MCP `vetto_run` |
| brand-design-filter/SKILL.md | căile „relative to the Vetto main checkout” vs „to VETTO_HOME” | unit (ca mai sus); restul textului = checkout (punctul 3) |
| brand-design-filter/scripts | folder gol doar în plugin | nimic de păstrat |
| character-swap/SKILL.md | cheia Replicate: `REPLICATE_API_KEY` în `engine/.env` vs `REPLICATE_API_TOKEN` în `~/.vetto/config.env` / `vetto_generate` | unit: amândouă |
| character-swap/scripts/aleph_edit.py, grok_edit.py, replace_video.py, swap_frame.py | ROOT fix pe Mac vs `VETTO_HOME`; cheile doar din `engine/.env` vs `load_env()` (env, `~/.vetto/config.env`, apoi `engine/.env`) | plugin (mai nou), cu fallback pe checkout-ul de pe Mac |
| design-doomscroll/SKILL.md | biblioteca în „main checkout” vs „VETTO_HOME sau DESIGN_FEED_DIR” | unit |
| design-doomscroll/scripts/feed.py | `parents[4]` (repo-ul skill-ului) vs `VETTO_HOME` | plugin, cu fallback pe Mac; `DESIGN_FEED_DIR` câștigă în continuare |
| vetto-studio/SKILL.md | „Run it from the main checkout” vs VETTO_HOME + `~/.vetto/config.env` + `vetto_generate` | unit: amândouă |
| vetto-studio/SKILL.md | regula costului în Vetto (`--brand`, plafon) lipsește din plugin | main (mai nou) |
| vetto-studio/scripts/studio.py | ROOT + `load_env()` din plugin; tot costul în Vetto (`vetto_cost`, `brand_of`, `record(billed=)`, `--brand`) din main | amândouă; `tools/vetto-cost` se caută lângă skill, apoi în folderul echipei |

Pe Mac nu există `~/.vetto/config.env`, deci cheile vin tot din `engine/.env` al checkout-ului principal, ca azi.

Scripturi care au încă calea Mac-ului scrisă direct și merg la fel după mutare (citesc date din checkout-ul principal,
nu scriu în folderul skill-ului), lăsate cum sunt: aesthetic-lab (`blind_test.py`, `check_numbers.py`),
trend-jacking (`sc.mjs`), story-placement (`cold_pack.sh`).

## 6. Mențiuni ale celor 9 agenți arhivați (3 dec)

| Unde | Înainte | Acum |
|---|---|---|
| vetto-content-method/SKILL.md | „do not merge or restart (vetto-ops does)” | „the team does: a PR into main, then Dumitru or Toyesh” |
| vetto-studio/SKILL.md | montaj complet: „the hypit skill, or vetto-production” | „the video-clone skill, or the hypit skill” |
| vetto-studio/SKILL.md | „posting is vetto-publish's” | „posting is the team's (the social MCP, only after their own yes to the plan)” |
| antialgorithm/VETTO.md | „Vetto agents (vetto-studio, vetto-design, vetto-brand…)” | „the vetto-studio agent, brand-design-filter, vetto-studio…” |
| `~/.claude/agents/vetto-studio.md` (în afara repo-ului) | „postarea e a lui vetto-publish, montajul complet al lui vetto-production” | doar propus în PR, neschimbat |
