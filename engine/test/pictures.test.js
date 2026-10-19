// AI pictures (lib/pictures.js, routes/pictures.js): one Nano Banana Pro still for a static's slot or a carousel slide,
// through a small Hypit Source. Checks the prompt (the words' band, no text, the branding level, BLOB only when ticked),
// the Source, the readiness message, that only Dumitru with his own password approves the spend, the cap counting,
// the slot filled and marked AI (and replaced, paid again, when generated again), the edit, and the carousel batch
// with its total before the click. Hypit is a fake runner: nothing is paid. Claude runs in demo mode.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-pictures-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '1', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const production = await import('../lib/production.js');
const pictures = await import('../lib/pictures.js');
const statics = await import('../lib/statics.js');
const carousel = await import('../lib/carousel.js');
const { UPLOAD_DIR } = await import('../lib/config.js');
const { run, one } = await import('../lib/db.js');
const { createApp } = await import('../server.js');

// A 1×1 PNG and a 2×3 one, as Hypit would export them.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PNG23 = Buffer.from(PNG); PNG23.writeUInt32BE(2, 16); PNG23.writeUInt32BE(3, 20);

// The fake Hypit: records each Run with its Source, gives a build id, and exports the PNG. `fail` stops the next build.
const fake = { available: true, fail: null, builds: [] };
production.setRunner({
  available: () => fake.available,
  build: async ({ runFile, onBuild, onProgress }) => {
    const id = `bld_pic_${fake.builds.length + 1}`;
    const svml = fs.readFileSync(path.join(hypitDir, path.dirname(path.dirname(runFile)), 'authors', 'main.svml'), 'utf8');
    const svrun = fs.readFileSync(path.join(hypitDir, runFile), 'utf8');
    const assets = fs.readdirSync(path.join(hypitDir, path.dirname(path.dirname(runFile)), 'assets')).sort();
    fake.builds.push({ id, runFile, svml, svrun, assets });
    if (fake.fail === 'before') { fake.fail = null; throw new Error('Hypit build could not start'); }
    onBuild(id);
    onProgress('1/2 steps · Generating with google/nano-banana-pro');
    if (fake.fail === 'after') { fake.fail = null; throw new Error(`Hypit build ${id} did not complete: Cloudflare answered 500`); }
    return id;
  },
  get: async ({ output, to }) => { assert.equal(output, 'picture.image'); fs.writeFileSync(to, PNG23); return to; },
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

const get = async (u, uid = 1) => (await fetch(base + u, { headers: { cookie: cookies[uid] } })).text();
// The pages post their forms as multipart (they carry file fields).
const post = (u, fields, uid = 1) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
  return fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid] }, body: fd });
};
const msg = r => { const u = new URL(r.headers.get('location'), base); return decodeURIComponent(u.searchParams.get('err') || u.searchParams.get('ok') || ''); };
const settled = async (ms = 8000) => {
  const t0 = Date.now();
  while (one(`SELECT id FROM picture_jobs WHERE status IN ('queued', 'running') LIMIT 1`)) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise(r => setTimeout(r, 20));
  }
};
const reset = () => run('DELETE FROM picture_jobs');

