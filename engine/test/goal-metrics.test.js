// What a brand's goal counts (lib/goal-metrics.js, 25 Nov 2026): the team picks one of the numbers Vetto reads
// (downloads, sign-ups, store visits, vouchers, new followers, link taps, TikTok views) or names its own and types the
// total. Each metric reads its own progress, only from the brand's rows; nothing come in yet is null, never 0.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-goal-metrics-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const { METRICS, progressOf } = await import('../lib/goal-metrics.js');
const { SCHEMA } = await import('../lib/brand-kit.js');
const downloads = await import('../lib/downloads.js');
const { withBrand } = await import('../lib/brand-context.js');

let server, base, T, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('metricbrand', 'Metric Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ola', 'admin', 'tok-ola', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-ola')`, uid, T);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const data = async () => (await (await fetch(`${base}/b/metricbrand/r16/data.json`, { headers: { cookie } })).json()).data;
const postJson = async (p, body) => {
  const r = await fetch(`${base}/b/metricbrand${p}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
// The goal's number is typed on the goal's page (/downloads, lib/goal-page.js), the one place in the app (M11, 9 Dec 2026)
const typeOnGoalPage = async fields => {
  const r = await fetch(`${base}/b/metricbrand/downloads`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
  return { status: r.status, location: r.headers.get('location') || '', text: r.status === 400 ? await r.text() : '' };
};
const goal = (metric, extra = {}) => ({ metric, target: 100, from: '2026-11-01', until: '2026-11-30', ...extra });
const at = { brandId: 0, today: '2026-11-20' };

test("the kit's goal metrics are the same list as lib/goal-metrics.js", () => {
  assert.deepEqual([...SCHEMA.goal.target.fields.metric.values].sort(), Object.keys(METRICS).sort());
});

test('each metric reads its own progress, only from the brand; nothing in yet is null', () => {
  at.brandId = T;
  for (const k of Object.keys(METRICS)) if (k !== 'views') assert.equal(progressOf(goal(k), at), null, `${k} starts unknown`);
  assert.equal(progressOf(goal('views'), at), null, 'no TikTok: views unknown');

  // daily columns: summed over the goal's days, not FeedMe's, not after today
  run(`INSERT INTO daily_downloads (brand_id, day, downloads, signups, store_visits, vouchers) VALUES (?, '2026-11-02', 10, 3, 50, 1), (?, '2026-11-05', 20, 4, 70, 0), (?, '2026-11-25', 99, 99, 99, 99), (?, '2026-10-30', 7, 7, 7, 7)`, T, T, T, T);
  run(`INSERT INTO daily_downloads (brand_id, day, downloads, signups) VALUES (?, '2026-11-03', 500, 500)`, F);
  assert.deepEqual(['downloads', 'signups', 'store_visits', 'vouchers'].map(k => progressOf(goal(k), at)), [30, 7, 120, 1]);

  // new followers: per account, the last count minus the one before the first day
  run(`INSERT INTO account_days (brand_id, account_id, day, followers) VALUES (?, 1, '2026-10-31', 100), (?, 1, '2026-11-10', 130), (?, 2, '2026-11-03', 40), (?, 2, '2026-11-18', 55)`, T, T, T, T);
  run(`INSERT INTO account_days (brand_id, account_id, day, followers) VALUES (?, 9, '2026-11-10', 9000)`, F);
  assert.equal(progressOf(goal('followers'), at), 30 + 15);

  // link taps: the brand's clicks in the range; with no tracked link, unknown
  const link = Number(run(`INSERT INTO tracked_links (brand_id, code, kind) VALUES (?, 'mb1', 'bio')`, T).lastInsertRowid);
  run(`INSERT INTO link_clicks (brand_id, link_id, day) VALUES (?, ?, '2026-11-04'), (?, ?, '2026-11-06'), (?, ?, '2026-10-20')`, T, link, T, link, T, link);
  assert.equal(progressOf(goal('link_taps'), at), 2);

  // a goal of the brand's own: the latest total typed in the range
  run(`INSERT INTO goal_days (brand_id, day, value) VALUES (?, '2026-11-08', 12), (?, '2026-11-15', 31), (?, '2026-12-02', 80)`, T, T, T);
  assert.equal(progressOf(goal('custom'), at), 31);
});

test('a goal of your own needs a name; its words come from it, and Downloads stays off', async () => {
  let r = await postJson('/signal/goal.json', { metric: 'custom', value: '200', until: '2099-12-31' });
  assert.equal(r.status, 400);
  assert.match(r.error, /Name what the goal counts/);
  r = await postJson('/signal/goal.json', { metric: 'likes', value: '200', until: '2099-12-31' });
  assert.match(r.error, /Pick what the goal counts/);
  r = await postJson('/signal/goal.json', { metric: 'custom', name: 'newsletter sign-ups', value: '200', until: '2099-12-31' });
  assert.equal(r.status, 200);
  assert.deepEqual([r.goal.metric, r.goal.label, r.goal.unit, r.goal.daily], ['custom', 'Newsletter sign-ups', 'newsletter sign-ups', false]);
  const d = await data();
  assert.deepEqual([d.metrics.goalMetric, d.metrics.goalLabel, d.metrics.goal, d.metrics.goalDaily], ['custom', 'Newsletter sign-ups', 200, false]);
  assert.notEqual(d.brand.capabilities.downloads, true, 'a goal not typed on Downloads does not turn that page on');
  assert.deepEqual(d.goalMetrics.map(m => m.key), Object.keys(METRICS));

  // the team types the total on the goal's page, named after the goal; Signal's form refuses it and says where
  const refused = await postJson('/signal/numbers.json', { goal: '42' });
  assert.equal(refused.status, 400);
  assert.match(refused.error, /typed on its own page now: Newsletter sign-ups/);
  assert.equal((await typeOnGoalPage({ value: '42' })).status, 302);
  const after = await data();
  assert.deepEqual([after.metrics.progress, after.tonight.goal], [42, 42]);
});

test('followers as the goal: read by Vetto, nothing to type for it, and Signal says where it comes from (the Now card left in M10)', async () => {
  const r = await postJson('/signal/goal.json', { metric: 'followers', value: '1000', until: '2099-12-31' });
  assert.equal(r.status, 200);
  assert.deepEqual([r.goal.metric, r.goal.label, r.goal.unit], ['followers', 'New followers', 'new followers']);
  assert.equal((await postJson('/signal/numbers.json', { goal: '5' })).status, 400, 'only a goal of your own is typed');
  const { goalOf } = await import('../lib/next.js');
  const g = await withBrand(T, () => goalOf());
  assert.deepEqual([g.kind, g.daily, g.missing], ['followers', false, []]);
  assert.ok(g.daysLeft > 0);
  const { liveData } = await import('../lib/r16-data.js');
  const gm = withBrand(T, () => liveData({ brandId: T })).goalMetrics.find(m => m.key === 'followers');
  assert.match(gm.from, /followers typed per account/);
  assert.doesNotMatch(gm.from, /from the numbers typed on Downloads/);
});

test('a daily goal other than downloads sums its own column on Downloads', async () => {
  await postJson('/signal/goal.json', { metric: 'signups', value: '50', until: '2099-12-31', from: '2026-11-01' });
  const s = withBrand(T, () => downloads.summary({ now: new Date(2026, 10, 20, 12) }));
  assert.deepEqual([s.total, s.unit], [3 + 4 + 99, 'sign-ups'], 'the days typed from 1 Nov on, not 30 Oct');
  assert.equal(withBrand(F, () => downloads.goalOf()).target, 1500, 'FeedMe keeps its downloads goal');
});

// The pages (public/r16) under node, as test/brand-goal.test.js runs them
const r16 = f => fs.readFileSync(path.join(import.meta.dirname, '..', 'public/r16/spaces', f), 'utf8');
const stub = name => new Proxy(function () {}, { get: (_, k) => stub(`${name}.${String(k)}`), apply: (_, __, a) => `<<${name}(${JSON.stringify(a)})>>` });
function page(file, D) {
  let def;
  const base0 = { D, FULL: false, T: stub('T'), CH: stub('CH'), esc: s => String(s ?? ''), num: n => Number(n).toLocaleString('en-GB'), count: n => `<b>${n}</b>`,
    svg: n => `<svg ${n}>`, icon: n => `<i ${n}>`, space: (_, d) => { def = d; }, bus: stub('bus'), css() {}, SPACES: new Proxy({}, { get: () => ({ name: 'Space' }) }) };
  const R16 = new Proxy(base0, { get: (t, k) => (k in t ? t[k] : stub(`R16.${String(k)}`)) });
  new Function('R16', 'window', 'document', 'localStorage', 'matchMedia', r16(file))(R16, {}, { body: { classList: { contains: () => false } } }, { getItem: () => null, setItem() {} }, () => ({ matches: false }));
  const ctx = { state: {}, save() {}, rerender() {}, go() {}, open() {} }, out = [];
  for (const b of Object.values(def.blocks)) for (const f of [b.title, b.sub, b.render]) out.push(typeof f === 'function' ? f(ctx) : f);
  out.push(def.fact(), def.status(), def.figures(), def.suggest, def.ask.map(a => a.slice(1)));
  return { def, text: JSON.stringify(out) };
}

test('Signal and Hub with a goal of your own: its name and number, a Goal tab, the choices in the form', async () => {
  await postJson('/signal/goal.json', { metric: 'custom', name: 'newsletter sign-ups', value: '200', until: '2099-12-31' });
  await typeOnGoalPage({ value: '42' });
  const D = await data();
  const signal = page('signal.js', D), hub = page('hub.js', D);
  assert.deepEqual(signal.def.tabs.find(t => t[0] === 'Goal')?.[1], ['gauge', 'pace', 'goalset']);
  assert.match(signal.text, /42 of 200 newsletter sign-ups/);
  assert.match(signal.text, /158 newsletter sign-ups to go/);
  assert.match(signal.text, /<option value=\\"custom\\" selected>Your own<\/option>/);
  assert.match(signal.text, /<option value=\\"followers\\">New followers<\/option>/);
  assert.match(signal.text, /Newsletter sign-ups so far/, 'tonight says where it stands');
  assert.match(signal.text, /href=\\"\/downloads#type\\">Type it on Newsletter sign-ups/, 'and links to the one place to type it');
  assert.match(hub.text, /42 of 200 newsletter sign-ups/);
  for (const { text } of [signal, hub]) assert.doesNotMatch(text, /1,500|downloads to go|downloads typed ·/);
});

// The goal's number by hand from Claude (the audit of 8 Dec 2026): /api/v1/goal/number reads and writes the same store
// as Signal, with the source "hand" and the person's name.
const api = async (method, p, body) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: 'Bearer m-ola', 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json();
  return { status: r.status, ...(j.data || j) };
};

test('the goal number through the API: a goal of your own takes its total, in the same place as Signal', async () => {
  const day = withBrand(T, () => downloads.todayOf());
  const read = await api('GET', '/goal/number');
  assert.deepEqual([read.day, read.typed, read.value, read.by, read.source], [day, 'total', 42, 'Ola', 'hand'], 'what Signal typed, read back');
  const typed = await api('POST', '/goal/number', { value: 57 });
  assert.deepEqual([typed.value, typed.by, typed.source, typed.progress], [57, 'Ola', 'hand', 57]);
  assert.equal((await data()).tonight.goal, 57, 'Signal reads the number typed from Claude');
  const later = await api('POST', '/goal/number', { value: 1, day: '2099-01-01' });
  assert.equal(later.status, 400);
  assert.match(later.error, /not happened yet/);
});

test('the goal number of a daily goal is the day\'s count; a goal Vetto reads by itself is not typed', async () => {
  await postJson('/signal/goal.json', { metric: 'vouchers', value: '30', until: '2099-12-31' });
  const typed = await api('POST', '/goal/number', { value: 9 });
  assert.deepEqual([typed.typed, typed.value, typed.source, typed.by], ['day', 9, 'hand', 'Ola']);
  const day = withBrand(T, () => downloads.todayOf());
  assert.equal(withBrand(T, () => downloads.get(day)).vouchers, 9, 'in daily_downloads, as Signal and Downloads keep it');
  await postJson('/signal/goal.json', { metric: 'followers', value: '300', until: '2099-12-31' });
  const no = await api('POST', '/goal/number', { value: 5 });
  assert.equal(no.status, 400);
  assert.match(no.error, /New followers is not typed by hand/);
  assert.equal((await api('GET', '/goal/number')).typed, null);
});

test('Signal asks for the brand\'s own goal metric tonight, never downloads for a goal that is not downloads', async () => {
  const tonight = async () => { const D = await data(); const p = page('signal.js', D); return JSON.stringify(p.def.blocks.tonight.render({ state: {} })) + JSON.stringify(p.def.blocks.routine.render({ state: {} })); };
  // a café whose goal is orders a week: its total so far, no App Store downloads
  await postJson('/signal/goal.json', { metric: 'custom', name: 'orders a week', value: '40', until: '2099-12-31' });
  let t = await tonight();
  assert.match(t, /Orders a week so far/);
  assert.match(t, /Type orders a week so far/);
  assert.doesNotMatch(t, /Downloads in the|App Store Connect|data-sig-in=\\"downloads\\"/);
  assert.match(t, /Type it on Orders a week/);
  // a daily goal that is not downloads: its count of today, typed on the goal's page (named Sign-ups), shown on Signal
  await postJson('/signal/goal.json', { metric: 'signups', value: '50', until: '2099-12-31' });
  assert.equal((await postJson('/signal/numbers.json', { daily: '6' })).status, 400, 'Signal no longer types the goal');
  assert.equal((await typeOnGoalPage({ value: '6' })).status, 302);
  t = await tonight();
  assert.match(t, /Sign-ups today/);
  assert.match(t, /6 today/);
  assert.doesNotMatch(t, /data-sig-in=\\"daily\\"/);
  assert.doesNotMatch(t, /Downloads in the/);
  // a downloads goal asks for downloads
  await postJson('/signal/goal.json', { metric: 'downloads', value: '1500', until: '2099-12-31' });
  t = await tonight();
  assert.match(t, /Downloads in the Metric Brand app/);
  assert.match(t, /Type the downloads from App Store Connect/);
});
