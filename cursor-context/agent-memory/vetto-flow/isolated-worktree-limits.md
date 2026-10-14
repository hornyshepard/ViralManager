---
name: isolated-worktree-limits
description: When started as an isolated worktree agent, the shared board, launch.json and other worktrees are off limits; how to preview and hand off instead
metadata:
  type: reference
---

When HQ starts vetto-flow as an isolated worktree agent (cwd `.claude/worktrees/agent-…`), the harness refuses:
- writing `/Users/dumitrubabara/Downloads/ViralManager/.claude/board/*.md` (my own board too) and the shared `.claude/launch.json`;
- creating `.claude/launch.json` inside the worktree (blocked by the auto-mode classifier on 6 Oct 2026);
- any command that cd's into, or reads with a variable path, the main checkout or another agent's worktree.

**How to apply:**
- Preview: start the server with Bash `run_in_background` (env vars from REGULI §4, `createApp().listen(8810, '127.0.0.1')`), then open it with `preview_start` `url`, or Playwright. Stop it with TaskStop at the end.
- Board: put the full new board text in the SubagentHandback report and ask HQ / vetto-lead to paste it.
- Avoid shell loops and `$VAR` paths: the guard refuses them; write plain commands with absolute paths.
- Rename the branch at start: `git branch -m vetto-flow/<task>`. If HQ names a pre-made worktree (8 Oct: `vetto-flow-d0`), it is off limits too: work in your own and say so in the report (its branch name is taken, so pick another).
- `git -C <own worktree>` in a compound command is refused; plain `cd <own worktree> && git ...` works. No shell loops with `$f`.
- Also refused (8 Oct): a `cd <scratchpad> && sqlite3 … && node -e … && cat > file <<EOF` chain, a `git … && ( … npm test … )` subshell, and `git checkout && git branch -D && gh … && for n in …`. Split into one tool per step (Write for files, one sqlite3, one git). `sleep N && tail` is refused too: run tests in the foreground with `perl -e 'alarm 295'`.
- Building on another agent's PR: branch from `origin/<their branch>`, `git merge --no-ff` my own branch in, open the PR with `--base <their branch>`; when it lands, `gh pr edit <n> --base main` and merge `origin/main` in (no force). A local `tmp-merge-check` branch merging two of my PRs proves they combine; delete it after.
- Screenshot commits go on `vetto-flow/pr-shots` with the previous shots commit as parent (`commit-tree -p`), so older PR images stay reachable.
- Also refused (8 Oct, B build): `python3 - <<EOF` heredocs that edit files ("too complex"), and `sips` in a `for` loop; use the Edit tool and one plain command per file. A `perl -pi -e` one-liner per file works.
- Playwright MCP's `run_code` with `filename` only reads files under `/Users/dumitrubabara/Downloads/ViralManager`: put runner scripts in `<own worktree>/.vf-runner/` with a `*` .gitignore, never in the scratchpad.
- Also refused (8 Oct, remix): `cd engine && … && cd .. && git …` ("directory computed at runtime") and heredoc appends (`cat >> file <<EOF`). Run git from `cd <worktree root> && git …` only; append with the Edit tool.
- A local base for a stack of unmerged PRs: push it as its own branch (`vetto-flow/b-base`) and open the first PR on it, so each diff shows only its own work.

Related: [[preview-login-on-db-copy]], [[pr-screenshots-branch]]
