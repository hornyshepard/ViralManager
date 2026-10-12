#!/usr/bin/env python3
"""Natural pass (free, local): the generated person on the ORIGINAL real background.
  composite.py MATTE.mov OUT.mp4 [--sharpen 0.6] [--grain 2.0] [--erode 1.0] [--only 0.7,5.2,10.5]
Inputs: the original video, the generated video (animate-real-v1.mp4), its person matte (transparent ProRes from bria/v-rmbg-3.0),
the clean original background plate and the original person masks (natural/Po_clean2.npy, Mo2.npy at 540x960)."""
import argparse, subprocess, sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
ap = argparse.ArgumentParser(); ap.add_argument("matte"); ap.add_argument("out")
ap.add_argument("--sharpen", type=float, default=0.6); ap.add_argument("--grain", type=float, default=2.0); ap.add_argument("--erode", type=float, default=1.0)
ap.add_argument("--only", help="comma separated seconds: write PNG stills instead of a video"); a = ap.parse_args()
SRC = "/Users/dumitrubabara/Downloads/tiktok-noahmiguell-7693226639869742368.mp4"; GEN = "animate-real-v1.mp4"; W, H = 1080, 1920; FS = W * H * 3
Plate = np.asarray(Image.fromarray(np.load("natural/Po_clean2.npy").astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32)
Mo = np.load("natural/Mo2.npy")
def reader(path, pix, extra=()):
    return subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, *extra, "-vf", f"fps=30,scale={W}:{H}:flags=lanczos,format={pix}", "-f", "rawvideo", "-pix_fmt", pix, "-"], stdout=subprocess.PIPE)
def read(p, n):
    b = p.stdout.read(n); return None if len(b) < n else b
rO, rG, rM = reader(SRC, "rgb24"), reader(GEN, "rgb24"), reader(a.matte, "rgba")
rng = np.random.default_rng(8)
only = {int(round(float(t) * 30)) for t in a.only.split(",")} if a.only else None
enc = None if only else subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-i", SRC, "-map", "0:v", "-map", "1:a",
    "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", a.out], stdin=subprocess.PIPE)
i = 0
while True:
    bo, bg, bm = read(rO, FS), read(rG, FS), read(rM, W * H * 4)
    if bo is None or bg is None or bm is None: break
    if only is not None and i not in only: i += 1; continue
    O = np.frombuffer(bo, np.uint8).reshape(H, W, 3).astype(np.float32)
    G = np.frombuffer(bg, np.uint8).reshape(H, W, 3).astype(np.float32)
    A = np.frombuffer(bm, np.uint8).reshape(H, W, 4)[..., 3].astype(np.float32) / 255.0
    # person alpha: pull the edge in a little (no generated-background fringe), then feather
    if a.erode > 0: A = ndi.grey_erosion(A, size=(3, 3)) if a.erode >= 1 else A
    A = np.clip((ndi.gaussian_filter(A, 1.1) - 0.08) / 0.84, 0, 1)
    # the real background: the original frame, except where the ORIGINAL person was: there the clean plate
    mo = np.asarray(Image.fromarray((Mo[min(i, len(Mo) - 1)] * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255.0
    ao = np.clip(ndi.gaussian_filter(ndi.grey_dilation(mo, size=(9, 9)), 3.0) * 1.4, 0, 1)[..., None]
    BG = (1 - ao) * O + ao * Plate
    # the generated person: a touch of crispness (the fabric came out too smooth) and fine grain
    P = G
    if a.sharpen > 0: P = G + a.sharpen * (G - ndi.gaussian_filter(G, sigma=(1.4, 1.4, 0)))
    if a.grain > 0:
        n = ndi.gaussian_filter(rng.normal(0, 1, (H, W)).astype(np.float32), 0.7); n = n / n.std() * a.grain
        P = P + n[..., None]
    out = np.clip(A[..., None] * P + (1 - A[..., None]) * BG, 0, 255).astype(np.uint8)
    if only is not None: Image.fromarray(out).save(f"natural/still-{i/30:.1f}s.png")
    else: enc.stdin.write(out.tobytes())
    i += 1
if enc: enc.stdin.close(); enc.wait()
print("frames", i)
