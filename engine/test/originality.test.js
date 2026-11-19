// "Everyone's doing it" (lib/originality.js; Marino and Dumitru, 8 Oct 2026): a free check, from local data only, of
// how close a remix or a plan is to its original and how many brands already use the trend's format or did the remix's
// new part. Fresh / Common / Everyone's doing it, with the proof. A precedent, never a block. No Claude call here.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-originality-'));
const LIB = path.join(dir, 'winning-ads.json');
// The Ads library: eight brands with a lip-sync meme, one karaoke ad, one plain offer.
const ad = (n, brand, categories, title, extra = {}) => ({ id: `spy:${n}`, brand, channel: 'TIKTOK', format: 'VIDEO', categories, title, ...extra });
fs.writeFileSync(LIB, JSON.stringify({ items: [
  ...['Uber Eats', 'Thuisbezorgd', 'Deliveroo', 'DoorDash', 'Wolt', 'Flink', 'Gorillas'].map((b, k) => ad(k + 1, b, ['Meme'], `${b} meme ${k}`)),
  ad(20, 'IHOP', ['Skit'], 'Karaoke booth score screen: pancakes unlocked', { mechanism: 'a karaoke score decides the prize' }),
  ad(21, 'Lidl', ['Discount or Offer'], '€5 off your first order'),
] }));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_WINNING_ADS: LIB });

const { run } = await import('../lib/db.js');
const o = await import('../lib/originality.js');
const remix = await import('../lib/remix.js');
const { createApp } = await import('../server.js');

const shape = (framework, opening = 'visual_action', production = 'phone_lofi', payoff = 'reveal') => ({ version: 'radar-anatomy-v2', labels: {
  framework: { value: framework }, opening: { value: opening }, production: { value: production }, payoff: { value: payoff } } });
const CAT = {
  format_name: 'Costume Pet Lip-Sync', format_definition: 'A pet in a human outfit lip-syncs a pop song in one selfie shot.',
  video_summary: 'A cat in a mustard blazer sings along to a pop song on a padel court at night, then raises one paw.',
  hook: { on_screen_text: 'haters will say it is autotune', verbal: 'I see you whining' },
  structure: [{ t: '0-1s', block: 'hook', what: 'a blurry open mouth' }, { t: '1-6s', block: 'setup', what: 'the cat in a blazer sings' }, { t: '6-9s', block: 'payoff', what: 'the paw goes up' }],
  parts: { copy: { hook: 'haters will say it is autotune', lines: ['me on stage', 'the high note'] } }, anatomy: shape('setup-payoff'),
};
const saveOf = (author, a, signal = 'save') => Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, analysis, analysis_status, status) VALUES (1, ?, 'tiktok', ?, ?, ?, 'done', 'analyzed')`,
  `https://www.tiktok.com/@x/video/${Math.floor(Math.random() * 1e12)}`, signal, author, JSON.stringify(a)).lastInsertRowid);
const catId = saveOf('novoreel', CAT);
// The same shape (four labels), the same words in the format's name, and one that shares nothing.
saveOf('Fristi', { format_name: 'Grandma Taste Test', format_definition: 'x', anatomy: shape('setup-payoff') }, 'study');
saveOf('NS', { format_name: 'Dog Lip-Sync Commute', format_definition: 'y', anatomy: shape('pov') });
saveOf('Other', { format_name: 'Desk In A Field', format_definition: 'z', anatomy: shape('other') });
const item = () => ({ id: catId, analysis: JSON.stringify(CAT) });

test('words: lower case, no accents, no small words, plurals folded; overlap is the share of the shorter text', () => {
  assert.deepEqual(o.words('The Cats are singing at the café, two dishes!'), ['cat', 'singing', 'cafe', 'dish']);
  assert.equal(o.overlap('haters will say it is autotune', 'they said it: haters say autotune'), 1);
  assert.equal(o.overlap('one', 'one two three'), 0, 'fewer than two words: no verdict');
  assert.equal(o.overlap('karaoke score screen', 'a cat in a blazer'), 0);
});

