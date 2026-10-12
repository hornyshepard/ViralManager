// Character swap of ONE reference segment with Seedance 2.0 (Cloudflare), the persona replaces every person.
// Usage: REF_VIDEO_URL=https://... node swap-segment.mjs <segment-file-name> <seconds> <out-name> [model] [variant: twins|one]
// Paid call. reference_video must be a web URL (swap-segment.sh serves it through a temporary tunnel). A call that times out is never retried.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const { longPost } = await import(path.join(ROOT, "production/hypit/packages/provider-cloudflare/src/post.js"));
const [seg, secs, outName, model = "bytedance/seedance-2.0-mini", variant = "twins"] = process.argv.slice(2);
const RATE = { "bytedance/seedance-2.0-mini": 0.182, "bytedance/seedance-2.0-fast": 0.286, "bytedance/seedance-2.0": 0.372 }[model];
const env = Object.fromEntries(fs.readFileSync(path.join(ROOT, "engine/.env"), "utf8").split("\n").filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const uri = f => `data:image/jpeg;base64,${fs.readFileSync(f).toString("base64")}`;

const BASE = `Character swap of the reference video. Recreate the reference video exactly: the same night location and background exactly as in the reference (a rooftop with the city skyline, or an amusement pier with colourful lights), the same lighting, the same camera angle and camera movement, the same timing, and the same body movements, positions and poses of every person, as closely as possible. The ONLY change: replace every person (every character) in the video with the man shown in the reference images, a young man of about 25 with a bright pink buzzcut, a short pentagon-shaped face with a long prominent nose, a pale-blue boxy jacket over a white tee, dark grey baggy trousers and white chunky sneakers, in a painted early-2000s PlayStation 2 game character look with soft airbrushed shading.`;
const TAIL = ` Do not add or change anything else: no new objects, no text, no effects, no extra people.`;
const VARIANT = {
  twins: ` When two people are in frame, BOTH are this same man: two identical copies with the same face, the same hair and the same outfit, like identical twins, each keeping the exact position, size and movement of the person he replaces. When only one person is in frame, only one man. Keep the distance between the two exactly as in the reference.`,
  one: ` When two people are in frame, replace ONLY the person in the white tank top with this man and leave the other person exactly as he is in the reference video.`,
}[variant];
const prompt = BASE + VARIANT + TAIL;
const input = { prompt, duration: Number(secs), resolution: "720p", aspect_ratio: "9:16", fps: 24, camera_fixed: false, generate_audio: false, watermark: false, use_virtual_avatar: true,
  reference_video: process.env.REF_VIDEO_URL, reference_images: ["v5", "face", "front", "back"].map(n => uri(path.join(HERE, `ref-${n}.jpg`))) };
if (!/^https:\/\//.test(input.reference_video || "")) { console.log("no REF_VIDEO_URL"); process.exit(3); }
console.log(`sending ${seg}, ${secs}s, ${model}, variant ${variant}, estimate ${(RATE * secs).toFixed(2)} USD`);
const t0 = Date.now();
let r;
try { r = await longPost(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run`, { headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ model, input }), timeoutMs: 900_000 }); }
catch (e) { console.log(`NO ANSWER after ${Math.round((Date.now() - t0) / 1000)}s: ${e.message}. The outcome is unknown and may be billed. NOT retrying.`); process.exit(2); }
const body = await r.text().then(t => { try { return JSON.parse(t); } catch { return { raw: t.slice(0, 300) }; } });
const errors = (body?.errors || []).map(e => e?.message || String(e)).join("; ") || body?.raw || "";
console.log(`HTTP ${r.status} after ${Math.round((Date.now() - t0) / 1000)}s ${errors ? "errors: " + errors.replace(/https?:\/\/\S+/g, "[url]").slice(0, 500) : ""}`);
if (!r.ok || body?.success === false) process.exit(1);
let url; for (const o of [body?.result?.result, body?.result, body]) { const v = o?.video ?? o?.videos?.[0] ?? o?.url; if (typeof v === "string" && v.startsWith("https://")) { url = v; break; } }
if (!url) { console.log("answered without a video url"); process.exit(1); }
const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
fs.writeFileSync(path.join(HERE, `${outName}.mp4`), bytes);
fs.writeFileSync(path.join(HERE, `${outName}.manifest.json`), JSON.stringify({ model, resolution: "720p", duration: Number(secs), segment: `ref-segments/${seg}`, variant, mode: "reference_video + 4 reference_images, use_virtual_avatar true", prompt,
  prompt_sha256: crypto.createHash("sha256").update(prompt).digest("hex"), output_sha256: crypto.createHash("sha256").update(bytes).digest("hex"), seconds: Math.round((Date.now() - t0) / 1000), cost_estimate_usd: Math.round(RATE * secs * 100) / 100, is_ai: true, human_review: "pending" }, null, 2));
console.log(`saved ${outName}.mp4 ${bytes.length} bytes`);
