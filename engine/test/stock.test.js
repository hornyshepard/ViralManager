// Stock clips (lib/stock.js): a plan becomes moments, each moment gets free Pixabay clips checked by Claude, a person
// picks, and the clips become the footage of an upload-like production. Claude runs in demo mode, Pixabay is a fake
// that answers with made-up hits and small local MP4s, and Hypit is a fake runner (as in productions.test.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-stock-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
const KEY = 'test-pixabay-key-123456';
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: hypitDir, APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0', PIXABAY_API_KEY: KEY,
});

// What Pixabay's files stand in for: an 8 s landscape clip and a thumbnail; and what Hypit hands back.
const clip = path.join(dir, 'stock.mp4');
const thumb = path.join(dir, 'thumb.jpg');
const rendered = path.join(dir, 'rendered.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30', '-t', '8', '-pix_fmt', 'yuv420p', clip]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180', '-frames:v', '1', thumb]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '10', '-pix_fmt', 'yuv420p', rendered]);

const production = await import('../lib/production.js');
const stock = await import('../lib/stock.js');
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_stock_1'); return 'bld_stock_1'; },
  get: async ({ to }) => { fs.copyFileSync(rendered, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

// Pixabay: for a search q, five hits with ids from q. 1 is 4K landscape, 2 is off-topic (its tags lack q), 3 is 1080p
// only (soft), 4 is portrait, 5 is too short. Files are the local clip and thumbnail.
const calls = { search: 0, files: 0, queries: [] };
let failSearch = false;
const hit = (id, q, tags, duration, videos) => ({ id, pageURL: `https://pixabay.com/videos/clip-${id}/`, user: `maker${id % 10}`, tags, duration, videos });
const file = (id, size, width, height) => ({ url: `https://cdn.pixabay.test/${id}-${size}.mp4`, width, height, thumbnail: `https://cdn.pixabay.test/${id}.jpg` });
stock.setFetcher(async url => {
  const u = new URL(url);
  if (u.hostname === 'pixabay.com') {
    calls.search++;
    if (failSearch) return new Response('{}', { status: 500 });
    const q = u.searchParams.get('q');
    calls.queries.push(q);
    assert.equal(u.searchParams.get('key'), KEY);
    const base = [...q].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 100000 * 10;
    return Response.json({ total: 5, hits: [
      hit(base + 1, q, `${q}, food, city`, 8, { large: file(base + 1, 'large', 3840, 2160), small: file(base + 1, 'small', 1280, 720), tiny: file(base + 1, 'tiny', 640, 360) }),
      hit(base + 2, q, 'bird, nature, moon', 8, { large: file(base + 2, 'large', 3840, 2160) }),
      hit(base + 3, q, q, 8, { medium: file(base + 3, 'medium', 1920, 1080), small: file(base + 3, 'small', 1280, 720) }),
      hit(base + 4, q, `people, ${q}`, 8, { large: file(base + 4, 'large', 2160, 3840), small: file(base + 4, 'small', 720, 1280) }),
      hit(base + 5, q, q, 1, { large: file(base + 5, 'large', 3840, 2160) }),
    ] });
  }
  calls.files++;
  return new Response(fs.readFileSync(url.endsWith('.jpg') ? thumb : clip));
});

let server, base;
let cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => { const r = await fetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 25)); } };
const msg = r => { const l = new URL(r.headers.get('location'), base); return decodeURIComponent(l.searchParams.get('err') || l.searchParams.get('ok') || ''); };

// A save with one adaptation written in detail: timed beats with on-screen words, 10 s.
const deep = { deep: true, title: 'Fridge says no', hook: 'the fridge: zero help', idea: 'An empty fridge, a swipe, food.', route: 'generate', format: 'video',
  timed_beats: [{ t: '0-3s', role: 'hook', ours: 'an empty fridge at night', on_screen: 'the fridge: zero help' },
    { t: '3-6s', role: 'turn', ours: 'a thumb swipes on a phone', on_screen: 'so you just swipe' },
    { t: '6-10s', role: 'payoff', ours: 'fries arrive', on_screen: '' }],
  pacing: { duration_s: 10 }, cta: 'Stop scrolling. Just eat.', caption: 'the fridge said no. #feedme' };
