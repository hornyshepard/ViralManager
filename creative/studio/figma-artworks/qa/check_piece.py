#!/usr/bin/env python3
"""Check a Figma piece before the team sees it (fix 5 of the 26 Nov 2026 Figma audit).

It automates the measurable lines of brand-design's Gate 7 checklist and Dumitru's standing rules. It reads what
engine/lib/figma-read-piece.txt returned from Figma (use_figma, read-only) and reports pass / warn / fail per check. It flags; people
decide. The eye checks of Gate 7 (one job, eye order, the AI finish, three options different in kind) stay manual.

Since 10 Dec 2026 the engine has the same checker (engine/lib/figma-check.js, POST /api/v1/pieces/:id/check,
vetto_piece_check), with the brand's facts from Vetto; it gives the same findings as this file on the same reading and
facts (engine/test/figma-check.test.js). This file stays for a reading saved on the Mac, with a brands/<brand>.json.

  python3 creative/studio/figma-artworks/qa/check_piece.py --reader 5:146     # prints the use_figma code for that node
  python3 creative/studio/figma-artworks/qa/check_piece.py piece.json [--brand feedme] [--out DIR]

Checks
  fonts       every text is in a real, loaded font (no missing font, no silent Inter), and in the brand's kit
  contrast    text on a solid ground: 4.5:1 (3:1 at 24 px or 18.7 px bold and up)
  on-picture  text over a photo or picture is white and has a dark fade, an outline or a shadow under it
  paint       one paint per element: no gradient with a stroke or a glow on the same element; no gradient words under 48 px
  safe-zone   words and buttons inside the format's safe zone (engine/lib/statics.js sizes; 1.91:1 and 300x250 ours)
  clipping    no text cut by the frame or by a clipping parent; no two texts on top of each other
  black       no big near-black block (his rule: no black accents; ink words are fine)
  brand       a colour the brand keeps as an accent (brands/<brand>.json "accent_only") is not used as the ground
  marks       face, logo, app icon or BLOB present: needs a tick from Dumitru or Alina
  guides      safe-zone or first-screen guides still visible (hide before export)
  copy        engine/lib/copylint.js on every text (generic words, bait, dead openers)
  facts       amounts other than the brand's own, "up to", features not built without "coming soon"
  export      file weight at 1x: 150 KB for display banners (300x250 and other IAB sizes)
"""
import argparse, json, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]

# safe zones [top, right, bottom, left] in px; the first three from engine/lib/statics.js SIZES
SAFE = {(1080, 1920): ([270, 140, 672, 72], "engine", True), (1080, 1350): ([72] * 4, "engine", False),
        (1080, 1080): ([64] * 4, "engine", False), (1200, 628): ([48] * 4, "ours", False), (300, 250): ([16] * 4, "ours", False)}
DISPLAY = {(300, 250), (728, 90), (160, 600), (300, 600), (320, 50), (320, 100), (970, 250), (336, 280)}
GUIDE_NAMES = ("safe zone guide", "first screen line")


