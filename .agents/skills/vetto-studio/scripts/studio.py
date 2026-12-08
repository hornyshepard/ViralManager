#!/usr/bin/env python3
"""Vetto Studio: a reference in, pictures and video out, built on what we already have.

One folder per job in creative/studio/<date>-<slug>/ of the team's Vetto folder (VETTO_HOME, else the main checkout;
notes and job.json in git, media stays local):
  ref/       what the team sent (photos, videos, a downloaded TikTok/IG link)
  look/      free, local: video info, a contact sheet, key frames
  out/       what was generated
  job.json   brief, every call (model, prompt, refs, cost), every yes/no

Free commands:
  studio.py new  REF [REF ...] --brief "..." [--slug name] [--brand SLUG]   start a job (REF = file or https link)
  studio.py look JOB                                          info + contact sheet + key frames of every video in ref/
  studio.py frame JOB VIDEO SECONDS                           one full-size frame into look/
  studio.py assets [--all]                                    what is already built: characters, props, approved refs, past picks, past no's
  studio.py sheet JOB                                         contact sheet of out/ to review side by side
  studio.py pick JOB FILE yes|no --why "..."                  record the team's verdict (also goes to creative/studio/taste.jsonl)
  studio.py spend                                             what the studio spent, today and this month
  studio.py jobs                                              recent jobs and where each stands

Paid commands print the estimate and stop. They call the provider ONLY with --go, after a yes in chat. With --go they
first ask Vetto whether the brand's monthly cap allows it, and after the call write the cost into Vetto (one cost record,
system/COST-RECORD.md; tools/vetto-cost). The brand: --brand SLUG (kept in job.json), or VETTO_BRAND. VETTO_URL and
VETTO_KEYS come from the environment or engine/.env. VETTO_COST=off runs without the check; the cost then waits for
`vetto_cost.py flush`.
  studio.py image JOB --prompt "..." [--ref PATH ...] [--ratio 9:16] [--n 1] [--tag v1] [--go]
      google/nano-banana-pro on Cloudflare, about 0.15 USD per picture, up to 14 refs (keep it to 2-5).
  studio.py video JOB --prompt "..." [--first IMG] [--last IMG] [--ref IMG ...] [--seconds 5] [--model mini|fast|full]
                  [--ratio 9:16] [--res 720p] [--person] [--tag v1] [--go]
      bytedance/seedance-2.0-* on Cloudflare: mini 0.09 USD/s, fast 0.12 USD/s, full about 0.15 USD/s at 720p, 4-12 s.
      --person when an input picture shows one of OUR AI characters (use_virtual_avatar). Real people are refused: no workaround.
  studio.py swap JOB --video CLIP --prompt "..." --ref IMG [--ref IMG ...] [--kmode pro|standard] [--tag v1] [--go]
      kwaivgi/kling-v3-omni-video on Replicate, edits the source video (a real person -> our character):
      about 0.168 USD/s (pro), 0.126 (standard), 3 s billed at least, parts of 3-10 s.

Paths in --ref/--first/--last can be relative to the repo root (system/characters/frank-mey/face.jpg) or to the job.
"""
import argparse, base64, datetime as dt, glob, hashlib, io, json, os, re, shutil, subprocess, sys, threading, time
import urllib.error, urllib.request

# The team's Vetto folder (characters, studio jobs, taste log, engine/.env): VETTO_HOME, else the main checkout on
# Dumitru's Mac, else the folder you run from. Never this skill's own folder: skills may be read from a clean copy.
_MAC = "/Users/dumitrubabara/Downloads/ViralManager"
ROOT = os.path.abspath(os.path.expanduser(os.environ.get("VETTO_HOME") or (_MAC if os.path.isdir(_MAC) else os.getcwd())))


