// The font kit (production plan, step 1.8; lib/text-looks.js): TikTok's in-app styles, Instagram's 14, the presets from
// Dumitru's GRWM examples and the brand look, each with its face, its licence and a one-key shortcut; TikTok's backgrounds;
// colour emoji in Noto Color Emoji; the same look in the video Sources (Hypit), the carousels and the statics (Chrome); and
// POST /productions/:id/look, which saves a choice and renders again here, free. Nothing is paid: Hypit is a fake runner.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-fontkit-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '',
  TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});
fs.mkdirSync(path.join(dir, 'hypit'), { recursive: true });
fs.writeFileSync(path.join(dir, 'hypit', 'hypit.runtime.json'), '{}');

const looks = await import('../lib/text-looks.js');
const { WIDTHS } = await import('../lib/font-widths.js');
const src = await import('../lib/hypit-source.js');
const carousel = await import('../lib/carousel.js');
const statics = await import('../lib/statics.js');
const production = await import('../lib/production.js');
const { run, json } = await import('../lib/db.js');
const { ROOT } = await import('../lib/config.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { createApp } = await import('../server.js');

const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);
const builds = [];
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => { builds.push(runFile); onBuild('bld_look_1'); return 'bld_look_1'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const page = async u => (await fetch(base + u, { headers: { cookie } })).text();
const pick = (id, body) => fetch(`${base}/productions/${id}/look`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
const settle = async id => { for (let i = 0; i < 100 && ['running', 'writing'].includes(production.get(id).status); i++) await new Promise(r => setTimeout(r, 50)); };

test('the registry: TikTok\'s five styles, Instagram\'s 14, three GRWM presets and the brand look, each with its face, licence and key', () => {
  const all = Object.values(looks.LOOKS);
  const tiktok = all.filter(L => L.group === 'tiktok').map(L => L.label);
  for (const s of ['Classic', 'Typewriter', 'Handwriting', 'Neon', 'Serif']) assert.ok(tiktok.includes(`TikTok ${s}`), s);
  const ig = all.filter(L => L.group === 'instagram').map(L => L.label.replace('Instagram ', ''));
  assert.deepEqual(ig.sort(), ['Bubble', 'Classic', 'Deco', 'Directional', 'Editor', 'Elegant', 'Literature', 'Meme', 'Modern', 'Poster', 'Signature', 'Squeeze', 'Strong', 'Typewriter']);
  assert.deepEqual(all.filter(L => L.preset).map(L => L.id), ['tiktok-classic', 'grwm-serif-shadow', 'thin-serif', 'pink-outline']);
  assert.equal(looks.LOOKS.brand.group, 'brand');
  assert.equal(looks.LOOKS.brand.beat.face, 'display', 'the brand look stays Lilita One');
  const keys = all.map(L => L.key);
  assert.equal(new Set(keys).size, keys.length, 'one key per look');
  for (const L of all) {
    assert.match(L.key, /^[0-9a-z]$/, `${L.id}: one key`);
    assert.ok(L.id && L.label && L.fill && 'stroke' in L && 'box' in L && 'shadow' in L, L.id);
    assert.ok(L.why, `${L.id} says why its face is the closest`);
    for (const part of ['beat', 'caption', 'end', 'spoken', 'slide']) assert.ok(looks.FACES[L[part].face], `${L.id}.${part}`);
  }
  assert.equal(looks.KEYS['1'], 'tiktok-classic');
  assert.equal(looks.KEYS['0'], 'brand');
  assert.equal(looks.KEYS.l, 'ig-literature');
  const picker = looks.pickerLooks();
  assert.equal(picker.length, all.length);
  assert.deepEqual(Object.keys(picker[0]), ['id', 'label', 'group', 'key', 'preset', 'font', 'fill', 'stroke', 'box', 'shadow', 'glow', 'licence']);
  assert.deepEqual(Object.keys(picker[0].font), ['family', 'file', 'weight', 'style']);
  assert.equal(picker.find(x => x.id === 'tiktok-handwriting').font.axes.wght, 700);
});

test('every face is a file in public/fonts, with its licence next to it, a width table, @font-face in fonts.css, and a copy in Hypit', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'fonts.css'), 'utf8');
  for (const [id, f] of Object.entries(looks.FACES)) {
    assert.ok(fs.statSync(f.file).size > 20000, `${id}: ${f.name}`);
    assert.match(fs.readFileSync(path.join(ROOT, 'public', 'fonts', f.licence), 'utf8'), /SIL Open Font License, Version 1\.1/, `${id}: ${f.licence}`);
    assert.ok(css.includes(`src:url('/static/fonts/${f.name}')`), `${id} in fonts.css`);
    if (!['display', 'reading', 'emoji'].includes(id)) assert.ok(WIDTHS[f.name]?.ascii.length === 95, `${id}: widths`);
    assert.ok(looks.FONT_FILES.some(x => x.name === f.name), `${id} copied to Hypit`);
  }
  // Dancing Script reserves its name for unmodified files: its file is the original variable one.
  assert.ok(looks.FACES.handwriting.axes && /Reserved Font Name 'Dancing Script'/.test(fs.readFileSync(path.join(ROOT, 'public', 'fonts', 'DancingScript-OFL.txt'), 'utf8')));
  assert.ok(looks.FACES.emoji.name.endsWith('.woff2'));
  production.ensureFonts();
  for (const f of looks.FONT_FILES) assert.equal(fs.statSync(path.join(production.HYPIT_DIR, 'assets', 'fonts', f.name)).size, fs.statSync(f.file).size, f.name);
});

