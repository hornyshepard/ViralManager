// Ad formats (lib/reframe.js, lib/statics.js, routes/statics.js): the 4:5 and 1:1 versions of a finished video, made
// with ffmpeg, and static ads drawn by headless Chrome from an ad suggestion or typed words. Checks the sizes, that the
// blurred fill keeps a caption the crop cuts, the checks and download names, the words inside each frame's safe zone,
// the voucher shown only as the ad's own value, the technical checks that stop a draw, the content cautions that only
// warn ("Draw anyway", recorded as an override), the zip, and that deleting takes the files.
// Claude runs in demo mode; nothing is paid. The Chrome tests are skipped where Chrome or ffmpeg is missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-adformats-'));
const hypitDir = path.join(dir, 'hypit');
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: hypitDir, ENGINE_CREATOR_BASELINE: 'off', ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
// BLOB's sheet stands in as a grey page with a black block in the last pose's cell, so the sticker is easy to find.
fs.mkdirSync(path.join(hypitDir, 'assets'), { recursive: true });
if (hasFfmpeg) ff('-f', 'lavfi', '-i', 'color=c=0xE9EAE5:s=1024x1536', '-vf', 'drawbox=x=720:y=1200:w=260:h=300:color=black:t=fill', '-frames:v', '1', path.join(hypitDir, 'assets', 'blob-sheet.png'));

const production = await import('../lib/production.js');
const reframe = await import('../lib/reframe.js');
const statics = await import('../lib/statics.js');
const carousel = await import('../lib/carousel.js');
const qa = await import('../lib/qa.js');
const claude = await import('../lib/claude.js');
const { UPLOAD_DIR } = await import('../lib/config.js');
const { run, one } = await import('../lib/db.js');
const { createApp } = await import('../server.js');
const chrome = hasFfmpeg && carousel.ready();
const skipVideo = !hasFfmpeg && 'ffmpeg not installed';
const skipChrome = !chrome && 'ffmpeg or Google Chrome not installed';

// The finished piece: its video has a white caption near the top (burned in), its footage without words has none.
const clip = name => path.join(UPLOAD_DIR, name);
if (hasFfmpeg) {
  ff('-f', 'lavfi', '-i', 'color=c=0x203040:s=1080x1920:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '3',
    '-vf', 'drawbox=x=90:y=140:w=900:h=160:color=white:t=fill', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip('prod-piece.mp4'));
  ff('-f', 'lavfi', '-i', 'color=c=0x30A050:s=1080x1920:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip('src-piece.mp4'));
}
const picture = (name, color, size) => {
  const f = path.join(dir, name);
  if (hasFfmpeg) ff('-f', 'lavfi', '-i', `color=c=${color}:s=${size}`, '-frames:v', '1', f);
  return f;
};
const photo = picture('photo.jpg', '0x806040', '1200x1600');

// Light in a box of a picture (0-255): words in ink on cream show as a low minimum, white words as a high maximum.
const box = (file, x, y, w, h) => {
  const out = execFileSync('ffprobe', ['-v', 'error', '-f', 'lavfi', '-i', `movie=${file},crop=${w}:${h}:${x}:${y},signalstats`,
    '-show_entries', 'frame_tags=lavfi.signalstats.YMAX,lavfi.signalstats.YMIN', '-of', 'csv=p=0']).toString().trim().split('\n')[0].split(',').map(Number);
  return { max: Math.max(...out), min: Math.min(...out) };
};
const size = file => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim();
const frameOf = (video, to) => { ff('-ss', '1', '-i', video, '-frames:v', '1', to); return to; };

let server, base, cookie;
const get = (u, o = {}) => fetch(`${base}${u}`, { redirect: 'manual', ...o, headers: { cookie, ...(o.headers || {}) } });
const post = (u, body) => get(u, { method: 'POST', body: body instanceof FormData ? body : new URLSearchParams(body) });
const flashOf = r => decodeURIComponent(/[?&](?:ok|err)=([^&#]*)/.exec(r.headers.get('location') || '')?.[1] || '');
const form = (fields, files = []) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x);
  for (const [k, file, type] of files) f.append(k, new Blob([fs.readFileSync(file)], { type }), path.basename(file));
  return f;
};
const until = async (fn, ms = 120000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 200)); } };
const outputsOf = id => JSON.parse(production.get(id).outputs);

