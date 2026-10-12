# Clean original background plate: per-pixel median over the frames where that pixel is NOT inside the (dilated) original person mask.
import subprocess, numpy as np
from scipy import ndimage as ndi
SRC = "/Users/dumitrubabara/Downloads/tiktok-noahmiguell-7693226639869742368.mp4"
W, H = 540, 960
b = subprocess.run(["ffmpeg", "-v", "error", "-i", SRC, "-vf", f"fps=30,scale={W}:{H}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
O = np.frombuffer(b, np.uint8).reshape(-1, H, W, 3)
Mo = np.load("natural/Mo.npy")[:len(O)]
Md = np.stack([ndi.binary_dilation(m, iterations=14) for m in Mo[::2]])          # dilated person masks, every 2nd frame
Os = O[::2][:len(Md)]
plate = np.zeros((H, W, 3), np.float32); holes = np.zeros((H, W), bool)
for y0 in range(0, H, 80):
    blk = Os[:, y0:y0 + 80].astype(np.float32); mk = Md[:, y0:y0 + 80]
    blk[mk] = np.nan
    cnt = (~mk).sum(axis=0)
    with np.errstate(all="ignore"):
        med = np.nanmedian(blk, axis=0)
    holes[y0:y0 + 80] = cnt < 4
    plate[y0:y0 + 80] = np.nan_to_num(med, nan=0.0)
if holes.any():                                                                  # never uncovered: fill from the plain median
    Pfull = np.median(O[::2], axis=0).astype(np.float32); plate[holes] = Pfull[holes]
np.save("natural/Po_clean.npy", plate); print("holes px:", int(holes.sum()), "of", H * W)
