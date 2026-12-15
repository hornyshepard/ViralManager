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

// ---------------------------------------------------------------- what a person removes on the page, the MCP honours
const remove = async (key, act = 'removed') => fetch(`${base}/brand/page/feedback`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ key, act, label: key }).toString() });
const cardIds = j => j.chapters.flatMap(c => c.cards.map(x => x.id));

test('a removed almanac card does not come back from vetto_almanac; the answer counts it; Undo restores it', async () => {
  const before = (await api('/almanac')).json;
  const id = cardIds(before)[0];
  assert.ok(id, 'there is a card');
  assert.equal(before.hidden_removed, 0);
  await remove(`kn${id}`);
  const after = (await api('/almanac')).json;
  assert.ok(!cardIds(after).includes(id), 'not in the chapters');
  assert.equal(after.cards, before.cards - 1);
  assert.equal(after.hidden_removed, 1);
  assert.match(after.vetto_hidden, /1 almanac card was hidden because the person removed it/);
  const one1 = await api(`/almanac?id=${encodeURIComponent(id)}`);
  assert.equal(one1.status, 404);
  assert.match(one1.json.error, /removed by the person/);
  const title = before.chapters.flatMap(c => c.cards).find(c => c.id === id).title;
  assert.ok(!(await api(`/almanac?q=${encodeURIComponent(title)}`)).json.cards.some(c => c.id === id), 'not found by a question either');
  // the stages read the almanac too
  assert.ok(!JSON.stringify((await api('/stages/profile/method')).json || {}).includes(`"id":"${id}"`) , 'not in the stage method');
  // the page keeps the card, marked removed, with a way back; the page's own count leaves it out
  assert.match(await page(`/brand/page/knowledge?chapter=${id.split('.')[0]}`), /Removed\. Vetto stops using it/);
  // a stage saved again (same card id) does not bring it back
  await api('/stages/profile', { method: 'POST', body: { summary: 'Who it is for, again', body: { segments: [{ name: 'Office lunch crowd', who: 'People who eat near work', pain: 'no time' }] } } });
  assert.ok(!cardIds((await api('/almanac')).json).includes(id), 'still hidden after a new save');
  // Undo on the page: it is back
  await remove(`kn${id}`, 'undo');
  const back = (await api('/almanac')).json;
  assert.ok(cardIds(back).includes(id));
  assert.equal(back.hidden_removed, 0);
  assert.equal(back.vetto_hidden, undefined);
});

test('a removed scan image does not come back from vetto_scan (list, item, full) nor from vetto_references', async () => {
  const scanId = one("SELECT id FROM brand_scans WHERE brand_id = 1 AND status = 'done' ORDER BY id DESC").id;
  // a picture the person picked before is offered again as a reference, by its link
  const pick = await api('/references/picks', { method: 'POST', body: { purpose: 'brief', card_id: 'sababa-ig-3', source: 'lens', url: 'https://example.com/p/3', thumb: 'https://img.example.com/3.jpg', verdict: 'yes', said_by: 'person', reason: 'warm' } });
  assert.equal(pick.status, 200, JSON.stringify(pick.json));
  const offered = id => api('/references?sources=picked&limit=12').then(r => r.json.cards.some(c => c.url === 'https://example.com/p/3'));
  assert.equal(await offered(), true, 'offered before the removal');
  const total = (await api(`/scan/${scanId}`)).json.content.total;
  assert.equal((await api(`/scan/${scanId}`)).json.hidden_removed, 0);
  await remove('scig:3');
  const list = (await api(`/scan/${scanId}?limit=100`)).json;
  assert.equal(list.content.total, total - 1);
  assert.ok(!list.content.items.some(i => i.id === 'ig:3'));
  assert.equal(list.hidden_removed, 1);
  assert.match(list.vetto_hidden, /1 scan image was hidden because the person removed it/);
  assert.equal((await api(`/scan/${scanId}?item=${encodeURIComponent('ig:3')}`)).status, 404);
  assert.equal((await api(`/scan/${scanId}?item=${encodeURIComponent('https://example.com/p/3')}`)).status, 404);
  const whole = (await api(`/scan/${scanId}?full=1`)).json;
  assert.ok(!whole.scan.bundle.content.some(c => c.id === 'ig:3'), 'the whole bundle leaves it out too');
  const refs = (await api('/references?sources=picked&limit=12')).json;
  assert.equal(refs.cards.some(c => c.url === 'https://example.com/p/3'), false, 'not offered as a reference');
  assert.equal(refs.hidden_removed, 1);
  assert.match(refs.vetto_hidden, /1 picture was hidden/);
  // the page still lists it, removed, with Undo
  assert.match(await page('/brand/page/scan'), /Removed\. Vetto stops using it/);
  // a newer scan with the same image (same id) does not bring it back
  run(`INSERT INTO brand_scans (brand_id, input, status, bundle) VALUES (1, 'sababa.example', 'done', ?)`, JSON.stringify({ content: [{ id: 'ig:3', platform: 'instagram', kind: 'post', url: 'https://example.com/p/3', thumb: 'https://img.example.com/3.jpg' }, { id: 'ig:900', platform: 'instagram', kind: 'post', url: 'https://example.com/p/900' }], evidence: [], scorecard: [], unknowns: [] }));
  const newer = one("SELECT id FROM brand_scans WHERE brand_id = 1 AND status = 'done' ORDER BY id DESC").id;
  const n = (await api(`/scan/${newer}`)).json;
  assert.deepEqual(n.content.items.map(i => i.id), ['ig:900']);
  // Undo on the page restores it everywhere
  await remove('scig:3', 'undo');
  assert.equal((await api(`/scan/${scanId}`)).json.content.total, total);
  assert.equal(await offered(), true);
});

test('a "Keep" or "Don’t do this" is not a removal', async () => {
  const id = cardIds((await api('/almanac')).json)[0];
  await remove(`kn${id}`, 'kept');
  assert.ok(cardIds((await api('/almanac')).json).includes(id));
  await remove(`kn${id}`, 'undo');
});

// ---------------------------------------------------------------- the page does not promise what nothing writes
test('suggested pictures and "learned from picks" are hidden until something writes them', async () => {
  withBrand(1, () => {
    bp.put('ref', 'sug1', { k: 'pita', src: 'Lens save', why: 'Suggested one', st: 'suggested' }, { by: 'Vetto', how: 'chat' });
    bp.put('precedent', 'learned-x', { t: 'Learned thing', opts: ['A', 'B'], def: 'A', strength: 'Learned', why: 'from picks' }, { by: 'Vetto', how: 'chat' });
  });
  const dash = await page('/brand/page'), refs = await page('/brand/page/references'), precs = await page('/brand/page/precedents');
  assert.doesNotMatch(refs, /Suggested one/);
  assert.doesNotMatch(refs + dash, />Suggested </);
  assert.doesNotMatch(dash, /waiting for a yes or a no|learned from picks|Keep it, or not/);
  assert.doesNotMatch(precs, /Learned from picks/);
  assert.match(precs, /Learned thing/, 'the precedent itself stays; only the promise is hidden');
  // when a writer exists the flag brings them back
  bp.HAS_WRITER.suggestedPictures = bp.HAS_WRITER.learnedPrecedents = true;
  try {
    assert.match(await page('/brand/page/references?state=suggested'), /Suggested one/);
    assert.match(await page('/brand/page/precedents'), /Learned from picks/);
    assert.match(await page('/brand/page'), /waiting for a yes or a no/);
  } finally { bp.HAS_WRITER.suggestedPictures = bp.HAS_WRITER.learnedPrecedents = false; }
});
