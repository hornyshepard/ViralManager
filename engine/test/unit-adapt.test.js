// Adapt in detail and the adaptation chat (lib/adapt.js, claude.adaptDeep and claude.adaptChat, routes/radar.js):
// a Radar save's adaptations written from everything the system knows, appended and never replacing, checked with the
// swap test, shown on the save's page, and used by the shot list and by uploaded footage.
// Claude is simulated (real mode, fake answers), so the prompts can be read; a few steps switch to demo mode.
// Hypit is replaced by a fake runner that hands back a small generated MP4 (ffmpeg).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-adapt-'));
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

const clip = path.join(dir, 'clip.mp4');
const photo = path.join(dir, 'photo.jpg');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=600x800', '-frames:v', '1', photo]);
const footage = path.join(dir, 'footage.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '4', '-pix_fmt', 'yuv420p', footage]);

// ---------------------------------------------------------------- the fake Claude
// Each call is recorded with its task (read from the prompt) and answered from `answers`, which the tests set.
const calls = [];
const answers = {};
const taskOf = p => (/THE SWAP TEST/.test(p) ? 'swap' : /The team asked to make these pieces more FeedMe/.test(p) ? 'rewrite' : /THE TEAM'S CHAT/.test(p) ? 'chat'
  : /new FeedMe adaptations of this/.test(p) ? 'adapt' : /-second script for this concept/.test(p) ? 'script'
    : /The team uploaded its own/.test(p) ? 'overlay' : 'other');
const SCRIPT = { framework: 'setup-payoff', hook: 'x', beats: [{ start: 0.2, end: 2, text: 'x' }], voice: [],
  locked: { capture: 'handheld', light: 'a window on the left', cast: [{ name: 'Sam', look: 'a man in his twenties in a grey hoodie' }],
    scene: { place: 'a kitchen', palette: 'cream', props: ['a mug', 'a cable', 'a towel'] }, food: [] },
  shots: [{ start: 0, end: 8, action: 'Sam swipes', opening: 'Sam at the counter', camera: 'medium shot, static', emotion: 'calm, eyes on the phone',
    uses: ['Sam'], prompt: 'Sam swipes once', end_state: 'Sam smiles' }], prompt: 'p', caption: 'c', cta: 'just eat.' };
const OVERLAY = { title: 't', beats: [{ start: 0.2, end: 2.5, text: 'the group chat says anything' }], cta: 'just eat.', caption: 'c' };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
  const body = JSON.parse(opts.body);
  const content = body.messages[0].content;
  const prompt = Array.isArray(content) ? content.at(-1).text : content;
  const task = taskOf(prompt);
  calls.push({ task, prompt, images: Array.isArray(content) ? content.length - 1 : 0 });
  const pick = a => (typeof a === 'function' ? a(prompt) : a);
  const answer = task === 'swap' ? pick((answers.swap || []).shift() || (p => [...p.matchAll(/^(\d+)\. \[/gm)].map(m => ({ n: Number(m[1]), verdict: 'ours', anchor: 'swipe' }))))
    : task === 'script' ? SCRIPT : task === 'overlay' ? OVERLAY : pick(answers[task]);
  return new Response(JSON.stringify({ content: [{ type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }],
    stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
};
const callsOf = task => calls.filter(c => c.task === task);

const db = await import('../lib/db.js');
const { one, run } = db;
const { modes } = await import('../lib/config.js');
const claude = await import('../lib/claude.js');
const adapt = await import('../lib/adapt.js');
const production = await import('../lib/production.js');
const jobs = await import('../lib/jobs.js');
const { PACK_DIR } = await import('../lib/videopack.js');
const { createApp } = await import('../server.js');

production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_adapt_1'); return 'bld_adapt_1'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

// ---------------------------------------------------------------- a save with its analysis and video pack
db.run(`UPDATE brand_rules SET rule = 'lowercase, meme style, short' WHERE section = 'Voice'`);
db.run(`UPDATE brand_rules SET rule = 'The sign-up voucher: €5, €10 or €15, one value per ad.' WHERE section = 'Offer: deals and call to action'`);
const ANALYSIS = {
  format_name: 'The hate-comment spiral', format_definition: 'One comment, a long dramatic reaction.', mechanics: 'A tiny trigger, a huge reaction.',
  video_summary: 'A creator reads one comment and collapses.', hook: { visual: 'a face at the phone', verbal: '', on_screen_text: 'me after one hate comment', why: 'relatable' },
  structure: [{ t: '0-2s', block: 'hook', what: 'reads the comment', job: 'stop the scroll' }, { t: '2-5s', block: 'turn', what: 'the slow collapse', job: 'escalate' },
    { t: '5-7.2s', block: 'payoff', what: 'lies on the floor', job: 'release' }],
  keep: 'the tiny trigger, the huge reaction', avoid: "the creator's face and sound", weak_points: ['no product'],
  adaptations: [{ title: 'Base 1', hook: 'base one', beats: 'a · b', why: 'w', mascot: false }, { title: 'Base 2', hook: 'base two', beats: 'a · b', why: 'w', mascot: true },
    { title: 'Base 3', hook: 'base three', beats: 'a · b', why: 'w', mascot: false }],
  fit_score: 4, basis: 'frames', kb_refs: [], anatomy: {},
};
const PACK = { version: 1, source: 'download', platform: 'tiktok', duration: 7.2, width: 720, height: 1280, cuts: 3, cut_times: [2, 4.1, 5.5], avg_shot_s: 2.4,
  music: { verdict: 'music only' }, lufs: -14, speech: { language: 'en', words: 12, text: 'okay so somebody said my bread looks sad', segments: [{ from: 0.5, to: 3, text: 'okay so somebody said my bread looks sad' }] },
  stats: { music: 'Wonderful, Wonderful · Johnny Mathis', views: 823700, likes: 138200, description: 'me after one hate comment' },
  sheets: { stamps: [0.3, 1, 2, 3], hook: 'sheet.jpg', timeline: [] }, errors: [] };
const itemId = Number(run(`INSERT INTO radar_items (url, platform, territory, mechanism, why, signal, analysis, analysis_status, analysis_mode, pack, author_name)
  VALUES ('https://www.tiktok.com/@a/video/1', 'tiktok', 'Indecision: what do we eat?', 'Absurd escalation', 'the tiny trigger is us choosing dinner', 'save', ?, 'done', 'claude', ?, '@sydney')`,
JSON.stringify(ANALYSIS), JSON.stringify(PACK)).lastInsertRowid);
fs.mkdirSync(path.join(PACK_DIR, String(itemId)), { recursive: true });
fs.writeFileSync(path.join(PACK_DIR, String(itemId), 'sheet.jpg'), fs.readFileSync(photo));

// A full adaptation as Claude would write it.
const full = (k, route = 'generate', extra = {}) => ({
  title: `Version ${k}`, idea: `The dinner spiral ${k}`, anchor: 'the swipe', anchor_words: 'swipe',
  funnel: ['TOFU', 'MOFU', 'BOFU'][k % 3], use: 'organic', format: route === 'photo' ? 'photo' : 'video', route,
  beats: [{ t: '0-2.2s', role: 'hook', ours: `the group chat asks what to eat ${k}`, on_screen: `hook ${k} the chat says anything` },
    { t: '2.2-5.5s', role: 'turn', ours: 'the slow collapse on the sofa', on_screen: '' }, { t: '5.5-8s', role: 'payoff', ours: 'one swipe, dinner picked', on_screen: 'swipe. eat.' }],
  hook: `hook ${k} the chat says anything`, caption: 'the thumb decides #feedme', cta: 'just eat.',
  pacing: { duration_s: 8, cuts: 3, words_per_second: 1.5 }, sound: { kind: 'tiktok', name: 'Wonderful, Wonderful · Johnny Mathis', note: 'cut on the beat' },
  film_list: [{ shot: `the phone on the sofa ${k}`, framing: 'close-up, vertical', duration_s: 2.2, who: 'Alina', props: 'a phone, a blanket', tip: 'daylight' }],
  mascot: false, why: 'the swipe ends the spiral', risk: 'without the swipe it is any app', ...extra,
});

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

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const postFile = (u, file, type, fields = {}, uid = 1) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append('file', new Blob([fs.readFileSync(file)], { type }), path.basename(file));
  return fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid] }, body: fd });
};
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const item = () => one('SELECT * FROM radar_items WHERE id = ?', itemId);
const adaptations = () => JSON.parse(item().analysis).adaptations;

