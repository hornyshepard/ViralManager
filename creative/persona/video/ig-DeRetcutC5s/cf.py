"""Cloudflare Workers AI calls for this reel: keys from the environment (or engine/.env), the safety checker left on,
every paid call written to calls.manifest.json with is_ai: true and human_review: pending."""
import base64, hashlib, io, json, os, re, time, urllib.error, urllib.request
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "../../../.."))
FRANK = os.path.join(REPO, "system/characters/frank-mey")


def keys():
    vals = {k: os.environ.get(k) for k in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN")}
    env_file = os.path.join(REPO, "engine/.env")
    if not all(vals.values()) and os.path.exists(env_file):
        for line in open(env_file):
            if re.match(r"^[A-Z_]+=", line):
                k, v = line.split("=", 1)
                vals[k] = vals.get(k) or v.strip()
    if not all(vals.values()):
        raise SystemExit("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed (Cloud Agents > Secrets).")
    return vals


def img_uri(path_or_img, max_side=1536):
    im = path_or_img if isinstance(path_or_img, Image.Image) else Image.open(path_or_img)
    im = im.convert("RGB")
    im.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def video_uri(path):
    return "data:video/mp4;base64," + base64.b64encode(open(path, "rb").read()).decode()


def _urls(o):
    if isinstance(o, str):
        if o.startswith("https://"):
            yield o
    elif isinstance(o, dict):
        for v in o.values():
            yield from _urls(v)
    elif isinstance(o, list):
        for v in o:
            yield from _urls(v)


def run(model, inp, out, record, timeout=1200):
    if any(re.search("safety", k, re.I) for k in inp):
        raise SystemExit("A safety setting in a request: not sent.")
    k = keys()
    req = urllib.request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{k['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
        data=json.dumps({"model": model, "input": inp}).encode(),
        headers={"authorization": f"Bearer {k['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
    t0 = time.time()
    try:
        body = json.load(urllib.request.urlopen(req, timeout=timeout))
    except urllib.error.HTTPError as err:
        raise SystemExit(f"FAILED HTTP {err.code}: {err.read().decode()[:700]}")
    url = next(_urls(body.get("result", body)), None)
    if body.get("success") is False or not url:
        raise SystemExit(f"FAILED: {json.dumps(body)[:700]}")
    data = urllib.request.urlopen(url, timeout=300).read()
    open(out, "wb").write(data)
    entry = {"file": os.path.basename(out), "model": model, **record, "output_sha256": hashlib.sha256(data).hexdigest(),
             "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
    mf = os.path.join(HERE, "calls.manifest.json")
    prev = json.load(open(mf))["calls"] if os.path.exists(mf) else []
    json.dump({"calls": prev + [entry]}, open(mf, "w"), indent=2)
    return out
