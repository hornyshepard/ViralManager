// The content method's checks before a paid generation (lib/method-checks.js, routes/method.js): the new hints and the
// note each one names, the note behind the existing realism checks, the read-only note endpoint (nothing outside
// method/notes), the "why" panels and the "Before you pay" list at both pay steps, never blocking. Nothing is paid and
// no prompt changes: the clip prompts of a shot list are the same with and without the hints.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-method-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const mc = await import('../lib/method-checks.js');
const shots = await import('../lib/shots.js');
const production = await import('../lib/production.js');
const { shotPrompt, framePrompt } = await import('../lib/hypit-source.js');
const { why, beforePayingView } = await import('../routes/method.js');
const { run } = await import('../lib/db.js');
const { createApp } = await import('../server.js');
const noBuild = async () => { throw new Error('No Hypit build in this test.'); };
production.setRunner({ available: () => true, build: noBuild, get: noBuild, status: noBuild });

const REAL_NOTES = path.resolve(import.meta.dirname, '..', '..', 'method', 'notes');
let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); delete process.env.ENGINE_METHOD_DIR; });
const get = (u, headers = {}) => fetch(base + u, { headers: { cookie, ...headers }, redirect: 'manual' });

const LOCK = { capture: 'handheld', light: 'one warm lamp', cast: [{ name: 'Sam', look: 'early twenties, curly dark hair, grey hoodie' }],
  food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }], scene: { place: 'a student kitchen at night', palette: 'cream walls', props: [] } };
const shot = (start, end, prompt, extra = {}) => ({ start, end, prompt, camera: 'medium shot, static', emotion: 'calm', opening: 'Sam at the counter', uses: ['Sam'], ...extra });
const script = (list, extra = {}) => ({ duration: list.at(-1).end, beats: [{ start: 0.2, end: 3, text: 'Dinner: sorted.' }], voice: [], cta: '', caption: 'c', locked: LOCK, shots: list, ...extra });
const hintsOf = (sc, opts) => mc.check(sc, opts);
const notesOf = (sc, opts) => hintsOf(sc, opts).map(h => h.note);

test('every hint names a note that exists in method/notes, and every note the existing checks point to exists too', () => {
  const sc = script([shot(0, 2, 'Sam places the phone on the counter and talks to the camera'), shot(2, 6, 'An FPV drone glides over the fries; the shot fades to black'),
    shot(6, 10, 'Sam says "fries are here", then grins', { camera: 'close-up, push-in' })], { voice: [{ start: 0, end: 2, text: 'Fries are here!' }] });
  const ids = new Set([...hintsOf(sc, { rate: 0.09 }).map(h => h.note), 'one-action-per-shot', 'prompt-size-by-job', 'failure-ai-polish', 'negatives-for-video',
    'camera-vocabulary', 'lock-before-shots', 'hands-and-utensils', 'format-food-asmr', 'line-length-math', 'timecodes-touch-and-sum']);
  assert.ok(ids.size >= 12);
  for (const id of ids) assert.ok(mc.hasNote(id), `method/notes has ${id}`);
  for (const h of hintsOf(sc)) {
    assert.ok(['warning', 'suggestion'].includes(h.kind));
    assert.match(h.note, mc.NOTE_ID);
    assert.doesNotMatch(h.text, /\b(must|never|rule|forbidden|not allowed)\b/i, 'a hint, not a rule');
  }
});

test('camera-motion-not-equipment: a drone or a placed camera is named as an object; a phone-cam colour or a plain move is not', () => {
  const at = (prompt, camera) => hintsOf(script([shot(0, 5, prompt, camera ? { camera } : {})])).filter(h => h.note === 'camera-motion-not-equipment');
  assert.match(at('Sam waves at the window', 'FPV drone sweep, fast')[0].text, /^shot 1: "FPV" is a thing the model can draw into the picture; describe how the picture moves/);
  assert.match(at('A gimbal shot of Sam at the counter')[0].text, /"gimbal"/);
  assert.match(at('Sam places the camera down on the counter')[0].text, /^shot 1: "places the camera" names the camera as an object, so the model may draw it\. If it is the camera filming/);
  assert.match(at('Sam sets down the phone next to the fries')[0].text, /"sets down the phone" names the phone as an object/);
  assert.match(at('Sam holds his phone at arm\'s length')[0].text, /"holds his phone"/);
  assert.match(at('The phone rests on the counter while Sam eats')[0].text, /"phone rests on"/);
  assert.equal(at('Sam eats a fry, phone-cam colour, slight grain').length, 0);
  assert.equal(at('The view lowers onto the counter as Sam eats', 'close-up, slow push-in').length, 0);
  assert.equal(at('Sam reads "camera placed" on a note').length, 0, 'quoted words are not direction');
  assert.equal(at('Sam waves', 'FPV drone, then a tripod').length, 1, 'one hint per shot');
});

