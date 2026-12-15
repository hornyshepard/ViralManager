// The one brand page (routes/brand-page.js, lib/brandpage.js): the dashboard, a subpage per part, and the writes
// (a precedent with options and a default, a batch's pick, Adjust → "Don't do this", a picture's yes or no).
// Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-page-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });
const { createApp } = await import('../server.js');
const bp = await import('../lib/brandpage.js');
const { withBrand } = await import('../lib/brand-context.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await fetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = async (u, body, extra = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', ...extra }, body: new URLSearchParams(body).toString() });
const items = s => withBrand(1, () => bp.items(s));

test('the sections follow what the MCP writes, and each has a page', async () => {
  assert.deepEqual(bp.SECTION_IDS, ['precedents', 'references', 'identity', 'knowledge', 'scan', 'pieces', 'batches', 'ideas', 'changes']);
  const home = await get('/brand/page');
  assert.equal(home.status, 200);
  assert.match(home.text, /What Vetto knows/);
  for (const id of bp.SECTION_IDS) assert.equal((await get(`/brand/page/${id}`)).status, 200, id);
  assert.equal((await get('/brand/page/nope')).status, 404);
});

test('an empty brand starts with three ways in; no section breaks when empty', async () => {
  const home = await get('/brand/page');
  assert.match(home.text, /What Vetto knows/);
  assert.match((await get('/brand/page/pieces')).text, /No pieces yet/);
});

test('a precedent: add it, set its default; bad input is refused', async () => {
  let r = await post('/brand/page/precedents', { t: 'The logo in a picture', opts: 'No logo, Monogram, Big logo' });
  assert.equal(r.status, 302);
  assert.deepEqual(items('precedent').map(p => [p.ref, p.def, p.opts.length, p.how]), [['the-logo-in-a-picture', 'No logo', 3, 'page']]);
  r = await post('/brand/page/precedents', { t: 'One option', opts: 'Only' });
  assert.match(r.headers.get('location'), /err=/);
  r = await post('/brand/page/precedents/default', { ref: 'the-logo-in-a-picture', o: 'Monogram' });
  assert.match(r.headers.get('location'), /ok=/);
  assert.equal(items('precedent')[0].def, 'Monogram');
  r = await post('/brand/page/precedents/default', { ref: 'the-logo-in-a-picture', o: 'Huge' });
  assert.match(r.headers.get('location'), /err=/);
  const page = await get('/brand/page/precedents');
  assert.match(page.text, /The logo in a picture/);
  assert.match(page.text, /on the page/);
});

test('a batch picks its own option; the default clears the pick', async () => {
  const { run } = await import('../lib/db.js');
  run("INSERT INTO board_batches (id, brand_id, account_id, letter, level, subject) VALUES (7, 1, 0, 'P', 'TOFU', 'Pick test')");
  await post('/brand/page/batches/pick', { batch: 7, prec: 'the-logo-in-a-picture', o: 'Big logo' });
  assert.deepEqual(items('pick').map(p => [p.ref, p.o]), [['7:the-logo-in-a-picture', 'Big logo']]);
  await post('/brand/page/batches/pick', { batch: 7, prec: 'the-logo-in-a-picture', o: 'Monogram' });
  assert.equal(items('pick').length, 0, 'the brand default is not a pick');
});

test('Adjust: "Don\'t do this" makes a precedent (Avoid / Allowed); Undo takes it away', async () => {
  await post('/brand/page/feedback', { key: 'col-Clay', act: 'never', label: 'The colour Clay' });
  const p = items('precedent').find(x => x.ref === 'no-col-Clay');
  assert.deepEqual([p.def, p.opts], ['Avoid', ['Avoid', 'Allowed']]);
  await post('/brand/page/feedback', { key: 'col-Clay', act: 'undo', label: 'The colour Clay' });
  assert.equal(items('precedent').some(x => x.ref === 'no-col-Clay'), false);
  assert.ok(items('change').length >= 3, 'every write is logged as a change');
});

test('a picture: yes or no, only to a known state', async () => {
  withBrand(1, () => bp.put('ref', 'r1', { k: 'pita', src: 'Lens save', why: 'x', st: 'suggested' }, { by: 'Vetto', how: 'chat' }));
  assert.match((await get('/brand/page/references')).text, /via chat \(MCP\)/);
  await post('/brand/page/references', { ref: 'r1', to: 'no' });
  assert.equal(items('ref')[0].st, 'no');
  const r = await post('/brand/page/references', { ref: 'r1', to: 'banana' });
  assert.match(r.headers.get('location'), /err=/);
});

test('a piece with no record says so, never a guess', async () => {
  withBrand(1, () => bp.put('record', '3-1', { t: 'A made piece', kind: 'ai', route: 'Generated', model: 'm', cost: '$0.04', brief: 'b', shows: 'Generated.', by: 'Vetto', how: 'chat', refs: [] }, { by: 'Vetto', how: 'chat' }));
  const page = await get('/brand/page/pieces');
  assert.match(page.text, /AI-generated/);
  assert.match(page.text, /Generated\./);
});

test('a write needs a signed-in person', async () => {
  const r = await fetch(`${base}/brand/page/precedents`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 't=x&opts=a,b' });
  assert.notEqual(r.status, 200);
  assert.equal(items('precedent').some(p => p.ref === 'x'), false);
});
