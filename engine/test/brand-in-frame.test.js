// FeedMe in the frame (5 Oct 2026: production #7 had nothing FeedMe in it, and the swap test said any brand could post it).
// Branding is a choice per piece (Dumitru, 5 Oct 2026): the anchor reaches the shot list and the words over an upload as
// a rule at the piece's level (human, light by default, or branded), and the brand end clip (lib/end-clip.js), the team's
// real footage of the app, ends a generated video and its footage without text only when the team ticks it (by default
// only for a branded piece).
// Claude is simulated (real mode, a stubbed fetch); Hypit is a fake runner, so nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-frame-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '30', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

// Clips made locally: the brand end clip and the files it must refuse.
const make = (name, size, seconds, audio = false) => {
  const file = path.join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=30`, ...(audio ? ['-f', 'lavfi', '-i', 'sine=frequency=440'] : []),
    '-t', String(seconds), '-pix_fmt', 'yuv420p', ...(audio ? ['-shortest'] : []), file]);
  return file;
};
const endClipFile = make('swipe.mp4', '360x640', 3, true);
const movClip = make('swipe.mov', '360x640', 2);
const wideClip = make('wide.mp4', '640x360', 3);
const longClip = make('long.mp4', '360x640', 8);
const shortClip = make('short.mp4', '360x640', 0.5);

// A shot list Claude could write: two shots over 10 s, no BLOB.
const SCRIPT = {
  framework: 'setup-payoff', hook: 'Five people. One order.', duration: 10,
  beats: [{ start: 0.2, end: 3.6, text: 'Five people. One order.' }, { start: 4, end: 8, text: 'One swipe each.', style: 'coral' }],
  voice: [],
  locked: { capture: 'handheld', light: 'one warm lamp from camera-left',
    cast: [{ name: 'Sam', look: 'a man in his early twenties with curly dark hair and a grey hoodie' }],
    scene: { place: 'a student kitchen at night', palette: 'cream walls, a coral mug', props: ['a coral mug', 'a charger cable', 'a tea towel'] },
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }] },
  shots: [
    { start: 0, end: 4, action: 'Sam waits at the counter', camera: 'medium shot, static', emotion: 'bored, eyes half shut', uses: ['Sam'],
      opening: 'Sam leans on the counter, seen at chest height', prompt: 'Sam drums his fingers on the counter, slowly', end_state: 'Sam still at the counter' },
    { start: 4, end: 10, action: 'the fries arrive; Sam grins', camera: 'medium shot, slow push-in', emotion: 'delighted, a wide grin', uses: ['Sam', 'fries'],
      opening: 'Sam turns to the cone of fries on the counter', prompt: 'Sam leans in toward the fries, grinning', end_state: 'Sam close to the fries' },
  ],
  prompt: 'Vertical 9:16, one continuous take.', caption: 'One swipe each. #FeedMe', cta: 'Stop scrolling. Just eat.',
};
const OVERLAY = { title: 'Group order', beats: [{ start: 0.3, end: 2.5, text: 'One swipe each.' }], cta: 'Stop scrolling. Just eat.', caption: 'One swipe each. #FeedMe', fit_note: '' };
const realFetch = globalThis.fetch;
const prompts = [];
const textOf = c => (typeof c === 'string' ? c : c.find(x => x.type === 'text').text);
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  const prompt = textOf(JSON.parse(opts.body).messages[0].content);
  prompts.push(prompt);
  const reply = /The team uploaded its own/.test(prompt) ? OVERLAY : SCRIPT;
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};

const claude = await import('../lib/claude.js');
const src = await import('../lib/hypit-source.js');
const production = await import('../lib/production.js');
const conceptProduction = await import('../lib/concept-production.js');
const endClip = await import('../lib/end-clip.js');
const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

const builds = [];
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => { builds.push(runFile); onBuild('bld_frame_1'); return 'bld_frame_1'; },
  get: async ({ to }) => { fs.copyFileSync(endClipFile, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await realFetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const postClip = (file, type, name = path.basename(file)) => {
  const fd = new FormData();
  fd.append('clip', new Blob([fs.readFileSync(file)], { type }), name);
  return realFetch(`${base}/brand/end-clip`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: fd });
};
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return { ok: q.get('ok'), err: q.get('err') }; };

// ---------------------------------------------------------------- the anchor, at the piece's branding level
test('the shot list prompt follows the branding level: a branded one names the anchor and FeedMe\'s real codes; BLOB is one only when ticked', async () => {
  const anchor = { anchor: 'group ordering', anchor_words: 'one swipe each' };
  await claude.writeScript({ concept: { hook: 'Five people. One order.' }, brand: 'rulebook', mascot: false, anchor, branding: 'branded' });
  const off = prompts.at(-1);
  assert.match(off, /Branding: branded\. Its anchor \(what only FeedMe has\): group ordering \("one swipe each"\)\. Show or say the anchor within the piece/);
  for (const code of claude.BRAND_CODES()) assert.ok(off.includes(code), `the codes include ${code}`);
  assert.match(off, /"feed me plz, thanks"/);
  assert.match(off, /the end card "Stop scrolling\. Just eat\."/);
  assert.match(off, /never show a phone screen or a logo/, 'AI shots still show no screen');
  assert.doesNotMatch(off.split('Show or say the anchor')[1].split('\n')[0], /BLOB/, 'no BLOB among the codes without the tick');

  await claude.writeScript({ concept: { hook: 'x' }, brand: 'rulebook', mascot: true, anchor, branding: 'branded' });
  assert.match(prompts.at(-1).split('Show or say the anchor')[1].split('\n')[0], /Just eat\.", BLOB\./, 'BLOB is a code once a person ticked it');
  assert.match(claude.anchorRule(null, { branding: 'branded' }), /^Branding: branded\. Pick its anchor from the brand brain first\./, 'a branded piece without an anchor: Claude picks one first');
  assert.match(claude.anchorRule({ anchor: 'none: a human piece' }, { branding: 'branded' }), /^Branding: branded\. Pick its anchor/, '"none" is no anchor');

  // Light is the default: at most one code, where it fits, and none is fine.
  await claude.writeScript({ concept: { hook: 'x' }, brand: 'rulebook', mascot: false, anchor });
  const light = prompts.at(-1);
  assert.match(light, /Branding: light\. Its anchor \(what only FeedMe has\): group ordering \("one swipe each"\)\. Use at most one FeedMe code, only where it fits naturally \(the name play/);
  assert.match(light, /; none is fine\./);
  assert.doesNotMatch(light, /Show or say the anchor/, 'a light piece need not show the anchor');
  assert.match(light, /never show a phone screen or a logo/);
  assert.equal(claude.BRANDING_DEFAULT, 'light');
  assert.equal(claude.brandingOf('nonsense'), 'light');
  assert.match(claude.anchorRule(null), /^Branding: light\. Use at most one FeedMe code/, 'without an anchor, a light piece names none');
  assert.match(claude.anchorRule({ anchor: 'none: a human piece' }), /^Branding: light\. Use at most one/);

  // Human: a relatable piece with no FeedMe codes at all.
  await claude.writeScript({ concept: { hook: 'x' }, brand: 'rulebook', mascot: false, anchor, branding: 'human' });
  const human = prompts.at(-1);
  assert.match(human, /Branding: human, no brand\. Make it a relatable, human piece about these people's lives: no FeedMe codes \(the name play/);
  assert.doesNotMatch(human, /Its anchor \(what only FeedMe has\)|Show or say the anchor/);
  assert.match(human, /never show a phone screen or a logo\./);
  assert.match(human, /cta \(the end-card line, at most 5 words; may be empty\)/);

  // In demo mode a human piece has no end card line and no #FeedMe.
  const { modes } = await import('../lib/config.js');
  const was = modes.claude;
  modes.claude = 'demo';
  try {
    const h = await claude.writeScript({ concept: { hook: 'Five people. One order.' }, brand: 'rulebook', branding: 'human' });
    assert.equal(h.cta, '');
    assert.doesNotMatch(h.caption, /#FeedMe/);
    const b = await claude.writeScript({ concept: { hook: 'Five people. One order.' }, brand: 'rulebook' });
    assert.equal(b.cta, 'Stop scrolling. Just eat.');
    assert.match(b.caption, /#FeedMe/);
  } finally { modes.claude = was; }
});

test('the words over an upload get the anchor rule too, at its level, without BLOB', async () => {
  const anchor = { anchor: 'Surprise me', anchor_words: 'tap Surprise me' };
  await claude.writeOverlay({ brand: 'rulebook', kind: 'video', duration: 6, anchor });
  const p = prompts.at(-1);
  assert.match(p, /The team uploaded its own video/);
  assert.match(p, /Branding: light\. Its anchor \(what only FeedMe has\): Surprise me \("tap Surprise me"\)\. Use at most one FeedMe code/, 'light by default');
  assert.doesNotMatch(p.split('Use at most one FeedMe code')[1].split('\n')[0], /BLOB/);

  await claude.writeOverlay({ brand: 'rulebook', kind: 'video', duration: 6, anchor, branding: 'branded' });
  const b = prompts.at(-1);
  assert.match(b, /Branding: branded\. Its anchor \(what only FeedMe has\): Surprise me \("tap Surprise me"\)\. Show or say the anchor within the piece/);
  assert.doesNotMatch(b.split('Show or say the anchor')[1].split('\n')[0], /BLOB/);
});

let conceptProd;
let radarProd;
test('a concept\'s and a Radar adaptation\'s anchors reach the shot list at the level picked; a variant takes its own, then its parent\'s', async () => {
  const sid = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (1, 4, 'Ordering together is easy')`).lastInsertRowid);
  const cid = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, status, anchor, anchor_words) VALUES (1, ?, 'Five people. One order.', 'claude', 'brand_ok', 'group ordering', 'one swipe each')`, sid).lastInsertRowid);
  conceptProd = conceptProduction.develop(cid, { duration: 10, branding: 'branded' });
  assert.deepEqual([production.get(conceptProd).branding, production.get(conceptProd).end_clip_on], ['branded', 1], 'a branded piece gets the end clip ticked by default');
  await conceptProduction.writeScript(conceptProd);
  assert.equal(production.get(conceptProd).script_status, 'done', production.get(conceptProd).script_error || '');
  assert.match(prompts.at(-1), /Branding: branded\. Its anchor \(what only FeedMe has\): group ordering \("one swipe each"\)\. Show or say the anchor/);

  const analysis = { format_name: 'POV', mechanics: 'a turn', adaptations: [{ title: 'The swipe', hook: 'Swipe. Eat.', beats: 'b', why: 'w', deep: true,
    timed_beats: [{ t: '0-3s', role: 'hook', ours: 'a thumb swipes', on_screen: 'Swipe. Eat.' }], pacing: { duration_s: 10 }, anchor: 'the swipe', anchor_words: 'one swipe' }] };
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, platform, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'tiktok', ?, 'done')`, JSON.stringify(analysis)).lastInsertRowid);
  radarProd = production.develop(item, 0, {});
  assert.deepEqual([production.get(radarProd).branding, production.get(radarProd).end_clip_on], ['light', 0], 'light by default, with no end clip');
  await production.writeScript(radarProd);
  assert.equal(production.get(radarProd).script_status, 'done', production.get(radarProd).script_error || '');
  assert.match(prompts.at(-1), /Branding: light\. Its anchor \(what only FeedMe has\): the swipe \("one swipe"\)\. Use at most one FeedMe code/, 'a rule, not only the source text');
  assert.match(prompts.at(-1), /Its anchor \(what only FeedMe has, when it has one\): the swipe \("one swipe"\)/, 'the source text');

  assert.deepEqual(production.anchorOf({ anchor: ' ' }, { anchor: 'group ordering', anchor_words: 'one swipe each' }), { anchor: 'group ordering', anchor_words: 'one swipe each' });
  assert.deepEqual(production.anchorOf({ anchor: 'the swipe' }, { anchor: 'group ordering' }), { anchor: 'the swipe', anchor_words: '' });
  assert.equal(production.anchorOf(null, {}), null);
});