test('talking: lips that move with no words, and the closing sentence as a suggestion from a contested note', () => {
  const talk = hintsOf(script([shot(0, 5, 'Sam talks to the camera about dinner')]));
  assert.deepEqual(talk.map(h => [h.note, h.kind]), [['lip-sync-from-audio', 'warning'], ['closing-frame', 'suggestion']]);
  assert.match(talk[0].text, /^shot 1: someone talks, but our clips are made without speech/);
  assert.match(talk[1].text, /^shot 1: you can try ending the direction with "ends holding a final pose, no talking or lip movement"/);
  assert.match(talk[1].text, /Not tested by us yet/);
  assert.equal(mc.note('closing-frame').status, 'contested', 'the suggestion comes from a contested note');
  // A quoted line is speech; a closing state in the direction drops the suggestion, not the warning.
  assert.deepEqual(notesOf(script([shot(0, 5, 'Sam says "order now", ends holding a final pose')])), ['lip-sync-from-audio']);
  // "No talking or lip movement", "without speaking", "stops talking", a one-word quote: no one talks.
  for (const p of ['Sam eats a fry, no talking or lip movement', 'Sam chews without speaking', 'Sam stops talking and eats', 'Sam looks up at a sign: "OPEN"']) {
    assert.deepEqual(notesOf(script([shot(0, 5, p)])), [], p);
  }
  // Only the shot's own direction counts: an end state goes to the next picture, the voice is narration.
  assert.deepEqual(notesOf(script([shot(0, 5, 'Sam eats a fry', { end_state: 'Sam talks' })], { voice: [{ start: 0, end: 2, text: 'Dinner sorted.' }] })), []);
});

test('a fade in the direction, a line said twice, and the seconds a short shot pays for and cuts away', () => {
  const fade = hintsOf(script([shot(0, 5, 'Sam turns off the lamp and the kitchen fades to black')]));
  assert.deepEqual(fade.map(h => h.note), ['closing-frame']);
  assert.match(fade[0].text, /^shot 1: "fades to black": the model really fades, and the seconds you pay for go dark\. End on a cut and fade in the edit, for free$/);

  const twice = hintsOf(script([shot(0, 5, 'Sam eats'), shot(5, 10, 'Sam eats more')], { voice: [{ start: 0, end: 2, text: 'Oh, fries.' }, { start: 5, end: 7, text: 'oh fries!' }] }));
  assert.deepEqual(twice.map(h => h.text), ['"oh fries" is said in voice line 1 and voice line 2; each line is said once, or the model and the voice repeat it']);
  assert.equal(twice[0].note, 'canonical-lines');
  const quoted = hintsOf(script([shot(0, 5, 'Sam says "order it now"'), shot(5, 10, 'Ana answers "order it now"', { uses: [] })])).filter(h => h.note === 'canonical-lines');
  assert.match(quoted[0].text, /^"order it now" is said in shot 1 and shot 2/);
  assert.deepEqual(notesOf(script([shot(0, 5, 'Sam eats')], { voice: [{ start: 0, end: 1, text: 'Yes.' }, { start: 2, end: 3, text: 'Yes.' }] })), [], 'one word is not a line');

  const short = hintsOf(script([shot(0, 2, 'Sam eats'), shot(2, 4.5, 'Sam eats more'), shot(4.5, 10, 'Sam smiles')]), { rate: 0.09 });
  assert.deepEqual(short.map(h => h.note), ['duration-headroom']);
  assert.equal(short[0].text, '2 shots under 4 s: the video model bills 8 s for 4.5 s of picture, so 3.5 s (about $0.32) are paid and cut away. Joining a short shot to the one next to it costs less');
  assert.match(hintsOf(script([shot(0, 3, 'Sam eats'), shot(3, 8, 'Sam smiles')]))[0].text, /^1 shot under 4 s: the video model bills 4 s for 3 s of picture, so 1 s is paid and cut away/, 'no rate, no dollars');
  assert.deepEqual(hintsOf(script([shot(0, 4, 'Sam eats'), shot(4, 10, 'Sam smiles')])), [], 'a clean shot list has no hints');
  assert.deepEqual(mc.check({ shots: [shot(0, 2, 'Sam talks')] }), [], 'scripts from before the lock are not checked');
});