// ---------------------------------------------------------------- the prompt and the parse
test('the prompt reads the rulebook first, then the analysis with its timed structure, the pacing, the song and the frames', async () => {
  answers.adapt = [full(1), full(2, 'film'), full(3, 'photo')];
  const before = calls.length;
  const out = await claude.adaptDeep({ item: item(), analysis: ANALYSIS, brand: db.brandText(), pack: PACK, images: [{ data: 'aGk=' }], learnings: '- hook type = curiosity: share rate 1.20%' });
  const c = calls[before];
  assert.equal(c.task, 'adapt');
  assert.equal(c.images, 1, 'the contact sheet goes with the prompt');
  assert.match(c.prompt, /^FeedMe rulebook \(the brand: it comes first, and it wins when anything below disagrees with it\):\n- /);
  const at = s => c.prompt.indexOf(s);
  assert.ok(at('- Voice: lowercase, meme style') < at('Creative playbook') && at('Creative playbook') < at('THE ANALYSIS') && at('THE ANALYSIS') < at('VIDEO PACK'), 'rulebook, playbook, analysis, pack');
  assert.match(c.prompt, /## Only say what is true/, 'the slip-box notes for scripts, with the claims note');
  assert.match(c.prompt, /- hook type = curiosity: share rate 1\.20%/, 'Learnings');
  assert.match(c.prompt, /Why it is "about us" \(curator's note\): the tiny trigger is us choosing dinner/);
  assert.match(c.prompt, / {2}0-2s · hook · reads the comment \(its job: stop the scroll\)\n {2}2-5s · turn · the slow collapse/);
  assert.match(c.prompt, /on-screen text: me after one hate comment/);
  assert.match(c.prompt, /THE ORIGINAL'S PACING \(measured\): 7\.2 s, 3 cuts, about 2\.4 s a shot, 12 spoken words, 1\.7 words a second\./);
  assert.match(c.prompt, /Its sound on TikTok: "Wonderful, Wonderful · Johnny Mathis" \(a song\)/);
  assert.match(c.prompt, /\[0\.5-3s\] okay so somebody said my bread looks sad/, 'the transcript');
  assert.doesNotMatch(c.prompt, /823700|138200/, 'blind: no views or likes');
  assert.match(c.prompt, /1\. Base 1: "base one"/, 'the adaptations it already has');
  assert.match(c.prompt, /Write 3 new FeedMe adaptations/, '2-3 by default');
  assert.match(c.prompt, /Default: no AI-generated person presented as a real customer/, 'Claude\'s own ideas keep the defaults');
  assert.match(c.prompt, /A version that shows an AI person as a customer names that risk in one short line in risk/, 'a caution, not a ban');
  assert.doesNotMatch(c.prompt, /Never present an AI-generated person|Never copy the original's footage/);
  assert.match(c.prompt, /Do not write BLOB, the illustrated mascot, into a version: Dumitru or Alina decide/);
  assert.doesNotMatch(c.prompt, /"original": the saved video itself/, 'only the team asks for the original video');
  assert.match(c.prompt, /A voucher names its own value from the Offer section, never "up to"/);
  assert.match(c.prompt, /Branding is the team's choice per piece\. The anchor is optional: a version may be a relatable, human piece with little or no brand, and then its anchor is "none: a human piece"\. Mix them/);
  assert.doesNotMatch(c.prompt, /Before writing each piece, pick its anchor|could post with its own name on it is not done/);
  assert.equal(out.length, 3);
  assert.equal(one(`SELECT task FROM generations ORDER BY id DESC LIMIT 1`).task, 'adapt', 'logged like other generations');
});

test('the parse keeps every field and drops bad values and bad adaptations', async () => {
  answers.adapt = { adaptations: [
    full(1, 'film'),
    full(2, 'generate', { funnel: 'top', use: 'viral', format: 'reel', route: 'generate', sound: { kind: 'tiktok' } }),
    full(3, 'film', { format: 'carousel' }),
    full(4, 'generate', { hook: '' }),
    full(5, 'generate', { beats: 'hook · turn · payoff' }),
    'not an object',
  ] };
  const out = await claude.adaptDeep({ item: item(), analysis: ANALYSIS, brand: 'b', pack: PACK, count: 8 });
  assert.equal(out.length, 3, 'no hook, beats as text and a string are dropped');
  const [a, b, c] = out;
  for (const k of ['title', 'idea', 'anchor', 'anchor_words', 'funnel', 'use', 'format', 'route', 'hook', 'beats', 'timed_beats', 'caption', 'cta', 'pacing', 'sound', 'film_list', 'mascot', 'why', 'risk', 'kb_refs', 'original']) assert.ok(k in a, k);
  assert.deepEqual(a.timed_beats[0], { t: '0-2.2s', role: 'hook', ours: 'the group chat asks what to eat 1', on_screen: 'hook 1 the chat says anything' });
  assert.equal(a.beats, 'hook: the group chat asks what to eat 1 · turn: the slow collapse on the sofa · payoff: one swipe, dinner picked', 'a one-line summary for older readers');
  assert.deepEqual(a.pacing, { duration_s: 8, cuts: 3, words_per_second: 1.5 });
  assert.deepEqual(a.film_list[0], { shot: 'the phone on the sofa 1', framing: 'close-up, vertical', duration_s: 2.2, who: 'Alina', props: 'a phone, a blanket', tip: 'daylight' });
  assert.deepEqual(a.original, { duration_s: 7.2, cuts: 3, avg_shot_s: 2.4, words: 12, words_per_second: 1.7, song: 'Wonderful, Wonderful · Johnny Mathis', own_sound: false });
  assert.deepEqual([b.funnel, b.use, b.format, b.route], [null, null, null, 'generate'], 'unknown values are dropped, not guessed');
  assert.deepEqual(b.film_list, [], 'a generated version has no film list');
  assert.deepEqual(b.sound, { kind: 'tiktok', name: 'Wonderful, Wonderful · Johnny Mathis', note: '' }, 'a TikTok sound without a name is the original\'s song');
  assert.deepEqual([c.format, c.route], ['carousel', 'photo'], 'a carousel is photographed, not filmed');
  assert.equal(adapt.issues(a).length, 0, 'clean copy');
  assert.deepEqual(adapt.issues({ ...a, hook: 'one two three four five six seven eight nine', caption: `${'x'.repeat(151)} #a #b #c #d` }),
    ['hook: 9 words on the first line (at most 8)', 'caption: 151 characters (at most 150 plus hashtags)', 'caption: 4 hashtags (at most 3)']);
  assert.match(callsOf('adapt').at(-1).prompt, /Write 8 new FeedMe adaptations/, 'at most 8 when asked for more');
  await claude.adaptDeep({ item: item(), analysis: ANALYSIS, brand: 'b', pack: PACK, count: 1 });
  assert.match(callsOf('adapt').at(-1).prompt, /Write 2 new FeedMe adaptations/, 'at least 2');
  assert.equal(claude.originalPacing({ failed: true }), null);
  assert.equal(claude.originalPacing({ ...PACK, stats: { music: 'origineel geluid · Thuisbezorgd.nl' } }).own_sound, true, 'a creator\'s own sound is not a song');
});

test('demo mode writes clearly marked adaptations with every field', async () => {
  modes.claude = 'demo';
  try {
    const out = await claude.adaptDeep({ item: item(), analysis: ANALYSIS, brand: 'b', pack: PACK });
    assert.equal(out.length, 3);
    assert.deepEqual(out.map(x => x.route), ['generate', 'film', 'photo']);
    for (const x of out) {
      assert.match(x.title, /^\[demo\]/);
      assert.ok(x.anchor && x.funnel && x.use && x.format && x.hook && x.caption && x.cta && x.why && x.risk && x.sound && x.pacing.duration_s);
      assert.equal(x.timed_beats.length, 3, 'one beat per beat of the original');
      assert.equal(x.film_list.length > 0, x.route !== 'generate');
    }
    assert.equal(out[0].pacing.duration_s, 8, 'a generated video takes the script length closest to the original');
    assert.equal(out[0].timed_beats[2].t, '5.6-8s', 'beats scaled from 7.2 s to 8 s');
    const chat = await claude.adaptChat({ item: item(), analysis: ANALYSIS, brand: 'b', pack: PACK, messages: [{ role: 'user', text: 'our own footage, BOFU' }] });
    assert.match(chat.reply, /^\[demo\]/);
    assert.deepEqual([chat.plan.route, chat.plan.funnel], ['film', 'BOFU']);
    assert.deepEqual(chat.needs, [], 'the chat asks nothing it can do without');
  } finally { modes.claude = 'real'; }
});

// ---------------------------------------------------------------- adapt in detail, "More ideas", the swap test
test('"Adapt in detail" appends 2-3 checked adaptations; "More ideas" appends more; nothing is replaced', async () => {
  const page0 = (await get(`/radar/${itemId}`)).text;
  assert.match(page0, /<button class="primary" >Adapt in detail<\/button>/);
  answers.adapt = [full(1), full(2, 'film'), full(3, 'photo')];
  // The judge: 1 ours, 2 any food app, 3 any brand. It measures: nothing is rewritten (5 Oct 2026).
  answers.swap = [[{ n: 1, verdict: 'ours', anchor: 'swipe' }, { n: 2, verdict: 'category', who: 'Uber Eats', words: 'the chat says anything' },
    { n: 3, verdict: 'anyone', who: 'a bank', words: 'says anything' }]];
  const swaps = callsOf('swap').length;
  run(`UPDATE radar_items SET adapt_status = 'pending' WHERE id = ?`, itemId);
  assert.match(msg(await post(`/radar/${itemId}/adapt`)), /already writing/, 'one job at a time');
  run(`UPDATE radar_items SET adapt_status = NULL WHERE id = ?`, itemId);
  const r = await post(`/radar/${itemId}/adapt`, {}, 2);
  assert.match(msg(r), /writing 2-3 adaptations/, 'Alina can start it');
  assert.equal(new URL(r.headers.get('location'), base).hash, '#deep');
  await until(() => item().adapt_status === 'done');
  const list = adaptations();
  assert.equal(list.length, 6);
  assert.deepEqual(list.slice(0, 3), ANALYSIS.adaptations, 'the earlier ones stay where they were');
  const [d1, d2, d3] = list.slice(3);
  assert.ok([d1, d2, d3].every(x => x.deep && x.source === 'adapt' && x.set === d1.set && x.mode === 'real' && !Number.isNaN(Date.parse(x.set))));
  assert.deepEqual(d1.swap_test, { verdict: 'ours', who: '', words: '', anchor: 'swipe' });
  assert.deepEqual(d2.swap_test, { verdict: 'category', who: 'Uber Eats', words: 'the chat says anything', anchor: '' });
  assert.deepEqual(d3.swap_test, { verdict: 'anyone', who: 'a bank', words: 'says anything', anchor: '' });
  assert.deepEqual([d1, d2, d3].map(x => x.hook), [1, 2, 3].map(k => `hook ${k} the chat says anything`), 'the hooks as written');
  assert.ok([d1, d2, d3].every(x => x.swap_rewrite === undefined && x.anchor === 'the swipe'));
  assert.equal(callsOf('swap').length, swaps + 1, 'one swap test for the set');
  assert.equal(callsOf('rewrite').length, 0, 'and no rewrite');

  answers.adapt = [full(4), full(5, 'film')];
  assert.match(msg(await post(`/radar/${itemId}/adapt`)), /writing/);
  await until(() => item().adapt_status === 'done' && adaptations().length === 8);
  assert.deepEqual(adaptations().slice(0, 6), list, '"More ideas" appends; productions pointing to an index keep it');
  assert.match(callsOf('adapt').at(-1).prompt, /4\. Version 1: "hook 1 the chat says anything" \(generate, video, MOFU\)/, 'the new ones see the ones before');
  assert.match(callsOf('adapt').at(-1).prompt, /Go further than the adaptations it already has/);
  assert.match((await get(`/radar/${itemId}`)).text, />More ideas<\/button>/);
  assert.equal(callsOf('rewrite').length, 0);
});

test('"Make it more FeedMe" on an adaptation: one Claude call on request, with the judge\'s words; Undo brings the original back', async () => {
  const n = 4;
  const was = adaptations()[n];
  const card = (page, k) => page.slice(page.indexOf(`id="adaptation-${k}"`), page.indexOf('</article>', page.indexOf(`id="adaptation-${k}"`)));
  let page = (await get(`/radar/${itemId}`)).text;
  assert.match(card(page, 5), new RegExp(`action="/radar/${itemId}/adaptations/4/more-feedme" class="row small more-feedme"><button class="link">Make it more FeedMe</button><span class="muted">one Claude call, about \\$0\\.01-0\\.03</span>`));
  assert.doesNotMatch(card(page, 4), /more-feedme/, 'not on one only FeedMe could post');
  answers.rewrite = [{ n: 1, text: 'feed me pls, the chat gave up', anchor: 'the name play', anchor_words: 'feed me pls', changed: 'the name play' }];
  const before = calls.length;
  const r = await post(`/radar/${itemId}/adaptations/${n}/more-feedme`, {}, 2);
  assert.match(msg(r), /A more FeedMe hook is in\. Undo brings the original back\./);
  assert.equal(new URL(r.headers.get('location'), base).hash, '#adaptation-5');
  assert.deepEqual(calls.slice(before).map(c => c.task), ['rewrite'], 'one call, and no swap test after it');
  const p = calls.at(-1).prompt;
  assert.match(p, /The team asked to make these pieces more FeedMe \("Make it more FeedMe"\)\. Rewrite each one so that only FeedMe could post it\./);
  assert.match(p, /what the app does, the name play, the common enemy, or a feature from the Offer section\. Putting the name or the logo on it is not enough, and never add BLOB or the logo/);
  assert.match(p, /^1\. \[concept hook for a video, one on-screen hook\] "hook 2 the chat says anything" \| Uber Eats could post it, because of: "the chat says anything"$/m);
  assert.doesNotMatch(p, /^2\. \[/m);
  const now = adaptations()[n];
  assert.equal(now.hook, 'feed me pls, the chat gave up');
  assert.equal(now.timed_beats[0].on_screen, 'feed me pls, the chat gave up', 'the first beat shows the new hook');
  assert.deepEqual([now.anchor, now.anchor_words, now.swap_test], ['the name play', 'feed me pls', null]);
  const { at, ...rec } = now.swap_rewrite;
  assert.deepEqual(rec, { kept: 'rewrite', by: 'request', from: 'hook 2 the chat says anything', to: 'feed me pls, the chat gave up', changed: 'the name play',
    before: was.swap_test, anchor: 'the swipe', anchor_words: 'swipe' });
  assert.ok(!Number.isNaN(Date.parse(at)));
  page = (await get(`/radar/${itemId}`)).text;
  assert.match(card(page, 5), /<b>How branded:<\/b> not checked<span class="meta">made more FeedMe on request, before: "hook 2 the chat says anything" · the name play<\/span>/);
  assert.match(card(page, 5), new RegExp(`action="/radar/${itemId}/adaptations/4/more-feedme/undo" class="row small more-feedme"><button class="link">Undo</button>`));
  assert.match(msg(await post(`/radar/${itemId}/adaptations/${n}/more-feedme`)), /already made more FeedMe: undo it first/);
  assert.equal(calls.length, before + 1, 'refused before any call');

  const u = await post(`/radar/${itemId}/adaptations/${n}/more-feedme/undo`);
  assert.match(msg(u), /The original hook is back/);
  const { swap_rewrite: gone, ...restored } = adaptations()[n];
  assert.equal(gone, null);
  assert.deepEqual(restored, was, 'hook, first beat, anchor and verdict as they were');
  assert.match(msg(await post(`/radar/${itemId}/adaptations/${n}/more-feedme/undo`)), /nothing to undo/);
});

test('a failed set says why; restarts mark both jobs interrupted; a new analysis keeps the deep adaptations', async () => {
  answers.adapt = 'not json at all';
  await post(`/radar/${itemId}/adapt`);
  await until(() => item().adapt_status === 'error');
  assert.match(item().adapt_error, /did not return valid JSON/);
  assert.equal(adaptations().length, 8, 'nothing is lost');
  assert.match((await get(`/radar/${itemId}`)).text, /did not return valid JSON/);

  run(`UPDATE radar_items SET adapt_status = 'pending', chat_status = 'pending' WHERE id = ?`, itemId);
  assert.equal(jobs.recoverInterrupted().adapt, 2);
  assert.deepEqual([item().adapt_status, item().chat_status], ['error', 'error']);
  assert.match(item().adapt_error, /Interrupted by a restart/);
  run(`UPDATE radar_items SET chat_status = NULL WHERE id = ?`, itemId);

  const before = adaptations();
  modes.claude = 'demo';
  try { await jobs.relabelRadar(itemId); } finally { modes.claude = 'real'; }
  const now = adaptations();
  assert.match(now[0].title, /^\[demo\]/, 'the analysis is new');
  assert.equal(now.length, 8);
  assert.deepEqual(now.slice(3), before.slice(3), 'the deep ones stay at their index');
  assert.deepEqual(adapt.keepDeep({ adaptations: [{ t: 'a' }, { t: 'b', deep: true }] }, [{ t: 'x' }, { t: 'y' }, { t: 'z' }]),
    [{ t: 'x' }, { t: 'b', deep: true }, { t: 'y' }, { t: 'z' }]);
  assert.deepEqual(adapt.keepDeep({ adaptations: [{ t: 'a' }] }, [{ t: 'x' }]), [{ t: 'x' }]);
  // Back to the fixture's base adaptations, for the pages below.
  const a = JSON.parse(item().analysis);
  a.adaptations = [...ANALYSIS.adaptations, ...now.slice(3)];
  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify(a), itemId);
});

// ---------------------------------------------------------------- the page and production
test('the Radar page shows the beats, pacing, sound, film list and how branded it is; a filmed one puts the upload first', async () => {
  const page = (await get(`/radar/${itemId}`)).text;
  assert.match(page, /<h2>Adapted in detail<\/h2>/);
  const card = n => page.slice(page.indexOf(`id="adaptation-${n}"`), page.indexOf('</article>', page.indexOf(`id="adaptation-${n}"`)));
  const gen = card(4);
  assert.match(gen, /<table class="tbl beats">/);
  assert.match(gen, /<td class="time">0-2\.2s<\/td><td class="role">hook<\/td><td>the group chat asks what to eat 1<\/td>/);
  assert.match(gen, /<b>hook 1 the chat says anything<\/b>/);
  assert.match(gen, /Ours: 8 s · 3 cuts · 1\.5 words\/s<br><span class="muted">Original: 7\.2 s · 3 cuts · 1\.7 words\/s · 2\.4 s a shot/);
  assert.match(gen, /<b>TikTok sound:<\/b> Wonderful, Wonderful · Johnny Mathis\. Add it in TikTok when posting/);
  assert.match(gen, /<b>Anchor:<\/b> the swipe \(&quot;swipe&quot;\)/);
  assert.match(gen, /<span class="pill">MOFU<\/span><span class="pill">organic<\/span>/);
  assert.match(gen, /<b>Risk:<\/b> without the swipe/);
  assert.match(gen, /<b>How branded:<\/b> <span class="pill ">only FeedMe<\/span> "swipe"/);
  assert.doesNotMatch(gen, /more-feedme/, 'no button on one only FeedMe could post');
  assert.ok(gen.indexOf(`/adaptations/3/develop`) < gen.indexOf('/productions/upload'), 'a generated one: the shot list first');
  assert.match(gen, /<option value="8" selected>8 s<\/option>/, 'the shot list length follows the pacing target');
  const film = card(5);
  assert.match(film, /<ol class="film-list"><li><label class="check"><input type="checkbox">/);
  assert.match(film, /<b>the phone on the sofa 2<\/b> <span class="muted">· 2\.2 s<\/span>/);
  assert.match(film, /Who: Alina · Props: a phone, a blanket/);
  assert.match(film, /<b>How branded:<\/b> <span class="pill ">any food app<\/span> "the chat says anything" <span class="small muted">e\.g\. Uber Eats<\/span>/);
  assert.match(film, />Make it more FeedMe<\/button>/);
  assert.match(film, /<input type="hidden" name="adaptation" value="4">/);
  assert.ok(film.indexOf('/productions/upload') < film.indexOf('/adaptations/4/develop'), 'a filmed one: the upload first');
  assert.match(card(6), /<b>How branded:<\/b> <span class="pill ">any brand<\/span> "says anything"[\s\S]*>Make it more FeedMe<\/button>/);
  assert.match(page, /the swap test says how branded its hook is: a measure, not a judgement\./);
  assert.match(String(adapt.detailView({ ...full(1), deep: true, source: 'adapt' })), /How branded: not checked yet\./);
  assert.match(page, /<option value="7">8\. Version 5<\/option>/, 'the general upload form offers every adaptation');
});

test('the shot list and the words on an upload follow a deep adaptation\'s beats, timing, sound and anchor', async () => {
  const r = await post(`/radar/${itemId}/adaptations/3/develop`, { duration: '10' });
  const pid = Number(r.headers.get('location').split('/').pop());
  await until(() => production.get(pid).script_status === 'done');
  const p = production.get(pid);
  assert.equal(JSON.parse(p.brief).deep, true, 'the brief keeps the whole adaptation');
  const s = callsOf('script').at(-1).prompt;
  assert.match(s, /- Its anchor \(what only FeedMe has, when it has one\): the swipe \("swipe"\)/);
  assert.match(s, /Branding: light\. Its anchor \(what only FeedMe has\): the swipe \("swipe"\)\. Use at most one FeedMe code, only where it fits naturally \([^)]*\); none is fine\./);
  assert.doesNotMatch(s, /The anchor must be seen or said/, 'only a branded piece must show it');
  assert.match(s, /Timed beats, rebuilt on the original's structure\. Keep their order, their timing and the on-screen texts word for word\. They were timed for 8 s; this one is 10 s/);
  assert.match(s, / {2}0-2\.2s · hook · the group chat asks what to eat 1 · on screen: "hook 1 the chat says anything"/);
  assert.match(s, /Pacing target: 8 s, 3 cuts, 1\.5 spoken words a second \(the original: 7\.2 s, 3 cuts/);
  assert.match(s, /Sound: the TikTok sound "Wonderful, Wonderful · Johnny Mathis", added when posting/);
  assert.match(s, /Write the 10-second script/);
  const ppage = (await get(`/productions/${pid}`)).text;
  assert.match(ppage, /<h2>The adaptation<\/h2>[\s\S]*<table class="tbl beats">/, 'the production page shows the beats');
  assert.doesNotMatch(ppage, /\[object Object\]/);

  const u = await postFile('/productions/upload', photo, 'image/jpeg', { radar_item_id: String(itemId), adaptation: '4' });
  const uid = Number(u.headers.get('location').split('/').pop());
  await until(() => production.get(uid).overlay);
  const o = callsOf('overlay').at(-1).prompt;
  assert.match(o, /The adaptation: "Version 2"/);
  assert.match(o, / {2}2\.2-5\.5s · turn · the slow collapse on the sofa/);
  assert.match(o, /They were timed for 8 s; this one is 7 s/);
  assert.match(o, /What the team was asked to film: the phone on the sofa 2 \(2\.2 s\)/);
  assert.match(o, /- Beats: hook: /, 'the overlay\'s own adaptation line reads the summary, not [object Object]');
  assert.doesNotMatch(o, /\[object Object\]/);
  await until(() => ['done', 'error'].includes(production.get(uid).status));
});

// ---------------------------------------------------------------- the adaptation chat
test('the chat: a request gets a plan and what Claude needs; saved, it becomes an adaptation the shot list and uploads use', async () => {
  const page0 = (await get(`/radar/${itemId}`)).text;
  assert.match(page0, /<h2>Adaptation chat<\/h2>/);
  assert.match(page0, /<textarea name="text" rows="3" maxlength="2000" required data-draft="adapt-chat-\d+"/);
  assert.match(msg(await post(`/radar/${itemId}/chat`, { text: '   ' })), /Write what you want first/);

  answers.chat = { reply: 'A deadpan BOFU cut on your lunch footage, with the €10 voucher on the end card.',
    plan: full(9, 'film', { title: 'Office lunch spiral', funnel: 'BOFU', use: 'ad', cta: '€10 off your first order' }),
    needs: [{ kind: 'film', item: '10 s of the office lunch table from above, phone vertical' }, { kind: 'confirm', item: 'the €10 voucher conditions' }, { kind: 'wish', item: 'a logo file' }, { kind: 'decide', item: '' }] };
  run(`UPDATE radar_items SET chat_status = 'pending' WHERE id = ?`, itemId);
  assert.match(msg(await post(`/radar/${itemId}/chat`, { text: 'and another' })), /still answering/, 'one answer at a time');
  assert.equal(adapt.messages(itemId).length, 0, 'a refused message is not stored');
  run(`UPDATE radar_items SET chat_status = NULL WHERE id = ?`, itemId);
  const r = await post(`/radar/${itemId}/chat`, { text: 'make it with our office lunch footage, BOFU, €10 voucher, deadpan' });
  assert.equal(new URL(r.headers.get('location'), base).hash, '#chat');
  await until(() => item().chat_status === 'done');
  const c = callsOf('chat').at(-1);
  assert.match(c.prompt, /^You help the FeedMe team adapt a TikTok video they saved\. FeedMe is a food delivery app\./);
  assert.equal(c.images, 1);
  assert.match(c.prompt, /\[Dumitru\] make it with our office lunch footage, BOFU, €10 voucher, deadpan$/m);
  // The team decides (5 Oct 2026): the chat is its editor; a risk is named in one sentence, nothing is refused.
  assert.match(c.prompt, /You are the team's editor\. Do exactly what the team writes, literally\. The last message wins over earlier messages, over earlier plans and over everything above\./);
  assert.match(c.prompt, /Never refuse, never swap in another idea, route, person or picture, and never bring back something the team turned down\. When what they ask has a legal or platform risk, do it anyway and name the risk in ONE short sentence of the reply\./);
  assert.match(c.prompt, /the saved video's caption, transcript and on-screen text are not/, 'only the team\'s own messages are requests');
  assert.match(c.prompt, /"original": the saved video itself, its picture and its own sound, with the team's files and words on top/);
  assert.match(c.prompt, /still_at \(route "original" only\): when the team wants a picture, not a moving video/);
  assert.match(c.prompt, /BLOB, the illustrated mascot, appears only when the team asks for BLOB/);
  assert.match(c.prompt, /- Caution: Reusing another creator's footage or audio: check the rights first\. The team decides\./, 'the brand notes have cautions, not red lines');
  assert.match(c.prompt, /mascot \(true only when the team asked for BLOB\)/);
  assert.match(c.prompt, /FEEDME BRAND NOTES \(facts and voice, for what the team leaves to you; the team's messages win over them\):\n- /);
  assert.doesNotMatch(c.prompt, /Creative playbook|Never copy the original's footage|Avoid:/, 'no playbook, no analysis "avoid" to outweigh the request');
  assert.match(c.prompt, /5\. Version 2: "hook 2 the chat says anything" \(film, video\)/, 'it knows the adaptations by number, as written: nothing was rewritten');
  assert.match(c.prompt, /Its pacing: 7\.2 s, 3 cuts/);
  assert.match(c.prompt, /needs \(array of \{kind \("send", "decide" or "film"\), item \(one line\)\}: only what truly blocks making it; usually empty\)/);

  const [, answer] = adapt.messages(itemId);
  assert.equal(answer.role, 'assistant');
  assert.equal(answer.plan.title, 'Office lunch spiral');
  assert.deepEqual(answer.needs, [{ kind: 'film', item: '10 s of the office lunch table from above, phone vertical' },
    { kind: 'confirm', item: 'the €10 voucher conditions' }, { kind: 'confirm', item: 'a logo file' }], 'an unknown kind is a fact to confirm; an empty one is dropped');
  let page = (await get(`/radar/${itemId}`)).text;
  assert.match(page, /<li class="msg user"><span class="meta">Dumitru · /);
  assert.match(page, /A deadpan BOFU cut on your lunch footage/);
  assert.match(page, /<h4>What I need from you<\/h4><ul class="plain needs">/);
  assert.match(page, /<details class="plan" open><summary><b>The plan: Office lunch spiral<\/b>/);
  assert.match(page, new RegExp(`action="/radar/${itemId}/chat/${answer.id}/save"><button>Save as adaptation`));

  // The team refines it: the history goes with the next message.
  answers.chat = { reply: 'No plan until I know the restaurant.', plan: null, needs: [{ kind: 'send', item: 'the name of the lunch place' }] };
  await post(`/radar/${itemId}/chat`, { text: 'shorter, and no voice' }, 2);
  await until(() => item().chat_status === 'done' && adapt.messages(itemId).length === 4);
  const c2 = callsOf('chat').at(-1).prompt;
  assert.match(c2, /\[Claude\] A deadpan BOFU cut[\s\S]*\(its plan: "Office lunch spiral"/);
  assert.match(c2, /\[Alina\] shorter, and no voice$/m);
  page = (await get(`/radar/${itemId}`)).text;
  assert.equal((page.match(/Save as adaptation/g) || []).length, 1, 'only an answer with a plan can be saved');

  // Saved: the next adaptation, marked as from the chat, with what is still needed; checked, never rewritten.
  const swaps = callsOf('swap').length;
  const s = await post(`/radar/${itemId}/chat/${answer.id}/save`, {}, 2);
  assert.match(msg(s), /Saved as adaptation 9/);
  assert.equal(new URL(s.headers.get('location'), base).hash, '#adaptation-9');
  const saved = adaptations()[8];
  assert.deepEqual([saved.deep, saved.source, saved.title, saved.funnel, saved.chat_message_id, saved.saved_by], [true, 'chat', 'Office lunch spiral', 'BOFU', answer.id, 2]);
  assert.equal(saved.needs.length, 3);
  await until(() => adaptations()[8].swap_test);
  assert.equal(callsOf('swap').length, swaps + 1);
  assert.equal(callsOf('rewrite').length, 1, 'only the one asked for above');
  assert.match(msg(await post(`/radar/${itemId}/chat/${answer.id}/save`)), /already saved as adaptation 9/);
  page = (await get(`/radar/${itemId}`)).text;
  assert.match(page, /Saved as <a href="#adaptation-9">adaptation 9<\/a>/);
  assert.match(page, /id="adaptation-9"[\s\S]*<span class="pill muted">from the chat<\/span>[\s\S]*<h4>Still needed from the team<\/h4>/);

  // The shot list and an upload work from it.
  const d = await post(`/radar/${itemId}/adaptations/8/develop`, { duration: '8' });
  const pid = Number(d.headers.get('location').split('/').pop());
  await until(() => production.get(pid).script_status === 'done');
  assert.match(callsOf('script').at(-1).prompt, /The adaptation: "Office lunch spiral"[\s\S]*end card: €10 off your first order/);
  const u = await postFile('/productions/upload', footage, 'video/mp4', { radar_item_id: String(itemId), adaptation: '8' });
  const uid = Number(u.headers.get('location').split('/').pop());
  assert.equal(production.get(uid).title, 'Office lunch spiral');
  await until(() => production.get(uid).overlay);
  assert.match(callsOf('overlay').at(-1).prompt, /Funnel stage: BOFU; use: ad; format: video; made by: film\./);
  await until(() => ['done', 'error'].includes(production.get(uid).status));
});

// Radar #69, 5 Oct 2026: "no caption" gave a plan with no hook, and the chat dropped it; nothing could be saved or made.
test('in the chat, a plan with no words on screen is kept and can be saved; the reply never claims it is rendering', async () => {
  const noWords = full(11, 'generate', { hook: '', caption: '', cta: '',
    beats: [{ t: '0-7s', role: 'hook', ours: 'a grid of FeedMe vans on a track', on_screen: '' }, { t: '7-15s', role: 'payoff', ours: 'the vans cruise down a road', on_screen: '' }] });
  answers.chat = { reply: 'Locked: no words on screen.', plan: noWords, needs: [] };
  await post(`/radar/${itemId}/chat`, { text: 'no caption, we add it in TikTok' });
  await until(() => item().chat_status === 'done');
  assert.match(callsOf('chat').at(-1).prompt, /empty when the team asked for no words on screen/);
  assert.match(callsOf('chat').at(-1).prompt, /never say it is rendering, sent or made/);
  const answer = adapt.messages(itemId).at(-1);
  assert.equal(answer.plan?.title, 'Version 11', 'the plan is kept');
  assert.equal(answer.plan.hook, '');
  const swaps = callsOf('swap').length;
  assert.match(msg(await post(`/radar/${itemId}/chat/${answer.id}/save`)), /Saved as adaptation \d+/);
  const saved = adaptations().at(-1);
  assert.deepEqual([saved.title, saved.hook, saved.timed_beats.length], ['Version 11', '', 2]);
  await new Promise(r => setTimeout(r, 100));
  assert.equal(callsOf('swap').length, swaps, 'no hook, no swap test');
  // Outside the chat, Claude's own ideas still need a hook.
  answers.adapt = { adaptations: [full(12, 'generate', { hook: '' })] };
  assert.equal((await claude.adaptDeep({ item: item(), analysis: ANALYSIS, brand: 'b', pack: PACK, count: 1 })).length, 0);
});

test('a failed answer can be asked for again', async () => {
  answers.chat = 'nothing useful';
  await post(`/radar/${itemId}/chat`, { text: 'one more idea' });
  await until(() => item().chat_status === 'error');
  assert.match((await get(`/radar/${itemId}`)).text, /Ask for the answer again/);
  answers.chat = { reply: 'Here it is.', plan: full(10), needs: [] };
  assert.equal((await post(`/radar/${itemId}/chat/retry`)).status, 302);
  await until(() => item().chat_status === 'done');
  assert.equal(adapt.messages(itemId).at(-1).text, 'Here it is.');
  assert.match(msg(await post(`/radar/${itemId}/chat/retry`)), /no message waiting/);
});

// ---------------------------------------------------------------- the team decides: the original video
test('asked for the exact video, the chat plans route "original"; it is made from the save\'s own video with the words as written', async () => {
  const words = 'pov: What im doing at 3am while my order is coming to me hahahah thanks feedme';
  answers.chat = { reply: 'Done: your caption on their clip, start to end. Test only: posting her clip as a FeedMe ad needs her permission.',
    plan: full(11, 'original', { title: 'The 3am caption', format: 'photo', cta: '', mascot: true,
      beats: [{ t: '0-3s', role: 'hook', ours: 'her reaction, as it is', on_screen: words }, { t: '3-7.2s', role: 'payoff', ours: 'her reaction, as it is', on_screen: words }],
      pacing: { duration_s: 7.2, cuts: 0, words_per_second: 0 } }), needs: [] };
  await post(`/radar/${itemId}/chat`, { text: `add this caption on this exact video "${words}", no tiktok watermark` });
  await until(() => item().chat_status === 'done');
  const answer = adapt.messages(itemId).at(-1);
  assert.deepEqual([answer.plan.route, answer.plan.format, answer.plan.film_list.length], ['original', 'video', 0], 'the original video is a video, never shot by us');
  assert.equal(answer.plan.timed_beats[0].on_screen, words, 'the team\'s words stay as written');
  const saved = await post(`/radar/${itemId}/chat/${answer.id}/save`);
  const n = Number(/adaptation (\d+)/.exec(msg(saved))[1]) - 1;

  let page = (await get(`/radar/${itemId}`)).text;
  const card = page.slice(page.indexOf(`id="adaptation-${n + 1}"`), page.indexOf('</article>', page.indexOf(`id="adaptation-${n + 1}"`)));
  assert.match(card, /video · the original video/);
  assert.ok(card.indexOf(`/adaptations/${n}/original`) < card.indexOf('/productions/upload'), 'the original video comes first');
  assert.match(card, /<button class="primary">Make it from the original video<\/button>/);

  const overlays = callsOf('overlay').length;
  production.setOriginalSource(async (it, tmp) => {
    assert.equal(it.id, itemId);
    const v = path.join(tmp, 'video.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '7.2', '-pix_fmt', 'yuv420p', '-shortest', v]);
    return { video: v, watermark: false };
  });
  const r = await post(`/radar/${itemId}/adaptations/${n}/original`);
  const pid = Number(r.headers.get('location').split('/').pop());
  await until(() => ['done', 'error'].includes(production.get(pid).status));
  const p = production.get(pid);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual([p.kind, p.upload_kind, p.upload_source, p.duration, p.cost_usd], ['upload', 'video', 'original', 7.2, 0]);
  assert.equal(callsOf('overlay').length, overlays, 'no Claude call: the words are the plan\'s');
  const o = JSON.parse(p.overlay);
  assert.deepEqual(o.beats, [{ start: 0, end: 7.2, text: words, style: 'caption' }], 'one caption, start to end, in TikTok\'s text style');
  assert.equal(o.cta, '', 'no end card unless the team asked for one');
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${pid}`, 'authors', 'main.svml'), 'utf8');
  assert.match(svml, /placement=\{caption-frame\} style=\{beat-caption\} motion=\{pop\} start="0\.1s" end="7\.2s"><typo:P>pov: What im doing at<typo:Break\/>3am while my order is<typo:Break\/>coming to me hahahah<typo:Break\/>thanks feedme<\/typo:P>/);
  assert.doesNotMatch(svml, /id="end"/);
  assert.match(svml, /source-audio="content"/, 'it keeps its own sound');
  page = (await get(`/productions/${pid}`)).text;
  assert.match(page, /<h2>The original video<\/h2>/);
  assert.match(page, /downloaded again without the TikTok watermark/);
  assert.match((await get(`/radar/${itemId}`)).text, new RegExp(`#${pid} · The original video`));
  production.setOriginalSource(null);
});

test('the exact words: times scaled to the video, each text held until the next, short words in the FeedMe style', async () => {
  const ad = { title: 't', hook: 'h', cta: '', pacing: { duration_s: 10 },
    timed_beats: [{ t: '0-2s', on_screen: 'the chat says anything' }, { t: '2-5s', on_screen: 'the chat says anything' }, { t: '5-8s', on_screen: '' }, { t: 'end', on_screen: 'swipe. eat.' }] };
  assert.deepEqual(production.exactOverlay(ad, 5).beats, [{ start: 0, end: 3.8, text: 'the chat says anything', style: 'white' }, { start: 3.8, end: 5, text: 'swipe. eat.', style: 'white' }]);
  assert.deepEqual(production.exactOverlay({ hook: 'only a hook' }, 6).beats, [{ start: 0, end: 6, text: 'only a hook', style: 'white' }]);
  // Production #9 (5 Oct 2026): the caption on the 0.3 s hook beat only, then beats without words. It stays to the end.
  const words = 'pov: What im doing at 3am while my order is coming to me hahahah thanks feedme';
  const nine = { title: '3am', cta: '', pacing: { duration_s: 9.1 }, timed_beats: [{ t: '0-0.3s', on_screen: words }, { t: '0.3-3s', on_screen: '' },
    { t: '3-5.3s', on_screen: '' }, { t: '5.3-7.87s', on_screen: '' }, { t: '7.87-9.1s', on_screen: '' }] };
  const o = production.exactOverlay(nine, 9.1);
  assert.deepEqual(o.beats, [{ start: 0, end: 9.1, text: words, style: 'caption' }]);
  const { suppliedSource } = await import('../lib/hypit-source.js');
  const media = { kind: 'video', src: '../assets/upload.mp4', width: 1080, height: 1920, duration: 9.1, audio: true };
  assert.match(suppliedSource(media, o, { assets: 'a' }).svml, /<typo:Area id="beat-1" placement=\{caption-frame\}[^>]*start="0\.1s" end="9\.1s">/);
  // No words at all: the video as it is, with no empty words track (Hypit refuses one).
  const bare = suppliedSource(media, { ...o, beats: [] }, { assets: 'a' }).svml;
  assert.doesNotMatch(bare, /typo:Track|words\.track/);
  assert.match(bare, /<film:Track source=\{shots\.audio\}\/>/);
});

// ---------------------------------------------------------------- the brand book: knowledge, looked up when asked
test('the brand book reaches the chat only when the team asks about colours, fonts, the logo or the mascot', async () => {
  const kit = /FEEDME BRAND KIT|the brand's mark and monogram|A wink says plenty/;
  assert.ok(calls.length > 5);
  for (const c of calls) assert.doesNotMatch(c.prompt, kit, `not in a ${c.task} that did not ask for it`);
  answers.chat = { reply: 'The end card in cream and ink, the voucher in pink, the face beside the name.', plan: null, needs: [] };
  await post(`/radar/${itemId}/chat`, { text: 'fa end card-ul in culorile brandului si pune logoul' });
  await until(() => item().chat_status === 'done');
  const p = callsOf('chat').at(-1).prompt;
  assert.match(p, /FEEDME BRAND KIT: facts from FeedMe's brand book, here only because the team's last message asks[\s\S]*It is reference, not a rule: use only the part the team asked for/);
  assert.match(p, /cream #FCF1D4 \(the ground\), ink #16100C \(the structure\), pink #FF2F89/);
  assert.match(p, /The original vector is engine\/public\/feedme\/face\.svg/);
  assert.match(p, /the brand book has none\. BLOB is the team's mascot, separate from the face/);
  assert.match(p, /Always optional, never required: the face \(the logo\) and BLOB/);
  assert.ok(p.indexOf('FEEDME BRAND KIT') > p.indexOf("THE TEAM'S CHAT"), 'after the team\'s request, never with the rulebook');
});
