// Reference sheets for Fred May (PS2) and Frank Mey (realistic), 11 Oct 2026. Paid: Nano Banana Pro on Cloudflare,
// about $0.25 per 4K picture. Dumitru said yes with a hard cap of $8 for the whole batch (both characters).
//   node gen-sheets.mjs <fred-may|frank-mey> <sheet...|all> [--tag a2] [--dry] [--note "why this retry"]
// Every call checks the running total of BOTH manifests first and stops before the cap would be passed.
// Outputs: creative/persona/<id>/<sheet>-<tag>-raw.jpg + <id>/sheets.manifest.json (is_ai, human_review: pending, prompt, cost).
import fs from "node:fs";
import crypto from "node:crypto";

const ROOT = "/Users/dumitrubabara/Downloads/ViralManager";
const PERSONA = `${ROOT}/creative/persona`;
const REFS = process.env.CHAR_REFS || `${ROOT}/.claude/worktrees/agent-a0c864d9ea707df0f/system/characters`;
const MODEL = "google/nano-banana-pro";
const CAP_USD = 8;
const EST = { "4K": 0.25, "2K": 0.145 };
const RATE_IN = 2 / 1e6, RATE_OUT = 120 / 1e6; // Cloudflare model page: $2 per 1M input tokens, $120 per 1M output tokens

const [cid, ...rest] = process.argv.slice(2);
const DRY = rest.includes("--dry");
const tagAt = rest.indexOf("--tag"); const TAG = tagAt >= 0 ? rest[tagAt + 1] : "a1";
const noteAt = rest.indexOf("--note"); const NOTE = noteAt >= 0 ? rest[noteAt + 1] : "";
const wanted = rest.filter((a, i) => !a.startsWith("--") && rest[i - 1] !== "--tag" && rest[i - 1] !== "--note");

const BG = `BACKGROUND. One single perfectly flat warm light grey (#E4E1DA) across the whole picture, like a seamless studio backdrop. No floor, no horizon, no shadows on the ground, no frames, no panels, no borders, no lines, no grid, and absolutely no text, letters, numbers, labels or arrows anywhere.`;