test('names: a look, a look with one of TikTok\'s backgrounds, anything else the default', () => {
  assert.equal(looks.lookOf('ig-meme'), 'ig-meme');
  assert.equal(looks.lookOf('tiktok-serif@box'), 'tiktok-serif@box');
  for (const bad of ['nope', 'brand@glitter', '__proto__', 'constructor@box', 'ig-meme@box@box', null, '']) assert.equal(looks.lookOf(bad), 'tiktok-classic', String(bad));
  assert.equal(looks.pieceLook({ branding: 'branded' }), 'brand');
  assert.equal(looks.pieceLook({ branding: 'branded', look: 'thin-serif' }), 'thin-serif', 'the team\'s pick beats the branding');
  const box = looks.look('tiktok-classic@box');
  assert.deepEqual([box.beat.fill, box.beat.box.color, box.beat.stroke], ['#000000', '#FFFFFF', null], 'TikTok\'s highlight: dark words on the white box');
  const half = looks.look('tiktok-serif@half-box');
  assert.deepEqual([half.beat.fill, half.beat.box.color], ['#FFFFFF', '#00000080']);
  assert.equal(looks.look('ig-classic@outline').beat.stroke.color, '#000000');
  assert.equal(looks.look('tiktok-neon@none').beat.glow, null);
  assert.equal(looks.look('tiktok-classic@none').end.fill, '#FFFFFF', 'without its box the end line is not black on nothing');
  assert.equal(looks.look('brand@box').beat.face, 'display');
});

test('widths: each face its own, an emoji as one Noto picture, a sequence as one', () => {
  assert.ok(looks.widthOf('pov: dinner', 'typewriter') > looks.widthOf('pov: dinner', 'squeeze'), 'Courier Prime runs wider than Anton');
  assert.ok(Math.abs(looks.widthOf('✨', 'native') - 1.245) < 0.01);
  assert.ok(Math.abs(looks.widthOf('👍🏽', 'native') - 1.245) < 0.01, 'a skin tone is one emoji');
  assert.ok(Math.abs(looks.widthOf('🇳🇱', 'native') - 1.245) < 0.01, 'a flag is one emoji');
  assert.deepEqual(looks.emojiRuns('GRWM ✨📚 now'), [{ text: 'GRWM ', emoji: false }, { text: '✨📚', emoji: true }, { text: ' now', emoji: false }]);
  assert.equal(looks.hasEmoji('no emoji here: 100%'), false);
});