const saveWith = adaptations => Number(run(`INSERT INTO radar_items (url, platform, why, analysis, analysis_status) VALUES (?, 'tiktok', 'w', ?, 'done')`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, JSON.stringify({ format_name: 'POV', mechanics: 'a loop', adaptations })).lastInsertRowid);

test('Pixabay hits: tags must carry the search, short clips go, portrait and 4K before soft, a smaller file to preview', () => {
  const body = { hits: [
    { id: 1, tags: 'french fries, food', duration: 10, videos: { medium: { url: 'm1', width: 1920, height: 1080 } } },
    { id: 2, tags: 'potato, chips', duration: 10, videos: { large: { url: 'l2', width: 3840, height: 2160 } } },
    { id: 3, tags: 'fries, french, snack', duration: 10, videos: { large: { url: 'l3', width: 3840, height: 2160, thumbnail: 't3' }, small: { url: 's3', width: 1280, height: 720 }, tiny: { url: 't', width: 640, height: 360 } } },
    { id: 4, tags: 'french fries', duration: 2, videos: { large: { url: 'l4', width: 3840, height: 2160 } } },
    { id: 5, tags: 'french fries', duration: 10, videos: { large: { url: 'l5', width: 1440, height: 2560 }, medium: { url: 'm5', width: 1080, height: 1920 }, small: { url: 's5', width: 720, height: 1280 } } },
  ] };
  const out = stock.clipsOf(body, 'french fries', 3);
  assert.deepEqual(out.map(c => c.id), [3, 5, 1], 'off-topic and too-short clips go; soft 1080p last');
  assert.deepEqual(out.map(c => c.quality), ['4k', 'portrait', 'soft']);
  assert.equal(out[0].full.url, 'l3', '4K landscape is cut from the 4K file');
  assert.equal(out[0].preview.url, 's3', 'the preview is the smallest file at least 720 on its short side');
  assert.equal(out[1].full.url, 'm5', 'portrait: the smallest file at least 1080 wide');
  assert.equal(out[0].thumb, 't3');
});

test('Claude\'s plan is cleaned: moments cover the length with no gap, searches are one or two plain words', () => {
  const m = claude.cleanStockPlan({ moments: [
    { start: 6, shows: 'fries', terms: ['French Fries!', 'chips in a paper cone at night', 'FeedMe burger'] },
    { start: 0.4, shows: 'fridge', terms: ['fridge'] },
    { start: 3, shows: 'phone', terms: ['smartphone'] },
    { start: 3.5, shows: 'too close', terms: ['hand'] },
    { start: 9.6, shows: 'too late', terms: ['table'] },
    { start: 5, shows: 'no terms', terms: [] },
  ] }, 10);
  assert.deepEqual(m.map(x => [x.start, x.end]), [[0, 3], [3, 6], [6, 10]]);
  assert.deepEqual(m[2].terms, ['french fries', 'chips in a', 'burger'], 'lower case, no punctuation, at most three words, no brand');
  assert.equal(claude.stockTerm(' Amsterdam  Canal?? '), 'amsterdam canal');
  assert.deepEqual(claude.cleanStockPlan({ moments: [] }, 10), []);
});

test('Claude\'s check is matched by image; the pick prefers fit, then no logo, and never a wrong clip', () => {
  const v = claude.cleanStockCheck({ clips: [{ image: 2, fit: 9, brands: 'none', face: true, best: 2 }, { image: 1, fit: -1, brands: 'Nike shoes', best: 7 }] }, 3);
  assert.deepEqual(v[0], { fit: 0, brands: 'Nike shoes', face: false, best: 1, note: '' });
  assert.deepEqual(v[1], { fit: 3, brands: '', face: true, best: 2, note: '' });
  assert.equal(v[2], null);
  assert.equal(stock.choose([{ check: { fit: 2, brands: '' } }, { check: { fit: 3, brands: 'Nike' } }, { check: { fit: 3, brands: '' } }]), 2);
  assert.equal(stock.choose([{ check: { fit: 2, brands: '' } }, { check: { fit: 3, brands: 'Nike' } }]), 1, 'a better fit with a logo still wins over a weak one');
  assert.equal(stock.choose([{ check: { fit: 0, brands: '' } }]), null, 'nothing that fits is picked for you');
  assert.equal(stock.choose([{ check: null }]), 0, 'an unchecked clip can be picked');
  assert.deepEqual(stock.startsFor(8, 3), [0.5, 2.4, 4.3]);
});

