// Statics, the batch board and copylint read money, vouchers, mascot and copy from the brand's kit. Brand 1's static HTML is
// byte for byte what it was before (fixtures captured before the change); Test Brand (USD, no mascot, no logo) gets its own
// money and none of brand 1's words. Claude runs in demo mode; nothing is paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-statics-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const db = await import('../lib/db.js');
const statics = await import('../lib/statics.js');
const board = await import('../lib/board.js');
const copylint = await import('../lib/copylint.js');
const { money } = await import('../lib/market.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const { withBrand } = await import('../lib/brand-context.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { createApp } = await import('../server.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const fixture = name => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
// The machine's folders (fonts, uploads, the mascot sheet) as FILE/..., so a capture holds on any checkout.
const norm = h => h.replace(/file:\/\/[^'"\s)<>]*?\/((?:public|uploads|hypit)\/[^'"\s)<>]*)/g, 'FILE/$1');
const pic = file => ({ file, w: 10, h: 10 });
const design = (extra = {}) => statics.designOf({ design: JSON.stringify({
  words: { headline: 'dinner, decided', sub: 'one swipe', cta: 'Sign up', voucher: 5, big: '€5', points: ['a', 'b', 'c'] },
  comment: { handle: 'jip', text: 'how?', real: true }, face: true, wordmark: true, mascot: false,
  layouts: Object.keys(statics.LAYOUTS), pictures: { main: pic('x.jpg'), second: pic('y.jpg'), screen: pic('z.jpg') }, ...extra }) });

test('brand 1 static HTML is unchanged: a €5 voucher, the face ticked, and the mascot ticked', () => {
  fs.mkdirSync(path.join(dir, 'hypit', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'hypit', 'assets', 'blob-sheet.png'), 'x');
  assert.equal(norm(statics.pageHtml(design(), 'voucher', '4:5')), fixture('brand1-static-voucher-4x5.html'));
  assert.equal(norm(statics.pageHtml(design({ mascot: true }), 'headline', '9:16')), fixture('brand1-static-mascot-headline.html'));
  assert.equal(statics.voucherLine(5), '€5 voucher when you create your account in the app. Activate it right away.');
  assert.equal(statics.fileName(brandCtx(), 12, 'voucher-4x5'), 'FeedMe-12-voucher-4x5.jpg');
});

test('brand 1 board hint: the ICU form of the money (PO decision 4)', () => {
  assert.equal(board.CAPTION_HINT(brandCtx()).BOFU, 'BOF: the download link, and €15 off the first order.');
  assert.equal(board.CAPTION_HINT(brandCtx()).TOFU, 'TOF: a short hook, no link.');
});

test('the Offer section is found by its prefix, and the brand\'s own rivals are left out of the reasons', () => {
  db.run(`UPDATE brand_rules SET rule = ? WHERE brand_id = ? AND section LIKE 'Offer: what only %'`, 'One order for the whole group. Cheaper than other delivery apps.', 1);
  assert.deepEqual(statics.offerLines(), ['One order for the whole group.']);
});

test('Test Brand static in USD: its own money, no mascot, no brand 1 word', () => withTestBrand(() => {
  const ctx = brandCtx();
  const five = money(5, ctx.market);
  assert.match(five, /5/);
  assert.notEqual(five, '€5');
  const d = design({ face: true, mascot: true, words: { headline: 'rake it up', voucher: 7, cta: 'Shop', points: ['', '', ''] } });
  const page = statics.pageHtml(d, 'voucher', '4:5');
  assert.ok(page.includes(`<b>${money(7, ctx.market)}</b>`), 'the badge');
  assert.ok(page.includes(`${money(7, ctx.market)} voucher when you create your account`), 'the line under it');
  assert.deepEqual(findForbidden(page), []);
  assert.doesNotMatch(page, /face\.svg|background-image/, 'no logo and no mascot sheet drawn');
  assert.equal(statics.mascotReady(ctx), false);
  assert.equal(statics.fileName(ctx, 3, 'x'), 'TestBrand-3-x.jpg');
  assert.equal(board.CAPTION_HINT(ctx).BOFU, `BOF: the download link, and ${money(12, ctx.market)} off the first order.`);
}));

test('a brand name with no ASCII letter: the download names start with the brand slug, not with "-"', () => withTestBrand(() => {
  const ctx = brandCtx();
  const odd = { ...ctx, core: { ...ctx.core, name: 'Кофе Дом' } };
  assert.equal(statics.fileName(odd, 3, 'x'), `${ctx.core.slug}-3-x.jpg`);
  assert.equal(statics.fileStem(odd), ctx.core.slug);
  assert.equal(statics.fileStem(ctx), 'TestBrand');
}));

test('Test Brand checks name amounts in its own money', () => withTestBrand(() => {
  const ctx = brandCtx();
  fs.writeFileSync(path.join(UPLOADS, 'x.jpg'), 'x');
  const d = design({ layouts: ['headline'], words: { headline: `win ${money(9, ctx.market)} up to ${money(20, ctx.market)}`, voucher: 7 } });
  const { cautions } = statics.checks(d);
  assert.ok(cautions.some(c => c.includes(`${money(9, ctx.market)} and ${money(20, ctx.market)}, but this ad's voucher is ${money(7, ctx.market)}`)), cautions.join(' | '));
  assert.ok(cautions.some(c => /up to/.test(c)));
  assert.deepEqual(findForbidden(cautions.join('\n')), []);
}));

test('vouchers off: no badge, no voucher word, no voucher choice', () => withTestBrand(async () => {
  const { brandCtx: store } = await import('../lib/brand-kit-store.js');
  const ctx = store();
  const off = { ...ctx, capabilities: { ...ctx.capabilities, vouchers: false } };
  assert.equal(board.CAPTION_HINT(off).BOFU, 'BOF: the download link.');
  // pageHtml reads the active brand: switch the capability in its kit for this one call.
  const { saveKitGroup } = await import('../lib/brand-kit-store.js');
  const id = db.one(`SELECT id FROM brands WHERE slug = 'testbrand'`).id;
  saveKitGroup(id, 'capabilities', { ...ctx.capabilities, vouchers: false });
  try {
    const page = statics.pageHtml(design({ words: { headline: 'rake it up', voucher: 7, cta: 'Shop' } }), 'headline', '4:5');
    assert.doesNotMatch(page, /voucher/i);
    assert.deepEqual(findForbidden(page), []);
  } finally { saveKitGroup(id, 'capabilities', ctx.capabilities); }
}));

test('the static page of Test Brand: no mascot box, no face box, its own name and money', () => withTestBrand(async () => {
  const { one, run } = db;
  const tb = one(`SELECT id FROM brands WHERE slug = 'testbrand'`).id;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'editor', 'tok-tess-statics', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'editor', 'm-tess-statics')`, uid, tb);
  const id = await withBrand({ id: tb, slug: 'testbrand', name: 'Test Brand' }, () => statics.create({ headline: 'rake it up', voucher: 7 }));
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const res = await fetch(`${base}/b/testbrand/productions/${id}`, { headers: { cookie } });
    const body = await res.text();
    assert.equal(res.status, 200);
    // The words and the layouts and ticks of the design form; the picture box (routes/pictures.js) is another task's.
    const at = k => body.indexOf(k);
    const form = body.slice(at('id="design"'), at('<h2>Pictures</h2>')) + body.slice(at('<h2>Layouts and sizes</h2>'), at('In 9:16 the words stay out'));
    assert.ok(form.length > 500, 'the design form is there');
    assert.doesNotMatch(form, /name="mascot"|name="face"/);
    assert.match(form, /Show the name &quot;Test Brand&quot;|Show the name "Test Brand"/);
    assert.ok(form.includes(`${money(7, brandCtx().market)} sign-up voucher`), 'the voucher choice in the brand\'s money');
    assert.deepEqual(findForbidden(form), []);
  } finally { server.close(); }
}));

test('copylint catches a saving in the brand\'s own currency, and the brand\'s own name', () => {
  assert.equal(copylint.experienceClaims('I saved €5 on dinner.', brandCtx()).length, 1);
  assert.equal(copylint.experienceClaims('I love feedme.', brandCtx()).length, 1);
  assert.equal(copylint.experienceClaims('I love Feed Me.', brandCtx()).length, 1);
  return withTestBrand(() => {
    const ctx = brandCtx();
    assert.equal(copylint.experienceClaims('I saved $5 on tools.', ctx).length, 1, 'a dollar saving');
    assert.equal(copylint.experienceClaims('I saved €5 on tools.', ctx).length, 0, 'a euro is not this brand\'s money');
    assert.equal(copylint.experienceClaims('I love Test Brand.', ctx).length, 1);
    assert.equal(copylint.experienceClaims('I love feedme.', ctx).length, 0, 'brand 1\'s name means nothing here');
  });
});

test('words too long for their place are said before the draw, with how much to cut, and never as one line', () => {
  const long = 'Gemeinschaftsbestellungen für Wohngemeinschaften, Arbeitskolleginnen und Lieblingsmenschen ganz ohne Rechnungschaos am Abend';
  const r = statics.fit(long, 700, 100, { max: 120, min: 40, lh: 0.95 });
  assert.equal(r.size, 40);
  assert.ok(r.lines > 2, 'the lines it really takes');
  assert.equal(r.height, Math.ceil(r.lines * 40 * 0.95));
  assert.ok(r.over > 0 && r.over < long.length);
  const cut = long.slice(0, long.length - r.over).trim();
  assert.equal(statics.fit(cut, 700, 100, { max: 120, min: 40, lh: 0.95 }).over, 0, 'cut by that much, it fits');
  assert.equal(statics.fit('dinner, decided', 400, 300, { max: 120, min: 40 }).over, 0);
  const word = statics.fit('Donaudampfschifffahrtsgesellschaft', 200, 900, { min: 40 });
  assert.ok(word.lines > 1 && word.over === 0 && word.wide === 'Donaudampfschifffahrtsgesellschaft', 'one word wider than the box breaks');
  assert.ok(statics.fit('no room', 400, -20, { min: 40 }).over > 0);

  const tooLong = d => statics.checks(d).cautions.filter(c => /too long|wider than/.test(c));
  assert.deepEqual(tooLong(design()), []);
  const said = tooLong(design({ layouts: ['phone'], sizes: ['1:1'], words: { headline: long, points: ['', '', ''] } }));
  assert.deepEqual(said, ['The headline: "Gemeinschaftsbestellungen" is wider than its place in Phone 1:1 and breaks in two. Use a shorter word, or untick that layout or size.']);
  const typed = design({ layouts: ['split'], sizes: ['1:1'], words: { headline: long, points: ['', '', ''] } });
  assert.match(statics.checks(typed, 'tiktok-typewriter').cautions.join(' '), /The headline is too long for Before and after 1:1: cut about \d+ characters/, 'measured with the look it is drawn in');
});
