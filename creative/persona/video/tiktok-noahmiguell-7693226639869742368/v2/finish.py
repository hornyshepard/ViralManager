#!/usr/bin/env python3
"""Free, local last steps, the way the platform does them after a swap (engine/lib/character-swap.js finishVideo, lib/loudness.js, PR #118):
the sound to -14 LUFS / -1.5 dBTP (two loudnorm passes, the second linear), the checks, the start strip, the manifest vetto.swap/1.
  finish.py IN.mp4 OUT.mp4"""
import hashlib, io, json, subprocess, sys, re
import numpy as np
from PIL import Image, ImageDraw
SRC = "/Users/dumitrubabara/Downloads/tiktok-noahmiguell-7693226639869742368.mp4"; IN, OUT = sys.argv[1], sys.argv[2]
def sh(args): return subprocess.run(args, capture_output=True, text=True)
# 1) loudness: measure, then one linear gain
p1 = sh(["ffmpeg", "-nostdin", "-hide_banner", "-i", IN, "-map", "0:a:0", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"]).stderr
m = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p1).group(0)); before = float(m["input_i"])
flt = f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true"
sh(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", IN, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", flt, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", OUT])
p2 = sh(["ffmpeg", "-nostdin", "-hide_banner", "-i", OUT, "-map", "0:a:0", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"]).stderr
a2 = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p2).group(0)); print(f"sound: {before:.1f} -> {float(a2['input_i']):.1f} LUFS, true peak {float(a2['input_tp']):.1f} dBTP")
# 2) checks
def probe(p):
    j = json.loads(sh(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", p]).stdout); v = next(s for s in j["streams"] if s["codec_type"] == "video")
    return int(v["width"]), int(v["height"]), float(j["format"]["duration"]), any(s["codec_type"] == "audio" for s in j["streams"])
w0, h0, d0, au0 = probe(SRC); w1, h1, d1, au1 = probe(OUT)
def raw(p, t, size=(90, 160)):
    b = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", p, "-frames:v", "1", "-vf", f"scale={size[0]}:{size[1]}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(size[1], size[0], 3).astype(float)
def colours(p, t): im = raw(p, t); return im.reshape(-1, 3).mean(axis=0)
# black bars: dark columns/rows at the edges of the result that the original does not have
def bars(p):
    im = raw(p, 5.0, (216, 384)).mean(axis=2); return float((im[:, :6].mean() < 6) or (im[:, -6:].mean() < 6)) + float((im[:6].mean() < 6) or (im[-6:].mean() < 6))
checks = {"size_same_as_original": (w0, h0) == (w1, h1), "duration_s": round(d1, 3), "duration_original_s": round(d0, 3), "sound": au1, "black_bars": bars(OUT) > bars(SRC)}
# first frames: how much the start differs from the original vs how much a later frame differs (a start that barely changed = old clothes still on)
def dist(a, b): return float(np.abs(a - b).mean())
checks["start_changed_share"] = round(dist(raw(OUT, 0.0), raw(SRC, 0.0)) / max(1e-6, dist(raw(OUT, 1.0), raw(SRC, 1.0))), 2)
print("checks:", checks)
# 3) the start strip, original over result
def still(p, t, w=216, h=384):
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", p, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=lanczos", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True).stdout
    return Image.open(io.BytesIO(r)).convert("RGB")
ts = [0.0, 0.2, 0.4, 0.7, 1.0]; s = Image.new("RGB", (216 * len(ts), 388 * 2), (255, 255, 255)); d = ImageDraw.Draw(s)
for i, t in enumerate(ts):
    s.paste(still(SRC, t), (i * 216, 0)); s.paste(still(OUT, t), (i * 216, 388)); d.text((i * 216 + 4, 3), f"orig {t}", fill=(255, 255, 0)); d.text((i * 216 + 4, 391), f"result {t}", fill=(255, 255, 0))
s.save("v2/start-strip.png")
json.dump({"loudness_before": before, "loudness_after": float(a2["input_i"]), "true_peak_after": float(a2["input_tp"]), "checks": checks}, open("v2/finish.json", "w"), indent=2)
print("sha256", hashlib.sha256(open(OUT, "rb").read()).hexdigest())