// ---------------------------------------------------------------- the brand end clip in the Source
const SC = { ...SCRIPT, title: 'Group order' };
const items = svml => svml.split('<media-track:Track id="shots"')[1].split('</media-track:Track>')[0];
test('the Source plays the brand end clip after the shots and under the end card, in the footage without text too; not without one', () => {
  const plain = src.generatedSource(SC, { mascot: false, assets: '../../assets' }).svml;
  assert.doesNotMatch(plain, /end-clip/, 'no clip when none is set');
  assert.match(plain, /<time:Timeline id="program" clock=\{clock\} end="10s"\/>/);
  assert.match(plain, /<typo:Area id="end" [^>]*start="8.4s" end="10s"/);

  const clip = { src: '../assets/end-clip.mp4', duration: 3, audio: true };
  const { svml, run: runFile } = src.generatedSource(SC, { mascot: false, assets: '../../assets', endClip: clip });
  assert.match(svml, /<asset:Video id="end-clip" src="\.\.\/assets\/end-clip\.mp4"\/>/);
  assert.match(svml, /<pipeline:Normalize id="end-clip-media" source=\{end-clip\} video="primary-moving" audio="default"/);
  assert.match(items(svml), /<media-track:Item id="end-clip-item" media=\{end-clip-media\.media\} frame=\{full\} start="10s" end="13s"/, 'the last shot, on the shots track');
  assert.match(items(svml).trim().split('\n').at(-1), /end-clip-item/, 'after every generated shot');
  assert.match(svml, /<time:Timeline id="program" clock=\{clock\} end="13s"\/>/);
  assert.match(svml, /<typo:Area id="end" [^>]*start="11.4s" end="13s"/, 'the end card keeps the last 1.6 s, over the clip');
  assert.match(svml, /<typo:Area id="beat-2" [^>]*start="4s" end="8s"/, 'the beats keep their times');
  assert.match(svml, /<audio:Item id="end-clip-sound" source=\{end-clip-media\.media\} start="10s" end="13s"/, 'its own sound');
  const clean = svml.split('<film:Film id="clean-film"')[1];
  assert.match(clean, /<film:Track source=\{shots\.visual\}\/>/, 'the footage without text has the shots track, so the clip too');
  assert.match(runFile, /clean\.video/);
  assert.equal((svml.match(/<seedance:FrameVideo/g) || []).length, 2, 'the clip is not generated');
  assert.match(src.shotPrompt(SC, SC.shots[1]), /logos or phone screens/, 'the AI shots still show no phone screen');

  const silent = src.generatedSource(SC, { mascot: false, assets: '../../assets', endClip: { ...clip, audio: false } }).svml;
  assert.match(silent, /id="end-clip-media" source=\{end-clip\} video="primary-moving" audio="none"/);
  assert.doesNotMatch(silent, /end-clip-sound/);
});

