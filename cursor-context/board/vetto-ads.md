# vetto-ads — tabla

**Stare acum:** Neînceput. Tabla a fost creată pe 6 oct 2026, din analiza platformei.

## Urmează (în ordinea priorității)
1. **3 pachete de campanie pentru 9-11 oct** (S).
   - Ce conține fiecare pachet: creativele, textul, CTA-ul, linkul urmărit, voucherul pe campanie și bugetul propus.
   - Cum se creează: de mână în TikTok și Meta Ads Manager, **pe pauză, doar cu da**. Obiectivul e trafic spre linkurile `ct`. Calea prin API vine după SDK.
   - Sugestiile: refaci „Suggest ads” pe 2-3 unități puternice, cu biblioteca de 332 de reclame. Costă câțiva cenți și cere da.
   - Pe ce nu te bazezi: #12 și #13. Sunt variantele AI ale #7, video-ul numit „so AI”. Alegi material real.
   - Ce faci în platformă: un export „campaign kit” pentru fiecare campanie.
2. **Voucher pe campanie, nu pe reclamă** (S). Ad set #1 compară €15 cu €10 în același set (`plan.first [1,2]`), dar voucherul se setează pe server, pe campanie. Verifici cu echipa aplicației.
3. **Rezultatele reclamelor** (S).
   - Un formular de mână pe fiecare producție: cheltuială, afișări, clicuri, instalări.
   - `toSnapshots` trebuie să scrie pe `production_id`, nu doar pe `variant_id` (`lib/tiktok-ads.js:211-231`).
4. **Exemple fixate** (S): acum nu e fixat niciunul. Fixezi 3-5 pe fiecare unitate puternică.
5. **Unitățile numără adaptările vechi** (`lib/ads.js:144`). E o cerere de la vetto-flow (S).
6. **Documentație veche** (S): `system/TIKTOK-ADS.md:88` și comentariul din `lib/tiktok-ads.js:51-52`.
7. **Mai târziu (L):** calea prin TikTok Ads API, după ce SDK-ul e live și platforma e pe server. Acum `send()` e oprit (`lib/tiktok-ads.js:182-183`).

## Gata
—

## Cereri către alții
- → vetto-publish: am nevoie de linkurile urmărite (`/go/:code` cu `ct`) pentru pachete.
- → vetto-production: versiunile 4:5 și 1:1 refăcute din footage-ul curat. Cele de acum arată ieftin pentru Meta.

## Întrebări pentru Dumitru/Alina
- Ce buget aveți pentru weekend și pe ce canale (TikTok, Meta sau amândouă)?
- Ce obiectiv: trafic spre App Store (merge acum) sau instalări (cer SDK-ul)?