// ------------------------------------------------------------------ Fred May (PS2)
const FRED_WHO = `THE CHARACTER is Fred May, the man in the reference images: keep him exactly. A young man of about 25 with European features and a normal build, 178 cm tall: a short pentagon-shaped face with a pointed chin and a jaw of straight lines (from the hairline to the chin the face is not much longer than it is wide), a long prominent nose with a strong straight bridge and the tip slightly down, soft blurred features, no stubble, warm light-beige skin, and a bright hot-pink buzzcut drawn as one tight polygon cap with a straight hairline, deeper magenta at the back and the sides. He wears a plain boxy pale-blue jacket as one rigid block with a standing collar of two triangles, open over a plain white crew-neck tee that glows slightly, plain baggy dark grey trousers with each leg one block, and chunky white sneakers, each one block, no laces. No jewellery, no glasses, no watch.`;
const FRED_HANDS = `HANDS. Fred's hands are mitten blocks: the four fingers are fused together into ONE flat block, at most two faint shallow grooves where the fingers meet, never separate fingers, never gaps between the fingers; the thumb is a separate small block. No fingernails, no knuckle detail. Warm light-beige skin (#ECBFA6) with a soft airbrush gradient inside.`;
const FRED_STYLE = `STYLE. This is NOT a vector illustration, NOT an emoji, NOT a sticker and NOT a cartoon. It is the same painted picture of a character model from an early-2000s PlayStation 2 era game as in the reference images. The outline is made only of straight lines, with no curves and no rounded cartoon shapes. The body is built from very few large flat pieces; the arms are separate segments. The clothes are rigid flat shells with no folds, seams, pockets, zips or buttons. Hard edges exist only where one colour ends; inside every shape the colour melts smoothly like an airbrush gradient; the facets are not painted in different colours. There are NO drawn outlines and no thin dark contour lines anywhere. The light is flat with no clear source. White areas glow slightly and melt into haze; dark edges have a faint blue fringe. The skin is warm light beige, single tone, soft warm-brown shadows, never grey. The face is soft and slightly out of focus: the eyes are two soft dark smudges with no whites, no irises and no eyelashes, the eyebrows soft smoky stripes, the mouth a soft smudge. A fine film grain covers everything.`;
const FRED_FEEL = `EMOTION. His face stays soft and simple, but each emotion must read at once, even from far away and even in profile: through the shape and angle of the eyebrows, the shape of the mouth (a flat line, a soft dark oval, a wide soft trapezoid with the upper teeth as ONE flat washed-out white band), the eye smudges narrowing, closing into short soft lines or widening, the head tilt and the neck and shoulders. Clear, readable, game-like acting, never sharp detail, never wrinkles, never tears, never blush.`;
const FRED_AVOID = `AVOID: vector illustration, emoji, sticker, flat cartoon, Pixar, anime, mascot, doll, mannequin; modern low-poly art with differently coloured facets; thin dark outlines around shapes; curved rounded outlines; glossy highlights; sharp detailed eyes, irises, eyelashes, pores, stubble, wrinkles; separate fingers or fingernails; a longer, narrower or older-looking face; folds, seams, pockets or zips on the clothes; cinematic lighting, dramatic shadows, a shadow on the floor; jewellery; any text, logos, watermark, labels, numbers or frame.`;
const fredFirst = what => `The reference images show Fred May, a character painted in the style of an early-2000s PlayStation 2 game: keep this exact man, his face, his nose, his pink buzzcut, his clothes and the painting style. ${what}`;
// a2 of the body sheets: body2 a1 drifted into a soft, Sims-like look with a real collared jacket; body1 a1 had
// separate fingers on the raised hands. The mitten crop from Fred's own turnaround goes in as the SECOND reference.
const BODY_FIRST = `The FIRST reference image is Fred May, a character painted in the style of an early-2000s PlayStation 2 game: keep this exact man, his face, his nose, his pink buzzcut, his clothes and that flat low-poly painting style with rigid shells and no cloth folds. The SECOND reference image shows how his hands are built: a palm block, ONE fused finger block and a thumb block; every hand on the sheet is built like that. `;
const FRED = (layout, extra = "") => [layout, FRED_WHO, FRED_HANDS, extra, FRED_STYLE, BG, FRED_AVOID].filter(Boolean).join("\n\n");
const emoRows = list => list.map(([n, how], i) => `Row ${i + 1}: ${n.toUpperCase()}: ${how}`).join("\n");

const FRED_EMO = {
  emotions1: [["neutral", "his default: brows level and relaxed, eye smudges half open, mouth a flat closed line, an empty calm look"],
    ["smiling", "a closed-mouth smile, the mouth corners clearly lifted, the cheek planes a little lighter and higher, brows relaxed"],
    ["laughing", "head tipped back a little, eyes squeezed shut into two short soft dark lines, brows raised and soft, mouth wide open as a soft dark trapezoid with the upper teeth as one flat washed-out white band, cheeks pushed up"]],
  emotions2: [["surprised", "brows raised high, eye smudges a little larger and rounder, mouth a small soft dark oval, head pulled slightly back"],
    ["annoyed", "brows lowered and pulled together into a small V, eye smudges narrowed, mouth a thin tight flat line pressed shut, chin slightly down"],
    ["sad", "inner ends of the brows raised, eye smudges lowered, mouth corners down, head tilted down, shoulders dropped"]],
  emotions3: [["thoughtful", "eyes looking up and to the side, one brow slightly higher, mouth pushed a little to one side, head tilted"],
    ["disgusted", "upper lip pulled up on one side, nose slightly wrinkled as one flat crease plane, brows lowered, head pulled back and turned a little away"],
    ["excited", "brows high, eyes wide, mouth open in a big soft grin with the teeth as one flat white band, chin up, shoulders raised"]],
};

