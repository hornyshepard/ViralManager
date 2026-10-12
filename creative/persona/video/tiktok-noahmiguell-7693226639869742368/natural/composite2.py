#!/usr/bin/env python3
"""Natural pass v2 (free, local): the generated person on the ORIGINAL real background.
  composite2.py MATTE_GEN.mov MATTE_ORIG.mov OUT.mp4 [--sharpen 0.6] [--grain 2.0] [--only 0.7,5.2]
Where the ORIGINAL person hid the street, the pixel is taken from the nearest moment in time when it was free (real footage), brightness-matched to the current frame."""
import argparse, subprocess, numpy as np
from PIL import Image
from scipy import ndimage as ndi
ap = argparse.ArgumentParser(); ap.add_argument("matte_gen"); ap.add_argument("matte_orig"); ap.add_argument("out")
ap.add_argument("--sharpen", type=float, default=0.6); ap.add_argument("--grain", type=float, default=2.0); ap.add_argument("--only"); ap.add_argument("--gen", default="animate-real-v1.mp4", help="the generated video the person is taken from"); a = ap.parse_args()
SRC = "/Users/dumitrubabara/Downloads/tiktok-noahmiguell-7693226639869742368.mp4"; GEN = a.gen
W, H, w, h = 1080, 1920, 540, 960
def stream(path, size, pix, vf_extra=""):
    sw, sh = size
    return subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps=30,scale={sw}:{sh}:flags=lanczos{vf_extra},format={pix}", "-f", "rawvideo", "-pix_fmt", pix, "-"], stdout=subprocess.PIPE)
def read_all(path, size, pix, ch):
    b = stream(path, size, pix).stdout.read(); return np.frombuffer(b, np.uint8).reshape(-1, size[1], size[0], ch)
# ---- half-resolution original frames and the original person's alpha -> "free" masks and the nearest-free-frame index
Oh = read_all(SRC, (w, h), "rgb24", 3); Ao = read_all(a.matte_orig, (w, h), "rgba", 4)[..., 3]
n = min(len(Oh), len(Ao)); Oh, Ao = Oh[:n], Ao[:n]
Mo2 = np.load("natural/Mo2.npy")[:n]
busy = np.stack([ndi.binary_dilation((x > 25) | (m & ndi.binary_dilation(x > 25, iterations=30)), iterations=12) for x, m in zip(Ao, Mo2)])   # person (matte, plus my plate-difference mask only near it) + a safety margin
# clean street plate from the EXACT matte: per-pixel median over the frames where the (dilated) person is not there
Plate_half = np.zeros((h, w, 3), np.float32); cnt_free = np.zeros((h, w), np.int16)
for y0 in range(0, h, 60):
    blk = Oh[::2, y0:y0 + 60].astype(np.float32); mk = busy[::2, y0:y0 + 60]; blk[mk] = np.nan
    cnt_free[y0:y0 + 60] = (~mk).sum(axis=0)
    with np.errstate(all="ignore"): Plate_half[y0:y0 + 60] = np.nan_to_num(np.nanmedian(blk, axis=0), nan=0.0)
hole = cnt_free < 3
if hole.any():
    _, (iy, ix) = ndi.distance_transform_edt(hole, return_indices=True); Plate_half = Plate_half[iy, ix]
print("plate holes: %.2f%% of pixels" % (100 * hole.mean()))
Image.fromarray(np.clip(Plate_half, 0, 255).astype(np.uint8)).save("natural/plate3.png")
# a pixel is only 'free' in a frame if it also LOOKS like the clean street (the matte misses blurred limbs)
bad = np.stack([ndi.gaussian_filter(np.abs(Oh[t].astype(np.float32) - Plate_half).max(axis=2), 1.0) > 22 for t in range(n)])
busy_fill = busy | bad
idx = np.full((n, h, w), -1, np.int16); last = np.full((h, w), -1, np.int16)
for t in range(n):
    last = np.where(~busy_fill[t], t, last).astype(np.int16); idx[t] = last
nxt = np.full((h, w), -1, np.int16); idx2 = np.full((n, h, w), -1, np.int16)
for t in range(n - 1, -1, -1):
    nxt = np.where(~busy_fill[t], t, nxt).astype(np.int16); idx2[t] = nxt
