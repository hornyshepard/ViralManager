// Photorealistic twin of the PS2-style pink-buzzcut man, 1:1 with the two canonical pictures.
// Step 1: portrait from v5. Step 2: squat from pic2b, with the new real portrait as the face reference,
// so both photos show the same real man. `node gen-real.mjs --dry` prints the prompts without a paid call.
// `node gen-real.mjs v2 --hair` edits the v1 photos: only the hair colour goes to the canonical hot pink
// (v1 came back dusty rose; a local recolour looked fake up close, the model handles fade and roots).
import fs from "node:fs";
import crypto from "node:crypto";
const ROOT = "/Users/dumitrubabara/Downloads/ViralManager";
const dir = `${ROOT}/creative/persona`;
const MODEL = "google/nano-banana-pro";
const TAG = process.argv.find(a => /^v\d+$/.test(a)) ?? "v1";
const DRY = process.argv.includes("--dry");

const MAN_FACE = `THE MAN. A real, ordinary European man of about 25 with a normal build, not a model and not idealised. A rather short face with a straight jawline and a slightly pointed chin. A long, prominent nose with a strong straight bridge and the tip pointing slightly down (Armenian/Georgian-leaning); this nose is the most important feature of his identity. Medium-thick natural brown eyebrows, slightly sloped. Dark brown eyes with normal spacing and relaxed lids. A closed mouth with natural lips, neutral. Normal ears. Clean-shaven: no beard, no moustache. Fair, warm, light-beige skin. A calm, relaxed, slightly blank expression with no emotion.

`;
const HAIR_NEON = `HAIR. A very short buzzcut (about 4 mm) dyed bright hot pink (#F82880): deeper magenta at the back and the sides, lighter pink on top where the light falls. Real short hair with the scalp faintly visible through it, a straight natural hairline with a small step at the temples. The pink hair is the only unusual thing about him.

`;
const MAN = MAN_FACE + HAIR_NEON;
// v1 was approved with a natural dusty pink instead of the neon one, so new photos keep that.
const HAIR_REAL = `HAIR. A very short buzzcut (about 4 mm) in the same dyed pink as in the real photographs: a natural, slightly dusty pink, deeper magenta at the back and the sides, lighter pink on top where the light falls, the scalp faintly visible through it, a natural fade above the ears. The pink hair is the only unusual thing about him.

`;
const CLOTHES = `CLOTHES. A plain boxy pale-blue (#A2B8D7) jacket in matte cotton twill, open at the front, with a stiff high stand-up collar that stays open in a V and stands up on both sides. No visible pockets, buttons, logos or prints. Under it a plain white crew-neck cotton T-shirt. No jewellery, no chain, no glasses, no earrings, no watch.`;
const REAL = `SUPER REALISTIC. It must be impossible to tell it apart from a real photograph. Real skin texture: visible pores, fine vellus hair, slight natural redness around the nose and ears, tiny natural imperfections, a natural skin sheen; no retouching, no beauty filter, no skin smoothing. Real moist eyes with natural irises and small natural catchlights. Real fabric texture and natural soft folds in the jacket, the T-shirt and the trousers.`;
const STUDIO_ON = colour => `PHOTO. A real studio photograph against a seamless paper backdrop in one flat, highly saturated ${colour}, evenly lit, with no gradient, no visible horizon line and no shadow on the backdrop. One large soft frontal light like a big softbox, low contrast, soft natural shadows only under the jaw, the nose and the collar. Shot on a full-frame camera, everything on him in sharp focus, natural true-to-life colour, high resolution, vertical 4:5.`;
const STUDIO = STUDIO_ON("acid yellow (#EEFF00)");
const AVOID = `AVOID: painting, illustration, airbrush, 3D render, CGI, video-game character, low poly, flat-shaded planes, plastic or waxy skin, smooth doll skin, an uncanny face, cartoon, anime, a model or beauty-advertising face, dramatic or cinematic lighting, blur on the face, film grain, colour fringe, text, logos, watermark, frame.`;