let itemId, pid;
test('an adaptation becomes moments with checked clips to pick from, and the page says where they come from', async () => {
  itemId = saveWith([deep]);
  const radar = (await get(`/radar/${itemId}`)).text;
  assert.match(radar, /Or make it from stock clips, free/);
  assert.match(radar, new RegExp(`action="/radar/${itemId}/adaptations/0/stock"`));

  const r = await post(`/radar/${itemId}/adaptations/0/stock`);
  assert.equal(r.status, 302);
  pid = Number(r.headers.get('location').split('/').pop());
  await until(() => production.get(pid).status === 'draft');
  const p = production.get(pid);
  assert.equal(p.kind, 'upload');
  assert.equal(p.upload_source, 'stock');
  assert.equal(p.upload, null, 'no footage until a person picks');
  const st = stock.stockOf(p);
  assert.equal(st.moments.length, 3);
  assert.deepEqual(st.moments.map(m => [m.start, m.end]), [[0, 3], [3, 6], [6, 10]]);
  assert.deepEqual(st.words.beats.map(b => b.text), ['the fridge: zero help', 'so you just swipe'], 'a plan in detail brings its own words, word for word');
  for (const m of st.moments) {
    assert.equal(m.candidates.length, 3, 'three clips a moment: the off-topic and the too-short ones are gone');
    assert.deepEqual(m.candidates.map(c => c.quality), ['4k', 'portrait', 'soft']);
    assert.ok(m.candidates.every(c => c.check && c.at.length === 3));
    assert.equal(m.choice, 0, 'Claude\'s pick');
  }
  const ids = st.moments.flatMap(m => m.candidates.map(c => c.id));
  assert.equal(new Set(ids).size, ids.length, 'no clip shows in two moments');

  const page = (await get(`/productions/${pid}`)).text;
  assert.match(page, /Pick the clips/);
  assert.match(page, /pick the clips<\/span>/, 'the status says what to do');
  assert.match(page, /Clips from <a href="https:\/\/pixabay.com\/"/, 'Pixabay is named where its clips show');
  assert.match(page, /name="pick_2" value="0" checked/);
  assert.match(page, /On screen: <q>the fridge: zero help<\/q>/);
  const preview = /<video src="(\/stock\/[^"]+)"/.exec(page)[1];
  assert.equal((await get(preview)).status, 200, 'previews are served from our own copy');
  assert.equal((await get('/stock/..%2Fengine.db')).status, 404);
  assert.equal((await get('/stock/notes.txt')).status, 404);
});

test('searches are kept for 24 hours; the key never shows in an error', async () => {
  const before = calls.search;
  await stock.search(stock.stockOf(production.get(pid)).moments[0].terms[0], { minSeconds: 2 });
  assert.equal(calls.search, before, 'the same search is not sent again');
  failSearch = true;
  await assert.rejects(stock.search('a new search'), e => /HTTP 500/.test(e.message) && !e.message.includes(KEY));
  failSearch = false;
});

test('a moment is searched again with the team\'s own words, without touching the others', async () => {
  const before = stock.stockOf(production.get(pid));
  const r = await post(`/productions/${pid}/stock/search`, { moment: '2', term: 'Burger!' });
  assert.match(msg(r), /Searching/);
  await until(() => production.get(pid).status === 'draft');
  const after = stock.stockOf(production.get(pid));
  assert.equal(after.moments[2].term_used, 'burger');
  assert.ok(calls.queries.includes('burger'));
  assert.deepEqual(after.moments[0].candidates.map(c => c.id), before.moments[0].candidates.map(c => c.id));
  assert.ok(!after.moments[2].candidates.some(c => before.moments[2].candidates.some(b => b.id === c.id)), 'other clips');

  // The same words again find nothing new: the clips stay, and the page says so.
  await post(`/productions/${pid}/stock/search`, { moment: '2', term: 'burger' });
  await until(() => production.get(pid).status === 'draft');
  const again = stock.stockOf(production.get(pid));
  assert.deepEqual(again.moments[2].candidates.map(c => c.id), after.moments[2].candidates.map(c => c.id));
  assert.match((await get(`/productions/${pid}`)).text, /No other clips found for &quot;burger&quot;: try other words./);
});