test('the length: the shot list, then the clip; the clip is free, so the estimate does not change', () => {
  assert.equal(src.totalLength(SC), 10);
  assert.equal(src.totalLength(SC, { duration: 2.5 }), 12.5);
  assert.equal(endClip.seconds(3), 3);
  assert.equal(endClip.seconds(2.9999), 2.9, 'never past its last frame');
  assert.equal(endClip.seconds(3.04), 3);
  assert.equal(production.lengthOf({ kind: 'generate', duration: 10, end_clip: JSON.stringify({ duration: 3 }) }), 13);
  assert.equal(production.lengthOf({ kind: 'generate', duration: 10, end_clip: null }), 10);
  assert.equal(production.lengthOf({ kind: 'upload', duration: 7 }), 7);
  assert.equal(production.expectFor({ kind: 'generate', duration: 10, end_clip: JSON.stringify({ duration: 3 }) }, {}).duration, 13, 'the checks expect the longer video');
  const est = production.estimate(SC);
  assert.deepEqual([est.images, est.seconds], [2, 10]);
  // Whether the clip is added: the team's tick, else only for a branded piece.
  assert.equal(production.wantsEndClip({ branding: 'branded', end_clip_on: null }), true);
  assert.equal(production.wantsEndClip({ branding: 'light', end_clip_on: null }), false);
  assert.equal(production.wantsEndClip({ branding: null, end_clip_on: null }), false, 'empty is light');
  assert.equal(production.wantsEndClip({ branding: 'human', end_clip_on: 1 }), true, 'a person ticked it');
  assert.equal(production.wantsEndClip({ branding: 'branded', end_clip_on: 0 }), false, 'a person unticked it');
});

