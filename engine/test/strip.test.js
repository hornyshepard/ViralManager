// PR4: staff-only data stays with staff. No API answer carries a token or a password hash; an editor does not see other
// people's emails; a list of people names only the people of this brand. The person's own Shortcut token is shown to
// them on the Shortcut pages, read for them, not carried on every request (req.user has no api_token).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-strip-'));
process.env.ENGINE_DATA_DIR = dir;
delete process.env.EMAIL_API_KEY;

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const auth = await import('../lib/auth.js');
const { addPeople, signIn, PEOPLE } = await import('./people.js');

let server, base;
const STRANGER = { id: 9, name: 'Stranger Nine', email: 'stranger@example.com' };
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  addPeople();
  // a person of another brand only, and a password hash on every row (kept, unread, since PR4)
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('otherbrand', 'Other Brand')`).lastInsertRowid);
  run(`INSERT INTO users (id, name, role, api_token, email, email_verified_at, onboarded_at) VALUES (?, ?, 'member', 'stranger-token-xyz', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`, STRANGER.id, STRANGER.name, STRANGER.email);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'stranger-member-token')`, STRANGER.id, other);
  run(`UPDATE users SET password_hash = 'scrypt:test-hash-only'`);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (p, cookie) => {
  const r = await fetch(base + p, { headers: { cookie, accept: 'application/json' } });
  return { status: r.status, text: await r.text() };
};
const JSON_ROUTES = ['/r16/data.json?space=hub', '/batches/api', '/brand/book.json', '/brand/precedents.json', '/search.json?q=a', '/status.json', '/onboarding/tour.json'];
const tokens = () => [...[1, 2, 3, 9].map(id => one('SELECT api_token FROM users WHERE id = ?', id)?.api_token),
  ...[1, 2, 3, 9].map(id => one('SELECT api_token FROM memberships WHERE user_id = ?', id)?.api_token)].filter(Boolean);

test('no API answer carries an api_token, a token value or a password hash', async () => {
  const cookie = await signIn(base, 'editor');
  for (const p of JSON_ROUTES) {
    const r = await get(p, cookie);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(r.text, /api_token|password_hash|scrypt:/, p);
    for (const t of tokens()) assert.ok(!r.text.includes(t), `${p}: a token`);
  }
});

test("an editor does not see other people's emails", async () => {
  const cookie = await signIn(base, 'editor');
  for (const p of JSON_ROUTES) {
    const { text } = await get(p, cookie);
    for (const e of [PEOPLE.owner.email, PEOPLE.viewer.email, STRANGER.email]) assert.ok(!text.includes(e), `${p}: ${e}`);
  }
});

test('a list of people names only the people of this brand', async () => {
  const cookie = await signIn(base, 'editor');
  const data = JSON.parse((await get('/r16/data.json?space=hub', cookie)).text).data;
  assert.ok(data.people.includes(PEOPLE.owner.name));
  assert.ok(!data.people.includes(STRANGER.name), 'r16 data: a person of another brand');
  const board = JSON.parse((await get('/batches/api', cookie)).text);
  assert.ok(board.people.some(p => p.name === PEOPLE.editor.name));
  assert.ok(!board.people.some(p => p.name === STRANGER.name), 'the board: a person of another brand');
});

test('req.user carries no token and no password; the Shortcut page shows the person their own token only', async () => {
  const cookie = await signIn(base, 'editor');
  const req = { headers: { cookie }, cookies: {} };
  await new Promise((ok, no) => auth.sessionMiddleware(req, { cookie() {}, clearCookie() {} }, e => (e ? no(e) : ok())));
  assert.equal(req.user.id, PEOPLE.editor.id);
  for (const k of ['api_token', 'password_hash', 'password_set_at']) assert.ok(!(k in req.user), k);
  const page = await (await fetch(`${base}/radar/shortcut`, { headers: { cookie, accept: 'text/html' } })).text();
  assert.ok(page.includes(one('SELECT api_token FROM users WHERE id = ?', PEOPLE.editor.id).api_token), 'their own token');
  for (const id of [1, 3, 9]) assert.ok(!page.includes(one('SELECT api_token FROM users WHERE id = ?', id).api_token), `not user ${id}'s`);
});