test('the Ads library category of a format, from its name and definition; only categories that are a format', () => {
  assert.deepEqual(o.categoriesOf(CAT), ['Meme']);
  assert.deepEqual(o.categoriesOf({ format_name: 'Flashback Vox Pop' }), ['Street Interview']);
  assert.deepEqual(o.categoriesOf({ format_name: '100-years-apart switch', format_definition: 'two eras compared' }), ['Comparison']);
  assert.deepEqual(o.categoriesOf({ format_name: 'Desk in a field' }), []);
});

test('who already uses the format: the same shape or name in the Radar, the same category in the Ads library', () => {
  const c = o.formatCrowd(item());
  assert.deepEqual(c.saves.map(s => s.author).sort(), ['Fristi', 'NS'], 'the same four labels (a study too), or two words of the name; never "other" alone');
  assert.equal(c.ads.length, 7);
  assert.deepEqual(c.categories, ['Meme']);
  assert.equal(c.brands.length, 9);
  assert.deepEqual([c.key, c.label], ['everyone', "Everyone's doing it"]);
  assert.match(o.crowdLine(c), /^9 brands already use this format \(NS, Fristi, Uber Eats, Thuisbezorgd, Deliveroo, DoorDash, …\): stay away from what they did\.$/);
  const lonely = o.formatCrowd({ id: 999, analysis: JSON.stringify({ format_name: 'Brand Fleet Grand Prix', anatomy: shape('other') }) });
  assert.deepEqual([lonely.key, lonely.brands], ['fresh', []]);
  assert.equal(o.crowdLine(lonely), '');
  assert.deepEqual(o.LIMITS, { formatCommon: 3, formatEveryone: 8, mixCommon: 1, mixEveryone: 3, sameHook: 0.6, sameWords: 0.5, sameScenes: 0.6 });
});

test('a remix: the same hook, a new part that retells the original, or a new part brands already did', () => {
  const f = o.formatCrowd(item());
  const fresh = o.checkRemix({ hook: 'my cat chose dinner. again.', twist: 'the paw swipes dishes on a phone and hits Surprise me', from: 'Offer' }, item(), {}, f);
  assert.deepEqual([fresh.key, fresh.why], ['fresh', []], 'a fresh new part on a crowded format is Fresh: the format is the trend\'s');
  const karaoke = o.checkRemix({ hook: 'karaoke cat needs 90', twist: 'a karaoke booth: the raised paw brings up the score screen', from: 'karaoke' }, item(), {}, f);
  assert.equal(karaoke.key, 'common');
  assert.deepEqual(karaoke.why, ['1 brand already did something like its new part: IHOP.']);
  assert.deepEqual(karaoke.ads, [{ brand: 'IHOP', title: 'Karaoke booth score screen: pancakes unlocked' }]);
  const copy = o.checkRemix({ hook: 'haters say it is autotune', twist: 'the cat in a blazer sings a pop song, then the paw goes up', from: '' }, item(), {}, f);
  assert.equal(copy.key, 'everyone');
  assert.deepEqual(copy.why, ['The same hook as the original: “haters will say it is autotune”.', 'Its new part retells the original’s scenes.']);
});

test('a plan: the same hook, the same words on screen, the same scenes; a crowded format makes one sign enough', () => {
  const beats = (onScreen, ours) => [{ t: '0-2s', on_screen: onScreen, ours }];
  assert.equal(o.checkPlan({ hook: 'swipe. done.', timed_beats: beats('dinner, decided', 'a phone, a swipe, a plate') }, item()).key, 'fresh');
  const words = o.checkPlan({ hook: 'swipe. done.', timed_beats: beats('me on stage hitting the high note', 'our own kitchen') }, item());
  assert.deepEqual([words.key, words.why], ['common', ['The same words on screen.']]);
  assert.equal(o.checkPlan({ hook: 'swipe. done.', timed_beats: beats('me on stage hitting the high note', 'x') }, item(), { key: 'everyone' }).key, 'everyone');
  const logo = o.checkPlan({ hook: 'haters will say it is autotune', timed_beats: beats('me on stage, the high note', 'the cat in a blazer sings, the paw goes up') }, item());
  assert.deepEqual([logo.key, logo.why], ['everyone', ['The same hook as the original.', 'The same words on screen.', 'The same scenes.']]);
});

