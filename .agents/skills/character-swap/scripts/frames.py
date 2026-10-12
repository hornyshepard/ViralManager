#!/usr/bin/env python3
"""Look at a video or a frame before and after a character swap. Free, local (ffmpeg + Pillow + numpy/scipy).

  frames.py info VIDEO                         size, rotation, fps, audio, and brightness over time
  frames.py sheet VIDEO OUT.jpg [--start S] [--end E] [--fps 2] [--crop x,y,w,h] [--brighten 1] [--cols 8]
                                               contact sheet with the time on every tile (pick the moment,
                                               or find a moment where a hidden background is visible)
  frames.py sharp VIDEO --around T [--span 1] [--box fx0,fy0,fx1,fy1]
                                               sharpest frames near T (box as fractions of the frame)
  frames.py frame VIDEO T OUT.jpg              one full-size upright frame (phone rotation applied)
  frames.py grid IMAGE OUT.jpg --box x0,y0,x1,y1 [--step 50] [--brighten 2] [--scale 1.5]
                                               crop with a labelled pixel grid, to trace outlines and boxes
  frames.py compare OUT.jpg IMG ... [--box x0,y0,x1,y1] [--height 1400] [--brighten 1]
                                               images side by side (same crop), e.g. original | swap | mask
"""
import argparse, glob, json, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance


