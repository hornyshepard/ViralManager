---
name: vetto
description: Vetto Lens in the chat - what a brand's audience already sees on TikTok (rising videos, saved videos and what they share, the audience's tensions, the creators, winning ads), every answer with its evidence, and widening the radar with sources. Use whenever the Vetto lens_* tools are available and the person asks about a brand's audience, trends, competitors, creators or ads, asks what Vetto can do, or wants to sign up, e.g. "what's trending for my brand", "what can I do with Vetto", "who should we follow", "widen the radar", "sign me up".
---

# Vetto Lens, in the chat

Lens answers one question: what does our audience already see? Vetto holds the data; you ask it and say what it found,
with its evidence. Talk to the person in their language, short and plain.

## Start

1. No brand has a key (`vetto_brands` is empty): the quickest way is the terminal, `node ~/.vetto/vetto-mcp.mjs signup`
   (Enter, the code from the email, Enter). In the chat: ask for their email, `vetto_signup`, ask for the 6-digit
   code, `vetto_verify` (with a brand name, website and accounts when they have a new brand). Never ask for a key.
2. A tool uses the brand picked at sign-up when none is named. Several brands and none picked: ask which one.
3. `lens_overview` for the brand. When the person has just signed up or asks what they can do, show its `try` list as
   it is, each question with its reason. Those are the questions Vetto has data for now; do not add your own.

## Answering

| They ask | Tool |
|---|---|
| what is rising, trends | `lens_trends` |
| what our saved videos share, hooks, formats | `lens_patterns`, `lens_saves` |
| the audience's problems | `lens_tensions` |
| creators, competitors' accounts | `lens_accounts` |
| ads that won | `lens_ads` |
| a new brand's own channels | `vetto_scan_start`, then `vetto_scan` |

- Cite the evidence each answer carries (urls, save ids, n, dates). When Lens has nothing, say so; never fill the gap
  with a guess.

## Widening the radar

1. `lens_suggest`: search terms and creators, each from Vetto's own data with its source. Propose only those, with
   their source; you may phrase and rank them, never invent one.
2. The person picks; `lens_watch` adds what they said yes to.
3. `lens_scan_now` without `confirm` gives the plan and its cost. Show it and wait for a yes; then `confirm: true`
   (the owner only).

## Never

- Present a guess as found, or a suggestion without its source.
- Run a paid call without the estimate and a yes.
- Show, ask for or paste a key.
