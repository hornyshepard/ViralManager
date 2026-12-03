#!/usr/bin/env bash
# One source for the team's skills: .agents/skills on origin/main.
#
#   tools/skills-sync.sh sync            keep a clean copy of origin/main at ~/.vetto-skills (a git worktree,
#                                        detached): fetch, then reset to origin/main. Refuses if the copy has local edits.
#   tools/skills-sync.sh link [--yes]    point ~/.claude/skills/<name> at ~/.vetto-skills/.agents/skills/<name> for every
#                                        skill on main. Only symlinks are replaced; real folders and links to skills
#                                        that are not on main (hypit, new-person-remake, rea-video...) stay as they are.
#   tools/skills-sync.sh plugin [--yes]  rebuild the plugin's skills/ (~/Projects/vetto-creative) from the clean copy,
#                                        and new-person-remake from its own repo. Refuses if the plugin repo has
#                                        uncommitted changes, so every change is a git diff you can read and undo.
#
# link and plugin only print what they would do, unless --yes. Nothing here deletes a real folder: a replaced link is
# only a link, and the plugin folders are tracked in the plugin's git.
#
# Settings (environment): VETTO_REPO (the main checkout, default ~/Downloads/ViralManager), VETTO_SKILLS_DIR
# (default ~/.vetto-skills), VETTO_PLUGIN (default ~/Projects/vetto-creative), NEW_PERSON_REMAKE
# (default ~/Projects/new-person-remake), CLAUDE_SKILLS (default ~/.claude/skills).
set -euo pipefail

REPO="${VETTO_REPO:-$HOME/Downloads/ViralManager}"
DIR="${VETTO_SKILLS_DIR:-$HOME/.vetto-skills}"
PLUGIN="${VETTO_PLUGIN:-$HOME/Projects/vetto-creative}"
NPR="${NEW_PERSON_REMAKE:-$HOME/Projects/new-person-remake}"
LINKS="${CLAUDE_SKILLS:-$HOME/.claude/skills}"
# The skills the plugin ships (README of the plugin, "The skills"). new-person-remake comes from its own repo.
PLUGIN_SKILLS="${PLUGIN_SKILLS:-vetto-studio character-swap video-study video-clone website-from-brief brand-design-filter antialgorithm design-doomscroll}"

die() { echo "skills-sync: $*" >&2; exit 1; }
say() { echo "$*"; }

cmd="${1:-}"; shift || true
YES=0; [ "${1:-}" = "--yes" ] && YES=1

do_sync() {
  git -C "$REPO" rev-parse --git-dir >/dev/null 2>&1 || die "$REPO is not a git checkout (set VETTO_REPO)"
  git -C "$REPO" fetch --quiet origin main
  if [ ! -e "$DIR" ]; then
    git -C "$REPO" worktree add --quiet --detach "$DIR" origin/main
    say "created $DIR at $(git -C "$DIR" log -1 --format='%h %s' | cut -c1-80)"
    return
  fi
  [ -e "$DIR/.git" ] || die "$DIR exists and is not a git worktree; move it away first"
  local top; top="$(git -C "$DIR" rev-parse --show-toplevel)"
  [ "$top" = "$(cd "$DIR" && pwd -P)" ] || die "$DIR is inside another repo ($top)"
  if [ -n "$(git -C "$DIR" status --porcelain --untracked-files=no)" ]; then
    git -C "$DIR" status --short --untracked-files=no >&2
    die "$DIR has local edits (above). Skills are edited in a branch and a PR, not here. Nothing changed."
  fi
  git -C "$DIR" fetch --quiet origin main
  git -C "$DIR" reset --quiet --hard origin/main
  say "$DIR = origin/main $(git -C "$DIR" log -1 --format='%h %s' | cut -c1-80)"
}

do_link() {
  [ -d "$DIR/.agents/skills" ] || die "$DIR has no .agents/skills: run sync first"
  mkdir -p "$LINKS"
  local n=0
  for src in "$DIR"/.agents/skills/*/; do
    src="${src%/}"; local name; name="$(basename "$src")"
    [ -f "$src/SKILL.md" ] || continue
    local dst="$LINKS/$name"
    if [ -L "$dst" ] && [ "$(readlink "$dst")" = "$src" ]; then continue; fi
    if [ -e "$dst" ] && [ ! -L "$dst" ]; then say "skip  $name: $dst is a real folder, not a link (move it yourself)"; continue; fi
    local was="(none)"; [ -L "$dst" ] && was="$(readlink "$dst")"
    n=$((n + 1))
    if [ $YES = 1 ]; then ln -sfn "$src" "$dst"; say "link  $name -> $src   (was $was)"
    else say "would link  $name -> $src   (now $was)"; fi
  done
  [ $n = 0 ] && say "every skill on main is already linked to $DIR"
  [ $YES = 1 ] || [ $n = 0 ] || say "nothing changed; run again with --yes"
}

do_plugin() {
  [ -d "$DIR/.agents/skills" ] || die "$DIR has no .agents/skills: run sync first"
  [ -d "$PLUGIN/skills" ] || die "$PLUGIN/skills not found (set VETTO_PLUGIN)"
  if [ -n "$(git -C "$PLUGIN" status --porcelain -- skills)" ]; then
    git -C "$PLUGIN" status --short -- skills >&2
    die "$PLUGIN/skills has uncommitted changes (above); commit or look at them first. Nothing changed."
  fi
  local flags=(-a --checksum --delete --exclude .DS_Store --exclude __pycache__ --exclude '*.pyc')
  [ $YES = 1 ] || flags+=(-n -i)
  for name in $PLUGIN_SKILLS; do
    [ -f "$DIR/.agents/skills/$name/SKILL.md" ] || { say "skip  $name: not on main"; continue; }
    say "== $name"
    rsync "${flags[@]}" "$DIR/.agents/skills/$name/" "$PLUGIN/skills/$name/"
  done
  if [ -f "$NPR/SKILL.md" ]; then
    say "== new-person-remake (from $NPR)"
    rsync "${flags[@]}" --exclude .git --exclude config.json --exclude 'out/' --exclude 'jobs/' "$NPR/" "$PLUGIN/skills/new-person-remake/"
  fi
  if [ $YES = 1 ]; then
    say "done. Read the change: git -C $PLUGIN diff --stat; then commit it in the plugin repo."
  else
    say "dry run (lines above = what would change); run again with --yes"
  fi
}

case "$cmd" in
  sync) do_sync ;;
  link) do_link ;;
  plugin) do_plugin ;;
  *) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