test('the existing checks keep their words; each finds the note that explains it', () => {
  const sc = script([shot(0, 4, 'Sam opens the fridge, then grabs a fry and grins', { camera: 'medium shot' }), shot(4, 10, 'Sam, a stunning cinematic close-up, no plate')],
    { voice: [{ start: 0, end: 1, text: 'one two three four five six' }] });
  const realism = shots.realism(sc);
  assert.deepEqual(realism.map(mc.explain), ['camera-vocabulary', 'one-action-per-shot', 'one-action-per-shot', 'failure-ai-polish', 'failure-ai-polish', 'negatives-for-video']);
  assert.equal(mc.explain('voice line 1: 6.0 words/s (max 2.5)'), 'line-length-math');
  assert.equal(mc.explain('gap between shot 1 and shot 2'), 'timecodes-touch-and-sum');
  assert.equal(mc.explain('shot 2: 1.2s (min 1.5s)'), 'timecodes-touch-and-sum');
  assert.equal(mc.explain('shot 1: the clip prompt has 230 words (keep it under 200); shorten the direction'), 'prompt-size-by-job');
  assert.equal(mc.explain('lock: a cheese pull renders badly; change the food or how it looks'), 'format-food-asmr');
  assert.equal(mc.explain('shot 1: branded packaging renders badly; leave it out of the shot'), 'format-food-asmr');
  assert.equal(mc.explain('shot 3: names "face" but no locked person; a face in its first frame would go to Seedance without the person flag and be refused.'), 'lock-before-shots');
  assert.equal(mc.explain('caption: more than 3 hashtags'), null, 'a copy check has no clip note');
  // The list for the pay steps: the realism checks with their notes, then the method's own; the copy checks stay out.
  const list = production.beforePaying(sc);
  assert.deepEqual(list.slice(0, realism.length).map(h => h.text), realism);
  assert.ok(list.every(h => h.note && mc.hasNote(h.note)));
});

test('no prompt changes: the pictures and the clips get the same words with the hints as before', () => {
  const sc = script([shot(0, 2, 'Sam places the phone on the counter and talks'), shot(2, 6, 'The kitchen fades to black')]);
  const before = sc.shots.map(s => [framePrompt(sc, s, { mascot: false, index: 0 }), shotPrompt(sc, s), shots.compose(sc, s)]);
  const copy = structuredClone(sc);
  assert.ok(production.beforePaying(sc).length >= 4);
  assert.deepEqual(sc, copy, 'the checks do not touch the shot list');
  assert.deepEqual(sc.shots.map(s => [framePrompt(sc, s, { mascot: false, index: 0 }), shotPrompt(sc, s), shots.compose(sc, s)]), before);
});

