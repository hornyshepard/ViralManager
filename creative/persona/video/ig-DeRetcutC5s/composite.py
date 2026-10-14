#!/usr/bin/env python3
"""Free: put the model's window back into the original shot 1, so the building, the zoom, the camera drift and the sash
stay the source's pixels and only what is behind the glass comes from the model.

For each frame i: register the model frame to the stabilised source frame (ECC on the wall and the window frame, which
the model keeps but re-frames with its own slow push-in), match its colour to the source room (upper pane), optionally
draw the bag logo (bag.py), then warp it with H[i] (track.py) into the glass of source frame i.

  composite.py work/pruna-animate-v2.mp4 work/shot1-frank.mp4 [--bag] [--check]
"""
import argparse, json, os, subprocess
import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, "work")
SRC = os.path.join(HERE, "source.mp4")
W, H = 1080, 1920
S = 0.25
P = 260                         # canvas rows above the anchor's top edge: the camera drifts up past it late in the shot
UPPER = (150, -90, 926, 618)    # glass panes in the anchor's framing (frame 48): x0, y0, x1, y1; the top is above its edge
LOWER = (150, 662, 926, 1355)


def frames(path):
    cap = cv2.VideoCapture(path)
    while True:
        ok, f = cap.read()
        if not ok:
            return
        yield f


def gray(f):
    return cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32) / 255


def glass_mask(grow=6, feather=5):
    """On the canvas: the anchor's framing with P rows added on top."""
    m = np.zeros((H + P, W), np.float32)
    for x0, y0, x1, y1 in (UPPER, LOWER):
        m[y0 + P - grow:y1 + P + grow, x0 - grow:x1 + grow] = 1
    return cv2.GaussianBlur(m, (0, 0), feather)


def ecc_mask():
    """Where the model and the source should agree: the wall and window frame, plus the left of the upper pane."""
    m = np.ones((H, W), np.uint8)
    m[:1360, 140:936] = 0
    m[40:560, 170:560] = 1
    return cv2.resize(m, None, fx=S, fy=S, interpolation=cv2.INTER_NEAREST)


def fill_top(reg, valid, band=300):
    """The model's push-in leaves the top of the upper pane uncovered: stretch the band below it upward. The wall is plain
    and the curtain hangs in vertical folds, so a vertical stretch reads as the same room."""
    x0, _, x1, _ = UPPER
    rows = np.where((valid[:, x0:x1] > 0.99).all(1))[0]
    W_ = reg.shape[1]
    top = int(rows[0]) + 2 if len(rows) else 0
    if top <= 2:
        return reg, valid
    span = top + band
    ys = (top + (np.arange(span, dtype=np.float32) / (span - 1)) * band).reshape(-1, 1)
    map_y = np.repeat(ys, W_, axis=1)
    map_x = np.repeat(np.arange(W_, dtype=np.float32).reshape(1, -1), span, axis=0)
    reg = reg.copy(); valid = valid.copy()
    reg[:span] = cv2.remap(reg, map_x, map_y, cv2.INTER_LINEAR)
    valid[:span] = np.maximum(valid[:span], cv2.remap(valid, map_x, map_y, cv2.INTER_LINEAR))
    return reg, valid


def colour_fit(model_ref, src_ref, region):
    x0, y0, x1, y1 = region
    a = model_ref[y0:y1, x0:x1].reshape(-1, 3).astype(np.float64)
    b = src_ref[y0:y1, x0:x1].reshape(-1, 3).astype(np.float64)
    gain = np.clip((b.mean(0) + 1) / (a.mean(0) + 1), 0.6, 1.6)
    return gain, np.zeros(3)


def graded(reg, gain, off):
    """The colour fit is read on the dim wall; on bright whites (the curtain) it would tint them cyan, so it fades out there."""
    reg = reg.astype(np.float32)
    fit = np.clip(reg * gain + off, 0, 255)
    lum = reg.mean(2, keepdims=True)
    w = np.clip((235 - lum) / 70, 0, 1)
    return reg + (fit - reg) * w


