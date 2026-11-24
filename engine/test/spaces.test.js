// The six spaces (lib/spaces.js, rebrand stage 1, 1 Nov 2026): every table and every page has a space, a record's
// "now" space follows its idea (save → production → post → campaign), the thread joins one idea across tables, and
// /admin/spaces.json counts the records, for Dumitru only. Read-only: nothing here changes what a page shows.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import { loginAs, addAdmin, signIn } from './people.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-spaces-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { all, one, run } = await import('../lib/db.js');
const spaces = await import('../lib/spaces.js');

let app, server, base, admin, editor;
const login = async uid => {
  const r = await loginAs(base, uid);
  return r.headers.get('set-cookie').split(';')[0];
};

before(async () => {
  app = createApp();
  server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);
  editor = await login(2);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// Every GET route the app answers, from its routers.
function routes(stack, out = []) {
  for (const l of stack) {
    if (l.route?.methods?.get) out.push(...[].concat(l.route.path));
    else if (l.handle?.stack) routes(l.handle.stack, out);
  }
  return out;
}

test('every table the engine makes has a space, and the map names no table that is not made', () => {
  const tables = all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).map(r => r.name);
  const without = tables.filter(t => !spaces.TABLE_SPACE[t]);
  assert.deepEqual(without, [], `tables with no space: add them to lib/spaces.js (BY_SPACE): ${without.join(', ')}`);
  const unknown = Object.keys(spaces.TABLE_SPACE).filter(t => !tables.includes(t));
  assert.deepEqual(unknown, [], `lib/spaces.js names tables the engine does not make: ${unknown.join(', ')}`);
  for (const s of Object.values(spaces.TABLE_SPACE)) assert.ok(spaces.SPACES[s], s);
});

test('every page has a space', () => {
  const list = [...new Set(routes((app.router || app._router).stack))].filter(r => typeof r === 'string' && !r.startsWith('/api'));
  assert.ok(list.length > 60, `found ${list.length} routes`);
  const without = list.filter(r => !spaces.pageSpace(r));
  assert.deepEqual(without, [], `pages with no space: add them to lib/spaces.js (PAGES): ${without.join(', ')}`);
});

test('a page is in the space of its question; the most specific route wins', () => {
  const cases = [['/', 'hub'], ['/welcome', 'hub'], ['/d/tee-1', 'hub'], ['/brand', 'core'], ['/characters/3', 'core'],
    ['/radar', 'lens'], ['/radar/patterns', 'lens'], ['/radar/12', 'lens'], ['/radar/shortcut', 'hub'], ['/library', 'lens'],
    ['/units', 'studio'], ['/units/4', 'studio'], ['/units/4/ad-plan', 'stage'], ['/concepts/7', 'studio'], ['/characters/put', 'studio'],
    ['/to-post', 'studio'], ['/to-post/posted', 'signal'], ['/to-post/tonight', 'signal'], ['/to-post/accounts', 'atlas'],
    ['/productions/9/file/1', 'studio'], ['/sprints/2/lab', 'signal'], ['/gates/panel', 'signal'], ['/campaigns/new', 'stage'],
    ['/connect', 'atlas'], ['/design', 'hub'], ['/radar?add=1', 'lens'], ['/batches/', 'studio']];
  for (const [p, s] of cases) assert.equal(spaces.pageSpace(p), s, p);
  assert.equal(spaces.pageSpace('/nowhere'), null);
});

