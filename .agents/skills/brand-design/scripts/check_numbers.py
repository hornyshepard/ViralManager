#!/usr/bin/env python3
"""Check 1, the numbers: measure each finished piece exactly the way the CARI galleries were measured and rank the
target aesthetic among all 90.

  python3 check_numbers.py <target-slug> <piece.png> [more pieces or a folder] [--out numbers-check.json]

Prints, per piece: the target's rank (1 = closest of 90), the five nearest aesthetics, and where the piece sits
against the target's own range (saturation, lightness, contrast p10-p90; warm and cool share). Read it like this:
  costume piece   -> the target should rank 1-5; worse means a part is off (usually palette or grade, see the deltas)
  by-parts piece  -> 10-30 is normal (the point is to read as 2026); 1-3 means it is still a costume
Numbers cannot see type, motifs or layout, so a costume can rank badly and still be right by eye (the Boho costume
ranked 11-19 and the blind judge still named it at 88-92). The blind judge (blind_test.py) is the real check."""
import glob
import json
import os
import sys

ROOT = "/Users/dumitrubabara/Downloads/ViralManager/research/cari"
sys.path.insert(0, os.path.join(ROOT, "tools"))
NUM = ["lightness_mean", "contrast_sd", "dark_share", "bright_share", "saturation_mean", "colourfulness",
       "warm_share", "cool_share", "edge_density", "grain", "empty_space", "aspect"]


def main():
    args = sys.argv[1:]
    out = None
    if "--out" in args:
        i = args.index("--out")
        out = args[i + 1]
        args = args[:i] + args[i + 2:]
    if len(args) < 2:
        sys.exit(__doc__)
    import numpy as np
    from measure_cari import aggregate, measure
    target, paths = args[0], args[1:]
    files = []
    for p in paths:
        files += sorted(glob.glob(os.path.join(p, "*.png")) + glob.glob(os.path.join(p, "*.jpg"))) if os.path.isdir(p) else [p]
    allagg = json.load(open(os.path.join(ROOT, "metrics", "_all.json")))
    keys = [k for k, v in allagg.items() if v]
    if target not in keys:
        sys.exit(f"unknown slug {target}; see research/cari/decoded/")
    vec = lambda a: [a[k] for k in NUM] + list(np.array(a["hue_hist12"]) * 2)
    X = np.array([vec(allagg[k]) for k in keys])
    mu, sd = X.mean(0), X.std(0) + 1e-9
    Z = (X - mu) / sd
    t = allagg[target]
    res = {}
    for f in files:
        a = aggregate([measure(f)])
        d = np.sqrt(((Z - (np.array(vec(a)) - mu) / sd) ** 2).sum(1))
        order = [keys[i] for i in np.argsort(d)]
        rank = order.index(target) + 1
        name = os.path.splitext(os.path.basename(f))[0]
        flags = []
        for k in ("saturation_mean", "lightness_mean", "contrast_sd"):
            lo, hi = t[k + "_p10"], t[k + "_p90"]
            if a[k] < lo:
                flags.append(f"{k.split('_')[0]} {a[k]} below {lo}-{hi}")
            elif a[k] > hi:
                flags.append(f"{k.split('_')[0]} {a[k]} above {lo}-{hi}")
        for k in ("warm_share", "cool_share"):
            if abs(a[k] - t[k]) > 0.2:
                flags.append(f"{k.split('_')[0]} {a[k]} vs gallery {t[k]}")
        res[name] = {"target": target, "rank_of_90": rank, "top5": order[:5], "off_range": flags,
                     "piece": {k: a[k] for k in ("saturation_mean", "lightness_mean", "contrast_sd", "warm_share", "cool_share")},
                     "palette": [p["hex"] for p in a["palette"][:6]]}
        print(f"{name:28s} {target} rank {rank:2d}/90   nearest: {', '.join(order[:5])}")
        if flags:
            print("    off the gallery range: " + "; ".join(flags))
    if out:
        json.dump(res, open(out, "w"), indent=1)
        print("saved", out)


if __name__ == "__main__":
    main()
