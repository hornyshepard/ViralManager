#!/usr/bin/env python3
"""Frank Mey in the craft_bar_grill window reel (instagram.com/reel/DeRetcutC5s), 1:1: same zoom, timing, curtain and sound.

The reel has two shots: frames 0-198 (zoom in on the window, the person eats, then pulls the curtain) and frames 199-293
(the closed curtain with the end-card text, no person). Shot 1 goes to Pruna; the bag logo and the end card are local.

In order (frank-window-1to1.manifest.json has what each step did):
  make.py cut                                  free: work/shot1.mp4 (720p) for the model
  make.py anchor 48 --tag v1 [--dry]           about 0.15 USD: Frank in frame 48 with a shawarma and a blank bag
  track.py                                     free: the camera per frame and work/stab.mp4 (shot 1 with a locked camera)
  make.py pruna --mode animate --tag v2 --anchor work/anchor-v1.jpg [--dry]   0.03 USD/s at 720p, on work/stab.mp4
  composite.py work/pruna-animate-v2.mp4 work/shot1-frank.mp4 --bag             free
  card.py work/shot2-card.mp4                  free
  make.py finish                               free: frank-window-1to1.mp4 with the original sound

Pizza and beer instead of shawarma and wine (frank-window-pizza-beer.manifest.json): the same steps with --menu pizza
on anchor and pruna (tag pizza1), then
  composite.py work/pruna-animate-pizza1.mp4 work/shot1-pizza.mp4 --bag
  make.py finish --shot1 shot1-pizza.mp4 --out frank-window-pizza-beer.mp4
"""
import argparse, json, os, subprocess, sys
import cf

HERE = cf.HERE
SRC = os.path.join(HERE, "source.mp4")
WORK = os.path.join(HERE, "work")
FPS = 24
SHOT1 = (0, 198)          # inclusive frame range with the person
RATE = {"720p": 0.03}

FRANK_FULL = ("Frank Mey is a real, ordinary European man of about 25 with a normal, slim build, a narrow face, a long prominent "
              "nose with a strong straight bridge, straight natural brown eyebrows, dark brown eyes, light natural stubble, a small "
              "mole on his left cheek beside the nose, fair skin, and a very short buzzcut dyed a natural dusty pink, deeper "
              "magenta at the sides, with a high straight hairline. He wears a short pale-blue cotton zip-up jacket with a small "
              "stand-up collar and no lapels, worn open over a plain white crew-neck T-shirt, and washed black baggy jeans. "
              "A calm, ordinary young man, like someone filmed on a phone. No lapels, no shirt collar, no overshirt; no neon or "
              "hot-pink hair; not a model face; no jewellery, rings or watch; no logos or prints on his clothes.")

FRANK_SHORT = ("Frank Mey is a real, ordinary European man of about 25: a narrow face, a long prominent nose with a strong straight "
               "bridge, light natural stubble, a small mole on his left cheek, fair skin, a very short dusty-pink buzzcut, deeper "
               "magenta at the sides. From the very first frame he wears a short pale-blue cotton zip-up jacket with a small "
               "stand-up collar and no lapels, open over a plain white crew-neck T-shirt, and nothing of the woman's white tank "
               "top, hair bun or shorts stays. No neon pink hair, no jewellery, no watch.")

SHAWARMA = ("a shawarma wrap: a rolled flatbread wrapped in white paper at the bottom, chicken, white sauce, tomato and cabbage "
            "showing at the open top")

# What he eats and drinks. "food" is held in the right hand; "table" replaces the salad bowl; "drink" rewrites the wine
# (None keeps it). Drinks carry no brand: a real label would be someone else's logo in our ad.
MENUS = {
    "shawarma": {"food": SHAWARMA, "bites": "a shawarma wrap",
                 "table": "a sheet of white wrapping paper lies flat on the table", "drink": None},
    "pizza": {"food": ("a slice of pepperoni pizza: one triangular slice with a golden crust, melted mozzarella and round "
                       "pepperoni, the tip slightly drooping"),
              "bites": "a slice of pepperoni pizza",
              "table": "a plain white plate with one more slice of the same pepperoni pizza sits on the table, no bigger than the bowl",
              "drink": ("a brown glass beer bottle with a plain cream label without any text or logo, the same height and place "
                        "as the wine bottle, and a glass of golden lager beer with a thin white head in the same place and size as "
                        "the wine glass")},
}


