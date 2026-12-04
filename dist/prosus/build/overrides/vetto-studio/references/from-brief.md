# Route C: a piece from a brief (no reference)

Part of the `vetto-studio` entry. Read the entry's shared rules first.

Talk to the person in their language: say what happened, what it costs, what they need to decide. Prompts, notes and
files are English. The person decides; propose, never impose. Content has precedents, not rules: say "starting
point", and offer a test when two ways both look right.

## Before anything

- **Paid calls need a yes.** Show the estimate (the prices `studio.py` prints without `--go`) and wait. No automatic
  retries. Report the total after (`studio.py spend`).
- **Logo, mascot and brand fonts are optional and off** until a person ticks them. Never add them by default.
- **Original adults only.** No celebrities, no "real customer". Real footage of a person: only with their consent;
  never work around a provider's safety filter.
- **AI label** on realistic content; record `is_ai: true`.
- Never print keys; only your own keys are used.

## The loop

1. **Intent.** Write `brief.md` in the job folder: what it is, for whom, where it runs, the one thing the viewer must
   do or remember, length and ratio, what the brand has (characters, props, book), what was said no to before. Ask
   only for what is missing. If an idea code from `ad-ladder` came with it, keep it.
2. **Shape.** Pick the shape: a recurring character, one person talking, a 15-30 s multi-shot ad or sketch, a story
   over a minute, a storyboard first, a meme or comedy piece, food or product, photos only, music or dance. Check it
   is producible with our limits: 4-12 s per clip request, 480p or 720p, a first frame or up to four reference
   pictures, one person per video, no real faces in Seedance.
3. **Lock.** Cast, places, props, look, one light, voice. Names word for word, reused in every prompt.
4. **Plates and frames.** A character sheet, a place plate, a still per scene or a storyboard
   (`studio.py image`); review the stills as a director before any video.
5. **Clips.** One prompt per shot: subject, action with the seconds, camera, light, look, what must not appear. Keep
   each request inside 4-12 s.
6. **Estimate, ask, then generate** with `studio.py video --first <still> ... --go` after the yes. Draft at 480p first.
7. **Check** every clip (the entry's check); repair one thing at a time, at most two retries per shot; note every call
   in `NOTES.md`.
8. **Edit and post** in your own editor: takes are footage, free fixes first, captions in post. Posting is the
   person's.
9. **Learn.** When something is tried, write what was tried, what came out and the lesson in `NOTES.md`; record every
   yes and no with `studio.py pick`.
