// Text looks (lib/text-looks.js), the starting point Dumitru set on 7 Oct 2026. By default the words on a piece that is
// not "Branded" are TikTok Classic: TikTok Sans, white, black outline, no shadow, no pop, no pink, the end line on a white
// box. The brand look (Lilita One, pink, the cream end card) is the default for "Branded"; a text can name another look.
// Words over the original's picture start in TikTok Sans unless the original's own words are clearly a meme caption.
// Carousels draw with the real TikTok Sans file.
// Nothing here calls a paid service: the Sources are only written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-looks-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_KB_SYNC: 'off', ENGINE_KB_DIR: path.join(dir, 'kb'),
  ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

const looks = await import('../lib/text-looks.js');
const src = await import('../lib/hypit-source.js');
const carousel = await import('../lib/carousel.js');
const production = await import('../lib/production.js');

const photo = { kind: 'photo', src: 'u.jpg', width: 600, height: 800 };
const OVERLAY = { duration: 7, beats: [{ start: 0.2, end: 2, text: 'when they ask what you want to eat' },
  { start: 2.2, end: 4, text: 'error: no thoughts found', style: 'pink' }, { start: 4.2, end: 5.2, text: 'a long line in the classic style, as TikTok writes it', style: 'caption' }],
cta: 'Stop scrolling. Just eat.' };

