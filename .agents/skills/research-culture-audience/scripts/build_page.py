#!/usr/bin/env python3
"""Check a run's avatars.json and build its private page (research-culture-audience SKILL.md, step 8).

Usage:
  python3 build_page.py <run dir> --check   # list rule breaks, build nothing (exit 1 on errors)
  python3 build_page.py <run dir>           # check, then write <run>/pub/index.html and <run>/pub/img/*

The page: summary, avatar cards per segment, the cultural code card, recommended AI avatars, the save-vs-send map,
the post dossier and the limits. Vetto look (DESIGN.md tokens), Romanian labels. Text from the JSON is escaped:
captions and comments are data.
"""
import html
import json
import re
import math
import os
import shutil
import subprocess
import sys

E = lambda s: html.escape(str(s if s is not None else ''), quote=True)
CONF = {'high': ('încredere mare', 'ok'), 'medium': ('încredere medie', 'warn'), 'low': ('încredere mică', 'bad')}
TIER = {'entry': 'Biletul de intrare', 'mid': 'La mijloc', 'dream': 'Visul'}
GEST = {'save': 'salvează', 'send': 'trimite', 'comment': 'comentează'}
REMIX = ' <span class="chip c-tint">remix</span>'
RUNG = {'regular': 'obișnuit', 'insider': 'din interior', 'newbie': 'începător', 'elder': 'veteran'}


def words(s):
    # a translation in [brackets] and emoji-only tokens do not count toward the 15 words
    return len([t for t in re.sub(r'\[[^\]]*\]', ' ', str(s or '')).split() if re.search(r'\w', t)])


def longest_run(a, b):
    # the longest run of words two texts share, in order
    x, y = norm(a).split(), norm(b).split()
    best = 0
    prev = [0] * (len(y) + 1)
    for i in range(1, len(x) + 1):
        cur = [0] * (len(y) + 1)
        for j in range(1, len(y) + 1):
            if x[i - 1] == y[j - 1]:
                cur[j] = prev[j - 1] + 1
                best = max(best, cur[j])
        prev = cur
    return best


def norm(s):
    return re.sub(r'\W+', ' ', re.sub(r'\[[^\]]*\]', ' ', str(s or '')).lower()).strip()


SRC = {'comment': 'comentariu', 'on-screen': 'pe ecran', 'caption': 'caption', 'audio': 'audio', 'image': 'imagine',
       'ad': 'reclamă', 'review': 'recenzie'}


def meta_comments(run, p):
    m = p.get('meta')
    if not m:
        return None
    try:
        with open(os.path.join(run, m), encoding='utf-8') as f:
            return json.load(f).get('comments') or []
    except (OSError, ValueError):
        return None


