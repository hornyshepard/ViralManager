---
name: moneyprinterturbo-stock-footage
description: "MoneyPrinterTurbo (MIT) reviewed 5 Oct 2026; proposal is to take only its stock-footage search (Pexels/Pixabay per beat) as a free route, not the whole app; waiting on the user"
metadata:
  node_type: memory
  type: project
  originSessionId: ca41812e-83a0-4c0c-b355-8b04774d674b
  modified: 2026-10-05T00:12:35.630Z
---

On 5 Oct 2026 the user asked how to fit [harry0703/MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) (MIT, v1.3.8, Python FastAPI + MoviePy) into the content unit flow ([[content-unit-flow-priority]]).

Proposal given:
- Take only the stock search: Pexels, Pixabay and Coverr, with terms matched to the order of the script (`match_materials_to_script`, `generate_terms` in its `app/services/llm.py`).
- Add "stock" as a route in deep adapt, next to generate, film, photo and original. Show 3 clips per beat and let a person pick. Feed the picked clips into the existing free upload path, so Hypit still renders.
- With stock, the style variants cost nothing, which makes a hook × offer test matrix possible.

Do not run MPT as a second renderer. Do not copy its bundled fonts (YaHei, STHeiti are proprietary). Do not use its Edge TTS commercially. Stock people never appear as customers (Pexels license and `create-claims`). Stock footage is generic, so the words must pass the swap test.

**Free test, 5 Oct 2026 ~02:25.** Pexels has paused new API keys, so the test used Pixabay. `PIXABAY_API_KEY` is in `engine/.env` of the main checkout. The test re-rendered productions #2 (3am Order Diary), #6 (finals week) and #4 (amsterdam spots) with stock clips through the engine's free `suppliedSource` path. It used a copy of the DB, and the scripts are in the session scratchpad. Each video took about 1 minute and cost $0.
- What worked: food close-ups, a fridge, a phone swipe, Amsterdam canals and the cheese shop.
- What failed:
  - Pixabay ignores long phrases. The search needs 1-2 word terms, and every term word must be in the clip's tags.
  - No food delivery clips were found.
  - Each moment shows a different person, so a one-character story breaks.
  - Other brands appear (Lacoste, Nike, a Japanese noodle lid), so a logo check is needed.
  - The chosen second inside a clip matters: one moment showed the lid, not the noodles.
  - Most clips are landscape. 4K crops to 9:16 sharply; 1080p comes out soft.
- Pixabay API rules: cache searches for 24 h, download the files instead of hotlinking, and show the source wherever search results appear.

**Built on 5 Oct 2026, about 03:00, as [PR #41](https://github.com/hornyshepard/ViralManager/pull/41)** (branch `stock-clips`, worktree `.claude/worktrees/stock-clips`). The user said "construiește-l acum".
- The code is `engine/lib/stock.js`, with `claude.planStock` and `claude.checkStock`. A stock production is a `productions` row with kind 'upload' and `upload_source` 'stock'. It has a `stock` JSON column with the moments, candidates, checks and picks, and a `stock_searches` cache table.
- Entry points: "Or make it from stock clips, free" on every Radar adaptation, and "Or make it from stock clips" on a generate shot list.
- 175 tests pass.
- Two real runs on a DB copy (port 8795, launch config `stock-preview`) cost $0.023 and $0.019.
  - The first prompt asked for over-specific scenes. The fix asks for one subject per moment, with the exact search first and broad fallbacks after.
  - Clips found with the team's own words are judged by those words.
- Food delivery bags are still missing from Pixabay, so the team types other words for that moment.

**Open:** the user's go to merge #41 and restart the live app. `PIXABAY_API_KEY` is already in the main `engine/.env`. Also add the key to the server's `.env` on the 6 Oct move.
