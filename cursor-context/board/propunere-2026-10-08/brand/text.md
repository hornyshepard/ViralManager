# Textele platformei: mai puțin, mai clar, la locul lui

**Propunere vetto-brand, 8 oct 2026.** Doar propunere: nimic schimbat în aplicație, nimic scris în baza live, niciun PR.
Interfața rămâne în engleză (exemplele „acum → propus” sunt în engleză); explicațiile sunt în română.
Măsurat pe o copie a bazei live (8 oct, 11:18), pe main `4aee7ae`, ca Dumitru (admin) și ca Alina (editor).

> **Pe scurt.** Paginile au mult text pentru că explică sistemul la vedere, repetă același lucru (sugestiile din Brand brain rescriu tot textul) și folosesc cuvinte interne („deep”, „adaptation”, „rulebook”). Propun 8 precedente de scris, un glosar de 7 cuvinte, rezumate de ≤ 20 de cuvinte pentru Brand brain cu textul întreg la un clic, sugestiile ca diferență și etichete scurte pe Home și pe carduri. Estimare: Home −60%, Content units −70%, Brand brain pentru Alina −90% la prima vedere. Nimic din brand brain și nimic din prompturi nu se schimbă fără da.

Cuprins: 1. Auditul · 2. Cum scriem (8 precedente) · 3. Glosarul · 4. Brand brain · 5. Home, Content units, Radar și celelalte pagini · 6. Verificarea · 7. Planul și întrebările

---

## 1. Auditul textului

### 1.1 Cifrele (cuvinte vizibile pe pagină, fără meniul de sus)

| Pagina | Cuvinte | Rânduri lungi (>20 de cuvinte) | Cuvinte în rândurile lungi |
|---|---|---|---|
| `/` Home (Dumitru) | 382 | 1 | 22 |
| `/` Home (Alina) | 289 | 1 | 22 |
| `/brand` Brand brain (Dumitru) | **7.327** | 66 | **4.198** |
| `/brand` Brand brain (Alina) | 7.172 | 65 | 4.171 |
| `/units` Content units | 1.144 | 6 | 155 |
| `/units/72` o unitate | 1.450 | 16 | 712 |
| `/radar/72` o salvare | **5.965** | 100 | 3.830 |
| `/productions/23` o piesă | 1.257 | 17 | 514 |
| `/to-post` | 1.218 | 1 | 37 |
| `/downloads` | 153 | 2 | 52 |
| `/radar/patterns` (adăugată la cererea lui Dumitru) | 325 | 2 | 98 |
| `/radar` lista de salvări | 1.777 | 27 | 753 |

Brand brain: 31 de secțiuni, 25 de sugestii „audit, 5 Oct” în așteptare (toate), 4.754 de cuvinte doar în intrări și sugestii.
Pentru Alina, fiecare secțiune are 3 câmpuri doar de citit (text, Yes, No): 31 × 3 = **93 de câmpuri** care arată ca formulare, dar nu se pot scrie (`routes/brand.js:150-155`, `readonly`).

**Ce înseamnă cifrele:** pe 3 pagini (Brand brain, salvarea din Radar, unitatea) peste jumătate din cuvinte stau în paragrafe de peste 20 de cuvinte. O mare parte e text scris de Claude (analize, planuri); acolo nu tăiem conținutul, ci îl punem în spatele unui rezumat. Restul e text scris de noi în cod (ajutoare, explicații), și acolo tăiem.

### 1.2 Ce am găsit, pe tipuri (exemple exacte, cu locul din cod; căile sunt sub `engine/`)

**A. Informație care duce la o acțiune (rămâne, mai scurtă)**
| Unde | Acum | De ce contează |
|---|---|---|
| Home, „Next” · `lib/next.js:179` | „Post the ready pieces · 12” + „They are made and checked. Downloads come from posts.” | Acțiunea e bună. A doua frază e explicație. |
| Home, contoare · `routes/core.js:152-155` | „1 plan waits for footage or photos”, „9 drafts to approve, about $15.22” | Cifra și verbul sunt informația; restul se poate scurta. |
| Downloads · `routes/posting.js:114` | „No numbers yet for 1 Oct, 2 Oct, … 7 Oct.” | Duce direct la acțiune (linkuri pe zile). Bun, rămâne. |
| Needs attention · `lib/next.js:150` | „#20 … Grand Prix: convoy recreation: the shot list needs a fix” + „Fix the shot list first: shot 1: 1.4s (min 1.5s)” | Acțiunea e repetată de două ori („needs a fix” și „Fix … first”). |

**B. Explicație pusă la vedere (merge sub un „i” sau dispare)**
| Unde | Acum (cuvinte) |
|---|---|
| Brand brain, sub titlu · `routes/brand.js:29` (`LEAD`) | „Precedents, not rules: what we tried, on which pieces, and how it went. Follow one, adapt it, or break it… nothing changes without you.” (36) |
| Brand brain, sub tab-uri · `routes/brand.js:143` | „Each entry reaches the prompts with its strength; an empty one stays out. Every save keeps a version.” (18). Cum funcționează promptul nu e treaba cititorului. |
| Brand brain, „What the pieces show” · `routes/brand.js:90` | „Vetto reads every finished piece: how its lines start, how it writes the name… you set how strong it is.” (45) |
| Brand book, sub titlu · `routes/brand.js:233` | „FeedMe's brand book as knowledge: its colours, typefaces… so it never decides how a save is adapted or produced.” (72) |
| Content units, sub titlu · `routes/units.js:299` | „Each Radar save and everything made from it: the original, the adaptations, the pieces and their variants, and the ad suggestions. Newest save first. A sprint concept with a video is a unit too.” (36) |
| Salvarea, chat-ul · `routes/radar.js:405` | „Say what you want: what, how, and from which material. … One Claude call per message.” (**78**) |
| Salvarea, materialul · `routes/radar.js:406` | „Add your own photos, videos or sound (up to 4 files a message). Claude sees them…” (58) |
| Salvarea, „Adapt it part by part” · `routes/radar.js:348` | „Every piece has four parts: style, layout, copy and strategy. Read them from the original first; then you choose…” (29) |
| Salvarea, adaptările vechi · `routes/radar.js:283` | „Written by an earlier analysis. Write the shot list for one, with or without BLOB, then generate its video; or adapt your own footage… New ones come part by part, below.” (35) |
| Piesa, variante · `routes/productions.js:391` | „One Claude call writes the batch (about $0.05-0.10), then the swap test says how branded their hooks are. Variants keep…” (74) |
| Piesa, look · `routes/productions.js:93-94` | „Now: TikTok Classic. A new look is used the next time it is rendered. TikTok and Instagram looks by default; the brand look for Branded pieces and campaigns. Keys 1-8 TikTok, letters Instagram, 0 brand.” (35) |
| To post today, sub titlu · `routes/posting.js:243` | „Every finished piece that is not posted yet, in the order to post it: your own material first, then AI-made, then vouchers… nothing here posts.” (37) |
| Downloads, sub titlu · `routes/posting.js:126` | „FeedMe's downloads, one day at a time, read from App Store Connect or FeedMe's data. The month is judged on them: 1,500 by 31 Oct.” (25) |
| Home, rândul „Free pick-up” · `lib/next.js:108` | „Picking it up is free: it reads the build that was paid for and exports the video.” (16) |
| Home, „Running by itself” · `routes/core.js:172-176` | 4 rânduri despre ce rulează singur (metrici, tensiuni, backup, research). Utile doar când ceva nu merge. |

