# Renders TikTok-style caption overlays (black TikTok Sans Bold on white rounded boxes), 1080x1920 transparent PNGs.
import sys, json
from PIL import Image, ImageDraw, ImageFont
FONT = '/Users/dumitrubabara/Downloads/ViralManager/engine/public/fonts/TikTokSans-Bold.ttf'
SIZE, PADX, PADY, R, LH = 50, 22, 9, 14, 68
font = ImageFont.truetype(FONT, SIZE)
def render(lines, top, path):
    im = Image.new('RGBA', (1080, 1920), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    boxes = []
    for i, ln in enumerate(lines):
        l, t, r, b = d.textbbox((0, 0), ln, font=font)
        w = r - l
        x0 = 540 - w / 2 - PADX; x1 = 540 + w / 2 + PADX
        y0 = top + i * LH; y1 = y0 + LH
        boxes.append((x0, y0, x1, y1, ln, l, w))
    for (x0, y0, x1, y1, *_ ) in boxes:
        d.rounded_rectangle((x0, y0 - (2 if y0 > top else 0), x1, y1 + 2), radius=R, fill=(255, 255, 255, 255))
    for (x0, y0, x1, y1, ln, l, w) in boxes:
        # vertical centring on the cap-height + x-height block
        asc, desc = font.getmetrics()
        ty = y0 + (LH - (asc + desc)) / 2 + 2
        d.text((540 - w / 2 - l, ty), ln, font=font, fill=(18, 18, 18, 255))
    im.save(path)
    xs = [b[0] for b in boxes] + [b[2] for b in boxes]
    return dict(path=path, x=[round(min(xs)), round(max(xs))], y=[top, top + LH * len(lines)])
spec = json.load(open(sys.argv[1]))
print(json.dumps([render(c['lines'], c['top'], c['path']) for c in spec], indent=0))
