# Starea platformei

**Actualizat:** 6 oct 2026, ~14:00, la crearea agenților. De acum o actualizează vetto-lead.

## 0. Planul pe octombrie: 4 conturi TikTok (ședința din 8 oct)
- Testul de o lună: FeedMe, dublura, meme, Alina (UGC). Ținta: ~500 de vouchere până pe 31 oct, de confirmat față de 1.500.
- Etape: Pornire 8-11 oct · Testăm tot 12-18 · Dublăm ce merge 19-25 · Sprint final 26-31 · Dovada 1-7 nov.
- Planul complet și cererile către agenți: `PLAN-CONTURI.md`. Bifele echipei: https://claude.ai/artifact/JddfdaXjP8g2S8BJPrA2BP
- De decis vineri, 9 oct: ținta (500 sau 1.500) și locația conturilor (Olanda sau Moldova).

## 1. Descărcări
**Nu sunt înregistrate nicăieri în platformă.** Ținta e 1.500 până pe 31 oct, adică mai sunt 25 de zile. Primul lucru de făcut: un câmp zilnic pentru descărcări (vetto-publish).

## 2. Postări
- 0 postări legate și 0 cifre adunate.
- Gata de postat: 10 video 9:16, caruselul #8 și staticele #14.
- Trimise în schițe TikTok: #10 și #23.

## 3. Urgent
- **Producția #25 a eșuat a doua oară** (6 oct, ~14:00). Seedance a refuzat imaginea de intrare pentru shot 4: `InputImageSensitiveContentDetected.PrivacyInformation`, probabil o față reală. Planul avea oricum probleme: footage-ul plătit acoperit de GIF-uri între 0 și 7,2 s, iar un cadru „fundal gol”. Nu o porniți din nou până nu se refac planul și imaginile. Costul primei încercări e trecut ca $2 „failed”.

