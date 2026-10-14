# vetto-design · Opțiunea B a propunerii de layout · 8 oct 2026

Statut: propunere. Nimic schimbat în aplicație, niciun PR, $0. Deschide `index.html` din folderul ăsta (pe HQ: `localhost:8866/b/`): fiecare pagină are **Azi · A · B** una lângă alta, pe desktop și pe telefon.
Date reale dintr-o copie a bazei live (8 oct, 12:03, cod `4aee7ae`), preview propriu pe `127.0.0.1:8863`. Capturi: `shots/` (B), `before/` (azi). Pe orice pagină, **Notes** (stânga jos) arată notițe numerotate („ce repară blocul ăsta”) și **States** (gol, se încarcă, eroare etc.).

## Pe scurt
- Aceeași direcție ca A, executată mai atent: **fără gradient pe date**, mai mult aer, mai puține chenare, o singură scală de text, textul final al lui vetto-brand.
- **Graficul din Patterns refăcut** după skill-ul `dataviz`: o singură culoare plină, o singură scală, cifra la vârful barei, rândurile cu prea puține salvări la final, în cuvinte.
- **Două pagini noi**, acolo unde se face munca: **pagina unei idei** (cu „Make it” și alegerea contului) și **Posting** pentru cele 4 conturi TikTok.
- Cele 3 decizii ale lui Dumitru de azi (prin HQ) sunt în machete: contul ales la „Make it”, planul Alinei pe cont, lotul de meme pornit de Alina.
- Verificat cu scripturi, nu din ochi: 50 de rulări (6 pagini × stări × 375/768/1440): 0 derulări laterale, 0 ținte sub 44 px pe telefon, 0 texte sub AA, 0 erori în consolă, 0 imagini fără `alt`, fontul încărcat.

## Ce s-a schimbat față de A, pe pagini
| Pagina | A | B | De ce |
|---|---|---|---|
| **Toate** | Spectrum pe avatar, pe pasul curent, pe chip-ul de grup, pe contorul „hot” | Spectrum doar pe butonul principal al paginii și pe linia locului curent din meniu. Avatar cu inițială pe gri, pasul curent în ink, cifre fără gradient | „Gradient doar unde e brandul” |
| | 7 mărimi în jetoane plus altele scrise de mână (9, 10, 11, 22, 26, 34 px); colțuri 8/12/16/22 plus 6, 7, 10, 14 px | 6 mărimi (12 · 14 · 16 · 20 · 28 · 40), 2 grosimi; colțuri: 12 suprafețe, 8 miniaturi, pastilă pe controale; grilă de 8 px | Consistență, ritm |
| | Iconuri randate la mărimi diferite, grosimi diferite | Un set, 20 și 16 px, amândouă cu linie vizuală de 1,5 px | Același desen peste tot |
| | Bara de sus și meniul copiate în fiecare pagină | Injectate dintr-un singur loc (`b.js`), deci identice | Nicio diferență între pagini |
| **Now** | „Waiting for you” (5), țintă descărcări, cifre în serif | „Needs you · 4” (textele lui vetto-brand), țintă **vouchere** (descărcări sub States), cifra țintei în sans, ziua pe cele 4 conturi în cardul Next | Ținta nu e aleasă; cardul merge cu amândouă |
| **Ideas** (A: Units) | Chip-uri de etapă, bare de pași, nota omului pe card, cadre 3:4 pe telefon | Poza, titlul (2 rânduri, aliniate pe rând), **un** chip de stare, sursa. Pe telefon filtrul e 5 cifre (nimic tăiat) și cadre 4:5 | Mai puțin de citit, carduri aliniate |
| **Brand brain** | Card în card (sugestia în intrare), 3 persoane ca card gri | Un grup pe ecran; intrarea nu e card, doar sugestia are o cutie (nuanță indigo plină); rezumat ≤ 20 de cuvinte + puncte + o linie de dovadă (vetto-brand §4) | Fără card în card |
| **Patterns** | Bare cu gradient, hașuri, „n=” | Vezi mai jos | Feedback-ul lui Dumitru |
| **O idee** (nou) | – | Calea în cuvinte (Saved · Planned · Made · Posted · Results), un pas următor („Make a piece for Double: e cu 1 sub ținta de azi”), 5 tab-uri, piesele în grilă, fiecare cu contul și setările lui | D2 din PLAN-DESIGN, decizia 1 |
| **Posting** (nou) | – | To post · Posted · Numbers; cele 4 conturi ca filtru (ținta de azi, ce așteaptă, „1 short”); coada pe cont; planul contului; lotul de meme; acțiuni pe mai multe | Testul cu 4 conturi, deciziile 2 și 3 |

