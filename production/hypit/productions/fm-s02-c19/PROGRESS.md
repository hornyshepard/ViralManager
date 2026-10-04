# Progress

- **Now:** `hypit check` and `hypit plan` pass; the local Runtime is ready. Waiting for Dumitru's yes on the estimate before any paid call.
- **Next:**
  1. `runs/frames.svrun`: the three first frames (about $0.40). Look at BLOB.
  2. If BLOB is on-model, reuse the frames as Run Candidates in `runs/final.svrun` and build the video (about $1.08).
- **Open:** how long a synchronous Seedance call takes on Cloudflare; whether nano-banana-pro accepts the reference as a data URI (the image handoff says yes).
- **Run with the token in the environment.** From `production/hypit` in the main checkout: `set -a && . ../../engine/.env && set +a`, then `hypit build productions/fm-s02-c19/runs/frames.svrun --follow`.
