---
name: vetto-agents-setup
description: "9 domain agents (vetto-*) in ~/.claude/agents, created 6 Oct 2026, so parallel chats stop clashing; shared board and rules in .claude/board/"
metadata:
  node_type: memory
  type: project
  originSessionId: d4253511-29d2-4b5b-825d-b5ecdec66c88
  modified: 2026-10-07T19:28:30.149Z
---

On 6 Oct 2026 Dumitru asked for separate AI agents, one per domain, so the chats stop stepping on each other. His goal: a very good platform that is easy to understand and makes beautiful outputs. A 5-way read-only audit came first; its summary is in `.claude/board/ANALIZA-2026-10-06.md`.

**The agents** live in `~/.claude/agents/` (user level, because `.claude/` is gitignored and worktrees would not see project files). Each uses `memory: user`, so its notes go to `~/.claude/agent-memory/<name>/`. The coding agents also use `isolation: worktree`.
- vetto-lead: state and priorities, no code
- vetto-flow: Radar → plan, Home/Next
- vetto-production: outputs and quality, Hypit
- vetto-publish: posting, metrics, downloads
- vetto-ads: campaigns, Spyglass library
- vetto-brand: brand brain, copy
- vetto-design: UI, phone, glossary
- vetto-ops: the only one that merges, restarts live or touches the live DB
- vetto-pitch: deck and reports

**The board** is `/Users/dumitrubabara/Downloads/ViralManager/.claude/board/`, outside git:
- `REGULI.md` holds the shared rules: main is read-only, no paid call without a yes, ports 88x0-88x9 per agent, previews set `ENGINE_SESSION_COOKIE` and `ENGINE_HYPIT_DIR`, nobody edits `engine/README.md` except ops.
- `STARE.md` belongs to the lead.
- There is one backlog file per agent. Agents ask each other with `- → vetto-x: ...`.

**The agents as employees (6 Oct, Dumitru's request).** Dumitru wants them treated as Vetto's workers, all sharing one goal: Vetto better, more performant, more successful.
- `.claude/board/ECHIPA.md` holds the org chart, the shared scorecard (downloads, posts per day, % accepted at first view, time from save to post, cost, reliability), the decision-rights matrix and the daily, weekly and monthly rhythm.
- **Levels:** L1 lead (Chief of Staff); L2 publish, production and ops (ops has a technical veto on merges); L3 ads, brand, flow and design; L4 pitch.
- ads moves up to L2 when there is a paid budget; brand moves up to L2 when Vetto serves several brands.
- Each agent file has a job description: end goal, responsibilities, competencies, KPIs, rhythm, decision rights.
- The agents only work when started; no schedules exist yet.

**Learned 6-7 Oct.** Agents with `isolation: worktree` cannot write outside their worktree: not to `.claude/board/`, not to the shared `.claude/launch.json`. On 7 Oct Dumitru said yes to HQ keeping the boards current. Agents end their report with a "Tabla mea" block, and HQ copies it in.

The first run (publish, design, flow) produced PRs #66-#70. Dumitru approved all 5 for live on 7 Oct, and vetto-ops merged them.

**State as of 7 Oct 2026, ~22:00.** The live record is `.claude/board/STARE.md` and `.claude/board/DECIZII.md`. The plans are `PLAN-PRODUCTIE.md` (phases 0-4) and `PLAN-DESIGN.md` (D0-D4: improved vanilla in October, React only for the editor in November, a 5-place menu).
- **Live:** Production Phase 0 (#71-#76) and Phase 1 wave 1 (#77-#82).
- **Running:** design D0 and the wave 2 engine.

**Why:** sessions shared the main checkout (which is the live app), the live DB, restarts, `node_modules` symlinks, launch.json, ports, the login cookie and memory. `lib/claude.js` alone was hand-fixed in 20 merges.

**How to apply:** route new work to the matching agent. Keep the shared project memory for cross-domain state only, written by the lead. Related: [[content-unit-flow-priority]], [[fleet-review-2026-10-05]], [[humans-decide-veto]].