## Graficul din Patterns, înainte și după (`shots/chart-a.png`, `shots/chart-b.png`)
- **Forma:** listă ordonată, o bară pe rând (sarcina e „compară mărimi”), nu tabel cu 6 coloane. O singură serie, deci fără legendă; titlul spune ce e.
- **Culoarea:** una, plină, `#6475bb` (oklch 58% 0.11 272): 4,4:1 pe alb, trecută prin `validate_palette.js` (toate verificările PASS). Fără gradient, fără hașuri.
- **Semnele:** bară de 12 px, capăt rotunjit de 4 px, pătrată la bază, toate din aceeași linie; o linie subțire la 1× („usual”); cifra la vârful barei, cifre tabulare; 56 px rezervați la dreapta, ca eticheta să nu iasă niciodată din rând.
- **Rândurile cu prea puține salvări** (sub 5 cu vizualizări): fără bară, la final, sub „Too few saves to tell (i)”, mai stinse, cu cifrele scrise („172.7× usual · 0.34% shared”) și exemplele (nume ruse incluse, tăiate frumos). 172,7× nu mai e cea mai lungă bară.
- **Share rate** e a doua cifră, mică, aliniată la dreapta; „Rank by” schimbă ordinea, barele și scala împreună (vs. usual · Shared · Views) și are **Table**, varianta-tabel completă (cu `n`).
- **Formatare:** 1,033,700 → 1.0M · 0.0050% → <0.01% · `n=` trece în „i” și în tooltip-ul de pe rând („median of 13 saves with numbers (of 16)”).
- În A apărea „3.1× · 16 saves” cu `aria-label` „13 saves”: în B cifrele vin dintr-un singur set de date, deci textul, tooltip-ul și `aria-label` spun același lucru.

