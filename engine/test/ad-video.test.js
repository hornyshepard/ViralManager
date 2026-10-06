// Ads to production (lib/ad-video.js, lib/library-adapt.js, routes/ad-video.js):
// - "Make the video ad" on an ad card: a new creative becomes a generated draft whose shot list reads the ad's words
//   (branded for BOFU, light otherwise, BLOB off unless ticked); an ad on a finished piece becomes a free variant with the
//   ad's hook and button over the piece's footage, then its 4:5 and 1:1. Both are linked to the ad and shown on its card;
// - "Make an ad from this" on a finished piece: a free video ad with a "Download" end card, its 4:5 and 1:1, and a static draft;
// - "Adapt this ad" on the Ads library: a Radar save with signal 'library' and its note, with or without media, linked
//   both ways; the prompts ask for ad versions.
// Claude runs in demo mode, and in real mode with fake answers where the prompt is read. Hypit is a fake runner that hands
// back a small clip made with ffmpeg. The library is a fixture with made-up brands. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ad-video-'));
const hypitDir = path.join(dir, 'hypit');
fs.mkdirSync(path.join(hypitDir, 'assets'), { recursive: true });
fs.writeFileSync(path.join(hypitDir, 'hypit.runtime.json'), '{}');
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: hypitDir, ENGINE_CREATOR_BASELINE: 'off', ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', CLAUDE_RETRY_MS: '5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

// A 2 s 9:16 clip with sound stands in for what Hypit would hand back, and for the piece's own footage.
const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '2',
  '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip]);

// The fixture library: made-up brands. One TikTok post, one direct video link, one picture only.
const LIB = {
  source: 'Spyglass (test fixture)', collected_at: '2026-10-01T10:00:00Z', queries: [],
  items: [
    { id: 'fx:snackly-tt', brand: 'Snackly', channel: 'TIKTOK', format: 'VIDEO', categories: ['Skit'], title: 'group chat cannot decide dinner',
      hook: 'SECRETWORDS the group chat argues', days_run: 30, impressions: 'Top 5%', media_url: 'https://www.tiktok.com/@snackly/video/7000000000000000001',
      thumbnail_url: 'https://example.com/thumbs/tt.webp', mechanism: 'A skit where the app ends the argument.' },
    { id: 'fx:bitebox-mp4', brand: 'Bitebox', channel: 'META_AD', format: 'VIDEO', categories: ['Text Overlay'], title: 'what should we eat tonight',
      days_run: 12, media_url: 'https://cdn.example.com/ads/bitebox-1.mp4?x=1' },
    { id: 'fx:noshwave-img', brand: 'Noshwave', channel: 'META_AD', format: 'IMAGE', categories: ['Discount or Offer'], title: 'Your first order, sorted',
      days_run: 5, thumbnail_url: 'https://example.com/thumbs/noshwave.webp', media_url: 'https://example.com/ads/noshwave.jpg' },
  ],
  patterns: [],
};
fs.writeFileSync(path.join(dir, 'winning-ads.json'), JSON.stringify(LIB));

