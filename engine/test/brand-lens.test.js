// Lens per brand (multi-brand plan, PR1c): the Radar's saves, tensions, studied accounts, library pins, ad suggestions,
// adaptations and remixes belong to one brand. A second brand never lists, opens, archives or deletes FeedMe's saves, the
// same link saved in two brands is two saves, and the iOS Shortcut saves into the brand its token names.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-lens-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const shelf = await import('../lib/radar-archive.js');

let server, base, T, cookie, token;
const fm = {};
const save = (brand, url, author) => Number(run(`INSERT INTO radar_items (brand_id, url, platform, author_name, analysis_status, status)
  VALUES (?, ?, 'tiktok', ?, 'done', 'analyzed')`, brand, url, author).lastInsertRowid);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('testbrand', 'Test Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ola', 'admin', 'tok-ola', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-ola')`, uid, T);
  token = 'tok-ola';
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
  fm.save = save(F, 'https://www.tiktok.com/@feedmeonly/video/7000000000000000001', 'FeedMe Only Creator');
  fm.archived = save(F, 'https://www.tiktok.com/@feedmeonly/video/7000000000000000002', 'FeedMe Archived Creator');
  withBrand(F, () => shelf.archive([fm.archived]));
  const runId = Number(run(`INSERT INTO tension_runs (brand_id, status) VALUES (?, 'done')`, F).lastInsertRowid);
  run(`INSERT INTO tensions (brand_id, run_id, label, strength) VALUES (?, ?, 'FeedMe only tension', 9)`, F, runId);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = p => fetch(`${base}/b/testbrand${p}`, { redirect: 'manual', headers: { cookie } });
const post = (p, body = {}) => fetch(`${base}/b/testbrand${p}`, { method: 'POST', redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });

test("another brand's Radar lists none of FeedMe's saves, archived ones or tensions", async () => {
  const page = await (await get('/radar')).text();
  assert.doesNotMatch(page, /FeedMe Only Creator/);
  assert.doesNotMatch(await (await get('/radar?archived=1')).text(), /FeedMe Archived Creator/);
  assert.doesNotMatch(await (await get('/radar/tensions')).text(), /FeedMe only tension/);
  withBrand(T, () => {
    assert.deepEqual(shelf.archived(), []);
    assert.equal(shelf.archivedCount(), 0);
  });
  assert.equal(withBrand(F, () => shelf.archivedCount()), 1, 'FeedMe keeps its own');
});

test("FeedMe's save is not found by its id in another brand: open, edit, archive, restore, delete", async () => {
  assert.equal((await get(`/radar/${fm.save}`)).status, 404);
  await post(`/radar/${fm.save}`, { status: 'used', territory: 'Other' });
  await post(`/radar/${fm.save}/archive`);
  await post(`/radar/${fm.archived}/restore`);
  await post(`/radar/${fm.save}/delete`);
  const s = one('SELECT * FROM radar_items WHERE id = ?', fm.save);
  assert.ok(s, 'still there');
  assert.equal(s.status, 'analyzed');
  assert.equal(one('SELECT status FROM radar_items WHERE id = ?', fm.archived).status, 'archived');
});

test('the Shortcut saves into the brand its token names; the same link in two brands is two saves', async () => {
  const url = 'https://www.tiktok.com/@feedmeonly/video/7000000000000000001';
  const r = await fetch(`${base}/api/radar`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
  const body = await r.json();
  assert.equal(body.ok, true);
  assert.equal(body.duplicate, false, "FeedMe's save of the same link is not this brand's");
  assert.notEqual(body.id, fm.save);
  assert.equal(one('SELECT brand_id FROM radar_items WHERE id = ?', body.id).brand_id, T);
  assert.deepEqual(all('SELECT brand_id FROM radar_items WHERE url = ? ORDER BY id', url).map(x => x.brand_id), [F, T]);
  assert.match(await (await get('/radar')).text(), new RegExp(`/radar/${body.id}`));
});
