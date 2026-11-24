// The image client (lib/images.js): flux-3-image-klein through OpenRouter. The painter is stubbed (setPainter): nothing is
// paid and no network is used. Checks the file and the cost row, the retries, the brand on each row, the month count
// under the brand cap, the sizes and the prompt suffixes.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.ENGINE_IMAGE_RETRY_MS = '1';
const images = await import('../lib/images.js');
await import('../lib/production.js');   // the productions table the month count reads
const spend = await import('../lib/spend.js');
const { config } = await import('../lib/config.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { run, one, all } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');

// A 4x4 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
const ok = { bytes: PNG, mediaType: 'image/png', usd: 0.013 };
const calls = [];

beforeEach(() => { run('DELETE FROM image_calls'); calls.length = 0; images.setPainter(null); });
after(() => images.setPainter(null));

test('paint writes the file and one ok row', async () => {
  images.setPainter(async a => { calls.push(a); return ok; });
  const r = await images.paint({ prompt: 'a cup', seed: 7, frame: '3:4', productionId: 5, purpose: 'draft' });
  assert.match(r.file, /^ai-[0-9a-f]+\.png$/);
  assert.equal(r.usd, 0.013);
  assert.deepEqual(fs.readFileSync(path.join(UPLOADS, r.file)), PNG);
  assert.deepEqual([calls[0].width, calls[0].height, calls[0].seed, calls[0].model], [1088, 1440, 7, images.MODEL]);
  const rows = all('SELECT * FROM image_calls WHERE brand_id = 1');
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].ok, rows[0].usd, rows[0].purpose, rows[0].production_id, rows[0].seed, rows[0].model], [1, 0.013, 'draft', 5, 7, images.MODEL]);
});

test('a failing painter writes ok=0 rows and throws after 3 tries', async () => {
  images.setPainter(async () => { calls.push(1); throw new Error('boom'); });
  await assert.rejects(images.paint({ prompt: 'a cup', frame: '9:16', purpose: 'final' }), e => e instanceof images.ImageError && /boom/.test(e.message));
  assert.equal(calls.length, 3);
  const rows = all('SELECT * FROM image_calls');
  assert.equal(rows.length, 3);
  assert.ok(rows.every(r => r.ok === 0 && r.usd === images.IMAGE_USD && /boom/.test(r.error)));
});

test('a painter that works on the second try returns its file', async () => {
  let n = 0;
  images.setPainter(async () => { if (++n < 2) throw new Error('busy'); return ok; });
  const r = await images.paint({ prompt: 'a cup', frame: '3:4', purpose: 'draft' });
  assert.ok(r.file);
  assert.deepEqual(all('SELECT ok FROM image_calls ORDER BY id').map(x => x.ok), [0, 1]);
});

test('without a key the real painter throws before any row', async () => {
  await assert.rejects(images.paint({ prompt: 'a cup', frame: '3:4', purpose: 'draft' }), e => e instanceof images.ImageError && /No OpenRouter key/.test(e.message));
  assert.equal(one('SELECT COUNT(*) AS n FROM image_calls').n, 0);
});

test('spend.month counts image calls', async () => {
  const b2 = Number(run(`INSERT INTO brands (slug, name) VALUES ('images-two', 'Images Two')`).lastInsertRowid);
  images.setPainter(async () => ok);
  const media = id => spend.brandMonth(id).parts.media;
  const before1 = media(1), before2 = media(b2);
  await images.paint({ prompt: 'a cup', frame: '3:4', purpose: 'draft' });
  images.setPainter(async () => { throw new Error('x'); });
  await images.paint({ prompt: 'a cup', frame: '3:4', purpose: 'draft' }).catch(() => {});
  // brand 1 own rows: 0.013 made + 3 failed tries at the estimate; brand 2 nothing
  assert.ok(Math.abs(media(1) - before1 - (0.013 + 3 * images.IMAGE_USD)) < 1e-9);
  assert.equal(media(b2), before2);
  await withBrand(b2, async () => { images.setPainter(async () => ok); await images.paint({ prompt: 'a cup', frame: '3:4', purpose: 'draft' }); });
  assert.ok(Math.abs(media(b2) - before2 - 0.013) < 1e-9);
  assert.ok(spend.month().total >= 0.013 * 2);
});