def main():
    p = argparse.ArgumentParser()
    p.add_argument("model"); p.add_argument("out")
    p.add_argument("--bag", action="store_true", help="draw the FeedMe print on the bag (bag.py)")
    p.add_argument("--check", action="store_true", help="also write work/registered.mp4 (the model frames in the anchor's framing)")
    a = p.parse_args()
    Hs = np.load(os.path.join(WORK, "H.npy"))
    n = len(Hs)
    src = [f for _, f in zip(range(n), frames(SRC))]
    mod = [f for _, f in zip(range(n), frames(a.model))]
    assert len(mod) == n, (len(mod), n)
    mh, mw = mod[0].shape[:2]
    em = ecc_mask()
    mask = glass_mask()
    bag = None
    if a.bag:
        import bag as bagmod
        bag = bagmod.Bag()
    G = np.diag([mw / W, mh / H, 1.0])     # ref coords -> model coords (full size)
    D = np.diag([S, S, 1.0])
    T = np.array([[1, 0, 0], [0, 1, -P], [0, 0, 1]], np.float64)   # canvas -> anchor's framing
    crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6)
    regs, ccs, fits = [], [], []
    for i in range(n):
        stab = cv2.warpPerspective(src[i], Hs[i], (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        t = gray(cv2.resize(stab, None, fx=S, fy=S, interpolation=cv2.INTER_AREA))
        im = gray(cv2.resize(mod[i], (t.shape[1], t.shape[0]), interpolation=cv2.INTER_AREA))
        R = np.diag([t.shape[1] / mw, t.shape[0] / mh, 1.0])
        init = (R @ G @ np.linalg.inv(D)).astype(np.float32)
        try:
            cc, w = cv2.findTransformECC(t, im, init, cv2.MOTION_HOMOGRAPHY, crit, em, 5)
            G = np.linalg.inv(R) @ w.astype(np.float64) @ D
        except cv2.error:
            cc = 0.0
        ccs.append(cc)
        reg = cv2.warpPerspective(mod[i], G @ T, (W, H + P), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_CONSTANT)
        valid = cv2.warpPerspective(np.ones((mh, mw), np.float32), G @ T, (W, H + P), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
        reg, valid = fill_top(reg, valid)
        fits.append(colour_fit(reg[P:], stab, (170, 160, 560, 560)))
        regs.append((reg, valid, stab))
    # Colour gains smoothed over time so the room does not flicker.
    gains = np.array([f[0] for f in fits]); offs = np.array([f[1] for f in fits])
    k = 9
    pad = lambda x: np.pad(x, ((k // 2, k // 2), (0, 0)), mode="edge")
    smooth = lambda x: np.array([pad(x)[j:j + k].mean(0) for j in range(n)])
    gains, offs = smooth(gains), smooth(offs)
    hold = 182      # from here the model's curtain covers the patch the colour is read from
    gains[hold:], offs[hold:] = gains[hold], offs[hold]
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                           "-c:v", "libx264", "-crf", "15", "-pix_fmt", "yuv420p", a.out], stdin=subprocess.PIPE)
    chk = None
    if a.check:
        chk = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                                "-vf", "scale=540:960", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
                                os.path.join(WORK, "registered.mp4")], stdin=subprocess.PIPE)
    coverage = []
    if bag is not None:
        reg, _, _ = regs[60]
        bag.set_ref(graded(reg[P:], gains[60], offs[60]))
    for i, (reg, valid, stab) in enumerate(regs):
        col = graded(reg, gains[i], offs[i])
        if bag is not None:
            bag.draw(col[P:], i, stab)
        alpha = mask * np.clip(valid, 0, 1)
        g = (mask > 0.5)
        coverage.append(float((valid[g] > 0.99).mean()))
        out_a = cv2.warpPerspective(alpha, Hs[i] @ T, (W, H), flags=cv2.INTER_LINEAR)
        out_c = cv2.warpPerspective(col, Hs[i] @ T, (W, H), flags=cv2.INTER_CUBIC)
        f = src[i].astype(np.float32) * (1 - out_a[..., None]) + out_c * out_a[..., None]
        ff.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
        if chk:
            chk.stdin.write(np.clip(col[P:], 0, 255).astype(np.uint8).tobytes())
    ff.stdin.close(); ff.wait()
    if chk:
        chk.stdin.close(); chk.wait()
    json.dump({"ecc": [round(float(c), 3) for c in ccs], "coverage": [round(c, 3) for c in coverage]},
              open(os.path.join(WORK, "composite.json"), "w"))
    print(a.out, "ecc min", round(min(ccs), 3), "at", int(np.argmin(ccs)), "coverage min", round(min(coverage), 3), "at", int(np.argmin(coverage)))


main()
