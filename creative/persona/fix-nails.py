# Free local fix on frame-5.7s-swap-v2-final.jpg: the model gave him her pale manicured nails. The four visible
# nails (his right hand on his arm) become natural male nails: the colour of the finger, a touch lighter and pinker,
# with half of the original shading, so there is no polished shine. Boxes were found by hand on a 50 px grid (4K frame).
import colorsys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_opening, binary_dilation

P = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona/video/frame-5.7s-swap-v2-final.jpg"
img = np.asarray(Image.open(P).convert("RGB")).astype(np.float32)
H, W, _ = img.shape
NAILS = [(562, 2772, 606, 2812), (474, 2810, 528, 2848), (455, 2850, 512, 2896), (486, 2926, 530, 2968)]  # x0, y0, x1, y1

lum = img.mean(-1)
mx, mn = img.max(-1), img.min(-1)
sat = (mx - mn) / (mx + 1e-6)
mask = np.zeros((H, W), bool)
target = img.copy()
for x0, y0, x1, y1 in NAILS:
    m = 14  # margin, to read the finger skin around the nail
    box = (slice(y0 - m, y1 + m), slice(x0 - m, x1 + m))
    # Only the warm finger skin (the pale nail and the grey jacket fall below this saturation).
    skin = (sat[box] > 0.40) & (lum[box] > 35)
    skin_rgb = np.median(img[box][skin], 0)
    skin_lum = skin_rgb.mean()
    # Nail = clearly lighter and greyer than the finger skin around it, and warm.
    nail = np.zeros((H, W), bool)
    # Red above blue keeps the grey-blue jacket around the fingertips out of the mask.
    warm = img[y0:y1, x0:x1, 0] - img[y0:y1, x0:x1, 2] > 12
    nail[y0:y1, x0:x1] = (lum[y0:y1, x0:x1] > skin_lum * 1.12) & (sat[y0:y1, x0:x1] < 0.30) & warm
    nail = binary_dilation(binary_opening(nail, iterations=1), iterations=2)
    mask |= nail
    # Natural nail colour: the skin hue, a bit pinker and lighter, following the original light and shade.
    h, l, s = colorsys.rgb_to_hls(*(skin_rgb / 255))
    nail_rgb = np.array(colorsys.hls_to_rgb((h - 0.012) % 1, min(l * 1.08, 0.9), s * 0.85)) * 255
    shade = (lum[box] / max(lum[y0:y1, x0:x1][nail[y0:y1, x0:x1]].mean(), 1))[..., None]
    # Half of the original shading only: full shading kept the glossy polished look.
    target[box] = nail_rgb * np.clip(shade, 0.7, 1.3) ** 0.5
    print(f"nail {x0},{y0}: skin {np.round(skin_rgb)} -> nail {np.round(nail_rgb)}, {nail.sum()} px")

alpha = gaussian_filter(mask.astype(np.float32), 1.5)[..., None]
out = img * (1 - alpha) + target * alpha
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(P, quality=95)
print("ok")
