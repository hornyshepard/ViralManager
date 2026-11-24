// The FeedMe brand book (lib/brandbook.js) is a knowledge base, never a rule: it does not enter the rulebook or any
// prompt by default, so it never steers how a save is adapted or produced. The drawings take its colours, typefaces and
// the face; people read it on /brand/book; other tools fetch /brand/book.json. (The chat looks it up only when the team
// asks: test/unit-adapt.test.js.) Claude runs in demo mode; nothing is paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-book-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const db = await import('../lib/db.js');
const book = await import('../lib/brandbook.js');
const statics = await import('../lib/statics.js');
const src = await import('../lib/hypit-source.js');
const claude = await import('../lib/claude.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { createApp } = await import('../server.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');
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
  const ctx = brandCtx();
  const kit = book.kitText(ctx);
  assert.match(kit, /cream #FCF1D4 \(the ground\), ink #16100C \(the structure\), pink #FF2F89/);
  assert.match(kit, /Lilita One for display[\s\S]*Onest for reading/);
  assert.match(kit, /The face, the brand's mark and monogram[\s\S]*engine\/public\/feedme\/face\.svg/);
  assert.match(kit, /The mascot: the brand book has none\. BLOB is the team's mascot, separate from the face/);
  assert.match(kit, /Always optional, never required: the face \(the logo\) and BLOB go into a piece only when a person asks for them or ticks them\./);
  assert.equal(ctx.identity.mascot.picture, undefined, 'no picture of BLOB is the face');
  // Prompts never offer BLOB or the logo by default (Dumitru, 5 Oct 2026).
  assert.doesNotMatch(claude.ANCHOR_SPEC(), /such as the name play or the mascot/);
  assert.match(claude.ANCHOR_SPEC(), /BLOB, the mascot, and the logo only when the team asked for them/);
  assert.match(claude.VARIANT_AXES().style.brief, /BLOB, the mascot, only when the team's note asks for it/);
  assert.doesNotMatch(claude.VARIANT_AXES().style.brief, /BLOB as a doodle/);
  assert.match(claude.BRAND_CODES()[0], /feed me plz, thanks/);
  assert.equal(book.chaptersOf(ctx).length, 12);
  assert.ok(book.chaptersOf(ctx).every(c => c.title && /^\d/.test(c.pages) && c.text.length > 100));
  const asks = ['fa end card-ul in culorile brandului', 'use the brand colours', 'ce font folosim?', 'pune logoul la final', 'with BLOB', 'the monogram on a tee', 'what does the brandbook say'];
  const not = ['make it funnier, like the original', 'schimbă hook-ul', 'fa un video amuzant cu un student', 'shorter, and no voice'];
  for (const t of asks) assert.ok(book.asksForKit(t, ctx), t);
  for (const t of not) assert.ok(!book.asksForKit(t, ctx), t);
});

test('the Brand book shows the kit and the chapters, one link from the Brand brain', async () => {
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const get = u => fetch(`${base}${u}`, { redirect: 'manual', headers: { cookie } });
    const pageText = await (await get('/brand/book')).text();
    assert.match(pageText, /<a class="crumb" href="\/brand">← Brand brain<\/a>/, 'a way back to the Brand brain');
    assert.match(pageText, /Knowledge, not a precedent: a job takes only what it needs\./);
    assert.match(pageText, /<b>Pink<\/b> #FF2F89/);
    assert.match(pageText, /src="\/static\/feedme\/face\.svg"/);
    assert.match(pageText, /src:url\('\/static\/fonts\/LilitaOne-Regular\.ttf'\)/);
    assert.match(pageText, /<summary><b>Imagery<\/b> <span class="muted small">p\. 21-24, 36-37<\/span><\/summary>/);
    assert.match(await (await get('/brand')).text(), /<a class="button" href="\/brand\/book">Brand book<\/a>/, 'one link from the Brand brain');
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
  assert.deepEqual(statics.brandColours(brandCtx()), { ink: '#16100C', cream: '#FCF1D4', pink: '#FF2F89' });
  assert.deepEqual(Object.keys(statics.COLOURS), ['cream', 'pink', 'ink']);
  assert.ok(fs.readFileSync(book.faceOf(brandCtx()).file, 'utf8').includes('fill="#FF5087"'), 'the face, with its tongue pink');

  fs.writeFileSync(path.join(UPLOADS, 'x.jpg'), 'x');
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
  const ctx = brandCtx();
  for (const f of Object.values(book.fontsOf(ctx))) assert.ok(fs.statSync(f.file).size > 20000, `${f.name} is in public/fonts`);
  assert.ok(book.emWidth('the group chat', 'reading', ctx) > book.emWidth('the group chat', 'display', ctx), 'Onest runs wider than Lilita One');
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
  for (const f of Object.values(book.fontsOf(ctx))) {
    assert.equal(fs.statSync(path.join(production.HYPIT_DIR, 'assets', 'fonts', f.name)).size, fs.statSync(f.file).size, `${f.name} copied for Hypit`);
  }
  assert.equal(production.readiness().font, true);
});

// ---------------------------------------------------------------- the book reads the kit (PR2b)
test('kitText for brand 1 is unchanged', () => {
  assert.equal(book.kitText(brandCtx()), fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'brand1-kittext.txt'), 'utf8'));
});

test('kitText for Test Brand has no FeedMe word', () => withTestBrand(() => {
  const kit = book.kitText(brandCtx());
  assert.deepEqual(findForbidden(kit), []);
  assert.doesNotMatch(kit, /brand book p\./);
  assert.match(kit, /^- Colours: moss #2F5D3A \(the ground\), bark #3B2A1E \(the structure\), poppy #E4572E \(the impulse\), linen #F4EFE6 \(the lift\); accents for tags and stickers: sun #F2B134\.$/m);
  assert.match(kit, /^- Typefaces: Fraunces for display \(headlines, the name, totals\), Karla for reading \(text, prices, labels\)\.$/m, 'fonts the library lacks: named, not claimed');
  assert.doesNotMatch(kit, /mascot|the face|Always optional|undefined/, 'no mascot and no logo: no lines for them');
  assert.match(kit, /^- The name: Test Brand every day; testbrand in full; the site testbrand\.example\.$/m);
}));

test('lookOf({}) is neutral', () => {
  assert.equal(book.colour('impulse', {}), '#2F6BFF');
  assert.deepEqual(['ground', 'structure', 'impulse', 'lift'].map(r => book.colour(r, {})), ['#FFFFFF', '#111111', '#2F6BFF', '#F5F5F5']);
  assert.equal(book.lookOf({}).logo, null);
  assert.equal(book.faceOf({}), null, 'no logo, no face');
  assert.equal(book.fontsOf({}).display.name, 'TikTokSans-Bold.ttf', 'the library native face');
  assert.ok(Object.isFrozen(book.NEUTRAL_LOOK) && Object.isFrozen(book.NEUTRAL_LOOK.colours[0]));
  for (const gone of ['COLOURS', 'FACE', 'FONTS', 'NAME', 'MASCOT', 'CHAPTERS', 'SOURCE', 'TYPE']) assert.equal(book[gone], undefined, gone);
});

test('colour throws for a missing name', () => withTestBrand(() => {
  const ctx = brandCtx();
  assert.throws(() => book.colour('butter', ctx), /kit:look: colours\.butter/);
  assert.equal(book.colour('poppy', ctx), '#E4572E');
  assert.equal(book.colour('impulse', ctx), '#E4572E', 'a role finds its colour');
}));

test('brand 1 face, fonts and name keep the old shapes', () => {
  const ctx = brandCtx();
  const face = book.faceOf(ctx);
  assert.deepEqual({ ...face, file: path.relative(path.join(import.meta.dirname, '..'), face.file) },
    { file: path.join('public', 'feedme', 'face.svg'), url: '/static/feedme/face.svg', ink: '#010101', tongue: '#FF5087', ratio: 88.05 / 61.35, appIcon: '/static/feedme/app-icon.png' });
  assert.deepEqual(Object.entries(book.fontsOf(ctx)).map(([k, f]) => [k, f.family, f.name, path.basename(path.dirname(f.file))]),
    [['display', 'Lilita One', 'LilitaOne-Regular.ttf', 'fonts'], ['reading', 'Onest', 'Onest-Variable.ttf', 'fonts'], ['readingBold', 'Onest', 'Onest-Bold.ttf', 'fonts']]);
  assert.deepEqual(book.nameOf(ctx), { everyday: 'Feed Me', full: 'feedmeplzthanks', site: 'feedmeplzthanks.com', tagline: 'Stop scrolling. Just eat.' });
  assert.match(book.sourceOf(ctx), /^FeedMe brand book/);
});

test('a brand whose fonts are not in the library draws with the native face; its name falls back to core.name', () => withTestBrand(() => {
  const ctx = brandCtx();
  assert.deepEqual(Object.values(book.fontsOf(ctx)).map(f => f.name), ['TikTokSans-Bold.ttf', 'TikTokSans-Bold.ttf', 'TikTokSans-Bold.ttf']);
  assert.equal(book.emWidth('rake', 'display', ctx), book.emWidth('rake', 'reading', ctx));
  assert.deepEqual(book.nameOf({ ...ctx, identity: { ...ctx.identity, everyday_name: '', full_name: '', site: '', end_card: '' } }), { everyday: 'Test Brand', full: 'Test Brand', site: '', tagline: '' });
  assert.equal(book.sourceOf(ctx), '');
  assert.deepEqual(book.chaptersOf(ctx), []);
}));

test('asksForKit is per brand', async () => {
  assert.equal(await withTestBrand(() => book.asksForKit('what about blob?', brandCtx())), false);
  assert.equal(book.asksForKit('what about blob?', brandCtx()), true);
  assert.equal(await withTestBrand(() => book.asksForKit('use Fraunces here', brandCtx())), true, 'the brand\'s own font');
  assert.equal(await withTestBrand(() => book.asksForKit('the logo please', brandCtx())), true, 'generic words fire for every brand');
});

test('asksForKit for brand 1 matches exactly what the old regex matched', () => {
  // The regex of lib/brandbook.js before PR2b, copied here.
  const old = text => /\b(colou?r\w*|palet\w*|hex|culo\w*|font\w*|typeface\w*|lilita|onest|logo\w*|monogra\w*|wink|mascot\w*|blob|brand ?book\w*|identit\w*|merch\w*|sticker\w*)\b/i.test(String(text || ''));
  const ctx = brandCtx();
  const inputs = ['one more thing', 'lilita', 'Onest font', 'blob', 'wink', 'logo pls', 'nothing here', 'Lilita One please', 'onest', 'BLOB', 'blobs',
    'lilitas', 'one', 'the One', 'honest answer', 'brandbook', 'brand book', 'colours', 'culoare', 'hex code', 'stickers', 'merch drop', '', null, 'a wink and a nod'];
  for (const t of inputs) assert.equal(book.asksForKit(t, ctx), old(t), JSON.stringify(t));
});

test('a static signed with the face, for a brand with no logo, draws without one', () => withTestBrand(() => {
  const d = statics.designOf({ design: JSON.stringify({ words: { headline: 'dinner, decided' }, face: true, wordmark: true }) });
  let html;
  assert.doesNotThrow(() => { html = statics.pageHtml(d, 'minimal', '1:1'); });
  assert.doesNotMatch(html, /class="face/, 'no face span');
  assert.equal(book.faceOf(brandCtx()), null, 'Test Brand has no logo');
  assert.doesNotMatch(html, /face\.svg|<span class="face/, 'no face image');
}));

test('the Branded look is painted and set in the brand\'s own kit', async () => {
  const looks = await import('../lib/text-looks.js');
  const pics = await import('../lib/pictures.js');
  const feedme = looks.look('brand');
  assert.equal(feedme.beat.accent, book.colour('impulse'), 'brand 1: its own pink');
  assert.deepEqual([feedme.beat.face, feedme.caption.face], ['display', 'reading']);
  await withTestBrand(() => {
    for (const name of ['brand', 'brand@box', 'brand@outline']) {
      const L = JSON.stringify(looks.look(name));
      assert.ok(!L.includes('#FF2F89') && !L.includes('#16100C') && !L.includes('#FCF1D4'), `${name}: no brand 1 paint`);
    }
    const L = looks.look('brand');
    assert.deepEqual([L.beat.accent, L.stroke.color, L.card], ['#E4572E', '#3B2A1E', '#2F5D3A'], 'Test Brand: poppy, bark, moss');
    assert.deepEqual([L.beat.face, L.caption.face, L.end.face], ['native', 'native', 'native'], 'its fonts are not in the library');
    assert.equal(looks.pickerLooks().find(x => x.id === 'brand').fill, L.fill);
  });
  const empty = JSON.stringify(looks.look('brand', {}));
  assert.ok(!empty.includes('#FF2F89') && empty.includes('#2F6BFF'), 'no kit look: the neutral impulse');
  // The registry's template is the neutral look, and brandbook's written-out native face is the library's.
  const t = looks.LOOKS.brand;
  assert.deepEqual([t.stroke.color, t.beat.accent, t.card], ['structure', 'impulse', 'ground'].map(r => book.colour(r, {})));
  assert.deepEqual(book.NEUTRAL_LOOK.fonts.display, { family: looks.FACES.native.family, file: looks.FACES.native.name });
  // A palette without one role fails only the picture looks that need it.
  const noImpulse = { core: { slug: 'x', id: 9 }, look: { colours: book.NEUTRAL_LOOK.colours.filter(c => c.role !== 'impulse') } };
  const levels = pics.BRAND_LOOK(noImpulse);
  assert.match(levels.native, /Nothing in it points to a brand/);
  assert.throws(() => levels.light, /kit:look: colours\.impulse/);
});

test('book.json for brand 1 is unchanged', async () => {
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const j = await (await fetch(`${base}/brand/book.json`, { headers: { cookie } })).json();
    assert.deepEqual(j, JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'brand1-book.json'), 'utf8')));
  } finally { server.close(); }
});

test('the logo: Vetto\'s own file, else the brand\'s app icon, else none', async () => {
  const { logoUrl } = await import('../lib/html.js');
  assert.equal(logoUrl(brandCtx()), '/static/feedme/app-icon.png');
  await withTestBrand(() => assert.equal(logoUrl(brandCtx()), '', 'a brand with no logo has no <img>, not the brand 1 icon'));
  assert.equal(logoUrl({ look: {} }), '');
  assert.equal(logoUrl(brandCtx(), '/static/brand/logo.svg'), '/static/brand/logo.svg', 'Vetto\'s own file comes first');
});

test('book page for a brand without a book', () => withTestBrand(async () => {
  const { one, run } = db;
  const tb = one(`SELECT id FROM brands WHERE slug = 'testbrand'`).id;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'editor', 'tok-tess-book', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'editor', 'm-tess-book')`, uid, tb);
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const res = await fetch(`${base}/b/testbrand/brand/book`, { headers: { cookie } });
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.match(body, /no brand book yet/);
    assert.deepEqual(findForbidden(body), []);
    const j = await (await fetch(`${base}/b/testbrand/brand/book.json`, { headers: { cookie } })).json();
    assert.deepEqual([j.face, j.mascot], [null, null]);
    assert.deepEqual(findForbidden(JSON.stringify(j)), []);
  } finally { server.close(); }
}));

test('a brand with a book but no logo, mascot or library fonts: none of brand 1\'s book copy', async () => {
  const { importKit } = await import('../lib/brand-kit-store.js');
  const { TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
  const { run } = db;
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES ('bookbrand', 'Book Brand', 'Europe/Berlin')`).lastInsertRowid);
  importKit(db.db, id, { ...TESTBRAND_KIT,
    book: { source: 'Book Brand guide, 2026', pages: { colours: '3' }, chapters: [{ title: 'Soil', pages: '1-2', text: 'Dig where it is soft.' }] } }, { mode: 'missing' });
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Bea', 'editor', 'tok-bea-book', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'editor', 'm-bea-book')`, uid, id);
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const body = await (await fetch(`${base}/b/bookbrand/brand/book`, { headers: { cookie } })).text();
    assert.match(body, /Brand book p\. 3\./);
    assert.match(body, /<summary><b>Soil<\/b>/);
    assert.doesNotMatch(body, /cuisine or a craving|Big appetite|Small talk|SIL Open Font License|The face|class="kit-face"/);
    assert.deepEqual(findForbidden(body), []);
  } finally { server.close(); }
});
