// The on-screen text check (lib/textcheck.js, Phase 0 step 0.1). Real mistakes are warnings with a suggested fix: it
// catches the real misses of 6-7 Oct 2026 and stays quiet on native meme writing. The voice (casing, the name's spelling,
// the hook's length, Title Case) is never a mistake: for content there are no rules, only precedents (Dumitru, 7 Oct
// 2026), so it comes as information, with the evidence of what the team posted or finished. Nothing blocks.
// Claude runs in demo mode (blank key): only the local checks run and nothing is paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-textcheck-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const tc = await import('../lib/textcheck.js');
const statics = await import('../lib/statics.js');
const adapt = await import('../lib/adapt.js');
const db = await import('../lib/db.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// The brand brain's Voice entry, as it stood on 7 Oct 2026 (shortened), still being tried.
db.run(`UPDATE brand_rules SET rule = ?, status = 'to confirm' WHERE section = 'Voice'`,
  'User-native: it should feel like a Gen-Z intern made it, not like marketing. Short, lowercase, in the language of memes and comments.');

// Static #14 (ad set 1, ad 4), as it was saved.
const STATIC_14 = { words: { headline: "can't decide? let surprise me choose", sub: 'surprise me, get €10', cta: 'Sign up', voucher: 10, big: '€10',
  points: ['Swipe real dishes near you', 'Surprise me picks for you', 'Order together in one go'], before: 'Before', after: 'After' },
comment: { handle: '', text: '', real: false }, pictures: { main: null, second: null, screen: null }, layouts: ['number', 'minimal', 'reasons'],
sizes: ['9:16', '4:5', '1:1'], colour: 'cream', mascot: false, no_ai_customer: false, ad: { set: 1, n: 4, funnel: 'BOFU' } };
// #21 and #23: the words the plan placed over the original (radar save 72, adaptation 4), and the production's layer.
const LAYER = { kind: 'text', text: 'you finding about the FeedMe App', start: 0, end: 9.1, box: { x: 46.2, y: 18.4, w: 48.9, h: 6.7 }, over: ['R2'] };
const RULE_WORDS = /\b(must|should|wrong|violat\w*|rule|not allowed|never)\b/i;
const seen = [];
const check = (items, ctx = {}) => { const r = tc.localCheck(items, ctx); seen.push(...r.hints); return r; };

test('it catches the real misses: "let surprise me choose" (#14) and "you finding about the FeedMe App" (#21, #23)', () => {
  const [head] = check(tc.itemsOfStatic(STATIC_14)).warnings;
  assert.equal(head.where, 'Headline');
  assert.match(head.issues[0], /"surprise me" is the app's feature: in the middle of a sentence it needs quotes/);
  assert.equal(head.fix, 'can\'t decide? let "surprise me" choose');

  for (const items of [tc.itemsOfLayers([LAYER, { kind: 'photo', ref: 'M2' }]), tc.itemsOfAdaptation({ hook: '', cta: '', media: [LAYER] })]) {
    const { warnings: [w], hints } = check(items);
    assert.equal(w.where, 'Words over the picture');
    assert.deepEqual(w.issues, ['"finding about" is missing "out"', '"App" has a capital in the middle of a sentence']);
    assert.equal(w.fix, 'you finding out about the FeedMe app', 'every fix adds up to one suggested text');
    assert.equal(w.source, 'local');
    assert.deepEqual(hints, [], 'the name as written is fine');
  }
  assert.equal(tc.line(check(tc.itemsOfLayers([LAYER])).warnings[0]),
    'Words over the picture: "finding about" is missing "out"; "App" has a capital in the middle of a sentence. Suggested: “you finding out about the FeedMe app”');
});

test('native writing passes: lowercase, slang, fragments, meme grammar, the name play and "surprise me" as a request', () => {
  const clean = ['pov: you said you weren\'t hungry', 'me when the group chat says "anything is fine"', 'no no no not the same 3 orders',
    'feed me plz, thanks', 'babe wth is michelin / just feed me plz, thanks', 'go on, surprise me', 'surprise me, get €10', 'let "surprise me" choose',
    'Surprise me picks for you', "we're at Mila's in Amsterdam", 'ok but who is ordering', 'nobody:\nme at 3am:', 'FeedMe picks. You eat.',
    'stop scrolling. just eat.', 'the fridge won\'t decide either'];
  for (const text of clean) assert.deepEqual(check([{ text, role: 'beat', where: 'Beat 1' }]), { warnings: [], hints: [] }, text);
});

test('real mistakes, each with a suggested fix', () => {
  const fix = text => check([{ text, role: 'beat', where: 'Beat 1' }]).warnings[0]?.fix;
  assert.equal(fix('this is more better then cooking'), 'this is better than cooking');
  assert.equal(fix('the the fridge is empty again'), 'the fridge is empty again');
  assert.equal(fix('order a app , then wait'), 'order an app, then wait');
  assert.equal(fix('it let me to choose in one swipe'), 'it let me choose in one swipe');
  assert.equal(fix('could of ordered sooner'), 'could have ordered sooner');
});

test('the voice is a precedent, never a mistake: Title Case, the name, the hook\'s length come as information', () => {
  const one = (text, role = 'hook', ctx = {}) => check([{ text, role, where: 'Hook' }], ctx);
  for (const text of ['Find Out About The App Today', 'Feedme does it for you', 'download feedmeplsthanks', 'one two three four five six seven eight nine']) {
    assert.deepEqual(one(text).warnings, [], `${text}: no warning`);
  }
  assert.equal(tc.line(one('Find Out About The App Today').hints[0]), 'Precedent: A line is in Title Case. So far: 0 of 0 finished pieces used it.');
  assert.match(one('Feedme does it for you').hints[0].issues[0], /^The name is written "Feedme" here\. Nothing to compare yet: the brand book writes "Feed Me", the brand brain "FeedMe"$/);
  assert.match(one('download feedmeplsthanks').hints[0].issues[0], /^The full name is written "feedmeplsthanks"; the brand book writes "feedmeplzthanks"$/);
  assert.match(one('one two three four five six seven eight nine').hints[0].issues[0], /^The hook has 9 words on its first line\. Starting point: 3 to 8 \(the creative notes\)$/);
  assert.deepEqual(one('one two three four five six seven eight nine', 'hook', { skip: ['length'] }).hints, []);
  assert.deepEqual(one('one two three four five six seven eight nine', 'beat').hints, [], 'only a hook or a headline');
  const two = check([{ text: 'FeedMe picks dinner', role: 'hook' }, { text: 'Feed Me. Just eat.', role: 'end_card' }]);
  assert.match(two.hints[0].issues[0], /^The name is written 2 ways in this piece \("FeedMe", "Feed Me"\)\./);
  assert.deepEqual(check([{ text: 'FEEDME', role: 'big' }, { text: 'feedme picks dinner', role: 'hook' }]).hints, [], 'capitals as a style are not a second spelling');
});

test('casing: a hint on branded pieces and campaign ads only, from the brand brain until there is evidence', () => {
  assert.deepEqual(check(tc.itemsOfStatic({ ...STATIC_14, ad: null })).hints, [], 'organic: its own voice');
  const [h] = check(tc.itemsOfStatic(STATIC_14), { campaign: true }).hints;
  assert.equal(tc.line(h), 'Precedent: This piece starts its lines with a capital. The brand brain\'s Voice entry (an experiment) leans lowercase; nothing finished yet to compare.');
  assert.deepEqual(check(tc.itemsOfStatic(STATIC_14), { campaign: true, branding: 'human' }).hints, [], 'a campaign ad the team made human');
  assert.deepEqual(check([{ text: 'Stop scrolling. Just eat.', role: 'end_card' }], { branding: 'branded' }).hints, [], 'the tagline as the brand book writes it');
  assert.deepEqual(check([{ text: 'dinner, decided', role: 'hook' }], { branding: 'branded' }).hints, [], 'the same as the lean: nothing to say');
});

test('it shows where text is checked today: mistakes as warnings, precedents as notes; nothing blocks', () => {
  const c = statics.checks(STATIC_14);
  assert.ok(c.warnings.includes('Headline: "surprise me" is the app\'s feature: in the middle of a sentence it needs quotes, or it reads as broken English. Suggested: “can\'t decide? let "surprise me" choose”'));
  assert.ok(!c.warnings.some(w => /^Precedent:/.test(w)), 'no precedent among the warnings');
  assert.ok(c.notes.some(n => /^Precedent: This piece starts its lines with a capital\./.test(n)), 'a campaign ad: the casing, as a note');
  assert.ok(!c.blocking.some(w => /surprise me|Precedent/.test(w)) && !c.cautions.some(w => /surprise me|Precedent/.test(w)), 'nothing to draw past');
  const issues = adapt.issues({ hook: 'the graph doesn\'t lie', caption: 'the graph doesn\'t lie', media: [LAYER], timed_beats: [{ on_screen: '' }] });
  assert.deepEqual(issues, ['Words over the picture: "finding about" is missing "out"; "App" has a capital in the middle of a sentence. Suggested: “you finding out about the FeedMe app”']);
  assert.deepEqual(adapt.issues({ hook: 'Feedme Picks Dinner For You Today', caption: 'c', timed_beats: [] }), [], 'the copy checks list mistakes only');
});

test('the evidence: what the team finished, then what it posted, with the views', () => {
  db.addColumn('productions', 'tiktok_video_id', 'TEXT');   // added by the posting modules in the app
  const add = (words, extra = {}) => Number(db.run(`INSERT INTO productions (brand_id, kind, title, status, overlay, tiktok_video_id) VALUES (1, 'upload', 't', 'done', ?, ?)`,
    JSON.stringify({ beats: words.map(text => ({ text })) }), extra.video ?? null).lastInsertRowid);
  add(['when the group chat cant pick', 'feedme picks']);
  add(['3am and the fridge is empty', 'feedme does it']);
  add(['Dinner Decided For You Tonight', 'Feed Me']);
  let p = tc.precedents();
  assert.deepEqual([p.basis, p.pieces.length, p.voice], ['finished', 3, { lean: 'lowercase', strength: 'an experiment' }]);
  const [casing] = check(tc.itemsOfStatic(STATIC_14), { campaign: true }).hints;
  assert.equal(casing.issues[0], 'This piece starts its lines with a capital. So far: 2 of 3 finished pieces started with lowercase. Following it or trying this is the team\'s call');
  assert.equal(check([{ text: 'Feed Me picks dinner', role: 'hook' }]).hints[0].issues[0],
    'The name is written "Feed Me" here. So far: "feedme" in 2 finished pieces, "Feed Me" in 1 finished piece');
  assert.match(check([{ text: 'Find Out About The App Today', role: 'beat' }]).hints[0].issues[0], /So far: 1 of 3 finished pieces used it$/);

  // Once something is posted, only the posted pieces count, with their best views.
  const posted = add(['Dinner, decided.', 'Sign up and eat'], { video: 'v1' });
  db.run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views) VALUES (1, ?, 'tiktok', 1200), (1, ?, 'tiktok', 5400)`, posted, posted);
  p = tc.precedents();
  assert.deepEqual([p.basis, p.pieces.length, p.pieces[0].views], ['posted', 1, 5400]);
  assert.deepEqual(check([{ text: 'dinner, decided', role: 'hook' }], { branding: 'branded' }).hints.map(h => h.issues[0]),
    ['This piece starts its lines with lowercase. So far: 1 of 1 posted pieces started with a capital (a capital: best 5,400 views). Following it or trying this is the team\'s call']);
  const long = check([{ text: 'one two three four five six seven eight nine', role: 'hook' }]).hints[0].issues[0];
  assert.equal(long, 'The hook has 9 words on its first line. Starting point: 3 to 8 (the creative notes); posted hooks so far: 2 words in the middle, the best-viewed had 2');
});

test('a hint is information: no rule words, no fix pushed', () => {
  assert.ok(seen.length >= 10);
  for (const h of seen) {
    assert.equal(h.source, 'precedent');
    assert.equal(h.fix, null);
    assert.doesNotMatch(h.issues[0], RULE_WORDS, h.issues[0]);
  }
});

test('demo mode: the check runs locally and says the proofread is off; nothing is paid', async () => {
  const r = await tc.checkScreenText(tc.itemsOfLayers([LAYER]), { ref: 21 });
  assert.equal(r.proofread, 'off');
  assert.equal(r.warnings[0].fix, 'you finding out about the FeedMe app');
  assert.ok(Array.isArray(r.hints));
  assert.equal(db.one(`SELECT COUNT(*) n FROM generations WHERE task = 'proofread'`).n, 0);
  assert.deepEqual(await tc.checkScreenText([], {}), { warnings: [], hints: [], proofread: 'off' });
});

test('the item builders read every surface: a video\'s words, its layers, a carousel, a static\'s drawn words', () => {
  assert.deepEqual(tc.itemsOfProduction({ kind: 'upload', overlay: JSON.stringify({ beats: [{ text: 'a' }, { text: 'b' }], cta: 'c' }), layers: JSON.stringify([LAYER]) })
    .map(x => [x.role, x.where, x.text]), [['hook', 'First words', 'a'], ['beat', 'Beat 2', 'b'], ['end_card', 'End card', 'c'], ['layer', 'Words over the picture', LAYER.text]]);
  assert.deepEqual(tc.itemsOfProduction({ kind: 'generate', script: JSON.stringify({ beats: [{ text: 'x' }] }) }).map(x => x.text), ['x']);
  assert.deepEqual(tc.itemsOfProduction({ kind: 'carousel', slides: JSON.stringify([{ text: 'one' }, { text: '' }, { text: 'three' }]) }).map(x => x.where), ['Slide 1', 'Slide 3']);
  assert.deepEqual(tc.itemsOfStatic({ ...STATIC_14, layouts: ['minimal'] }).map(x => x.where), ['Headline', 'Line under it', 'Button'], 'only what the layouts draw');
  assert.deepEqual(tc.itemsOfStatic({ words: { headline: 'h' }, layouts: ['comment'], comment: { text: 'a real comment' } }).map(x => x.text), ['h'], 'a real comment is not proofread');
});

test('COMMON_CAPS split: generic set + brand 1 kit words equal the old set exactly; Test Brand gets its own', async () => {
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const { brandCtx } = await import('../lib/brand-kit-store.js');
  const before = JSON.parse(fs.readFileSync(new URL('./fixtures/brand1-words-before-t8.json', import.meta.url), 'utf8')).common_caps;
  assert.deepEqual([...tc.commonCaps(brandCtx())].sort(), [...before].sort());
  assert.equal(new Set(before).size, before.length);
  await withTestBrand(() => {
    const caps = tc.commonCaps(brandCtx());
    assert.ok(caps.has('rake') && caps.has('deal') && !caps.has('food') && !caps.has('student'));
    assert.deepEqual(tc.localCheck([{ text: 'we love the Rake and the Spade', role: 'line' }], { hints: false }).warnings.flatMap(w => w.issues),
      ['"Rake" has a capital in the middle of a sentence', '"Spade" has a capital in the middle of a sentence']);
  });
});

test('Test Brand name forms: its own spelling is checked, FeedMe spellings are not; brand 1 is unchanged', async () => {
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  const { findForbidden } = await import('./brand1-words.js');
  const hint = (text, prec = { basis: 'posted', pieces: [], voice: { lean: null, strength: 'open' } }) =>
    tc.localCheck([{ text, role: 'line' }], { precedents: prec }).hints.map(h => h.issues[0]);
  await withTestBrand(() => {
    assert.deepEqual(hint('buy at Testbrand today'), ['The name is written "Testbrand" here. Nothing to compare yet: the brand book writes "Test Brand", the brand brain "Test Brand"']);
    assert.deepEqual(hint('buy at Test Brand and testbrand'), ['The name is written 2 ways in this piece ("Test Brand", "testbrand"). Nothing to compare yet: the brand book writes "Test Brand", the brand brain "Test Brand"']);
    assert.deepEqual(hint('buy at testbrand'), [], 'a kit spelling is quiet');
    assert.deepEqual(hint('so FeedMe and Feed Me'), [], 'the FeedMe spellings are not names of this brand');
    assert.equal(findForbidden(hint('buy at Testbrand today').join('\n')).length, 0);
    assert.match(tc.proofreadPrompt([{ where: 'Hook', text: 'hi' }]), /in one Test Brand post\./);
    assert.deepEqual(findForbidden(tc.proofreadPrompt([{ where: 'Hook', text: 'hi' }])), []);
  });
  assert.equal(tc.proofreadPrompt([{ where: 'Hook', text: 'hello there' }, { where: 'Beat 1', text: 'two\nlines' }]),
    fs.readFileSync(new URL('./fixtures/brand1-proofread-prompt.txt', import.meta.url), 'utf8'), 'brand 1 proofread prompt unchanged');
  assert.deepEqual(hint('buy at FeedMe and feedmeplzthanks and feedmeplsthanks'),
    ['The full name is written "feedmeplsthanks"; the brand book writes "feedmeplzthanks"']);
  assert.deepEqual(hint('buy at FeedMe and Feed Me'), ['The name is written 2 ways in this piece ("FeedMe", "Feed Me"). Nothing to compare yet: the brand book writes "Feed Me", the brand brain "FeedMe"']);
  assert.deepEqual(hint('buy at Feedme'), ['The name is written "Feedme" here. Nothing to compare yet: the brand book writes "Feed Me", the brand brain "FeedMe"']);
});

test('brand 1 kit pins the old name forms and tails; the tail comes from the kit only', async () => {
  const { brandCtx } = await import('../lib/brand-kit-store.js');
  const before = JSON.parse(fs.readFileSync(new URL('./fixtures/brand1-words-before-t8.json', import.meta.url), 'utf8'));
  const id = brandCtx().identity;
  assert.deepEqual(id.name_forms, before.name_forms);
  assert.deepEqual([...id.name_tails].sort(), [...before.name_tail_words].sort());
  const mentions = (text, identity) => tc.nameMentions(text, { core: { name: 'Acme' }, identity, words: {} }).map(n => [n.s, n.full]);
  // Its own full name "acmeplzbuy" with no tails is a full name; the old brand 1 sign-offs are not.
  const own = { everyday_name: 'Acme', full_name: 'acmeplzbuy', name_forms: ['Acme'], name_tails: [] };
  assert.deepEqual(mentions('see acmeplzbuy and Acme', own), [['acmeplzbuy', true], ['Acme', false]]);
  assert.deepEqual(mentions('Acmeplease and acmeplzthanks and acmeplz', own), [], 'no word boundary after the name: not mentions');
  // A different tail from the kit; plz is not one unless the kit says so.
  const daily = { ...own, full_name: 'acme', name_tails: ['daily'] };
  assert.deepEqual(mentions('acmedaily and Acme', daily), [['acmedaily', true], ['Acme', false]]);
  assert.deepEqual(mentions('acmeplz', daily), []);
  // Brand 1's own tails, as the old regex took them.
  const b1 = id;
  assert.deepEqual(mentions('feedmeplz feedmepls feedmeplzthanks feedmeplsthanks feedmeplease', { ...b1 }).map(m => m[1]), [true, true, true, true, true]);
});
