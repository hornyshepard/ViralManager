# vetto-ops — tabla

**Stare acum (12 oct 2026):** pregătit lotul metodei de conținut, **fără merge și fără repornire** (nu am da-ul lui Dumitru în chatul meu; HQ mi l-a relatat, iar un mesaj de agent nu e da). Trial merge #126 → #127 → #125 pe `origin/main` `59c8bb8` (după #124), într-un worktree de probă: **648/648 teste, `lint-notes` 164 note fără probleme, `node --test method/tools/` 13/13**, iar pe o bază goală nouă (port 8872) răspund 200: `/api/method/note/camera-motion-not-equipment`, `/method`, `/method/p/P03`, `/method/n/...`, `/brand?g=tests`, `/brand/method/...`, `/productions`, `/units` (404 pe notă inexistentă și pe traversare). Un singur conflict real: #126 și #127 adaugă amândouă `engine/routes/method.js` (add/add) + două cârlige simple în `routes/productions.js`. Rezolvare fără schimbare de logică, gata (commit `e14fd21` în worktree-ul de probă): un singur `routes/method.js` = al lui #127 plus, din #126, `/api/method/note/:id`, `why`, `beforePayingView`, `statusWord`; `productions.js` importă din același fișier și păstrează ambele rânduri. Checkout-ul principal a rămas pe `d9b2b5b` (origin/main are în plus doar #124, doar fișiere `method/`). Seed-ul `npm run method:tests` NU e rulat.

**Înainte (8 oct 2026):** 8 oct 2026, ~11:25. **PR #90 deschis: compresie gzip/Brotli și cache `immutable` pentru fișierele cu `?v=` (D0, partea mea).** `MERGEABLE CLEAN` pe main `4aee7ae`, 427/427 teste, cu plan de punere live în descriere; **așteaptă da-ul lui Dumitru**, fără merge și fără repornire până atunci. **Live rulează deja main `4aee7ae`, adică #83 și #84:** #83 a fost tras și aplicația repornită la 10:58 (alt chat HQ, la cererea lui Dumitru), iar #84 pus la 11:12:45 de HQ, cu backup. (Raportul meu de la 11:16 spunea greșit că live e pe `7c205ab`; HQ l-a corectat.) O singură repornire mai duce #90 live. Scriptul `archive-old-saves.js` are nevoie de un da separat.

## Urmează (în ordinea priorității)
0. **Punerea live a lui #90** (cu da): backup (`engine-before-d0-compression-2026-10-08.db`), merge #90 (după da), `git pull --ff-only` în main, fără `npm ci`, o repornire când nu rulează nimic, verificările din planul din #90 (curl br/gzip pe `/static/style.css`, `immutable` pe `?v=`, `/login` br, 302/404, adresa publică, video cu seek). Drum înapoi: `ENGINE_COMPRESSION=off` + repornire. Atenție: #90 și #89 (vetto-design) ating amândouă `engine/server.js`; după primul merge, GitHub reverifică celălalt. Apoi, cu da separat: `cd engine && node scripts/archive-old-saves.js --dry-run` (trebuie să arate 26, #1-#26), apoi `--apply` (cererea vetto-flow; scriptul își face singur backup-ul).
   - Dacă Dumitru alege insulele (faza 2): eu fac `vite.config`, `lib/islands.js`, CI-ul cu buget de mărime și PR-ul de pachete, întâi.
