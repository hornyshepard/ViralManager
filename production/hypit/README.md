# FeedMe productions with Hypit

Videos made from the engine's shot list (`shots.json`) with [Hypit](https://github.com/hypit-ai/hypit), the images and clips generated through Cloudflare Workers AI.

| Path | What it is |
|---|---|
| `packages/provider-cloudflare/` | The Hypit Provider for Cloudflare's partner models: `google/nano-banana-pro` (images), `bytedance/seedance-2.0` mini, fast and standard (video), and `inworld/tts-2` (voice, see below). Synchronous calls, no retries, "insufficient balance" stops the Build. |
| `hypit.runtime.example.json` | The Runtime Profile. Copy it to `hypit.runtime.json` and put the Cloudflare account id in it (that file stays out of git). |
| `productions/engine/p<id>/` | The Sources the engine writes for its Productions (`engine/lib/production.js`); not versioned. A video with a voice also has `p<id>-voice/`, the build of its voice lines. |
| `assets/` | The BLOB reference sheet and the brand font, copied in locally (not versioned). |

## Set up once

```sh
npm install --global @hypit/hypit          # 0.2.17 was used
cd production/hypit
npm install                                # installs the local Provider package
cp hypit.runtime.example.json hypit.runtime.json   # then set accountId
cp ~/Documents/blob-framework/ref/source-sheet.png assets/blob-sheet.png
# the brand fonts (Lilita One, Onest) are copied to assets/fonts by the engine at each build
set -a && . ../../engine/.env && set +a     # the worker needs the Cloudflare key in its environment
VETTO_BRAND=<slug> hypit runtime up        # the brand that pays (see "Money" below); local render browser and media tools
```

The API token is read from the environment variable `CLOUDFLARE_API_TOKEN` (the engine's `.env`). It is never written into a Hypit file.

The Provider runs inside Hypit's worker, so the token must be in the **worker's** environment, not only in the shell that runs `hypit build`. A worker started without it makes every generated build fail with "credential apiToken is unavailable from env:CLOUDFLARE_API_TOKEN", before any paid call. To restart the worker, for example after the Provider changes, check that no build is running, then:

```sh
hypit activity                             # Active Builds must be 0
hypit runtime down
set -a && . ../../engine/.env && set +a
VETTO_BRAND=<slug> hypit runtime up
```

When the worker is down, the engine's next build starts it with the engine's environment, which has the token.

## Money: Vetto's cap before every paid call

Every paid call of the Provider (each image, clip and voice line) goes through Vetto's money gate
(`packages/provider-cloudflare/src/gate.js`, which runs `tools/vetto-cost/vetto_cost.py`, as the skill scripts do;
`system/COST-RECORD.md`):

- Before the call, the brand's monthly cap is asked with the call's estimate. Over the cap, the call does not run and
  the Build fails with Vetto's words ("Spend cap reached…" or "This call (~$0.45) is over what is left of the spend cap…").
- After it, the cost is written into Vetto (`hypit: <need> <kind> (<model>)`). A call that failed after Cloudflare took
  it (a timeout, a 5xx, a failed download) may have been billed: it is written at its estimate, marked failed.
- The brand is `VETTO_BRAND` in the **worker's** environment, like the Cloudflare token: restart the worker to change
  it. `VETTO_URL` and `VETTO_KEYS` (one Vetto key per brand) come from that environment or `engine/.env` of the main
  checkout. No brand, no key, or Vetto not reachable: the call stops with the reason (`hypit logs <build-id>`).
- `VETTO_COST=off` in the worker's environment pays without the check (the person's own choice); the costs then wait in
  `~/.vetto/cost-pending.jsonl` for `python3 tools/vetto-cost/vetto_cost.py flush`.
- In the Cloudflare Container only the engine runs Hypit, and it counts its builds itself: there `HYPIT_SPEND=engine`
  (Dockerfile) keeps the gate aside. Never set it on the Mac for Hypit used by hand.

The person's yes to the cost still comes first, before `hypit build`: the gate is the cap, not the yes.

## Make a video

