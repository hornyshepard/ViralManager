#!/usr/bin/env python3
"""Free: shot 2 (frames 199-293, the closed curtain) with the end card rewritten for FeedMe, same rhythm as the original.

The original's text is a flat white overlay that never moves, so it is found once (the last frame, white against the
curtain), painted out of every frame (inpainting from the curtain around it), and the new lines are drawn where and when
the old ones appeared: the headline from the first frame of the shot (where CRAFT was), the second line fading in over
frames 210-219 (where "ДОСТАВКА" was), the last line popping in at frame 230 (where the phone number was).

  card.py work/shot2-card.mp4
"""
import argparse, os, subprocess
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "../../../.."))
SRC = os.path.join(HERE, "source.mp4")
FONTS = os.path.join(REPO, "engine/public/fonts")
W, H = 1080, 1920
FIRST, LAST = 199, 293
TEXT_BAND = (170, 860, 930, 1450)     # where the old lines are (x0, y0, x1, y1)

HEADLINE = [("ORDER NOW ON", "LilitaOne-Regular.ttf", 66, 914, 0.10), ("feedmeplzthanks", "LilitaOne-Regular.ttf", 84, 1000, 0.0)]
SUBLINE = ("Download now and get a signup bonus", "Onest-Variable.ttf", 38, 1124, 0.0)
FOOTER = ("feedmeplzthanks.com", "Onest-Variable.ttf", 36, 1371, 0.04)


def frames(path):
    cap = cv2.VideoCapture(path)
    while True:
        ok, f = cap.read()
        if not ok:
            return
        yield f


def old_text_mask(last):
    g = cv2.cvtColor(last, cv2.COLOR_BGR2GRAY)
    bg = cv2.medianBlur(g, 81)
    m = ((g.astype(np.int16) - bg) > 14).astype(np.uint8)
    keep = np.zeros_like(m)
    x0, y0, x1, y1 = TEXT_BAND
    keep[y0:y1, x0:x1] = 1
    m *= keep
    m[:875] = 0                      # the sash's lit edge, not text
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    return cv2.dilate(m, np.ones((7, 7), np.uint8))


def layer(lines):
    """White text on a transparent layer; each line is (text, font, size, centre y, letter spacing as a share of size)."""
    big = 3
    im = Image.new("L", (W * big, H * big), 0)
    d = ImageDraw.Draw(im)
    for text, font_file, size, cy, track in lines:
        font = ImageFont.truetype(os.path.join(FONTS, font_file), size * big)
        if "Onest" in font_file:
            font.set_variation_by_axes([500])
        widths = [font.getlength(c) for c in text]
        gap = track * size * big
        total = sum(widths) + gap * (len(text) - 1)
        asc, desc = font.getmetrics()
        x = (W * big - total) / 2
        y = cy * big - (asc + desc) / 2
        for c, w in zip(text, widths):
            d.text((x, y), c, font=font, fill=255)
            x += w + gap
    a = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
    return cv2.GaussianBlur(a, (0, 0), 0.6)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("out")
    a = p.parse_args()
    shot = [f for i, f in enumerate(frames(SRC)) if FIRST <= i <= LAST]
    mask = old_text_mask(shot[-1])
    head, sub, foot = layer(HEADLINE), layer([SUBLINE]), layer([FOOTER])
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                           "-c:v", "libx264", "-crf", "15", "-pix_fmt", "yuv420p", a.out], stdin=subprocess.PIPE)
    for k, f in enumerate(shot):
        n = FIRST + k
        clean = cv2.inpaint(f, mask, 9, cv2.INPAINT_TELEA).astype(np.float32)
        alpha = head.copy()
        alpha = np.maximum(alpha, sub * float(np.clip((n - 210) / 9, 0, 1)))
        if n >= 230:
            alpha = np.maximum(alpha, foot)
        out = clean * (1 - alpha[..., None]) + 255 * alpha[..., None]
        ff.stdin.write(np.clip(out, 0, 255).astype(np.uint8).tobytes())
    ff.stdin.close(); ff.wait()
    print(a.out, len(shot), "frames")


main()
