#!/usr/bin/env python3
"""Render SVG pieces to PNG with headless Chrome and the real font files (what Figma will show).

  python3 render.py OUT_DIR file1.svg [file2.svg ...]   -> OUT_DIR/<name>.png (max 1200 px tall)
"""
import re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
FONTS = ROOT / "engine/public/fonts"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
CSS = "".join(f"@font-face{{font-family:'{f.stem.split('-')[0].replace('InstrumentSans','Instrument Sans')}';src:url('{f.as_uri()}')}}"
              for f in FONTS.glob("*.ttf"))
EXTRA = Path(__file__).resolve().parent / "fonts"
if EXTRA.exists():
    for f in EXTRA.glob("*.ttf"):
        fam, _, style = f.stem.partition("-")
        w = {"Bold": 700, "Black": 900, "Medium": 500, "Regular": 400, "Light": 300}.get(style, 400)
        CSS += f"@font-face{{font-family:'{fam.replace('_', ' ')}';src:url('{f.as_uri()}');font-weight:{w}}}"

out = Path(sys.argv[1]).resolve(); out.mkdir(parents=True, exist_ok=True)
for s in sys.argv[2:]:
    s = Path(s); src = s.read_text()
    m = re.search(r'<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"', src)
    w, h = float(m.group(1)), float(m.group(2))
    scale = min(1, 1200 / h)
    page = out / "_p.html"
    page.write_text(f"<!doctype html><style>{CSS}html,body{{margin:0}}svg{{display:block}}</style>{src}")
    dest = out / (s.stem + ".png")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                    f"--force-device-scale-factor={scale}", f"--window-size={int(w)},{int(h)}",
                    "--virtual-time-budget=3000", f"--screenshot={dest}", page.as_uri()], capture_output=True, check=True)
    print(dest)
page = out / "_p.html"
page.unlink(missing_ok=True)
