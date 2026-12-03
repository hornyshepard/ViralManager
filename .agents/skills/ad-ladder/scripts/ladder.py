#!/usr/bin/env python3
"""ad-ladder: read the framework, write briefs, check copy.

Usage (paths relative to the skill folder):
  python3 scripts/ladder.py show [--rung N] [--kind rungs|ideas|formats|comps|videos|kits|examples] [--lang ro|en]
  python3 scripts/ladder.py brief "R1 · I07 · F01 · C01" [--brand NAME] [--lang ro|en]
  python3 scripts/ladder.py suggest --rung N [--video] [--lang ro|en]
  python3 scripts/ladder.py check [--onscreen TEXT] [--line TEXT] [--headline TEXT] [--rung N] [--offer]
  python3 scripts/ladder.py md            # rebuild references/framework.md from data/ladder.json

The code is R<rung> · I<idea> · F<format> · C<composition> or V<video structure>; K<kit> is always the rung's kit.
Standard library only.
"""
import argparse, json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
D = json.loads((HERE / "data" / "ladder.json").read_text(encoding="utf-8"))
IDX = {x["id"]: x for k in ("ideas", "formats", "comps", "videos") for x in D[k]}


def t(obj, lang):
    return obj.get(lang) or obj.get("en") if isinstance(obj, dict) else obj


def rungs_of(x):
    return [x["r"]] if "r" in x else x.get("rungs", [])


def parse_code(code):
    parts = re.findall(r"\b([RIFCVK])(\d+)\b", code.upper())
    out = {}
    for p, n in parts:
        out[p] = f"{p}{int(n):02d}" if p in "IFCV" else int(n)
    if "R" not in out:
        sys.exit("The code needs a rung, e.g. R1 · I07 · F01 · C01")
    return out


def warn_fit(c, lang):
    msgs = []
    r = c["R"]
    for p in ("I", "F", "C", "V"):
        if p in c:
            x = IDX.get(c[p])
            if not x:
                sys.exit(f"Unknown id {c[p]}")
            if r not in rungs_of(x):
                msgs.append(f"{c[p]} is not typical for R{r} (fits R{', R'.join(map(str, rungs_of(x)))})."
                            if lang == "en" else
                            f"{c[p]} nu e tipic pentru R{r} (se potrivește pe R{', R'.join(map(str, rungs_of(x)))}).")
    f = IDX.get(c.get("F", ""))
    if f and f["video"] and "C" in c and "V" not in c:
        msgs.append("Video format: pick a V structure, not a C composition." if lang == "en"
                    else "Format video: alege o structură V, nu o compoziție C.")
    if f and not f["video"] and "V" in c:
        msgs.append("Static format: pick a C composition, not a V structure." if lang == "en"
                    else "Format static: alege o compoziție C, nu o structură V.")
    return msgs


