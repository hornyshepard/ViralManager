#!/usr/bin/env python3
"""Render <job>/out/<name>.html in headless Chrome with the job's real fonts -> <job>/out/png/<name>.png.

  python3 preview.py <job folder> [name ...]

Fonts come from <job>/fonts/<FamilyNoSpaces>-<weight>.ttf (same naming as kit.py); each file becomes an @font-face,
so the render shows the real typeface, not a fallback. Look at these PNGs before Figma and before any check."""
import glob
import os
import re
import subprocess
import sys

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def family_name(base):
    # SchibstedGrotesk -> Schibsted Grotesk, JuliusSansOne -> Julius Sans One, AmaticSC -> Amatic SC
    return re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", base)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    job = os.path.abspath(sys.argv[1])
    css = ""
    for f in sorted(glob.glob(os.path.join(job, "fonts", "*.ttf"))):
        base, wt = os.path.basename(f)[:-4].rsplit("-", 1)
        css += f"@font-face{{font-family:'{family_name(base)}';font-weight:{wt};src:url('file://{f}')}}"
    out = os.path.join(job, "out")
    os.makedirs(os.path.join(out, "png"), exist_ok=True)
    names = sys.argv[2:] or sorted(os.path.basename(p)[:-5] for p in glob.glob(os.path.join(out, "*.html"))
                                   if not os.path.basename(p).startswith("_"))
    for n in names:
        src = open(os.path.join(out, n + ".html"), encoding="utf-8").read()
        w, h = map(int, re.search(r'width="(\d+)" height="(\d+)"', src).groups())
        tmp = os.path.join(out, f"_prev_{n}.html")
        open(tmp, "w", encoding="utf-8").write(f'<meta charset="utf-8"><style>{css}body{{margin:0}}</style>{src}')
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                        "--virtual-time-budget=4000", f"--window-size={w},{h}",
                        f"--screenshot={os.path.join(out, 'png', n + '.png')}", "file://" + tmp],
                       stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
        os.remove(tmp)
        print("rendered", n)


if __name__ == "__main__":
    main()