test('a note: title, status and body from method/notes; nothing outside it; no folder, no note', () => {
  const n = mc.note('closing-frame');
  assert.equal(n.title, 'Give the clip a defined last picture');
  assert.equal(n.stage, '6-clips');
  assert.match(n.body, /^\*\*Starting point\.\*\* Close the action block/);
  assert.match(n.html, /^<p><b>Starting point\.<\/b> Close the action block with a final state\. For people talking: &quot;ends holding/);
  assert.match(mc.note('line-length-math').html, /<table><thead><tr><th>Clip<\/th><th>Max spoken words<\/th><\/tr><\/thead><tbody><tr><td>4 s<\/td>/);
  assert.match(mc.noteHtml('Read [[closing-frame]] and <b>x</b>'), /^<p>Read <a href="\/api\/method\/note\/closing-frame">closing-frame<\/a> and &lt;b&gt;x&lt;\/b&gt;<\/p>$/, 'escaped first');
  for (const bad of ['../README', '..', 'Closing-Frame', 'closing-frame.md', '6-clips/closing-frame', '', 'x'.repeat(3) + '/..', null]) assert.equal(mc.note(bad), null, String(bad));

  // A folder of our own: a symbolic link, a file one level too deep and a note whose id is another are not read.
  const own = path.join(dir, 'method');
  fs.mkdirSync(path.join(own, 'notes', 'a', 'deep'), { recursive: true });
  fs.writeFileSync(path.join(own, 'secret.md'), '---\nid: secret\ntitle: Secret\n---\nno');
  fs.writeFileSync(path.join(own, 'notes', 'a', 'ok.md'), '---\nid: ok\ntitle: Fine\nstatus: ours\n---\n**Starting point.** Yes.');
  fs.writeFileSync(path.join(own, 'notes', 'a', 'deep', 'deeper.md'), '---\nid: deeper\ntitle: Deeper\n---\nno');
  fs.writeFileSync(path.join(own, 'notes', 'a', 'other.md'), '---\nid: something-else\ntitle: Other\n---\nno');
  fs.symlinkSync(path.join(own, 'secret.md'), path.join(own, 'notes', 'a', 'secret.md'));
  process.env.ENGINE_METHOD_DIR = own;
  try {
    assert.equal(mc.note('ok').title, 'Fine');
    for (const id of ['secret', 'deeper', 'other', 'closing-frame']) assert.equal(mc.note(id), null, id);
    process.env.ENGINE_METHOD_DIR = path.join(dir, 'no-method-here');
    assert.equal(mc.note('closing-frame'), null);
    assert.equal(why('closing-frame', 'x'), '', 'no folder: the hint shows without its "why"');
    const view = String(beforePayingView([{ text: 'shot 1: something', note: 'closing-frame', kind: 'warning' }], 'x'));
    assert.match(view, /<li>shot 1: something\.<\/li>/);
    assert.equal(mc.check(script([shot(0, 5, 'Sam talks')])).length, 2, 'the checks go on without the notes');
  } finally { delete process.env.ENGINE_METHOD_DIR; }
  assert.ok(fs.existsSync(REAL_NOTES) && mc.hasNote('closing-frame'));
});

test('GET /api/method/note/:id: JSON for scripts, a page for a browser, 404 for anything else, login first', async () => {
  const r = await get('/api/method/note/camera-motion-not-equipment');
  assert.equal(r.status, 200);
  const n = await r.json();
  assert.deepEqual(Object.keys(n), ['id', 'title', 'status', 'stage', 'kind', 'links', 'body']);
  assert.equal(n.title, 'Describe how the camera moves, not what carries it');
  assert.equal(n.status, 'converged');
  assert.deepEqual(n.links, ['camera-vocabulary', 'failure-device-appears']);
  assert.match(n.body, /"FPV drone" puts a drone in the frame/);
  for (const bad of ['no-such-note', 'Closing-Frame', '..%2F..%2Fengine%2F.env', '..%2Fnotes%2F6-clips%2Fclosing-frame', 'closing-frame.md', 'a%00b']) {
    const x = await get(`/api/method/note/${bad}`);
    assert.equal(x.status, 404, bad);
    assert.deepEqual(await x.json(), { error: 'No such note.' });
  }
  assert.equal((await get('/api/method/note/%2e%2e')).status, 404, 'a dot path resolves outside the route');
  const pageR = await get('/api/method/note/closing-frame', { accept: 'text/html' });
  assert.equal(pageR.status, 200);
  const page = await pageR.text();
  assert.match(page, /Give the clip a defined last picture/);
  assert.match(page, /sources disagree: a test settles it/);
  assert.match(page, /Read next: <a href="\/api\/method\/note\/laugh-lands-last">laugh-lands-last<\/a>/);
  assert.match(page, /A starting point, not a rule/);
  const out = await fetch(`${base}/api/method/note/closing-frame`, { redirect: 'manual' });
  assert.equal(out.status, 302, 'login first');
});