```sh
set -a && . ../../engine/.env && set +a
hypit check productions/engine/p<id>/authors/main.svml
hypit plan productions/engine/p<id>/runs/final.svrun      # what will run, and where
hypit pricing productions/engine/p<id>/runs/final.svrun   # the rates; Hypit does not add them up
hypit build productions/engine/p<id>/runs/pictures.svrun --follow   # paid: only after the spend is agreed
```

## Voice

A generated video can have a voice over its shots, with captions that follow the spoken words (`engine/lib/voice.js`). It is off until the test below passes: set `ENGINE_VOICE=on` in `engine/.env` only then.

How it works:
- Hypit 0.2.17 has no plain text-to-speech Model. Its speech requests are Voice Design (words and a voice description) and Voice Clone (words and a voice recording).
- Cloudflare's `inworld/tts-2` speaks in its preset voices. So the Provider answers Voice Design (`@hypit/fishaudio-speech@1#voice-design-1`). The words become `text`, and the description must name one preset voice, for example `inworld/tts-2 voice Ashley`. Any other description is refused when the Build is planned, before any spend.
- The Provider asks for word timings (`timestamp_type: "word"`). Cloudflare's output schema lists only `audio`, so it is not known whether they come back. When they do, the Provider writes them into the MP3's comment tag (`feedme-words:` and JSON). The engine reads the tag after `hypit get`. Without it, the engine spreads the words over the speech it hears in the file.
- The engine makes the voice in its own build first (`productions/engine/p<id>-voice/`), one request per line. It places the lines, and stops before the video build when the voice is longer than the video. The video build then plays the exported lines and draws the captions, the word being said in coral.

After a Provider change, restart the worker (see above), then bind the voice in `hypit.runtime.json`, as in `hypit.runtime.example.json`:

```json
"@hypit/fishaudio-speech@1#voice-design-1": "cloudflare.feedme"
```

`hypit plan` and `hypit pricing` on a voice Run need no spend. They show each line going to `cloudflare.feedme` at $0.000025 per character.

### The one-cent test

One line, about 40 characters, so about $0.001. Nothing else is generated.

```sh
mkdir -p productions/voice-test/authors productions/voice-test/runs
cat > productions/voice-test/authors/main.svml <<'SVML'
<?svml using="@hypit/markup@1"?>

<svml>
  <import as="text" from="@hypit/text@1"/>
  <import as="fish" from="@hypit/fishaudio-speech@1"/>
  <text:Value id="line-1-words">You asked the group chat. Big mistake.</text:Value>
  <fish:VoiceDesign id="line-1" speech={line-1-words}>inworld/tts-2 voice Ashley</fish:VoiceDesign>
</svml>
SVML
cat > productions/voice-test/runs/voice.svrun <<'SVRUN'
<?svml using="@hypit/run-markup@1"?>

<svrun version="1">
  <author source="../authors/main.svml"/>
  <target output="line-1.reference"/>
</svrun>
SVRUN
set -a && . ../../engine/.env && set +a
hypit plan productions/voice-test/runs/voice.svrun        # free: one request to cloudflare.feedme
hypit build productions/voice-test/runs/voice.svrun --follow   # paid, about $0.001
hypit get <build-id> --output line-1.reference --to productions/voice-test/line-1.mp3
ffprobe -v error -show_entries format=duration:format_tags=comment -of json productions/voice-test/line-1.mp3
```

What the test checks, in order:
1. The build completes. If it fails, `hypit logs <build-id>` shows Cloudflare's answer. Look for a refused field: `apply_text_normalization`, `timestamp_type` or `temperature`.
2. The file plays, and it is the line in Ashley's voice. Note its length; it is about 2.5 s at a normal pace.
3. The build's phases show "Word timings for 7 words" or "No word timings in the answer". The comment tag starts with `feedme-words:` when they came.
4. If timings came, the words and times match what you hear, to about 0.1 s.
5. The Cloudflare dashboard shows the charge, about $0.001.

Then:
- If there are no timings, the captions use the estimate. The voice still works, so the switch can go on.
- If the answer has another shape, note it here and adjust `wordTimings` or `inlineAudio` in `packages/provider-cloudflare/src/speech.js`.
- Set `ENGINE_VOICE=on`, restart the Engine, and pick a voice on a production page.
