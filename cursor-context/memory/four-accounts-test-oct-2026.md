---
name: four-accounts-test-oct-2026
description: "Meeting Dumitru + Alina (Zoom notes, 8 Oct 2026): one-month test on 4 TikTok accounts (FeedMe, duplicate, meme, Alina UGC), ~500 vouchers by 31 Oct; plan in .claude/board/PLAN-CONTURI.md, ticks in an artifact"
metadata:
  node_type: memory
  type: project
  originSessionId: 7f34c27c-f613-400d-b0a1-efa7548d7cc1
  modified: 2026-10-08T09:33:18.568Z
---

On 8 Oct 2026 Dumitru shared the Zoom notes from a meeting with Alina ("Dumitru Babară's Zoom Meeting.pdf" in ~/Downloads) and asked for tasks and an internal roadmap.

**What was decided:**
- Four TikTok accounts for one month:
  - FeedMe, the existing brand account;
  - a duplicate brand account under another name: Alina films, Dumitru edits and posts;
  - a meme account, generated automatically through the cloud (Vetto / Cloudflare);
  - a UGC account with Alina as the face (student life, gym, food; food dances, trending songs with subtitles, mini-trends). The reference is KFC Netherlands on TikTok.
- Alina makes the content herself for the first month, as proof before anything is delegated.
- Alina writes the plan for the four accounts. This replaces "Dumitru makes the content plan" from [[priorities-2026-10-06]].
- Each account gets its own bio link, to see where sign-ups come from.
- Target from the meeting: ~500 vouchers by 31 Oct. The 5 Oct target was 1,500 downloads ([[fleet-review-2026-10-05]]). Dumitru has not yet chosen which one is official.
- Dumitru's part: SIM cards from Gotham, and an API key with instructions for Alina.
- Other points: event filming with Edi and someone from UvA; a possible event in November.

**Built on 8 Oct:**
- `.claude/board/PLAN-CONTURI.md`: the stages (Start 8-11 Oct, Test everything 12-18, Double down 19-25, Final sprint 26-31, Proof 1-7 Nov), the tasks, the requests to the vetto-* agents and the risks.
- Entries in DECIZII.md and STARE.md (section 0).
- A private artifact with shared ticks: https://claude.ai/artifact/JddfdaXjP8g2S8BJPrA2BP. It uses the db collection `status`, with one doc per task id (t01-t26, v01-v06) holding `{done, at}`. Alina can tick only if Dumitru shares it with her as Editor.

**Open:**
- the target, 500 or 1,500;
- the account location, Moldova or the Netherlands (TikTok shows clips to the account's region first);
- bio links (personal accounts usually need 1,000 followers);
- the duplicate's pieces must differ, so TikTok does not treat them as unoriginal;
- Alina needs a separate, capped API key;
- a monthly spending cap for the meme account (~$30-50).

**Why:** this is the October plan the agents and HQ should rank work against.
**How to apply:** when asked "ce avem azi?", read the ticks from the artifact and report against the stages. Route the platform tasks (#58 multi-account, mark-as-posted per account, tracked links per account, the meme batch, Alina's raw footage into Vetto) to the matching agents, and merge only with Dumitru's yes. Related: [[content-unit-flow-priority]], [[precedents-not-rules]], [[human-crafted-native-look]].
