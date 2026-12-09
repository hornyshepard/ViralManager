// Voice through Cloudflare's inworld/tts-2 (https://developers.cloudflare.com/ai/models/inworld/tts-2/), the request
// side of the Provider. No Hypit import here, so the engine's tests can check the mapping without the Distribution.
//
// Hypit 0.2.17 has no plain text-to-speech Model. Its speech packages are Voice Design (spoken words plus a voice
// description, returning that speech as an audio reference) and Voice Clone (spoken words plus a voice recording).
// Cloudflare's model speaks words in one of its preset voices and clones nothing, so the request it can honour is
// Voice Design, @hypit/fishaudio-speech@1#voice-design-1: its `text` becomes `text`, and its description must name
// exactly one preset voice, such as "inworld/tts-2 voice Ashley". Any other description is refused while the Build is
// planned, before anything is paid. Fish Audio's package is used because it sets no length limits of its own.
//
// Word timings: the input schema has timestamp_type "word", but the output schema lists only `audio`, a URL (both
// read on 5 Oct 2026). Inworld's own API answers timestampInfo.wordAlignment { words, wordStartTimeSeconds,
// wordEndTimeSeconds }. The Provider asks for them, reads them in that shape or a snake_case one wherever they sit, and
// writes them into the audio file's comment tag as "vetto-words:" and JSON. The engine reads the tag after `hypit get`
// (engine/lib/voice.js; it also reads the old tag of files made before 9 Dec 2026) and estimates the timings when there
// is none.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const SPEECH = {
  capability: { module: { name: "@hypit/fishaudio-speech", version: "1" }, name: "voice-design-1" },
  model: "inworld/tts-2",
  page: "https://developers.cloudflare.com/ai/models/inworld/tts-2/",
  rate: "$0.000025 per character of text",
};
export const TEXT_MAX = 2000;
// The voice_id values in Cloudflare's input schema (schema-input.json, read 5 Oct 2026).
export const INWORLD_VOICES = ["Loretta", "Darlene", "Marlene", "Hank", "Evelyn", "Celeste", "Pippa", "Tessa", "Liam", "Callum",
  "Hamish", "Abby", "Graham", "Rupert", "Mortimer", "Snik", "Anjali", "Saanvi", "Arjun", "Claire", "Oliver", "Simon", "Elliot",
  "James", "Serena", "Gareth", "Vinny", "Lauren", "Jessica", "Ethan", "Tyler", "Jason", "Chloe", "Veronica", "Victoria", "Miranda",
  "Sebastian", "Victor", "Malcolm", "Nate", "Brian", "Amina", "Kelsey", "Derek", "Evan", "Kayla", "Jake", "Grant", "Tristan",
  "Nadia", "Selene", "Marcus", "Riley", "Damon", "Cedric", "Mia", "Naomi", "Jonah", "Levi", "Avery", "Brandon", "Conrad", "Bianca",
  "Lucian", "Trevor", "Alex", "Ashley", "Craig", "Deborah", "Dennis", "Edward", "Elizabeth", "Hades", "Julia", "Pixie", "Mark",
  "Olivia", "Priya", "Ronald", "Sarah", "Shaun", "Theodore", "Timothy", "Wendy", "Dominus", "Hana", "Clive", "Carter", "Blake",
  "Luna", "Reed", "Duncan", "Felix", "Eleanor", "Sophie"];

const first = (p, name) => p?.[name]?.[0];
const pending = (request, name) => (request.pendingInputs || []).some(s => s.input === name);
const unsupported = reason => ({ status: "unsupported", reason });

// The one preset voice a description names, as a whole word with its capital, or null when it names none or several.
export function voiceFrom(description) {
  const named = [...new Set(String(description ?? "").match(/\b[A-Z][a-z]+\b/gu) || [])].filter(w => INWORLD_VOICES.includes(w));
  return named.length === 1 ? named[0] : null;
}

export function speechSupport(request) {
  const p = request.constraints.ports;
  const voice = voiceFrom(first(p, "voiceDescription"));
  if (!voice) return unsupported(`Cloudflare's inworld/tts-2 speaks only its preset voices: the description must name one, such as "inworld/tts-2 voice Ashley"`);
  const text = first(p, "text");
  if (text === undefined && !pending(request, "text")) return unsupported("There are no words to speak");
  if (text !== undefined && !String(text).trim()) return unsupported("There are no words to speak");
  if (text !== undefined && String(text).length > TEXT_MAX) return unsupported(`Cloudflare's inworld/tts-2 takes at most ${TEXT_MAX} characters, not ${String(text).length}`);
  return { status: "supported" };
}

// Cloudflare's input for one request: the words, the voice, MP3, and word timings.
export function speechInput(ports) {
  return { text: String(first(ports, "text")), voice_id: voiceFrom(first(ports, "voiceDescription")), output_format: "mp3",
    temperature: 1, timestamp_type: "word", apply_text_normalization: true };
}

// The word timings in Cloudflare's answer, as [{ w, s, e }] in seconds, or null when there are none.
export function wordTimings(body) {
  for (const r of [body?.result?.result, body?.result, body]) {
    const info = r?.timestampInfo ?? r?.timestamp_info;
    const a = info?.wordAlignment ?? info?.word_alignment;
    const words = a?.words;
    const starts = a?.wordStartTimeSeconds ?? a?.word_start_time_seconds;
    const ends = a?.wordEndTimeSeconds ?? a?.word_end_time_seconds;
    if (Array.isArray(words) && Array.isArray(starts) && Array.isArray(ends) && words.length && words.length === starts.length && words.length === ends.length) {
      const list = words.map((w, i) => ({ w: String(w), s: Number(starts[i]), e: Number(ends[i]) }));
      if (list.every(x => Number.isFinite(x.s) && Number.isFinite(x.e) && x.e >= x.s)) return list;
    }
  }
  return null;
}

// The audio when Cloudflare sends it inline (base64) instead of as a URL: { bytes, mediaType }, or undefined.
export function inlineAudio(body) {
  for (const r of [body?.result?.result, body?.result, body]) {
    const v = r?.audio;
    if (typeof v === "string" && !/^https?:\/\//u.test(v) && v.length > 100) {
      const m = /^data:(audio\/[\w.+-]+);base64,(.*)$/su.exec(v);
      const bytes = Buffer.from(m ? m[2] : v, "base64");
      if (bytes.length) return { bytes: new Uint8Array(bytes), mediaType: m ? m[1] : "audio/mpeg" };
    }
  }
  return undefined;
}

// Writes the timings into the file's comment tag, locally with ffmpeg; the sound is copied untouched. Without timings,
// without ffmpeg, or when tagging fails, the file is kept as it came.
export const WORDS_TAG = "vetto-words:";
const sh = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { timeout: 60_000 }, err => (err ? reject(err) : resolve())));
export async function tagWords(bytes, words, mediaType = "audio/mpeg") {
  if (!words?.length) return bytes;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "feedme-voice-"));
  try {
    const ext = mediaType === "audio/wav" || mediaType === "audio/x-wav" ? "wav" : "mp3";
    const src = path.join(dir, `voice.${ext}`);
    const out = path.join(dir, `tagged.${ext}`);
    await fs.writeFile(src, bytes);
    await sh("ffmpeg", ["-v", "error", "-y", "-i", src, "-map", "0", "-c", "copy", ...(ext === "mp3" ? ["-id3v2_version", "3"] : []),
      "-metadata", `comment=${WORDS_TAG}${JSON.stringify(words)}`, out]);
    return new Uint8Array(await fs.readFile(out));
  } catch {
    return bytes;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
