// Publish rules and guards (lib/publish.js): posting off by default, the screen's rules, who may send, one live
// publication per post, 5 inbox sends per account per 24 hours. Nothing here reaches TikTok.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-publish-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_SECRET_KEY: crypto.randomBytes(32).toString('base64'), PUBLIC_MEDIA_BASE: 'https://media.example.test', TIKTOK_CLIENT_KEY: 'k', TIKTOK_CLIENT_SECRET: 's' });
delete process.env.POSTING_MODE;

const { one, run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const tiktok = await import('../lib/tiktok.js');
const pub = await import('../lib/publish.js');
const doctor = await import('../lib/doctor.js');

const brand = fn => withBrand(1, fn);
const mode = v => { if (v === undefined) delete process.env.POSTING_MODE; else process.env.POSTING_MODE = v; };
const creator = { privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'], comment_disabled: false };
const ok = { title: 'T', description: 'D', privacy_level: 'PUBLIC_TO_EVERYONE', consent: '1' };

// A finished carousel with one slide file, sent from the demo account.
function post({ kind = 'carousel', status = 'done', file = true } = {}) {
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `slide-${crypto.randomUUID()}.jpg`;
  if (file) fs.writeFileSync(path.join(UPLOADS, name), 'x');
  const id = Number(run(`INSERT INTO productions (brand_id, kind, title, status, outputs) VALUES (1, ?, 'P', ?, ?)`, kind, status,
    JSON.stringify([{ kind: 'image', file: name, slide: 1 }])).lastInsertRowid);
  return one('SELECT * FROM productions WHERE id = ?', id);
}
const account = () => { tiktok.connectDemo(); return one('SELECT id FROM tiktok_accounts WHERE brand_id = 1').id; };
const insertPub = (productionId, accountId, status = 'sending') => run(
  `INSERT INTO publications (brand_id, public_id, production_id, tiktok_account_id, mode, status, title, description, is_aigc, declaration, slide_count)
   VALUES (1, ?, ?, ?, 'inbox', ?, 't', 'd', 0, 'x', 1)`, crypto.randomUUID(), productionId, accountId, status);
const code = fn => { try { fn(); } catch (e) { if (!e.status) throw e; return e.status; } return null; };

test('posting is off unless POSTING_MODE is exactly inbox or direct', () => {
  for (const v of [undefined, 'off', 'INBOX', 'Direct', 'on']) { mode(v); assert.equal(pub.postingMode(), 'off', String(v)); }
  mode('inbox');
  assert.equal(pub.postingMode(), 'inbox');
  mode('direct');
  assert.equal(pub.postingMode(), 'direct');
  mode(undefined);
});

test('setupMissing names what is not set', () => {
  mode(undefined);
  assert.ok(pub.setupMissing().includes('POSTING_MODE'));
  mode('inbox');
  assert.deepEqual(pub.setupMissing(), []);
  const keep = process.env.PUBLIC_MEDIA_BASE; delete process.env.PUBLIC_MEDIA_BASE;
  assert.deepEqual(pub.setupMissing(), ['PUBLIC_MEDIA_BASE']);
  process.env.PUBLIC_MEDIA_BASE = keep;
  mode(undefined);
});

test('checkChoices holds the publish screen to TikTok\'s rules', () => {
  const has = (body, text, c = creator) => assert.ok(pub.checkChoices(body, c).problems.some(p => p.includes(text)), text);
  has({ ...ok, title: 'x'.repeat(91) }, '91 characters');
  has({ ...ok, consent: undefined }, 'Confirm the declaration to send');
  has({ ...ok, disclose: '1' }, 'promotes yourself, a third party, or both');
  has({ ...ok, disclose: '1', branded_content: '1', privacy_level: 'SELF_ONLY' }, 'cannot be set to private');
  has({ ...ok, allow_comment: '1' }, 'Comments are turned off', { ...creator, comment_disabled: true });
  has({ ...ok, privacy_level: 'FOLLOWER_OF_CREATOR' }, 'cannot post as');
  has({ ...ok, needs_check: '1' }, 'Tick that you checked the slides');
  assert.deepEqual(pub.checkChoices({ ...ok, needs_check: '1', checked: '1' }, creator).problems, []);
  assert.deepEqual(pub.checkChoices(ok, creator).problems, []);
});

test('the declaration is TikTok\'s wording', () => {
  assert.equal(pub.declaration(true), "By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation.");
  assert.equal(pub.declaration(false), "By posting, you agree to TikTok's Music Usage Confirmation.");
});

test('guard: off 503, viewer 403, not a carousel 409, live 409, draft sent 409, 5 sends 429', () => brand(() => {
  const acc = account();
  const p = post();
  assert.equal(code(() => pub.guard({ p, role: 'owner', accountId: acc })), 503);
  mode('inbox');
  try {
    assert.equal(code(() => pub.guard({ p, role: 'viewer', accountId: acc })), 403);
    assert.equal(code(() => pub.guard({ p, role: undefined, accountId: acc })), 403);
    assert.equal(code(() => pub.guard({ p: post({ kind: 'video' }), role: 'editor', accountId: acc })), 409);
    assert.equal(code(() => pub.guard({ p: post({ status: 'draft' }), role: 'editor', accountId: acc })), 409);
    assert.equal(code(() => pub.guard({ p: post({ file: false }), role: 'editor', accountId: acc })), 409);
    assert.equal(code(() => pub.guard({ p, role: 'editor', accountId: acc })), null);

    insertPub(p.id, acc, 'in_inbox');
    assert.equal(code(() => pub.guard({ p, role: 'owner', accountId: acc })), 409);

    const sent = post();
    run('UPDATE productions SET publish_id = ? WHERE id = ?', 'v1.x', sent.id);
    assert.equal(pub.liveFor(sent.id).status, 'draft sent');
    assert.equal(code(() => pub.guard({ p: sent, role: 'owner', accountId: acc })), 409);

    const fresh = post();
    for (let i = 0; i < 5; i++) {
      const q = post();
      run(`UPDATE productions SET tiktok_account_id = ?, publish_at = CURRENT_TIMESTAMP WHERE id = ?`, acc, q.id);
    }
    assert.equal(pub.recentSends(acc), 5);
    assert.equal(code(() => pub.guard({ p: fresh, role: 'owner', accountId: acc })), 429);
  } finally { mode(undefined); }
}));

test('a send 25 hours old does not count; one still sending does', () => brand(() => {
  const acc = account();
  const before = pub.recentSends(acc);
  const old = post();
  run(`UPDATE productions SET tiktok_account_id = ?, publish_at = datetime('now', '-25 hours') WHERE id = ?`, acc, old.id);
  assert.equal(pub.recentSends(acc), before);
  insertPub(post().id, acc, 'sending');
  assert.equal(pub.recentSends(acc), before + 1);
}));

test('one live publication per post; a failed one frees the post', () => brand(() => {
  const acc = account();
  const p = post();
  const first = insertPub(p.id, acc).lastInsertRowid;
  assert.throws(() => insertPub(p.id, acc), /UNIQUE/);
  run(`UPDATE publications SET status = 'failed' WHERE id = ?`, first);
  assert.doesNotThrow(() => insertPub(p.id, acc));
  assert.equal(pub.liveFor(p.id).status, 'sending');
}));

test('the doctor lists the posting variables', () => {
  const names = doctor.ENV.map(e => e[0]);
  assert.ok(names.includes('POSTING_MODE') && names.includes('PUBLIC_MEDIA_BASE'));
});
