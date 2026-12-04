#!/usr/bin/env python3
"""Small helpers for the trend source of the ad-ladder skill. No network, no cost.

  tj.py score 2 2 2 1 2 2 2            fit test (7 checks, 0-2 each; see references/trend-jacking/templates.md B)
  tj.py precedents [--bridge inside|outside|founder|carousel] [--kind game] [--top 10] [--file F]
                                        search your own file of analysed posts (one JSON object per post)
  tj.py read <study_dir>/<handle>/baseline.json views likes comments
                                        one new post against the account's 30-post baseline
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PRECEDENTS = None  # bring your own: tj.py precedents --file F
CHECKS = ['bridge inside the mechanic', 'recognition survives', 'question visible in 0-1 s', 'payoff speed',
          'works muted', 'rights', 'brand fit and vetoes']


def score(vals):
    v = [int(x) for x in vals]
    if len(v) != 7 or any(x not in (0, 1, 2) for x in v):
        sys.exit('give 7 scores, each 0, 1 or 2')
    total = sum(v)
    for name, x in zip(CHECKS, v):
        print(f'  {x}  {name}')
    stop = [n for n, x in zip(CHECKS, v) if x == 0 and n in ('rights', 'brand fit and vetoes')]
    weak_bridge = v[0] < 2
    print(f'total {total}/14')
    if stop:
        print('STOP: ' + ', '.join(stop) + ' scored 0. Fix it or drop the trend.')
    elif total >= 9:
        print('GO' + (' (but the bridge is not inside the mechanic: in the study that was 0.8x vs 2.3x; find a better slot first)' if weak_bridge else ''))
    else:
        print('NO GO: under 9. Find a better slot or another trend.')


def precedents(args):
    f, bridge, kind, top = DEFAULT_PRECEDENTS, None, None, 15
    i = 0
    while i < len(args):
        if args[i] == '--bridge': bridge = args[i + 1]; i += 2
        elif args[i] == '--kind': kind = args[i + 1].lower(); i += 2
        elif args[i] == '--top': top = int(args[i + 1]); i += 2
        elif args[i] == '--file': f = args[i + 1]; i += 2
        else: i += 1
    if not f:
        sys.exit('give your own precedents file: tj.py precedents --file F (a JSON list, one object per analysed post)')
    rows = json.load(open(f))
    if bridge: rows = [r for r in rows if r.get('bridge_class') == bridge]
    if kind: rows = [r for r in rows if kind in json.dumps(r.get('trend_kind')).lower() or kind in str(r.get('trend')).lower()]
    rows.sort(key=lambda r: -(r.get('x_median') or 0))
    for r in rows[:top]:
        print(f"{r['account'][:3]} {r['n']:>2} {str(r.get('x_median') or '-'):>5}x  {r.get('bridge_class'):<8} {str(r.get('bridge_name') or ''):<24} {str(r.get('trend'))[:60]}")
        if r.get('formula'): print(f"        formula: {str(r['formula'])[:180]}")
        print(f"        {r['url']}")


def read(base_file, views, likes, comments):
    b = json.load(open(base_file))
    views, likes, comments = float(views), float(likes), float(comments)
    print(f"{b['handle']}: views {views:,.0f} = {views / b['median_views']:.2f}x median ({b['median_views']:,})")
    print(f"like/view {likes / views * 100:.2f} % vs median {b['median_like_view_pct']:.2f} %")
    print(f"comment/view {comments / views * 100:.3f} % vs median {b['median_comment_view_pct']:.3f} %")


if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    cmd, rest = sys.argv[1], sys.argv[2:]
    if cmd == 'score': score(rest)
    elif cmd == 'precedents': precedents(rest)
    elif cmd == 'read' and len(rest) == 4: read(*rest)
    else: sys.exit(__doc__)
