// The FeedMe brand book (lib/brandbook.js): its rules reach the rulebook once, in the right places, and every prompt
// that takes the rulebook; the codes guessed from the site are rewritten unless a person rewrote them first; the statics
// and the video captions take the book's colours, and the statics sign with the original face.
// Claude runs in demo mode; nothing is paid.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-book-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const db = await import('../lib/db.js');
const book = await import('../lib/brandbook.js');
const statics = await import('../lib/statics.js');
const src = await import('../lib/hypit-source.js');
const claude = await import('../lib/claude.js');
const { UPLOAD_DIR } = await import('../lib/config.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const order = () => db.all('SELECT section FROM brand_rules ORDER BY position').map(r => r.section);
const after1 = (list, a) => list[list.indexOf(a) + 1];

test('the brand book reaches the rulebook once: the guessed codes rewritten, its sections next to the ones they belong with', () => {
  const rows = new Map(db.all('SELECT * FROM brand_rules').map(r => [r.section, r]));
  for (const c of book.CODES) {
    assert.equal(rows.get(c.section).rule, c.rule, `${c.section} comes from the book`);
    assert.equal(rows.get(c.section).status, 'ok');
  }
  for (const s of book.SECTIONS) assert.equal(rows.get(s.section)?.status, s.status, `${s.section} is added`);
  assert.equal(rows.get('Product: the app in the brand book').status, 'to confirm', 'product claims wait for a check in the app');

  const list = order();
  assert.equal(list[0], 'Brand book: the promise', 'without a Positioning section, the promise opens the rulebook');
  assert.equal(after1(list, 'Voice'), 'Voice: the brand book');
  assert.equal(after1(list, 'Code: mascot'), 'Code: the face');
  assert.equal(after1(list, 'Code: slogan'), 'Code: name');
  assert.deepEqual(list.slice(list.indexOf('Code: name') + 1, list.indexOf('Code: name') + 6),
    ['Code: layout', 'Code: capsules and illustration', 'Code: imagery', 'Code: merch', 'Code: recurring format']);
  assert.equal(after1(list, 'Offer: what only FeedMe does'), 'Product: the app in the brand book');
  assert.equal(new Set(db.all('SELECT position FROM brand_rules').map(r => r.position)).size, list.length, 'no two sections share a place');

  // The Brand brain's form keeps 2000 characters of a rule and of each example.
  for (const r of [...book.CODES, ...book.SECTIONS]) for (const v of [r.rule, r.yes, r.no]) assert.ok(v.length <= 2000, r.section);

  const text = db.brandText();
  assert.match(text, /- Code: colours: Paper\. Ink\. A little impulse\.[^\n]*pink #FF2F89/);
  assert.match(text, /- Code: typeface: Two typefaces[^\n]*Lilita One[^\n]*Onest/);
  assert.match(text, /- Code: the face: A wink says plenty\./);
  assert.doesNotMatch(text.replace(/NO: Coral #FF5C5C/, ''), /FF5C5C|- Code: typeface: Barlow/);
  assert.ok(db.brandSections().includes('Code: imagery'), 'a concept can name the book\'s sections as rules used');
  assert.equal(db.one(`SELECT value FROM settings WHERE key = 'brandbook'`).value, book.SOURCE);
  assert.deepEqual(db.applyBrandBook(), { rewritten: 0, added: 0 }, 'applied once');
});

test('a person\'s own words win: a renamed section is not added again, a rewritten code is not replaced', () => {
  db.run(`UPDATE brand_rules SET section = 'Code: our name' WHERE section = 'Code: name'`);
  assert.deepEqual(db.applyBrandBook(), { rewritten: 0, added: 0 });
  assert.ok(!order().includes('Code: name'));

  // A new edition of the book adds what is missing and rewrites only the codes still holding their first text.
  db.run(`DELETE FROM settings WHERE key = 'brandbook'`);
  db.run(`UPDATE brand_rules SET rule = 'Our own colours.' WHERE section = 'Code: colours'`);
  db.run(`UPDATE brand_rules SET rule = ? WHERE section = 'Code: slogan'`, book.CODES.find(c => c.section === 'Code: slogan').was);
  const before = db.brandVersion();
  assert.deepEqual(db.applyBrandBook(), { rewritten: 1, added: 1 });
  assert.equal(db.one(`SELECT rule FROM brand_rules WHERE section = 'Code: colours'`).rule, 'Our own colours.');
  assert.match(db.one(`SELECT rule FROM brand_rules WHERE section = 'Code: slogan'`).rule, /exactly as written/);
  assert.ok(db.brandVersion() > before, 'a new rulebook version is recorded');
});

test('the statics: the brand book\'s pink, and the original face beside "Feed Me"; an old coral static is drawn on pink', () => {
  assert.deepEqual(statics.BRAND, { ink: '#16100C', cream: '#FCF1D4', pink: '#FF2F89' });
  assert.deepEqual(Object.keys(statics.COLOURS), ['cream', 'pink', 'ink']);
  assert.ok(fs.readFileSync(book.FACE.file, 'utf8').includes('fill="#FF5087"'), 'the face, with its tongue pink');

  fs.writeFileSync(path.join(UPLOAD_DIR, 'x.jpg'), 'x');
  const d = statics.designOf({ design: JSON.stringify({ words: { headline: 'dinner, decided', cta: 'Sign up', points: ['a', 'b', 'c'] },
    pictures: { main: { file: 'x.jpg', w: 10, h: 10 } }, colour: 'coral' }) });
  assert.equal(d.colour, 'pink');
  const face = /<span class="face( tile)?"><img src="file:[^"]+\/public\/feedme\/face\.svg" alt=""><\/span>Feed Me<\/span>/;
  const photo = statics.pageHtml(d, 'headline', '9:16');
  assert.match(photo, /--pink:#FF2F89/);
  assert.doesNotMatch(photo, /coral|FF5C5C/i);
  assert.doesNotMatch(photo, />feed me</, 'the everyday name is Feed Me');
  assert.equal(photo.match(face)?.[1], ' tile', 'over a photo, the face sits on its cream tile, as the app icon');
  assert.equal(statics.pageHtml(d, 'reasons', '4:5').match(face)?.[1], undefined, 'on cream, the face as it is');
  const minimal = statics.pageHtml(d, 'minimal', '1:1');
  assert.match(minimal, /body\{background:var\(--pink\)/);
  assert.match(minimal, /class="cta on-pink"/);
});

test('the video words: the pink accent, with "coral" from older scripts still drawn in pink', () => {
  const t = src.textLayers([{ start: 0.2, end: 2, text: 'a', style: 'coral' }, { start: 2.2, end: 4, text: 'b', style: 'pink' }, { start: 4.2, end: 5, text: 'c' }], '', 5);
  assert.deepEqual(t.beats.map(b => b.style), ['pink', 'pink', 'white']);
  const { svml, recipes } = src.suppliedSource({ kind: 'photo', src: 'u.jpg', width: 600, height: 800 },
    { duration: 7, beats: [{ start: 0.5, end: 3, text: 'just swipe.', style: 'coral' }], cta: 'Stop scrolling. Just eat.' }, { assets: '../a' });
  assert.match(svml, /<typo:Style id="beat-pink" recipe=\{look\.text\.beat\} font=\{display\}>[\s\S]*?<typo:Fill color="#FF2F89"\/>/);
  assert.match(svml, /style=\{beat-pink\}/);
  assert.match(svml, /<typo:Box target="line" continuity="isolated" color="#FCF1D4"/);
  assert.doesNotMatch(svml + recipes, /coral|FF5C5C/i);
  assert.match(recipes, /film\.vertical \{ background: #16100C; \}/);

  const overlay = claude.cleanOverlay({ beats: [{ start: 0.2, end: 2, text: 'old', style: 'coral' }, { start: 2.2, end: 4, text: 'new', style: 'pink' }, { start: 4.2, end: 5, text: 'x', style: 'red' }] }, 8);
  assert.deepEqual(overlay.beats.map(b => b.style), ['pink', 'pink', 'white']);
});

test('the typefaces: Lilita One and Onest in the statics and the videos, copied to where Hypit looks for them', async () => {
  for (const f of Object.values(book.FONTS)) assert.ok(fs.statSync(f.file).size > 20000, `${f.name} is in public/fonts`);
  assert.ok(book.emWidth('the group chat', 'reading') > book.emWidth('the group chat'), 'Onest runs wider than Lilita One');
  assert.ok(statics.fit('the group chat cannot pick dinner', 800, 400, { font: 'reading' }).size <= statics.fit('the group chat cannot pick dinner', 800, 400).size);

  const page = statics.pageHtml(statics.designOf({ design: JSON.stringify({ words: { headline: 'dinner, decided', points: ['a', 'b', 'c'] } }) }), 'reasons', '4:5');
  assert.match(page, /body\{[^}]*font-family:'Onest',sans-serif;font-weight:600;font-synthesis:none/);
  assert.match(page, /h1,\.mark,\.cta,\.big,\.badge b,\.tag,li b\{font-family:'Lilita One',sans-serif;font-weight:400\}/);
  assert.doesNotMatch(page, /Barlow|font-weight:700;line-height:\d/);

  const { svml } = src.suppliedSource({ kind: 'photo', src: 'u.jpg', width: 600, height: 800 },
    { duration: 7, beats: [{ start: 0.5, end: 3, text: 'just swipe.' }, { start: 3.2, end: 5, text: 'a long line in the classic style', style: 'caption' }], cta: 'Stop scrolling. Just eat.' }, { assets: '../a' });
  assert.match(svml, /<asset:Font id="display" src="\.\.\/a\/fonts\/LilitaOne-Regular\.ttf" weight="400" style="normal"\/>/);
  assert.match(svml, /<asset:Font id="reading" src="\.\.\/a\/fonts\/Onest-Bold\.ttf" weight="700" style="normal"\/>/);
  assert.match(svml, /<typo:Style id="beat-caption" recipe=\{look\.text\.caption\} font=\{reading\}>/);
  assert.match(svml, /<typo:Style id="end-card" recipe=\{look\.text\.end\} font=\{display\}>/);
  assert.match(svml, /<typo:P>Stop scrolling\.<typo:Break\/>Just eat\.<\/typo:P>/, 'the tagline breaks after its first sentence');
  assert.doesNotMatch(svml, /barlow|Barlow/);

  const production = await import('../lib/production.js');
  production.ensureFonts();
  for (const f of Object.values(book.FONTS)) {
    assert.equal(fs.statSync(path.join(production.HYPIT_DIR, 'assets', 'fonts', f.name)).size, fs.statSync(f.file).size, `${f.name} copied for Hypit`);
  }
  assert.equal(production.readiness().font, true);
});
