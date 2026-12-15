// The brand page and the Vetto MCP share one set of data (PR "page and MCP"): what the MCP learns shows on the page, and
// what is set on the page is what the MCP reads. Through the brand API (the MCP's own routes), nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-bp-mcp-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const bp = await import('../lib/brandpage.js');
const { withBrand } = await import('../lib/brand-context.js');

let server, base, cookie, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json(), size: Number(r.headers.get('content-length')) || 0 };
};
const page = async u => (await fetch(base + u, { headers: { cookie } })).text();
const items = s => withBrand(1, () => bp.items(s));

// ---------------------------------------------------------------- (1) a big scan is read in parts
test('a big scan: pages by platform, no caption by default, one item with its picture link', async () => {
  const content = [];
  for (let i = 0; i < 125; i++) {
    const ig = i < 80;
    content.push({ id: `${ig ? 'ig' : 'tt'}:${i}`, platform: ig ? 'instagram' : 'tiktok', kind: 'post', url: `https://example.com/p/${i}`, thumb: `https://img.example.com/${i}.jpg`,
      text: `caption ${i} ${'long words '.repeat(60)}`, author: '@sababa', date: '2026-11-01', metrics: { likes: 1000 - i, views: 5000 - i }, tags: ['top'], evidence: 'e1' });
  }
  const id = Number(run(`INSERT INTO brand_scans (brand_id, input, status, bundle) VALUES (1, 'sababa.example', 'done', ?)`, JSON.stringify({ content, evidence: [], scorecard: [], unknowns: [] })).lastInsertRowid);
  const whole = await api(`/scan/${id}?full=1`);
  assert.ok(JSON.stringify(whole.json).length > 100000, 'the whole bundle is what was too large');
  const r = await api(`/scan/${id}`);
  assert.equal(r.status, 200);
  assert.ok(JSON.stringify(r.json).length < 12000, 'the default answer is small');
  assert.equal(r.json.content.total, 125);
  assert.deepEqual(r.json.content.platforms, { instagram: 80, tiktok: 45 });
  assert.equal(r.json.content.count, 20);
  assert.ok(r.json.content.items.every(i => i.text === undefined && i.thumb), 'no caption, but the picture');
  assert.equal(r.json.scan.bundle, undefined);
  // platform + limit + cursor walk the whole list once
  let cursor = '', seen = [];
  for (let n = 0; n < 10; n++) {
    const q = await api(`/scan/${id}?platform=instagram&limit=30${cursor ? `&cursor=${cursor}` : ''}`);
    seen.push(...q.json.content.items.map(i => i.id));
    if (!(cursor = q.json.content.next_cursor)) break;
  }
  assert.equal(seen.length, 80);
  assert.equal(new Set(seen).size, 80);
  assert.ok(seen.every(x => x.startsWith('ig:')));
  // fields: ask for the caption only when needed
  const f = await api(`/scan/${id}?limit=2&fields=url,text`);
  assert.deepEqual(Object.keys(f.json.content.items[0]).sort(), ['text', 'url']);
  // one item, everything, by id or by link
  const one1 = await api(`/scan/${id}?item=${encodeURIComponent('ig:3')}`);
  assert.equal(one1.json.content.item.thumb, 'https://img.example.com/3.jpg');
  assert.match(one1.json.content.item.text, /caption 3/);
  assert.equal((await api(`/scan/${id}?item=${encodeURIComponent('https://example.com/p/9')}`)).json.content.item.id, 'ig:9');
  assert.equal((await api(`/scan/${id}?item=nope`)).status, 404);
});

// ---------------------------------------------------------------- (4) precedents: the brand default, a batch's pick, followed by generation
let batch, piece;
test('a precedent through the API shows on the page, with its default and a batch pick', async () => {
  let r = await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Shawarma week', script: 'A plate of shawarma', state: 'generated' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  piece = r.json.piece; batch = piece.batch.id;
  r = await api('/precedents', { method: 'POST', body: { t: 'The logo in a picture', opts: ['No logo', 'Monogram', 'Big logo'] } });
  assert.equal(r.json.precedents[0].default, 'No logo');
  assert.equal((await api('/precedents', { method: 'POST', body: { t: 'The logo in a picture', opts: ['a', 'b'] } })).status, 409, 'no duplicate');
  assert.equal((await api('/precedents', { method: 'POST', body: { t: 'One', opts: ['only'] } })).status, 400);
  await api('/precedents', { method: 'POST', body: { ref: 'the-logo-in-a-picture', default: 'Monogram' } });
  assert.equal((await api('/precedents', { method: 'POST', body: { ref: 'the-logo-in-a-picture', default: 'Huge' } })).status, 400);
  const read = await api(`/precedents?batch=${batch}`);
  assert.deepEqual(read.json.precedents.map(p => [p.value, p.default, p.differs]), [['Monogram', 'Monogram', false]]);
  await api('/precedents', { method: 'POST', body: { batch, ref: 'the-logo-in-a-picture', value: 'Big logo' } });
  assert.equal((await api(`/precedents?batch=${batch}`)).json.precedents[0].value, 'Big logo');
  assert.equal((await api('/precedents?batch=999')).status, 404);
  const html = await page('/brand/page/precedents');
  assert.match(html, /The logo in a picture/);
  assert.match(html, /via chat \(MCP\)/);
  assert.match(await page('/brand/page/batches'), /Big logo/);
  // what is set on the page is what the chat reads
  const form = (u, o) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  await form('/brand/page/batches/pick', { batch, prec: 'the-logo-in-a-picture', o: 'No logo' });
  assert.equal((await api(`/precedents?batch=${batch}`)).json.precedents[0].value, 'No logo');
  await form('/brand/page/precedents/default', { ref: 'the-logo-in-a-picture', o: 'Big logo' });
  assert.equal((await api(`/precedents?batch=${batch}`)).json.precedents[0].default, 'Big logo');
  await api('/precedents', { method: 'POST', body: { batch, reset: true } });
  assert.equal((await api(`/precedents?batch=${batch}`)).json.precedents[0].value, 'Big logo');
});