const photo = { kind: 'photo', src: 'u.jpg', width: 600, height: 800 };
test('the video Source: a beat in a look declares its exact face, paint, axis and glow; emoji are Noto spans; recipes only for the looks used', () => {
  const overlay = { duration: 6, cta: '', beats: [
    { start: 0.2, end: 1.5, text: 'GRWM\nsecret event', look: 'grwm-serif-shadow' },
    { start: 1.6, end: 3, text: 'neon vibes ✨', look: 'tiktok-neon' },
    { start: 3.1, end: 4.5, text: 'Hello it\'s me', look: 'tiktok-handwriting' },
    { start: 4.6, end: 5.8, text: 'highlight', look: 'tiktok-classic@box' }] };
  const { svml, recipes } = src.suppliedSource(photo, overlay, { assets: '../a' });
  assert.match(svml, /<asset:Font id="grwm" src="\.\.\/a\/fonts\/Sansita-BlackItalic\.ttf" weight="900" style="italic"\/>/);
  assert.match(svml, /<asset:Font id="emoji" src="\.\.\/a\/fonts\/NotoColorEmoji-COLRv1\.woff2" weight="400" style="normal"\/>/);
  assert.match(svml, /<typo:Style id="grwm-serif-shadow-beat-white" recipe=\{look\.text\.grwm-serif-shadow-beat\} font=\{grwm\}>\n {4}<typo:Shadow color="#00000073" x="0" y="4" blur="8"\/>\n {4}<typo:Stroke color="#000000" width="7" placement="outside"\/>\n {4}<typo:Fill color="#FFFFFF"\/>/);
  assert.match(svml, /<typo:Style id="tiktok-neon-beat-white" [^>]*font=\{neon\}>\n {4}<typo:Glow color="#F2CD46" blur="34" spread="8"\/>/);
  assert.match(svml, /<typo:Style id="tiktok-handwriting-beat-white" [^>]*font=\{handwriting\}>\n {4}<typo:Axis tag="wght" value="700"\/>/);
  assert.match(svml, /<typo:Style id="tiktok-classic--box-beat-white" [^>]*>\n {4}<typo:Box target="line" continuity="joined" color="#FFFFFF" padding="9 19" radius="12"\/>\n {4}<typo:Fill color="#000000"\/>/);
  assert.match(svml, /<typo:Area id="beat-1" placement=\{beat-frame\} style=\{grwm-serif-shadow-beat-white\} start="0\.2s" end="1\.5s"><typo:P>GRWM<typo:Break\/>secret event<\/typo:P>/);
  assert.match(svml, /<typo:P>neon vibes <typo:Span style=\{tiktok-neon-beat-emoji\}>✨<\/typo:Span><\/typo:P>/);
  assert.match(svml, /<typo:Style id="tiktok-neon-beat-emoji" recipe=\{look\.text\.tiktok-neon-beat\} font=\{emoji\}>\n {4}<typo:Fill color="#FFFFFF"\/>/);
  assert.match(recipes, /text\.grwm-serif-shadow-beat \{ stack-order: 50; size: 81; weight: 900;/);
  assert.match(recipes, /text\.tiktok-classic--box-beat \{/);
  assert.doesNotMatch(recipes, /ig-meme/, 'no recipes for looks the Source does not use');
  const plain = src.suppliedSource(photo, { duration: 3, cta: '', beats: [{ start: 0.2, end: 2, text: 'plain words' }] }, { assets: '../a' }).svml;
  assert.doesNotMatch(plain, /emoji|Noto/, 'no emoji face without emoji');
});

test('words over the original in a picked look: its face and paint at their own size, emoji in Noto', () => {
  const layers = [{ kind: 'text', text: 'secret event 🤫', start: 0, end: 3, box: { x: 10, y: 20, w: 80, h: 10 }, color: '#020202', outline: false, look: 'grwm-serif-shadow' },
    { kind: 'text', text: 'WHEN THE FOOD ARRIVES', start: 0, end: 3, box: { x: 5, y: 5, w: 90, h: 8 }, over: ['R1'], color: '#FFFFFF', outline: true }];
  const parts = src.layerParts(layers, { assets: '../a' });
  assert.match(parts.svml, /<asset:Font id="layer-grwm-font" src="\.\.\/a\/fonts\/Sansita-BlackItalic\.ttf" weight="900" style="italic"\/>/);
  assert.match(parts.svml, /<asset:Font id="layer-emoji-font" src="\.\.\/a\/fonts\/NotoColorEmoji-COLRv1\.woff2"/);
  assert.match(parts.svml, /<typo:Style id="layer-1-style" recipe=\{look\.text\.layer-1\} font=\{layer-grwm-font\}>\n {4}<typo:Shadow [^>]+\/>\n {4}<typo:Stroke color="#000000" width="\d+" placement="outside"\/>\n {4}<typo:Fill color="#FFFFFF"\/>/);
  assert.match(parts.svml, /<typo:Span style=\{layer-1-emoji\}>🤫<\/typo:Span>/);
  assert.match(parts.svml, /<typo:Style id="layer-2-style" recipe=\{look\.text\.layer-2\} font=\{layer-meme-font\}>/, 'without a look, the original\'s lettering');
  assert.ok(parts.recipes.some(r => /^text\.layer-1 \{ stack-order: 45; size: \d+; weight: 900;/.test(r)));
});

test('a carousel slide in a look: its face and paint, a box behind each line, emoji in Noto without the outline', () => {
  const pageHtml = carousel.slideHtml({ text: 'GRWM ✨Makeup Tutorial✨', look: 'pink-outline' }, '9:16', 'file:///x.jpg', 'tiktok-classic');
  assert.match(pageHtml, /@font-face\{font-family:'Sansita';src:url\('file:[^']+\/Sansita-BlackItalic\.ttf'\) format\('truetype'\);font-weight:900;font-style:italic\}/);
  assert.match(pageHtml, /@font-face\{font-family:'Noto Color Emoji';src:url\('file:[^']+\/NotoColorEmoji-COLRv1\.woff2'\) format\('woff2'\)/);
  assert.match(pageHtml, /color:#F7D7E9;-webkit-text-stroke:\d+px #FFFFFF;paint-order:stroke fill/, 'pink with a white outline (Dumitru, 7 Oct)');
  assert.match(pageHtml, /GRWM <span class="emj">✨<\/span>Makeup Tutorial<span class="emj">✨<\/span>/);
  assert.match(pageHtml, /\.emj\{font-family:'Noto Color Emoji';[^}]*-webkit-text-stroke:0;text-shadow:none\}/);
  const boxed = carousel.slideHtml({ text: 'highlight' }, '3:4', '', 'tiktok-classic@box');
  assert.match(boxed, /\.bx\{background:#FFFFFF;padding:\d+px \d+px;border-radius:\d+px;-webkit-box-decoration-break:clone;box-decoration-break:clone\}/);
  assert.match(boxed, /<span class="bx">highlight<\/span>/);
  assert.doesNotMatch(carousel.slideHtml({ text: 'plain' }, '3:4', ''), /Noto Color Emoji'\;src/, 'no emoji font loaded without emoji');
  const hand = carousel.slideHtml({ text: 'x' }, '3:4', '', 'tiktok-handwriting');
  assert.match(hand, /font-weight:100 1000\}/);
  assert.match(hand, /font-variation-settings:"wght" 700/);
});

test('a static in a look: the headline, the big number and the line under it; without one, the brand layouts as before', () => {
  const d = { ...statics.designOf({ design: null }), words: { ...statics.designOf({ design: null }).words, headline: 'dinner in one swipe 🍕', sub: 'no more group chat' } };
  const branded = statics.pageHtml(d, 'minimal', '9:16');
  assert.doesNotMatch(branded, /TikTok Sans|Sansita/);
  const native = statics.pageHtml(d, 'minimal', '9:16', 'tiktok-classic');
  assert.match(native, /@font-face\{font-family:'TikTok Sans';src:url\('file:[^']+\/TikTokSans-Bold\.ttf'\)/);
  assert.match(native, /h1,\.big,\.sub\{font-family:'TikTok Sans','Noto Color Emoji',sans-serif;[^}]*-webkit-text-stroke:0\.221em #000000/);
  assert.match(native, /dinner in one swipe <span class="emj">🍕<\/span>/);
  const box = statics.pageHtml(d, 'headline', '9:16', 'ig-classic@box');
  assert.match(box, /<h1 style="font-size:\d+px"><span class="bx">dinner in one swipe/);
  assert.ok(statics.fit('dinner in one swipe', 900, 400, { font: 'squeeze' }).size > statics.fit('dinner in one swipe', 900, 400, { font: 'typewriter' }).size, 'the size follows the face');
});

const insert = row => Number(run(`INSERT INTO productions (brand_id, ${Object.keys(row).join(', ')}) VALUES (1, ${Object.keys(row).map(() => '?').join(', ')})`, ...Object.values(row)).lastInsertRowid);
const uploadOf = () => { const name = `src-look-${Math.random().toString(16).slice(2)}.mp4`; fs.copyFileSync(clip, path.join(UPLOADS, name)); return name; };

test('POST /productions/:id/look on an upload: saved, then rendered again here in that look, free', async () => {
  const id = insert({ kind: 'upload', title: 'look test', status: 'done', upload: uploadOf(), upload_kind: 'video', duration: 2,
    upload_meta: JSON.stringify({ width: 360, height: 640, duration: 2, audio: false }), outputs: '[]',
    overlay: JSON.stringify({ duration: 2, beats: [{ start: 0.1, end: 1.8, text: 'secret event ✨' }], cta: '' }) });
  const r = await pick(id, { look: 'grwm-serif-shadow', target: 'piece' });
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.rendering, true);
  assert.match(body.message, /now in GRWM serif shadow\. Rendering it again on this laptop, free/);
  await settle(id);
  const p = production.get(id);
  assert.equal(p.look, 'grwm-serif-shadow');
  assert.equal(p.status, 'done');
  assert.equal(p.cost_usd, 0);
  const svml = fs.readFileSync(path.join(production.HYPIT_DIR, 'productions', 'engine', `p${id}`, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /Sansita-BlackItalic\.ttf/);
  assert.match(svml, /<typo:Span style=\{grwm-serif-shadow-beat-emoji\}>✨<\/typo:Span>/);
  assert.equal(json(p.outputs, []).filter(o => o.kind === 'video').length, 1);

  // One beat in its own look, kept on the beat; a background with the look.
  const beat = await (await pick(id, { look: 'tiktok-typewriter', bg: 'half-box', target: 'beat:1' })).json();
  assert.equal(beat.look, 'tiktok-typewriter@half-box');
  await settle(id);
  assert.equal(json(production.get(id).overlay).beats[0].look, 'tiktok-typewriter@half-box');
  // A text over the footage, kept on the production; then back to the default.
  assert.equal((await (await pick(id, { look: 'ig-meme', target: 'layer:1' })).json()).ok, true);
  await settle(id);
  assert.deepEqual(json(production.get(id).looks), { layer: { 1: 'ig-meme' } });
  assert.equal((await (await pick(id, { look: '', target: 'piece' })).json()).look, null);
  await settle(id);
  assert.equal(production.get(id).look, null);

  for (const [look, target, error] of [['comic-sans', 'piece', /does not exist/], ['ig-meme', 'slide:1', /Pick where the look goes/], ['ig-meme', 'beat:9', /Beat 9 does not exist/]]) {
    const bad = await pick(id, { look, target });
    assert.equal(bad.status, 400, `${look} ${target}`);
    assert.match((await bad.json()).error, error);
  }
  // The form, without JavaScript: back to the page with the message.
  const form = await fetch(`${base}/productions/${id}/look`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'look=tiktok-serif&bg=box&target=piece' });
  assert.equal(form.status, 302);
  assert.match(form.headers.get('location'), new RegExp(`^/productions/${id}\\?ok=.*#look$`));
  await settle(id);
  assert.equal(production.get(id).look, 'tiktok-serif@box');
  const html = await page(`/productions/${id}`);
  assert.match(html, /<section class="card stack" id="look">/);
  assert.match(html, /class="look-picker" data-look-picker data-action="\/productions\/\d+\/look" data-target="piece" data-current="tiktok-serif@box"/);
  // vetto-design's picker (lookBar, lib/html.js) with the kit's looks and keys, and beside it the background for the look in use.
  assert.match(html, /<form class="look-bar" method="post" action="\/productions\/\d+\/look" data-look-bar data-target="piece" data-current="tiktok-serif">/);
  assert.match(html, /<button type="submit" name="look" value="tiktok-serif" class="look-chip"[^>]*aria-pressed="true"[^>]*data-key="5"/);
  assert.match(html, /<form method="post" action="\/productions\/\d+\/look" class="row small look-bg"><input type="hidden" name="target" value="piece"><input type="hidden" name="look" value="tiktok-serif">/);
  assert.match(html, /<option value="box" selected>Box<\/option>/);
  assert.match(html, /data-look-bar data-target="beat:1"/);
  assert.match(html, /<section class="card" id="result" data-look-preview>/, 'the picker swaps the result in when it changes');
});

test('a finished generated video takes a new look over its footage without text: its paid build is kept, nothing is paid again', async () => {
  const footage = uploadOf();
  const id = insert({ kind: 'generate', title: 'paid', status: 'done', build_id: 'bld_paid', cost_usd: 1.64, estimate_usd: 1.64, duration: 2,
    script: JSON.stringify({ duration: 2, beats: [{ start: 0.1, end: 1.8, text: 'one swipe' }], cta: '', shots: [{ start: 0, end: 2 }] }),
    outputs: JSON.stringify([{ kind: 'video', file: uploadOf(), label: 'Video 9:16' }, { kind: 'footage', file: footage, label: 'Footage without text' }]) });
  assert.equal(production.restyleRoute(production.get(id)), 'footage');
  const body = await (await pick(id, { look: 'tiktok-neon', target: 'piece' })).json();
  assert.match(body.message, /over its footage without text: nothing is paid again/);
  await settle(id);
  const p = production.get(id);
  assert.equal(p.status, 'done');
  assert.equal(p.build_id, 'bld_paid', 'the paid build stays the piece\'s build');
  assert.equal(p.cost_usd, 1.64);
  assert.ok(json(p.outputs).some(o => o.kind === 'footage' && o.file === footage), 'the footage stays');
  assert.match(fs.readFileSync(path.join(production.HYPIT_DIR, 'productions', 'engine', `p${id}-look`, 'authors', 'main.svml'), 'utf8'), /footage\.mp4[\s\S]*BarlowCondensed-SemiBold/);
  // The words over its footage are part of that footage: their look waits for the next build.
  assert.match((await (await pick(id, { look: 'ig-meme', target: 'layer:1' })).json()).message, /part of its footage/);
  // With a voice there is no free route: saved for the next build.
  run('UPDATE productions SET voice_id = ? WHERE id = ?', 'Ashley', id);
  const voiced = await (await pick(id, { look: 'ig-poster', target: 'piece' })).json();
  assert.equal(voiced.rendering, false);
  assert.match(voiced.message, /has a voice/);
});

test('a carousel: a slide keeps its own look, which moves with it; the pages have the picker\'s place', async () => {
  const id = carousel.create({ count: 2, title: 'looks' });
  const body = await (await pick(id, { look: 'thin-serif', target: 'slide:2' })).json();
  assert.match(body.message, /Slide 2 is now in Thin serif\. Draw the slides to see it/);
  assert.equal(carousel.slidesOf(production.get(id))[1].look, 'thin-serif');
  carousel.move(id, 1, 'up');
  assert.equal(carousel.slidesOf(production.get(id))[0].look, 'thin-serif', 'the look moves with its slide');
  carousel.save(id, { text_0: 'a', text_1: 'b', look_0: '', look_1: 'ig-meme' });
  assert.deepEqual(carousel.slidesOf(production.get(id)).map(s => s.look), [undefined, 'ig-meme']);
  await pick(id, { look: 'tiktok-classic@box', target: 'piece' });
  assert.equal(production.get(id).look, 'tiktok-classic@box');
  const html = await page(`/productions/${id}`);
  assert.match(html, /data-look-picker data-action="\/productions\/\d+\/look" data-target="piece"/);
  assert.match(html, /<form class="look-bar" method="post" action="\/productions\/\d+\/look" data-look-bar data-target="slide:2" data-current="ig-meme">/);
  const slidesForm = html.slice(html.indexOf(`<form method="post" action="/productions/${id}/carousel"`), html.indexOf('</form>', html.indexOf(`action="/productions/${id}/carousel"`)));
  assert.doesNotMatch(slidesForm.slice(5), /<form/, 'no picker inside the slides form: a picker is a form of its own');

  const st = await statics.create({ title: 'static look', headline: 'dinner in one swipe' });
  const s = await (await pick(st, { look: 'ig-classic', target: 'piece' })).json();
  assert.match(s.message, /Press Draw to see it/);
  assert.equal(production.get(st).look, 'ig-classic');
  assert.match(await page(`/productions/${st}`), /data-look-picker data-action="\/productions\/\d+\/look" data-target="piece" data-current="ig-classic"/);
});

test('emWidth is unchanged after the width tables moved to font-widths.js', async () => {
  const { emWidth } = await import('../lib/brandbook.js');
  assert.ok(WIDTHS['LilitaOne-Regular.ttf'] && WIDTHS['Onest-Variable.ttf'], 'the brand faces have width tables');
  // Recorded with the tables that lived in brandbook.js, before the move.
  const before = {"display":{"0":0.639,"1":0.406,"2":0.525,"3":0.528,"4":0.598,"5":0.524,"6":0.575,"7":0.5,"8":0.57,"9":0.565," ":0.188,"!":0.287,"\"":0.46,"#":0.833,"$":0.531,"%":0.798,"&":0.667,"'":0.301,"(":0.43,")":0.422,"*":0.557,"+":0.602,",":0.305,"-":0.525,".":0.229,"/":0.573,":":0.277,";":0.277,"<":0.484,"=":0.58,">":0.45,"?":0.584,"@":0.867,"A":0.655,"B":0.594,"C":0.561,"D":0.616,"E":0.493,"F":0.472,"G":0.621,"H":0.644,"I":0.429,"J":0.462,"K":0.62,"L":0.435,"M":0.907,"N":0.648,"O":0.696,"P":0.57,"Q":0.706,"R":0.59,"S":0.531,"T":0.502,"U":0.628,"V":0.661,"W":0.953,"X":0.683,"Y":0.615,"Z":0.563,"[":0.385,"\\":0.587,"]":0.385,"^":0.687,"_":0.636,"`":0.35,"a":0.517,"b":0.52,"c":0.424,"d":0.565,"e":0.486,"f":0.375,"g":0.516,"h":0.501,"i":0.273,"j":0.271,"k":0.531,"l":0.272,"m":0.788,"n":0.551,"o":0.513,"p":0.555,"q":0.511,"r":0.396,"s":0.45,"t":0.368,"u":0.544,"v":0.521,"w":0.752,"x":0.557,"y":0.537,"z":0.454,"{":0.362,"|":0.628,"}":0.362,"~":0.459,"€":0.574,"’":0.314,"‘":0.341,"“":0.564,"”":0.53,"é":0.486,"è":0.486,"à":0.517,"ä":0.517,"ö":0.513,"ü":0.544,"ç":0.424,"–":0.469,"—":0.789,"…":0.909,"·":0.309,"×":0.61,"Stop scrolling. Just eat.":9.851,"Ünïcödé €5 — “quoted”":10.371},"reading":{"0":0.662,"1":0.381,"2":0.562,"3":0.608,"4":0.635,"5":0.615,"6":0.623,"7":0.509,"8":0.624,"9":0.621," ":0.278,"!":0.294,"\"":0.394,"#":0.672,"$":0.661,"%":0.859,"&":0.704,"'":0.238,"(":0.338,")":0.338,"*":0.446,"+":0.578,",":0.288,"-":0.462,".":0.272,"/":0.501,":":0.274,";":0.287,"<":0.578,"=":0.578,">":0.578,"?":0.524,"@":0.99,"A":0.698,"B":0.669,"C":0.711,"D":0.727,"E":0.618,"F":0.602,"G":0.728,"H":0.737,"I":0.283,"J":0.576,"K":0.657,"L":0.587,"M":0.885,"N":0.758,"O":0.769,"P":0.646,"Q":0.769,"R":0.679,"S":0.657,"T":0.586,"U":0.734,"V":0.704,"W":0.997,"X":0.643,"Y":0.659,"Z":0.611,"[":0.342,"\\":0.501,"]":0.343,"^":0.578,"_":0.451,"`":0.593,"a":0.563,"b":0.617,"c":0.559,"d":0.618,"e":0.574,"f":0.378,"g":0.618,"h":0.6,"i":0.24,"j":0.263,"k":0.546,"l":0.24,"m":0.841,"n":0.6,"o":0.597,"p":0.617,"q":0.618,"r":0.386,"s":0.511,"t":0.368,"u":0.582,"v":0.55,"w":0.859,"x":0.545,"y":0.61,"z":0.513,"{":0.399,"|":0.276,"}":0.399,"~":0.578,"€":0.709,"’":0.283,"‘":0.283,"“":0.5,"”":0.5,"é":0.574,"è":0.574,"à":0.563,"ä":0.563,"ö":0.597,"ü":0.582,"ç":0.559,"–":0.601,"—":0.797,"…":0.74,"·":0.273,"×":0.578,"Stop scrolling. Just eat.":11.15,"Ünïcödé €5 — “quoted”":11.56}};
  for (const font of ['display', 'reading']) {
    for (const [s, w] of Object.entries(before[font])) assert.equal(emWidth(s, font), w, `${font} ${JSON.stringify(s)}`);
  }
});