## 4. Decizii care așteaptă după Dumitru / Alina
| # | Decizia | Recomandare |
|---|---|---|
| 1 | Cine postează și când | O persoană și o oră fixă pe zi. Începeți cu materialul propriu (#18, #19, #22, caruselul #8). |
| 2 | Regula despre filmările altor creatori (#10, #21, #23 sunt făcute pe original) | Decideți înainte să le postați. |
| 3 | Linkuri App Store pe campanie (`ct`) și landing page | Da, înainte de weekend. Altfel datele campaniilor se pierd. |
| 4 | Testul de voucher (€15 contra €10) | Campanii separate, nu reclame în același set. Verificați cu echipa aplicației. |
| 5 | Cele 10 schițe AI vechi (~$18,40), dintre care 3 cu BLOB fără bifă | Arhivați-le pe cele automate și pe cele cu BLOB. |
| 6 | Poate Alina să aprobe cheltuieli? | Da, până la ~$3 pe piesă, în plafonul lunar de $30. |
| 7 | Securitate (pașii lui Dumitru) | `ENGINE_SECRET_KEY`, rotirea tokenului Cloudflare, parola Alinei, backup în afara laptopului. |
| 8 | PR-uri deschise | #58 tiktok-accounts intră curat. #41 stock clips are conflicte și trebuie refăcut. |
| 9 | Câți agenți lucrează odată | Maximum 3-4 în paralel la început. |

## 5. Live
**7 oct, 12:45:** au intrat #66 (meniul pe telefon), #67 (bara de sus cu „Tests”), #68 (Home cu fluxul de conținut), #69 (`/downloads`) și #70 (`/to-post`).
- Main e la `e2baab7`, cu 297 de teste trecute.
- Backup înainte: `engine-before-batch-66-70-2026-10-07.db`.
- Rămase de făcut: linkurile din meniu către `/downloads` și `/to-post` (vetto-design) și un test al meniului pe un iPhone real.

## 5b. În lucru
- **Faza 0 e live din 7 oct, 16:50** (main `c789487`, 330/330 teste): #71-#75. Cele 7 video vechi sunt aduse la −14,8 LUFS; copiile sunt în `backups/relevel-2026-10-07/`.
- **#76 e live din 7 oct, 17:04** (main `52963ad`, 331/331 teste): pozele AI pe „Light” fără roz; culorile brandului doar la „Branded” și în campanii.
- **#25:** planul nou, cu $0 și 2 cadre reale filmate de echipă, așteaptă: cine filmează, dacă are swipe-ul din aplicație, și ce facem dacă nu filmează nimeni.
- **Întrebare deschisă:** #10 are vârful puțin prea sus. Îl aducem la nivel? E gratis.
  - vetto-production face 3 PR-uri: textul nativ implicit; prompturile și cauza de la #25; verificarea așezării textului și zgomotul din QA.
  - vetto-brand face 2 PR-uri: regulile de brand cu starea lor, culorile și fontul doar la „Branded”; verificarea textului de pe ecran.
  - Pasul 0.8 (clipul de final) e al echipei.

## 5c. Faza 1 a pornit azi (7 oct, seara), cu da-ul lui Dumitru
Valul 1 are 4 agenți pe Opus, care nu ating aceleași fișiere:
- vetto-ops: testele izolate, apoi împărțirea `lib/claude.js` (fără nicio schimbare de comportament, cu dovadă prin snapshot-uri).
- vetto-production: trusa de fonturi native TikTok și Instagram (motorul), emoji color, presetările GRWM.
- vetto-design: alegerea look-ului cu o scurtătură pe fiecare font, plus linkurile din meniu (`/to-post`, `/downloads`).
- vetto-brand: precedentele ca date, plus pagina Brand brain cu precedente și dovezi.

Valul 2 (după valul 1): rețete v1, AI în doi pași fără plată dublă, editarea de mână, rețeta propusă în chat, fontul de meme din chat, verificarea textului legată de randare.
Valul 3: materialul real implicit (stock clips) și mai multe clipuri proprii într-o piesă.

Modele: Opus pe tot ce iese la vedere sau e riscant, Sonnet pe merge-uri și verificări de rutină.

## 5d. Faza 1, valul 1, e live din 7 oct, 21:08 (main `7c205ab`, 404/404 teste)
- #77 testele izolate; #78 `lib/claude.js` împărțit pe domenii; #79 precedentele ca date; #80 meniul (To post today, Downloads); #81 selectorul de look cu taste; #82 trusa de fonturi native (23 de look-uri, TikTok Classic cu contur gros, roz cu contur alb).
- Backup: `engine-before-phase1-wave1-2026-10-07.db`.
- Urmează valul 2: rețete v1, AI în doi pași fără plată dublă, editarea de mână, rețeta, look-ul și fontul de meme propuse în chat, verificarea textului legată de randare, înregistrarea precedentelor pe fiecare piesă.

## 5e. Design D0 și motorul din valul 2: OPRITE de o problemă de serviciu (8 oct, după miezul nopții)
- Cei 4 agenți (design, flow, production, ops) au fost porniți pe 7 oct, ~22:00, cu da-ul lui Dumitru.
- S-au oprit toți de două ori: „stream watchdog: no progress for 600 s”. E o problemă de conexiune sau de serviciu, nu de cod.
- Nu s-a salvat nimic: 0 commit-uri, 0 fișiere schimbate. Nimic nu s-a stricat, nimic live atins, nimic plătit.
- Worktree-urile goale există deja, pe main `7c205ab`: `.claude/worktrees/vetto-design-d0` (`vetto-design/d0-live`), `vetto-flow-d0` (`vetto-flow/d0-home-archive`), `vetto-production-w2` (`vetto-production/two-step-ai`), `vetto-ops-d0-compression` (`vetto-ops/d0-compression`). Se pot refolosi.
- **De făcut în noul chat HQ:** se repornesc cele 4 sarcini cu aceleași instrucțiuni (scopul e în PLAN-DESIGN.md la D0 și în PLAN-PRODUCTIE.md la pasul 1.5 plus legăturile). Agenții salvează des cu commit-uri `wip`. Maximum 2-3 agenți deodată, cât timp serviciul e instabil.

## 5f. Repornit pe 8 oct, 10:32 (chat HQ nou, maximum 3 agenți deodată)
Pe Opus, fiecare în worktree-ul lui din 5e, cu commit-uri `wip` dese (ca să nu se mai piardă nimic dacă serviciul cade):
- **vetto-design:** D0 design (`public/fx/swap.js`, View Transitions, jetoane de mișcare, curățenia vizuală). Recomandat 2 PR-uri. Port 8860.
- **vetto-flow:** D0 Home (`/to-post`, `manual_posts`, căsuța de descărcări, „Why” opțional), apoi arhivarea celor 26 de salvări vechi (mecanism + script cu `--dry-run`, nerulat pe live). Port 8840.
- **vetto-production:** valul 2, motorul: pasul 1.5 (doi pași la AI, fără plată dublă, cu un da între poze și clipuri), apoi verificarea textului legată de randare și precedentele pe fiecare piesă. Fără apeluri plătite; #25 nu se atinge. Port 8820.
- **vetto-flow e gata (8 oct, ~11:00):** [#83](https://github.com/hornyshepard/ViralManager/pull/83) (Home reparat, 406/406 teste) și [#84](https://github.com/hornyshepard/ViralManager/pull/84) (arhivarea salvărilor, pus peste #83, 410/410). Așteaptă da-ul lui Dumitru pentru merge, în ordinea #83, #84. Scriptul de arhivare (`--dry-run` trebuie să arate 26, apoi `--apply`) se rulează pe live doar după merge, cu da. Întrebare deschisă: un buton „Arhivează bifate” în „Adapt several”?
- **#83 și #84 sunt unite în origin/main (8 oct).** #83 la 10:54:15 (merge-commit `d345f88`; HQ nu știe cine l-a făcut, contul GitHub e același pentru toți). #84 la 11:00 (`4aee7ae`), făcut de HQ cu da-ul lui Dumitru din chat-ul HQ: 410/410 teste pe rezultatul real al merge-ului (o expirare izolată sub încărcare la prima rulare, la a doua 410/410; testul `batch` singur 3/3). vetto-ops a refuzat să facă merge pe un da transmis de HQ, ceea ce e corect după regula lui.
- **Live, 10:56-10:58:** pull-ul în checkout-ul principal (10:56:48, a adus #83) și repornirea (10:58:05) le-a făcut **un alt chat HQ, la cererea directă a lui Dumitru**; aplicația fusese oprită complet de la ~10:43 (vezi tabla lui vetto-ops). Pornită cu `npm run up` într-un tab de Terminal „Vetto live”, care nu se vede din chat-ul acesta. (Prima mea notă de aici, „nu e de la HQ”, a fost greșită.)
- **#84 e LIVE din 8 oct, 11:12:45** (main `4aee7ae`), cu da-ul lui Dumitru în chat-ul HQ („da, pune #84 live cu backup”).
  - Backup înainte: `engine-before-pr84-2026-10-08.db` (integrity ok; 25 producții, 75 salvări, 50 mesaje, la fel ca pe live).
  - Nimic nu rula: 0 producții active, 0 procese copil, 0 conexiuni deschise, fără apeluri în afară.
  - Oprit doar `server.js` din `up.js` (SIGTERM, PID 71705); revenit ca 54948 în 2 s. După: `/login` 200, `/` 302, 404 pe o pagină inexistentă, `/static/fonts.css` și `style.css` 200, paginile cu login 302, linkul public `/login` 200, integrity ok, procesul stabil.
  - **Scriptul de arhivare NU a fost rulat.** Pe live sunt 0 salvări arhivate. `--dry-run` (trebuie să arate 26), apoi `--apply`, așteaptă un da separat al lui Dumitru.
- **vetto-production e gata (8 oct, ~11:20), $0 cheltuit, #25 neatins, nimic live:** trei PR-uri deschise, toate `MERGEABLE/CLEAN` pe main `4aee7ae`, fără merge:
  - [#85](https://github.com/hornyshepard/ViralManager/pull/85) doi pași la AI (întâi pozele, verificare, un da, apoi clipurile; nimic plătit de două ori), 415/415 teste; atinge `lib/production.js`, `routes/productions.js`, `lib/spend.js` și altele (15 fișiere);
  - [#87](https://github.com/hornyshepard/ViralManager/pull/87) verificarea textului legată în randare, 412/412;
  - [#88](https://github.com/hornyshepard/ViralManager/pull/88) precedentele pe fiecare piesă, 412/412.
  - Se calcă pe `lib/production.js`: după primul merge, GitHub reverifică celelalte.
  - Lipsă la #85: `lib/batch.js` și `lib/next.js` (ale lui vetto-flow) nu știu încă de starea „pictures”. Un lot s-ar opri la poze cu mesajul „It did not finish”, iar piesa care așteaptă un da nu apare pe Home.
- **vetto-design e gata (8 oct, ~11:15), nimic live, $0:** [#86](https://github.com/hornyshepard/ViralManager/pull/86) (paginile cu joburi se actualizează pe loc, View Transitions, jetoane de mișcare; 414/414) și [#89](https://github.com/hornyshepard/ViralManager/pull/89) (fără accente negre, erori în cuvinte simple, 403/404/413/500 cu aspectul aplicației, o singură stare „Vetto is working”; 419/419, stă peste #86, deci #86 se unește primul). Ambele `MERGEABLE/CLEAN` pe `4aee7ae`; nu se calcă pe fișiere cu #85/#87/#88. Abatere de la plan: `swap.js` e cod propriu (~325 de rânduri), nu idiomorph, ca să nu intre cod străin; se poate înlocui. Mișcarea redusă e verificată doar prin reguli CSS și teste.
- **vetto-ops e gata (8 oct, ~11:16), nimic live:** [#90](https://github.com/hornyshepard/ViralManager/pull/90), compresie gzip/Brotli și cache `immutable` pe fișierele cu `?v=`; 427/427 teste, `MERGEABLE/CLEAN` pe `4aee7ae`, fără pachete noi. Măsurat de agent: `style.css` 98.827 → 18.523 B (Brotli), `/radar` 51.409 → 8.895 B; video cu Range rămâne 206; drum înapoi `ENGINE_COMPRESSION=off`. Se atinge cu #89 în `engine/server.js`. Plan de punere live (backup, merge, pull, o repornire) e în PR. vetto-ops a fost corect să refuze merge-ul pe un da transmis de HQ.
- **Deschise acum:** #85, #86, #87, #88, #89, #90 (ale agenților din 8 oct) plus vechile #58 și #41. Niciuna din cele șase nu are încă da pentru merge. Ordine: #86 înaintea lui #89; #85, #87, #88 se calcă pe `lib/production.js`; #89 și #90 pe `engine/server.js`.
- **Regresia din #86 e reparată (8 oct, după-amiaza):** pe preview-ul HQ (`localhost:8865`), textul paginii trecea prin bara de sus la scroll, pentru că `view-transition-name` pe `.header` oprea blur-ul de pe `.header::before`. Reparat în #86 (`b909449`): bara are nume doar cât rulează o tranziție și e opacă atunci; #89 adus la zi (`5d807ac`). Agentul raportează 415/415 (#86) și 420/420 (#89) și a pus un test nou. HQ a verificat pe 8865, derulat pe `/radar/patterns`: bara fără nume în repaus, blur activ, fără text prin ea. Preview-ul 8865 rulează acum main + #86 + #89 cu reparația (`245d647`). #86 și #89 așteaptă da pentru merge.
- **Feedback Dumitru pe localhost (8 oct):** „Foarte mult text, foarte greu de navigat, trebuie să fie mai ușor, mai ordonat, mai human friendly”. Pagini noi arătate: `/radar/patterns` (trei niveluri de navigare: 6 sub-tab-uri, 13+ tab-uri de etichete, 4 filtre, plus o notă lungă) și Brand brain („What the pieces show”, „Content: test and scale” cu „Suggested” care repetă tot textul). Trimise ambilor agenți de propunere; navigarea devine o secțiune separată a propunerii.
- **Propunerea de text e gata (vetto-brand, 8 oct, 11:40), doar propunere, $0:** [`propunere-2026-10-08/brand/text.md`](propunere-2026-10-08/brand/text.md). Audit pe 12 pagini (Brand brain ~7.300 de cuvinte; 25 de sugestii din 5 oct care repetă intrarea), 8 precedente de scris, glosar (Save, Idea, Plan, Piece, Variant, Precedent, Brand brain), 7 secțiuni Brand brain 592 → 235 de cuvinte cu textul întreg la „Read all”, sugestiile ca diferență, navigarea Brand brain 32 → 7 grupuri, Radar Saves · Patterns · Feelings · Accounts. Trei întrebări pentru Dumitru (rezumate ca sugestii, cuvintele de pe ecran, ce vede Alina întâi). Machetele de layout (vetto-design) sunt încă în lucru.
- **Lista de îmbogățiri e gata (vetto-flow, 8 oct, ~12:40), doar propunere, $0:** [`propunere-2026-10-08/flow/enrichments.md`](propunere-2026-10-08/flow/enrichments.md). Ce arată datele: 12 piese gata și 0 postate (~6 idei), 0 cifre în bază, nicio piesă nouă din 5 oct, 1 cont TikTok legat din 4, iar platforma nu știe încă ce e un cont. Primele 5 propuneri: contul ales o dată, la „Make it”; cifrele de seară într-un singur ecran (Views, Likes, Shares pe postare; Followers, Link clicks, Vouchers pe cont); filmările Alinei direct de pe telefon („Drop”, până pe 14 oct); lotul zilnic de meme cu Use / Skip; Now pe persoană. De scos: Tests din meniu și de pe Home, câmpurile Territory/Mechanism, „FeedMe adaptations” vechi. 1, 2, 3 și 5 merg în machetele B.
- **Motorul de originalitate e gata (vetto-flow, 8 oct, seara), fără merge, $0:**
  - [#113](https://github.com/hornyshepard/ViralManager/pull/113): 3 remixuri pe idee (brandul, o combinație ciudată, publicul), cu ce păstrează și ce e nou; Use salvează planul; Try again pornește de la o notă; Next și Now duc la remixuri; 541/541.
  - [#115](https://github.com/hornyshepard/ViralManager/pull/115): Fresh / Common / Everyone's doing it, gratuit, din datele locale, doar ca informație; 547/547.
  - Un plan prin remixuri costă ~$0,12 față de ~$0,07.
  - Ordinea de merge: #113 → #115. Se pot uni separat de #111 → #112 (import protejat) și de #114; perechile nu se ating între ele.
  - Toate cinci PR-urile (#111, #112, #113, #114, #115) sunt deschise și așteaptă da.
- **Tema Mono e gata ca preview (vetto-design, 8 oct, seara):** [#114](https://github.com/hornyshepard/ViralManager/pull/114), fără merge, 534/534 teste, `MERGEABLE/CLEAN`.
  - Griuri calde, fără negru pur; butonul principal grafit plin; fără Spectrum, gradient sau artă în chrome; datele gri-albastru `#5A6D86`.
  - Comutatorul: `ENGINE_THEME=mono` plus „Interface: Color · Mono” în meniul de cont, pe om.
  - HQ o servește pe `127.0.0.1:8868` (aplicația, în Mono) și pe `127.0.0.1:8869` (comparația Color/Mono).
  - Agentul n-a avut voie să-și oprească preview-ul vechi de pe 8862 (pid 59635). HQ nu l-a oprit în locul lui; e întrebat Dumitru.
- **Strategia, ca PDF de 8 pagini cu diagrame:** [`STRATEGIE-VETTO-2026-10-08.pdf`](STRATEGIE-VETTO-2026-10-08.pdf). Sursa HTML e în `propunere-2026-10-08/strategie/`.
- **vetto-brand a terminat fișele de context (8 oct, seara), fără merge, $0:**
  - [#111](https://github.com/hornyshepard/ViralManager/pull/111): `lib/audience.js` → `contextFor()`, doar din fișele folosite.
  - [#112](https://github.com/hornyshepard/ViralManager/pull/112): 7 fișe (Jane, Nico, Andrew, FeedMe, Dublura, Meme, Alina) ca sugestii, plus scriptul `audience-context.js` (nerulat pe live).
  - 543/543 teste. Așteaptă da pentru merge, live și script.
- **Strategia propusă (HQ, 8 oct, seara): [`STRATEGIE-VETTO-2026-10-08.md`](STRATEGIE-VETTO-2026-10-08.md).**
  - Generarea e o marfă; Vetto e judecata de deasupra ei: context, originalitate, memoria brandului, veto asistat, învățare.
  - 7 capabilități (A-G), 4 cazuri ipotetice, prioritățile pe săptămâni, cifrele de succes.
  - Baza ADC (795 de note) e folosită azi doar ascuns în prompturi, cu 7 citări. Propunerea: „Why” la vedere și metodele creative din cărți ca operatori de remix.
  - Prioritatea zero rămâne postarea zilnică pe 4 conturi: fără cifre nu există precedente.
  - Așteaptă decizia lui Dumitru (5 întrebări la final).
- **8 oct, 16:26: #109 e LIVE** (Dumitru: „109 e ok”). Main = live = `da377fc`.
  - Contul apare acum și la „Adapt it”, „Write the shot list” și pe carusel. Filmarea proprie poate avea lungimea contului, până la 60 s (implicit tot 15 s).
  - Teste pe main + #109: 530/530, arbore `8fec15f`, identic cu main. Backup: `engine-before-pr109-2026-10-08.db` (integrity ok). Nimic nu rula.
  - Aplicația a revenit în 28 s: `up.js` își mărește așteptarea la fiecare repornire și nu resetează contorul (tabla vetto-ops, punctul 6). Următoarele reporniri pot dura până la ~30 s.
  - **#106 (linia de meme) așteaptă**, la cererea lui Dumitru.
- **8 oct, 17:10: remixurile și contextul publicului sunt LIVE** (Dumitru: „da, cred”). Main = live = `f3083ef`.
  - Unite în ordine: #111 (`95bc11c`), #112 (`cb86213`), #113 (`c05cd20`), #115 (`f3083ef`). Fiecare PR a fost unit doar cu capul testat.
  - Teste pe main + cele 4 PR-uri: 560/560. Arborele `f588868` e identic cu main.
  - Backup înainte: `engine-before-pr111-115-2026-10-08-1710.db` (integrity ok). Nimic nu rula (0 copii, 0 conexiuni, 0 producții active).
  - SIGTERM la 17:10:08, revenit la 17:10:38 (pid 46314). `/login` 200, paginile cu login 302.
  - `remix_sets` și `adapt_messages.remix` s-au creat singure.
  - **Fișele publicului NU sunt încă în Brand brain.** `audience-context.js --dry-run` pe live arată cele 7 „to suggest”, dar `--apply` a fost refuzat de permisiunile sesiunii HQ (scriere în baza live). Rămâne de rulat de Dumitru sau cu permisiunea lui. Până atunci, remixul „Publicul” merge fără fișe.
  - **Mono (#114) rămâne deschis, fără merge** (Dumitru: „încă nu schimbăm, lasă”).
  - **D2 devine „3 remixuri automat”** (Dumitru: „da”). Sarcina pentru vetto-flow e OPRITĂ: agentul s-a oprit de două ori („stream watchdog: no progress for 600 s”), la ~17:20 și apoi la repornire. Nu s-a salvat nimic: niciun worktree, niciun branch. E problema de serviciu din 5e, nu de cod. Se reia cu aceeași instrucțiune când serviciul e stabil.
- **11 oct: pornite, după propunerea pentru personaje** (`propunere-2026-10-11-personaje.md`; numele de la Dumitru: **Fred May** = PS2, **Frank Mey** = realist). Toate fără merge și $0, 3 agenți deodată:
  1. vetto-brand: fișele `system/characters/fred-may|frank-mey/character.json`, cu referințele micșorate. `approved` doar pe ce a aprobat Dumitru.
  2. vetto-production:
     - PR 1: `lib/characters.js`, personajul ca actor în planuri (mecanismul BLOB generalizat), `/characters` minim;
     - PR 2: „Put our character in” pe video sau poză (Pruna / Seedance `reference_video` / Nano), cu cost, da, sunet original, QA și manifest AI.
  3. vetto-design: machetele pentru Characters, fișa personajului, fluxul „Put our character in” și personajul în chat-ul planului, în `scratchpad/vetto-design/characters/`.
  - Încă nedecise: plafonul pentru clipurile cu personaje, regula pentru video-urile altor creatori, testul plătit de la pasul 3.
  - **vetto-brand e gata: [#116](https://github.com/hornyshepard/ViralManager/pull/116)** (doar date, 560/560, `MERGEABLE/CLEAN`, fără merge).
    - Frank Mey e aprobat (fața, talia și sheet-ul din 8 oct). Fred May e draft, cu toate pozele `false`.
    - De bifat de Dumitru: pozele lui Fred; mâinile lui Fred („mănușă” sau degete plate separate, ca pe sheet); `full.jpg` la Frank.
    - Imaginea pentru bifat e în `propunere-2026-10-11-personaje-de-bifat.jpg`.
  - **Pornit (11 oct), plătit, plafon $8, cu da-ul lui Dumitru:** vetto-brand generează planșe noi. 178 cm pentru amândoi, toate unghiurile, inclusiv profilul.
    - Fred: degete lipite, accent pe emoții (cap și corp).
    - Frank: accent pe detaliile realiste (piele, barbă, aluniță, mâini, unghii, haine).
    - Ieșirile merg în `creative/persona/fred-may|frank-mey/`, iar cele bune în #116, cu `approved: false`.
    - **Gata:**
      - 25 de apeluri 4K, ~$6,25 din $8: 9 planșe Fred, 10 planșe Frank.
      - Contactele pe tablă: `propunere-2026-10-11-fred-may-planse.jpg`, `propunere-2026-10-11-frank-mey-planse.jpg`.
      - Observațiile HQ: la Fred, fețele de pe planșele de emoții sunt mai clare decât stilul lui estompat; la Frank, părul pare mai aprins decât roz-prăfuitul din pozele aprobate. Le hotărăște Dumitru la bifat.
  - **vetto-production e gata:** [#117](https://github.com/hornyshepard/ViralManager/pull/117) (actor în planuri, `/characters`, 570/570) și [#118](https://github.com/hornyshepard/ViralManager/pull/118) („Put our character in”, peste #117, 581/581). Ambele `MERGEABLE/CLEAN`, fără merge.
    - Ordinea de merge: #116 → #117 → #118.
    - Pe live, `PUBLIC_BASE_URL` trebuie să fie tunelul https (pentru Seedance și pentru video peste 6,5 MB).
    - #118 se lovește de #106 în 3 fișiere: pe cel care intră al doilea îl aduce la zi vetto-production.
    - Testul plătit propus pentru pasul 3: ~$2,85.
  - **Dumitru a aprobat totul și a cerut merge + live (11 oct, seara).**
    - HQ a trecut `approved: true` pe toate referințele în #116 (`88563f3`).
    - Înainte de merge, HQ a găsit o nepotrivire: #117 cunoaște doar rolurile face, full, waist și sheet. Planșele noi (emoții, mâini, înălțime) ar fi devenit „full” și ar fi putut ajunge la model. Limita de 12 referințe tăia și ultimele planșe.
    - vetto-production repară în #117 și aduce #118 la zi. Trenul și live-ul vin după.
    - **#118 a fost unit în main la 19:06 (9507e91)** de contul comun `hornyshepard`, cu head-ul vechi (`f98883f`, fără reparație); #117 a fost marcat unit odată cu el. HQ nu l-a unit și nu știe cine l-a unit. Live-ul n-a fost atins atunci.
    - Reparația a venit ca PR nou, [#119](https://github.com/hornyshepard/ViralManager/pull/119) (`vetto-production/put-character`, `a9b788c`).
    - Tren: main 9507e91 + #116 + #119 = 583/583. Pe fișele reale, `modelRefs` dă face, full, waist și sheet pentru amândoi.
    - Unite: #116, apoi #119. **Main = `dd42ea7`**, arborele identic cu cel testat.
    - Backup: `engine-before-characters-2026-10-11-1920.db` (integrity ok). Nimic nu rula. SIGTERM la 19:20:49.
    - **LIVE din 19:21:19** (pid 48986). `/login` 200; `/characters`, `/characters/fred-may`, `/characters/put` 302 spre login, deci există; `style.css` 200. Tabela `character_swaps` s-a creat singură. `PUBLIC_BASE_URL` e https (ngrok); pentru Seedance și pentru video mare tunelul trebuie să fie pornit.
    - Urmează: testul plătit de la pasul 3 (~$2,85), doar cu da; vetto-design aliniază ecranele la machete.
  - **Testul plătit de la pasul 3 are da-ul lui Dumitru („da”, 11 oct, seara).**
    - Partea 2 (Fred pe un clip de joc, Seedance, ~$1,82, plafon $2,20) a pornit la vetto-production, pe o copie a bazei.
    - Părțile 1 și 3 așteaptă o filmare proprie cu un om: în platformă nu există niciuna (`footage` și `drops` au 0 rânduri).
    - **Partea 2 e făcută ($1,82, 17:28 UTC).** vetto-production a refuzat apelul pe un da transmis, deci scriptul lui (citit întâi) l-a rulat HQ, cu da-ul direct al lui Dumitru. O copie a bazei, un apel Seedance, fără reîncercare, `swap-tmp` curățat.
      - Rezultatul e în `creative/persona/fred-may/tests/2026-10-11-game/` (`final.mp4`, 1080×1920, 10 s, sunetul original; `compare-2-5-9.6s.jpg`).
      - Bine: același acoperiș, oraș, cameră și ritm. Fred are părul roz și jacheta bleu în primele ~5 s.
      - Slab:
        - după tăietura de la ~5 s, al doilea dansator păstrează cămașa neagră și ceasul originalului; s-au schimbat doar fața și părul;
        - stilul PS2 cu airbrush nu se vede: Fred iese ca un personaj GTA cu păr roz;
        - în ultima secundă sunt doi oameni, ca în sursă (unul cu jachetă, unul cu cămașă).
      - De reparat în produs:
        - tăietura n-a fost detectată (`cuts` gol), deci un singur apel peste două cadre; partea trebuie împărțită la tăieturi, cu „from the very first frame” pe fiecare;
        - forma scurtă a fișei, pentru că promptul avea 2.879 de caractere.
  - **11 oct, 23:05: #120 („fundalul real”) e LIVE** (Dumitru: „pune-le pe astea live”). Main = live = `756661e`.
    - Tren: main dd42ea7 + #120 = 591/591, arborele identic. Backup: `engine-before-pr120-2026-10-11-2304.db` (integrity ok). Nimic nu rula. Revenit la 23:05:27 (pid 82318).
  - **11 oct, 23:05: fișele publicului sunt în Brand brain**, ca 7 sugestii în Review. Scriptul `audience-context.js --apply` a rulat pe live, cu cererea explicită a lui Dumitru, iar backup-ul l-a făcut scriptul (`engine-before-audience-context-2026-10-11T21-05-38-606Z.db`). La a doua rulare nu se adaugă nimic.
  - **În lucru (11 oct, seara), cu „pune-le live” de la Dumitru; HQ face merge-ul după PR-uri:**
    - vetto-flow: D2 „3 remixuri automat”;
    - vetto-production: tăierea la cadre plus promptul video scurt;
    - vetto-design: ecranele personajelor ca în machete, Characters sub Brand brain.
    - Ordinea de merge propusă: production → design → flow.
  - **12 oct, 00:07: aplicația live repornită după o oprire completă.** Dumitru: „nu merge”, cu eroarea ngrok `ERR_NGROK_3200` (endpoint offline).
    - Căzuseră toate trei: `up.js`, `server.js` și ngrok. Ultima scriere în bază a fost la 23:34:45; cauza nu se știe (tabul de Terminal „Vetto live” închis? alt proces?). Main era neschimbat (`756661e`), baza `quick_check` ok.
    - HQ a pornit `npm run up` detașat (`nohup`), cu logul în `engine/data/up.log`, nu într-un tab de Terminal. Oprire: `pkill -f scripts/up.js`.
    - La 00:07:41: aplicația pe 8787 (pid 50806), `up.js` 50793, ngrok 50838; `/login` 200, local și prin tunel.
  - **12 oct, 00:13: #122 (tăieturile, promptul video scurt) și #121 („3 remixuri automat”) sunt LIVE.** Main = live = `c7b5d2f`.
    - Tren: main 756661e + #122 + #121 = 606/606, arborele identic. Backup: `engine-before-pr121-122-2026-10-12-0013.db` (integrity ok). Nimic nu rula. Revenit la 00:13:18 (pid 59420); tunelul răspunde 200.
    - Coloanele `remix_sets.auto` și `radar_items.auto_remix` s-au creat singure. `ENGINE_AUTO_REMIX` nu e setat, deci remixurile automate sunt pornite, cu plafon de 20 pe zi.
    - De acum, o salvare nouă costă ~$0,13 (analiza ~$0,08 plus remixurile ~$0,05). Corectura HQ: planul automat de pe 7 oct nu existase niciodată.
    - [#123](https://github.com/hornyshepard/ViralManager/pull/123) (ecranele personajelor, vetto-design, 598/598) se lovea de #122 în `routes/characters.js`; vetto-design îl aduce la zi peste `c7b5d2f`, apoi HQ îl pune live.
  - **12 oct, 00:26: #123 (ecranele personajelor ca în machete) e LIVE.** Main = live = `d9b2b5b`.
    - vetto-design l-a adus la zi peste c7b5d2f (`d6a5507`); tren main + #123 = 613/613, arborele identic.
    - Backup: `engine-before-pr123-2026-10-12-0026.db` (integrity ok). Nimic nu rula. Revenit la 00:26:51 (pid 77712); tunelul răspunde 200; `characters.css` și `fx/compare.js` răspund 200.
    - **Lotul cerut de Dumitru pe 11 oct („pune-le pe astea live”) e complet:** #120, fișele publicului, #121, #122, #123.
  - **Cheltuiala, la întrebarea lui Dumitru (12 oct), din estimări la tarife publicate (baza platformei + manifestele din `creative/`):** ~$26 pe 3 zile, ~$44 pe 5 zile, ~$51 pe 7 zile.
    - Pe 11 oct, ~$25: ~$8 din chat-ul acesta (planșele $6,25, testul GTA $1,82) și ~$17 din celălalt chat HQ.
    - Pe 8 oct, ~$18: swap-ul GTA de 60 s $10,92 și pozele personajului ~$6,50.
    - Platforma a cheltuit aproape nimic din 6 oct.
  - **Atenție, un alt chat HQ lucrează în paralel cu Dumitru:** în DECIZII a apărut decizia despre Genjustsu și pasul „fundal real”, care nu e scrisă de chat-ul acesta. Probabil tot el a unit #118 la 19:06. Cele două chat-uri nu trebuie să facă aceleași merge-uri sau reporniri.
  - **vetto-design e gata:** machetele, servite de HQ pe localhost:8871 (`index.html`, `characters.html`, `character.html?c=fred|frank`, `put.html`, `plan.html`). Urmează recenzia lui #117 și #118 față de machete.
- **8 oct, seara: pornite, după Marino, cu da-ul lui Dumitru („da, începe 1, 2, 3”), toate fără merge:**
  1. vetto-flow: **motorul de originalitate în plan**:
     - 3 remixuri pe idee (brand, combinație ciudată, public), fiecare cu ce păstrează, ce e nou, pentru cine și de ce acum;
     - verificarea „toată lumea face asta” (Fresh / Common / Everyone's doing it), din datele locale.
  2. vetto-brand: **fișa de context a publicului** pentru cele 3 persoane și cele 4 conturi, ca sugestii în Brand brain, plus `lib/audience.js` → `contextFor()` (doar din intrările aprobate).
  3. vetto-design: **tema „mono”**, generică și elegantă: fără Spectrum sau curcubeu în interfață, gri închis în loc de negru, culoarea doar în materiale. Stă în spatele `ENGINE_THEME=mono` (implicit rămâne B) și are preview pe 127.0.0.1:8862.
  - Ținta oficială: 1.500 de descărcări (Dumitru, seara). Live nu se schimbă.
- **8 oct, după-amiaza: feedback de la Marino (head creative)**, rezumat în DECIZII.md.
  - Originalitate, nu copie: remixarea trendurilor.
  - Un rol de „creative strategist”, cu date despre public și cultură.
  - Veto ajută la construirea poveștii brandului, nu doar la execuție.
  - Interfață generică, alb-negru; culoarea rămâne pentru materiale.
  - Un test real împreună („blooming”).
  - Propunerile HQ așteaptă alegerea lui Dumitru.
- **8 oct, 14:23: Opțiunea B e LIVE în întregime.** Live = main `5ac650c`.
  - Ultimele intrate: #100 Ideas, #104 pagina unei idei, #110 Now (vetto-flow), cu „Spin” pentru sugestiile de un rând și `sectionOf` reparat, ca meniul să marcheze Ideas pe `/ideas`.
  - Tren testat: 525/525, arbore `2f2adc8`, identic cu main. Privit pe preview: Now, Ideas, `/ideas/72`, telefonul fără derulare laterală.
  - Backup: `engine-before-option-b-now-ideas-2026-10-08.db` (integrity ok). Repornit în 15 s. Paginile, integrity și linkul public: ok.
  - Ținta de pe Now e `ENGINE_GOAL`: implicit descărcări (1.500), `vouchers` pentru 500 de vouchere. Dumitru alege vineri; atunci se pune o linie în `.env` și se repornește.
- **8 oct, 14:18: Opțiunea B e LIVE, mai puțin Ideas, pagina ideii și Now** (Dumitru: „pune pe live”). Live = main `ee25dc6`.
  - Unite, în ordine: #96 (sistemul vizual), #97 (meniul: Now · Radar · Ideas · Posting · Brand brain, „+ Create”, ⌘K, bara de jos), #101 (Patterns), #105 (componentele comune), #99 și #103 (Posting pe conturi, Numbers), #98, #102, #107 și #108 (Brand brain citit, sugestiile ca diferență, rezumatele ca sugestii, vederea Alinei).
  - Testat întâi ca tren: 514/514, cu arborele `5072e6c` identic cu main. Înainte, „Try 5 hooks” mai expira sub încărcare; singur trece.
  - Privit pe preview cu o copie proaspătă a bazei (Posting, Brand brain, Patterns arată ca B). 404-urile de acolo erau doar media care lipsea din copie.
  - Backup: `engine-before-option-b-2026-10-08.db` (integrity ok). Nimic nu rula.
  - Repornit 22648 → 47485, în 8 s. Pagini, `cmdk.js`, `undo.js`, linkul public: ok.
  - `add-test-accounts.js --apply`: Dublura, Meme și Alina marcate „provisional”. Backup: `engine-before-test-accounts-2026-10-08-12-18-27.db`.
  - **Urmează imediat:** #100 → #104 → #110 (Ideas, pagina ideii, Now), după ce vetto-flow le aduce la zi și repară `sectionOf` (meniul nu marca „Ideas” pe `/ideas`).
  - **Nerulat (cere da):** `scripts/brand-summaries.js` (cele 7 rezumate ca sugestii în Brand brain).
  - **În așteptare, nu sunt din B:** #106 (linia de meme) și #109 (contul pe celelalte „Make it” și lungimea pe cont).
- **Da dat dinainte (8 oct, ~14:05):** când sunt gata, PR-urile din B se unesc și se pun live de HQ, fără altă întrebare. Pentru fiecare lot: teste, o privire în preview, backup, repornire când nu rulează nimic. Linia de meme nu intră aici și cere un da separat.
- **8 oct, 13:59: #94 și #95 sunt LIVE, iar scripturile au rulat** (Dumitru: „unește #94 și #95 și pune-le live, rulează scripturile”). Live = main `94ea959`.
  - Testate întâi pe main + #94 + #95: 483/483, arbore `b3ff95c`, identic cu main după merge.
  - Backup: `engine-before-pr94-95-2026-10-08.db` (integrity ok). Nimic nu rula.
  - Repornit `server.js` (12120 → 22648, în 4 s). `/account-plans` și `/footage` răspund, iar linkul public `/login` dă 200.
  - **`add-test-accounts.js --apply`:** conturile FeedMe (#1, legat la TikTok, 1/zi), Dublura (#2, 2/zi), Meme (#3, 3/zi) și Alina (#4, 2/zi), cu `ct` feedme/dublura/meme/alina. Backup: `engine-before-test-accounts-2026-10-08-11-59-59.db`.
  - **`archive-old-saves.js --apply`:** 26 de salvări arhivate (#1-#26, 28 sept-1 oct), nimic șters (75 de salvări în total). Backup: `engine-before-archive-2026-10-08-11-59-59.db`. Readucere: `--restore-all --apply`.
  - Integrity ok după amândouă.
  - **Pentru Alina:** cele 4 fișe pe `/account-plans` până duminică, 11 oct; Shortcut-ul „Vetto Footage”; parola ei proprie, ca să poată porni lotul de meme.
- **vetto-flow, gata (8 oct, ~13:45), fără merge:**
  - [#94](https://github.com/hornyshepard/ViralManager/pull/94): contul la „Make it”, setările de pornire pe cont, `/account-plans` (fișa Alinei, 5 câmpuri); 483/483.
  - [#95](https://github.com/hornyshepard/ViralManager/pull/95): starea „pictures” din #85 în coadă, pe Home și în Next; 477/477.
  - Ambele `MERGEABLE/CLEAN`, verificate de HQ; se ating doar în `lib/next.js`. Așteaptă da.
  - Pornit valul lui din B: Ideas, pagina ideii și Now. Construit peste #94 și #95.
  - vetto-production primește după lotul de meme: lungimea pe cont și contul pe celelalte „Make it”.
- **8 oct, 13:28: cele zece PR-uri sunt LIVE** (da-ul lui Dumitru: „pune-le live acum cu backup”). Live = main `d26a1dc`.
  - Backup înainte: `engine-before-batch-85-93-2026-10-08.db` (integrity ok, rândurile egale cu live).
  - Nimic nu rula: 0 producții active, 0 joburi de poze, 0 conexiuni, baza nescrisă din 12:42.
  - `git pull --ff-only` (`4aee7ae` → `d26a1dc`), fără pachete schimbate. Repornit doar `server.js` (54948 → 12120, în 3 s, sub același `up.js`).
  - Verificat după:
    - `/login` 200, rutele 302, 404 cu aspectul aplicației;
    - compresia merge: `style.css` 105.378 B → 19.774 (br) / 23.439 (gzip);
    - tabelele noi create (`social_accounts`, `account_days`, `footage`), `productions.account_id` există, integrity ok;
    - linkul public `/login` 200.
  - **Nerulate** (fiecare cere un da): `add-test-accounts.js` (0 conturi pe live acum) și `archive-old-saves.js` (0 arhivate).
  - **De știut:** cu #85 live, o piesă AI nouă se oprește la poze și așteaptă un da. Loturile și „Necesită atenție” nu știu încă de starea asta; vetto-flow o adaugă.
- **8 oct, 13:22: zece PR-uri unite în main, fără punere live** (da-ul lui Dumitru: „unește-le pe toate”).
  - Ordinea: #86 → #89 → #90 → #85 → #87 → #88 → #58 → #92 → #93 → #91.
  - Testat întâi local, ca tren, pe grupuri: 437 → 450 → 470 → 477 de teste, 0 picate, 0 conflicte.
  - `origin/main` = `d26a1dc`, cu arbore identic celui testat (`26cd06c`).
  - #89, #92 și #93 mutate pe baza main înainte de merge. Branch-urile nu sunt șterse; agenții încă le folosesc.
  - **Live rulează tot `4aee7ae`** (#83 și #84). Punerea live (backup, pull, repornire), scriptul celor 4 conturi și scriptul de arhivare așteaptă câte un da.
- **Recenzia independentă a lui B e gata (8 oct, ~13:30):** [`propunere-2026-10-08/review-b/REVIEW.md`](propunere-2026-10-08/review-b/REVIEW.md), cu 50 de probleme (9 High, 24 Medium, 17 Low).
  - Cele mai mari:
    - toast-ul rupt pe telefon;
    - niciun meniu între 768 și 1023 px;
    - bara „Next” care acoperă selecția multiplă și apare și pe Numbers;
    - „Double” în loc de „Dublura”;
    - „Idea” cu două sensuri;
    - pasul „Posted” arătat greșit;
    - inele negre pe elementele selectate;
    - ținta de vouchere calculată greșit (23 de zile, ~22 pe zi).
  - Trimise fiecărui agent care construiește, pe pagina lui, ca să le repare în cod. Locul recenzentului s-a eliberat.
- **Linia de meme pornită (8 oct, ~13:35):** vetto-production construiește lotul zilnic de meme pe care îl pornește Alina. Costul se arată înainte, din plafonul de $40 pe lună, pe cheltuieli reale. Întâi pozele, apoi Use / Skip, apoi clipurile doar după un da (#85). Piesele intră pe contul Meme. Fără apeluri plătite, fără merge. Termen: 13 oct (PLAN-CONTURI).
- **Limita de agenți: 5 deodată** (Dumitru, 13:20). Rulează acum:
  - vetto-flow: #94, „Make it” cu contul;
  - recenzentul lui B;
  - vetto-design: sistemul vizual, navigarea, Patterns;
  - vetto-brand: Brand brain citit;
  - vetto-publish: Posting pe conturi.
- **Construcția Opțiunii B a pornit (8 oct, ~13:15, cu „implementează modificările” de la Dumitru), pe valuri, fără merge:**
  - **Valul 1, acum:** vetto-design face PR A (sistemul vizual din `b.css`), PR B (navigarea: Now · Radar · Ideas · Posting · Brand brain, „+ Create”, ⌘K, bara de jos pe telefon) și PR C (Patterns ca în B), peste #89. Port 8862.
  - **Valul 2:** vetto-brand construiește Brand brain citit, când se termină recenzia lui B și se eliberează un loc.
  - **Valul 3:** vetto-flow construiește Ideas, pagina ideii și Now, după ce termină contul la „Make it”.
  - **Valul 4:** vetto-publish construiește Posting pe conturi, peste #92/#93.
  - Rulează 3 agenți: vetto-flow, recenzentul lui B, vetto-design.
- **Conturile sunt gata în 3 PR-uri, fără merge (vetto-publish, 8 oct, ~13:10), $0, niciun apel la TikTok:** se unesc în ordinea #58 → #92 → #93, fiecare peste cel dinainte; toate `MERGEABLE/CLEAN`, verificate de HQ.
  - [#58](https://github.com/hornyshepard/ViralManager/pull/58) adus la zi pe main cu un merge commit, fără `--force`; cele 3 conflicte rezolvate cu ambele comportamente; 415/415.
  - [#92](https://github.com/hornyshepard/ViralManager/pull/92): tabel nou `social_accounts` (cont și fără API), contul pe piesă și la „Mark as posted” (citit din @handle), `/to-post` pe cont cu ritmul zilei, `/to-post/accounts`, scriptul `add-test-accounts.js` (`--dry-run`/`--apply`, cu backup); 425/425.
  - [#93](https://github.com/hornyshepard/ViralManager/pull/93): `/to-post/tonight`, cifrele de seară pe un ecran cu un singur Save; 430/430.
  - Migrarea, pe o copie a bazei live: doar adăugări; #10 și #23 rămân „No account yet”.
  - Întrebările pentru Dumitru (6) sunt pe tabla lui vetto-publish.
- **vetto-flow:** [#91](https://github.com/hornyshepard/ViralManager/pull/91) deschis (filmările Alinei direct de pe telefon); lucrează acum la „Make it” cu contul, peste #92.
- **Conturile, pornite (8 oct, după-amiaza, cu da-ul lui Dumitru):** vetto-publish aduce #58 la zi pe main și face peste el conturile pentru test (cont fără API, contul la „Mark as posted”, `/to-post` pe cont), fără merge. #58 avea 1 commit, era cu 64 în urmă și avea conflicte în `lib/posted.js`, `routes/core.js`, `routes/posting.js`; se atinge cu #85/#87 în `routes/productions.js`. Plafonul pentru meme: $40/lună. În paralel, tot cu da-ul lui Dumitru: vetto-flow (întâi filmările Alinei direct în Vetto, până pe 14 oct; apoi contul ales la „Make it”, setările și fișa planului pe cont, peste PR-ul de conturi al lui vetto-publish), fără merge. Rulează acum 3 agenți: vetto-design (B), vetto-publish, vetto-flow. Urmează vetto-production (linia de meme, până pe 13 oct, care se sprijină pe #85, încă neunit).
- **Opțiunea B e gata (vetto-design, ~13:00), doar machete, $0:** [`propunere-2026-10-08/design/b/`](propunere-2026-10-08/design/b/index.html), servită pe `localhost:8866/b/`, cu comparația Azi · A · B.
  - Fără gradient pe date. Graficul Patterns are o singură culoare plină, o linie la 1× și rândurile cu sub 5 salvări strânse la final, fără bară.
  - Folosește textul lui vetto-brand și „Ideas” în loc de „Units”.
  - Are pagina ideii cu „Make it” și contul, plus Posting pe 4 conturi (fișa contului, lotul de meme cu „$X of $Y”, Numbers) și ⌘K.
  - **Acum: o recenzie independentă a detaliilor** (un agent care n-a lucrat la machete); designerul repară după ea.
  - Întrebările pentru Dumitru sunt pe tabla lui vetto-design.
- **Machetele de layout sunt gata (vetto-design, 8 oct, ~11:55), doar propunere, $0:** în [`propunere-2026-10-08/design/`](propunere-2026-10-08/design/), servite de HQ pe `localhost:8866` (doar pe mașina lui Dumitru). Patru machete cu conținut real, scurtat: Now (Home), Units cu imagini, Brand brain în 8 grupuri cu sugestiile ca „Review”, Radar · Patterns cu un singur „Group by”. Navigare: 5 locuri (Now · Radar · Units · Posting · Brand brain) plus „+” și căutare. Componente din cult-ui, motion-primitives și Watermelon (MIT), portate simplu; din Skiper UI nimic (termenii interzic copierea). Prima recomandată: Units cu imagini (~1 zi). Cinci întrebări pentru Dumitru, plus cele trei de la vetto-brand.
- **Propunere de layout și de text pornită (8 oct, ~11:25), la cererea lui Dumitru:** vetto-design (machete cu componente din cult-ui, motion-primitives, Watermelon, skiper40, portate simplu) și vetto-brand (reguli de scris, glosar, rescrieri). Fără schimbări în aplicație.
- **Scratchpad:** agenții paraleli împart același scratchpad și s-au suprascris. Regula nouă: fiecare lucrează în `<scratchpad>/<agent>/`.
- Nu sunt pornite încă: rețete v1 (1.3), editarea de mână (1.7), materialul real implicit (1.4).
- Nimic nu se unește în main fără da-ul lui Dumitru; merge-urile le face vetto-ops.

## 6. Sarcini (una pe agent)
- → vetto-publish: coada „De postat azi” și câmpul zilnic pentru descărcări.
- → vetto-design: meniul de pe telefon (nu se deschide).
- → vetto-flow: Home și „Next” arată pașii fluxului de conținut, nu sprinturile.
- → vetto-production: arată-i lui Dumitru ce se întâmplă cu #25 (fără să oprești nimic fără da), apoi verificarea așezării textului și oprirea între poze și clipuri.
- → vetto-ads: 3 pachete de campanie pentru 9-11 oct, fără nicio cheltuială.
- → vetto-ops: testele izolate de `production/hypit`, apoi backup-ul în afara laptopului, apoi curățenia (cu da).
- → vetto-brand: lista deciziilor de brand deschise și verificarea gramaticii.
- → vetto-pitch: nimic acum. Un one-pager doar după primele cifre de postare.
