// Our characters (lib/characters.js, routes/characters.js) and the character as an actor in a plan (lib/shots.js cleanLock,
// lib/hypit-source.js references, the script prompt in lib/prompts/production.js). The sheets are the test's own
// (test/fixtures/characters): Fred May (PS2, face and full approved, the sheet not), Frank Mey (realistic, face and waist
// approved, full not, and a picture outside its folder), Nobody Yet (a draft with nothing approved). Nothing is paid:
// Claude runs in demo mode or with a stubbed fetch, and no Hypit build starts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './as-feedme.js';   // the prompts run as brand 1

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'characters');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-characters-'));
const EMPTY = path.join(dir, 'no-characters');
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: FIXTURES });

const characters = await import('../lib/characters.js');
const shots = await import('../lib/shots.js');
const src = await import('../lib/hypit-source.js');
const claude = await import('../lib/claude.js');
const production = await import('../lib/production.js');
const { modes } = await import('../lib/config.js');
const { run } = await import('../lib/db.js');
const { createApp } = await import('../server.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await fetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text(), type: r.headers.get('content-type') }; };
const withDir = (d, fn) => { const was = process.env.ENGINE_CHARACTERS_DIR; process.env.ENGINE_CHARACTERS_DIR = d; try { return fn(); } finally { process.env.ENGINE_CHARACTERS_DIR = was; } };

// A two-shot plan: Fred May at the fridge, then the fries with Sam and Fred May.
const plan = (cast = [{ name: 'Fred May' }, { name: 'Sam', look: 'early twenties, curly dark hair, grey hoodie' }], extra = {}) => {
  const raw = {
    locked: { capture: 'handheld', light: 'one warm lamp', cast, scene: { place: 'a student kitchen at night', palette: 'cream walls', props: ['a mug'] },
      food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }] },
    shots: [
      { start: 0, end: 4, prompt: 'Fred May stares into a nearly empty fridge', opening: 'Fred May at the open fridge', camera: 'medium shot, static', emotion: 'bored', uses: ['Fred May'] },
      { start: 4, end: 8, prompt: 'Sam slides the fries over; Fred May grins', opening: 'Sam and Fred May at the counter', camera: 'medium shot, slow push-in', emotion: 'delighted', uses: ['Sam', 'Fred May', 'fries'] },
      { start: 8, end: 10, prompt: 'Sam eats a fry', opening: 'Sam alone at the counter', camera: 'close-up, static', emotion: 'happy', uses: ['Sam', 'fries'] },
    ],
    ...extra,
  };
  const locked = shots.cleanLock(raw.locked, raw.shots, { characters: characters.ready() });
  const t = v => v;
  return { duration: 10, beats: [], cta: '', locked, shots: raw.shots.map(s => shots.cleanShot(s, t, locked)) };
};

test('the sheets: only approved pictures on disk reach a model, face first; a picture outside its folder never does', () => {
  const list = characters.list();
  assert.deepEqual(list.map(c => c.id), ['frank-mey', 'fred-may', 'nobody'], 'by name');
  const fred = characters.get('fred-may');
  assert.equal(fred.look, 'ps2');
  assert.match(fred.style, /PlayStation 2/);
  assert.deepEqual(characters.modelRefs(fred).map(r => r.role), ['face', 'full'], 'the sheet is not approved');
  const frank = characters.get('frank-mey');
  assert.equal(frank.style, '', 'a style only for the PS2 look');
  assert.deepEqual(characters.modelRefs(frank).map(r => r.file), ['face.jpg', 'waist.jpg']);
  assert.ok(frank.problems.some(p => /escape\.jpg/.test(p)), 'the path outside the folder is reported');
  assert.ok(!frank.refs.some(r => /escape/.test(r.file)));
  assert.equal(characters.usable(characters.get('nobody')), false);
  assert.deepEqual(characters.ready().map(c => c.id), ['frank-mey', 'fred-may']);
  assert.equal(characters.get('../fred-may'), null);
  assert.equal(characters.refFile('frank-mey', '../escape.jpg'), null);
  assert.deepEqual(characters.mentioned('make it with fred may, at night').map(c => c.id), ['fred-may']);
  assert.deepEqual(characters.mentioned('Fredmay and Frank Meyer'), [], 'a whole name, as a word');
  assert.deepEqual(withDir(EMPTY, () => characters.list()), []);
  // The sheets write "A real, ordinary man…": it reads as a sentence about him.
  assert.match(characters.describe({ ...frank, who: 'A real, ordinary man: a narrow face.', outfit: 'A pale-blue jacket.', must_keep: [], never: [] }),
    /^Frank Mey is a real, ordinary man, a narrow face\. Frank Mey wears a pale-blue jacket\.$/);
});