**C. Repetat**
| Unde | Ce se repetă |
|---|---|
| Brand brain, „Suggested · audit, 5 Oct” · `routes/brand.js:45` | Sugestia rescrie **tot** textul intrării. La ICP: 135 de cuvinte acum, 182 în sugestie, diferența reală e de 47 de cuvinte (2 propoziții, adăugate la final). Pe toată pagina: 25 de sugestii, 1.571 de cuvinte doar în textul lor (3.178 cu exemple, motiv și sursă), majoritatea copiate din intrare. |
| Brand brain, tăria · `routes/brand.js:38-39, 84-85` | „Strong precedent / Experiment / Open / Didn't work” apare de **38 de ori** ca text pe pagină (fiecare listă de alegere e citită întreagă). Pentru Alina e un câmp blocat, nu o alegere. |
| Brand brain, sursa · date în `brand_rules` | „(Source: FeedMe Brand deck.)” în 14 intrări; „Based on: From the Brand deck and the facts confirmed on 4 and 5 Oct 2026. Confidence: …” în toate cele 25 de sugestii. |
| Salvarea · `routes/radar.js:297` și `routes/productions.js:545` | „Claude writes the words on it from this adaptation's beats and timing… at no charge. A video keeps up to 15 s.” de 2 ori pe aceeași pagină; „Rendered on this laptop, free.” de 2 ori, „at no charge” de încă 2 ori. |
| Salvarea și piesa · `lib/adapt.js:334`, `routes/productions.js:320` | „Commercial Music Library” de 6 ori pe salvare și de 2 ori pe piesă. |
| Salvarea · `routes/productions.js:140,150,157` | „with BLOB (only with Dumitru's or Alina's yes)” de 5 ori pe salvarea #72, la fiecare adaptare. |
| Salvarea, verificarea textului · `lib/textcheck.js:85,133` (al meu) | Aceeași greșeală („finding about” → „finding out about”) apare de **9 ori** pe o pagină: la Hook, Beat 1, Beat 2, Beat 4, „Words over the picture”… |
| Content units, carduri · `routes/units.js:313` | Nota de salvare („Funnel Matrix deck, TOFU example …: a viral format to adapt with FeedMe attributes, for views.”) e aproape aceeași pe 20 de carduri. |

**D. Jargon intern (Alina nu l-ar înțelege fără explicație)**
| Cuvânt | Unde apare | Ce înseamnă de fapt |
|---|---|---|
| „deep” | `routes/units.js:251,315` („5 adaptations · 2 deep”) | o adaptare care are deja plan cu timpi (shot list) |
| „adaptation” | 40 de ori pe `/units`, 14 pe salvare | 3 lucruri diferite: ideea scrisă de analiză, planul salvat din chat, piesa făcută din ele |
| „part by part” | `routes/radar.js:283,348`; `lib/next.js:188` („Give each of its 4 parts a direction”) | stil · layout · copy · strategie |
| „rulebook” | `routes/core.js:86` („Rulebook started”, pe Home la Dumitru), `routes/radar.js:405`, `routes/units.js:175,207`, `routes/vetto.js:148,206,241,247`, `routes/gates.js:60,63`, `routes/skilltests.js:69`, `routes/sprints.js:337` | Brand brain (numele vechi) |
| „Tests: sprints and gates” | `routes/core.js:113` | bucla veche de test, în afara fluxului |
| „Free pick-up”, „Hypit”, „build” | `lib/next.js:78,108` | video-ul plătit e gata și trebuie doar adus |
| „The provider refused it: InputImageSensitiveContentDetected.PrivacyInformation” | `lib/next.js:84` | Cloudflare/Seedance a refuzat poza (o față reală). #89 (vetto-design) ascunde codurile în mesajele flash, dar nu atinge `lib/next.js`. |
| „swap test” | `routes/radar.js:331`, `routes/productions.js:391` | cât de „al nostru” e hook-ul |
| „beat”, „anchor”, „mechanism”, „territory” | salvarea și unitatea | momentul din video, legătura cu FeedMe, trucul care ține atenția, tema |
| „TOFU / MOFU / BOFU” | notele de salvare, Brand brain | sus / mijloc / jos de pâlnie: vizualizări, distribuiri, descărcări |
| „ICP” | Brand brain | cui îi vorbim |
| „variant” | `/units`, piesa, glosarul (`routes/vetto.js:202`) | în glosar: o versiune a unui concept dintr-un sprint; pe piesă: o versiune a piesei cu alt hook. Două sensuri. |
| „Cap” | `lib/next.js:78,157` | plafonul lunar de cheltuieli |

**E. Text scris de echipă, nu de noi (nu-l rescriem, îl punem la locul lui)**
- Notele de salvare de pe carduri (`routes/units.js:313`): „Funny”, „Test”, „Paris”, „Hahshdjjdjdhd”, „Adapt by changint the lidl logo…”. Sunt ale echipei; între ghilimele, pe fiecare card, arată ca un citat important. Le mutăm pe pagina salvării, la „Why we saved it”.
- Analizele și planurile lui Claude (salvarea are 3.830 de cuvinte în paragrafe lungi). Nu se taie: rezumatul de o frază stă la vedere, restul sub „Read all”.

---

## 2. Cum scriem textul din interfață: 8 precedente (nu reguli)

Sunt puncte de plecare, cu tăria **Experiment**. Le încercăm întâi pe Home și pe Brand brain; le păstrăm ce merge (cuvinte pe ecran, clicuri până la acțiune, ce spune Alina) și le schimbăm oricând. Oricine le poate încălca pe o pagină anume, iar asta e un test.

| # | Precedentul | Lungimea de pornire | Înainte (din platformă) | După |
|---|---|---|---|---|
| 1 | **Titlul numește lucrul, nu-l explică.** Un substantiv pe care Alina îl știe. | 1-3 cuvinte, ≤ 24 de caractere | „Personality: the brand as a person” · „Where the work waits” + „between a save and a piece” | „Personality” · „In progress” |
| 2 | **O etichetă e o cifră și cel mult 3 cuvinte.** Cifra stă prima. Explicația merge în „i”. | ≤ 3 cuvinte, ≤ 20 de caractere sub cifră; o pastilă ≤ 2 cuvinte | „1 plan waits for footage or photos” · „5 adaptations · 2 deep” | „1 needs footage” · „2 plans” |
| 3 | **Un rând de ajutor spune ce faci aici, nu cum merge sistemul.** O singură frază. Ce e mai lung trece sub „i”. | ≤ 12 cuvinte, un rând pe telefon (~45 de caractere), maximum două | „Each Radar save and everything made from it: the original, the adaptations, the pieces and their variants… A sprint concept with a video is a unit too.” (36) | „Every save and what we made from it.” (8) |
| 4 | **Sub „i” stă cum funcționează:** prompturi, versiuni, ce laptop randează, surse, încrederea, ce scrie la fel pe mai multe pagini. **La vedere rămân** banii (doar când costă), ce așteaptă după tine și erorile. | „i”: ≤ 25 de cuvinte; mai mult duce la glosar | „Each entry reaches the prompts with its strength; an empty one stays out. Every save keeps a version.” la vedere, sub tab-uri | Șters de la vedere; în „i” lângă „version 10”: „Every save keeps a version. Empty entries stay out of the AI.” |
| 5 | **Butonul începe cu verbul și spune ce se întâmplă.** Prețul stă lângă buton doar când costă. | verb + obiect, ≤ 3 cuvinte, ≤ 20 de caractere | „Go” (Home) · „Suggest updates from our choices” · „Type a day” | „Open the queue” · „Suggest updates · $0.05” · „Add downloads” |
| 6 | **O eroare spune ce s-a întâmplat și ce faci, în cuvinte simple.** Codul furnizorului stă sub „Details”. | ≤ 15 cuvinte + un buton | „The provider refused it: InputImageSensitiveContentDetected.PrivacyInformation. About $2.00 may have been charged.” | „The video service refused a photo: it may show a real person. Up to $2 may be charged.” [Change the photo] · Details: codul |
| 7 | **O schimbare propusă arată diferența, nu textul de două ori.** Verde ce intră, tăiat ce iese, gri ce rămâne (strâns). | diferența întreagă, plus motivul în ≤ 15 cuvinte | Sugestia la ICP: 182 de cuvinte, din care 135 sunt textul de acum | „+ All three live in the Netherlands. + A piece speaks to one of them through the situation, not the name. …” (47) |
| 8 | **Un cuvânt pentru fiecare idee, peste tot** (glosarul din §3). Același lucru are același nume pe Home, în meniu, pe card și în „i”. | — | „adaptation” pentru 3 lucruri; „variant” pentru 2; „rulebook” și „Brand brain” pentru același lucru | Idea · Plan · Piece · Variant · Precedent · Brand brain |

