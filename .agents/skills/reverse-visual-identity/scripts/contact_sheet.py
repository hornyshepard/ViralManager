#!/usr/bin/env python3
"""Contact sheets for the vision agents: 20 pieces per sheet (5 x 4), the id under each, grouped.

  contact_sheet.py <B> --group channel|month|kind|template|era|none [--tag photo] [--kind image] [--per 20]
                       [--ids ig-0001,ig-0002] [--all]

Held-out pieces are left out unless --all. Static pieces only (images and site pages). Sheets go to corpus/sheets/.
"""
import argparse, os, sys
from collections import defaultdict
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import manifest as M

p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--group', default='channel')
p.add_argument('--tag'); p.add_argument('--kind'); p.add_argument('--source'); p.add_argument('--per', type=int, default=20)
p.add_argument('--ids'); p.add_argument('--all', action='store_true'); p.add_argument('--cell', type=int, default=360)
a = p.parse_args()
rows = M.load(a.B)
pool = M.visible(rows, a)
if a.ids:
    want = a.ids.split(','); pool = [r for r in rows if r['id'] in want]
pieces = []
for r in pool:
    if r['kind'] in ('image', 'page'):
        pieces.append((r, r['file']))
def key(r):
    g = a.group
    if g == 'month': return (r.get('date') or 'nodate')[:7]
    if g == 'template': return next((t[9:] for t in r.get('tags', []) if t.startswith('template:')), 'none')
    if g == 'none': return 'all'
    return str(r.get(g) or 'none')
groups = defaultdict(list)
for r, f in sorted(pieces, key=lambda x: x[0].get('date') or ''):
    groups[key(r)].append((r, f))
try:
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 18)
except Exception:
    font = ImageFont.load_default()
C = a.cell; cols = 5; label = 26
outdir = os.path.join(a.B, 'corpus', 'sheets'); os.makedirs(outdir, exist_ok=True)
made = []
for g, items in groups.items():
    for n in range(0, len(items), a.per):
        chunk = items[n:n + a.per]; rws = (len(chunk) + cols - 1) // cols
        sheet = Image.new('RGB', (cols * C, rws * (C + label)), (128, 128, 128))
        d = ImageDraw.Draw(sheet)
        for i, (r, f) in enumerate(chunk):
            try:
                im = Image.open(os.path.join(a.B, f)).convert('RGB')
                if r['kind'] == 'page':
                    im = im.crop((0, 0, im.width, min(im.height, int(im.width * 1.6))))
                im.thumbnail((C - 8, C - 8))
            except Exception:
                continue
            x, y = (i % cols) * C, (i // cols) * (C + label)
            sheet.paste(im, (x + (C - im.width) // 2, y + (C - im.height) // 2))
            d.rectangle([x, y + C, x + C, y + C + label], fill=(255, 255, 255))
            d.text((x + 6, y + C + 3), f"{r['id']}  {r.get('format') or ''}  {(r.get('date') or '')[:7]}", fill=(0, 0, 0), font=font)
        safe = ''.join(ch if ch.isalnum() or ch in '-_.' else '_' for ch in g)
        prefix = 'ids-' + __import__('hashlib').sha1(a.ids.encode()).hexdigest()[:6] if a.ids else ('tag-' + a.tag.replace(':', '_') if a.tag else a.group)
        fn = os.path.join(outdir, f"{prefix}-{safe}-{n // a.per + 1:02d}.jpg")
        sheet.save(fn, quality=85); made.append(fn)
print('\n'.join(made)); print(f'{len(made)} sheets')