const fred = {
  turnaround: { label: "Body, 8 angles", role: "turnaround", aspect: "21:9", size: "4K", refs: ["fred-may/face.jpg", "fred-may/sheet.jpg", "fred-may/full.jpg"],
    prompt: FRED(fredFirst(`Make a turnaround sheet of his whole body from 8 angles.

LAYOUT. One single row of EIGHT full-body views of him, all exactly the same height and scale, feet on one common level, filling about 88% of the picture height, evenly spaced from left to right with empty grey between them. The body turns in 45-degree steps, left to right: (1) front view; (2) three-quarter front view, turned toward the right side of the picture; (3) side profile facing the right side of the picture; (4) three-quarter back view, the back of the head and jacket turned toward the right; (5) back view: the back of the pink buzzcut, the back of the jacket, the back of the trousers and the heels of the sneakers; (6) three-quarter back view turned toward the left; (7) side profile facing the left side of the picture; (8) three-quarter front view turned toward the left. In all eight he stands rigid and relaxed like a frozen game animation in a neutral pose, arms hanging down as separate segments ending in mitten block hands, feet flat, a calm blank face. Neutral turnaround at eye level, no perspective.`)) },
  head: { label: "Head, 8 angles + above + below", role: "head", aspect: "16:9", size: "4K", refs: ["fred-may/face.jpg", "face-ref-v5.jpg", "fred-may/sheet.jpg"],
    prompt: FRED(fredFirst(`Make a head turnaround sheet: his head and neck from 10 angles, to show the pentagon face, the nose in profile and the hairline.

LAYOUT. Ten studies of his head with the neck and a bit of the jacket collar, all exactly the same scale, in a grid of 5 columns and 2 rows with generous empty grey between them. The head turns in 45-degree steps. Top row, left to right: (1) front view; (2) three-quarter view turned toward the right side of the picture; (3) side profile facing the right side of the picture, showing the long nose with its strong straight bridge and the tip slightly down, and the pointed chin; (4) three-quarter back view toward the right; (5) back view, the back of the pink buzzcut cap. Bottom row, left to right: (6) three-quarter back view toward the left; (7) side profile facing the left; (8) three-quarter view turned toward the left; (9) seen from straight above: the top of the pink buzzcut cap as one polygon, the tip of the nose and the shoulders below; (10) seen from below, looking up at the chin: the pointed chin, the straight jaw line, the underside of the nose. Calm blank face in every view, the same man in all ten.`)) },
  height: { label: "Height 178 cm, door", role: "height", aspect: "16:9", size: "4K", refs: ["fred-may/full.jpg", "fred-may/sheet.jpg", "fred-may/face.jpg"],
    prompt: FRED(fredFirst(`Make a height reference: he is 178 cm tall, shown next to a standard interior door for scale.

LAYOUT. Keep the left 12% of the picture completely empty grey. Then, from left to right: a plain standard interior door, flat white, 203 cm high and 83 cm wide, painted in the same flat game style, standing straight on the ground with its bottom edge on the ground line, a simple pale-grey frame and a small plain lever handle; then three full-body views of him, standing on exactly the same ground line as the bottom of the door: (1) front view, (2) side profile facing right, (3) back view. All four things are at exactly the same scale: the top of his head reaches exactly 88% of the door's height (178 cm of 203 cm) in all three views. Straight-on view at mid-body height, no perspective, the feet and the bottom of the door exactly level. Rigid neutral pose, arms hanging down, calm blank face. No ruler, no marks, no numbers: those are added later.`)) },
  // a1 (refs waist, full, face) came back with five separate fingers on every hand. a2: the FIRST reference is a crop of
  // three hands from Fred's own new body turnaround, which are exactly the mitten: one finger block plus a thumb block.
  // a1 and a2 came back with five separate fingers. a3 describes the hand without the word "finger": a palm block, one
  // paddle block and a thumb block (an oven-glove shape), with only the mitten crop and the front view as references.
  hands: { label: "Mitten hands and gestures", role: "hands", aspect: "16:9", size: "4K", refs: [`${PERSONA}/fred-may/mitten-ref.jpg`, "fred-may/full.jpg"],
    prompt: [`The FIRST reference image shows Fred May's hands: copy exactly how they are built. The SECOND shows Fred and the painting style of an early-2000s PlayStation 2 game.

HOW HIS HANDS ARE BUILT. Like the hands of early-2000s PS2 game characters made from very few polygons, every hand has only THREE parts: a palm block; ONE flat paddle block in front of it, shaped like a closed mitten or an oven glove, with a squared-off bevelled tip, no splits, no gaps and no grooves in it; and a small separate thumb block. The paddle bends only as one whole piece. Warm light-beige skin (#ECBFA6), a soft airbrush gradient inside each block, no nails, no knuckles, no lines.

Make a hand sheet with EIGHT of these hands in a grid of 4 columns and 2 rows, all the same scale, evenly spaced with generous empty grey between them, each his right hand with a bit of the plain pale-blue jacket cuff as a straight-cut ring. Top row, left to right: (1) the back of the hand, the paddle pointing up; (2) the palm side, the paddle pointing up; (3) from the side: a thin flat slab, the thumb block in front; (4) a fist: the paddle folded down flat against the palm block, the thumb block across it. Bottom row: (5) waving: the whole hand raised, the paddle straight and tilted a little; (6) thumbs-up: the paddle folded down, the thumb block pointing up; (7) holding a smartphone (a flat dark slab with one small white point of light): the paddle bent around its back as one slab, the thumb block on the front; (8) holding a plain white plate from below on the flat open paddle.`,
      FRED_STYLE, BG,
      `AVOID: separately drawn fingers, splits, gaps or grooves in the paddle, realistic hands, fingernails, knuckles, thin dark outlines, vector illustration, emoji, cartoon gloves, any text, labels, numbers or frame.`].join("\n\n") },
  emotions1: null, emotions2: null, emotions3: null,
  // a3: a2 lost the outfit (blue sweater and jeans); back to the a1 refs, joy with raised fists so no open hand is drawn.
  "emotions-body1": { label: "Body emotions: joy, sadness, anger", role: "emotions-body", aspect: "21:9", size: "4K", refs: ["fred-may/full.jpg", "fred-may/face.jpg", "fred-may/waist.jpg"],
    prompt: FRED(fredFirst(`Make a sheet that shows emotions with his WHOLE body, like the poses of a game character.

LAYOUT. One row of SIX full-body figures of him, all the same scale, feet on one common level, evenly spaced with empty grey between them, in three pairs; each pair is the same emotion seen from the front and then from the side (profile facing right): (1-2) JOY: both arms thrown up in the air with both hands closed into mitten fists, chest open, head tipped back, a big open laugh; (3-4) SADNESS: shoulders dropped and rolled forward, head hanging down, arms hanging heavy, the mouth corners down; (5-6) ANGER: leaning forward, fists clenched at his sides, shoulders up, head pushed forward, brows in a hard V, mouth a tight line. The pose alone must tell the emotion from far away. He wears his pale-blue block jacket open over the white tee and his dark grey trousers in all six.`), FRED_FEEL) },
  "emotions-body2": { label: "Body emotions: surprise, shrug, facepalm", role: "emotions-body", aspect: "21:9", size: "4K", refs: ["fred-may/full.jpg", `${PERSONA}/fred-may/mitten-ref.jpg`, "fred-may/face.jpg"],
    prompt: FRED(BODY_FIRST + `Make a sheet that shows emotions with his WHOLE body, like the poses of a game character.

LAYOUT. One row of SIX full-body figures of him, all the same scale, feet on one common level, evenly spaced with empty grey between them, in three pairs; each pair is the same emotion seen from the front and then from the side (profile facing right): (1-2) SURPRISE: jumping back a little, both hands raised at chest height with the mitten blocks open, eyebrows high, mouth a soft dark oval; (3-4) SHRUG: shoulders pulled up to the ears, both forearms out to the sides with the palms up, head tilted, mouth pushed to one side; (5-6) FACEPALM: one mitten block hand flat over his eyes and forehead, head bowed, the other arm hanging. The pose alone must tell the emotion from far away. Open hands stay mitten blocks: the finger block flat and straight, the thumb apart.`, FRED_FEEL) },
};
for (const [k, n] of [["emotions1", "neutral, smiling, laughing"], ["emotions2", "surprised, annoyed, sad"], ["emotions3", "thoughtful, disgusted, excited"]]) {
  fred[k] = { label: `Emotions: ${n}`, role: "emotions", aspect: "1:1", size: "4K", refs: ["fred-may/face.jpg", "face-ref-v5.jpg", "fred-may/sheet.jpg"],
    prompt: FRED(fredFirst(`Make an emotion sheet: three emotions, each from three angles.

LAYOUT. Nine head-and-shoulders studies of him in a grid of 3 rows and 3 columns, all the same scale, each cut off at the chest with the jacket collar and the white tee, evenly spaced with generous empty grey between them. Each ROW is one emotion; the COLUMNS are the same three angles in every row: left column the front view, middle column a three-quarter view turned toward the right side of the picture, right column the side profile facing right (the long nose and the pointed chin clearly visible).
${emoRows(FRED_EMO[k])}`), FRED_FEEL) };
}

