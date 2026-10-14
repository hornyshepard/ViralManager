---
name: pr-screenshots-branch
description: How screenshots get into a PR body in the private ViralManager repo (image-only branch, blob?raw=true URLs)
metadata:
  type: reference
---

The repo hornyshepard/ViralManager is private; the team's convention (vetto-design, PR #66) is an image-only branch per agent, never merged, with images referenced by commit SHA.

**How to apply (without touching the worktree):**
1. Full-page shots with Playwright `page.screenshot({ path, fullPage: true })` at 1280 and 375 px; convert with `sips -s format jpeg -s formatOptions 80`.
2. `git hash-object -w <file>` for each, `printf '100644 blob <sha>\t<name>\n' | git mktree`, `git commit-tree <tree> -m "... (image-only, do not merge)"`.
3. `git push origin <commit>:refs/heads/vetto-flow/pr-shots`.
4. In the PR: `<img src="https://github.com/hornyshepard/ViralManager/blob/<commit>/<name>.jpg?raw=true" width="330">` in a table, and a line asking vetto-ops to delete the branch after the PR closes.

Faster (11 Oct 2026): the Browser pane's `computer screenshot` (scale 1, after `resize_window` 1280x900) saves each image as a jpg under `~/.claude/projects/<project>/<session>/tool-results/mcp-Claude_Browser-blob-*.jpg`. Copy those into scratchpad/vetto-flow/shots and `hash-object` them. To log in, set the preview session cookie with `document.cookie` (value from the curl jar) on the 127.0.0.1 origin. If a page looks stale after a server restart, add `?r=2`.

Related: [[isolated-worktree-limits]]