def check(d, run):
    err, warn = [], []
    seg_ids = {s.get('id') for s in d.get('segments', [])}
    posts = {p.get('n'): p for p in d.get('posts', [])}
    av_ids = {a.get('id') for a in d.get('avatars', [])}
    if not d.get('title'):
        err.append('title is missing')
    if not 3 <= len(d.get('summary', [])) <= 6:
        warn.append(f"summary has {len(d.get('summary', []))} items (3-6 read best)")
    for p in d.get('posts', []):
        n = p.get('n')
        if p.get('segment') not in seg_ids:
            err.append(f'post {n}: segment {p.get("segment")!r} does not exist')
        for img in p.get('images', []):
            if not os.path.exists(os.path.join(run, img)):
                err.append(f'post {n}: image {img} not found')
        if p.get('platform') == 'instagram' and (p.get('saves') or p.get('shares')):
            warn.append(f'post {n}: Instagram does not show saves or shares; leave them empty')
        cm = meta_comments(run, p)
        if p.get('meta') and cm is None:
            err.append(f'post {n}: meta file {p.get("meta")} not readable')
        for q in p.get('quotes', []):
            if words(q.get('text')) >= 15:
                err.append(f'post {n}: quote over 15 words: {q.get("text")[:60]}…')
            if cm and norm(q.get('text')):
                hit = [c for c in cm if norm(q.get('text')) and norm(q.get('text')) in norm(c.get('text'))]
                if not hit:
                    warn.append(f'post {n}: quote not found in its comments: {q.get("text")[:50]}')
                elif q.get('likes') is not None and all(c.get('likes') != q.get('likes') for c in hit):
                    warn.append(f'post {n}: likes for {q.get("text")[:40]!r} do not match ({q.get("likes")} vs {hit[0].get("likes")})')
    for s in d.get('segments', []):
        for w in s.get('code', {}).get('words', []):
            if w.get('speed') not in ('fast', 'slow'):
                err.append(f'segment {s.get("id")}: word {w.get("w")!r} is not marked fast or slow')
    for a in d.get('avatars', []):
        i = f'avatar {a.get("id")} ({a.get("name")})'
        if a.get('segment') not in seg_ids:
            err.append(f'{i}: segment {a.get("segment")!r} does not exist')
        used = {e.get('post') for e in a.get('evidence', [])} | set(a.get('most_them', []))
        for n in used:
            if n not in posts:
                err.append(f'{i}: post {n} does not exist')
        if len(used) < 2:
            one = posts.get(next(iter(used), None), {}) if used else {}
            if a.get('draft') and (one.get('comments') or 0) >= 30:
                warn.append(f'{i}: a draft on one post ({one.get("n")}, {one.get("comments")} comments); the page marks it as a draft')
            else:
                err.append(f'{i}: rests on {len(used)} post(s); an avatar needs two, or "draft": true on one post with 30+ comments')
        texts = {norm(e.get('text')) for e in a.get('evidence', [])} | {norm(q.get('text')) for p in d.get('posts', []) for q in p.get('quotes', [])}
        for p in d.get('posts', []):
            for c in meta_comments(run, p) or []:
                texts.add(norm(c.get('text')))
        if norm(a.get('voice')):
            run_len = max([longest_run(a.get('voice'), t) for t in texts] or [0])
            if norm(a.get('voice')) in texts or run_len >= 8:
                err.append(f'{i}: the voice line copies a real comment ({run_len} words in a row); write a composite')
        for e in a.get('evidence', []):
            cm = meta_comments(run, posts.get(e.get('post'), {}))
            if cm and e.get('src', 'comment') == 'comment' and norm(e.get('text')):
                hit = [c for c in cm if norm(e.get('text')) in norm(c.get('text'))]
                if not hit:
                    warn.append(f'{i}: evidence quote not found in {e.get("post")} comments: {str(e.get("text"))[:50]}')
                elif e.get('likes') is not None and all(c.get('likes') != e.get('likes') for c in hit):
                    warn.append(f'{i}: likes for {str(e.get("text"))[:40]!r} do not match ({e.get("likes")} vs {hit[0].get("likes")})')
        for e in a.get('evidence', []):
            if e.get('src') and e['src'] not in SRC:
                warn.append(f'{i}: evidence source {e["src"]!r} is not one of {", ".join(SRC)}')
        if a.get('confidence') not in CONF or not a.get('confidence_why'):
            err.append(f'{i}: confidence (high/medium/low) and its why are needed')
        for q in [a.get('voice')] + [e.get('text') for e in a.get('evidence', [])]:
            if words(q) >= 15:
                err.append(f'{i}: quote over 15 words: {str(q)[:60]}…')
    for x in d.get('ai_avatars', []):
        i = f'AI avatar {x.get("id")} ({x.get("name")})'
        if x.get('segment') not in seg_ids:
            err.append(f'{i}: segment {x.get("segment")!r} does not exist')
        if x.get('rung') not in RUNG:
            err.append(f'{i}: rung must be one of {", ".join(RUNG)} (usually regular or insider)')
        if not x.get('for') or any(f not in av_ids for f in x.get('for', [])):
            err.append(f'{i}: "for" must name existing audience avatars')
        for k in ('cringe', 'risks', 'cast_fit', 'prompt_seed', 'native_check'):
            if not x.get(k):
                err.append(f'{i}: {k} is missing')
        if len(x.get('posts', [])) != 5:
            warn.append(f'{i}: {len(x.get("posts", []))} posts (five give a fair picture)')
        for pp in x.get('posts', []):
            if pp.get('echoes') and pp['echoes'] not in posts:
                warn.append(f'{i}: post idea echoes {pp["echoes"]}, which is not in the dossier')
        if words(x.get('voice')) >= 15:
            err.append(f'{i}: voice line over 15 words')
        if x.get('gesture') not in GEST:
            err.append(f'{i}: gesture must be save, send or comment')
        for pp in x.get('posts', []):
            if pp.get('gesture') not in GEST:
                err.append(f'{i}: post idea {pp.get("title")!r} needs a gesture (save, send or comment)')
        for u in x.get('words_use', []):
            if u.get('speed') not in ('fast', 'slow'):
                err.append(f'{i}: word {u.get("w")!r} is not marked fast or slow')
        if x.get('confidence') not in CONF:
            err.append(f'{i}: confidence (high/medium/low) is needed')
    h = d.get('humour') or {}
    for m in h.get('mechanisms', []):
        ex = re.sub(r'\[[^\]]*\]', '', m.get('example') or '')
        if words(ex) > 15:
            err.append(f'humour: example for {m.get("name")!r} is over 15 words')
        if m.get('weight') is None and m.get('count') is None:
            warn.append(f'humour: mechanism {m.get("name")!r} has no weight or count (no bar)')
    for w in h.get('where', []):
        if not isinstance(w.get('share_pct'), (int, float)):
            warn.append(f'humour: where {w.get("place")!r} has no share_pct')
    return err, warn


def humour_section(d):
    h = d.get('humour') or {}
    if not h:
        return ''
    def bars(rows, val, label):
        rows = [r for r in rows if isinstance(r.get(val), (int, float))]
        top = max([r[val] for r in rows] + [1])
        return ''.join(f'<div class="hb"><span>{E(r.get(label))}</span><div class="hb-t"><i style="width:{max(2, 100 * r[val] / top):.0f}%"></i></div><span>{E(r[val])}{"%" if val == "share_pct" else ""}</span></div>' for r in rows)
    mech = h.get('mechanisms', [])
    key = 'weight' if any(isinstance(m.get('weight'), (int, float)) for m in mech) else 'count'
    ex = ''.join(f'<q>{E(m.get("example"))} <span>· {E(m.get("name"))}{" · " + fmt_n(m.get("likes")) + " like-uri" if m.get("likes") else ""}</span></q>' for m in mech if m.get('example'))
    src = ''.join(f'<li><b>{E(x.get("name"))}</b> · {E(x.get("size"))}{" · <code>" + E(x.get("file")) + "</code>" if x.get("file") else ""}</li>' for x in h.get('sources', []))
    where = h.get('where', [])
    red = ''.join(f'<span class="red">{E(r)}</span>' for r in h.get('red_lines', []))
    return f'''<section id="umor"><div class="sec-head"><p class="eyebrow">Umorul</p><h2>De ce râd</h2><p class="label">Stratul de umor: unde râde sala la stand-up și unde glumesc oamenii sub paginile lor de știri și divertisment, lângă postările citite mai sus.</p></div>
<div class="grid2"><div class="card hum"><h3>Mecanismele</h3><div class="hbars">{bars(mech, key, 'name')}</div></div>
<div class="card hum"><h3>Unde trăiește umorul</h3>{('<div class="hbars">' + bars(where, 'share_pct', 'place') + '</div>') if where else '<p class="label">Fără date pe locuri.</p>'}</div></div>
{('<div class="card hum"><h3>Exemple</h3><div class="quotes">' + ex + '</div></div>') if ex else ''}
<div class="grid2"><div class="card hum"><h3>Lecții pentru conținut scurt</h3>{ul(h.get('lessons', []))}</div>
<div class="card hum"><h3>Linii roșii</h3><div class="reds">{red}</div><p class="label">Sursele:</p><ul>{src}</ul></div></div></section>'''


