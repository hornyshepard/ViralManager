#!/usr/bin/env python3
"""Build the pick page data for the 36 test-brief options (fix 1 of the 26 Nov Figma audit).

Renders every option's pieces (out/<ID>-*.svg, not the -board copies) into one JPEG strip and reads each option's
title, the antialgorithm line and each brief's recommendation from the boards. Free: rsvg-convert + Pillow only.

  python3 creative/studio/figma-artworks/picks/build_picks.py   # writes img/<ID>.jpg and options.json next to it
"""
import html, io, json, os, re, subprocess
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
TB = HERE.parent / "test-briefs"
OUT = TB / "out"
IMG = HERE / "img"
H = 640          # strip height in px
GAP = 16
ENV = dict(os.environ, FONTCONFIG_FILE=str(OUT / "fonts.conf"))

BOARDS = {1: ["board-1.html", "board-1-r2.html", "board-1-r3.html"],
          2: ["board-2.html", "board-2-r2.html", "board-2-r3.html"],
          3: ["board-3.html", "board-3-r2.html", "board-3-r3.html"],
          4: ["board-4.html", "board-4-r2.html", "board-4-r3.html"]}
TITLE = re.compile(r"^([A-I]) · (.+)$")


def texts(path):
    s = (TB / path).read_text()
    return [html.unescape(t).strip() for t in re.findall(r"<text[^>]*>([^<]*)</text>", s)]


def parse(brief, path, rnd):
    t = texts(path)
    head, sentence = t[0], " ".join(x for x in t[1:3])
    opts, cur, rec = [], None, ""
    in_rec = False
    for line in t:
        if in_rec:
            rec += " " + line
            continue
        m = TITLE.match(line)
        if m:
            name = m.group(2)
            safe = name.startswith("safe · ")
            cur = {"id": f"{brief}{m.group(1)}", "brief": brief, "round": rnd, "name": name.replace("safe · ", ""),
                   "safe": safe, "why": [], "_in": False}
            opts.append(cur)
            continue
        if line.startswith("Recommended:"):
            rec = line[len("Recommended:"):].strip()
            cur, in_rec = None, True
            continue
        if cur is None:
            continue
        if line.startswith("The usual pick"):
            cur["_in"] = True
        if line.startswith("check.py") or line.startswith("("):
            cur["_in"] = False
        if cur["_in"]:
            cur["why"].append(line)
    for o in opts:
        o["why"] = " ".join(o.pop("why")).replace("  ", " ")
        o.pop("_in")
    return head, sentence, rec, opts


CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
FONTS = HERE.parents[3] / "engine/public/fonts"
FACES = [("Onest", "Onest-Variable.ttf", "normal", "100 900"), ("Onest", "Onest-Bold.ttf", "normal", "700"),
         ("Lilita One", "LilitaOne-Regular.ttf", "normal", "400"), ("Space Mono", "SpaceMono-Regular.ttf", "normal", "400"),
         ("Courier Prime", "CourierPrime-Bold.ttf", "normal", "100 900"), ("TikTok Sans", "TikTokSans-Bold.ttf", "normal", "100 900"),
         ("Bodoni Moda", "BodoniModa-Italic.ttf", "italic", "100 900"), ("Source Serif 4", "SourceSerif4-Regular.ttf", "normal", "400"),
         ("Source Serif 4", "SourceSerif4-Light.ttf", "normal", "300"), ("Instrument Sans", "InstrumentSans-Bold.ttf", "normal", "100 900"),
         ("Anton", "Anton-Regular.ttf", "normal", "100 900"), ("Dancing Script", "DancingScript-Variable.ttf", "normal", "100 900")]
FACE_CSS = "".join(f"@font-face{{font-family:'{f}';src:url('{(FONTS / file).as_uri()}');font-style:{st};font-weight:{w}}}"
                   for f, file, st, w in FACES)


def render(svg):
    """Headless Chrome with the real font files, so the strip matches what Figma shows (rsvg fell back on Bodoni)."""
    src = svg.read_text()
    m = re.search(r'<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"', src)
    w, h = float(m.group(1)), float(m.group(2))
    scale = H / h
    tmp = HERE / ".render"
    tmp.mkdir(exist_ok=True)
    page, shot = tmp / "p.html", tmp / "p.png"
    page.write_text(f"<!doctype html><style>{FACE_CSS}html,body{{margin:0;background:#EDEDED}}svg{{display:block}}</style>{src}")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                    f"--force-device-scale-factor={scale}", f"--window-size={int(round(w))},{int(round(h))}",
                    "--virtual-time-budget=3000", f"--screenshot={shot}", page.as_uri()],
                   capture_output=True, check=True)
    im = Image.open(shot).convert("RGB")
    return im.resize((round(w * scale), H), Image.LANCZOS) if im.height != H else im


def strip(oid):
    pieces = sorted(p for p in OUT.glob(f"{oid}-*.svg") if not p.stem.endswith("-board"))
    ims = [render(p) for p in pieces]
    w = sum(i.width for i in ims) + GAP * (len(ims) - 1)
    canvas = Image.new("RGB", (w, H), (237, 237, 237))
    x = 0
    for i in ims:
        canvas.paste(i, (x, 0))
        x += i.width + GAP
    if canvas.width > 2400:
        canvas = canvas.resize((2400, round(H * 2400 / canvas.width)), Image.LANCZOS)
    dest = IMG / f"{oid}.jpg"
    canvas.save(dest, "JPEG", quality=80, optimize=True, progressive=True)
    return len(ims), canvas.size


def main():
    IMG.mkdir(exist_ok=True)
    briefs, options = [], []
    for b, files in BOARDS.items():
        recs = []
        for r, f in enumerate(files, 1):
            head, sentence, rec, opts = parse(b, f, r)
            if r == 1:
                briefs.append({"brief": b, "title": head.replace("Test brief ", "Brief "), "sentence": sentence})
            recs.append({"round": r, "text": rec})
            for o in opts:
                n, size = strip(o["id"])
                o.update(pieces=n, img=f"img/{o['id']}.jpg", w=size[0], h=size[1])
                options.append(o)
        briefs[-1]["recommended"] = recs
    (HERE / "options.json").write_text(json.dumps({"briefs": briefs, "options": options}, ensure_ascii=False, indent=1))
    print(len(options), "options,", sum(p.stat().st_size for p in IMG.glob("*.jpg")) // 1024, "KB of images")


if __name__ == "__main__":
    main()
