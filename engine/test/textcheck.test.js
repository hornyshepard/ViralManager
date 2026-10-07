// The on-screen text check (lib/textcheck.js, Phase 0 step 0.1): the local checks catch the real misses of 6-7 Oct 2026,
// stay quiet on native meme writing, check the brand voice only on branded pieces and campaign ads (the 90/10 rule),
// read one voice setting, and show in the static's checks and an adaptation's copy checks. They only warn.
// Claude runs in demo mode (blank key): only the local checks run and nothing is paid.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-textcheck-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const tc = await import('../lib/textcheck.js');
const statics = await import('../lib/statics.js');
const adapt = await import('../lib/adapt.js');
const db = await import('../lib/db.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// The live rulebook's Voice row, as it stood on 7 Oct 2026 (shortened).
db.run(`UPDATE brand_rules SET rule = ? WHERE section = 'Voice'`,
  'User-native: it should feel like a Gen-Z intern made it, not like marketing. Short, lowercase, in the language of memes and comments.');

// Static #14 (ad set 1, ad 4), as it was saved.
const STATIC_14 = { words: { headline: "can't decide? let surprise me choose", sub: 'surprise me, get €10', cta: 'Sign up', voucher: 10, big: '€10',
  points: ['Swipe real dishes near you', 'Surprise me picks for you', 'Order together in one go'], before: 'Before', after: 'After' },
comment: { handle: '', text: '', real: false }, pictures: { main: null, second: null, screen: null }, layouts: ['number', 'minimal', 'reasons'],
sizes: ['9:16', '4:5', '1:1'], colour: 'cream', mascot: false, no_ai_customer: false, ad: { set: 1, n: 4, funnel: 'BOFU' } };
// #21 and #23: the words the plan placed over the original (radar save 72, adaptation 4), and the production's layer.
const LAYER = { kind: 'text', text: 'you finding about the FeedMe App', start: 0, end: 9.1, box: { x: 46.2, y: 18.4, w: 48.9, h: 6.7 }, over: ['R2'] };

test('it catches the real misses: "let surprise me choose" (#14) and "you finding about the FeedMe App" (#21, #23)', () => {
  const [head] = tc.localCheck(tc.itemsOfStatic(STATIC_14), {});
  assert.equal(head.where, 'Headline');
  assert.match(head.issues[0], /"surprise me" is the app's feature: in the middle of a sentence it needs quotes/);
  assert.equal(head.fix, 'can\'t decide? let "surprise me" choose');

  for (const items of [tc.itemsOfLayers([LAYER, { kind: 'photo', ref: 'M2' }]), tc.itemsOfAdaptation({ hook: '', cta: '', media: [LAYER] })]) {
    const [w] = tc.localCheck(items, {});
    assert.equal(w.where, 'Words over the picture');
    assert.deepEqual(w.issues, ['"finding about" is missing "out"', '"App" has a capital in the middle of a sentence']);
    assert.equal(w.fix, 'you finding out about the FeedMe app', 'every fix adds up to one suggested text');
    assert.equal(w.source, 'local');
  }
  assert.equal(tc.line(tc.localCheck(tc.itemsOfLayers([LAYER]), {})[0]),
    'Words over the picture: "finding about" is missing "out"; "App" has a capital in the middle of a sentence. Suggested: “you finding out about the FeedMe app”');
});

test('native writing passes: lowercase, slang, fragments, meme grammar, the name play and "surprise me" as a request', () => {
  const clean = ['pov: you said you weren\'t hungry', 'me when the group chat says "anything is fine"', 'no no no not the same 3 orders',
    'feed me plz, thanks', 'babe wth is michelin / just feed me plz, thanks', 'go on, surprise me', 'surprise me, get €10', 'let "surprise me" choose',
    'Surprise me picks for you', "we're at Mila's in Amsterdam", 'ok but who is ordering', 'nobody:\nme at 3am:', 'FeedMe picks. You eat.',
    'stop scrolling. just eat.', 'the fridge won\'t decide either'];
  for (const text of clean) assert.deepEqual(tc.localCheck([{ text, role: 'beat', where: 'Beat 1' }], {}), [], text);
});

test('broken patterns, doubled words, Title Case and the name, each with a fix', () => {
  const one = (text, role = 'beat') => tc.localCheck([{ text, role, where: 'Beat 1' }], {})[0];
  assert.equal(one('this is more better then cooking').fix, 'this is better than cooking');
  assert.equal(one('the the fridge is empty again').fix, 'the fridge is empty again');
  assert.equal(one('order a app , then wait').fix, 'order an app, then wait');
  assert.equal(one('it let me to choose in one swipe').fix, 'it let me choose in one swipe');
  assert.equal(one('could of ordered sooner').fix, 'could have ordered sooner');
  assert.equal(one('Find Out About The App Today').fix, 'Find out about the app today');
  assert.equal(one('Get Feed Me On Your Phone').fix, 'Get Feed Me on your phone', 'the name keeps its capitals');
  assert.equal(one('Feedme does it for you').fix, 'FeedMe does it for you');
  assert.equal(one('download feedmeplsthanks').fix, 'download feedmeplzthanks');
  const long = one('one two three four five six seven eight nine', 'hook');
  assert.match(long.issues[0], /^9 words on the first line; the guideline is at most 8/);
  assert.equal(long.fix, null, 'a length has no automatic fix');
  assert.deepEqual(tc.localCheck([{ text: 'one two three four five six seven eight nine', role: 'hook' }], { skip: ['length'] }), []);
  assert.deepEqual(tc.localCheck([{ text: 'one two three four five six seven eight nine', role: 'beat' }], {}), [], 'only a hook or headline');
});

test('the name is checked only where it is named, and one spelling per piece is asked for', () => {
  assert.deepEqual(tc.localCheck([{ text: 'dinner, decided', role: 'hook', where: 'Hook' }], {}), [], 'no name, nothing to check');
  const two = tc.localCheck([{ text: 'FeedMe picks dinner', role: 'hook', where: 'Hook' }, { text: 'Feed Me. Just eat.', role: 'end_card', where: 'End card' }], {});
  assert.deepEqual(two.map(w => [w.where, w.issues[0]]), [['The piece', 'the name is written 2 ways in this piece ("FeedMe", "Feed Me"): pick one']]);
  assert.deepEqual(tc.localCheck([{ text: 'FEEDME', role: 'big' }, { text: 'feedme picks dinner', role: 'hook' }], {}), [], 'capitals as a style are not a second spelling');
});

test('the brand voice only on a branded piece or a campaign ad; an organic piece keeps its own voice', () => {
  const organic = tc.localCheck(tc.itemsOfStatic({ ...STATIC_14, ad: null }), {});
  assert.deepEqual(organic.map(w => w.where), ['Headline'], 'organic: grammar only');
  const ad = tc.localCheck(tc.itemsOfStatic(STATIC_14), { campaign: true });
  assert.deepEqual(ad.map(w => w.where), ['Headline', 'The piece']);
  assert.equal(ad[1].issues[0], 'Reason 1, Reason 2, Reason 3 start with a capital, and the voice says lowercase (a working hypothesis: keep them if they read better)');
  assert.ok(!ad[1].issues[0].includes('Button'), 'a button keeps its capital');
  assert.deepEqual(tc.localCheck(tc.itemsOfStatic(STATIC_14), { campaign: true, branding: 'human' }).map(w => w.where), ['Headline'], 'a campaign ad the team made human');
  assert.deepEqual(tc.localCheck([{ text: 'Dinner, decided.', role: 'hook' }], { branding: 'branded' }).map(w => w.where), ['The piece']);
  assert.deepEqual(tc.localCheck([{ text: 'Dinner, decided.', role: 'hook' }], { branding: 'light' }), []);
  assert.deepEqual(tc.localCheck([{ text: 'Stop scrolling. Just eat.', role: 'end_card' }], { branding: 'branded' }), [], 'the tagline stays as the brand book writes it');
});

test('one voice setting: the rulebook\'s Voice row by default, the team\'s decision when it is saved', () => {
  assert.deepEqual(tc.voiceSetting(), { casing: 'lowercase', hookMaxWords: 8, name: null, source: 'rulebook',
    text: 'User-native: it should feel like a Gen-Z intern made it, not like marketing. Short, lowercase, in the language of memes and comments.' });
  db.run(`INSERT INTO settings (key, value) VALUES ('voice', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    JSON.stringify({ casing: 'sentence', hookMaxWords: 7, name: 'Feed Me' }));
  const v = tc.voiceSetting();
  assert.deepEqual([v.casing, v.hookMaxWords, v.name, v.source], ['sentence', 7, 'Feed Me', 'setting']);
  assert.equal(tc.localCheck([{ text: 'FeedMe picks dinner', role: 'beat', where: 'Beat 1' }], {})[0].fix, 'Feed Me picks dinner', 'the decided spelling');
  assert.match(tc.localCheck([{ text: 'dinner, decided', role: 'hook' }], { branding: 'branded' })[0].issues[0], /in lowercase, and the voice says sentence case/);
  assert.match(tc.localCheck([{ text: 'one two three four five six seven eight', role: 'hook' }], {})[0].issues[0], /at most 7/);
  db.run(`DELETE FROM settings WHERE key = 'voice'`);
});

test('demo mode: the check runs locally and says the proofread is off; nothing is paid', async () => {
  const r = await tc.checkScreenText(tc.itemsOfLayers([LAYER]), { ref: 21 });
  assert.equal(r.proofread, 'off');
  assert.equal(r.warnings[0].fix, 'you finding out about the FeedMe app');
  assert.equal(db.one(`SELECT COUNT(*) n FROM generations WHERE task = 'proofread'`).n, 0);
  assert.deepEqual(await tc.checkScreenText([], {}), { warnings: [], proofread: 'off' });
});

test('it shows where text is checked today, as warnings that never block', () => {
  const c = statics.checks(STATIC_14);
  assert.ok(c.warnings.includes('Headline: "surprise me" is the app\'s feature: in the middle of a sentence it needs quotes, or it reads as broken English. Suggested: “can\'t decide? let "surprise me" choose”'));
  assert.ok(c.warnings.some(w => /^The piece: Reason 1, Reason 2, Reason 3 start with a capital/.test(w)), 'a campaign ad: the voice too');
  assert.ok(!c.blocking.some(w => /surprise me/.test(w)) && !c.cautions.some(w => /surprise me/.test(w)), 'a warning only: nothing to draw past');
  const issues = adapt.issues({ hook: 'the graph doesn\'t lie', caption: 'the graph doesn\'t lie', media: [LAYER], timed_beats: [{ on_screen: '' }] });
  assert.deepEqual(issues, ['Words over the picture: "finding about" is missing "out"; "App" has a capital in the middle of a sentence. Suggested: “you finding out about the FeedMe app”']);
});

test('the item builders read every surface: a video\'s words, its layers, a carousel, a static\'s drawn words', () => {
  assert.deepEqual(tc.itemsOfProduction({ kind: 'upload', overlay: JSON.stringify({ beats: [{ text: 'a' }, { text: 'b' }], cta: 'c' }), layers: JSON.stringify([LAYER]) })
    .map(x => [x.role, x.where, x.text]), [['hook', 'First words', 'a'], ['beat', 'Beat 2', 'b'], ['end_card', 'End card', 'c'], ['layer', 'Words over the picture', LAYER.text]]);
  assert.deepEqual(tc.itemsOfProduction({ kind: 'generate', script: JSON.stringify({ beats: [{ text: 'x' }] }) }).map(x => x.text), ['x']);
  assert.deepEqual(tc.itemsOfProduction({ kind: 'carousel', slides: JSON.stringify([{ text: 'one' }, { text: '' }, { text: 'three' }]) }).map(x => x.where), ['Slide 1', 'Slide 3']);
  assert.deepEqual(tc.itemsOfStatic({ ...STATIC_14, layouts: ['minimal'] }).map(x => x.where), ['Headline', 'Line under it', 'Button'], 'only what the layouts draw');
  assert.deepEqual(tc.itemsOfStatic({ words: { headline: 'h' }, layouts: ['comment'], comment: { text: 'a real comment' } }).map(x => x.text), ['h'], 'a real comment is not proofread');
});
