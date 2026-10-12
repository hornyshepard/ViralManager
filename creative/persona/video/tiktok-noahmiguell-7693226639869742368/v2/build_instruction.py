# The animation instruction, composed as the platform does (engine/lib/character-swap.js videoInstruction, PR #118) plus the emotion timeline.
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); c = json.load(open(os.path.join(HERE, "..", "frank-mey", "character.json")))
bare = lambda s: re.sub(r":\s+", ", ", re.sub(r"[.;,]+$", "", str(s or "").strip()))
lower_first = lambda s: (s[0].lower() + s[1:]) if re.match(r"^(A|An|The)\s|^[A-Z][a-z]", s) else s
n = c["name"]
describe = " ".join([f"{n} is {lower_first(bare(c['who']))}.", f"{n} wears {lower_first(bare(c['outfit']))}.",
    f"Keep on {n}: {'; '.join(bare(x) for x in c['must_keep'])}.", f"Avoid on {n}: {'; '.join(bare(x) for x in c['never'])}."])
emotions = open(os.path.join(HERE, "..", "emotions.txt")).read().strip()
scene = "a young man in a denim jacket and light jeans dances on a dark street at night in Paris, in front of white vans and a tall stone apartment building, with a fixed phone camera, steps out of the frame on the left side and comes back, and ends very close to the camera"
instr = " ".join([f"Replace the young man in the video with {n}, the man in the image, from the very first frame.", describe,
    "He wears this outfit from the very first frame; nothing of the original person's clothes stays, not even for the first half second.",
    "Keep every movement, the timing, the facial expressions, the camera, the place, the weather, the light and the sound exactly as in the source video; he is affected by the weather and light exactly like the original person (wet in rain, the same shadows). Only the person changes.",
    emotions, f"In the source, {scene}."])
open(os.path.join(HERE, "instr-animate.txt"), "w").write(instr); print(len(instr), "characters")
