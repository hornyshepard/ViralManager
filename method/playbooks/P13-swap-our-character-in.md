# P13. Put our character in place of a person (photo or video)

**Use when** the team sends a photo or a video with a person and wants our character instead, with everything else unchanged. In the platform this is "Put our character in"; the same steps worked by hand with the `character-swap` skill (now in `.agents/skills/character-swap`).
**Needs** an approved character (its sheet), a source, a yes on the estimate. Real footage with a person: the team decides, and a provider's refusal is final ([[swap-never-work-around]]).

**Steps**
1. **S0.** Fill T01 and the swap brief on T17. Say whether a real person is in the source and what the team wants to keep ([[swap-promise]]).
2. **S1.** Read the source: size, rotation, sound, cuts, dark parts ([[read-the-source-video]], [[swap-pick-the-moment]]).
3. **Route.** Pick by what is in the source ([[swap-routes]]). The engine shows the cost before the click.
4. **S3.** The character from its approved sheet only ([[swap-add-a-persona]]). Outfit named, face described ([[swap-first-frame-and-outfit]]).
5. **S4 Anchor or frame.** Write scene, pose and light, never the camera position ([[swap-scene-not-camera]], [[swap-camera-distance]]). Look at the result beside the original before anything else is paid.
6. **S6 Video.** Animate from the anchor for a steady face, or replace for tight motion ([[swap-anchor-vs-replace]]). With cuts, one call per shot ([[swap-cuts-one-call-per-shot]]). Stay at 720p ([[swap-resolution-and-delivery]]).
7. **S7.** Put the original sound back from t=0 and check the alignment ([[swap-original-sound]]).
8. **S8.** Keep the original picture around him: composite for a photo, real background for a video with a still camera ([[swap-keep-the-original-around-him]]). Patch invented objects and fix hands ([[swap-fix-what-the-model-invented]]).
9. **S9.** The eleven checks ([[swap-qa-rubric]]); report plainly ([[swap-expectations]]); manifest with `is_ai: true`.
10. **S10.** Post with the platform's sound library, consider crediting the creator, AI label on ([[ai-label]]).

**Cost.** Frame: about 0.15 USD a try. Video with a person: 0.03 USD a second at 720p plus the anchor picture (about 0.15 per part). Real background adds about 0.0225 USD a second for each of two cut-outs.

**Gates.** The anchor is approved before the video is paid; the first result is shown beside the original; nothing is posted without the team.

**Before changing anything** in the swap code or the models, run the benchmark ([[swap-benchmark]]).
