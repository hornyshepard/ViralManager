#!/usr/bin/env python3
"""The blind proof for reverse-brand-identity (look).

  proof_compare.py <B> --briefs [--n 6]   pick held-out designed pieces, write proof/brief-<id>.json (content only:
                                          words from OCR, format, size, caption) and cut-out picture hints
  proof_compare.py <B>                    compare each rebuild-<id>.png with the original: palette distance (Lab),
                                          layout distance (text boxes), pixel similarity on a small grey version
  proof_compare.py <B> --pairs            write proof/pairs/pair-NN-A.jpg / -B.jpg in random order (+ key file)
  proof_compare.py <B> --score            read proof/judge.json, reveal, write proof/result.md

The judge's pass mark: right on no more than 60% of pairs.
"""
import argparse, json, os, random, subprocess, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import manifest as M
ROOT = os.path.abspath(os.path.expanduser(os.environ.get('VETTO_HOME') or '~/Vetto'))   # your work folder
OCR = os.path.join(ROOT, 'external/design-tools/scripts/ocr.swift')

p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--briefs', action='store_true')
p.add_argument('--pairs', action='store_true'); p.add_argument('--score', action='store_true')
p.add_argument('--n', type=int, default=6); p.add_argument('--seed', type=int, default=11)
a = p.parse_args()
P = os.path.join(a.B, 'visual', 'proof'); os.makedirs(P, exist_ok=True)
rows = {r['id']: r for r in M.load(a.B)}

def ocr(fp):
    out = subprocess.run(['swift', OCR, fp], capture_output=True, text=True).stdout
    return [json.loads(l) for l in out.splitlines() if l.startswith('{')]

if a.briefs:
    held = [r for r in rows.values() if r['holdout'] and r['kind'] == 'image' and r['owner'] in ('brand', 'agency')]
    random.Random(a.seed).shuffle(held)
    made = 0
    for r in held:
        fp = os.path.join(a.B, r['file'])
        boxes = [b for b in ocr(fp) if b.get('conf', 1) > 0.4]
        brief = {'id': r['id'], 'format': r.get('format'), 'w': r['w'], 'h': r['h'], 'channel': r['channel'],
                 'words': [b['text'] for b in sorted(boxes, key=lambda b: (b['y'], b['x']))],
                 'caption': r.get('text'), 'job': 'fill in: what this piece does (say it in one line without looking at the layout)',
                 'picture': 'The person preparing the proof describes the photo or illustration content here in words, '
                            'or saves a cut-out to proof/cutout-<id>.png. Never the layout, colours or type.'}
        json.dump(brief, open(os.path.join(P, f"brief-{r['id']}.json"), 'w'), indent=1, ensure_ascii=False)
        made += 1
        if made >= a.n: break
    print(f'{made} briefs in {P}. Fill "job" and "picture" by looking ONLY at the content, then run the reconstructor.')
    sys.exit()

