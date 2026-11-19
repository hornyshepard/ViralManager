"""Free: our FeedMe bag on the table, drawn in the anchor's framing (composite.py --bag).

Our bag is pale cream paper with only the face printed on the front, in black (the product shots sent on 14 Oct 2026:
front, back, side; a copy is work/bag-reference.jpg). The model draws a plain kraft bag in the right place, with the right light, folds and
shadows; this keeps all of that and changes two things. The paper becomes cream: each channel is scaled by what cream
paper reflects over what kraft reflects, measured in this room's light, so the shading stays the model's. The face is the
brand book's original vector (engine/public/feedme/face.svg), never redrawn; the bag is a one-colour print, so only its
black plate is used (the tongue's pink fill is left out and the paper shows through, as on the real bag). It is set into
the front panel in perspective at
the place it has on the real bag and printed as ink (multiplied, so the paper's light and grain stay). Both follow the
bag's small jitter and are hidden wherever something passes in front of it (his arm, the curtain)."""
import io, os
import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "../../../.."))
FACE_SVG = os.path.join(REPO, "engine/public/feedme/face.svg")

TRACK = (650, 805, 935, 1205)    # patch used to follow the bag and spot what passes in front (x0, y0, x1, y1)
SEARCH = 30
# The cream paper as it looks in this room. The white sheer curtain in the same light reads about BGR (125, 162, 232);
# scaling that by cream's reflectance gave (98, 153, 225), which still read as kraft next to the orange wall because the
# model's kraft is already bright, so the target sits close to the lit white, as the eye judges cream against the curtain,
# with a little less blue than the curtain so it reads cream rather than white.
CREAM_LIT = np.array([114, 168, 232], np.float32)
FACE_W, FACE_CX, FACE_CY = 0.46, 0.50, 0.37    # on the front panel, as fractions of its width and height
INK = 0.12                                     # how much light the black ink still reflects


def face_rgba(width_px):
    import cairosvg, re
    svg = open(FACE_SVG, encoding="utf-8").read()
    svg = re.sub(r'<path fill="#FF5087"[^>]*/>', "", svg)
    png = cairosvg.svg2png(bytestring=svg.encode(), output_width=width_px)
    return np.asarray(Image.open(io.BytesIO(png)).convert("RGBA")).astype(np.float32) / 255


def _line(pts):
    """Least squares b = a*t + c, refitted on the 70% closest points so stray folds do not pull it."""
    p = np.array(pts, np.float64)
    a, c = np.polyfit(p[:, 0], p[:, 1], 1)
    r = np.abs(p[:, 1] - (a * p[:, 0] + c))
    k = r <= np.percentile(r, 70)
    return np.polyfit(p[k, 0], p[k, 1], 1)


