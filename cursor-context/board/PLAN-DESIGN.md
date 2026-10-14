# Planul de design și structură Vetto

**Scris de:** Vetto HQ, 7 oct 2026.
**Surse:**
- analizele vetto-flow (structura), vetto-ops (tehnologia) și cercetarea pe cult-ui, Skiper UI, motion-primitives și Watermelon;
- auditul vizual al lui vetto-design, care se adaugă când e gata.

**Statut:** propunere. Fiecare fază pornește doar cu da-ul lui Dumitru.

**Ce cere Dumitru:** o platformă bine gândită, comodă, aranjată, interactivă și sugestivă, adică una care arată pasul următor.

---

## 1. Analiza

### Structura (vetto-flow)
- **De la o salvare la o postare: 10-15 clicuri, pe 4 pagini, cu 3 reîncărcări întregi.** Ținta e 5 clicuri pe 2 pagini.
- **Același lucru stă în prea multe locuri:**
  - o salvare e în `/radar/:id` și în `/units/:id`;
  - o piesă apare în 6 locuri, cu 6 seturi de acțiuni;
  - pe pagina unei salvări sunt 3 liste de „adaptări” și ~20 de formulare.
- **Planurile se pierd:** doar 7 din 19 planuri au fost salvate.
- **Coada de postare se umple:** o piesă nu poate fi lăsată deoparte, așa că toate variantele și refacerile așteaptă acolo la nesfârșit. Azi sunt 12 piese gata, care înseamnă ~7 idei.
- **Alina n-are cum să-i predea ceva lui Dumitru.** Precedentele se văd doar pe `/brand`, nu acolo unde se aleg lucrurile.
- **12 feluri de lucru în fundal reîncarcă toată pagina** la 4-5 s.
- **Tests** (sprinturi, porți, drops) nu sunt folosite.

### Tehnologia (vetto-ops)
- Paginile se fac pe server, JavaScript-ul e simplu (~16 KB pe pagină), nu există pas de build și nu există compresie.
- Tiparul din #81 (formular trimis în fundal, se schimbă doar bucata de pagină, apoi Undo) e sămânța pentru tot ce e „pe loc”.
- **React costă mult:**
  - +90-130 KB pe telefon;
  - +150-250 MB de pachete în fiecare copie de lucru a agenților;
  - un pas de build;
  - conflicte între CSS-ul nostru și Tailwind.
- O rescriere completă ar însemna 22 de rute de refăcut, în luna în care suntem judecați pe descărcări.

### Bibliotecile (cercetare)
- **cult-ui** și **motion-primitives:** MIT, active, bune. **Watermelon:** foarte nou, bun ca idei, slab la accesibilitate. **Skiper UI:** risc de licență (65% plătit, termenii interzic copierea); skiper40 sunt doar 5 stiluri de link, ~10 linii de CSS.
- **~2/3 din ce ne trebuie se poate face fără React**, cu ce oferă azi browserul nativ: `<dialog>`, popover, View Transitions, animații CSS.

### Vizualul (vetto-design)
Auditul s-a făcut pe telefon (375 px) și pe desktop, ca Dumitru și ca Alina. Are 53 de capturi, în `scratchpad/vetto-design/audit/shots/`.
- **Pagini foarte lungi pe telefon** (măsurate în ecrane):
  - salvarea din Radar: 24;
  - Brand brain pentru Alina: 43, cu 93 de câmpuri doar de citit;
  - „To post today”: 18, iar 39 din 72 de butoane sunt sub 44 px.
- **Ordinea urmează sistemul, nu munca.** Chat-ul stă sub adaptările pe care le creează. Postarea vine înaintea melodiei. Piesele unei unități stau câte una pe rând, cu 2/3 din lățime goală.
- **Alegerea look-ului e departe de previzualizarea pe care o schimbă.**
- **Pasul următor apare doar pe Home.** Pe paginile fluxului nu există.
- **Prea multe variante pentru același lucru:**
  - 7 feluri de butoane, iar o pagină are 7 butoane principale deodată;
  - 6 feluri de etichete;
  - 4 feluri de contoare;
  - 3 feluri de toasturi;
  - 3 feluri de tab-uri.
- **Accente negre rămase:** toastul de succes, bifa, fundalul din spatele video-urilor, focusul.
- **Previzualizările sunt playere goale de browser,** nu arată ca pe TikTok sau Instagram. Listele Units și Productions n-au nicio imagine.
- **Erori brute:** coduri de provider, id-uri TikTok, „Not set up on this machine…”. Paginile 403 și 404 sunt text simplu.
- **Așteptarea arată ca o avertizare** (portocaliu). Doar 7 din ~134 de formulare spun că lucrează.
- **Zgomot de mișcare:** titlul de pe Home scris literă cu literă, un arc de 0,8 s la apăsare, shimmer pe orice rând cu „…”.

---

## 2. Propunerea

