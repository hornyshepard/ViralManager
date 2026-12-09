// Voice with word-timed captions (lib/voice.js, lib/hypit-source.js, routes/voice.js) and the Cloudflare Provider's
// mapping of Hypit's Voice Design request to inworld/tts-2 (production/hypit/packages/provider-cloudflare/src/speech.js).
// Claude runs in demo mode and Hypit is a fake runner that hands back small files made here with ffmpeg: no network,
// no paid call. The voice stays behind ENGINE_VOICE, which these tests turn on and off.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-voice-'));
const hypitDir = path.join(dir, 'hypit');
const BINDING = '@hypit/fishaudio-speech@1#voice-design-1';
const profile = bound => JSON.stringify({ bindings: bound ? { [BINDING]: 'cloudflare.feedme' } : {} });
for (const [f, body] of [['hypit.runtime.json', profile(true)], ['assets/fonts/BarlowCondensed-Bold.ttf', 'x'], ['assets/blob-sheet.png', 'x']]) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), body);
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '30', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', ENGINE_VOICE: '',
});

const speech = await import('../../production/hypit/packages/provider-cloudflare/src/speech.js');
const voice = await import('../lib/voice.js');
const src = await import('../lib/hypit-source.js');
const production = await import('../lib/production.js');
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

// What Hypit would hand back: a 2 s clip, a voice line with the Provider's timings in its tag, one without, one too long.
const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=220', '-t', '2', '-pix_fmt', 'yuv420p', '-shortest', clip]);
const mp3 = (name, filter, seconds) => {
  const f = path.join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', filter, '-t', String(seconds), '-c:a', 'libmp3lame', '-ar', '48000', f]);
  return f;
};
const TAGS = [{ w: 'You', s: 0.08, e: 0.3 }, { w: 'asked', s: 0.32, e: 0.66 }, { w: 'the', s: 0.68, e: 0.8 }, { w: 'group', s: 0.82, e: 1.1 }, { w: 'chat.', s: 1.12, e: 1.5 }];
const tagged = path.join(dir, 'tagged.mp3');
fs.writeFileSync(tagged, await speech.tagWords(fs.readFileSync(mp3('plain.mp3', 'sine=frequency=300', 1.7)), TAGS));
// Silence, then 1 s of "speech", then silence: what an untimed voice line sounds like to ffmpeg.
const untagged = mp3('untagged.mp3', 'aevalsrc=if(between(t\\,0.3\\,1.3)\\,0.5*sin(2*PI*300*t)\\,0):s=48000', 1.6);
const long = mp3('long.mp3', 'sine=frequency=300', 9);

