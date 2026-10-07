// The shot list (lib/shots.js, creative/4-create/create-shot-list.md and create-shot-realism.md): the lock, the first
// frame and the clip prompt of each shot composed in code, the checks, the concept page and the shots.json export.
// Claude is simulated (real mode, a fixed script written before the realism fields, so the fallbacks are tested too).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-shots-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const SCRIPT = {
  framework: 'setup-payoff', hook: 'Fridge: empty.', duration: 10,
  beats: [{ start: 0.2, end: 3.8, text: 'Fridge: empty.' }, { start: 4.2, end: 8, text: 'Dinner: decided.', style: 'coral' }],
  voice: [{ start: 0.5, end: 2.5, text: 'Nothing. Again.' }, { start: 5, end: 7, text: 'Oh, fries.' }],
  locked: {
    cast: [{ name: 'Sam', look: 'early twenties, curly dark hair, oversized grey hoodie' }, { name: 'blob', look: 'a green slime' },
      { name: 'Sam', look: 'a duplicate' }, { name: 'Ana', look: 'a' }, { name: 'Bo', look: 'b' }],
    scene: { place: 'a student kitchen at night', light: 'one warm lamp', palette: 'cream walls, a coral mug' },
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }],
  },
  shots: [
    { start: 4, end: 10, action: 'the fries arrive', camera: 'close-up, slow push-in', emotion: 'delighted', uses: ['FRIES', 'sam', 'Blob', 'Elvis'],
      prompt: 'A hand slides the fries onto the counter; Sam grins while BLOB peeks over the cone' },
    { start: 0, end: 4, action: 'Sam at the open fridge', camera: 'medium shot, static', emotion: 'bored', uses: ['Sam'], prompt: 'Sam stares into a nearly empty fridge.' },
  ],
  prompt: 'Vertical 9:16, one continuous take.', caption: 'Fridge: empty. #FeedMe', cta: 'Stop scrolling. Just eat.',
};
const realFetch = globalThis.fetch;
const prompts = [];
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  prompts.push(JSON.parse(opts.body).messages[0].content);
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(SCRIPT) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};

const shots = await import('../lib/shots.js');
const src = await import('../lib/hypit-source.js');
const { scriptIssues } = await import('../lib/copylint.js');
const jobs = await import('../lib/jobs.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await realFetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text(), headers: r.headers }; };

const sid = Number(run(`INSERT INTO sprints (number, core_message) VALUES (3, 'cm')`).lastInsertRowid);
run(`INSERT INTO test_rules (sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);
const cid = Number(run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'Fridge: empty.', 'claude', 'brand_ok')`, sid).lastInsertRowid);

test('the lock: at most three people, no duplicates, and the mascot on top, with its look from the reference sheet', () => {
  const lock = shots.cleanLock(SCRIPT.locked);
  assert.deepEqual(lock.cast.map(c => c.name), ['Sam', 'Ana', 'Bo', 'BLOB']);
  assert.deepEqual(lock.cast[3], { name: 'BLOB', look: 'the FeedMe mascot, on-model from its reference sheet', mascot: true }, 'Claude\'s "green slime" is dropped');
  assert.equal(lock.light, 'one warm lamp', 'a light kept in the scene by an older script moves to the lock');
  assert.equal(lock.capture, 'handheld', 'a phone in a hand unless the script says otherwise');
  assert.deepEqual(lock.scene.props, []);
  assert.equal(shots.cleanLock(null), null);
  const full = shots.cleanLock({ capture: 'propped phone on the counter', light: 'the window on the left, soft daylight', scene: { place: 'k', light: 'ignored',
    props: ['a coral mug', 'A coral mug', 'a charger cable', 'a tea towel', 'a fruit bowl', 'a fifth thing'] } });
  assert.equal(full.capture, 'propped');
  assert.equal(full.light, 'the window on the left, soft daylight', 'the lock\'s own light wins over the scene\'s');
  assert.deepEqual(full.scene.props, ['a coral mug', 'a charger cable', 'a tea towel', 'a fruit bowl'], 'at most 4, no duplicates');
  const t = v => Math.min(10, Math.max(0, Number(v) || 0));
  assert.deepEqual(shots.cleanShot(SCRIPT.shots[0], t, lock).uses, ['Sam', 'BLOB', 'fries'], 'locked names only, in the lock\'s spelling and order');
});