**Lungimi recomandate pe locuri (pentru machetele lui vetto-design):**

| Locul | Maxim | Exemplu |
|---|---|---|
| Titlul paginii | 3 cuvinte / 24 de caractere | „Brand brain” |
| Rândul de sub titlu | 12 cuvinte / 90 de caractere (2 rânduri pe telefon) | „Every save and what we made from it.” |
| Eticheta de sub o cifră | 3 cuvinte / 20 de caractere | „ready to post” |
| Pastilă (stare) | 2 cuvinte / 14 caractere | „Needs footage” |
| Buton | 3 cuvinte / 20 de caractere | „Add downloads” |
| Titlu de card | 1 rând / 40 de caractere | „Bigger-Than-Life Chart” |
| Rândul de sub titlul cardului | 1 rând / 60 de caractere, tăiat cu „…” | „3 ideas · 2 plans · 6 pieces” |
| Rând de listă (Needs attention) | titlu ≤ 50 + detaliu ≤ 40 de caractere | „#25 Haters Mad: the video service refused it” |
| Textul din „i” | 25 de cuvinte / 160 de caractere | vezi §2.4 |
| Eroare | 15 cuvinte + un buton; codul sub „Details” | vezi §2.6 |
| Rezumatul unei secțiuni din Brand brain | 20 de cuvinte; 2-4 puncte de ≤ 8 cuvinte | vezi §4 |

---

## 3. Glosarul: un cuvânt pe idee

Pentru interfață (Home, meniu, carduri, „i”). În cod și în baze numele rămân cum sunt.