def load_env():
    """Keys from the environment first, then from VETTO_ENV_FILE, ~/.vetto/config.env or $VETTO_HOME/engine/.env. Never printed."""
    vals = {}
    path = os.path.expanduser(os.environ.get("VETTO_ENV_FILE") or "~/.vetto/config.env")
    if not os.path.exists(path):
        path = f"{ROOT}/engine/.env"
    if os.path.exists(path):
        for line in open(path):
            if re.match(r"^[A-Z_]+=", line):
                k, v = line.split("=", 1)
                vals[k] = v.strip().strip('"')
    vals.update({k: v for k, v in os.environ.items() if k.startswith(("CLOUDFLARE_", "REPLICATE_")) or k == "PUBLIC_BASE_URL"})
    vals.setdefault("REPLICATE_API_KEY", vals.get("REPLICATE_API_TOKEN", ""))   # Replicate calls it a token
    return vals
STUDIO = f"{ROOT}/creative/studio"
TASTE = f"{STUDIO}/taste.jsonl"
SPEND = f"{STUDIO}/spend.jsonl"
NANO = ("google/nano-banana-pro", 0.15)
SEEDANCE = {"mini": ("bytedance/seedance-2.0-mini", 0.09), "fast": ("bytedance/seedance-2.0-fast", 0.12),
            "full": ("bytedance/seedance-2.0", 0.15)}
KLING = ("kwaivgi/kling-v3-omni-video", {"pro": 0.168, "standard": 0.126})
RATIOS = ["1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]
VIDEO_EXT = (".mp4", ".mov", ".m4v", ".webm", ".mkv")
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp", ".heic")
UA = "vetto-studio/1.0"


# ---------- small helpers ----------
def now():
    return dt.datetime.now().isoformat(timespec="seconds")


def die(msg):
    sys.exit(f"studio: {msg}")


def job_dir(job):
    if os.path.isdir(job):
        return os.path.abspath(job)
    hits = sorted(glob.glob(f"{STUDIO}/*{job}*"))
    hits = [h for h in hits if os.path.isdir(h)]
    if len(hits) == 1:
        return hits[0]
    die(f"job '{job}' not found" if not hits else f"job '{job}' is ambiguous: {[os.path.basename(h) for h in hits]}")


def load(jd):
    return json.load(open(f"{jd}/job.json"))


def save(jd, j):
    j["updated"] = now()
    json.dump(j, open(f"{jd}/job.json", "w"), indent=2, ensure_ascii=False)


def resolve(path, jd=None):
    for base in ([jd] if jd else []) + [os.getcwd(), ROOT]:
        p = os.path.join(base, path)
        if os.path.exists(p):
            return os.path.abspath(p)
    die(f"file not found: {path}")


def rel(p):
    return os.path.relpath(p, ROOT) if p.startswith(ROOT) else p


def env():
    return load_env()


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
                         capture_output=True, text=True)
    return json.loads(out.stdout or "{}")


def duration(path):
    return float(probe(path).get("format", {}).get("duration", 0) or 0)


def img_uri(path, side=1600):
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    im.thumbnail((side, side))
    b = io.BytesIO()
    im.save(b, "JPEG", quality=92, subsampling=0)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def ratio_of(path):
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(path))
    return min(RATIOS, key=lambda r: abs(eval(r.replace(":", "/")) - im.width / im.height))


def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"):
            yield o
    elif isinstance(o, dict):
        for v in o.values():
            yield from urls(v)
    elif isinstance(o, list):
        for v in o:
            yield from urls(v)


def next_name(jd, tag, ext):
    os.makedirs(f"{jd}/out", exist_ok=True)
    base = f"{jd}/out/{tag}"
    if not os.path.exists(base + ext):
        return base + ext
    i = 2
    while os.path.exists(f"{base}-{i}{ext}"):
        i += 1
    return f"{base}-{i}{ext}"


def vetto_cost():
    """Vetto's one cost record (system/COST-RECORD.md), from this checkout's tools/vetto-cost."""
    # the repo this skill was read from first (a clean copy of main has it too), then the team's Vetto folder
    sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../../tools/vetto-cost"),
                    os.path.join(ROOT, "tools/vetto-cost")]
    try:
        import vetto_cost as vc
    except ImportError:
        die("tools/vetto-cost/vetto_cost.py is missing in this checkout: update it before a paid call")
    return vc


