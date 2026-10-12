#!/usr/bin/env python3
"""The Pruna animation instruction, composed as the platform does (engine/lib/character-swap.js videoInstruction) plus an optional emotion timeline.
  instruction.py --sheet DIR --who "young man" --scene "..." [--emotions FILE] --out instr.txt"""
import argparse, json, os, re
p = argparse.ArgumentParser(); p.add_argument("--lock", help="text file with a CHARACTER LOCK block used instead of the sheet description"); p.add_argument("--sheet", required=True); p.add_argument("--who", default="young man"); p.add_argument("--scene", required=True); p.add_argument("--emotions"); p.add_argument("--out", required=True); a = p.parse_args()
LOCK = open(a.lock).read().strip() if a.lock else None
c = json.load(open(os.path.join(a.sheet, "character.json"))); n = c["name"]
bare = lambda s: re.sub(r":\s+", ", ", re.sub(r"[.;,]+$", "", str(s or "").strip()))
lower_first = lambda s: (s[0].lower() + s[1:]) if re.match(r"^(A|An|The)\s|^[A-Z][a-z]", s) else s
describe = " ".join(x for x in [f"{n} is {lower_first(bare(c['who']))}.", f"{n} wears {lower_first(bare(c['outfit']))}.",
    c.get("style") and c["look"] == "ps2" and f"{n} keeps the look of the approved pictures: {lower_first(bare(c['style']))}.",
    f"Keep on {n}: {'; '.join(bare(x) for x in c['must_keep'])}.", f"Avoid on {n}: {'; '.join(bare(x) for x in c['never'])}."] if x)
parts = [f"Replace the {a.who} in the video with {n}, the man in the image, from the very first frame.", LOCK or describe,
    "He wears this outfit from the very first frame; nothing of the original person's clothes stays, not even for the first half second.",
    "Keep every movement, the timing, the facial expressions, the camera, the place, the weather, the light and the sound exactly as in the source video; he is affected by the weather and light exactly like the original person. Only the person changes.",
    open(a.emotions).read().strip() if a.emotions else "", f"In the source, {a.scene}."]
open(a.out, "w").write(" ".join(x for x in parts if x)); print(len(" ".join(x for x in parts if x)), "characters")