test('the look follows the branding level: TikTok Classic unless the piece is Branded', () => {
  assert.equal(looks.lookFor('branded'), 'brand');
  for (const level of ['human', 'light', null, undefined, '', 'constructor']) assert.equal(looks.lookFor(level), 'tiktok-classic', String(level));
  assert.equal(looks.lookOf('nope'), 'tiktok-classic');
  assert.equal(looks.lookOf('__proto__'), 'tiktok-classic');
  assert.ok(fs.statSync(looks.FACES.native.file).size > 100000, 'TikTok Sans Bold is in public/fonts');
  assert.match(fs.readFileSync(path.join(path.dirname(looks.FACES.native.file), 'TikTokSans-OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/, 'its licence is next to it');
  assert.ok(looks.widthOf('the group chat') > looks.widthOf('the group chat', 'display'), 'TikTok Sans Bold runs wider than Lilita One');
  assert.ok(looks.widthOf('🍕') >= 1, 'an emoji counts as wide');
});

test('a piece that is not Branded: TikTok Sans, white with a black outline, no shadow, no pop, no pink, a white end box', () => {
  for (const branding of ['human', 'light', null]) {
    const { svml, recipes } = src.suppliedSource(photo, OVERLAY, { assets: '../a', branding });
    assert.match(svml, /<asset:Font id="native" src="\.\.\/a\/fonts\/TikTokSans-Bold\.ttf" weight="700" style="normal"\/>/);
    assert.doesNotMatch(svml, /LilitaOne|Onest|#FF2F89|#FCF1D4|typo:Shadow|motion=\{pop\}|typo:Motion/, `${branding}: nothing of the brand look`);
    assert.match(svml, /<typo:Style id="tiktok-classic-beat-white" recipe=\{look\.text\.tiktok-classic-beat\} font=\{native\}>\n {4}<typo:Stroke color="#000000" width="5" placement="outside"\/>\n {4}<typo:Fill color="#FFFFFF"\/>\n {2}<\/typo:Style>/);
    assert.match(svml, /<typo:Style id="tiktok-classic-beat-pink" [^>]*>\n {4}<typo:Stroke color="#000000" width="5" placement="outside"\/>\n {4}<typo:Fill color="#FFFFFF"\/>/, 'a "pink" beat is white too');
    assert.match(svml, /<typo:Style id="tiktok-classic-end-card" recipe=\{look\.text\.tiktok-classic-end\} font=\{native\}>\n {4}<typo:Box target="line" continuity="isolated" color="#FFFFFF" padding="8 18" radius="12"\/>\n {4}<typo:Fill color="#000000"\/>/);
    assert.match(svml, /<typo:Area id="beat-1" placement=\{beat-frame\} style=\{tiktok-classic-beat-white\} start="0\.2s" end="2s"><typo:P>when they ask what<typo:Break\/>you want to eat<\/typo:P><\/typo:Area>/);
    assert.match(svml, /<typo:Area id="beat-3" placement=\{caption-frame\} style=\{tiktok-classic-beat-caption\} start="4\.2s"/);
    assert.match(svml, /<typo:Area id="end" placement=\{end-frame\} style=\{tiktok-classic-end-card\} start="5\.4s" end="7s"><typo:P>Stop scrolling\. Just eat\.<\/typo:P>/);
    assert.match(recipes, /text\.tiktok-classic-beat \{ stack-order: 50; size: 72; weight: 700; line-height: 1\.12; tracking: 0;/);
  }
});

test('a Branded piece keeps the brand look exactly as before', () => {
  const { svml } = src.suppliedSource(photo, OVERLAY, { assets: '../a', branding: 'branded' });
  assert.match(svml, /<asset:Font id="display" src="\.\.\/a\/fonts\/LilitaOne-Regular\.ttf" weight="400" style="normal"\/>\n {2}<asset:Font id="reading" src="\.\.\/a\/fonts\/Onest-Bold\.ttf" weight="700" style="normal"\/>/);
  assert.doesNotMatch(svml, /TikTokSans|tiktok-classic/);
  assert.match(svml, /<typo:Style id="beat-white" recipe=\{look\.text\.beat\} font=\{display\}>\n {4}<typo:Shadow color="#16100C99" x="0" y="4" blur="10"\/>\n {4}<typo:Stroke color="#16100C" width="6" placement="outside"\/>\n {4}<typo:Fill color="#FFFFFF"\/>/);
  assert.match(svml, /<typo:Area id="beat-2" placement=\{beat-frame\} style=\{beat-pink\} motion=\{pop\} start="2\.2s"/);
  assert.match(svml, /<typo:Area id="end" placement=\{end-frame\} style=\{end-card\} motion=\{pop\} /);
  assert.match(svml, /<typo:Motion id="pop">/);
});

test('a look can be chosen per text: a beat that names a look keeps it, beside the piece\'s look', () => {
  const overlay = { ...OVERLAY, beats: [OVERLAY.beats[0], { ...OVERLAY.beats[1], look: 'brand' }] };
  const t = src.textLayers(overlay.beats, overlay.cta, 7);
  assert.deepEqual(t.beats.map(b => b.look), [undefined, 'brand']);
  assert.equal(src.textLayers([{ start: 0, end: 2, text: 'x', look: 'hasOwnProperty' }], '', 3).beats[0].look, undefined, 'an unknown look is dropped');
  const { svml } = src.suppliedSource(photo, overlay, { assets: '../a' });
  assert.match(svml, /<typo:Area id="beat-1" placement=\{beat-frame\} style=\{tiktok-classic-beat-white\} start/);
  assert.match(svml, /<typo:Area id="beat-2" placement=\{beat-frame\} style=\{beat-pink\} motion=\{pop\} start/);
  assert.match(svml, /<asset:Font id="native" [^>]*\/>\n {2}<asset:Font id="display" [^>]*\/>/, 'each face declared once');
  assert.equal(svml.match(/<typo:Motion id="pop">/g).length, 1);
  assert.match(svml, /style=\{tiktok-classic-end-card\}/, 'the end line in the piece\'s look');
});

test('words over the original: TikTok Sans by default, the meme face only for a meme caption, a white card border', () => {
  assert.equal(looks.layerFont({ text: 'you finding about the FeedMe App', over: ['R2'], outline: false }), 'native');
  assert.equal(looks.layerFont({ text: 'WHEN THE FOOD ARRIVES', over: ['R1'], outline: true }), 'meme', 'capitals with an outline over the original\'s words: the Impact meme');
  assert.equal(looks.layerFont({ text: 'WHEN THE FOOD ARRIVES', outline: true }), 'native', 'a new label is native');
  assert.equal(looks.layerFont({ text: 'any words', font: 'meme' }), 'meme', 'an item can ask for its face');
  const layers = [{ kind: 'text', text: 'you finding about the FeedMe App', start: 0, end: 5, box: { x: 46, y: 18, w: 49, h: 7 }, over: ['R2'], color: '#020202', align: 'left', outline: false },
    { kind: 'text', text: 'WHEN THE FOOD ARRIVES', start: 0, end: 5, box: { x: 5, y: 5, w: 90, h: 8 }, over: ['R1'], color: '#FFFFFF', outline: true },
    { kind: 'photo', src: '../assets/l.jpg', width: 400, height: 400, start: 0, end: 5, position: 'center', style: 'card' }];
  const parts = src.layerParts(layers, { assets: '../a' });
  assert.match(parts.svml, /<asset:Font id="layer-font" src="\.\.\/a\/fonts\/TikTokSans-Bold\.ttf" weight="700" style="normal"\/>/);
  assert.match(parts.svml, /<asset:Font id="layer-meme-font" src="\.\.\/a\/fonts\/BarlowCondensed-Bold\.ttf" weight="700" style="normal"\/>/);
  assert.match(parts.svml, /<typo:Style id="layer-1-style" recipe=\{look\.text\.layer-1\} font=\{layer-font\}>\n {4}<typo:Fill color="#020202"\/>/);
  assert.match(parts.svml, /<typo:Style id="layer-2-style" recipe=\{look\.text\.layer-2\} font=\{layer-meme-font\}>\n {4}<typo:Stroke color="#000000" width="5"/);
  assert.match(parts.svml, /appearance=\{look\.media\.layer-card-tiktok-classic\}/);
  assert.match(src.layerParts([layers[2]], { assets: '../a', look: 'brand' }).svml, /appearance=\{look\.media\.layer-card\}/, 'cream only in the brand look');
  assert.doesNotMatch(src.layerParts([layers[0]], { assets: '../a' }).svml, /Barlow/, 'no meme face declared when none is used');
  const fit = src.textFit('you finding about the FeedMe App', 500, 120, 'native');
  assert.ok(fit.rows.every(r => looks.widthOf(r) * fit.size <= 500), 'every line fits its box, measured with TikTok Sans');
});

test('carousel slides are drawn with the real TikTok Sans file, the brand typeface only when Branded', () => {
  const page = carousel.slideHtml({ text: 'pov: you said "anything"', w: 1080, h: 1440 }, '3:4', 'file:///x.jpg');
  assert.match(page, /@font-face\{font-family:'TikTok Sans';src:url\('file:[^']+\/public\/fonts\/TikTokSans-Bold\.ttf'\) format\('truetype'\);font-weight:700\}/);
  assert.match(page, /font-family:'TikTok Sans',sans-serif;font-weight:700;font-synthesis:none/);
  assert.match(page, /color:#FFFFFF;[\s\S]*-webkit-text-stroke:9px #000000/);
  assert.doesNotMatch(page, /Helvetica|Proxima/, 'no system font to fall back to');
  const branded = carousel.slideHtml({ text: 'x' }, '3:4', '', looks.lookFor('branded'));
  assert.match(branded, /font-family:'Lilita One';src:url\('file:[^']+\/LilitaOne-Regular\.ttf'\)/);
});

test('the engine copies TikTok Sans to Hypit with the brand fonts', () => {
  production.ensureFonts();
  for (const f of looks.FONT_FILES) assert.equal(fs.statSync(path.join(production.HYPIT_DIR, 'assets', 'fonts', f.name)).size, fs.statSync(f.file).size, f.name);
  assert.ok(looks.FONT_FILES.some(f => f.name === 'TikTokSans-Bold.ttf'));
  fs.rmSync(dir, { recursive: true, force: true });
});
