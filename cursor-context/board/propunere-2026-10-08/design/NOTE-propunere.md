# vetto-design · Propunere de layout, text și navigare · 8 oct 2026

Statut: propunere. Nimic schimbat în aplicație, niciun PR, $0. Machetele: `index.html` (deschide-l direct în browser).
Cifrele brute: `audit-raw.md`. Capturi: `shots/` (propunerea) și `before/` (azi, pe copia bazei live).

## 1. Auditul (copie a bazei live, 8 oct 11:18, cod `4aee7ae`, ca Dumitru)
| Pagina | Ecrane desktop → telefon | Cuvinte la vedere | Din care ajutor | Altele |
|---|---|---|---|---|
| Brand brain | 23,1 → 44,8 | 4.416 + 2.006 în 67 de câmpuri | 2.488 | 1.121 cuvinte repetate; 35 de ancore |
| Sugestiile din Brand brain | – | 1.571 | – | 845 (54%) identice cu textul de deasupra; ICP: 135 din 182 |
| Units | 3,6 → 10,0 | 1.151 | 363 | 79 de etichete, 0 imagini; 26 din 37 au 0 piese |
| Home | 2,1 → 2,9 | 314 | 109 | un cod brut de furnizor |
| Radar · salvarea #72 | 13,1 → 23,9 | 3.239 | 1.438 | 14 cuvinte de conținut pe primul ecran al telefonului; 1.360 repetate |
| Unitatea #72 | 10,3 → 15,2 | 1.507 | 927 | analiza de 114 cuvinte, a doua oară |
| Producția #23 | 7,5 → 11,4 | 1.158 | 691 | primul ecran e media (bine) |
| To post | 6,6 → 18,4 | 1.000 | 466 | „Sound: the video keeps its own sound.” de 7 ori; 8 butoane principale |
| Downloads | 1,3 → 1,7 | 148 | 63 | ok |
| Radar · Patterns | 1,5 → 2,3 | 363 | 193 | 24 de controale înainte de prima cifră; tabel de 661 px pe un ecran de 375 |

Machetele, măsurate cu același script: Now 1,1 → 1,9 ecrane, 146 de cuvinte (de la 314); Units 1,4 → 3,0, 218 cuvinte, 9 imagini (de la 1.151 și 0); Brand brain ~2,3 → 3,6 ecrane pe grup (de la 23 → 45 pentru tot); Patterns 1,1 → 1,7, 128 de cuvinte, 9 controale înainte de date (de la 24), datele încep la 413 px pe telefon (de la 552), fără derulare laterală.

## 2. Principii (precedente pentru interfață)
1. O idee pe titlu, cel mult un rând sub el.
2. Rezumatul întâi, textul întreg la deschidere.
3. Schimbarea se arată ca diferență, nu ca textul întreg de două ori.
4. Imaginea în locul descrierii.
5. Un singur lucru cere atenția pe ecran.
6. Cifra are o etichetă de 1-3 cuvinte; explicația stă sub „i”.
7. Fiecare rând duce la o acțiune; ce nu duce nicăieri pleacă în „Details” sau în altă pagină.
8. Citești întâi, editezi la cerere.

## 2b. Navigarea
- Azi: 6 locuri sus, fiecare cu un meniu; Radar are 6 sub-tab-uri; Patterns mai are 14 tab-uri de etichete și 4 filtre; Brand brain are 35 de ancore (de 3 ori „Caution”, de 3 ori „The pieces”, „Trait 1/2/3”). „Download” (Radar) și „Downloads” (sus) sunt lucruri diferite cu aproape același nume. O salvare are două adrese.
- Propunere: 5 locuri (Now · Radar · Units · Posting · Brand brain), aprobate pe 7 oct, plus „+ Create” și căutarea (⌘K). Cel mult un rând de navigare sub titlu.
- Radar: Saves · Patterns · Tensions · Accounts. „Download” trece în „+ Create”; „iOS Shortcut” în meniul de cont.
- Patterns: 14 tab-uri → un „Group by” cu 4 grupe de opțiuni; 4 filtre → un buton „Filters”, iar doar filtrele schimbate apar ca etichete.
- Brand brain: 35 de ancore → 8 grupuri cu nume simple; „Brand book” devine un link; pe telefon, grupurile sunt un rând lipit sus.
- Units: fără sub-tab-uri (Productions intră în pagina unității în D2; Ads library trece în Radar).
- Telefon: bara de jos cu cele 5 locuri, deasupra ei bara „Next” (cere da-ul lui Dumitru).