test('the lock: a named character is a locked person, first, with its id and the look from its sheet; BLOB stays on top', () => {
  const sc = plan([{ name: 'Sam', look: 'a' }, { name: 'fred may', look: 'Claude would make up a look' }, { name: 'BLOB' }, { name: 'Ana', look: 'b' }, { name: 'Bo', look: 'c' }]);
  assert.deepEqual(sc.locked.cast.map(x => x.name), ['Fred May', 'Sam', 'Ana', 'BLOB'], 'three people with the character, then the mascot');
  assert.deepEqual(sc.locked.cast[0], { name: 'Fred May', look: characters.get('fred-may').who, character: 'fred-may', style: characters.get('fred-may').style });
  // Named in a shot only, it is added as BLOB is.
  const onlyShot = plan([{ name: 'Sam', look: 'a' }]);
  assert.equal(onlyShot.locked.cast[0].character, 'fred-may');
  assert.deepEqual(onlyShot.shots[0].uses, ['Fred May']);
  // A character without approved pictures is not cast as itself.
  const raw = { cast: [{ name: 'Nobody Yet', look: 'x' }], scene: { place: 'p' } };
  assert.equal(shots.cleanLock(raw, [], { characters: characters.ready() }).cast[0].character, undefined);
  // Without characters, the lock is exactly what it was.
  const before = { capture: 'propped', light: 'l', cast: [{ name: 'Sam', look: 'a' }, { name: 'BLOB' }, { name: 'Fred May', look: 'z' }], scene: { place: 'p' }, food: [] };
  assert.deepEqual(shots.cleanLock(before, []), shots.cleanLock(before, [], { characters: [] }));
  assert.equal(shots.cleanLock(before, []).cast.find(x => x.name === 'Fred May').character, undefined);
});

test('each first frame that shows the character takes its approved pictures, within the 3 Nano Banana Pro takes', () => {
  const sc = plan();
  const refs = sc.shots.map((s, i) => src.references(sc, s, { mascot: false, index: i }).map(r => r.image));
  assert.deepEqual(refs[0], ['character-fred-may-face', 'character-fred-may-full']);
  assert.deepEqual(refs[1], ['character-fred-may-face', 'character-fred-may-full', 'frame-1.image']);
  assert.deepEqual(refs[2], ['frame-1.image', 'frame-2.image'], 'a shot without the character is as before');
  assert.ok(sc.shots.every((s, i) => src.references(sc, s, { mascot: false, index: i }).length <= src.MAX_REFERENCES));
  const blob = plan([{ name: 'Fred May' }, { name: 'BLOB' }]);
  blob.shots[0].uses.push('BLOB');
  assert.deepEqual(src.references(blob, blob.shots[0], { mascot: true, index: 0 }).map(r => r.image), ['blob-sheet', 'character-fred-may-face', 'character-fred-may-full']);
  assert.deepEqual(src.references(blob, blob.shots[1], { mascot: true, index: 1 }).map(r => r.image), ['character-fred-may-face', 'character-fred-may-full', 'frame-1.image']);
  // Two characters in one shot: a face each first.
  const two = plan([{ name: 'Fred May' }, { name: 'Frank Mey' }]);
  two.shots[0].uses.push('Frank Mey');
  assert.deepEqual(src.references(two, two.shots[0], { mascot: false, index: 0 }).map(r => r.image), ['character-fred-may-face', 'character-frank-mey-face', 'character-fred-may-full']);
  // The person flag: on for every shot that shows the character.
  assert.equal(src.personFlag(sc, sc.shots[0], { mascot: false, index: 0 }), true);
});