let pieceId, setId;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  run(`UPDATE brand_rules SET rule = ? WHERE section = 'Offer: what only FeedMe does'`, 'Swipe real dishes near you\nSurprise me picks for you\nOrder together in one go');
  run(`INSERT INTO radar_items (id, url, platform, why, analysis, analysis_status) VALUES (77, 'https://www.tiktok.com/@maker/video/7', 'tiktok', 'w', ?, 'done')`,
    JSON.stringify({ format_name: 'Group chat chaos', adaptations: [{ title: 'Group order', hook: 'h', beats: 'b', why: 'w' }] }));
  pieceId = Number(run(`INSERT INTO productions (kind, radar_item_id, adaptation, title, status, upload, upload_kind, upload_meta, duration, outputs)
    VALUES ('upload', 77, 0, 'Group order', 'done', 'src-piece.mp4', 'video', ?, 3, ?)`, JSON.stringify({ audio: true }),
  JSON.stringify([{ kind: 'video', file: 'prod-piece.mp4', label: 'Video 9:16', mime: 'video/mp4' }])).lastInsertRowid);
  const { ads, plan } = claude.cleanAds({ ads: [
    { hook: 'nobody can pick dinner', primary_text: 'Swipe real dishes nearby.', headline: 'Dinner, decided', cta_button: 'Download', funnel: 'MOFU', creative: { use: 'new', brief: 'a phone' } },
    { hook: 'the group chat agreed in one swipe', primary_text: 'Sign up and get a €10 voucher.', headline: '€10 voucher at sign-up', cta_button: 'Sign up', voucher: 10,
      funnel: 'BOFU', creative: { use: pieceId } },
  ] }, { count: 2, pieces: [{ id: pieceId, finished: true, ai: false }] });
  setId = Number(run(`INSERT INTO ad_suggestions (radar_item_id, status, count, data, swap, mode, finished_at) VALUES (77, 'done', 2, ?, '[]', 'demo', CURRENT_TIMESTAMP)`,
    JSON.stringify({ ads, plan, winning: [] })).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the checks take the frame a version is made for', () => {
  const m = { width: 1080, height: 1350, duration: 3, audio: true, black: [], freeze: [], silence: [], lufs: -14, peak: -1, cuts: [] };
  assert.equal(qa.judge(m, { duration: 3, sound: true, size: [1080, 1350] }).checks.find(c => c.name === 'Size').status, 'pass');
  assert.equal(qa.judge(m, { duration: 3, sound: true }).checks.find(c => c.name === 'Size').note, '1080×1350 is not 9:16');
  assert.equal(qa.judge({ ...m, width: 540, height: 540 }, { duration: 3, sound: true, size: [1080, 1080] }).checks.find(c => c.name === 'Size').note,
    '540×540: below 1080×1080, so text looks soft');
  assert.match(reframe.filterOf([1080, 1350]), /boxblur.*overlay=\(W-w\)\/2:\(H-h\)\/2/);
  assert.doesNotMatch(reframe.filterOf([1080, 1350]) + reframe.filterOf([1080, 1080], 'crop'), /drawtext|subtitles|ass=/, 'no filter this ffmpeg lacks');
});

