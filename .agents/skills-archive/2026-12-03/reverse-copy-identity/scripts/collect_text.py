#!/usr/bin/env python3
"""Every text the brand published, as one corpus: <B>/copy/corpus.jsonl (one unit per text).

  collect_text.py <B>                       site text + captions (video posts too) + words in static pictures (OCR cache)
  collect_text.py <B> --add-json f.json     add units found by hand: [{text, surface, channel, speaker, date, url, piece, lang}]
  collect_text.py <B> --ref f.json          competitors' texts (same shape + "brand"), kept in copy/reference.jsonl
  collect_text.py <B> --stats
  collect_text.py <B> --speaker <unit id> <speaker>   mark a unit as customer / press / partner (kept in copy/speakers.json
                                                    and applied on every rebuild, e.g. reviews quoted on the site)

A unit: {id, text, surface, speaker, lang, channel, date, piece, url, holdout}. Units of held-out pieces are held
out; so is a seeded 15% of site headlines. Rebuilding keeps hand-added units (source "added").
"""
import argparse, glob, hashlib, json, os, random, re, subprocess, sys
from collections import Counter
HERE = os.path.dirname(os.path.abspath(__file__))
V = os.path.abspath(os.path.join(HERE, '../../reverse-visual-identity/scripts')); sys.path.insert(0, V)
import manifest as M

NL = set('de het een en van ik je jij jouw u uw we wij ons onze is zijn niet met voor op aan bij maar ook dat dit die er nog wel om naar uit heb hebben wordt kan mag lekker bestel bestellen vandaag morgen echt gewoon'.split())
EN = set('the a an and of i you your we our us is are not with for on at by but also that this there still well to from have has can may order today tomorrow really just'.split())
def lang(t):
    w = re.findall(r"[a-zà-ÿ']+", t.lower())
    n, e = sum(x in NL for x in w), sum(x in EN for x in w)
    return 'nl' if n > e else 'en' if e > n else 'unknown'

SITE_ROLE = {'h1': 'headline', 'h2': 'headline', 'h3': 'subhead', 'h4': 'subhead', 'h5': 'subhead', 'h6': 'subhead',
             'button': 'button', 'nav': 'nav', 'footer': 'footer', 'label': 'label', 'list': 'list', 'body': 'body'}

p = argparse.ArgumentParser(); p.add_argument('B')
p.add_argument('--add-json'); p.add_argument('--ref'); p.add_argument('--speaker', nargs=2, metavar=('ID', 'SPEAKER')); p.add_argument('--stats', action='store_true'); p.add_argument('--seed', type=int, default=7)
a = p.parse_args()
C = os.path.join(a.B, 'copy'); os.makedirs(C, exist_ok=True)
CORPUS = os.path.join(C, 'corpus.jsonl')

def load(fp):
    return [json.loads(l) for l in open(fp) if l.strip()] if os.path.exists(fp) else []
def uid(prefix, text, extra=''):
    return f"{prefix}-{hashlib.sha1((text + extra).encode()).hexdigest()[:8]}"

SPK = os.path.join(C, 'speakers.json')
if a.speaker:
    m = json.load(open(SPK)) if os.path.exists(SPK) else {}
    m[a.speaker[0]] = a.speaker[1]; json.dump(m, open(SPK, 'w'), indent=1)
    us = load(CORPUS)
    for u in us:
        if u['id'] in m: u['speaker'] = m[u['id']]
    with open(CORPUS, 'w') as fh:
        for u in us: fh.write(json.dumps(u, ensure_ascii=False) + '\n')
    print(f'{a.speaker[0]} -> {a.speaker[1]}'); sys.exit()

if a.stats:
    us = load(CORPUS)
    print(f'{len(us)} units, {sum(u["holdout"] for u in us)} held out, {sum(len(u["text"].split()) for u in us)} words')
    for k in ['surface', 'speaker', 'lang', 'channel']:
        print(f'{k:8}', dict(Counter(u.get(k) for u in us).most_common()))
    sys.exit()

if a.ref:
    ref = os.path.join(C, 'reference.jsonl')
    with open(ref, 'a') as fh:
        for u in json.load(open(a.ref)):
            u.setdefault('lang', lang(u['text'])); u['id'] = uid('ref', u['text']); fh.write(json.dumps(u, ensure_ascii=False) + '\n')
    print('reference units:', len(load(ref))); sys.exit()

