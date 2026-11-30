# dansugc shock reaction -> new person (25 Nov 2026)

Source: dansugc.com/broll, "Girl Reacts With Shock and Amazement" (Emilia), public preview = first 5 s of 12, 500x800, no sound, watermark on the face. Experiment only; buy the clip (9-15 USD) before any real use.

1. Frames: frames/ (150). rea-video breakdown: rea/report.html (1 shot, live action, selfie push-in, 4-beat emotion arc).
2. New person first frame: nano-banana-pro on Cloudflare, gen/first-newperson-v1.jpg (0.15 USD). Watermark gone, room kept.
3. Kling V3 Omni on Replicate (base video + that frame): result-v1.mp4, 1080x1920 24 fps (0.84 USD).
   - First try refused for free: the iPhone source is tagged HDR (HLG/bt2020). Fix: re-tag as bt709 (src/source-720-sdr.mp4).
4. Check: no watermark in any frame; timing, gesture, push-in and room match. Emotion drifted to worried/scared (frowning brows) instead of amazed; long pink nails of the source kept although the prompt said short unpainted.
Total: 0.99 USD.

## v2 (26 Nov 2026), with new_person.py
Same person, new first frame (brows raised, short nails; framing check passed) + Kling with the emotion arc, an avoid list and the leaks named. 0.99 USD (total for the job 1.98 incl. v1's frame).
- Fixed: the long pale-pink nails are gone in every frame; the crying mouth of v1 is gone. Watermark: none. Motion 0.64, face size 1.02x.
- Not fixed: from 0.5 to about 4 s the brows still pull together (fear/worry), and the asked-for smile behind the hand never comes (studio-critic, check-v2/). The source herself lifts her inner brows a little there; Kling seems to copy and amplify that muscle move whatever the prompt says.
- Compare: check-v2/original-v1-v2.mp4.
