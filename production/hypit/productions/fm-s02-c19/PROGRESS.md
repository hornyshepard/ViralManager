# Progress

- **Done, 4 Oct 2026:** step 1, the three first frames.
  - Build `bld_20261004T154240089Z_6D84366943`, 3 Nano Banana Pro calls through Cloudflare, about 2 minutes in all (30-35 s each).
  - BLOB is on-model in all three: round head, sketchy outline, almond eyes. Frame 2 shows a little grey shading on the body, which the character bible does not allow; it is acceptable for a trial.
  - Exported to `drafts/frame-*.jpg` (1536×2752, not versioned).
  - The cost is not readable with this token (it cannot read the AI Gateway); the estimate is about $0.40. Check the Cloudflare dashboard.
- **Now:** step 2 waits for Dumitru's yes. `runs/final.svrun` reuses the three frames as Candidates. `hypit plan` shows only 3 Seedance 2.0 Mini calls (4 s, 720p: 12 s × $0.09 = $1.08) plus local work.
- **Open:** how long a synchronous Seedance call takes on Cloudflare.
- **Run with the token in the environment.** From `production/hypit` in the main checkout: `set -a && . ../../engine/.env && set +a`, then `hypit build productions/fm-s02-c19/runs/final.svrun --follow`.
