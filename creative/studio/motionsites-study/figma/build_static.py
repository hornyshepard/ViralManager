#!/usr/bin/env python3
"""Build the static Figma copy of mareel.html as one SVG page (live text in the real fonts, sea frames as pictures).

Inputs (made by headless Chrome from mareel.html, see README in this folder):
  dump.json  every line of text with its font and position, and the boxes the page draws  (mareel.html?dump#still)
  bare.png   the page with only the sea canvases visible, 1440 wide                        (mareel.html?bare#still)
  rects.json the sea windows (hero, bento windows, close)
Output: mareel-static.html (a 1440 px wide SVG wrapped for DesignAgent html_to_design).

Figma import quirks handled here (team memory: figma-designagent-bridge-quirks):
- SVG letter-spacing is dropped, so lines with tight tracking are shifted to keep mixed runs apart, and the two
  very tight headlines are set letter by letter at their browser positions.
- The importer measures text boxes too narrow and wraps them, so every space is a no-break space plus trailing slack.
- clipPath does not clip, so the rounded sea windows are PNGs with transparent corners.
"""
import base64, io, json, re, sys
from pathlib import Path
from PIL import Image, ImageDraw

src = Path(sys.argv[1])
out = Path(sys.argv[2])
d = json.loads((src / 'dump.json').read_text())
rects = json.loads((src / 'rects.json').read_text())
bare = Image.open(src / 'bare.png').convert('RGB')

SEA0, SEA1, SEA2, FOAM, GLOW = '#050F16', '#0A1C27', '#11293A', '#EEF4F0', '#63F5CC'
HAIR = 'rgba(238,244,240,.14)'


def esc(s):
    s = s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return ''.join(c if ord(c) < 128 else f'&#{ord(c)};' for c in s)


def colour(c):
    m = re.match(r'rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)', c)
    r, g, b = (int(float(m.group(i))) for i in (1, 2, 3))
    a = float(m.group(4)) if m.group(4) else 1.0
    return f'#{r:02X}{g:02X}{b:02X}', a


def picture(box, radius, name):
    x, y, w, h = box
    im = bare.crop((x, y, x + w, y + h)).convert('RGBA')
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    im.putalpha(mask)
    buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
    data = base64.b64encode(buf.getvalue()).decode()
    return f'<image id="{name}" x="{x}" y="{y}" width="{w}" height="{h}" href="data:image/png;base64,{data}"/>'


# ---- merge the browser's runs into lines -------------------------------------------------------------------
runs = d['runs']
lines = []
for r in runs:
    key = (r['family'], r['weight'], r['style'], r['size'], r['color'], r['op'])
    prev = lines[-1] if lines else None
    if (prev and not r['solo'] and not prev['solo'] and prev['key'] == key and abs(prev['base'] - r['base']) < 1.5
            and -.12 * r['size'] <= r['x'] - (prev['x'] + prev['w']) < .6 * r['size']):
        gap = r['x'] - (prev['x'] + prev['w'])
        prev['text'] += (' ' if gap > .12 * r['size'] else '') + r['text']
        prev['w'] = r['x'] + r['w'] - prev['x']
    else:
        lines.append({**r, 'key': key})

# Tracking that Figma will drop: push later runs on the same baseline right by what the earlier runs grow.
def ls_px(l):
    v = l['ls']
    return 0.0 if v == 'normal' else float(v.replace('px', ''))

by_base = {}
for l in lines:
    by_base.setdefault(round(l['base']), []).append(l)
for group in by_base.values():
    group.sort(key=lambda l: l['x'])
    grow, end = 0.0, -1e9
    for l in group:
        if l['solo']:
            continue
        if l['x'] - end > l['size']:          # a new column, not the rest of the same line
            grow = 0.0
        elif end > 0 and l['size'] > 30:
            grow += .2 * l['size']            # Figma draws big Bricolage wider (no optical size): keep the word space
        end = l['x'] + l['w']
        l['x'] += grow
        grow += -ls_px(l) * len(l['text'])

# ---- boxes ------------------------------------------------------------------------------------------------
B = d['boxes']
svg = []
H = max(l['base'] for l in lines) + 60
svg.append(f'<rect id="page" width="1440" height="{H:.0f}" fill="{SEA0}"/>')

wins = [r for r in rects if r[0] != '.bento']
for sel, x, y, w, h in wins:
    name = {'.hero-in': 'sea-hero', '.close-in': 'sea-close'}.get(sel, f'sea-window-{x}-{y}')
    if sel == '.close-in':
        svg.append(f'<rect id="close-ground" x="{x}" y="{y}" width="{w}" height="{h}" rx="28" fill="{SEA1}"/>')
    svg.append(picture((x, y, w, h), 28 if sel != '[data-win]' else 22, name))
    if sel == '.hero-in':
        svg.append('<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">'
                   '<stop offset="0" stop-color="#050F16" stop-opacity=".35"/><stop offset=".3" stop-color="#050F16" stop-opacity="0"/>'
                   '<stop offset=".55" stop-color="#050F16" stop-opacity="0"/><stop offset="1" stop-color="#050F16" stop-opacity=".7"/></linearGradient></defs>')
        svg.append(f'<rect id="hero-shade" x="{x}" y="{y}" width="{w}" height="{h}" rx="28" fill="url(#shade)"/>')

