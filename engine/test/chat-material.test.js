// The team's material in the adaptation chat (lib/material.js, routes/radar.js, hypit-source.js layerParts): photos,
// videos and sound files sent with a message, seen by Claude, placed in its plan on top of the footage, and rendered
// over the original video, the team's own footage or AI footage, which stays underneath.
// Claude is simulated (real mode, fake answers), so the prompts can be read. Hypit is a fake runner that hands back a
// small generated MP4 (ffmpeg); the Sources it would build are read from disk.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-material-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: hypitDir, ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '',
  PUBLIC_BASE_URL: 'http://localhost:0', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

const ff = args => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const clip = path.join(dir, 'clip.mp4');
ff(['-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);
const sheet = path.join(dir, 'sheet.jpg');
ff(['-f', 'lavfi', '-i', 'testsrc=size=600x800', '-frames:v', '1', sheet]);
// The team's files: a logo with a transparent background, a landscape clip with its sound, a jingle.
const logo = path.join(dir, 'logo.png');
ff(['-f', 'lavfi', '-i', 'color=c=red@0.5:size=400x200,format=rgba', '-frames:v', '1', logo]);
const lunch = path.join(dir, 'lunch.mp4');
ff(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=900', '-t', '2', '-pix_fmt', 'yuv420p', '-shortest', lunch]);
const jingle = path.join(dir, 'jingle.mp3');
ff(['-f', 'lavfi', '-i', 'sine=frequency=600', '-t', '3', jingle]);
const note = path.join(dir, 'note.txt');
fs.writeFileSync(note, 'not a picture');

// ---------------------------------------------------------------- the fake Claude
const calls = [];
const answers = {};
const taskOf = p => (/THE SWAP TEST/.test(p) ? 'swap' : /THE TEAM'S CHAT/.test(p) ? 'chat' : 'other');
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
  const content = JSON.parse(opts.body).messages[0].content;
  const prompt = Array.isArray(content) ? content.at(-1).text : content;
  const task = taskOf(prompt);
  calls.push({ task, prompt, images: Array.isArray(content) ? content.length - 1 : 0 });
  const answer = task === 'swap' ? [...prompt.matchAll(/^(\d+)\. \[/gm)].map(m => ({ n: Number(m[1]), verdict: 'ours', anchor: 'swipe' })) : answers[task];
  return new Response(JSON.stringify({ content: [{ type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }],
    stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
};
const callsOf = task => calls.filter(c => c.task === task);

const db = await import('../lib/db.js');
const { one, all, run } = db;
const { UPLOAD_DIR } = await import('../lib/config.js');
const adapt = await import('../lib/adapt.js');
const material = await import('../lib/material.js');
const production = await import('../lib/production.js');
const hypitSource = await import('../lib/hypit-source.js');
const { PACK_DIR } = await import('../lib/videopack.js');
const { createApp } = await import('../server.js');

production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_mat_1'); return 'bld_mat_1'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

const ANALYSIS = {
  format_name: 'The hate-comment spiral', format_definition: 'One comment, a long dramatic reaction.', mechanics: 'A tiny trigger, a huge reaction.',
  video_summary: 'A creator reads one comment and collapses.', hook: { visual: 'a face', verbal: '', on_screen_text: 'me after one hate comment', why: 'relatable' },
  structure: [{ t: '0-2s', block: 'hook', what: 'reads the comment', job: 'stop the scroll' }, { t: '2-8s', block: 'payoff', what: 'lies on the floor', job: 'release' }],
  keep: 'the trigger', avoid: 'the face', weak_points: [], adaptations: [], fit_score: 4, basis: 'frames', kb_refs: [], anatomy: {},
};
const PACK = { version: 1, source: 'download', platform: 'tiktok', duration: 7.2, width: 720, height: 1280, cuts: 1, cut_times: [2], avg_shot_s: 3.6,
  music: { verdict: 'music only' }, lufs: -14, speech: null, stats: { music: 'original sound - sydney' }, sheets: { stamps: [0.3, 1, 2, 3], hook: 'sheet.jpg', timeline: [] }, errors: [] };
const itemId = Number(run(`INSERT INTO radar_items (url, platform, territory, mechanism, why, signal, analysis, analysis_status, analysis_mode, pack, author_name)
  VALUES ('https://www.tiktok.com/@a/video/1', 'tiktok', 'Indecision: what do we eat?', 'Absurd escalation', 'us choosing dinner', 'save', ?, 'done', 'claude', ?, '@sydney')`,
JSON.stringify(ANALYSIS), JSON.stringify(PACK)).lastInsertRowid);
fs.mkdirSync(path.join(PACK_DIR, String(itemId)), { recursive: true });
fs.copyFileSync(sheet, path.join(PACK_DIR, String(itemId), 'sheet.jpg'));

const PLAN = {
  title: 'Logo and lunch on the spiral', idea: 'their clip, our logo and our lunch on top', anchor: 'the swipe', anchor_words: 'swipe',
  funnel: 'TOFU', use: 'organic', format: 'video', route: 'original',
  beats: [{ t: '0-2s', role: 'hook', ours: 'her reaction, as it is', on_screen: 'pov: the group chat says anything' }, { t: '2-8s', role: 'payoff', ours: 'her reaction, our lunch on top', on_screen: '' }],
  hook: 'pov: the group chat says anything', caption: 'c', cta: '', pacing: { duration_s: 8, cuts: 1, words_per_second: 0 },
  sound: { kind: 'ambience', name: 'her own sound', note: 'kept' }, film_list: [], mascot: false, why: 'w', risk: 'Test only: her clip needs her permission.',
  media: [{ ref: 'm1', start: 0, end: 8, position: 'top-right', size: 'small' },
    { ref: 'M2', start: 2, end: 6, position: 'bottom-left', size: 'medium', sound: true, volume: 'low', note: 'our lunch' },
    { ref: 'M3', start: 1, from_s: 0.5, volume: 'high', position: 'center' },
    { ref: 'M9', start: 0, end: 2, position: 'center' }],
};

// ---------------------------------------------------------------- the app
let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, type: r.headers.get('content-type'), text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const say = (text, files = [], uid = 1) => {
  const fd = new FormData();
  fd.append('text', text);
  for (const [file, type] of files) fd.append('files', new Blob([fs.readFileSync(file)], { type }), path.basename(file));
  return fetch(`${base}/radar/${itemId}/chat`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid] }, body: fd });
};
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const item = () => one('SELECT * FROM radar_items WHERE id = ?', itemId);
const leftovers = () => fs.readdirSync(UPLOAD_DIR).filter(f => f.startsWith('mat-') && !all('SELECT file FROM adapt_files').some(r => r.file === f));

test('the chat takes photos, videos and sound; Claude sees them and places them on top; the page shows them', async () => {
  const page0 = (await get(`/radar/${itemId}`)).text;
  assert.match(page0, /<form method="post" action="\/radar\/\d+\/chat" class="stack chat-form" enctype="multipart\/form-data">/);
  assert.match(page0, /<input type="file" name="files" multiple accept="image\/jpeg,image\/png,image\/webp,video\/mp4,video\/quicktime,video\/webm,audio\/\*,\.mp3,\.m4a,\.wav,\.aac"/);
  assert.match(page0, /puts them on top of the footage where you say/);

  answers.chat = { reply: 'Your logo top right the whole time, the lunch clip bottom left, the jingle over her sound.', plan: PLAN, needs: [] };
  const r = await say('put the logo top right, our lunch clip bottom left with its sound low, the jingle loud, on her exact video',
    [[logo, 'image/png'], [lunch, 'video/mp4'], [jingle, 'audio/mpeg']]);
  assert.equal(new URL(r.headers.get('location'), base).hash, '#chat', msg(r));
  await until(() => item().chat_status === 'done');

  const files = material.forItem(itemId);
  assert.deepEqual(files.map(f => [f.ref, f.kind, f.name]), [['M1', 'photo', 'logo.png'], ['M2', 'video', 'lunch.mp4'], ['M3', 'audio', 'jingle.mp3']]);
  assert.deepEqual(files[0].meta, { width: 400, height: 200, alpha: true });
  assert.deepEqual([files[1].meta.width, files[1].meta.height, files[1].meta.duration, files[1].meta.audio], [640, 360, 2, true]);
  assert.equal(files[2].meta.duration, 3);
  const [user] = adapt.messages(itemId);
  assert.deepEqual(user.files.map(f => f.ref), ['M1', 'M2', 'M3'], 'the files belong to their message');

  const c = callsOf('chat').at(-1);
  assert.equal(c.images, 3, 'the video\'s contact sheet, then the logo and six frames of the clip; no image for a sound');
  assert.match(c.prompt, /\(attached with this message: M1 \(photo, "logo\.png"\), M2 \(video, "lunch\.mp4"\), M3 \(audio, "jingle\.mp3"\)\)/);
  assert.match(c.prompt, /THE TEAM'S FILES, numbered M1, M2… \("attached with this message" in the chat says which came when/);
  assert.match(c.prompt, /- M1 · photo · 400×200 · transparent background \(a logo or sticker\) · "logo\.png" \(attached image 2\)/);
  assert.match(c.prompt, /- M2 · video · 2 s, with sound · 640×360 · "lunch\.mp4" \(attached image 3: six frames of it\)/);
  assert.match(c.prompt, /- M3 · audio · 3 s · "jingle\.mp3"$/m);
  assert.match(c.prompt, /A sound file mixes over the original's own sound; nothing ever removes the picture underneath/);
  assert.match(c.prompt, /media \(what goes on top of the picture, in order, the last drawn on top: an array of items, each either\n {2}a file: \{ref \("M1"…\), over or box,/);
  assert.match(c.prompt, /or words: \{text \(exactly as they appear\), over or box, start, end, color/);

  const answer = adapt.messages(itemId).at(-1);
  assert.deepEqual(answer.plan.media, [
    { ref: 'M1', kind: 'photo', name: 'logo.png', start: 0, end: 8, box: null, position: 'top-right', size: 'small', style: 'plain', from_s: 0, sound: false, volume: 'normal', note: '' },
    { ref: 'M2', kind: 'video', name: 'lunch.mp4', start: 2, end: 6, box: null, position: 'bottom-left', size: 'medium', style: 'card', from_s: 0, sound: true, volume: 'low', note: 'our lunch' },
    { ref: 'M3', kind: 'audio', name: 'jingle.mp3', start: 1, end: null, box: null, position: 'center', size: 'medium', style: 'card', from_s: 0.5, sound: true, volume: 'high', note: '' },
  ], 'known files only, by their number; a logo with transparency is plain; a sound is always heard');

  const page = (await get(`/radar/${itemId}`)).text;
  const src = f => `/radar/${itemId}/material/${f.file}`;
  assert.ok(page.includes(`<img src="${src(files[0])}" alt="M1: logo.png"`));
  assert.ok(page.includes(`<video src="${src(files[1])}" controls`));
  assert.ok(page.includes(`<audio src="${src(files[2])}" controls`));
  assert.match(page, /<span class="pill">M2<\/span> <span class="muted">video · 2 s · lunch\.mp4<\/span>/);
  assert.match(page, /<h4>On top of the picture<\/h4><ul class="plain media-list small"><li><span class="pill">M1<\/span> photo <span class="muted">"logo\.png"<\/span>\s+· 0–8 s · top right, small, plain/);
  assert.match(page, /bottom left, medium, its sound low/);
  assert.match(page, /M3<\/span> audio[\s\S]*?· 1\+ s · sound, high · from 0\.5 s of the file/);

  const f = await get(src(files[0]));
  assert.deepEqual([f.status, f.type], [200, 'image/png']);
  assert.equal((await get(`/radar/${itemId}/material/mat-nothere.png`)).status, 404);
  assert.equal((await get(`/radar/${itemId}/material/..%2F..%2Fengine.db`)).status, 404);
});

test('a file that is not a photo, a video or a sound is refused, and nothing is kept', async () => {
  const before = adapt.messages(itemId).length;
  const bad = await say('use this', [[note, 'text/plain']]);
  assert.match(msg(bad), /note\.txt: send a photo \(JPG, PNG, WebP\), a video \(MP4, MOV, WebM\) or a sound/);
  const fake = await say('use this', [[note, 'image/png']]);
  assert.match(msg(fake), /^note\.txt: it is not a JPG, PNG or WebP picture\.$/, 'a file that says it is a photo is opened first');
  const many = await say('all of them', [[logo, 'image/png'], [logo, 'image/png'], [logo, 'image/png'], [logo, 'image/png'], [logo, 'image/png']]);
  assert.match(msg(many), /at most 4 files/);
  run(`UPDATE radar_items SET chat_status = 'pending' WHERE id = ?`, itemId);
  assert.match(msg(await say('again', [[logo, 'image/png']])), /still answering/);
  run(`UPDATE radar_items SET chat_status = 'done' WHERE id = ?`, itemId);
  assert.equal(adapt.messages(itemId).length, before, 'no message stored');
  assert.equal(material.forItem(itemId).length, 3);
  assert.deepEqual(leftovers(), [], 'no file left behind');
  // Text alone still works as before.
  answers.chat = { reply: 'No change.', plan: null, needs: [] };
  await post(`/radar/${itemId}/chat`, { text: 'just a question' });
  await until(() => item().chat_status === 'done' && adapt.messages(itemId).length === before + 2);
});

test('made from the original video: the files go on top, timed to its length; the footage, its sound and the words stay', async () => {
  const answer = adapt.messages(itemId).find(m => m.plan?.media);
  const saved = await post(`/radar/${itemId}/chat/${answer.id}/save`);
  const n = Number(/adaptation (\d+)/.exec(msg(saved))[1]) - 1;
  production.setOriginalSource(async (it, tmp) => {
    const v = path.join(tmp, 'video.mp4');
    ff(['-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=300', '-t', '7.2', '-pix_fmt', 'yuv420p', '-shortest', v]);
    return { video: v, watermark: false };
  });
  const r = await post(`/radar/${itemId}/adaptations/${n}/original`);
  const pid = Number(r.headers.get('location').split('/').pop());
  await until(() => ['done', 'error'].includes(production.get(pid).status));
  const p = production.get(pid);
  assert.equal(p.status, 'done', p.error || '');
  production.setOriginalSource(null);

  // The plan was timed for 8 s; the video is 7.2 s: every time × 0.9. A clip or a sound stops when it runs out.
  const layers = JSON.parse(p.layers);
  assert.deepEqual(layers.map(l => [l.ref, l.kind, l.start, l.end, l.from, l.position, l.size, l.style, l.sound, l.gain]), [
    ['M1', 'photo', 0, 7.2, 0, 'top-right', 'small', 'plain', false, 0],
    ['M2', 'video', 1.8, 3.8, 0, 'bottom-left', 'medium', 'card', true, 0.35],
    ['M3', 'audio', 0.9, 3.4, 0.5, 'center', 'medium', 'card', true, 1],
  ]);
  const project = path.join(hypitDir, 'productions', 'engine', `p${pid}`);
  assert.deepEqual(fs.readdirSync(path.join(project, 'assets')).sort(), ['layer-1.png', 'layer-2.mp4', 'layer-3.mp3', 'upload.mp4']);
  const svml = fs.readFileSync(path.join(project, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /<import as="audio" from="@hypit\/audio-track@1"\/>/);
  assert.match(svml, /<media-track:Item id="upload-item" media=\{upload-media\.media\} frame=\{full\} start="0s" end="7\.2s" appearance=\{look\.media\.cover\} source-audio="content"\/>/, 'the footage stays, with its sound');
  assert.match(svml, /<asset:Image id="layer-1" src="\.\.\/assets\/layer-1\.png"\/>\n {2}<space:Extent id="layer-1-extent" width="400" height="200"\/>/);
  assert.match(svml, /<space:Frame id="layer-1-frame" within=\{vertical\} left="50%" top="11%" right="86%" bottom="21\.1%"\/>/, 'top right, clear of TikTok\'s header and buttons');
  assert.match(svml, /<media-track:Item id="layer-1-item" image=\{layer-1\} extent=\{layer-1-extent\} frame=\{layer-1-frame\} start="0s" end="7\.2s" appearance=\{look\.media\.layer-plain\}\/>/);
  assert.match(svml, /<pipeline:Normalize id="layer-2-media" source=\{layer-2\} video="primary-moving" audio="default"/);
  assert.match(svml, /<media-track:Item id="layer-2-item" media=\{layer-2-media\.media\} frame=\{layer-2-frame\} start="1\.8s" end="3\.8s" appearance=\{look\.media\.layer-card-tiktok-classic\}\/>/, 'a card with a white border, not the brand\'s cream');
  assert.match(svml, /<audio:Item id="layer-2-sound" source=\{layer-2-media\.media\} start="1\.8s" end="3\.8s" playback="once" gain="0\.35" fade-in/);
  assert.match(svml, /<pipeline:Normalize id="layer-3-media" source=\{layer-3\} video="none" audio="default" span-authority="audio" clock=\{clock\}\/>/);
  assert.match(svml, /<audio:Item id="layer-3-sound" source=\{layer-3-media\.media\} start="0\.9s" end="3\.4s" playback="once" gain="1" trim-start="0\.5s" trim-end="3s"/);
  assert.doesNotMatch(svml, /layer-3-item/, 'a sound has no picture');
  assert.match(svml, /<film:Track source=\{shots\.visual\}\/>\n {4}<film:Track source=\{layers\.visual\}\/>\n {4}<film:Track source=\{shots\.audio\}\/>\n {4}<film:Track source=\{layer-sound\.audio\}\/>\n {4}<film:Track source=\{words\.track\}\/>/);
  assert.ok(svml.indexOf('id="layers"') < svml.indexOf('<typo:Track id="words"'), 'the words come after the material');
  const recipes = fs.readFileSync(path.join(project, 'recipes.svs'), 'utf8');
  assert.match(recipes, /media\.layer-card-tiktok-classic \{ stack-order: 20;[^}]*clip: rounded; radius: 28; border-width: 6; border-color: #FFFFFF;/);
  assert.match(recipes, /text\.beat \{ stack-order: 50;/, 'the words draw above the material');

  const page = (await get(`/productions/${pid}`)).text;
  assert.match(page, /<h2>Your material on top<\/h2>/);
  assert.match(page, /M2<\/span> video[\s\S]*?· 1\.8–3\.8 s · bottom left, medium, its sound low/);

  // A variant of it keeps the material on the same footage.
  const [vid] = await production.createVariants(pid, { axis: 'caption', count: 1 });
  assert.equal(production.get(vid).layers, p.layers);
  run('DELETE FROM productions WHERE id = ?', vid);
});

test('the layers: frames keep the file\'s proportions, out of TikTok\'s buttons; a full-frame cut-in; AI footage takes them in both renders', () => {
  const at = (position, size, width, height) => hypitSource.layerFrame({ position, size, width, height });
  assert.deepEqual(at('full', 'small', 640, 360), { left: 0, top: 0, right: 100, bottom: 100 });
  assert.deepEqual(at('bottom-right', 'medium', 640, 360), { left: 34, top: 59.5, right: 86, bottom: 76 });
  assert.deepEqual(at('center', 'large', 1080, 1920), { left: 29, top: 35, right: 71, bottom: 77 }, 'a tall file is held to 42% of the height');
  assert.deepEqual(at('top-left', 'small', 0, 0), { left: 6, top: 11, right: 42, bottom: 31.3 }, 'no size known: square, below TikTok\'s header');
  const trim = hypitSource.layerParts([{ kind: 'video', src: 'x.mp4', width: 640, height: 360, start: 1, end: 3, from: 2, position: 'full', size: 'small', style: 'card', sound: false }]);
  assert.match(trim.svml, /frame=\{layer-1-frame\} start="1s" end="3s" appearance=\{look\.media\.layer-1\}\/>/, 'Hypit takes a picture\'s trim in its Recipe');
  assert.deepEqual(trim.recipes, ['media.layer-1 { stack-order: 10; fit: cover; frame-x: 0.5; frame-y: 0.5; content-x: 0.5; content-y: 0.5; trim-start: 60; trim-end: 120; }']);
  assert.match(hypitSource.recipes({ width: 1080, extra: trim.recipes }), /media\.layer-plain \{[^}]*\}\n[\s\S]*  media\.layer-1 \{ stack-order: 10;[^}]*trim-end: 120; \}\n<\/sheet>/);
  assert.match(trim.svml, /audio="none"/, 'a muted clip brings no sound');
  assert.equal(trim.sound, false);
  assert.equal(hypitSource.layerParts([]), null);

  const script = { title: 't', duration: 8, beats: [{ start: 0.2, end: 2, text: 'x' }], cta: 'just eat.', locked: { cast: [], scene: {}, food: [] },
    shots: [{ start: 0, end: 8, uses: [], prompt: 'p', opening: 'o', camera: 'c', emotion: 'e', action: 'a' }] };
  const layers = [{ ref: 'M1', kind: 'photo', src: '../assets/layer-1.png', width: 400, height: 200, start: 0, end: 8, from: 0, position: 'top-right', size: 'small', style: 'plain', sound: false },
    { ref: 'M3', kind: 'audio', src: '../assets/layer-2.mp3', start: 1, end: 3, from: 0, sound: true, gain: 0.7 }];
  const { svml } = hypitSource.generatedSource(script, { mascot: false, assets: 'a', layers });
  const film = id => svml.slice(svml.indexOf(`<film:Film id="${id}"`), svml.indexOf('</film:Film>', svml.indexOf(`<film:Film id="${id}"`)));
  for (const id of ['main', 'clean-film']) {
    assert.match(film(id), /source=\{layers\.visual\}/, `${id}: the pictures`);
    assert.match(film(id), /source=\{layer-sound\.audio\}/, `${id}: the sound`);
  }
  assert.doesNotMatch(film('clean-film'), /words\.track/);
  assert.ok(svml.indexOf('<time:Clock') < svml.indexOf('id="layer-1"'), 'after the clock and the canvas');
});

// Alina's request on Radar #72 (5 Oct 2026): her photo over the player's photo in the chart, the top label replaced, as
// one picture with the original's sound, made from the chat in one click.
test('a picture with the original sound: the photo covers the one in the frame, the words are replaced, made in one click', async () => {
  fs.copyFileSync(sheet, path.join(PACK_DIR, String(itemId), material.GRID_FILE));
  const regions = [{ id: 'R1', kind: 'picture', box: { x: 19.4, y: 11.7, w: 26.4, h: 26 }, ink: null, bg: '#FEFEFE' },
    { id: 'R2', kind: 'words or lines', box: { x: 46.8, y: 19, w: 47.7, h: 5.5 }, ink: '#020202', bg: '#FEFEFE' }];
  fs.writeFileSync(path.join(PACK_DIR, String(itemId), 'grid.json'), JSON.stringify({ t: 3, regions }));
  answers.chat = {
    reply: 'Done: your photo replaces the player, the top spike now says it. Risk: using her likeness needs her permission. It stays one picture.',
    plan: { ...PLAN, title: 'Event of life, FeedMe on top', media: [], still_at: 2.5,
      beats: [{ t: '0-8s', role: 'hook', ours: 'the chart, all at once', on_screen: '' }],
      media: [{ ref: 'M4', over: 'R1', style: 'plain', note: 'over the player' },
        { text: 'YOU FINDING ABOUT THE FEEDME APP', over: ['r2'], align: 'left', note: 'the new top label' }] },
    needs: [{ kind: 'confirm', item: 'Is M4 a team member? Confirm we can use their likeness in a brand post.' }, { kind: 'send', item: 'the logo file' }],
  };
  const sent = await say("take this photo and place it on top of the screen next to ''you finding about the FeedMe App'', just a picture with the same sound", [[lunch.replace('lunch.mp4', 'sheet.jpg'), 'image/jpeg']]);
  assert.equal(new URL(sent.headers.get('location'), base).hash, '#chat', msg(sent));
  await until(() => item().chat_status === 'done');
  const c = callsOf('chat').at(-1);
  assert.equal(c.images, 5, 'the contact sheet, the logo, the clip, the new photo, then the grid frame');
  assert.match(c.prompt, /The grid frame: the LAST attached image is the original at 3 s exactly as the video's 9:16 frame, with lines every 5%/);
  assert.match(c.prompt, /The green boxes R1, R2… are the things the platform found in the picture, measured exactly:\n {2}R1 · picture · 19\.4-45\.8% across, 11\.7-37\.7% down\n {2}R2 · words or lines · 46\.8-94\.5% across, 19-24\.5% down · #020202 on #FEFEFE/);
  const answer = adapt.messages(itemId).at(-1);
  assert.equal(answer.plan.still_at, 2.5);
  assert.deepEqual(answer.plan.media[0].box, { x: 18.8, y: 11.1, w: 27.6, h: 27.2 }, 'the found box, a little larger');
  assert.deepEqual(answer.plan.media[1], { kind: 'text', text: 'YOU FINDING ABOUT THE FEEDME APP', start: 0, end: null, box: { x: 46.2, y: 18.4, w: 48.9, h: 6.7 }, over: ['R2'],
    position: 'center', size: 'medium', color: '#020202', bg: '#FEFEFE', align: 'left', outline: false, note: 'the new top label' }, 'the old words\' own colours');

  let page = (await get(`/radar/${itemId}`)).text;
  assert.match(page, /<span class="pill ok">a picture, with the original's sound<\/span>/);
  assert.match(page, /<b>Picture:<\/b> the original frozen at 2\.5 s/);
  assert.match(page, /<span class="pill">Words<\/span> <b>YOU FINDING ABOUT THE FEEDME APP<\/b> · 0\+ s · over R2 of the picture, over a #FEFEFE box/);
  assert.ok(page.includes(`action="/radar/${itemId}/chat/${answer.id}/make"><button class="primary">Make it now</button>`));

  production.setOriginalSource(async (it, tmp) => {
    const v = path.join(tmp, 'video.mp4');
    // A white template with black words where R2 is (canvas 46.8-94.5% across, 19-24.5% down: 168-340, 121-157 here).
    // And a dark photo where R1 is (18.8-46.4% across, 11.1-38.3% down: 67-167, 71-245).
    ff(['-f', 'lavfi', '-i', 'color=c=white:s=360x640:r=30', '-f', 'lavfi', '-i', 'sine=frequency=300', '-t', '7.2', '-vf', 'drawbox=x=170:y=124:w=168:h=30:c=black:t=fill,drawbox=x=75:y=80:w=80:h=150:c=0x203060:t=fill',
      '-pix_fmt', 'yuv420p', '-shortest', v]);
    return { video: v, watermark: false };
  });
  const r = await post(`/radar/${itemId}/chat/${answer.id}/make`);
  assert.equal(new URL(r.headers.get('location'), base).hash, `#msg-${answer.id}`, msg(r));
  assert.match(msg(r), /Making it now/);
  const p0 = production.forItem(itemId)[0];
  await until(() => ['done', 'error'].includes(production.get(p0.id).status), 20000);
  const p = production.get(p0.id);
  assert.equal(p.status, 'done', p.error || '');
  production.setOriginalSource(null);
  assert.equal(adapt.messages(itemId).at(-1).saved_as, p.adaptation, 'saved as an adaptation on the way');

  const meta = JSON.parse(p.upload_meta);
  assert.deepEqual([meta.still, meta.audio, meta.duration, meta.erased], [2.5, true, 7.2, true], 'the frame at 2.5 s, held 7.2 s, over the original sound');
  // The old words are painted out in the frame itself, in the colour around them (canvas 763,418 is 254,139 in the 360×640 source).
  const pixel = [...execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', path.join(UPLOAD_DIR, p.upload), '-frames:v', '1', '-vf', 'crop=2:2:254:138,format=rgb24', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'])];
  assert.ok(pixel.every(v => v >= 240), `painted out: ${pixel}`);
  const under = [...execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', path.join(UPLOAD_DIR, p.upload), '-frames:v', '1', '-vf', 'crop=2:2:110:150,format=rgb24', '-f', 'rawvideo', 'pipe:1'])];
  assert.ok(under.every(v => v >= 240), `the photo it replaces is painted out too: ${under}`);
  assert.deepEqual(JSON.parse(p.outputs).map(o => o.label).filter(l => l !== 'Contact sheet'), ['Video 9:16', 'Static 9:16']);
  assert.deepEqual(JSON.parse(p.overlay).beats, [], 'the words are placed in the picture, not as a top caption');
  assert.deepEqual(JSON.parse(p.qa).videos[JSON.parse(p.outputs)[0].file].checks.find(c => c.name === 'Movement'), { name: 'Movement', status: 'pass', note: 'a still picture, as planned' });
  const layers = JSON.parse(p.layers);
  assert.deepEqual(layers.map(l => [l.kind, l.start, l.end]), [['photo', 0, 7.2], ['text', 0, 7.2]], 'a picture shows everything at once');
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${p.id}`, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /<space:Frame id="layer-1-frame" within=\{vertical\} left="18\.8%" top="11\.1%" right="46\.4%" bottom="38\.3%"\/>/, 'exactly over the photo in the frame');
  assert.match(svml, /<media-track:Item id="layer-1-item" image=\{layer-1\} extent=\{layer-1-extent\} frame=\{layer-1-frame\} start="0s" end="7\.2s" appearance=\{look\.media\.layer-fit\}\/>/, 'the photo shows whole in the place it takes');
  assert.doesNotMatch(svml, /layer-2-bg/, 'no box over the video: the frame is clean already');
  assert.match(svml, /<asset:Font id="layer-font" src="[^"]*\/fonts\/TikTokSans-Bold\.ttf" weight="700" style="normal"\/>/, 'the native typeface, not Barlow');
  assert.doesNotMatch(svml, /BarlowCondensed/);
  assert.match(svml, /<typo:Style id="layer-2-style" recipe=\{look\.text\.layer-2\} font=\{layer-font\}>\n {4}<typo:Fill color="#020202"\/>/);
  assert.match(svml, /<typo:Area id="layer-2-words" placement=\{layer-2-frame\} style=\{layer-2-style\} start="0s" end="7\.2s"><typo:P>YOU FINDING ABOUT<typo:Break\/>THE FEEDME APP<\/typo:P><\/typo:Area>/, 'as big as the box allows, broken at a space');
  assert.match(svml, /<film:Track source=\{layers\.visual\}\/>\n {4}<film:Track source=\{layer-words\.track\}\/>\n {4}<film:Track source=\{shots\.audio\}\/>/);
  assert.doesNotMatch(svml, /source=\{words\.track\}|typo:Track id="words"/, 'no top caption');
  const recipes = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${p.id}`, 'recipes.svs'), 'utf8');
  assert.match(recipes, /text\.layer-2 \{ stack-order: 45; size: \d+; weight: 700; line-height: 1\.08; tracking: 0; align: start;/);
  assert.match(recipes, /media\.layer-patch \{ stack-order: 30; fit: stretch;/);
  assert.match(recipes, /media\.layer-fit \{ stack-order: 35; fit: contain;/);
  assert.deepEqual(JSON.parse(p.layers).map(l => [l.kind, Boolean(l.cleared)]), [['photo', true], ['text', false]]);

  page = (await get(`/radar/${itemId}`)).text;
  const from = page.indexOf(`id="msg-${answer.id}"`);
  const msgHtml = page.slice(from, page.indexOf('</ol>', from));
  assert.match(msgHtml, new RegExp(`<a href="/productions/${p.id}">#${p.id} · The original video</a>`), 'the result shows under the message');
  assert.match(msgHtml, new RegExp(`<video src="/productions/${p.id}/file/0" controls`));
  assert.match(msgHtml, /<img src="\/productions\/\d+\/file\/1" alt="The picture"/);
  assert.match(msgHtml, />Make it again<\/button>/);
});

test('the regions of a picture: a photo block and its label found by colour; bars across the frame left out', () => {
  const frame = path.join(dir, 'template.png');
  ff(['-f', 'lavfi', '-i', 'color=c=white:s=1080x1920', '-frames:v', '1', '-vf',
    ['drawbox=x=0:y=0:w=1080:h=150:c=black:t=fill', 'drawbox=x=210:y=225:w=285:h=500:c=0x2050C0:t=fill',
      ...[0, 1, 2, 3].map(k => `drawbox=x=${505 + k * 120}:y=365:w=110:h=50:c=black:t=fill`), 'drawbox=x=505:y=425:w=300:h=45:c=black:t=fill'].join(','), frame]);
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', frame, '-vf', 'scale=216:384:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 8 * 1024 * 1024 });
  const found = material.findRegions(raw, 216, 384);
  assert.deepEqual(found.map(r => [r.id, r.kind]), [['R1', 'picture'], ['R2', 'words or lines']], 'the black bar across the top is no thing');
  assert.deepEqual(found[0].box, { x: 19.4, y: 11.7, w: 26.4, h: 26 });
  assert.deepEqual([found[1].box.x, found[1].box.y, found[1].ink], [46.8, 19, '#000000'], 'words of a line and two lines become one label');
  assert.match(found[1].bg, /^#F[D-F]F[D-F]F[D-F]$/, 'on white (as ffmpeg draws it)');
  assert.match(material.gridHtml('frame.jpg', found), /<rect x="19\.4%" y="11\.7%" width="26\.4%" height="26%" fill="none" stroke="#00C853"/);
});

test('a file placed over something in the picture is used once: a second copy elsewhere is dropped', async () => {
  const c = await import('../lib/claude.js');
  const over = { ref: 'M2', kind: 'photo', over: ['R1'], box: { x: 18.8, y: 11.1, w: 27.6, h: 27.2 }, start: 0, end: 9.1 };
  const card = { ref: 'M2', kind: 'photo', box: { x: 46, y: 12, w: 20, h: null }, start: 0, end: 9.1 };
  const words = { kind: 'text', text: 'you finding about the FeedMe App', over: ['R2'], box: { x: 46.2, y: 18.4, w: 48.9, h: 6.7 }, start: 0, end: 9.1 };
  const other = { ref: 'M1', kind: 'photo', box: { x: 5, y: 60, w: 20 }, start: 0, end: 3 };
  assert.deepEqual(c.oneCopy([words, over, card, other]), [words, over, other], 'Radar #72: the card copy goes, the rest stays');
  assert.deepEqual(c.oneCopy([card, { ...card, start: 5 }]), [card, { ...card, start: 5 }], 'two copies the team placed freely both stay');
  const cleaned = c.cleanMedia([{ ref: 'M1', over: 'R1' }, { ref: 'M1', box: { x: 50, y: 10, w: 20 } }],
    [{ ref: 'M1', kind: 'photo', name: 'a.jpg', meta: {} }], [{ id: 'R1', kind: 'picture', box: { x: 10, y: 10, w: 20, h: 20 }, ink: null, bg: '#FFFFFF' }]);
  assert.deepEqual(cleaned.map(x => x.over || null), [['R1']], 'and when a plan is cleaned');
});

test('deleting the save removes its material', async () => {
  const files = material.forItem(itemId).map(f => path.join(UPLOAD_DIR, f.file));
  assert.ok(files.every(f => fs.existsSync(f)));
  for (const p of production.forItem(itemId)) run('DELETE FROM productions WHERE id = ?', p.id);
  await post(`/radar/${itemId}/delete`);
  assert.ok(files.every(f => !fs.existsSync(f)));
  assert.equal(one('SELECT COUNT(*) AS n FROM adapt_files WHERE radar_item_id = ?', itemId).n, 0);
});
