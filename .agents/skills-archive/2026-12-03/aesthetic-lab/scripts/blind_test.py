#!/usr/bin/env python3
"""Check 2, the blind judge: build an anonymous test so a fresh agent, who never saw our brief or the decode, says
which aesthetic each piece belongs to.

  python3 blind_test.py <job folder> <target-slug> <piece.png> [more pieces] [--prefix name] [--seed N]
      [--neighbours slug,slug,...]

Makes <blind>/sets/<prefix>-set<A-F>-N.jpg (CARI contact sheets of the target + 5 neighbours, letters shuffled),
<blind>/pieces/<prefix>-pieceN.png (pieces shuffled, renamed) and <job>/blind-key-<prefix>.json (the answer; it
lives outside the blind folder so the judge cannot open it). <blind> is creative/studio/blind-tests/<prefix>/ (or
--blind-dir): a neutral path, because the judge sees the path, and a job folder named after the aesthetic
(2026-12-01-kraan-frutiger-aero) would hand it the answer. The script refuses a blind path that names any of the six
aesthetics. Neighbours: the decode's own neighbours first (the looks it is most
easily confused with), then the nearest by numbers, so the test is hard on purpose. Prints the judge prompt to paste
into a fresh Agent call. Then score with: python3 blind_test.py score <job folder> <prefix> (prints the key)."""
import glob
import json
import os
import random
import shutil
import sys

ROOT = "/Users/dumitrubabara/Downloads/ViralManager/research/cari"
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = "/Users/dumitrubabara/Downloads/ViralManager"


def neighbours(target, n=5):
    d = json.load(open(os.path.join(ROOT, "decoded", f"{target}.json")))
    out = [x["slug"] for x in d.get("neighbours", []) if isinstance(x, dict) and x.get("slug")]
    out = [s for s in out if glob.glob(os.path.join(ROOT, "sheets", f"{s}-*.jpg"))]
    if len(out) < n:
        sys.path.insert(0, HERE)
        import numpy as np
        allagg = json.load(open(os.path.join(ROOT, "metrics", "_all.json")))
        from check_numbers import NUM
        keys = [k for k, v in allagg.items() if v]
        vec = lambda a: [a[k] for k in NUM] + list(np.array(a["hue_hist12"]) * 2)
        X = np.array([vec(allagg[k]) for k in keys])
        Z = (X - X.mean(0)) / (X.std(0) + 1e-9)
        dist = np.sqrt(((Z - Z[keys.index(target)]) ** 2).sum(1))
        for i in np.argsort(dist):
            s = keys[i]
            if s != target and s not in out and glob.glob(os.path.join(ROOT, "sheets", f"{s}-*.jpg")):
                out.append(s)
            if len(out) >= n:
                break
    return out[:n]


def build(args):
    opts = {"--prefix": "test", "--seed": "20261201", "--neighbours": "", "--blind-dir": ""}
    rest = []
    i = 0
    while i < len(args):
        if args[i] in opts:
            opts[args[i]] = args[i + 1]
            i += 2
        else:
            rest.append(args[i])
            i += 1
    job, target, pieces = os.path.abspath(rest[0]), rest[1], rest[2:]
    if not pieces:
        sys.exit(__doc__)
    prefix, rnd = opts["--prefix"], random.Random(int(opts["--seed"]))
    slugs = [target] + (opts["--neighbours"].split(",") if opts["--neighbours"] else neighbours(target))
    rnd.shuffle(slugs)
    blind = os.path.abspath(opts["--blind-dir"] or os.path.join(REPO, "creative", "studio", "blind-tests", prefix))
    low = blind.lower().replace("_", "-")
    leaks = [s for s in slugs if s in low or s.replace("-", "") in low.replace("-", "")]
    if leaks:
        sys.exit(f"blind path {blind} names {leaks}: the judge would read the answer in it; use --blind-dir")
    sets_dir, pieces_dir = os.path.join(blind, "sets"), os.path.join(blind, "pieces")
    os.makedirs(sets_dir, exist_ok=True)
    os.makedirs(pieces_dir, exist_ok=True)
    for old in glob.glob(os.path.join(blind, "*", f"{prefix}-*")):
        os.remove(old)
    key = {"target": target, "blind_dir": blind, "sets": {}, "pieces": {}}
    for letter, s in zip("ABCDEF", slugs):
        key["sets"][letter] = s
        for j, f in enumerate(sorted(glob.glob(os.path.join(ROOT, "sheets", f"{s}-*.jpg")))[:4]):
            shutil.copy(f, os.path.join(sets_dir, f"{prefix}-set{letter}-{j + 1}.jpg"))
    order = list(pieces)
    rnd.shuffle(order)
    for j, p in enumerate(order):
        shutil.copy(p, os.path.join(pieces_dir, f"{prefix}-piece{j + 1}.png"))
        key["pieces"][f"piece{j + 1}"] = os.path.splitext(os.path.basename(p))[0]
    json.dump(key, open(os.path.join(job, f"blind-key-{prefix}.json"), "w"), indent=1)
    prompt = open(os.path.join(HERE, "..", "reference", "blind-judge-prompt.md")).read()
    prompt = prompt.split("---8<---", 1)[1].strip()
    print(prompt.replace("{BLIND}", blind).replace("{PREFIX}", prefix)
          .replace("{N}", str(len(order))).replace("{LAST}", str(len(order))))
    print(f"\n[key saved to blind-key-{prefix}.json; sets: {', '.join(f'{k}={v}' for k, v in key['sets'].items())}]",
          file=sys.stderr)


def score(args):
    job, prefix = os.path.abspath(args[0]), args[1]
    key = json.load(open(os.path.join(job, f"blind-key-{prefix}.json")))
    print("target:", key["target"], "| target letter:", [k for k, v in key["sets"].items() if v == key["target"]][0])
    for k, v in key["sets"].items():
        print(f"  set {k} = {v}")
    for k, v in key["pieces"].items():
        print(f"  {k} = {v}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    score(a[1:]) if a[0] == "score" else build(a)
