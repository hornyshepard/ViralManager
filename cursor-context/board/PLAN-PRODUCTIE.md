# Planul de producție Vetto: flexibilitate și consistență creativă

**Scris de:** Vetto HQ, 7 oct 2026.
**Surse:**
- analizele vetto-production (6 și 7 oct), vetto-brand și vetto-ads;
- studiul repo-urilor `higgsfield-ai/skills` și `Autom8AI/Open-Higgsfield-AI`.

**Statut:** propunere. Fiecare fază pornește doar cu da-ul lui Dumitru.

**Cele două criterii ale lui Dumitru:**
- **flexibilitate:** orice format, orice stil, schimbat ușor de echipă;
- **consistență creativă:** aceeași familie vizuală și aceeași voce, peste multe piese și formate.

> **Punctul de plecare 90/10 (Dumitru, 7 oct).** Cam 90% din conținut trebuie să pară **făcut de un om**: effortless, relevant, interesant, amuzant.
> - Folosește fonturile native din TikTok și Instagram, fără culorile și fonturile FeedMe.
> - Fonturile, culorile, cardul de final și closer-ul de brand intră doar în **campaniile elaborate** și pe piesele „Branded”.
> - Consistența creativă la conținutul organic înseamnă **aceeași voce și același gust**, nu aceleași culori.
> - Asta e motivul pentru care producția are nevoie de flexibilitate.
>
> **Precedente, nu reguli (Dumitru, 7 oct).** La conținut și marketing nu fixăm reguli. Testăm, încercăm, experimentăm. Vetto păstrează **precedente**: ce am încercat, pe ce piese, cum a mers și cât de puternic e. Echipa le urmează, le adaptează sau le încalcă. Fixe rămân doar banii (cu da), BLOB și logo (cu bifă) și siguranța tehnică.

---

## 1. Analiza: ce avem și unde se rupe

### Ce merge și păstrăm
- **Textul e tipărit cu fonturi reale, nu generat.** Din fiecare piesă iese și o versiune curată, fără text, așa că variantele sunt gratuite.
- **Rutele cu material real** dau „next level”: caruselul cu poze reale, remake-ul pe original.
- **Adaptarea pe părți:** stil, layout, copy, strategie.
- **Siguranța banilor:** cost spus înainte, aprobare, plafon.
- **Iterația rapidă:** hook-uri, headline-uri, vouchere.

### Probleme de flexibilitate
| # | Problema | Dovada |
|---|---|---|
| F1 | Toată „știința” fiecărui format stă într-un singur fișier mare. Un format nou înseamnă editat fișierul comun. | `lib/claude.js` are 1.509 linii, ~20 de prompturi și a fost reparat de mână în 20 de merge-uri |
| F2 | Alegeri fixate în cod | o poziție de text (16-36%), o singură mișcare („pop”), 8 layout-uri fixe pentru statice, Seedance mini la 720p, un singur card de final de 1,6 s |
| F3 | Ruta implicită pentru video e cu oameni AI, adică aspectul „so AI”. Stock clips nu e intrat. | `hypit-source.js`, PR #41 |
| F4 | Variantele au axe puține și testele nu sunt curate | nu există axă pentru vizual, primul cadru sau cardul de final; ad set #1 schimbă 3 lucruri deodată |
| F5 | 4:5 și 1:1 sunt video mic pe fundal blurat, nu recompuse | `lib/reframe.js:34` |
| F6 | Biblioteca de 332 de reclame ajunge la AI doar ca text, câte o linie. Structura unei reclame câștigătoare nu e salvată ca șablon. | `lib/winning.js`, `lib/claude.js:1347` |
| F7 | Lipsesc formate | UGC, testimonial, demo de aplicație, carusel Meta 1:1/4:5, 1.91:1 |
| F8 | **Nimeni nu poate edita de mână** cuvintele unui video sau prompturile unui cadru. Orice schimbare e o rescriere făcută de Claude. | `production.js` nu are o rută de editare |
| F9 | Materialul propriu intră câte un singur fișier (video de cel mult 15 s, poza devine un push-in de 7 s). Lungimile sunt doar 8, 10 sau 15 s, fără 16:9. Fiecare cadru AI se plătește la minimum 4 s: #25 a plătit 16 s ca să arate 10. | `production.js:92-93`, `claude.js:753`, `shots.js:12` |
| F10 | Modelele sunt fixate: Seedance mini la 720p peste tot, deși providerul are și fast și full. Claude e același model pe orice sarcină. Din cele ~100 de pachete Hypit se folosesc ~13: kitul phone-UGC, `caption-fine` și `image-compose` stau nefolosite. | `hypit-source.js:473-475`, `provider.js:34-37`, `config.js:44` |
| F11 | Știința de producție e împrăștiată în 5 locuri care nu se leagă: prompturile, `creative/`, baza ADC, skill-ul vechi (singurul care avea o verificare video cu AI) și skill-ul Hypit. Niciuna nu ajunge la randare. | raportul vetto-production, 7 oct |

