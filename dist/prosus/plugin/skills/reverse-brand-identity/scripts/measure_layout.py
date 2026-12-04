#!/usr/bin/env python3
"""Layout per piece from the words' boxes (macOS Vision OCR): how much of the frame holds text, margins in % of
the frame, alignment, where the text sits (thirds), number of blocks and lines, hierarchy ratio (tallest line /
shortest line), words per line.

  measure_layout.py <B> [--ocr]     (--ocr runs external/design-tools/scripts/ocr.swift on pieces not read yet)
  -> <B>/visual/measure/ocr.jsonl (cached) and layout.json (per piece + medians per channel and template)
The OCR text also feeds reverse-brand-identity's words part (text inside pictures).
"""
import argparse, json, os, statistics as st, subprocess, sys
from collections import defaultdict
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import manifest as M
ROOT = os.path.abspath(os.path.expanduser(os.environ.get('VETTO_HOME') or '~/Vetto'))   # your work folder
OCR = os.path.join(ROOT, 'external/design-tools/scripts/ocr.swift')

p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--ocr', action='store_true'); p.add_argument('--all', action='store_true')
a = p.parse_args()
rows = M.load(a.B)
cache = os.path.join(a.B, 'visual/measure/ocr.jsonl')
os.makedirs(os.path.dirname(cache), exist_ok=True)
have = defaultdict(list)
if os.path.exists(cache):
    for l in open(cache):
        j = json.loads(l); have[j['id']].append(j)
pieces = [r for r in rows if r['kind'] == 'image' and (a.all or not r['holdout'])]
todo = [r for r in pieces if r['id'] not in have]
if a.ocr and todo:
    with open(cache, 'a') as fh:
        for i in range(0, len(todo), 25):
            batch = todo[i:i + 25]
            files = [os.path.join(a.B, r['file']) for r in batch]
            out = subprocess.run(['swift', OCR, *files], capture_output=True, text=True).stdout
            byname = {os.path.basename(f): r['id'] for f, r in zip(files, batch)}
            seen = set()
            for l in out.splitlines():
                try: j = json.loads(l)
                except Exception: continue
                rid = byname.get(j['file'])
                if not rid: continue
                j['id'] = rid; have[rid].append(j); seen.add(rid); fh.write(json.dumps(j, ensure_ascii=False) + '\n')
            for r in batch:
                if r['id'] not in seen:
                    fh.write(json.dumps({'id': r['id'], 'text': '', 'none': True}) + '\n'); have[r['id']].append({'none': True})
            print(f'ocr {min(i + 25, len(todo))}/{len(todo)}')
elif todo:
    print(f'{len(todo)} pieces not read yet: run with --ocr')

def q(xs, p):
    xs = sorted(xs); return round(xs[min(len(xs) - 1, int(p * len(xs)))], 3) if xs else None

per = {}
for r in pieces:
    boxes = [b for b in have.get(r['id'], []) if not b.get('none') and b.get('text', '').strip() and b.get('conf', 1) > 0.3]
    W, H = r.get('w'), r.get('h')
    if not W or not H: continue
    if not boxes:
        per[r['id']] = {'text_area': 0, 'blocks': 0}; continue
    area = sum(b['w'] * b['h'] for b in boxes) / (W * H)
    left = min(b['x'] for b in boxes) / W; right = 1 - max(b['x'] + b['w'] for b in boxes) / W
    top = min(b['y'] for b in boxes) / H; bottom = 1 - max(b['y'] + b['h'] for b in boxes) / H
    hs = [b['h'] for b in boxes]
    # alignment: compare spread of left edges, centres, right edges
    L = [b['x'] / W for b in boxes]; Cc = [(b['x'] + b['w'] / 2) / W for b in boxes]; R = [(b['x'] + b['w']) / W for b in boxes]
    spread = {k: (st.pstdev(v) if len(v) > 1 else 0) for k, v in [('left', L), ('centre', Cc), ('right', R)]}
    align = min(spread, key=spread.get) if len(boxes) > 1 else ('centre' if abs(Cc[0] - 0.5) < 0.08 else 'left' if L[0] < 0.4 else 'right')
    cy = sum((b['y'] + b['h'] / 2) * b['w'] * b['h'] for b in boxes) / sum(b['w'] * b['h'] for b in boxes) / H
    words = [len(b['text'].split()) for b in boxes]
    per[r['id']] = {'text_area': round(area, 3), 'blocks': len(boxes), 'margins': {'left': round(left, 3), 'right': round(right, 3), 'top': round(top, 3), 'bottom': round(bottom, 3)},
                    'align': align, 'text_centre_y': round(cy, 3), 'third': 'top' if cy < 1 / 3 else 'middle' if cy < 2 / 3 else 'bottom',
                    'hierarchy_ratio': round(max(hs) / max(min(hs), 1), 2), 'tallest_line_of_height': round(max(hs) / H, 3),
                    'words_per_line_median': st.median(words), 'words': sum(words), 'channel': r['channel'], 'format': r.get('format'),
                    'template': next((t[9:] for t in r.get('tags', []) if t.startswith('template:')), None),
                    'text': ' / '.join(b['text'] for b in sorted(boxes, key=lambda b: (b['y'], b['x'])))[:400]}
groups = defaultdict(list)
for rid, v in per.items():
    if v.get('blocks'):
        groups[f"channel:{v['channel']}"].append(v); groups[f"format:{v.get('format')}"].append(v)
        if v.get('template'): groups[f"template:{v['template']}"].append(v)
summary = {}
for g, vs in groups.items():
    summary[g] = {'n': len(vs), 'with_text': len(vs),
                  'text_area_p10_50_90': [q([v['text_area'] for v in vs], x) for x in (.1, .5, .9)],
                  'margin_left_p10_50_90': [q([v['margins']['left'] for v in vs], x) for x in (.1, .5, .9)],
                  'margin_top_p10_50_90': [q([v['margins']['top'] for v in vs], x) for x in (.1, .5, .9)],
                  'margin_bottom_p10_50_90': [q([v['margins']['bottom'] for v in vs], x) for x in (.1, .5, .9)],
                  'align': dict(__import__('collections').Counter(v['align'] for v in vs)),
                  'third': dict(__import__('collections').Counter(v['third'] for v in vs)),
                  'hierarchy_ratio_median': q([v['hierarchy_ratio'] for v in vs], .5),
                  'tallest_line_of_height_median': q([v['tallest_line_of_height'] for v in vs], .5),
                  'words_median': q([v['words'] for v in vs], .5)}
nt = sum(1 for v in per.values() if not v.get('blocks'))
json.dump({'no_text_pieces': nt, 'summary': summary, 'pieces': per}, open(os.path.join(a.B, 'visual/measure/layout.json'), 'w'), indent=1, ensure_ascii=False)
print(f'{len(per)} pieces measured, {nt} without text')
for g, s in sorted(summary.items()): print(f"  {g:28} n={s['n']:3} text area {s['text_area_p10_50_90']} left margin {s['margin_left_p10_50_90']} align {s['align']}")