test('generation follows the precedents: the estimate shows the line that is added, and it is free', async () => {
  const r = await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'A plate of shawarma on a table', piece: piece.id } });
  assert.equal(r.json.needs_yes, true);
  assert.deepEqual(r.json.precedents.map(p => [p.t, p.value]), [['The logo in a picture', 'Big logo']]);
  assert.match(r.json.prompt_added, /precedents, not rules.*The logo in a picture: Big logo/);
  assert.equal(one('SELECT COUNT(*) n FROM media_jobs').n, 0, 'nothing was started or paid');
});

// ---------------------------------------------------------------- (2) how a piece was made
test('a piece records how it was made, and the page shows it', async () => {
  assert.equal(piece.made, null, 'not recorded: Vetto does not guess');
  assert.match(await page('/brand/page/pieces'), /Not recorded/);
  let r = await api(`/pieces/${piece.id}/record`, { method: 'POST', body: { kind: 'adapted', source_photo: 'https://img.example.com/plate.jpg', refs: ['https://example.com/ref1'], brief: 'Warm light, the plate in the middle', route: 'Edited from the restaurant photo', model: 'nano-banana-pro' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.made.kind, 'adapted');
  assert.deepEqual(r.json.made.applied.map(a => [a.t, a.v]), [['The logo in a picture', 'Big logo']], 'the precedents followed are written with it');
  assert.equal((await api(`/pieces/${piece.id}/record`, { method: 'POST', body: { kind: 'magic' } })).status, 400);
  assert.equal((await api(`/pieces/${piece.id}`)).json.piece.made.source_photo, undefined);
  assert.equal((await api(`/pieces/${piece.id}`)).json.piece.made.src.url, 'https://img.example.com/plate.jpg');
  const html = await page('/brand/page/pieces');
  assert.match(html, /Adapted from your photo/);
  assert.match(html, /plate\.jpg/);
  assert.match(html, /The logo in a picture: Big logo/);
  assert.match(html, /Warm light/);
  assert.match(html, /via chat \(MCP\)/);
  // a later change of the batch's choice does not rewrite what it followed
  await api('/precedents', { method: 'POST', body: { ref: 'the-logo-in-a-picture', default: 'No logo' } });
  assert.equal((await api(`/pieces/${piece.id}/record`)).json.made.applied[0].v, 'Big logo');
  // a piece saved with its record in one call
  r = await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', batch: String(batch), script: 'Second', state: 'script_written', made: { kind: 'ai', brief: 'x' } } });
  assert.equal(r.json.piece.made.kind, 'ai');
  assert.match(r.json.piece.made.shows, /Generated/);
});

// ---------------------------------------------------------------- (3) identity, what Vetto knows, scan images
test('identity: a proposal shows on the page; the person\'s yes writes it into the Brand book', async () => {
  let r = await api('/identity', { method: 'POST', body: { colours: [{ name: 'Olive', hex: '#6B7A2A' }, { name: 'Cream', hex: '#F3EAD3', role: 'background' }], fonts: [{ name: 'Fraunces', use: 'display' }] } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.saved, /proposal/);
  assert.match(r.json.next, /person/);
  let html = await page('/brand/page/identity');
  assert.match(html, /Olive/);
  assert.match(html, /Proposed in the chat/);
  assert.equal(one("SELECT COUNT(*) n FROM brand_settings WHERE key = 'kit:look' AND value LIKE '%6B7A2A%'").n, 0, 'not in the Brand book without a yes');
  assert.equal((await api('/identity', { method: 'POST', body: { colours: [{ name: 'x', hex: 'red' }] } })).status, 400);
  r = await api('/identity', { method: 'POST', body: { colours: [{ name: 'Olive', hex: '#6B7A2A' }, { name: 'Cream', hex: '#F3EAD3', role: 'background' }], said_by: 'person', words: 'yes, use these' } });
  assert.match(r.json.saved, /Brand book/);
  assert.equal(r.json.brand_book.kit, 'look');
  assert.equal(one("SELECT COUNT(*) n FROM brand_settings WHERE key = 'kit:look' AND value LIKE '%6B7A2A%'").n, 1, 'the kit the pieces read');
  html = await page('/brand/page/identity');
  assert.match(html, /Olive/);
  assert.doesNotMatch(html, /Proposed in the chat/);
  assert.match(html, /from the Brand book/);
  assert.equal((await api('/identity')).json.colours.list[0][1], '#6B7A2A');
});

test('What Vetto knows is the almanac the MCP reads: a stage saved in the chat shows on the page', async () => {
  const r = await api('/stages/profile', { method: 'POST', body: { summary: 'Who it is for', body: { segments: [{ name: 'Office lunch crowd', who: 'People who eat near work', pain: 'no time' }] } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const alm = (await api('/almanac')).json;
  assert.ok(alm.cards > 0, 'the chat reads cards');
  const html = await page('/brand/page/knowledge?chapter=strategy');
  const first = alm.chapters.flatMap(c => c.cards)[0];
  assert.match(html, new RegExp(first.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 20)));
  assert.match(html, /from the test file/);
});

test('scan images: the posts a scan took show on the page with their picture', async () => {
  const html = await page('/brand/page/scan');
  assert.match(html, /img\.example\.com\/0\.jpg/);
  assert.match(html, /by a scan/);
});

test('the changes log shows what the chat wrote', async () => {
  assert.match(await page('/brand/page/changes'), /added the precedent/);
});