test('the production page: the hints out in the open at both pay steps, each with its "why" panel, and the tick still says "Use anyway"', async () => {
  const sc = script([shot(0, 4, 'Sam places the phone on the counter and talks to the camera'), shot(4, 8, 'Sam eats a fry')]);
  const id = Number(run(`INSERT INTO productions (kind, title, duration, mascot, script, script_status, status, outputs) VALUES ('generate', 'hints', 8, 0, ?, 'done', 'draft', '[]')`,
    JSON.stringify(sc)).lastInsertRowid);
  const { blocking, beforePaying } = production.checks(production.get(id));
  assert.deepEqual(blocking, [], 'nothing blocks');
  assert.deepEqual(beforePaying.map(h => h.note), ['camera-motion-not-equipment', 'lip-sync-from-audio', 'closing-frame']);
  const draft = await (await get(`/productions/${id}`)).text();
  const gen = draft.match(/<h2>Generate the video<\/h2>[\s\S]*?<\/section>/)[0];
  assert.match(gen, /<span class="pill warn">3 hints<\/span>\s*<b>Before you pay:<\/b> what may make a picture or a clip come back wrong\. None of them stops it; you decide\./);
  assert.match(gen, /<li>shot 1: &quot;places the phone&quot; names the phone as an object[^<]*\. <button type="button" class="link small" popovertarget="why-pictures-0" aria-label="Why: Describe how the camera moves, not what carries it">why<\/button><div popover id="why-pictures-0" class="tip method-tip" role="dialog"/);
  assert.match(gen, /<div popover id="why-pictures-0"[^>]*>\s*<b>Describe how the camera moves, not what carries it<\/b><span class="meta">two or more sources agree<\/span><p><b>Starting point\.<\/b> Anything named as an object may be drawn/);
  assert.match(gen, /<li><span class="pill tint">suggestion<\/span> shot 1: you can try ending the direction/);
  assert.match(gen, /<span class="meta">sources disagree: a test settles it<\/span>/);
  assert.match(gen, /<a href="\/api\/method\/note\/closing-frame">Open the note<\/a>/);
  assert.match(gen, /required> Use anyway, with the 3 hints above: I approve spending about \$/);
  assert.match(gen, /<button class="primary">Make the pictures · \$\d+\.\d\d<\/button>/, 'still made with one tick, the price on the button');
  assert.doesNotMatch(gen.match(/<div class="before-pay"[\s\S]*?<\/div><\/li><\/ul><\/div>/)[0].replace(/<div popover[\s\S]*?<\/div>/g, ''), /\b(must|rule|forbidden)\b/i);

  // Step B: the pictures wait for a yes; the same hints sit next to "make the clips".
  run(`UPDATE productions SET status = 'pictures', step = 'pictures', estimate_usd = 0.72, pictures = ? WHERE id = ?`,
    JSON.stringify({ build: 'bld_x', at: new Date().toISOString(), frames: [{ n: 1, file: 'f1.jpg', width: 1080, height: 1920 }, { n: 2, file: 'f2.jpg', width: 1080, height: 1920 }], hints: [] }), id);
  const pics = (await (await get(`/productions/${id}`)).text()).match(/<section class="card" id="pictures">[\s\S]*?<\/section>/)[0];
  assert.match(pics, /<div class="before-pay" id="before-pay-clips">/);
  assert.match(pics, /popovertarget="why-clips-2"/);
  assert.match(pics, /required> Use anyway, with the 3 hints above: I approve spending about \$0\.72 on the clips/);
  assert.match(pics, /<button class="primary">Make the clips · \$\d+\.\d\d<\/button>/);
  run('DELETE FROM productions WHERE id = ?', id);
});

test('the swap estimate names the note behind its long-prompt warning', async () => {
  const swap = await import('../lib/character-swap.js');
  assert.deepEqual(swap.promptSize({}), { prompt_chars: null, prompt_for: null, prompt_limit: swap.PROMPT_WARN, prompt_warning: null, prompt_note: null });
  assert.ok(mc.hasNote('prompt-size-by-job'));
});