// ------------------------------------------------------------------ Frank Mey (realistic)
const FRANK_WHO = `THE MAN is Frank Mey, the man in the reference photographs: keep him exactly, the same face and identity in every photo. A real, ordinary European man of about 25 with a normal, slim build, 178 cm tall: a narrow face, a long prominent nose with a strong straight bridge, straight natural brown eyebrows, dark brown eyes, light natural stubble, a small mole on his LEFT cheek beside the nose, fair skin, normal ears, and a very short buzzcut (about 4 mm) dyed a natural dusty pink, deeper magenta at the back and the sides, with a high straight hairline and a natural fade above the ears. He wears a short pale-blue cotton twill zip-up jacket with a small stand-up collar and no lapels, two slanted welt pockets and plain cuffs, worn open over a plain white crew-neck T-shirt, washed black baggy jeans and chunky white leather sneakers with white laces and a thick lug sole. No jewellery, no rings, no bracelets, no watch, no glasses, no logos or prints.`;
const FRANK_REAL = `SUPER REALISTIC. It must be impossible to tell it apart from real photographs from one studio session with the same light. Real skin texture: visible pores, fine vellus hair, slight natural redness around the nose and ears, tiny natural imperfections, a natural skin sheen; no retouching, no beauty filter, no skin smoothing. Real moist eyes with natural irises and small catchlights. Real hands: five fingers, natural proportions, knuckle creases, faint veins on the back of the hand and the wrist, short clean natural nails. Real fabric texture: the twill weave of the jacket, natural soft folds, the fade and whiskers of washed black denim. One large soft frontal light, natural true-to-life colour, sharp focus, high resolution.`;
const FRANK_NAILS = `NAILS. Short, natural, unpainted male nails, cut straight and a little rounded at the corners, a thin natural free edge of about 1 mm, real cuticles with a little dry skin, a slightly pinker nail bed than the fingertip, matte with only a faint natural sheen. Never pale, white, glossy, polished, long or manicured nails: on a man those read as painted.`;
const FRANK_AVOID = `AVOID: painting, illustration, airbrush, 3D render, CGI, video-game character, low poly, mannequin, doll, plastic or waxy skin, an uncanny face, a model or beauty-advertising face, a different person in any view, a wider or shorter face, neon hot-pink hair, lapels or a shirt collar, extra or missing fingers, painted or glossy nails, rings, bracelets, a watch, dramatic or cinematic lighting, any text, labels, numbers, logos, watermark, frames or borders.`;
const frankFirst = what => `The reference images are real photographs of Frank Mey. ${what}`;
const FRANK = (layout, extra = "") => [layout, FRANK_WHO, extra, FRANK_REAL, BG, FRANK_AVOID].filter(Boolean).join("\n\n");
const FRANK_EMO = {
  emotions1: [["neutral", "his default: a calm, relaxed, slightly blank face, lips closed, looking ahead"],
    ["smiling", "a natural closed-mouth smile: mouth corners up, cheeks lifted a little, faint crow's feet starting at the eye corners"],
    ["laughing", "a real laugh: mouth open, natural upper teeth visible (natural, slightly imperfect, not bleached white), eyes narrowed with creases at the corners, head tipped back a little"]],
  emotions2: [["surprised", "brows raised, a few horizontal forehead lines, eyes wider, lips parted"],
    ["annoyed", "a subtle irritation: brows drawn down and together, a small vertical crease between them, jaw set, lips pressed, a slight nostril flare"],
    ["sad", "inner brows raised, eyelids heavier, mouth corners down, the gaze lowered"]],
  emotions3: [["thoughtful", "eyes up and to the side, one brow slightly raised, lips pushed a little to one side"],
    ["disgusted", "upper lip raised on one side, the nose wrinkled, brows lowered, the head pulled back a little"],
    ["excited", "eyebrows up, eyes wide and bright, a big open smile with the teeth showing"]],
};
const frank = {
  turnaround: { label: "Body, 8 angles", role: "turnaround", aspect: "21:9", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make a turnaround sheet of his whole body from 8 angles, as real cut-out studio photographs.

LAYOUT. One single row of EIGHT full-body photos of him, all exactly the same height and scale, feet on one common level, filling about 88% of the picture height, evenly spaced from left to right with empty grey between them. The body turns in 45-degree steps, left to right: (1) front view; (2) three-quarter front view turned toward the right side of the picture; (3) side profile facing the right side of the picture; (4) three-quarter back view toward the right; (5) back view: the back of the pink buzzcut, the back of the jacket, the back pockets of the jeans and the heels of the sneakers; (6) three-quarter back view toward the left; (7) side profile facing the left side of the picture; (8) three-quarter front view turned toward the left. In all eight he stands straight and relaxed, arms hanging naturally, a calm blank face. Eye-level camera, no wide-angle distortion.`)) },
  // a1 prompt had the sides swapped (a profile facing right shows his RIGHT side); the model put the mole on his right
  // cheek in that view, removed locally (spot_fix.py). Wording fixed here for any later run.
  head: { label: "Head, 8 angles + above + below", role: "head", aspect: "16:9", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make a head turnaround sheet: real photographs of his head from 10 angles, showing the stubble, the mole on his left cheek, the ears and the dusty-pink buzzcut from the back and from above.

LAYOUT. Ten head-and-neck photos with a bit of the jacket collar, all exactly the same scale, in a grid of 5 columns and 2 rows with generous empty grey between them. The head turns in 45-degree steps. Top row, left to right: (1) front view; (2) three-quarter view turned toward the right side of the picture (his left cheek with the mole is the far cheek, beside the nose); (3) side profile facing the right side of the picture, which shows his RIGHT side, so no mole on this cheek: the long nose with its strong straight bridge, the right ear; (4) three-quarter back view toward the right; (5) back view: the back of the buzzcut, the natural fade at the nape, both ears from behind. Bottom row: (6) three-quarter back view toward the left; (7) side profile facing the left side of the picture, which shows his LEFT side: the left ear and the small mole on this cheek; (8) three-quarter view turned toward the left; (9) from straight above: the top of the dusty-pink buzzcut with the scalp faintly visible, the tip of the nose, the shoulders; (10) from below, looking up at the chin: the jaw line with the stubble, the underside of the nose. Calm blank face in every view.`)) },
  height: { label: "Height 178 cm, door", role: "height", aspect: "16:9", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make a height reference: he is 178 cm tall, photographed next to a standard interior door for scale.

LAYOUT. Keep the left 12% of the picture completely empty grey. Then, from left to right: a real plain standard interior door, flat white, 203 cm high and 83 cm wide, with a simple white frame and a plain metal lever handle, standing straight, its bottom edge on the ground line; then three full-body cut-out photos of him standing on exactly the same ground line as the bottom of the door: (1) front view, (2) side profile facing right, (3) back view. All four are at exactly the same scale: the top of his head reaches exactly 88% of the door's height (178 cm of 203 cm) in all three views. Straight-on camera at mid-body height, no perspective, the soles and the bottom of the door exactly level. Standing straight and relaxed, arms hanging, calm face. No ruler, no marks, no numbers: those are added later.`)) },
  // a2: a1 had glossy blister-like spots on the palm and a contorted side view (hand 3).
  hands: { label: "Hands: angles and grips", role: "hands", aspect: "16:9", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make a hand sheet: real close-up photographs of his hands, with real wrists, veins, knuckles and skin.

LAYOUT. Eight hand photos in a grid of 4 columns and 2 rows, all the same scale, evenly spaced with generous empty grey between them, each his right hand with the wrist and a bit of the pale-blue twill jacket cuff. Top row, left to right: (1) the back of the hand, relaxed and flat, fingers together pointing up; (2) the palm, open, a clean dry palm with its natural lines, no blisters, no calluses, no shiny or wet spots; (3) seen from the side, the thumb side: the four fingers straight and together, the thumb resting relaxed along the index finger, five fingers in total; (4) a closed fist seen from the front, knuckles toward the camera. Bottom row: (5) pointing with the index finger; (6) holding a plain black smartphone with no logo, the thumb on the screen; (7) holding a plain white takeaway coffee cup with no print; (8) the hand relaxed and hanging down beside the thigh, the jacket cuff around the wrist, the washed black jeans behind it. All eight hands sit on the same flat grey, with no separate tiles or panels. Five natural fingers on every hand, a man's hand of a slim 25-year-old: visible tendons and faint veins on the back of the hand and the wrist, knuckle creases, a few fine hairs.`), FRANK_NAILS) },
  nails: { label: "Nails, close", role: "nails", aspect: "16:9", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make a macro sheet of his nails: real close-up photographs, front and side.

LAYOUT. Six macro photos in a grid of 3 columns and 2 rows, all the same scale, evenly spaced with generous empty grey between them, each cut out cleanly: (1) the back of his right hand from above, the four fingers slightly apart, all four nails in sharp focus; (2) the same fingertips seen from the side at nail height, showing how short the nails are and the thin free edge; (3) the thumb nail close up from above, with the cuticle and the half-moon; (4) his left hand relaxed, fingers gently curled, the nails seen from the front; (5) the index fingertip in profile, very close, the nail barely past the fingertip; (6) both hands resting together, fingers interlaced loosely, the nails from above. Macro lens, soft even light, real skin texture on the fingers: fine lines, a little dryness at the cuticles.`), FRANK_NAILS) },
  details: { label: "Skin and face details", role: "details", aspect: "16:9", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make a detail sheet of his face and skin: real macro photographs of the features that make him Frank.

LAYOUT. Six close-up photos in a grid of 3 columns and 2 rows, all cut out cleanly, evenly spaced with generous empty grey between them: (1) his LEFT cheek close up: the small mole beside the nose, the light stubble, the real skin texture with pores; (2) both eyes and eyebrows: dark brown irises, straight natural brown brows, real lashes, slight redness at the inner corners; (3) the nose in exact side profile from the brow to the chin: the long strong straight bridge, the tip slightly down, the stubble on the upper lip and chin; (4) a natural smile showing the upper teeth: natural, slightly imperfect, not bleached white, real gums barely visible; (5) the right ear and the buzzcut above it: the natural fade from dusty pink to the scalp, the sideburn; (6) the jaw and chin from below at three-quarter: the light stubble, the neck, the Adam's apple. Sharp macro detail, soft even light.`)) },
  clothes: { label: "Clothing details", role: "details", aspect: "16:9", size: "4K", refs: ["frank-mey/waist.jpg", "frank-mey/sheet.jpg", "frank-mey/face.jpg"],
    prompt: FRANK(frankFirst(`Make a clothing detail sheet: real close-up product-style photographs of his exact outfit, from several angles.

LAYOUT. Six close-up photos in a grid of 3 columns and 2 rows, all cut out cleanly, evenly spaced with generous empty grey between them: (1) the jacket collar and the top of the zip, worn, with his neck and the white tee neckline: the small stand-up collar, no lapels; (2) the zip slider and pull at the hem of the open jacket, metal, plain, no logo; (3) one slanted welt pocket on the jacket front, with his hand half in it; (4) the cotton twill weave of the pale-blue jacket at the cuff, very close; (5) the washed black baggy jeans at the knee and down to the hem: the fade, the whiskers, the stitching; (6) one chunky white leather sneaker from the side: white laces, the thick lug sole, the jeans hem resting on it. No logos or brand marks anywhere.`)) },
};
for (const [k, n] of [["emotions1", "neutral, smiling, laughing"], ["emotions2", "surprised, annoyed, sad"], ["emotions3", "thoughtful, disgusted, excited"]]) {
  frank[k] = { label: `Emotions: ${n}`, role: "emotions", aspect: "1:1", size: "4K", refs: ["frank-mey/face.jpg", "frank-mey/waist.jpg", "frank-mey/sheet.jpg"],
    prompt: FRANK(frankFirst(`Make an emotion sheet: three real micro-expressions, each from three angles, as photographs from one session.

LAYOUT. Nine head-and-shoulders photos of him in a grid of 3 rows and 3 columns, all the same scale, cut off at the chest with the jacket collar and the white tee, evenly spaced with generous empty grey between them. Each ROW is one emotion; the COLUMNS are the same three angles in every row: left column the front view, middle column a three-quarter view turned toward the right side of the picture (the mole is on his left cheek, the far cheek in this view), right column the side profile facing right. Real, subtle micro-expressions of an ordinary man, never acted or exaggerated, the same face in all nine.
${emoRows(FRANK_EMO[k])}`)) };
}