def lum(hx):
    r, g, b = (int(hx[i:i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def mix(top, a, bottom):
    t = [int(top[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(bottom[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x * a + y * (1 - a)):02X}" for x, y in zip(t, b))


def ratio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def overlap(a, b):
    if not a or not b:
        return 0
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[0] + a[2], b[0] + b[2]), min(a[1] + a[3], b[1] + b[3])
    return max(0, x2 - x1) * max(0, y2 - y1)


def covers(back, front, share=0.6):
    area = front[2] * front[3] if front else 0
    return area and overlap(back, front) >= share * area


def solid(node):
    """The node's top visible solid colour and its alpha (fill opacity x layer opacity), or None."""
    for p in reversed(node.get("f", [])):
        if p["t"] == "SOLID":
            return p["c"], p["o"] * node.get("op", 1)
    return None


def has(node, kind):
    return any(p["t"].startswith(kind) for p in node.get("f", []))


def is_line(n):
    """An open path (a rule, an underline, a strike-through) paints only its stroke: Figma ignores its fill.
    Reads from read_piece.js since 1 Dec 2026 carry "open"; older reads fall back to a thin stroked vector."""
    if n["k"] != "VECTOR":
        return False
    if "open" in n:
        return n["open"] == 1
    b = n.get("b")
    return bool(n.get("st")) and bool(b) and min(b[2], b[3]) <= 30


def near(a, b, tol=12):
    return all(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) <= tol for i in (1, 3, 5))


def copylint(texts):
    if not texts:
        return {}
    js = ("import { lint } from %s; let s=''; process.stdin.on('data',d=>s+=d); process.stdin.on('end',()=>{"
          "const t=JSON.parse(s); const o={}; for (const [k,v] of Object.entries(t)) { const r=lint(v,{onScreen:true}); "
          "if (r.length) o[k]=r; } process.stdout.write(JSON.stringify(o)); });") % json.dumps(str(ROOT / "engine/lib/copylint.js"))
    try:
        r = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps(texts), capture_output=True, text=True, timeout=60)
        return json.loads(r.stdout or "{}")
    except Exception as e:  # the copy check is a helper; the rest still runs
        return {"_error": [str(e)]}


def check(spec, brand):
    W, H = spec["root"]["w"], spec["root"]["h"]
    nodes = spec["nodes"]
    for n in nodes:  # a line's fill never shows: drop it so it is not read as a ground or a block (false fail, 1 Dec 2026)
        if is_line(n):
            n.pop("f", None)
    by = {n["i"]: n for n in nodes}
    vis = [n for n in nodes if n["v"] and n.get("b")]
    texts = [n for n in vis if n["k"] == "TEXT" and n.get("tx") and n["tx"]["c"].strip()]
    in_guide = lambda n: any(g in (by[a]["n"].lower()) for a in ancestors(n, by) for g in GUIDE_NAMES) or any(g in n["n"].lower() for g in GUIDE_NAMES)
    R = []
    add = lambda chk, lvl, msg, node=None: R.append({"check": chk, "level": lvl, "msg": msg, "node": node["n"] if node else "", "id": node["id"] if node else ""})

    # fonts
    for t in texts:
        tx = t["tx"]
        if tx["miss"]:
            add("fonts", "fail", f'missing font {tx["fam"]} {tx["sty"]}: it shows in a fallback', t)
        elif tx["fam"] == "Inter" and "Inter" not in brand.get("fonts", []):
            add("fonts", "fail", "text landed in Inter (the importer's fallback), not the intended font", t)
        elif brand.get("fonts") and tx["fam"] not in brand["fonts"]:
            add("fonts", "warn", f'{tx["fam"]} is not in the brand kit: chosen on purpose?', t)

    # what sits under each text: earlier (painted below), visible, overlapping, not a guide
    for t in texts:
        if in_guide(t):
            continue
        tb, size, bold = t["b"], t["tx"]["sz"], any(w in t["tx"]["sty"] for w in ("Bold", "Black", "Heavy", "SemiBold"))
        # pre-order walk: everything with a lower index is painted earlier (ancestors included)
        below = sorted((n for n in vis if n["i"] < t["i"] and n["k"] != "TEXT" and n.get("f") and not in_guide(n)
                        and covers(n["b"], tb, 0.3)), key=lambda n: n["i"])
        fill = solid(t)
        if not fill:
            if any(p["t"].startswith("GRADIENT") for p in t.get("f", [])) and size < 48:
                add("paint", "fail", f"gradient on words at {size:.0f} px: words stay one colour (his rule)", t)
            continue
        fg = fill[0]
        # only what lies above the last fully opaque solid ground counts (a button over a photo is a solid ground)
        opaque = [k for k, n in enumerate(below) if solid(n) and solid(n)[1] >= 0.95 and not has(n, "IMAGE") and covers(n["b"], tb, 0.95)
                  and not ("picture" in n["n"].lower() or "photo" in n["n"].lower())]
        if opaque:
            below = below[opaque[-1]:]
        picture = any(has(n, "IMAGE") for n in below)
        placeholder = any("picture" in n["n"].lower() or "photo" in n["n"].lower() for n in below)
        if picture or placeholder:
            fade = any(has(n, "GRADIENT") and covers(n["b"], tb, 0.6) for n in below)
            outline = bool(t.get("st")) or any(e["t"] == "DROP_SHADOW" for e in t.get("fx", []))
            if lum(fg) < 0.8:
                add("on-picture", "fail", f"text over a picture is {fg}, not white (his rule: white words over photo, video, glass)", t)
            elif not (fade or outline):
                add("on-picture", "warn", "white text over a picture with no dark fade, outline or shadow under it: check on the real photo", t)
            continue
        # solid ground: composite the stack from the bottom up
        ground = "#FFFFFF"
        for n in below:
            s = solid(n)
            if s:
                ground = mix(s[0], s[1], ground) if s[1] < 1 else s[0]
            elif has(n, "GRADIENT"):
                stops = [x for p in n["f"] if p["t"].startswith("GRADIENT") for x in p["s"]]
                if stops:  # worst stop for this text
                    worst = min((mix(c, a, ground) for c, a, _ in stops), key=lambda g: ratio(fg, g))
                    ground = worst
        if t.get("op", 1) < 1:
            fg = mix(fg, t["op"], ground)
        need = 3.0 if size >= 24 or (bold and size >= 18.66) else 4.5
        r = ratio(fg, ground)
        if r < need:
            add("contrast", "fail", f"{r:.1f}:1 ({fg} on {ground}), needs {need}:1 at {size:.0f} px", t)

    # one paint per element (shapes and frames; native text outlines are allowed)
    for n in vis:
        if n["k"] == "TEXT" or in_guide(n):
            continue
        grad = has(n, "GRADIENT")
        glow = any(e["t"] in ("DROP_SHADOW", "INNER_SHADOW") and e["ox"] == 0 and e["oy"] == 0 and (e["r"] or 0) >= 8 for e in n.get("fx", []))
        stroke = n.get("st") and any(p["t"] == "SOLID" for p in n["st"])
        base = solid(n)
        other_stroke = stroke and (not base or any(p.get("c") != base[0] for p in n["st"] if p["t"] == "SOLID"))
        if (grad and (stroke or glow)) or (other_stroke and glow):
            add("paint", "fail", "more than one paint on one element (gradient / stroke of another colour / glow): pick one", n)

    # safe zone
    key = (W, H)
    if key in SAFE:
        (t_, r_, b_, l_), src, strict = SAFE[key]
        x0, y0, x1, y1 = l_, t_, W - r_, H - b_
        for n in vis:
            is_btn = n["k"] != "TEXT" and re.search(r"\b(button|cta)\b", n["n"], re.I)
            if (n["k"] == "TEXT" and n.get("tx") and n["tx"]["c"].strip() and not in_guide(n)) or is_btn:
                if is_btn or not any(re.search(r"\b(button|cta)\b", by[a]["n"], re.I) for a in ancestors(n, by)):
                    x, y, w, h = n["b"]
                    if x < x0 - 1 or y < y0 - 1 or x + w > x1 + 1 or y + h > y1 + 1:
                        lvl = "fail" if strict else "warn"
                        add("safe-zone", lvl, f"outside the {W}x{H} safe zone ({src}): platform UI or the edge can cover it", n)
    elif W == 390:
        for t in texts:
            x, y, w, h = t["b"]
            if not in_guide(t) and (x < 19 or x + w > W - 19):
                add("safe-zone", "warn", "closer than 20 px to the phone's edge", t)

    # clipping and text on text
    for t in texts:
        x, y, w, h = t["b"]
        if x < -1 or y < -1 or x + w > W + 1 or y + h > H + 1:
            add("clipping", "fail", "text runs past the frame's edge and is cut", t)
        c = t.get("clip")
        if c is not None and c != 0 and by[c].get("b"):
            cx, cy, cw, ch = by[c]["b"]
            if x < cx - 1 or y < cy - 1 or x + w > cx + cw + 1 or y + h > cy + ch + 1:
                add("clipping", "fail", f'text is cut by "{by[c]["n"]}"', t)
    for i, a in enumerate(texts):
        for b in texts[i + 1:]:
            if not in_guide(a) and not in_guide(b) and overlap(a["b"], b["b"]) > 0.15 * min(a["b"][2] * a["b"][3], b["b"][2] * b["b"][3]):
                add("clipping", "warn", f'sits on top of "{b["n"]}"', a)

    # big near-black blocks
    for n in vis:
        s = solid(n)
        if n["k"] != "TEXT" and s and lum(s[0]) < 0.012 and s[1] * n.get("op", 1) > 0.5 and n["b"][2] * n["b"][3] > 0.02 * W * H and not in_guide(n):
            add("black", "warn", f"near-black block ({s[0]}) over {100 * n['b'][2] * n['b'][3] / (W * H):.0f}% of the piece: his rule is no black accents", n)

    # a brand colour that is an accent only, used as a ground (brands/<brand>.json "accent_only")
    acc = brand.get("accent_only")
    if acc:
        for c in acc["colours"]:
            hits = [n for n in vis if n["k"] != "TEXT" and solid(n) and near(solid(n)[0], c.upper()) and solid(n)[1] > 0.5
                    and not in_guide(n)]
            share = sum(n["b"][2] * n["b"][3] for n in hits) / (W * H)
            if share > acc.get("max_share", 0.25):
                big = max(hits, key=lambda n: n["b"][2] * n["b"][3])
                add("brand", "fail", f"{c} covers about {100 * min(share, 1):.0f}% of the piece: {acc.get('note', 'an accent colour, not a ground')}", big)

    # marks that need a tick
    for n in vis:
        label = (n.get("mc") or "") + " " + n["n"]
        for m in brand.get("needs_tick", []):
            if re.search(r"\b" + re.escape(m.lower()) + r"\b", label.lower()) and not (n["k"] == "TEXT"):
                add("marks", "warn", f'"{m}" is on the piece: only with a tick from Dumitru or Alina', n)
                break

    # guides
    for n in nodes:
        if n["v"] and any(g in n["n"].lower() for g in GUIDE_NAMES) and not any(g in by[a]["n"].lower() for a in ancestors(n, by) for g in GUIDE_NAMES):
            add("guides", "warn", "guide is visible: hide it before export", n)

    # copy and facts
    all_text = {t["id"]: t["tx"]["c"] for t in texts if not in_guide(t)}
    for nid, issues in copylint(all_text).items():
        t = next((x for x in texts if x["id"] == nid), None)
        for i in issues:
            add("copy", "warn", i, t)
    joined = " ".join(all_text.values())
    allowed = brand.get("amounts_allowed", [])
    for t in texts:
        if in_guide(t):
            continue
        c = t["tx"]["c"]
        for amt in re.findall(r"[€$£]\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?(?:€|EUR|euro)", c):
            if allowed and amt.replace(" ", "") not in allowed:
                add("facts", "warn", f'amount "{amt}" is not the brand\'s ({", ".join(allowed)}): check it is real', t)
        if re.search(r"\bup to\b", c, re.I):
            add("facts", "warn", '"up to": one value per offer', t)
        for f in brand.get("not_built", []):
            if f in c.lower() and "coming soon" not in joined.lower() and "soon" not in joined.lower():
                add("facts", "fail", f'"{f}" is not built yet and the piece does not say "coming soon"', t)

    # export weight
    ex = spec.get("export") or {}
    if "jpg" in ex:
        best = min(ex["jpg"], ex.get("png", ex["jpg"]))
        if key in DISPLAY and best > 150 * 1024:
            add("export", "fail", f"{best // 1024} KB at 1x: display banners must be under 150 KB", None)
    return R


def ancestors(n, by):
    out, p = [], n.get("p")
    while p is not None:
        out.append(p)
        p = by[p].get("p")
    return out


def ancestors_idx(n, by):
    return set(ancestors(n, by))


def report(spec, R):
    lines = [f'# Check: {spec["root"]["name"]} ({spec["root"]["w"]}x{spec["root"]["h"]})', ""]
    fails = [r for r in R if r["level"] == "fail"]
    warns = [r for r in R if r["level"] == "warn"]
    lines.append(f"{len(fails)} fail, {len(warns)} warn. A fail is fixed before the team sees the piece; a warn is looked at.")
    ran = ["fonts", "contrast", "on-picture", "paint", "safe-zone", "clipping", "black", "brand", "marks", "guides", "copy", "facts", "export"]
    lines += ["", "| Check | Result |", "|---|---|"]
    for c in ran:
        rs = [r for r in R if r["check"] == c]
        lv = "fail" if any(r["level"] == "fail" for r in rs) else "warn" if rs else "pass"
        lines.append(f"| {c} | {lv}{' (' + str(len(rs)) + ')' if rs else ''} |")
    if R:
        lines += ["", "| Level | Check | Layer | What |", "|---|---|---|---|"]
        for r in sorted(R, key=lambda r: (r["level"] != "fail", r["check"])):
            lines.append(f'| {r["level"]} | {r["check"]} | {r["node"]} `{r["id"]}` | {r["msg"]} |')
    ex = spec.get("export") or {}
    if "jpg" in ex:
        lines += ["", f'Export at 1x: PNG {ex["png"] // 1024} KB, JPG {ex["jpg"] // 1024} KB (guides included if visible).']
    lines += ["", "Still by eye (brand-design checklist.md): one job, eye order, small size, the AI finish, options different in kind."]
    return "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", nargs="?")
    ap.add_argument("--reader", help="print the use_figma code for this node id and exit")
    ap.add_argument("--brand", default="feedme")
    ap.add_argument("--out", help="folder for check.md and check.json (default: next to the spec)")
    a = ap.parse_args()
    if a.reader:
        print((ROOT / "engine/lib/figma-read-piece.txt").read_text().replace("__ROOT_ID__", a.reader))
        return
    if not a.spec:
        ap.error("give a spec file or --reader")
    spec = json.loads(Path(a.spec).read_text())
    spec = spec.get("result", spec) if isinstance(spec, dict) else spec
    bf = HERE / "brands" / f"{a.brand}.json"
    brand = json.loads(bf.read_text()) if bf.exists() else {}
    R = check(spec, brand)
    out = Path(a.out) if a.out else Path(a.spec).parent
    out.mkdir(parents=True, exist_ok=True)
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", spec["root"]["name"]).strip("-")[:60] or "piece"
    (out / f"check-{stem}.md").write_text(report(spec, R))
    (out / f"check-{stem}.json").write_text(json.dumps(R, ensure_ascii=False, indent=1))
    print(report(spec, R))
    sys.exit(1 if any(r["level"] == "fail" for r in R) else 0)


if __name__ == "__main__":
    main()
