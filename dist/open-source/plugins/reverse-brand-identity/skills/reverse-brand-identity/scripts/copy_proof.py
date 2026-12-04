#!/usr/bin/env python3
"""The blind proof for reverse-brand-identity (words).

  copy_proof.py <B> --briefs [--n 10]   held-out brand units -> copy/proof/briefs.jsonl: surface, channel, language,
                                        length band, the piece id (its picture may be looked at), a "job" line to
                                        fill from the picture or page alone. The words themselves are NOT included.
  copy_proof.py <B> --pairs             reads copy/proof/written.jsonl [{id, text}] -> copy/proof/pairs.jsonl (A/B shuffled)
  copy_proof.py <B> --score             reads copy/proof/judge.json [{pair, pick, confidence, reasons}] -> result.md
                                        (+ style distance of every written text vs the brand's own held-out texts)
"""
import argparse, json, os, random, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--briefs', action='store_true'); p.add_argument('--pairs', action='store_true')
p.add_argument('--score', action='store_true'); p.add_argument('--n', type=int, default=10); p.add_argument('--seed', type=int, default=11)
a = p.parse_args()
C = os.path.join(a.B, 'copy'); P = os.path.join(C, 'proof'); os.makedirs(P, exist_ok=True)
units = {u['id']: u for u in (json.loads(l) for l in open(os.path.join(C, 'corpus.jsonl')) if l.strip())}
rnd = random.Random(a.seed)

if a.briefs:
    held = [u for u in units.values() if u['holdout'] and u.get('speaker') == 'brand' and len(u['text'].split()) >= 3]
    rnd.shuffle(held)
    held = sorted(held, key=lambda u: u['surface'] != 'caption')[:a.n]       # captions first, then the rest
    with open(os.path.join(P, 'briefs.jsonl'), 'w') as fh:
        for u in held:
            n = len(u['text'].split())
            fh.write(json.dumps({'id': u['id'], 'surface': u['surface'], 'channel': u['channel'], 'lang': u['lang'], 'date': u.get('date'),
                                 'length_band': '1-6 words' if n <= 6 else '7-20 words' if n <= 20 else '21-60 words' if n <= 60 else '60+ words',
                                 'piece': u.get('piece'), 'page': u.get('url') if u['channel'] == 'site' else None,
                                 'job': 'fill in from the picture or page context only, never from the text'}, ensure_ascii=False) + '\n')
    print(f'{len(held)} briefs -> {P}/briefs.jsonl. Whoever fills "job" looks at the picture (the words in a picture are not shown to the writer).')
    sys.exit()

if a.pairs:
    written = [json.loads(l) for l in open(os.path.join(P, 'written.jsonl')) if l.strip()]
    key = {}
    with open(os.path.join(P, 'pairs.jsonl'), 'w') as fh:
        for n, w in enumerate(written, 1):
            real = units[w['id']]['text']; first_real = rnd.random() < 0.5
            fh.write(json.dumps({'pair': n, 'surface': units[w['id']]['surface'], 'A': real if first_real else w['text'], 'B': w['text'] if first_real else real}, ensure_ascii=False) + '\n')
            key[n] = {'id': w['id'], 'original': 'A' if first_real else 'B'}
    json.dump(key, open(os.path.join(P, '.pairs-key.json'), 'w'), indent=1)
    print(f'{len(key)} pairs -> {P}/pairs.jsonl. Give the judge only that file.'); sys.exit()

if a.score:
    key = {int(k): v for k, v in json.load(open(os.path.join(P, '.pairs-key.json'))).items()}
    judge = json.load(open(os.path.join(P, 'judge.json')))
    written = os.path.join(P, 'written.jsonl')
    subprocess.run([sys.executable, os.path.join(HERE, 'stylometry.py'), a.B, '--file', written], capture_output=True)
    style = {w['id']: w.get('style', {}) for w in (json.loads(l) for l in open(written) if l.strip())}
    right = 0; L = ['# Copy blind proof', '', '| pair | unit | judge | right? | conf. | style distance | reasons |', '|---|---|---|---|---|---|---|']
    for j in judge:
        k = key.get(int(j['pair']))
        if not k: continue
        ok = j['pick'] == k['original']; right += ok; s = style.get(k['id'], {})
        L.append(f"| {j['pair']} | {k['id']} | {j['pick']} | {'yes' if ok else 'no'} | {j.get('confidence')} | {s.get('distance')} {'ok' if s.get('sounds_like_them') else 'off'} | {'; '.join(j.get('reasons', []))[:180]} |")
    share = right / max(len(judge), 1); inside = sum(1 for s in style.values() if s.get('sounds_like_them'))
    L += ['', f'Judge right on {right} of {len(judge)} ({share:.0%}); pass mark 60% or less.',
          f'{inside} of {len(style)} written texts sit inside the brand\'s own style range (p90).',
          '**PASS**' if share <= 0.6 and inside >= 0.7 * len(style) else '**FAIL**: send the attributes named in the reasons back to their measurers.']
    open(os.path.join(P, 'result.md'), 'w').write('\n'.join(L) + '\n'); print('\n'.join(L[-3:]))