### Probleme de consistență
| # | Problema | Dovada |
|---|---|---|
| C1 | Brandul nu are o singură sursă de adevăr în producție | rândurile „Trying” intră în prompturi ca reguli (`lib/db.js:262`); vocea are 3 surse care se contrazic; numele e scris în 4 feluri; limita de hook e 7, 8 sau 10 cuvinte |
| C2 | **Fontul nu e o alegere, și e greșit implicit.** Orice beat video e în Lilita, roz sau alb, chiar și la piesele „Human”. Culorile și fontul brandului intră în fiecare prompt. Caruselele ies în Helvetica, textul peste original în Barlow. Nu există fonturile native TikTok și Instagram. | `hypit-source.js:177,382`, `db.js:200-201`, `carousel.js:223` |
| C3a | Nu există oameni recurenți: „Mila” apare în 3 piese cu 3 înfățișări diferite, iar 9 din 10 shot lists îmbracă pe cineva „oversized”. Claude scrie o paletă nouă pentru fiecare piesă. | raportul vetto-production |
| C3 | Nu există memorie vizuală | nicio imagine-cheie de stil, niciun personaj sau loc recurent, niciun cadru aprobat ca referință; BLOB e o singură foaie cu 12 poze; nu există clip de final și nici o bibliotecă de ecrane din aplicație |
| C4 | Un set de reclame nu are un sistem comun | nici card de final, nici CTA, nici mesaj comun |
| C5 | Nu există poartă de calitate | nicio verificare vizuală, nicio verificare a așezării textului, nicio verificare de gramatică. Nimic nu blochează. Au scăpat: rama de telefon, textul pe fețe, footage plătit acoperit (#25), imaginea refuzată de Seedance (#25) |

### Ce am luat din repo-urile Higgsfield (ca structură, nu cod)
- **Rețetele** (`SKILL.md` per format): „când se folosește / când nu / ce urmează”, cu referințe încărcate doar la nevoie.
- **Brand Lock**, folosit doar la campaniile elaborate: fiecare câmp de brand are o stare și o sursă. La conținut, ideea devine **precedent**: fiecare alegere are dovada ei (pe ce piese, cum a mers) și o putere (a mers, în test, n-a mers).
- **Imaginea-cheie de stil:** o imagine și același text STYLE la fiecare clip, pentru consistență.
- **Lanțuri pe pași**, cu așteptare și continuare din ID-ul jobului anterior. Editări înguste pe o piesă aleasă („schimbă doar fundalul”).
- **Registrul de modele, cu reguli:** model implicit pe sarcină, alternative doar la cerere.
- **Vocabularul de look:** cameră, lentilă, mișcare, lumină. Fără etichete generice de calitate („8K, award-winning”), care împing spre aspectul de stock lucios.
- **Teste per rețetă:** reușit, parțial sau eșuat.
- **Ce nu luăm:**
  - 200+ modele, care dau prea multe alegeri;
  - dependența de backend-ul închis Higgsfield;
  - antrenarea de fețe (Soul ID), care nu există pe modelele noastre;
  - poziționarea „fără filtre”, un risc de brand.

---

## 2. Propunerea: Sistemul de producție Vetto

Cinci piese de bază și trei care le leagă. Pentru echipă se rezumă la o singură idee: **alegi o rețetă, un look și cât de branduit; restul se păstrează singur.**

| Piesă | Ce e | Flexibilitate | Consistență |
|---|---|---|---|
| **1. Rețete** | Un fișier pe format: meme pe original, carusel cu poze reale, static de reclamă, video din materialul echipei, video AI, tăieturi cu voucher, reclamă video, apoi UGC, testimonial, demo de aplicație. Fiecare spune când se folosește, ce intră, pașii, modelele, verificările și ce poate schimba echipa. | Un format nou înseamnă un fișier nou, fără să atingi restul. | Fiecare format se face mereu la fel de bine. |
| **2. Trusa de brand** (întreagă doar la campanii și „Branded”; la organic contează doar vocea și scrierea numelui, când e pomenit) | O singură înregistrare pe brand: numele (o singură scriere), culori, fonturi, voce (litere mari sau mici, lungimea hook-ului), logo, BLOB, card de final, ecrane din aplicație. Fiecare câmp e un **precedent**, cu dovezi și o putere: puternic (a mers), în test, deschis. Nimic nu e impus. | Ipotezele rămân ipoteze. Echipa poate devia pe orice piesă. | Toate rețetele citesc același lucru. Pregătit și pentru alte branduri decât FeedMe. |
| **3. Look-uri** | Stiluri cu nume: cum arată textul (**Native TikTok implicit**, Native Instagram cu scurtătură pe fiecare font, Ca originalul, Brand doar la campanii), mișcarea (pop, cuvânt cu cuvânt, calm), cum arată cadrele AI (cameră, lumină, mișcare), plus o imagine-cheie. Se aleg o dată pe unitate de conținut. | Un clic schimbă stilul. | Toate variantele și formatele unei unități arată ca o familie. |
| **4. Distribuție și materiale** | Personajele recurente (pozele BLOB, eventual un personaj uman), locurile, ecranele și înregistrările din aplicație, clipul de final, cadrele aprobate. Intră ca imagini de referință în generare. | Fiecare e o bifă, oprită implicit. | Același personaj și același loc de la o piesă la alta. |
| **5. Poarta de calitate** | Înainte de bani: verificarea așezării textului (zonele sigure pe platformă, suprapuneri, cadre acoperite, imagini cu risc de refuz). După randare: ochiul AI pe cadre și verificarea de gramatică și voce pe tot textul de pe ecran. | Avertizează și propune o reparație, cu buton „folosește oricum”. Echipa decide. | Nicio greșeală nu ajunge la echipă fără să fie semnalată. |
| **6. Alegerea modelului** | Un registru mic: pentru fiecare sarcină, modelul implicit, alternativele și costul. | Echipa poate cere alt model. | Același model pentru aceeași sarcină. |
| **7. Matricea de variante și ID-urile** | O singură axă pe rând (hook, primul cadru, vizual, ofertă, CTA, card de final, format), restul blocat. Fiecare fișier primește un ID: unitate-set-reclamă-axă-valoare-format. | Mai multe variante cu un clic. | Teste curate, iar rezultatele se leagă de creativ. |
| **8. Șabloane din reclamele câștigătoare** | Cele mai bune reclame din bibliotecă transformate în șabloane compatibile cu rețetele: tipul de hook, layout, ritm, unde stă CTA-ul. | Pornești de la ce a mers la alții. | Structura rămâne, brandul e al nostru. |

**Cum se face o piesă:**
1. Pornești de la o salvare din Radar, o reclamă din bibliotecă sau o idee.
2. Adaptezi pe părți.
3. Vetto propune **rețeta**, **look-ul** și **nivelul de branding**. Echipa le poate schimba.
4. Se aplică Trusa de brand.
5. Producția merge în doi pași: întâi pozele, verificare și da, apoi clipurile.
6. Trece prin poarta de calitate.
7. Se fac variantele din matrice.
8. Se fac formatele, recompuse nativ.
9. Piesele ajung în „De postat azi” sau în pachetul de campanie.

---

## 3. Planul, pas cu pas

Fazele sunt făcute ca fiecare să aducă ceva vizibil singură. Faza 0 ajută direct la descărcările din octombrie.

### Faza 0: Reparații rapide de calitate (8-10 oct, ~2 zile, gratis)
| Pas | Cine | Efort |
|---|---|---|
| 0.1 **Verificarea textului de pe ecran** (hook, beats, text peste original, carusele, statice). Greșelile de scriere și de gramatică primesc o reparație propusă. Vocea, literele și lungimea hook-ului apar doar ca **precedent**, ca informație (de exemplu „cele mai multe piese postate au folosit litere mici”), fără ton de greșeală. | vetto-brand (funcția), vetto-production (o apelează) | S |
| 0.2 **Textul implicit devine nativ.** Pe piesele organice, beats și carusele: TikTok Classic (alb, contur negru). Lilita și roz apar doar la „Branded” și în campanii. Textul peste original folosește fontul cel mai apropiat de al originalului. | vetto-production | S |
| 0.2b **Culorile și fontul brandului nu mai intră în fiecare prompt**, doar la „Branded” și în campanii (`db.js:200-201`). | vetto-brand | S |
| 0.3 Prompturile reparate: „telefonul nu e în cadru”, reacții mici și naturale, oameni obișnuiți cu piele reală, propoziția stricată din `compose()`. | vetto-production | S |
| 0.4 Verificarea așezării textului v1: zonele sigure, text peste fețe sau layere, cadre plătite acoperite, text dublat. | vetto-production | S-M |
| 0.5 **Cauza refuzului de la #25:** la un cadru fără oameni, se atașează totuși primul cadru ca referință „world”, cu „păstrează aceiași oameni”, dar fără marcajul de persoană (`hypit-source.js:65,86,476`). Fața ajunge la Seedance pe ruta greșită. Ce faci: renunți la referința „world” pe cadrele fără oameni și blochezi o persoană trimisă fără marcaj. | vetto-production | S |
| 0.6 Intrările din brand brain ajung în prompturi ca **precedente**, cu dovada și puterea lor: puternic (a mers; îl urmezi dacă piesa nu cere altceva), în test (variezi liber), deschis. Nimic nu „câștigă” automat. | vetto-brand | S |
| 0.7 Zgomotul din QA reparat, iar fișierele vechi aduse la −14 LUFS. | vetto-production | S |
| 0.8 **Echipa:** filmează clipul de final (2 s, swipe în FeedMe, ~10 minute) și îl urcă pe `/brand#end-clip`. | Dumitru sau Alina | — |

**Gata când:** pe piesele noi, 0 greșeli de text pe ecran și 0 build-uri plătite irosite. O piesă organică arată implicit ca o postare nativă, nu ca o reclamă.

### Faza 1: Fundația, adică Trusa de brand, Rețete v1 și materialul real (12-16 oct)
| Pas | Cine | Efort |
|---|---|---|
| 1.1 **Precedentele ca date:** ce am încercat, pe ce piese, cum a mers și cât de puternic e; numele, vocea, look-urile și formatele recurente intră tot ca precedente. Pentru campanii, trusa de brand completă. Toate formatele citesc de aici. | vetto-brand | M |
| 1.2 **Împărțirea `lib/claude.js`** în client și prompturi pe domenii. E baza pentru rețete și oprește conflictele. | vetto-ops | M |
| 1.3 **Registrul de rețete v1:** formatele de azi mutate în fișiere de rețetă (meme pe original, carusel cu poze reale, static, video din materialul echipei, video AI, voucher, reclamă video), fiecare cu „când / când nu / intră / pași / verificări / ce poate schimba echipa”. | vetto-production | M |
| 1.4 **Materialul real devine implicit:** PR #41 (stock clips) refăcut și pus live. AI doar pentru mâncare și obiecte, sau BLOB cu bifă. | vetto-production | M |
| 1.5 **Doi pași la AI:** întâi pozele, apoi verificare și da, apoi clipurile. | vetto-production | M |
| 1.6 În chat-ul de plan, Vetto propune rețeta. Echipa o poate schimba. | vetto-flow | S |
| 1.7 **Editare de mână:** echipa schimbă direct cuvintele de pe ecran (hook, beats, final) și promptul unui cadru, fără rescriere de Claude. O schimbare de cuvinte e o re-randare gratuită. | vetto-production și vetto-design | M |
| 1.8 **Trusa de fonturi native, cu scurtături:** stilurile TikTok (Classic, Typewriter, Handwriting, Neon, Serif) și fundalurile lor (fără, cutie plină, cutie transparentă, contur, umbră); cele 14 stiluri Instagram (Modern, Classic, Signature, Editor, Poster, Bubble, Deco, Squeeze, Typewriter, Strong, Meme, Elegant, Directional, Literature), prin echivalente cu licență liberă, cu fiecare licență verificată; emoji color; **câte o scurtătură pentru fiecare font** în editorul de text (un buton și o tastă); presetări gata făcute, de exemplu „GRWM serif cu umbră” sau „TikTok clasic”. Merge la video, carusele și statice. | vetto-production și vetto-design | M |
| 1.9 **Mai multe clipuri proprii** într-o piesă: echipa urcă 2-6 clipuri sau poze, iar Vetto le taie pe beat. Plus lungime liberă, nu doar 8, 10 sau 15 s. | vetto-production | M |

**Gata când:**
- un format nou se adaugă dintr-un singur fișier;
- ≥ 70% din piese sunt acceptate de echipă din prima;
- nicio piesă AI nu pleacă fără ca pozele să fie văzute înainte.

### Faza 2: Look-uri, materiale și poarta de calitate v2 (19-23 oct)
| Pas | Cine | Efort |
|---|---|---|
| 2.1 **Look-uri:** felurile de text sunt Native TikTok (implicit), Native Instagram (cu fontul ales), Ca originalul (Vetto alege fontul nativ cel mai apropiat de literele originalului) și Brand (doar pentru campanii și „Branded”), 2-3 mișcări, vocabularul pentru cadrele AI (cameră, lumină, mișcare) și imaginea-cheie. Se aleg pe unitate și se folosesc la toate variantele și formatele ei. | vetto-production și vetto-design (alegerea în interfață) | M |
| 2.2 **Nivelul de branding pe unitate**, ales în chat și citit de toate formatele (video, statice, carusele, primul cadru). Se poate schimba pe fiecare piesă. | vetto-brand și vetto-flow | M |
| 2.3 **Materiale:** pozele BLOB separate, pe fundal transparent; biblioteca de ecrane și înregistrări din aplicație; cadrele aprobate ca referințe; fața pe cardul de final, cu bifă. | vetto-production | M |
| 2.4 **Ochiul AI** pe contact sheet înainte de „done”: artefacte, mâini, lizibilitate, brand. Costă câțiva cenți pe piesă. | vetto-production | M |
| 2.5 **Finalul de brand, doar pentru campanii și „Branded”:** un closer full-frame de 2-2,5 s, roz, cu Lilita, pentru video și pentru ultimul slide de carusel. Pe conținutul organic nu se pune implicit. | vetto-production | S-M |
| 2.6 **Folosim kiturile Hypit care stau nefolosite:** `caption-fine` pentru look-urile de text, kitul phone-UGC pentru realism, `image-compose` pentru statice și carusele. | vetto-production | M |
| 2.7 **Oameni recurenți (opțional, cu da):** o foaie de referință pe personaj, ca la BLOB, ca „Mila” să arate la fel peste tot. | vetto-production | M |
| 2.8 **Precedente v1:** fiecare piesă postată își păstrează rețeta, look-ul, fontul, vocea și nivelul de branding. Brand brain arată precedentele cu exemple reale („am încercat X pe 5 piese”) și, când există, cu cifrele lor. | vetto-brand și vetto-publish | M |

**Gata când:**
- aceeași idee în 3 formate arată ca o familie;
- look-ul se schimbă dintr-un clic;
- semnul „so AI” e prins de verificare înainte să ajungă la echipă.

### Faza 3: Sistemul de reclame (26-30 oct)
| Pas | Cine | Efort |
|---|---|---|
| 3.1 **Matricea de variante** cu teste curate, plus axe video noi (primul cadru, vizual, CTA, card de final). Un validator: „o singură diferență”. | vetto-ads și vetto-production | M |
| 3.2 **ID-urile de creativ** în numele fișierelor, numele reclamelor și linkurile urmărite. Rezultatele se leagă de creativ. | vetto-ads și vetto-publish | S |
| 3.3 **4:5 și 1:1 recompuse nativ** din footage-ul curat, cu textul așezat din nou pe fiecare format. | vetto-production | M |
| 3.4 **Sistemul de set:** un card de final, un CTA și un mesaj pe setul de reclame, plus exportul de pachet de campanie. | vetto-ads | M |
| 3.5 **Specificațiile pe platformă:** text TikTok de cel mult 100 de caractere, zonele Stories și Reels, carusel Meta 1:1 și 4:5. | vetto-ads | S |

**Gata când:**
- un set de reclame are N variante curate care arată ca o singură campanie;
- fiecare rezultat din Ads Manager se leagă de creativul lui.

### Faza 4: Scară și inteligență (noiembrie, după decizia de produs)
| Pas | Cine | Efort |
|---|---|---|
| 4.1 **Șabloane din reclamele câștigătoare:** primele 30 din bibliotecă, citite pe părți și din imagini, devin șabloane de rețetă. | vetto-ads | L |
| 4.2 **Registrul de modele:** un model implicit pe fiecare sarcină; Seedance fast și full legate în profil; un model Claude potrivit pe sarcină, nu același peste tot; cadre AI de sub 4 s, ca să nu se plătească secunde care nu se văd; testarea unui model video mai bun pe rețetele importante (cu da, e plătit). | vetto-ops și vetto-production | M |
| 4.3 **Rețete noi:** UGC, testimonial cu recenzii reale, demo de aplicație, explicativ. | vetto-production și vetto-ads | M-L |
| 4.4 **Aprobări care știu ce depinde de ce:** când se schimbă trusa de brand, piesele afectate sunt marcate „de revăzut”. | vetto-brand | M |
| 4.5 **Precedente din rezultate:** Vetto leagă fiecare experiment (variantă, look, rețetă, voce) de cifre și de reacția echipei, apoi propune precedentul („a mers”, „în test”, „n-a mers”). Echipa îl folosește, îl adaptează sau îl ignoră. | vetto-publish și vetto-brand | M |
| 4.6 **A doua trusă de brand:** Vetto lucrează pentru mai multe branduri. | vetto-brand | M |

---

## 4. Ce trebuie să decidă Dumitru
1. **Ruta implicită:** material real întâi, AI doar pentru mâncare și obiecte. De acord?
2. **Personaj recurent:** doar BLOB și oameni reali, sau și un personaj uman generat, același în toate piesele? Recomandare: deocamdată nu. Fețele generate au dat „so AI”.
3. **Vocea nu se decide.** Testăm variantele (litere mici sau sentence case, „FeedMe” sau „Feed Me”, hook-uri scurte sau mai lungi), iar Vetto arată din rezultate ce a mers, ca precedent.
4. **Clipul de final:** cine îl filmează și când (~10 minute)?
5. **Pornirea:** Faza 0 acum? Recomandare: da, e gratis și ajută direct postările din octombrie.

## 5. Cost și ritm
- Fazele 0-3 sunt în mare parte cod, deci gratis.
- Plătit: ochiul AI (câțiva cenți pe piesă), testele de modele noi (doar cu da), prompturile Claude (cenți).
- Lucrează 3-4 agenți deodată. Fiecare fază se termină cu un lot de PR-uri și o singură repornire, cu da-ul lui Dumitru.
