# Step 1 of the "natural" pass: clean background plates and person masks, at 540x960. Free and local.
import subprocess, numpy as np, sys
from scipy import ndimage as ndi
SRC = "/Users/dumitrubabara/Downloads/tiktok-noahmiguell-7693226639869742368.mp4"; GEN = "animate-real-v1.mp4"
W, H = 540, 960
def load(p):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-vf", f"fps=30,scale={W}:{H}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(-1, H, W, 3)
O, G = load(SRC), load(GEN); n = min(len(O), len(G)); O, G = O[:n], G[:n]
print("frames", n)
Po = np.median(O[::2], axis=0); Pg = np.median(G[::2], axis=0)       # clean plates (median over time)
np.save("natural/Po.npy", Po.astype(np.float32)); np.save("natural/Pg.npy", Pg.astype(np.float32))
def mask(F, P, strong=26, weak=11):
    d = np.abs(F.astype(np.float32) - P).max(axis=2); d = ndi.gaussian_filter(d, 1.2)
    s, w = d > strong, d > weak
    lab, k = ndi.label(w); keep = np.unique(lab[s]); keep = keep[keep > 0]
    m = np.isin(lab, keep)
    m = ndi.binary_closing(m, iterations=6); m = ndi.binary_fill_holes(m)
    lab, k = ndi.label(m)
    if k:
        sizes = ndi.sum(m, lab, range(1, k + 1)); m = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz > 1500])
    return m
Mo = np.stack([mask(O[i], Po) for i in range(n)]); Mg = np.stack([mask(G[i], Pg) for i in range(n)])
np.save("natural/Mo.npy", Mo); np.save("natural/Mg.npy", Mg)
print("person area share: original %.2f  generated %.2f" % (Mo.mean(), Mg.mean()))
