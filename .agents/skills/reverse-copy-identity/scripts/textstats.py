#!/usr/bin/env python3
"""The numbers behind a brand's voice, per surface and language (held-out units skipped).

  textstats.py <B> [--speaker brand] [--min 2]   -> <B>/copy/measure/textstats.json  (+ a short print)

Per group: units, words per unit, sentence length (median, p90), share of fragments (sentences under 4 words),
endings (! ? . none), punctuation per 100 words, emoji and hashtags, CAPS words, line breaks, person (we / you / I,
Dutch je vs u), questions, imperatives, openings and closings (first and last 3 words), price and time styles,
sound play (alliteration, end rhyme, repeated starts), top n-grams, and keyness against copy/reference.jsonl
(competitors) when it exists.
"""
import argparse, json, math, os, re, statistics as st
from collections import Counter, defaultdict

p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--speaker', default='brand'); p.add_argument('--min', type=int, default=2)
a = p.parse_args()
C = os.path.join(a.B, 'copy')
def load(fp): return [json.loads(l) for l in open(fp) if l.strip()] if os.path.exists(fp) else []
units = [u for u in load(os.path.join(C, 'corpus.jsonl')) if not u.get('holdout') and (u.get('speaker') == a.speaker or a.speaker == 'all')]
ref = load(os.path.join(C, 'reference.jsonl'))

EMOJI = re.compile('[\U0001F000-\U0001FAFF☀-➿⬀-⯿️]')
WORD = re.compile(r"[A-Za-zÀ-ÿ0-9']+")
STOP = set('the a an and of to in on for with at by is are be it this that you your we our i my me us de het een en van in op voor met is zijn je jij u uw we wij ons onze ik mijn te aan bij of als dan die dat dit er'.split())
PERSON = {'we': {'we', "we're", "we've", 'our', 'ours', 'us', 'wij', 'ons', 'onze'}, 'you': {'you', 'your', "you're", 'yours', 'je', 'jij', 'jou', 'jouw', 'jullie'},
          'u_formal': {'u', 'uw'}, 'i': {'i', "i'm", 'me', 'my', 'ik', 'mijn', 'mij'}, 'friend': {'friend', 'friends', 'vriend', 'vrienden', 'buddy', 'mate'}}
IMPER = set('come try grab get order taste eat drink enjoy visit join discover check stop meet find see bring treat order book share tag follow kom probeer pak bestel proef eet drink geniet ontdek check stop vind zie neem deel volg'.split())

def sentences(t):
    return [s.strip() for s in re.split(r'(?<=[.!?…])\s+|\n+', t) if WORD.search(s)]
def words(t): return WORD.findall(t)
def q(xs, p): xs = sorted(xs); return xs[min(len(xs) - 1, int(p * len(xs)))] if xs else None

