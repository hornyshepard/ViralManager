// What Cloudflare's partner models take that the shared Models do not (see provider.js): checked before a Build,
// reported through `supports`, never clamped. Kept apart from provider.js so the engine's tests can load it
// without Hypit itself.

export const NANO_RATIOS = ["1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
export const SEEDANCE_RATIOS = ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "9:21"];

const ports = request => request.constraints.ports;
const first = (p, name) => p[name]?.[0];
const pending = (request, name) => (request.pendingInputs || []).some(s => s.input === name);
// Before a Build, an input still to be made is both in its port (as a slot) and in pendingInputs: count it once.
// Counting both turned two references into "4" (production #25, 5 Oct 2026).
const count = (request, name) => Math.max((ports(request)[name] || []).length, (request.pendingInputs || []).filter(s => s.input === name).length);
const unsupported = reason => ({ status: "unsupported", reason });
const supported = { status: "supported" };

export function nanoSupport(request) {
  const p = ports(request);
  const refs = count(request, "images");
  if (refs > 3) return unsupported(`Cloudflare's Nano Banana Pro takes at most 3 reference images, not ${refs}`);
  const ratio = String(first(p, "aspectRatio") ?? "");
  if (!NANO_RATIOS.includes(ratio)) return unsupported(`Cloudflare's Nano Banana Pro does not take the aspect ratio "${ratio}"`);
  if (String(first(p, "outputFormat")) !== "jpg") return unsupported("Cloudflare's Nano Banana Pro returns JPEG only: request output-format=\"jpg\"");
  return supported;
}

export function seedanceSupport(request) {
  const p = ports(request);
  const duration = Number(first(p, "duration"));
  if (!Number.isInteger(duration) || duration < 4 || duration > 12) return unsupported(`Cloudflare's Seedance renders 4-12 whole seconds, not ${first(p, "duration")}`);
  const resolution = String(first(p, "resolution"));
  if (!["480p", "720p"].includes(resolution)) return unsupported(`Cloudflare's Seedance renders 480p or 720p, not ${resolution}`);
  const ratio = String(first(p, "aspectRatio") ?? "");
  if (!SEEDANCE_RATIOS.includes(ratio)) return unsupported(`Cloudflare's Seedance does not take the aspect ratio "${ratio}"`);
  if (first(p, "webSearch") === true) return unsupported("Cloudflare's Seedance has no web search");
  for (const port of ["referenceVideo", "referenceAudio"]) {
    if ((p[port] || []).length || pending(request, port)) return unsupported(`This Provider does not send ${port} to Cloudflare yet`);
  }
  const refs = count(request, "referenceImage");
  if (refs > 4) return unsupported(`Cloudflare's Seedance takes at most 4 reference images, not ${refs}`);
  const frames = (p.firstFrame || []).length || pending(request, "firstFrame");
  if (refs && frames) return unsupported("Cloudflare's Seedance takes either a first frame or reference images, not both");
  if ((p.lastFrame?.length || pending(request, "lastFrame")) && !frames) return unsupported("A last frame needs a first frame");
  return supported;
}