def run(cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def info(a):
    meta = json.loads(run(["ffprobe", "-v", "error", "-show_entries",
                           "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames:stream_side_data=rotation",
                           "-of", "json", a.video]))
    for s in meta["streams"]:
        if s.get("codec_type") in ("video", "audio"):
            rot = next((d.get("rotation") for d in s.get("side_data_list", []) if "rotation" in d), 0)
            print({k: s.get(k) for k in ("codec_type", "codec_name", "width", "height", "r_frame_rate", "nb_frames")}, "rotation", rot)
    if not any(s.get("codec_type") == "audio" for s in meta["streams"]):
        print("no audio track")
    print("duration", meta["format"]["duration"])
    out = run(["ffmpeg", "-v", "error", "-i", a.video, "-vf", "fps=2,scale=64:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-",
               "-f", "null", "-"])
    t, rows = None, []
    for line in out.splitlines():
        if "pts_time:" in line:
            t = float(line.split("pts_time:")[1].split()[0])
        elif "YAVG=" in line and t is not None:
            rows.append(f"{t:.1f}s:{float(line.split('=')[1]):.0f}")
    print("brightness (0-255) every 0.5 s:", " ".join(rows))


def sheet(a):
    tmp = tempfile.mkdtemp()
    vf = [f"fps={a.fps}"]
    if a.crop:
        x, y, w, h = a.crop.split(",")
        vf.append(f"crop={w}:{h}:{x}:{y}")
    vf.append("scale=360:-2")
    cmd = ["ffmpeg", "-v", "error", "-ss", str(a.start)] + (["-to", str(a.end)] if a.end else []) + ["-i", a.video, "-vf", ",".join(vf), "-q:v", "3", f"{tmp}/f_%04d.jpg"]
    subprocess.run(cmd, check=True)
    files = sorted(glob.glob(f"{tmp}/f_*.jpg"))
    tw, th = Image.open(files[0]).size
    rows = (len(files) + a.cols - 1) // a.cols
    g = Image.new("RGB", (tw * a.cols, th * rows))
    for i, f in enumerate(files):
        im = ImageEnhance.Brightness(Image.open(f)).enhance(a.brighten)
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, 58, 18), fill="black")
        d.text((4, 3), f"{a.start + i / a.fps:.1f}s", fill="yellow")
        g.paste(im, ((i % a.cols) * tw, (i // a.cols) * th))
    g.save(a.out, quality=90)
    print(a.out, g.size, f"{len(files)} tiles")


def sharp(a):
    from scipy.ndimage import laplace
    tmp = tempfile.mkdtemp()
    start = max(a.around - a.span, 0)
    subprocess.run(["ffmpeg", "-v", "error", "-ss", str(start), "-t", str(2 * a.span), "-i", a.video, "-vf", "fps=10,scale=720:-2",
                    "-q:v", "2", f"{tmp}/n_%04d.jpg"], check=True)
    fx0, fy0, fx1, fy1 = (float(v) for v in a.box.split(","))
    scores = []
    for i, f in enumerate(sorted(glob.glob(f"{tmp}/n_*.jpg"))):
        g = np.asarray(Image.open(f).convert("L")).astype(np.float32)
        H, W = g.shape
        scores.append((laplace(g[int(H * fy0):int(H * fy1), int(W * fx0):int(W * fx1)]).var(), start + i / 10))
    for s, t in sorted(scores, reverse=True)[:6]:
        print(f"{t:.1f}s sharpness {s:.1f}")


def frame(a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a.t), "-i", a.video, "-frames:v", "1", "-q:v", "1", a.out], check=True)
    print(a.out, Image.open(a.out).size)


def grid(a):
    x0, y0, x1, y1 = (int(v) for v in a.box.split(","))
    c = ImageEnhance.Brightness(Image.open(a.image).convert("RGB").crop((x0, y0, x1, y1))).enhance(a.brighten)
    c = c.resize((int(c.width * a.scale), int(c.height * a.scale)))
    d = ImageDraw.Draw(c)
    for x in range(0, x1 - x0, a.step):
        d.line((x * a.scale, 0, x * a.scale, c.height), fill=(255, 0, 0))
        d.text((x * a.scale + 2, 2), str(x0 + x), fill="yellow")
    for y in range(0, y1 - y0, a.step):
        d.line((0, y * a.scale, c.width, y * a.scale), fill=(255, 0, 0))
        d.text((2, y * a.scale + 2), str(y0 + y), fill="yellow")
    c.save(a.out, quality=90)
    print(a.out, "labels are full-size pixel coordinates")


def compare(a):
    ims = [Image.open(p).convert("RGB") for p in a.images]
    if a.box:
        box = tuple(int(v) for v in a.box.split(","))
        ims = [im.crop(box) for im in ims]
    ims = [ImageEnhance.Brightness(im.resize((int(im.width * a.height / im.height), a.height))).enhance(a.brighten) for im in ims]
    g = Image.new("RGB", (sum(im.width for im in ims) + 20 * (len(ims) - 1), a.height), "white")
    x = 0
    for im in ims:
        g.paste(im, (x, 0)); x += im.width + 20
    g.save(a.out, quality=90)
    print(a.out, g.size)


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sub = p.add_subparsers(dest="cmd", required=True)
s = sub.add_parser("info"); s.add_argument("video"); s.set_defaults(fn=info)
s = sub.add_parser("sheet"); s.add_argument("video"); s.add_argument("out")
s.add_argument("--start", type=float, default=0); s.add_argument("--end", type=float); s.add_argument("--fps", type=float, default=2)
s.add_argument("--crop"); s.add_argument("--brighten", type=float, default=1); s.add_argument("--cols", type=int, default=8); s.set_defaults(fn=sheet)
s = sub.add_parser("sharp"); s.add_argument("video"); s.add_argument("--around", type=float, required=True)
s.add_argument("--span", type=float, default=1); s.add_argument("--box", default="0.3,0.25,0.7,0.5"); s.set_defaults(fn=sharp)
s = sub.add_parser("frame"); s.add_argument("video"); s.add_argument("t", type=float); s.add_argument("out"); s.set_defaults(fn=frame)
s = sub.add_parser("grid"); s.add_argument("image"); s.add_argument("out"); s.add_argument("--box", required=True)
s.add_argument("--step", type=int, default=50); s.add_argument("--brighten", type=float, default=2); s.add_argument("--scale", type=float, default=1.5); s.set_defaults(fn=grid)
s = sub.add_parser("compare"); s.add_argument("out"); s.add_argument("images", nargs="+"); s.add_argument("--box")
s.add_argument("--height", type=int, default=1400); s.add_argument("--brighten", type=float, default=1); s.set_defaults(fn=compare)
a = p.parse_args()
a.fn(a)
