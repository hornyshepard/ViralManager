"""Free: the FeedMe print on the delivery bag, drawn in the anchor's framing (composite.py --bag).

The face is the brand book's original vector (engine/public/feedme/face.svg), scaled as one piece and never redrawn; the
name is "feedmeplzthanks" in Lilita One. Printed as ink on the kraft paper (multiplied, so the paper's light and grain stay),
following the bag's small jitter, and hidden wherever something passes in front of the bag (his arm, the curtain)."""
import io, os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "../../../.."))
FACE_SVG = os.path.join(REPO, "engine/public/feedme/face.svg")
FONT = os.path.join(REPO, "engine/public/fonts/LilitaOne-Regular.ttf")
INK = (0x16, 0x10, 0x0C)

FRONT = (686, 902, 850, 1180)    # the bag's front face in the anchor's framing (x0, y0, x1, y1)
CENTER = (768, 1022)             # where the original print sat
TRACK = (660, 870, 925, 1195)    # patch used to follow the bag
SEARCH = 30


def logo(width=132):
    import cairosvg
    face_w = int(width * 0.42)
    png = cairosvg.svg2png(url=FACE_SVG, output_width=face_w * 4)
    face = Image.open(io.BytesIO(png)).convert("RGBA")
    face = face.resize((face_w, round(face.height * face_w / face.width)), Image.LANCZOS)
    size = 40
    font = ImageFont.truetype(FONT, size)
    while font.getlength("feedmeplzthanks") > width and size > 8:
        size -= 1
        font = ImageFont.truetype(FONT, size)
    tw = int(font.getlength("feedmeplzthanks"))
    asc, desc = font.getmetrics()
    gap = int(size * 0.35)
    h = face.height + gap + asc + desc
    big = 4
    canvas = Image.new("RGBA", (width * big, h * big), (0, 0, 0, 0))
    canvas.alpha_composite(face.resize((face.width * big, face.height * big), Image.LANCZOS), ((width - face_w) * big // 2, 0))
    d = ImageDraw.Draw(canvas)
    d.text(((width - tw) * big // 2, (face.height + gap) * big), "feedmeplzthanks", font=ImageFont.truetype(FONT, size * big),
           fill=INK + (255,))
    return canvas.resize((width, h), Image.LANCZOS)


class Bag:
    def __init__(self, _unused=None, width=132, opacity=0.9):
        im = np.asarray(logo(width)).astype(np.float32) / 255
        im = cv2.GaussianBlur(im, (0, 0), 0.9)
        self.rgb = im[..., :3][..., ::-1]       # BGR
        self.a = im[..., 3] * opacity
        h, w = self.a.shape
        self.x0 = CENTER[0] - w // 2
        self.y0 = CENTER[1] - h // 2
        self.ref = None
        self.shift = (0, 0)

    def set_ref(self, col):
        """The bag as it looks in a calm frame of the static part; every frame is matched against it."""
        x0, y0, x1, y1 = TRACK
        self.ref = col[y0:y1, x0:x1].astype(np.float32).copy()

    def _track(self, col):
        x0, y0, x1, y1 = TRACK
        if self.ref is None:
            self.set_ref(col)
        s = SEARCH
        big = col[y0 - s:y1 + s, x0 - s:x1 + s].astype(np.float32)
        r = cv2.matchTemplate(cv2.cvtColor(big, cv2.COLOR_BGR2GRAY), cv2.cvtColor(self.ref, cv2.COLOR_BGR2GRAY), cv2.TM_CCOEFF_NORMED)
        _, best, _, loc = cv2.minMaxLoc(r)
        if best > 0.7:
            self.shift = (loc[0] - s, loc[1] - s)
        dx, dy = self.shift
        cur = col[y0 + dy:y1 + dy, x0 + dx:x1 + dx].astype(np.float32)
        norm = lambda p: p / (cv2.GaussianBlur(p, (0, 0), 25) + 1)
        chroma = lambda p: p / (p.sum(2, keepdims=True) + 1)
        diff = np.abs(norm(cur) - norm(self.ref)).mean(2) * 128 + np.abs(chroma(cur) - chroma(self.ref)).sum(2) * 600
        return self.shift, diff

    def draw(self, col, i, stab=None):
        (dx, dy), diff = self._track(col)
        h, w = self.a.shape
        x, y = self.x0 + dx, self.y0 + dy
        tx, ty = TRACK[0] + dx, TRACK[1] + dy
        d = diff[y - ty:y - ty + h, x - tx:x - tx + w]
        d = cv2.GaussianBlur(d, (0, 0), 3)
        visible = 1 - np.clip((d - 110) / 40, 0, 1)
        a = (self.a * visible)[..., None]
        region = col[y:y + h, x:x + w]
        printed = region * (self.rgb * 1.0)    # ink multiplies the paper
        col[y:y + h, x:x + w] = region * (1 - a) + printed * a
        return col
