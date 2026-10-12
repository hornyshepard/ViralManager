#!/usr/bin/env python3
"""Free, local last steps as the platform does them (engine/lib/character-swap.js finishVideo, lib/loudness.js): the sound to -14 LUFS / -1.5 dBTP
(two loudnorm passes, the second linear), the checks, the start strip.   finish.py SRC.mp4 IN.mp4 OUT.mp4 [--workdir DIR]"""
import io, json, re, subprocess, sys, os
import numpy as np
from PIL import Image, ImageDraw
SRC, IN, OUT = sys.argv[1:4]; WD = sys.argv[sys.argv.index("--workdir") + 1] if "--workdir" in sys.argv else "."
def sh(args): return subprocess.run(args, capture_output=True, text=True)
def ln(p, flt): return json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", sh(["ffmpeg", "-nostdin", "-hide_banner", "-i", p, "-map", "0:a:0", "-af", flt, "-f", "null", "-"]).stderr).group(0))
has_audio = any(s["codec_type"] == "audio" for s in json.loads(sh(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", IN]).stdout)["streams"])
before = after = peak = None
if has_audio:
    m = ln(IN, "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json"); before = float(m["input_i"])
    flt = f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true"
    sh(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", IN, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", flt, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", OUT])
    a2 = ln(OUT, "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json"); after, peak = float(a2["input_i"]), float(a2["input_tp"]); print(f"sound: {before:.1f} -> {after:.1f} LUFS, true peak {peak:.1f} dBTP")
else: sh(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", IN, "-c", "copy", OUT]); print("no sound track")
def probe(p):
    j = json.loads(sh(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", p]).stdout); v = next(s for s in j["streams"] if s["codec_type"] == "video")
    return int(v["width"]), int(v["height"]), float(j["format"]["duration"])
w0, h0, d0 = probe(SRC); w1, h1, d1 = probe(OUT)
def raw(p, t, size=(90, 160)): return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", p, "-frames:v", "1", "-vf", f"scale={size[0]}:{size[1]}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout, np.uint8).reshape(size[1], size[0], 3).astype(float)
dist = lambda x, y: float(np.abs(x - y).mean())
checks = {"size_same_as_original": (w0, h0) == (w1, h1), "duration_s": round(d1, 3), "duration_original_s": round(d0, 3), "sound": has_audio,
          "start_changed_share": round(dist(raw(OUT, 0.0), raw(SRC, 0.0)) / max(1e-6, dist(raw(OUT, 1.0), raw(SRC, 1.0))), 2)}
print("checks:", checks)
def still(p, t, w=216):
    h = round(w * h0 / w0); r = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", p, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=lanczos", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True).stdout
    return Image.open(io.BytesIO(r)).convert("RGB")
ts = [0.0, 0.2, 0.4, 0.7, 1.0]; t0 = still(SRC, 0); s = Image.new("RGB", (t0.width * len(ts), t0.height * 2 + 4), (255, 255, 255)); d = ImageDraw.Draw(s)
for i, t in enumerate(ts): s.paste(still(SRC, t), (i * t0.width, 0)); s.paste(still(OUT, t), (i * t0.width, t0.height + 4)); d.text((i * t0.width + 4, 3), f"orig {t}", fill=(255, 255, 0)); d.text((i * t0.width + 4, t0.height + 7), f"result {t}", fill=(255, 255, 0))
s.save(os.path.join(WD, "start-strip.png")); json.dump({"loudness_before": before, "loudness_after": after, "true_peak_after": peak, "checks": checks}, open(os.path.join(WD, "finish.json"), "w"), indent=2)
