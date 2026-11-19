// The mascot comes from the brand kit (identity.mascot). A brand with no mascot gets no mascot anywhere: no cast entry,
// no check, no doctor line, no motion line in a shot prompt. Brand 1's Hypit source stays byte for byte as it was.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-mascot-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const { withBrand } = await import('../lib/brand-context.js');
const { brandCtx, getBrandContext } = await import('../lib/brand-kit-store.js');
const { FEEDME_BRAND_ID } = await import('../lib/brand.js');
const shots = await import('../lib/shots.js');
const src = await import('../lib/hypit-source.js');
const production = await import('../lib/production.js');
const doctor = await import('../lib/doctor.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { findForbidden } = await import('./brand1-words.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// One script, cast written with the mascot's name; cleanLock decides whether that name is the mascot.
const raw = name => ({
  duration: 10, title: '',
  beats: [{ start: 0.2, end: 3.8, text: 'Fridge: empty.' }, { start: 4.2, end: 8, text: 'Dinner: decided.', style: 'pink' }], cta: 'Just eat.',
  locked: { capture: 'handheld', light: 'a warm desk lamp from camera-left', scene: { place: 'a kitchen at night', palette: 'cream and coral', props: ['a coral mug', 'a charger cable'] },
    cast: [{ name: 'Sam', look: 'a man in his early twenties with curly dark hair and an oversized grey hoodie' }, { name }],
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }] },
  shots: [
    { start: 0, end: 4, opening: 'Sam already holds the fridge door open', camera: 'medium shot, static', emotion: 'bored: heavy eyelids',
      prompt: 'Sam stares into the nearly empty fridge', end_state: 'Sam at the open fridge', uses: ['Sam'] },
    { start: 4, end: 7, opening: `The cone of fries on the counter, ${name} beside it`, camera: 'close-up, gentle pan', emotion: 'curious, eyes wide',
      prompt: `${name} leans toward the fries and sniffs once`, end_state: `${name} next to the cone`, uses: [name, 'fries'] },
    { start: 7, end: 10, opening: `Sam turns toward ${name} and the counter`, camera: 'medium shot, slow push-in', emotion: 'delighted',
      prompt: `Sam leans in toward the fries and ${name}, grinning`, end_state: 'Sam close to the cone', uses: ['Sam', 'fries', name] },
  ],
});
const script = (name, ctx) => {
  const r = raw(name);
  const locked = shots.cleanLock(r.locked, r.shots, { ctx });
  return { ...r, locked, shots: r.shots.map(s => shots.cleanShot(s, Number, locked)) };
};

test('no mascot, no mascot anywhere', async () => {
  await withTestBrand(async () => {
    assert.equal(shots.mascotOf(), null);
    // Even a cast member that would be the mascot elsewhere is an ordinary member here.
    const sc = script('Pip');
    assert.ok(!sc.locked.cast.some(c => c.mascot), 'no cast entry is the mascot');
    const p = { mascot: 1, script: JSON.stringify(sc) };
    const items = production.checks(p).blocking;
    assert.ok(!items.some(i => /mascot/i.test(i)), `no mascot check: ${items.join(' | ')}`);
    const r = await doctor.report();
    const hypit = r.sections.find(s => s.title.startsWith('Hypit'));
    assert.ok(!hypit.items.some(i => /sheet/i.test(i.name)), 'no reference sheet line');
    const composed = sc.shots.map(s => shots.compose(sc, s)).join('\n');
    assert.ok(!composed.includes('undefined'), composed);
    assert.ok(!/mascot/i.test(composed), composed);
    const text = doctor.text({ at: 'AT', sections: [hypit] });
    assert.deepEqual(findForbidden([composed, items.join('\n'), text, JSON.stringify(sc)].join('\n')), []);
  });
});

test('brand 1 mascot unchanged', async () => {
  const b1 = getBrandContext(FEEDME_BRAND_ID);
  assert.equal(shots.mascotOf(b1).name, 'BLOB');
  await withBrand({ id: FEEDME_BRAND_ID, slug: 'feedme', name: 'FeedMe' }, async () => {
    const sc = script('BLOB');
    const svml = src.generatedSource(sc, { mascot: true, assets: '../../assets' }).svml;
    assert.equal(svml, fs.readFileSync(new URL('./fixtures/brand1-svml.txt', import.meta.url), 'utf8'));
  });
});

test('a renamed mascot flows through', async () => {
  await withTestBrand(async () => {
    const base = brandCtx();
    const ctx = { ...base, identity: { ...base.identity, mascot: { name: 'Pip', look: 'a small round seed', sheet: 'pip.png', in_book: false,
      shot_look: 'the Test Brand mascot, on-model from its reference sheet', draw: 'The character is Pip, a small round seed.',
      motion: 'Pip moves like a flat drawing.', sheet_role: 'Attached image {n} is Pip\'s reference sheet.' } } };
    assert.equal(shots.mascotOf(ctx).name, 'Pip');
    const sc = script('pip', ctx);
    assert.deepEqual(sc.locked.cast.find(c => c.mascot), { name: 'Pip', look: ctx.identity.mascot.shot_look, mascot: true });
    const off = production.checks({ mascot: 0, script: JSON.stringify(sc) }, ctx).blocking;
    assert.ok(off.some(i => i.startsWith('Pip appears though the mascot is off')), off.join(' | '));
    assert.ok(production.sheetPath(ctx).endsWith(path.join('assets', 'pip.png')));
    assert.match(shots.compose(sc, sc.shots[1], { ctx }), /Pip moves like a flat drawing\./);
  });
});

test('the doctor, with no brand active, names a brand whose kit does not load instead of leaving it out', async () => {
  const { db } = await import('../lib/db.js');
  db.prepare(`INSERT INTO brands (slug, name, timezone) VALUES ('brokenkit', 'Broken Kit', 'UTC')`).run();
  const id = db.prepare(`SELECT id FROM brands WHERE slug = 'brokenkit'`).get().id;
  db.prepare(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'kit:identity', '{"full_name":5}')`).run(id);
  try {
    const hypit = (await doctor.report()).sections.find(s => s.title.startsWith('Hypit'));
    const line = hypit.items.find(i => i.name.startsWith(`Brand ${id}:`) && i.state === 'bad');
    assert.ok(line, hypit.items.map(i => `${i.state} ${i.name}: ${i.detail}`).join(' | '));
    assert.match(line.detail, /brokenkit.*kit:identity/);
  } finally {
    db.prepare('DELETE FROM brand_settings WHERE brand_id = ?').run(id);
    db.prepare('DELETE FROM brands WHERE id = ?').run(id);
  }
});
