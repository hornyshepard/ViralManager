#!/usr/bin/env python3
"""Copy the team's answers from the picks page (https://claude.ai/artifact/H4XR9BjVqpVTi2u8WrMG7d) into
creative/studio/taste.jsonl, the taste log that vetto-studio, studio-critic and antialgorithm read.

The agent first saves the page's database with ArtifactData (action "list", collection "picks", out_dir DIR); this script
reads DIR/picks/*.json. Re-running is safe: an option's earlier line from the same person is replaced, not duplicated.
"Not sure" is kept as verdict "maybe"; an answer with no verdict and no reason is skipped.

  python3 creative/studio/figma-artworks/picks/sync_taste.py DIR [--names u_abc=dumitru,u_def=alina]
"""
import argparse, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
TASTE = ROOT / "creative/studio/taste.jsonl"
JOB = "figma-artworks-test-briefs-2026-11-25"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dir")
    ap.add_argument("--names", default="", help="map page user ids to names, e.g. u_x=dumitru")
    a = ap.parse_args()
    names = dict(p.split("=", 1) for p in a.names.split(",") if "=" in p)

    new = []
    for f in sorted(Path(a.dir).glob("picks/*.json")):
        d = json.loads(f.read_text())
        d = d.get("data", d)
        if not d.get("verdict") and not d.get("reason"):
            continue
        new.append({"at": d.get("at"), "job": JOB, "kind": "figma-artwork", "file": d["option"], "verdict": d.get("verdict") or "",
                    "why": d.get("reason", ""), "brief": d.get("brief"), "round": d.get("round"), "name": d.get("name"),
                    "by": names.get(d.get("by"), d.get("by"))})

    keep = []
    if TASTE.exists():
        seen = {(n["file"], n["by"]) for n in new}
        for line in TASTE.read_text().splitlines():
            if not line.strip():
                continue
            e = json.loads(line)
            if e.get("job") == JOB and (e.get("file"), e.get("by")) in seen:
                continue
            keep.append(e)
    TASTE.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in keep + new))
    yes = sum(n["verdict"] == "yes" for n in new)
    no = sum(n["verdict"] == "no" for n in new)
    print(f"{len(new)} answers synced ({yes} yes, {no} no) into {TASTE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