### Principii (precedente, nu reguli)
1. **Piesa e vedeta.** O arăți cum o vor vedea urmăritorii, înaintea oricăror date.
2. **Un singur pas următor.** Fiecare ecran spune ce faci acum. Restul e la un clic.
3. **Previzualizarea rămâne la vedere.** O schimbare și rezultatul ei stau pe același ecran.
4. **Calm din start.** Mișcarea explică doar o schimbare: cel mult 300 ms, nimic care se mișcă în repaus. Cine a cerut mișcare redusă primește mișcare redusă.
5. **Ghidează, nu împinge.** Vetto sugerează cu un motiv („Sugerat, pentru că…”). Echipa alege, editează sau ignoră. Banii doar cu da.
6. **Telefonul e scena principală.** Degetul Alinei dă mărimile și ordinea.
7. **Cuvinte simple la suprafață.** Id-urile, costurile și log-urile stau sub „Details”. Spectrum doar pe acțiunea principală, fără accente negre.

### Structura: 5 locuri și „+ Create”
| Loc | Ce e |
|---|---|
| **Acum** (Home) | Un inbox cu ce te așteaptă, cu acțiunea direct pe card: postează, trimite în schițe, marchează postat, aprobă (cu totalul), filmează pentru un plan, alege o variantă, scrie descărcările de azi, repară o eroare. Ce trimite Alina stă sus. |
| **Radar** | Ce intră: salvări, reclame câștigătoare, conturi, tipare. |
| **Unități** (studioul) | O tablă pe etape: De planificat · Așteaptă material · În lucru · Gata · Postat. **O singură pagină pe idee, cu tab-urile Original · Plan · Piese · Reclame · Rezultate.** O piesă se deschide în pagina ideii ei. |
| **Postare** | Coada, ce s-a postat cu cifrele lui, descărcările. |
| **Brand brain** | Precedente, look-uri, rețete, brand book. |
| **„+ Create” și ⌘K** | Pe orice pagină: lipește un link, urcă material, pornește un carusel sau un static, sari la orice `#id`. |

Tests trece în meniul de cont.

### Trusa de componente (din cele 4 biblioteci, refăcute în codul nostru)
| Componentă | Din | Unde |
|---|---|---|
| Actualizări pe loc și Undo cu numărătoare | #81 și Watermelon timed-undo | toate acțiunile pe loc |
| Bara de pași Salvare → Plan → Fă-o → Postare | Watermelon step-indicator | pagina ideii |
| „Sugerat, pentru că…” | (al nostru) | rețetă, look, rută, melodie |
| Starea „se gândește” (shimmer Spectrum) | motion-primitives text-shimmer | Claude, analize, generare |
| Evidențiere care alunecă | motion-primitives animated-background, cult halo-segmented | tab-uri, alegerea look-ului |
| Tranziții pe direcție | transition-panel, direction-aware-tabs | tab-uri, pași |
| Carduri de piesă care se deschid | cult expandable (View Transitions) | piese, reclame |
| Acțiuni rapide care cresc din buton | morphing-popover, cult popover-form | meniul unei piese |
| Progres și numere animate | cult halo-progress, animated-number | joburi, contoare |
| Strălucire Spectrum pe pasul sugerat | glow-effect, border-trail | acțiunea următoare |
| Paleta de comenzi ⌘K | Watermelon command-search (ca model) | peste tot |
| Mai târziu: timeline cu tăiere de clipuri și melodii | Watermelon scrub-slider | editorul (noiembrie) |

### Tehnologia
- **În octombrie: cod simplu, îmbunătățit, fără React.**
  - Componentele stau în `public/fx/`, fiecare cu sursa și licența MIT scrise sus.
  - Actualizările pe loc folosesc idiomorph (~3 KB), iar trecerea între pagini folosește View Transitions.
  - Compresie pentru tot ce trimite serverul.
- **În noiembrie:** evaluăm insulele React doar pentru suprafețele cu adevărat complexe (timeline-ul editorului, reordonarea prin tragere). Au buget de mărime și teste în browser.

---

## 3. Planul pe faze

### D0: Fundația (~1 zi)
| Pas | Cine | Efort |
|---|---|---|
| Compresie (gzip sau Brotli) și cache pentru fișierele statice. Nimic nu se schimbă vizual. | vetto-ops | S |
| `public/fx/swap.js`: zonele „live” se actualizează fără reîncărcare pe cele 16 pagini cu joburi. Rămân poziția de scroll, focusul, textul scris și secțiunile deschise. Formularele marcate se trimit în fundal. | vetto-design | M |
| View Transitions între pagini; jetoane de mișcare (`--dur`, easing); mișcare redusă peste tot. | vetto-design | S |
| Reparații pe Home: „gata de postat” duce la `/to-post` și ține cont de piesele marcate de mână; căsuța de descărcări; câmpul „why” devine opțional. | vetto-flow | S |
| Curățenie vizuală: fără accente negre (toast de sticlă, fundal deschis la video, bifa cu Spectrum); o singură stare „Vetto lucrează” (pasul, timpul, costul) și `data-busy` pe formularele lente; erorile în cuvinte simple, cu id-urile sub „Details”; 403 și 404 cu aspectul aplicației; scoatem mișcarea care face zgomot. | vetto-design | S |

