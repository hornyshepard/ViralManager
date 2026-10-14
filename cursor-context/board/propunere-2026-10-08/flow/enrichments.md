# Îmbogățiri ale platformei, din fluxul de lucru · vetto-flow · 8 oct 2026

**Statut:** v2 (completă). Doar propunere: nimic schimbat, niciun PR, $0.
**Sursa cifrelor:** copia bazei live din 8 oct, 12:00 (`vetto-flow/data/engine-enrich.db`), cod `4aee7ae`, plus machetele A, propunerea de text și PR-urile deschise (#58, #85-#90).
**Cuvintele din interfață** sunt cele din glosarul lui vetto-brand: Save, Idea, Plan, Piece, Variant, Look, Branding.

## Ce spun cifrele
- **12 piese gata, 0 postate.** Toate cele 25 de piese sunt făcute pe 4-5 oct. De 3 zile nu s-a mai făcut nicio piesă.
- **0 cifre în bază:** 0 metrici, 0 rezultate pe piesă, 0 zile de descărcări, 0 postări marcate de mână.
- **1 cont TikTok legat.** Planul lunii are 4 conturi. Machetele A nu știu încă de conturi.
- **Alina a făcut 4 din 75 de salvări** și 5 din 25 de piese. Din luna asta, ea face conținutul pe 4 conturi.
- **12 piese gata sunt de fapt ~6 idei:** salvarea #72 are 4 piese cu același titlu, #7 are 3 variante de voucher.
- **Piesele din filmări proprii se fac în 0,2-0,6 minute, iar randarea e gratis.** Încetineala nu e la randare. E în clicuri, în alegeri și în postare.
- **Așteptări la Claude:** chat 30 s (max 65), analiză 60 s, scenariu 86 s, adaptare 127 s (max 3 min).
- **Planurile:** 19 planuri scrise în chat, 7 salvate. „Make it now” apare doar pe ruta „original” (`routes/radar.js:392`).

**Ordinea de mai jos** e după impactul pe luna asta: piese postate pe 4 conturi, mai puține clicuri, mai puțin de citit, mai puține greșeli.

## Pe scurt
| # | Îmbogățirea | Efort · cine | Cifra de succes |
|---|---|---|---|
| 1 | Contul e ales o dată și merge cu piesa peste tot | M · flow + publish | 100% din postări au cont; postări pe zi, pe cont, față de ritm |
| 2 | Cifrele de seară într-un singur ecran, 2 minute | M · publish + flow | 7 din 7 seri cu cifre; ≥ 90% din postări cu cifre în 48 h |
| 3 | Filmările Alinei intră direct, gata de editat | M · flow + production | o filmare ajunge postată pe Dublura în < 24 h |
| 4 | Lotul zilnic pentru Meme, cu Use / Skip pe grilă | M · flow + production | ≥ 2 meme postate pe zi din 13 oct; cost pe meme postat ≤ $1 |
| 5 | Now pe persoană, care se bifează singur | M · flow + design | ≤ 3 clicuri de pe Now la o piesă postată |
| 6 | Planul se salvează singur; un singur „Make it”; 3 liste devin una | M · flow | 100% din planuri salvate (azi 7 din 19); ≤ 5 clicuri de la salvare la piesă (azi ~13) |
| 7 | „More like this”, chiar lângă cifre | M · flow + production | ≥ 50% din postările din 19-25 oct vin dintr-un top 3 |
| 8 | Garda pentru Dublura | S · flow | 0 postări pe Dublura cu același hook și același sunet ca geamăna |
| 9 | Săptămâna pe cont: top 3 și ultimele 3, cu rețeta | M · publish + flow | revizia de duminică în ≤ 30 min, 3 din 3 duminici |
| 10 | Anunț când termină un job, pe orice pagină | S-M · design + flow (+ ops) | mediana de la „gata” la următorul clic < 5 min |
| 11 | Primul ecran arată acțiunea și imaginea | S-M · design + flow | acțiunea se vede fără derulare pe telefon, pe 5 pagini |
| 12 | ⌘K și „+” sunt aceeași listă de comenzi | M · design + flow | orice piesă sau salvare se deschide cu #id din 1 pas |

**Pentru machetele B (vetto-design):** recomand primele 4 de arătat: **1** (pastilele de cont pe Now, To post și Units), **2** (ecranul de seară, pe telefon), **3** (Drop de pe telefon și rândul „De editat” pe Now-ul lui Dumitru), **5** (Now pentru Alina, care se bifează singur). Toate sunt pe drumul spre o postare și toate lipsesc din machetele A.

---

## 1. Contul e ales o dată și merge cu piesa peste tot
- **Problema.** Testul lunii e unul singur: care din cele 4 conturi aduce oameni. Platforma nu știe ce e un cont. Piesa n-are cont, iar „Mark as posted” păstrează doar platforma (`manual_posts.platform`: tiktok sau instagram). În `tiktok_accounts` e 1 rând. #58 pune contul abia la „Send to TikTok drafts”, adică la capăt. Ritmul din plan e FeedMe 1, Dublura 1-2, Meme 2-3, Alina 1-2 pe zi, adică 5-8 postări. To post arată „posted today, of the 5-10 a day”, un singur număr pentru toate conturile.
- **Propunerea.** Contul e prima alegere la „Make it” (4 pastile, un tap, ultima alegere a persoanei e deja selectată). Contul pornește și rețeta, iar To post și Units se grupează pe cont.
- **Unde și cum arată.**
  - „Make it”: `FeedMe · Dublura · Meme · Alina`. Fiecare cont aduce setările lui de pornire, care sunt precedente și se pot schimba:
    - Meme: AI label bifat, Branding Human, look nativ;
    - FeedMe: Light;
    - Alina: Human, fără card de final;
    - Dublura: garda de la #8.
  - To post: un rând de pastile „Meme 0/3 · Alina 0/2 · FeedMe 0/1 · Dublura 0/2”. Lista se filtrează după pastilă.
  - Units: pe fiecare card, pastila contului.
- **Detaliul.** La „Mark as posted”, contul se citește din linkul lipit (`tiktok.com/@handle/video/…`), deci nu e niciun clic în plus. Întrebăm doar când handle-ul nu e cunoscut.
- **Efort.** M. flow: planul și „Make it” poartă contul. publish: To post, `manual_posts.account`, alături de #58. Fără #58 merge și pe calea manuală.
- **Cum știm că a mers.** Din 12 oct, 100% din postări au cont. Postările pe zi, pe fiecare cont, față de ritmul din plan.

## 2. Cifrele de seară într-un singur ecran (2 minute)
- **Problema.** Planul cere „seara, 21:00: vizualizări, urmăritori, clicuri pe link, vouchere”. Azi:
  - cifrele se scriu pe fiecare postare, într-un `details` închis, cu un formular și un Save pentru fiecare (`routes/posting.js:259-262`);
  - câmpurile sunt Views, Likes, Comments, Shares, Saves (`lib/posted.js:24`). **Nu există urmăritori, clicuri pe link sau vouchere**, adică exact cifrele din plan;
  - descărcările sunt în alt card. În bază: 0 cifre de orice fel.
- **Propunerea.** O pagină „Tonight” (Posting → Tonight). Sus, postările care n-au cifre de 24 h, câte un rând: Views · Likes · Shares. Dedesubt, pe fiecare cont: Followers · Link clicks · Vouchers. Un singur Save.
- **Unde și cum arată.** Pe telefon, un ecran pe cont, cu tastatura numerică. Cifrele de ieri stau în gri în câmp, ca să fie ușor de corectat. Pe Now, de la 21:00, apare rândul „Tonight's numbers · 6 posts”.
- **Efort.** M. publish: `posted.js` și câmpurile noi. flow: rândul de pe Now.
- **Cum știm că a mers.** Din 12 oct, 7 din 7 seri cu cifre. ≥ 90% din postări au cifre în 48 h (azi 0).

## 3. Filmările Alinei intră direct, gata de editat (cererea din PLAN-CONTURI, până pe 14 oct)
- **Problema.** Ce există azi și de ce nu ajunge:
  - **Shortcut-ul iOS** trimite doar linkuri (`/api/radar`).
  - **Filmarea proprie** intră doar printr-o salvare: „Shot it? Adapt your footage” (`radar.js:292`). Sau, fără salvare, prin `/productions/upload`. În ambele cazuri, **video-ul se taie la 15 s** (`UPLOAD_MAX_SECONDS = 15`, `lib/production.js:103`). Un clip UGC sau Dublura are des 20-60 s.
  - **Chat-ul cu material** (4 fișiere × 300 MB) cere o salvare și un mesaj Claude plătit.
  - Drumul de azi, de la o filmare la o postare, e de ~17 clicuri (~13 până la piesă, cât spune și scorecard-ul): deschizi salvarea, citești părțile, alegi 4 direcții și formatul, „Write the plan”, „Save as adaptation”, cauți cardul, alegi fișierul, Branding, „Adapt it”, deschizi piesa, To post, lipești linkul, „Mark as posted”.
- **Propunerea.** Un „Drop” de pe telefon: alegi clipurile, alegi contul (Dublura e implicit), scrii un rând opțional, apoi Send. Clipurile intră ca material, fără apel Claude ($0). Pe Now-ul lui Dumitru apare „Edit for Dublura · 3 clips from Alina · 09:12”, care deschide editorul cu setările contului.
- **Unde și cum arată.** „+” → Drop (și din share sheet, cu un al doilea Shortcut). O pagină cu 3 controale: clipurile, contul, Send.
- **Efort.** M. flow: Drop, materialul fără salvare, rândul de pe Now. production: limita de 15 s devine o setare a contului (UGC până la 60 s).
- **Cum știm că a mers.** ≥ 1 drop pe zi din 12 oct. O filmare ajunge postată pe Dublura în < 24 h. ~5 clicuri de la Drop la postare.

## 4. Lotul zilnic pentru Meme, cu Use / Skip pe grilă
- **Problema.** Contul Meme are cel mai mare ritm (2-3 pe zi, până la ~90 de piese în lună). Lotul de azi („Adapt several”, `lib/batch.js`) adaptează salvări; nu face N piese într-un format. După #85 (poze → da → clipuri), `lib/batch.js` și `lib/next.js` nu știu încă de starea „pictures”. Un lot s-ar opri cu „It did not finish”, iar piesa care așteaptă un da n-ar apărea nicăieri (STARE 5f). Costul e ~$0,15 pe poză și ~$0,70 pe un clip de 8 s.
- **Propunerea.** Un card pe Now, dimineața: „Meme · 3 for today · ~$0.45 for the pictures · [Make]”. Pozele vin într-o grilă cu Use / Skip pe fiecare (un tap). Clipurile se fac doar pentru pozele păstrate, cu un da și costul arătat. Piesele ajung în To post · Meme, cu AI label bifat.
- **Unde și cum arată.** Now (cardul) și o grilă 3 × 1 pe telefon. Bifezi mai multe, apoi „Make clips for 2 · $1.40”.
- **Efort.** M. flow: lotul pe cont și starea „pictures” în lot și pe Now. production: linia de meme și rețeta.
- **Cum știm că a mers.** ≥ 2 meme postate pe zi din 13 oct. Costul pe meme postat ≤ $1. Câte se sar, pe săptămână.

## 5. Now pe persoană, care se bifează singur
- **Problema.** Home are un singur „Next” pentru toți, ales după aceeași regulă (`lib/next.js:179-189`).
  - Alina vede „9 drafts wait for Dumitru” și un rând de sprint care nu e al ei.
  - În planul pe 4 conturi, rolurile sunt clare. Alina: filmează, postează pe FeedMe și pe contul ei, pornește lotul de meme, scrie cifrele de seară. Dumitru: editează pentru Dublura, postează pe Dublura, aprobă cheltuielile.
  - Machetele A au un „Next” comun și „Waiting for you · 5”, dar nu au conturi și nici „azi”.
- **Propunerea.** Now arată lista de azi a persoanei, făcută din ritmul conturilor ei. Fiecare rând se bifează singur din date (postarea marcată, cifrele salvate), nu de mână.
- **Unde și cum arată.** Pe Now-ul Alinei:
  - „Post on FeedMe · 0/1 [Open]”;
  - „Post on Alina · 0/2”;
  - „Meme · 3 for today [Make]”;
  - „Tonight's numbers · 21:00”.

  Dedesubt, „Needs you”, doar ce e al ei.
- **Detaliul.** Ordinea „cel mai aproape de o postare întâi” rămâne (#68). Se schimbă doar cine vede ce.
- **Efort.** M. flow: `lib/next.js`. design: componenta de rând. Datele vin de la #1.
- **Cum știm că a mers.** ≤ 3 clicuri de pe Now la o piesă postată. ≥ 80% din rândurile zilei bifate până seara.

## 6. Planul se salvează singur; un singur „Make it”; 3 liste devin una (D2, aprobat; aici, detaliile)
- **Problema.**
  - 19 planuri în chat, doar 7 salvate („Save as adaptation”).
  - „Make it now” apare doar pe ruta „original”. Pe celelalte rute: Save, apoi cauți cardul în „Adaptations”, apoi alegi între 3 formulare ascunse în `details` (`radar.js:316-319`).
  - O salvare are trei liste care se calcă una pe alta: „FeedMe adaptations” (scrise de analiza veche, pe 73 de salvări), „Adaptations” (planurile salvate) și planurile din chat.
- **Propunerea.** Fiecare plan se salvează singur, iar sub el e un singur „Make it”, cu contul (#1) și ruta (filmare / AI / original / carusel) deja alese. Pe pagina unei salvări rămân trei trepte: Ideas (un rând fiecare) → Plan → Pieces.
- **Efort.** M. flow: `lib/adapt.js`, `routes/radar.js`. Se leagă de planul scris automat la fiecare salvare (~$0,07, aprobat pe 7 oct).
- **Cum știm că a mers.** 100% din planuri salvate (azi 7 din 19). ≤ 5 clicuri de la salvare la piesă (azi ~13).

## 7. „More like this”, chiar lângă cifre
- **Problema.** Etapa 2 (19-25 oct) e „Dublăm ce merge”: 2-3 formate păstrate pe cont. Variantele există (Iterate, `AXES`), dar doar pe pagina piesei, pe aceeași filmare, și nu au nicio legătură cu cifrele. După #88, fiecare piesă își păstrează look-ul, fontul, branding-ul, rețeta și formatul, deci „ca asta” se poate calcula.
- **Propunerea.** Pe orice postare peste mediana contului apare „More like this”, cu 3 drumuri:
  - Variant (aceeași filmare, o singură axă: hook, sunet, text, ofertă);
  - Same recipe, new footage (deschide Drop sau lista de filmat);
  - On another account (cu garda de la #8).
- **Unde.** În Tonight (#2), în Săptămâna (#9) și pe pagina piesei.
- **Efort.** M. flow: drumul și rețeta din precedente. production: variantele.
- **Cum știm că a mers.** În 19-25 oct, ≥ 50% din postări vin dintr-un top 3, iar mediana lor de vizualizări e ≥ mediana contului.

## 8. Garda pentru Dublura
- **Problema.** Riscul 4 din PLAN-CONTURI: aceeași filmare, identică pe două conturi, poate fi tratată ca neoriginală. Nimic din platformă nu leagă două piese făcute din aceeași filmare.
- **Propunerea.** Când o filmare (aceeași amprentă de fișier) e folosită pe un al doilea cont, piesa nouă arată ce diferă față de geamăna ei: hook, text, durata tăieturii, sunet, look. Dacă diferă mai puțin de 2 lucruri, apare un avertisment: „Same hook and sound as #31 on FeedMe. Change one before posting.” E doar avertizare; omul decide.
- **Efort.** S. flow: amprenta la upload și comparația.
- **Cum știm că a mers.** 0 postări pe Dublura cu același hook și același sunet ca geamăna de pe FeedMe.

## 9. Săptămâna pe cont: top 3 și ultimele 3, cu rețeta
- **Problema.** Planul are o revizie de 30 de minute duminica: top 3 și ultimele 3 pe fiecare cont. Nicio pagină nu le calculează. Patterns arată etichetele salvărilor, nu rezultatele pieselor noastre.
- **Propunerea.** Posting → Week. Pe fiecare cont: top 3 și ultimele 3 după vizualizări (și după clicuri pe link), fiecare cu rețeta lui (look, format, hook, branding, din #88). Pe fiecare rând: „More like this” sau „Stop this”. Ce se decide acolo devine un precedent.
- **Detaliul.** Pe o salvare sau pe un plan, o linie apare doar când există date: „Same recipe: 2 posted, median 1.2k views”.
- **Efort.** M. publish: cifrele. flow: rețeta și legătura cu planul.
- **Cum știm că a mers.** Revizia de duminică ține ≤ 30 min, 3 din 3 duminici (18, 25, 31 oct). Fiecare revizie lasă ≥ 1 precedent scris.

## 10. Anunț când termină un job, pe orice pagină
- **Problema.** Un pas la Claude ține 30 s-3 min. De la creare la gata, video-ul AI a avut nevoie de 2 h, iar caruselul de 13 h. #86 actualizează pe loc doar pagina pe care rulează jobul. Dacă pleci de acolo, nu afli că s-a terminat.
- **Propunerea.** În bara de sus, o pastilă „Working · 2”, cu lista joburilor. Când unul se termină, apare un toast pe orice pagină („#41 is ready · Open”) și titlul tab-ului devine „(1) Vetto”. Pe telefon, mai târziu, o notificare.
- **Efort.** S pentru pastilă și toast (are nevoie de un endpoint de stare a joburilor, cerut deja lui vetto-ops). M cu notificare pe telefon.
- **Cum știm că a mers.** Mediana de la „job gata” la următorul clic pe el < 5 min.

## 11. Primul ecran arată acțiunea și imaginea
- **Problema.** O salvare are 13 ecrane pe desktop și 24 pe telefon. Pe primul ecran al telefonului sunt 14 cuvinte de conținut (auditul lui vetto-design). Units are 0 imagini. Pe To post, „Sound: the video keeps its own sound.” apare de 7 ori.
- **Propunerea.** Pe fiecare pagină din flux, primul ecran e imaginea (cadrul-poster) și o singură acțiune. Analiza, ajutorul și liniile repetate se deschid la cerere și se încarcă după. Pe To post se arată doar excepțiile („No sound picked”), nu regula.
- **Efort.** S-M. design: forma. flow: ce e „acțiunea” pe fiecare pagină.
- **Cum știm că a mers.** Pe telefon, acțiunea se vede fără derulare pe 5 pagini: Now, salvarea, piesa, To post, Tonight.

## 12. ⌘K și „+” sunt aceeași listă de comenzi
- **Problema.** O salvare are două adrese (`/radar/:id` și `/units/:id`). Ca să ajungi la o piesă după număr, treci prin 2-3 pagini. „Download” (Radar) și „Downloads” (sus) sunt lucruri diferite.
- **Propunerea.** Pe desktop, ⌘K. Pe telefon, butonul „+”. Amândouă deschid aceeași listă:
  - comenzi: Save a video · Drop footage · Tonight's numbers · To post · Meme · Download a video;
  - căutare: #id, autor, hook.
- **Efort.** M. design: componenta. flow: comenzile și căutarea.
- **Cum știm că a mers.** Orice piesă sau salvare se deschide cu #id într-un pas.

---

## Detaliile mici (S, fiecare cu dovadă), de făcut pe drum
1. **Piesa care așteaptă un da după poze (#85)** trebuie să apară pe Now și în „Needs you”. Azi `lib/next.js` și `lib/batch.js` nu cunosc starea „pictures”.
2. **„To approve · 9 · $15.22”** sunt schițe AI din 4-5 oct (8 făcute automat), neatinse de 3-4 zile. Propun „Archive all 9” cu Undo (STARE, decizia 5).
3. **Formularul de salvare:** doar linkul, plus „Why” opțional. Topic și „What makes it work” le scrie analiza (vezi „De scos”).
4. **Shortcut-ul Alinei:** 4 din 75 de salvări sunt ale ei. Verificat zilnic, pe telefonul ei. Shortcut-ul poate întreba și „pentru ce cont?”, cu un tap.
5. **Chat-ul de adaptare** are ~120 de cuvinte de ajutor deasupra câmpului. Le mutăm sub „i”; rămâne un exemplu în placeholder.
6. **„Mark as posted”** cere linkul. Când nu-l ai la îndemână (postat de pe alt telefon), apare „Posted, link later”, cu o amintire la Tonight.

## Ce aș scoate
1. **Tests (Sprints, Gates, Panel, Drops, Learnings, Skill tests).** Din meniu și de pe Home, nu doar mutat în meniul de cont.
   - **Dovada:** 2 sprinturi, amândouă `draft`, din 28 sep și 1 oct; 24 de concepte, toate `proposed`; 0 voturi la Gate; 0 runde de panel; 0 drops; 0 rezervări. Home încă are logica de sprint (`lib/next.js:195-218`).
   - **Cum:** paginile rămân accesibile din meniul de cont, doar pentru citire, iar datele nu se șterg. Codul se scoate în noiembrie, dacă tot nu se folosește (cu da).
2. **Câmpurile Territory și Mechanism din formularul de salvare.**
   - **Dovada:** completate pe 19, respectiv 3 din 75 de salvări. Chip-urile Territory de pe Radar acoperă doar 19 din 75.
   - **Cum:** le scrie analiza (Topic, „What makes it work”), iar omul le corectează pe loc dacă vrea.
3. **„FeedMe adaptations” scrise de analiza veche** (`routes/radar.js:282`).
   - **Dovada:** stau pe 73 de salvări. Din ele s-au făcut 13 piese: 1 gata, 2 eșuate, 10 schițe neaprobate (~$15-18 estimat), 0 postate.
   - **Cum:** devin „Ideas” (un rând fiecare), care duc în plan (#6). Se scoate a treia listă de pe pagina salvării.

## Întrebări pentru Dumitru
1. **Contul se alege înainte de a face piesa** („Make it”), cu setări de pornire pe cont (Meme: AI label și Human; FeedMe: Light; Alina: Human; Dublura: cu gardă). Da? *Recomand da.* Setările sunt precedente: se schimbă pe fiecare piesă.
2. **Planul Alinei pe 4 conturi** stă în Vetto, ca o fișă scurtă pe cont (pentru cine, ce testăm, formate, ritm, link), sau în afara lui? Pe 6 oct ați decis „fără pagină de plan”. *Recomand:* în Vetto, doar fișa de 5 câmpuri, pentru că din ea vin rândurile de azi (#5) și ritmul pe cont (#1). Nu o pagină de plan întreagă.
3. **Lotul de meme:** poate Alina să apese singură „Make” în fiecare dimineață, în plafonul lunar? *Recomand da*, în plafonul lunar ales de voi (PLAN-CONTURI estimează $30-50 pe lună) și cu costul arătat la fiecare lot. Da-ul dintre poze și clipuri (#85) rămâne pe fiecare lot.

*(Ținta, 500 de vouchere sau 1.500 de descărcări, e deja pe lista de vineri. Ecranele de la #1, #2 și #9 o arată pe cea aleasă.)*
