# Refine the original clean plate: re-detect the original person against the CLEAN plate (the first plate still held a ghost of the jacket on the van), rebuild the plate, twice.
import subprocess, numpy as np
from scipy import ndimage as ndi
SRC = "/Users/dumitrubabara/Downloads/tiktok-noahmiguell-7693226639869742368.mp4"
W, H = 540, 960
b = subprocess.run(["ffmpeg", "-v", "error", "-i", SRC, "-vf", f"fps=30,scale={W}:{H}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
O = np.frombuffer(b, np.uint8).reshape(-1, H, W, 3)
def mask(F, P, strong=24, weak=10):
    d = np.abs(F.astype(np.float32) - P).max(axis=2); d = ndi.gaussian_filter(d, 1.2)
    s, w = d > strong, d > weak
    lab, k = ndi.label(w); keep = np.unique(lab[s]); keep = keep[keep > 0]
    m = np.isin(lab, keep); m = ndi.binary_closing(m, iterations=6); m = ndi.binary_fill_holes(m)
    lab, k = ndi.label(m)
    if k:
        sizes = ndi.sum(m, lab, range(1, k + 1)); m = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz > 1500])
    return m
P = np.load("natural/Po_clean.npy")
for it in range(2):
    Mo = np.stack([mask(O[i], P) for i in range(len(O))])
    Md = np.stack([ndi.binary_dilation(m, iterations=16) for m in Mo[::2]]); Os = O[::2][:len(Md)]
    newP = np.zeros((H, W, 3), np.float32); holes = np.zeros((H, W), bool)
    for y0 in range(0, H, 80):
        blk = Os[:, y0:y0 + 80].astype(np.float32); mk = Md[:, y0:y0 + 80]; blk[mk] = np.nan
        holes[y0:y0 + 80] = (~mk).sum(axis=0) < 4
        with np.errstate(all="ignore"): newP[y0:y0 + 80] = np.nan_to_num(np.nanmedian(blk, axis=0), nan=0.0)
    newP[holes] = P[holes]
    print("iteration", it + 1, "plate change %.2f" % np.abs(newP - P).mean(), "| holes", int(holes.sum()), "| person share %.2f" % Mo.mean()); P = newP
np.save("natural/Po_clean2.npy", P); np.save("natural/Mo2.npy", Mo)
