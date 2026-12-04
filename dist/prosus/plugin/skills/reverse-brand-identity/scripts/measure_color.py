#!/usr/bin/env python3
"""Colour per piece: palette (k-means in Lab), each colour's share of the frame, snapped to the brand tokens
found on the site (ΔE2000-lite = CIE76 here), co-occurring pairs, and a photo grade (brightness, contrast,
saturation, warmth).

  measure_color.py <B> [--k 6] [--tokens extra.json]   -> <B>/visual/measure/colour.json

Tokens: every colour in corpus/site/styles.json (computed colours) and the CSS custom properties / hex values in
corpus/site/css/, kept when used 2+ times. Held-out pieces are skipped.
"""
import argparse, json, os, re, sys
from collections import Counter
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import manifest as M

def srgb_to_lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    xyz = c @ np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]).T
    xyz /= np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)

def hexs(rgb): return '#%02X%02X%02X' % tuple(int(round(v)) for v in rgb)
def parse_css_colour(s):
    s = s.strip()
    m = re.match(r'#([0-9a-fA-F]{6})\b', s)
    if m: return tuple(int(m.group(1)[i:i + 2], 16) for i in (0, 2, 4))
    m = re.match(r'#([0-9a-fA-F]{3})\b', s)
    if m: return tuple(int(ch * 2, 16) for ch in m.group(1))
    m = re.match(r'rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?', s)
    if m and (m.group(4) is None or float(m.group(4)) > 0.5): return tuple(int(m.group(i)) for i in (1, 2, 3))
    return None

def site_tokens(B, extra):
    cnt = Counter()
    sj = os.path.join(B, 'corpus/site/styles.json')
    if os.path.exists(sj):
        for c, n in json.load(open(sj)).get('colours', []):
            rgb = parse_css_colour(c)
            if rgb: cnt[rgb] += n
    cssd = os.path.join(B, 'corpus/site/css')
    if os.path.isdir(cssd):
        for f in os.listdir(cssd):
            txt = open(os.path.join(cssd, f), errors='ignore').read()
            for m in re.finditer(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)', txt):
                rgb = parse_css_colour(m.group(0))
                if rgb: cnt[rgb] += 1
    toks = [{'hex': hexs(k), 'uses': n} for k, n in cnt.most_common() if n >= 2][:40]
    if extra:
        toks = [{'hex': h, 'uses': 999, 'name': n} for n, h in json.load(open(extra)).items()] + toks
    # merge near-identical tokens
    out = []
    for t in toks:
        lab = srgb_to_lab(np.array([parse_css_colour(t['hex'])], float))[0]
        if all(np.linalg.norm(lab - o['lab']) > 4 for o in out):
            out.append({**t, 'lab': lab})
    return out

def kmeans(X, k, iters=12, seed=0):
    rng = np.random.default_rng(seed)
    C = X[rng.choice(len(X), k, replace=False)]
    for _ in range(iters):
        d = ((X[:, None, :] - C[None]) ** 2).sum(-1); lab = d.argmin(1)
        for j in range(k):
            if (lab == j).any(): C[j] = X[lab == j].mean(0)
    return C, lab

def grade(rgb):
    hsv = np.array(Image.fromarray(rgb.astype(np.uint8)).convert('HSV'), float) / 255
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    return {'brightness': round(float(lum.mean() / 255), 3), 'contrast': round(float(lum.std() / 255), 3),
            'saturation': round(float(hsv[..., 1].mean()), 3),
            'warmth': round(float((rgb[..., 0].mean() - rgb[..., 2].mean()) / 255), 3)}

p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--k', type=int, default=6); p.add_argument('--tokens')
a = p.parse_args()
toks = site_tokens(a.B, a.tokens)
rows = [r for r in M.load(a.B) if not r['holdout'] and r['kind'] in ('image', 'page')]
per, pairs, tokshare = {}, Counter(), Counter()
for r in rows:
    try:
        im = Image.open(os.path.join(a.B, r['file'])).convert('RGB')
        if r['kind'] == 'page': im = im.crop((0, 0, im.width, min(im.height, im.width * 3)))
        im.thumbnail((160, 160))
    except Exception:
        continue
    rgb = np.array(im, float); X = rgb.reshape(-1, 3)
    C, lab = kmeans(X, min(a.k, len(X)))
    shares = np.bincount(lab, minlength=len(C)) / len(lab)
    labs = srgb_to_lab(C)
    pal = []
    for c, s, L in sorted(zip(C, shares, labs), key=lambda x: -x[1]):
        if s < 0.01: continue
        near = min(toks, key=lambda t: np.linalg.norm(L - t['lab'])) if toks else None
        de = float(np.linalg.norm(L - near['lab'])) if near else None
        pal.append({'hex': hexs(c), 'share': round(float(s), 3),
                    'token': near['hex'] if near and de < 10 else None, 'dE': round(de, 1) if de is not None else None})
    used = sorted({x['token'] for x in pal if x['token']})
    for t in used: tokshare[t] += 1
    for i in range(len(used)):
        for j in range(i + 1, len(used)): pairs[(used[i], used[j])] += 1
    per[r['id']] = {'palette': pal, 'tokens': used, 'on_token_share': round(sum(x['share'] for x in pal if x['token']), 3),
                    'grade': grade(rgb), 'channel': r['channel'], 'tags': r.get('tags', [])}
out = {'tokens': [{k: v for k, v in t.items() if k != 'lab'} for t in toks],
       'token_presence': {t: round(n / max(len(per), 1), 3) for t, n in tokshare.most_common()},
       'pairs': [{'a': x, 'b': y, 'pieces': n} for (x, y), n in pairs.most_common(40)],
       'pieces': per}
os.makedirs(os.path.join(a.B, 'visual/measure'), exist_ok=True)
json.dump(out, open(os.path.join(a.B, 'visual/measure/colour.json'), 'w'), indent=1)
print(f"{len(per)} pieces, {len(toks)} site tokens")
for t, s in list(out['token_presence'].items())[:12]: print(f'  {t} in {s:.0%} of pieces')