def brand_of(a, jd):
    """The brand the job pays for: --brand (kept in job.json), then job.json, then VETTO_BRAND."""
    j = load(jd)
    if getattr(a, "brand", None) and j.get("brand") != a.brand:
        j["brand"] = a.brand
        save(jd, j)
    return getattr(a, "brand", None) or j.get("brand") or os.environ.get("VETTO_BRAND")


def record(jd, entry, usd, billed=None):
    """billed: the provider may have charged for this call (default: it gave a result). Only then Vetto counts it; a
    failed call that may have been billed counts at its estimate, marked "[failed, may be billed]"."""
    j = load(jd)
    j.setdefault("calls", []).append(entry)
    save(jd, j)
    os.makedirs(STUDIO, exist_ok=True)
    with open(SPEND, "a") as f:
        f.write(json.dumps({"at": now(), "job": os.path.basename(jd), "model": entry["model"], "usd": round(usd, 3),
                            "ok": "error" not in entry}) + "\n")
    if billed is None:
        billed = "error" not in entry
    if billed:
        provider = "replicate" if entry.get("kind") == "swap" else "cloudflare"
        ans = vetto_cost().after(j.get("brand") or os.environ.get("VETTO_BRAND"),
                                 f"studio: {os.path.basename(jd)} {entry.get('kind', 'call')} ({entry['model']})",
                                 provider, usd, ok="error" not in entry, started=True)
        print("Vetto: cost waits in ~/.vetto/cost-pending.jsonl (run vetto_cost.py flush)" if ans.get("pending")
              else f"Vetto: counted, this month {(ans.get('cost') or {}).get('month_usd', '?')} USD for the brand")


def estimate_and_maybe_stop(a, lines, usd, jd=None):
    print("\n".join(lines))
    print(f"\nESTIMATE: about {usd:.2f} USD")
    if not a.go:
        print("Not run. Show this estimate to the team; run again with --go only after a yes in chat.")
        sys.exit(0)
    vc = vetto_cost()
    brand = brand_of(a, jd)
    try:
        ans = vc.check(brand, usd)
    except vc.CostError as e:
        die(f"not run: {e} (VETTO_COST=off runs it without Vetto's check; the cost then waits for flush)")
    if ans.get("off"):
        print("Vetto's check is off (VETTO_COST=off): the cost will wait in ~/.vetto/cost-pending.jsonl")
    else:
        print(f"Vetto: allowed, the brand's month after this call about {ans.get('after_usd')} of {ans.get('cap_usd')} USD")


# ---------- free commands ----------
def cmd_new(a):
    day = dt.date.today().strftime("%Y%m%d")
    slug = re.sub(r"[^a-z0-9]+", "-", (a.slug or a.brief).lower()).strip("-")[:40] or "job"
    jd = f"{STUDIO}/{day}-{slug}"
    if os.path.exists(jd):
        die(f"{rel(jd)} exists; pick another --slug")
    os.makedirs(f"{jd}/ref"); os.makedirs(f"{jd}/look"); os.makedirs(f"{jd}/out")
    refs = []
    for r in a.refs:
        if r.startswith("http"):
            print(f"downloading {r} ...")
            res = subprocess.run(["yt-dlp", "-q", "--no-playlist", "-o", f"{jd}/ref/%(extractor)s-%(id)s.%(ext)s",
                                  "--write-info-json", r], capture_output=True, text=True)
            if res.returncode:
                print(f"  yt-dlp failed ({res.stderr.strip()[:300]}); save the file by hand into {rel(jd)}/ref/")
            refs.append({"source": r})
        else:
            src = resolve(r)
            dst = f"{jd}/ref/{os.path.basename(src)}"
            shutil.copy2(src, dst)
            refs.append({"source": src, "file": f"ref/{os.path.basename(src)}"})
    links = [x for x in refs if "file" not in x]
    for f in sorted(os.listdir(f"{jd}/ref")):
        if f.endswith(".info.json") or any(x.get("file") == f"ref/{f}" for x in refs):
            continue
        if links:
            links.pop(0)["file"] = f"ref/{f}"
        else:
            refs.append({"file": f"ref/{f}"})
    save(jd, {"job": os.path.basename(jd), "created": now(), "brief": a.brief, "brand": a.brand, "refs": refs,
              "parts": None, "plan": None, "calls": [], "picks": []})
    print(rel(jd))
    a.job = jd
    cmd_look(a)