const SHEETS = { "fred-may": fred, "frank-mey": frank };
const sheets = SHEETS[cid];
if (!sheets) { console.error("first argument: fred-may or frank-mey"); process.exit(2); }
const names = wanted.includes("all") ? Object.keys(sheets) : wanted;
for (const n of names) if (!sheets[n]) { console.error("unknown sheet", n, "known:", Object.keys(sheets).join(" ")); process.exit(2); }

const manifestPath = id => `${PERSONA}/${id}/sheets.manifest.json`;
const readManifest = id => (fs.existsSync(manifestPath(id)) ? JSON.parse(fs.readFileSync(manifestPath(id), "utf8")) : { outputs: [] });
const spent = () => ["fred-may", "frank-mey"].flatMap(id => readManifest(id).outputs).reduce((s, o) => s + (o.cost_usd ?? 0), 0);
const refPath = r => (r.includes("/") && !r.startsWith("/") ? `${REFS}/${r}` : r.startsWith("/") ? r : `${PERSONA}/${r}`);

if (DRY) {
  for (const n of names) { const s = sheets[n]; console.log(`=== ${cid}/${n} [${s.role}] ${s.aspect} ${s.size} est $${EST[s.size]} refs: ${s.refs.join(", ")}\n${s.prompt}\n`); }
  console.log(`spent so far $${spent().toFixed(3)} of $${CAP_USD}; this run would add about $${names.reduce((t, n) => t + EST[sheets[n].size], 0).toFixed(2)}`);
  process.exit(0);
}

