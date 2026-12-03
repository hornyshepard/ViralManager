#!/usr/bin/env python3
"""Build the team page (artifact "Scara reclamelor") from data/ladder.json.

Usage: python3 scripts/build_page.py OUT.html
Then publish OUT.html to the artifact URL named in SKILL.md.
"""
import json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
if len(sys.argv) != 2:
    sys.exit(__doc__)
data = json.loads((HERE / "data" / "ladder.json").read_text(encoding="utf-8"))
page = (HERE / "assets" / "page.html").read_text(encoding="utf-8")
blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
out = Path(sys.argv[1])
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(page.replace("__DATA__", blob), encoding="utf-8")
# reference pictures next to the page (other brands' ads, reference only)
import shutil
copied = []
for sub in ("refs",):
    dst = out.parent / "img" / sub
    dst.mkdir(parents=True, exist_ok=True)
    for f in sorted((HERE / "assets" / sub).glob("*.jpg")):
        shutil.copy2(f, dst / f.name)
        copied.append(f"img/{sub}/{f.name}")
print(f"wrote {out} ({out.stat().st_size // 1024} KB) + {len(copied)} pictures")
(out.parent / "files.json").write_text(json.dumps({p: p for p in copied}, indent=0), encoding="utf-8")
