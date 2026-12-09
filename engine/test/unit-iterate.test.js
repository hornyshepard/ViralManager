// Iterate (lib/production.js, claude.writeVariants, routes/productions.js): variants of a finished piece along one axis.
// Caption, offer, pain point and tone put new words over the parent's own footage, rendered locally at no charge; a new
// style becomes a generated draft with its estimate, waiting for Dumitru's approval. Every generated video now also
// exports its footage without text. Claude runs in demo mode (one test fakes its answer to read the prompt); Hypit is a
// fake runner that hands back clips made with ffmpeg. Nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-iterate-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PICKUP_POLL_MS: '20', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
// The finished video and the footage without text the fake Hypit hands back, a 6 s video someone uploads, a photo and a song.
const finalClip = path.join(dir, 'final.mp4');
const cleanClip = path.join(dir, 'clean.mp4');
const silentClip = path.join(dir, 'silent.mp4');
const upload = path.join(dir, 'upload.mp4');
const photo = path.join(dir, 'photo.jpg');
const songFile = path.join(dir, 'song.mp3');
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6', '-pix_fmt', 'yuv420p', '-shortest', finalClip);
ff('-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', '6', '-pix_fmt', 'yuv420p', '-shortest', cleanClip);
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '5', '-pix_fmt', 'yuv420p', silentClip);
ff('-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=550', '-t', '6', '-pix_fmt', 'yuv420p', '-shortest', upload);
ff('-f', 'lavfi', '-i', 'testsrc=size=600x800', '-frames:v', '1', photo);
ff('-f', 'lavfi', '-i', 'sine=frequency=220:duration=30', '-c:a', 'libmp3lame', '-b:a', '128k', songFile);

const production = await import('../lib/production.js');
const claude = await import('../lib/claude.js');
const src = await import('../lib/hypit-source.js');
const jobs = await import('../lib/jobs.js');
const { modes } = await import('../lib/config.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
// An older save keeps the adaptations its analysis wrote before 6 Oct 2026; new ones are adapted part by part.
const OLD_ADAPTATIONS = [
  { title: '[demo] FeedMe version', hook: '[demo] POV: the group chat says "anything"', beats: '[demo] setup · twist · FeedMe end card', why: '[demo] Fits.', mascot: false },
  { title: '[demo] BLOB version', hook: '[demo] BLOB stares at an empty fridge', beats: '[demo] fridge · swipe · food arrives', why: '[demo] The mascot carries the deadpan.', mascot: true },
];
const withOldAdaptations = id => run('UPDATE radar_items SET analysis = ? WHERE id = ?',
  JSON.stringify({ ...JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis), adaptations: OLD_ADAPTATIONS }), id);

const builds = [];
const gets = [];
const statuses = {};
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => { builds.push(runFile); const id = `bld_${builds.length}`; onBuild(id); return id; },
  get: async ({ build, output, to }) => { gets.push({ build, output }); fs.copyFileSync(output === src.CLEAN_OUTPUT ? cleanClip : output === 'shot-2.video' ? silentClip : finalClip, to); return to; },
  status: async b => { const list = statuses[b]; if (!list) throw new Error(`Hypit cannot read build ${b}`); return list.length > 1 ? list.shift() : list[0]; },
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
const postForm = (u, fields, file = null, uid = 1) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append(file.field, new Blob([fs.readFileSync(file.path)], { type: file.type }), file.name || path.basename(file.path));
  return fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid] }, body: fd });
};
const until = async (fn, ms = 30000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 25)); } };
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const outputs = p => JSON.parse(p.outputs);
const settled = v => !['running', 'writing'].includes(v.status) && v.script_status !== 'pending';
const kidsOf = id => production.variantsOf(id);
// Every amount in euros in a variant's words.
const amounts = v => [...[...v.beats.map(b => b.text), v.cta, v.caption].join(' ').matchAll(/€\s?(\d+)/g)].map(m => Number(m[1]));

