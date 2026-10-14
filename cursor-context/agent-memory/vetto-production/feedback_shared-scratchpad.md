---
name: shared-scratchpad
description: Parallel agents share one scratchpad; keep every file (DB copy, start.sh, preview.env, hypit, shots) in scratchpad/vetto-production/ and never rm -rf at the scratchpad root
metadata:
  type: feedback
---

Work only in `<scratchpad>/vetto-production/` for the DB copy, start.sh, preview.env, the Hypit folder and screenshots (HQ, 8 Oct 2026).

**Why:** agents running in parallel share one scratchpad. On 8 Oct my setup script ran `rm -rf <scratchpad>/data` and replaced another agent's DB copy before HQ's message arrived. Earlier the same day vetto-design overwrote vetto-flow's start.sh.

**How to apply:** scripts resolve paths from their own folder (`S=$(dirname "$0")`), and nothing deletes or writes outside `vetto-production/`. If something was overwritten, tell HQ right away (SendMessage to main). Related: [[free-local-verification]].