const env = Object.fromEntries(fs.readFileSync(`${ROOT}/engine/.env`, "utf8").split("\n").filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const dataUri = f => `data:image/jpeg;base64,${fs.readFileSync(refPath(f)).toString("base64")}`;
fs.mkdirSync(`${PERSONA}/${cid}`, { recursive: true });

for (const n of names) {
  const s = sheets[n];
  const before = spent();
  if (before + EST[s.size] > CAP_USD) { console.log(`STOP before ${n}: spent $${before.toFixed(3)} + $${EST[s.size]} would pass the $${CAP_USD} cap`); break; }
  const input = { prompt: s.prompt, aspect_ratio: s.aspect, image_size: s.size, output_format: "jpg", image_input: s.refs.map(dataUri) };
  const t0 = Date.now();
  let body, status;
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run`, {
      method: "POST", headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, input }) });
    status = r.status; body = await r.json().catch(() => null);
  } catch (e) { console.log(`FAILED ${n}: ${e.message}`); continue; }
  let url; for (const o of [body?.result?.result, body?.result, body]) { const c = o?.image ?? o?.images?.[0] ?? o?.url; if (typeof c === "string" && c.startsWith("https://")) { url = c; break; } }
  if (status !== 200 || body?.success === false || !url) { console.log(`FAILED ${n}: HTTP ${status} ${JSON.stringify(body?.errors ?? body).slice(0, 400)}`); continue; }
  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
  const file = `${n}-${TAG}-raw.jpg`;
  fs.writeFileSync(`${PERSONA}/${cid}/${file}`, bytes);
  const usage = body?.result?.usage ?? body?.usage ?? body?.result?.result?.usage ?? null;
  const tin = usage?.prompt_tokens ?? usage?.input_tokens ?? usage?.promptTokenCount, tout = usage?.completion_tokens ?? usage?.output_tokens ?? usage?.candidatesTokenCount;
  const cost = tin != null && tout != null ? +(tin * RATE_IN + tout * RATE_OUT).toFixed(4) : EST[s.size];
  const entry = { file, sheet: n, label: s.label, role: s.role, tag: TAG, note: NOTE || undefined, provider: "cloudflare-workers-ai", model: MODEL, aspect: s.aspect, size: s.size,
    refs: s.refs, prompt: s.prompt, prompt_sha256: crypto.createHash("sha256").update(s.prompt).digest("hex"), output_sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    seconds: Math.round((Date.now() - t0) / 1000), usage, cost_usd: cost, cost_basis: tin != null ? "tokens from the answer" : "estimate ($0.25 per 4K picture)",
    created: new Date().toISOString(), is_ai: true, human_review: "pending" };
  const m = readManifest(cid);
  m.outputs = [...m.outputs.filter(o => o.file !== file), entry];
  m.cap_usd = CAP_USD; m.approved_by_note = "Paid batch with Dumitru's yes, cap $8 for both characters (11 Oct 2026)";
  fs.writeFileSync(manifestPath(cid), JSON.stringify(m, null, 2));
  console.log(`${cid}/${file} ${entry.seconds}s $${cost} (${entry.cost_basis}); total now $${spent().toFixed(3)}`);
}
