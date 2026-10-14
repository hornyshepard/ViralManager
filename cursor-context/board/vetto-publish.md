# vetto-publish — tabla

**Stare acum (8 oct 2026, după-amiaza):** Conturile pentru testul cu 4 conturi sunt gata, în 3 PR-uri puse unul peste altul, toate fără merge: #58 (adus la zi), #92 (conturile) și #93 (cifrele de seară). Așteaptă da-ul lui Dumitru, în ordinea #58 → #92 → #93. Nimic live, nimic plătit, niciun apel la TikTok.

## Urmează (în ordinea priorității)
1. **După merge** (vetto-ops, cu da):
   - backup, repornire;
   - `node scripts/add-test-accounts.js --dry-run`, apoi `--apply`;
   - redenumirea celor 3 conturi pe To post → Accounts, când se aleg numele (vin 9 oct).
2. **Linkurile urmărite `/go/:code`**, cu `ct` pe cont (coloana `social_accounts.ct` există deja și e completată de script), până pe 16 oct. Le cere și vetto-ads.
3. **Ținta din `/downloads`**, după alegerea lui Dumitru: 500 de vouchere sau 1.500 de descărcări.
4. **Raportul de luni, 12 oct**, pe cont:
   - top 3 și ultimele 3 pe fiecare cont;
   - sursele: `posted.recent()`, `posted.lastKnown()` și `account_days`.
5. **„Scoate din coadă”** (S). vetto-flow cere același lucru: aleasă / lăsată deoparte / alternativă.
6. Schițe pe loturi (S), potrivirea automată a postărilor (S-M), învățămintele pe rută, format și cont (M).

## Gata
- **8 oct: #58 adus la zi pe main**, PR [#58](https://github.com/hornyshepard/ViralManager/pull/58), 415/415 teste, `MERGEABLE/CLEAN`.
  - Main adus în branch printr-un merge commit (`9464069`, fără rebase), plus un commit mic (`2902f25`): alegerea contului API și pe cardurile din coadă.
  - Conflictele din `lib/posted.js`, `routes/core.js` și `routes/posting.js` sunt rezolvate cu ambele comportamente păstrate.
  - Nota din `engine/README.md` e mutată în descrierea PR-ului.
  - `git merge-tree` cu #85, #87 și #88 nu dă conflicte.