def group_stats(us):
    W = sum(len(words(u['text'])) for u in us) or 1
    sl, endings, opens, closes, ngrams = [], Counter(), Counter(), Counter(), Counter()
    frag = qs = imp = 0
    person = Counter(); allit = rhyme = anaphora = 0
    prices, times = Counter(), Counter()
    for u in us:
        t = u['text']; ss = sentences(t)
        for s in ss:
            w = words(s); sl.append(len(w))
            if len(w) < 4: frag += 1
            if s.endswith('?'): qs += 1
            if w and w[0].lower() in IMPER: imp += 1
            ends = s.rstrip()[-1:] if s.rstrip() else ''
            endings['!' if ends == '!' else '?' if ends == '?' else '.' if ends in '.…' else 'none'] += 1
            lw = [x.lower() for x in w if x.lower() not in STOP]
            for i in range(len(lw) - 1):
                if lw[i][0] == lw[i + 1][0] and lw[i][0].isalpha(): allit += 1
        wl = [x.lower() for x in words(t)]
        for k, vs in PERSON.items(): person[k] += sum(x in vs for x in wl)
        if wl:
            opens[' '.join(wl[:3])] += 1; closes[' '.join(wl[-3:])] += 1
        for n in (2, 3, 4):
            for i in range(len(wl) - n + 1):
                g = wl[i:i + n]
                if not all(x in STOP for x in g): ngrams[' '.join(g)] += 1
        ls = [l.strip() for l in t.split('\n') if l.strip()]
        for x, y in zip(ls, ls[1:]):
            ex, ey = words(x)[-1:] or [''], words(y)[-1:] or ['']
            if ex[0][-3:].lower() == ey[0][-3:].lower() and ex[0].lower() != ey[0].lower() and len(ex[0]) > 2: rhyme += 1
            fx, fy = words(x)[:1] or [''], words(y)[:1] or ['']
            if fx[0].lower() == fy[0].lower() and fx[0]: anaphora += 1
        for m in re.findall(r'€\s?\d+[.,]\d{2}|\d+[.,]\d{2}\s?€|€\s?\d+\b|\d+[.,]-', t): prices[re.sub(r'\d', '9', m)] += 1
        for m in re.findall(r'\b\d{1,2}[:.]\d{2}\b|\b\d{1,2}\s?(?:am|pm|uur|u)\b', t, re.I): times[re.sub(r'\d', '9', m)] += 1
    per100 = lambda pat: round(sum(len(re.findall(pat, u['text'])) for u in us) / W * 100, 2)
    caps = sum(sum(1 for x in words(u['text']) if len(x) > 1 and x.isupper()) for u in us)
    S = len(sl) or 1
    return {'units': len(us), 'words': W, 'words_per_unit_median': q([len(words(u['text'])) for u in us], .5),
            'words_per_unit_p90': q([len(words(u['text'])) for u in us], .9),
            'sentence_len_median': q(sl, .5), 'sentence_len_p90': q(sl, .9), 'fragments_share': round(frag / S, 2),
            'endings_share': {k: round(v / S, 2) for k, v in endings.items()}, 'questions_share': round(qs / S, 2), 'imperative_start_share': round(imp / S, 2),
            'per_100_words': {'!': per100(r'!'), '?': per100(r'\?'), '…/...': per100(r'…|\.\.\.'), 'dash': per100(r'—|–| - '), ':': per100(r':'),
                              ',': per100(r','), 'emoji': per100(EMOJI.pattern), 'hashtag': per100(r'#\w+'), 'mention': per100(r'@\w+'), '&': per100(r'&')},
            'caps_words_per_100': round(caps / W * 100, 2), 'line_breaks_per_unit': round(sum(u['text'].count('\n') for u in us) / max(len(us), 1), 2),
            'person_per_100_words': {k: round(v / W * 100, 2) for k, v in person.items()},
            'openings': [(k, v) for k, v in opens.most_common(12) if v >= a.min], 'closings': [(k, v) for k, v in closes.most_common(12) if v >= a.min],
            'ngrams': [(k, v) for k, v in ngrams.most_common(40) if v >= a.min],
            'emoji': Counter(ch for u in us for ch in EMOJI.findall(u['text']) if ch != '️').most_common(15),
            'hashtags': Counter(h.lower() for u in us for h in re.findall(r'#\w+', u['text'])).most_common(15),
            'price_styles': prices.most_common(5), 'time_styles': times.most_common(5),
            'sound': {'alliteration_pairs': allit, 'end_rhymes_adjacent_lines': rhyme, 'repeated_line_starts': anaphora}}

def keyness(target, reference, top=40):
    """Log-likelihood keyness: words this brand uses far more than the reference (competitors)."""
    ct = Counter(w.lower() for u in target for w in words(u['text'])); cr = Counter(w.lower() for u in reference for w in words(u['text']))
    nt, nr = sum(ct.values()) or 1, sum(cr.values()) or 1
    out = []
    for w, a1 in ct.items():
        if a1 < 3 or w in STOP: continue
        b1 = cr.get(w, 0); e1 = nt * (a1 + b1) / (nt + nr); e2 = nr * (a1 + b1) / (nt + nr)
        ll = 2 * (a1 * math.log(a1 / e1) + (b1 * math.log(b1 / e2) if b1 else 0))
        if a1 / nt > b1 / nr: out.append((w, a1, b1, round(ll, 1)))
    return sorted(out, key=lambda x: -x[3])[:top]

groups = defaultdict(list)
for u in units:
    groups[f"surface:{u['surface']}"].append(u); groups[f"lang:{u['lang']}"].append(u); groups[f"channel:{u['channel']}"].append(u)
    groups['all'].append(u)
res = {'speaker': a.speaker, 'groups': {g: group_stats(us) for g, us in sorted(groups.items()) if len(us) >= 2}}
if ref:
    social = [u for u in units if u['surface'] in ('caption', 'overlay', 'ad_primary')]
    res['keyness_vs_competitors'] = keyness(social or units, ref)
    res['competitor_stats'] = group_stats(ref)
os.makedirs(os.path.join(C, 'measure'), exist_ok=True)
json.dump(res, open(os.path.join(C, 'measure/textstats.json'), 'w'), indent=1, ensure_ascii=False)
for g, s in res['groups'].items():
    print(f"{g:24} n={s['units']:4} words/unit {s['words_per_unit_median']} sent {s['sentence_len_median']} "
          f"!/100w {s['per_100_words']['!']} emoji/100w {s['per_100_words']['emoji']} endings {s['endings_share']}")