for i, (x, y, w, h) in enumerate(B['.capsule']):
    svg.append(f'<rect id="nav-capsule" x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="#050F16" fill-opacity=".42" stroke="#EEF4F0" stroke-opacity=".14"/>')
for x, y, w, h in B['.capsule a.book']:
    svg.append(f'<rect id="nav-book" x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{FOAM}"/>')
for k, (x, y, w, h) in enumerate(B['.pill']):
    svg.append(f'<rect id="cta-{k+1}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{FOAM}"/>')
for k, (x, y, w, h) in enumerate(B['.pill i']):
    cx, cy = x + w / 2, y + h / 2
    svg.append(f'<circle id="cta-{k+1}-circle" cx="{cx}" cy="{cy}" r="{w/2}" fill="{SEA1}"/>')
    svg.append(f'<path id="cta-{k+1}-arrow" d="M{cx-6} {cy}h12M{cx+1} {cy-5}l5 5-5 5" stroke="{GLOW}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
for k, (x, y, w, h) in enumerate(B['.cell.solid']):
    svg.append(f'<rect id="card-{k+1}" x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="{SEA1}" stroke="#EEF4F0" stroke-opacity=".14"/>')
for k, (x, y, w, h) in enumerate(B['.num']):
    svg.append(f'<circle id="step-{k+1}-ring" cx="{x+w/2}" cy="{y+h/2}" r="{w/2-.5}" fill="none" stroke="#EEF4F0" stroke-opacity=".4"/>')
for x, y, w, h in B['.table-wrap']:
    svg.append(f'<rect id="forecast-table" x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="{SEA1}" stroke="#EEF4F0" stroke-opacity=".14"/>')
    tx, tw = x, w
for k, (x, y, w, h) in enumerate(B['tbody tr']):
    svg.append(f'<rect id="row-{k+1}-line" x="{tx}" y="{y}" width="{tw}" height="1" fill="#EEF4F0" fill-opacity=".14"/>')
for k, (x, y, w, h) in enumerate(B['.bar']):
    svg.append(f'<rect id="glow-bar-{k+1}" x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="{SEA2}"/>')
for k, (x, y, w, h) in enumerate(B['.bar span']):
    svg.append(f'<rect id="glow-chance-{k+1}" x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="{GLOW}"/>')
for k, (x, y, w, h) in enumerate(B['.plan']):
    pick = k == 1
    svg.append(f'<rect id="plan-{k+1}" x="{x}" y="{y}" width="{w}" height="{h}" rx="26" fill="{SEA1}" fill-opacity=".72" '
               f'stroke="{GLOW if pick else FOAM}" stroke-opacity="{.55 if pick else .2}"/>')
for k, (x, y, w, h) in enumerate(B['.plan a']):
    if k == 1:
        svg.append(f'<rect id="plan-{k+1}-button" x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{FOAM}"/>')
    else:
        svg.append(f'<rect id="plan-{k+1}-button" x="{x+.5}" y="{y+.5}" width="{w-1}" height="{h-1}" rx="{h/2}" fill="none" stroke="#EEF4F0" stroke-opacity=".3"/>')
for k, (x, y, w, h) in enumerate(B['.eyebrow']):
    svg.append(f'<circle id="eyebrow-dot-{k+1}" cx="{x+3}" cy="{y+h/2}" r="3" fill="{GLOW}"/>')
for k, (x, y, w, h) in enumerate(B['.plan li']):
    svg.append(f'<circle id="list-dot-{k+1}" cx="{x+3}" cy="{y+11}" r="3" fill="{GLOW}"/>')

# ---- text -------------------------------------------------------------------------------------------------
NB = '&#160;'
for k, l in enumerate(lines):
    hexc, a = colour(l['color'])
    a *= l['op']
    t = l['text'].upper() if l.get('upper') else l['text']
    body = esc(t).replace(' ', NB)
    slack = '' if l['solo'] else NB * 3
    style = ' font-style="italic"' if l['style'] == 'italic' else ''
    op = f' fill-opacity="{a:.2f}"' if a < .995 else ''
    name = re.sub(r'[^a-z0-9]+', '-', t.lower())[:28].strip('-') or f'text-{k}'
    if l['family'] == 'Newsreader':
        l['base'] += .18 * l['size']          # Figma sets Newsreader about 0.18 em higher than the browser does
    svg.append(f'<text id="{name}" x="{l["x"]:.1f}" y="{l["base"]:.1f}" font-family="{l["family"]}" font-weight="{l["weight"]}"{style} '
               f'font-size="{l["size"]:.1f}" fill="{hexc}"{op}>{body}{slack}</text>')

doc = (f'<div style="line-height:0"><svg xmlns="http://www.w3.org/2000/svg" width="1440" height="{H:.0f}" viewBox="0 0 1440 {H:.0f}">'
       + ''.join(svg) + '</svg></div>')
out.write_text(doc)
print(f'{len(lines)} text layers, height {H:.0f}, {len(doc)/1e6:.2f} MB -> {out}')
