// FeedMe's Cloudflare Workers AI Provider for Hypit: Nano Banana Pro images, Seedance 2.0 videos and
// inworld/tts-2 voice, through the partner models at POST /accounts/{id}/ai/run (body { model, input }),
// paid from the account's prepaid AI credits. The voice answers Hypit's Voice Design request: see speech.js.
//
// The call is synchronous: Cloudflare answers when the media exists, with a short-lived URL that is
// downloaded at once. There is no task id to poll, so a timeout leaves the remote outcome unknown and
// the attempt fails; it is never retried here, so one shot is never billed twice. "Insufficient
// balance" is reported as its own failure so a Build stops instead of hammering the account.
//
// Limits the service has and the shared Models do not (they are reported through `supports`, never
// clamped): Nano Banana Pro takes at most 3 reference images, no "auto" ratio and returns JPEG only;
// Seedance takes 4-12 s, 480p or 720p, at most 4 reference images, no reference video or audio here,
// and no web search. It has no per-reference person flag: when any image reference contains a person
// (person-reference="true"), the request goes through ByteDance's virtual avatar route
// (use_virtual_avatar), which Cloudflare documents for image inputs showing people. Confirmed on a paid
// call on 4 Oct 2026: engine production #1, two shots with a person in the first frame.
// Reference images travel as data: URIs, the only form both models accept.
//
// Every paid call goes through Vetto's money gate when Hypit is used by hand (gate.js): the brand's cap is asked with
// the call's estimate first, and the cost is written into Vetto after, success or failure. When the engine runs Hypit
// (HYPIT_SPEND=engine), the engine counts it and the gate stands aside.
//
// The voice is not confirmed by a paid call yet (engine/lib/voice.js keeps it off until ENGINE_VOICE=on); the test that
// confirms it is in the project README.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { canonicalize, defineEndpointPackage } from "@hypit/hypit/endpoint-kit";
import { generationTypes, sealGeneratedAudioSet, sealGeneratedImageSet, sealGeneratedVideoSet } from "@hypit/hypit/generation";
import { SPEECH, inlineAudio, speechInput, speechSupport, tagWords, wordTimings } from "./speech.js";
import { nanoSupport, seedanceSupport } from "./support.js";
import { longPost } from "./post.js";
import { createGate } from "./gate.js";

export const providerModule = { name: "@feedme/provider-cloudflare", version: "1" };

const NANO = { capability: { module: { name: "@hypit/nano-banana", version: "1" }, name: "nano-banana-pro" }, model: "google/nano-banana-pro" };
const SEEDANCE = [
  ["seedance-2-mini", "bytedance/seedance-2.0-mini", "https://developers.cloudflare.com/ai/models/bytedance/seedance-2.0-mini/", "$0.09 per second at 720p, $0.04 at 480p (text or image input)"],
  ["seedance-2-fast", "bytedance/seedance-2.0-fast", "https://developers.cloudflare.com/ai/models/bytedance/seedance-2.0-fast/", "$0.12 per second at 720p, $0.06 at 480p (text or image input)"],
  ["seedance-2", "bytedance/seedance-2.0", "https://developers.cloudflare.com/ai/models/bytedance/seedance-2.0/", "see the model page"],
].map(([name, model, page, rate]) => ({ capability: { module: { name: "@hypit/seedance", version: "1" }, name }, model, page, rate }));

// Required by Cloudflare's Seedance schema; not author choices in the Model.
const SEEDANCE_CONSTANTS = { fps: 24, camera_fixed: false, watermark: false };

const first = (p, name) => p[name]?.[0];
const media = (p, name) => (p[name] || []).filter(v => v && typeof v === "object" && v.artifact);

async function dataUri(context, artifact) {
  const bytes = await context.resources.get(artifact.resource);
  if (bytes === undefined) throw new Error("Reference media is unavailable");
  return `data:${artifact.mediaType};base64,${Buffer.from(bytes).toString("base64")}`;
}

