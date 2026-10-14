# Personajele în platformă (propunere HQ, 11 oct 2026)

Cererea lui Dumitru: „cum putem integra personajele realist și PS2 în platformă? Să putem crea sau adapta conținut direct cu ele, exact cum fac aici cu Claude: trimit video + prompt și se generează video.”

## Ce avem deja
- **Personajul:** același băiat cu buzzcut roz, în două look-uri: **PS2** (pictură airbrush low-poly, `creative/persona/character.json`, draft v5) și **Realist** (`pink-hair-man-real-*`). Ambele sunt draft, fără nume, `human_review: pending`.
- **Rute testate (skill-ul `character-swap`, 8-9 oct):**

| Ce trimiți | Ruta | Cost |
|---|---|---|
| Video cu un om real | Pruna `p-video-animate` / `p-video-replace` pe Cloudflare, plus o poză-ancoră | ~$0,15 + $0,03/s la 720p (15 s ≈ $0,60) |
| Video fără oameni reali (joc, animație) | Seedance 2.0 Mini cu `reference_video` | ~$0,18/s (GTA, 60 s ≈ $11) |
| Poză sau un cadru | Nano Banana Pro | ~$0,15/încercare |
| Fără sursă, de la zero | cadre Nano cu referințele personajului, plus clipuri Seedance | ~$0,15/s |

- Seedance refuză orice video sursă cu un om real. Filtrele nu se ocolesc.
- **Motorul are deja mecanismul:**
  - BLOB e un personaj cu fișă de referință care intră în fiecare cadru (`lib/hypit-source.js`, `references()`);
  - distribuția fixă din planuri (`script.locked.cast`);
  - semnalul de persoană către Seedance.
  Personajul nostru e un al doilea „BLOB”, cu poze în loc de desen.

## Cum ar arăta
1. **Pagina Characters:** fișa personajului (look-urile Realist și PS2, ținuta, ce nu se schimbă), pozele aprobate și piesele făcute cu el.
2. **„Put our character in” pe orice video sau poză** (salvare din Radar, filmare Alina, upload):
   - alegi look-ul și scrii ce vrei;
   - Vetto alege singur ruta, alege momentul pentru ancoră și arată costul;
   - butonul „Make it · $0,60”;
   - rezultatul vine lângă original, cu sunetul original, cu eticheta AI și cu manifestul (`is_ai`).
   - Claude din platformă transformă promptul în instrucțiunile modelului (scena, poza, lumina), ca în skill.
   - QA automat: bare negre, ținuta schimbată, altă față.
3. **Personajul ca actor în planuri:** în chat-ul planului sau la remixul „Brandul” („fă-l cu personajul PS2”), personajul intră în distribuție ca BLOB, cu referințele lui în fiecare cadru.

## De decis (Dumitru / Alina)
1. Aprobați personajul: numele și pozele aprobate. Doar ele intră în platformă.
2. Video-urile altor creatori: regula e încă deschisă (STARE §4, #2). Propunere: swap 1:1 doar pe filmări proprii sau cu drept clar. Pentru trendurile altora, remake generat, cu mișcarea modelului.
3. Bugetul: fiecare clip cu da și cost afișat, într-un plafon (care?).
4. Eticheta AI la postare bifată implicit pentru piesele cu personajul realist.

## Plan
1. **$0:**
   - pagina Characters;
   - personajul ca actor în planuri (mecanismul BLOB generalizat).
   Fac vetto-production și vetto-brand.
2. **$0 la construcție:** „Put our character in” pe video și poză, cu cele 3 rute, cost, da, sunet original, comparație și manifest. Fac vetto-production și vetto-design.
3. **Cu da, ~$3:**
   - test PS2 pe video (netestat încă);
   - un TikTok cap-coadă cu personajul realist, făcut din platformă.
