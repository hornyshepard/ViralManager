#!/usr/bin/env python3
"""Turn a page's ?dump#still export into one SVG for DesignAgent html_to_design (live text, boxes, vector drawings).

The page writes <pre id="dump"> with {height, page, runs, boxes, svgs} (see sixteen.html). This works for any page
that marks its boxes with data-fig="box" and its drawings with svg[data-fig="svg"]; pictures are not handled here
(mareel.html uses build_static.py for its sea).

Figma import quirks handled (team memory: figma-designagent-bridge-quirks): SVG letter-spacing is dropped, so runs
on the same line are pushed apart by what tracking took away; the importer wraps text, so spaces become no-break
spaces with trailing slack; tightly tracked big lines go letter by letter.

  python3 build_static_generic.py dom.html out.html [--shift "Family=0.18"]
"""
import html as H, json, re, sys
from pathlib import Path

dom = Path(sys.argv[1]).read_text()
out = Path(sys.argv[2])
shift = {}
if '--shift' in sys.argv:
    fam, v = sys.argv[sys.argv.index('--shift') + 1].split('=')
    shift[fam] = float(v)
d = json.loads(H.unescape(re.search(r'<pre id="dump"[^>]*>(.*?)</pre>', dom, re.S).group(1)))


def esc(s):
    s = s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return ''.join(c if ord(c) < 128 else f'&#{ord(c)};' for c in s)


def colour(c):
    m = re.match(r'rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)', c or '')
    if not m:
        return None, 0
    r, g, b = (int(float(m.group(i))) for i in (1, 2, 3))
    return f'#{r:02X}{g:02X}{b:02X}', float(m.group(4)) if m.group(4) else 1.0


W, Hh = 1440, d['height']
pg, _ = colour(d['page'])
svg = [f'<rect id="page" width="{W}" height="{Hh}" fill="{pg}"/>']

# boxes, in document order (parents before children)
for k, b in enumerate(d['boxes']):
    x, y, w, h = b['r']
    fill, fa = colour(b['bg'])
    stroke, sa = colour(b['bc'])
    name = re.sub(r'[^a-z0-9-]+', '-', str(b['name']).lower()).strip('-') or f'box-{k}'
    if b.get('bTopOnly'):
        if b['bw'] and sa:
            svg.append(f'<rect id="{name}-line" x="{x}" y="{y}" width="{w}" height="{b["bw"]}" fill="{stroke}" fill-opacity="{sa:.2f}"/>')
        if not fa:
            continue
    rx = min(b['radius'], h / 2, w / 2)
    attrs = f'fill="{fill}" fill-opacity="{fa:.2f}"' if fa else 'fill="none"'
    if b['bw'] and sa and not b.get('bTopOnly'):
        bw = b['bw']
        attrs += f' stroke="{stroke}" stroke-opacity="{sa:.2f}" stroke-width="{bw}"'
        x, y, w, h, rx = x + bw / 2, y + bw / 2, w - bw, h - bw, max(0, rx - bw / 2)
    if not fa and 'stroke' not in attrs:
        continue
    svg.append(f'<rect id="{name}" x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx:.1f}" {attrs}/>')

# vector drawings, kept as vectors
for k, s in enumerate(d['svgs']):
    x, y, w, h = s['r']
    vb = s['viewBox']
    inner = re.sub(r'(<text[^>]*>)([^<]*)(</text>)', lambda m: m.group(1) + m.group(2).replace(' ', '&#160;').replace('·', '&#183;') + '&#160;' * 3 + m.group(3), s['inner'])
    svg.append(f'<svg id="drawing-{k+1}" x="{x}" y="{y}" width="{w}" height="{h}" viewBox="{vb}">{inner}</svg>')

# text: merge words into lines, then undo the tracking Figma drops
lines = []
for r in d['runs']:
    key = (r['family'], r['weight'], r['style'], r['size'], r['color'], r['op'])
    p = lines[-1] if lines else None
    if (p and not r['solo'] and not p['solo'] and p['key'] == key and abs(p['base'] - r['base']) < 1.5
            and -.12 * r['size'] <= r['x'] - (p['x'] + p['w']) < .6 * r['size']):
        gap = r['x'] - (p['x'] + p['w'])
        p['text'] += (' ' if gap > .12 * r['size'] else '') + r['text']
        p['w'] = r['x'] + r['w'] - p['x']
    else:
        lines.append({**r, 'key': key})
by = {}
for l in lines:
    by.setdefault(round(l['base']), []).append(l)
for g in by.values():
    g.sort(key=lambda l: l['x'])
    grow, end = 0.0, -1e9
    for l in g:
        if l['x'] - end > l['size']:
            grow = 0.0
        end = l['x'] + l['w']
        l['x'] += grow
        ls = 0.0 if l['ls'] == 'normal' else float(l['ls'].replace('px', ''))
        grow += -ls * len(l['text'])

NB = '&#160;'
for k, l in enumerate(lines):
    c, a = colour(l['color'])
    a *= l['op']
    base = l['base'] + shift.get(l['family'], 0) * l['size']
    name = re.sub(r'[^a-z0-9]+', '-', l['text'].lower())[:28].strip('-') or f'text-{k}'
    style = ' font-style="italic"' if l['style'] == 'italic' else ''
    op = f' fill-opacity="{a:.2f}"' if a < .995 else ''
    body = esc(l['text']).replace(' ', NB) + ('' if l['solo'] else NB * 3)
    svg.append(f'<text id="{name}" x="{l["x"]:.1f}" y="{base:.1f}" font-family="{l["family"]}" font-weight="{l["weight"]}"{style} '
               f'font-size="{l["size"]:.1f}" fill="{c}"{op}>{body}</text>')

doc = f'<div style="line-height:0"><svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{Hh}" viewBox="0 0 {W} {Hh}">' + ''.join(svg) + '</svg></div>'
out.write_text(doc)
print(f'{len(lines)} text layers, {len(d["boxes"])} boxes, {len(d["svgs"])} drawings, height {Hh}, {len(doc)/1e3:.0f} kB -> {out}')