**Gata când:** nicio pagină nu se mai reîncarcă întreagă cât rulează ceva, trecerea între pagini e lină și cifrele de pe Home sunt corecte.

### D1: Inbox-ul și trusa de componente (~2 zile)
| Pas | Cine | Efort |
|---|---|---|
| Home devine **Acum**, un inbox cu acțiunile pe card. | vetto-flow și vetto-design | M |
| Trusa v1: bara de pași, „Sugerat, pentru că…”, shimmer-ul, evidențierea care alunecă, Undo cu numărătoare, strălucirea pe pasul următor, numerele animate. | vetto-design | M |
| Meniul în 5 locuri, plus butonul „+ Create”. Tests trece în meniul de cont. | vetto-design | S |
| O piesă poate fi aleasă, lăsată deoparte sau alternativă. Coada strânge variantele sub piesa-mamă. | vetto-publish și vetto-production | S-M |
| **Pasul următor pe fiecare pagină a fluxului** (salvare, unitate, piesă, To post), lipit jos pe telefon. | vetto-design și vetto-flow | M |
| **Pagina piesei pe două coloane:** previzualizarea fixă lângă look și controale; pe telefon, o previzualizare mică lipită sus. | vetto-design și vetto-production | M |
| **„To post today” pe telefon:** un card compact, un singur buton „Share to TikTok” (meniul de partajare al telefonului, cu fișierul), restul într-un meniu, butoane de 44 px. | vetto-publish și vetto-design | M |
| Imagini pe listele Units și Productions (primul cadru, care pornește la hover); piesele unei unități într-o grilă. | vetto-design | S |
| Ordine în componente: un singur buton principal pe secțiune, un fel de contoare, două feluri de etichete, tokenii curățați. | vetto-design | M |

### D2: O singură pagină pe idee (~3 zile)
| Pas | Cine | Efort |
|---|---|---|
| Pagina unității cu tab-urile Original · Plan · Piese · Reclame · Rezultate. `/radar/:id` și `/units/:id` se unesc, iar linkurile vechi redirecționează. Adaptările vechi se strâng. | vetto-flow și vetto-design | L |
| Planul se salvează singur. Un singur „Fă-o”, cu ruta propusă („Sugerat, pentru că…”). | vetto-flow | M |
| Piesa se deschide în pagina ideii. **Cuvintele se editează de mână, pe loc**, cu alegerea look-ului și randare gratuită (pasul 1.7 din valul 2). | vetto-production și vetto-design | M |
| Paleta ⌘K și „+ Create”, în cod simplu, cu `<dialog>` nativ. | vetto-design | M |
| Starea joburilor live: o rută de stare și o tavă în bara de sus; coada de lucru stă în bază. | vetto-ops | M-L |

### D3: Sugestiv (~2 zile)
| Pas | Cine | Efort |
|---|---|---|
| Rețeta, look-ul și branding-ul propuse în chat-ul de plan, cu dovada precedentului (pasul 1.6). | vetto-flow și vetto-brand | M |
| Tab-ul Rezultate și „Fă alta ca asta”, care pornește cu aceeași rețetă și același look. | vetto-publish și vetto-flow | M |
| Calea de pe telefon a Alinei: link direct din Shortcut și „Trimite lui Dumitru”, cu o notă. | vetto-flow | S-M |
| Carduri de piesă care se deschid și acțiuni rapide care cresc din buton. | vetto-design | M |
| **Previzualizare ca în TikTok și Instagram:** ramă cu descrierea, sunetul și butoanele din dreapta, pe Showcase și în To post. | vetto-design | M |
| Pagini scurte pe telefon: textul de ajutor sub un „i”, slide-urile caruselului într-un rând care se derulează lateral, Brand brain ca text simplu pentru Alina. | vetto-design, vetto-production și vetto-brand | M |

### D4: Noiembrie
- Editorul cu timeline: tăierea clipurilor și a melodiei, reordonare prin tragere.
- Dacă e nevoie, prima insulă React, cu buget de mărime, teste în browser și CI.

### Cum se leagă de valul 2 din Faza 1
- **În paralel cu D0-D1** (doar motorul, fără interfață): AI în doi pași fără plată dublă, registrul de rețete v1, verificarea textului legată de randare, precedentele înregistrate pe fiecare piesă.
- **Interfața lor intră în D2-D3, cu trusa de componente:** editarea de mână și rețeta propusă în chat.

---

## 4. Ce trebuie să decidă Dumitru
1. **Tehnologia:** cod simplu, îmbunătățit, în octombrie; React se evaluează în noiembrie, doar pentru editor. Recomandare: da.
2. **Meniul în 5 locuri, cu Tests în meniul de cont.** Recomandare: da.
3. **Un plan scris automat la fiecare salvare** (~$0,07 pe salvare, plătit). Taie un pas.
4. **Cele 26 de salvări vechi, neadaptate:** le arhivăm? Se pot readuce oricând.
5. **Pornim D0 și, în paralel, motorul din valul 2?**