tt = np.arange(n, dtype=np.int16)[:, None, None]
dp = np.where(idx >= 0, tt - idx, 9999); dn = np.where(idx2 >= 0, idx2 - tt, 9999)
best = np.where(dp <= dn, idx, idx2); never = (idx < 0) & (idx2 < 0)
del idx, idx2, dp, dn
print("pixels never free at some frame: %.2f%%" % (100 * never.mean()), "| frames", n)
yy, xx = np.mgrid[0:h, 0:w]
rO, rG, rM, rA = stream(SRC, (W, H), "rgb24"), stream(GEN, (W, H), "rgb24"), stream(a.matte_gen, (W, H), "rgba"), stream(a.matte_orig, (W, H), "rgba")
def read(p, nb):
    b = p.stdout.read(nb); return None if len(b) < nb else b
rng = np.random.default_rng(8)
only = {int(round(float(t) * 30)) for t in a.only.split(",")} if a.only else None
enc = None if only else subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-i", SRC, "-map", "0:v", "-map", "1:a",
    "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", a.out], stdin=subprocess.PIPE)
i = 0
while i < n:
    bo, bg, bm, ba = read(rO, W * H * 3), read(rG, W * H * 3), read(rM, W * H * 4), read(rA, W * H * 4)
    if None in (bo, bg, bm, ba): break
    if only is not None and i not in only: i += 1; continue
    O = np.frombuffer(bo, np.uint8).reshape(H, W, 3).astype(np.float32); G = np.frombuffer(bg, np.uint8).reshape(H, W, 3).astype(np.float32)
    Ag = np.frombuffer(bm, np.uint8).reshape(H, W, 4)[..., 3].astype(np.float32) / 255.0
    Aorig = np.frombuffer(ba, np.uint8).reshape(H, W, 4)[..., 3].astype(np.float32) / 255.0
    # fill from the nearest free frame (half-res), brightness-matched on a ring around the busy area, then upsampled
    src_t = best[i]; fill = Plate_half.copy()          # the street is static: one clean plate, no per-pixel frame switching (it left thin seams)
    ring = ndi.binary_dilation(busy[i], iterations=10) & ~busy[i]
    if ring.sum() > 200:
        cur = Oh[i][ring].astype(np.float32).mean(axis=0); ref = Plate_half[ring].mean(axis=0)
        fill = fill * np.clip(cur / np.maximum(ref, 1), 0.9, 1.1)
    fill_up = np.asarray(Image.fromarray(np.clip(fill, 0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32)
    mo_up = np.asarray(Image.fromarray((Mo2[i] * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255.0
    bad_up = np.asarray(Image.fromarray((ndi.binary_dilation(bad[i], iterations=2) * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255.0
    cover = np.maximum(np.maximum(Aorig, mo_up * np.asarray(Image.fromarray((ndi.binary_dilation(busy[i], iterations=4) * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255.0), bad_up)
    ao = np.clip(ndi.gaussian_filter(ndi.grey_dilation(cover, size=(21, 21)), 4.0) * 1.6, 0, 1)[..., None]
    nzb = ndi.gaussian_filter(rng.normal(0, 1, (H, W)).astype(np.float32), 0.7); fill_up = fill_up + (nzb / nzb.std() * a.grain)[..., None]
    BG = (1 - ao) * O + ao * fill_up
    # the generated person: matte edge pulled in and feathered, a touch of crispness, fine grain
    A = ndi.grey_erosion(Ag, size=(3, 3)); A = np.clip((ndi.gaussian_filter(A, 1.1) - 0.08) / 0.84, 0, 1)
    P = G + a.sharpen * (G - ndi.gaussian_filter(G, sigma=(1.4, 1.4, 0))) if a.sharpen > 0 else G
    if a.grain > 0:
        nz = ndi.gaussian_filter(rng.normal(0, 1, (H, W)).astype(np.float32), 0.7); P = P + (nz / nz.std() * a.grain)[..., None]
    out = np.clip(A[..., None] * P + (1 - A[..., None]) * BG, 0, 255).astype(np.uint8)
    if only is not None: Image.fromarray(out).save(f"natural/still2-{i/30:.1f}s.png")
    else: enc.stdin.write(out.tobytes())
    i += 1
if enc: enc.stdin.close(); enc.wait()
print("frames written", i)
