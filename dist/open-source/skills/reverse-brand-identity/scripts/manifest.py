#!/usr/bin/env python3
"""The brand corpus manifest, shared by both parts (look, words) of reverse-brand-identity.

One JSON line per piece in <brand dir>/corpus/manifest.jsonl. Files live in <brand dir>/corpus/files/.

  manifest.py init    <B> --brand "Name"
  manifest.py add     <B> <files or folders...> --source instagram --owner brand [--channel x] [--date 2026-09-01]
                      [--text "..."] [--meta-json list.json]   (list of {file,date,url,text,views,...})
  manifest.py list    <B> [--kind image] [--tag designed] [--all]  (held-out pieces hidden unless --all)
  manifest.py tag     <B> <id> <tag> [<tag>...]                  (prefix a tag with - to remove it)
  manifest.py tag-era <B> --breaks 2025-03-01,2026-01-15
  manifest.py dedupe  <B>                                         (same picture twice -> keeps the oldest)
  manifest.py holdout <B> --share 0.18 --seed 7                   (stratified by channel, brand pieces only)
  manifest.py stats   <B>
"""
import argparse, hashlib, json, os, random, shutil, subprocess, sys
from collections import Counter, defaultdict
from datetime import date

IMG = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.avif'}
VID = {'.mp4', '.mov', '.webm', '.m4v'}
KIND_BY_EXT = {**{e: 'image' for e in IMG}, **{e: 'video' for e in VID}, '.pdf': 'pdf', '.svg': 'svg',
               '.woff': 'font', '.woff2': 'font', '.ttf': 'font', '.otf': 'font', '.txt': 'text', '.md': 'text'}
PREFIX = {'instagram': 'ig', 'tiktok': 'tt', 'site': 'web', 'meta_ads': 'ad', 'google_ads': 'gad', 'maps': 'map',
          'press': 'pr', 'official': 'off', 'packaging': 'pk', 'private': 'pv', 'wayback': 'wb'}


def path(B, *p):
    return os.path.join(B, 'corpus', *p)


def load(B):
    f = path(B, 'manifest.jsonl')
    if not os.path.exists(f):
        sys.exit(f'No manifest in {B}. Run: manifest.py init {B} --brand "Name"')
    with open(f) as fh:
        return [json.loads(l) for l in fh if l.strip()]


def save(B, rows):
    tmp = path(B, 'manifest.jsonl.tmp')
    with open(tmp, 'w') as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + '\n')
    os.replace(tmp, path(B, 'manifest.jsonl'))


def sha(fp):
    h = hashlib.sha256()
    with open(fp, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def ratio_name(w, h):
    if not w or not h:
        return None
    r = w / h
    for name, v in [('9:16', 9 / 16), ('4:5', 0.8), ('1:1', 1), ('3:4', 0.75), ('2:3', 2 / 3), ('16:9', 16 / 9),
                    ('4:3', 4 / 3), ('3:2', 1.5), ('1.91:1', 1.91)]:
        if abs(r - v) / v < 0.03:
            return name
    return f'{r:.2f}:1'


def dims(fp, kind):
    try:
        if kind == 'image':
            from PIL import Image
            with Image.open(fp) as im:
                return im.size[0], im.size[1], None
        if kind == 'video':
            out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                  'stream=width,height:format=duration', '-of', 'json', fp],
                                 capture_output=True, text=True, timeout=60).stdout
            j = json.loads(out or '{}')
            s = (j.get('streams') or [{}])[0]
            return s.get('width'), s.get('height'), float(j.get('format', {}).get('duration') or 0) or None
    except Exception:
        pass
    return None, None, None


def ahash(fp):
    """64-bit average hash for near-duplicate pictures."""
    try:
        from PIL import Image
        with Image.open(fp) as im:
            g = im.convert('L').resize((8, 8))
            px = list(g.getdata())
        m = sum(px) / 64
        return ''.join('1' if p > m else '0' for p in px)
    except Exception:
        return None


def next_id(rows, prefix):
    n = 0
    for r in rows:
        if r['id'].startswith(prefix + '-'):
            try:
                n = max(n, int(r['id'].split('-')[-1]))
            except ValueError:
                pass
    return f'{prefix}-{n + 1:04d}'


def cmd_init(a):
    os.makedirs(path(a.B, 'files'), exist_ok=True)
    for d in ['site', 'sheets']:
        os.makedirs(path(a.B, d), exist_ok=True)
    for d in ['visual/measure', 'visual/proof', 'copy/measure', 'copy/proof']:
        os.makedirs(os.path.join(a.B, d), exist_ok=True)
    mf = path(a.B, 'manifest.jsonl')
    if not os.path.exists(mf):
        open(mf, 'w').close()
    info = os.path.join(a.B, 'brand.json')
    if not os.path.exists(info):
        json.dump({'brand': a.brand, 'created': date.today().isoformat()}, open(info, 'w'), indent=1)
    print(f'ready: {a.B}')