- **8 oct: Conturile pentru test**, PR [#92](https://github.com/hornyshepard/ViralManager/pull/92), peste #58, 425/425 teste.
  - Tabel nou, `social_accounts`: nume, platformă, @handle, legătură opțională la API, `ct`, postări pe zi, plus `defaults` și `plan`, goale, pentru vetto-flow.
  - Coloane noi: `productions.account_id` (contul piesei) și `manual_posts.account_id` (contul postării).
  - „Mark as posted” cere contul și îl citește din @handle-ul linkului. Un cont fără handle îl învață din primul link.
  - Un video TikTok pe un cont postat de mână se păstrează cu cifre introduse de mână.
  - `/to-post` e grupat pe cont, cu ritmul de azi. Piesa unui cont postat de mână nu mai are buton de schiță.
  - `/to-post/accounts`: adaug, schimb, leg la API, arhivez.
  - Scriptul `scripts/add-test-accounts.js` (`--dry-run` / `--apply`) adaugă cele 4 conturi.
- **8 oct: Cifrele de seară**, PR [#93](https://github.com/hornyshepard/ViralManager/pull/93), peste #92, 430/430 teste.
  - `/to-post/tonight`: Views, Likes și Shares pe postările făcute de mână, apoi Followers, Link clicks și Vouchers pe cont și pe zi. Un singur Save.
  - Tabel nou, `account_days`.
  - Sugestia gri din câmp e ultima valoare cunoscută (`posted.lastKnown`).
  - Un număr greșit nu salvează nimic, iar pagina păstrează ce s-a scris.
- Capturile sunt pe branch-ul `vetto-publish/screenshots-accounts` (doar imagini).
- 6 oct: `/downloads` (#69) și `/to-post` (#70), live din 7 oct.
- (rezolvat pentru vetto-publish) linkurile din meniu către `/to-post` și `/downloads` (#80); căsuța de descărcări și piesele de postat pe Home (#83).

## Ce îi las lui vetto-flow (contul la „Make it”, setările și fișa planului)
Toate sunt în `lib/social-accounts.js` (#92), cu excepția celor marcate altfel.
- **Contul piesei:** coloana `productions.account_id`. La „Make it” o setezi cu `social.setPiece(productionId, accountId)`.
- **Conturile:**
  - `social.list()` dă conturile active, în ordinea de pe pagină;
  - `social.get(id)`, `social.label(a)`, `social.howText(a)`;
  - `social.pieceAccount(p)` dă contul piesei sau, dacă lipsește, contul legăturii API pe care a plecat schița;
  - `social.isLinked(a)` / `social.apiOf(a)` spun dacă un cont trimite schițe prin API.
- **Setările de pornire:** `social_accounts.defaults`, TEXT JSON, gol. Fișa planului: `social_accounts.plan`, TEXT JSON, gol. Le citești cu `json(a.defaults, {})`. Pentru scriere îți adaug eu `setDefaults(id, obj)` și `setPlan(id, obj)` când îmi ceri, ca să nu atingem amândoi tabelul.
- **Ritmul pe cont:** `social_accounts.daily_target`, întreg, folosit de `/to-post`. Câmpul „cât de des” din fișă îl poate scrie; azi scriptul pune 1, 2, 3, 2.
- **Postările de azi pe cont:** `posted.postedTodayBy()` dă o Map `account_id → postări azi` (`null` = fără cont), pentru „Now pe persoană”.
- **Rândul „Tonight's numbers” de pe Now, de la 21:00:** linkul e `/to-post/tonight` (#93), iar datele vin din `accountNumbers.get(accountId, day)` (`lib/account-numbers.js`).

## Cereri către alții
- → vetto-ops: merge, cu da-ul lui Dumitru, în ordinea #58 → #92 → #93. Fiecare stă peste cel dinainte, deci după un merge GitHub mută baza următorului.
  - După #92: backup, repornire, apoi `node scripts/add-test-accounts.js --dry-run`. Trebuie să arate 4 conturi, cu FeedMe „linked to the connected TikTok account FeedMe”. Apoi `--apply`.
  - Notele pentru README sunt la finalul descrierii fiecărui PR.
  - După închiderea PR-urilor: de șters branch-urile `vetto-publish/screenshots-accounts` și `vetto-publish/screenshots` (doar imagini).
- → vetto-ops: worktree-ul `.claude/worktrees/tiktok-accounts` mai ține branch-ul local `tiktok-accounts` la `254d551`. Pe origin e `2902f25`. Se poate șterge: are doar `node_modules`.
- → vetto-ops: intrarea mea `vetto-publish-preview` (port 8830) nu se poate scrie în `.claude/launch.json` din worktree-ul izolat. Preview-ul l-am pornit de mână (`<scratchpad>/vetto-publish/serve.mjs`, `createApp().listen(8830, '127.0.0.1')`, fără scheduler).
- → vetto-design: pentru machetele B:
  - pe `/to-post` sunt acum grupuri pe cont (`div.account-group` cu `h3`) și un rând `.chips` cu ritmul pe cont;
  - `/to-post/tonight` pune 3 câmpuri pe rând cu un `style` inline (`grid-template-columns: repeat(3, …)`). Ar fi curată o clasă `.grid-form.metrics.three` în `style.css`, care e al tău.
- → vetto-design (de dinainte, încă valabil): `.sr-only` într-un `<th>` dă scroll orizontal pe telefon (`routes/batch.js:53`).
- → vetto-production (mic, de dinainte): `production.remove()` nu șterge rândurile din `manual_posts` ale piesei.

## Întrebări pentru Dumitru/Alina
1. Da pentru merge la #58, #92 și #93 (în ordinea asta) și pentru rularea scriptului celor 4 conturi pe live?
2. Numele celor 3 conturi noi și @handle-urile lor (vin 9 oct)? Se pot schimba oricând pe To post → Accounts.
3. FeedMe rămâne pe schițe TikTok prin API (cifrele vin singure la 6 h) sau trece și el pe postat de mână?
4. #10 și #23 nu au cont. „Check the status” pe live citește gratis din API-ul FeedMe, iar #10 își găsește contul. #23 a mers probabil pe „aproapecineva”: îl punem pe un cont de mână?
5. Voucherele pe cont: de unde le citește Alina? FeedMe vede pe ce cont a venit un voucher doar dacă fiecare cont are alt cod de voucher sau alt link `ct`.
6. Ritmul pe zi: am pus capătul de sus al planului (FeedMe 1, Dublura 2, Meme 3, Alina 2). Îl vreți pe cel de jos?

## Decizii primite
- 8 oct, Dumitru (chat HQ): „da, pornește cu #58”. Înseamnă #58 adus la zi, plus conturile pentru test, fără merge până la un da separat.
- 8 oct: contul se alege înainte de piesă (la „Make it”) și rămâne pe piesă până la postare. Fiecare cont are setări de pornire, care sunt precedente.
- 8 oct: un link în bio pe cont, cu `ct` diferit: `feedme`, `dublura`, `meme`, `alina`. Linkurile urmărite vin până pe 16 oct.
