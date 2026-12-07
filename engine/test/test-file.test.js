// The test file in the app (routes/test-file.js, Core): the eight stages of lib/stages.js read on /core/test, a stage
// opened to its latest version and its history, and the team's yes or veto by role, through the same stages.decide the
// API uses (a veto goes to the taste log with its reason). No test reaches the web.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-test-file-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { withBrand } = await import('../lib/brand-context.js');
const stages = await import('../lib/stages.js');

let server, base, T;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const page = (who, url, brand = 'testbrand') => fetch(`${base}/b/${brand}${url}`, { headers: { cookie: cookies[who] } }).then(async r => ({ status: r.status, text: await r.text() }));
const decide = (who, stage, form, brand = 'testbrand') => fetch(`${base}/b/${brand}/core/test/${stage}/decide`, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
const inBrand = fn => withBrand({ id: T, slug: 'testbrand', name: 'Test Brand' }, fn);

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['owner', 'editor', 'viewer']) {
    const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'member', ?, CURRENT_TIMESTAMP)`, `File ${role}`, `tok-file-${role}`).lastInsertRowid);
    run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, role, `m-file-${role}`);
    cookies[role] = await login(uid);
  }
  cookies.feedme = await login(1);
  // what Claude saved from the chat: research twice (the first vetoed), profile as Vetto's own proposal with gaps
  inBrand(() => {
    stages.save('research', { summary: 'First look', body: { scope: ['brand'], findings: { brand: [{ text: 'Sells pastries' }] } } });
    stages.decide('research', { verdict: 'vetoed', reason: 'No competitors at all' });
    stages.save('research', { summary: 'Bakery and two rivals', sources: ['https://lebkov.example/menu', 'scan:1'], body: {
      scope: ['brand', 'competitors'], why_scope: 'A shop test: who else sells this',
      findings: { brand: [{ text: 'Sells pastries', source: 'https://lebkov.example' }], competitors: [{ text: 'Rival A runs 12 ads', source: 'https://ads.example/1' }] },
      competitors: [{ name: 'Rival A', url: 'https://a.example', price: '4 EUR' }] } });
    stages.save('profile', { summary: 'Office lunch crowd', body: { product: 'Pastries', segments: [{ name: 'Office lunch', who: 'People at desks', pain: 'No time' }] } },
      null, { author: 'vetto', vetto: { recommendations: [{ text: 'Lead with the 10-minute pickup', why: 'Time is the pain', rests_on: 'research v2' }], insights: [], questions: ['Which office parks?'] } });
  });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('/core/test: one row per stage in order, then Measure; a stage opens to its body, its sources and its history', async () => {
  const p = await page('viewer', '/core/test');
  assert.equal(p.status, 200);
  assert.match(p.text, /<h1[^>]*>Test file<\/h1>/);
  const order = [...p.text.matchAll(/<li class="tf-row[^"]*" id="s-(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(order, [...stages.ORDER, 'measure']);
  assert.match(p.text, /href="\/b\/testbrand\/experiments"|href="\/experiments"/, 'Measure points to Signal → Experiments');
  assert.match(p.text, /id="s-research"[\s\S]*?Proposed[\s\S]*?v2[\s\S]*?Bakery and two rivals/, 'status as a word, the version, the summary');
  assert.match(p.text, /id="s-goals"[\s\S]*?Empty[\s\S]*?Nothing saved yet/);
  assert.match(p.text, /id="s-profile"[\s\S]*?Vetto, its own proposal[\s\S]*?Missing: [^<]*positioning/, 'who saved it and what is missing');
  assert.match(p.text, /id="s-research"[\s\S]*?From the chat/);
  // the body is read, not shown as JSON: sections, links, findings with their source
  assert.match(p.text, /<summary><b>Findings<\/b>/);
  assert.match(p.text, /href="https:\/\/ads.example\/1"[^>]*>ads.example ↗/);
  assert.ok(!p.text.includes('"why_scope"'), 'no raw JSON');
  assert.match(p.text, /Vetto recommends[\s\S]*Lead with the 10-minute pickup/);
  assert.match(p.text, /<b>History<\/b>[\s\S]*?Why: No competitors at all/, 'the history keeps the veto\'s reason');
  // a viewer reads only
  assert.ok(!p.text.includes('/core/test/research/decide'), 'no decide form for a viewer');
  assert.match(p.text, /an owner or an editor decides/);
  // the tab sits in Core, after What we found; ?open= opens one stage
  assert.match(p.text, /data-frame-space="core"[^>]*data-page-type="H"/);
  assert.match(p.text, /veil-curtab[^>]*>Test file/, 'the frame names the tab');
  assert.match((await page('viewer', '/core/scan')).text, /class="veil-s" href="\/core\/test"[^>]*>Test file/, 'What we found links to it');
  const o = await page('owner', '/core/test?open=research');
  assert.match(o.text, /id="s-research"><details open>/);
  assert.match(o.text, /action="\/core\/test\/research\/decide"[\s\S]*?name="version" value="2"/);
  // another brand never sees these stages
  const f = await page('feedme', '/core/test', 'feedme');
  assert.equal(f.status, 200);
  assert.ok(!f.text.includes('Bakery and two rivals'));
});

test('approve and veto by role: a viewer cannot, a veto needs its reason and goes to the taste log, an editor approves', async () => {
  let r = await decide('viewer', 'research', { verdict: 'approved', version: '2' });
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /err=Only the brand's owner or an editor/);
  assert.equal(inBrand(() => stages.latest('research').status), 'proposed', 'nothing changed');

  r = await decide('owner', 'profile', { verdict: 'vetoed', version: '1' });
  assert.match(decodeURIComponent(r.headers.get('location')), /err=A veto says why/);
  r = await decide('owner', 'profile', { verdict: 'vetoed', version: '1', reason: 'Too narrow, offices are half empty on Fridays' });
  assert.match(decodeURIComponent(r.headers.get('location')), /open=profile&ok=Vetoed Profile v1/);
  const p = inBrand(() => stages.latest('profile'));
  assert.equal(p.status, 'vetoed');
  assert.equal(p.reason, 'Too narrow, offices are half empty on Fridays');
  const owner = one(`SELECT id FROM users WHERE name = 'File owner'`).id;
  assert.equal(p.decided_by, owner);
  const t = one(`SELECT verdict, reason FROM taste_reasons WHERE brand_id = ? AND kind = 'brand_stage' AND ref_id = ?`, T, p.id);
  assert.deepEqual({ ...t }, { verdict: 'no', reason: 'Too narrow, offices are half empty on Fridays' });

  r = await decide('editor', 'research', { verdict: 'approved', version: '2' });
  assert.match(decodeURIComponent(r.headers.get('location')), /ok=Approved Research v2/);
  assert.equal(inBrand(() => stages.approved('research').version), 2);
  const after_ = await page('editor', '/core/test');
  assert.match(after_.text, /id="s-research"[\s\S]*?Approved/);
  assert.match(after_.text, /<b>Profile<\/b>[\s\S]*?Vetoed[\s\S]*?Vetoed: Too narrow/);
  // an old version cannot be decided by a stale form: the version shown is the one decided
  r = await decide('editor', 'research', { verdict: 'approved', version: '9' });
  assert.match(decodeURIComponent(r.headers.get('location')), /err=/);
  r = await decide('editor', 'nope', { verdict: 'approved' });
  assert.match(decodeURIComponent(r.headers.get('location')), /err=No stage "nope"/);
});

test('the owner marks a stage not needed on the page; an editor cannot; it reads Not needed (phase 3, PR F)', async () => {
  let p = await page('owner', '/core/test');
  assert.match(p.text, /Mark not needed/, 'the owner sees the form, even on an empty stage');
  assert.doesNotMatch((await page('editor', '/core/test')).text, /Mark not needed/);
  let r = await decide('editor', 'system', { verdict: 'skipped', reason: 'No funnel to build' });
  assert.match(decodeURIComponent(r.headers.get('location')), /Only the brand's owner/);
  r = await decide('owner', 'system', { verdict: 'skipped', reason: 'No funnel to build' });
  assert.match(decodeURIComponent(r.headers.get('location')), /System is marked not needed/);
  p = await page('viewer', '/core/test');
  assert.match(p.text, /id="s-system"[\s\S]*?Not needed[\s\S]*?Not needed: No funnel to build/);
  assert.match(p.text, /1 not needed/);
  assert.equal(inBrand(() => stages.latest('system')).status, 'skipped');
});
