"""The ceramic tiles of the places' preview (vetto-design, 15 Oct 2026; the owner: "the patterns in Downloads, saturation
to 0, the shader on top"). Makes engine/public/brand/art/tiles/tile-01.webp ... tile-13.webp from the originals.

Only the saturation changes: each tile becomes true grey (its luma, ITU-R 601), with no change to contrast or
brightness. A tile with transparent edges is first laid on a neutral grey of its own average, so the specks do not
show as a frame. Then it is scaled down to 720 px on its long side (never up) and saved as WebP, quality 80, or a
little lower (down to 64) when a busy tile would weigh more than 80 KB.
The originals are read, never changed, and stay out of git. Repeatable:

  python3 engine/scripts/tiles-gray.py [source dir, default ~/Downloads/patterns] [out dir]

The order is the originals' file names, sorted; tile-NN keeps that order (the map of rows to tiles is in
engine/lib/html.js, PREVIEWS).
"""
import os
import sys

from PIL import Image, ImageStat

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Downloads/patterns')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'brand', 'art', 'tiles')
LONG, QUALITY, MIN_QUALITY, MAX_BYTES = 720, 80, 64, 80 * 1024

os.makedirs(OUT, exist_ok=True)
files = sorted(f for f in os.listdir(SRC) if f.lower().endswith('.webp'))
total = 0
for n, name in enumerate(files, 1):
    im = Image.open(os.path.join(SRC, name))
    if im.mode in ('RGBA', 'LA') or 'transparency' in im.info:
        rgba = im.convert('RGBA')
        mean = round(ImageStat.Stat(rgba.convert('L'), mask=rgba.getchannel('A')).mean[0])
        base = Image.new('RGBA', rgba.size, (mean, mean, mean, 255))
        base.alpha_composite(rgba)
        im = base
    gray = im.convert('RGB').convert('L')  # saturation 0: the luma of each pixel, nothing else
    scale = min(1, LONG / max(gray.size))
    if scale < 1:
        gray = gray.resize((round(gray.width * scale), round(gray.height * scale)), Image.LANCZOS)
    out = os.path.join(OUT, f'tile-{n:02d}.webp')
    q = QUALITY
    while True:
        gray.save(out, 'WEBP', quality=q, method=6)
        size = os.path.getsize(out)
        if size <= MAX_BYTES or q <= MIN_QUALITY:
            break
        q -= 4
    total += size
    print(f'tile-{n:02d}.webp  {gray.width}x{gray.height}  {size // 1024} KB  q{q}  luma {ImageStat.Stat(gray).mean[0]:.0f}  from {name}')
print(f'{len(files)} tiles, {total // 1024} KB in all')
