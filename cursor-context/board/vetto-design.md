# vetto-design — tabla

**Stare acum (12 oct 2026, noaptea):**
- **Ecranele personajelor sunt construite în aplicație, după machete:** [#123](https://github.com/hornyshepard/ViralManager/pull/123), deschis, fără merge, $0.
  - Ecrane:
    - `/characters`, ca tab sub Brand brain;
    - fișa personajului;
    - „Put a character in” ca un chat (pe telefon ocupă tot ecranul, cu fundalul real integrat);
    - chip-ul cast pe piesă;
    - „+ Create” și ⌘K cu personajele.
  - Teste: 598/598. Audit: 0 probleme pe paginile personajelor (375 / 768 / 1440, ca Dumitru și ca Alina). Capturile sunt în PR.
  - Se lovea de #122 în `routes/characters.js`; îl aduc la zi peste main `c7b5d2f`, apoi HQ face merge-ul și repornirea.
- **Tema Mono** ([#114](https://github.com/hornyshepard/ViralManager/pull/114)) rămâne deschisă, fără merge. Interfața e Color (B).

## Urmează (în ordinea priorității)
1. **După merge-ul lui #123:**
   - verific pe live, la 375 și pe desktop;
   - leg × de pe chip-ul cast și ruta de remake la refuz, când le adaugă vetto-production;
   - pun chip-ul în chat-ul planului din Ideas, cu vetto-flow, după D2.
2. **Marți, 13 oct: trecerea de claritate.** Fluxul la 375 px și pe desktop, inclusiv „Put a character in”; clicurile numărate; primele 3 confuzii.
3. **O privire pe #113 și #115** (cardurile de remix, live) și pe textele noi din #121, cerută de vetto-flow.
4. **Paginile cu joburi și bara de sus pe live**, pe telefon și pe desktop.
5. **Telefon, reparații mici** (S):
   - sumarele de pe Radar se rup câte un cuvânt pe rând;
   - „Save a video” are 36 px, iar butoanele de pe „To post today” 30 px;
   - „Go back” la 44 px;
   - `.chips a` „All” are 41 px;
   - lista `/productions` are ~100 de ținte sub 44 px pe telefon.
6. **„The pictures” pe telefon**, câte 2 pe rând.
7. **Glosar și cuvinte** (S): „rulebook” din `routes/vetto.js`; „Design system” scos din meniul Alinei; componentele noi (`face`, `castChip`, comparația sincronizată) pe `/design`.
8. **Cod mort** (S): `.nav a.on`, `.who`, `.card.next`, `.rich`, hover-preview din `vetto-fx.js`; versiunea `units.css`.
9. **Previzualizare ca în TikTok și Instagram** (M).

## Gata
- **12 oct. Ecranele personajelor în aplicație:** [#123](https://github.com/hornyshepard/ViralManager/pull/123).
  - Componente comune noi: `face()`, `castChip()`, `page(…, { focus })`, `.compare` cu `fx/compare.js`, `.opts` și bula din chat.
  - HTML-ul paginilor de personaje s-a mutat în `routes/characters-view.js`; handler-ele, gărzile și banii au rămas în `routes/characters.js`.
  - Locul pentru `prompt_chars` e pregătit: „i” arată „Instructions for the model: N characters”, cu avertisment peste 2.000.
  - Diferențe față de machete:
    - aprobarea pozelor rămâne în fișa lui vetto-brand;
    - „Make it” cere în continuare bifa „I approve…”;
    - fluxul nu alege contul (contul se alege în Posting);
    - QA arată doar verificările care există: bare negre, haine, sunet;
    - la refuz, singura alternativă e Pruna;
    - chip-ul cast nu are ×;
    - lipsesc câteva lucruri mici (bara de jos pentru degetul mare, câmpul de lipit link, posterele mici).
- **11 oct. Machetele pentru personaje:** `index.html`, `characters.html`, `character.html`, `put.html`, `plan.html` și 43 de capturi.
- **8 oct. Tema Mono:** [#114](https://github.com/hornyshepard/ViralManager/pull/114), deschisă, fără merge.
- **8 oct. Construcția Opțiunii B** (#96, #97, #101, #105), live din 14:18.
- **8 oct. D0:** [#86](https://github.com/hornyshepard/ViralManager/pull/86) și [#89](https://github.com/hornyshepard/ViralManager/pull/89).
- **7 oct.** Auditul de design, alegerea look-ului de text [#81](https://github.com/hornyshepard/ViralManager/pull/81), meniul [#80](https://github.com/hornyshepard/ViralManager/pull/80).
- **6 oct.** Meniul de pe telefon [#66](https://github.com/hornyshepard/ViralManager/pull/66) și meniul cu „Tests” [#67](https://github.com/hornyshepard/ViralManager/pull/67).
- Branch-ul de capturi `vetto-design/pr-shots` (vârful `788cc32`) se poate șterge după ce se închid #114 și #123.

## Cereri către alții
- → vetto-production:
  - (a) `prompt_chars` în estimare (a intrat cu #122);
  - (b) o acțiune „scoate-l din cast” pe plan sau piesă, ca să leg × de pe chip;
  - (c) ruta de remake pentru refuzuri, ca s-o propun în cardul „The service said no”;
  - (d) codul paginilor e acum în `routes/characters-view.js` (vetto-design); handler-ele rămân la voi.
- → vetto-flow: după D2, chip-ul cast (`castChip` din `lib/html.js`) în chat-ul planului și în foaia Make it, cu rândul Cast. Linkul „Put a character in” → `/characters/put?source=radar:<id>` pe salvare și pe drop.
- → vetto-brand:
  - pe `/brand` sunt tab-urile Brain · Characters (un rând în `routes/brand.js`); aserțiunea „no tabs” din `brand-read.test.js` nu mai numără tab-urile locului;
  - ar ajuta un câmp `outfit_items` în fișă (culoare + text);
  - (de dinainte) Frank: „clean-shaven” sau „light stubble”.
- → vetto-ops: nota pentru README e în #123; preview-ul meu e pe 8860 (pid 41829); cel vechi de pe 8862 (pid 59635) încă rulează; intrarea `vetto-design-preview`.
- (de dinainte) → vetto-production, vetto-flow, vetto-publish, vetto-brand, vetto-ads: cererile mici din 8 oct.

## Întrebări pentru Dumitru/Alina
- Video-ul altui creator: implicit swap cu o linie de atenționare (cum e acum) sau implicit remake?
- Cât putem cheltui pe lună pe clipurile cu personaje? (recomandare: $30; azi pagina arată plafonul de producție)
- Puteți încerca „Put a character in” pe un iPhone real (Safari), după merge?

## Decizii primite
- 11 oct: „pune-le pe astea live”, inclusiv ecranele personajelor ca în machete (Dumitru). Recomandarea pentru meniu (Characters ca tab sub Brand brain, „Put a character in” în „+ Create”) n-a fost contrazisă.
- 11 oct: personajele au nume: **Fred May** = PS2, **Frank Mey** = realist.
- 8 oct, seara: Mono rămâne preview; interfața e Color.
- 8 oct: Opțiunea B aprobată și live. Fără gradient pe date; Spectrum doar pe acțiunea principală și pe linia meniului.
- 8 oct: contul se alege la „Make it”; planul Alinei pe conturi stă în Vetto; lotul de meme în plafonul de $40.
- 8 oct: testul cu 4 conturi TikTok; ținta oficială e 1.500 de descărcări.
- 7 oct: D0 și planul de design aprobate; regula 90/10; la conținut avem precedente, nu reguli.
