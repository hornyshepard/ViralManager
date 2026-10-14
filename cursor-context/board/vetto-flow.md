# vetto-flow — tabla

**Stare acum (11 oct 2026, seara):**
- **#121 (D2 „3 remixuri automat”) e gata, fără merge.** 598/598, $0. Așteaptă merge-ul și repornirea de la HQ, în lotul cu reparația de tăieturi (vetto-production) și ecranele personajelor (vetto-design).
- Planul automat aprobat pe 7 oct nu a fost construit niciodată: pe main nu exista nimic de înlocuit, iar baza live are 0 apeluri `remix`. #121 face direct remixurile automate.
- Live din 8 oct: Opțiunea B (#100, #104, #110), #94, #95, #113, #115.

## Urmează (în ordinea priorității)
1. După #121: pun în `REMIX_USD` media reală a sarcinii `remix`. Verific dacă plafonul de 20 pe zi se potrivește cu ritmul salvărilor (maximul a fost 23, pe 1 oct).
2. D2: o singură pagină pe idee (`/radar/:id` intră în `/ideas/:id`) (L).
3. Now pe persoană și rândul de seară (ideile 2 și 5) (M).
4. Garda pentru Dublura: aceeași filmare pe două conturi trebuie să difere (S).
5. Filmările brute ale Alinei direct în Vetto, gata de editat (cererea din PLAN-CONTURI, termen 14 oct). Întâi verific ce există deja (#91 /footage).

## Gata
- **11 oct, seara: D2 „3 remixuri automat”** [#121](https://github.com/hornyshepard/ViralManager/pull/121) (Dumitru: „da” pe 8 oct, „pune-le pe astea live” pe 11 oct):
  - fiecare salvare nouă primește singură 3 remixuri după analiză (~$0,05); planul vine doar la Use;
  - gardele: cheia, comutatorul `ENGINE_AUTO_REMIX`, plafonul de 20 pe zi (`ENGINE_AUTO_REMIX_DAY`); nimic pentru salvările arhivate, adaptate, dubluri, studii și „Adapt this ad”; un singur set pe salvare;
  - textele: Now („Pick a remix · N”), Ideas (Reading it → Remixing → 3 remixes), pagina ideii, pagina salvării;
  - „Needs you”: remixuri oprite și salvări peste plafon;
  - după merge: nimic de rulat (coloanele `remix_sets.auto` și `radar_items.auto_remix` se creează singure); salvările vechi nu primesc remixuri.
- **8 oct, seara: motorul de originalitate** (după ședința cu Marino; Dumitru: „da, începe 1, 2, 3”), live din 17:10:
  - [#113](https://github.com/hornyshepard/ViralManager/pull/113): 3 remixuri pe idee; cu Use, planul se salvează singur; Try again pornește de la o notă;
  - [#115](https://github.com/hornyshepard/ViralManager/pull/115): etichetele Fresh / Common / Everyone's doing it, cu dovada; „Use anyway”.
- **8 oct:** Opțiunea B: Ideas [#100](https://github.com/hornyshepard/ViralManager/pull/100), pagina ideii [#104](https://github.com/hornyshepard/ViralManager/pull/104), Now [#110](https://github.com/hornyshepard/ViralManager/pull/110). Live din 14:23.
- **8 oct:** contul la „Make it” [#94](https://github.com/hornyshepard/ViralManager/pull/94) și starea „pictures” [#95](https://github.com/hornyshepard/ViralManager/pull/95). Live din 13:59.
- **8 oct:** filmările Alinei [#91](https://github.com/hornyshepard/ViralManager/pull/91), live din 13:28.
- **8 oct:** lista de îmbogățiri (doar propunere); Home reparat [#83](https://github.com/hornyshepard/ViralManager/pull/83); arhivarea salvărilor [#84](https://github.com/hornyshepard/ViralManager/pull/84).
- **7 oct:** auditul de structură.
- **6 oct:** Home arată fluxul de conținut [#68](https://github.com/hornyshepard/ViralManager/pull/68).

## Cereri către alții
- → HQ: merge pentru #121, cu backup și repornire. Nu e nimic de rulat. Oprire fără deploy: `ENGINE_AUTO_REMIX=off`. Apoi de șters `vetto-flow/pr-shots`.
- → vetto-design: o privire pe textele și jetoanele noi din #121 (Ideas: „Remixing”, „3 remixes”, „Remixes stopped”; Now: rândul „Remixes · Waits”).
- → vetto-brand: dacă se schimbă numele persoanelor din ICP, de actualizat `PERSONAS` în `lib/remix.js`.
- → vetto-ops: un endpoint de stare a joburilor (ideea 10).
- → vetto-ads: `ads.units()` să sară peste salvările arhivate (`lib/ads.js:144`).

## Întrebări pentru Dumitru/Alina
- E bun plafonul de 20 de remixuri automate pe zi (~$1 pe zi, cel mult ~$30 pe lună)? Peste el, salvarea apare la „Needs you” și se poate remixa de mână.
- Salvările din Ads library („Adapt this ad”) să primească și ele remixuri automate? Acum nu primesc, pentru că acolo clicul promite un singur apel plătit (~$0,08).

## Decizii primite
- 11 oct, seara: „pune-le pe astea live”: „3 remixuri automat” se construiește, apoi merge și live, cu teste și backup (de către HQ).
- 8 oct, seara: „da”: planul automat (D2) devine „3 remixuri automat” (~$0,05); planul abia la Use.
- 8 oct, seara: „da, începe 1, 2, 3” (motorul de originalitate, fișa publicului, tema mono), fără merge și fără apeluri plătite.
- 8 oct, 14:18 și 14:23: Opțiunea B e live (Dumitru: „pune pe live”).
- 8 oct, ~13:55: „unește #94 și #95 și pune-le live, rulează scripturile”.
- 8 oct: „da la toate trei, contul se alege înainte”: contul la „Make it”, fișa planului în Vetto, lotul de meme în plafonul de $40.
- 8 oct: testul cu 4 conturi TikTok. Ținta oficială: 1.500 de descărcări (Dumitru, seara).
- 7 oct: planul de design aprobat: 5 locuri plus „+ Create”, plan automat ~$0,07, arhivarea celor 26 de salvări.
