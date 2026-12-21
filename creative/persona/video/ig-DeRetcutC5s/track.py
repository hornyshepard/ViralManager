#!/usr/bin/env python3
"""Free: the camera of shot 1 as one homography per frame, H[i] mapping frame REF (the anchor's frame) to frame i, then the
shot stabilised to REF's framing (work/stab.mp4, 720x1280 with the source sound) so the video model sees a locked camera
and the zoom can be put back afterwards. Consecutive frames are chained with ECC and each link is refined against REF.

  track.py [--ref 48]
"""
import argparse, json, os, subprocess
import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, "work")
SRC = os.path.join(HERE, "source.mp4")
LAST = 198
W, H = 1080, 1920
S = 0.25  # tracking scale


def frames(path):
    cap = cv2.VideoCapture(path)
    while True:
        ok, f = cap.read()
        if not ok:
            return
        yield f


def gray(f):
    g = cv2.cvtColor(cv2.resize(f, None, fx=S, fy=S, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    return cv2.GaussianBlur(g, (5, 5), 0).astype(np.float32) / 255


def scaled(Hs, s):
    D = np.diag([s, s, 1.0])
    return D @ Hs @ np.linalg.inv(D)


def ecc(template, image, init):
    crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6)
    warp = init.astype(np.float32).copy()
    try:
        cc, warp = cv2.findTransformECC(template, image, warp, cv2.MOTION_HOMOGRAPHY, crit, None, 5)
    except cv2.error:
        return init, 0.0
    return warp.astype(np.float64), cc


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--ref", type=int, default=48)
    a = p.parse_args()
    imgs = [f for i, f in zip(range(LAST + 1), frames(SRC))]
    gs = [gray(f) for f in imgs]
    n = len(imgs)
    # ECC warp w maps template coords to image coords: image(w(x)) ~ template(x). Template = REF, image = frame i.
    Hs = [None] * n
    Hs[a.ref] = np.eye(3)
    ccs = [1.0] * n
    for direction in (-1, 1):
        i = a.ref + direction
        while 0 <= i < n:
            prev = Hs[i - direction]
            step, _ = ecc(gs[i - direction], gs[i], np.eye(3))
            guess = step @ prev
            Hs[i], ccs[i] = ecc(gs[a.ref], gs[i], guess) if abs(i - a.ref) < 40 or direction > 0 else (guess, 0.0)
            if ccs[i] < 0.6:
                Hs[i] = guess
            i += direction
    full = [scaled(h, 1 / S) for h in Hs]
    np.save(os.path.join(WORK, "H.npy"), np.array(full))
    json.dump({"ref": a.ref, "cc": [round(c, 3) for c in ccs]}, open(os.path.join(WORK, "track.json"), "w"))
    scale = [float(np.sqrt(abs(np.linalg.det(h[:2, :2])))) for h in full]
    print("scale (frame i vs ref):", " ".join(f"{i}:{s:.3f}" for i, s in enumerate(scale) if i % 12 == 0))
    print("cc min:", min(ccs), "at", int(np.argmin(ccs)))
    # Stabilised shot: frame i resampled into REF's framing.
    out = os.path.join(WORK, "stab-noaudio.mp4")
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "24",
                           "-i", "-", "-vf", "scale=720:1280:flags=lanczos", "-c:v", "libx264", "-crf", "14", "-pix_fmt",
                           "yuv420p", out], stdin=subprocess.PIPE)
    for f, h in zip(imgs, full):
        st = cv2.warpPerspective(f, h, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        ff.stdin.write(st.tobytes())
    ff.stdin.close(); ff.wait()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", out, "-i", os.path.join(WORK, "shot1.mp4"), "-map", "0:v", "-map", "1:a",
                    "-c", "copy", "-shortest", os.path.join(WORK, "stab.mp4")], check=True)
    print("work/stab.mp4")


main()
