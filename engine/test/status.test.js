// Ask Vetto, part A (PLAN-ALIVE.md part 13, 2 Nov 2026): /status.json says in one line what Vetto did or is doing, from
// the productions in progress and the generations log, and the app pages carry the pill and its script. No Claude call.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-status-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { status } = await import('../lib/status.js');

let server, base, admin;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const json = async () => (await fetch(`${base}/status.json`, { headers: { cookie: admin, accept: 'application/json' } })).json();
const page = async (u, cookie = admin) => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
// SQLite time, minutes ago
const ago = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19).replace('T', ' ');
const gen = (task, m, error = null) => run('INSERT INTO generations (brand_id, task, model, error, created_at) VALUES (1, ?, ?, ?, ?)', task, 'claude-opus-5-5', error, ago(m));

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { run('DELETE FROM generations'); run('DELETE FROM productions'); });

test('login is needed', async () => {
  const r = await fetch(`${base}/status.json`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^\/login/);
});

test('nothing lately: "All quiet", the orb idle', async () => {
  gen('script', 60 * 5); // older than the window
  const s = await json();
  assert.equal(s.line, 'All quiet');
  assert.deepEqual(s.lines, ['All quiet']);
  assert.equal(s.state, 'idle');
});

test('the last answers, in words, with how long ago; the same task told once', async () => {
  gen('analysis', 40);
  gen('analysis', 35);
  gen('analysis', 30);
  gen('script', 4);
  const s = await json();
  assert.equal(s.line, 'Wrote a script · 4 min ago');
  assert.deepEqual(s.lines, ['Wrote a script · 4 min ago', 'Analysed 3 saves · 30 min ago']);
  assert.equal(s.state, 'speaking', 'something finished in the last 10 minutes');
  run('DELETE FROM generations');
  gen('script', 25);
  assert.equal((await json()).state, 'idle', 'older than 10 minutes');
  gen('proofread', 2, 'not JSON');
  assert.equal((await json()).line, 'Proofread a text, with a problem · 2 min ago');
});

test('productions in progress come first, and the orb thinks', async () => {
  run(`INSERT INTO productions (brand_id, kind, title, status, stage) VALUES (1, 'video', 'Five people. One order.', 'running', 'rendering')`);
  gen('script', 3);
  let s = await json();
  assert.equal(s.line, 'Making “Five people. One order.”');
  assert.equal(s.lines[1], 'Wrote a script · 3 min ago');
  assert.equal(s.state, 'thinking');
  run(`INSERT INTO productions (brand_id, kind, title, status, stage) VALUES (1, 'upload', 'Kitchen POV', 'writing', 'writing the words')`);
  s = await json();
  assert.equal(s.line, '2 productions in progress');
  assert.equal(s.state, 'thinking');
  // a finished one, a minute ago
  run('DELETE FROM productions');
  run(`INSERT INTO productions (brand_id, kind, title, status, finished_at) VALUES (1, 'video', 'Hot pot', 'done', ?)`, ago(1));
  s = status();
  assert.equal(s.line, 'Finished “Hot pot” · 1 min ago');
  assert.equal(s.state, 'speaking');
});

test('app pages carry the pill (opens the search) and its script; the landing and login pages do not', async () => {
  gen('script', 4);
  for (const u of ['/?tour=1', '/radar', '/batches']) {
    const t = await page(u);
    assert.match(t, /<button type="button" class="vstatus" data-cmdk data-state="speaking" aria-haspopup="dialog"/, u);
    assert.match(t, /<span class="vstatus-line">Wrote a script · 4 min ago<\/span>/, u);
    assert.match(t, /<script src="\/static\/fx\/status\.js\?v=\w+" defer><\/script>/, u);
  }
  for (const u of ['/welcome', '/login']) {
    const t = await page(u, '');
    assert.ok(!t.includes('class="vstatus"'), `${u} has no pill`);
    assert.ok(!t.includes('fx/status.js'), `${u} has no status script`);
  }
});
