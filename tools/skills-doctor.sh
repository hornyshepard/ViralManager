#!/usr/bin/env bash
# Skills doctor: one line per skill, green or red, for four checks.
#   link   the link points at a folder that exists (a real folder counts as ok)
#   main   the files are the same as .agents/skills/<name> on the ref (default origin/main); git-ignored local files
#          (history, caches) are not counted
#   agents no mention of an archived agent (names from ~/.claude/agents-archive/*/*.md)
#   desc   the SKILL.md description is there and at most 1024 characters
#
#   tools/skills-doctor.sh                       check ~/.claude/skills
#   tools/skills-doctor.sh --dir .agents/skills  check a folder of skills (a branch, the plugin's skills/)
#   tools/skills-doctor.sh --ref HEAD            compare with another ref than origin/main
#
# Skills that are not on main (hypit, new-person-remake, rea-video, graphify...) show "main: not on main" in grey and
# do not count as a fail. Exit code: 0 when nothing is red, 1 otherwise. Reads only; changes nothing.
set -uo pipefail

REPO="${VETTO_REPO:-$HOME/Downloads/ViralManager}"
DIR="${CLAUDE_SKILLS:-$HOME/.claude/skills}"
REF="origin/main"
ARCHIVE="${AGENTS_ARCHIVE:-$HOME/.claude/agents-archive}"
MAXDESC=1024
while [ $# -gt 0 ]; do
  case "$1" in
    --dir) DIR="$2"; shift 2 ;;
    --ref) REF="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    *) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
  esac
done

if [ -t 1 ]; then G=$'\e[32m'; R=$'\e[31m'; D=$'\e[90m'; N=$'\e[0m'; else G=""; R=""; D=""; N=""; fi
ok() { printf '%s%s%s' "$G" "$1" "$N"; }
bad() { printf '%s%s%s' "$R" "$1" "$N"; }
dim() { printf '%s%s%s' "$D" "$1" "$N"; }

git -C "$REPO" rev-parse --verify --quiet "$REF^{commit}" >/dev/null || { echo "ref $REF not found in $REPO" >&2; exit 2; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
git -C "$REPO" archive "$REF" .agents/skills | tar -x -C "$TMP"
MAIN="$TMP/.agents/skills"

# archived agent names, e.g. vetto-ops; a match must not run on into a longer name (vetto-design-scout is live)
# an archived agent that shares its name with a live skill (vetto-studio) is left out: the name means the skill
NAMES="$(find "$ARCHIVE" -name '*.md' ! -name README.md 2>/dev/null | xargs -n1 basename 2>/dev/null | sed 's/\.md$//' \
  | while read -r n; do [ -d "$MAIN/$n" ] || echo "$n"; done | sort -u | paste -sd'|' -)"

# count diff -rq lines, leaving out local-only files that git ignores (history, caches)
count_real() {
  local real="$1" n=0 line rest f top
  while IFS= read -r line; do
    if [[ "$line" == "Only in $real"* ]]; then
      rest="${line#Only in }"; f="${rest%%: *}/${rest#*: }"
      # an empty folder: git cannot hold it, so it is not a difference
      if [ -d "$f" ] && [ -z "$(find "$f" -type f ! -name .DS_Store -print -quit)" ]; then continue; fi
      top="$(git -C "$(dirname "$f")" rev-parse --show-toplevel 2>/dev/null || true)"
      if [ -n "$top" ] && git -C "$top" check-ignore -q "$f" 2>/dev/null; then continue; fi
    fi
    n=$((n + 1))
  done
  echo "$n"
}

fails=0; total=0
printf '%-28s %-8s %-22s %-14s %s\n' skill link main agents desc
for entry in "$DIR"/*; do
  name="$(basename "$entry")"
  [ -e "$entry" ] || [ -L "$entry" ] || continue
  [ -d "$entry" ] || [ -L "$entry" ] || continue
  # ~/.claude/skills/synced is the Claude app's own folder of skills synced from claude.ai, not a skill
  [ "$name" = synced ] && [ ! -f "$entry/SKILL.md" ] && continue
  total=$((total + 1)); red=0

  # link
  if [ -L "$entry" ] && [ ! -e "$entry" ]; then l="$(bad broken)"; red=1
  elif [ -L "$entry" ]; then l="$(ok ok)"
  else l="$(ok folder)"; fi

  # main
  if [ ! -e "$entry" ]; then m="$(dim -)"
  elif [ ! -d "$MAIN/$name" ]; then m="$(dim 'not on main')"
  else
    real="$(cd "$entry" && pwd -P)"
    diffs="$(diff -rq -x .DS_Store -x __pycache__ -x '*.pyc' "$MAIN/$name" "$real" 2>/dev/null | count_real "$real")"
    if [ "$diffs" = 0 ]; then m="$(ok same)"; else m="$(bad "$diffs file(s) differ")"; red=1; fi
  fi

  # agents
  if [ ! -e "$entry" ] || [ -z "$NAMES" ]; then a="$(dim -)"
  else
    hits="$(grep -rIlE "(^|[^A-Za-z0-9_-])($NAMES)([^A-Za-z0-9_-]|$)" "$entry/" 2>/dev/null | wc -l | tr -d ' ')"
    if [ "$hits" = 0 ]; then a="$(ok none)"; else a="$(bad "$hits file(s)")"; red=1; fi
  fi

  # desc
  if [ ! -f "$entry/SKILL.md" ]; then d="$(bad 'no SKILL.md')"; red=1
  else
    len="$(python3 -I - "$entry/SKILL.md" <<'PY'
import re, sys
t = open(sys.argv[1], encoding="utf-8").read()
m = re.match(r"---\n(.*?)\n---", t, re.S)
fm = m.group(1) if m else ""
d = re.search(r"^description:[ \t]*(.*?)(?=^\w[\w-]*:|\Z)", fm, re.S | re.M)
s = d.group(1).strip() if d else ""
if s[:1] in "|>":
    s = s[1:]
s = " ".join(s.split()).strip("'\"")
print(len(s))
PY
)"
    if [ "$len" = 0 ]; then d="$(bad 'missing')"; red=1
    elif [ "$len" -gt $MAXDESC ]; then d="$(bad "$len chars")"; red=1
    else d="$(ok "$len chars")"; fi
  fi

  [ $red = 1 ] && fails=$((fails + 1))
  # pad by visible width (colour codes do not count)
  pad() { local s="$1" w="$2"; local v; v="$(printf '%s' "$s" | sed $'s/\e\\[[0-9;]*m//g')"; printf '%s%*s' "$s" $((w - ${#v})) ''; }
  printf '%-28s %s %s %s %s\n' "$name" "$(pad "$l" 8)" "$(pad "$m" 22)" "$(pad "$a" 14)" "$d"
done
echo
if [ $total = 0 ]; then echo "$(bad 'no skills found') ($DIR): run tools/skills-sync.sh sync, then link --yes"; exit 1
elif [ $fails = 0 ]; then echo "$(ok "all $total green") ($DIR vs $REF)"; exit 0
else echo "$(bad "$fails of $total red") ($DIR vs $REF)"; exit 1; fi