// ---------------------------------------------------------------- on the idea's page
let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => (await fetch(base + u, { headers: { cookie } })).text();

test('the page: the format\'s chip with who uses it, a chip on every remix and plan, "Use anyway" when everyone does it', async () => {
  const id = remix.start(catId, 1);
  await remix.write(id); // demo mode: the demo remixes
  run(`UPDATE remix_sets SET remixes = ? WHERE id = ?`, JSON.stringify([
    { axis: 'brand', title: 'The cat picks dinner', hook: 'my cat chose dinner. again.', keeps: 'k', twist: 'the paw swipes dishes on a phone and hits Surprise me', from: 'Offer: Surprise me' },
    { axis: 'odd', title: 'Karaoke night', hook: 'karaoke cat needs 90', keeps: 'k', twist: 'a karaoke booth: the raised paw brings up the score screen', from: 'karaoke screens' },
    { axis: 'audience', title: 'The same again', hook: 'haters say it is autotune', keeps: 'k', twist: 'the cat in a blazer sings a pop song, then the paw goes up' },
  ]), id);
  const a = { ...CAT, adaptations: [{ deep: true, title: 'Our autotune cat', hook: 'haters will say it is autotune', route: 'film', format: 'video',
    timed_beats: [{ t: '0-2s', role: 'hook', ours: 'the cat in a blazer sings, the paw goes up', on_screen: 'me on stage, the high note' }] }] };
  run('UPDATE radar_items SET analysis = ? WHERE id = ?', JSON.stringify(a), catId);
  const page = await get(`/ideas/${catId}?tab=plan`);
  assert.match(page, /<span class="fb-sec">The trend's format<\/span> <span class="pill warn">Everyone&#39;s doing it<\/span> <span class="fb-sec">9 brands already use it\.<\/span>/);
  assert.match(page, /<summary>Who uses it<\/summary><p class="fb-proof">NS, Fristi, Uber Eats[^<]*<span class="fb-sec">\(Ads library: Meme\)<\/span><\/p>/);
  assert.match(page, /<b>In the Radar:<\/b> <a href="\/radar\/\d+">#\d+ NS · Dog Lip-Sync Commute<\/a>, <a href="\/radar\/\d+">#\d+ Fristi · Grandma Taste Test<\/a>\./);
  assert.match(page, /<b>In the Ads library:<\/b> Uber Eats, “Uber Eats meme 0”/);
  const card = k => new RegExp(`id="remix-${id}-${k}">([\\s\\S]*?)</li>`).exec(page)[1];
  assert.match(card(0), /<p class="fb-chips"><span class="pill ">The brand<\/span><span class="pill ok">Fresh<\/span><\/p>/);
  assert.match(card(0), />Use<\/button>/);
  assert.match(card(1), /<span class="pill ">Common<\/span>[\s\S]*<p>1 brand already did something like its new part: IHOP\.<\/p>[\s\S]*<b>In the Ads library:<\/b> IHOP, “Karaoke booth score screen: pancakes unlocked”/);
  assert.match(card(2), /<span class="pill warn">Everyone&#39;s doing it<\/span>[\s\S]*>Use anyway<\/button>/, 'a precedent, never a block');
  assert.match(page, /<li id="plan-a0">[\s\S]*<p class="fb-plan-fresh"><span class="pill warn">Everyone&#39;s doing it<\/span> <span class="fb-meta">The same hook as the original\. The same words on screen\. The same scenes\.<\/span><\/p>/);
});

test('own words are per brand: brand 1 is the set it was; Test Brand skips its own words and not brand 1\'s', async () => {
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const { brandCtx } = await import('../lib/brand-kit-store.js');
  const before = JSON.parse(fs.readFileSync(new URL('./fixtures/brand1-words-before-t8.json', import.meta.url), 'utf8')).ours;
  assert.deepEqual([...o.ownWords(brandCtx())], before, 'brand 1 own words equal the old OURS, in order');
  assert.ok(o.ownWords(brandCtx()).has('swipe'));
  await withTestBrand(() => {
    const ours = o.ownWords(brandCtx());
    assert.deepEqual([...ours], ['rake', 'spade', 'garden']);
    assert.ok(!ours.has('swipe') && !ours.has('feedme'));
  });
});