// ---------------------------------------------------------------- the upload on the Brand brain
test('the Brand brain takes the clip: mp4 or mov, 1 to 6 s, vertical; the production page says whether it is set and ticked', async () => {
  const none = (await get(`/productions/${conceptProd}`)).text;
  assert.match(none, /<p class="small muted"><b>No brand end clip yet\.<\/b> <a href="\/brand#end-clip">Set it on the Brand brain<\/a>/);
  assert.doesNotMatch(none, /nothing in this video shows the app/, 'a piece without the clip is fine');
  assert.doesNotMatch(none, /name="end_clip"/, 'no box without a clip');
  const page = (await get('/brand')).text;
  assert.match(page, /id="end-clip"><h2>Brand end clip<\/h2>/);
  assert.match(page, /Not set yet/);

  for (const [file, type, why, name] of [[wideClip, 'video/mp4', /not vertical/], [longClip, 'video/mp4', /8 s long: the clip is 1 to 6 s/],
    [shortClip, 'video/mp4', /0\.5 s long: the clip is 1 to 6 s/], [endClipFile, 'video/webm', /use mp4 or mov/, 'swipe.webm']]) {
    const before = fs.readdirSync(UPLOADS).length;
    const r = await postClip(file, type, name);
    assert.equal(r.status, 302);
    assert.match(msg(r).err || '', why);
    assert.equal(fs.readdirSync(UPLOADS).length, before, 'a refused file is deleted at once');
    assert.equal(endClip.current(), null);
  }

  const mov = await postClip(movClip, 'video/quicktime');
  assert.match(msg(mov).ok || '', /saved/);
  const first = endClip.current();
  assert.match(first.file, /^endclip-.+\.mov$/);
  const r = await postClip(endClipFile, 'video/mp4');
  assert.match(msg(r).ok || '', /saved/);
  const c = endClip.current();
  assert.deepEqual([path.extname(c.file), c.duration, c.width, c.height, c.audio, c.by], ['.mp4', 3, 360, 640, true, 1]);
  assert.ok(!fs.existsSync(path.join(UPLOADS, first.file)), 'the clip it replaces is deleted');
  assert.equal((await realFetch(`${base}/brand/end-clip`, { headers: { cookie } })).status, 200);
  assert.match((await get('/brand')).text, /<video class="kit" src="\/brand\/end-clip"/);
  const ticked = (await get(`/productions/${conceptProd}`)).text;
  assert.match(ticked, /Brand end clip:<\/b> ticked\. 3 s of the real app play after the shots, under the end card, at no charge\. The video will be 13 s\./);
  assert.match(ticked, /<input type="checkbox" name="end_clip" value="1" data-follows="branding" checked> Add the brand end clip \(3 s\)/, 'the shot list form has the box, ticked for a branded piece');
  assert.match(ticked, /<input type="hidden" name="end_clip_box" value="1">/);
  const light = (await get(`/productions/${radarProd}`)).text;
  assert.match(light, /Brand end clip:<\/b> not added\. The video will be 10 s\./, 'a light piece leaves it out by default');
  assert.match(light, /<input type="checkbox" name="end_clip" value="1" data-follows="branding"\s*> Add the brand end clip \(3 s\)/, 'its box is there, not ticked');
});