// Claude in real mode answers from these; every prompt is kept.
const SCRIPT = {
  framework: 'setup-payoff', hook: 'nobody can pick dinner', duration: 10,
  beats: [{ start: 0.2, end: 3.6, text: 'nobody can pick dinner' }, { start: 4, end: 8, text: 'one swipe', style: 'pink' }], voice: [],
  locked: { capture: 'handheld', light: 'one warm lamp from camera-left', cast: [{ name: 'Sam', look: 'a man in his early twenties with curly dark hair and a grey hoodie' }],
    scene: { place: 'a student kitchen at night', palette: 'cream walls, a coral mug', props: ['a coral mug', 'a charger cable', 'a tea towel'] },
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }] },
  shots: [
    { start: 0, end: 4, action: 'Sam waits at the counter', camera: 'medium shot, static', emotion: 'bored, eyes half shut', uses: ['Sam'],
      opening: 'Sam leans on the counter, seen at chest height', prompt: 'Sam drums his fingers on the counter, slowly', end_state: 'Sam still at the counter' },
    { start: 4, end: 10, action: 'the fries arrive; Sam grins', camera: 'medium shot, slow push-in', emotion: 'delighted, a wide grin', uses: ['Sam', 'fries'],
      opening: 'Sam turns to the cone of fries on the counter', prompt: 'Sam leans in toward the fries, grinning', end_state: 'Sam close to the fries' },
  ],
  prompt: 'Vertical 9:16, one continuous take.', caption: 'Nobody decides.', cta: 'Download',
};
const prompts = [];
const realFetch = globalThis.fetch;
const textOf = c => (typeof c === 'string' ? c : c.find(x => x.type === 'text').text);
globalThis.fetch = async (url, opts = {}) => {
  // The library's example pictures: one is a real picture ad, the rest are not reachable.
  if (String(url).startsWith('https://example.com/')) return /\/ads\/noshwave\.jpg$/.test(url)
    ? new Response(Buffer.from('a jpeg'), { headers: { 'content-type': 'image/jpeg' } }) : new Response('', { status: 404 });
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  const p = textOf(JSON.parse(opts.body).messages[0].content);
  prompts.push(p);
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(/Write \d+ new FeedMe adaptations/.test(p) ? [] : SCRIPT) }], stop_reason: 'end_turn',
    usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};

const production = await import('../lib/production.js');
const adVideo = await import('../lib/ad-video.js');
const libraryAdapt = await import('../lib/library-adapt.js');
const claude = await import('../lib/claude.js');
const statics = await import('../lib/statics.js');
const { createApp } = await import('../server.js');
const { one, all, run, json } = await import('../lib/db.js');
const { pictureFile } = await import('../lib/videopack.js');
const { UPLOAD_DIR, modes, config } = await import('../lib/config.js');

production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_ad_1'); return 'bld_ad_1'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => { throw new Error('not used'); },
});
const real = async fn => { modes.claude = 'real'; config.claude.apiKey = 'sk-test'; try { return await fn(); } finally { modes.claude = 'demo'; config.claude.apiKey = ''; } };

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => { const r = await fetch(base + u, { redirect: 'manual', headers: { cookie } }); return { status: r.status, text: await r.text(), location: r.headers.get('location') }; };
const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const until = async (fn, ms = 60000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 50)); } };
const outputsOf = id => json(production.get(id).outputs, []);
const ratios = id => outputsOf(id).filter(o => o.kind === 'video').map(o => o.ratio || '9:16');

// ---------------------------------------------------------------- the unit, its finished piece and an ad set
const ANALYSIS = { format_name: 'Group chat chaos', format_definition: 'A chat argues.', mechanics: 'The chat argues, the swipe decides.',
  adaptations: [{ title: 'Group order', hook: 'the chat agreed in one swipe', beats: 'chat, swipe, food', why: 'w' }] };
const unitId = Number(run(`INSERT INTO radar_items (url, platform, why, signal, analysis, analysis_status) VALUES ('https://www.tiktok.com/@maker/video/9', 'tiktok', 'w', 'save', ?, 'done')`,
  JSON.stringify(ANALYSIS)).lastInsertRowid);
fs.copyFileSync(clip, path.join(UPLOAD_DIR, 'src-ad-piece.mp4'));
fs.copyFileSync(clip, path.join(UPLOAD_DIR, 'prod-ad-piece.mp4'));
const pieceId = Number(run(`INSERT INTO productions (kind, radar_item_id, adaptation, title, status, upload, upload_kind, upload_meta, duration, outputs, overlay)
  VALUES ('upload', ?, 0, 'Group order', 'done', 'src-ad-piece.mp4', 'video', ?, 2, ?, ?)`, unitId, JSON.stringify({ audio: true, width: 360, height: 640, duration: 2 }),
JSON.stringify([{ kind: 'video', file: 'prod-ad-piece.mp4', label: 'Video 9:16', mime: 'video/mp4' }]),
JSON.stringify({ title: 'Group order', beats: [{ start: 0.1, end: 0.8, text: 'the chat agreed in one swipe' }, { start: 1, end: 2, text: 'dinner, decided' }], cta: '', caption: 'c' })).lastInsertRowid);

