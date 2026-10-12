#!/usr/bin/env python3
"""Paid step (about 0.0225 USD/s): cut the person out of a video with Cloudflare bria/v-rmbg-3.0, transparent ProRes 4444.
  matte_video.py IN.mp4 OUT.mov [--url https://...] """
import argparse, base64, hashlib, json, os, re, subprocess, sys, time, urllib.request
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; MODEL = "bria/v-rmbg-3.0"
p = argparse.ArgumentParser(); p.add_argument("video"); p.add_argument("out"); p.add_argument("--url"); a = p.parse_args()
dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.video], capture_output=True, text=True, check=True).stdout)
print(f"{os.path.basename(a.video)}: {dur:.1f} s, estimate {dur * 0.0225:.2f} USD")
video = a.url or "data:video/mp4;base64," + base64.b64encode(open(a.video, "rb").read()).decode()
inp = {"video": video, "background_color": "Transparent", "output_container_and_codec": "mov_proresks", "auto_zoom": False, "preserve_audio": False, "spill_suppression": 0}
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run", data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
t0 = time.time()
try: body = json.load(urllib.request.urlopen(req, timeout=1200))
except urllib.error.HTTPError as err:
    msg = re.sub(r"https?://[^ ]+", "[url]", err.read().decode())[:600]
    sys.exit("FAILED HTTP %s: %s" % (err.code, msg))
print("answer keys:", list(body.get("result", body).keys()) if isinstance(body.get("result", body), dict) else type(body))
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url: sys.exit(f"FAILED: {json.dumps(body)[:500]}")
data = urllib.request.urlopen(url, timeout=600).read(); open(a.out, "wb").write(data)
print(a.out, len(data), "bytes", round(time.time() - t0), "s")