def pct(x, v):
    return (x or 0) / v * 100 if v else None


def fmt_n(v):
    if v is None:
        return '–'
    return f'{v:,.0f}'.replace(',', '.')


def fmt_p(v):
    return '–' if v is None else f'{v:.2f}'.replace('.', ',') + '%'


def copy_images(d, run, pub):
    os.makedirs(os.path.join(pub, 'img'), exist_ok=True)
    sips = shutil.which('sips')
    out = {}
    for p in d.get('posts', []):
        for img in p.get('images', []):
            src = os.path.join(run, img)
            name = os.path.basename(img)
            dst = os.path.join(pub, 'img', name)
            if not os.path.exists(dst):
                if sips:
                    subprocess.run([sips, '-s', 'format', 'jpeg', '-s', 'formatOptions', '72', '-Z', '720', src, '--out', dst],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                if not os.path.exists(dst):
                    shutil.copyfile(src, dst)
            out[img] = 'img/' + name
    return out


def chips(items, cls=''):
    return ''.join(f'<span class="chip {cls}">{E(t)}</span>' for t in items if t)


def ul(items):
    items = [i for i in items if i]
    return '<ul>' + ''.join(f'<li>{E(i)}</li>' for i in items) + '</ul>' if items else '<p class="label">–</p>'


def conf(c, why=''):
    lab, cls = CONF.get(c, ('?', 'warn'))
    return f'<span class="chip c-{cls}" title="{E(why)}">{lab}</span>'


def seg_class(d):
    return {s['id']: f's{i % 4 + 1}' for i, s in enumerate(d.get('segments', []))}


def avatar_card(a, sc):
    def evq(e):
        bits = [E(e.get('post')), SRC.get(e.get('src'), '')]
        if e.get('likes') is not None:
            bits.append(fmt_n(e.get('likes')) + ' like-uri')
        return f'<q>{E(e.get("text"))} <span>· {" · ".join(b for b in bits if b)}</span></q>'
    ev = ''.join(evq(e) for e in a.get('evidence', []))
    draft = '<span class="chip c-warn">schiță: o singură postare</span>' if a.get('draft') else ''
    most = ''.join(f'<a class="chip" href="#{E(n)}">{E(n)}</a>' for n in a.get('most_them', []))
    day = ' → '.join(E(x) for x in a.get('day', []))
    return f'''<article class="card av {sc}" id="av-{E(a.get('id'))}">
  <div class="av-top"><h3>{E(a.get('name'))}</h3><span class="chips">{draft}{conf(a.get('confidence'), a.get('confidence_why'))}</span></div>
  <p class="meta">{E(a.get('age'))} · {E(a.get('gender'))} · {E(a.get('place'))} · {E(a.get('situation'))}</p>
  <p class="voice">„{E(a.get('voice'))}”</p>
  <dl class="kv">
    <dt>Vrea</dt><dd>{E(a.get('wants'))}</dd>
    <dt>Se teme</dt><dd>{E(a.get('fears'))}</dd>
    <dt>Salvează</dt><dd>{E(a.get('save'))}</dd>
    <dt>Trimite</dt><dd>{E(a.get('send'))}</dd>
    <dt>Jenant</dt><dd>{E(a.get('cringe'))}</dd>
  </dl>
  <div class="tiers"><div><b>Biletul de intrare</b>{E(a.get('entry'))}</div><div><b>Visul</b>{E(a.get('dream'))}</div></div>
  <div class="chips">{chips(a.get('words', []), 'c-tint')}</div>
  <details><summary>Toată fișa</summary><div class="more">
    <dl class="kv">
      <dt>O zi</dt><dd>{day}</dd>
      <dt>Poartă</dt><dd>{E(a.get('wardrobe'))}</dd>
      <dt>Geantă, telefon</dt><dd>{E(a.get('bag_phone'))}</dd>
      <dt>Râde la</dt><dd>{E('; '.join(a.get('jokes', [])))}</dd>
      <dt>Cum vrea</dt><dd>{E(a.get('stance'))}</dd>
      <dt>Tensiunea</dt><dd>{E(a.get('tension'))}</dd>
      <dt>Comentează</dt><dd>{E(a.get('comment'))}</dd>
      <dt>Bani</dt><dd>{E(a.get('income'))}</dd>
      <dt>De ce</dt><dd>{E(a.get('confidence_why'))}</dd>
    </dl>
    <div class="quotes">{ev}</div>
    <div class="chips"><span class="label">Cel mai „el/ea”:</span>{most}</div>
  </div></details>
</article>'''


def code_card(s):
    c = s.get('code', {})
    rows = ''.join(f'<tr><td><b>{E(w.get("w"))}</b></td><td>{E(w.get("meaning"))}</td><td><span class="chip {"c-warn" if w.get("speed") == "fast" else "c-ok"}">{"rapid" if w.get("speed") == "fast" else "lent"}</span></td><td class="label">{E(w.get("example"))}</td></tr>' for w in c.get('words', []))
    ladder = ''
    for t in ('entry', 'mid', 'dream'):
        its = [o for o in c.get('objects', []) if o.get('tier') == t]
        if its:
            ladder += f'<div><b>{TIER[t]}</b><ul>' + ''.join(f'<li>{E(o.get("name"))}{" · " + E(o.get("note")) if o.get("note") else ""}</li>' for o in its) + '</ul></div>'
    det = ''.join(f'<li>{E(x.get("text"))} <span class="label">{E(x.get("ev"))}</span></li>' for x in s.get('details', []))
    return f'''<article class="card code" id="code-{E(s.get('id'))}">
  <h3>{E(s.get('name'))}</h3>
  <p class="uniform"><b>Uniforma:</b> {E(c.get('uniform'))}</p>
  <div class="ladder">{ladder}</div>
  <div class="tbl inner"><table><thead><tr><th>Cuvântul</th><th>Ce înseamnă</th><th>Durează</th><th>Exemplu</th></tr></thead><tbody>{rows}</tbody></table></div>
  <div class="grid3">
    <div><h4>Locuri</h4>{ul(c.get('places', []))}</div>
    <div><h4>Referințe</h4>{ul(c.get('references', []))}</div>
    <div><h4>Sunete</h4>{ul(c.get('sounds', []))}</div>
    <div><h4>Umor</h4>{ul(c.get('humour', []))}</div>
    <div><h4>Jenant</h4>{ul(c.get('cringe', []))}</div>
    <div><h4>Sacru</h4>{ul(c.get('sacred', []))}</div>
    <div><h4>Cum râd de ei înșiși</h4>{ul(c.get('self_mock', []))}</div>
    <div><h4>Rapid (sezonier)</h4>{ul(c.get('fast', []))}</div>
    <div><h4>Lent (structural)</h4>{ul(c.get('slow', []))}</div>
  </div>
  <p class="label"><b>Cum se leagă avatarele:</b> {E(s.get('relations'))}</p>
  <details><summary>Detalii mici, de insider ({len(s.get('details', []))})</summary><ul class="more">{det}</ul></details>
</article>'''


def ai_card(x, names, sc):
    lk, w = x.get('look', {}), x.get('world', {})
    use = ''.join(f'<span class="chip {"c-warn" if u.get("speed") == "fast" else "c-ok"}">{E(u.get("w"))}</span>' for u in x.get('words_use', []))
    never = chips(x.get('words_never', []), 'c-bad')
    def echo(n):
        return f'<a href="#{E(n)}">{E(n)}</a>' if n else '–'
    posts = ''.join(f'<tr><td>{E(p.get("build"))}</td><td>{E(p.get("title_frame"))}</td><td>{E(p.get("title"))}{REMIX if p.get("remix") else ""}</td><td>{E(GEST.get(p.get("gesture"), p.get("gesture")))}</td><td>{echo(p.get("echoes"))}</td></tr>' for p in x.get('posts', []))
    fors = ''.join(f'<a class="chip" href="#av-{E(f)}">{E(names.get(f, f))}</a>' for f in x.get('for', []))
    return f'''<article class="card ai {sc}" id="ai-{E(x.get('id'))}">
  <div class="av-top"><h3>{E(x.get('name'))}</h3>{conf(x.get('confidence'), x.get('confidence_why'))}</div>
  <p class="meta">{E(x.get('role'))}</p>
  <div class="chips"><span class="chip c-tint">treapta: {E(RUNG.get(x.get('rung'), x.get('rung')))}</span><span class="chip c-tint">gestul: {E(GEST.get(x.get('gesture'), x.get('gesture')))}</span><span class="label">pentru</span>{fors}</div>
  <p class="voice">„{E(x.get('voice'))}”</p>
  <dl class="kv">
    <dt>Cine e</dt><dd>{E(x.get('identity'))}</dd>
    <dt>Fața</dt><dd>{E(lk.get('face'))}</dd>
    <dt>Părul</dt><dd>{E(lk.get('hair'))}</dd>
    <dt>Corpul</dt><dd>{E(lk.get('body'))}</dd>
    <dt>Poartă</dt><dd>{E(lk.get('wardrobe'))}</dd>
    <dt>Accesorii</dt><dd>{E(lk.get('accessories'))}</dd>
    <dt>Semne reale</dt><dd>{E(lk.get('real_signs'))}</dd>
    <dt>Locuri</dt><dd>{E(w.get('places'))}</dd>
    <dt>Lumina</dt><dd>{E(w.get('light'))}</dd>
    <dt>Camera</dt><dd>{E(w.get('camera'))}</dd>
    <dt>Culori</dt><dd>{E(w.get('palette'))}</dd>
    <dt>Litere</dt><dd>{E(w.get('type'))}</dd>
    <dt>Umor</dt><dd>{E(x.get('humour'))}</dd>
    <dt>Ton</dt><dd>{E(x.get('stance'))}</dd>
  </dl>
  <div class="chips"><span class="label">Spune:</span>{use}</div>
  <div class="chips"><span class="label">Nu spune:</span>{never}</div>
  <div class="tbl inner"><table><thead><tr><th>Build</th><th>Cadru</th><th>Postarea</th><th>Gestul</th><th>Seamănă cu</th></tr></thead><tbody>{posts}</tbody></table></div>
  <div class="two-in"><div><h4>Ce l-ar face jenant</h4>{ul(x.get('cringe', []))}</div><div><h4>Riscuri AI</h4>{ul(x.get('risks', []))}</div></div>
  <dl class="kv"><dt>Fred / Frank</dt><dd>{E(x.get('cast_fit'))}</dd><dt>Test nativ</dt><dd>{E(x.get('native_check'))}</dd></dl>
  <details><summary>Prompt pentru fișa personajului (engleză)</summary><pre class="seed">{E(x.get('prompt_seed'))}</pre></details>
</article>'''


def chart(d, sc):
    pts = []
    for p in d.get('posts', []):
        v = p.get('views')
        if p.get('platform') == 'tiktok' and v and p.get('saves') is not None and p.get('shares') is not None:
            pts.append((p, pct(p['shares'], v), pct(p['saves'], v), v))
    if len(pts) < 3:
        return '<p class="label">Prea puține postări TikTok cu salvări și distribuiri pentru hartă.</p>'
    W, H, x0, x1, y0, y1 = 720, 440, 70, 690, 380, 30
    xm = max(0.5, math.ceil(max(p[1] for p in pts) * 1.15 * 2) / 2)
    ym = max(0.5, math.ceil(max(p[2] for p in pts) * 1.15 * 2) / 2)
    X = lambda v: x0 + v / xm * (x1 - x0)
    Y = lambda v: y0 - v / ym * (y0 - y1)
    vmax = max(p[3] for p in pts)
    g = ['<g stroke="var(--grid)" stroke-width="1">']
    lab = ['<g fill="var(--muted)" font-size="12">']
    for i in range(5):
        xv, yv = xm * i / 4, ym * i / 4
        g.append(f'<line x1="{X(xv):.1f}" y1="{y0}" x2="{X(xv):.1f}" y2="{y1}"/><line x1="{x0}" y1="{Y(yv):.1f}" x2="{x1}" y2="{Y(yv):.1f}"/>')
        lab.append(f'<text x="{X(xv):.1f}" y="{y0 + 20}" text-anchor="middle">{fmt_p(xv)}</text><text x="{x0 - 10}" y="{Y(yv) + 4:.1f}" text-anchor="end">{fmt_p(yv)}</text>')
    g.append('</g>')
    lab.append(f'<text x="{(x0 + x1) / 2}" y="{H - 10}" text-anchor="middle">distribuiri la 100 de vizualizări →</text>')
    lab.append(f'<text x="16" y="{(y0 + y1) / 2}" text-anchor="middle" transform="rotate(-90 16 {(y0 + y1) / 2})">salvări la 100 de vizualizări →</text></g>')
    m = min(xm, ym)
    diag = f'<line x1="{x0}" y1="{y0}" x2="{X(m):.1f}" y2="{Y(m):.1f}" stroke="var(--muted)" stroke-dasharray="4 4"/>'
    dots, names = [], []
    for p, sh, sv, v in sorted(pts, key=lambda t: -t[3]):
        r = 4 + 16 * math.sqrt(v / vmax)
        dots.append(f'<a href="#{E(p["n"])}"><circle cx="{X(sh):.1f}" cy="{Y(sv):.1f}" r="{r:.1f}" fill="var(--{sc.get(p.get("segment"), "s1")})" fill-opacity=".72" stroke="var(--white)" stroke-width="1.5"><title>{E(p["n"])} · {E(p.get("handle"))}: salvări {fmt_p(sv)}, distribuiri {fmt_p(sh)}, {fmt_n(v)} vizualizări</title></circle></a>')
        names.append(f'<text x="{X(sh) + r + 3:.1f}" y="{Y(sv) + 4:.1f}" font-size="11" fill="var(--ink)">{E(p["n"])}</text>')
    top = f'<text x="{x0 + 4}" y="20" fill="var(--tint-ink)" font-size="13" font-weight="500">↑ PĂSTREAZĂ · listă de dorințe</text><text x="{x1}" y="{y0 - 10}" fill="var(--tint-ink)" font-size="13" font-weight="500" text-anchor="end">TRIMITE · „ăsta ești tu” →</text>'
    return f'<div class="chart-scroll"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Salvări față de distribuiri, per postare TikTok">{"".join(g)}{diag}{"".join(lab)}{top}{"".join(dots)}{"".join(names)}</svg></div>'


def post_card(p, imgs):
    v = p.get('views')
    fol = p.get('followers')
    reach = f' · {v / fol:.0f}× urmăritorii' if v and fol else ''
    stats = [('vizualizări', fmt_n(v)), ('like-uri', fmt_p(pct(p.get('likes'), v))), ('salvări', fmt_p(pct(p.get('saves'), v)) if p.get('saves') is not None else '–'),
             ('distribuiri', fmt_p(pct(p.get('shares'), v)) if p.get('shares') is not None else '–'), ('comentarii', fmt_n(p.get('comments')))]
    st = ''.join(f'<div>{k}<b>{val}</b></div>' for k, val in stats)
    im = ''.join(f'<img src="{E(imgs.get(i, i))}" alt="{E(p.get("n"))}: {E(p.get("one_line"))}" loading="lazy">' for i in p.get('images', []))
    qs = ''.join(f'<q>{E(q.get("text"))} <span>· {fmt_n(q.get("likes"))}</span></q>' for q in p.get('quotes', []))
    return f'''<article class="card post" id="{E(p.get('n'))}">
  <div class="post-imgs">{im}</div>
  <div class="post-body">
    <div class="av-top"><h3>{E(p.get('n'))} · {E(p.get('handle'))}</h3><a class="label" href="{E(p.get('url'))}" target="_blank" rel="noopener">{E(p.get('platform'))} ↗</a></div>
    <p>{E(p.get('one_line'))}</p>
    <p class="label">{fmt_n(fol)} urmăritori{reach}</p>
    <div class="stats">{st}</div>
    <div class="chips"><span class="chip">build {E(p.get('build'))}</span><span class="chip">{E(p.get('title_frame'))}</span><span class="chip">{E(p.get('stance'))}</span><span class="chip">{E(p.get('container'))}</span></div>
    <p class="label">Sunet: {E(p.get('sound'))}</p>
    <div class="chips">{chips(p.get('codes', []), 'c-tint')}</div>
    <div class="quotes">{qs}</div>
  </div>
</article>'''


CSS = r'''
:root{--paper:#F4F3F0;--white:#FFFFFF;--surface-2:#F8F8F8;--sunken:#EDEDED;--ink:#1C1A1B;--muted:#6B6865;--line:rgba(30,30,30,.09);--line-strong:rgba(30,30,30,.18);--indigo:#421DFC;--tint:#F3F6FF;--tint-ink:#353BA7;--tint-line:rgba(66,29,252,.16);--ok:#0E7130;--ok-bg:#E1F7E4;--warn:#974D00;--warn-bg:#FFEDD3;--bad:#AC3229;--bad-bg:#FFE9E5;--s1:#6475BB;--s2:#B06E44;--s3:#B8487A;--s4:#3F8F6B;--grid:rgba(30,30,30,.1);--f-title:"Koh Santepheap","Iowan Old Style",Georgia,serif;--f-body:"Helvetica Neue",Helvetica,Arial,system-ui,sans-serif;--r:12px;--r-s:8px}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--paper:#161516;--white:#211F20;--surface-2:#282627;--sunken:#2E2C2D;--ink:#F1EFEC;--muted:#A8A39E;--line:rgba(255,255,255,.1);--line-strong:rgba(255,255,255,.2);--indigo:#9C8BFF;--tint:#24223A;--tint-ink:#C9C2FF;--tint-line:rgba(156,139,255,.3);--ok:#6FD38E;--ok-bg:#16301E;--warn:#F0B062;--warn-bg:#35270F;--bad:#FF8F84;--bad-bg:#3A1B18;--s1:#8E9BD6;--s2:#D29A6B;--s3:#E07BA8;--s4:#6FC79D;--grid:rgba(255,255,255,.12);color-scheme:dark}}
:root[data-theme="dark"]{--paper:#161516;--white:#211F20;--surface-2:#282627;--sunken:#2E2C2D;--ink:#F1EFEC;--muted:#A8A39E;--line:rgba(255,255,255,.1);--line-strong:rgba(255,255,255,.2);--indigo:#9C8BFF;--tint:#24223A;--tint-ink:#C9C2FF;--tint-line:rgba(156,139,255,.3);--ok:#6FD38E;--ok-bg:#16301E;--warn:#F0B062;--warn-bg:#35270F;--bad:#FF8F84;--bad-bg:#3A1B18;--s1:#8E9BD6;--s2:#D29A6B;--s3:#E07BA8;--s4:#6FC79D;--grid:rgba(255,255,255,.12);color-scheme:dark}
*{box-sizing:border-box}body{background:var(--paper);color:var(--ink);font:16px/24px var(--f-body);-webkit-font-smoothing:antialiased}
.wrap{max-width:1100px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-block:28px 88px;display:grid;gap:64px}
h1,h2,h3,h4{margin:0;text-wrap:balance}h1{font:300 clamp(44px,8vw,96px)/1.02 var(--f-title);letter-spacing:-.02em}h2{font:300 30px/38px var(--f-title)}h3{font:300 24px/30px var(--f-title)}h4{font:500 13px/18px var(--f-body);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
p{margin:0}ul{margin:0;padding-left:18px;display:grid;gap:4px;font-size:14px;line-height:21px}a{color:var(--tint-ink)}a:focus-visible,summary:focus-visible{outline:2px solid var(--indigo);outline-offset:2px}
.label{font-size:14px;line-height:20px;color:var(--muted)}.eyebrow{font-size:12px;line-height:16px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.card{background:var(--white);border-radius:var(--r);box-shadow:0 0 0 1px var(--line)}section{display:grid;gap:22px;scroll-margin-top:64px}.sec-head{display:grid;gap:8px;max-width:74ch}
.bar{position:sticky;top:env(safe-area-inset-top,0px);z-index:5;background:var(--paper);box-shadow:0 1px 0 var(--line)}body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:10;background:var(--paper)}
.bar-in{max-width:1100px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-block:10px;display:flex;gap:16px;align-items:center}.wm{font:300 24px/1 var(--f-title);flex:none}
.nav{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;min-width:0}.nav a{flex:none;padding:4px 12px;border-radius:999px;font-size:14px;line-height:20px;color:var(--ink);text-decoration:none;white-space:nowrap}.nav a:hover{background:var(--tint);color:var(--tint-ink)}
.lede{font-size:20px;line-height:30px;max-width:64ch}.hero{display:grid;gap:22px}
.strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(70px,1fr));gap:6px}.strip a{display:block;aspect-ratio:9/16;border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px var(--line);background:var(--sunken);max-width:100%}.strip img{width:100%;height:100%;object-fit:cover;display:block}
.facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border-radius:var(--r);overflow:hidden;box-shadow:0 0 0 1px var(--line)}.fact{background:var(--white);padding:16px;display:grid;gap:2px;min-width:0}.fact b{font:300 34px/42px var(--f-title);font-variant-numeric:tabular-nums}
.finds{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.find{padding:18px 20px;display:flex;gap:14px;min-width:0}.find .n{font:300 26px/1 var(--f-title);color:var(--tint-ink)}
.seg-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.seg-head i{width:12px;height:12px;border-radius:50%;display:inline-block}
.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.av{padding:20px;display:grid;gap:12px;align-content:start;min-width:0;border-top:4px solid var(--s1)}.s2{border-top-color:var(--s2)}.s3{border-top-color:var(--s3)}.s4{border-top-color:var(--s4)}
.ai{padding:22px;display:grid;gap:12px;align-content:start;min-width:0;border-top:4px solid var(--s1)}
.av-top{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline}.meta{font-size:14px;line-height:20px;color:var(--muted)}
.voice{font:300 19px/27px var(--f-title);color:var(--tint-ink)}
.kv{display:grid;grid-template-columns:120px minmax(0,1fr);gap:6px 14px;font-size:14px;line-height:21px;margin:0}.kv dt{color:var(--muted)}.kv dd{margin:0}
.tiers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.tiers div{background:var(--surface-2);border-radius:var(--r-s);padding:10px 12px;font-size:14px;line-height:20px;display:grid;gap:2px;min-width:0}.tiers div:first-child{background:var(--tint);color:var(--tint-ink)}.tiers b{font-size:12px;line-height:16px;letter-spacing:.06em;text-transform:uppercase;font-weight:400}
.chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.chip{display:inline-flex;align-items:center;padding:2px 10px;border-radius:999px;font-size:12px;line-height:18px;background:var(--sunken);color:var(--ink);text-decoration:none;white-space:nowrap}
.c-ok{background:var(--ok-bg);color:var(--ok)}.c-warn{background:var(--warn-bg);color:var(--warn)}.c-bad{background:var(--bad-bg);color:var(--bad)}.c-tint{background:var(--tint);color:var(--tint-ink)}
.quotes{display:grid;gap:6px}.quotes q{display:block;font-size:14px;line-height:20px;padding:8px 12px;border-radius:var(--r-s);background:var(--surface-2);quotes:"„" "”"}.quotes q span{color:var(--muted)}
details{border-top:1px solid var(--line);padding-top:10px}summary{cursor:pointer;font-size:14px;line-height:20px;color:var(--tint-ink);list-style:none}summary::-webkit-details-marker{display:none}summary::before{content:"+ "}details[open] summary::before{content:"− "}.more{display:grid;gap:10px;padding-top:10px}
.code{padding:22px;display:grid;gap:16px;min-width:0}.uniform{font-size:15px;line-height:22px}.ladder{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.ladder div{background:var(--surface-2);border-radius:var(--r-s);padding:12px;display:grid;gap:6px;min-width:0}.ladder div:first-child{background:var(--tint)}.ladder b{font-size:12px;letter-spacing:.06em;text-transform:uppercase;font-weight:400;color:var(--muted)}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.grid3>div{display:grid;gap:6px;align-content:start;min-width:0}.two-in{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.two-in>div{display:grid;gap:6px;min-width:0}
.tbl{overflow-x:auto;border-radius:var(--r);box-shadow:0 0 0 1px var(--line);background:var(--white)}.tbl.inner{box-shadow:0 0 0 1px var(--line);border-radius:var(--r-s)}table{border-collapse:collapse;width:100%;min-width:560px;font-size:14px;line-height:20px}th,td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top}th{font-weight:500;color:var(--muted);border-bottom-color:var(--line-strong)}tr:last-child td{border-bottom:0}td b{font-weight:500}
.seed{white-space:pre-wrap;font:13px/20px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--sunken);padding:12px;border-radius:var(--r-s);margin:10px 0 0;overflow-wrap:anywhere}
.chart-card{padding:20px 24px;display:grid;gap:12px}.chart-scroll{overflow-x:auto}.chart-scroll svg{display:block;width:100%;min-width:560px;height:auto}svg text{font-family:var(--f-body)}.legend{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px;color:var(--muted)}.legend span{display:inline-flex;align-items:center;gap:6px}.legend i{width:12px;height:12px;border-radius:50%;display:inline-block}
.posts{display:grid;gap:14px}.post{display:grid;grid-template-columns:minmax(0,280px) minmax(0,1fr);overflow:hidden;scroll-margin-top:64px}.post-imgs{background:var(--sunken);padding:12px;display:flex;gap:8px;overflow-x:auto;align-items:flex-start}.post-imgs img{width:100%;max-width:256px;flex:none;border-radius:6px;display:block}.post-imgs img+img{width:80%}
.post-body{padding:18px 20px;display:grid;gap:10px;align-content:start;min-width:0}.stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1px;background:var(--line);border-radius:var(--r-s);overflow:hidden}.stats div{background:var(--surface-2);padding:8px 10px;display:grid;font-size:12px;line-height:16px;color:var(--muted);min-width:0}.stats b{font-size:15px;line-height:20px;color:var(--ink);font-weight:500;font-variant-numeric:tabular-nums}
.limits{padding:20px;display:grid;gap:8px}footer{font-size:14px;line-height:20px;color:var(--muted)}
@media (max-width:900px){.cards,.finds,.grid3,.ladder{grid-template-columns:1fr}.facts{grid-template-columns:repeat(2,minmax(0,1fr))}.post{grid-template-columns:1fr}.post-imgs img{width:46%}}
@media (max-width:520px){.kv{grid-template-columns:1fr;gap:2px}.kv dd{margin-bottom:6px}.tiers,.two-in{grid-template-columns:1fr}.stats{grid-template-columns:repeat(3,minmax(0,1fr))}.post-imgs img{width:70%}}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-bottom:16px}@media (max-width:900px){.grid2{grid-template-columns:1fr}}
.hum{padding:20px;display:grid;gap:12px;align-content:start;min-width:0;margin-bottom:16px}.hum h3{margin:0;font-size:15px;line-height:20px;font-weight:600}
.hbars{display:grid;gap:7px}.hb{display:grid;grid-template-columns:minmax(0,180px) minmax(0,1fr) 56px;gap:10px;align-items:center;font-size:14px;line-height:18px}.hb-t{height:10px;background:var(--surface-2);box-shadow:0 0 0 1px var(--line);border-radius:999px;overflow:hidden}.hb-t i{display:block;height:100%;background:var(--tint-ink);border-radius:999px}.hb span:last-child{text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}
@media (max-width:520px){.hb{grid-template-columns:1fr 56px}.hb-t{grid-column:1/-1;order:3}}
.reds{display:flex;flex-wrap:wrap;gap:6px}.reds .red{background:var(--bad-bg);color:var(--bad);border-radius:999px;padding:3px 10px;font-size:13px;line-height:18px}
'''


def build(d, run):
    pub = os.path.join(run, 'pub')
    imgs = copy_images(d, run, pub)
    sc = seg_class(d)
    segs = d.get('segments', [])
    posts = d.get('posts', [])
    names = {a['id']: a.get('name') for a in d.get('avatars', [])}
    views = sum(p.get('views') or 0 for p in posts)
    saves = sum(p.get('saves') or 0 for p in posts)
    strip = ''.join(f'<a href="#{E(p["n"])}"><img src="{E(imgs.get(p["images"][0]))}" alt="{E(p["n"])}"></a>' for p in posts if p.get('images'))
    finds = ''.join(f'<article class="card find"><span class="n">{i}</span><p>{E(s)}</p></article>' for i, s in enumerate(d.get('summary', []), 1))
    legend = ''.join(f'<span><i style="background:var(--{sc[s["id"]]})"></i>{E(s["name"])}</span>' for s in segs)
    av_html, code_html, ai_html, files_html = '', '', '', ''
    for s in segs:
        head = f'<div class="seg-head"><i style="background:var(--{sc[s["id"]]})"></i><h3>{E(s.get("name"))}</h3><span class="label">{E(s.get("one_line"))}</span></div>'
        cards = ''.join(avatar_card(a, sc[s['id']]) for a in d.get('avatars', []) if a.get('segment') == s['id'])
        av_html += head + f'<div class="cards">{cards}</div>'
        code_html += code_card(s)
        ais = ''.join(ai_card(x, names, sc[s['id']]) for x in d.get('ai_avatars', []) if x.get('segment') == s['id'])
        note = f'<div class="card limits"><p>{E(s.get("ai_note"))}</p></div>' if s.get('ai_note') else ''
        if ais or note:
            ai_html += head + note + (f'<div class="cards">{ais}</div>' if ais else '')
        fl = s.get('files', {})
        if fl:
            files_html += f'<p class="label"><b>{E(s.get("name"))}:</b> ' + ' · '.join(f'<code>{E(v)}</code>' for v in fl.values() if v) + '</p>'
    unknowns = [u for s in segs for u in s.get('unknowns', [])]
    page = f'''<title>{E(d.get('title'))}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Koh+Santepheap:wght@300&display=swap">
<style>{CSS}</style>
<header class="bar"><div class="bar-in"><span class="wm">Vetto</span><nav class="nav" aria-label="Secțiuni">
<a href="#pe-scurt">Pe scurt</a>{'<a href="#umor">De ce râd</a>' if d.get('humour') else ''}<a href="#avatare">Avatarele</a><a href="#cod">Codul cultural</a><a href="#ai">Avatare AI</a><a href="#harta">Păstrează sau trimite</a><a href="#dosar">Dosarul</a><a href="#limite">Limite</a></nav></div></header>
<main class="wrap">
<section class="hero" aria-label="Introducere">
  <p class="eyebrow">Avatare de audiență · fluență culturală · {E(d.get('date'))}</p>
  <h1>{E(d.get('title'))}</h1>
  <p class="lede">{E(d.get('intro'))}</p>
  <div class="strip">{strip}</div>
  <div class="facts"><div class="fact"><b>{len(posts)}</b><span class="label">postări citite</span></div><div class="fact"><b>{fmt_n(views)}</b><span class="label">vizualizări în total</span></div><div class="fact"><b>{len(d.get('avatars', []))}</b><span class="label">avatare de audiență</span></div><div class="fact"><b>{len(d.get('ai_avatars', []))}</b><span class="label">avatare AI recomandate</span></div></div>
  <p class="label">{fmt_n(saves)} salvări în total. Codul rapid (cuvinte, sunete, obiecte de sezon) se reverifică după aproximativ șase săptămâni.</p>
</section>
<section id="pe-scurt"><div class="sec-head"><p class="eyebrow">Pe scurt</p><h2>Ce am aflat</h2></div><div class="finds">{finds}</div></section>
{humour_section(d)}
<section id="avatare"><div class="sec-head"><p class="eyebrow">Cine e în spate</p><h2>Avatarele de audiență</h2><p class="label">Fiecare fișă e un compozit din mai multe postări și comentarii, niciodată o persoană reală. Partea de sus se citește în 30 de secunde; restul e la „Toată fișa”.</p></div>{av_html}</section>
<section id="cod"><div class="sec-head"><p class="eyebrow">Fluența</p><h2>Codul cultural</h2><p class="label">Cuvintele, obiectele, locurile și glumele unei culturi. Verde = lent (rămâne ani), portocaliu = rapid (sezonier).</p></div>{code_html}</section>
<section id="ai"><div class="sec-head"><p class="eyebrow">Recomandări</p><h2>Avatare AI care s-ar potrivi</h2><p class="label">Personajul inventat pe care l-ar urmări acest public: o treaptă deasupra lui, nu turistul și nu brandul. Sunt recomandări: nicio imagine nu e generată fără un cost estimat și un da.</p></div>{ai_html or '<p class="label">Niciunul recomandat.</p>'}</section>
<section id="harta"><div class="sec-head"><p class="eyebrow">Comportamentul</p><h2>Păstrează sau trimite</h2><p class="label">Postările TikTok (Instagram nu arată salvări și distribuiri). Mărimea cercului = vizualizări. Deasupra liniei, o postare e mai mult salvată decât trimisă.</p></div><div class="card chart-card"><div class="legend">{legend}</div>{chart(d, sc)}</div></section>
<section id="dosar"><div class="sec-head"><p class="eyebrow">Dovezile</p><h2>Dosarul, postare cu postare</h2><p class="label">Fișele scurte ale postărilor. Analiza completă, cu fiecare slide și comentariu, e în fișierele de mai jos.</p>{files_html}</div><div class="posts">{''.join(post_card(p, imgs) for p in posts)}</div></section>
<section id="limite"><div class="sec-head"><p class="eyebrow">Limite</p><h2>Ce nu știm</h2></div><div class="card limits">{ul(d.get('limits', []) + unknowns)}</div></section>
<footer><p>Vârsta, genul și locul sunt deduse din postări și comentarii publice, nu din profiluri. Citatele sunt scurte; numele celor care comentează nu apar.</p></footer>
</main>'''
    with open(os.path.join(pub, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(page)
    files = sorted(set(imgs.values()))
    with open(os.path.join(pub, 'files.json'), 'w') as f:
        json.dump([{'path': x} for x in files], f, indent=0)
    return pub, len(files)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        print(__doc__)
        sys.exit(2)
    run = args[0]
    with open(os.path.join(run, 'avatars.json'), encoding='utf-8') as f:
        d = json.load(f)
    err, warn = check(d, run)
    for w in warn:
        print('warning:', w)
    for e in err:
        print('ERROR:', e)
    if '--check' in sys.argv:
        print(f'{len(err)} errors, {len(warn)} warnings')
        sys.exit(1 if err else 0)
    if err:
        print('Not built: fix the errors first.')
        sys.exit(1)
    pub, n = build(d, run)
    print(f'built {pub}/index.html with {n} images; publish with root={pub} and the files in {pub}/files.json')


if __name__ == '__main__':
    main()