test('the first frame names the character from its sheet; the PS2 look is not told to look ordinary', () => {
  const sc = plan();
  const one = src.framePrompt(sc, sc.shots[0], { mascot: false, index: 0 });
  assert.match(one, /Attached image 1 is an approved close-up of the face of our character Fred May\. Keep this exact face, hair and build; do not copy its background, framing or light\./);
  assert.match(one, /Attached image 2 is an approved full-length picture of our character Fred May\. Keep this exact face, hair and build and these clothes;/);
  assert.match(one, /Fred May is a young man of about 25 with a bright pink buzzcut and a long prominent nose\. Fred May wears a pale-blue boxy jacket/);
  assert.match(one, /Fred May keeps the look of the approved pictures: a painted early-2000s PlayStation 2 game character/);
  assert.match(one, /Keep on Fred May: the pink buzzcut; the pale-blue jacket\. Avoid on Fred May: sunglasses; jewellery\./);
  assert.doesNotMatch(one, /Everyone looks ordinary/, 'only Fred May in the shot');
  const two = src.framePrompt(sc, sc.shots[1], { mascot: false, index: 1 });
  assert.match(two, /Attached image 3 is the first frame of shot 1/);
  assert.match(two, /Everyone else looks ordinary, with real skin texture/);
  assert.match(two, /Sam is early twenties, curly dark hair, grey hoodie\./);
  const real = plan([{ name: 'Frank Mey' }]);
  real.shots[0].uses = ['Frank Mey'];
  assert.match(src.framePrompt(real, real.shots[0], { mascot: false, index: 0 }), /Everyone looks ordinary/, 'the realistic look is an ordinary person');
  // The clip: the PS2 look keeps its style while moving.
  assert.match(src.shotPrompt(sc, sc.shots[0]), /Fred May keeps the look of the first frame while moving, a painted early-2000s PlayStation 2 game character/);
  assert.doesNotMatch(src.shotPrompt(real, real.shots[0]), /keeps the look/);
});

test('the Source declares only the approved pictures it uses; they are copied to the Hypit assets', () => {
  const sc = plan();
  const { svml } = src.generatedSource(sc, { mascot: false, assets: '../../assets' });
  assert.match(svml, /<asset:Image id="character-fred-may-face" src="\.\.\/\.\.\/assets\/characters\/fred-may\/face\.jpg"\/>/);
  assert.match(svml, /<asset:Image id="character-fred-may-full" src="\.\.\/\.\.\/assets\/characters\/fred-may\/full\.jpg"\/>/);
  assert.doesNotMatch(svml, /sheet\.jpg/, 'the sheet is not approved');
  assert.match(svml, /<nano:ProImage id="frame-1"[^>]*>\n    <nano:Reference image=\{character-fred-may-face\}\/>\n    <nano:Reference image=\{character-fred-may-full\}\/>/);
  assert.match(svml, /id="shot-1"[\s\S]*?first-frame-person-reference="true"/);
  assert.match(svml, /mascot off, with our character Fred May\./);
  const assets = path.join(dir, 'assets');
  src.installCharacters(sc, assets);
  assert.deepEqual(fs.readdirSync(path.join(assets, 'characters', 'fred-may')).sort(), ['face.jpg', 'full.jpg']);
  // A request with the character pictures is its own request: a frame made before them is not taken for it.
  const keys = src.requests(svml).filter(r => r.kind === 'image').map(r => r.key);
  const without = src.requests(src.generatedSource({ ...sc, locked: { ...sc.locked, cast: sc.locked.cast.map(({ character, style, ...x }) => x) } }, { mascot: false, assets: '../../assets' }).svml);
  assert.notEqual(keys[0], without.find(r => r.n === 1).key);
});

