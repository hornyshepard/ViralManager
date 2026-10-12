# S13. Our own skill and code: `character-swap` and "Put our character in"

**What.** The skill written on 8 to 11 Oct 2026 (`.agents/skills/character-swap`: `SKILL.md`, a worked example, eight scripts) and the platform feature that applies its lessons (`engine/lib/character-swap.js`, `engine/lib/real-background.js`, PRs #117 to #122). Tested on a dark fridge clip, a TikTok dance, a game clip and a clip with cuts.

**What it holds.** The promise, the routes and their status, the frame flow (moment, scene, pose, light, composite, patch, hands), the whole-video flow (anchor or replace, first frame, outfit, face, 720p, sound back), and the reasons each lesson exists.

**Taken.** The `swap/` notes, playbook P13 and template T17.
**Caveat.** Everything here comes from a handful of tests; strength is "worked on these cases". The benchmark note proposes how to widen it.