async function iterate(parentId, axis, count, uid = 1, note = '') {
  const before = kidsOf(parentId).length;
  const r = await post(`/productions/${parentId}/iterate`, { axis, count: String(count), note }, uid);
  assert.match(r.headers.get('location'), /#iterate$/);
  assert.match(msg(r), /^Claude is writing/, msg(r));
  await until(() => kidsOf(parentId).length === before + count && kidsOf(parentId).every(settled));
  return kidsOf(parentId).slice(before);
}

let itemId;
let generated;
test('a generated video asks Hypit for its footage without text too: a second render of the same timeline, without the words', async () => {
  const script = { title: 'T', duration: 8, cta: 'Just eat.', beats: [{ start: 0.2, end: 3, text: 'the group chat never decides' }],
    locked: { cast: [{ name: 'Mia', look: 'a woman, 22, green hoodie' }], scene: { place: 'a kitchen' }, food: [] },
    shots: [{ start: 0, end: 2.5, prompt: 'Mia opens the fridge.', uses: ['Mia'] }, { start: 2.5, end: 8, prompt: 'Mia laughs.', uses: ['Mia'] }] };
  const out = src.generatedSource(script, { mascot: false, assets: '../a' });
  const clean = out.svml.slice(out.svml.indexOf('<film:Film id="clean-film"'), out.svml.indexOf('</svml>'));
  assert.match(clean, /<film:Track source=\{shots\.visual\}\/>\n {4}<film:Track source=\{sound\.audio\}\/>\n {2}<\/film:Film>/, 'the clips and their sound');
  assert.doesNotMatch(clean, /words\.track/, 'no words');
  assert.match(clean, /<render:Video id="clean" composition=\{clean-film\.composition\} timeline=\{program\.timeline\}\/>/);
  assert.equal(out.svml.match(/<seedance:FrameVideo /g).length, 2, 'the clips are made once for both renders');
  assert.match(out.run, /<target output="final\.video"\/>\n {2}<target output="clean\.video"\/>/);
  const up = src.suppliedSource({ kind: 'video', src: 'u.mp4', width: 360, height: 640, audio: true }, { duration: 6, beats: [], cta: 'x' }, { assets: '../a' });
  assert.equal(up.run, undefined, 'an upload already has its footage: one render');
  assert.doesNotMatch(up.svml, /clean/);
  assert.equal(src.RUN.match(/<target /g).length, 1);

  itemId = Number(run(`INSERT INTO radar_items (brand_id, url, platform, territory, why, signal) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'tiktok', 'Group chat chaos', 'the group chat never decides', 'save')`).lastInsertRowid);
  await jobs.analyzeRadar(itemId);
  withOldAdaptations(itemId);
  const r = await post(`/radar/${itemId}/adaptations/0/develop`, { duration: '8' });
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => production.get(id).script_status === 'done');
  assert.match(msg(await post(`/productions/${id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /Started/);
  // The pictures first, then the clips after a yes (test/two-step.test.js).
  await until(() => settled(production.get(id)));
  assert.equal(production.get(id).status, 'pictures', production.get(id).error || '');
  assert.match(msg(await post(`/productions/${id}/clips`, { confirm: '1' })), /Making the clips/);
  await until(() => settled(production.get(id)));
  generated = production.get(id);
  assert.equal(generated.status, 'done', generated.error || '');
  const runFile = fs.readFileSync(path.join(hypitDir, builds.at(-1)), 'utf8');
  assert.match(runFile, /<target output="clean\.video"\/>/, 'the Run asks for both');
  assert.deepEqual(gets.filter(g => g.build === generated.build_id).map(g => g.output), ['final.video', 'clean.video']);
  const out2 = outputs(generated);
  assert.deepEqual(out2.map(o => [o.kind, o.label]), [['video', 'Video 9:16'], ['footage', 'Footage without text'], ['sheet', 'Contact sheet']]);
  assert.ok(!JSON.parse(generated.qa).videos[out2[1].file], 'the footage is material, not a post: it is not checked');
  const page = (await get(`/productions/${id}`)).text;
  assert.match(page, /Download footage without text/);
  assert.match(page, /Iterate puts new words over it, at no charge/);
  const dl = await fetch(`${base}/productions/${id}/file/1?download=1`, { headers: { cookie: cookies[2] } });
  assert.match(dl.headers.get('content-disposition'), /-footage\.mp4"/);
});

test('caption variants of a generated video: new words over its footage without text, rendered by the fake runner, free', async () => {
  const buildsBefore = builds.length;
  const kids = await iterate(generated.id, 'caption', 2, 2);
  assert.equal(builds.length, buildsBefore + 2, 'one local render each');
  const footage = outputs(generated).find(o => o.kind === 'footage').file;
  const parentScript = JSON.parse(generated.script);
  for (const v of kids) {
    assert.equal(v.status, 'done', v.error || '');
    assert.deepEqual([v.kind, v.parent_id, v.variant_axis, v.radar_item_id, v.adaptation], ['variant', generated.id, 'caption', itemId, 0], 'same content unit');
    assert.equal(v.brief, generated.brief);
    assert.equal(v.cost_usd, 0);
    assert.notEqual(v.upload, footage, 'its own link to the footage');
    assert.ok(fs.readFileSync(path.join(UPLOADS, v.upload)).equals(fs.readFileSync(path.join(UPLOADS, footage))));
    const project = path.join(hypitDir, 'productions', 'engine', `p${v.id}`);
    assert.ok(fs.readFileSync(path.join(project, 'assets', 'upload.mp4')).equals(fs.readFileSync(path.join(UPLOADS, footage))), 'rendered over the footage without text');
    const svml = fs.readFileSync(path.join(project, 'authors', 'main.svml'), 'utf8');
    assert.doesNotMatch(svml, /<seedance:|<nano:/, 'no paid generation');
    assert.match(svml, /source-audio="content"/, 'the footage keeps its sound');
    assert.equal(fs.readFileSync(path.join(project, 'runs', 'final.svrun'), 'utf8'), src.RUN);
    const words = JSON.parse(v.overlay);
    assert.deepEqual(words.beats.map(b => [b.start, b.end]), parentScript.beats.map(b => [b.start, b.end]), 'same timing');
    assert.ok(words.beats.every((b, i) => b.text !== parentScript.beats[i].text), 'new words');
    assert.ok(svml.includes(words.beats[0].text.replace(/"/g, '&quot;').split(' ').slice(0, 2).join(' ')), 'the new words are in the Source');
    assert.deepEqual(outputs(v).map(o => o.kind), ['video', 'sheet']);
    assert.ok(JSON.parse(v.qa).videos[outputs(v)[0].file], 'checked like any video');
  }
  const page = (await get(`/productions/${kids[0].id}`)).text;
  assert.match(page, new RegExp(`<b>Variant of <a href="/productions/${generated.id}">#${generated.id}</a> \\(caption\\)</b>`));
  assert.match(page, /The footage and the new words/);
  assert.match(page, /<h2>Song<\/h2>/, 'a variant gets the song card like any production');
  assert.match(page, new RegExp(`<a class="crumb" href="/productions/${generated.id}">← Production #${generated.id}</a>`), 'back to its parent');
});

let parent;
test('your own video: variants per axis in demo mode, with the swap verdicts, on the page', async () => {
  const r = await postForm('/productions/upload', { radar_item_id: String(itemId), adaptation: '1' }, { field: 'file', path: upload, type: 'video/mp4' }, 2);
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => settled(production.get(id)));
  parent = production.get(id);
  assert.equal(parent.status, 'done', parent.error || '');

  let page = (await get(`/productions/${id}`, 2)).text;
  assert.match(page, /<h2>Iterate<\/h2>/);
  for (const k of ['caption', 'hook', 'offer', 'pain', 'tov', 'style']) assert.match(page, new RegExp(`name="axis" value="${k}"`));
  assert.equal(page.match(/free, rendered here/g).length, 5);
  assert.equal(page.match(/paid: shows an estimate first/g).length, 1);
  assert.match(page, /<option value="5"\s*>5<\/option><\/select>/, 'up to 5');
  assert.match(page, /<option value="3" selected>3<\/option>/, '3 by default');

  // The song the parent has goes with its variants: here a TikTok sound.
  await postForm(`/productions/${id}/song`, { song_kind: 'tiktok', song_title: 'Espresso', song_url: 'https://www.tiktok.com/music/espresso-1' });
  const tones = await iterate(id, 'tov', 3, 2, 'keep it short');
  assert.deepEqual(new Set(tones.map(v => v.variant_note)).size, 3, 'a different tone each');
  assert.deepEqual(tones.map(v => v.variant_note), ['lowercase meme', 'deadpan', 'hype']);
  assert.ok(tones.every(v => v.status === 'done' && v.song_kind === 'tiktok' && v.song_title === 'Espresso'));
  assert.ok(tones.every(v => v.radar_item_id === itemId && v.adaptation === 1 && v.upload_kind === 'video'));
  assert.equal(JSON.parse(tones[0].upload_meta).audio, true);
  // The demo judge says any food app, then any brand, could post the second and third hooks: a measure, nothing is rewritten.
  assert.deepEqual(tones.map(v => JSON.parse(v.swap_test).verdict), ['ours', 'category', 'anyone'], 'one swap test over the hooks');
  assert.equal(JSON.parse(tones[1].swap_test).words, JSON.parse(tones[1].overlay).beats[0].text.split(/\s+/).slice(0, 3).join(' '), 'judged on the hook');
  assert.deepEqual(tones.map(v => v.swap_rewrite), [null, null, null], 'never rewritten by itself');

  const pains = await iterate(id, 'pain', 2);
  assert.ok(pains.every(v => v.status === 'done' && v.variant_note && !v.variant_note.startsWith('€')));
  assert.notEqual(pains[0].variant_note, pains[1].variant_note);

  page = (await get(`/productions/${id}`)).text;
  const card = page.slice(page.indexOf('id="iterate"'), page.indexOf('<h2>Checks</h2>'));
  for (const v of [...tones, ...pains]) assert.match(card, new RegExp(`<a href="/productions/${v.id}"><b>#${v.id}</b>`));
  assert.match(card, /<span class="pill">Tone of voice<\/span> deadpan/);
  assert.match(card, /<span class="pill">Pain point<\/span>/);
  assert.match(card, /How branded: <span class="pill ">only FeedMe<\/span>/);
  assert.match(card, /How branded: <span class="pill ">any food app<\/span>/);
  assert.match(card, /How branded: <span class="pill ">any brand<\/span>/);
  assert.doesNotMatch(card, /rewritten after the swap test/);
  assert.ok(card.includes(`action="/productions/${tones[2].id}/more-brand"`) && !card.includes(`action="/productions/${tones[0].id}/more-brand"`),
    '"Make it more FeedMe" where another brand could post it');
  assert.match(card, /then the swap test says how branded their hooks are\. Variants keep this video's branding level \(Light\) and its end clip choice\./);
  assert.match(card, /Checks: <span class="pill (ok|warn|bad)">/);
  assert.match(card, /Song: TikTok sound: Espresso/);
  assert.match(card, /<video src="\/productions\/\d+\/file\/0"/);
  assert.match(card, /Download video 9:16/);
  assert.match(card, /<span class="count">5<\/span>/);
  const vpage = (await get(`/productions/${tones[1].id}`)).text;
  assert.match(vpage, new RegExp(`Variant of <a href="/productions/${id}">#${id}</a> \\(tone of voice\\)</b> · deadpan`));
  assert.match(vpage, /How branded: <span class="pill ">any food app<\/span>/);
  assert.match(vpage, /Variant · tone of voice/);
  const list = (await get('/productions')).text;
  assert.match(list, new RegExp(`<a href="/productions/${id}">Variant of #${id}</a><span class="meta">Tone of voice</span>`));
});

test('the offer axis: one voucher per variant, €5, €10 or €15 spread over the batch, and no other amount', async () => {
  const kids = await iterate(parent.id, 'offer', 5);
  assert.deepEqual(kids.map(v => v.variant_note), ['€5 sign-up voucher', '€10 sign-up voucher', '€15 sign-up voucher', '€5 sign-up voucher', '€10 sign-up voucher']);
  for (const v of kids) {
    const words = JSON.parse(v.overlay);
    const value = Number(/€(\d+)/.exec(v.variant_note)[1]);
    assert.deepEqual([...new Set(amounts(words))], [value], `only its own value: ${JSON.stringify(words)}`);
    assert.match(words.cta, new RegExp(`€${value}\\b`), 'on the end card');
    assert.ok(words.beats.some(b => b.text.includes(`€${value}`)), 'and on one beat');
    assert.deepEqual(words.checks, []);
    assert.equal(v.status, 'done');
    // Only the voucher changes: the parent's hook and beats stay word for word, and the offer line takes the last beat.
    const own = JSON.parse(parent.overlay).beats;
    assert.deepEqual(words.beats.slice(0, -1), own.slice(0, -1));
    assert.deepEqual([words.beats.at(-1).start, words.beats.at(-1).end], [own.at(-1).start, own.at(-1).end]);
    assert.match(words.beats.at(-1).text, new RegExp(`€${value} when you sign up`));
    assert.equal(v.swap_rewrite, null, 'an offer variant\'s hook is its parent\'s: never rewritten');
  }
  // Whatever Claude writes, a variant names only its own voucher, never "up to", and says what is missing.
  const v = claude.cleanVariant({ title: 't', cta: 'up to €15 off', caption: 'get 10 euro', beats: [{ start: 0.2, end: 2, text: 'hungry?' }, { start: 2.2, end: 4, text: '€ 7,50 for you' }] },
    { duration: 6, axis: 'offer', voucher: 5 });
  assert.equal(v.cta, '€5 off');
  assert.equal(v.caption, 'get €5');
  assert.equal(v.beats[1].text, '€5 for you');
  assert.deepEqual(v.checks, []);
  const bare = claude.cleanVariant({ title: 't', cta: 'just eat', beats: [{ start: 0.2, end: 2, text: 'hungry?' }] }, { duration: 6, axis: 'offer', voucher: 15 });
  assert.deepEqual(bare.checks, ['the end card does not name the €15 voucher', 'no beat names the €15 voucher']);
  assert.equal(claude.voucherIssues({ cta: 'get €105', beats: [{ text: '€10.' }] }, 10)[0], 'the end card does not name the €10 voucher');
  const page = (await get(`/productions/${kids[0].id}`)).text;
  assert.match(page, /\(offer\)<\/b> · €5 sign-up voucher/);
});

test('the prompt: the rulebook first, the parent\'s words and timing, the axis, the vouchers, the frame sheet', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  modes.claude = 'real';
  globalThis.fetch = async (url, opts = {}) => {
    const body = JSON.parse(opts.body);
    calls.push(body.messages[0].content);
    // Claude also sends new beats, as it did on 5 Oct 2026: they are ignored, and only the offer line is used.
    const answer = [1, 2].map(i => ({ title: `v${i}`, offer_line: `sign up, up to €15 ${i}`, beats: [{ start: 0.2, end: 2.6, text: `10 pm, your order's at the door ${i}` }],
      cta: 'sign up now', caption_line: 'get up to €15 when you sign up.', anchor: 'the swipe', anchor_words: 'swipe' }));
    if (calls.length > 1) answer[0] = { title: 'empty', beats: [], cta: '' };
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
  };
  try {
    const out = await claude.writeVariants({ brand: '- Voice: lowercase meme language', axis: 'offer', count: 2, duration: 6, images: [{ data: 'AAAA' }],
      parent: { title: 'Fridge', beats: [{ start: 0.2, end: 3, text: "the fridge won't decide", style: 'white' }], cta: 'Just eat.', caption: 'cap' }, vouchers: [10, 15] });
    const [content] = calls;
    assert.equal(content[0].type, 'image', 'Claude sees the footage');
    const prompt = content.at(-1).text;
    assert.ok(prompt.startsWith(claude.RULEBOOK()), 'the rulebook comes first');
    assert.ok(prompt.indexOf('- Voice: lowercase meme language') < prompt.indexOf('Creative playbook'), 'the rulebook before the playbook');
    assert.match(prompt, /0\.2-3 s \(white\): "the fridge won't decide"/);
    assert.match(prompt, /Write 2 variants of it\. Each changes one thing, the offer: the end card and one beat carry the sign-up voucher/);
    assert.match(prompt, /variant 1: €10, variant 2: €15\. Each names only its own value\./);
    assert.match(prompt, /never "up to"/);
    assert.match(prompt, /anchor \(what only FeedMe has/);
    assert.match(prompt, /Only the voucher changes\. The platform copies the words on screen above word for word, so do not write them/);
    assert.match(prompt, /Your offer line becomes one new beat after the hook, at 3\.2-4\.4 s\./, 'a parent with only its hook gets a beat after it');
    assert.match(prompt, /keys: title \(a short name for this variant\), offer_line \(the words of that one beat/);
    assert.doesNotMatch(prompt, /beats \(array of/, 'Claude does not write the beats');
    assert.deepEqual(out.map(v => v.beats.map(b => b.text)), [["the fridge won't decide", 'sign up, €10 1'], ["the fridge won't decide", 'sign up, €15 2']],
      'the hook word for word, the offer line cleaned to its own value');
    assert.deepEqual([out[0].beats[1].start, out[0].beats[1].end], [3.2, 4.4], 'timing within the footage, before the end card');
    assert.equal(out[0].caption, 'cap get €10 when you sign up.');
    assert.equal(out[0].offer_beat, 2);
    assert.deepEqual(out[0].checks, ['the end card does not name the €10 voucher']);
    const gap = await claude.writeVariants({ brand: '-', axis: 'offer', count: 2, duration: 6, parent: { title: 'F', beats: [] }, vouchers: [10, 15] });
    assert.equal(gap[0], null, 'a variant with no words keeps its place');
    assert.equal(gap[1].beats[0].text, 'sign up, €15 2', 'so the next keeps its own voucher');
  } finally {
    modes.claude = 'demo';
    globalThis.fetch = realFetch;
  }
});

// Claude's answers in real mode, from a stub: `answer(prompt)` gives the JSON. Every prompt is kept in `calls`.
async function stubbed(answer, fn) {
  const realFetch = globalThis.fetch;
  const calls = [];
  modes.claude = 'real';
  globalThis.fetch = async (url, opts = {}) => {
    if (!String(url).startsWith('https://api.anthropic.com/')) return realFetch(url, opts);
    const c = JSON.parse(opts.body).messages[0].content;
    const prompt = typeof c === 'string' ? c : c.at(-1).text;
    calls.push(prompt);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer(prompt)) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
  };
  try { await fn(); } finally { modes.claude = 'demo'; globalThis.fetch = realFetch; }
  return calls;
}
// The judge's items, as "1. [concept] "text"".
const judged = p => [...p.matchAll(/^(\d+)\. \[[^\]]+\] "([^"]*)"/gm)].map(([, n, text]) => ({ n: Number(n), text }));

test('an offer variant changes only the voucher: the parent\'s hook and beats stay word for word, whatever Claude writes', async () => {
  // The first real test (5 Oct 2026): the parent opened on "pov: your order just entered a street race", the variants on new words.
  const parentWords = { title: 'Street race', cta: 'just eat.', caption: 'pov: dinner at full speed. #feedme #amsterdam', beats: [
    { start: 0.2, end: 2.5, text: 'pov: your order just entered a street race', style: 'white' },
    { start: 2.7, end: 5, text: 'the courier takes the last corner', style: 'white' },
    { start: 5.2, end: 8, text: 'swipe. eat.', style: 'coral' }] };
  let out;
  const calls = await stubbed(() => [5, 10, 15].map(value => ({ title: `€${value}`, offer_line: `get €${value} when you sign up`, cta: `sign up, get €${value}`,
    caption_line: `get €${value} at sign-up.`, beats: [{ start: 0.2, end: 2.5, text: "10 pm, your order's at the door" }], caption: 'a whole new caption' })), async () => {
    out = await claude.writeVariants({ brand: '-', axis: 'offer', count: 3, duration: 10, parent: parentWords, vouchers: [5, 10, 15] });
  });
  assert.match(calls[0], /Your offer line replaces beat 3 only \("swipe\. eat\."\), at 5\.2-8 s/);
  out.forEach((v, i) => {
    const value = [5, 10, 15][i];
    assert.deepEqual(v.beats.slice(0, 2), parentWords.beats.slice(0, 2), 'the hook and the beat after it, word for word');
    assert.deepEqual(v.beats[2], { start: 5.2, end: 8, text: `get €${value} when you sign up`, style: 'pink' }, 'the offer line on the last beat, at its time, in the brand pink');
    assert.equal(v.caption, `pov: dinner at full speed. get €${value} at sign-up. #feedme #amsterdam`, 'the caption with its offer line');
    assert.deepEqual([v.cta, v.offer_beat, v.variant_note, v.checks], [`sign up, get €${value}`, 3, `€${value} sign-up voucher`, []]);
  });
  // A beat after the hook that names an amount carries the offer: it is the one replaced.
  const named = claude.cleanOffer({ offer_line: 'sign up: €15 for you', cta: 'sign up, get €15', caption_line: '' },
    { parent: { ...parentWords, beats: [parentWords.beats[0], { start: 2.7, end: 5, text: '€10 off your first order' }, parentWords.beats[2]], caption: 'up to €10 off. #feedme' }, duration: 10, voucher: 15 });
  assert.deepEqual(named.beats.map(b => b.text), ['pov: your order just entered a street race', 'sign up: €15 for you', 'swipe. eat.']);
  assert.equal(named.caption, '€15 off. #feedme', 'an amount already in the caption becomes the voucher, never "up to"');
  // A hook that names an amount keeps its words: only the amount becomes this variant's voucher, and no other beat changes.
  const hook = claude.cleanOffer({ offer_line: 'a new line', cta: 'get €5' }, { parent: { beats: [{ start: 0.2, end: 3, text: '€10 off? pov: dinner races' }, { start: 3.2, end: 6, text: 'swipe. eat.' }] }, duration: 8, voucher: 5 });
  assert.deepEqual(hook.beats.map(b => b.text), ['€5 off? pov: dinner races', 'swipe. eat.']);
  assert.equal(hook.offer_beat, null);
  assert.deepEqual(hook.checks, []);
});

test('a variant hook any brand could post is judged, not rewritten; "Make it more FeedMe" rewrites it on request and renders it again, and Undo brings it back', async () => {
  const REQ = /The team asked to make these pieces more FeedMe/;
  let ids;
  const calls = await stubbed(p => {
    if (/THE SWAP TEST/.test(p)) return judged(p).map(({ n, text }) => (/swipe/.test(text) ? { n, verdict: 'ours', anchor: 'swipe' } : { n, verdict: 'anyone', who: 'a spa', words: text.split(' ').slice(0, 3).join(' ') }));
    return ['a calm night in', 'treat yourself tonight', 'swipe and stop deciding'].map((text, i) => ({ title: `t${i + 1}`, beats: [{ start: 0.2, end: 2.6, text }],
      cta: 'just eat', caption: 'c', variant_note: `tone ${i + 1}`, anchor: 'the feed', anchor_words: 'feed' }));
  }, async () => {
    ids = await production.createVariants(parent.id, { axis: 'tov', count: 3 });
    await production.runVariants(parent.id, ids);
  });
  assert.equal(calls.length, 2, 'the batch and one swap test');
  assert.ok(!calls.some(p => REQ.test(p)), 'no rewrite');
  const [a, b, c] = ids.map(production.get);
  for (const v of [a, b, c]) assert.equal(v.status, 'done', v.error || '');
  assert.deepEqual([a, b, c].map(v => JSON.parse(v.overlay).beats[0].text), ['a calm night in', 'treat yourself tonight', 'swipe and stop deciding']);
  assert.deepEqual([a, b, c].map(v => JSON.parse(v.swap_test).verdict), ['anyone', 'anyone', 'ours']);
  assert.deepEqual([a, b, c].map(v => v.swap_rewrite), [null, null, null]);
  let page = (await get(`/productions/${a.id}`)).text;
  assert.match(page, /How branded: <span class="pill ">any brand<\/span> "a calm night"/);
  assert.match(page, new RegExp(`action="/productions/${a.id}/more-brand" class="row small more-brand"><button class="link">Make it more FeedMe</button><span class="muted">one Claude call, about \\$0\\.01-0\\.03</span>`));

  // On request: one Claude call with the judge's words, then a free render of the new words.
  const buildsBefore = builds.length;
  let r;
  const asked = await stubbed(() => [{ n: 1, text: 'one swipe and the night is calm', anchor: 'the swipe', anchor_words: 'one swipe', changed: 'built on the swipe' }], async () => {
    r = await post(`/productions/${a.id}/more-brand`, {});
  });
  assert.match(msg(r), /A more FeedMe hook is in\. It renders again, free\. Undo brings the original back\./);
  assert.equal(asked.length, 1, 'one call, no swap test after it');
  assert.match(asked[0], REQ);
  assert.match(asked[0], /1\. \[concept hook for a video variant, one on-screen hook\] "a calm night in" \| a spa could post it, because of: "a calm night"/);
  await until(() => settled(production.get(a.id)));
  let v = production.get(a.id);
  assert.equal(v.status, 'done', v.error || '');
  assert.equal(builds.length, buildsBefore + 1, 'rendered again');
  const wa = JSON.parse(v.overlay);
  assert.deepEqual([wa.beats[0].text, wa.anchor, wa.anchor_words, v.swap_test], ['one swipe and the night is calm', 'the swipe', 'one swipe', null]);
  const { at, ...rec } = JSON.parse(v.swap_rewrite);
  assert.deepEqual(rec, { kept: 'rewrite', by: 'request', from: 'a calm night in', to: 'one swipe and the night is calm', changed: 'built on the swipe',
    before: JSON.parse(a.swap_test), anchor: 'the feed', anchor_words: 'feed' });
  assert.ok(!Number.isNaN(Date.parse(at)));
  const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${a.id}`, 'authors', 'main.svml'), 'utf8');
  assert.ok(svml.includes('one swipe') && !svml.includes('a calm night'), 'the new words are in the Source');
  page = (await get(`/productions/${a.id}`)).text;
  assert.match(page, /How branded: not checked<br><span class="meta">made more FeedMe on request, before: "a calm night in" · built on the swipe<\/span>/);
  assert.ok(page.includes(`action="/productions/${a.id}/more-brand/undo"`));
  assert.match(msg(await post(`/productions/${a.id}/more-brand`, {})), /already made more FeedMe: undo it first/);

  const u = await post(`/productions/${a.id}/more-brand/undo`, {});
  assert.match(msg(u), /The original hook is back\. It renders again, free\./);
  await until(() => settled(production.get(a.id)));
  v = production.get(a.id);
  assert.equal(v.status, 'done', v.error || '');
  assert.equal(builds.length, buildsBefore + 2);
  assert.deepEqual([JSON.parse(v.overlay).beats[0].text, JSON.parse(v.overlay).anchor, v.swap_test, v.swap_rewrite], ['a calm night in', 'the feed', a.swap_test, null]);

  // An offer variant keeps its parent's hook word for word, so a hook any brand could post is judged but never rewritten.
  const offerCalls = await stubbed(p => (/THE SWAP TEST/.test(p) ? judged(p).map(({ n }) => ({ n, verdict: 'anyone', who: 'a bank', words: 'the' }))
    : [{ title: 'o', offer_line: 'get €5 when you sign up', cta: 'sign up, get €5', caption_line: 'get €5.' }]), async () => {
    ids = await production.createVariants(parent.id, { axis: 'offer', count: 1 });
    await production.runVariants(parent.id, ids);
  });
  assert.equal(offerCalls.length, 2, 'the batch and the swap test only');
  assert.equal(production.get(ids[0]).swap_rewrite, null);
  assert.match(msg(await post(`/productions/${ids[0]}/more-brand`, {})), /Only a variant that is not being made/, 'no "Make it more FeedMe" on an offer variant');
});

test('a variant of a photo is a video and a static; a song file goes with the variants and is mixed in', async () => {
  const r = await postForm('/productions/upload', {}, { field: 'file', path: photo, type: 'image/jpeg' });
  const id = Number(r.headers.get('location').split('/').pop());
  await until(() => settled(production.get(id)));
  assert.equal(msg(await postForm(`/productions/${id}/song`, { song_kind: 'file', rights: '1', song_start: '2' }, { field: 'song', path: songFile, type: 'audio/mpeg', name: 'Tune.mp3' })), 'The song is saved.');
  const [v] = await iterate(id, 'caption', 1);
  assert.equal(v.status, 'done', v.error || '');
  assert.deepEqual(outputs(v).map(o => o.label), ['Video 9:16', 'Video with song', 'Static 9:16', 'Contact sheet']);
  const p = production.get(id);
  assert.deepEqual([v.song_kind, v.song_title, v.song_start, v.song_rights_by], ['file', 'Tune', 2, 1]);
  assert.notEqual(v.song_file, p.song_file, 'its own link to the song file');
  production.remove(v.id);
  assert.ok(fs.existsSync(path.join(UPLOADS, p.song_file)) && fs.existsSync(path.join(UPLOADS, p.upload)), 'deleting a variant keeps the parent\'s files');
});

test('style: new footage is paid, so each style variant is a draft with its shot list and estimate, and nothing is built', async () => {
  const buildsBefore = builds.length;
  const kids = await iterate(parent.id, 'style', 2, 2);
  assert.equal(builds.length, buildsBefore, 'no build');
  for (const v of kids) {
    assert.deepEqual([v.kind, v.status, v.script_status, v.variant_axis, v.radar_item_id, v.adaptation], ['generate', 'draft', 'done', 'style', itemId, 1]);
    assert.equal(v.duration, 8, 'the shot list length closest to the parent\'s 6 s');
    const sc = JSON.parse(v.script);
    assert.equal(sc.style, v.variant_note);
    assert.ok(sc.shots.length && v.estimate_usd === production.estimate(sc).usd && v.estimate_usd > 0);
    assert.equal(v.cost_usd, null);
    assert.ok(v.swap_test);
    assert.deepEqual([v.song_kind, v.song_title], ['tiktok', 'Espresso'], 'the same sound as its parent');
  }
  assert.notEqual(kids[0].variant_note, kids[1].variant_note);
  let page = (await get(`/productions/${kids[0].id}`)).text;
  assert.match(page, new RegExp(`Variant of <a href="/productions/${parent.id}">#${parent.id}</a> \\(style\\)`));
  assert.match(page, /A new style needs new footage, so this variant is a shot list/);
  assert.match(page, /I approve spending about \$/, 'Dumitru approves it like any generated video');
  assert.doesNotMatch(page, /action="\/radar\/\d+\/adaptations\/\d+\/develop"/, 'not the adaptation\'s own shot list');
  assert.match(page, /Write the shot list again/);
  page = (await get(`/productions/${parent.id}`)).text;
  assert.match(page, /Shot list ready: about <b>\$\d+\.\d\d<\/b> to generate, once the owner or an approver approves\./);
  assert.equal((await post(`/productions/${kids[0].id}/generate`, { confirm: '1', model: 'seedance-2.0-mini' }, 2)).status, 403);
  // Writing the adaptation's own shot list again does not take a style draft.
  const r = await post(`/radar/${itemId}/adaptations/1/develop`, { duration: '8' });
  const own = Number(r.headers.get('location').split('/').pop());
  assert.ok(!kids.some(v => v.id === own));
  await until(() => production.get(own).script_status === 'done');
  assert.equal(production.get(kids[0].id).script, kids[0].script);
});

test('a restart: a variant being written is marked, one being rendered is picked up, and each can be made again', async () => {
  const ids = await production.createVariants(parent.id, { axis: 'pain', count: 3 });
  const [style] = await production.createVariants(generated.id, { axis: 'style', count: 1 });
  const words = { title: 'w', duration: 6, beats: [{ start: 0.2, end: 3, text: 'the group chat never decides' }], cta: 'just eat', caption: 'c', checks: [] };
  run(`UPDATE productions SET overlay = ?, status = 'running', stage = 'rendering', build_id = 'bld_v' WHERE id = ?`, JSON.stringify(words), ids[1]);
  run(`UPDATE productions SET overlay = ?, status = 'running', stage = 'waiting to render' WHERE id = ?`, JSON.stringify(words), ids[2]);
  statuses.bld_v = [{ done: false, outcome: null, phase: 'rendering' }, { done: true, outcome: 'complete' }];
  const buildsBefore = builds.length;
  assert.equal(production.recover(), 3);
  assert.equal(production.get(ids[0]).error, 'Interrupted by a restart.');
  assert.equal(production.get(ids[2]).error, 'Interrupted by a restart.');
  assert.equal(production.get(style).script_status, 'error');
  await until(() => production.get(ids[1]).status === 'done');
  assert.equal(builds.length, buildsBefore, 'the render is picked up, not started again');
  assert.equal(production.get(ids[1]).cost_usd, 0);

  let page = (await get(`/productions/${ids[0]}`)).text;
  assert.match(page, />Write it again<\/button>/);
  assert.match((await get(`/productions/${ids[2]}`)).text, />Render it again<\/button>/);
  assert.match((await get(`/productions/${style}`)).text, />Write the shot list again<\/button>/);
  assert.match(msg(await post(`/productions/${ids[1]}/again`, {})), /Only a failed variant/);

  assert.match(msg(await post(`/productions/${ids[2]}/again`, {}, 2)), /Started again/);
  await until(() => production.get(ids[2]).status === 'done');
  assert.equal(JSON.parse(production.get(ids[2]).overlay).beats[0].text, 'the group chat never decides', 'rendered from its words');
  assert.equal(builds.length, buildsBefore + 1);

  await post(`/productions/${ids[0]}/again`, {});
  await until(() => settled(production.get(ids[0])));
  const again = production.get(ids[0]);
  assert.equal(again.status, 'done', again.error || '');
  assert.ok(again.variant_note && again.swap_test, 'written on its own and judged');
  const siblings = kidsOf(parent.id).filter(x => x.variant_axis === 'pain' && x.id !== again.id).map(x => x.variant_note);
  assert.ok(!siblings.includes(again.variant_note), 'not a pain point another variant uses');

  await post(`/productions/${style}/again`, {});
  await until(() => production.get(style).script_status !== 'pending');
  assert.equal(production.get(style).script_status, 'done');
  assert.ok(production.get(style).estimate_usd > 0);
  page = (await get(`/productions/${generated.id}`)).text;
  assert.match(page, /<span class="pill">Style<\/span> \[demo\]/, 'the style variant shows with the caption variants');
  assert.match(page, /<span class="pill">Caption<\/span>/);
});

test('one batch at a time, from a finished video, on a known axis; a parent deleted leaves its variants whole', async () => {
  assert.match(msg(await post(`/productions/${parent.id}/iterate`, { axis: 'rhyme' })), /Pick what the variants change/);
  assert.match(msg(await post(`/productions/${parent.id}/iterate`, { axis: 'constructor' })), /Pick what the variants change/);
  const draft = one(`SELECT id FROM productions WHERE kind = 'generate' AND status = 'draft' LIMIT 1`).id;
  assert.match(msg(await post(`/productions/${draft}/iterate`, { axis: 'caption' })), /made from a finished video/);
  const old = Number(run(`INSERT INTO productions (brand_id, kind, status, outputs, duration, title) VALUES (1, 'generate', 'done', ?, 8, 'Old')`,
    JSON.stringify([{ kind: 'video', file: 'x.mp4', label: 'Video 9:16' }])).lastInsertRowid);
  assert.match(msg(await post(`/productions/${old}/iterate`, { axis: 'offer' })), /before its footage without text was kept, so only a new style/);
  const page = (await get(`/productions/${old}`)).text;
  assert.match(page, /name="axis" value="caption"\s+disabled>/);
  assert.match(page, /name="axis" value="style" checked/);

  const ids = await production.createVariants(parent.id, { axis: 'caption', count: 1 });
  assert.match(msg(await post(`/productions/${parent.id}/iterate`, { axis: 'tov' })), /still being made/);
  assert.match((await get(`/productions/${parent.id}`)).text, /Variants are being made\. The page updates by itself\./);
  await production.runVariants(parent.id, ids);
  assert.equal(production.get(ids[0]).status, 'done');

  const kids = kidsOf(parent.id).filter(v => v.kind === 'variant');
  await post(`/productions/${parent.id}/delete`, {});
  assert.equal(production.get(parent.id), undefined);
  assert.ok(kids.every(v => fs.existsSync(path.join(UPLOADS, v.upload))), 'each variant keeps its own footage');
  const vpage = (await get(`/productions/${kids[0].id}`)).text;
  assert.match(vpage, new RegExp(`Variant of #${parent.id} \\(tone of voice\\)</b>, a video that was deleted`));
});

test('an older generated video gets its footage without text back from its clips, free; then the free axes open', async () => {
  const script = { duration: 10, beats: [{ start: 0.2, end: 3, text: 'an old video', style: 'white' }], cta: 'just eat.', caption: 'c',
    shots: [{ start: 0, end: 6 }, { start: 6, end: 10 }] };
  const id = Number(run(`INSERT INTO productions (brand_id, kind, status, script, script_status, build_id, outputs, estimate_usd, cost_usd, duration, title)
    VALUES (1, 'generate', 'done', ?, 'done', 'bld_old', ?, 1.18, 1.18, 10, 'Old video')`, JSON.stringify(script),
  JSON.stringify([{ kind: 'video', file: 'old.mp4', label: 'Video 9:16', mime: 'video/mp4' }])).lastInsertRowid);
  let page = await get(`/productions/${id}`);
  assert.match(page.text, /Make the footage without text/);
  assert.match(page.text, /name="axis" value="caption"\s+disabled/);
  const before = gets.length;
  assert.match(msg(await post(`/productions/${id}/footage`, {}, 2)), /footage without text is ready/);
  assert.deepEqual(gets.slice(before).map(g => [g.build, g.output]), [['bld_old', 'shot-1.video'], ['bld_old', 'shot-2.video']], 'only the clips, from its own build; nothing new is built');
  const file = production.footageOf(production.get(id));
  const meta = await production.probe(path.join(UPLOADS, file));
  assert.deepEqual([meta.width, meta.height, meta.audio], [1080, 1920, true], 'full size, with a sound track even where a clip was silent');
  assert.ok(Math.abs(meta.duration - 10) < 0.3, `cut on the shot list's timing (${meta.duration} s)`);
  page = await get(`/productions/${id}`);
  assert.doesNotMatch(page.text, /Make the footage without text/);
  assert.doesNotMatch(page.text, /name="axis" value="caption"\s+disabled/);
  assert.match(msg(await post(`/productions/${id}/footage`, {})), /without its footage/);
});
