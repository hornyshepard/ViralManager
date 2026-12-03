#!/usr/bin/env python3
"""The design library: one JSON line per project read by the daily doom-scroll.

Stdlib only. The library lives in research/design-feed/ of the Vetto main checkout
(override with DESIGN_FEED_DIR).

  feed.py seen URL [URL ...]       prints the URLs NOT in the library yet (one per line)
  feed.py add FILE.json            adds one project (or a list) after checking the fields
  feed.py search [--tags a,b] [--text words] [--min 8] [--limit 10] [--json]
  feed.py day [YYYY-MM-DD]         writes days/<date>.md from the projects added that day
  feed.py shot URL IMAGE [--caption "..."]
                                   adds a screenshot to a project already in the library:
                                   JPEG, max 1400 px wide, saved as shots/<id>-<n>.jpg
  feed.py page [--all]             writes index.html + library.json for the artifact page, and
                                   publish-files.json: the files map for the Artifact publish
                                   (library.json + the shots not published yet; --all = every shot)
  feed.py stats                    counts per source, per tag, per score
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

# DESIGN_FEED_DIR, else research/design-feed of the team's Vetto folder: VETTO_HOME, else the main checkout on
# Dumitru's Mac, else the folder you run from. Never this skill's own repo: skills may be read from a clean copy.
_MAC = Path("/Users/dumitrubabara/Downloads/ViralManager")
ROOT = Path(os.environ.get("DESIGN_FEED_DIR") or
            Path(os.path.expanduser(os.environ.get("VETTO_HOME") or (_MAC if _MAC.is_dir() else os.getcwd())))
            / "research" / "design-feed")
LIB = ROOT / "library.jsonl"
TAGS_FILE = Path(__file__).resolve().parents[1] / "tags.md"
REQUIRED = ["url", "source", "title", "problem", "idea", "decisions", "steal", "limit", "tags", "score"]
SCORE_KEYS = ["idea", "system", "craft", "surprise"]


def norm(url):
    url = url.strip()
    url = re.sub(r"[?#].*$", "", url)
    return url.rstrip("/").lower().replace("http://", "https://").replace("://www.", "://")


def load():
    if not LIB.exists():
        return []
    out = []
    for line in LIB.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            out.append(json.loads(line))
    return out


def known_tags():
    if not TAGS_FILE.exists():
        return set()
    return set(re.findall(r"`([a-z0-9-]+)`", TAGS_FILE.read_text(encoding="utf-8")))


def check(p):
    errs = [f"missing {k}" for k in REQUIRED if not p.get(k)]
    sc = p.get("score") or {}
    for k in SCORE_KEYS:
        v = sc.get(k)
        if not isinstance(v, int) or not 0 <= v <= 3:
            errs.append(f"score.{k} must be 0-3")
    if not isinstance(p.get("decisions"), list) or not all(
            isinstance(d, dict) and d.get("area") and d.get("choice") and d.get("why") for d in p.get("decisions") or []):
        errs.append("decisions must be a list of {area, choice, why}")
    unknown = [t for t in p.get("tags") or [] if t not in known_tags()]
    if unknown:
        errs.append("tags not in tags.md (add them there first): " + ", ".join(unknown))
    return errs


def cmd_seen(a):
    have = {norm(p["url"]) for p in load()}
    for u in a.urls:
        if norm(u) not in have:
            print(u)


def cmd_add(a):
    data = json.loads(Path(a.file).read_text(encoding="utf-8"))
    items = data if isinstance(data, list) else [data]
    lib = load()
    have = {norm(p["url"]) for p in lib}
    ROOT.mkdir(parents=True, exist_ok=True)
    added, bad = 0, 0
    with LIB.open("a", encoding="utf-8") as f:
        for p in items:
            errs = check(p)
            if norm(p.get("url", "")) in have:
                errs.append("already in the library")
            if errs:
                bad += 1
                print(f"SKIP {p.get('url')}: " + "; ".join(errs), file=sys.stderr)
                continue
            p.setdefault("date", dt.date.today().isoformat())
            p["total"] = sum(p["score"][k] for k in SCORE_KEYS)
            p["id"] = f"{p['date']}-{len(lib) + added + 1:04d}"
            f.write(json.dumps(p, ensure_ascii=False) + "\n")
            have.add(norm(p["url"]))
            added += 1
    print(f"added {added}, skipped {bad}, library now {len(lib) + added}")
    if bad:
        sys.exit(1)


def match(p, tags, words):
    if tags and not set(tags) <= set(p.get("tags", [])):
        return False
    if words:
        blob = json.dumps(p, ensure_ascii=False).lower()
        return all(w in blob for w in words)
    return True


def cmd_search(a):
    tags = [t for t in (a.tags or "").split(",") if t]
    words = [w.lower() for w in (a.text or "").split() if w]
    hits = [p for p in load() if p.get("total", 0) >= a.min and match(p, tags, words)]
    hits.sort(key=lambda p: (p.get("total", 0), p.get("date", "")), reverse=True)
    hits = hits[: a.limit]
    if a.json:
        print(json.dumps(hits, ensure_ascii=False, indent=1))
        return
    if not hits:
        print("no match; try fewer tags or --min 6")
    for p in hits:
        print(f"[{p['total']}/12] {p['title']} ({p.get('studio') or p['source']}) {p['url']}")
        print(f"   idea:  {p['idea']}")
        print(f"   steal: {p['steal']}")
        print(f"   limit: {p['limit']}")
        print(f"   tags:  {', '.join(p['tags'])}")


def cmd_day(a):
    day = a.date or dt.date.today().isoformat()
    items = [p for p in load() if p.get("date") == day]
    items.sort(key=lambda p: p.get("total", 0), reverse=True)
    (ROOT / "days").mkdir(parents=True, exist_ok=True)
    lines = [f"# Design feed, {day}", ""]
    if not items:
        lines.append("Nothing new above the bar today.")
    for p in items:
        lines += [f"## {p['title']} ({p.get('studio') or p['source']}), {p['total']}/12", p["url"], "",
                  f"- **Problem:** {p['problem']}", f"- **Idea:** {p['idea']}"]
        lines += [f"- **{d['area']}:** {d['choice']}. {d['why']}" for d in p["decisions"]]
        lines += [f"- **Move worth stealing:** {p['steal']}", f"- **Where it would not work:** {p['limit']}",
                  f"- Tags: {', '.join(p['tags'])}", ""]
    if a.summary:
        lines += ["## Today in one paragraph", a.summary, ""]
    out = ROOT / "days" / f"{day}.md"
    out.write_text("\n".join(lines), encoding="utf-8")
    print(out)


def save(lib):
    LIB.write_text("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in lib), encoding="utf-8")


def cmd_shot(a):
    lib = load()
    hit = [p for p in lib if norm(p["url"]) == norm(a.url) or p.get("id") == a.url]
    if not hit:
        sys.exit(f"not in the library: {a.url} (add the notes first)")
    p = hit[0]
    shots = p.setdefault("shots", [])
    rel = f"shots/{p['id']}-{len(shots) + 1}.jpg"
    (ROOT / "shots").mkdir(parents=True, exist_ok=True)
    out = ROOT / rel
    # macOS sips: convert to JPEG, shrink only when wider than 1400 px, keep the file small for the page.
    info = subprocess.run(["sips", "-g", "pixelWidth", a.image], capture_output=True, text=True, check=True).stdout
    width = int(re.search(r"pixelWidth: (\d+)", info).group(1))
    cmd = ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "72"]
    if width > 1400:
        cmd += ["--resampleWidth", "1400"]
    subprocess.run(cmd + [a.image, "--out", str(out)], check=True, capture_output=True)
    shots.append({"file": rel, "caption": a.caption or "", "published": False})
    save(lib)
    print(f"{rel} ({out.stat().st_size // 1024} KB)")


def cmd_page(a):
    lib = load()
    files = {"library.json": str((ROOT / "library.json").relative_to(ROOT.parents[1]))}
    for p in lib:
        for s in p.get("shots", []):
            if a.all or not s.get("published"):
                files[s["file"]] = str((ROOT / s["file"]).relative_to(ROOT.parents[1]))
                s["published"] = True
    save(lib)
    (ROOT / "publish-files.json").write_text(json.dumps(files, indent=1), encoding="utf-8")
    lib.sort(key=lambda p: (p.get("date", ""), p.get("total", 0)), reverse=True)
    slim = [{k: p.get(k) for k in ["id", "date", "source", "url", "title", "studio", "problem", "idea",
                                    "decisions", "steal", "limit", "tags", "score", "total"]} for p in lib]
    for s, p in zip(slim, lib):
        s["shots"] = [{"file": x["file"], "caption": x.get("caption", "")} for x in p.get("shots", [])]
    (ROOT / "library.json").write_text("[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in slim) + "\n]\n",
                                       encoding="utf-8")
    tpl = (Path(__file__).resolve().parent / "page.html").read_text(encoding="utf-8")
    stamp = dt.datetime.now().strftime("%-d %b %Y, %H:%M")
    page = tpl.replace("__UPDATED__", html.escape(stamp)).replace("__COUNT__", str(len(lib)))
    (ROOT / "index.html").write_text(page, encoding="utf-8")
    print(ROOT / "index.html")
    print(ROOT / "publish-files.json", "->", len(files), "files")


def cmd_stats(a):
    lib = load()
    print(f"{len(lib)} projects")
    print("by source:", dict(Counter(p["source"] for p in lib).most_common()))
    print("by score:", dict(sorted(Counter(p.get("total", 0) for p in lib).items(), reverse=True)))
    print("top tags:", dict(Counter(t for p in lib for t in p["tags"]).most_common(20)))
    print("days:", len({p.get("date") for p in lib}))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("seen"); s.add_argument("urls", nargs="+"); s.set_defaults(f=cmd_seen)
    s = sub.add_parser("add"); s.add_argument("file"); s.set_defaults(f=cmd_add)
    s = sub.add_parser("search")
    s.add_argument("--tags"); s.add_argument("--text"); s.add_argument("--min", type=int, default=8)
    s.add_argument("--limit", type=int, default=10); s.add_argument("--json", action="store_true")
    s.set_defaults(f=cmd_search)
    s = sub.add_parser("day"); s.add_argument("date", nargs="?"); s.add_argument("--summary"); s.set_defaults(f=cmd_day)
    s = sub.add_parser("shot"); s.add_argument("url"); s.add_argument("image"); s.add_argument("--caption")
    s.set_defaults(f=cmd_shot)
    s = sub.add_parser("page"); s.add_argument("--all", action="store_true"); s.set_defaults(f=cmd_page)
    s = sub.add_parser("stats"); s.set_defaults(f=cmd_stats)
    a = ap.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
