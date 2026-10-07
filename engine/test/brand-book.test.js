// The FeedMe brand book (lib/brandbook.js) is a knowledge base, never a rule: it does not enter the rulebook or any
// prompt by default, so it never steers how a save is adapted or produced. The drawings take its colours, typefaces and
// the face; people read it on /brand/book; other tools fetch /brand/book.json. (The chat looks it up only when the team
// asks: test/unit-adapt.test.js.) Claude runs in demo mode; nothing is paid.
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
const { createApp } = await import('../server.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('the brand book is knowledge, not a rule: the rulebook and its prompts stay as the team wrote them', () => {
  assert.equal(db.applyBrandBook, undefined, 'nothing writes the book into the rulebook');
  const sections = db.all('SELECT section FROM brand_rules').map(r => r.section);
  assert.ok(!sections.some(s => /brand book|Code: the face|Code: imagery|Code: layout|Code: merch|Code: name$|Product:/i.test(s)), 'no brand book section in the rulebook');
  // Two facts the team corrected from the book (Dumitru, 5 Oct 2026): short rows, the rest stays on the Brand book tab.
  assert.match(db.one(`SELECT rule FROM brand_rules WHERE section = 'Code: colours'`).rule, /^Cream #FCF1D4, ink #16100C, pink #FF2F89 \(from the FeedMe brand book; the whole palette is on the Brand book tab\)\.$/);
  assert.match(db.one(`SELECT rule FROM brand_rules WHERE section = 'Code: typeface'`).rule, /^Lilita One for headlines, Onest for text \(from the FeedMe brand book; see the Brand book tab\)\.$/);
  assert.doesNotMatch(db.brandText(), /A wink says plenty|Say less\. Mean it|Phone down, dinner on|Big appetite|the brand's mark and monogram|FEEDME BRAND KIT/, 'no prompt gets the book through the rulebook');
});

test('the kit: colours, typefaces, the face as the monogram, the name and where the mascot lives; asked for in words', () => {
  const kit = book.kitText();
  assert.match(kit, /cream #FCF1D4 \(the ground\), ink #16100C \(the structure\), pink #FF2F89/);
  assert.match(kit, /Lilita One for display[\s\S]*Onest for reading/);
  assert.match(kit, /The face, the brand's mark and monogram[\s\S]*engine\/public\/feedme\/face\.svg/);
  assert.match(kit, /The mascot: the brand book has none\. BLOB is the team's mascot, separate from the face/);
  assert.match(kit, /Always optional, never required: the face \(the logo\) and BLOB go into a piece only when a person asks for them or ticks them\./);
  assert.equal(book.MASCOT.picture, undefined, 'no picture of BLOB is the face (production/brand/mascot.png is the app icon)');
  // Prompts never offer BLOB or the logo by default (Dumitru, 5 Oct 2026).
  assert.doesNotMatch(claude.ANCHOR_SPEC, /such as the name play or the mascot/);
  assert.match(claude.ANCHOR_SPEC, /BLOB, the mascot, and the logo only when the team asked for them/);
  assert.match(claude.VARIANT_AXES.style.brief, /BLOB, the mascot, only when the team's note asks for it/);
  assert.doesNotMatch(claude.VARIANT_AXES.style.brief, /BLOB as a doodle/);
  assert.match(claude.BRAND_CODES[0], /feed me plz, thanks/);
  assert.equal(book.CHAPTERS.length, 12);
  assert.ok(book.CHAPTERS.every(c => c.title && /^\d/.test(c.pages) && c.text.length > 100));
  const asks = ['fa end card-ul in culorile brandului', 'use the brand colours', 'ce font folosim?', 'pune logoul la final', 'with BLOB', 'the monogram on a tee', 'what does the brandbook say'];
  const not = ['make it funnier, like the original', 'schimbă hook-ul', 'fa un video amuzant cu un student', 'shorter, and no voice'];
  for (const t of asks) assert.ok(book.asksForKit(t), t);
  for (const t of not) assert.ok(!book.asksForKit(t), t);
});

test('the Brand book tab shows the kit and the chapters; the rulebook tab says it steers the work', async () => {
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const get = u => fetch(`${base}${u}`, { redirect: 'manual', headers: { cookie } });
    const pageText = await (await get('/brand/book')).text();
    assert.match(pageText, /<nav class="tabs" aria-label="Section"><a href="\/brand" ?>Rulebook<\/a><a href="\/brand\/book" aria-current="page">Brand book<\/a><\/nav>/);
    assert.match(pageText, /It is not in the rulebook, so it never decides how a save is adapted or produced\./);
    assert.match(pageText, /<b>Pink<\/b> #FF2F89/);
    assert.match(pageText, /src="\/static\/feedme\/face\.svg"/);
    assert.match(pageText, /src:url\('\/static\/fonts\/LilitaOne-Regular\.ttf'\)/);
    assert.match(pageText, /<summary><b>Imagery<\/b> <span class="muted small">p\. 21-24, 36-37<\/span><\/summary>/);
    assert.match(await (await get('/brand')).text(), /<a href="\/brand" aria-current="page">Rulebook<\/a><a href="\/brand\/book" ?>Brand book<\/a>/);
    const j = await (await get('/brand/book.json')).json();
    assert.equal(j.colours.pink, '#FF2F89');
    assert.equal(j.fonts.display.url, '/static/fonts/LilitaOne-Regular.ttf');
    assert.deepEqual([j.mascot.name, j.mascot.in_brand_book, j.mascot.separate_from_face], ['BLOB', false, true]);
    assert.match(j.face.rule, /^optional/);
    assert.match(pageText, /BLOB is the team's own, separate from the face\. The face and BLOB are always optional/);
    assert.match(j.use, /Knowledge, not rules/);
    assert.equal((await fetch(`${base}/brand/book.json`, { redirect: 'manual' })).status, 302, 'a login is needed');
    for (const f of ['/static/feedme/face.svg', '/static/feedme/app-icon.png', '/static/fonts/LilitaOne-Regular.ttf', '/static/fonts/Onest-Variable.ttf']) assert.equal((await get(f)).status, 200, f);
  } finally { server.close(); }
});

test('the statics: the brand book\'s pink; "Feed Me", with the original face only when ticked; an old coral static is drawn on pink', async () => {
  assert.deepEqual(statics.BRAND, { ink: '#16100C', cream: '#FCF1D4', pink: '#FF2F89' });
  assert.deepEqual(Object.keys(statics.COLOURS), ['cream', 'pink', 'ink']);
  assert.ok(fs.readFileSync(book.FACE.file, 'utf8').includes('fill="#FF5087"'), 'the face, with its tongue pink');

  fs.writeFileSync(path.join(UPLOAD_DIR, 'x.jpg'), 'x');
  const plain = statics.designOf({ design: JSON.stringify({ words: { headline: 'dinner, decided', cta: 'Sign up' }, pictures: { main: { file: 'x.jpg', w: 10, h: 10 } } }) });
  assert.deepEqual([plain.face, plain.mascot, plain.wordmark], [false, false, true], 'the face and BLOB are off until ticked; the name is ticked, as before');
  const unsigned = statics.pageHtml(plain, 'headline', '9:16');
  assert.match(unsigned, /<span class="mark ">Feed Me<\/span>/);
  assert.doesNotMatch(unsigned, /face\.svg/);
  const bare = statics.pageHtml({ ...plain, wordmark: false }, 'headline', '9:16');
  assert.doesNotMatch(bare, /class="mark|Feed Me|face\.svg/, 'with the name unticked, no brand mark at all');
  assert.match(bare, /<span class="cta ">Sign up<\/span>/);
  const d = statics.designOf({ design: JSON.stringify({ words: { headline: 'dinner, decided', cta: 'Sign up', points: ['a', 'b', 'c'] },
    pictures: { main: { file: 'x.jpg', w: 10, h: 10 } }, colour: 'coral', face: true }) });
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

  // The tick on the static's page: saved with the layouts, off when unticked.
  const production = await import('../lib/production.js');
  const id = await statics.create({ headline: 'dinner, decided' });
  assert.equal(statics.designOf(production.get(id)).wordmark, true);
  statics.save(id, { layouts_sent: '1', layout: ['minimal'], size: ['1:1'], wordmark: '1', face: '1' });
  assert.deepEqual([statics.designOf(production.get(id)).wordmark, statics.designOf(production.get(id)).face], [true, true]);
  statics.save(id, { layouts_sent: '1', layout: ['minimal'], size: ['1:1'] });
  assert.deepEqual([statics.designOf(production.get(id)).wordmark, statics.designOf(production.get(id)).face], [false, false]);
});

test('the video words: the pink accent in the brand look, with "coral" from older scripts still drawn in pink', () => {
  const t = src.textLayers([{ start: 0.2, end: 2, text: 'a', style: 'coral' }, { start: 2.2, end: 4, text: 'b', style: 'pink' }, { start: 4.2, end: 5, text: 'c' }], '', 5);
  assert.deepEqual(t.beats.map(b => b.style), ['pink', 'pink', 'white']);
  const { svml, recipes } = src.suppliedSource({ kind: 'photo', src: 'u.jpg', width: 600, height: 800 },
    { duration: 7, beats: [{ start: 0.5, end: 3, text: 'just swipe.', style: 'coral' }], cta: 'Stop scrolling. Just eat.' }, { assets: '../a', branding: 'branded' });
  assert.match(svml, /<typo:Style id="beat-pink" recipe=\{look\.text\.beat\} font=\{display\}>[\s\S]*?<typo:Fill color="#FF2F89"\/>/);
  assert.match(svml, /style=\{beat-pink\}/);
  assert.match(svml, /<typo:Box target="line" continuity="isolated" color="#FCF1D4"/);
  assert.doesNotMatch(svml + recipes, /coral|FF5C5C/i);
  assert.match(recipes, /film\.vertical \{ background: #16100C; \}/);

  const overlay = claude.cleanOverlay({ beats: [{ start: 0.2, end: 2, text: 'old', style: 'coral' }, { start: 2.2, end: 4, text: 'new', style: 'pink' }, { start: 4.2, end: 5, text: 'x', style: 'red' }] }, 8);
  assert.deepEqual(overlay.beats.map(b => b.style), ['pink', 'pink', 'white']);
});

test('the typefaces: Lilita One and Onest in the statics and the Branded videos, copied to where Hypit looks for them', async () => {
  for (const f of Object.values(book.FONTS)) assert.ok(fs.statSync(f.file).size > 20000, `${f.name} is in public/fonts`);
  assert.ok(book.emWidth('the group chat', 'reading') > book.emWidth('the group chat'), 'Onest runs wider than Lilita One');
  assert.ok(statics.fit('the group chat cannot pick dinner', 800, 400, { font: 'reading' }).size <= statics.fit('the group chat cannot pick dinner', 800, 400).size);

  const page = statics.pageHtml(statics.designOf({ design: JSON.stringify({ words: { headline: 'dinner, decided', points: ['a', 'b', 'c'] } }) }), 'reasons', '4:5');
  assert.match(page, /body\{[^}]*font-family:'Onest',sans-serif;font-weight:600;font-synthesis:none/);
  assert.match(page, /h1,\.mark,\.cta,\.big,\.badge b,\.tag,li b\{font-family:'Lilita One',sans-serif;font-weight:400\}/);
  assert.doesNotMatch(page, /Barlow|font-weight:700;line-height:\d/);

  const { svml } = src.suppliedSource({ kind: 'photo', src: 'u.jpg', width: 600, height: 800 },
    { duration: 7, beats: [{ start: 0.5, end: 3, text: 'just swipe.' }, { start: 3.2, end: 5, text: 'a long line in the classic style', style: 'caption' }], cta: 'Stop scrolling. Just eat.' }, { assets: '../a', branding: 'branded' });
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
