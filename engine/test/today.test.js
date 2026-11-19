// The Hub card "Today's options" (lib/daily-set.js hubCard, routes/today.js, public/r16/spaces/hub.js): the card data in
// data.json, the pick (a redirect to the editor, a second pick a 400, another brand's set a 404), the admin build, and the
// card's words, run through the real hub.js with stand-in templates. Demo mode and a stubbed painter: nothing is paid.
import './as-feedme.js';
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const images = await import('../lib/images.js');
const daily = await import('../lib/daily-set.js');
const { createApp } = await import('../server.js');
const { run, one, all } = await import('../lib/db.js');
const { B } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
images.setPainter(async () => ({ bytes: PNG, mediaType: 'image/png', usd: 0.01 }));

const T = await withTestBrand(() => B());
const REMIXES = JSON.stringify(['brand', 'odd', 'audience'].map(axis => ({ axis, title: `${axis} remix`, hook: 'Stop raking wrong', twist: 'a twist', for_whom: 'small gardens' })));
let vid = 9000, server, base, editor, viewer;
const here = path.dirname(fileURLToPath(import.meta.url));

const save = () => {
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, title, why, signal, analysis, analysis_status, status)
    VALUES (?, ?, 'Rake test', 'it works', 'save', '{}', 'done', 'new')`, T, `https://www.tiktok.com/@maker/video/${++vid}`).lastInsertRowid);
  run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes) VALUES (?, ?, 'done', ?)`, T, id, REMIXES);
};
const person = (name, role) => {
  const id = Number(run('INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', name, 'editor', `tok-${name}-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', id, T, role);
  return id;
};
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const post = async (who, url, form) => {
  const r = await fetch(`${base}${url}`, { method: 'POST', redirect: 'manual', headers: { ...who, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
};
const dataOf = async who => (await (await fetch(`${base}/r16/data.json`, { headers: who })).json()).data;
// A set of three for Test Brand, covers drawn.
const makeSet = async () => { for (let i = 0; i < 3; i++) save(); const r = await withTestBrand(() => daily.build(new Date())); await r.done; return r.setId; };

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  editor = person('Edda', 'editor');
  viewer = person('Vic', 'viewer');
});
beforeEach(() => {
  for (const t of ['daily_options', 'daily_sets', 'cover_drafts', 'remix_sets', 'radar_items']) run(`DELETE FROM ${t} WHERE brand_id = ?`, T);
  run(`DELETE FROM productions WHERE brand_id = ? AND kind = 'carousel'`, T);
});
after(() => { images.setPainter(null); server.close(); });

// hub.js run with stand-in templates, the same way test/tiktok-page.test.js runs it
function hub(D) {
  let space;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const R16 = { D: { postedOn: [], accounts: [], proposals: [], ...D }, T: { empty: o => `<p>${esc(o.bold)}</p>`, chips: () => '' }, CH: {}, esc, num: n => String(n), count: String, svg: () => '', icon: () => '', SPACES: {}, css: () => {}, space: (k, cfg) => { space = cfg; } };
  vm.runInNewContext(fs.readFileSync(path.join(here, '../public/r16/spaces/hub.js'), 'utf8'), { R16, window: {}, document: {}, localStorage: { getItem: () => null, setItem() {} } });
  return space;
}

test('data.json carries today for a daily brand and null for brand 1', async () => {
  const setId = await makeSet();
  const t = (await dataOf(await login(editor))).today;
  assert.equal(t.count, 3);
  assert.equal(t.status, 'done');
  assert.equal(t.set, setId);
  assert.equal(t.picked, null);
  assert.deepEqual(t.options.map(o => o.k), [0, 1, 2]);
  assert.deepEqual(t.options.map(o => o.exploration), [false, false, true]);
  assert.match(t.options[0].href, /^\/productions\/\d+#covers$/);
  assert.ok(t.options.every(o => o.title));
  assert.equal((await dataOf(await login(1))).today, null);          // brand 1 makes no daily options
});

test('the pick posts, records shown order and redirects to the editor', async () => {
  const setId = await makeSet();
  const opts = all('SELECT * FROM daily_options WHERE set_id = ? AND brand_id = ? ORDER BY k', setId, T);
  const r = await post(await login(editor), '/today/pick', { set: setId, k: 1, why_chip: 'looks useful', why: '' });
  assert.equal(r.status, 302);
  assert.equal(r.location, `/productions/${opts[1].production_id}#covers`);
  const s = one('SELECT * FROM daily_sets WHERE id = ? AND brand_id = ?', setId, T);
  assert.deepEqual([s.picked_k, s.picked_by, s.why], [1, editor, 'looks useful']);
  const t = (await dataOf(await login(editor))).today;
  assert.equal(t.picked, 1);
  assert.deepEqual(t.chips, ['looks useful']);
  assert.deepEqual(t.options.map(o => o.k), [0, 1, 2]);              // the order the person saw, the new angle last
  assert.equal(t.options[2].exploration, true);
});

test('a typed reason wins over a ticked one, and is cut at 200', async () => {
  const setId = await makeSet();
  await post(await login(editor), '/today/pick', { set: setId, k: 0, why_chip: 'ticked', why: ` ${'x'.repeat(300)} ` });
  assert.equal(one('SELECT why FROM daily_sets WHERE id = ? AND brand_id = ?', setId, T).why, 'x'.repeat(200));
});

test('a second pick is a 400', async () => {
  const setId = await makeSet();
  const who = await login(editor);
  assert.equal((await post(who, '/today/pick', { set: setId, k: 0 })).status, 302);
  const again = await post(who, '/today/pick', { set: setId, k: 2 });
  assert.equal(again.status, 400);
  assert.match(again.text, /already made/);
  assert.equal(one('SELECT picked_k FROM daily_sets WHERE id = ? AND brand_id = ?', setId, T).picked_k, 0);
});

test('another brand\'s set id is a 404, and a viewer cannot pick', async () => {
  const setId = await makeSet();
  const other = await post(await login(1), '/today/pick', { set: setId, k: 0 });   // brand 1 does not own this set
  assert.equal(other.status, 404);
  assert.match(other.text, /does not exist/);
  assert.equal((await post(await login(editor), '/today/pick', { set: setId, k: 9 })).status, 404);
  assert.equal((await post(await login(viewer), '/today/pick', { set: setId, k: 0 })).status, 403);
  assert.equal(one('SELECT picked_k FROM daily_sets WHERE id = ? AND brand_id = ?', setId, T).picked_k, null);
});

test('Make today\'s set now is for an admin only', async () => {
  assert.equal((await post(await login(editor), '/today/build', {})).status, 403);
  const r = await post(await login(1), '/today/build', {});          // brand 1 has no daily options: said, not built
  assert.equal(r.status, 400);
  assert.match(r.text, /no daily options/);
});

test('the card text is honest when there is no set', () => {
  const D = { today: { count: 3, day: '2026-11-20', set: null, status: 'none', note: 'No set yet today. It is made at 06:00.', options: [], picked: null, chips: [] } };
  const s = hub(D);
  assert.ok(s.sections.find(x => x.id === 'today').blocks.includes('today'));
  const b = s.blocks.today;
  assert.equal(b.title, 'Today\'s 3 options');
  const out = b.render();
  assert.match(out, /No set yet today\. It is made at 06:00\./);
  assert.doesNotMatch(out, /<form/);
  assert.equal(hub({ today: null }).blocks.today, undefined);        // brand 1: no card
});

test('the card shows tiles with a form each, the new angle, the flag, the why chips; then the pick', async () => {
  const setId = await makeSet();
  const D = { today: (await dataOf(await login(editor))).today };
  D.today.options[0].flag = 'Check before posting: slide 2 <b>x</b>';
  D.today.chips = ['too loud'];
  const out = hub(D).blocks.today.render();
  assert.equal((out.match(/<form method="post" action="\/today\/pick">/g) || []).length, 3);
  assert.equal((out.match(/Pick this<\/button>/g) || []).length, 3);
  assert.equal((out.match(/New angle<\/em>/g) || []).length, 1);
  assert.match(out, new RegExp(`name="set" value="${setId}"`));
  assert.match(out, /name="why" maxlength="200"/);
  assert.equal((out.match(/<input type="radio" name="why_chip" value="too loud">/g) || []).length, 3);
  assert.match(out, /Check before posting: slide 2 &lt;b&gt;x&lt;\/b&gt;/);   // escaped
  // one save only: the honest partial line
  const partial = hub({ today: { ...D.today, status: 'partial', note: '1 of 3 options: only 1 save is ready.', options: D.today.options.slice(0, 1) } }).blocks.today.render();
  assert.match(partial, /1 of 3 options: only 1 save is ready\./);
  // after the pick: no form, "Picked: <title>" and the editor link
  await post(await login(editor), '/today/pick', { set: setId, k: 2 });
  const done = (await dataOf(await login(editor))).today;
  const after = hub({ today: done }).blocks.today.render();
  assert.ok(after.includes(`Picked: ${done.options[2].title.replace(/'/g, '&#39;')}</b>`));
  assert.match(after, /href="\/productions\/\d+#covers"/);
  assert.doesNotMatch(after, /<form/);
});

test('hubCard says why when a set came out short or failed', async () => {
  save();
  const r = await withTestBrand(() => daily.build(new Date()));
  await r.done;
  const t = (await dataOf(await login(editor))).today;
  assert.equal(t.status, 'partial');
  assert.equal(t.note, '1 of 3 options: only 1 save is ready.');
  run(`DELETE FROM daily_options WHERE brand_id = ?`, T);
  run(`UPDATE daily_sets SET status = 'error', error = '0 saves are ready.' WHERE brand_id = ?`, T);
  assert.equal((await dataOf(await login(editor))).today.note, 'Today\'s set could not be made: 0 saves are ready.');
});

test('the brand prefix rewrites a form action to /today/pick (public/fx/brand-path.js)', () => {
  const listeners = {};
  const meta = { content: '/b/test-brand', dataset: { skip: '^/(login|files|static)' } };
  const form = { attrs: { action: '/today/pick' }, getAttribute(a) { return this.attrs[a]; }, setAttribute(a, v) { this.attrs[a] = v; } };
  const win = { addEventListener: (t, f) => { (listeners[t] ||= []).push(f); }, fetch() {}, location: { pathname: '/', origin: 'http://x', href: 'http://x/' } };
  vm.runInNewContext(fs.readFileSync(path.join(here, '../public/fx/brand-path.js'), 'utf8'), {
    ...win, window: win, document: { querySelector: () => meta }, XMLHttpRequest: { prototype: { open() {} } }, URL,
  });
  for (const f of listeners.submit) f({ target: form, submitter: null });
  assert.equal(form.attrs.action, '/b/test-brand/today/pick');
});
