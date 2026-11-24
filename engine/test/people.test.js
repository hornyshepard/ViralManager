// The test people (test/people.js): one per role on brand 1, signed in by email code like anyone else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-people-'));
process.env.ENGINE_DATA_DIR = dir;

const { createApp } = await import('../server.js');
const { one } = await import('../lib/db.js');
const { addPeople, addAdmin, signIn, PEOPLE } = await import('./people.js');
const dbFile = path.join(dir, 'engine.db');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const count = t => one(`SELECT COUNT(*) AS n FROM ${t}`).n;

test('signIn returns a cookie that opens the hub as that person', async () => {
  addPeople(dbFile);
  const cookie = await signIn(base, 'editor');
  const r = await fetch(`${base}/hub`, { headers: { cookie, accept: 'text/html' }, redirect: 'manual' });
  assert.equal(r.status, 200);
  assert.match(await r.text(), new RegExp(PEOPLE.editor.name));
  assert.equal(one('SELECT via FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', PEOPLE.editor.id).via, 'code');
});

test('addPeople twice adds nobody new; each person has their role on brand 1', () => {
  addPeople(dbFile);
  addPeople(dbFile);
  assert.equal(count('users'), 3);
  for (const p of Object.values(PEOPLE)) {
    assert.equal(one('SELECT role FROM memberships WHERE user_id = ? AND brand_id = 1', p.id).role, p.role);
    assert.equal(one('SELECT platform_admin FROM users WHERE id = ?', p.id).platform_admin, 0);
  }
});

test('addAdmin makes a platform admin with no membership', () => {
  addAdmin(dbFile);
  assert.equal(one('SELECT platform_admin FROM users WHERE id = 4').platform_admin, 1);
  assert.equal(one('SELECT COUNT(*) AS n FROM memberships WHERE user_id = 4').n, 0);
});
