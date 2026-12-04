#!/usr/bin/env python3
"""A style fingerprint of the brand's voice, and a distance for any new text.

  stylometry.py <B> --build                          profile per surface from non-held-out brand units
  stylometry.py <B> --surface caption --text "..."   distance of one text + which features are off
  stylometry.py <B> --surface caption --file x.jsonl (units with "text"; adds "style" to each, prints a table)

Features: rates of the brand's 50 most frequent words, punctuation (! ? , . … — : emoji # @), mean sentence
length, mean word length, CAPS share, line breaks. Distance = mean |z| over features (Burrows' Delta). The profile
also stores the distances of the brand's own held-out texts, so a new text gets a percentile: under the brand's
own p90 = sounds like them.
"""
import argparse, json, math, os, re, statistics as st, sys
from collections import Counter
WORD = re.compile(r"[A-Za-zÀ-ÿ0-9']+"); EMOJI = re.compile('[\U0001F000-\U0001FAFF☀-➿⬀-⯿]')
PUN = {'excl': r'!', 'quest': r'\?', 'comma': r',', 'period': r'\.(?!\.)', 'ellipsis': r'…|\.\.\.', 'dash': r'—|–', 'colon': r':', 'emoji': EMOJI.pattern, 'hash': r'#\w', 'at': r'@\w'}

def feats(t, vocab):
    w = [x.lower() for x in WORD.findall(t)]; n = max(len(w), 1); c = Counter(w)
    ss = [s for s in re.split(r'(?<=[.!?…])\s+|\n+', t) if WORD.search(s)] or [t]
    f = {f'w:{v}': c[v] / n * 100 for v in vocab}
    f.update({f'p:{k}': len(re.findall(pat, t)) / n * 100 for k, pat in PUN.items()})
    f['sent_len'] = n / len(ss); f['word_len'] = sum(map(len, w)) / n if w else 0
    f['caps'] = sum(1 for x in WORD.findall(t) if len(x) > 1 and x.isupper()) / n * 100; f['breaks'] = t.count('\n')
    return f

def delta(f, prof):
    # floor on the spread, so a feature the brand almost never varies cannot dominate (z capped at 6)
    zs = {k: max(-6, min(6, (f[k] - m) / max(s, 0.25 * abs(m), 0.5))) for k, (m, s) in prof['stats'].items()}
    return sum(abs(z) for z in zs.values()) / max(len(zs), 1), sorted(zs.items(), key=lambda kv: -abs(kv[1]))[:5]

p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--build', action='store_true'); p.add_argument('--surface')
p.add_argument('--text'); p.add_argument('--file'); a = p.parse_args()
C = os.path.join(a.B, 'copy'); PF = os.path.join(C, 'measure', 'style-profile.json')
units = [json.loads(l) for l in open(os.path.join(C, 'corpus.jsonl')) if l.strip()]
brand = [u for u in units if u.get('speaker') == 'brand' and len(WORD.findall(u['text'])) >= 3]

if a.build:
    prof = {}
    for surf in sorted({u['surface'] for u in brand}) + ['all']:
        tr = [u for u in brand if not u['holdout'] and (surf == 'all' or u['surface'] == surf)]
        ho = [u for u in brand if u['holdout'] and (surf == 'all' or u['surface'] == surf)]
        if len(tr) < 8: continue
        vocab = [w for w, _ in Counter(x.lower() for u in tr for x in WORD.findall(u['text'])).most_common(50)]
        F = [feats(u['text'], vocab) for u in tr]
        stats = {k: (st.mean(f[k] for f in F), st.pstdev([f[k] for f in F])) for k in F[0]}
        pr = {'vocab': vocab, 'stats': stats, 'n': len(tr)}
        own = sorted(delta(feats(u['text'], vocab), pr)[0] for u in (ho or tr[:20]))
        pr['own_deltas'] = own; pr['own_p50'] = own[len(own) // 2]; pr['own_p90'] = own[min(len(own) - 1, int(len(own) * .9))]
        prof[surf] = pr
        print(f'{surf:16} n={len(tr):4} own texts: median distance {pr["own_p50"]:.2f}, p90 {pr["own_p90"]:.2f} ({"held-out" if ho else "training sample"})')
    os.makedirs(os.path.dirname(PF), exist_ok=True); json.dump(prof, open(PF, 'w'), indent=1, ensure_ascii=False); sys.exit()

prof = json.load(open(PF))
pr = prof.get(a.surface) or prof['all']
def judge(t):
    d, off = delta(feats(t, pr['vocab']), pr)
    pct = sum(x <= d for x in pr['own_deltas']) / max(len(pr['own_deltas']), 1)
    return {'distance': round(d, 2), 'brand_percentile': round(pct, 2), 'sounds_like_them': d <= pr['own_p90'],
            'most_off': [(k, round(z, 1)) for k, z in off]}
if a.text:
    print(json.dumps(judge(a.text), ensure_ascii=False, indent=1))
elif a.file:
    us = [json.loads(l) for l in open(a.file) if l.strip()]
    for u in us:
        u['style'] = judge(u['text']); print(f"{u['style']['distance']:5.2f}  {'ok ' if u['style']['sounds_like_them'] else 'OFF'}  {u['text'][:70]!r}  {u['style']['most_off'][:2]}")
    with open(a.file, 'w') as fh:
        for u in us: fh.write(json.dumps(u, ensure_ascii=False) + '\n')