const builds = [];
const fake = { voice: { 'line-1.reference': tagged, 'line-2.reference': untagged }, failVideo: false };
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => {
    builds.push(runFile);
    const isVoice = runFile.includes('-voice');
    if (!isVoice && fake.failVideo) throw new Error('Hypit build bld_video did not complete: a test failure');
    const id = isVoice ? 'bld_voice' : 'bld_video';
    onBuild(id);
    return id;
  },
  get: async ({ output, to }) => { fs.copyFileSync(fake.voice[output] || clip, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // Approving a spend needs Dumitru's own password; Alina keeps the shared one.
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };

// A demo shot list with two voice lines of our own.
const LINES = [{ start: 0.4, end: 2.5, text: 'You asked the group chat.' }, { start: 4, end: 7, text: 'Big mistake.' }];
const script = async () => ({ ...await claude.writeScript({ concept: { hook: 'The group chat never decides.\nFeedMe does.' }, brand: '', duration: 10, mascot: false }),
  title: 'Voice check', voice: LINES });
const draft = sc => Number(run(`INSERT INTO productions (brand_id, kind, status, script_status, mascot, duration, script, estimate_usd, outputs)
  VALUES (1, 'generate', 'draft', 'done', 0, ?, ?, ?, '[]')`, sc.duration, JSON.stringify(sc), production.estimate(sc).usd).lastInsertRowid);

test('the Provider answers Hypit\'s Voice Design request with inworld/tts-2, in a preset voice only', () => {
  const req = (desc, text, waiting = false) => ({ constraints: { ports: { voiceDescription: [desc], ...(text === undefined ? {} : { text: [text] }) } },
    pendingInputs: waiting ? [{ input: 'text' }] : [] });
  assert.deepEqual(speech.SPEECH.capability, { module: { name: '@hypit/fishaudio-speech', version: '1' }, name: 'voice-design-1' });
  assert.equal(`${speech.SPEECH.capability.module.name}@1#${speech.SPEECH.capability.name}`, voice.BINDING, 'the engine checks the binding the Provider answers');
  assert.equal(speech.voiceFrom('inworld/tts-2 voice Ashley'), 'Ashley');
  assert.equal(speech.voiceFrom('a warm young woman'), null);
  assert.equal(speech.voiceFrom('Ashley or Dennis'), null, 'one voice, not two');
  assert.equal(speech.speechSupport(req('inworld/tts-2 voice Ashley', undefined, true)).status, 'supported', 'the words may still be on their way while planning');
  assert.match(speech.speechSupport(req('a warm young woman', 'Hi')).reason, /speaks only its preset voices/);
  assert.match(speech.speechSupport(req('inworld/tts-2 voice Ashley', 'x'.repeat(2001))).reason, /at most 2000 characters/);
  assert.match(speech.speechSupport(req('inworld/tts-2 voice Ashley', '  ')).reason, /no words/);
  assert.deepEqual(speech.speechInput({ text: ['You asked the group chat.'], voiceDescription: ['inworld/tts-2 voice Ashley'] }),
    { text: 'You asked the group chat.', voice_id: 'Ashley', output_format: 'mp3', temperature: 1, timestamp_type: 'word', apply_text_normalization: true });
  assert.ok(voice.VOICES.every(v => speech.INWORLD_VOICES.includes(v.id)), 'the engine offers only voices Cloudflare lists');

  // Word timings in Inworld's own shape, nested as Cloudflare nests results, or in snake case; none in the documented answer.
  const alignment = { timestampInfo: { wordAlignment: { words: ['Big', 'mistake.'], wordStartTimeSeconds: [0.1, 0.4], wordEndTimeSeconds: [0.35, 0.9] } } };
  assert.deepEqual(speech.wordTimings({ result: { audio: 'https://x/a.mp3', ...alignment } }), [{ w: 'Big', s: 0.1, e: 0.35 }, { w: 'mistake.', s: 0.4, e: 0.9 }]);
  assert.deepEqual(speech.wordTimings({ result: { result: { timestamp_info: { word_alignment: { words: ['a'], word_start_time_seconds: [0], word_end_time_seconds: [0.2] } } } } }),
    [{ w: 'a', s: 0, e: 0.2 }]);
  assert.equal(speech.wordTimings({ result: { audio: 'https://x/a.mp3' }, state: 'Completed' }), null);
  assert.equal(speech.wordTimings({ timestampInfo: { wordAlignment: { words: ['a', 'b'], wordStartTimeSeconds: [0], wordEndTimeSeconds: [1] } } }), null, 'mismatched lists are ignored');
  assert.equal(speech.inlineAudio({ result: { audio: 'https://x/a.mp3' } }), undefined, 'a URL is downloaded, not decoded');
  assert.equal(speech.inlineAudio({ result: { audio: Buffer.alloc(200, 7).toString('base64') } }).bytes.length, 200);
});

test('the timings travel in the file\'s comment tag; without them the words are spread over the speech heard', async () => {
  const m = await voice.measure(tagged, 'You asked the group chat.');
  assert.equal(m.timing, 'measured');
  assert.ok(Math.abs(m.duration - 1.7) < 0.1);
  assert.deepEqual(m.words.map(w => [w.text, w.start, w.end]), TAGS.map(t => [t.w, t.s, t.e]));

  const e = await voice.measure(untagged, 'Big mistake.');
  assert.equal(e.timing, 'estimated');
  assert.ok(Math.abs(e.words[0].start - 0.3) < 0.08, `the speech starts after the silence (${e.words[0].start})`);
  assert.ok(Math.abs(e.words.at(-1).end - 1.3) < 0.08, `and ends before the silence after it (${e.words.at(-1).end})`);
  assert.ok(e.words[1].end - e.words[1].start > e.words[0].end - e.words[0].start, 'a longer word gets more time');

  const other = await voice.measure(tagged, 'You asked the chat.');
  assert.equal(other.timing, 'estimated', 'timings that do not match the line word for word are not used');
  assert.equal(other.words[0].start, 0.08);
  assert.equal(other.words.at(-1).end, 1.5, 'but their span is');
});

test('the lines are placed without overlap, a voice too long stops, and the captions come a few words at a time', () => {
  const lines = [{ start: 0.4, end: 2, text: 'a b' }, { start: 1, end: 3, text: 'c' }];
  const measured = [{ duration: 1.5, timing: 'measured', words: [{ text: 'a', start: 0.1, end: 0.5 }, { text: 'b', start: 0.6, end: 1.4 }] },
    { duration: 1, timing: 'estimated', words: [{ text: 'c', start: 0, end: 0.9 }] }];
  const placed = voice.place(lines, measured, 8);
  assert.deepEqual(placed.map(l => l.at), [0.4, 2.05], 'line 2 waits for line 1, plus a short gap');
  assert.deepEqual(placed[0].words.map(w => [w.start, w.end]), [[0.5, 0.9], [1, 1.8]], 'the words move with their line');
  assert.throws(() => voice.place(lines, measured, 2.5), /too long for this 2\.5 s video: line 2 ends at 3\.\d s/);

  const at = (texts, gaps = {}) => { let t = 0; return texts.map((x, i) => { t += gaps[i] || 0; const w = { text: x, start: t, end: t + 0.25 }; t += 0.3; return w; }); };
  const text = cs => cs.map(c => c.words.map(w => w.text).join(' '));
  assert.deepEqual(text(voice.cues([{ words: at(['You', 'asked', 'the', 'group', 'chat.', 'Big', 'mistake.']) }])), ['You asked the', 'group chat.', 'Big mistake.'],
    'at most 3 words, and a new group after a full stop');
  assert.deepEqual(text(voice.cues([{ words: at(['Unbelievably', 'complicated', 'menus']) }])), ['Unbelievably', 'complicated', 'menus'], 'at most 16 characters');
  assert.deepEqual(text(voice.cues([{ words: at(['so', 'we', 'ate'], { 2: 0.5 }) }])), ['so we', 'ate'], 'a pause starts a new group');
  assert.deepEqual(text(voice.cues([{ words: at(['one']) }, { words: at(['two']) }])), ['one', 'two'], 'a group never spans two lines');
  const [a, b] = voice.cues([{ words: at(['so', 'we', 'ate'], { 2: 0.5 }) }]);
  assert.equal(a.end, 0.85, 'a group stays 0.3 s after its last word');
  assert.equal(b.start, 1.1);
  assert.equal(voice.cues([{ words: at(['a', 'b.', 'c']) }])[0].end, 0.6, 'but never into the next group');
});

test('our own words are said the way they sound; the captions keep them as written', async () => {
  assert.equal(voice.spokenText('Ask FeedMe, plz.'), 'Ask Feed Me, please.');
  assert.equal(voice.spokenText("FeedMe's group order at feedmeplzthanks.com."), "Feed Me's group order at feed me please thanks dot com.");
  assert.equal(voice.spokenText('Feed me now.'), 'Feed me now.', 'words already spaced stay as they are');
  // A voice already made is used again when nothing is said differently; a line with one of our words is made again.
  const oldKey = texts => crypto.createHash('sha1').update(JSON.stringify(['Ashley', texts])).digest('hex').slice(0, 16);
  assert.equal(voice.keyOf('Ashley', [{ text: 'Big mistake.' }]), oldKey(['Big mistake.']));
  assert.notEqual(voice.keyOf('Ashley', [{ text: 'Ask FeedMe.' }]), oldKey(['Ask FeedMe.']));
  // The file's five spoken words ("You asked Feed Me chat.") give the four written ones their times.
  const m = await voice.measure(tagged, 'You asked FeedMe chat.');
  assert.equal(m.timing, 'measured');
  assert.deepEqual(m.words.map(w => [w.text, w.start, w.end]), [[TAGS[0].w, TAGS[0].s, TAGS[0].e], [TAGS[1].w, TAGS[1].s, TAGS[1].e],
    ['FeedMe', TAGS[2].s, TAGS[3].e], ['chat.', TAGS[4].s, TAGS[4].e]]);
  const { svml } = src.voiceSource([{ text: 'Ask FeedMe.' }], 'Ashley');
  assert.match(svml, /<text:Value id="line-1-words">Ask Feed Me\.<\/text:Value>/);
});

test('a voice line is cleaned in place, keeping its length; a file without sound is left as it came', async () => {
  const f = path.join(dir, 'clean-me.mp3');
  fs.copyFileSync(mp3('to-clean.mp3', 'sine=frequency=300', 1.5), f);
  const before = fs.readFileSync(f);
  assert.equal(await voice.cleanVoice(f), true);
  assert.notDeepEqual(fs.readFileSync(f), before, 'the sound was filtered');
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
  assert.ok(Math.abs(seconds - 1.5) < 0.06, `same length (${seconds} s)`);
  const silent = path.join(dir, 'picture-only.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=10', '-t', '0.5', '-pix_fmt', 'yuv420p', silent]);
  const kept = fs.readFileSync(silent);
  assert.equal(await voice.cleanVoice(silent), false);
  assert.deepEqual(fs.readFileSync(silent), kept);
  assert.deepEqual(fs.readdirSync(dir).filter(x => x.startsWith('.clean-')), [], 'no temporary file is left');
});