def contact_sheet(video, out, fps=2, cols=6, width=240):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf",
                    f"fps={fps},scale={width}:-2,tile={cols}x{max(1, int(duration(video) * fps / cols) + 1)}",
                    "-frames:v", "1", "-q:v", "3", out], check=False)


def grab(video, t, out):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", video, "-frames:v", "1", "-q:v", "2", out],
                   check=False)


def cmd_look(a):
    jd = job_dir(a.job)
    for f in sorted(os.listdir(f"{jd}/ref")):
        p = f"{jd}/ref/{f}"
        stem = os.path.splitext(f)[0]
        if f.lower().endswith(VIDEO_EXT):
            info = probe(p)
            v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
            has_audio = any(s.get("codec_type") == "audio" for s in info.get("streams", []))
            d = float(info.get("format", {}).get("duration", 0) or 0)
            rot = (v.get("tags", {}) or {}).get("rotate") or next(
                (sd.get("rotation") for sd in v.get("side_data_list", []) if "rotation" in sd), 0)
            fps = v.get("r_frame_rate", "0/1")
            print(f"{f}: {v.get('width')}x{v.get('height')} rot {rot}, {d:.1f} s, {fps} fps, audio {'yes' if has_audio else 'no'}")
            contact_sheet(p, f"{jd}/look/{stem}-sheet.jpg", fps=2 if d <= 30 else 1)
            for t in sorted({0.1, d / 2, max(0, d - 0.2)}):
                grab(p, t, f"{jd}/look/{stem}-{t:.1f}s.jpg")
            print(f"  look/{stem}-sheet.jpg + key frames")
        elif f.lower().endswith(IMAGE_EXT):
            from PIL import Image
            im = Image.open(p)
            print(f"{f}: {im.width}x{im.height}, closest ratio {ratio_of(p)}")


def cmd_frame(a):
    jd = job_dir(a.job)
    v = resolve(a.video, jd)
    out = f"{jd}/look/{os.path.splitext(os.path.basename(v))[0]}-{a.seconds:.2f}s.jpg"
    grab(v, a.seconds, out)
    print(rel(out))


def cmd_assets(a):
    print("CHARACTERS (system/characters/, approved sheets)")
    for cj in sorted(glob.glob(f"{ROOT}/system/characters/*/character.json")):
        c = json.load(open(cj))
        refs = [r["file"] for r in c.get("refs", []) if r.get("approved")]
        print(f"- {c.get('name')} ({c.get('id')}, {c.get('look')}, {c.get('status')}): refs {', '.join(refs[:8])}"
              f"{' ...' if len(refs) > 8 else ''}")
        if a.all:
            print(f"    who: {c.get('who', '')}\n    outfit: {c.get('outfit', '')}")
            for k in ("must_keep", "never"):
                if c.get(k):
                    print(f"    {k}: " + "; ".join(c[k]))
    ar = f"{ROOT}/creative/persona/approved-refs.json"
    if os.path.exists(ar):
        j = json.load(open(ar))
        print("\nAPPROVED REFS (Figma, 14 Oct; only these as references): creative/persona/approved-refs.json")
        for k, v in (j.get("face_reference") or {}).items():
            print(f"- {k} face: {v}")
    print("\nPROPS (creative/props/)")
    for d in sorted(glob.glob(f"{ROOT}/creative/props/*/")):
        imgs = sorted(f for f in os.listdir(d) if f.lower().endswith(IMAGE_EXT))
        print(f"- {os.path.basename(d.rstrip('/'))}: {len(imgs)} pictures, e.g. {', '.join(imgs[:3])}")
    for d, what in (("creative/brand-book", "brand book (knowledge, not a rule)"),
                    ("creative/phone-library", "phone scenes for screen swaps"),
                    ("method/playbooks", "content playbooks P01-P16")):
        if os.path.isdir(f"{ROOT}/{d}"):
            print(f"\n{what.upper()}: {d}/ ({len(os.listdir(f'{ROOT}/{d}'))} entries)")
    picks = [json.loads(l) for l in open(TASTE)] if os.path.exists(TASTE) else []
    yes = [p for p in picks if p["verdict"] == "yes"][-12:]
    no = [p for p in picks if p["verdict"] == "no"][-12:]
    print("\nPAST PICKS (studio, newest last): reuse these as refs or as a starting prompt")
    for p in yes:
        print(f"- YES {p['job']}/{p['file']}: {p.get('why', '')}")
    print("\nPAST NO'S: do not repeat these")
    for p in no:
        print(f"- NO  {p['job']}/{p['file']}: {p.get('why', '')}")
    if not picks:
        print("- none yet")