test('a record moves on as its idea does: save → Studio → Signal → Stage; archived stays Lens', () => {
  const save = Number(run(`INSERT INTO radar_items (brand_id, url, author_name, title) VALUES (1, 'https://www.tiktok.com/@a/video/111', 'maker', 'a dinner video')`).lastInsertRowid);
  const row = () => one('SELECT * FROM radar_items WHERE id = ?', save);
  assert.deepEqual(spaces.spaceOf('radar_items', row()), { home: 'lens', now: 'lens' });

  const pid = Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, title, status) VALUES (1, 'upload', ?, 'Dinner, our way', 'draft')`, save).lastInsertRowid);
  const prod = () => one('SELECT * FROM productions WHERE id = ?', pid);
  assert.deepEqual(spaces.spaceOf('radar_items', row()), { home: 'lens', now: 'studio' });
  assert.deepEqual(spaces.spaceOf('productions', prod()), { home: 'studio', now: 'studio' });

  run(`INSERT INTO manual_posts (brand_id, production_id, platform, post_id, url) VALUES (1, ?, 'tiktok', '999', 'https://www.tiktok.com/@us/video/999')`, pid);
  assert.equal(spaces.spaceOf('productions', prod()).now, 'signal');
  assert.equal(spaces.spaceOf('radar_items', row()).now, 'signal');

  const cid = Number(run(`INSERT INTO campaigns (brand_id, name, proof) VALUES (1, 'Dinner, bigger', ?)`, JSON.stringify([pid])).lastInsertRowid);
  assert.equal(spaces.spaceOf('productions', prod()).now, 'stage');
  assert.equal(spaces.spaceOf('radar_items', row()).now, 'stage');

  const old = Number(run(`INSERT INTO radar_items (brand_id, url, title, status, archived_at) VALUES (1, 'https://www.tiktok.com/@b/video/222', 'old', 'archived', CURRENT_TIMESTAMP)`).lastInsertRowid);
  assert.deepEqual(spaces.spaceOf('radar_items', one('SELECT * FROM radar_items WHERE id = ?', old)), { home: 'lens', now: 'lens' });
  assert.deepEqual(spaces.spaceOf('brand_rules', {}), { home: 'core', now: 'core' });
  assert.deepEqual(spaces.spaceOf('no_such_table', {}), { home: null, now: null });

  // the thread of the same idea, from any end
  const t = spaces.threadOf('production', pid);
  assert.equal(t.save.id, save);
  assert.deepEqual(t.productions.map(p => p.id), [pid]);
  assert.equal(t.posts.length, 1);
  assert.deepEqual(t.campaigns.map(c => c.id), [cid]);
  assert.equal(spaces.threadOf('save', save).campaigns.length, 1);
  assert.equal(spaces.threadOf('campaign', cid).save.id, save);
  assert.equal(spaces.threadOf('production', 999999), null);
});

test('a batch unit is Studio until it is posted, and joins its save through its reference', () => {
  const save = Number(run(`INSERT INTO radar_items (brand_id, url, video_id, title) VALUES (1, 'https://www.tiktok.com/@c/video/333', '333', 'ref')`).lastInsertRowid);
  const bid = Number(run(`INSERT INTO board_batches (brand_id, account_id, letter, level, subject) VALUES (1, 1, 'A', 'TOFU', 'Dinner')`).lastInsertRowid);
  run(`INSERT INTO board_units (brand_id, batch_id, n, ref_link, status) VALUES (1, ?, 1, 'https://www.tiktok.com/@c/video/333?lang=en', 'scripted')`, bid);
  const unit = () => one('SELECT * FROM board_units WHERE batch_id = ? AND n = 1', bid);
  assert.deepEqual(spaces.spaceOf('board_units', unit()), { home: 'studio', now: 'studio' });
  run(`UPDATE board_units SET status = 'posted' WHERE batch_id = ? AND n = 1`, bid);
  assert.equal(spaces.spaceOf('board_units', unit()).now, 'signal');
  const t = spaces.threadOf('unit', { batch: bid, n: 1 });
  assert.equal(t.save.id, save);
  assert.deepEqual(spaces.threadOf('save', save).units.map(u => [u.batch, u.n]), [[bid, 1]]);
});

test('/admin/spaces.json counts every record by space, for a platform admin only', async () => {
  addAdmin();
  const r = await fetch(`${base}/admin/spaces.json`, { headers: { cookie: await signIn(base, 'admin') } });
  assert.equal(r.status, 200);
  const c = await r.json();
  assert.deepEqual(c.unmapped, []);
  assert.deepEqual(c.missing, []);
  assert.deepEqual(Object.keys(c.spaces), ['hub', 'core', 'lens', 'studio', 'signal', 'stage', 'atlas']);
  assert.equal(c.spaces.lens.tables.radar_items, one('SELECT COUNT(*) AS n FROM radar_items').n);
  assert.equal(c.records, Object.values(c.spaces).reduce((a, s) => a + s.records, 0));
  assert.equal((await fetch(`${base}/admin/spaces.json`, { headers: { cookie: editor } })).status, 403);
  assert.equal((await fetch(`${base}/admin/spaces.json`, { headers: { cookie: admin } })).status, 403, 'the brand owner is not a platform admin');
  assert.notEqual((await fetch(`${base}/admin/spaces.json`, { redirect: 'manual' })).status, 200);
});