test('the Sources: the voice build is Hypit\'s Voice Design; the video plays the lines and draws the word captions', async () => {
  const { svml, run: runFile } = src.voiceSource([{ text: 'You & "me"' }, { text: 'Big mistake.' }], 'Ashley');
  assert.match(svml, /<import as="fish" from="@hypit\/fishaudio-speech@1"\/>/);
  assert.match(svml, /<text:Value id="line-1-words">You &amp; &quot;me&quot;<\/text:Value>/);
  assert.match(svml, /<fish:VoiceDesign id="line-1" speech=\{line-1-words\}>inworld\/tts-2 voice Ashley<\/fish:VoiceDesign>/);
  assert.match(runFile, /<target output="line-1\.reference"\/>\n {2}<target output="line-2\.reference"\/>/);

  const sc = await script();
  const lines = [{ src: '../assets/voice-1.mp3', at: 0.4, duration: 1.6,
    words: [{ text: 'You', start: 0.5, end: 0.7 }, { text: 'asked', start: 0.72, end: 1 }, { text: 'us.', start: 1.05, end: 1.4 }] }];
  const g = src.generatedSource(sc, { mascot: false, assets: '../a', voice: { lines }, branding: 'branded' });
  assert.match(g.svml, /<asset:Audio id="voice-1-file" src="\.\.\/assets\/voice-1\.mp3"\/>/);
  assert.match(g.svml, /<pipeline:Normalize id="voice-1-media" source=\{voice-1-file\} video="none" audio="default" span-authority="audio" clock=\{clock\}\/>/);
  assert.match(g.svml, /<audio:Item id="voice-1-item" source=\{voice-1-media\.media\} start="12f" end="60f" playback="once" gain="1"/, 'on frames, at its place');
  // One area per spoken word: the whole group on screen, the word being said in pink; the group pops in once.
  assert.match(g.svml, /<typo:Area id="cue-1-1" placement=\{spoken-frame\} style=\{spoken\} motion=\{pop\} start="15f" end="22f"><typo:P><typo:Span style=\{spoken-now\}>You<\/typo:Span> asked us\.<\/typo:P><\/typo:Area>/);
  assert.match(g.svml, /<typo:Area id="cue-1-2" placement=\{spoken-frame\} style=\{spoken\} start="22f" end="32f"><typo:P>You <typo:Span style=\{spoken-now\}>asked<\/typo:Span> us\.<\/typo:P><\/typo:Area>/);
  assert.match(g.svml, /<typo:Area id="cue-1-3" [^>]*start="32f" end="51f"><typo:P>You asked <typo:Span style=\{spoken-now\}>us\.<\/typo:Span><\/typo:P>/);
  assert.match(g.svml, /<typo:Style id="spoken-now" recipe=\{look\.text\.spoken\} font=\{display\}>[\s\S]*?<typo:Fill color="#FF2F89"\/>/, 'the brand book\'s pink');
  assert.match(g.svml, /<space:Frame id="spoken-frame" within=\{vertical\} left="8%" top="62%" right="88%" bottom="74%"\/>/, 'inside the safe zone');
  assert.match(g.recipes, /text\.spoken \{ stack-order: 55; size: 80;/);
  const film = g.svml.match(/<film:Film id="main"[\s\S]*?<\/film:Film>/)[0];
  for (const t of ['shots.visual', 'sound.audio', 'voice.audio', 'words.track', 'captions.track']) assert.ok(film.includes(`source={${t}}`), `the video has ${t}`);
  const clean = g.svml.match(/<film:Film id="clean-film"[\s\S]*?<\/film:Film>/)[0];
  assert.doesNotMatch(clean, /voice\.audio|captions\.track/, 'the footage without text has no voice, so a variant\'s new words still fit');
  assert.match(clean, /source=\{sound-clean\.audio\}/);
  assert.match(g.svml, new RegExp(`id="shot-1-sound" [^>]*gain="${src.UNDER_VOICE_GAIN}"`), 'the clips are quieter under the voice');
  assert.match(g.svml, new RegExp(`id="shot-1-sound-clean" [^>]*gain="${src.CLIP_GAIN}"`));

  // Not Branded: TikTok Classic captions, in TikTok Sans, white with a black outline, without a pop or a pink word.
  const native = src.generatedSource(sc, { mascot: false, assets: '../a', voice: { lines } });
  assert.match(native.svml, /<typo:Area id="cue-1-1" placement=\{spoken-frame\} style=\{tiktok-classic-spoken\} start="15f" end="22f"><typo:P><typo:Span style=\{tiktok-classic-spoken-now\}>You<\/typo:Span> asked us\.<\/typo:P><\/typo:Area>/);
  assert.match(native.svml, /<typo:Style id="tiktok-classic-spoken-now" recipe=\{look\.text\.tiktok-classic-spoken\} font=\{native\}>\n {4}<typo:Stroke color="#000000" width="8" placement="outside"\/>\n {4}<typo:Fill color="#FFFFFF"\/>/);
  assert.doesNotMatch(native.svml, /#FF2F89|motion=\{pop\}|LilitaOne/);
  assert.match(native.recipes, /text\.tiktok-classic-spoken \{ stack-order: 55; size: 69; weight: 700;/);

  const plain = src.generatedSource(sc, { mascot: false, assets: '../a' });
  assert.doesNotMatch(plain.svml, /voice-1|spoken-|captions\.track|sound-clean/, 'a video without a voice is written as before');
  assert.doesNotMatch(plain.recipes, /spoken/);
  assert.match(plain.svml, new RegExp(`id="shot-1-sound" [^>]*gain="${src.CLIP_GAIN}"`));
});

test('the voice choice: none by default, behind the switch, and in the estimate and the cost line', async () => {
  const sc = await script();
  const id = draft(sc);
  const chars = LINES.reduce((n, l) => n + l.text.length, 0);
  const est = production.estimate(sc, { voice: 'Ashley' });
  assert.equal(est.characters, chars);
  assert.equal(est.voiceUsd, chars * 0.000025);
  assert.equal(est.usd, Math.round((production.estimate(sc).usd + chars * 0.000025) * 100) / 100);
  assert.equal(production.estimate(sc).characters, undefined, 'no voice, no voice cost');

  let page = (await get(`/productions/${id}`)).text;
  assert.match(page, /<h2>Voice<\/h2>/);
  assert.match(page, /0\.4–2\.5 s · "You asked the group chat\."/);
  assert.match(page, /Voice is off on this machine until its first real test passes/);
  assert.match(page, /<select name="voice" disabled>/);
  assert.match(msg(await post(`/productions/${id}/voice`, { voice: 'Ashley' })), /Voice is off/, 'refused on the server too');

  process.env.ENGINE_VOICE = 'on';
  page = (await get(`/productions/${id}`)).text;
  assert.match(page, /<option value="">No voice<\/option>/);
  assert.doesNotMatch(page, /<select name="voice" disabled>/);
  assert.match(page, new RegExp(`${chars} characters at \\$0\\.000025 each, under \\$0\\.01`));
  assert.match(msg(await post(`/productions/${id}/voice`, { voice: 'Morgan Freeman' })), /Pick a voice from the list/);
  fs.writeFileSync(path.join(hypitDir, 'hypit.runtime.json'), profile(false));
  assert.match(msg(await post(`/productions/${id}/voice`, { voice: 'Ashley' })), /does not send @hypit\/fishaudio-speech@1#voice-design-1/);
  fs.writeFileSync(path.join(hypitDir, 'hypit.runtime.json'), profile(true));

  assert.match(msg(await post(`/productions/${id}/voice`, { voice: 'Ashley' }, 2)), /The voice is Ashley/, 'anyone logged in picks the voice; the spend is still approved');
  assert.equal(production.get(id).voice_id, 'Ashley');
  assert.equal(production.get(id).estimate_usd, est.usd);
  page = (await get(`/productions/${id}`)).text;
  assert.match(page, /<option value="Ashley" selected>Ashley: a warm, natural woman<\/option>/);
  assert.match(page, new RegExp(`and a voice of ${chars} characters \\(Ashley, inworld/tts-2, under \\$0\\.01\\)`), 'the generate card\'s cost line');
  assert.match(page, new RegExp(`<b>Seedance 2\\.0 mini</b>: about \\$${est.usd.toFixed(2)} for the video`), 'the voice is in each model\'s total');

  const silent = draft({ ...sc, voice: [] });
  assert.match(msg(await post(`/productions/${silent}/voice`, { voice: 'Ashley' })), /no voice lines/);
  assert.match(msg(await post(`/productions/${id}/voice`, { voice: '' })), /No voice/);
  assert.equal(production.get(id).voice_id, null);
  process.env.ENGINE_VOICE = '';
});

test('a video with a voice: the voice build first, then the video with the lines and their captions', async () => {
  process.env.ENGINE_VOICE = 'on';
  const sc = await script();
  const id = draft(sc);
  await post(`/productions/${id}/voice`, { voice: 'Ashley' });
  builds.length = 0;
  assert.match(msg(await post(`/productions/${id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /Started/);
  // The pictures first; the voice is made with the clips, after the yes (test/two-step.test.js).
  await until(() => ['pictures', 'error'].includes(production.get(id).status));
  assert.equal(production.get(id).voice, null, 'no voice is paid before the yes');
  builds.length = 0;
  assert.match(msg(await post(`/productions/${id}/clips`, { confirm: '1' })), /Making the clips/);
  await until(() => ['done', 'error'].includes(production.get(id).status));
  const p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual(builds, [path.join('productions', 'engine', `p${id}-voice`, 'runs', 'final.svrun'), path.join('productions', 'engine', `p${id}`, 'runs', 'final.svrun')]);
  assert.equal(p.build_id, 'bld_video', 'the video\'s build is the one kept, so a pick-up after a restart exports the video');
  assert.equal(p.cost_usd, production.estimate(sc, { voice: 'Ashley' }).usd);

  const voiceSvml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}-voice`, 'authors', 'main.svml'), 'utf8');
  assert.match(voiceSvml, /<fish:VoiceDesign id="line-2" speech=\{line-2-words\}>inworld\/tts-2 voice Ashley<\/fish:VoiceDesign>/);

  const made = JSON.parse(p.voice);
  assert.equal(made.voice_id, 'Ashley');
  assert.equal(made.build_id, 'bld_voice');
  assert.deepEqual(made.lines.map(l => [l.text, l.at, l.timing]), [['You asked the group chat.', 0.4, 'measured'], ['Big mistake.', 4, 'estimated']]);
  assert.deepEqual(made.lines[0].words.map(w => w.start), TAGS.map(t => Math.round((0.4 + t.s) * 100) / 100), 'the Provider\'s timings, at the line\'s place');
  for (const l of made.lines) assert.ok(fs.existsSync(path.join(UPLOADS, l.file)), 'each line is kept with the production');

  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'authors', 'main.svml'), 'utf8');
  for (const n of [1, 2]) assert.ok(fs.existsSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'assets', `voice-${n}.mp3`)));
  assert.match(svml, /<asset:Audio id="voice-2-file" src="\.\.\/assets\/voice-2\.mp3"\/>/);
  assert.match(svml, /<audio:Item id="voice-1-item" [^>]*start="12f"/);
  assert.match(svml, /<typo:Area id="cue-1-1" [^>]*><typo:P><typo:Span style=\{tiktok-classic-spoken-now\}>You<\/typo:Span> asked the<\/typo:P>/);
  assert.match(svml, /<typo:Span style=\{tiktok-classic-spoken-now\}>mistake\.<\/typo:Span>/);
  assert.match(fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'recipes.svs'), 'utf8'), /text\.caption/);

  const page = (await get(`/productions/${id}`)).text;
  assert.match(page, /Spoken by <b>Ashley<\/b> \(inworld\/tts-2\), word timings partly from the voice model, partly estimated\./);

  assert.equal((await post(`/productions/${id}/delete`, {})).status, 302);
  for (const l of made.lines) assert.ok(!fs.existsSync(path.join(UPLOADS, l.file)), 'deleting the production deletes its voice');
  assert.ok(!fs.existsSync(path.join(hypitDir, 'productions', 'engine', `p${id}-voice`)));
  process.env.ENGINE_VOICE = '';
});