## 3. Componente
| Componentă | Repo | Licență | Unde | Portare |
|---|---|---|---|---|
| Filtru cu evidențiere care alunecă | cult-ui `halo-segmented` + motion-primitives `animated-background` | MIT | Units (etape), Patterns (sortare), Brand brain | S |
| „i” cu explicația | Watermelon `tooltip-animated` (doar modelul) | MIT | tot textul de ajutor | S, pe Popover API nativ |
| Detaliu la deschidere | motion-primitives `disclosure`, Watermelon `expand-details` | MIT | text întreg, coduri brute | S, `<details>` + CSS |
| Video la hover | cult-ui `hover-video-player` | MIT | Units, To post | S (doar comportamentul, ~25 de rânduri) |
| Bara de pași | Watermelon `step-indicator` | MIT | cardurile Units, pagina unității | S, doar CSS + aria |
| Undo cu numărătoare | Watermelon `timed-undo-action` | MIT | Use, Dismiss, Archive, Posted | S, peste toastul din #81 |
| Chenar care trece o dată | motion-primitives `border-trail` | MIT | doar cardul „Next” | S, CSS |
| Estompare la margine | Watermelon `scroll-fade` | MIT | rânduri care se derulează pe telefon | S, CSS |
| Editare pe loc | Watermelon `inline-edit` | MIT | Brand brain | M, cu `data-swap` (#86) |
| Numere animate | motion-primitives `animated-number`, cult-ui `rolling-number` | MIT | Now, contoare live | S |
| Diferența la sugestii | cod propriu (nicio bibliotecă nu are) | – | Brand brain, apoi planuri | M |
| Carduri care se deschid | cult-ui `expandable`, motion-primitives `morphing-dialog` | MIT | D3 | M; nu se portează 1:1 (folosesc „layout projection” din Motion); echivalentul cinstit e View Transitions |
Skiper UI: nimic. Termenii (skiper-ui.com/docs/terms-of-service, citiți pe 8 oct) interzic copierea și permit doar uz personal.
Watermelon: bun ca idei, slab la accesibilitate (ex.: `timed-undo-action` e un `div` clicabil, nu un buton; aproape fără `aria` și fără mișcare redusă). Portăm comportamentul, nu codul.

## 4. Planul
1. **Units cu imagini** (S-M, ~1 zi): cadru 9:16, etapa ca filtru, nota omului separată de sursă, cele 26 de salvări vechi într-un singur rând. Primul, pentru că se vede imediat și nu schimbă fluxul.
2. **Brand brain citit, nu editat** (M-L, ~2 zile, cu vetto-brand): 8 grupuri, un rând de rezumat, persoanele ca 3 carduri, sugestia ca diferență, „Edit” pe loc.
3. **Now** (M, ~1-1,5 zile, cu vetto-flow și vetto-publish): un „Next”, o listă „Waiting for you” cu o acțiune pe rând, ținta ca o bară, pipeline-ul ca o listă.
4. **Navigarea** (S-M, ~1 zi): 5 locuri, „+ Create”, Radar cu 4 tab-uri, Patterns cu „Group by”; bara de jos pe telefon doar cu da.
5. **Trusa în `public/fx/`** (M, în paralel): `segmented`, `popover-i`, `undo`, `hover-video`, `diff`, plus CSS.
Ce se schimbă în PLAN-DESIGN: „textul de ajutor sub i” și „Brand brain ca text simplu” trec din D3 în D1; trusa v1 primește filtrul, „i”, bara de pași, video la hover și diferența; „Home devine Acum” are acum o machetă; meniul de 5 locuri primește bara de jos pe telefon (întrebare).

## 5. Întrebări pentru Dumitru
1. Bara de jos pe telefon cu cele 5 locuri? Recomand: da.
2. Ce pagină intră prima? Recomand: Units.
3. Brand brain: un grup pe ecran sau toate unul sub altul? Recomand: un grup pe ecran.
4. Numele „Now” pentru Home și „Posting” pentru To post + Downloads? Recomand: da.
5. Rulăm arhivarea celor 26 de salvări vechi pe live (întâi `--dry-run`)? Recomand: da, Units scade de la 37 la 11 carduri.
