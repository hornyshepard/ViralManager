// Money per brand (phase 3, PR D; decision of 7 Dec 2026): the standing yes, a daily sum the owner or an approver gives
// for paid work that starts by itself (lib/standing.js), 0 USD a day until set; the ads cap, the brand's second cap,
// with the month's ad spend (lib/spend.js); a Shortcut save held outside the standing yes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-standing-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { withBrand } = await import('../lib/brand-context.js');
const { setPassword } = await import('../lib/auth.js');
const { modes } = await import('../lib/config.js');
const standing = await import('../lib/standing.js');
const spend = await import('../lib/spend.js');

let server, base, T;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const get = (who, url) => fetch(`${base}/b/testbrand${url}`, { redirect: 'manual', headers: { cookie: cookies[who] } }).then(async r => ({ status: r.status, text: await r.text() }));
const post = (who, url, form = {}) => fetch(`${base}/b/testbrand${url}`, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
const inBrand = fn => withBrand({ id: T, slug: 'testbrand', name: 'Test Brand' }, fn);

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['owner', 'editor']) {
    const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'member', ?, CURRENT_TIMESTAMP)`, `Money ${role}`, `tok-money-${role}`).lastInsertRowid);
    run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, role, `m-money-${role}`);
    await setPassword(uid, 'test-password-only');
    cookies[role] = await login(uid);
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a brand starts at 0 a day: nothing paid starts by itself; inside a yes it takes from the day, never past it', () => inBrand(() => {
  assert.equal(standing.perDay(), 0);
  assert.match(standing.take('remix', 0.05, { real: true }), /no standing yes/);
  assert.equal(standing.take('remix', 0.05, { real: false }), null, 'a demo call is not paid, so it is not held');
  assert.equal(standing.spentToday(), 0);
  standing.give(0.10, { userId: 1, words: 'Da, până la 10 cenți' });
  assert.equal(standing.take('remix', 0.05, { real: true, refId: 7 }), null);
  assert.equal(standing.take('save', 0.05, { real: true }), null);
  assert.match(standing.take('daily_set', 0.01, { real: true }), /used: 0\.10 of 0\.10/);
  assert.equal(Math.round(standing.spentToday() * 100), 10);
  const y = standing.current();
  assert.equal(y.words, 'Da, până la 10 cenți');
  assert.equal(y.given_by, 1);
  assert.throws(() => standing.give(51), /at most 50 USD a day/);
  standing.give(0, { userId: 1 });
  assert.equal(standing.perDay(), 0);
  assert.equal(standing.history().filter(h => h.ended_at).length, 1, 'a new yes ends the old one, which stays');
}));

test('the Spend page: the owner or a named approver gives the standing yes, with their words; an editor alone does not', async () => {
  assert.equal((await post('editor', '/stage/spend/standing', { usd_per_day: '2' })).status, 403);
  const r = await post('owner', '/stage/spend/standing', { usd_per_day: '1.5', words: 'Yes, up to 1.50 a day' });
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /Standing yes saved: up to \$1\.50 a day/);
  const p = await get('owner', '/stage/spend');
  assert.match(p.text, /Standing yes for automatic work/);
  assert.match(p.text, /\$1\.50 a day, given by Money owner[\s\S]*?“Yes, up to 1\.50 a day”/);
  assert.doesNotMatch((await get('editor', '/stage/spend')).text, /Save the standing yes/);
});

test('the ads cap: set by the owner, ad spend counted in the month apart from generation, and a launch past it stops', async () => {
  assert.equal((await post('owner', '/stage/spend', { cap: '', warn_percent: '80', trend_cap: '', ads_cap: '100' })).status, 302);
  inBrand(() => {
    assert.equal(spend.adsCap(), 100);
    const e = Number(run(`INSERT INTO experiments (brand_id, name) VALUES (?, 'Ads test')`, T).lastInsertRowid);
    const arm = Number(run(`INSERT INTO experiment_arms (brand_id, experiment_id, label, kind) VALUES (?, ?, 'A', 'ad')`, T, e).lastInsertRowid);
    const org = Number(run(`INSERT INTO experiment_arms (brand_id, experiment_id, label, kind) VALUES (?, ?, 'B', 'organic')`, T, e).lastInsertRowid);
    const day = new Date().toISOString().slice(0, 10);
    run('INSERT INTO experiment_days (brand_id, arm_id, day, spend) VALUES (?, ?, ?, 60)', T, arm, day);
    run('INSERT INTO experiment_days (brand_id, arm_id, day, spend) VALUES (?, ?, ?, 999)', T, org, day);
    const st = spend.status();
    assert.equal(st.ads.spent, 60, 'only the ad arms');
    assert.equal(st.month.total < 60, true, 'ads are not in the generation cap');
    assert.doesNotThrow(() => spend.guardAds(40));
    assert.throws(() => spend.guardAds(41), /This call \(~\$41\.00\) is over what is left of the ads cap for this brand: \$40\.00 of \$100\.00 left/);
  });
  assert.match((await get('owner', '/stage/spend')).text, /Ads, the second cap/);
  assert.equal((await post('owner', '/stage/spend', { cap: '', warn_percent: '80', trend_cap: '', ads_cap: '' })).status, 302);
  inBrand(() => assert.equal(spend.adsCap(), null, 'empty: no ads cap'));
});

test('a Shortcut save outside the standing yes is kept, not analysed by itself; Analyze again is a person\'s click', async () => {
  inBrand(() => standing.give(0, { userId: 1 }));
  const was = modes.claude;
  modes.claude = 'real';
  try {
    const r = await fetch(`${base}/api/radar`, { method: 'POST', headers: { authorization: 'Bearer tok-money-owner', 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.tiktok.com/@a/video/7000000000000000555' }) });
    const out = await r.json();
    assert.equal(out.ok, true);
    assert.match(out.message, /Not analysed by itself/);
    const i = one('SELECT * FROM radar_items WHERE id = ?', out.id);
    assert.equal(i.analysis_status, 'ask', 'it waits for a person (saving spends nothing)');
    assert.match(i.analysis_error, /"Analyze" starts it now \(about \$\d+\.\d\d\)/);
  } finally { modes.claude = was; }
});

test('the API says the ads cap and the standing yes', async () => {
  inBrand(() => standing.give(0.5, { userId: 1, saidIn: 'chat', words: 'ok' }));
  const r = await (await fetch(`${base}/api/v1/spend`, { headers: { authorization: 'Bearer m-money-owner' } })).json();
  const d = r.data || r;
  assert.equal(d.standing_yes.usd_per_day, 0.5);
  assert.ok('ads' in d);
});
