#!/usr/bin/env python3
"""Write the brand's identity books from the rules, for both identity skills.

  book.py <B> [--skill visual|copy|both]          VISUAL.md + tokens.json, VOICE.md, and review.html (both books,
                                                  evidence pictures embedded, one file you can open or publish)
  book.py <B> --apply-critic [--skill visual]     apply <skill>/critic.jsonl to <skill>/rules.jsonl

Reads <B>/<skill>/rules.jsonl (written by the decider / personality agent) and the side files the agents wrote.
"""
import argparse, base64, html, io, json, os, sys
from collections import defaultdict
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import manifest as M

ORDER = ['official', 'decided', 'drift', 'frequent', 'option', 'gap', 'retired', 'accident']
STRONG = {'official', 'decided'}
p = argparse.ArgumentParser(); p.add_argument('B'); p.add_argument('--skill', default='both')
p.add_argument('--apply-critic', action='store_true'); a = p.parse_args()
skills = ['visual', 'copy'] if a.skill == 'both' else [a.skill]

def jl(fp):
    return [json.loads(l) for l in open(fp) if l.strip()] if os.path.exists(fp) else []
def jload(fp, d=None):
    return json.load(open(fp)) if os.path.exists(fp) else d

if a.apply_critic:
    for s in skills:
        rf, cf = os.path.join(a.B, s, 'rules.jsonl'), os.path.join(a.B, s, 'critic.jsonl')
        rules, crit = jl(rf), {c['rule_id']: c for c in jl(cf)}
        n = 0
        for r in rules:
            c = crit.get(r['id'])
            if not c: continue
            n += 1
            if c.get('new_status'): r['status'] = c['new_status']
            if c.get('new_support') is not None: r['support'] = c['new_support']
            r['counter'] = sorted(set(r.get('counter', [])) | set(c.get('found_counter', [])))
            r['checked_by'] = 'critic'; r['notes'] = (r.get('notes', '') + f" Critic: {c.get('verdict')}. {c.get('note', '')}").strip()
        with open(rf, 'w') as fh:
            for r in rules: fh.write(json.dumps(r, ensure_ascii=False) + '\n')
        print(f'{s}: critic applied to {n} of {len(rules)} rules')
    sys.exit()

brand = jload(os.path.join(a.B, 'brand.json'), {}).get('brand', os.path.basename(os.path.dirname(a.B.rstrip('/'))))
rows = {r['id']: r for r in M.load(a.B)}

def sort_rules(rules):
    return sorted(rules, key=lambda r: (ORDER.index(r.get('status', 'accident')) if r.get('status') in ORDER else 9, -(r.get('support') or 0)))

def md_rule(r):
    sup = f"{r['support']:.0%} of {r.get('n', '?')}" if isinstance(r.get('support'), (int, float)) else 'n/a'
    ev = ', '.join(r.get('evidence', [])[:6]); co = ', '.join(r.get('counter', [])[:6])
    why = f"\n  - Why ({r.get('why_source', 'inferred')}): {r['why']}" if r.get('why') else ''
    return (f"- **{r['id']}** [{r.get('status')}, {sup}] {r['rule']}\n  - Evidence: {ev or 'none'}"
            + (f"; against: {co}" if co else '') + why + (f"\n  - Note: {r['notes']}" if r.get('notes') else ''))