const EXAMPLE = { id: 'fx:snackly-tt', brand: 'Snackly', channel: 'TIKTOK', format: 'VIDEO', categories: ['Skit'], title: 'group chat cannot decide dinner',
  hook: 'SECRETWORDS the group chat argues', mechanism: 'A skit where the app ends the argument.' };
const { ads, plan } = claude.cleanAds({ ads: [
  { hook: 'nobody can pick dinner', primary_text: 'Swipe real dishes nearby, together.', headline: 'Dinner, decided', cta_button: 'Download', funnel: 'MOFU',
    pain: 'twenty minutes of "anything is fine"', creative: { use: 'new', brief: 'a screen recording of the group swipe' }, based_on: ['fx:snackly-tt'], why_based: 'the app ends the argument' },
  { hook: 'the group chat agreed in one swipe', primary_text: 'Order together in one go.', headline: 'One order for everyone', cta_button: 'Order now', funnel: 'BOFU',
    objection: '"do i need another account?"', creative: { use: pieceId } },
  { hook: 'your group order, sorted tonight', primary_text: 'Sign up and order together.', headline: 'Group orders, sorted', cta_button: 'Sign up', funnel: 'BOFU',
    creative: { use: 'new', brief: 'friends on a sofa, phones out' } },
] }, { count: 3, pieces: [{ id: pieceId, finished: true, ai: false }], winning: [EXAMPLE] });
const setId = Number(run(`INSERT INTO ad_suggestions (radar_item_id, status, count, data, swap, mode, finished_at) VALUES (?, 'done', 3, ?, '[]', 'demo', CURRENT_TIMESTAMP)`,
  unitId, JSON.stringify({ ads, plan, winning: [EXAMPLE] })).lastInsertRowid);

// ---------------------------------------------------------------- a new creative
test('the shot-list source carries the ad\'s words, the brief, the formats and the example\'s mechanism only', () => {
  const src = adVideo.adSource(ads[0], { examples: [EXAMPLE], unit: { analysis: ANALYSIS } });
  for (const words of ['"nobody can pick dinner"', 'Swipe real dishes nearby, together.', '"Dinner, decided"', 'Button: "Download"', 'Funnel stage: MOFU',
    'twenty minutes of "anything is fine"', 'a screen recording of the group swipe', 'A skit where the app ends the argument.', '9:16', '4:5', '1:1', 'No voucher']) {
    assert.ok(src.includes(words), words);
  }
  assert.doesNotMatch(src, /SECRETWORDS|Snackly/, 'never the example\'s words or brand');
  assert.match(adVideo.adSource(ads[1]), /The objection it answers: "do i need another account\?"/);
});