const steps = [
  { name: "a", shot: "portrait", refs: ["pink-hair-man-v5.jpg"],
    prompt: `The reference image is a stylised airbrushed painting of a video-game character. Recreate the SAME man as a real, living person in a real photograph, 1:1 with the reference: the same framing (chest-up bust, cropped by the bottom edge of the picture, slightly off centre), the same head turn (head turned slightly toward the viewer's right), the same gaze (toward the viewer's right and slightly upward, empty and calm), the same clothes, the same colours and the same flat acid-yellow background. Only the rendering changes: from painting to an ultra-realistic photograph.

${MAN}${CLOTHES}

${STUDIO} Lens: 85 mm at f/5.6, camera at eye level.

${REAL}

${AVOID}` },
  { name: "b", shot: "squat", refs: ["pink-hair-man-pic2b-raw.jpg", `pink-hair-man-real-${TAG}a.jpg`],
    prompt: `The FIRST reference image is a stylised airbrushed painting of a video-game character: it gives the pose, the framing, the outfit and the background. The SECOND reference image is a real photograph of the same man: keep his face, his long prominent nose, his pink buzzcut, his skin and his identity exactly as in that photograph. Make a real photograph of the man from the second image, 1:1 with the first image: the same deep squat, the same framing, the same clothes, the same colours and the same flat acid-yellow background.

POSE. He crouches in a deep squat, seen from the front at about his chest height: knees wide apart, both forearms resting on his knees, both hands hanging loosely in front of the knees, relaxed. His head is turned slightly toward the viewer's right and his gaze goes to the side, empty and calm. His whole body is visible from the top of his head to his sneakers and fills the frame, slightly off centre. Real hands with five natural fingers and natural nails.

${MAN}${CLOTHES} Plain dark charcoal-grey (#3B3A44) baggy straight-leg trousers in matte fabric with natural soft folds at the knees. Chunky plain white leather sneakers with a thick sole, no logos.

${STUDIO} Lens: 50 mm at f/8. Only a very faint soft contact shadow directly under the sneakers.

${REAL}

${AVOID}` },
];

const HAIR = `Edit this photograph. Change ONLY the colour of his hair: make the buzzcut a vivid, saturated hot pink (#F82880), like a fresh fuchsia hair dye, a little deeper magenta (#943177) at the back and on the sides and a little lighter pink on top where the light falls. Keep the natural fade of a real buzzcut above the ears and at the temples, and the real short-hair texture with the scalp faintly visible through it. Keep the hair length and the hairline exactly as they are. Keep everything else exactly the same: his face, skin, eyes, expression, pose, hands, clothes, the light, the framing and the yellow background. It stays a real, ultra-realistic photograph: no painting, no illustration, no CGI, no smoothing.`;
const hairSteps = [["a", "portrait"], ["b", "squat"]].map(([name, shot]) => ({ name, shot, refs: [`pink-hair-man-real-v1${name}.jpg`], prompt: HAIR }));
// --more: the hand-on-head pose (1:1 with pic2a, green) and a realistic character sheet (layout of character-sheet-raw).
const SHEET_REF = "/private/tmp/claude-501/-Users-dumitrubabara-Downloads-ViralManager/71231b42-8be7-4349-bfc0-08c60d264b5f/scratchpad/character-sheet-raw-half.jpg";
const moreSteps = [
  { name: "c", shot: "stand_scratch_head", refs: ["pink-hair-man-pic2a-raw.jpg", "pink-hair-man-real-v1a.jpg", "pink-hair-man-real-v1b.jpg"],
    prompt: `The FIRST reference image is a stylised airbrushed painting of a video-game character: it gives the pose, the framing, the outfit and the background. The SECOND and THIRD reference images are real photographs of the same man: keep his face, his long prominent nose, his pink buzzcut, his skin, his build and his identity exactly as in those photographs. Make a real photograph of the man from the second and third images, 1:1 with the first image: the same pose, the same framing, the same clothes, the same colours and the same flat vivid-green background.

POSE. He stands, seen from the front and slightly from below. His left arm (on the viewer's right) is raised and bent, the elbow pointing out to the side, and the fingertips of his left hand scratch the top of his head at the front hairline, a little awkwardly. His right arm (on the viewer's left) hangs loosely along his body, the hand relaxed beside his thigh. His head is turned slightly toward the viewer's left and tilted a little, and his gaze goes up and to the side, empty and slightly puzzled. Framing: from just above his head to mid-thigh; he fills the frame, slightly off centre, cropped by the bottom edge. Real hands with five natural fingers and natural nails.

${MAN_FACE}${HAIR_REAL}${CLOTHES} The same washed black baggy jeans as in the third reference image.

${STUDIO_ON("vivid green (#00C060)")} Lens: 50 mm at f/8, camera slightly below chest height.

${REAL}

${AVOID}` },
  { name: "sheet", shot: "character_sheet", aspect: "16:9", size: "4K", file: `character-sheet-real-${TAG}.jpg`,
    refs: [SHEET_REF, "pink-hair-man-real-v1a.jpg", "pink-hair-man-real-v1b.jpg"],
    prompt: `Create a character reference sheet, in landscape 16:9, of the SAME real man shown in the SECOND and THIRD reference images, which are real photographs: the same face, the same long prominent nose with a strong straight bridge, the same natural dusty-pink buzzcut with deeper magenta sides, the same fair skin with light natural stubble, the same pale-blue boxy jacket with a stand-up collar, the same plain white crew-neck tee, the same washed black baggy jeans and the same chunky white leather sneakers. The FIRST reference image is a stylised painted sheet: use it ONLY for the layout and for the list of views, hands and expressions, never for the look. Everything on the new sheet is real photography, ultra-realistic, as if shot in one studio session with the same light: not painted, not 3D, not a render.

BACKGROUND. One single flat warm light grey (#E4E1DA) across the whole sheet, like a seamless studio backdrop. Every photo is cut out cleanly and placed on it, evenly lit. No floor, no shadows, no frames, no panels, no borders, no lines, no grid, and absolutely no text, letters, numbers, labels or arrows anywhere.

LAYOUT. Top row, about 55% of the height: four full-body standing photos of him, all exactly the same height, evenly spaced from left to right: front view, three-quarter front view, side profile facing right, back view (the back of the pink buzzcut, the back of the jacket, the back of the jeans and the heels of the sneakers). In all four he stands straight and relaxed, arms hanging naturally, a calm blank face, looking straight ahead.

Bottom left: six close-up photos of his right hand in a 3 by 2 grid, each a real hand with five natural fingers and natural nails, with a bit of the pale-blue jacket cuff: an open flat hand seen from the back, a closed fist, a pointing index finger, a thumbs-up, a raised open hand waving with the palm to the camera, and a hand with the palm turned up.

Bottom right: six head-and-shoulders photos of him in a 3 by 2 grid, the head turned slightly to the right, the same jacket collar and tee: neutral blank (his default), slightly sad, puzzled with one eyebrow raised, frowning, surprised with the mouth a little open and the eyebrows raised, and a very faint smile. Subtle, natural, real expressions, never exaggerated. The same man in every photo.

${REAL} One large soft frontal light everywhere, natural true-to-life colour, sharp focus, high resolution.

AVOID: painting, illustration, airbrush, 3D render, CGI, video-game character, low poly, mannequin, doll, plastic or waxy skin, an uncanny face, a different person in any view, dramatic lighting, any text, labels, numbers, watermark, frames or borders.` },
];
const plan = process.argv.includes("--hair") ? hairSteps : process.argv.includes("--more") ? moreSteps : steps;