def brief(code, brand, lang):
    c = parse_code(code)
    r = D["rungs"][c["R"]]
    k = D["kits"][c["R"]]
    L = []
    ro = lang == "ro"
    full = " · ".join([f"R{c['R']}"] + [c[p] for p in ("I", "F", "C", "V") if p in c] + [f"K{c['R']}"])
    L.append(f"# {'Fișa reclamei' if ro else 'Ad brief'}{': ' + brand if brand else ''}")
    L.append(f"**{'Cod' if ro else 'Code'}:** {full}\n")
    for m in warn_fit(c, lang):
        L.append(f"> ⚠ {m}")
    L.append(f"\n## R{r['k']} · {t(r['name'], lang)} ({r['fun']}, {r['schwartz']}, {t(r['temp'], lang)})")
    L.append(f"- {'Omul gândește' if ro else 'They think'}: {t(r['thinks'], lang)}")
    L.append(f"- {'Treaba reclamei' if ro else 'Job of the ad'}: {t(r['job'], lang)}")
    L.append(f"- {'Mutarea' if ro else 'The move'}: {t(r['move'], lang)}")
    L.append(f"- {'Produsul' if ro else 'Product'}: {t(r['product'], lang)} · CTA: {t(r['cta'], lang)}")
    L.append(f"- {'Interzis' if ro else 'Never here'}: {t(r['never'], lang)}")
    if "I" in c:
        i = IDX[c["I"]]
        L.append(f"\n## {i['id']} · {t(i['name'], lang)}")
        L.append(f"- {'Formula' if ro else 'Formula'}: {t(i['formula'], lang)}")
        L.append(f"- {'Exemplu' if ro else 'Example'} ({t(D['categories'][i['cat']], lang)}): {t(i['example'], lang)}")
    if "F" in c:
        f = IDX[c["F"]]
        L.append(f"\n## {f['id']} · {t(f['name'], lang)} ({t(f['len'], lang)})\n{t(f['desc'], lang)}")
    if "C" in c:
        x = IDX[c["C"]]
        L.append(f"\n## {x['id']} · {t(x['name'], lang)}\n{t(x['eye'], lang)}")
    if "V" in c:
        v = IDX[c["V"]]
        L.append(f"\n## {v['id']} · {t(v['name'], lang)} ({v['len']})")
        for s in v["segments"]:
            L.append(f"- {s['t']} · {t(s['label'], lang)}: {t(s['do'], lang)}")
    L.append(f"\n## K{k['r']} · {t(k['structure'], lang)}")
    L.append(f"- Hook ({'max 8 cuvinte pe ecran' if ro else 'max 8 words on screen'}):")
    for h in k["hooks"]:
        L.append(f"  - {t(h['f'], lang)}  →  {t(h['ex'], lang)}")
    L.append(f"- {'Primul rând (≤125)' if ro else 'First line (≤125)'}: {t(k['line']['f'], lang)}")
    L.append(f"- Headline (≤27): {t(k['headline']['f'], lang)}")
    L.append(f"- {'Buton' if ro else 'Button'}: {t(k['cta'], lang)}")
    L.append(f"\n## {'Măsurăm' if ro else 'We measure'}\n{t(r['kpi'], lang)}")
    L.append(f"\n## {'Reguli' if ro else 'Rules'}")
    L += [f"- {x}" for x in D["rules"][lang]]
    L.append(f"\n## {'De completat înainte să iasă' if ro else 'To fill before it ships'}")
    L.append("- " + ("Fiecare [gol] cu un fapt confirmat de brand. Ce nu are fapt rămâne afară."
                     if ro else "Every [slot] with a fact the brand confirmed. Anything without a fact stays out."))
    return "\n".join(L)


def suggest(rung, video, lang):
    ideas = [i for i in D["ideas"] if i["r"] == rung]
    fm = [f for f in D["formats"] if rung in f["rungs"] and f["video"] == video] or \
         [f for f in D["formats"] if rung in f["rungs"]]
    out = []
    for i in ideas:
        fit = i["fit"]
        fids = re.findall(r"F\d\d", fit)
        cids = re.findall(r"[CV]\d\d", fit)
        f = next((IDX[x] for x in fids if IDX[x]["video"] == video), None) or (fm[0] if fm else None)
        want = "V" if f and f["video"] else "C"
        cv = next((x for x in cids if x[0] == want), None)
        if not cv:
            pool = D["videos"] if want == "V" else D["comps"]
            cv = next((x["id"] for x in pool if rung in x["rungs"]), pool[0]["id"])
        out.append(f"R{rung} · {i['id']} · {f['id']} · {cv} · K{rung}   {t(i['name'], lang)} / {t(f['name'], lang)} / {t(IDX[cv]['name'], lang)}")
    return "\n".join(out)


AI_TELLS = [
    (r"\b(it'?s|this is) not\b[^.]{0,40}[,;]\s*(it'?s|this is)\b", "“it's not X, it's Y”"),
    (r"\bnu e\b[^.]{0,40}[,;.]\s*e\b", "„nu e X, e Y”"),
    (r"—", "em dash"),
    (r"\b(revolutionary|game[- ]changer|effortless|seamless|unlock|elevate)\b", "hype word"),
    (r"\b(revoluționar|fără efort|game changer)\b", "cuvânt de hype"),
]