def iter_files(items):
    for it in items:
        if os.path.isdir(it):
            for root, _, fs in os.walk(it):
                for f in sorted(fs):
                    if not f.startswith('.') and not f.endswith('.info.json'):
                        yield os.path.join(root, f)
        elif os.path.exists(it):
            yield it


def cmd_add(a):
    rows = load(a.B)
    known = {r.get('sha') for r in rows}
    meta_by_file = {}
    if a.meta_json:
        for m in json.load(open(a.meta_json)):
            meta_by_file[os.path.basename(m['file'])] = m
    prefix = PREFIX.get(a.source, a.source[:3])
    added = 0
    for fp in iter_files(a.files):
        ext = os.path.splitext(fp)[1].lower()
        kind = KIND_BY_EXT.get(ext)
        if not kind:
            continue
        if a.kind:
            kind = a.kind
        h = sha(fp)
        if h in known:
            continue
        rid = next_id(rows, prefix)
        dest = path(a.B, 'files', rid + ext)
        if os.path.abspath(fp) != os.path.abspath(dest):
            shutil.copy2(fp, dest)
        w, hgt, dur = dims(dest, 'image' if ext in IMG else kind)
        m = dict(meta_by_file.get(os.path.basename(fp), {}))
        # downloader sidecar: same name + .info.json (optional)
        side = os.path.splitext(fp)[0] + '.info.json'
        if os.path.exists(side):
            try:
                j = json.load(open(side))
                m.setdefault('url', j.get('webpage_url'))
                m.setdefault('text', j.get('description') or j.get('title'))
                ud = j.get('upload_date')
                if ud:
                    m.setdefault('date', f'{ud[:4]}-{ud[4:6]}-{ud[6:]}')
                for k in ['view_count', 'like_count', 'comment_count', 'duration', 'uploader']:
                    if j.get(k) is not None:
                        m.setdefault(k, j[k])
            except Exception:
                pass
        row = {'id': rid, 'kind': kind, 'source': a.source, 'channel': a.channel or a.source,
               'url': m.pop('url', None) or a.url, 'date': m.pop('date', None) or a.date,
               'owner': a.owner, 'format': ratio_name(w, hgt), 'w': w, 'h': hgt,
               'file': os.path.relpath(dest, a.B), 'text': m.pop('text', None) or a.text,
               'lang': m.pop('lang', None), 'holdout': False, 'tags': list(a.tag or []), 'era': None,
               'sha': h, 'ahash': ahash(dest) if ext in IMG else None,
               'meta': {**m, **({'duration': dur} if dur else {}), 'orig_name': os.path.basename(fp)}}
        rows.append(row)
        known.add(h)
        added += 1
    save(a.B, rows)
    print(f'added {added} pieces ({len(rows)} in all)')


def visible(rows, a):
    out = []
    for r in rows:
        if r.get('holdout') and not getattr(a, 'all', False):
            continue
        if getattr(a, 'kind', None) and r['kind'] != a.kind:
            continue
        if getattr(a, 'tag', None) and not any(t == a.tag or t.startswith(a.tag + ':') for t in r.get('tags', [])):
            continue
        if getattr(a, 'source', None) and r['source'] != a.source:
            continue
        out.append(r)
    return out


def cmd_list(a):
    for r in visible(load(a.B), a):
        txt = (r.get('text') or '').replace('\n', ' ')[:60]
        print(f"{r['id']}\t{r['kind']}\t{r['channel']}\t{r.get('date') or '-'}\t{r.get('format') or '-'}\t"
              f"{r['owner']}\t{','.join(r.get('tags', []))}\t{txt}")


def cmd_tag(a):
    rows = load(a.B)
    for r in rows:
        if r['id'] == a.id:
            for t in a.tags:
                if t.startswith('-'):
                    r['tags'] = [x for x in r['tags'] if x != t[1:]]
                elif t not in r['tags']:
                    r['tags'].append(t)
            if any(t.startswith('era:') for t in r['tags']):
                r['era'] = [t for t in r['tags'] if t.startswith('era:')][-1][4:]
            save(a.B, rows)
            print(r['id'], r['tags'])
            return
    sys.exit(f'no piece {a.id}')


