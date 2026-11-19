// Sealed secrets (lib/secrets.js): v2 is bound to its row, v1 still opens, posting on refuses to run without the key,
// and the start-up pass re-seals v1 token rows to v2.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-secrets-'));
const KEY = crypto.randomBytes(32).toString('base64');
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_SECRET_KEY: KEY,
});
delete process.env.POSTING_MODE;

const secrets = await import('../lib/secrets.js');
const tiktok = await import('../lib/tiktok.js');
const { one, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');

test('v2 round trip', () => {
  const v = secrets.seal('tok', 'f', '2:abc');
  assert.ok(v.startsWith('enc:v2:'));
  assert.equal(secrets.open(v, 'f', '2:abc'), 'tok');
});

test('v2 moved to another brand fails', () => {
  assert.throws(() => secrets.open(secrets.seal('tok', 'f', '2:abc'), 'f', '3:abc'), secrets.SecretError);
});

test('v1 still opens', () => {
  const v = secrets.seal('tok', 'f');
  assert.ok(v.startsWith('enc:v1:'));
  assert.equal(secrets.open(v, 'f'), 'tok');
});

test('v2 without bind throws', () => {
  assert.throws(() => secrets.open(secrets.seal('tok', 'f', '2:abc'), 'f'), secrets.SecretError);
});

test('posting on without key refuses', () => {
  process.env.ENGINE_SECRET_KEY = '';
  try {
    delete process.env.POSTING_MODE;
    assert.doesNotThrow(() => secrets.requireKeyWhenPosting());
    process.env.POSTING_MODE = 'inbox';
    assert.throws(() => secrets.requireKeyWhenPosting(), secrets.SecretError);
    process.env.ENGINE_SECRET_KEY = KEY;
    assert.doesNotThrow(() => secrets.requireKeyWhenPosting());
  } finally {
    process.env.ENGINE_SECRET_KEY = KEY;
    delete process.env.POSTING_MODE;
  }
});

test('start-up re-seals v1 to v2', async () => {
  const future = Math.floor(Date.now() / 1000) + 10000;
  const id = withBrand(1, () => Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', 'oid-v1', ?, ?, ?, ?, 'user.info.basic')`,
    secrets.seal('plain-access', 'tiktok.access_token'), secrets.seal('plain-refresh', 'tiktok.refresh_token'), future, future + 10000).lastInsertRowid));
  assert.ok(one('SELECT access_token FROM tiktok_accounts WHERE id = ?', id).access_token.startsWith('enc:v1:'));
  tiktok.sealStoredTokens();
  const row = one('SELECT access_token, refresh_token FROM tiktok_accounts WHERE id = ?', id);
  assert.ok(row.access_token.startsWith('enc:v2:'));
  assert.ok(row.refresh_token.startsWith('enc:v2:'));
  assert.equal(await withBrand(1, () => tiktok.accessToken(id)), 'plain-access');
});

// Posting on, no key: the refresh call must not be made (TikTok rotates the refresh token on use, a guard after the
// call would lose the new tokens), and saveTokens refuses real rows.
function withPostingNoKey(fn) {
  return async () => {
    const realFetch = globalThis.fetch;
    const seen = [];
    globalThis.fetch = async (url) => { seen.push(String(url)); return new Response(JSON.stringify({ access_token: 'a2', refresh_token: 'r2', expires_in: 100, refresh_expires_in: 1000, open_id: 'oid-new' })); };
    process.env.POSTING_MODE = 'inbox';
    process.env.ENGINE_SECRET_KEY = '';
    try { await fn(seen); } finally {
      globalThis.fetch = realFetch;
      process.env.ENGINE_SECRET_KEY = KEY;
      delete process.env.POSTING_MODE;
    }
  };
}

test('refresh with posting on and no key: refused before the token call, row unchanged', withPostingNoKey(async (seen) => {
  const now = Math.floor(Date.now() / 1000);
  const id = withBrand(1, () => Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', 'oid-expired', 'old-access', 'old-refresh', ?, ?, 'user.info.basic')`, now - 100, now + 10000).lastInsertRowid));
  await assert.rejects(withBrand(1, () => tiktok.accessToken(id)), secrets.SecretError);
  assert.equal(seen.filter(u => u.includes('/v2/oauth/token/')).length, 0);
  const row = one('SELECT access_token, refresh_token, expires_at FROM tiktok_accounts WHERE id = ?', id);
  assert.deepEqual({ ...row }, { access_token: 'old-access', refresh_token: 'old-refresh', expires_at: now - 100 });
  run('DELETE FROM tiktok_accounts WHERE id = ?', id);
}));

test('saveTokens fails closed for a real row with posting on and no key; the demo row still connects', withPostingNoKey(async () => {
  await assert.rejects(withBrand(1, () => tiktok.exchangeCode('code')), secrets.SecretError);
  assert.equal(one(`SELECT COUNT(*) n FROM tiktok_accounts WHERE open_id = 'oid-new'`).n, 0);
  assert.doesNotThrow(() => withBrand(1, () => tiktok.connectDemo()));
  assert.equal(one(`SELECT COUNT(*) n FROM tiktok_accounts WHERE brand_id = 1 AND mode = 'demo'`).n, 1);
  run(`DELETE FROM tiktok_accounts WHERE brand_id = 1`);
}));

test('exchangeCode refuses before spending the code when posting is on without a key: no fetch, demo row kept', withPostingNoKey(async (seen) => {
  withBrand(1, () => tiktok.connectDemo());
  seen.length = 0;
  await assert.rejects(withBrand(1, () => tiktok.exchangeCode('code')), secrets.SecretError);
  assert.equal(seen.length, 0);
  assert.equal(one(`SELECT COUNT(*) n FROM tiktok_accounts WHERE brand_id = 1 AND mode = 'demo'`).n, 1);
  run(`DELETE FROM tiktok_accounts WHERE brand_id = 1`);
}));