test('a finished video gets 4:5 and 1:1 versions: the blurred fill keeps the caption, the crop cuts it', { skip: skipVideo }, async () => {
  // offered on the production page and on the unit page's piece card
  assert.match(await (await get(`/productions/${pieceId}`)).text(), /Ad formats[\s\S]*Make 4:5 and 1:1[\s\S]*Make a static from a still of this video/);
  const unit = await (await get('/units/77')).text();
  assert.match(unit, new RegExp(`id="piece-${pieceId}"[\\s\\S]*?action="/productions/${pieceId}/reframe"`));

  let r = await post(`/productions/${pieceId}/reframe`, { mode: 'blur', back: `/units/77#piece-${pieceId}` });
  assert.match(r.headers.get('location'), /^\/units\/77\?ok=.*#piece-\d+$/, 'back to the piece card');
  assert.equal(flashOf(r), 'Video 4:5 and Video 1:1 are ready, and checked.');
  let out = outputsOf(pieceId);
  assert.deepEqual(out.map(o => o.ratio || o.kind), ['video', '4:5', '1:1']);
  const v45 = path.join(UPLOAD_DIR, out[1].file);
  const v11 = path.join(UPLOAD_DIR, out[2].file);
  assert.equal(size(v45), '1080,1350');
  assert.equal(size(v11), '1080,1080');
  // the whole 9:16 sits at full height in the middle: its caption (y 140-300 of 1920) is still there, scaled
  const f45 = frameOf(v45, path.join(dir, 'f45.png'));
  assert.ok(box(f45, 300, 120, 400, 70).min > 200, 'the caption is in the 4:5');
  assert.ok(box(f45, 0, 600, 120, 200).max < 120, 'a dark blurred fill at the sides');
  assert.ok(box(frameOf(v11, path.join(dir, 'f11.png')), 400, 100, 280, 50).min > 200, 'the caption is in the 1:1');
  // checked like any video, against its own frame, with its sound
  const rec = JSON.parse(production.get(pieceId).qa);
  for (const o of out.slice(1)) {
    assert.equal(rec.videos[o.file].checks.find(c => c.name === 'Size').status, 'pass', o.label);
    assert.equal(rec.videos[o.file].checks.find(c => c.name === 'Sound').status, 'pass', o.label);
  }
  const dl = await get(`/productions/${pieceId}/file/1?download=1`);
  assert.match(dl.headers.get('content-disposition'), /FeedMe-\d+-group-order-4x5\.mp4/);
  assert.match(await (await get(`/productions/${pieceId}`)).text(), /Download video 4:5/);

  // the crop replaces them, and cuts the caption
  const before = out.slice(1).map(o => o.file);
  r = await post(`/productions/${pieceId}/reframe`, { mode: 'crop', back: 'https://example.com/elsewhere' });
  assert.match(r.headers.get('location'), new RegExp(`^/productions/${pieceId}\\?ok=.*#formats$`), 'never back to another site');
  out = outputsOf(pieceId);
  assert.deepEqual(out.map(o => o.label), ['Video 9:16', 'Video 4:5, centre crop', 'Video 1:1, centre crop']);
  assert.ok(before.every(f => !fs.existsSync(path.join(UPLOAD_DIR, f))), 'the earlier versions are deleted');
  assert.deepEqual(Object.keys(JSON.parse(production.get(pieceId).qa).videos).sort(), out.slice(1).map(o => o.file).sort());
  assert.ok(box(frameOf(path.join(UPLOAD_DIR, out[1].file), path.join(dir, 'c45.png')), 300, 30, 400, 100).max < 120, 'the crop cut the caption');
  assert.match((await get(`/productions/${pieceId}/file/2?download=1`)).headers.get('content-disposition'), /-1x1-crop\.mp4/);

  // only a finished video
  const draft = Number(run(`INSERT INTO productions (kind, status, outputs) VALUES ('generate', 'draft', '[]')`).lastInsertRowid);
  assert.match(flashOf(await post(`/productions/${draft}/reframe`, { mode: 'blur' })), /made from a finished video/);
  assert.match(flashOf(await post(`/productions/${pieceId}/reframe`, { mode: 'stretch' })), /blurred fill or the centre crop/);
});

test('the words of a static: sizes, escaping, the voucher line, the checks that stop a draw and the cautions that warn', () => {
  assert.equal(Object.keys(statics.LAYOUTS).length, 8);
  assert.deepEqual(Object.values(statics.SIZES).map(s => `${s.w}x${s.h}`), ['1080x1920', '1080x1350', '1080x1080']);
  const short = statics.fit('one swipe', 800, 600, { max: 300 });
  const long = statics.fit('nobody in the group chat can pick dinner, and the group chat knows it', 800, 600, { max: 300 });
  assert.ok(short.size > long.size && long.lines > 1);
  assert.ok(long.height <= 600);

  fs.writeFileSync(path.join(UPLOAD_DIR, 'x.jpg'), 'x');
  const d = statics.designOf({ design: JSON.stringify({ words: { headline: '<script>alert(1)</script> dinner', voucher: 10, cta: 'Sign up' },
    layouts: ['voucher'], pictures: { main: { file: 'x.jpg', w: 10, h: 10 } } }) });
  const page = statics.pageHtml(d, 'voucher', '4:5');
  assert.match(page, /&lt;script&gt;/);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /width:1080px;height:1350px/);
  assert.match(page, /font-family:'Lilita One';src:url\('file:[^']+\/public\/fonts\/LilitaOne-Regular\.ttf'\)/);
  assert.match(page, /font-family:'Onest';src:url\('file:[^']+\/public\/fonts\/Onest-Variable\.ttf'\)[^}]*font-weight:100 900/);
  assert.doesNotMatch(page, /Barlow/);
  assert.match(page, /€10 voucher when you create your account in the app\. Activate it right away\./);
  assert.doesNotMatch(page.replace(/€10/g, ''), /€\s?\d|up to/i, 'only the ad\'s own value');
  assert.match(statics.pageHtml({ ...d, comment: { handle: 'jip.eats', text: 'how?', real: true } }, 'comment', '1:1'), /Reply to @jip\.eats's comment/);

  const check = over => statics.checks({ ...d, layouts: ['minimal'], ...over, words: { ...d.words, headline: 'dinner, decided', ...over.words } });
  const block = over => check(over).blocking.join(' ');
  const warn = over => check(over).cautions.join(' ');
  assert.equal(block({}), '');
  assert.equal(warn({}), '');
  // The content checks warn and never block: the team decides, with "Draw anyway".
  const cautions = [
    [{ words: { sub: 'get €15 off' } }, /name €15, but this ad's voucher is €10/],
    [{ words: { voucher: null, big: '€10' }, layouts: ['number'] }, /has no voucher/],
    [{ words: { sub: 'up to €10' } }, /say "up to"/],
    [{ words: { headline: 'real customers love it' } }, /testimonial or a review/],
    [{ layouts: ['comment'], comment: { handle: 'a', text: 'b', real: false } }, /Comment reply: the comment is not ticked as real/],
    [{ pictures: { main: { file: 'x.jpg', ai: true } } }, /not ticked as showing no AI person as a customer/],
    [{ layouts: ['comment'], comment: { handle: 'a', text: 'b', real: true }, pictures: { main: { file: 'x.jpg', ai: true } }, no_ai_customer: true }, /Comment reply: the photo is AI-made/],
  ];
  for (const [over, re] of cautions) {
    assert.match(warn(over), re);
    assert.doesNotMatch(block(over), re, `a caution never blocks: ${re}`);
  }
  assert.equal(warn({ words: { sub: 'dinner is up to you' } }), '', '"up to" without an amount is only words');
  assert.equal(warn({ layouts: ['comment'], comment: { handle: 'a', text: 'b', real: true } }), '', 'a comment ticked as real');
  assert.equal(warn({ pictures: { main: { file: 'x.jpg', ai: true } }, no_ai_customer: true }), '', 'an AI picture ticked as showing no AI customer');
  // The technical checks still stop a draw.
  assert.match(block({ layouts: ['voucher'], words: { voucher: null } }), /Voucher badge needs a voucher/);
  assert.match(block({ layouts: ['split'] }), /needs the second photo/);
  assert.match(block({ layouts: [] }), /Pick at least one layout/);
  assert.match(block({ pictures: { main: { file: 'gone.jpg' } } }), /file is missing/);
  assert.match(statics.checks({ ...d, layouts: ['minimal'], words: { ...d.words, headline: 'the cheapest dinner' } }).warnings.join(' '), /claims a price/);
});

test('a static from an ad suggestion: a still, the words, the draw, the zip, and delete', { skip: skipChrome }, async () => {
  const unit = await (await get('/units/77')).text();
  assert.match(unit, /id="ad-2"[\s\S]*?<input type="hidden" name="n" value="1"><button>Make statics<\/button>/);
  let r = await post('/statics', { set: String(setId), n: '1' });
  const id = Number(/\/productions\/(\d+)/.exec(r.headers.get('location'))[1]);
  let p = production.get(id);
  assert.equal(p.kind, 'static');
  assert.equal(p.radar_item_id, 77);
  let d = statics.designOf(p);
  assert.equal(d.words.headline, 'the group chat agreed in one swipe');
  assert.equal(d.words.voucher, 10);
  assert.equal(d.words.big, '€10');
  assert.deepEqual(d.words.points, ['Swipe real dishes near you', 'Surprise me picks for you', 'Order together in one go'], 'reasons from the Offer section');
  assert.deepEqual(d.layouts, ['voucher', 'headline', 'number', 'minimal']);
  // the still comes from the piece's footage without words (green), not from the video with its caption
  assert.equal(d.pictures.main.from.production, pieceId);
  assert.equal(d.pictures.main.ai, false);
  const still = path.join(UPLOAD_DIR, d.pictures.main.file);
  assert.ok(box(still, 0, 0, 1080, 400).max < 200, 'no white caption in the still');
  // another creator's video (the Radar original as a route) may give an ad its picture: the team decides, the checks warn
  const original = Number(run(`INSERT INTO productions (kind, radar_item_id, title, status, upload, upload_kind, upload_source, duration, outputs)
    VALUES ('upload', 77, 'The original', 'done', 'src-piece.mp4', 'video', 'original', 3, ?)`, JSON.stringify([{ kind: 'video', file: 'prod-piece.mp4', label: 'Video 9:16' }])).lastInsertRowid);
  assert.equal(statics.stillSource(production.get(original)).original, true);
  assert.equal(statics.stillSource(production.get(pieceId)).original, false);
  assert.ok(statics.stillChoices(77).some(c => c.id === original));
  assert.match(statics.checks({ ...d, pictures: { ...d.pictures, main: { ...d.pictures.main, original: true } } }).cautions.join(' '), /still from another creator's video: check the rights first/);
  assert.doesNotMatch(statics.checks(d).cautions.join(' '), /another creator/);
  run('DELETE FROM productions WHERE id = ?', original);
  const pageText = await (await get(`/productions/${id}`)).text();
  assert.match(pageText, /The ad's copy[\s\S]*Sign up and get a €10 voucher\./);
  assert.match(pageText, /Make a static|Draw/);

  // a draw with another amount, or a comment that is not marked real, waits for the team to see the warning: the page
  // shows it above the button, which becomes "Draw anyway"
  r = await post(`/productions/${id}/static`, form({ layouts_sent: '1', layout: ['minimal'], size: ['9:16'], sub: 'and €15 more', action: 'draw' }));
  assert.match(flashOf(r), /^Not drawn yet\. The words name €15, but this ad's voucher is €10[\s\S]*You decide: press "Draw anyway"/);
  assert.notEqual(production.get(id).status, 'running');
  let form1 = await (await get(`/productions/${id}`)).text();
  assert.match(form1, /<ul class="small warn-text" id="warnings"><li>The words name €15, but this ad&#39;s voucher is €10/);
  assert.match(form1, /<button class="primary" name="action" value="draw_anyway" >Draw anyway<\/button>/);
  r = await post(`/productions/${id}/static`, form({ layouts_sent: '1', layout: ['comment'], size: ['9:16'], sub: '', comment_handle: '@jip.eats', comment_text: 'how do i get it?', action: 'draw' }));
  assert.match(flashOf(r), /Comment reply: the comment is not ticked as real/);
  assert.equal(statics.designOf(production.get(id)).comment.handle, 'jip.eats');
  assert.equal(one(`SELECT COUNT(*) n FROM overrides WHERE kind = 'static_draw' AND ref_id = ?`, id).n, 0, 'nothing drawn, nothing overridden');

  // the draw: three layouts in three sizes, and the zip
  r = await post(`/productions/${id}/static`, form({ layouts_sent: '1', layout: ['voucher', 'minimal', 'comment'], size: ['9:16', '4:5', '1:1'], headline: 'nobody can pick dinner',
    sub: '', cta: 'Sign up', comment_handle: 'jip.eats', comment_text: 'how do i get it?', comment_real: '1', colour: 'cream', action: 'draw' }));
  assert.match(flashOf(r), /Drawing the statics/);
  await until(() => production.get(id).status !== 'running');
  p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  const out = JSON.parse(p.outputs);
  assert.equal(out.length, 10);
  assert.deepEqual(out.slice(0, 9).map(o => o.suffix), ['voucher-9x16', 'voucher-4x5', 'voucher-1x1', 'minimal-9x16', 'minimal-4x5', 'minimal-1x1', 'comment-9x16', 'comment-4x5', 'comment-1x1']);
  const file = suffix => path.join(UPLOAD_DIR, out.find(o => o.suffix === suffix).file);
  assert.equal(size(file('voucher-9x16')), '1080,1920');
  assert.equal(size(file('minimal-4x5')), '1080,1350');
  assert.equal(size(file('comment-1x1')), '1080,1080');
  // Minimal on cream: ink words inside the safe zone, nothing in the top 14%, the bottom 35% or the right-hand buttons' strip
  const m = file('minimal-9x16');
  assert.ok(box(m, 72, 270, 868, 978).min < 60, 'ink words inside the safe zone');
  assert.ok(box(m, 0, 0, 1080, 260).min > 200, 'nothing in the top 14%');
  assert.ok(box(m, 0, 1260, 1080, 650).min > 200, 'nothing in the bottom 35%');
  assert.ok(box(m, 945, 0, 135, 1920).min > 200, 'nothing under the buttons on the right');
  assert.ok(box(file('minimal-1x1'), 0, 0, 1080, 56).min > 200, 'the 1:1 margin stays empty');
  // the voucher badge, pink, top right of the safe zone; the comment card, white, near the top
  const badge = box(file('voucher-4x5'), 600, 270, 40, 30);
  assert.ok(badge.max < 150 && badge.min > 95, 'the pink badge (the brand book\'s pink is about 119 in light)');
  assert.ok(box(file('comment-4x5'), 120, 100, 300, 60).max > 240, 'the white comment card');
  const listing = execFileSync('unzip', ['-l', path.join(UPLOAD_DIR, out[9].file)]).toString();
  assert.deepEqual(listing.match(/FeedMe-\d+-[\w-]+\.jpg/g).sort(), out.slice(0, 9).map(o => `FeedMe-${id}-${o.suffix}.jpg`).sort());

  const dl = await get(`/productions/${id}/file/1?download=1`);
  assert.match(dl.headers.get('content-disposition'), /FeedMe-\d+-[a-z0-9-]+-voucher-4x5\.jpg/);
  assert.match((await get(`/productions/${id}/file/9?download=1`)).headers.get('content-disposition'), /-statics\.zip/);
  const after = await (await get(`/productions/${id}`)).text();
  assert.match(after, /Download all \(zip\)/);
  assert.match(after, /Voucher badge[\s\S]*Download 9:16/);
  const unitAfter = await (await get('/units/77')).text();
  assert.match(unitAfter, /Static ad · 9 images/);
  assert.match(unitAfter, /Download all statics \(zip\)/);
  assert.doesNotMatch(unitAfter, /Download voucher badge 4:5/, 'the card offers the zip, not each image');
  assert.match(await (await get('/productions')).text(), /Static ad · 9 images/);

  // an edit makes it a draft again; deleting takes the images, the zip and the still, never the piece's own files
  await post(`/productions/${id}/static`, form({ headline: 'nobody can pick dinner.', action: 'save' }));
  assert.equal(production.get(id).status, 'draft');
  const files = [...out.map(o => o.file), statics.designOf(production.get(id)).pictures.main.file];
  await post(`/productions/${id}/delete`, {});
  assert.equal(production.get(id), undefined);
  assert.ok(files.every(f => !fs.existsSync(path.join(UPLOAD_DIR, f))));
  assert.ok(fs.existsSync(clip('src-piece.mp4')) && fs.existsSync(clip('prod-piece.mp4')));
});

test('a static from typed words: an AI picture without its tick warns, Draw anyway is recorded; BLOB only when ticked', { skip: skipChrome }, async () => {
  assert.match(await (await get('/productions')).text(), /Make a static ad/);
  let r = await post('/statics', form({ title: 'Typed', headline: 'one swipe, dinner picked', voucher: '' }, [['picture', photo, 'image/jpeg']]));
  const id = Number(/\/productions\/(\d+)/.exec(r.headers.get('location'))[1]);
  let d = statics.designOf(production.get(id));
  assert.equal(d.words.voucher, null);
  assert.equal(d.pictures.main.w, 1200);
  assert.deepEqual(d.layouts, ['headline', 'minimal']);

  // marked AI: without the tick it warns first; "Draw anyway" draws it, and records who chose it and when
  r = await post(`/productions/${id}/static`, form({ layouts_sent: '1', layout: ['minimal'], size: ['1:1'], ai_main: '1', action: 'draw' }));
  assert.match(flashOf(r), /Not drawn yet\. A picture is AI-made and not ticked as showing no AI person as a customer/);
  assert.equal(statics.designOf(production.get(id)).pictures.main.ai, true);
  const warned = await (await get(`/productions/${id}`)).text();
  assert.match(warned, /The AI-made picture shows no AI person as a customer/);
  assert.match(warned, />Draw anyway<\/button>/);
  r = await post(`/productions/${id}/static`, form({ layouts_sent: '1', layout: ['minimal'], size: ['1:1'], ai_main: '1', action: 'draw_anyway' }));
  assert.match(flashOf(r), /Drawing the statics/);
  await until(() => production.get(id).status !== 'running');
  assert.equal(production.get(id).status, 'done', production.get(id).error || '');
  const o = one(`SELECT * FROM overrides WHERE kind = 'static_draw' AND ref_id = ?`, id);
  assert.equal(o.user_id, 1, 'Dumitru drew it anyway');
  assert.match(o.note, /no AI person as a customer/);
  assert.ok(o.created_at);
  assert.match(await (await get(`/productions/${id}`)).text(), /Last drawn past its warnings by Dumitru, /);

  const draw = async mascot => {
    const res = await post(`/productions/${id}/static`, form({ layouts_sent: '1', layout: ['minimal'], size: ['1:1'], ai_main: '1', no_ai_customer: '1',
      ...(mascot ? { mascot: '1' } : {}), action: 'draw' }));
    assert.match(flashOf(res), /Drawing the statics/);
    await until(() => production.get(id).status !== 'running');
    assert.equal(production.get(id).status, 'done', production.get(id).error || '');
    return path.join(UPLOAD_DIR, outputsOf(id)[0].file);
  };
  // BLOB's sticker sits at the right of the foot, inside the margin: only when ticked
  assert.ok(box(await draw(false), 760, 760, 250, 250).min > 200, 'no BLOB unless ticked');
  assert.ok(box(await draw(true), 760, 760, 250, 250).min < 40, 'BLOB when ticked');
  assert.match(await (await get(`/productions/${id}`)).text(), /Turn on the AI label/);
  assert.equal(one('SELECT design FROM productions WHERE id = ?', id).design.includes('"mascot":true'), true);
});

test('the reasons taken from the Offer section never carry the rulebook\'s own notes', () => {
  const before = one(`SELECT rule FROM brand_rules WHERE section = 'Offer: what only FeedMe does'`)?.rule;
  run(`UPDATE brand_rules SET rule = ? WHERE section = 'Offer: what only FeedMe does'`, [
    'You choose food by swiping real dishes nearby, not by scrolling restaurant lists and menus: swipe what you love, skip the rest. Surprise me picks a dish for you when nobody can decide. (Verified on feedmeplzthanks.com, September 2026.)',
    'The difference in one line: other delivery apps start from restaurants and menus; FeedMe starts from the dish, and choosing feels like a game.',
    'Group ordering: everyone in the group swipes, and the group gets one order. (Confirmed, 4 Oct 2026.)',
    'Where: the Netherlands. (Confirmed, 4 Oct 2026.) (to confirm) Since when, and in which cities first.',
    'In ads we compare with "delivery apps", never with a competitor by name.'].join('\n'));
  try {
    assert.deepEqual(statics.offerLines(), ['Surprise me picks a dish for you when nobody can decide.',
      'FeedMe starts from the dish, and choosing feels like a game.', 'Everyone in the group swipes, and the group gets one order.']);
  } finally { run(`UPDATE brand_rules SET rule = ? WHERE section = 'Offer: what only FeedMe does'`, before ?? ''); }
});