const env = Object.fromEntries(fs.readFileSync(`${ROOT}/engine/.env`, "utf8").split("\n")
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const { CLOUDFLARE_ACCOUNT_ID: acc, CLOUDFLARE_API_TOKEN: tok } = env;
const ref = f => `data:image/jpeg;base64,${fs.readFileSync(f.startsWith("/") ? f : `${dir}/${f}`).toString("base64")}`;

async function one(s) {
  const input = { prompt: s.prompt, aspect_ratio: s.aspect ?? "4:5", image_size: s.size ?? "2K", output_format: "jpg", image_input: s.refs.map(ref) };
  const t0 = Date.now();
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run`, {
    method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, input }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok || body?.success === false) throw new Error(`${s.name}: HTTP ${r.status} ${JSON.stringify(body?.errors ?? body).slice(0, 300)}`);
  let url; for (const o of [body?.result?.result, body?.result, body]) { const c = o?.image ?? o?.images?.[0] ?? o?.url; if (typeof c === "string" && c.startsWith("https://")) { url = c; break; } }
  if (!url) throw new Error(`${s.name}: no image url in answer`);
  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
  const file = s.file ?? `pink-hair-man-real-${TAG}${s.name}.jpg`;
  fs.writeFileSync(`${dir}/${file}`, bytes);
  return { file, shot: s.shot, provider: "cloudflare-workers-ai", model: MODEL, aspect: s.aspect ?? "4:5", size: s.size ?? "2K", refs: s.refs.map(f => f === SHEET_REF ? "character-sheet-raw.jpg (downscaled to 2752 px wide)" : f), prompt: s.prompt,
    prompt_sha256: crypto.createHash("sha256").update(s.prompt).digest("hex"), output_sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    seconds: Math.round((Date.now() - t0) / 1000), is_ai: true, human_review: "pending" };
}

if (DRY) { for (const s of plan) console.log(`--- ${s.name} (${s.shot}) refs: ${s.refs.join(", ")}\n${s.prompt}\n`); process.exit(0); }
const only = process.argv.includes("--only-b") ? ["b"] : process.argv.includes("--only-a") ? ["a"] : null;
const done = [];
for (const s of plan.filter(s => !only || only.includes(s.name))) {
  try { done.push(await one(s)); console.log(`${done.at(-1).file} ${done.at(-1).seconds}s`); }
  catch (e) { console.error("FAILED", e.message); if (plan === steps) break; }
}
const mf = `${dir}/pink-hair-man-real-${TAG}.manifest.json`;
const prev = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, "utf8")).outputs : [];
if (done.length) fs.writeFileSync(mf, JSON.stringify({ outputs: [...prev.filter(p => !done.some(d => d.file === p.file)), ...done] }, null, 2));