1. **După valul 1 și D0** (curățenie, fiecare cu da-ul lui Dumitru unde șterge ceva):
   - scot din REGULI §3 regula cu `ENGINE_HYPIT_DIR` (o propun lui Dumitru; REGULI le schimbă doar el). `npm test` e sigur simplu din #77.
   - folderul rătăcit `production/hypit/productions/engine/p9001` din main (există încă, de șters cu da) și serverul de test rătăcit de pe portul 8799 (pid 8364, din 1 oct).
   - șterg worktree-ul `vetto-ops-phase1`, branch-urile locale `vetto-ops/isolated-tests` și `vetto-ops/phase1-structure`; branch-ul de capturi `vetto-ops/pr-shots` (acum cu și pozele din #90) când nu mai trebuie pozele din #77/#78/#90.
   - branch-urile de capturi ale lui vetto-design, vetto-flow (`vetto-flow/pr-shots`: #83 și #84 sunt închise, se poate șterge), vetto-production, vetto-publish se șterg când nu mai trebuie pozele din PR-urile lor. Worktree-ul gol `vetto-flow-d0` (`vetto-flow/d0-home-archive`) se poate șterge.
   - fișierele `engine-before-pr83-2026-10-08.db-shm` și `-wal` (0 octeți) din `data/backups/`.
2. **Docs PR** (S): notele README pentru #66-#70 (raportul din 7 oct, 12:47), #71-#75 (raportul din 7 oct, 16:53), #76, #77-#82, #83, #84 și #90 (mai jos). Tot acolo, în `lib/doctor.js`: „Brand fonts” devine „Fonts: TikTok Sans, Lilita One, Onest” (cererea vetto-production).
   - Nota #76: „AI pictures (statics, carousel slides): Human and Light keep the place's own colours. FeedMe's colours are the starting point only on a Branded piece or a campaign ad (a static from an ad suggestion, or an ad set's video).”
   - #77: `npm test` încarcă întâi `test/setup.js`: foldere temporare, chei goale, fără Hypit real, fără rețea; un test cu Hypit sau date în folderele reale e refuzat. Un fișier: `npm run test:one -- test/<fișier>.test.js`. `ENGINE_HYPIT_DIR=… npm test` merge dar nu mai trebuie.
   - #78: `lib/claude.js` e fațadă din 7 oct 2026: clientul API în `lib/claude/client.js`, prompturile în `lib/prompts/` (un fișier pe proprietar, `lib/prompts/README.md`). `test/prompts-snapshot.test.js` ține fiecare prompt exact cum e trimis, în `test/snapshots/prompts/`; după o schimbare voită: `npm run test:snapshots` și citit diff-ul.
   - #79 (Precedents): pentru conținut nu sunt reguli, ci precedente, fiecare cu o putere (Strong precedent, Experiment, Open, Didn't work) și cu dovezile ei. Intrările brand brain rămân în `brand_rules`. Producția înregistrează look-ul, fontul, branding-ul și rețeta (`record`, `recordPiece`); publicarea atașează postări și cifre (`attachResult`). `npm run precedents:sync -- --dry-run` arată ce ar înregistra. JSON doar-citire: `/brand/precedents.json`. Cod: `lib/precedents.js`.
   - #80: Meniu: Radar, Content units, To post today, Downloads, Brand brain, Tests. Sub 1024 px linkurile sunt în foaia butonului de meniu.
   - #81: Text looks: `lookBar()` din `lib/html.js` e selectorul de look (un chip și o tastă pe look: TikTok, Instagram, apoi Brand). Tastele nu se declanșează cât se scrie. Previzualizarea e elementul cu `data-look-preview`, schimbat fără salt de pagină. De încercat pe `/design`, „Text looks”.
   - #82 (intrat 7 oct, 21:05): fonturile stau în `engine/public/fonts`, fiecare cu `*-OFL.txt`; `lib/production.js ensureFonts()` le copiază în `production/hypit/assets/fonts` la următoarea randare. După ce se schimbă o față: `python3 engine/scripts/font-widths.py` (cere fontTools) și `node engine/scripts/fonts-css.js`. Două coloane noi, adăugate cu `addColumn`; piesele fără alegere arată ca înainte. `lib/doctor.js` spune încă „Brand fonts: Lilita One and Onest”; ar trebui să verifice `FONT_FILES` din `lib/text-looks.js`.
   - #83 (intrat 8 oct, 10:54): Home: „ready to post” e coada „To post today” (`posted.toPost()`) și duce acolo. O piesă marcată ca postată de mână contează ca postată. Home arată cardul de descărcări din `/downloads`. Radar: „Why it is about us” e opțional la salvarea unui video.
   - #84 (intrat 8 oct, 11:00): Radar: o salvare se poate arhiva și readuce (Radar → Archived). Una arhivată iese din salvările de adaptat, din lista Radar, din unități și din cifrele de pe Home; nu se șterge nimic. `node scripts/archive-old-saves.js --dry-run | --apply [--until YYYY-MM-DD] [--restore-all]` arhivează salvările vechi neadaptate.
   - #90 (compresie): `lib/compress.js` comprimă pagini, JSON, CSS, JS, SVG și TTF cu gzip sau Brotli (după `Accept-Encoding`), de la 1 KB; niciodată video, audio, poze, woff2, răspunsuri Range, HEAD, 304 sau răspunsuri în flux fără lungime. Fișierele din `/static` se comprimă o dată pe versiune și stau în memorie (48 MB). `/static/<fișier>?v=<versiune>` e `immutable` un an dacă fișierul nu s-a schimbat de la pornirea serverului; restul 1 h. Un fișier nou legat cu `?v=` ar trebui să aibă o versiune care urmează fișierul (ca `ASSET_V` din `lib/html.js`), nu o constantă. `ENGINE_COMPRESSION=off` oprește compresia (repornire; listat în `npm run doctor`). Regulile sunt în `test/compression.test.js`.
3. **Backup în afara laptopului**, în fiecare noapte (S).
   - Ce intră: `data/backups`, `uploads/`, `radar/` și rezultatele Hypit.
   - Locul îl decide Dumitru.
   - Cureți cele 39 de snapshot-uri `engine-before-*`.
   - De ce: acum backup-ul stă lângă bază (`lib/scheduler.js:17,31-39`) și Time Machine nu e configurat.
4. **Securitate** (S). Tu pregătești pașii, Dumitru îi face:
   - setează `ENGINE_SECRET_KEY` și repornește (criptează tokenul TikTok, care acum e în clar, și în backup-uri);
   - Alina își pune parola ei, apoi `ENGINE_SHARED_PASSWORD=off`;
   - `ENGINE_HOST=127.0.0.1` (verifici înainte că ngrok merge așa);
   - rotirea tokenului Cloudflare (`system/DEPLOY.md` §1).
5. **CI** (S): un GitHub Action care rulează `npm test` (50 s) și o regulă de branch care îl cere.
6. **Repornire sigură** (M).
   - Un endpoint „busy”, plus `npm run restart`, care așteaptă să se termine lucrul.
   - Un handler pentru SIGTERM.
   - `up.js` își resetează contorul după 60 s în care merge bine (`scripts/up.js:20-29`). Azi a revenit tot în 30 s.
7. **Coada de lucru în bază** (M).
   - Pașii gratuiți și cei deja aprobați se reiau singuri după o repornire. Tot ce ar plăti din nou așteaptă aprobare.
   - Unde se pierde acum lucrul: `lib/batch.js:23,121-125`, `lib/adapt.js:269-273`, `lib/jobs.js:312-323`, `lib/production.js:1126-1134`.
   - Proofread-ul Haiku pornește în fundal din pagini (`lib/textcheck.js`); se pierde la repornire, dar e ieftin și se reia la următoarea vizită.
   - Joburile lui vetto-flow (răspuns din chat, citire pe părți, analiză, lotul de adaptare) au toate un apel Claude plătit: după o repornire se marchează și se reiau cu un clic, nu singure. Un endpoint de stare a joburilor (cererea vetto-flow și vetto-design) depinde de coadă.
   - Lucrezi împreună cu vetto-flow și vetto-production.
8. **Migrații** (M): cu `PRAGMA user_version`, într-un singur loc, rulate doar de server. Plus `busy_timeout=5000` (`lib/db.js:6-7`). De știut: orice script care importă `lib/db.js` (de ex. `scripts/relevel.js`) rulează și migrațiile, plus `tidyRulebook()` și `softenRedLines()`.
9. ~~Împarte `lib/claude.js`~~: făcut în #78 (vezi „Gata”).
10. **Curățenie** (S, cu da-ul lui Dumitru):
    - 9 worktree-uri pe branch-uri deja intrate și 3 detașate. Copiezi întâi notele din `vetto-design/audit/`.
    - Worktree-urile `agent-a8e6345c…` (vetto-brand/rules-status), `agent-a7a73d92…` (vetto-production/layout-preflight), `agent-a4c51326…` (vetto-production/light-pictures-native, #76); branch-urile lor remote sunt deja șterse.
    - 59 de branch-uri remote deja intrate (inclusiv cele de capturi) și `claude-streaming` (înlocuit între timp).
    - 10 intrări vechi în launch.json: una ruptă, una cu o parolă de test.
    - Serverul rătăcit pe portul 8799 (din 1 oct).
    - Prototipul Python vechi (`make_videos.py`, `render.py`, `collect.py`, `food_memes.*`) și README-ul din rădăcină.
11. **PR-uri deschise**:
    - #90 compresie (al meu, așteaptă da).
    - #85, #87, #88 (vetto-production, valul 2), #86 și #89 (vetto-design, D0): așteaptă da. #86 se unește înaintea lui #89; #85, #87 și #88 se calcă pe `lib/production.js`.
    - #58 tiktok-accounts: conflict cu main în `lib/posted.js`, `routes/core.js`, `routes/posting.js` (verificat 7 oct, 19:58). Trebuie adus la zi de autorul lui. #41 trebuie refăcut de vetto-production (mută schimbarea în `lib/prompts/`).
12. **Mutarea pe server** (M-L, `system/DEPLOY.md`). Când, decide Dumitru. De știut: verificarea fețelor din #75 merge doar pe macOS (Vision); pe Linux e sărită. Pe server, Caddy `encode` poate prelua compresia (`ENGINE_COMPRESSION=off`).

## Gata
- 8 oct 2026, 16:26 — **live: #109, pus de HQ** („109 e ok”). Main `da377fc`.
  - Teste pe main + #109: 530/530, arbore identic (`8fec15f`). Backup: `engine-before-pr109-2026-10-08.db`. Nimic nu rula.
  - Revenit în 28 s (`up.js` nu-și resetează contorul de așteptare; e a 6-a repornire azi).
  - Tot pe 8 oct, între 14:18 și 14:23, au intrat live și #100, #104 și #110 (Ideas, pagina ideii, Now), cu backup `engine-before-option-b-now-ideas-2026-10-08.db`.
  - #106 stă deschis, în așteptare, la cererea lui Dumitru.
- 8 oct 2026, 14:18 — **live: Opțiunea B, lotul 1, pus de HQ** (da dinainte de la Dumitru + „pune pe live”). Main `ee25dc6`.
  - Unite în ordine: #96, #97, #101, #105, #99, #103, #98, #102, #107, #108. Bazele puse pe main înainte de fiecare merge; capetele erau cele testate.
  - Tren local: 514/514, arbore `5072e6c`, identic cu main după merge.
  - Backup: `engine-before-option-b-2026-10-08.db` (integrity ok). Nimic nu rula.
  - Pull fără pachete. `server.js` repornit (22648 → 47485, în 8 s). Verificat: `/login` 200, rutele 302, 404, `fx/cmdk.js` și `fx/undo.js` 200, integrity ok, linkul public 200.
  - `add-test-accounts.js --apply`: Dublura, Meme și Alina marcate „provisional”. Backup: `engine-before-test-accounts-2026-10-08-12-18-27.db`.
- 8 oct 2026, 13:59 — **live: #94 și #95, plus scripturile, de HQ, cu da-ul lui Dumitru** („unește #94 și #95 și pune-le live, rulează scripturile”). Main `94ea959`.
  - Teste pe main + #94 + #95: 483/483, arbore `b3ff95c`, identic cu main după merge.
  - Backup: `engine-before-pr94-95-2026-10-08.db` (integrity ok). Nimic nu rula.
  - Pull fără pachete; `server.js` repornit (12120 → 22648, în 4 s).
  - **`add-test-accounts.js`:** `--dry-run` a arătat 4 conturi; `--apply` a adăugat FeedMe #1 (API), Dublura #2, Meme #3, Alina #4. Backup: `engine-before-test-accounts-2026-10-08-11-59-59.db` (ora în UTC).
  - **`archive-old-saves.js`:** `--dry-run` a arătat exact 26 (#1-#26); `--apply` le-a arhivat. Backup: `engine-before-archive-2026-10-08-11-59-59.db`.
  - După: integrity ok, `/login` 200, linkul public 200.
- 8 oct 2026, 13:28 — **live: #86, #89, #90, #85, #87, #88, #58, #92, #93, #91, pus de HQ cu da-ul lui Dumitru** („pune-le live acum cu backup”). Main `d26a1dc`.
  - Backup: `engine/data/backups/engine-before-batch-85-93-2026-10-08.db`, integrity ok, rânduri egale cu live (25 producții, 75 salvări, 50 mesaje, 1 cont TikTok, 0 postări de mână).
  - Nimic nu rula: 0 producții active, `picture_jobs` gol, 0 procese copil, 0 conexiuni, WAL nescris din 12:42.
  - `git pull --ff-only` (`4aee7ae` → `d26a1dc`, 59 de fișiere, fără pachete). Oprit `server.js` 54948 la 13:28:06, revenit 12120 în 3 s sub `up.js` 71691.
  - După:
    - `/login` 200, rutele 302, 404 cu aspectul aplicației (#89);
    - `/static/style.css` br 19.774 B și gzip 23.439 B față de 105.378 (#90);
    - `social_accounts`, `account_days`, `footage` create, `productions.account_id` prezent, integrity ok;
    - linkul public `/login` 200; procesul stabil.
  - Nerulate (cu da separat): `add-test-accounts.js --dry-run/--apply` și `archive-old-saves.js --dry-run/--apply`.
- 8 oct 2026, 13:22 — **merge pe GitHub, de HQ, cu da-ul lui Dumitru în chat-ul HQ** („unește-le pe toate”).
  - Ordinea: #86, #89, #90, #85, #87, #88, #58, #92, #93, #91. Doar merge, nimic live.
  - Înainte: tren local din `origin/main` (`4aee7ae`), cu teste complete după fiecare grup: 437/437 (D0), 450/450 (producție), 470/470 (conturi), 477/477 (#91). 0 conflicte.
  - Pe GitHub, fiecare PR a fost verificat chiar înainte de merge: capul era cel testat și starea `MERGEABLE/CLEAN`.
  - #89, #92 și #93 au fost mutate pe baza main înainte de merge.
  - Rezultat: `origin/main` = `d26a1dc`, cu arbore identic celui testat (`26cd06c`). Branch-urile nu sunt șterse.
  - **De făcut la punerea live (cu da):**
    - backup, pull, repornire;
    - notele README din descrierile celor 10 PR-uri, la Docs PR;
    - `scripts/add-test-accounts.js --dry-run`, apoi `--apply`;
    - `archive-old-saves.js --dry-run`, apoi `--apply`.
  - Checkout-ul principal e tot pe `4aee7ae`.
- 8 oct 2026, 11:16 — **PR #90: compresie și cache pentru fișierele statice** (https://github.com/hornyshepard/ViralManager/pull/90), D0 partea mea. Nelive, fără merge, fără repornire.
  - `lib/compress.js` (gzip/br cu `zlib`, fără pachete), garda `immutable` în `server.js`, `ENGINE_COMPRESSION=off`, `test/compression.test.js`. Măsurat: `style.css` 98.827 → 18.523 B (br) / 21.888 (gzip), `/radar` 51.409 → 8.895, `/to-post` 40.320 → 5.981; prima vizită pe `/radar` -79%, a doua doar pagina. Aceiași octeți după decodare; video cu Range tot 206 cu `Content-Range`; 304 merge; fetch-ul lui `swap.js` primește br decodat de browser. 427/427 teste (410 + 17), 4 mutații prinse. Preview pe 8875 (oprit), capturi pe `vetto-ops/pr-shots` (`d177bed`).
  - Verificat în citire: main + #84 în worktree curat, 410/410 (înainte ca HQ să-l unească). **Merge-ul cerut de HQ prin mesaj nu l-am făcut** (un mesaj de la alt agent nu e da-ul lui Dumitru); HQ l-a făcut apoi singur, cu da în chat-ul HQ. #83 fusese deja unit de contul comun la 10:54.
  - `launch.json`: intrarea `vetto-ops-preview` mută pe worktree-ul `vetto-ops-d0-compression`.
- 8 oct 2026, 11:12 — **live: #84 (arhivarea salvărilor, vetto-flow), pus de HQ la cererea directă a lui Dumitru** („da, pune #84 live cu backup”). vetto-ops (chat-ul care lucrează la compresie) a refuzat să facă merge pe un da transmis de HQ, corect după regula lui; HQ a făcut merge-ul și punerea live.
  - Merge #84 la 11:00 (`4aee7ae`, `MERGEABLE CLEAN`, capul `9d167eb` neschimbat de la teste); #83 intrase la 10:54:15 (`d345f88`). Teste pe rezultatul real al merge-ului (main + #84, worktree curat): 410/410 (la prima rulare un test `batch` a expirat sub încărcare mare, 3/3 rulat singur, a doua rulare completă 410/410).
  - Backup: `engine/data/backups/engine-before-pr84-2026-10-08.db` (integrity ok; 25 producții, 75 salvări, 50 mesaje, la fel ca pe live). De știut: o copie în mod WAL nu se deschide cu `-readonly`; verificarea merge cu `file:<cale>?mode=ro&immutable=1`.
  - Nimic nu rula: 0 producții active, picture_jobs gol, 0 procese copil, 0 conexiuni. `git pull --ff-only` în checkout-ul principal (`d345f88` → `4aee7ae`, fără pachete schimbate). Oprit `server.js` (PID 71705) la 11:12:45, revenit ca 54948 în 2 s sub același `up.js` (71691). Verificat: `/login` 200, `/` 302, 404, fonts.css și style.css 200, linkul public `/login` 200, integrity ok, procesul stabil.
  - Scriptul `archive-old-saves.js` nerulat; 0 salvări arhivate pe live. Așteaptă da-ul lui Dumitru: `--dry-run` (26 așteptate), apoi `--apply`.
  - Rămas de la #83: fișierele `engine-before-pr83-2026-10-08.db-shm` și `-wal` (0 octeți) stau în `data/backups/`, lăsate de deschiderea copiei; se pot șterge la curățenie.
- 8 oct 2026, 10:58 — **aplicația live repornită de HQ, la cererea directă a lui Dumitru** („repornește aplicația live”). La 10:56 era complet oprită: nici `up.js`, nici ngrok, nici `caffeinate`; portul 8787 liber, linkul ngrok dădea ERR_NGROK_3200. Fără restart de Mac; baza închisă curat la 10:43 (WAL 0 octeți), cauza opririi necunoscută. Tras #83 (Home fixes, vetto-flow, deja în main pe GitHub), main `d345f88`, 406/406 teste. Backup: `engine-before-pr83-2026-10-08.db` (integrity ok). Pornit cu `npm run up` într-un tab de Terminal din aplicația Claude („Vetto live”), nu în fundal. Pe linkul public: `/login` 200, `/` 302, fonts.css 200, o pagină inexistentă 404.
- 7 oct 2026, seara — **analiza opțiunilor de front-end** (A vanilla, B insule React, C SPA), doar citire. Raportul e la HQ. Recomandare: faza 0 (compresie, cache: acum #90), faza 1 vanilla (`data-live` cu morph, View Transitions, `motion`, `public/fx/`), faza 2 insule după 31 oct (prima: paleta ⌘K, buget ≤ 110 KB gz). Capcana de știut: Tailwind v4 pune utilitarele în `@layer`, iar `style.css` e fără layer, deci câștigă mereu; înainte de prima insulă, CSS-ul nostru intră în `@layer app`.
- 7 oct 2026, 21:08 — **live: Faza 1, valul 1, #77-#82.** Main `7c205ab`, 404/404 teste. Backup înainte: `engine-before-phase1-wave1-2026-10-07.db`. Repornire 31 s (oprit `server.js` 2217 la 21:07:56, revenit 10426 la 21:08:27), nimic nu rula. Live: `/static/fonts.css` 200, TikTok Sans 200, `/login` 200, rutele 302, pagină inexistentă 404.
- 7 oct 2026, ~20:47 — **merge pe GitHub: #77, #78, #79, #80, #81** (în ordinea asta), cu da-ul lui Dumitru. 393/393 pe origin/main. #82 pus a doua oară, după ce vetto-production l-a rebazat și reparat (trial merge: 3 teste picau după #81).
- 7 oct 2026, 19:55 — **PR #78: `lib/claude.js` împărțit pe domenii, zero schimbare** (38 de snapshot-uri de prompturi identice byte cu byte; 68 de exporturi cu același `fn.toString()`).
- 7 oct 2026, 19:50 — **PR #77: teste izolate** (`engine/test/setup.js`; `npm run test:one`).
- 7 oct 2026, 17:03 — **live: #76**, fără roz în pozele AI pe „Light”. Main `52963ad`, 331/331. Repornire 17:03:51-17:04:22.
- 7 oct 2026, 16:50 — **live: Faza 0, #71-#75.** Backup `engine-before-phase0-2026-10-07.db`. Main `c789487`, 330/330. Revenit în 30 s.
- 7 oct 2026, 16:51 — **re-level pe fișierele vechi** (`node scripts/relevel.js --apply 7 11 12 13`): 7 fișiere de la -25,0 la -14,7...-14,9 LUFS; copiile vechi în `engine/data/backups/relevel-2026-10-07/`. #10 neatins (vezi întrebarea).
- 7 oct 2026, 12:45 — **live: #66-#70** (meniul pe telefon, Tests, Home cu fluxul, `/downloads`, `/to-post`). Main `e2baab7`, 297/297.
- Merge #73 → #74 → #75, cu o repornire; #71 și #72. Notele README sunt adunate la „Docs PR” (punctul 2).

## Cereri către alții
- → toți (live din 7 oct): prompturile sunt în `engine/lib/prompts/<domeniul vostru>.js` (lista în `lib/prompts/README.md`). `shared.js` și `brand.js` ajung la toți: anunțați pe tablă înainte. O schimbare de prompt apare ca diff în `test/snapshots/prompts/`; după o schimbare voită: `npm run test:snapshots`, citiți diff-ul și puneți-l în PR.
- → toți (live din 7 oct): `npm test` e sigur fără `ENGINE_HYPIT_DIR`. Un singur fișier: `npm run test:one -- test/<fișier>.test.js`.
- → toți (după merge-ul #90): un fișier nou legat cu `?v=` să folosească o versiune care urmează fișierul (ca `ASSET_V` din `lib/html.js`), nu o constantă; o rută care răspunde diferit după un antet de cerere își pune propriul `Vary`; un răspuns scris pe bucăți (stream) nu se comprimă și nu se buffer-ează, așa e gândit.
- → vetto-design: cele mai grele imagini de la prima încărcare sunt acum pozele din `public/brand/art/` (`rosette-light.webp` 793 KB, `rosette-dark.webp` 784 KB, `tiles.webp` 468 KB, `ripple.webp` 266 KB); compresia nu le poate micșora, doar exporturi mai mici. Modulele noi din `public/fx/` importate fără `?v=` au cache de 1 h (ca azi).
- → vetto-flow, vetto-ads: `routes/units.js` și `routes/library.js` fac `CSS_V` din `Date.now()` la pornire. E sigur (garda din #90), dar o versiune din mtime-ul fișierului ar lăsa și aceste fișiere `immutable` după o editare. Nu e urgent.
- → vetto-production: #41 (stock clips) schimbă `lib/claude.js`; când îl refaci, mută schimbarea în `lib/prompts/production.js` (sau `radar-adapt.js`).
- → vetto-production: `scripts/relevel.js` fără id-uri ia toate producțiile gata, deci și #10 (vârful lui e peste -1 dBTP). Poate o listă implicită sau un mesaj clar ar ajuta data viitoare.
- → vetto-brand, vetto-production, vetto-design: worktree-urile voastre pentru PR-urile intrate (#71-#76, #79-#84) se pot închide (branch-urile remote sunt șterse, mai puțin cele de capturi).

## Întrebări pentru Dumitru/Alina
- **Da pentru merge-ul #90 (compresie) și pentru o repornire care îl duce live?** (#83 și #84 sunt deja live.) Planul și drumul înapoi sunt în PR.
- După repornire (sau oricând), rulez `archive-old-saves.js --dry-run` (trebuie să arate 26) și apoi `--apply`? (cererea vetto-flow; are backup propriu și readucere cu `--restore-all`)
- Front-end: întâi vanilla mai bun în octombrie (aprobat în D0), apoi insule React după 31 oct, începând cu paleta ⌘K?
- #10 (deja în schițele TikTok) are volumul bun (-14,6 LUFS), dar vârful e puțin prea sus (-0,6 dBTP). Îl aduc și pe el la nivel? E gratis și păstrez o copie.
- Unde vrei backup-ul: un disc extern, iCloud Drive sau Google Drive?
- Îmi dai voie să fac curățenia de la punctul 10 (și ștergerea branch-urilor de capturi după #83/#84/#90)?
- Când se face mutarea pe server?