test('a voice too long stops before the video is paid for; a failed video build does not pay for the voice again', async () => {
  process.env.ENGINE_VOICE = 'on';
  const sc = await script();
  const id = draft(sc);
  await post(`/productions/${id}/voice`, { voice: 'Ashley' });
  fake.voice['line-2.reference'] = long;
  await post(`/productions/${id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' });
  await until(() => ['pictures', 'error'].includes(production.get(id).status));
  builds.length = 0;
  await post(`/productions/${id}/clips`, { confirm: '1' });
  await until(() => ['done', 'error'].includes(production.get(id).status));
  let p = production.get(id);
  assert.equal(p.status, 'error');
  assert.match(p.error, /The voice is too long for this 10 s video: line 2 ends at 13\.\d s/);
  assert.equal(builds.length, 1, 'only the voice was made');
  assert.equal(p.voice, null);
  assert.ok(!fs.readdirSync(UPLOADS).some(f => f.startsWith(`prod-${id}-voice-`)), 'the voice that did not fit is not kept');

  fake.voice['line-2.reference'] = untagged;
  fake.failVideo = true;
  builds.length = 0;
  // Starting again keeps the pictures (no build for them) and waits for the yes again.
  await post(`/productions/${id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' });
  await until(() => ['pictures', 'error'].includes(production.get(id).status));
  assert.equal(production.get(id).status, 'pictures', production.get(id).error || '');
  await post(`/productions/${id}/clips`, { confirm: '1' });
  await until(() => ['done', 'error'].includes(production.get(id).status));
  p = production.get(id);
  assert.match(p.error, /a test failure/);
  assert.equal(builds.length, 2, 'the voice, then the video that failed');
  const made = JSON.parse(p.voice);

  fake.failVideo = false;
  builds.length = 0;
  await post(`/productions/${id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' });
  await until(() => ['pictures', 'error'].includes(production.get(id).status));
  await post(`/productions/${id}/clips`, { confirm: '1' });
  await until(() => ['done', 'error'].includes(production.get(id).status));
  p = production.get(id);
  assert.equal(p.status, 'done', p.error || '');
  assert.deepEqual(builds, [path.join('productions', 'engine', `p${id}`, 'runs', 'final.svrun')], 'the same lines in the same voice are used again');
  assert.deepEqual(JSON.parse(p.voice).lines.map(l => l.file), made.lines.map(l => l.file));

  process.env.ENGINE_VOICE = '';
  const off = draft(sc);
  run(`UPDATE productions SET voice_id = 'Ashley' WHERE id = ?`, off);
  assert.match(msg(await post(`/productions/${off}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /Voice is off on this machine[\s\S]*Pick "No voice"/, 'a voice picked before the switch went off is not made');
  assert.equal(production.get(off).status, 'draft');
  assert.equal(one('SELECT COUNT(*) n FROM productions WHERE voice IS NOT NULL').n, 1);
});

test('pronounce is per brand: brand 1 is the table it was (key order too), Test Brand says its own words', async () => {
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const { brandCtx } = await import('../lib/brand-kit-store.js');
  const before = JSON.parse(fs.readFileSync(new URL('./fixtures/brand1-words-before-t8.json', import.meta.url), 'utf8')).pronounce;
  const brand1 = brandCtx();
  assert.deepEqual(voice.PRONOUNCE(brand1), before);
  assert.deepEqual(Object.keys(voice.PRONOUNCE(brand1)), Object.keys(before), 'the order is the old order');
  assert.equal(voice.spokenText('feedme', brand1), 'Feed Me');
  await withTestBrand(() => {
    const ctx = brandCtx();
    assert.equal(voice.spokenText('feedme', ctx), 'feedme', "brand 1's words are not said for another brand");
    assert.equal(voice.spokenText('Ask testbrand, plz.', ctx), 'Ask test brand, plz.');
    assert.equal(voice.spokenText('testbrand'), 'test brand', 'with no ctx it is the brand of the request');
  });
});

test('word timings: the Provider writes the vetto-words: tag; the engine reads it and the old feedme-words: tag of earlier files', () => {
  assert.equal(speech.WORDS_TAG, voice.WORDS_TAG);
  const words = [{ w: 'hi', s: 0, e: 0.4 }];
  assert.deepEqual(voice.taggedWords(`vetto-words:${JSON.stringify(words)}`), words);
  assert.deepEqual(voice.taggedWords(`feedme-words:${JSON.stringify(words)}`), words, 'a file made before the rename');
  assert.equal(voice.taggedWords('other comment'), null);
});
