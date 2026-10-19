# Metoda Vetto de făcut conținut: ghid pe o pagină

Pentru Alina și Dumitru. Totul din `method/` e în engleză (ca restul repo-ului); aici e ce trebuie să știți ca să-l folosiți.

## Ce este
O colecție de 251 de note mici, 16 rețete și 23 de matrițe, strânse din 11 videoclipuri și sesiuni live, 4 skill-uri, 2 repo-uri și un text de curs. Răspunde la: cum facem o poză, un video scurt sau lung, o animație, un carusel, o variantă după un video care merge, un script, un clip UGC cu un personaj AI. Nu generează nimic singură. Propune; voi decideți.

## Cum începeți (3 pași)
1. Spuneți lui Claude ce vreți să faceți, în română, cu skill-ul **vetto-content-method**. Exemplu: „fă-mi un talking head de 20 de secunde cu personajul nostru”.
2. Claude completează un brief scurt (ce, pentru cine, cât durează, ce look, cât costă) și întreabă doar ce lipsește.
3. Alege rețeta potrivită și vă arată pașii. Înainte de orice plată vă arată **estimarea** și așteaptă un **da** de la voi.

## Cele 16 rețete
P01 personaj nou · P02 talking head · P03 reclamă sau schiță de 15–30 s · P04 poveste lungă · P05 storyboard apoi video · P06 statice și caruseluri · P07 refacem un video care merge · P08 animație · P09 meme și comedie · P10 mâncare, produs, ASMR · P11 poze · P12 muzică și dans · P13 punem personajul nostru în locul unei persoane (poză sau video) · P14 script făcut dintr-un remix · P15 clip UGC cu un personaj AI care arată un produs · P16 video într-o lume stilizată (de ex. Fred în PS2), făcut dintr-o imagine „master”.

## Ce s-a adăugat pe 15 octombrie (scris, UGC, imagine master)
- **Scris.** Pornim de la ce merge deja în feed, citim comentariile, scriem scriptul în straturi (premisă, complicație, escaladare, „dar”, o singură linie la final), cu un om care alege și un model care dă doar fragmente. Scriptul se scrie împreună, într-o sesiune de o oră (șablonul T22), și are note pentru cine face imaginile.
- **UGC cu personaj AI.** Personajul AI spune **fapte despre produs, nu experiențe proprii** („materialul e gros”, nu „îmi place, primesc atenție”). Regula vine dintr-un tutorial (se referă la FTC, SUA); pentru FeedMe în Olanda trebuie verificată de cineva cu pregătire juridică înainte de reclame de tip UGC.
- **Imagine master.** Pentru lumea stilizată: foaie pentru personaj, pentru obiect și pentru locul unde se petrece, apoi o imagine master cu trei cadre, apoi clipul. Modelul nostru de imagini ia trei referințe, nu patru, și clipurile noastre sunt de 4–12 secunde: ghidul explică cum se adaptează.
- **Ce nu luăm din surse.** Politică, religie, grupuri etnice, oameni reali sau voci clonate ale unor celebrități, țigara, „rage bait” ca regulă. Luăm metoda, nu subiectele.
- **Harta.** `method/MAP-REMIX-AND-UGC.md` leagă cele 70 de note noi pe teme și arată ce era deja la noi și ce e nou. **Nu s-a verificat nimic pe cifre:** sursele nu arată rezultate, deci totul e ipoteză până la teste.

## Ce hotărâți voi
- povestea, personajul, look-ul (făcut „de om” cu telefonul, cinematic sau de brand);
- dacă apar logo, BLOB sau fonturile de brand: **nu apar decât dacă le bifați voi**;
- care variantă rămâne, cum se termină, ce melodie se pune.

## Ce nu se întâmplă fără un da
- nicio generare plătită; fără reîncercări automate;
- niciun lucru modificat la o parte pe care ați spus „păstrează”;
- nicio persoană reală sau celebritate în conținut.

## Limite de azi (Cloudflare)
Video de 4–12 secunde pe cerere, 480p sau 720p, maximum 4 imagini de referință. Piesele lungi se fac din mai multe clipuri lipite la montaj.

## Unde sunt lucrurile
- `method/README.md`: intrarea.
- `method/INDEX.md`: toate notele, pe etape.
- `method/playbooks/`: cele 16 rețete.
- `method/templates/`: matrițele de completat.
- `method/TESTS.md`: testele care lămuresc ce e încă în dispută. **Cele plătite costă bani și așteaptă un da.** Cele mai importante, în ordine: 08, 10, 03, 01, 09. Al doilea lot (17–24) începe cu cele gratuite: 22, 23, 24.

## Ce e încă neclar
Sursele se contrazic în câteva locuri (look cinematic cu grain sau curat, lista de „fără…” pe poze, storyboard cu timestamp-uri sau nu). De aceea notele au o etichetă: confirmat, dintr-o singură sursă, **în dispută**, al nostru, sau datat. Nu tratăm nimic ca regulă: ce încercăm devine precedent pe o fișă de test.
