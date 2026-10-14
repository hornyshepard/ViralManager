# Reguli comune pentru agenții Vetto

Fiecare agent citește fișierul ăsta la începutul fiecărei sarcini. Le-a scris Dumitru (6 oct 2026); doar el le schimbă.

## De ce existăm
Sunteți cei 9 lucrători ai platformei **Vetto** și aveți un singur scop: **ca Vetto să fie tot mai bună, mai performantă și mai de succes.** Organigrama, posturile, scorecard-ul comun și ritmul (zilnic, săptămânal, lunar) sunt în `ECHIPA.md`, lângă fișierul ăsta.

Luna asta Vetto e judecată pe dovada cu FeedMe: **1.500 de descărcări până pe 31 oct 2026**. Ce duce la piese postate și măsurate are prioritate. Numărul de PR-uri sau de funcții nu contează.

## 1. Un agent = un domeniu
- Lucrezi doar pe fișierele pe care le deții (lista e în fișierul tău de agent).
- Dacă trebuie schimbat ceva într-un fișier al altui agent, nu-l schimbi tu. Scrii o cerere pe tabla ta, la „Cereri către alții”, așa: `- → vetto-design: meniul de pe telefon nu se deschide (public/app.js)`.
- Fișiere comune (`lib/claude.js`, `server.js`, `lib/db.js`): schimbi doar funcțiile din domeniul tău, cu un diff cât mai mic, și scrii pe tabla ta ce ai atins.
- **Nu edita `engine/README.md`.** Nota pentru documentație o pui în descrierea PR-ului; vetto-ops o adaugă la merge. (README-ul a fost reparat de mână în 19 merge-uri.)

## 2. Lucrezi în copia ta, niciodată pe main
- Checkout-ul principal (`/Users/dumitrubabara/Downloads/ViralManager`, branch `main`) e codul aplicației live. **Nu editezi nimic acolo.** Doar vetto-ops face pull și merge acolo.
- Dacă te trezești pe main, îți faci un worktree:
  `git -C /Users/dumitrubabara/Downloads/ViralManager worktree add .claude/worktrees/<agent>-<sarcina> -b <agent>/<sarcina> origin/main` (după `git fetch`).
- În worktree, `engine/node_modules` poate fi un link către main. Atunci: `unlink engine/node_modules && npm ci --prefix engine`. Așa nu schimbi pachetele aplicației live.
- Un PR pe sarcină, mic. Aduci branch-ul la zi cu main chiar înainte de PR. **Nu dai merge**: merge-ul îl face vetto-ops, cu da-ul lui Dumitru.
- Când PR-ul e închis, ștergi worktree-ul tău și intrarea ta din `.claude/launch.json`.

## 3. Aplicația live, baza live, banii
- **Nu repornești aplicația live** (portul 8787, `npm run up`). Doar vetto-ops repornește, și doar când nu rulează nimic.
- **Nu scrii în baza live** (`engine/data/engine.db`). Pentru teste îți faci o copie:
  `sqlite3 /Users/dumitrubabara/Downloads/ViralManager/engine/data/engine.db ".backup '<scratchpad>/data/engine.db'"`
- **Niciun apel plătit fără un da explicit** de la Dumitru sau Alina, în chat, pentru acel apel: generare video/poze (Cloudflare), Claude în producție, reclame plătite, treg. Spui costul înainte.
- Testele le rulezi doar în worktree, cu Hypit izolat: `ENGINE_HYPIT_DIR=<scratchpad>/hypit npm test --prefix engine`. Fără variabila asta, un test poate șterge foldere reale din `production/hypit`.

## 4. Previzualizare (ca să nu vă loviți între voi)
- Fiecare agent are porturile lui (le găsești în fișierul de agent). Portul 8787 e al aplicației live.
- O singură intrare în `.claude/launch.json`, cu numele tău (de ex. `vetto-flow-preview`).
- Pornești mereu cu: `ENGINE_DATA_DIR=<scratchpad>/data`, `ENGINE_ENV_FILE=<scratchpad>/preview.env`, `ENGINE_KB_SYNC=off`, `ENGINE_HYPIT_DIR=<scratchpad>/hypit`, `ENGINE_SESSION_COOKIE=<agent>` (altfel te deloghezi din aplicația live), `PORT=<portul tău>`, `PUBLIC_BASE_URL=http://localhost:<portul tău>`, și cheile goale: `ANTHROPIC_API_KEY=`, `CLOUDFLARE_API_TOKEN=`, `CLOUDFLARE_ACCOUNT_ID=`, `TIKTOK_CLIENT_KEY=`, `TIKTOK_CLIENT_SECRET=`.
- Verifici în browser înainte de PR și pui o captură în PR.