def outline(col):
    """The bag's corners in a calm frame: the left edge (wall to paper), the fold between the front and the side panel,
    the right edge (side panel to curtain), the top edge and the line where it stands on the table."""
    ox, oy = 560, 700
    im = col[oy:oy + 600, ox:ox + 440].astype(np.float32)
    g = cv2.GaussianBlur(cv2.cvtColor(np.clip(im, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.5)
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    ys, xs = range(240, 460, 4), range(130, 275, 4)
    left = _line([(y, 90 + np.argmax(gx[y, 90:140])) for y in ys])
    fold = _line([(y, 270 + np.argmin(gx[y, 270:310])) for y in ys])
    right = _line([(y, 325 + np.argmax(gx[y, 325:370])) for y in ys])
    top = _line([(x, 185 + np.argmax(gy[185:225, x])) for x in xs])
    bottom = _line([(x, 465 + np.argmin(gy[465:505, x])) for x in xs])

    def meet(v, h):        # x = v0*y + v1 and y = h0*x + h1
        y = (h[0] * v[1] + h[1]) / (1 - h[0] * v[0])
        return (v[0] * y + v[1] + ox, y + oy)
    corners = {k: np.array([meet(v, top), meet(v, bottom)]) for k, v in (("left", left), ("fold", fold), ("right", right))}
    return corners


class Bag:
    def __init__(self, _unused=None, opacity=0.95):
        self.opacity = opacity
        self.ref = None
        self.shift = (0, 0)

    def set_ref(self, col):
        """The bag as it looks in a calm frame; every frame is matched against it."""
        x0, y0, x1, y1 = TRACK
        self.ref = col[y0:y1, x0:x1].astype(np.float32).copy()
        c = outline(col)
        lt, lb = c["left"]; ft, fb = c["fold"]; rt, rb = c["right"]
        h, w = y1 - y0, x1 - x0
        o = np.array([x0, y0])
        body = np.zeros((h, w), np.float32)
        cv2.fillPoly(body, [np.round(np.array([lt, rt, rb, lb]) - o).astype(np.int32)], 1.0)
        front = (np.array([lt, ft, fb, lb]) - o).astype(np.float32)
        # The cord handles stand above the top edge against the plain wall: thin lines that differ from the wall's
        # smooth light around them.
        g = cv2.cvtColor(np.clip(self.ref, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
        cords = (np.abs(g - cv2.medianBlur(g.astype(np.uint8), 21).astype(np.float32)) > 5).astype(np.uint8)
        box = np.zeros_like(cords)
        top_y = int(min(lt[1], rt[1]) - y0)
        box[max(top_y - 95, 0):top_y + 2, int(lt[0] - x0) + 30:int(ft[0] - x0) - 5] = 1
        cords = cv2.morphologyEx(cords * box, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
        cords = cv2.dilate(cords, np.ones((3, 3), np.uint8)).astype(np.float32)
        self.paper = cv2.GaussianBlur(np.maximum(body, cords), (0, 0), 0.8)
        # Paper gain from the front panel's own median colour: kraft to cream, the light and folds stay.
        inner = cv2.erode(body, np.ones((15, 15), np.uint8)) > 0.5
        kraft = np.median(self.ref[inner].reshape(-1, 3), 0)
        self.gain = (CREAM_LIT / np.maximum(kraft, 1)).astype(np.float32)
        # The face in perspective on the front panel: the panel's unit square maps onto its four corners.
        fw = np.linalg.norm(ft - lt)
        rgba = face_rgba(int(fw * FACE_W * 4))
        fh_px, fw_px = rgba.shape[:2]
        aspect = fh_px / fw_px
        ph = np.linalg.norm(lb - lt)
        u0, u1 = FACE_CX - FACE_W / 2, FACE_CX + FACE_W / 2
        hv = FACE_W * fw * aspect / ph
        v0, v1 = FACE_CY - hv / 2, FACE_CY + hv / 2
        unit = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], np.float32)
        Hq = cv2.getPerspectiveTransform(unit, front)
        dst = cv2.perspectiveTransform(np.array([[[u0, v0], [u1, v0], [u1, v1], [u0, v1]]], np.float32), Hq)[0]
        src = np.array([[0, 0], [fw_px, 0], [fw_px, fh_px], [0, fh_px]], np.float32)
        Hf = cv2.getPerspectiveTransform(src, dst)
        warped = cv2.warpPerspective(rgba, Hf, (w, h), flags=cv2.INTER_AREA)
        warped = cv2.GaussianBlur(warped, (0, 0), 0.7)
        self.ink = warped[..., 3] * (1 - warped[..., :3].mean(2)) * self.opacity
        self.corners = c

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
        x0, y0, x1, y1 = TRACK
        visible = 1 - np.clip((cv2.GaussianBlur(diff, (0, 0), 3) - 110) / 40, 0, 1)
        region = col[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
        a = (self.paper * visible)[..., None]
        cream = np.clip(region * self.gain, 0, 255)
        region = region * (1 - a) + cream * a
        k = (self.ink * visible)[..., None]
        region = region * (1 - k) + region * INK * k
        col[y0 + dy:y1 + dy, x0 + dx:x1 + dx] = region
        return col
