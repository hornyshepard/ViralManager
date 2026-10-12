#!/usr/bin/env python3
"""The generated person on the ORIGINAL real footage (free, local), any video.
  composite3.py --src SRC.mp4 --gen GENERATED.mp4 --matte-gen MATTE_GEN.mov --matte-orig MATTE_ORIG.mov --out OUT.mp4 [--sharpen 0.6] [--grain 1.4] [--temporal 0.35] [--only 1.0,5.5] [--workdir DIR]
Mattes = transparent ProRes from Cloudflare bria/v-rmbg-3.0. Outside the original person the pixels are the original frames (real grain and detail);
where the original person hid the scene a clean plate (per-pixel median of the frames where he is absent) is used; the generated person goes on top
with a pulled-in, feathered edge, mild sharpening, fine grain and a motion-adaptive temporal smoothing that calms texture shimmer only where little moves."""
import argparse, json, os, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ap = argparse.ArgumentParser()
for k in ["src", "gen", "matte-gen", "matte-orig", "out"]: ap.add_argument("--" + k, required=True)
ap.add_argument("--sharpen", type=float, default=0.6); ap.add_argument("--grain", type=float, default=1.4); ap.add_argument("--temporal", type=float, default=0.35)
ap.add_argument("--only"); ap.add_argument("--workdir", default="."); ap.add_argument("--no-tone", action="store_true", help="skip the background-referenced tone match"); a = ap.parse_args()
pj = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,nb_frames", "-of", "json", a.src], capture_output=True, text=True).stdout)["streams"][0]
def _fps(pj):
    r, av = eval(pj["r_frame_rate"] + ".0"), eval(pj["avg_frame_rate"] + ".0") if pj.get("avg_frame_rate", "0/0") != "0/0" else 0
    f = av if av and abs(r - av) > 1.0 else r                      # variable frame rate: ffprobe reports the maximum; the average is the real one
    return "30" if abs(f - 30) < 0.6 else str(int(round(f))) if abs(f - round(f)) < 0.2 else ("30000/1001" if abs(f - 29.97) < 0.2 else ("24000/1001" if abs(f - 23.976) < 0.1 else "%.3f" % f))
W, H, FPS = int(pj["width"]), int(pj["height"]), _fps(pj); w, h = W // 2, H // 2
def stream(path, size, pix):
    return subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps={FPS},scale={size[0]}:{size[1]}:flags=lanczos,format={pix}", "-f", "rawvideo", "-pix_fmt", pix, "-"], stdout=subprocess.PIPE)
def read_all(path, size, pix, ch):
    return np.frombuffer(stream(path, size, pix).stdout.read(), np.uint8).reshape(-1, size[1], size[0], ch)
Oh = read_all(a.src, (w, h), "rgb24", 3); Ao = read_all(a.matte_orig, (w, h), "rgba", 4)[..., 3]; n = min(len(Oh), len(Ao)); Oh, Ao = Oh[:n], Ao[:n]; Aoh = Ao
busy = np.stack([ndi.binary_dilation(x > 8, iterations=14) for x in Ao])
def plate(busy):
    P = np.zeros((h, w, 3), np.float32); cnt = np.zeros((h, w), np.int16)
    for y0 in range(0, h, 60):
        blk = Oh[::2, y0:y0 + 60].astype(np.float32); mk = busy[::2, y0:y0 + 60]; blk[mk] = np.nan; cnt[y0:y0 + 60] = (~mk).sum(axis=0)
        with np.errstate(all="ignore"): P[y0:y0 + 60] = np.nan_to_num(np.nanmedian(blk, axis=0), nan=0.0)
    hole = cnt < 3
    if hole.any():
        _, (iy, ix) = ndi.distance_transform_edt(hole, return_indices=True); Pn = P[iy, ix]
        Ps = np.stack([ndi.gaussian_filter(Pn[..., c], 14) for c in range(3)], axis=-1); k = ndi.gaussian_filter(hole.astype(np.float32), 3)[..., None]; P = np.where(hole[..., None], Ps, Pn) * 1 + 0 * k
    return P, hole
Plate, hole = plate(busy)
def gain_of(P, t):
    free = ~busy[t]
    if free.sum() < 500: return np.ones(3, np.float32)
    return np.clip(np.median(Oh[t][free].astype(np.float32) / np.maximum(P[free], 4.0), axis=0), 0.5, 1.6).astype(np.float32)
