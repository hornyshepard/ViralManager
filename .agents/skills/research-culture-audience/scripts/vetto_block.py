#!/usr/bin/env python3
"""Turn a run's avatars.json into the culture-audience block that Vetto keeps (research-culture-audience SKILL.md, step 9).

Usage: python3 -I vetto_block.py <run dir> [--page <artifact url>] [--brand-dir research/<brand>]
Reads <run>/avatars.json (references/schema.md) and writes <run>/culture-audience.json:
  { scope: ["niche"], why_scope, findings: { niche: [ {text, source} ] }, culture_audience: { … } }
which research-market-brand/scripts/merge_research.py merges into the `research` stage body (direction
culture-audience). With --brand-dir it also copies the file to <brand-dir>/culture-audience.json, the stable path
audience-profile reads. The block is short: segments in the shape the profile stage reads, the avatars' cards in a
few lines, the code card's words, the AI avatars' names, the humour lessons, what is unknown and where the files are.
The long text stays in the run folder. Nothing here is paid or sent anywhere.
"""
import json
import os
import shutil
import sys

SEG_FIELDS = ['who', 'pain', 'trigger', 'where', 'alternative']


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def main():
    if len(sys.argv) < 2 or sys.argv[1].startswith('--'):
        sys.exit(__doc__)
    run = sys.argv[1].rstrip('/')
    page = arg('--page')
    with open(os.path.join(run, 'avatars.json')) as f:
        d = json.load(f)
    posts = {p.get('n'): p for p in d.get('posts', [])}
    avatars = d.get('avatars', [])
    warn = []

    def url_of(codes):
        for c in codes or []:
            u = (posts.get(c) or {}).get('url')
            if u:
                return u
        return None

    segments, findings, code = [], [], {}
    for s in d.get('segments', []):
        sid = s.get('id')
        seg_posts = [p.get('n') for p in d.get('posts', []) if p.get('segment') == sid]
        rests = s.get('rests_on') or seg_posts
        seg = {'id': sid, 'name': s.get('name', ''), 'one_line': s.get('one_line', '')}
        for k in SEG_FIELDS:
            seg[k] = s.get(k, '')
        if not seg['who']:
            seg['who'] = seg['one_line']
        seg['rests_on'] = rests
        if 'aimed_at_today' in s:
            seg['aimed_at_today'] = s['aimed_at_today']
        seg['avatars'] = [a.get('id') for a in avatars if a.get('segment') == sid]
        gaps = [k for k in SEG_FIELDS if not seg[k]]
        if gaps:
            warn.append(f'segment {sid}: {", ".join(gaps)} empty (audience-profile will fill them from the cards, or ask)')
        segments.append(seg)
        src = url_of(rests) or page or os.path.join(run, 'avatars.json')
        findings.append({'text': f'{seg["name"]}: {seg["one_line"]}', 'source': src})
        c = s.get('code') or {}
        code[sid] = {
            'uniform': c.get('uniform', ''),
            'words': [{'w': w.get('w'), 'speed': w.get('speed')} for w in (c.get('words') or [])][:12],
            'humour': (c.get('humour') or [])[:6], 'cringe': (c.get('cringe') or [])[:6],
            'sacred': (c.get('sacred') or [])[:4], 'fast': (c.get('fast') or [])[:6], 'slow': (c.get('slow') or [])[:6],
        }
    for i, line in enumerate(d.get('summary', [])):
        findings.append({'text': line, 'source': page or os.path.join(run, 'avatars.json'), 'kind': 'summary'})

    cards = [{k: a.get(k) for k in ['id', 'segment', 'name', 'age', 'place', 'situation', 'voice', 'wants', 'fears',
                                    'tension', 'entry', 'dream', 'cringe', 'save', 'send', 'most_them', 'confidence',
                                    'draft'] if a.get(k) not in (None, '', [])} for a in avatars]
    ai = [{k: x.get(k) for k in ['id', 'segment', 'name', 'role', 'rung', 'for', 'gesture', 'cast_fit', 'confidence']
           if x.get(k) not in (None, '', [])} for x in d.get('ai_avatars', [])]
    unknowns = list(d.get('limits', []))
    for s in d.get('segments', []):
        unknowns += [f'{s.get("id")}: {u}' for u in s.get('unknowns', [])]
    h = d.get('humour') or {}
    block = {
        'scope': ['niche'],
        'why_scope': d.get('why_scope') or 'Culture and audience: who the people are, in their own posts, words and jokes.',
        'findings': {'niche': findings},
        'culture_audience': {
            'title': d.get('title'), 'date': d.get('date'), 'mode': d.get('mode', 'culture'),
            'segments': segments, 'avatars': cards, 'code': code, 'ai_avatars': ai,
            **({'aimed_vs_showed_up': d['aimed_vs_showed_up']} if d.get('aimed_vs_showed_up') else {}),
            **({'market_moves': d['market_moves']} if d.get('market_moves') else {}),
            **({'humour': {'lessons': h.get('lessons', []), 'red_lines': h.get('red_lines', [])}} if h else {}),
            'unknowns': unknowns,
            'files': {'run': run, 'avatars_json': os.path.join(run, 'avatars.json'),
                      'segments': {s.get('id'): s.get('files', {}) for s in d.get('segments', [])}},
            **({'page': page} if page else {}),
            'posts_read': len(posts),
        },
    }
    out = os.path.join(run, 'culture-audience.json')
    with open(out, 'w') as f:
        json.dump(block, f, ensure_ascii=False, indent=1)
    size = len(json.dumps(block, ensure_ascii=False))
    print(f'wrote {out}: {len(segments)} segments, {len(cards)} avatars, {len(ai)} AI avatars, {size:,} characters')
    if arg('--brand-dir'):
        os.makedirs(arg('--brand-dir'), exist_ok=True)
        shutil.copyfile(out, os.path.join(arg('--brand-dir'), 'culture-audience.json'))
        print(f'copied to {os.path.join(arg("--brand-dir"), "culture-audience.json")}')
    for w in warn:
        print('warning:', w)
    if size > 150000:
        print('warning: over 150 KB; the whole research body must stay under 200 KB. Shorten the cards.')


if __name__ == '__main__':
    main()