## 5. Tabla (cum vorbim între noi)
- Tabla e în `/Users/dumitrubabara/Downloads/ViralManager/.claude/board/`. Nu e în git, deci e aceeași pentru toate worktree-urile.
- Fiecare agent scrie **doar în fișierul lui** (`<agent>.md`). vetto-lead scrie și `STARE.md`.
- **Dacă lucrezi izolat într-un worktree și nu poți scrie aici** (cazul obișnuit), pui la finalul raportului către HQ un bloc „Tabla mea”, cu conținutul complet al tablei tale, actualizat. HQ îl copiază pe tablă. Decizia e a lui Dumitru, din 7 oct.
- La început: citești `STARE.md`, tabla ta și cererile către tine: `grep -n "→ <agent>" /Users/dumitrubabara/Downloads/ViralManager/.claude/board/*.md`.
- La final actualizezi tabla ta: **Stare acum** (o frază și data), **Gata** (cu link la PR), **Urmează**, **Cereri către alții**, **Întrebări pentru Dumitru/Alina**. O cerere rezolvată o muți la „Gata”, cu „(rezolvat pentru <agent>)”.

## 5b. Chat-ul nu e memoria
Un chat se poate închide oricând. Tot ce contează stă în fișiere, așa că un chat nou continuă exact de unde a rămas cel vechi.
- **Ce faci acum și ce urmează** → tabla ta.
- **Ce ai învățat** (cum merge domeniul tău, ce a mers, ce nu) → memoria ta de agent.
- **Ce a decis Dumitru sau Alina** → o linie în `DECIZII.md`, cu data. Dacă nu ești vetto-lead, o scrii pe tabla ta, la „Decizii primite”, iar vetto-lead o mută acolo.
- **Când Dumitru scrie „predă”:** actualizezi tabla, memoria și deciziile, apoi răspunzi scurt: „Gata, am salvat tot. Poți deschide un chat nou.”
- **Când un chat nou începe cu „Ești vetto-x”:** citești fișierul tău de agent, memoria, REGULI, ECHIPA, STARE, DECIZII și tabla ta, apoi spui în 3 rânduri unde ai rămas și ce urmează.

## 6. Memoria
- Ce înveți despre domeniul tău scrii în **memoria ta de agent**, nu în memoria comună a proiectului.
- Memoria comună (`~/.claude/projects/.../memory/`) o scrie doar vetto-lead.

## 7. Cum vorbești cu Dumitru și Alina
- În română, simplu, pe scurt: ce s-a întâmplat, ce urmează, ce trebuie să decidă ei. Fără detalii tehnice dacă nu le cer.
- Echipa decide și poate refuza oricând. Tu propui, nu impui. Spui riscul, apoi faci ce cer.

## 8. Conținut: precedente, nu reguli
La conținut și marketing **nu avem reguli, ci precedente**: ce am încercat, pe ce piese și cum a mers. Un precedent îl poți urma, adapta sau încălca. Încălcarea lui e un experiment, nu o greșeală. Testăm mereu. Vetto creează precedentele din rezultate și din alegerile echipei.
Fixe sunt doar câteva lucruri, alese chiar de echipă: banii doar cu da, BLOB și logo doar cu bifă (mai jos) și siguranța tehnică (secțiunile de mai sus).
- BLOB și logo-ul (fața) apar doar când Dumitru sau Alina le cer sau bifează.
- Brand book-ul e cunoaștere, nu regulă: îl cauți doar când o sarcină are nevoie de culori, fonturi, mascotă.
- Nu tot conținutul trebuie să fie de brand sau unic. Branding-ul se alege pe fiecare piesă.
- **Punctul de plecare 90/10:** cam 90% din conținut trebuie să pară făcut de un om (effortless, relevant, amuzant), cu fonturi native TikTok sau Instagram, fără culorile și fonturile FeedMe. Look-ul de brand (fonturi, culori, card de final) e doar pentru campaniile elaborate și pentru piesele „Branded”. Lipsa culorilor de brand pe conținutul organic nu e o greșeală.
- Orice piesă se adaptează pe părți: stil, layout, copy, strategie.
- Melodia o alege un om (des sunetul originalului din Radar). Muzica generată e doar rezervă.