def check(a):
    res = []
    def add(ok, msg):
        res.append(("ok " if ok else "FIX") + "  " + msg)
    if a.onscreen:
        n = len(a.onscreen.split())
        add(n <= 8, f"on-screen words: {n} (max 8)")
    if a.line:
        n = len(a.line)
        add(n <= 125, f"first line: {n} characters (visible up to ~125)")
    if a.headline:
        n = len(a.headline)
        add(n <= 27, f"headline: {n} characters (max 27)")
    text = " ".join(filter(None, [a.onscreen, a.line, a.headline]))
    for pat, name in AI_TELLS:
        if re.search(pat, text, re.I):
            add(False, f"AI tell: {name}")
    if re.search(r"\b(up to|până la)\b", text, re.I):
        add(False, "“up to” / „până la” in an offer: state the exact value")
    slots = re.findall(r"\[[^\]]+\]", text)
    if slots:
        add(False, f"unfilled slots: {', '.join(slots)}")
    if a.rung is not None and a.rung < 4 and re.search(r"(\d+\s?%|€|\$|\boff\b|reducere|discount|gratis|free\b)", text, re.I):
        add(False, f"offer or price language on R{a.rung}: offers belong on R5 (R4 at most)")
    if re.search(r"\b(your (anxiety|depression|debt|weight|acne)|anxietatea ta|kilogramele tale|datoriile tale)\b", text, re.I):
        add(False, "claims a personal attribute of the viewer (Meta rule)")
    print("\n".join(res) or "nothing to check")
    return 0 if all(r.startswith("ok") for r in res) else 1


def pics(x):
    ps = x.get("pics") or []
    if not ps:
        return ""
    return " Pictures: " + "; ".join(f"{'reference' if p['kind']=='ref' else 'ours'} `assets/{p['img'][4:]}` ({p['cap']['en']})" for p in ps) + "."


def md():
    L = ["# Ad ladder: the framework (generated from data/ladder.json, do not edit by hand)\n"]
    L.append("## Rungs\n")
    for r in D["rungs"]:
        L.append(f"### R{r['k']} · {r['name']['en']} ({r['fun']}, {r['schwartz']}, {r['temp']['en']})")
        for key, lab in (("thinks", "They think"), ("job", "Job"), ("move", "Move"), ("product", "Product"),
                         ("cta", "CTA"), ("kpi", "Measure"), ("never", "Never")):
            L.append(f"- {lab}: {r[key]['en']}")
        L.append("")
    L.append("## Diagnose the rung\n")
    L += [f"- {q} {a}" for q, a in D["diagnose"]["en"]]
    L.append("\n## Ideas\n")
    for i in D["ideas"]:
        flag = " (needs a confirmed fact)" if i.get("confirm") else ""
        L.append(f"- **{i['id']} · R{i['r']} · {i['name']['en']}**{flag}. Formula: {i['formula']['en']} "
                 f"Example ({D['categories'][i['cat']]['en']}): {i['example']['en']} Fits: {i['fit']}. Source: {i['src']}." + pics(i))
    L.append("\n## Formats\n")
    for f in D["formats"]:
        L.append(f"- **{f['id']} · {f['name']['en']}** ({'video' if f['video'] else 'static'}, {f['len']['en']}, R{'/R'.join(map(str, f['rungs']))}): {f['desc']['en']}" + pics(f))
    L.append("\n## Static compositions\n")
    for x in D["comps"]:
        L.append(f"- **{x['id']} · {x['name']['en']}** (R{'/R'.join(map(str, x['rungs']))}): {x['eye']['en']} For: {x['use']['en']}." + pics(x))
    L.append("\n## Video structures\n")
    for v in D["videos"]:
        L.append(f"- **{v['id']} · {v['name']['en']}** ({v['len']}, R{'/R'.join(map(str, v['rungs']))}): " +
                 "; ".join(f"{s['t']} {s['label']['en']}: {s['do']['en']}" for s in v["segments"]))
    L.append("\n## Copy kits\n")
    for k in D["kits"]:
        L.append(f"### K{k['r']} · {k['structure']['en']}")
        for h in k["hooks"]:
            L.append(f"- Hook: {h['f']['en']} → {h['ex']['en']}")
        L.append(f"- First line: {k['line']['f']['en']} → {k['line']['ex']['en']}")
        L.append(f"- Headline: {k['headline']['f']['en']}" + (f" → {k['headline']['ex']['en']}" if k['headline']['ex']['en'] else ""))
        L.append(f"- Button: {k['cta']['en']}\n")
    L.append("## Worked examples (the three current tests)\n")
    for e in D["examples"]:
        L.append(f"### {e['code']} · {e['title']['en']} ({D['categories'][e['cat']]['en']})")
        for key, lab in (("onscreen", "On screen"), ("screen", "Shot"), ("text", "Text"), ("headline", "Headline"),
                         ("cta", "Button"), ("kpi", "Measure")):
            L.append(f"- {lab}: {e[key]['en']}")
        L.append("")
    L.append("## Who sees what\n")
    L += [f"- {a}: {b}. {c}" for a, b, c in D["sequence"]["en"]]
    L.append("\n## Rules\n")
    L += [f"- {x}" for x in D["rules"]["en"]]
    out = HERE / "references" / "framework.md"
    out.write_text("\n".join(L) + "\n", encoding="utf-8")
    print(f"wrote {out}")


