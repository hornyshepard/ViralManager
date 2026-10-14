---
name: shared-scratchpad
description: Parallel vetto-* agents share one scratchpad folder; keep every preview file in a scratchpad/vetto-flow/ subfolder
metadata:
  type: reference
---

On 8 Oct 2026 the scratchpad given to vetto-flow was the same folder as vetto-design's and vetto-production's: their `start.sh`, `preview.env` and `data/engine.db` overwrote mine while my preview ran (two servers on one SQLite copy).

**How to apply:**
- First thing: `mkdir <scratchpad>/vetto-flow/{data,hypit,shots}` and put the DB copy, `preview.env`, `pw.raw`, `start.sh`, PR bodies and shots there. Never write at the scratchpad's top level, never delete others' files.
- macOS has no `timeout`: use `perl -e 'alarm 280; exec @ARGV' <cmd>`.
- A single test file needs the setup: `node --test --import ./test/setup.js test/x.test.js`.
- Playwright MCP's run_code cannot import fs: log in by adding the preview session cookie (from a curl jar) with `page.context().addCookies`.

Related: [[isolated-worktree-limits]], [[preview-login-on-db-copy]]