def cmd_tag_era(a):
    rows = load(a.B)
    breaks = sorted(b for b in (a.breaks or '').split(',') if b)
    edges = ['0000-00-00'] + breaks + ['9999-99-99']
    last = len(edges) - 2
    labels = [f"{'start' if i == 0 else edges[i][:7]}..{'now' if i == last else edges[i + 1][:7]}"
              for i in range(len(edges) - 1)]
    for r in rows:
        d = r.get('date') or ''
        if not d:
            continue
        for i in range(len(edges) - 1):
            if edges[i] <= d < edges[i + 1]:
                r['era'] = labels[i]
                r['tags'] = [t for t in r['tags'] if not t.startswith('era:')] + ['era:' + labels[i]]
    save(a.B, rows)
    print('eras:', Counter(r.get('era') for r in rows))
    print('current era =', labels[-1])


def cmd_dedupe(a):
    rows = load(a.B)
    seen, drop = {}, set()
    ratio = {r['id']: (r['w'] / r['h']) if r.get('w') and r.get('h') else None for r in rows}
    for r in sorted(rows, key=lambda r: r.get('date') or '9999'):
        h = r.get('ahash')
        # pages and long strips look alike at 8x8 (mostly white): only pictures and frames are compared
        if not h or r['kind'] != 'image' or not ratio[r['id']] or ratio[r['id']] < 0.3:
            continue
        for oid, oh in seen.items():
            if abs(ratio[oid] - ratio[r['id']]) / ratio[oid] < 0.05 and sum(x != y for x, y in zip(h, oh)) <= 3:
                drop.add(r['id'])
                break
        else:
            seen[r['id']] = h
    keep = [r for r in rows if r['id'] not in drop]
    save(a.B, keep)
    print(f'removed {len(drop)} near-duplicates: {sorted(drop)[:20]}')


def cmd_holdout(a):
    rows = load(a.B)
    rnd = random.Random(a.seed)
    by = defaultdict(list)
    for r in rows:
        r['holdout'] = False
        if r['owner'] in ('brand', 'agency') and r['kind'] in ('image', 'text') and r['source'] != 'official':
            by[r['channel']].append(r)
    n = 0
    for ch, rs in by.items():
        k = round(len(rs) * a.share)
        for r in rnd.sample(rs, k):
            r['holdout'] = True
            n += 1
    save(a.B, rows)
    print(f'{n} pieces held out for the blind proof (seed {a.seed}); nobody measures them before phase 6')


def cmd_stats(a):
    rows = load(a.B)
    print(f'{len(rows)} pieces, {sum(r["holdout"] for r in rows)} held out')
    for key in ['source', 'channel', 'kind', 'owner', 'format', 'era']:
        print(f'{key:8}', dict(Counter(r.get(key) for r in rows).most_common()))
    months = Counter((r.get('date') or '')[:7] for r in rows if r.get('date'))
    print('months  ', dict(sorted(months.items())))
    tags = Counter(t for r in rows for t in r.get('tags', []))
    print('tags    ', dict(tags.most_common(30)))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest='cmd', required=True)
    x = s.add_parser('init'); x.add_argument('B'); x.add_argument('--brand', required=True); x.set_defaults(f=cmd_init)
    x = s.add_parser('add'); x.add_argument('B'); x.add_argument('files', nargs='+')
    x.add_argument('--source', required=True); x.add_argument('--owner', default='brand')
    x.add_argument('--channel'); x.add_argument('--date'); x.add_argument('--url'); x.add_argument('--text')
    x.add_argument('--tag', action='append'); x.add_argument('--meta-json'); x.add_argument('--kind')
    x.set_defaults(f=cmd_add)
    x = s.add_parser('list'); x.add_argument('B'); x.add_argument('--kind'); x.add_argument('--tag')
    x.add_argument('--source'); x.add_argument('--all', action='store_true'); x.set_defaults(f=cmd_list)
    x = s.add_parser('tag'); x.add_argument('B'); x.add_argument('id'); x.add_argument('tags', nargs='+'); x.set_defaults(f=cmd_tag)
    x = s.add_parser('tag-era'); x.add_argument('B'); x.add_argument('--breaks', default=''); x.set_defaults(f=cmd_tag_era)
    x = s.add_parser('dedupe'); x.add_argument('B'); x.set_defaults(f=cmd_dedupe)
    x = s.add_parser('holdout'); x.add_argument('B'); x.add_argument('--share', type=float, default=0.18)
    x.add_argument('--seed', type=int, default=7); x.set_defaults(f=cmd_holdout)
    x = s.add_parser('stats'); x.add_argument('B'); x.set_defaults(f=cmd_stats)
    a = p.parse_args()
    a.f(a)


if __name__ == '__main__':
    main()