test('"Make the video ad" on a new creative makes a linked draft: light for MOFU, branded for BOFU, BLOB off unless ticked', async () => {
  const unit = await get(`/units/${unitId}`);
  assert.match(unit.text, new RegExp(`id="ad-1"[\\s\\S]*?action="/units/${unitId}/ads/${setId}/0/video"[\\s\\S]*?Make the video ad`));
  assert.match(unit.text, new RegExp(`id="ad-2"[\\s\\S]*?action="/units/${unitId}/ads/${setId}/1/video"[\\s\\S]*?Free: its hook and button over #${pieceId}`));

  const r = await post(`/units/${unitId}/ads/${setId}/0/video`, { duration: '10' });
  const id = Number(/^\/productions\/(\d+)$/.exec(r.headers.get('location'))?.[1]);
  assert.ok(id, r.headers.get('location'));
  await until(() => production.get(id).script_status === 'done');
  const p = production.get(id);
  assert.equal(p.kind, 'generate');
  assert.equal(p.radar_item_id, unitId);
  assert.equal(p.adaptation, null);
  assert.deepEqual([p.ad_set_id, p.ad_n, p.branding, p.mascot], [setId, 0, 'light', 0]);
  assert.equal(json(p.brief).from, 'ad');
  assert.ok(p.estimate_usd > 0, 'the usual estimate');

  // the BOFU one is branded; a tick brings BLOB in; clicking again rewrites the same draft
  const r2 = await post(`/units/${unitId}/ads/${setId}/2/video`, { duration: '8', mascot: '1' });
  const id2 = Number(/(\d+)$/.exec(r2.headers.get('location'))[1]);
  await until(() => production.get(id2).script_status === 'done');
  assert.deepEqual([production.get(id2).branding, production.get(id2).mascot, production.get(id2).ad_n], ['branded', 1, 2]);
  const again = await post(`/units/${unitId}/ads/${setId}/2/video`, { duration: '8' });
  assert.equal(again.headers.get('location'), `/productions/${id2}`);
  await until(() => production.get(id2).script_status === 'done');
  assert.equal(production.get(id2).mascot, 0);

  // one Claude call with the ad's words as the source, as develop does
  const from = prompts.length;
  run(`UPDATE productions SET script_status = 'pending' WHERE id = ?`, id);
  await real(() => adVideo.writeScript(id));
  assert.equal(prompts.length - from, 1);
  assert.match(prompts.at(-1), /Made from a paid ad suggestion[\s\S]*"nobody can pick dinner"[\s\S]*Swipe real dishes nearby, together\.[\s\S]*Button: "Download"/);
  assert.equal(production.get(id).script_status, 'done');

  // the production page shows the ad and rewrites from it; the ad card links to the draft
  const page = await get(`/productions/${id}`);
  assert.match(page.text, /<h2>The ad<\/h2>[\s\S]*nobody can pick dinner/);
  assert.match(page.text, new RegExp(`action="/units/${unitId}/ads/${setId}/0/video"[\\s\\S]*?Write the shot list again`));
  assert.match(page.text, /Generate the video/);
  const card = (await get(`/units/${unitId}`)).text.split('id="ad-1"')[1].split('id="ad-2"')[0];
  assert.match(card, new RegExp(`Made from this ad[\\s\\S]*href="/productions/${id}"`));
});