def show(a):
    lang = a.lang
    kinds = [a.kind] if a.kind else ["rungs", "ideas", "formats", "comps", "videos", "kits"]
    for kind in kinds:
        print(f"\n== {kind}")
        for x in D[kind]:
            rs = [x["k"]] if kind == "rungs" else ([x["r"]] if "r" in x else x.get("rungs", []))
            if a.rung is not None and a.rung not in rs:
                continue
            if kind == "rungs":
                print(f"R{x['k']} {t(x['name'], lang)} [{x['fun']}] {t(x['job'], lang)}")
            elif kind == "ideas":
                print(f"{x['id']} R{x['r']} {t(x['name'], lang)}: {t(x['formula'], lang)}  |  {t(x['example'], lang)}")
            elif kind == "kits":
                print(f"K{x['r']} {t(x['structure'], lang)}")
                for h in x["hooks"]:
                    print(f"   {t(h['f'], lang)}  |  {t(h['ex'], lang)}")
            elif kind == "examples":
                print(f"{x['code']}  {t(x['title'], lang)}: {t(x['onscreen'], lang)}")
            else:
                print(f"{x['id']} R{'/R'.join(map(str, rs))} {t(x['name'], lang)}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    a = s.add_parser("show"); a.add_argument("--rung", type=int); a.add_argument("--kind"); a.add_argument("--lang", default="en")
    b = s.add_parser("brief"); b.add_argument("code"); b.add_argument("--brand"); b.add_argument("--lang", default="en")
    g = s.add_parser("suggest"); g.add_argument("--rung", type=int, required=True); g.add_argument("--video", action="store_true"); g.add_argument("--lang", default="en")
    c = s.add_parser("check"); c.add_argument("--onscreen"); c.add_argument("--line"); c.add_argument("--headline"); c.add_argument("--rung", type=int); c.add_argument("--offer", action="store_true")
    s.add_parser("md")
    a = p.parse_args()
    if a.cmd == "show": show(a)
    elif a.cmd == "brief": print(brief(a.code, a.brand, a.lang))
    elif a.cmd == "suggest": print(suggest(a.rung, a.video, a.lang))
    elif a.cmd == "check": sys.exit(check(a))
    elif a.cmd == "md": md()


if __name__ == "__main__":
    main()
