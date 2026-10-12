"""Copy the chosen 11 Oct sheets, downsized (<=2048 px, <790 KB jpg), into system/characters/<id>/ and print the
refs/sources entries. Also builds the contact sheet per character in creative/persona/<id>/contact.jpg.
  build_refs2.py <worktree> <plan.json>"""
import io, json, os, subprocess, sys
from PIL import Image

W, plan = sys.argv[1], json.load(open(sys.argv[2]))
P = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona/"
HERE = os.path.dirname(os.path.abspath(__file__))
for cid, items in plan.items():
    contact = []
    for it in items:
        src = P + cid + "/" + it["src"]
        dst = os.path.join(W, "system/characters", cid, it["file"])
        im = Image.open(src).convert("RGB")
        if max(im.size) > 2048:
            k = 2048 / max(im.size)
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        for q in (90, 88, 86, 84, 82, 80, 78, 76, 74, 72):
            buf = io.BytesIO(); im.save(buf, "JPEG", quality=q, optimize=True, progressive=True)
            if buf.tell() <= 790_000:
                break
        open(dst, "wb").write(buf.getvalue())
        print(f"{cid}/{it['file']:22} {im.width}x{im.height} {buf.tell() // 1024:4} KB q{q} <- {it['src']}")
        contact.append(f"{P}{cid}/{it.get('contact', it['src'])}::{it['label']}")
    title = {"fred-may": "Fred May · planșe noi 11 oct · de bifat", "frank-mey": "Frank Mey · planșe noi 11 oct · de bifat"}[cid]
    subprocess.run([sys.executable, os.path.join(HERE, "contact.py"), f"{P}{cid}/contact.jpg", title, *contact], check=True)