test('the picked clips become the footage, and the plan\'s words go over it for free', async () => {
  const r = await post(`/productions/${pid}/stock/make`, { pick_0: '1', pick_1: '0', start_1: '99', pick_2: '2', start_2: '0.5' });
  assert.match(msg(r), /Making the video/);
  await until(() => ['done', 'error'].includes(production.get(pid).status), 60000);
  const p = production.get(pid);
  assert.equal(p.status, 'done', p.error || '');
  assert.ok(p.upload && fs.existsSync(path.join(process.env.ENGINE_DATA_DIR, 'uploads', p.upload)));
  const meta = JSON.parse(p.upload_meta);
  assert.equal(meta.width, 1080);
  assert.equal(meta.height, 1920);
  assert.equal(meta.audio, false);
  assert.ok(Math.abs(meta.duration - 10) < 0.2, `10 s of footage, got ${meta.duration}`);
  const st = stock.stockOf(p);
  assert.deepEqual(st.moments.map(m => m.choice), [1, 0, 2]);
  assert.equal(st.moments[1].start_at, 4.9, 'a start past the clip\'s end is pulled back: 8 s clip, 3 s moment');
  assert.equal(st.moments[2].start_at, 0.5);
  const overlay = JSON.parse(p.overlay);
  assert.deepEqual(overlay.beats.map(b => b.text), ['the fridge: zero help', 'so you just swipe']);
  assert.equal(overlay.cta, 'Stop scrolling. Just eat.');
  assert.equal(p.cost_usd, 0);
  assert.equal(production.footageOf(p), p.upload, 'its free variants use the same footage');
  const page = (await get(`/productions/${pid}`)).text;
  assert.match(page, /Stock clips/);
  assert.match(page, /on Pixabay<\/li>/, 'the finished page lists where each clip comes from');
  assert.match((await post(`/productions/${pid}/stock/search`, {}).then(msg)), /already made/);
});

test('a shot list for AI footage can be made from stock clips instead, with its own words', async () => {
  const gen = Number(run(`INSERT INTO productions (kind, radar_item_id, adaptation, title, duration, script, script_status, status) VALUES ('generate', ?, 0, '3am', 10, ?, 'done', 'draft')`,
    itemId, JSON.stringify({ title: '3am', hook: 'POV: 3am', cta: 'Just eat.', caption: 'c', beats: [{ start: 0.1, end: 2.5, text: 'POV: 3am, still not fed', style: 'white' }],
      shots: [{ start: 0, end: 5, action: 'Robin opens an empty fridge' }, { start: 5, end: 10, action: 'Robin opens a food bag' }] })).lastInsertRowid);
  const page = (await get(`/productions/${gen}`)).text;
  assert.match(page, /Or make it from stock clips/);
  const r = await post(`/productions/${gen}/stock`);
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => production.get(id).status === 'draft');
  const st = stock.stockOf(production.get(id));
  assert.equal(st.of, gen);
  assert.deepEqual(st.words.beats.map(b => b.text), ['POV: 3am, still not fed']);
  assert.match((await get(`/productions/${gen}`)).text, new RegExp(`/productions/${id}"`), 'the shot list links to its stock version');
});

test('without a Pixabay key the button says what is missing, and nothing starts', async () => {
  delete process.env.PIXABAY_API_KEY;
  try {
    const id = saveWith([{ title: 'plain', hook: 'h', beats: 'b', why: 'w' }]);
    const page = (await get(`/radar/${id}`)).text;
    assert.match(page, /Needs a free Pixabay key: PIXABAY_API_KEY/);
    const r = await post(`/radar/${id}/adaptations/0/stock`);
    assert.match(msg(r), /PIXABAY_API_KEY/);
    assert.equal(one(`SELECT COUNT(*) n FROM productions WHERE radar_item_id = ?`, id).n, 0);
  } finally { process.env.PIXABAY_API_KEY = KEY; }
});