test('a generated video ends with the clip when it is ticked, and its footage keeps it, at the same estimate; its variants are as long; not ticked, no clip', async () => {
  const before = production.get(conceptProd);
  assert.equal(before.estimate_usd, production.estimate(JSON.parse(before.script)).usd, 'the estimate counts only the generated shots');
  await production.startGenerate(conceptProd, 1);
  await production.approveClips(conceptProd, 1); // the yes after the pictures (two-step.test.js)
  const p = production.get(conceptProd);
  assert.equal(p.status, 'done', p.error || '');
  assert.equal(p.cost_usd, before.estimate_usd, 'the clip costs nothing');
  assert.deepEqual(JSON.parse(p.end_clip), { file: endClip.current().file, duration: 3 });
  assert.equal(production.lengthOf(p), 13);
  const project = path.join(hypitDir, 'productions', 'engine', `p${p.id}`);
  assert.ok(fs.existsSync(path.join(project, 'assets', 'end-clip.mp4')), 'the project has its own copy of the clip');
  const svml = fs.readFileSync(path.join(project, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /<media-track:Item id="end-clip-item" [^>]*start="10s" end="13s"/);
  assert.ok(JSON.parse(p.outputs).some(o => o.kind === 'footage'), 'the footage without text is kept');
  assert.match((await get(`/productions/${p.id}`)).text, /Brand end clip:<\/b> included as the last shot, 3 s of the real app under the end card\. The video is 13 s\./);

  const [v] = await production.createVariants(p.id, { axis: 'caption', count: 1, userId: 1 });
  assert.equal(production.get(v).duration, 13, 'a variant over the footage keeps the clip at its end');
  assert.deepEqual([production.get(v).branding, production.get(v).end_clip_on], ['branded', 1], 'a variant keeps its parent\'s branding and end clip choice');

  // A light piece, its box not ticked: the clip is set, but this video does not end with it.
  await production.startGenerate(radarProd, 1);
  await production.approveClips(radarProd, 1); // the yes after the pictures (two-step.test.js)
  const plain = production.get(radarProd);
  assert.equal(plain.status, 'done', plain.error || '');
  assert.equal(plain.end_clip, null);
  assert.equal(production.lengthOf(plain), 10);
  const plainSvml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${plain.id}`, 'authors', 'main.svml'), 'utf8');
  assert.doesNotMatch(plainSvml, /end-clip/);
  assert.ok(!fs.existsSync(path.join(hypitDir, 'productions', 'engine', `p${plain.id}`, 'assets', 'end-clip.mp4')));

  const r = await realFetch(`${base}/brand/end-clip/remove`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  assert.match(msg(r).ok || '', /removed/);
  assert.equal(endClip.current(), null);
  assert.match((await get(`/productions/${p.id}`)).text, /included as the last shot/, 'a video already made keeps saying what it was made with');
});
