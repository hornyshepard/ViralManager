#!/usr/bin/env python3
"""Merge one research direction into the brand's Vetto `research` stage body, without touching the other direction.

Research has two directions (3 Dec 2026) and Vetto has one `research` stage. Each direction owns its own keys:
  market-brand     scope brand/market/competitors/product/service, their findings, why_scope, competitors,
                   ad_messages, voice, demand, openings, vetoed_competitors, unknowns, market_brand
  culture-audience scope niche, findings.niche, culture_audience
A new version = the latest body (from vetto_stage research) with this direction's keys replaced, the other's kept.

Usage:
  python3 -I merge_research.py --direction market-brand --block research/<brand>/market-brand/market-brand.json \
      [--latest latest-body.json] [--out merged.json]
--latest is the `body` of the latest research version, saved to a file (omit it, or pass a missing file, for none).
Prints what Vetto will still call missing (the same rules as engine/lib/stages.js research.check) and the size.
Exit 1 when the merged body breaks a rule that stops a save (over 200 KB, not an object).
"""
import json
import os
import sys

OWN = {
    'market-brand': {'scopes': ['brand', 'market', 'competitors', 'product', 'service'],
                     'keys': ['why_scope', 'competitors', 'ad_messages', 'voice', 'demand', 'openings',
                              'vetoed_competitors', 'unknowns', 'market_brand']},
    'culture-audience': {'scopes': ['niche'], 'keys': ['culture_audience']},
}
SCOPES = ['brand', 'market', 'competitors', 'product', 'service', 'niche']


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def load(path, default):
    if not path or not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def missing(b):
    """engine/lib/stages.js STAGES.research.check, in Python."""
    m = []
    scope = [s for s in b.get('scope') or [] if s in SCOPES]
    if not scope:
        m.append('scope: one or more of ' + ', '.join(SCOPES))
    if not str(b.get('why_scope') or '').strip():
        m.append('why_scope: why this scope for this test')
    for s in scope:
        items = (b.get('findings') or {}).get(s) or []
        if not items:
            m.append(f'findings.{s}: at least one finding with its source')
        elif any(not str((f or {}).get('source') or '').strip() for f in items):
            m.append(f'findings.{s}: every finding needs a source')
    if 'competitors' in scope and not any(str((c or {}).get('name') or '').strip() for c in b.get('competitors') or []):
        m.append('competitors: at least one, with its name and link')
    return m


def merge(latest, block, direction):
    own = OWN[direction]
    out = json.loads(json.dumps(latest or {}))
    # scope: the other direction's scopes stay, ours come from the block
    keep = [s for s in out.get('scope') or [] if s not in own['scopes']]
    ours = [s for s in block.get('scope') or [] if s in own['scopes']]
    out['scope'] = [s for s in SCOPES if s in keep + ours]
    findings = {k: v for k, v in (out.get('findings') or {}).items() if k not in own['scopes']}
    for s in ours:
        findings[s] = (block.get('findings') or {}).get(s, [])
    out['findings'] = findings
    for k in own['keys']:
        if k in block:
            out[k] = block[k]
    # culture-audience alone (no market-brand yet): it may give why_scope, never replace the market-brand one
    if direction == 'culture-audience' and not str(out.get('why_scope') or '').strip() and block.get('why_scope'):
        out['why_scope'] = block['why_scope']
    out.setdefault('unknowns', [])
    return out


def main():
    direction = arg('--direction')
    if direction not in OWN or not arg('--block'):
        sys.exit(__doc__)
    block = load(arg('--block'), None)
    if not isinstance(block, dict):
        sys.exit(f'{arg("--block")}: not a JSON object')
    foreign = [k for k in block if k not in OWN[direction]['keys'] + ['scope', 'findings', 'why_scope']]
    if foreign:
        print(f'note: keys this direction does not own are ignored: {", ".join(foreign)}')
    merged = merge(load(arg('--latest'), {}), block, direction)
    text = json.dumps(merged, ensure_ascii=False)
    out = arg('--out')
    if out:
        with open(out, 'w') as f:
            f.write(json.dumps(merged, ensure_ascii=False, indent=1))
    print(f'size: {len(text):,} characters (Vetto keeps up to 200,000)')
    gaps = missing(merged)
    print('Vetto will say missing:' if gaps else 'Vetto will say nothing is missing.')
    for g in gaps:
        print('  -', g)
    if len(text) > 200000:
        print('too long: keep quotes and links in the body, whole pages in the research folder')
        sys.exit(1)
    if not out:
        print(json.dumps(merged, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