test('the prompt leaves a calm band for the words, draws no text, follows the branding level, and has BLOB only when ticked', () => {
  const room = pictures.roomFor('The group chat never decides.\nFeedMe does.', 'in the lower half of the frame, over a dark fade');
  const p = pictures.promptFor({ purpose: 'It is the photo of a static ad, under its headline', note: 'three friends: sharing "fries" on a sofa', room, branding: 'human', aspect: '4:5' });
  assert.match(p, /^Vertical 4:5\. A photo taken on a phone, real rather than glossy/);
  assert.match(p, /About 7 words are typeset on it afterwards, in the lower half of the frame, over a dark fade: keep that part calm and plain/);
  assert.match(p, /goes with words about the group chat never decides, FeedMe does\./, 'the words, as what they are about');
  assert.doesNotMatch(p, /"The group chat|"fries"/, 'never quoted: a quoted line can come back drawn as text');
  assert.match(p, /It shows this: three friends, sharing fries on a sofa\./, 'no "Label: value" line');
  assert.match(p, new RegExp(pictures.NO_TEXT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(p, /one window or one lamp, with no fill light/);
  assert.match(p, /Any food is real food at true size/);
  assert.match(p, /original adult, not a celebrity.*never posed as a customer/);
  assert.match(p, /Not studio, not commercial\./);
  assert.match(p, /Nothing in it points to a brand: an everyday moment as it is, in the colours the place really has\./);
  assert.doesNotMatch(p, /BLOB|#FF2F89/i, 'a human picture: no brand colour, no BLOB');
  assert.match(pictures.promptFor({ branding: 'branded' }), /FeedMe's colours are clearly in the picture: a warm cream \(#FCF1D4\).*Still no logo and no name\./);

  const blob = pictures.promptFor({ blob: true, refs: ['upload', 'sheet'] });
  assert.match(blob, /Attached image 1 is one of the team's own pictures/);
  assert.match(blob, /Attached image 2 is BLOB's reference sheet/);
  assert.match(blob, /The character is BLOB, exactly as drawn on its reference sheet/);
  assert.match(pictures.roomFor('', 'x'), /No words go on it/);

  const edit = pictures.promptFor({ change: 'Make it evening: one lamp on', refs: ['current'] });
  assert.match(edit, /Attached image 1 is the picture to change\.\nChange only this: make it evening, one lamp on\. Keep everything else as it is/);
  assert.deepEqual(pictures.notes('a stunning cinematic sofa'), ['"stunning" says nothing visible; name what is seen', '"cinematic" pulls the picture toward an advert']);
});

// The 90/10 starting point (Dumitru, 7 Oct 2026): a human or light picture keeps the place's own colours; FeedMe's
// colours start in only for a branded piece or a campaign ad (claude.wantsBrandLook, as for the shot list's words).
test('FeedMe\'s colours start in a picture only for a branded piece or a campaign ad; human and light keep the place\'s own colours', async () => {
  const NATIVE = /Nothing in it points to a brand: an everyday moment as it is, in the colours the place really has\./;
  const TOUCH = /At most one quiet touch of FeedMe's bright pink \(#FF2F89\) in one prop/;
  const FULL = /FeedMe's colours are clearly in the picture: a warm cream \(#FCF1D4\) and a deep ink brown \(#16100C\)/;
  for (const branding of ['human', 'light', null, 'nonsense']) {
    const p = pictures.promptFor({ branding });
    assert.match(p, NATIVE, `${branding}: the place's own colours`);
    assert.doesNotMatch(p, /#FF2F89|#FCF1D4|#16100C|FeedMe's/, `${branding}: no brand colour`);
  }
  assert.match(pictures.promptFor({ branding: 'branded' }), FULL);
  assert.match(pictures.promptFor({ branding: 'light', campaign: true }), TOUCH, 'a light campaign ad starts from one touch of pink');
  assert.match(pictures.promptFor({ campaign: true }), TOUCH, 'light is the level when the team picked none');
  assert.match(pictures.promptFor({ branding: 'branded', campaign: true }), FULL);
  assert.match(pictures.promptFor({ branding: 'human', campaign: true }), NATIVE, 'a campaign ad the team made human stays native');
  assert.deepEqual(['human', 'light', 'branded'].map(b => [pictures.lookOf(b), pictures.lookOf(b, { campaign: true })]),
    [['native', 'native'], ['native', 'light'], ['branded', 'branded']]);

  // Through the jobs: a typed static is no campaign ad; a static made from an ad suggestion is, and so is an ad set's video.
  reset();
  const typed = await statics.create({ headline: 'Dinner, decided' });
  assert.equal(pictures.isCampaign(production.get(typed)), false);
  await (await pictures.start(typed, [{ target: 'main' }], { userId: 1 })).done;
  assert.match(fake.builds.at(-1).svml, NATIVE);
  assert.doesNotMatch(fake.builds.at(-1).svml, /#FF2F89/, 'the static is light by default: no pink in its picture');

  const set = Number(run(`INSERT INTO ad_suggestions (radar_item_id, status, data) VALUES (0, 'done', ?)`,
    JSON.stringify({ ads: [{ hook: 'Dinner in one swipe', headline: 'Six people, one order', cta_button: 'Download', funnel: 'TOFU', primary_text: 'x' }] })).lastInsertRowid);
  const ad = await statics.create({ setId: set, n: 0 });
  assert.equal(pictures.isCampaign(production.get(ad)), true);
  await (await pictures.start(ad, [{ target: 'main' }], { userId: 1 })).done;
  assert.match(fake.builds.at(-1).svml, TOUCH, 'a campaign ad starts from FeedMe\'s colours');
  await (await pictures.start(ad, [{ target: 'main', branding: 'human' }], { userId: 1 })).done;
  assert.match(fake.builds.at(-1).svml, NATIVE, 'the team picks human for this picture: native');
  assert.equal(pictures.isCampaign({ kind: 'generate', ad_set_id: set }), true);
  assert.equal(pictures.isCampaign({ kind: 'carousel', ad_set_id: null }), false);

  // The page says where the colours start, by the piece.
  const q = "(&#39;|')";
  assert.match(await get(`/productions/${ad}`), new RegExp(`This is a campaign ad, so its picture starts from FeedMe${q}s colours: one touch of pink at Light, the palette at Branded; Human keeps the place${q}s own colours\\.`));
  assert.match(await get(`/productions/${typed}`), new RegExp(`Human and Light pictures keep the place${q}s own colours; Branded starts from FeedMe${q}s colours\\.`));
  run('DELETE FROM ad_suggestions WHERE id = ?', set);
  reset();
});

test('the Source is one Nano Banana Pro image at 2K with its references, its words escaped, and a Run for picture.image', () => {
  const s = pictures.pictureSource({ prompt: 'Fries & "dip" <b>', aspect: '9:16', refs: [{ src: '../assets/reference.jpg' }, { src: '../assets/blob-sheet.png' }], title: 'Static <1>' });
  assert.match(s.svml, /<import as="nano" from="@hypit\/nano-banana@1"\/>/);
  assert.match(s.svml, /<asset:Image id="ref-1" src="..\/assets\/reference.jpg"\/>\n  <asset:Image id="ref-2" src="..\/assets\/blob-sheet.png"\/>/);
  assert.match(s.svml, /<text:Value id="picture-prompt">Fries &amp; &quot;dip&quot; &lt;b&gt;<\/text:Value>/);
  assert.match(s.svml, /<nano:ProImage id="picture" prompt=\{picture-prompt\} aspect-ratio="9:16" resolution="2K" output-format="jpg">\n    <nano:Reference image=\{ref-1\}\/>\n    <nano:Reference image=\{ref-2\}\/>\n  <\/nano:ProImage>/);
  assert.match(s.svml, /Static &lt;1&gt;/);
  assert.match(s.run, /<target output="picture.image"\/>/);
  assert.match(pictures.pictureSource({ prompt: 'x' }).svml, /output-format="jpg"\/>/, 'no reference: a closed element');
  assert.deepEqual(pictures.imageInfo(PNG23), { ext: '.png', w: 2, h: 3 });
});

test('without Hypit or the Cloudflare key the button is off, with the reason; the batch total shows before the click', async () => {
  const id = await statics.create({ headline: 'Dinner, decided' });
  fake.available = false;
  delete process.env.CLOUDFLARE_API_TOKEN;
  try {
    const r = pictures.readiness();
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'Not set up on this machine yet: the Hypit CLI (npm install --global @hypit/hypit), CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in engine/.env.');
    const page = await get(`/productions/${id}`);
    assert.match(page, /Generate the picture with AI · Nano Banana Pro, about \$0\.14/);
    assert.match(page, /Not set up on this machine yet: the Hypit CLI/);
    assert.doesNotMatch(page, /value="generate:main"/, 'no button to press');
    await assert.rejects(pictures.start(id, [{ target: 'main' }]), /Not set up on this machine yet/);
  } finally {
    fake.available = true;
    process.env.CLOUDFLARE_API_TOKEN = 'test-token';
  }
  assert.equal(pictures.readiness().ok, true);
  assert.equal(pictures.batch(8).text, '8 slides × $0.14 = $1.12');
  assert.equal(pictures.batch(1).text, '1 slide × $0.14 = $0.14');
});

test('only an own password with the box ticked approves a picture; it fills the slot marked AI, and again replaces it and pays again', async () => {
  reset();
  const id = await statics.create({ headline: 'Dinner, decided', voucher: 10 });
  const r0 = await post(`/productions/${id}/static/generate`, { action: 'generate:main', gen_confirm_main: '1', headline: 'Dinner, decided' }, 2);
  assert.equal(r0.status, 403, 'not with the shared password');
  const alina = await get(`/productions/${id}`, 2);
  assert.match(alina, /Approving a spend needs your own password/);
  assert.doesNotMatch(alina, /name="action" value="generate:main"/);
  const mine = await get(`/productions/${id}`);
  assert.match(mine, /I approve spending about \$0\.14 from the Cloudflare credits/);
  assert.match(mine, /name="action" value="generate:main"/);
  assert.match(mine, /An app screenshot is never generated: it must show the real app\./);
  assert.doesNotMatch(mine, /value="generate:screen"/);

  const r1 = await post(`/productions/${id}/static/generate`, { action: 'generate:main', headline: 'Dinner, decided in one swipe' });
  assert.equal(msg(r1), 'Tick the box to approve the spend.');
  assert.equal(statics.designOf(production.get(id)).words.headline, 'Dinner, decided in one swipe', 'the typed words were saved');
  assert.equal(pictures.jobsFor(id).length, 0, 'nothing started');

  const spent = production.monthSpent();
  const r2 = await post(`/productions/${id}/static/generate`, { action: 'generate:main', gen_confirm_main: '1', gen_note_main: 'a stunning pizza on a desk',
    gen_branding_main: 'branded', headline: 'Dinner, decided in one swipe' });
  assert.match(msg(r2), /Generating the picture \(Nano Banana Pro, about \$0\.14\)\. The page updates by itself\. "stunning" says nothing visible/);
  await settled();
  const [job] = pictures.jobsFor(id);
  assert.equal(job.status, 'done', job.error);
  assert.equal(job.approved_by, 1);
  const b = fake.builds.at(-1);
  assert.match(b.svml, /aspect-ratio="4:5"/, 'a static in three sizes gets a 4:5 picture, cropped to each');
  assert.match(b.svml, /It is the photo of a static ad, under its headline\./);
  assert.match(b.svml, /goes with words about dinner, decided in one swipe\./);
  assert.match(b.svml, /cropped to 9:16, 4:5, 1:1/);
  assert.match(b.svml, /FeedMe&#39;s colours|FeedMe's colours/);
  assert.doesNotMatch(b.svml, /BLOB|nano:Reference/, 'no BLOB and no reference unless picked');
  assert.match(b.runFile, /^productions\/engine\/pic-\d+\/runs\/picture\.svrun$/);
  const pic = statics.designOf(production.get(id)).pictures.main;
  assert.equal(pic.ai, true);
  assert.equal(pic.generated.model, 'Nano Banana Pro');
  assert.match(pic.file, /^aipic-\d+-[0-9a-f]+\.png$/);
  assert.deepEqual([pic.w, pic.h], [2, 3]);
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, pic.file)));
  assert.equal(Math.round((production.monthSpent() - spent) * 100) / 100, 0.14, 'it counts toward the cap');
  assert.ok(!fs.existsSync(path.join(hypitDir, 'productions', 'engine', `pic-${job.id}`)), 'the project is tidied once the picture is in');

  // The form cannot untick AI from it, and the page says what made it.
  await post(`/productions/${id}/static`, { action: 'save', layouts_sent: '1', layout: 'headline', size: '9:16', headline: 'Dinner, decided in one swipe' });
  assert.equal(statics.designOf(production.get(id)).pictures.main.ai, true);
  const page = await get(`/productions/${id}`);
  assert.match(page, /AI-made<\/span> with Nano Banana Pro: a stunning pizza on a desk\./);
  assert.match(page, /Generating again or changing it replaces this picture and pays again\./);
  assert.match(page, /value="edit:main"/);
  assert.match(statics.checks(statics.designOf(production.get(id))).cautions.join(' '), /AI-made and not ticked as showing no AI person/);

  // Again: a new picture replaces the old file, and is paid again.
  const r3 = await post(`/productions/${id}/static/generate`, { action: 'generate:main', gen_confirm_main: '1', layouts_sent: '1', layout: 'headline', size: '9:16' });
  assert.match(msg(r3), /Generating the picture/);
  await settled();
  const again = statics.designOf(production.get(id)).pictures.main;
  assert.notEqual(again.file, pic.file);
  assert.ok(!fs.existsSync(path.join(UPLOAD_DIR, pic.file)), 'the old picture is gone');
  assert.match(fake.builds.at(-1).svml, /aspect-ratio="9:16"/, 'only 9:16 picked: a 9:16 picture');
  assert.equal(Math.round((production.monthSpent() - spent) * 100) / 100, 0.28);

  // Change this picture: the current one goes in as attached image 1, and BLOB's sheet only because it is ticked.
  const r4 = await post(`/productions/${id}/static/generate`, { action: 'edit:main', gen_confirm_main: '1', gen_change_main: 'make it evening', gen_blob_main: '1' });
  assert.match(msg(r4), /Changing the picture/);
  await settled();
  const e = fake.builds.at(-1);
  assert.deepEqual(e.assets, ['blob-sheet.png', 'current.png']);
  assert.match(e.svml, /Attached image 1 is the picture to change\.\nAttached image 2 is BLOB&#39;s reference sheet|Attached image 1 is the picture to change\.\nAttached image 2 is BLOB's reference sheet/);
  assert.match(e.svml, /Change only this: make it evening\./);
  assert.match(e.svml, /<asset:Image id="ref-1" src="..\/assets\/current.png"\/>/);
  assert.equal(pictures.jobsFor(id)[0].mode, 'edit');
  assert.equal(statics.designOf(production.get(id)).pictures.main.generated.mode, 'edit');
  const r5 = await post(`/productions/${id}/static/generate`, { action: 'edit:main', gen_confirm_main: '1', gen_change_main: '' });
  assert.equal(msg(r5), 'Say what to change.');
});

test('the cap counts each picture; a failed build counts when Hypit had started it, and the cap stops the click', async () => {
  reset();
  run(`DELETE FROM productions`);
  const id = await statics.create({ headline: 'Lunch for six' });
  assert.equal(production.monthSpent(), 0);
  fake.fail = 'before';
  await (await pictures.start(id, [{ target: 'main' }], { userId: 1 })).done;
  assert.equal(pictures.jobsFor(id)[0].status, 'error');
  assert.equal(production.monthSpent(), 0, 'no build id: nothing was sent');
  fake.fail = 'after';
  await (await pictures.start(id, [{ target: 'main' }], { userId: 1 })).done;
  assert.equal(production.monthSpent(), 0.14, 'Hypit had started it: it may have been charged');
  assert.equal(production.monthCharged(), 0.14);
  const page = await get(`/productions/${id}`);
  assert.match(page, /The last picture did not come: Hypit build bld_pic_\d+ did not complete: Cloudflare answered 500 It may have been charged \(about \$0\.14\)\./);
  // A video counts against the same cap: $0.14 + $0.70 leaves room for one more picture of the $1 cap, not two.
  run(`INSERT INTO productions (kind, title, status, cost_usd, estimate_usd, approved_at, outputs) VALUES ('generate', 'v', 'done', 0.7, 0.7, CURRENT_TIMESTAMP, '[]')`);
  await assert.rejects(pictures.start(id, [{ target: 'main' }, { target: 'second' }], { userId: 1 }),
    /This month's cap is \$1: \$0\.84 is spent or running and these pictures need about \$0\.28\./);
  await (await pictures.start(id, [{ target: 'main' }], { userId: 1 })).done;
  assert.equal(production.monthSpent(), 0.98);
  const r = await post(`/productions/${id}/static/generate`, { action: 'generate:second', gen_confirm_second: '1' });
  assert.match(msg(r), /This month's cap is \$1: \$0\.98 is spent or running and this picture needs about \$0\.14\./);
  run(`DELETE FROM productions WHERE kind = 'generate'`);
});

test('a carousel slide gets its own picture, and "every empty slide" shows its total and fills them', async () => {
  reset();
  const id = carousel.create({ count: 4, title: 'Group order chaos' });
  run('UPDATE productions SET slides = ? WHERE id = ?', JSON.stringify([
    { text: 'nobody has ever survived a group food order', place: 'top' }, { text: 'who actually pays' }, { text: '' }, { text: 'one\n\ntwo' }]), id);
  const page = await get(`/productions/${id}`);
  assert.match(page, /Generate pictures for every empty slide \(4 slides × \$0\.14 = \$0\.56\)/);
  assert.match(page, /I approve spending 4 slides × \$0\.14 = \$0\.56 from the Cloudflare credits/);
  assert.match(page, /name="action" value="generate:2"/);
  assert.equal((await post(`/productions/${id}/carousel/generate`, { action: 'all', gen_confirm_all: '1' }, 2)).status, 403);

  // One slide first, with slide 1 as nothing to copy yet (no picture) and the frame of the carousel.
  const r1 = await post(`/productions/${id}/carousel/generate`, { action: 'generate:0', gen_confirm_0: '1', text_0: 'nobody has ever survived a group food order', place_0: 'top', text_1: 'who actually pays', text_2: '', text_3: 'one\n\ntwo', frame: '9:16' });
  assert.match(msg(r1), /Generating the picture/);
  await settled();
  const s0 = fake.builds.at(-1).svml;
  assert.match(s0, /aspect-ratio="9:16"/);
  assert.match(s0, /It is slide 1 of 4 of a TikTok photo post, the one that stops the scroll\./);
  assert.match(s0, /across the top fifth, in white with a black outline: keep that part calm/);
  assert.match(s0, /TikTok shows its caption over the bottom fifth/);
  let slides = carousel.slidesOf(production.get(id));
  assert.equal(slides[0].ai, true);
  assert.match(slides[0].file, /^aipic-/);
  assert.equal(slides[0].generated.model, 'Nano Banana Pro');

  // The rest: three empty slides, with slide 1's picture as the reference of none (each its own words), approved at once.
  const before = production.monthSpent();
  const page2 = await get(`/productions/${id}`);
  assert.match(page2, /3 slides × \$0\.14 = \$0\.42/);
  assert.match(page2, /<option value="slide:0">Slide 1&#39;s picture<\/option>|<option value="slide:0">Slide 1's picture<\/option>/);
  const r2 = await post(`/productions/${id}/carousel/generate`, { action: 'all', gen_confirm_all: '1', gen_note_all: 'friends ordering at home', gen_ref_2: 'slide:0',
    text_0: 'nobody has ever survived a group food order', text_1: 'who actually pays', text_2: '', text_3: 'one\n\ntwo' });
  assert.match(msg(r2), /Generating 3 slides × \$0\.14 = \$0\.42\. The page updates by itself/);
  await settled();
  assert.equal(Math.round((production.monthSpent() - before) * 100) / 100, 0.42);
  slides = carousel.slidesOf(production.get(id));
  assert.ok(slides.every(s => s.file && s.ai && s.generated), 'every slide has its AI picture');
  const last3 = fake.builds.slice(-3).map(b => b.svml);
  assert.match(last3[0], /slide 2 of 4[\s\S]*goes with words about who actually pays/);
  assert.match(last3[1], /slide 3 of 4[\s\S]*No words go on it[\s\S]*Attached image 1 is one of the team&#39;s own pictures|slide 3 of 4[\s\S]*Attached image 1 is one of the team's own pictures/);
  assert.match(last3[2], /in 2 bands from the top to the bottom/);
  assert.ok(last3.every(s => /It shows this: friends ordering at home\./.test(s)));
  assert.doesNotMatch(await get(`/productions/${id}`), /Generate pictures for every empty slide/, 'none left empty');

  // A slide moved while its picture is made still gets it: the picture follows the slide's key.
  const started = await pictures.start(id, [{ target: 3 }], { userId: 1 });
  carousel.move(id, 3, 'up');
  await started.done;
  slides = carousel.slidesOf(production.get(id));
  assert.equal(slides[2].generated.job, started.ids[0], 'it landed on the slide it was made for, now third');
});

// lib/approval.js (Dumitru, 15 Oct 2026): Alina approves a spend herself while the piece stays within her limit ($3, or
// ENGINE_EDITOR_APPROVAL_USD); above it she sends it to Dumitru, and his yes on the card on Now makes it, once.
test('Alina, with her own password: within her limit she approves a picture herself; over it, "Send to Dumitru", and his yes on Now makes it once', async () => {
  reset();
  run('DELETE FROM spend_approvals');
  const { all } = await import('../lib/db.js');
  await (await import('../lib/auth.js')).setPassword(2, 'alina-own-password');
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=alina-own-password' });
  cookies[2] = login.headers.get('set-cookie').split(';')[0];
  const form = (u, fields, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
  const id = await statics.create({ headline: 'Lunch, decided' });
  const words = { headline: 'Lunch, decided' };

  const page = await get(`/productions/${id}`, 2);
  assert.match(page, /name="action" value="generate:main"/);
  assert.match(page, /Generate the picture · \$0\.14/, 'the price on the button');
  assert.match(page, /Within your \$3\.00: this piece comes to about \$0\.14 in all\./);
  assert.match(msg(await post(`/productions/${id}/static/generate`, { action: 'generate:main', gen_confirm_main: '1', ...words }, 2)), /Generating the picture/);
  await settled();
  const [job] = pictures.jobsFor(id);
  assert.equal(job.status, 'done', job.error);
  assert.equal(job.approved_by, 2, 'approved by Alina');
  const mine = one(`SELECT * FROM spend_approvals WHERE kind = 'pictures' AND ref = ?`, id);
  assert.deepEqual([mine.approved_by, mine.usd, mine.total_usd, mine.asked_by], [2, 0.14, 0.14, null]);
  assert.match(await get(`/productions/${id}`, 2), /Approved by Alina · \$0\.14/);

  // Over her limit: the piece paid $0.14 already, so one more picture comes to $0.28.
  process.env.ENGINE_EDITOR_APPROVAL_USD = '0.2';
  try {
    const over = await get(`/productions/${id}`, 2);
    assert.match(over, /Send to Dumitru · \$0\.14/);
    assert.match(over, /This piece comes to about \$0\.28 in all, over the \$0\.20 you approve yourself\./);
    assert.doesNotMatch(over, /name="action" value="generate:main"/, 'no yes of her own');
    assert.match(msg(await post(`/productions/${id}/static/generate`, { action: 'generate:main', gen_confirm_main: '1', ...words }, 2)), /over the \$0\.20 you approve yourself/);
    const builds = fake.builds.length;
    for (let k = 0; k < 2; k++) assert.match(msg(await post(`/productions/${id}/static/generate`, { ask: 'generate:main', gen_note_main: 'a salad bowl on a desk', ...words }, 2)), /^Sent to Dumitru: the picture, about \$0\.14/);
    const open = all(`SELECT * FROM spend_requests WHERE kind = 'pictures' AND ref = ? AND status = 'open'`, id);
    assert.equal(open.length, 1, 'asked twice, one request');
    assert.deepEqual([open[0].asked_by, open[0].usd, open[0].total_usd], [2, 0.14, 0.28], 'who asked and the price');
    assert.equal(fake.builds.length, builds, 'asking pays nothing');
    assert.match(await get(`/productions/${id}`, 2), /Waiting for Dumitru<\/span><span class="small">\$0\.14 · asked by you/);

    // Dumitru's Now: the card with the yes on it. Two clicks at once pay once.
    const now = await get('/', 1);
    assert.match(now, new RegExp(`Alina asks to make #${id} `));
    assert.match(now, new RegExp(`action="/approvals/${open[0].id}/approve"`));
    assert.doesNotMatch(await get('/', 2), /asks to make/, 'the card is Dumitru\'s');
    assert.equal((await form(`/approvals/${open[0].id}/approve`, { confirm: '1' }, 2)).status, 403, 'Alina does not approve her own request');
    const answers = await Promise.all([1, 2].map(() => form(`/approvals/${open[0].id}/approve`, { confirm: '1' })));
    assert.deepEqual(answers.map(msg).map(m => (/^Approved/.test(m) ? 'yes' : /approved already/.test(m) ? 'again' : m)).sort(), ['again', 'yes']);
    await settled();
    assert.equal(fake.builds.length, builds + 1, 'paid once');
    assert.match(fake.builds.at(-1).svml, /a salad bowl on a desk/, 'made as she asked');
    const his = one(`SELECT * FROM spend_approvals WHERE kind = 'pictures' AND ref = ? ORDER BY id DESC LIMIT 1`, id);
    assert.deepEqual([his.approved_by, his.asked_by, his.request_id], [1, 2, open[0].id]);
    assert.doesNotMatch(await get('/', 1), new RegExp(`Alina asks to make #${id} `), 'the card is gone');
    assert.match(await get('/productions'), /Approved this month: <b>Dumitru<\/b> \$0\.14 \(1 step\) · <b>Alina<\/b> \$0\.14 \(1 step\)/);
  } finally { delete process.env.ENGINE_EDITOR_APPROVAL_USD; }
});