test('a shot that names the mascot or a locked dish gets its look, even when Claude left it out', () => {
  // Concept #19, 4 Oct 2026: BLOB acted in three shots but was in neither the cast nor any shot's "uses".
  const raw = [{ start: 0, end: 2.5, prompt: 'BLOB opens the fridge and stares at the empty shelves', uses: [] },
    { start: 2.5, end: 5, prompt: "Roomie's hand, a BLOBBY lamp", uses: [] }];
  const lock = shots.cleanLock({ cast: [{ name: 'Roomie', look: 'messy bun' }], food: [{ name: 'empty shelves', look: 'a jar of pickles' }], scene: { place: 'k' } }, raw);
  assert.deepEqual(lock.cast.map(c => c.name), ['Roomie', 'BLOB']);
  const [a, b] = raw.map(s => shots.cleanShot(s, Number, lock));
  assert.deepEqual(a.uses, ['BLOB', 'empty shelves']);
  assert.deepEqual(b.uses, ['Roomie'], 'whole words only');
  const frame = src.framePrompt({ locked: lock, shots: [a, b] }, a, { mascot: true, index: 0 });
  assert.ok(frame.includes(src.MASCOT_LOOK), 'the first frame draws BLOB from its sheet');
  assert.match(frame, /The empty shelves are a jar of pickles\./, 'the dish\'s look goes into the first frame');
  assert.doesNotMatch(shots.compose({ locked: lock }, a), /pickles/, 'and not into the clip, which starts on that frame');
  assert.equal(shots.cleanLock({ cast: [], scene: {} }, raw.slice(1)).cast.length, 0, 'no mascot when no shot names it');
  assert.deepEqual([a, { start: 0, end: 6.2 }, { start: 0, end: 5 }].map(shots.billed), [4, 7, 5], 'whole seconds, at least 4');
});

// A shot list in the current shape: capture, light and props in the lock; opening, camera move, emotion cues and end
// state in each shot.
const NEW = {
  duration: 10,
  locked: { capture: 'handheld', light: 'a warm desk lamp from camera-left', scene: { place: 'a student kitchen at night', palette: 'cream and coral', props: ['a coral mug', 'a charger cable', 'a tea towel'] },
    cast: [{ name: 'Sam', look: 'a man in his early twenties with curly dark hair and an oversized grey hoodie' }, { name: 'BLOB' }],
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }] },
  shots: [
    { start: 0, end: 4, opening: 'Sam already holds the fridge door open, seen from the counter', camera: 'medium shot, static', emotion: 'bored: heavy eyelids, mouth flat',
      prompt: 'Sam stares into the nearly empty fridge, shoulders dropping slowly', end_state: 'Sam at the open fridge, shoulders low, bored', uses: ['Sam'] },
    { start: 4, end: 7, opening: 'The cone of fries on the counter, BLOB beside it', camera: 'close-up, gentle pan', emotion: 'curious, eyes wide',
      prompt: 'BLOB leans toward the fries and sniffs once', end_state: 'BLOB next to the cone, eyes on the fries', uses: ['BLOB', 'fries'] },
    { start: 7, end: 10, opening: 'Sam turns from the fridge toward the counter', camera: 'medium shot, slow push-in', emotion: 'delighted, eyes widen, a wide grin',
      prompt: 'Sam leans in toward the fries, grinning', end_state: 'Sam close to the cone, grinning', uses: ['Sam', 'fries'] },
  ],
};
const fresh = () => {
  const locked = shots.cleanLock(NEW.locked, NEW.shots);
  return { ...NEW, locked, shots: NEW.shots.map(s => shots.cleanShot(s, Number, locked)) };
};

