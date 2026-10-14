# vetto-production — tabla

**Stare acum:** 11 oct 2026, noaptea.
- **Reparația pentru clipurile cu tăieturi e gata ca [PR #122](https://github.com/hornyshepard/ViralManager/pull/122)**, cu 599/599 teste. Merge-ul și repornirea le face HQ (Dumitru: „pune-le pe astea live”), în lot cu #121 (vetto-flow) și ecranele personajelor (vetto-design). Construirea a costat $0.
- Pe main și live (`756661e`, din 23:05) sunt: personajele (#116), actorul în planuri (#117), „Put our character in” (#118), rolurile din 11 oct (#119) și fundalul real (#120).

## Gata
- **PR #122: clipuri cu tăieturi, descrierea scurtă, „every person”.** https://github.com/hornyshepard/ViralManager/pull/122
  - Tăieturile se detectează la `prepare`: un salt față de cadrele vecine, nu pragul fix 0,3. Pe GTA: 4,06 / 7,94 / 9,56 s. Pe originalul de 60 s: 17 din 17. Nicio tăietură falsă pe 8 salvări Radar.
  - Câte un apel pe fiecare cadru filmat:
    - Seedance: bucăți ≤10 s, referința ținută pe ultimul cadru până la secundele facturate;
    - Pruna animate: o ancoră pe bucată, fiecare refăcută separat;
    - Pruna replace: un apel pe bucată.
  - Lipirea se face cu sunetul original de la t=0. O bucată sub 1 s se unește cu vecina mai scurtă. Fundalul real nu se oferă la clipurile cu tăieturi.
  - Video-ul primește descrierea scurtă din fișă, ~1.400 de caractere (Fred: 2.879 → 1.367). Nano păstrează fișa completă.
  - Implicit `others: all`.
  - În estimare: bucățile, notele și `prompt_chars`, cu avertisment peste 2.000 de caractere.
  - GTA 10 s: $2,37 (5+4+4 s, minimum 4 s facturate pe bucată). Repetiție gratuită: `scratchpad/vetto-production/game/game-test-cuts.mjs`.
- **PR #120: „Real background”.** Live din 11 oct, 23:05. https://github.com/hornyshepard/ViralManager/pull/120
  - Strada originală rămâne, peste ea vine doar personajul. Întâi o verificare gratuită a camerei.
  - Bria costă $0,0225/s × 2 (11 s = $0,50). Pe Noah: 0 cadre cu persoana originală, pâlpâire 0,20.
- **PR #117, #118, #119: personajele, „Put our character in” și rolurile din 11 oct.** Live din 11 oct, 19:21. Fred și Frank sunt aprobați.
- **Testul plătit pe clipul de joc** (11 oct, rulat de HQ cu da-ul lui Dumitru, $1,82): a ieșit doar pe jumătate.
  - Diagnostic: un singur apel peste 3 tăieturi și un prompt de 2.879 de caractere.
  - Reparat în #122.
- PR #109 (contul la „Make it”): live din 8 oct.
- PR #85, #87, #88: în main.
- PR #82, #76 și Faza 0 (#73-#75): live.

## Urmează (în ordinea priorității)
0. **După merge-ul lui #122:** refacerea testului GTA cu Fred (~$2,37, aceleași 10 s), doar cu un da nou. Ce urmăresc:
   - ținuta după fiecare tăietură;
   - stilul PS2;
   - alinierea bucăților (meciul de mișcare din QA);
   - ultima secundă, cu doi oameni.
1. **Fundal real:** testul plătit cu Fred (`ps2-dance-final.mp4`, 11 s, $0,50), doar cu da. Are nevoie de tunel.
2. Restul testului plătit de la pasul 3 (~$1,03), doar cu da explicit și costul spus înainte, după ce există o filmare proprie:
   - Fred pe un clip propriu de 10 s, cu Pruna: $0,44;
   - Frank pe un clip propriu de 15 s: $0,59.
3. #106 (linia de meme): aștept decizia lui Dumitru.
4. Registrul de rețete v1 (1.3).
5. Editarea de mână (1.7), cu vetto-design.
6. Materialul real implicit (1.4): refac #41 (stock) pe main.
7. Mai multe clipuri proprii într-o piesă (1.9).
8. Mai târziu:
   - ochiul AI pe contact sheet;
   - finalul de brand doar pentru campanii;
   - 4:5 și 1:1 din filmarea curată (vetto-ads);
   - apelurile de personaje mutate în Provider-ul Hypit, când acesta are Pruna și reference video.
9. Cereri mici primite:
   - linkul „înapoi” spre unitate;
   - bifa BLOB cu tooltip;
   - `remove()` să șteargă și `manual_posts`;
   - `relevel.js` fără id-uri să nu ia tot;
   - ordinea pe pagina producției.

## După merge
- #122: fără migrare; datele noi stau în coloanele JSON existente. Swap-urile vechi își detectează tăieturile la „Write the instructions again”.
- `PUBLIC_BASE_URL` pe live trebuie să fie adresa https publică (tunelul), pentru Seedance, bria și Pruna peste 6,5 MB.

## Cereri către alții
- → HQ: merge #122 și repornirea (Dumitru: „pune-le pe astea live”). Nota pentru README e în PR.
- → vetto-design (`routes/characters.js`):
  - afișarea finală a datelor din estimare: `pieces`, `notes`, `prompt_chars` și `prompt_warning`;
  - blocurile de ancoră pe bucăți („Part N”, „Redo the anchor picture of part N”).
  - Liniile mele de acum sunt minime, ca merge-ul să fie ușor.
- → vetto-brand (`system/characters/*/character.json`):
  - opțional, un bloc `video: { face, outfit, style, keep[3], avoid[3] }`; dacă există, codul îl folosește în locul formei scurte calculate;
  - `must_keep` și `never` rămân ordonate după greutate, pentru că video-ul ia primele 3.
- → vetto-flow (`routes/radar.js`, `routes/footage.js`): linkul „Put our character in” pe salvare sau clip, sau `swapPanel(...)` (de dinainte).
- → vetto-publish (`routes/posting.js`): eticheta AI bifată implicit când `p.ai_label_default = 1` (de dinainte).
- → vetto-ops: intrarea `vetto-production-preview` (8820) în `.claude/launch.json` (de dinainte).

## Întrebări pentru Dumitru/Alina
- Da pentru refacerea testului GTA cu Fred după merge? ~$2,37 (3 bucăți: 5+4+4 s Seedance).
- La clipurile de joc cu multe tăieturi, Seedance facturează minimum 4 s pe bucată, deci costul crește (GTA 10 s: $2,37 față de $1,82). Vrei și o opțiune „un singur apel peste tăieturi”, mai ieftină dar cu riscul de 11 oct? Recomandarea mea: nu, până vedem refacerea testului.
- Da pentru testul cu Fred pe fundal real ($0,50)?
- Un plafon separat pentru personaje? Între timp merge plafonul de producție, $30.
- Video-urile altor creatori: swap doar pe filmări proprii, iar pentru trendurile altora, remake? Azi platforma doar avertizează.
- Cine aprobă cheltuiala pe personaje: doar Dumitru, sau și Alina?

## Decizii primite
- 11 oct, seara: „pune-le pe astea live”, inclusiv #120 (live 23:05) și reparația pentru clipurile cu tăieturi (#122).
- 11 oct, seara: Genjustsu nu se instalează; în locul lui, pasul „fundal real” în platformă (Dumitru: „da.”). Fiecare folosire cere un clic cu costul afișat.
- 11 oct: numele personajelor sunt Fred May (PS2) și Frank Mey (realist). Pașii 1 și 2 pornesc fără cost și fără merge.
- 8 oct (HQ): fiecare agent lucrează doar în subfolderul lui din scratchpad.
- 7 oct: textul nativ e punctul de plecare implicit; avertizările sunt sugestii, cu „folosește oricum”.
- 7 oct: ~90% din conținut în fonturi native; brandul doar pentru campanii și „Branded”.