test('rows carry the brand', async () => {
  images.setPainter(async () => ok);
  await withBrand(2, () => images.paint({ prompt: 'a cup', frame: '3:4', purpose: 'draft' }));
  assert.equal(one('SELECT brand_id FROM image_calls').brand_id, 2);
});

test('sizeFor rounds to 16', () => {
  assert.deepEqual(images.sizeFor('3:4'), [1088, 1440]);
  assert.deepEqual(images.sizeFor('9:16'), [1088, 1920]);
  for (const f of ['3:4', '9:16', '1:1']) assert.ok(images.sizeFor(f).every(n => n % 16 === 0));
});

test('imagePrompt adds no-people unless asked', () => {
  assert.ok(images.imagePrompt('a cup').endsWith(images.NO_PEOPLE));
  assert.ok(images.imagePrompt('a cup').includes(images.IMAGE_SUFFIX));
  assert.ok(!images.imagePrompt('a cup', { people: true }).includes(images.NO_PEOPLE));
  assert.ok(images.imagePrompt('a cup', { people: true }).startsWith('a cup'));
});

// The real painter, with fetch stubbed and a made-up key: what it charges and retries.
async function withFetch(answer, fn) {
  const realFetch = globalThis.fetch, realKey = config.openrouter.apiKey;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization }); return answer(); };
  config.openrouter.apiKey = 'test-key';
  try { await fn(sent); } finally { globalThis.fetch = realFetch; config.openrouter.apiKey = realKey; }
}
const reply = (status, json) => () => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
const paintOnce = () => images.paint({ prompt: 'a cup', seed: 3, frame: '9:16', purpose: 'draft' });

test('the real painter decodes the picture and reads usage.cost', async () => {
  await withFetch(reply(200, { data: [{ b64_json: PNG.toString('base64'), media_type: 'image/png' }], usage: { cost: 0.0117 } }), async sent => {
    const r = await paintOnce();
    assert.equal(r.usd, 0.0117);
    assert.deepEqual(fs.readFileSync(path.join(UPLOADS, r.file)), PNG);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://openrouter.ai/api/v1/images');
    assert.equal(sent[0].auth, 'Bearer test-key');
    assert.deepEqual([sent[0].body.model, sent[0].body.aspect_ratio, sent[0].body.seed], [images.MODEL, '9:16', 3]);
    assert.equal(one('SELECT ok FROM image_calls').ok, 1);
  });
});

test('the real painter falls back to the estimate when usage has no cost', async () => {
  await withFetch(reply(200, { data: [{ b64_json: PNG.toString('base64') }] }), async () => {
    assert.equal((await paintOnce()).usd, images.IMAGE_USD);
  });
});

for (const status of [400, 402]) {
  test(`the real painter on a ${status}: one try, one row at 0`, async () => {
    await withFetch(reply(status, { error: { message: 'refused' } }), async sent => {
      await assert.rejects(paintOnce(), e => e instanceof images.ImageError && /refused/.test(e.message));
      assert.equal(sent.length, 1);
      const rows = all('SELECT ok, usd FROM image_calls');
      assert.deepEqual(rows.map(r => [r.ok, r.usd]), [[0, 0]]);
    });
  });
}

test('the real painter on a 503: 3 tries, 3 rows at the estimate', async () => {
  await withFetch(reply(503, { error: { message: 'down' } }), async sent => {
    await assert.rejects(paintOnce(), images.ImageError);
    assert.equal(sent.length, 3);
    assert.deepEqual(all('SELECT ok, usd FROM image_calls').map(r => [r.ok, r.usd]), Array(3).fill([0, images.IMAGE_USD]));
  });
});

test('the real painter retries a 429', async () => {
  await withFetch(reply(429, { error: { message: 'slow down' } }), async sent => {
    await assert.rejects(paintOnce(), images.ImageError);
    assert.equal(sent.length, 3);
  });
});
