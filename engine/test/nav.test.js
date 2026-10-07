// The main menu (lib/html.js): the bar shows the content flow in its order (Radar, Content units, To post today,
// Downloads), then Brand brain; the sprint tests (Sprints, Gates, Learnings, Drops) sit in one folded "Tests" menu; the
// bar carries no count; everyone gets the same "Save a video" button.
// The phone sheet has the same links, with Tests as a fold that is open only on a test page. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-nav-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off', ENGINE_CREATOR_BASELINE: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '',
  PUBLIC_BASE_URL: 'http://localhost:0',
});

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');

let server, base, admin, editor;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const get = async (u, cookie) => (await fetch(base + u, { redirect: 'manual', headers: { cookie } })).text();
const header = t => t.match(/<header class="header"[\s\S]*?<\/header>/)[0];
const bar = t => t.match(/<nav class="desktop-nav"[\s\S]*?<\/nav>/)[0];
const hrefs = s => [...s.matchAll(/<a [^>]*?href="([^"]+)"/g)].map(m => m[1]);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);  // Dumitru, the admin
  editor = await login(2); // Alina
  // Ideas waiting at both gates: the bar used to show their number next to Gates.
  const sid = Number(run(`INSERT INTO sprints (number, core_message, status) VALUES (1, 'Dinner without the debate', 'testing')`).lastInsertRowid);
  run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'Five people. One order.', 'claude', 'proposed')`, sid);
  run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'One swipe each.', 'claude', 'panel')`, sid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the bar shows the content flow, and the sprint tests sit under one folded "Tests" menu', async () => {
  for (const cookie of [admin, editor]) {
    const nav = bar(await get('/radar', cookie));
    assert.deepEqual([...nav.matchAll(/<a class="nav-link[^"]*" href="([^"]+)"/g)].map(m => m[1]), ['/radar', '/units', '/to-post', '/downloads', '/brand']);
    const more = nav.match(/<details class="nav-more">([\s\S]*?)<\/details>/);
    assert.ok(more, 'a "Tests" menu in the bar');
    assert.match(more[1], /<summary class="nav-link ">Tests/, 'folded and not marked on a flow page');
    assert.deepEqual(hrefs(more[1]).map(h => h.replace('/gates/panel', '/gates')), ['/sprints', '/gates', '/learnings', '/drops']);
  }
});

test('no count on the bar, and the same "Save a video" button for everyone', async () => {
  for (const cookie of [admin, editor]) {
    const h = header(await get('/', cookie));
    assert.doesNotMatch(h, /class="count"/);
    assert.doesNotMatch(h, /Gates · \d/);
    assert.match(h, /<a class="button primary cta" href="\/radar\?add=1">Save a video<\/a>/);
    assert.doesNotMatch(h, /New sprint/);
  }
});

test('Gates opens Gate 1 for Dumitru and the panel (Gate 2) for anyone else', async () => {
  assert.match(bar(await get('/radar', admin)), /<a href="\/gates" ><strong>Gates<\/strong>/);
  assert.match(bar(await get('/radar', editor)), /<a href="\/gates\/panel" ><strong>Gates<\/strong>/);
  assert.match(header(await get('/radar', editor)), /<details class="sheet-more"\s*><summary>Tests[\s\S]*?<a href="\/gates\/panel"\s*>Gates<\/a>/);
});

test('on a test page, Tests is marked, its page is current, and the phone fold is open', async () => {
  const h = header(await get('/learnings', admin));
  assert.match(h, /<summary class="nav-link on">Tests/);
  assert.match(h, /<a href="\/learnings" aria-current="page"><strong>Learnings<\/strong>/);
  assert.match(h, /<details class="sheet-more" open><summary>Tests[\s\S]*?<a href="\/learnings" aria-current="true">Learnings<\/a>/);
  assert.match(header(await get('/sprints', admin)), /<a href="\/sprints" aria-current="page"><strong>Sprints<\/strong>/);
  // Off the tests, the fold stays closed.
  assert.match(header(await get('/units', admin)), /<details class="sheet-more"\s*><summary>Tests/);
});

test('To post today and Downloads are in the bar and the phone sheet, marked on their own pages', async () => {
  for (const cookie of [admin, editor]) {
    const h = header(await get('/to-post', cookie));
    assert.match(bar(h), /<a class="nav-link on" href="\/to-post"\s*aria-current="true">To post today<\/a>/);
    assert.match(bar(h), /<a class="nav-link " href="\/downloads"\s*>Downloads<\/a>/);
    const sheet = h.match(/<div class="sheet" id="sheet">[\s\S]*?<details/)[0];
    assert.deepEqual(hrefs(sheet), ['/', '/radar', '/units', '/to-post', '/downloads', '/brand']);
    assert.match(sheet, /<a href="\/to-post" aria-current="true">To post today<\/a>/);
    const d = header(await get('/downloads', cookie));
    assert.match(bar(d), /<a class="nav-link on" href="\/downloads"\s*aria-current="true">Downloads<\/a>/);
    assert.match(d, /<a href="\/downloads" aria-current="true">Downloads<\/a>/);
  }
  // Elsewhere neither is marked.
  assert.doesNotMatch(header(await get('/radar', admin)), /href="\/(to-post|downloads)"\s*aria-current/);
});