def lab(img):
    x = np.asarray(img.convert('RGB').resize((64, 64)), float) / 255
    x = np.where(x > 0.04045, ((x + 0.055) / 1.055) ** 2.4, x / 12.92)
    xyz = x @ np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]).T / np.array([0.95047, 1, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1).reshape(-1, 3)

def palette_distance(i1, i2):
    """Mean distance from each pixel colour of one image to the nearest of the other's 8 main colours, both ways."""
    def main(L):
        q = (L // 8).astype(int); keys, counts = np.unique(q, axis=0, return_counts=True)
        return keys[np.argsort(-counts)[:8]] * 8 + 4
    L1, L2 = lab(i1), lab(i2); C1, C2 = main(L1), main(L2)
    d12 = np.min(np.linalg.norm(L1[:, None] - C2[None], axis=-1), 1).mean()
    d21 = np.min(np.linalg.norm(L2[:, None] - C1[None], axis=-1), 1).mean()
    return round(float((d12 + d21) / 2), 1)

def box_mask(fp, w, h, n=48):
    m = np.zeros((n, n))
    for b in ocr(fp):
        x0, y0 = int(b['x'] / w * n), int(b['y'] / h * n); x1, y1 = int((b['x'] + b['w']) / w * n) + 1, int((b['y'] + b['h']) / h * n) + 1
        m[max(0, y0):y1, max(0, x0):x1] = 1
    return m

def grey_sim(i1, i2):
    g1 = np.asarray(i1.convert('L').resize((48, 60)), float); g2 = np.asarray(i2.convert('L').resize((48, 60)), float)
    g1 = (g1 - g1.mean()) / (g1.std() + 1e-6); g2 = (g2 - g2.mean()) / (g2.std() + 1e-6)
    return round(float((g1 * g2).mean()), 3)

rebuilds = sorted(f for f in os.listdir(P) if f.startswith('rebuild-') and f.endswith('.png'))
pairs = [(f[8:-4], os.path.join(P, f)) for f in rebuilds if f[8:-4] in rows]

if a.pairs:
    os.makedirs(os.path.join(P, 'pairs'), exist_ok=True)
    key = {}; rnd = random.Random(a.seed)
    for n, (rid, rb) in enumerate(pairs, 1):
        orig = Image.open(os.path.join(a.B, rows[rid]['file'])).convert('RGB')
        reb = Image.open(rb).convert('RGB').resize(orig.size)
        first_real = rnd.random() < 0.5
        (orig if first_real else reb).save(os.path.join(P, 'pairs', f'pair-{n:02d}-A.jpg'), quality=90)
        (reb if first_real else orig).save(os.path.join(P, 'pairs', f'pair-{n:02d}-B.jpg'), quality=90)
        key[f'{n:02d}'] = {'id': rid, 'original': 'A' if first_real else 'B'}
    json.dump(key, open(os.path.join(P, '.pairs-key.json'), 'w'), indent=1)   # the judge must not read this
    print(f'{len(key)} pairs in {P}/pairs. Give the judge only that folder.')
    sys.exit()

if a.score:
    key = json.load(open(os.path.join(P, '.pairs-key.json')))
    judge = json.load(open(os.path.join(P, 'judge.json')))
    right = 0; lines = ['# Blind proof result', '', '| pair | piece | judge picked | right? | confidence | reasons |', '|---|---|---|---|---|---|']
    for j in judge:
        k = key.get(str(j['pair']).zfill(2))
        if not k: continue
        ok = j['pick'] == k['original']; right += ok
        lines.append(f"| {j['pair']} | {k['id']} | {j['pick']} | {'yes' if ok else 'no'} | {j.get('confidence')} | {(j.get('reasons') if isinstance(j.get('reasons'), str) else '; '.join(j.get('reasons', []))).replace('|', '/')[:200]} |")
    share = right / max(len(judge), 1)
    lines += ['', f'Judge right on {right} of {len(judge)} pairs ({share:.0%}). Pass mark: 60% or less.',
              '**PASS**: the rebuilds pass as the brand\'s own work.' if share <= 0.6 else
              '**FAIL**: send the attributes named in the reasons back to their measurers.']
    open(os.path.join(P, 'result.md'), 'w').write('\n'.join(lines) + '\n')
    print('\n'.join(lines[-3:]))
    sys.exit()

res = []
for rid, rb in pairs:
    of = os.path.join(a.B, rows[rid]['file']); orig = Image.open(of); reb = Image.open(rb).resize(orig.size)
    reb_fp = rb
    m1, m2 = box_mask(of, orig.width, orig.height), box_mask(reb_fp, orig.width, orig.height)
    inter, uni = (m1 * m2).sum(), ((m1 + m2) > 0).sum()
    res.append({'id': rid, 'palette_dE': palette_distance(orig, reb), 'text_box_iou': round(float(inter / uni), 3) if uni else None,
                'grey_similarity': grey_sim(orig, reb)})
for r in res:
    r['verdict'] = 'close' if r['palette_dE'] < 8 and (r['text_box_iou'] or 0) > 0.45 else 'check'
json.dump(res, open(os.path.join(P, 'compare.json'), 'w'), indent=1)
for r in res: print(r)
print('palette_dE under ~8 = same colour world; text_box_iou over ~0.45 = same layout; grey_similarity over ~0.5 = similar structure.')
