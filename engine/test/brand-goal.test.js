// Each brand's own goal (lib/downloads.js saveGoal, POST /signal/goal.json, 25 Nov 2026): a new brand starts with no
// goal, never FeedMe's 1,500 by 31 Oct; the team sets its own number and last day on Signal, and FeedMe's stays as it is.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-goal-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const downloads = await import('../lib/downloads.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');

let server, base, T, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('goalbrand', 'Goal Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ola', 'admin', 'tok-ola', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-ola')`, uid, T);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const data = async () => (await (await fetch(`${base}/b/goalbrand/r16/data.json`, { headers: { cookie } })).json()).data;
const setGoal = async body => {
  const r = await fetch(`${base}/b/goalbrand/signal/goal.json`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const feedme = () => withBrand(F, () => downloads.goalOf());

test("a new brand has no goal: not FeedMe's 1,500 by 31 Oct", async () => {
  const d = await data();
  assert.equal(d.metrics.goal, null);
  assert.equal(d.metrics.goalDay, null);
  assert.equal(withBrand(T, () => downloads.goalOf()), null);
  assert.equal(feedme().target, 1500, 'FeedMe keeps its own');
});

test('the team sets the brand its own goal on Signal; FeedMe keeps 1,500', async () => {
  const r = await setGoal({ value: '2,000', until: '2099-12-31' });
  assert.equal(r.status, 200);
  assert.equal(r.goal.target, 2000);
  assert.equal(r.goal.until, '2099-12-31');
  assert.equal(r.goal.label, 'Goal Brand downloads');
  const d = await data();
  assert.deepEqual([d.metrics.goal, d.metrics.goalDay, d.metrics.goalFrom], [2000, '2099-12-31', r.goal.from]);
  assert.equal(d.brand.capabilities.downloads, true, 'its downloads are typed on the Downloads page');
  assert.deepEqual([feedme().target, feedme().until], [1500, '2026-10-31']);
});

test('what cannot be a goal: no number, 0, a day gone, a day that does not exist', async () => {
  for (const [body, words] of [[{ until: '2099-12-31' }, /whole number/], [{ value: '0', until: '2099-12-31' }, /whole number/],
    [{ value: '10', until: '2020-01-01' }, /has passed/], [{ value: '10', until: '2099-02-30' }, /last day/]]) {
    const r = await setGoal(body);
    assert.equal(r.status, 400);
    assert.match(r.error, words);
  }
  assert.equal((await data()).metrics.goal, 2000, 'the goal before stays');
});

test('a goal still running keeps its first day when changed; one that ended starts again today', () => {
  const save = (value, until, now) => downloads.saveGoal({ value, until }, { brandId: T, now });
  assert.equal(save(100, '2026-12-31', new Date(2026, 10, 10, 12)).from, '2026-11-10');
  assert.equal(save(200, '2026-12-31', new Date(2026, 10, 20, 12)).from, '2026-11-10');
  assert.equal(save(50, '2027-01-31', new Date(2027, 0, 5, 12)).from, '2027-01-05');
  assert.equal(getBrandContext(F).goal.target.value, 1500);
});

test('the goal can be removed: the brand has none again, FeedMe keeps its own', async () => {
  const r = await setGoal({ clear: true });
  assert.deepEqual([r.status, r.goal], [200, null]);
  assert.equal((await data()).metrics.goal, null);
  assert.equal(feedme().target, 1500);
});

// The pages (public/r16): Signal and Hub run under node for a brand with no goal, as the parity test runs them. No
// "1,500" and no "31 Oct" anywhere; Signal offers the goal block next to the hero, Hub sends the team there.
const r16 = f => fs.readFileSync(path.join(import.meta.dirname, '..', 'public/r16/spaces', f), 'utf8');
const stub = name => new Proxy(function () {}, { get: (_, k) => stub(`${name}.${String(k)}`), apply: (_, __, a) => `<<${name}(${JSON.stringify(a)})>>` });
function page(file, D) {
  let def;
  const base = { D, FULL: false, T: stub('T'), CH: stub('CH'), esc: s => String(s ?? ''), num: n => Number(n).toLocaleString('en-GB'), count: n => `<b>${n}</b>`,
    svg: n => `<svg ${n}>`, icon: n => `<i ${n}>`, space: (_, d) => { def = d; }, bus: stub('bus'), css() {}, SPACES: new Proxy({}, { get: () => ({ name: 'Space' }) }) };
  const R16 = new Proxy(base, { get: (t, k) => (k in t ? t[k] : stub(`R16.${String(k)}`)) });
  new Function('R16', 'window', 'document', 'localStorage', 'matchMedia', r16(file))(R16, {}, { body: { classList: { contains: () => false } } }, { getItem: () => null, setItem() {} }, () => ({ matches: false }));
  const ctx = { state: {}, save() {}, rerender() {}, go() {}, open() {} }, out = [];
  for (const b of Object.values(def.blocks)) for (const f of [b.title, b.sub, b.render]) out.push(typeof f === 'function' ? f(ctx) : f);
  out.push(def.fact(), def.status(), def.figures(), def.suggest, def.ask.map(a => a.slice(1)));
  return { def, text: JSON.stringify(out) };
}

test('Signal and Hub with no goal: never 1,500 or 31 Oct, and a way to set it', async () => {
  const D = await data();
  assert.equal(D.metrics.goal, null);
  const signal = page('signal.js', D), hub = page('hub.js', D);
  for (const { text } of [signal, hub]) {
    assert.doesNotMatch(text, /1,500|1500|31 Oct|2026-10-31/);
    assert.match(text, /no goal yet|No goal set yet|No goal yet/);
  }
  assert.deepEqual(signal.def.sections[0].blocks, ['back', 'hero', 'goalset', 'kpis']);
  assert.match(signal.text, /Set the goal/);
  assert.match(hub.text, /Set it on Signal/);
});

test("the table counts on the pages are the brand's own: FeedMe's rows never show on a new brand", async () => {
  run(`INSERT INTO daily_downloads (brand_id, day, downloads) VALUES (?, '2026-10-02', 40)`, F);
  const d = await data();
  assert.equal(d.tables.daily_downloads, 0);
  assert.equal(d.tables.metric_snapshots, 0);
  assert.equal(d.tables.manual_posts, 0);
  assert.equal(d.tables.hand_posts, 0);
  assert.ok(d.tables.users >= 1, 'a shared table still counts all its rows');
  run(`INSERT INTO daily_downloads (brand_id, day, downloads) VALUES (?, '2026-11-02', 5)`, T);
  assert.equal((await data()).tables.daily_downloads, 1);
});