| Cuvântul | Ce înseamnă (textul pentru „i”, ≤ 25 de cuvinte) | Dispar din interfață |
|---|---|---|
| **Save** | A video the team saved from TikTok or Instagram, with its analysis. Everything we make starts from one. | „Radar save”, „content unit”, „unit”, „item” |
| **Original** | The saved video itself (tab name on a save's page). | „source video” |
| **Idea** | One way to adapt a save, in a line. Not planned yet. | „adaptation” (cele scrise de analiză), „concept” (în flux) |
| **Plan** | An idea worked out with times, words and what we need to film. Ready to make. | „adaptation” (cea salvată), „deep adaptation”, „deep”, „brief” |
| **Shots** | What the team films or photographs for a plan. | „shot list”, „film list” |
| **Scene** | A part of the plan's timeline, with its time („0-1 s”). | „beat”, „block” |
| **Piece** | A video, carousel or static made from a plan. | „production”, „asset”, „draft” (ca obiect) |
| **To approve** | A piece that costs money and waits for a yes. | „draft to approve”, „drafts wait for Dumitru” |
| **Variant** | Another version of a piece: a new hook, an offer, a 4:5 cut. | „variant” în sensul de sprint (rămâne doar în Tests, ca „test version”) |
| **Look** | How the words on screen look: font, colour, outline. | „text look”, „preset” |
| **Branding** | How much FeedMe a piece shows: Human, Light or Branded. | „branding level” |
| **Parts** | Style · Layout · Copy · Strategy: the four things you keep or change when you adapt. | „part by part”, „the 4 parts” ca frază |
| **only FeedMe · any food app · any brand** | How branded a line is: swap FeedMe for another app; if it still works, it is not ours yet. Aceste etichete există deja (`lib/swaptest.js:13`), le păstrăm. | „swap test” (rămâne în „i”), „Ours/Generic” |
| **Topic** | The life moment a video talks about, e.g. group chat chaos. | „territory” (rămâne în Brand brain, unde e termen de brand) |
| **What makes it work** | The trick that holds attention: contrast, POV, ranking… | „mechanism” |
| **Goal: views / shares / downloads** | What a piece is for. | „TOFU”, „MOFU”, „BOFU” |
| **Audience** | Who we talk to. | „ICP” |
| **Precedent** | What we tried, on which pieces, and how it went. Strong, Experiment, Open or Didn't work. | „rule”, „rulebook”, „entry”, „row” |
| **Brand brain** | Our precedents and FeedMe's brand book, in one place. | „rulebook”, „design system” (din meniul Alinei) |
| **Monthly budget** | What we may spend on AI this month. | „cap” |
| **Ready to fetch** | A paid video is finished; bringing it in is free. | „Free pick-up”, „Hypit”, „build” |
| **Video service** | The paid service that makes AI pictures and clips. | „provider”, „Cloudflare”, „Seedance” (rămân sub „Details”) |
| **Test mode** | No API key: answers are placeholders and nothing costs. | „demo mode”, „[demo]” |

Rămân neschimbate (le știe toată lumea): Radar, Hook, Caption, Showcase, To post today, Downloads, TikTok drafts, BLOB.
Rămân doar în Tests (meniul de cont), neatinse acum: Sprint, Gate 1/2, Core Message, Concept, Lab, Drop, Learnings.

Două potriviri de făcut în glosarul de pe `/help` (`routes/vetto.js:193-228`, al lui vetto-design):
- „Brand brain: The rulebook Gate 1 and Claude judge against…” → „Brand brain: Our precedents and FeedMe's brand book. Every save keeps a version.”
- „Variant: One version of a concept in the test…” → mutat în grupul „Tests” ca „Test version”; „Variant” primește sensul de mai sus.

---

## 4. Brand brain: rescrieri de probă (miezul)

### 4.1 Forma unei secțiuni (citire)

```
Voice                                          [Experiment]
Sounds like a Gen-Z intern made it: short, lowercase,       ← rezumat, ≤ 20 de cuvinte
in meme and comment language.
• English, lowercase, short                                  ← 2-4 puncte, ≤ 8 cuvinte
• The name as a phrase: feed me plz, thanks
• Not marketing
Yes  babe wth is michelin / just feed me plz, thanks         ← un rând, tăiat cu „…”
No   Content that feels marketed.          · Marketing voice ← un rând + motivul ca etichetă
Pieces: 10 of 12 start lowercase                             ← dovada, un rând
Read all ▸   ·   1 suggestion ▸   ·   From: Brand deck, Funnel Matrix (i)
```

- **„Read all”** deschide textul întreg, cuvânt cu cuvânt, exact cum e în brand brain. Nu se pierde nimic.
- **Rezumatul și punctele sunt doar pentru afișare.** Textul întreg rămâne cel care ajunge la AI, deci promptul nu se schimbă. Rezumatele de mai jos sunt propunerea mea; pe pagină intră doar cu da-ul lui Dumitru (e text nou în brand brain). Când textul întreg se schimbă, rezumatul primește „may be out of date” până îl reface cineva.
- **Sursa** (`(Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)`, în 14 intrări) iese din text la afișare și devine o singură notă: „From: Brand deck, Funnel Matrix”, cu „i”.
- **Câmpurile goale „A yes example” / „A no example”** nu apar la citire. Apar doar după „Edit”.

### 4.2 Rescrierile (6 cerute + „Test and scale”, cerută de Dumitru azi)

Cuvinte: textul de acum → forma scurtă (rezumat + puncte). Textul întreg rămâne la „Read all”.

**1. Positioning** → în meniu „What FeedMe is” · 84 → 39
- Rezumat (16): *A delivery app in the Netherlands: you swipe dishes, not menus. Choosing food should be fun.*
- Puncte: What: food delivery, launching in NL · How: swipe dishes, order as a group · Why: eating isn't only rational · Funnier than other delivery apps
- Textul de acum numește UberEats și JET; rezumatul nu, pentru că secțiunea Offer ține numele concurenților în afara reclamelor (e și sugestia din 5 oct).

**2. Personality** (cu Trait 1-3 strânse înăuntru) · 87 + 73 → 40
- Rezumat (13): *A busy, always-hungry working student: the friend who decides where the group eats.*
- Puncte: Young, busy, curious about new food · No time for boring stuff · Goal: one clear person, through a mascot
- Trăsături (din Trait 1-3, câte un rând): Fun, not serious · Friendly, not corporate · Bold, not traditional

**3. Big idea** · 18 → 10
- Rezumat (10): *Our enemy: boring, soulless delivery apps. FeedMe brings the fun.*
- Fără puncte. Aici forma scurtă aproape că nu schimbă nimic, și e bine: nu orice secțiune are nevoie de rezumat.

**4. ICP** → în meniu „Audience” · 135 → 55; cei 3 oameni ca 3 carduri mici, nu un paragraf
- Rezumat (12): *Three young people who want good food fast, without losing time choosing.*
- **Jane, 19, student.** Wants new places; loses minutes choosing. Helped by: swipe.
- **Nico, 26, office.** Wants lunch fast; no canteen, no time. Helped by: recommendations, group orders.
- **Andrew, 21, junior.** Wants quick group orders, little time or money. Helped by: group orders, offers.
- „Read all” păstrează canalele (TikTok, TikTok Ads, word of mouth) și detaliile („Appie”).

**5. Voice** · 63 → 27
- Rezumat (14): *Sounds like a Gen-Z intern made it: short, lowercase, in meme and comment language.*
- Puncte: English, lowercase, short · The name as a phrase: feed me plz, thanks · Not marketing
- Dovada de pe piese (există deja, din #79): „Pieces: 10 of 12 start lowercase”.
- Yes: `babe wth is michelin / just feed me plz, thanks` · No: `Content that feels marketed.` · `Marketing voice`

**6. Territories** → în meniu „Topics” · 83 → 33
- Rezumat (14): *Four life moments, one per audience: choosing, office lunch, group orders, life in NL.*
- Ca etichete, nu ca listă numerotată: `Indecision: what do we eat?` `Office lunch (filed as Other)` `Group chat chaos` `Student budget` `Life in Amsterdam / NL`

**7. Content: test and scale** → în meniu „Test and scale” · 49 → 31
- Rezumat (16): *Try many formats, read the results every 3 days, and put ad money only on what won.*
- Puncte: Results every 3 days · 3-5 days of testing before ads · TikTok, TikTok Ads, Meta Ads
- „(Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)” iese din text → „From: Brand deck, Funnel Matrix (i)”.
- „A guess: The examples here are a practice, not a line, because the row is about process.” → o etichetă lângă exemple: `A way of working, not a line to post`.
- „Based on: From the Brand deck and the facts confirmed on 4 and 5 Oct 2026. Confidence: high.” → etichetă `High confidence`, cu „i”: „From the Brand deck and facts confirmed on 4-5 Oct.”
- Sugestia (67 de cuvinte, care repetă tot textul) → diferența de la §4.3 (18 cuvinte noi).
- Câmpurile goale Yes/No nu apar la citire.

**Total pe cele 7:** 592 de cuvinte acum (fără sugestii) → **235** în forma scurtă (−60%), cu textul întreg la un clic.

### 4.3 „Suggested” ca diferență, nu textul de două ori

Sugestia rămâne întreagă în bază și „Use” scrie textul întreg, ca azi. Se schimbă doar ce se vede:

```
1 suggestion · 5 Oct audit · High confidence (i)       [Use] [Edit] [Dismiss]
  … What helps: group orders, offer pop-ups.
+ All three live in the Netherlands.
+ A piece speaks to one of them through the situation, not the persona name,
+ and never narrows the audience to "students in Amsterdam" unless the sprint says so.
+ Andrew's "offer pop-ups" means the sign-up voucher in the Offer section, nothing else.
+ Yes: lunch break: 30 min. canteen: no thanks. office group swipe, one order.
+ No:  Perfect for students on a budget!            · any food app · Narrows the audience
```

| Secțiunea | Sugestia azi (text + exemple) | Ca diferență | Ce se schimbă de fapt |
|---|---|---|---|
| ICP | 182 + 34 | 47 + 34 | 4 propoziții adăugate la final, nimic scos |
| Big idea | 46 + 41 | 28 + 41 | o propoziție adăugată („The enemy is the experience… never a named competitor…”) |
| Test and scale | 67 + 32 | 18 + 32 | 2 propoziții adăugate („A piece wins on the sprint's locked test rule, not on feel.”, „One variable changes at a time.”) |
| Positioning | 106 + 39 | ~60 + 39 | rescrie „HOW” (swipe, Surprise me, group ordering, recomandări), scoate „UberEats, JET”, pune „other delivery apps” |
| Voice | 95 + 50 | ~45 + 50 | adaugă „Deadpan” și lista de cuvinte nefolosite; un Yes nou |

Cum se face: diferența pe propoziții (ce e la fel se strânge în „…” cu ultimele 6-8 cuvinte), iar în propozițiile schimbate se colorează doar cuvintele schimbate. Verde = intră, tăiat = iese. Motivul stă într-un rând de ≤ 15 cuvinte sau sub „i”.

**Formulările din sugestiile de pe 5 oct** au încă „never”, „banned words”, „Approve the list”, „the sprint's locked test rule”. După precedentele din 7 oct ar suna: „so far we haven't…”, „words we haven't used so far”, „keep or change the list”, „the number we chose for the test”. Nu le rescriu în bază fără da; le semnalez aici.

### 4.4 Exemplele Yes / No, scurte

- **Yes** = replica, un singur rând, tăiată cu „…” la ~60 de caractere; întreagă la atingere. Fără explicații după ea.
- **No** = replica + motivul ca **etichetă**, nu ca paranteză. 22 din cele 25 de exemple No au același motiv: „(Any … app could post it / say it / print it)”. Devine eticheta `any food app`, aceeași ca în swap test (`lib/swaptest.js:13`), cu „i”: „Any delivery app could post it.”
- Setul de etichete (din motivele de azi): `any food app` · `Marketing voice` · `Claims we can't make` · `Laughs at a person` · `Narrows the audience` · `Not our name` · `Untested spend`.

| Acum | Propus |
|---|---|
| No: "The easiest way to order food online." (Any delivery app could post it: no dish, no swipe, no name play.) | No: The easiest way to order food online. · `any food app` |
| No: "When your friend orders a salad again 🙄" (It laughs at a person's choice, and any food account could post it.) | No: When your friend orders a salad again 🙄 · `Laughs at a person` |
| No: Boosting every post a little. (Spreads money over pieces nobody has tested.) | No: Boosting every post a little. · `Untested spend` |

### 4.5 „What the pieces show”, citit dintr-o privire

Acum (`routes/brand.js:89-96`): un paragraf de 45 de cuvinte, apoi pentru fiecare valoare un rând „lowercase tried on 10 finished pieces #7 #10 #11 #12 #13 #18 #19 #21 #22 #23” și o listă de 4 tării, chiar și pentru valorile încercate pe 2 piese.

Propus: **un rând pe lucru, cu cifra în față**; restul la un clic.

| Lucrul | Rândul propus | Detaliul (la clic) |
|---|---|---|
| How the lines start | **Lowercase** · 10 of 12 pieces · `Experiment` | Also tried: a capital (2) · cele 12 piese |
| The name | **feedme** · 4 of 6 pieces · `Experiment` | Also tried: FeedMe (2) |
| Hook length | **5-8 words** · 6 of 10 pieces · median 7 · `Experiment` | Also tried: 1-4 words (2), 9+ words (2) |

- Când apar cifre de la postări, se adaugă la capăt: „· best 1,200 views”.
- Titlul devine „What our pieces show”, cu un rând de 12 cuvinte: *Read from every finished piece. You set how strong each one is.* Restul paragrafului trece sub „i”.
- Pentru Dumitru, tăria e o pastilă care se deschide la clic, nu o listă afișată; la Alina rămâne doar pastila.
- Piesele (#7 #10 …) stau la detaliu, ca miniaturi cu primul cadru (D1, cu vetto-design), nu ca 10 linkuri pe un rând.

### 4.6 Navigarea: nume scurte și grupuri

Azi meniul din stânga are 32 de ancore într-o singură listă (`routes/brand.js:145`), cu „Code: typeface”, „Caution” de 3 ori, „Trait 1/2/3”.
Propun **7 grupuri** și nume omenești. Sunt nume doar pentru afișare: numele din bază rămân, deci promptul nu se schimbă.

| Grupul | Ancorele (nume propus ← numele de azi) |
|---|---|
| — | What our pieces show |
| **Who we are** | What FeedMe is ← Positioning · Big idea · Personality ← Personality: the brand as a person (cu Fun, not serious ← Trait 1 · Friendly, not corporate ← Trait 2 · Bold, not traditional ← Trait 3) |
| **Who we talk to** | Audience ← ICP: who we talk to · Topics ← Territories |
| **How we sound** | Voice · Humour · Name play ← Code: name play · Slogan ← Code: slogan |
| **How we look** | BLOB ← Code: mascot · Recurring format ← Code: recurring format · Colours and fonts ← Code: colours + Code: typeface (cu link spre tab-ul Brand book) |
| **Where we stop** | Red line · Careful with ← Caution ×3 (un card cu 3 rânduri: Other creators' footage · AI people as customers · TikTok's AI label) · Group chat test ← Final test |
| **What we offer** | Only FeedMe ← Offer: what only FeedMe does · Proof · Objections · Deals ← Offer: deals and call to action · What people believe ← Audience: false beliefs + Audience: myths · Common enemy ← Audience: the common enemy |
| **How we grow** | Funnel ← Content: the funnel · Test and scale ← Content: test and scale · Real life (colaborări, merch, petreceri) |

32 de ancore → 7 grupuri și 22 de nume. Pe telefon: doar cele 7 grupuri, ca tab-uri care se derulează lateral.

„Common enemy” (Audience) și „Big idea” spun același lucru („boring, soulless delivery apps”). Nu le unesc: e o întrebare de conținut pentru Dumitru, nu de text.

### 4.7 Ce vede Alina

Alina citește, nu editează (`routes/brand.js:166`). Azi vede 93 de câmpuri blocate, 38 de liste de tării și 25 de sugestii cu butoane pe care nu le poate apăsa.

| Rămâne la vedere | Se strânge (grup închis sau „Read all”) | Dispare pentru ea |
|---|---|---|
| Grupurile „Who we are”, „Who we talk to”, „How we sound”, „Where we stop”: rezumatul și punctele | „What we offer”, „How we grow”, „How we look” | Câmpurile `readonly` (devin text simplu) |
| Pastila de tărie | Textul întreg al fiecărei secțiuni | Listele de alegere a tăriei (rămâne pastila) |
| „What our pieces show” (rândurile de la §4.5) | Sursele, încrederea | Sugestiile întregi; în locul lor: „3 suggestions wait for Dumitru” |
| | | „version 10”, „Each entry reaches the prompts…”; „Only Dumitru edits the brand brain.” → „Dumitru edits this page.” (o dată, sus) |

Estimare pentru prima vedere a Alinei: ~700 de cuvinte în loc de 7.172 (10 secțiuni deschise × ~45 de cuvinte, plus titluri și dovezi). Se verifică pe machetă.

---

## 5. Rescrieri de probă: Home, Content units, Radar și celelalte pagini

Cifrele în paranteză sunt cuvinte. Ce e scris *înclinat* vine din date (titluri de piese, nume de conturi) și rămâne cum e.

### 5.1 Home (`routes/core.js`, `lib/next.js`, `routes/posting.js`)

| Locul | Acum | Propus | Max |
|---|---|---|---|
| Salutul · `core.js:136`, `next.js:22-27` | Hi, Preview. 24 days left to reach 1,500 FeedMe downloads. (10) | Hi, Alina. (2). Cifrele stau o singură dată, în cardul Downloads; azi „24 days” și „1,500” apar de două ori. | 1 rând |
| Next · `next.js:179`, `core.js:139-140` | Next · Post the ready pieces · 12 · They are made and checked. Downloads come from posts. · [Go] (17) | Next: post 12 ready pieces · [Open the queue] (8) | titlu ≤ 40 de caractere, buton ≤ 3 cuvinte |
| Contor · `core.js:144` | 39 saves in the Radar (5) | 39 saves (2) | ≤ 3 cuvinte |
| Contor · `core.js:145` | 12 ready to post, 2 in TikTok drafts (8) | 12 ready to post (4) + mic: 2 in drafts | ≤ 3 cuvinte |
| Contor · `core.js:146` | 0 posted (2) | 0 posted (2) | — |
| Cardul Downloads, titlu și buton · `posting.js:107` | Downloads · [Type a day] | Downloads · [Add a day] | buton ≤ 3 cuvinte |
| Downloads, cifre · `posting.js:109-111` | 0 of 1,500, counted from 1 Oct · 24 days left until 31 Oct, today included · 63 downloads a day needed from now (20) | 0 of 1,500 · 24 days left · 63 a day needed (11) | ≤ 3 cuvinte sub cifră |
| Downloads, sub cifre · `posting.js:113-115` | No day typed yet. No numbers yet for 1 Oct, 2 Oct, 3 Oct, 4 Oct, 5 Oct, 6 Oct, 7 Oct. Today's downloads are typed in the evening, at 18:00. (27) | Missing: 1-7 Oct · [Add] (4) + „i” pe buton: „Type today's number after 18:00.” | 1 rând |
| Titlul cardului · `core.js:150` | Where the work waits · between a save and a piece (9) | In progress (2) | ≤ 3 cuvinte |
| Contor 1 · `core.js:152` | 32 saves to adapt (4) | 32 to adapt (3) | ≤ 3 cuvinte |
| Contor 2 · `core.js:153` | 1 plan waits for footage or photos (7) | 1 needs footage (3) | ≤ 3 cuvinte |
| Contor 3 · `core.js:154` | 0 plans ready to make (5) | 0 ready to make (4) | ≤ 3 cuvinte |
| Contor 4 · `core.js:155` (Dumitru) | 9 drafts to approve, about $15.22 (6) | 9 to approve · $15.22 (4) | ≤ 3 cuvinte + suma |
| Contor 4 (Alina) | 9 drafts wait for Dumitru, about $15.22 (7) | 9 with Dumitru · $15.22 (4) | — |
| Rândul „Needs material” · `core.js:157-159`, `next.js:41-46` | [Needs material] *Group Chat Chaos to One Swipe* · Grab · Send: real screen recording of the FeedMe app swipe + group order flow for the 7.7-15s demo beat (24) | [Needs footage] *Group Chat Chaos to One Swipe* · Send: a screen recording of the swipe… (tăiat la 60 de caractere; întreg la atingere) (≤ 12) | pastilă ≤ 2 cuvinte; detaliu ≤ 60 de caractere |
| Titlul · `core.js:162` | Needs attention 3 | Needs you · 3 | ≤ 3 cuvinte |
| Rând · `next.js:78,108` | [Free pick-up] *#1 Budget Flex Walk*: its video may be ready in Hypit · Picking it up is free: it reads the build that was paid for and exports the video. · since 4 Oct, 21:14 (34) | [Ready to fetch] *#1 Budget Flex Walk* · Paid video may be ready. Fetching is free. · 4 Oct · [Fetch] (16) | detaliu ≤ 40 de caractere |
| Rând · `next.js:84,113` | [Error] *#25 Haters Mad I Decided Dinner (GIF Remix)*: it was not made · The provider refused it: InputImageSensitiveContentDetected.PrivacyInformation. About $2.00 may have been charged. · since 6 Oct, 12:56 (25) | [Failed] *#25 Haters Mad I Decided Dinner* · The video service refused a photo (privacy). About $2 may be charged. · 6 Oct · Details (codul) (18) | eroare ≤ 15 cuvinte |
| Rând · `next.js:150` | [Fix] *#20 feedmeplzthanks Grand Prix: convoy recreation*: the shot list needs a fix · Fix the shot list first: shot 1: 1.4s (min 1.5s) · since 5 Oct, 10:50 (24) | [Fix] *#20 Grand Prix: convoy recreation* · Shot 1 is 1.4 s; it needs 1.5 s. · 5 Oct (13) | — |
| Gol · `core.js:165` | Nothing is stuck: no errors, no paid video waiting, nothing stopped by the cap. (14) | Nothing needs you. (3) | — |
| Tests (doar Dumitru) · `core.js:113` | Tests: sprints and gates · 5 of 14 | Mută în meniul de cont (PLAN-DESIGN D1). Până atunci: „Tests · 5 of 14”. „Rulebook started (a working draft is enough)” → „Brand brain started”. | — |
| „Running by itself” · `core.js:172-176` | 4 rânduri, mereu la vedere (~30) | Ascuns cât merge totul. Un rând doar când ceva a eșuat: „TikTok numbers failed at 05:31 · [See]”. | 1 rând |

**Home, total:** 382 de cuvinte la Dumitru → **~150** (−60%); la Alina 289 → ~120.

### 5.2 Content units (`routes/units.js:299-322`)

| Locul | Acum | Propus | Max |
|---|---|---|---|
| Rândul de sub titlu · `units.js:299` | Each Radar save and everything made from it: the original, the adaptations, the pieces and their variants, and the ad suggestions. Newest save first. A sprint concept with a video is a unit too. (36) | Every save and what we made from it. (8) | ≤ 12 cuvinte |
| Nota de pe card · `units.js:313` | "Funny" · "Test" · "Hahshdjjdjdhd" · "Funnel Matrix deck, TOFU example …" (1-24) | Nu pe card. Pe pagina salvării, ca „Why we saved it”. | — |
| Etichetele · `units.js:315-318` | 5 adaptations · 2 deep · 6 pieces · 5 finished (8, în 3 pastile) | O pastilă de stare: **5 ready** (2) | 1 pastilă, ≤ 2 cuvinte |
| Rândul de jos · `units.js:320` | Zgeginho · TikTok · saved 5 Oct, 09:15 (6) | Zgeginho · TikTok · 5 Oct (4) | ≤ 60 de caractere |

**Pastila de stare** = cel mai departe pas atins de salvare: `New` · `3 ideas` · `2 plans` · `Needs footage` · `Making` · `5 ready` · `Posted` · `Archived`. Cifrele întregi (idei, planuri, piese, variante, set de reclame) se văd la hover sau în pagina salvării.

| Cardul | Acum (cuvinte) | Propus |
|---|---|---|
| #72 | *Bigger-Than-Life Chart* #72 · "Funny" · 5 adaptations · 2 deep · 6 pieces · 5 finished · Zgeginho · TikTok · saved 5 Oct, 09:15 (18) | *Bigger-Than-Life Chart* · `5 ready` · Zgeginho · TikTok · 5 Oct (9) |
| #69 | *Brand Fleet Grand Prix* #69 · "Adapt by changint the lidl logo to feedmeplzthanks" · 8 adaptations · 5 deep · 6 pieces · 3 variants · 5 finished · 1 ad set · polyphony_digital · … (27) | *Brand Fleet Grand Prix* · `5 ready` · polyphony_digital · TikTok · 5 Oct (9) |
| #73 | *Chat-Screenshot Mascot Build-Up* #73 · "Adapted from the ads library: Grab. A winning ad (ran 138 days, impressions Top 33%)…" · 1 adaptation · 1 deep · 0 pieces · … (44) | *Chat-Screenshot Mascot Build-Up* · `1 plan` · Grab · TikTok · 6 Oct (9) |
| #26 | *Posh Pet Monologue* #26 · "Test" · 3 adaptations · 0 pieces · … (11) | *Posh Pet Monologue* · `3 ideas` · @bellvtrix.ai · Instagram · 1 Oct (8) |

**Content units, total:** 1.144 → **~350** (37 de carduri × ~9 cuvinte + titlul).

### 5.3 Radar: sub-tab-urile și Patterns (`lib/html.js:138`, `routes/radar.js:224-253`, `lib/anatomy.js:22-75`)

**Sub-tab-urile Radar** (`lib/html.js:92-96, 138`):

| Acum | Propus | De ce |
|---|---|---|
| Saves · Tensions · Patterns · Accounts · Download · iOS Shortcut (6) | **Saves · Patterns · Feelings · Accounts** (4) | „Tensions” e jargon de strategie; „Feelings” spune ce e („What people feel, grouped weekly”). |
| Download, iOS Shortcut ca tab-uri | În butonul „+ Add” (PLAN-DESIGN: „+ Create”): Paste a link · Download without watermark · Phone shortcut | Sunt unelte, nu locuri de citit. |
| Descrierile din meniu: „Labels and numbers, side by side.” · „Studied accounts and comparisons.” | „Saves grouped by what they do.” · „Brands we study, video by video.” | ≤ 6 cuvinte |

**Patterns:**

| Locul | Acum | Propus | Max |
|---|---|---|---|
| Rândul de sub titlu · `radar.js:224` | The saves grouped by one label, with their numbers. Medians describe this sample, not what made a video work. (19) | Our saves, grouped by what they do. (7) + „i”: „Numbers describe these saves. They don't prove what made a video work.” | ≤ 12 cuvinte |
| Rezumatul · `radar.js:244` | 68 saves in the table · all of them: 2.0× the creator's median (n=53), share rate 0.28% (n=54) · left out: 2 younger than 7 days, 5 unclear · 10 with an unknown date. (34) | 68 saves · usually 2× the creator's normal views · 0.28% shared (11) + „i”: „Left out: 2 newer than 7 days, 5 unclear. 10 have no date.” | 1 rând |
| Capetele de coloană | Saves · × creator median · Share rate · Views · Likes · Examples | Saves · vs. usual · Shared · Views · Likes · Examples | ≤ 2 cuvinte |
| `n=26` în fiecare celulă | 2.1×n=26 · 0.31%n=26 | 2.1× · 0.31%. Celula e estompată când stă pe 1-2 salvări. „n” iese din celulă. | — |
| Nota de jos · `radar.js:253` | "× creator median": the video's views over the median of the creator's last 30 videos (TikTok). Instagram gives no views without a login… A dash means unknown, never zero. (64) | Dispare de jos; câte un „i” pe capul de coloană: „vs. usual”: *views compared with the creator's last 30 videos; 2× is double.* · celula estompată: *1-2 saves: a hint, not a pattern.* · „–”: *unknown, not zero.* · Likes: *Instagram shows no views without a login.* | „i” ≤ 25 de cuvinte |
| Titlul tabelului · `anatomy.js:23` | Hook type · Why the first second makes you keep watching (the first on-screen text or line) (16) | Hook · Why people keep watching after the first second (9) | — |

**Cele 14 tab-uri de etichete** (`anatomy.js`; numele sunt și în prompturi, deci schimbăm doar afișarea). Ce înțelege Alina azi: „Hook type”, „Emotion”, „Offer”, „Proof” da; „Angle”, „Awareness”, „Framework”, „Humour device”, „Payoff”, „Brand role”, „Objection” greu sau deloc.
Propun **3 grupuri și nume de o-două vorbe, cu întrebarea ca subtitlu**:

| Grupul | Acum → propus (întrebarea de sub tab) |
|---|---|
| **The video** | Opening → **First seconds** (what you see in 1-3 s) · Hook type → **Hook** (why you keep watching) · Framework → **Shape** (how it's built) · Payoff → **Ending** (how it lands) · Humour device → **Joke type** · Production → **Made with** (phone, studio, animation…) |
| **The viewer** | Angle → **Way in** (a pain, a wish, "so me"…) · Emotion → **Feeling** · Awareness → **Who it's for** (from "doesn't know the problem" to "already a user") · Objection → **Doubt it answers** |
| **The brand** | Brand role → **Where the brand is** · Call to action → **The ask** · Offer → **Offer** · Proof → **Proof** |

Prima vedere arată doar 4 (Hook, Shape, Joke type, Where the brand is); celelalte 10 sunt sub „More”. Descrierile valorilor („a question or a gap the video closes”) sunt deja scurte și bune; rămân, pe un rând sub valoare.

**Patterns, total:** 325 → **~200** de cuvinte la prima vedere (−40%); tabelul rămâne același.

### 5.4 Celelalte pagini (cele mai lungi ajutoare)

| Pagina · locul | Acum | Propus |
|---|---|---|
| To post · `posting.js:243` | Every finished piece that is not posted yet, in the order to post it: your own material first, then AI-made, then vouchers, then pieces built on another creator's video. Posting stays with a person: nothing here posts. (37) | Ready pieces, in posting order. Nothing posts by itself. (9) + „i”: „Own footage first, then AI-made, then vouchers, then remakes of other creators.” |
| To post · `posting.js:60` | Once it is posted, paste the post's link here. TikTok gives the video id only after posting; then the engine pulls its views and shares every 6 hours. (28) | Posted? Paste the link to get its numbers. (8) + „i”: „Views and shares update every 6 hours.” |
| Downloads · `posting.js:126` | FeedMe's downloads, one day at a time, read from App Store Connect or FeedMe's data. The month is judged on them: 1,500 by 31 Oct. (25) | One number a day, from App Store Connect or FeedMe. Goal: 1,500 by 31 Oct. (14) |
| Downloads · `posting.js:136` | Downloads are required. Leave another number empty when you do not know it, so it does not count as 0. A day typed again replaces that day. (27) | Only downloads are required. Leave unknowns empty. (7) + „i”: „Empty isn't 0. Typing a day again replaces it.” |
| Salvarea, chat · `radar.js:405` | Say what you want: what, how, and from which material. For example: … You decide: it does what you ask, even against the rulebook's red lines and cautions, and names any risk in one line. Save a plan as an adaptation… One Claude call per message. (78) | Tell Claude what you want; it answers with a plan. (10) + placeholder în câmp: „e.g. our office lunch footage, the €10 voucher, deadpan” + „i”: „It does what you ask, even past a red line, and names the risk. One Claude call per message.” |
| Salvarea, material · `radar.js:406` | Add your own photos, videos or sound (up to 4 files a message). Claude sees them and puts them on top of the footage where you say… Rendered on this laptop, free. (58) | Add photos, video or sound (up to 4). Say where: "M1 bottom right, 2-5 s". (14) |
| Salvarea · `radar.js:348` | Adapt it part by part · Every piece has four parts: style, layout, copy and strategy. Read them from the original first; then you choose, for each part, what to keep and what to change. (34) | Adapt · Style · Layout · Copy · Strategy · „Keep or change each part.” (5) |
| Salvarea · `radar.js:283` | FeedMe adaptations · Written by an earlier analysis. Write the shot list for one, with or without BLOB, then generate its video; or adapt your own footage or photo with it. New ones come part by part, below. (37) | Ideas from the analysis · „Plan one, or use it with your own footage.” (9) |
| Salvarea · `radar.js:331` | The plans you saved from the chat, timed to the original. The swap test says how branded each hook is; it never rewrites. Make each one below. (27) | Plans · (fără rând de ajutor; lângă fiecare hook: `only FeedMe` / `any food app` / `any brand`, cum sunt deja în swap test) (1) |
| Salvarea · `radar.js:297` | Claude writes the words on it from this adaptation's beats and timing; the FeedMe design goes over it and it renders on this laptop, at no charge. A video keeps up to 15 s. (34) | Upload your clip (max 15 s). Claude adds the words. Free. (10) |
| Salvarea și piesa · `productions.js:545` | Downloads the saved video again, without the TikTok watermark, and puts this plan's on-screen words over it, word for word, at their times. Rendered on this laptop, free. (28) | Uses the original, without watermark, with this plan's words. Free. (10) |
| Salvarea · `productions.js:140,150,157` | with BLOB (only with Dumitru's or Alina's yes) (8), de 5 ori | with BLOB (5 ori 2 cuvinte); „Only with Dumitru's or Alina's yes” rămâne în „i” (e o regulă fixă a echipei, deci se vede la fiecare bifă, dar o dată). |
| Salvarea și piesa · `lib/adapt.js:334` | TikTok sound: … Add it in TikTok when posting; a business account can use only the Commercial Music Library. (≥ 17), de 3 ori | TikTok sound: *Invisible · Julius Dreisig* · add when posting (i) (4 + titlul) |
| Piesa, look · `productions.js:93-94` | Now: TikTok Classic. A new look is used the next time it is rendered. TikTok and Instagram looks by default; the brand look for Branded pieces and campaigns. Keys 1-8 TikTok, letters Instagram, 0 brand. (35) | Look: TikTok Classic · applies at the next render (8) + „i”: „Native looks by default; brand look only for Branded and campaigns. Keys: 1-8 TikTok · letters Instagram · 0 brand.” |
| Piesa, variante · `productions.js:391` | One Claude call writes the batch (about $0.05-0.10), then the swap test says how branded their hooks are. Variants keep this video's branding level (Light)… (74) | [Make 5 variants · ~$0.10] · „Same branding (Light) and end clip. One thing changes in each.” (11) |
| Piesa, 5 hook-uri · `routes/batch.js:155` | One Claude call, about $0.05: five new opening lines for the first beat, every other beat word for word, each rendered over this footage at no charge. Keeps its branding level (Light). (32) | [Try 5 hooks · $0.05] + „i”: „Only the first line changes. Rendering is free.” |
| Piesa, melodia · `productions.js:312` | No song yet. A person picks a specific song: a TikTok sound added when posting, or a song file we have the rights to. (24) | No song yet. Pick a TikTok sound or a song we own. (11) |
| Piesa, melodia · `productions.js:320` | The export keeps no music: add this sound in TikTok when posting. A business account can only use TikTok's Commercial Music Library, so check that the sound is there. (29) | Add this sound in TikTok when posting. (7) + „i”: „Business accounts can only use the Commercial Music Library.” |
| Piesa, 4:5 și 1:1 · `lib/reframe.js:103` | For the Meta feed: 1080×1350 and 1080×1080, made from this video on this laptop, at no charge, then checked like the video. (22) | 4:5 and 1:1 for Meta. Free. (6) |
| Unitatea, reclame · `units.js:207` | Claude is in demo mode… Claude reads the rulebook first (its Offer and Audience sections win), the claims note, the Learnings… (56) | Ads from this save. Nothing is published. (7) + „i”: „Built on the brand brain (Offer and Audience first), your notes and the winning ads you pinned.” |
| Verificarea textului · `lib/textcheck.js` (al meu) + afișarea din `radar.js` / `productions.js` | „Hook: "finding about" is missing "out"; "App" has a capital in the middle of a sentence. Suggested: …” de **9 ori** pe aceeași pagină (25 fiecare) | O dată pe plan: „1 typo in 4 places: finding about → finding out about · [Fix all]” (12) |

**Salvarea (#72), total estimat:** 5.965 → ~2.000 la prima vedere. Restul (analiza întreagă, planurile întregi) stă sub „Read all”, nu se pierde.

---

## 6. Verificarea propunerii

Am trecut **196 de texte propuse** (tot textul englez din §2-§5: etichete, butoane, „i”, rezumate, glosar) prin verificarea mea de text, local, fără niciun apel plătit (`lib/textcheck.js` `localCheck`, cu cheile goale, pe o copie a bazei), plus `lib/copylint.js` `lint`.

| Verificarea | Ce a găsit | Ce am făcut |
|---|---|---|
| Gramatică și scriere (`textcheck`) | 2 semnale. (1) „App” din „App Store Connect” e semnalat ca majusculă în mijlocul propoziției. E **o alarmă falsă a funcției mele**: „App Store” e un nume propriu. (2) Exemplul „finding about → finding out about” e semnalat pentru că citează greșeala, cum era de așteptat. | (1) Textul rămâne așa. Repar funcția mea (`lib/textcheck.js:127-135`, numele proprii din două cuvinte), după da, cu test. (2) Nimic de făcut. |
| Cuvinte generice, linii-capcană (`copylint`) | 0 cuvinte generice, 0 deschideri moarte. 6 semnale „dash”, toate pe intervale („1–7 Oct”, „3–5 days”). | Am trecut intervalele pe cratimă („1-7 Oct”), cum scrie deja platforma în cele mai multe locuri. Regula „dash” e pentru textul din video; în interfață nu deranjează, dar așa nu mai e niciun semnal. |
| Swap test (ca lentilă) | 23 din 28 de rânduri de rezumat din Brand brain nu au un semn FeedMe (nume, swipe, Surprise me, BLOB). | Așa e normal: rezumatele descriu strategia, nu sunt postări. Swap test-ul e pentru hook-uri și caption-uri. Exemplele Yes rămân cuvânt cu cuvânt cum sunt în brand brain; nu le-am atins. |
| Vocea echipei | Interfața nu e vocea FeedMe: e un instrument de lucru. Am scris-o în propoziții normale (cu majusculă la început), fără meme și fără lowercase. | Vocea lowercase rămâne pentru piese. O notez ca precedent pentru interfață, nu ca regulă. |
| Sensul, nu doar forma | Am verificat fiecare rezumat față de textul întreg: nimic adăugat, nimic contrazis. Unde sugestia din 5 oct schimbă sensul (Positioning fără UberEats/JET), am spus-o. | — |

**Ce NU s-a verificat:** corectura cu Claude (Haiku) din `textcheck`: e un apel plătit. Costul ar fi sub $0,01 pentru tot setul. O cer doar dacă Dumitru vrea, prin HQ.

---

## 7. Planul (după da-ul lui Dumitru)

### 7.1 Ordinea (cea mai mare diferență întâi)

| # | Ce | Unde (fișierul) | Cine | Efort |
|---|---|---|---|---|
| 1 | Glosarul (§3) și cele 8 precedente (§2) ca bază comună. vetto-design le pune în machete; fiecare agent le folosește pe paginile lui. | acest fișier; `routes/vetto.js:193-228` (pagina `/help`) | vetto-brand (textul), vetto-design (pagina) | S |
| 2 | **Home**: etichetele contoarelor, „Next”, rândurile „Needs footage” / „Needs you”, erorile fără cod, „Running by itself” ascuns. | `routes/core.js:136-176`, `lib/next.js:22-27, 78-189` | vetto-flow | S |
| 2b | Cardul Downloads pe Home și pagina Downloads | `routes/posting.js:104-136` | vetto-publish | S |
| 3 | **Brand brain**, partea fără text nou: Alina vede text, nu câmpuri; pastile de tărie; grupurile și numele scurte din meniu; Yes/No cu etichete; „What our pieces show” pe un rând; sursa ca notă. | `routes/brand.js` | vetto-brand | M |
| 4 | **Brand brain, „Suggested” ca diferență** pe propoziții, cu Use/Edit/Dismiss neschimbate. | `routes/brand.js`, `lib/proposals.js` | vetto-brand | M |
| 5 | **Brand brain, rezumatele** (≤ 20 de cuvinte, plus puncte), ca propuneri în Brand brain, cu Use/Edit/Dismiss. Doar pentru afișare: prompturile citesc tot textul. | `routes/brand.js`, `lib/proposals.js`, o coloană nouă în `lib/db.js` (diff mic, doar zona mea) | vetto-brand, cu da-ul lui Dumitru pe fiecare rezumat | M |
| 6 | **Content units**: rândul de sub titlu, o pastilă de stare pe card, nota de salvare mutată pe pagina salvării. | `routes/units.js:299-322` | vetto-flow (textul și starea), vetto-design (pastila) | S |
| 7 | **Salvarea din Radar**: ajutoarele scurte, „Ideas from the analysis” / „Plans” / „Adapt”, BLOB și sunetul o singură dată. | `routes/radar.js:283-406`, `lib/adapt.js:334` | vetto-flow | M |
| 8 | **Patterns**: rezumatul, capetele de coloană cu „i”, nota de jos dispare, cele 14 tab-uri în 3 grupuri cu nume noi (doar afișare). Sub-tab-urile Radar și „+ Add”. | `routes/radar.js:224-253`, `lib/anatomy.js` (doar etichetele afișate), `lib/html.js:92-96, 138` | vetto-flow; vetto-design pentru tab-uri și „+ Add” | M |
| 9 | **Piesa**: look, variante, 5 hook-uri, melodie, 4:5 și 1:1, bifa BLOB. | `routes/productions.js:93-94, 140-157, 312-320, 391, 545`, `routes/batch.js:155`, `lib/reframe.js:103` | vetto-production | S |
| 10 | **To post today**: rândul de sub titlu și ajutorul pentru link. | `routes/posting.js:60, 243` | vetto-publish | S |
| 11 | Verificarea textului: o greșeală o singură dată pe plan („1 typo in 4 places”), plus alarma falsă „App Store”. | `lib/textcheck.js` (al meu); afișarea în `radar.js`, `productions.js` | vetto-brand; o linie la vetto-flow și vetto-production | S |
| 12 | „rulebook” rămas pe pagini | `routes/core.js:86`, `radar.js:405`, `units.js:175,207`, `vetto.js:148,206,241,247`, `gates.js:60,63`, `skilltests.js:69`, `sprints.js:337` | proprietarii fiecărui fișier | S |
| 13 | Componenta „i” (popover sau `<details>` mic, ≤ 25 de cuvinte, merge pe telefon cu atingere) | `public/fx/` | vetto-design | S |

Pașii 2, 3, 6 și 13 se pot face în paralel (fișiere diferite). Pasul 5 așteaptă da-ul pe rezumate; restul nu schimbă nimic din brand brain și nici din prompturi.

### 7.2 Cum măsurăm (ca precedent, nu ca regulă)
- Cuvinte la prima vedere, pe aceleași 10 pagini ca în §1.1 (scriptul e în `scratchpad/vetto-brand/stats.py`).
- Ținte de pornire: Home −60%, Brand brain (Alina) −90%, Content units −70%, salvarea −65%.
- Marți, 13 oct, la trecerea de claritate a lui vetto-design: Alina citește Brand brain și spune 3 lucruri pe care nu le-a înțeles. Acolo se schimbă precedentele.

### 7.3 Întrebări pentru Dumitru (doar ce îi aparține)
1. **Rezumatele din Brand brain.** Pot scrie, pentru fiecare secțiune, un rezumat de ≤ 20 de cuvinte pus deasupra, cu textul întreg la un clic? E text nou în brand brain, deci vine ca propunere pe care o folosești, o editezi sau o refuzi. AI-ul citește în continuare textul întreg. *Recomandare: da, începând cu cele 7 din §4.2.*
2. **Cuvintele.** Pe ecrane rămân: Save, Idea, Plan, Piece, Variant, Precedent, Brand brain. Dispar „adaptation”, „deep”, „content unit”, „rulebook”, „part by part”, „TOFU/MOFU/BOFU”. Numele din cod și din bază rămân. *Recomandare: da.*
3. **Ce vede Alina întâi în Brand brain.** 4 grupuri deschise (Who we are, Who we talk to, How we sound, Where we stop), restul închise; fără câmpuri și fără sugestii, doar „3 suggestions wait for Dumitru”. *Recomandare: da; orice grup se deschide la un clic.*

Notă, nu întrebare: „Big idea” și „Audience: the common enemy” spun același lucru. Le pot pune una lângă alta în același grup, dacă vrei să le unești.

