// Errors in plain words (PLAN-DESIGN D0): a provider's code, an id or a JSON answer goes under "Details"; a 403, 404 or
// 500 reaches a browser in the app's own frame with a way back; the one "Vetto is working" state. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-errors-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { plainError, flash, working } = await import('../lib/html.js');
const { ROOT } = await import('../lib/config.js');

let server, base, admin, editor;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const page = (u, cookie, accept = 'text/html,application/xhtml+xml') => fetch(base + u, { redirect: 'manual', headers: { cookie, accept } });

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);
  editor = await login(2);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the words stay; codes, ids and JSON go under Details', () => {
  assert.deepEqual(plainError('Seedance refused the input image for shot 4: InputImageSensitiveContentDetected.PrivacyInformation'),
    { text: 'Seedance refused the input image for shot 4.', details: 'Seedance refused the input image for shot 4: InputImageSensitiveContentDetected.PrivacyInformation' });
  assert.equal(plainError('Sent to TikTok drafts (v_inbox_file~v2.7341234567890abcdef, SEND_TO_USER_INBOX).').text, 'Sent to TikTok drafts.');
  assert.equal(plainError('Claude answered 529: {"type":"error"}').text, 'Claude answered 529.');
  assert.equal(plainError('HTTP 403 from https://api.example.com/v1/x').text, 'Something went wrong. Nothing was changed: try again.');
  // A plain sentence is left as it is, with nothing to hide.
  assert.deepEqual(plainError('The voice is too long for this 10 s video: line 2 ends at 13.0 s.'), { text: 'The voice is too long for this 10 s video: line 2 ends at 13.0 s.', details: '' });
});

test('an error message in a page: plain words, the rest under Details; a success stays a toast', () => {
  const bad = String(flash({ query: { err: 'Seedance refused the input image for shot 4: InputImageSensitiveContentDetected.PrivacyInformation' } }));
  assert.match(bad, /<div class="flash bad[^"]*" role="alert">Seedance refused the input image for shot 4\.<details class="flash-details"><summary>Details<\/summary><code>[^<]*PrivacyInformation<\/code><\/details>/);
  const ok = String(flash({ query: { ok: 'Saved.' } }));
  assert.match(ok, /class="flash ok/);
  assert.doesNotMatch(ok, /Details/);
});

test('a 404 and a 403 from a route reach the browser in the app frame, in plain words, with a way back', async () => {
  const missing = await page('/units/999999', admin);
  assert.equal(missing.status, 404);
  const m = await missing.text();
  assert.match(m, /<header class="header"/, 'the app around it');
  assert.match(m, /<h1>Not found<\/h1>/);
  assert.match(m, /href="\/">Back to Home/);
  const denied = await page('/admin/users', editor);
  assert.equal(denied.status, 403);
  const d = await denied.text();
  assert.match(d, /<h1>Not for this account<\/h1>/);
  assert.match(d, /<header class="header"/);
  // A script asking for something else still gets the short answer.
  const api = await page('/units/999999', admin, '*/*');
  assert.equal(api.status, 404);
  assert.doesNotMatch(await api.text(), /<html/);
});

test('"Vetto is working": the step, the time it started for the page to count, the cost when there is one', () => {
  const w = String(working({ step: 'writing the shot list', since: '2026-10-08 09:00:00', cost: 0.4 }));
  assert.match(w, /class="working" role="status" data-working data-step="writing the shot list" data-since="2026-10-08T09:00:00.000Z"/);
  assert.match(w, /<b>Vetto is working<\/b><span>· writing the shot list<\/span><span class="since"><\/span><span>· about \$0\.40<\/span>/);
  assert.doesNotMatch(String(working({ step: 'drawing the slides' })), /about \$|data-since/);
});

test('no black accents: the toast is glass, media sit on a light ground, a tick is indigo (Option B)', () => {
  const style = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  const rule = sel => style.match(new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{[^}]*\\}`))?.[0] || '';
  assert.match(rule('.flash.ok'), /background: var\(--glass\)/);
  assert.match(rule('.player'), /background: var\(--sunken\)/);
  assert.match(rule('.ck input:checked'), /background: var\(--accent\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public', 'theme.css'), 'utf8'), /--accent: var\(--v-indigo\);/, 'the tick is indigo in Option B');
  assert.doesNotMatch(rule('.ck input:checked'), /--v-spectrum|--ink/);
  for (const f of ['units.css', 'library.css']) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8'), /background: var\(--(ink|night)\)/);
});
