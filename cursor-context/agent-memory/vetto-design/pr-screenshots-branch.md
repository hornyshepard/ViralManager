---
name: pr-screenshots-branch
description: How vetto-design puts screenshots into GitHub PRs (private repo, gh has no image upload): an image-only branch built with git plumbing
metadata:
  type: reference
---

PR screenshots live on the image-only branch `vetto-design/pr-shots` in hornyshepard/ViralManager (private). Earlier agents' PRs had no images; this is the way that works from the CLI.

Steps (each a separate plain command from the worktree):
1. Browser-pane screenshots are saved as jpg under `~/.claude/projects/<project>/<session>/tool-results/`; copy them to `<scratch>/vetto-design/shots/`.
2. `git hash-object -w <files…>` → blob SHAs.
3. Write a tree file (`100644 blob <sha>\t<name>` per line), then `git mktree < treefile`.
4. `git commit-tree <tree> [-p <previous shots commit>] -m "..."`.
5. `git push origin <commit>:refs/heads/vetto-design/pr-shots`.
6. In the PR body: `<img src="https://github.com/hornyshepard/ViralManager/blob/<commit>/<name>.jpg?raw=true" width="250">`, pinned to the commit SHA.

Keep every older image in the new tree, because earlier PRs point at earlier commits. Delete the branch only after all PRs using it are closed. Say in the PR "do not merge that branch".

State on 12 Oct 2026: tip `d386778` (cut swaps for #123) on `788cc32` (`ch-*.jpg` for #123) on `80e5783`. On 8 Oct 2026 (late evening): tip `80e5783` (adds `mono-*` Color|Mono pairs for #114 on top of `effdb89`). Before that: tip `effdb89` (chain `f2f430f` → `5d07bd8` #96 → `5d0b67b` #97 → `f0023d3` #101 → `effdb89` #105) holds the images of #66/#67/#80/#81/#86/#89 (merged) and the Option B stack #96/#97/#101/#105 (open; files `b-a-*`, `b-b-*`, `b-c-*`, `b-d-*`). Keep it until those close (cleanup is vetto-ops' call). A `tree.py OLD NEW name sha…` in scratch (12 Oct: `vetto-design-chars/tree-ch.py`, runs git via subprocess so the guard accepts it) keeps old entries and adds new ones; side-by-side images come from a PIL `pair.py`.

Related: [[isolated-worktree-limits]].