test('a plan without a character is written byte for byte as before, with or without character sheets on disk', () => {
  const sc = plan([{ name: 'Sam', look: 'early twenties, curly dark hair, grey hoodie' }]);
  sc.shots = sc.shots.slice(2).map(s => ({ ...s, start: 0, end: 10 }));
  sc.locked = shots.cleanLock({ capture: 'handheld', light: 'one warm lamp', cast: [{ name: 'Sam', look: 'early twenties' }], scene: { place: 'a kitchen' } }, sc.shots, { characters: characters.ready() });
  const withSheets = src.generatedSource(sc, { mascot: false, assets: 'a' }).svml;
  const noSheets = withDir(EMPTY, () => src.generatedSource(sc, { mascot: false, assets: 'a' }).svml);
  assert.equal(withSheets, noSheets);
  assert.doesNotMatch(withSheets, /character/);
});

test('the script prompt: a character named by the plan is told as a locked name with no look; without one the prompt is as before', async () => {
  // Demo mode: the named character is cast, and its id stays in the lock.
  modes.claude = 'demo';
  try {
    const sc = await claude.writeScript({ concept: { hook: 'the fridge decides', angle: 'with Fred May at night' }, brand: '', duration: 10, mascot: false });
    assert.equal(sc.locked.cast[0].character, 'fred-may');
    assert.deepEqual(sc.shots[0].uses, ['Fred May', 'Sam']);
    const plain = await claude.writeScript({ concept: { hook: 'the fridge decides' }, brand: '', duration: 10, mascot: false });
    assert.ok(!plain.locked.cast.some(x => x.character));
    const kept = await claude.writeScript({ concept: { hook: 'a new style' }, brand: '', duration: 10, mascot: false, keep: ['frank-mey'] });
    assert.equal(kept.locked.cast[0].character, 'frank-mey', 'a style variant keeps its parent\'s character');
  } finally { modes.claude = 'real'; }
  // Real mode with Claude simulated: the exact prompt.
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (!String(url).includes('anthropic')) return realFetch(url, opts);
    sent.push(JSON.parse(opts.body).messages[0].content);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ locked: { cast: [{ name: 'Fred May' }], scene: { place: 'p' } }, shots: [{ start: 0, end: 10, prompt: 'Fred May waits', uses: ['Fred May'] }] }) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
  };
  process.env.ANTHROPIC_API_KEY = 'sk-test';
  try {
    const sc = await claude.writeScript({ concept: { hook: 'h' }, brand: 'B', duration: 10, source: 'The team asked: make it with Fred May.' });
    assert.match(sent[0], /Our characters, the team's own AI characters, approved for this: Fred May \(a PS2-era game character: a young man of about 25 with a bright pink buzzcut and a long prominent nose\)\. Put Fred May in the cast under that exact name, with no look/);
    assert.doesNotMatch(sent[0], /Frank Mey/, 'only the character the plan names');
    assert.equal(sc.locked.cast[0].character, 'fred-may');
    await claude.writeScript({ concept: { hook: 'h' }, brand: 'B', duration: 10, source: 'The team asked: a quiet night.' });
    assert.doesNotMatch(sent[1], /Our characters/);
  } finally { globalThis.fetch = realFetch; process.env.ANTHROPIC_API_KEY = ''; }
});