def sh(*cmd):
    subprocess.run(cmd, check=True)


def cut(a):
    os.makedirs(WORK, exist_ok=True)
    start, end = SHOT1[0] / FPS, (SHOT1[1] + 1) / FPS
    sh("ffmpeg", "-v", "error", "-y", "-i", SRC, "-ss", f"{start}", "-t", f"{end - start:.4f}", "-vf", "scale=720:1280:flags=lanczos",
       "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", os.path.join(WORK, "shot1.mp4"))
    print(f"work/shot1.mp4: frames {SHOT1[0]}-{SHOT1[1]}, {end - start:.2f} s")


def anchor(a):
    frame = os.path.join(WORK, f"frame-{a.index}.jpg")
    sh("ffmpeg", "-v", "error", "-y", "-i", SRC, "-vf", f"select=eq(n\\,{a.index})", "-frames:v", "1", "-q:v", "2", frame)
    menu = MENUS[a.menu]
    kept = "the wine bottle, the glass, " if menu["drink"] is None else ""
    changes = [f"Instead of the fork with salad, he holds {menu['food']} in his right hand, at the same height and place where her hand holds the fork.",
               f"The salad bowl is gone: in its place {menu['table']}."]
    if menu["drink"]:
        changes.append(f"The wine bottle and the glass of red wine are gone: in their place stand {menu['drink']}, lit by the same warm room light.")
    changes.append("The paper delivery bag stays exactly where it is, the same size and shape, the same kraft-paper colour and handles, "
                   "but its front is completely blank: no letters, no logo, no print.")
    numbered = " ".join(f"({k}) {c}" for k, c in enumerate(changes, 1))
    count = {3: "THREE", 4: "FOUR"}[len(changes)]
    prompt = f"""Edit the FIRST image, a real frame from a phone video: a lit apartment window at dusk filmed from across the street; inside, a young woman sits at a wooden table eating, a wine bottle and a glass of red wine on her left, a paper delivery bag on her right. Replace ONLY the young woman with the man shown in the SECOND and THIRD images, real photographs of the same man, our character Frank Mey. Everything else stays pixel for pixel as it is in the first image: the window frame, the wall, the curtain, the table, {kept}the lamp, the colours and the exposure. The camera does not move and does not zoom. Do not add anything at the edges. Where her body or hair covered the background, show the background behind it.

{count} CHANGES ON THE TABLE. {numbered}

FRAMING AND POSE. He takes exactly her place and size in the frame, sitting at the table facing the window, head slightly down, eyes on the food, calm and a bit blank. The camera is as far away as in the original.

THE MAN, exactly as in the second and third images: {FRANK_FULL}

HANDS. Natural male hands with short, clean, unpainted nails.

LIGHT. The picture keeps exactly the warm lamp light, colour and exposure of the original. He is lit exactly as she was, by the same warm room light. The same camera noise and softness. He must not look brighter or sharper than the room.

AVOID: studio lighting, a wider view, a smaller or bigger person, any text or logo on the bag, a fork, a salad bowl, {"" if menu["drink"] is None else "wine, a brand name or logo on the bottle, "}the plain backgrounds of the reference photos, painted nails, jewellery, captions, watermark."""
    refs = [os.path.join(cf.FRANK, "face.jpg"), os.path.join(cf.FRANK, "full.jpg")]
    print(f"{frame}, refs face.jpg + full.jpg, estimate about 0.15 USD\n\n{prompt}\n")
    if a.dry:
        return
    from PIL import Image
    first = Image.open(frame)
    small = first.copy(); small.thumbnail((1440, 2560))
    inp = {"prompt": prompt, "aspect_ratio": "9:16", "image_size": "2K", "output_format": "jpg",
           "image_input": [cf.img_uri(small, 2560)] + [cf.img_uri(r) for r in refs]}
    out = os.path.join(WORK, f"anchor-{a.tag}.jpg")
    cf.run("google/nano-banana-pro", inp, out, {"step": "anchor", "frame": a.index, "menu": a.menu, "refs": ["face.jpg", "full.jpg"],
                                                "usd_estimate": 0.15, "prompt": prompt}, timeout=600)
    print(out)


