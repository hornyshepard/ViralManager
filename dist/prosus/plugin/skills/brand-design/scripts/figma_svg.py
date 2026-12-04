#!/usr/bin/env python3
"""Get finished pieces into Figma as editable layers: pull the <svg> out of each <job>/out/<name>.html into
<out dir>/<name>.svg, ready to POST to the official Figma MCP's upload_assets URLs.

  python3 figma_svg.py <job folder> <out dir>

Then, for each file: upload_assets(fileKey, count=N, currentPageId=<page>) and
  curl -s -X POST -F "file=@<name>.svg;type=image/svg+xml;filename=<name>.svg" "<submitUrl>"
Each lands as a frame with live text in the real Google font and data-URI pictures as image fills. Rename and lay
out the frames afterwards with use_figma (non-ASCII multipart filenames land garbled). URLs are single-use and last
10 minutes; a 404 means ask for a fresh one (twice on 1 Dec 2026 the FIRST URL of a batch 404'd
while the rest worked: retry only that one)."""
import glob
import os
import re
import sys


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    job, dst = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    os.makedirs(dst, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(job, "out", "*.html"))):
        if os.path.basename(f).startswith("_"):
            continue
        s = re.search(r"<svg.*</svg>", open(f, encoding="utf-8").read(), re.S).group(0)
        if "xmlns=" not in s[:300]:
            s = s.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
        if "xlink:" in s and "xmlns:xlink" not in s[:400]:
            s = s.replace("<svg", '<svg xmlns:xlink="http://www.w3.org/1999/xlink"', 1)
        p = os.path.join(dst, os.path.basename(f)[:-5] + ".svg")
        open(p, "w", encoding="utf-8").write(s)
        print(f"{p}  {len(s) // 1024} KB")


if __name__ == "__main__":
    main()