test('a paid generation stops when a character has no approved picture, or is cast under its name without being it', () => {
  const sc = plan();
  assert.deepEqual(production.characterIssues(sc), []);
  const draft = { locked: { cast: [{ name: 'Nobody Yet', look: 'x' }] } };
  assert.match(production.characterIssues(draft)[0], /Nobody Yet has no approved picture yet/);
  const stranger = { locked: { cast: [{ name: 'Fred May', look: 'made up' }] } };
  assert.match(production.characterIssues(stranger)[0], /Fred May is cast without the character's pictures/);
  const gone = { locked: { cast: [{ name: 'Old One', look: 'x', character: 'old-one' }] } };
  assert.match(production.characterIssues(gone)[0], /Old One's character sheet is missing/);
  assert.deepEqual(production.characterIssues({ locked: { cast: [{ name: 'Sam', look: 'a' }, { name: 'BLOB', mascot: true }] } }), []);
});

test('/characters: the cards, one sheet with its pictures and the pieces made with it; "No characters yet" without sheets', async () => {
  const sc = plan();
  const id = Number(run(`INSERT INTO productions (brand_id, kind, title, script, script_status, status) VALUES (1, 'generate', 'Fridge with Fred', ?, 'done', 'draft')`, JSON.stringify(sc)).lastInsertRowid);
  const list = await get('/characters');
  assert.equal(list.status, 200);
  assert.match(list.text, /Fred May/);
  assert.match(list.text, /Frank Mey/);
  assert.match(list.text, /1 piece made with him</);
  assert.match(list.text, /To check/);
  const one = await get('/characters/fred-may');
  assert.match(one.text, /2 of 3 pictures approved · 2 in every frame/);
  assert.match(one.text, /In every frame/);
  assert.match(one.text, /Not approved/);
  assert.match(one.text, new RegExp(`href="/productions/${id}">`));
  assert.match(one.text, new RegExp(`<h3>#${id} Fridge with Fred</h3>`));
  assert.match(one.text, /write "with Fred May" in the plan chat or a remix/);
  const frank = await get('/characters/frank-mey');
  assert.match(frank.text, /Check the sheet/);
  assert.equal((await get('/characters/fred-may/pictures/face.jpg')).type, 'image/jpeg');
  assert.equal((await get('/characters/frank-mey/pictures/..%2Fescape.jpg')).status, 404);
  assert.equal((await get('/characters/fred-may/pictures/character.json')).status, 404);
  assert.equal((await get('/characters/someone')).status, 404);
  process.env.ENGINE_CHARACTERS_DIR = EMPTY;
  try { assert.match((await get('/characters')).text, /No characters yet\./); } finally { process.env.ENGINE_CHARACTERS_DIR = FIXTURES; }
});

// The sheets of 11 Oct 2026 (#116): 13-14 references each, with the new roles. Written here into a folder of the test's own.
const FULL_SHEET = path.join(dir, 'full-sheets');
const ROLES_11_OCT = [['emotions-1.jpg', 'emotions'], ['hands.jpg', 'hands'], ['turnaround.jpg', 'turnaround'], ['waist.jpg', 'waist'], ['height.jpg', 'height'],
  ['face.jpg', 'face'], ['nails.jpg', 'nails'], ['details-face.jpg', 'details'], ['details-clothes.jpg', 'details'], ['head.jpg', 'head'], ['sheet.jpg', 'sheet'],
  ['emotions-2.jpg', 'emotions'], ['emotions-3.jpg', 'emotions'], ['emotions-body-1.jpg', 'emotions-body'], ['full.jpg', 'full'], ['lineup.jpg', 'lineup']];
function writeFullSheet() {
  const folder = path.join(FULL_SHEET, 'frank-mey');
  fs.mkdirSync(folder, { recursive: true });
  for (const [file] of ROLES_11_OCT) fs.copyFileSync(path.join(FIXTURES, 'frank-mey', 'face.jpg'), path.join(folder, file));
  fs.writeFileSync(path.join(folder, 'character.json'), JSON.stringify({ schema: 'vetto.character/1', id: 'frank-mey', name: 'Frank Mey', look: 'realistic', status: 'approved',
    who: 'a real man', outfit: 'a pale-blue jacket', refs: ROLES_11_OCT.map(([file, role]) => ({ file, role, approved: true })) }));
}

test('the new roles: the whole sheet loads, each role keeps its name, and by default only who he is goes to a model', () => {
  writeFullSheet();
  withDir(FULL_SHEET, () => {
    const c = characters.load('frank-mey');
    assert.equal(c.refs.length, ROLES_11_OCT.length, 'every reference is read (the limit is past 24)');
    assert.deepEqual(c.refs.map(r => r.role), ROLES_11_OCT.map(([, role]) => (role === 'lineup' ? 'other' : role)), 'an unknown role is "other", never "full"');
    assert.deepEqual(characters.modelRefs(c).map(r => r.file), ['face.jpg', 'full.jpg', 'waist.jpg', 'sheet.jpg'], 'the identity order, whatever the sheet\'s order');
    assert.deepEqual(characters.modelRefs(c, { max: 8 }).map(r => r.role), ['face', 'full', 'waist', 'sheet', 'turnaround', 'head'], 'a turnaround and a head sheet only when there is room');
    assert.deepEqual(characters.modelRefs(c, { max: 8, extra: ['hands', 'emotions'] }).map(r => r.file),
      ['face.jpg', 'full.jpg', 'waist.jpg', 'sheet.jpg', 'turnaround.jpg', 'head.jpg', 'hands.jpg', 'emotions-1.jpg'], 'a frame may ask for hands or emotions, after who he is');
    assert.ok(!characters.modelRefs(c, { max: 32 }).some(r => characters.ON_REQUEST.includes(r.role) || r.role === 'other'), 'height, hands, nails, details and the emotions are not sent by default');
    // A plan's first frame: his face, full body and waist (3 is Nano's limit), never a sheet of hands or emotions.
    const sc = plan([{ name: 'Frank Mey' }]);
    sc.shots[0].uses = ['Frank Mey'];
    assert.deepEqual(src.references(sc, sc.shots[0], { mascot: false, index: 0 }).map(r => r.image), ['character-frank-mey-face', 'character-frank-mey-full', 'character-frank-mey-waist']);
    // Only a hands sheet approved: not enough to act.
    const only = { ...c, refs: c.refs.map(r => ({ ...r, approved: r.role === 'hands' })) };
    assert.equal(characters.usable(only), false);
  });
});

test('/characters/<id> groups the reference sheets, with short names', async () => {
  writeFullSheet();
  process.env.ENGINE_CHARACTERS_DIR = FULL_SHEET;
  try {
    const t = (await get('/characters/frank-mey')).text;
    assert.match(t, /All 16 pictures approved · 4 in every frame/);
    assert.match(t, /<h3>Reference sheets <span class="count">13<\/span><\/h3>/);
    assert.match(t, /Emotions 2/);
    assert.match(t, /Body language/);
    assert.match(t, />Other</);
    assert.equal((t.match(/>In every frame</g) || []).length, 4, 'four pictures carry the chip');
  } finally { process.env.ENGINE_CHARACTERS_DIR = FIXTURES; }
});

test('the short form for the video models: his age and hair, the features his keep list does not say, the whole outfit, three keep and three avoid', () => {
  const fred = {
    name: 'Fred May', look: 'ps2', video: null,
    who: 'A young man of about 25, 178 cm tall, with European features and a normal build: a short pentagon-shaped face with a pointed chin and a jaw of straight lines, a long prominent nose with a strong straight bridge and the tip slightly down, soft blurred features (the eyes two soft dark smudges, soft smoky brows, a soft closed mouth), no stubble, warm light-beige skin, and a bright hot-pink buzzcut drawn as one tight polygon cap, deeper magenta at the back and sides.',
    outfit: 'A plain boxy pale-blue jacket as one rigid block with a standing collar of two triangles, open over a plain white crew-neck tee that glows slightly, plain baggy dark grey trousers with each leg one block, and chunky white sneakers, each one block, no laces.',
    style: 'An early-2000s PlayStation 2 game character painted as a flat airbrushed picture on canvas: straight-line low-poly shapes, soft airbrush gradients inside each shape, no drawn outlines, a softly blurred face, a faint blue colour fringe on dark edges and a fine film grain.',
    must_keep: ['the short pentagon face with the pointed chin, not much longer than it is wide', 'the long prominent nose with a strong bridge, only lightly blurred so it keeps its shape', 'eyes as two soft dark smudges: no whites, no irises, no lashes', 'the pale-blue block jacket'],
    never: ['a cartoon, mascot, doll, anime or Pixar look', 'modern low-poly art with differently coloured facets', 'any thin dark drawn outline', 'jewellery, a chain, glasses or a watch'],
  };
  const b = characters.brief(fred);
  // Height and build left out; the face and the nose are in his keep list already; the hair stays with its colour.
  assert.equal(b.face, 'A young man of about 25 with soft blurred features, no stubble, warm light-beige skin and a bright hot-pink buzzcut drawn as one tight polygon cap, deeper magenta at the back and sides');
  assert.equal(b.style, 'An early-2000s PlayStation 2 game character painted as a flat airbrushed picture on canvas, straight-line low-poly shapes, soft airbrush gradients inside each shape');
  assert.equal(b.outfit, fred.outfit.replace(/\.$/, ''), 'the whole outfit');
  assert.deepEqual(b.keep, ['the short pentagon face with the pointed chin, not much longer than it is wide', 'the long prominent nose with a strong bridge', 'eyes as two soft dark smudges, no whites, no irises, no lashes']);
  assert.deepEqual(b.avoid, fred.never.slice(0, 3));
  const short = characters.describeShort(fred, { max: 2000 });
  assert.match(short, /^Fred May is a young man of about 25 with soft blurred features/);
  assert.match(short, /He is drawn as an early-2000s PlayStation 2 game character .*; only he has this look, the place keeps its own\./);
  assert.match(short, /He wears a plain boxy pale-blue jacket .* no laces\. Keep: the short pentagon face/);
  assert.ok(short.length < characters.describe(fred).length * 0.75,`${short.length} against the full ${characters.describe(fred).length}`);
  // Too long for its room: fewer features first (the hair stays), then fewer avoid and keep; the outfit stays whole.
  const tight = characters.describeShort(fred, { max: 900, replacing: true });
  assert.ok(tight.length <= 900, `${tight.length}`);
  assert.match(tight, /hot-pink buzzcut/);
  assert.match(tight, /From the very first frame he wears a plain boxy pale-blue jacket .* no laces, and nothing of the original person's clothes, watch or jewellery stays\./);
  // A realistic character has no style sentence; a sheet without a colon keeps its one line.
  const frank = characters.get('frank-mey');
  assert.equal(characters.brief(frank).style, '');
  assert.equal(characters.brief(frank).face, 'a real, ordinary European man of about 25 with a dusty-pink buzzcut and a long prominent nose');
  assert.equal(characters.faceOf('A man of about 30 with a normal, slim build, 180 cm tall: a round face, a red beard'), 'A man of about 30 with a round face and a red beard');
  // The sheet's own short form wins over the one made here.
  const own = characters.brief({ ...fred, video: { face: 'a man with a pink buzzcut', outfit: 'a pale-blue jacket', style: 'a PS2 character', keep: ['the nose'], avoid: ['outlines'] } });
  assert.deepEqual([own.face, own.outfit, own.style, own.keep, own.avoid], ['a man with a pink buzzcut', 'a pale-blue jacket', 'a PS2 character', ['the nose'], ['outlines']]);
  assert.equal(characters.clip('one, two, three, four', 14), 'one, two');
});

test('each brand has its own characters folder: the kit folder under system/, else one in the data folder', async () => {
  const was = process.env.ENGINE_CHARACTERS_DIR;
  delete process.env.ENGINE_CHARACTERS_DIR;
  try {
    assert.ok(characters.dir().endsWith(path.join('system', 'characters')), 'brand 1: its kit names system/characters');
    const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
    const { B } = await import('../lib/brand-context.js');
    const [folder, list, id] = await withTestBrand(() => [characters.dir(), characters.list(), B()]);
    assert.equal(folder, path.join(dir, 'brands', String(id), 'characters'), 'Test Brand: no kit folder');
    assert.ok(fs.existsSync(folder), 'made when missing');
    assert.deepEqual(list, []);
  } finally { process.env.ENGINE_CHARACTERS_DIR = was; }
});
