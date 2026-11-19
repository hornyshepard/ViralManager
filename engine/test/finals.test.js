// Finals (lib/finals.js): empty slides painted in the cover's style, inspected, repainted up to 3 times, flagged when they
// still fail. The painter is stubbed and the vision answers come from a queue on a stubbed fetch: nothing is paid.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { withTestBrand } from './fixtures/testbrand-kit.js';
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });

const answers = [];
let always = null;
globalThis.fetch = async () => {
  const a = always ?? answers.shift() ?? CLEAN;
  if (a instanceof Error) throw a;
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(a) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};
const { modes } = await import('../lib/config.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const images = await import('../lib/images.js');
const finals = await import('../lib/finals.js');
const carousel = await import('../lib/carousel.js');
const production = await import('../lib/production.js');
const spend = await import('../lib/spend.js');
const { run, one } = await import('../lib/db.js');
modes.claude = 'real';

const CLEAN = { contains_text: false, contains_logo: false, contains_people: false, breaks_safety: [], matches_description: true, notes: '' };
const TEXTY = { ...CLEAN, contains_text: true };
const WRONG = { ...CLEAN, matches_description: false };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
let seeds = [];
const stub = async ({ seed }) => { seeds.push(seed); return { bytes: PNG, mediaType: 'image/png', usd: 0.01 }; };
const put = name => { fs.writeFileSync(path.join(UPLOADS, name), PNG); return name; };

// A carousel of `count` slides with the cover picked: slide 0 holds the cover's own copy, the rest are empty.
function setup(count = 3) {
  const id = carousel.create({ count, title: 'Finals test' });
  const draft = Number(run(`INSERT INTO cover_drafts (brand_id, production_id, round, idx, prompt, seed, file, passed) VALUES (1, ?, 1, 0, 'a calm lawn', 1000, ?, 1)`, id, put('draft-x.png')).lastInsertRowid);
  carousel.setGenerated(id, carousel.slideKey(id, 0), { file: put(`ai-cover-${id}.png`), w: 1, h: 1, ai: true });
  run('UPDATE productions SET cover_draft_id = ? WHERE id = ? AND brand_id = 1', draft, id);
  return id;
}
const slide = (id, n) => carousel.slidesOf(production.get(id))[n];

beforeEach(() => { seeds = []; answers.length = 0; always = null; images.setPainter(stub); run('DELETE FROM image_calls'); });
after(() => { images.setPainter(null); modes.claude = 'real'; });

test('a clean first paint stops at 1 attempt', async () => {
  const id = setup(2);
  const r = await finals.paintFinals(id);
  assert.deepEqual(r, { painted: 1, flagged: [] });
  assert.equal(seeds.length, 1);
  assert.equal(slide(id, 1).check.attempts, 1);
  assert.equal(slide(id, 1).check.passed, true);
  assert.equal(slide(id, 1).ai, true);
  assert.equal(finals.flagOf(production.get(id)), null);
});

test('text in the picture repaints, then passes on attempt 2', async () => {
  const id = setup(2);
  answers.push(CLEAN, TEXTY); // slide 0 is checked first, then slide 1's first paint
  await finals.paintFinals(id);
  assert.equal(slide(id, 1).check.attempts, 2);
  assert.equal(slide(id, 1).check.passed, true);
  assert.equal(seeds[1] - seeds[0], 7919);
  assert.equal(one(`SELECT COUNT(*) AS n FROM image_calls WHERE purpose = 'final'`).n, 2);
});

test('three failures keep the last image and flag', async () => {
  const id = setup(3);
  answers.push(CLEAN, CLEAN, TEXTY, TEXTY, TEXTY); // slide 0, slide 1 clean, slide 2 fails 3 times
  const r = await finals.paintFinals(id);
  assert.deepEqual(r.flagged, [2]);
  assert.equal(seeds.length, 4);
  assert.ok(slide(id, 2).file && fs.existsSync(path.join(UPLOADS, slide(id, 2).file)));
  assert.equal(slide(id, 2).check.attempts, 3);
  assert.equal(finals.flagOf(production.get(id)), 'Check before posting: slide 3 (text in the picture)');
});

test('a wrong subject repaints but does not flag', async () => {
  const id = setup(2);
  answers.push(CLEAN, WRONG, WRONG, WRONG);
  const r = await finals.paintFinals(id);
  assert.deepEqual(r.flagged, []);
  assert.equal(slide(id, 1).check.attempts, 3);
  assert.equal(slide(id, 1).check.matches, false);
  assert.equal(finals.flagOf(production.get(id)), null);
});

test('a real photo is never repainted', async () => {
  const id = setup(3);
  const photo = put(`photo-${id}.jpg`);
  carousel.save(id, {});
  const slides = carousel.slidesOf(production.get(id));
  slides[2].file = photo; slides[2].ai = false;
  run('UPDATE productions SET slides = ? WHERE id = ? AND brand_id = 1', JSON.stringify(slides), id);
  const r = await finals.paintFinals(id);
  assert.equal(r.painted, 1);
  assert.equal(seeds.length, 1, 'only the empty slide was painted');
  assert.equal(slide(id, 2).file, photo);
  assert.equal(slide(id, 2).check, undefined);
});

test('an inspector that always throws flags, never crashes', async () => {
  const id = setup(2);
  always = new Error('network down');
  const r = await finals.paintFinals(id);
  assert.deepEqual(r.flagged, [0, 1]);
  assert.equal(seeds.length, 3, 'the empty slide was painted every attempt');
  assert.match(slide(id, 1).check.error, /network down/);
  assert.ok(slide(id, 1).file);
  assert.match(finals.flagOf(production.get(id)), /^Check before posting: slide 1 .*slide 2/);
});

test('a flag goes when the person puts a new picture on the slide', async () => {
  const id = setup(2);
  answers.push(CLEAN, TEXTY, TEXTY, TEXTY);
  await finals.paintFinals(id);
  assert.match(finals.flagOf(production.get(id)), /^Check before posting: slide 2/);
  const name = put(`mine-${id}.png`);
  await carousel.replacePicture(id, 1, { path: path.join(UPLOADS, name), filename: name });
  assert.equal(finals.flagOf(production.get(id)), null);
});

test('money in the words flags without a repaint', async () => {
  await withTestBrand(async () => {
    const { brandCtx } = await import('../lib/brand-kit-store.js');
    const { B } = await import('../lib/brand-context.js');
    const id = carousel.create({ count: 2, title: 'Money' });
    const slides = carousel.slidesOf(production.get(id));
    slides[0].text = 'Get $7 off'; slides[0].file = put(`m-${id}.png`); slides[0].ai = false;
    slides[1].text = 'Hello';
    run('UPDATE productions SET slides = ? WHERE id = ? AND brand_id = ?', JSON.stringify(slides), id, B());
    const draft = Number(run(`INSERT INTO cover_drafts (brand_id, production_id, round, idx, prompt, seed, file, passed) VALUES (?, ?, 1, 0, 'x', 1, 'x.png', 1)`, B(), id).lastInsertRowid);
    run('UPDATE productions SET cover_draft_id = ? WHERE id = ? AND brand_id = ?', draft, id, B());
    await finals.paintFinals(id);
    const p = production.get(id);
    assert.equal(seeds.length, 1, 'only the empty slide was painted once: no repaint for the money text');
    assert.equal(finals.flagOf(p, brandCtx()), null, '7 is a kit voucher amount');
    const noVouchers = { ...brandCtx(), capabilities: { ...brandCtx().capabilities, vouchers: false } };
    assert.equal(finals.flagOf(p, noVouchers), 'Check before posting: slide 1 (an offer amount the kit does not list)');
  });
});

test('the cap refuses before any paint', () => {
  const id = setup(3);
  const before = spend.limits(1).cap;
  spend.setLimits(1, { cap: 0.01 });
  try {
    assert.throws(() => finals.start(id, { userId: 1 }), e => e.name === 'SpendCapError');
  } finally { spend.setLimits(1, { cap: before }); }
  assert.equal(seeds.length, 0);
  assert.equal(finals.running(id), false);
});

test('no picked cover refuses, and so does a second run', async () => {
  const bare = carousel.create({ count: 2, title: 'Bare' });
  assert.throws(() => finals.start(bare, {}), /Pick a cover first\./);
  const id = setup(2);
  const r = finals.start(id, {});
  assert.throws(() => finals.start(id, {}), /Finals are being painted\./);
  await r.done;
  assert.equal(finals.running(id), false);
  assert.equal(slide(id, 1).check.passed, true);
});

test('the estimate is the worst case for the empty slides', () => {
  const id = setup(4);
  assert.equal(finals.estimate(production.get(id)), Math.round(3 * 3 * (images.IMAGE_USD + 0.004) * 1e4) / 1e4);
});

test('a photo added to an empty slide during finals is kept untouched', async () => {
  const id = setup(3);
  const photo = put(`mid-${id}.jpg`);
  const before = fs.readFileSync(path.join(UPLOADS, photo));
  images.setPainter(async args => {
    if (!seeds.length) { // the first paint: the person uploads a photo to slide 3
      const slides = carousel.slidesOf(production.get(id));
      slides[2].file = photo; slides[2].ai = false;
      run('UPDATE productions SET slides = ? WHERE id = ? AND brand_id = 1', JSON.stringify(slides), id);
    }
    return stub(args);
  });
  const r = await finals.paintFinals(id);
  assert.equal(r.painted, 1, 'slide 2 only');
  assert.equal(slide(id, 2).file, photo);
  assert.equal(slide(id, 2).ai, false);
  assert.deepEqual(fs.readFileSync(path.join(UPLOADS, photo)), before);
  assert.equal(slide(id, 2).check, undefined);
});

test('a slide moved during finals gets its own picture, not its neighbour', async () => {
  const id = setup(3);
  const photo = put(`mv-${id}.jpg`);
  const slides = carousel.slidesOf(production.get(id));
  slides[2].file = photo; slides[2].ai = false; slides[1].text = 'empty one';
  run('UPDATE productions SET slides = ? WHERE id = ? AND brand_id = 1', JSON.stringify(slides), id);
  images.setPainter(async args => { if (!seeds.length) carousel.move(id, 1, 1); return stub(args); });
  await finals.paintFinals(id);
  const after = carousel.slidesOf(production.get(id));
  assert.equal(after[1].file, photo, 'the photo moved up and was not overwritten');
  assert.equal(after[1].ai, false);
  assert.equal(after[2].text, 'empty one');
  assert.equal(after[2].ai, true);
});