test('one prompt builder: the page, shots.json and Seedance get the same clip prompt, in the fixed slot order', () => {
  const sc = fresh();
  for (const s of sc.shots) assert.equal(src.shotPrompt(sc, s), shots.compose(sc, s), 'compose (pages) and shotPrompt (Seedance) are the same text');
  assert.equal(shots.compose(sc, sc.shots[0]), 'The action is already underway at the first frame. '
    + 'Sam stares into the nearly empty fridge, shoulders dropping slowly. '
    + 'Everything else stays still; people, clothes, food, place and light stay exactly as in the first frame. Do not guess, invent, redesign, beautify or alter unclear or unseen details. '
    + 'Medium shot, static, handheld phone held still, slight sway, normal autofocus. '
    + 'The only light is a warm desk lamp from camera-left. '
    + 'Sam looks bored; heavy eyelids, mouth flat. The reaction stays small and natural, never acted or posed. '
    + 'Natural blinking, micro-expressions, subtle facial motion; no frozen stare, mannequin-like stillness or beauty filter. '
    + 'Real-time speed; no slow motion, cinematic feeling, film lighting, studio polish, drift, deformation or flicker. ' + shots.RULES);
  const third = shots.compose(sc, sc.shots[2]);
  assert.match(third, /^Sam leans in toward the fries, grinning\. /, 'only the opening shot says the action is already underway');
  assert.match(third, /Medium shot, slow push-in, handheld phone, slight sway, normal autofocus\./, 'the camera field reaches the model');
  assert.match(third, /Sam looks delighted; eyes widen, a wide grin\. The reaction stays small and natural, never acted or posed\./, 'the feeling, then its cues as their own clause, asked small');
  assert.match(third, /no slow motion, cinematic feeling, film lighting, studio polish, beautified food, drift/, 'food in the shot: not beautified');
  assert.equal(shots.compose({ ...sc, locked: null }, sc.shots[0]), '');
});