// The media URL in Cloudflare's answer: result.<kind>, nested once or twice depending on the model.
function resultUrl(body, kind) {
  for (const r of [body?.result?.result, body?.result, body]) {
    const v = r?.[kind] ?? r?.[`${kind}s`]?.[0] ?? r?.url;
    if (typeof v === "string" && /^https:\/\//u.test(v)) return v;
  }
  return undefined;
}

const redact = s => String(s).replace(/https?:\/\/\S+/giu, "[url]").slice(0, 400);

// A clip asked for with sound must carry an audio stream: the engine's Source selects each clip's default audio, and
// Hypit stops the whole Build when a clip has none, after every clip was already paid for. So a clip that comes back
// without sound gets a silent stereo track here, locally with ffmpeg, and the picture is copied untouched.
// Without ffmpeg, or when the check fails, the clip is kept as it came.
const sh = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { timeout: 120_000 }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
export async function withAudioTrack(bytes) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "feedme-clip-"));
  try {
    const src = path.join(dir, "clip.mp4");
    await fs.writeFile(src, bytes);
    const streams = await sh("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", src]);
    if (String(streams).trim()) return { bytes, added: false };
    const out = path.join(dir, "with-audio.mp4");
    await sh("ffmpeg", ["-v", "error", "-y", "-i", src, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-shortest", out]);
    return { bytes: new Uint8Array(await fs.readFile(out)), added: true };
  } catch {
    return { bytes, added: false };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export function createCloudflareProvider(options) {
  const { instance, pool, accountId, apiToken } = options;
  if (!/^[0-9a-f]{32}$/u.test(accountId)) throw new Error("Cloudflare accountId must be the 32-character account id");
  const fetcher = options.fetch ?? globalThis.fetch;
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run`;
  const gate = options.gate === undefined ? createGate() : options.gate;

  // `finish(bytes, body, mediaType)` may rewrite the downloaded bytes, given Cloudflare's whole answer (the voice's word timings).
  async function run(context, model, input, kind, timeoutMs, extra = {}) {
    const secret = context.credentials.apiToken?.secret;
    if (!secret) throw new Error("The Cloudflare API token is not available to this Endpoint");
    if (!gate) return call(context, secret, model, input, kind, timeoutMs, extra);
    const report = phase => context.reportProgress?.({ phase }) ?? Promise.resolve();
    return gate.paid({ model, input, kind, need: context.need?.id, report }, () => call(context, secret, model, input, kind, timeoutMs, extra));
  }

  // A refusal before Cloudflare did any work carries `billed: false`: the gate then writes nothing. Any other failure
  // after the request was sent (a timeout, a 5xx, an answer without media, a failed download) may have been billed.
  const refused = e => Object.assign(e, { billed: false });
  async function call(context, secret, model, input, kind, timeoutMs, { needsAudio = false, finish } = {}) {
    await context.reportProgress?.({ phase: `Generating with ${model} (one synchronous call, no retry)` });
    let response;
    try {
      const headers = { authorization: `Bearer ${secret}`, "content-type": "application/json" };
      const body = JSON.stringify({ model, input });
      // Not Node's fetch: it gives up after 300 s whatever the timeout (post.js). A test's own fetch is used as given.
      response = options.fetch
        ? await fetcher(endpoint, { method: "POST", headers, body, signal: AbortSignal.timeout(timeoutMs) })
        : await longPost(endpoint, { headers, body, timeoutMs });
    } catch (e) {
      const never = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"].includes(e.code ?? e.cause?.code);
      throw Object.assign(new Error(`Cloudflare ${model}: no answer (${e.name === "TimeoutError" ? `timed out after ${Math.round(timeoutMs / 1000)} s; the remote outcome is unknown and may be billed` : e.message})`), never ? { billed: false } : {});
    }
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = undefined; }
    const errors = (body?.errors || []).map(e => e?.message || String(e)).join("; ") || (body ? "" : text);
    if (/insufficient balance/iu.test(errors)) {
      throw Object.assign(new Error("Cloudflare: insufficient balance on the AI Gateway. Top up before running again."), { code: "CLOUDFLARE_INSUFFICIENT_BALANCE", billed: false });
    }
    if (!response.ok || body?.success === false) {
      const e = new Error(`Cloudflare ${model} returned HTTP ${response.status}${errors ? `: ${redact(errors)}` : ""}`);
      throw response.status >= 400 && response.status < 500 ? refused(e) : e;
    }
    const url = resultUrl(body, kind);
    // The voice may come inline (base64) instead of as a URL; Cloudflare's output schema says a URL.
    const inline = url || kind !== "audio" ? undefined : inlineAudio(body);
    if (!url && !inline) throw new Error(`Cloudflare ${model} answered without a ${kind} URL`);
    let bytes; let mediaType;
    if (inline) ({ bytes, mediaType } = inline);
    else {
      await context.reportProgress?.({ phase: `Downloading the ${kind}` });
      const file = await fetcher(url, { signal: AbortSignal.timeout(300_000) });
      if (!file.ok) throw new Error(`Downloading the ${kind} returned HTTP ${file.status}`);
      mediaType = file.headers.get("content-type")?.split(";")[0]?.trim()
        || ({ video: "video/mp4", audio: "audio/mpeg" }[kind] ?? "image/jpeg");
      bytes = new Uint8Array(await file.arrayBuffer());
    }
    // A generic type from the download host: the voice is asked for as MP3.
    if (kind === "audio" && mediaType === "application/octet-stream") mediaType = "audio/mpeg";
    if (!mediaType.startsWith(`${kind}/`)) throw new Error(`Cloudflare ${model} returned ${mediaType}, not a ${kind}`);
    if (needsAudio) {
      const checked = await withAudioTrack(bytes);
      if (checked.added) await context.reportProgress?.({ phase: "The clip came without sound: added a silent track" });
      bytes = checked.bytes;
    }
    if (finish) bytes = await finish(bytes, body, mediaType);
    return context.resources.put(bytes, mediaType);
  }

  async function nano(context) {
    const p = context.need.constraints.ports;
    const refs = await Promise.all(media(p, "images").map(v => dataUri(context, v.artifact)));
    const input = { prompt: String(first(p, "prompt")), aspect_ratio: String(first(p, "aspectRatio")),
      image_size: String(first(p, "resolution")), output_format: "jpg", ...(refs.length ? { image_input: refs } : {}) };
    const artifact = await run(context, NANO.model, input, "image", options.imageTimeoutMs ?? 300_000);
    return { value: { kind: "inline", value: canonicalize(sealGeneratedImageSet({ images: [artifact] })) } };
  }

  const seedance = model => async context => {
    const p = context.need.constraints.ports;
    const [firstFrame] = media(p, "firstFrame");
    const [lastFrame] = media(p, "lastFrame");
    const refs = await Promise.all(media(p, "referenceImage").map(v => dataUri(context, v.artifact)));
    const input = {
      prompt: String(first(p, "prompt")), duration: Number(first(p, "duration")), resolution: String(first(p, "resolution")),
      aspect_ratio: String(first(p, "aspectRatio")), generate_audio: first(p, "generateAudio") === true, ...SEEDANCE_CONSTANTS,
      use_virtual_avatar: ["referenceImage", "firstFrame", "lastFrame"].some(port => media(p, port).some(v => v.fields?.personReference === true)),
      ...(firstFrame ? { image: await dataUri(context, firstFrame.artifact) } : {}),
      ...(lastFrame ? { last_frame_image: await dataUri(context, lastFrame.artifact) } : {}),
      ...(refs.length ? { reference_images: refs } : {}),
    };
    const artifact = await run(context, model, input, "video", options.videoTimeoutMs ?? 600_000, { needsAudio: input.generate_audio });
    return { value: { kind: "inline", value: canonicalize(sealGeneratedVideoSet({ videos: [artifact] })) } };
  };

  // Hypit's Voice Design request, spoken by inworld/tts-2 in the preset voice its description names (speech.js).
  async function speak(context) {
    const p = context.need.constraints.ports;
    const artifact = await run(context, SPEECH.model, speechInput(p), "audio", options.speechTimeoutMs ?? 120_000, {
      finish: async (bytes, body, mediaType) => {
        const words = wordTimings(body);
        await context.reportProgress?.({ phase: words ? `Word timings for ${words.length} words` : "No word timings in the answer" });
        return tagWords(bytes, words, mediaType);
      },
    });
    return { value: { kind: "inline", value: canonicalize(sealGeneratedAudioSet({ audios: [artifact] })) } };
  }

  const rates = {
    [SPEECH.model]: { page: SPEECH.page, rate: SPEECH.rate },
    [NANO.model]: { page: "https://developers.cloudflare.com/ai/models/google/nano-banana-pro/", rate: "$2.00 per 1M input tokens, $120.00 per 1M output tokens (about $0.13-0.15 per 1K or 2K image)" },
    ...Object.fromEntries(SEEDANCE.map(s => [s.model, { page: s.page, rate: s.rate }])),
  };

  return defineEndpointPackage({
    module: providerModule, facet: "cloudflare", instance, pool,
    credentials: { apiToken }, credentialInputs: { apiToken: { label: "Cloudflare API token (Workers AI)" } },
    defaultConcurrency: options.concurrency ?? 1,
    pricing: { kind: "page", url: "https://developers.cloudflare.com/ai/models/" },
    // The rates as published on the model pages on 4 Oct 2026. Cloudflare has no rates API for these models.
    async readPricing(context) {
      const name = context.request.capability.name;
      const model = name === NANO.capability.name ? NANO.model : name === SPEECH.capability.name ? SPEECH.model
        : SEEDANCE.find(s => s.capability.name === name)?.model;
      const r = model ? rates[model] : undefined;
      return r ? [{ source: r.page, data: canonicalize({ model, rate: r.rate, checked: "2026-10-04" }), summary: `${model}: ${r.rate}` }] : [];
    },
    capabilities: [
      { capability: NANO.capability, returns: generationTypes.imageSet, lifecycle: "immediate", supports: nanoSupport, handler: nano },
      ...SEEDANCE.map(s => ({ capability: s.capability, returns: generationTypes.videoSet, lifecycle: "immediate", supports: seedanceSupport, handler: seedance(s.model) })),
      { capability: SPEECH.capability, returns: generationTypes.audioSet, lifecycle: "immediate", supports: speechSupport, handler: speak },
    ],
  });
}