// ---------------------------------------------------------------- an ad on a finished piece
test('"Make the video ad" on a finished piece: a free variant with the ad\'s words, then its 4:5 and 1:1, shown on the ad card', async () => {
  const from = prompts.length;
  const r = await real(() => post(`/units/${unitId}/ads/${setId}/1/video`));
  assert.match(msg(r), /^Making video ad #\d+ on its piece, then its 4:5 and 1:1\. Free/);
  const id = Number(/#(\d+)/.exec(msg(r))[1]);
  const v = production.get(id);
  assert.deepEqual([v.kind, v.parent_id, v.variant_axis, v.ad_set_id, v.ad_n], ['variant', pieceId, 'ad', setId, 1]);
  const words = json(v.overlay);
  assert.equal(words.beats[0].text, 'the group chat agreed in one swipe');
  assert.ok(words.beats[0].end - words.beats[0].start >= 0.9, 'the hook stays up to the next words');
  assert.equal(words.beats[1].text, 'dinner, decided', 'the body stays');
  assert.equal(words.cta, 'Order now');
  assert.equal(words.caption, 'Order together in one go.');
  assert.equal(prompts.length, from, 'no Claude call');
  await until(() => production.get(id).status === 'done' && ratios(id).length === 3);
  assert.deepEqual(ratios(id), ['9:16', '4:5', '1:1']);
  assert.equal(production.get(id).cost_usd, 0);

  const card = (await get(`/units/${unitId}`)).text.split('id="ad-2"')[1].split('id="ad-3"')[0];
  assert.match(card, new RegExp(`Made from this ad[\\s\\S]*href="/productions/${id}"`));
  const out = outputsOf(id);
  for (const ratio of ['4:5', '1:1']) assert.match(card, new RegExp(`href="/productions/${id}/file/${out.findIndex(o => o.ratio === ratio)}\\?download=1">Download video ${ratio}`));

  // a static made from the ad shows on its card too
  const sid = await statics.create({ setId, n: 1 });
  assert.match((await get(`/units/${unitId}`)).text.split('id="ad-2"')[1].split('id="ad-3"')[0], new RegExp(`href="/productions/${sid}"`));

  // while it renders, a second click is refused
  run(`UPDATE productions SET status = 'running' WHERE id = ?`, id);
  assert.equal(msg(await post(`/units/${unitId}/ads/${setId}/1/video`)), 'This video ad is already being made.');
  run(`UPDATE productions SET status = 'done' WHERE id = ?`, id);
});

test('"Make an ad from this" on a finished piece: a video ad with a Download end card, its 4:5 and 1:1, and a static draft', async () => {
  const unit = await get(`/units/${unitId}`);
  assert.match(unit.text, new RegExp(`id="piece-${pieceId}"[\\s\\S]*?action="/productions/${pieceId}/make-ad"[\\s\\S]*?Make an ad from this`));
  const r = await post(`/productions/${pieceId}/make-ad`, { back: `/units/${unitId}#piece-${pieceId}` });
  assert.match(r.headers.get('location'), new RegExp(`^/units/${unitId}\\?ok=.*#piece-${pieceId}$`));
  const [, vid, sid] = /video ad #(\d+)[\s\S]*Static #(\d+)/.exec(msg(r)).map(Number);
  const words = json(production.get(vid).overlay);
  assert.equal(words.cta, 'Download');
  assert.equal(words.beats[0].text, 'the chat agreed in one swipe', 'its own words');
  await until(() => production.get(vid).status === 'done' && ratios(vid).length === 3);
  const st = production.get(sid);
  assert.equal(st.kind, 'static');
  assert.equal(statics.designOf(st).words.headline, 'the chat agreed in one swipe');
  // only a finished video takes it
  assert.match(msg(await post(`/productions/${sid}/make-ad`)), /made from a finished video/);
});

// ---------------------------------------------------------------- the Ads library
test('"Adapt this ad" makes a library save from a TikTok post, a direct video or the words only, and links both ways', async () => {
  let lib = await get('/library');
  assert.match(lib.text, /id="ex-fx:snackly-tt"[\s\S]*?action="\/library\/adapt"[\s\S]*?Adapt this ad[\s\S]*?Claude is in demo mode: no cost\./);
  assert.match(lib.text, /id="ex-fx:noshwave-img"[\s\S]*?Adapt this ad[\s\S]*?No video to download: it reads the ad(?:'|&#39;)s picture and words\./);
  modes.claude = 'real';
  assert.match(libraryAdapt.costLine(LIB.items[0]), /one Claude call, about \$0\.08/);
  modes.claude = 'demo';

  const r = await post('/library/adapt', { example: 'fx:snackly-tt', back: '/library#ex-fx:snackly-tt' });
  const id = Number(/^\/radar\/(\d+)\?ok=/.exec(r.headers.get('location'))?.[1]);
  assert.ok(id, r.headers.get('location'));
  let item = one('SELECT * FROM radar_items WHERE id = ?', id);
  assert.deepEqual([item.signal, item.platform, item.library_id], ['library', 'tiktok', 'fx:snackly-tt']);
  assert.equal(item.url, 'https://www.tiktok.com/@snackly/video/7000000000000000001');
  assert.match(item.why, /^Adapted from the ads library: Snackly\. A winning ad \(ran 30 days[^)]*\): adapt it as a FeedMe ad, part by part: style, layout, copy, strategy\./);
  await until(() => one('SELECT analysis_status FROM radar_items WHERE id = ?', id).analysis_status === 'done');
  item = one('SELECT * FROM radar_items WHERE id = ?', id);
  assert.ok(json(item.analysis).parts?.strategy, 'the normal analysis ran, with its four parts');
  assert.deepEqual(json(item.analysis).adaptations, [], 'nothing is adapted before the team gives its directions');
  assert.equal(all('SELECT id FROM productions WHERE radar_item_id = ?', id).length, 0, 'no automatic shot list: the analysis is the only paid call');
  // a second click gives the same save back
  assert.match(decodeURIComponent((await post('/library/adapt', { example: 'fx:snackly-tt' })).headers.get('location')), new RegExp(`^/radar/${id}\\?ok=Already in the Radar as #${id}\\.`));

  // a direct video link is downloaded by the video pack; a picture only keeps the words and the thumbnail
  const mp4 = Number(/(\d+)\?/.exec((await post('/library/adapt', { example: 'fx:bitebox-mp4' })).headers.get('location'))[1]);
  assert.deepEqual(Object.values(one('SELECT platform, url FROM radar_items WHERE id = ?', mp4)), ['web', 'https://cdn.example.com/ads/bitebox-1.mp4?x=1']);
  const img = Number(/(\d+)\?/.exec((await post('/library/adapt', { example: 'fx:noshwave-img' })).headers.get('location'))[1]);
  await until(() => one('SELECT analysis_status FROM radar_items WHERE id = ?', img).analysis_status === 'done');
  const pic = one('SELECT * FROM radar_items WHERE id = ?', img);
  assert.deepEqual([pic.platform, pic.url, pic.thumbnail_url, pic.title, pic.pack], ['web', 'https://example.com/ads/noshwave.jpg', 'https://example.com/thumbs/noshwave.webp', 'Your first order, sorted', null]);
  assert.ok(json(pic.analysis).parts, 'the analysis works from the caption and the picture');
  assert.equal(pictureFile(img), 'picture.jpg', 'the ad\'s own picture is kept with the save');
  const own = await get(`/radar/${img}`);
  assert.match(own.text, new RegExp(`<img class="player-pic" src="/radar/${img}/media/picture.jpg" alt="The ad's picture">`));
  assert.match(own.text, /<option value="photo" selected>A picture<\/option>[\s\S]*<option value="ad" selected>an ad<\/option>/, 'a picture ad makes a picture, as an ad, by default');
  assert.equal((await get(`/radar/${img}/media/picture.jpg`)).status, 200);

  // the library card links to the save, and the unit page back to the library
  lib = await get('/library');
  assert.match(lib.text, new RegExp(`id="ex-fx:snackly-tt"[\\s\\S]*?Adapted: <a href="/radar/${id}">Radar save #${id}</a> · <a href="/units/${id}">its content unit</a>`));
  const unit = await get(`/units/${img}`);
  assert.match(unit.text, /a winning ad in <a href="\/library\?all=1#ex-fx:noshwave-img">the Ads library<\/a>/);
  assert.match(unit.text, /Open the original/);
  assert.equal((await get(`/radar/${img}`)).status, 200);
  assert.match(msg(await post('/library/adapt', { example: 'fx:gone' })), /not in the library any more/);
});

test('the analysis and the parts prompts of a library save say it is a winning ad, adapted part by part', async () => {
  const item = one('SELECT * FROM radar_items WHERE library_id = ?', 'fx:noshwave-img');
  const from = prompts.length;
  await real(async () => {
    await claude.analyzeRadarItem(item, 'rulebook').catch(() => {});
    await claude.readParts({ item, analysis: json(item.analysis) }).catch(() => {});
  });
  const [analysis, read] = prompts.slice(from);
  for (const p of [analysis, read]) assert.match(p, /A winning ad from the team's Ads library \(a video or picture from the web\), saved to be adapted as FeedMe ads, part by part/);
  assert.match(analysis, /Adapted from the ads library: Noshwave/);
  assert.match(read, /The curator's note: Adapted from the ads library: Noshwave/);
  const save = one('SELECT * FROM radar_items WHERE signal = ? LIMIT 1', 'save');
  await real(() => claude.analyzeRadarItem(save, 'rulebook').catch(() => {}));
  assert.doesNotMatch(prompts.at(-1), /Ads library/, 'a curator\'s save reads as before');
});
