# Free local "old iPhone 6 snapshot" look: soft low-res, grain + colour noise, warm cast, lifted blacks, JPEG artefacts.
import sys, io, numpy as np
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(6)
im = Image.open(src).convert("RGB")
im = im.resize((640, 640), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.7))
a = np.asarray(im).astype(np.float32) / 255
a = a * np.array([1.05, 1.0, 0.88])                      # warmer tungsten cast
a = 0.07 + a * 0.90                                      # lifted blacks, flat contrast
lum = rng.normal(0, 0.055, a.shape[:2])[..., None]       # luma grain
col = rng.normal(0, 0.03, a.shape)                       # colour noise
a = np.clip(a + lum * (1.3 - a.mean(-1, keepdims=True)) + col, 0, 1)
im = Image.fromarray((a * 255).astype(np.uint8))
b = io.BytesIO(); im.save(b, "JPEG", quality=42); im = Image.open(io.BytesIO(b.getvalue()))
im = im.resize((1280, 1280), Image.BICUBIC)               # upscale = soft, blocky, like a re-saved old photo
b = io.BytesIO(); im.save(b, "JPEG", quality=62); open(dst, "wb").write(b.getvalue())
