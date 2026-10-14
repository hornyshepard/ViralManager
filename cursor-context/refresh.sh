#!/usr/bin/env bash
# Refresh the Vetto context snapshot for Cursor. Run from the repo root: bash cursor-context/refresh.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
CC=cursor-context; PROJ="$HOME/.claude/projects/-Users-dumitrubabara-Downloads-ViralManager"
mkdir -p $CC/transcripts $CC/memory $CC/board $CC/agents
cp "$PROJ"/memory/*.md $CC/memory/
cp .claude/board/*.md $CC/board/; cp -R .claude/board/propunere-2026-10-08 $CC/board/ 2>/dev/null || true
find $CC/board -type f ! -name "*.md" -delete
cp "$HOME"/.claude/agents/vetto-*.md $CC/agents/
rm -rf $CC/agent-memory; cp -R "$HOME/.claude/agent-memory" $CC/agent-memory
python3 - <<'PY'
import json, glob, os, re, datetime
SRC=os.path.expanduser("~/.claude/projects/-Users-dumitrubabara-Downloads-ViralManager"); OUT="cursor-context/transcripts"
CUT=datetime.datetime(2026,10,7); strip=re.compile(r"<system-reminder>.*?</system-reminder>", re.S)
secrets=[]
for line in open("engine/.env"):
    m=re.match(r"^([A-Z_]+)=(.*)$", line.strip())
    if m and len(m.group(2))>=12 and not m.group(1).startswith(("PUBLIC","TIKTOK_SCOPES","CLAUDE_")): secrets.append(m.group(2))
def txt(c):
    return c if isinstance(c,str) else "\n".join(b.get("text","") for b in (c or []) if isinstance(b,dict) and b.get("type")=="text")
for f in sorted(glob.glob(SRC+"/*.jsonl")):
    rows=[]
    for l in open(f, errors="ignore"):
        try: d=json.loads(l)
        except: continue
        if d.get("type") not in ("user","assistant") or d.get("isSidechain"): continue
        t=strip.sub("", txt(d.get("message",{}).get("content"))).strip()
        if t: rows.append((d.get("timestamp",""), d["type"], t))
    if not rows or os.path.getmtime(f) < CUT.timestamp()-86400: continue
    with open(f"{OUT}/{rows[0][0][:10]}-{os.path.basename(f)[:8]}.md","w") as o:
        o.write(f"# Chat {os.path.basename(f)[:8]} from {rows[0][0]} to {rows[-1][0]}\n\n")
        for ts,r,t in rows:
            for s in secrets: t=t.replace(s,"<REDACTED>")
            o.write(f"## {'USER' if r=='user' else 'CLAUDE'} · {ts[:16]}\n{t}\n\n")
PY
{ echo "# PRs since 5 Oct 2026"; gh pr list --state all --limit 300 --json number,title,state,mergedAt,createdAt,headRefName --jq 'sort_by(.number)|reverse|.[]|select(.createdAt>="2026-10-05")|"- #\(.number) [\(.state)] \(.title) (branch \(.headRefName), merged \(.mergedAt // "-"))"'; } > $CC/PRS.md
{ echo "# git log since 7 Oct 2026"; git log --since=2026-10-07 --pretty='- %h %ad %s' --date=format:'%d %b %H:%M'; } > $CC/GIT-LOG.md
{ echo "# Worktrees"; git worktree list | grep -v agent-a; } > $CC/WORKTREES.md
echo "Done. $(du -sh $CC | cut -f1)"