def cmd_sheet(a):
    jd = job_dir(a.job)
    from PIL import Image, ImageDraw
    files = sorted(f for f in os.listdir(f"{jd}/out") if f.lower().endswith(IMAGE_EXT + VIDEO_EXT))
    if not files:
        die("out/ is empty")
    tiles = []
    for f in files:
        p = f"{jd}/out/{f}"
        if f.lower().endswith(VIDEO_EXT):
            tmp = f"{jd}/look/_mid-{f}.jpg"
            grab(p, duration(p) / 2, tmp)
            p = tmp
        im = Image.open(p).convert("RGB")
        im.thumbnail((360, 640))
        tiles.append((f, im))
    w = 380 * min(4, len(tiles)); h = 680 * ((len(tiles) + 3) // 4)
    sheet = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(sheet)
    for i, (f, im) in enumerate(tiles):
        x, y = 380 * (i % 4) + 10, 680 * (i // 4) + 10
        sheet.paste(im, (x, y)); d.text((x, y + im.height + 6), f, fill="black")
    out = f"{jd}/look/out-sheet.jpg"
    sheet.save(out, quality=88)
    print(rel(out))


def cmd_pick(a):
    jd = job_dir(a.job)
    f = os.path.basename(a.file)
    if not os.path.exists(f"{jd}/out/{f}"):
        die(f"out/{f} not found")
    j = load(jd)
    entry = {"at": now(), "job": j["job"], "file": f, "verdict": a.verdict, "why": a.why, "brief": j.get("brief")}
    call = next((c for c in reversed(j.get("calls", [])) if c.get("file") == f"out/{f}"), None)
    if call:
        entry.update({"model": call["model"], "prompt": call.get("prompt"), "refs": call.get("refs")})
    j.setdefault("picks", []).append({k: entry[k] for k in ("at", "file", "verdict", "why")})
    save(jd, j)
    with open(TASTE, "a") as fh:
        fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
    print(f"{a.verdict}: {f}")


def cmd_spend(a):
    rows = [json.loads(l) for l in open(SPEND)] if os.path.exists(SPEND) else []
    today, month = dt.date.today().isoformat(), dt.date.today().strftime("%Y-%m")
    t = sum(r["usd"] for r in rows if r["at"].startswith(today))
    m = sum(r["usd"] for r in rows if r["at"].startswith(month))
    print(f"today {t:.2f} USD, this month {m:.2f} USD, {len(rows)} calls in all (estimates; check the bills)")


def cmd_jobs(a):
    for jd in sorted(glob.glob(f"{STUDIO}/2*/"))[-15:]:
        try:
            j = load(jd)
        except Exception:
            continue
        outs = len(os.listdir(f"{jd}/out")) if os.path.isdir(f"{jd}/out") else 0
        picks = j.get("picks", [])
        yes = sum(p["verdict"] == "yes" for p in picks)
        usd = sum(c.get("usd_estimate", 0) for c in j.get("calls", []))
        todo = "  << NO VERDICT YET: studio.py pick" if outs and not picks else ""
        print(f"{j['job']}: {outs} out, {yes} yes, {len(picks) - yes} no, ~{usd:.2f} USD; {j.get('brief', '')[:70]}{todo}")


# ---------- paid commands ----------
def cf_run(model, inp, timeout):
    """(bytes, None, True) or (None, error, billed): billed is whether the failed call may have been charged (Cloudflare
    took it: a timeout, a 5xx, an answer without a result, a lost download), not when it was refused first (HTTP 4xx)."""
    e = env()
    req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{e['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                                 data=json.dumps({"model": model, "input": inp}).encode(),
                                 headers={"authorization": f"Bearer {e['CLOUDFLARE_API_TOKEN']}",
                                          "content-type": "application/json", "user-agent": UA})
    try:
        body = json.load(urllib.request.urlopen(req, timeout=timeout))
    except urllib.error.HTTPError as err:
        return None, f"HTTP {err.code}: {err.read().decode()[:500]}", vetto_cost().may_be_billed(err)
    except Exception as err:
        return None, str(err)[:300], vetto_cost().may_be_billed(err)
    u = next(urls(body.get("result", body)), None)
    if body.get("success") is False or not u:
        return None, json.dumps(body)[:500], True
    try:
        return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=300).read(), None, True
    except Exception as err:
        return None, f"the result did not download: {str(err)[:300]}", True


def cmd_image(a):
    jd = job_dir(a.job)
    refs = [resolve(r, jd) for r in a.ref]
    ratio = a.ratio or (ratio_of(refs[0]) if refs else "9:16")
    usd = NANO[1] * a.n
    estimate_and_maybe_stop(a, [f"model {NANO[0]}, {a.n} picture(s), ratio {ratio}, 2K",
                                f"refs (in this order, say 'image 1', 'image 2' in the prompt): " +
                                (", ".join(rel(r) for r in refs) or "none"), f"prompt:\n{a.prompt}"], usd, jd)
    inp = {"prompt": a.prompt, "aspect_ratio": ratio, "image_size": "2K", "output_format": "jpg"}
    if refs:
        inp["image_input"] = [img_uri(r) for r in refs]
    results = [None] * a.n

    def one(i):
        t0 = time.time()
        data, err, billed = cf_run(NANO[0], inp, 600)
        results[i] = (data, err, round(time.time() - t0), billed)
    ts = [threading.Thread(target=one, args=(i,)) for i in range(a.n)]
    [t.start() for t in ts]; [t.join() for t in ts]
    for data, err, secs, billed in results:
        entry = {"at": now(), "kind": "image", "model": NANO[0], "prompt": a.prompt, "refs": [rel(r) for r in refs],
                 "ratio": ratio, "usd_estimate": NANO[1], "seconds": secs, "is_ai": True, "human_review": "pending"}
        if err:
            entry["error"] = err
            print("FAILED", err)
        else:
            out = next_name(jd, a.tag, ".jpg")
            open(out, "wb").write(data)
            entry.update({"file": f"out/{os.path.basename(out)}", "output_sha256": hashlib.sha256(data).hexdigest()})
            print(rel(out), f"{secs} s")
        record(jd, entry, NANO[1], billed=billed)


def cmd_video(a):
    jd = job_dir(a.job)
    model, rate = SEEDANCE[a.model]
    if not 4 <= a.seconds <= 12:
        die("Seedance takes 4-12 s")
    first = resolve(a.first, jd) if a.first else None
    last = resolve(a.last, jd) if a.last else None
    refs = [resolve(r, jd) for r in a.ref]
    if first and refs:
        die("use --first OR --ref, not both (first-frame mode ignores reference images)")
    ratio = a.ratio or (ratio_of(first) if first else "9:16")
    usd = rate * a.seconds
    estimate_and_maybe_stop(a, [f"model {model}, {a.seconds} s at {a.res}, ratio {ratio}, our character in inputs: {a.person}",
                                f"first frame: {rel(first) if first else '-'}, last frame: {rel(last) if last else '-'}",
                                f"reference images: {', '.join(rel(r) for r in refs) or '-'}", f"prompt:\n{a.prompt}"], usd, jd)
    inp = {"prompt": a.prompt, "duration": a.seconds, "resolution": a.res, "aspect_ratio": ratio, "fps": 24,
           "camera_fixed": False, "generate_audio": False, "watermark": False, "use_virtual_avatar": a.person}
    if first:
        inp["image"] = img_uri(first)
    if last:
        inp["last_frame_image"] = img_uri(last)
    if refs:
        inp["reference_images"] = [img_uri(r) for r in refs]
    t0 = time.time()
    data, err, billed = cf_run(model, inp, 900)
    entry = {"at": now(), "kind": "video", "model": model, "prompt": a.prompt, "seconds_video": a.seconds,
             "first": rel(first) if first else None, "last": rel(last) if last else None, "refs": [rel(r) for r in refs],
             "ratio": ratio, "usd_estimate": round(usd, 2), "seconds": round(time.time() - t0), "is_ai": True,
             "human_review": "pending"}
    if err:
        entry["error"] = err
        print("FAILED", err)
    else:
        out = next_name(jd, a.tag, ".mp4")
        open(out, "wb").write(data)
        entry.update({"file": f"out/{os.path.basename(out)}", "output_sha256": hashlib.sha256(data).hexdigest()})
        print(rel(out), f"{entry['seconds']} s")
    record(jd, entry, usd, billed=billed)


def cmd_swap(a):
    jd = job_dir(a.job)
    model, rates = KLING
    rate = rates[a.kmode]
    clip = resolve(a.video, jd)
    refs = [resolve(r, jd) for r in a.ref]
    if not 1 <= len(refs) <= 4:
        die("give 1 to 4 --ref pictures of the character")
    info = probe(clip)
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    d = float(info.get("format", {}).get("duration", 0) or 0)
    num, den = (v.get("r_frame_rate") or "0/1").split("/")
    fps = float(num) / float(den or 1)
    problems = []
    if not 3 <= d <= 10.05:
        problems.append(f"the clip is {d:.1f} s; Kling takes parts of 3-10 s (cut it first)")
    if fps < 24:
        problems.append(f"{fps:.0f} fps; Kling needs 24+ (ffmpeg -vf fps=30)")
    if min(v.get("width", 0), v.get("height", 0)) < 720:
        problems.append("under 720 px on a side; scale it up first")
    if problems:
        die("; ".join(problems))
    usd = rate * max(3, d)
    estimate_and_maybe_stop(a, [f"model {model} ({a.kmode}), source {rel(clip)} {d:.1f} s, {fps:.0f} fps",
                                f"refs: {', '.join(rel(r) for r in refs)}",
                                "tags: <<<video_1>>> is the source, <<<image_1>>>.. the refs in this order",
                                f"prompt:\n{a.prompt}"], usd, jd)
    e = env()
    H = {"Authorization": f"Bearer {e['REPLICATE_API_KEY']}", "Content-Type": "application/json", "User-Agent": UA}
    vid = "data:video/mp4;base64," + base64.b64encode(open(clip, "rb").read()).decode()
    inp = {"prompt": a.prompt, "mode": a.kmode, "reference_video": vid, "video_reference_type": "base",
           "reference_images": [img_uri(r) for r in refs], "keep_original_sound": False, "generate_audio": False}

    def call(url, data=None):
        req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None, headers=H)
        try:
            return json.load(urllib.request.urlopen(req, timeout=120)), None
        except urllib.error.HTTPError as err:
            return None, f"HTTP {err.code}: {re.sub(r'https?://[^ ]+', '[url]', err.read().decode())[:500]}"
        except Exception as err:   # a timeout while it runs: it may still be billed, and record() below must run
            return None, f"{type(err).__name__}: {str(err)[:300]}"
    t0 = time.time()
    entry = {"at": now(), "kind": "swap", "model": model, "mode": a.kmode, "prompt": a.prompt, "source": rel(clip),
             "refs": [rel(r) for r in refs], "usd_estimate": round(usd, 2), "is_ai": True, "human_review": "pending"}
    pred, err = call(f"https://api.replicate.com/v1/models/{model}/predictions", {"input": inp})
    # once Replicate took the job (or may have: no answer in time), a failure later may still be billed; an HTTP 4xx
    # on the create is a refusal before it ran
    started = pred is not None or not re.match(r"HTTP 4\d\d", err or "")
    while not err and pred["status"] in ("starting", "processing"):
        time.sleep(8)
        pred, err = call(pred["urls"]["get"])
    if not err and pred["status"] != "succeeded":
        err = f"{pred['status']}: {str(pred.get('error'))[:400]}"
    if err:
        entry["error"] = err + " (a failed call may still be billed: check Replicate before retrying)"
        print("FAILED", entry["error"])
    else:
        out_url = pred["output"][0] if isinstance(pred["output"], list) else pred["output"]
        try:
            data = urllib.request.urlopen(urllib.request.Request(out_url, headers={"User-Agent": UA}), timeout=300).read()
        except Exception as dl:
            entry["error"] = f"the result did not download ({str(dl)[:200]}); prediction {pred['id']}, billed"
            entry["seconds"] = round(time.time() - t0)
            print("FAILED", entry["error"])
            return record(jd, entry, usd, billed=True)
        out = next_name(jd, a.tag, ".mp4")
        open(out, "wb").write(data)
        entry.update({"file": f"out/{os.path.basename(out)}", "prediction": pred["id"],
                      "output_sha256": hashlib.sha256(data).hexdigest()})
        print(rel(out), round(time.time() - t0), "s. Put the source sound back if it matters:")
        print(f"  ffmpeg -i {rel(out)} -i {rel(clip)} -map 0:v -map 1:a -c:v copy -c:a aac -shortest OUT.mp4")
    entry["seconds"] = round(time.time() - t0)
    record(jd, entry, usd, billed=started)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    x = s.add_parser("new"); x.add_argument("refs", nargs="+"); x.add_argument("--brief", required=True); x.add_argument("--slug")
    x.add_argument("--brand", help="the brand's slug in Vetto: its cap counts this job's paid calls")
    x = s.add_parser("look"); x.add_argument("job")
    x = s.add_parser("frame"); x.add_argument("job"); x.add_argument("video"); x.add_argument("seconds", type=float)
    x = s.add_parser("assets"); x.add_argument("--all", action="store_true")
    x = s.add_parser("sheet"); x.add_argument("job")
    x = s.add_parser("pick"); x.add_argument("job"); x.add_argument("file"); x.add_argument("verdict", choices=["yes", "no"])
    x.add_argument("--why", required=True)
    s.add_parser("spend"); s.add_parser("jobs")
    x = s.add_parser("image"); x.add_argument("job"); x.add_argument("--prompt", required=True)
    x.add_argument("--ref", action="append", default=[]); x.add_argument("--ratio", choices=RATIOS)
    x.add_argument("--n", type=int, default=1); x.add_argument("--tag", default="img"); x.add_argument("--go", action="store_true")
    x.add_argument("--brand", help="the brand's slug in Vetto (kept in job.json)")
    x = s.add_parser("video"); x.add_argument("job"); x.add_argument("--prompt", required=True)
    x.add_argument("--first"); x.add_argument("--last"); x.add_argument("--ref", action="append", default=[])
    x.add_argument("--seconds", type=int, default=5); x.add_argument("--model", choices=SEEDANCE, default="mini")
    x.add_argument("--ratio", choices=RATIOS); x.add_argument("--res", default="720p", choices=["480p", "720p", "1080p"])
    x.add_argument("--person", action="store_true"); x.add_argument("--tag", default="vid"); x.add_argument("--go", action="store_true")
    x.add_argument("--brand", help="the brand's slug in Vetto (kept in job.json)")
    x = s.add_parser("swap"); x.add_argument("job"); x.add_argument("--video", required=True); x.add_argument("--prompt", required=True)
    x.add_argument("--ref", action="append", default=[]); x.add_argument("--kmode", choices=["pro", "standard"], default="pro")
    x.add_argument("--tag", default="swap"); x.add_argument("--go", action="store_true")
    x.add_argument("--brand", help="the brand's slug in Vetto (kept in job.json)")
    a = p.parse_args()
    if getattr(a, "prompt", "") and a.prompt.startswith("@"):
        a.prompt = open(resolve(a.prompt[1:])).read().strip()
    globals()[f"cmd_{a.cmd}"](a)


if __name__ == "__main__":
    main()