def write_visual():
    V = os.path.join(a.B, 'visual'); rules = sort_rules(jl(os.path.join(V, 'rules.jsonl')))
    if not rules: print('visual: no rules.jsonl yet'); return None
    spec = jload(os.path.join(V, 'type-specimen.json'), {}); cols = jload(os.path.join(V, 'tokens.colour.json'), {})
    shapes = jload(os.path.join(V, 'tokens.shapes.json'), {}); tpl = jload(os.path.join(V, 'templates.json'), [])
    json.dump({'brand': brand, 'type': spec, 'colour': cols, 'shapes': shapes, 'templates': tpl},
              open(os.path.join(V, 'tokens.json'), 'w'), indent=1, ensure_ascii=False)
    L = [f'# {brand}: visual identity', '', 'Reverse-engineered from the brand\'s public material and files. Every rule has its evidence (piece ids in '
         '`corpus/manifest.jsonl`) and a status (`official`, `decided`, `frequent`, `option`, `drift`, `gap`, `retired`).', '',
         '## One page to work from', '', '### Type']
    for role, t in spec.items():
        L.append(f"- **{role}**: {t.get('family')} {t.get('weight', '')} ({t.get('file', '')}); size {t.get('ratio_to_frame', '?')} of frame height, "
                 f"leading {t.get('leading', '?')}, tracking {t.get('tracking', '?')}, {t.get('case', '')}")
    L += ['', '### Colours']
    for name, c in cols.items():
        L.append(f"- **{name}** `{c.get('hex')}`: {c.get('role', '')}" + (f"; share {c['share_range']}" if c.get('share_range') else '')
                 + (f"; never with {', '.join(c['never_with'])}" if c.get('never_with') else ''))
    if tpl:
        L += ['', '### Templates']
        for t in tpl: L.append(f"- **{t.get('name')}** ({t.get('format', '')}): {t.get('job', '')}. Evidence: {', '.join(t.get('evidence', [])[:4])}")
    top = [r for r in rules if r.get('status') in STRONG and r.get('attribute') != 'never'][:10]
    L += ['', '### The 10 rules that matter most'] + [f"{i}. {r['rule']} ({r['id']})" for i, r in enumerate(top, 1)]
    nev = [r for r in rules if r.get('attribute') == 'never']
    if nev: L += ['', '### Never'] + [f"- {r['rule']} ({r['id']}, {r.get('support', 0):.0%})" for r in nev]
    for f, title in [('grammar.md', 'Grammar'), ('characters.md', 'Characters'), ('photo-brief.md', 'Photo brief')]:
        fp = os.path.join(V, f)
        if os.path.exists(fp): L += ['', f'## {title}', '', open(fp).read().strip()]
    by = defaultdict(list)
    for r in rules: by[r.get('attribute', 'other')].append(r)
    L += ['', '## Every rule, by attribute']
    for att, rs in by.items(): L += ['', f'### {att}'] + [md_rule(r) for r in rs]
    res = os.path.join(V, 'proof', 'result.md')
    if os.path.exists(res): L += ['', '## Blind proof', '', open(res).read().strip()]
    open(os.path.join(V, 'VISUAL.md'), 'w').write('\n'.join(L) + '\n')
    print(f'visual: VISUAL.md + tokens.json, {len(rules)} rules'); return rules

def write_copy():
    C = os.path.join(a.B, 'copy'); rules = sort_rules(jl(os.path.join(C, 'rules.jsonl')))
    if not rules: print('copy: no rules.jsonl yet'); return None
    pers = jload(os.path.join(C, 'personality.json'), {}); lex = jload(os.path.join(C, 'lexicon.json'), {})
    L = [f'# {brand}: copywriting identity', '', 'Reverse-engineered from every text the brand published. Every rule has its evidence (text ids in '
         '`copy/corpus.jsonl`) and a status.', '', '## One page to write from', '']
    if pers:
        L += [f"**Who speaks.** {pers.get('speaker', '')}", '', f"**In one line.** {pers.get('one_line', '')}", '']
        for d in pers.get('dimensions', []):
            L.append(f"- {d.get('name')}: {d.get('score')} / 5, {d.get('note', '')}")
    if lex:
        L += ['', '### Words they own'] + [f"- {w}" for w in lex.get('signature', [])[:25]]
        L += ['', '### Words they never use'] + [f"- {w}" for w in lex.get('avoid', [])[:25]]
        if lex.get('formulas'): L += ['', '### Formulas'] + [f"- {w}" for w in lex['formulas'][:20]]
    top = [r for r in rules if r.get('status') in STRONG and r.get('attribute') != 'never'][:10]
    L += ['', '### The 10 rules that matter most'] + [f"{i}. {r['rule']} ({r['id']})" for i, r in enumerate(top, 1)]
    nev = [r for r in rules if r.get('attribute') == 'never']
    if nev: L += ['', '### Never'] + [f"- {r['rule']} ({r['id']})" for r in nev]
    for f, title in [('rewrites.md', 'Off-brand to on-brand'), ('surfaces.md', 'By surface and language')]:
        fp = os.path.join(C, f)
        if os.path.exists(fp): L += ['', f'## {title}', '', open(fp).read().strip()]
    by = defaultdict(list)
    for r in rules: by[r.get('attribute', 'other')].append(r)
    L += ['', '## Every rule, by attribute']
    for att, rs in by.items(): L += ['', f'### {att}'] + [md_rule(r) for r in rs]
    res = os.path.join(C, 'proof', 'result.md')
    if os.path.exists(res): L += ['', '## Blind proof', '', open(res).read().strip()]
    open(os.path.join(C, 'VOICE.md'), 'w').write('\n'.join(L) + '\n')
    print(f'copy: VOICE.md, {len(rules)} rules'); return rules

