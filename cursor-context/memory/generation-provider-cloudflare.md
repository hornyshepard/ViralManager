---
name: generation-provider-cloudflare
description: Image/video generation goes through Cloudflare Workers AI partner models via the Hypit Provider; keys in engine/.env of the main checkout (never in git)
metadata:
  node_type: memory
  type: project
  originSessionId: 7c5b2e6e-f383-4f7e-93e0-80eea34f4128
  modified: 2026-10-04T14:57:46.779Z
---

On 4 Oct 2026 the user decided that generation (stages 2-4 of system/INTEGRATION-PLAN.md: Hypit trial, Produce) uses the **Cloudflare API**. The keys are `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in `engine/.env` of the main checkout (gitignored; worktrees under `.claude/worktrees/` do not have them). The token is a user token, valid at `/user/tokens/verify` (not the account endpoint). Never print it.

Partner models do not show in `/ai/models/search`, but they run at the same `POST /accounts/{id}/ai/run` and are paid from prepaid credits:
- `google/nano-banana-pro` for images;
- `bytedance/seedance-2.0-mini` for video, $0.09/s at 720p, 4-12 s;
- `inworld/tts-2` or `elevenlabs/eleven-v3` for voice.

Hypit reaches them through the project Provider `production/hypit/packages/provider-cloudflare` (merged in #12). The engine uses it through Productions (#13).

**Why:** the user named Cloudflare as the generation provider; the key from the 1 Oct review ([[vetto-rename-and-monday-pitch]]) is this one.
**How to apply:** generate images and video through the Cloudflare Provider. Show the estimate and ask before any paid generation call.

**Learned 8 Oct 2026 (character swap test):** full `bytedance/seedance-2.0` accepts `reference_video`, but only as a web URL (a data: URI is refused); serving the clip for the call from the engine's public `/static` (engine/public, through PUBLIC_BASE_URL) works. ByteDance then refuses any input video that shows a real person (`InputVideoSensitiveContentDetected.PrivacyInformation`); `use_virtual_avatar` covers only image inputs. So Seedance cannot swap a character into real footage; do not try to get around the filter. Video-input price: 480p 0.172, 720p 0.372, 1080p 0.914 USD/s. For real-footage swaps use Wan 2.2 Animate "replace" (fal.ai / Replicate, ~0.08 USD/s at 720p), which needs its own key.
