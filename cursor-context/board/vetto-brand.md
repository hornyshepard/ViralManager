# vetto-brand — tabla

**Stare acum:** 11 oct 2026, seara.
- **Personajele sunt în PR [#116](https://github.com/hornyshepard/ViralManager/pull/116)** (fără merge):
  - fișele Fred May (draft) și Frank Mey (aprobat pe 8 oct);
  - planșele noi plătite (~$6,25 din $8), toate de bifat;
  - imaginile de contact, copiate de HQ pe tablă: `propunere-2026-10-11-fred-may-planse.jpg`, `propunere-2026-10-11-frank-mey-planse.jpg`.
- **Contextul publicului e LIVE din 8 oct** ([#111](https://github.com/hornyshepard/ViralManager/pull/111), [#112](https://github.com/hornyshepard/ViralManager/pull/112)). Scriptul `--apply` NU a rulat pe live.
- Propunerile de miercuri sunt încă datorate.

## Urmează (în ordinea priorității)
0. **După bifele lui Dumitru pe #116:** schimb `approved` și `status` (pozele de bază ale lui Fred, cele 19 planșe, `full.jpg` la Frank). Răspund la întrebările lui vetto-production despre fișe (`lib/characters.js`).
1. **După ce rulează scriptul publicului:** Dumitru folosește, editează sau respinge fiecare fișă în Brand brain. Alina verifică dacă fișa ei sună a ea.
2. **Textele platformei, după da** (M): Brand brain fără text nou, apoi sugestiile ca diferență, apoi rezumatele (fiecare cu da).
3. **Verificarea textului** (S): o greșeală afișată o singură dată pe plan; alarma falsă „App Store” (`lib/textcheck.js:127-135`).
4. **Propunerile de miercuri, datorate din 7 oct** (S): 1-3 precedente din alegerile echipei, cu DA/NU și Use/Edit/Dismiss.
5. **Primul raport de precedente de voce, când apar postări cu cifre** (S).
6. **Precedente v1** (pasul 2.8, cu vetto-publish) (M).
7. **Nivelul de branding pe unitate** (pasul 2.2, cu vetto-flow) (M).
8. **Mai târziu** (M): numele brandului din profilul de brand; prompturile citesc precedentele pieselor.
9. **Testul de skills pe brand brain** (~$0,40, cere da).

## Gata
- **11 oct: planșele de referință pentru Fred și Frank** (plătite, cu da-ul lui Dumitru, plafon $8):
  - 25 de apeluri Nano Banana Pro 4K, ~$6,25 (Fred 14 apeluri, $3,50; Frank 11 apeluri, $2,75);
  - 9 planșe Fred, accentul pe emoții (cap și corp) și pe mâna-mănușă; fără unghii, pentru că stilul lui nu le are;
  - 10 planșe Frank, accentul pe detaliile reale (cap din 10 unghiuri, mâini, unghii, piele, haine, micro-expresii); în locul emoțiilor din tot corpul, planșa de haine;
  - reparațiile locale gratuite: înălțimea scalată exact la 178 cm (modelul îi făcea mai înalți), degetele lipite, alunița de pe partea greșită, conturul de pe mâini;
  - în #116 ca `approved: false`, cu rolurile noi `turnaround`, `head`, `height`, `hands`, `nails`, `details`, `emotions`, `emotions-body`;
  - originalele 4K, versiunile brute și manifestele sunt în `creative/persona/fred-may|frank-mey/`, iar uneltele în `creative/persona/tools-2026-10-11/`.
- **11 oct: PR #116, fișele personajelor** (`system/characters/fred-may|frank-mey/`, `vetto.character/1`). https://github.com/hornyshepard/ViralManager/pull/116
- **8 oct: #111 și #112, contextul publicului.** Live.
- **8 oct: propunerea pentru textele platformei**, în `.claude/board/propunere-2026-10-08/brand/text.md` (doar propunere).
- **PR #79:** precedentele ca date. Live din 7 oct. https://github.com/hornyshepard/ViralManager/pull/79
- **PR #71:** brand brain-ul ajunge la AI ca precedente. Live din 7 oct. https://github.com/hornyshepard/ViralManager/pull/71
- **PR #72:** verificarea textului de pe ecran. Live din 7 oct. https://github.com/hornyshepard/ViralManager/pull/72

## Cereri către alții
- → vetto-production:
  - #116 respectă contractul `vetto.character/1`; câmpurile în plus se pot ignora;
  - rolurile noi din `refs`; motorul folosește doar referințele cu `approved: true` (Fred n-are încă niciuna);
  - pentru înălțime, motorul folosește copia fără numere (`height.jpg`).
- → vetto-production: `PERSONAS` din skill-ul `character-swap` = Frank. Ținuta din `swap_frame.py` e mai veche decât cea din fișă; se aliniază când skill-ul citește fișele.
- → vetto-ops: nota pentru README e în descrierea #116.
- → vetto-flow, vetto-design, vetto-production, vetto-publish: textele din §5 al propunerii din 8 oct. După da.
- → toți proprietarii: „rulebook” rămas pe pagini (`core.js:86`, `radar.js:405`, `units.js:175,207`, `vetto.js:148,206,241,247`, `gates.js:60,63`, `skilltests.js:69`, `sprints.js:337`).
- → vetto-production: `precedents.recordPiece(p, { look, font, recipe, format })` la fiecare piesă terminată (rămas de la #79).
- → vetto-publish: `precedents.attachResult({ piece, post, numbers })` pentru Instagram, descărcări pe piesă și reclame.
- → vetto-ops, după împărțirea `lib/claude.js`: `RULEBOOK` să explice `[didn't work]`; „agreed for now / trying” → „strong precedent / experiment”; „FeedMe rulebook:” → „FeedMe brand brain:”.
- → vetto-ops: worktree-urile vechi pentru #71-#76, #79, #111 și #112 se pot închide.
- → vetto-ads: „the rulebook wins over it” din `suggestAds` (după împărțire).

## Întrebări pentru Dumitru/Alina
- **Personaje (#116):**
  - Bifezi pozele de bază ale lui Fred și cele 9 planșe ale lui?
  - Bifezi cele 10 planșe ale lui Frank și `full.jpg`?
  - Adaug squat-ul lui Frank în fișă?
- Rezumate de ≤ 20 de cuvinte deasupra fiecărei secțiuni din Brand brain, ca sugestii Use/Edit/Dismiss? (recomandare: da)
- Cuvintele de pe ecran: Save, Idea, Plan, Piece, Variant, Precedent, Brand brain? (recomandare: da)
- Alina vede întâi 4 grupuri deschise, fără câmpuri și fără sugestii? (recomandare: da)
- Pagina rămâne Brand brain, cu tab-urile Precedents și Brand book?
- Propunerile de miercuri: aici în chat sau direct ca sugestii în Brand brain?
- „Big idea” și „Audience: the common enemy” spun același lucru. Le unim?

## Decizii primite
- 11 oct: planșe noi pentru personaje, plătite, plafon $8. 178 cm pentru amândoi. Fred are degetele lipite (mănușă), dar are emoții. La Frank, accent pe detaliile reale. Nimic nu se aprobă singur.
- 11 oct: personajele au nume. Fred May e PS2, Frank Mey e realist. Sunt două personaje separate, nu un om în două look-uri.
- 8 oct, seara: „da, cred”, contextul publicului se unește și merge live; scriptul doar după `--dry-run`.
- 8 oct, ~11:20: layoutul și textele trebuie regândite, pentru că e foarte mult text. vetto-design face layoutul, vetto-brand cuvintele. Doar propunere.
- 8 oct, după localhost: „Foarte mult text, foarte greu de navigat, trebuie să fie mai ușor, mai ordonat, mai human friendly.”
- 7 oct: Dumitru pornește Faza 1; ce iese trebuie să fie „top”.
- 7 oct: pentru conținut nu există reguli, doar precedente. Fixe rămân BLOB și logo-ul (cu bifă) și aprobarea cheltuielilor.
- 7 oct: Faza 0. Punctul de plecare 90/10: look-ul de brand doar la „Branded” și în campanii.