def badmask(P): return np.stack([ndi.gaussian_filter(np.abs(Oh[t].astype(np.float32) - P * gain_of(P, t)).max(axis=2), 1.0) > 22 for t in range(n)])
bad = badmask(Plate); busy2 = busy | np.stack([ndi.binary_dilation(b, iterations=2) for b in bad])        # blurred limbs the matte misses
Plate, hole = plate(busy2); bad = badmask(Plate); del busy2
print("frames", n, "| plate holes %.2f%%" % (100 * hole.mean()))
Image.fromarray(np.clip(Plate, 0, 255).astype(np.uint8)).save(os.path.join(a.workdir, "plate.png"))
# Tone match: the generated video can come out much darker or brighter than the source. Compare the two BACKGROUNDS (pixels with no person in either)
# by quantiles and use the same curve on the person, so he is exposed like the room around him.
LUT = None
if not a.no_tone:
    def sample(path, pix, ch):
        b = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps={FPS},select='not(mod(n\\,6))',scale={w}:{h}:flags=lanczos,format={pix}", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", pix, "-"], capture_output=True).stdout
        return np.frombuffer(b, np.uint8).reshape(-1, h, w, ch)
    Gs, Ms = sample(a.gen, "rgb24", 3), sample(a.matte_gen, "rgba", 4)[..., 3]; k = min(len(Gs), len(Oh[::6]), len(Ms)); Os = Oh[::6][:k]; Bs = busy[::6][:k]
    free = np.stack([~Bs[j] & ~ndi.binary_dilation(Ms[j] > 25, iterations=8) for j in range(k)])
    qs = np.linspace(0, 100, 101); LUT = []
    for ch in range(3):
        gq = np.percentile(Gs[:k][free][:, ch], qs); oq = np.percentile(Os[free][:, ch], qs)
        gq = gq + np.arange(101) * 1e-3; LUT.append((gq, np.maximum.accumulate(oq)))
    print("tone match: generated background mean %.0f -> original %.0f" % (Gs[:k][free].mean(), Os[free].mean()))
    del Gs, Ms, Os, Bs, free
rO, rG, rM = stream(a.src, (W, H), "rgb24"), stream(a.gen, (W, H), "rgb24"), stream(a.matte_gen, (W, H), "rgba")
def read(p, nb):
    b = p.stdout.read(nb); return None if len(b) < nb else b
rng = np.random.default_rng(8); only = {int(round(float(t) * eval(FPS + ".0"))) for t in a.only.split(",")} if a.only else None
enc = None if only else subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", FPS, "-i", "-", "-i", a.src, "-map", "0:v", "-map", "1:a?",
    "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", a.out], stdin=subprocess.PIPE)
prevP = prevG = None; i = 0
while i < n:
    bo, bg, bm = read(rO, W * H * 3), read(rG, W * H * 3), read(rM, W * H * 4)
    if None in (bo, bg, bm): break
    if only is not None and i not in only: i += 1; continue
    O = np.frombuffer(bo, np.uint8).reshape(H, W, 3).astype(np.float32); G = np.frombuffer(bg, np.uint8).reshape(H, W, 3).astype(np.float32)
    Ag = np.frombuffer(bm, np.uint8).reshape(H, W, 4)[..., 3].astype(np.float32) / 255.0
    if LUT is not None: G = np.stack([np.interp(G[..., c], LUT[c][0], LUT[c][1]) for c in range(3)], axis=-1).astype(np.float32)
    ring = ndi.binary_dilation(busy[i], iterations=10) & ~busy[i]
    fill = Plate.copy()
    fill = fill * gain_of(Plate, i)                                     # the plate at this frame's exposure
    fill_up = np.asarray(Image.fromarray(np.clip(fill, 0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32)
    nzb = ndi.gaussian_filter(rng.normal(0, 1, (H, W)).astype(np.float32), 0.7); fill_up = fill_up + (nzb / nzb.std() * a.grain)[..., None]
    ch = np.maximum(Aoh[i].astype(np.float32) / 255.0 * (Aoh[i] > 5), bad[i].astype(np.float32)); ch = ndi.gaussian_filter(ndi.grey_dilation(ch, size=(15, 15)), 3.0)
    ao = np.asarray(Image.fromarray((np.clip(ch * 1.6, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32)[..., None] / 255.0
    BG = (1 - ao) * O + ao * fill_up
    A = ndi.grey_erosion(Ag, size=(3, 3)); A = np.clip((ndi.gaussian_filter(A, 1.1) - 0.08) / 0.84, 0, 1)
    P = G + a.sharpen * (G - ndi.gaussian_filter(G, sigma=(1.4, 1.4, 0))) if a.sharpen > 0 else G.copy()
    if a.temporal > 0 and prevP is not None:                                       # calm texture shimmer only where little moves
        d = ndi.gaussian_filter(np.abs(G - prevG).mean(axis=2), 1.5); k = (a.temporal * np.exp(-d / 6.0))[..., None]; P = (1 - k) * P + k * prevP
    prevP, prevG = P, G
    if a.grain > 0: nz = ndi.gaussian_filter(rng.normal(0, 1, (H, W)).astype(np.float32), 0.7); P = P + (nz / nz.std() * a.grain)[..., None]
    out = np.clip(A[..., None] * P + (1 - A[..., None]) * BG, 0, 255).astype(np.uint8)
    if only is not None: Image.fromarray(out).save(os.path.join(a.workdir, f"still-{i / eval(FPS + '.0'):.1f}s.png"))
    else: enc.stdin.write(out.tobytes())
    i += 1
if enc: enc.stdin.close(); enc.wait()
print("frames written", i)