test('image to video: the clip describes the motion only; the looks, the place and the props are in the first frame', () => {
  const sc = fresh();
  for (const [i, s] of sc.shots.entries()) {
    const clip = shots.compose(sc, s);
    const frame = src.framePrompt(sc, s, { mascot: true, index: i });
    for (const look of ['curly dark hair', 'paper cone of thick-cut fries', 'a student kitchen', 'charger cable', 'cream and coral', 'mitten hands']) {
      assert.ok(!clip.includes(look), `shot ${i + 1}: the clip does not repeat "${look}"`);
    }
    assert.match(clip, /stay exactly as in the first frame\. Do not guess, invent, redesign, beautify or alter unclear or unseen details\./);
    assert.match(frame, /The place is a student kitchen at night\.\nA coral mug, a charger cable and a tea towel are in view\.\nThe palette is cream and coral\.\nThe only light is a warm desk lamp from camera-left, with no fill light and a visible falloff\./);
    assert.match(frame, /The upper third of the frame stays calm and plain/, 'room for the captions at 16-36% from the top');
    assert.match(frame, /deep focus, the background sharp/);
    assert.doesNotMatch(frame, /depth-of-field blur/);
    assert.match(frame, /Not studio, not commercial\.$/);
    for (const p of [clip, frame]) assert.doesNotMatch(p, /(^|\n|[.!?] )[A-Z][\w' -]{0,24}: /, `shot ${i + 1}: no "Label: value" line a model could draw as text`);
  }
  const [one, two, three] = sc.shots.map((s, i) => src.framePrompt(sc, s, { mascot: true, index: i }));
  assert.match(one, /Sam is a man in his early twenties with curly dark hair and an oversized grey hoodie\./);
  assert.doesNotMatch(one, /fries/, 'only what the shot uses');
  assert.match(two, /The fries are a paper cone of thick-cut fries\./);
  assert.match(two, /The food is at true size next to a hand, a fork or a glass, natural, not over-styled/);
  assert.match(three, /Filmed handheld on a phone; the phone itself is not in the picture\./, 'never "a phone held in one hand", which drew the phone in');
  assert.doesNotMatch(three, /held in one hand/);
  assert.match(one, /Everyone looks ordinary, with real skin texture, pores and small flaws, not model-like, not retouched\./, 'a person in the still: ordinary-looking');
  assert.doesNotMatch(two, /real skin texture/, 'no person in the shot, no people line');
  const propped = { ...sc, locked: { ...sc.locked, capture: 'propped' } };
  assert.match(shots.compose(propped, sc.shots[0]), /Medium shot, static, phone propped on a surface, camera locked, no movement\./, 'nothing moves: say so');
  assert.match(src.framePrompt(propped, sc.shots[0], { mascot: true, index: 0 }), /Filmed on a phone propped on a nearby surface, at its height; the phone itself is not in the picture\./);
});

test('face lines only when a person is in the shot; BLOB stays a drawing in a real place', () => {
  const sc = fresh();
  const [sam, blob] = [shots.compose(sc, sc.shots[0]), shots.compose(sc, sc.shots[1])];
  assert.match(sam, /Natural blinking, micro-expressions, subtle facial motion; no frozen stare, mannequin-like stillness or beauty filter\./);
  assert.doesNotMatch(blob, /blinking|beauty filter/, 'BLOB and the fries: no face lines');
  assert.match(blob, /BLOB moves like a flat drawing; the background stays realistic and true to life, not illustrated or painted\./);
  assert.match(blob, /BLOB looks curious; eyes wide\. The reaction stays small and natural/, 'with no person, the emotion is BLOB\'s');
  assert.doesNotMatch(sam, /BLOB|illustrated/);
});

test('the frame shows the opening instant, continues from the shot before, and falls back for old scripts', () => {
  const sc = fresh();
  const two = src.framePrompt(sc, sc.shots[1], { mascot: true, index: 1 });
  assert.match(two, /The frame shows only the first instant of the shot\. The cone of fries on the counter, BLOB beside it\./);
  assert.doesNotMatch(two, /sniffs/, 'the motion is the clip\'s, not the frame\'s');
  assert.doesNotMatch(two, /shot before,|Sam/, 'shot 2 shows no person: the end of shot 1, with Sam, stays out of it');
  assert.match(src.framePrompt(sc, sc.shots[2], { mascot: true, index: 2 }), /At the end of the shot before, BLOB next to the cone, eyes on the fries\./, 'the end state feeds the next first frame');
  assert.doesNotMatch(src.framePrompt(sc, sc.shots[0], { mascot: true, index: 0 }), /shot before/);
  const old = { ...sc, shots: sc.shots.map(({ opening, end_state, ...s }) => s) };
  const fallback = src.framePrompt(old, old.shots[1], { mascot: true, index: 1 });
  assert.match(fallback, /The frame shows only the first instant of this action, as it starts\. BLOB leans toward the fries and sniffs once\./);
  assert.doesNotMatch(fallback, /shot before,/);
});

test('attached images are numbered by their real order, with and without BLOB', () => {
  const sc = fresh();
  const refs = sc.shots.map((s, i) => src.references(sc, s, { mascot: true, index: i }).map(r => r.image));
  assert.deepEqual(refs, [[], ['blob-sheet'], ['frame-1.image', 'frame-2.image']],
    'shot 2 shows no person, so it never takes frame 1, where Sam is; shot 3 shares the fries with shot 2, so it is chained on shot 2\'s frame as well as on the first');
  const [one, two, three] = sc.shots.map((s, i) => src.framePrompt(sc, s, { mascot: true, index: i }));
  assert.doesNotMatch(one, /Attached image/);
  assert.match(two, /Attached image 1 is BLOB's reference sheet, one single character shown in 12 poses\. Use only the drawing and draw exactly one BLOB; do not copy the sheet's props, symbols or grey background\./);
  assert.doesNotMatch(two, /Attached image 2|the same people/, 'no person in shot 2: no frame with a person, and never "the same people"');
  // The bug of 4 Oct 2026: a later shot without BLOB has one attachment, but the prompt spoke of "the second attached image".
  assert.match(three, /Attached image 1 is the first frame of shot 1 of this video\. Keep its place, light and palette\./);
  assert.match(three, /Attached image 2 is the first frame of shot 2, the shot just before this one\. Keep the same food and props\./, 'shot 2 has no person to keep');
  assert.doesNotMatch(three, /second attached image|Attached image 3|reference sheet/);
  const off = { ...sc, shots: [sc.shots[0], { ...sc.shots[1], uses: ['fries'] }, { ...sc.shots[2], uses: ['Sam'] }] };
  assert.deepEqual(off.shots.map((s, i) => src.references(off, s, { mascot: false, index: i }).map(r => `${r.image} ${r.role}`)),
    [[], [], ['frame-1.image world']], 'mascot off: the fries alone take no frame with Sam; Sam again takes the first frame with its people');
  assert.match(src.framePrompt(off, off.shots[2], { mascot: false, index: 2 }), /Attached image 1 is the first frame of shot 1 of this video\. Keep its place, light and palette, and the same people and clothes\./);
  const { svml } = src.generatedSource(sc, { mascot: true, assets: '../a' });
  assert.match(svml, /<nano:ProImage id="frame-3"[^>]*>\n    <nano:Reference image=\{frame-1\.image\}\/>\n    <nano:Reference image=\{frame-2\.image\}\/>\n  <\/nano:ProImage>/);
  assert.match(svml, /<nano:ProImage id="frame-2"[^>]*>\n    <nano:Reference image=\{blob-sheet\}\/>\n  <\/nano:ProImage>/);
  // Seedance's person flag: on for the shots with Sam, off for BLOB and the fries.
  assert.deepEqual([...svml.matchAll(/first-frame-person-reference="(\w+)"/g)].map(m => m[1]), ['true', 'false', 'true']);
  assert.match(svml, /<nano:ProImage id="frame-1" [^>]*\/>/, 'shot 1 without BLOB: no attachment');
});

test('realism checks warn before money is spent; a clean shot list passes', () => {
  const sc = fresh();
  assert.deepEqual(shots.realism(sc), []);
  const bad = (fields, lock = {}) => {
    const locked = { ...sc.locked, ...lock };
    return shots.realism({ ...sc, locked, shots: [{ ...sc.shots[0], ...fields }] });
  };
  assert.deepEqual(bad({ camera: 'wide, dramatic angle' }), ['shot 1: the camera "wide, dramatic angle" names no move (handheld, static, push-in, pull-back, pan, follow, tilt)']);
  assert.deepEqual(bad({ camera: 'close-up, slow push-in then a pan' }), ['shot 1: the camera makes push-in and pan; keep one move']);
  assert.deepEqual(bad({ camera: 'medium, slow pan' }, { capture: 'propped' }), ['shot 1: the phone is propped, so it cannot pan; make the camera static or the capture handheld']);
  assert.deepEqual(bad({ prompt: 'Sam opens the fridge, grabs a fry and grins while BLOB waves' }), ['shot 1: 4 actions in 4s (at most 2 under 6 s)']);
  assert.deepEqual(bad({ prompt: 'Sam opens the fridge, grabs a fry and grins', end: 7 }), [], 'longer shots may hold more');
  assert.deepEqual(bad({ prompt: 'Sam opens the fridge and then stares', end: 8 }), ['shot 1: "and then" chains actions; one action per shot']);
  assert.deepEqual(bad({ prompt: 'Sam says "then I eat" and stares' }), [], 'quoted speech is not checked');
  const long = bad({ prompt: `Sam stares into the fridge ${'very slowly '.repeat(40)}` });
  assert.equal(long.length, 1);
  assert.match(long[0], new RegExp(`^shot 1: the clip prompt has \\d+ words \\(keep it under ${shots.PROMPT_WORDS}\\); shorten the direction$`));
  assert.deepEqual(bad({ prompt: 'Sam stares into a stunning fridge, cinematic' }), ['shot 1: "stunning" says nothing visible; name what is seen', 'shot 1: "cinematic" pulls the picture toward an advert']);
  assert.deepEqual(bad({ prompt: 'The same man stares as before' }), ['shot 1: "The same man": repeat the locked name word for word']);
  assert.deepEqual(bad({ prompt: 'Sam stares into the fridge, no magnets on the door, no text overlay' }), ['shot 1: "no magnets on the" names something visible; describe what is there instead']);
  assert.deepEqual(bad({ prompt: 'Close-up: Sam stares into the fridge' }), ['shot 1: "Close-up:" reads as a label, which a model can draw as text; write a sentence']);
  assert.deepEqual(bad({ prompt: "Sam's hand lifts a fry from the cone", camera: 'close-up, static', uses: ['Sam', 'fries'] }),
    ['shot 1: hands handling food in a close-up render badly; frame it wider or keep the hand still']);
  assert.deepEqual(bad({ prompt: 'Sam lifts a slice with a long cheese pull' }), ['shot 1: a cheese pull renders badly; leave it out of the shot']);
  assert.deepEqual(bad({ opening: 'Sam holds a halved avocado' }), ['shot 1: the inside of cut fruit renders badly; leave it out of the shot']);
  assert.deepEqual(bad({ opening: 'Sam stands over a tray of twelve macarons' }), ['shot 1: many identical small items renders badly; leave it out of the shot']);
  assert.deepEqual(bad({ opening: 'Sam holds a branded cup' }), ['shot 1: branded packaging renders badly; leave it out of the shot']);
  assert.deepEqual(bad({}, { food: [{ name: 'pizza', look: 'a stunning pizza with a cheese pull' }] }),
    ['lock: "stunning" says nothing visible; name what is seen', 'lock: a cheese pull renders badly; change the food or how it looks']);
  assert.deepEqual(shots.realism({ duration: 10, shots: [{ start: 0, end: 10, action: 'old' }] }), [], 'written before the lock');
  assert.equal(shots.actionCount('A hand slides the fries onto the counter; Sam turns, grins and grabs one while BLOB peeks over the cone'), 5);
  assert.equal(shots.actionCount('Jordan walks at a steady, unhurried pace'), 1, 'a comma between adjectives is not an action');
  assert.deepEqual(shots.moves('Medium shot, slow lateral tracking alongside'), ['follow']);
});

test('shot checks: from 0 to the end, no gaps or overlaps, 1.5 to 10 s, a prompt each; old scripts are not checked', () => {
  const lock = shots.cleanLock(SCRIPT.locked);
  const s = (start, end, prompt = 'p') => ({ start, end, prompt, uses: [] });
  const check = list => shots.issues({ duration: 15, locked: lock, shots: list });
  assert.deepEqual(check([s(0, 5), s(5, 15)]), []);
  assert.deepEqual(check([s(0.5, 5), s(5, 14)]), ['shot 1 starts at 0.5s (from 0)', 'the shots end at 14s, before the video (15s)']);
  assert.deepEqual(check([s(0, 1), s(1, 12), s(12.5, 15, '')]), ['shot 1: 1s (min 1.5s)', 'shot 2: 11s (max 10s, one clip)', 'gap between shot 2 and shot 3', 'shot 3: no prompt']);
  assert.deepEqual(check([s(0, 6), s(5, 15)]), ['shot 2 overlaps shot 1']);
  assert.deepEqual(shots.issues({ duration: 10, locked: { ...lock, scene: { place: '' } }, shots: [] }), ['lock: no scene', 'no shots']);
  assert.deepEqual(shots.issues({ duration: 10, shots: [{ start: 0, end: 10, action: 'old' }] }), [], 'written before the lock');
});

test('a written script carries the lock and one prompt per shot, on the page and in shots.json', async () => {
  await jobs.script(cid, 10);
  const p = prompts.at(-1);
  assert.match(p, /A video model forgets between shots/, 'the slip-box note is in the script prompt');
  assert.match(p, /locked \(what looks the same in every shot/);
  assert.match(p, /each 1\.5-10 s/);
  const sc = JSON.parse(one('SELECT script FROM concepts WHERE id = ?', cid).script);
  assert.deepEqual(sc.shots.map(s => [s.start, s.end]), [[0, 4], [4, 10]], 'in time order');
  assert.deepEqual(scriptIssues(sc), []);

  const page = (await get(`/concepts/${cid}`)).text;
  assert.match(page, /<h3>The same in every shot<\/h3>/);
  assert.match(page, /<b>BLOB<\/b>: the FeedMe mascot, on-model from its reference sheet/);
  assert.match(page, /<dt>Light<\/dt><dd>one warm lamp<\/dd>/, 'the light of an older script, kept in its scene');
  assert.match(page, /<dt>Filmed on<\/dt><dd>a phone in a hand<\/dd>/, 'the default when the script does not say');
  assert.match(page, /<td class="time">0–4 s<\/td>/);
  assert.match(page, /The frame shows only the first instant of this action, as it starts\. Sam stares into a nearly empty fridge\.<br>Sam is early twenties/, 'the first frame prompt');
  assert.match(page, /The action is already underway at the first frame\. Sam stares into a nearly empty fridge\. Everything else stays still/, 'the clip prompt');
  assert.match(page, /1 realism check before generating/);
  assert.match(page, /shot 2: hands handling food in a close-up render badly/);
  assert.match(page, /<td>&quot;Oh, fries\.&quot;<\/td>/);
  assert.match(page, /Download the shot list/);
  assert.match(page, /Video to generate: 10 s for 2 shots/);
  assert.match(page, /Timing and copy checks pass/);

  const r = await get(`/concepts/${cid}/shots.json`);
  assert.match(r.headers.get('content-disposition'), /fm-s03-c\d+-shots\.json/);
  const list = JSON.parse(r.text);
  assert.equal(list.duration, 10);
  assert.deepEqual(list.shots.map(s => [s.n, s.seconds, s.billed_seconds, s.voice]), [[1, 4, 4, ['Nothing. Again.']], [2, 6, 6, ['Oh, fries.']]]);
  assert.equal(list.billed_seconds, 10);
  assert.ok(list.shots.every(s => s.prompt.endsWith(shots.RULES)));
  assert.match(list.shots[1].frame_prompt, /^A vertical frame from real phone footage/);
  assert.match(list.shots[1].frame_prompt, /Attached image 1 is BLOB's reference sheet/);
  assert.deepEqual(list.issues, []);
  assert.deepEqual(list.realism, ['shot 2: hands handling food in a close-up render badly; frame it wider or keep the hand still']);
  assert.equal(list.provenance.concept_id, cid);

  const item = JSON.parse((await get(`/concepts/${cid}/campaign.json`)).text);
  assert.deepEqual(Object.keys(item), ['id', 'title', 'source_url', 'idea', 'duration', 'seed', 'prompt', 'hook', 'beats', 'voice', 'caption', 'cta', 'provenance'],
    'the make_videos.py item keeps its shape');
});

test('a script from before the shot list still shows, with a hint, and has no shots.json', async () => {
  run('UPDATE concepts SET script = ? WHERE id = ?', JSON.stringify({ framework: 'setup-payoff', duration: 10, hook: 'h', beats: [{ start: 0.2, end: 3, text: 'h' }],
    voice: [], shots: [{ start: 0, end: 10, action: 'one take' }], prompt: 'p', caption: 'c', cta: 'Swipe.' }), cid);
  const page = (await get(`/concepts/${cid}`)).text;
  assert.match(page, /<li>0–10 s · one take<\/li>/);
  assert.match(page, /write the script again for the lock and one prompt per shot/);
  assert.doesNotMatch(page, /Download the shot list/);
  assert.equal((await get(`/concepts/${cid}/shots.json`)).status, 404);
});

// Production #25 (6 Oct 2026): shot 4, "a plain pale backdrop", had no person, but took frame 1 as "world" with "the same
// people and clothes". The image model drew Lena in, and Seedance refused the first frame (PrivacyInformation): a face
// sent without the person flag.
test('a shot without a person never takes a frame with a person, and a frame with a person never goes without the flag', () => {
  const lena = { name: 'Lena', look: 'a woman in her mid-twenties with a dark bob and a beige blazer' };
  const shot = (start, end, uses, opening) => ({ start, end, uses, opening, prompt: opening, camera: 'medium shot, static', emotion: uses.length ? 'calm' : '' });
  const sc = { duration: 10, locked: { capture: 'handheld', light: 'overcast daylight', cast: [lena], food: [], scene: { place: 'a city sidewalk', palette: 'grey', props: [] } },
    shots: [shot(0, 2.2, ['Lena'], 'Lena steps onto the sidewalk'), shot(2.2, 4.4, ['Lena'], 'Lena mid-stride'), shot(4.4, 7.2, ['Lena'], 'Lena further along'),
      shot(7.2, 10, [], 'A plain pale backdrop, soft even light')] };
  assert.deepEqual(src.references(sc, sc.shots[3], { mascot: false, index: 3 }), [], 'shot 4 takes no frame of Lena');
  const withEnd = { ...sc, shots: sc.shots.map((s, i) => (i === 2 ? { ...s, end_state: 'Lena standing still, facing camera' } : s)) };
  const four = src.framePrompt(withEnd, withEnd.shots[3], { mascot: false, index: 3 });
  assert.doesNotMatch(four, /Attached image|same people|real skin texture|Lena/, 'not even the end of the shot before, which names Lena');
  assert.match(src.framePrompt(withEnd, withEnd.shots[2], { mascot: false, index: 2 }), /Lena/);
  assert.equal(src.personFlag(sc, sc.shots[3], { mascot: false, index: 3 }), false);
  const { svml } = src.generatedSource(sc, { mascot: false, assets: '../a' });
  assert.deepEqual([...svml.matchAll(/first-frame-person-reference="(\w+)"/g)].map(m => m[1]), ['true', 'true', 'true', 'false']);
  assert.match(svml, /<nano:ProImage id="frame-4" [^>]*\/>/, 'frame 4 has no reference at all');

  // Every mix of shots with and without a person, and with or without a shared dish: no shot without a person is drawn
  // from a frame with one, and the flag is on whenever any frame it comes from shows a person.
  const fries = { name: 'fries', look: 'a paper cone of fries' };
  for (let mask = 0; mask < 81; mask++) {
    const kinds = [0, 1, 2, 3].map(k => Math.floor(mask / 3 ** k) % 3);   // 0: Lena, 1: the fries, 2: Lena and the fries
    const mix = { ...sc, locked: { ...sc.locked, food: [fries] }, shots: kinds.map((k, i) => shot(i * 2.5, (i + 1) * 2.5, [['Lena'], ['fries'], ['Lena', 'fries']][k], 'x')) };
    for (const [i, s] of mix.shots.entries()) {
      const refs = src.references(mix, s, { mascot: false, index: i });
      const person = src.hasPerson(mix.locked, s);
      if (!person) assert.ok(refs.every(r => !r.person), `mix ${kinds.join('')}, shot ${i + 1}: no frame with a person`);
      if (!person) assert.doesNotMatch(src.framePrompt(mix, s, { mascot: false, index: i }), /same people/);
      assert.equal(src.personFlag(mix, s, { mascot: false, index: i }), person || refs.some(r => r.person));
    }
  }

  // Someone named in a shot without a locked person: a warning before any money is spent.
  const named = { ...sc, shots: [...sc.shots.slice(0, 3), { ...sc.shots[3], opening: 'A man waits at the crossing', prompt: 'A man waits at the crossing' }] };
  assert.ok(shots.realism(named).includes('shot 4: names "man" but no locked person; a face in its first frame would go to Seedance without the person flag and be refused. Add them to the cast and the shot, or leave them out'));
  assert.ok(!shots.realism(sc).some(w => /no locked person/.test(w)), 'an empty backdrop is fine');
});

test('the emotion reads as a sentence, its cues as their own clause, asked small and natural', () => {
  assert.equal(shots.feeling(['Sam'], 'delighted, eyes widen, a wide grin'), 'Sam looks delighted; eyes widen, a wide grin. The reaction stays small and natural, never acted or posed.');
  assert.equal(shots.feeling(['Sam'], 'bored: heavy eyelids'), 'Sam looks bored; heavy eyelids. The reaction stays small and natural, never acted or posed.');
  assert.equal(shots.feeling(['Sam', 'Mila'], 'relieved.'), 'Sam and Mila look relieved. The reaction stays small and natural, never acted or posed.');
  assert.equal(shots.feeling(['Sam'], 'a small smile'), 'Sam shows a small smile. The reaction stays small and natural, never acted or posed.', 'never "looks a small smile"');
  assert.equal(shots.feeling(['Sam'], ''), '');
});