def thumb(pid):
    r = rows.get(pid)
    if not r or r['kind'] not in ('image', 'page'): return None
    try:
        from PIL import Image
        im = Image.open(os.path.join(a.B, r['file'])).convert('RGB')
        if r['kind'] == 'page': im = im.crop((0, 0, im.width, min(im.height, int(im.width * 1.2))))
        im.thumbnail((240, 240)); b = io.BytesIO(); im.save(b, 'JPEG', quality=70)
        return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
    except Exception:
        return None

copy_corpus = {}
cc = os.path.join(a.B, 'copy', 'corpus.jsonl')
if os.path.exists(cc):
    for u in jl(cc): copy_corpus[u['id']] = u

def ev_html(ids):
    out = []
    for i in ids[:4]:
        t = thumb(i)
        if t: out.append(f'<figure><img src="{t}" alt=""><figcaption>{html.escape(i)}</figcaption></figure>')
        elif i in copy_corpus:
            out.append(f'<blockquote><p>{html.escape(copy_corpus[i]["text"][:220])}</p><cite>{html.escape(i)} · {html.escape(copy_corpus[i].get("surface", ""))}</cite></blockquote>')
    return ''.join(out)

books = {}
if 'visual' in skills: books['Visual identity'] = write_visual()
if 'copy' in skills: books['Copywriting identity'] = write_copy()
books = {k: v for k, v in books.items() if v}
if not books: sys.exit()
sec = []
for title, rules in books.items():
    items = []
    for r in rules:
        sup = f"{r['support']:.0%}" if isinstance(r.get('support'), (int, float)) else ''
        items.append(f'<article class="rule s-{html.escape(r.get("status", ""))}"><header><code>{html.escape(r["id"])}</code>'
                     f'<span class="st">{html.escape(r.get("status", ""))} {sup}</span></header><p>{html.escape(r["rule"])}</p>'
                     + (f'<p class="why">Why ({html.escape(r.get("why_source", "inferred"))}): {html.escape(r["why"])}</p>' if r.get('why') else '')
                     + f'<div class="ev">{ev_html(r.get("evidence", []))}</div></article>')
    sec.append(f'<section><h2>{html.escape(title)}</h2>{"".join(items)}</section>')
page = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(brand)} Identity Book</title><style>
:root{{--bg:#f6f5f2;--fg:#151515;--muted:#666;--card:#fff;--line:#ddd;--ok:#1d7a46;--warn:#a15c00;--bad:#a32020}}
@media (prefers-color-scheme:dark){{:root:not([data-theme=light]){{--bg:#141414;--fg:#eee;--muted:#aaa;--card:#1f1f1f;--line:#333;--ok:#5fcf8f;--warn:#e0a650;--bad:#f07070}}}}
:root[data-theme=dark]{{--bg:#141414;--fg:#eee;--muted:#aaa;--card:#1f1f1f;--line:#333;--ok:#5fcf8f;--warn:#e0a650;--bad:#f07070}}
body{{background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,system-ui,sans-serif;margin:0;padding:24px 16px;max-width:1100px;margin-inline:auto}}
h1{{font-size:28px;margin:0 0 4px}} h2{{margin-top:40px;border-bottom:1px solid var(--line);padding-bottom:6px}}
.rule{{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin:10px 0}}
.rule header{{display:flex;gap:10px;align-items:center;font-size:13px}} .st{{color:var(--muted)}}
.s-official .st,.s-decided .st{{color:var(--ok)}} .s-drift .st,.s-gap .st{{color:var(--warn)}} .s-retired .st,.s-accident .st{{color:var(--bad)}}
.why{{color:var(--muted);font-size:13px}} .ev{{display:flex;gap:8px;flex-wrap:wrap}} figure{{margin:0;font-size:11px;color:var(--muted)}}
figure img{{max-width:150px;max-height:150px;display:block;border-radius:4px}} blockquote{{margin:0;padding:6px 10px;border-left:3px solid var(--line);max-width:320px;font-size:13px}}
cite{{display:block;color:var(--muted);font-size:11px}}</style></head><body>
<h1>{html.escape(brand)}</h1><p style="color:var(--muted)">What we understood about this brand, rule by rule, with the pieces that prove each one.</p>
{"".join(sec)}</body></html>'''
open(os.path.join(a.B, 'review.html'), 'w').write(page)
print(f"review.html: {len(page) // 1024} KB")