## Îmbogățirile arătate (sursa: `vetto-flow/enrichments.md`, v1)
| # vetto-flow | Ce | Unde în B | Problema pe care o rezolvă |
|---|---|---|---|
| 1 | Contul e primul lucru ales | idee → „Make it” (cont + setările lui), Posting (contul pe fiecare piesă), Now (ziua pe conturi) | 1 cont legat din 4 planificate; fără cont, nu știi pe ce cont pleacă piesa și ce look are |
| 2 | Cifrele de seară într-un ecran | Posting → Numbers | 0 cifre în bază; azi se scriu în 3 locuri, iar voucherele pe cont nicăieri |
| 6 | „Make another like this” | idee → Results (stare „after”, cifre de probă marcate) și meniul „…” al piesei | Pentru „Dublăm ce merge” (19-25 oct) trebuie refăcută rețeta de mână |
| 8 | Acțiuni pe mai multe | Posting (bifezi → Mark posted · Send to drafts · Move to…) | 12 piese care așteaptă, fiecare cu acțiunile ei, una câte una |
| 12 | ⌘K | pe toate paginile (caută #id, autor, comenzi) | o piesă apare azi în 6 locuri; un #id se caută prin meniuri |

**Deciziile lui Dumitru din 8 oct (prin HQ), arătate:**
1. Contul se alege la „Make it” și rămâne pe piesă: foaia „Make it” (cont → „Starts with”: look, branding, lungime, eticheta AI; se schimbă la alegerea contului, se pot schimba pe piesă). Piesele vechi fără cont stau în Posting la „Made before accounts”, cu „Move to Meme”.
2. Planul Alinei în Vetto: fișa de 5 câmpuri pe cont (For whom · What we test · Formats · How often · How we measure), vizibilă când alegi un cont în Posting; „How often” e ținta de pe tile („0 of 3 today”). Textul e punctul de pornire din PLAN-CONTURI, marcat ca atare.
3. Lotul zilnic de meme: Alina îl pornește („Make 3 photos · about $0.45”), pozele întâi, clipurile doar după un da (#85), „Monthly budget: $X of $Y used” (suma nu e fixată, deci nicio cifră inventată).
Numele celor 3 conturi noi sunt marcate „provisional name”; „@feedme_memes_amsterdam_x” e un nume de test de 25 de caractere.

## Lista de detalii verificate
Scripturile: `audit.mjs` + `audit-page.js` (în pagină, pe culorile calculate), `tabfocus.mjs` (tastatură reală), `shoot.mjs`. Rezultatele brute: `audit-1.json`, `audit-2.json`.

| Detaliul | Cum am verificat | Rezultat |
|---|---|---|
| Nicio derulare laterală la 375, 768, 1440; nimic tăiat sau suprapus | `scrollWidth` + fiecare element (și straturile fixe: dialog, bara Next, tab bar), toate stările | **Trece**: 50/50. Am prins 2 probleme pe drum: foaia „Make it” se lățea pe telefon (reparat) și un `.sr-only` din `<th>` ieșea din tabel, exact ce raportase vetto-publish pe `/downloads` (reparat cu `th, td { position: relative }`, de dus și în `style.css`) |
| Ținte de 44 px pe telefon | toate linkurile, butoanele, câmpurile, `summary`, `[role=button]`, cu aria `::after` și eticheta radio-urilor | **Trece**: 0 sub 44 (la prima rulare erau peste 20: select-uri, tab-uri de 40 px, chip-uri de tărie, butoane „…”) |
| Contrast AA | fiecare text vizibil, culoarea calculată pe canvas, cu transparența și opacitatea; testat întâi pe un text gri pus intenționat (1,73:1, prins) | **Trece**: 0 sub 4,5:1 (3:1 la text mare). Textul de pe poze e exclus (au fundal propriu) |
| 0 erori în consolă | CDP: excepții, `console.error/warn`, erori de rețea | **Trece** (am scos 404-ul de favicon și o tranziție anulată la încărcare) |
| Imaginile au `alt` | `img:not([alt])` | **Trece**: 0. Cele decorative au `alt=""`, titlul e în link |
| Fontul | `document.fonts.check` pe Koh Santepheap 300 | **Trece**; doar titlurile de pagină îl folosesc, cifrele sunt în sans |
| Focus vizibil, tastatură | Tab real până la un buton: inel indigo de 2 px; tab-urile se mută cu săgețile; ⌘K cu ↑↓ și Enter; „i” și meniurile cu Esc (Popover API) | **Trece**. De adăugat în aplicație: un link „Skip to content” (12 Tab-uri până la primul rând pe Now) |
| Hover, apăsat, dezactivat | definite o dată în `b.css`; arătate în `index.html`, la „The system” | **Trece** (hover și apăsat se văd doar live) |
| `prefers-reduced-motion` | CSS global + JS: fără video la hover, fără View Transitions | **Trece** (verificat în cod) |
| Aliniere la grilă, spații egale | tokeni de 8 px; titluri de 2 rânduri rezervate pe carduri ca chip-urile să stea pe aceeași linie; secțiuni la 48 px (40 pe telefon) | **Trece**, din capturi |
| Cifre tabulare; aceeași formatare | `tabular-nums` în coloane și contoare; cifrele mari proporționale; un singur set de funcții de formatare în Patterns | **Trece**. Reguli: 2.1× · 0.31% · <0.01% · 2,985 · 16.8K · 1.0M · 8 Oct · $15.22 |
| Texte lungi și ciudate | titlu rus cu emoji (#2), „ПП Рецепты от @mmarina_brownie”, „𝒞 🦢”, „username847378394636”, titluri de 70 de caractere, cont de 25 | **Trece**: tăiate la 1-2 rânduri cu „…”, textul întreg la hover (`title`) și la atingere (se deschide pe loc) |
| Stări | Patterns: se încarcă, gol, eroare · Ideas: se încarcă, gol, eroare, un singur element, multe (+26) · Now: gol, eroare, descărcări · Posting: gol, Meme, bulk, Numbers · idee: Make it, after | **Trece** (din „States”) |
| Fără imagine | „No preview” cu icon pe gri plin (nu „No frame yet” pe gradient) | **Trece** (#70, #65, #33, #17 „Not made yet”) |
| Fără mod întunecat | – | Nu există, intenționat |
| Ce **n-am** verificat | iPhone real (Safari), cititor de ecran pe tot fluxul, hover/apăsat în capturi | Rămân pentru testul cu Alina |

## Întrebări pentru Dumitru
1. **Ce direcție construim, A sau B?** *Recomand B*: același plan ca A, dar cu sistemul scris (scală, grilă, colțuri, culori) și cu stările desenate. Ordinea: Patterns (graficul, S), apoi Ideas cu poze (S-M), apoi Posting pe 4 conturi (M, cu vetto-publish, după #58).
2. **„Ideas” sau „Units” în meniu?** vetto-brand vrea să dispară „unit”, dar în glosarul lui „Idea” e „un fel de a adapta o salvare” (cardul ar spune „3 ideas” pe pagina „Ideas”). *Recomand „Ideas”* pentru loc și pentru pagina unei idei, iar vetto-brand să găsească alt cuvânt pentru sugestiile de o linie din analiză, ca un cuvânt să însemne un singur lucru.
3. **Ținta de pe Now: vouchere sau descărcări?** Cardul merge cu amândouă (descărcările sunt sub States). *Recomand* ținta aleasă pe Now, iar cealaltă cifră doar în Posting → Numbers.
4. **Posting deschis pe „All accounts” sau pe contul omului?** *Recomand* ultimul cont ales de fiecare om (Alina pe contul ei, Dumitru pe Double), cu „All” la un clic.
5. **Bara de jos pe telefon** (rămasă deschisă din A). *Recomand: da*; toate machetele B o folosesc.

## Fișierele
`index.html` (comparația) · `now.html` · `ideas.html` · `idea.html` · `posting.html` · `brand.html` · `patterns.html` · `b.css` (sistemul) · `b.js` (bara de sus, ⌘K, tab bar, Notes/States, porturile) · `img/` · `shots/` · `before/` · scripturi: `shoot.mjs`, `before.mjs`, `audit.mjs`, `audit-page.js`, `tabfocus.mjs`, `probe.mjs`, `cdp.mjs`, `make-img.sh`.
Componente: aceleași porturi ca în A (cult-ui, motion-primitives, Watermelon; MIT; doar comportamentul, refăcut în JS/CSS simplu, sursa scrisă sus). Nimic din Skiper UI. Fără React.