def instruction(mode, menu="shawarma"):
    who = "the man in the image" if mode == "animate" else "the man in the reference images"
    m = MENUS[menu]
    food = (f"Instead of a fork with salad he holds {m['bites']} in his right hand ({m['food'].split(': ', 1)[1]}) and "
            "takes bites from it with the same hand movements; no fork, no salad bowl.")
    if m["drink"]:
        food += " On the table there is beer, not wine: a plain brown beer bottle and a glass of golden beer, as in the image."
    return (f"Replace the young woman in the video with Frank Mey, {who}, from the very first frame. {FRANK_SHORT} {food} "
            "Keep every movement, the timing, the locked camera, the framing, the place, the light and the sound exactly as in the source "
            "video; at the end he reaches to the right and pulls the curtain closed exactly like she does. The paper bag on "
            f"the table stays. Only the person and the {'food' if m['drink'] is None else 'food and drink'} change.")


def pruna(a):
    src = os.path.join(WORK, a.src)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src],
                               capture_output=True, text=True, check=True).stdout)
    text = instruction(a.mode, a.menu)
    est = max(dur, 4) * RATE["720p"]
    print(f"{a.src} {dur:.2f} s, mode {a.mode}, estimate {est:.2f} USD, {len(text)} characters\n{text}\n")
    if a.dry:
        return
    inp = {"video": cf.video_uri(src), "resolution": "720p", "save_audio": True, "instruction_prompt": text}
    if a.seed is not None:
        inp["seed"] = a.seed
    if a.mode == "animate":
        inp["image"] = cf.img_uri(a.anchor)
        refs = [os.path.basename(a.anchor)]
    else:
        refs = ["face.jpg", "full.jpg", "waist.jpg"]
        inp["images"] = [cf.img_uri(os.path.join(cf.FRANK, r)) for r in refs]
    out = os.path.join(WORK, f"pruna-{a.mode}-{a.tag}.mp4")
    cf.run(f"pruna/p-video-{a.mode}", inp, out, {"step": f"video {a.mode}", "source": a.src, "refs": refs,
                                                 "usd_estimate": round(est, 2), "instruction": text, "seed": a.seed})
    print(out)


def finish(a):
    """Shot 1 (composite.py) and shot 2 (card.py) joined, with the original sound from t=0."""
    shot1, shot2 = os.path.join(WORK, a.shot1), os.path.join(WORK, a.shot2)
    out = os.path.join(HERE, a.out)
    sh("ffmpeg", "-v", "error", "-y", "-i", shot1, "-i", shot2, "-i", SRC, "-filter_complex",
       "[0:v][1:v]concat=n=2:v=1:a=0,fps=24,format=yuv420p[v]", "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-crf", "17",
       "-preset", "slow", "-c:a", "copy", "-movflags", "+faststart", out)
    print(out)


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sub = p.add_subparsers(dest="cmd", required=True)
sub.add_parser("cut").set_defaults(fn=cut)
q = sub.add_parser("anchor"); q.add_argument("index", type=int); q.add_argument("--tag", required=True)
q.add_argument("--menu", choices=sorted(MENUS), default="shawarma")
q.add_argument("--dry", action="store_true"); q.set_defaults(fn=anchor)
q = sub.add_parser("pruna"); q.add_argument("--mode", choices=["animate", "replace"], required=True)
q.add_argument("--menu", choices=sorted(MENUS), default="shawarma")
q.add_argument("--tag", required=True); q.add_argument("--anchor"); q.add_argument("--seed", type=int)
q.add_argument("--src", default="stab.mp4", help="in work/: stab.mp4 (locked camera, from track.py) or shot1.mp4")
q.add_argument("--dry", action="store_true"); q.set_defaults(fn=pruna)
q = sub.add_parser("finish"); q.add_argument("--shot1", default="shot1-frank.mp4"); q.add_argument("--shot2", default="shot2-card.mp4")
q.add_argument("--out", default="frank-window-1to1.mp4"); q.set_defaults(fn=finish)
a = p.parse_args()
a.fn(a)
