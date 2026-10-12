#!/usr/bin/env python3
"""Free local step: replace objects the model INVENTED where the old person hid the background, with the real
background from another moment of the same video (a "plate" frame where the person stands elsewhere).

  patch_zone.py FINAL.jpg --orig ORIGINAL.jpg --plate PLATE.jpg --zone x0,y0,x1,y1 --side left
                --new-edge "y:x,y:x,..." --old-edge "y:x,y:x,..." [--ref-box x0,y0,x1,y1] [--grain 1.2]

Edits FINAL.jpg in place. All coordinates are full-size pixels (trace them with frames.py grid).
--side      which side of the NEW person the zone is on (left or right).
--new-edge  the new person's outline next to the zone, as y:x points from top to bottom.
--old-edge  the old person's outline in the PLATE frame; pixels on the zone side of it show real background.
--ref-box   background visible in both ORIGINAL and PLATE, to match exposure (default: the zone's outer quarter).
Between the old edge and the new edge no frame shows the background: that strip gets, per row, the plain wall or
counter colour next to the old edge (95th percentile of brightness, so dark objects like a plug do not smear in),
plus grain. Nothing is invented there.
"""
import argparse
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("final"); p.add_argument("--orig", required=True); p.add_argument("--plate", required=True)
p.add_argument("--zone", required=True); p.add_argument("--side", choices=["left", "right"], required=True)
p.add_argument("--new-edge", required=True); p.add_argument("--old-edge", required=True)
p.add_argument("--ref-box"); p.add_argument("--grain", type=float, default=1.2)
a = p.parse_args()

load = lambda f: np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
final, orig, plate = load(a.final), load(a.orig), load(a.plate)
H, W, _ = final.shape
x0, y0, x1, y1 = (int(v) for v in a.zone.split(","))
pts = lambda s: sorted((float(y), float(x)) for y, x in (t.split(":") for t in s.split(",")))
new_pts, old_pts = pts(a.new_edge), pts(a.old_edge)

if a.ref_box:
    rx0, ry0, rx1, ry1 = (int(v) for v in a.ref_box.split(","))
else:  # the quarter of the zone farthest from the person
    q = (x1 - x0) // 4
    rx0, rx1 = (x0, x0 + q) if a.side == "left" else (x1 - q, x1)
    ry0, ry1 = y0, y1
gain = orig[ry0:ry1, rx0:rx1].reshape(-1, 3).mean(0) / plate[ry0:ry1, rx0:rx1].reshape(-1, 3).mean(0)
plate = plate * gain

# Work as if the zone were on the left: mirror everything for a zone on the right.
if a.side == "right":
    final, plate = final[:, ::-1], plate[:, ::-1]
    x0, x1 = W - x1, W - x0
    new_pts = [(y, W - 1 - x) for y, x in new_pts]
    old_pts = [(y, W - 1 - x) for y, x in old_pts]

ys = np.arange(H, dtype=np.float32)
interp = lambda pts: np.interp(ys, [y for y, _ in pts], [x for _, x in pts])
new, old = interp(new_pts), interp(old_pts) - 10
xx = np.arange(W, dtype=np.float32)[None, :]
zone = np.zeros((H, W), bool)
zone[y0:y1, x0:x1] = True
zone &= xx < (new[:, None] - 6)

rows = np.arange(H)
band = np.stack([plate[rows, (old - 14 - k).clip(0, W - 1).astype(int)] for k in range(40)], 1)
pick = np.argsort(band.mean(-1), 1)[:, int(0.95 * band.shape[1])]
plain = gaussian_filter(band[rows, pick], (3, 0))[:, None, :]
grain = gaussian_filter(np.random.default_rng(5).normal(0, 1, (H, W)).astype(np.float32), 0.8)
plain = plain + (grain / grain.std() * a.grain)[..., None]
w = np.clip((xx - (old[:, None] - 12)) / 12, 0, 1)[..., None]  # 12 px crossfade at the old edge
filled = plate * (1 - w) + plain * w

alpha = gaussian_filter(zone.astype(np.float32), 3)[..., None]
out = final * (1 - alpha) + filled * alpha
if a.side == "right":
    out = out[:, ::-1]
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(a.final, quality=95)
print("ok gain", np.round(gain, 3), f"patched {int(zone.sum())} px")
