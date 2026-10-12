# Free, local step of the depth route (idea from the open-source "Genjustsu" workflow, silhouette part only; no face
# mesh, no voice change, no reseller). The dancer becomes a coloured depth silhouette over the original scene, so the
# video carries his motion and nothing that identifies him. Run with the separate environment allowed by Dumitru:
#   /Users/dumitrubabara/.venvs/vetto-depth/bin/python prep_silhouette.py SOURCE.mp4 OUTDIR --box 0.25,0.30,0.76,1.0
# Models (Apache-2.0, from Hugging Face): facebook/sam2.1-hiera-small, depth-anything/Depth-Anything-V2-Small-hf.
import argparse, os, subprocess, json
import numpy as np
import torch
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter
from transformers import Sam2VideoModel, Sam2VideoProcessor, AutoImageProcessor, AutoModelForDepthEstimation

p = argparse.ArgumentParser()
p.add_argument("source"); p.add_argument("outdir")
p.add_argument("--box", default="0.25,0.30,0.76,1.0", help="the person in the first frame, fractions x0,y0,x1,y1")
p.add_argument("--fps", type=int, default=24); p.add_argument("--long", type=int, default=960)
p.add_argument("--grow", type=int, default=10, help="mask margin in px at working size, so no edge of the person stays")
a = p.parse_args()
os.makedirs(f"{a.outdir}/frames", exist_ok=True)
dev = "mps" if torch.backends.mps.is_available() else "cpu"

# 1) Working frames: 24 fps, long side 960 (as Genjustsu; Seedance works at 24 fps).
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.source, "-vf", f"fps={a.fps},scale=-2:{a.long}:flags=lanczos",
                f"{a.outdir}/frames/%04d.png"], check=True)
names = sorted(os.listdir(f"{a.outdir}/frames"))
frames = [Image.open(f"{a.outdir}/frames/{n}").convert("RGB") for n in names]
W, H = frames[0].size
print(f"{len(frames)} frames {W}x{H} on {dev}")

# 2) SAM 2.1 video: the person from a box on the first frame, tracked through the clip.
sam_id = "facebook/sam2.1-hiera-small"
sam = Sam2VideoModel.from_pretrained(sam_id).to(dev, dtype=torch.float32)
proc = Sam2VideoProcessor.from_pretrained(sam_id)
sess = proc.init_video_session(video=frames, inference_device=dev, dtype=torch.float32)
x0, y0, x1, y1 = (float(v) for v in a.box.split(","))
proc.add_inputs_to_inference_session(inference_session=sess, frame_idx=0, obj_ids=1,
                                     input_boxes=[[[x0 * W, y0 * H, x1 * W, y1 * H]]])
sam(inference_session=sess, frame_idx=0)
masks = {}
for out in sam.propagate_in_video_iterator(sess):
    m = proc.post_process_masks([out.pred_masks], original_sizes=[[sess.video_height, sess.video_width]], binarize=True)[0]
    masks[out.frame_idx] = m[0, 0].cpu().numpy().astype(bool)
del sam
print("masks", len(masks))

# 3) Depth Anything V2 Small per frame; one normalisation for the whole clip on the person, so colours do not flicker.
dep_id = "depth-anything/Depth-Anything-V2-Small-hf"
dproc = AutoImageProcessor.from_pretrained(dep_id)
dmodel = AutoModelForDepthEstimation.from_pretrained(dep_id).to(dev)
depths = []
with torch.no_grad():
    for im in frames:
        inp = dproc(images=im, return_tensors="pt").to(dev)
        d = dmodel(**inp).predicted_depth
        d = torch.nn.functional.interpolate(d.unsqueeze(1), size=(H, W), mode="bicubic", align_corners=False)[0, 0]
        depths.append(d.cpu().numpy())
vals = np.concatenate([depths[i][masks[i]] for i in range(len(frames)) if masks.get(i) is not None and masks[i].any()])
lo, hi = np.percentile(vals, 2), np.percentile(vals, 98)


def turbo(x):
    """Google's Turbo colormap (polynomial approximation), x in 0..1 -> RGB 0..255."""
    x = np.clip(x, 0, 1)[..., None]
    c = np.array([[0.13572138, 4.61539260, -42.66032258, 132.13108234, -152.94239396, 59.28637943],
                  [0.09140261, 2.19418839, 4.84296658, -14.18503333, 4.27729857, 2.82956604],
                  [0.10667330, 12.64194608, -60.58204836, 110.36276771, -89.90310912, 27.34824973]])
    powers = np.concatenate([x ** k for k in range(6)], -1)
    return np.clip(powers @ c.T, 0, 1) * 255


# 4) Composite: inside the (widened, feathered) mask the depth colours, outside the original scene.
stats = []
for i, im in enumerate(frames):
    m = masks.get(i, np.zeros((H, W), bool))
    grown = binary_dilation(m, iterations=a.grow)
    alpha = np.clip(gaussian_filter(grown.astype(np.float32), 2) * 1.5, 0, 1)[..., None]
    alpha[grown] = 1.0  # the person's own pixels and the margin are fully covered
    col = turbo((depths[i] - lo) / (hi - lo + 1e-6))
    out = np.asarray(im).astype(np.float32) * (1 - alpha) + col * alpha
    Image.fromarray(out.astype(np.uint8)).save(f"{a.outdir}/frames/{names[i]}")
    Image.fromarray((grown * 255).astype(np.uint8)).save(f"{a.outdir}/frames/{names[i][:-4]}-mask.png")
    stats.append(round(float(m.mean()) * 100, 2))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(a.fps), "-i", f"{a.outdir}/frames/%04d.png", "-c:v", "libx264", "-crf", "16",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart", f"{a.outdir}/silhouette.mp4"], check=True)
empty = [i for i, s in enumerate(stats) if s < 0.5]
json.dump({"frames": len(frames), "size": [W, H], "fps": a.fps, "box": a.box, "grow_px": a.grow,
           "mask_share_pct": {"min": min(stats), "max": max(stats)}, "frames_without_person": empty,
           "models": [sam_id, dep_id]}, open(f"{a.outdir}/silhouette.json", "w"), indent=2)
print("ok", f"{a.outdir}/silhouette.mp4", "mask share % min/max", min(stats), max(stats), "empty frames", empty[:10])