kept = [u for u in load(CORPUS) if u.get('source') == 'added']
if a.add_json:
    for u in json.load(open(a.add_json)):
        u.update({'id': uid('add', u['text'], u.get('url', '')), 'source': 'added', 'lang': u.get('lang') or lang(u['text'])})
        u.setdefault('speaker', 'brand'); u.setdefault('holdout', False)
        if u['id'] not in {k['id'] for k in kept}: kept.append(u)

rows = M.load(a.B); byid = {r['id']: r for r in rows}
units = []
# 1. site text
tj = os.path.join(a.B, 'corpus/site/text.json')
seen = set()
if os.path.exists(tj):
    for t in json.load(open(tj)):
        txt = t['text'].strip()
        if txt in seen or len(txt) < 2 or re.fullmatch(r'[\d\W]+', txt): continue
        seen.add(txt)
        units.append({'id': uid('web', txt), 'text': txt, 'surface': SITE_ROLE.get(t['role'], 'body'), 'speaker': 'brand',
                      'lang': lang(txt), 'channel': 'site', 'date': None, 'piece': None, 'url': t.get('page'),
                      'meta': {'font': t.get('font'), 'size': t.get('size')}, 'source': 'site'})
    for pg in json.load(open(os.path.join(a.B, 'corpus/site/styles.json'))).get('pages', []) if os.path.exists(os.path.join(a.B, 'corpus/site/styles.json')) else []:
        for k, surf in [('title', 'page_title'), ('description', 'meta_description'), ('og', 'meta_description')]:
            txt = (pg.get('meta') or {}).get(k, '').strip()
            if txt and txt not in seen:
                seen.add(txt); units.append({'id': uid('web', txt), 'text': txt, 'surface': surf, 'speaker': 'brand', 'lang': lang(txt),
                                             'channel': 'site', 'date': None, 'piece': None, 'url': pg['url'], 'source': 'site'})
# 2. captions
for r in rows:
    if r.get('text') and r['kind'] in ('image', 'video', 'text') and r['source'] not in ('site',):
        txt = r['text'].strip()
        if txt in seen: continue
        seen.add(txt)
        units.append({'id': uid('cap', txt, r['id']), 'text': txt, 'surface': 'ad_primary' if r['source'] in ('meta_ads', 'google_ads') else 'caption',
                      'speaker': 'brand' if r['owner'] in ('brand', 'agency') else r['owner'], 'lang': lang(txt), 'channel': r['channel'],
                      'date': r.get('date'), 'piece': r['id'], 'url': r.get('url'), 'holdout': r.get('holdout', False), 'source': 'caption'})
# 3. words inside pictures (OCR cache from measure_layout.py --ocr), one unit per piece, lines in reading order
ocr = os.path.join(a.B, 'visual/measure/ocr.jsonl')
if os.path.exists(ocr):
    lines = {}
    for l in load(ocr):
        if l.get('none') or not l.get('text') or l.get('conf', 1) < 0.4: continue
        lines.setdefault(l['id'], []).append(l)
    for pid, ls in lines.items():
        r = byid.get(pid)
        if not r or r['source'] == 'site': continue
        txt = '\n'.join(x['text'] for x in sorted(ls, key=lambda x: (x['y'], x['x'])))
        if len(txt) < 3 or txt in seen: continue
        seen.add(txt)
        units.append({'id': uid('ovl', txt, pid), 'text': txt, 'surface': 'overlay', 'speaker': 'brand' if r['owner'] in ('brand', 'agency') else r['owner'],
                      'lang': lang(txt), 'channel': r['channel'], 'date': r.get('date'), 'piece': pid, 'url': r.get('url'),
                      'holdout': r.get('holdout', False), 'source': 'ocr'})
for u in units: u.setdefault('holdout', False)
rnd = random.Random(a.seed)
for u in units:
    if u['channel'] == 'site' and u['surface'] in ('headline', 'subhead') and rnd.random() < 0.15: u['holdout'] = True
allu = units + kept
spk = json.load(open(SPK)) if os.path.exists(SPK) else {}
for u in allu:
    if u['id'] in spk: u['speaker'] = spk[u['id']]
with open(CORPUS, 'w') as fh:
    for u in allu: fh.write(json.dumps(u, ensure_ascii=False) + '\n')
print(f'{len(allu)} units -> {CORPUS}')
print('surfaces:', dict(Counter(u['surface'] for u in allu).most_common()))
print('languages:', dict(Counter(u['lang'] for u in allu)))
