// A piece's posts (phase 4, part C, 8 Dec 2026): a post sent through social-mcp, or made by hand on any channel, is
// recorded on its piece with POST /api/v1/pieces/:id/post. The piece shows posted with the post's link; a TikTok or
// Instagram post goes into Numbers; on a TikTok account connected through the API the post is linked, so its 24 h, 48 h
// and 7 days checkpoints run. The same job is kept once. No network (the one TikTok call is stubbed), nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-piece-posts-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');

let server, base, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body, chat = false } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(chat ? { 'x-vetto-client': 'mcp', 'x-vetto-conversation': 'conv-posts', 'x-vetto-tool': 'vetto_piece_post' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const approvedPiece = async (subject, extra = {}) => {
  const made = await api('/pieces', { method: 'POST', chat: true, body: { kind: 'video', made_in: 'claude', made_with: 'vetto-studio', subject, script: `Hook: ${subject}`, ...extra } });
  assert.equal(made.ok, true, made.error);
  const ap = await api(`/pieces/${made.piece.id}/state`, { method: 'POST', chat: true, body: { state: 'approved', words: 'Yes, post it', said_by: 'person' } });
  assert.equal(ap.piece.state, 'approved', ap.error);
  return made.piece;
};
const postsOf = uid => all('SELECT * FROM posts WHERE brand_id = 1 AND piece = ? AND removed_at IS NULL', uid);

test('a post made by hand on LinkedIn: the piece shows posted with the link, with no social account at all', async () => {
  assert.equal(one('SELECT COUNT(*) n FROM social_accounts WHERE brand_id = 1').n, 0, 'the brand starts with no account');
  const p = await approvedPiece('Morning bica');
  const url = 'https://www.linkedin.com/posts/cafe-bica_morning-activity-7400000000000000001-abcd';
  // the account on a channel outside Vetto's accounts is the page's name, as the person says it: asked for when missing
  const noAccount = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { url } });
  assert.equal(noAccount.status, 400);
  assert.match(noAccount.error, /account: the page or profile it went out on/);
  const r = await api(`/pieces/${p.id}/post`, { method: 'POST', chat: true, body: { url, account: 'Café Bica (LinkedIn page)', posted_at: '2026-12-08T09:30:00Z' } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.post.platform, 'linkedin', 'the channel is read from the link');
  assert.equal(r.post.source, 'hand');
  assert.deepEqual(r.moved, { from: 'approved', to: 'posted' });
  assert.equal(r.piece.state, 'posted');
  assert.equal(r.piece.state_label, 'posted');
  assert.equal(r.piece.post, url, 'the piece shows its post\'s link');
  assert.equal(r.piece.posts.length, 1);
  assert.deepEqual([r.measurement.checkpoints, r.measurement.numbers_from], [['24h', '48h', '7d'], 'hand'], 'every post has its checkpoints; these ask for numbers');
  assert.match(r.measurement.how, /does not read numbers from LinkedIn/);
  assert.equal(r.numbers, undefined, 'a LinkedIn post is not a line in Numbers');
  assert.equal(one('SELECT account_id FROM board_batches WHERE id = ? AND brand_id = 1', p.batch.id).account_id, 0, 'the batch stays the brand\'s own');
  const read = (await api(`/pieces/${p.id}`)).piece;
  const last = read.history.at(-1);
  assert.deepEqual([last.from, last.to, last.post, last.said_in], ['approved', 'posted', url, 'chat'], 'the move is in the decision log with the post');
  assert.ok(one(`SELECT id FROM learning_events WHERE brand_id = 1 AND action = 'piece_post' AND subject_id = ?`, p.id), 'and the post itself');
  assert.deepEqual({ ...one(`SELECT tool, status FROM steps WHERE brand_id = 1 AND action = '/api/v1/pieces/:id/post' ORDER BY id DESC LIMIT 1`) }, { tool: 'vetto_piece_post', status: 'done' }, 'the call is in the step log');
});

// Proof of phase 4, gap 3: "by hand" and "manual" are the same as "hand", and "hand" is what is kept.
test('source "by hand" or "manual" is kept as hand', async () => {
  for (const [word, n] of [['by hand', 1], ['Manual', 2], ['hand', 3]]) {
    const p = await approvedPiece(`Hand words ${n}`);
    const r = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { url: `https://www.linkedin.com/posts/cafe-bica_hand-activity-74000000000000001${n}-abcd`, account: 'Café Bica (LinkedIn page)', source: word } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.post.source, 'hand', `"${word}" is answered as hand`);
    assert.deepEqual(postsOf(p.id).map(x => x.source), ['hand'], `"${word}" is stored as hand`);
  }
  assert.match((await api(`/pieces/${(await approvedPiece('Hand words 4')).id}/post`, { method: 'POST', body: { url: 'https://www.linkedin.com/posts/x-activity-7400000000000000099-ab', account: 'Café Bica', source: 'pigeon' } })).error, /source: one of social-mcp, hand, import/);
});

test('a TikTok post with no TikTok account in Vetto: refused plainly, nothing changed', async () => {
  const p = await approvedPiece('Rainy bica');
  const r = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'tiktok', url: 'https://www.tiktok.com/@cafebica/video/7400000000000000011', job_id: 'job-none' } });
  assert.equal(r.status, 409);
  assert.match(r.error, /no TikTok account in Vetto yet\. Add it on Posting → Accounts.*Nothing was changed/);
  assert.equal((await api(`/pieces/${p.id}`)).piece.state, 'approved');
  assert.equal(postsOf(p.id).length, 0);
});

test('social-mcp records its post: posted, the link on the piece, into Numbers; the same job twice is kept once', async () => {
  const acct = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Café Bica', 'tiktok', 'cafebica')`).lastInsertRowid);
  const p = await approvedPiece('First coffee');
  const url = 'https://www.tiktok.com/@cafebica/video/7400000000000000021';
  const body = { platform: 'tiktok', account: '@cafebica', url, posted_at: '2026-12-08T10:00:00Z', job_id: 'a1b2c3d4e5' };
  const r = await api(`/pieces/${p.id}/post`, { method: 'POST', chat: true, body });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.piece.state, 'posted');
  assert.equal(r.piece.post, url);
  assert.equal(r.piece.board_status, 'posted');
  assert.equal(r.piece.batch.account, 'Café Bica', 'the brand-level batch takes the account the post went out on');
  assert.deepEqual([r.post.source, r.post.job_id, r.post.post_id, r.post.account], ['social-mcp', 'a1b2c3d4e5', '7400000000000000021', '@cafebica']);
  assert.ok(r.numbers?.production_id, `into Numbers: ${JSON.stringify(r.numbers)}`);
  assert.equal(one('SELECT url FROM hand_posts WHERE production_id = ? AND brand_id = 1', r.numbers.production_id).url, url);
  assert.equal(postsOf(p.id)[0].production_id, r.numbers.production_id);
  assert.deepEqual([r.measurement.checkpoints, r.measurement.numbers_from], [['24h', '48h', '7d'], 'hand'], 'an account posted by hand: its checkpoints ask for the numbers');
  assert.match(r.measurement.how, /@cafebica is posted by hand in Vetto/);
  assert.equal(one('SELECT account_id FROM board_batches WHERE id = ? AND brand_id = 1', p.batch.id).account_id, acct);

  // the same job again (social-mcp asked twice): kept once, the piece unchanged
  const again = await api(`/pieces/${p.id}/post`, { method: 'POST', body });
  assert.equal(again.ok, true, again.error);
  assert.equal(again.already, true);
  assert.equal(postsOf(p.id).length, 1);
  assert.equal(one(`SELECT COUNT(*) n FROM learning_events WHERE brand_id = 1 AND action = 'piece_post' AND subject_id = ?`, p.id).n, 1);
  // the same job on another piece is refused
  const other = await approvedPiece('Second coffee');
  const clash = await api(`/pieces/${other.id}/post`, { method: 'POST', body });
  assert.equal(clash.status, 409);
  assert.match(clash.error, /already recorded on another piece/);
  assert.equal((await api(`/pieces/${other.id}`)).piece.state, 'approved');
});

test('a piece already boosted keeps its state; a second post on Instagram is added; bad input says what to send', async () => {
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Café Bica IG', 'instagram', 'cafebica.ig')`);
  const p = await approvedPiece('Bica at noon');
  await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'tiktok', url: 'https://www.tiktok.com/@cafebica/video/7400000000000000031' } });
  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'boosted' } })).piece.state, 'boosted');
  const ig = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { url: 'https://www.instagram.com/reel/DBica123/?igsh=xyz' } });
  assert.equal(ig.ok, true, ig.error);
  assert.equal(ig.moved, null, 'never back from boosted');
  assert.equal(ig.piece.state, 'boosted');
  assert.equal(ig.post.url, 'https://www.instagram.com/reel/DBica123/', 'the link without the share tracking');
  assert.equal(ig.post.account, '@cafebica.ig', 'the brand\'s only Instagram account');
  assert.equal(ig.piece.post, 'https://www.tiktok.com/@cafebica/video/7400000000000000031', 'the piece keeps its first post');
  assert.equal(ig.piece.posts.length, 2);

  const wrongAccount = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'instagram', account: '@cafebica', url: 'https://www.instagram.com/p/DBica456/' } });
  assert.equal(wrongAccount.status, 400);
  assert.match(wrongAccount.error, /@cafebica is TikTok, and this post is on Instagram/);
  assert.equal((await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'tiktok', url: 'https://example.com/x' } })).status, 400);
  assert.equal((await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'myspace', url: 'https://myspace.com/x', account: 'x' } })).status, 400);
  const future = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'facebook', account: 'Café Bica', url: 'https://www.facebook.com/cafebica/posts/1', posted_at: new Date(Date.now() + 86400000).toISOString() } });
  assert.match(future.error, /in the future/);
  assert.equal((await api('/pieces/pc_nothere/post', { method: 'POST', body: { platform: 'x', account: 'x', url: 'https://x.com/a/status/1' } })).status, 404);
});

test('a TikTok video on a connected account: linked, so the 24 h / 48 h / 7 days checkpoints run (TikTok stubbed)', async () => {
  const now = Math.floor(Date.now() / 1000);
  const tt = Number(run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', 'open-bica', 'token-test', 'refresh-test', ?, ?, 'video.list')`, now + 86400, now + 86400).lastInsertRowid);
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle, tiktok_account_id) VALUES (1, 'Bica live', 'tiktok', 'bicalive', ?)`, tt);
  const p = await approvedPiece('Live bica');
  const vid = '7400000000000000041';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    if (!String(url).startsWith('https://open.tiktokapis.com/')) return realFetch(url, opts);
    const asked = JSON.parse(opts.body).filters.video_ids;
    const videos = asked.filter(v => v === vid).map(v => ({ id: v, share_url: `https://www.tiktok.com/@bicalive/video/${v}`, view_count: 120, like_count: 9, comment_count: 1, share_count: 2, create_time: now }));
    return new Response(JSON.stringify({ data: { videos }, error: { code: 'ok', message: '' } }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const r = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'tiktok', account: '@bicalive', url: `https://www.tiktok.com/@bicalive/video/${vid}`, job_id: 'live-job' } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.numbers?.error, undefined, JSON.stringify(r.numbers));
    assert.deepEqual(r.measurement.checkpoints, ['24h', '48h', '7d']);
    assert.ok(r.measurement.due['24h'] && r.measurement.due['7d']);
    const prod = one('SELECT tiktok_video_id, tiktok_account_id FROM productions WHERE id = ? AND brand_id = 1', r.numbers.production_id);
    assert.deepEqual([prod.tiktok_video_id, prod.tiktok_account_id], [vid, tt], 'linked: the 6-hour run pulls it and keeps its checkpoints');
    assert.equal(one('SELECT COUNT(*) n FROM hand_posts WHERE production_id = ? AND brand_id = 1', r.numbers.production_id).n, 0, 'the row kept by hand became the linked post');
    // M3: one post, one row: the piece's record, counted into Numbers and linked, is the same row, kept (not deleted)
    assert.deepEqual(all('SELECT kind, piece, post_id, job_id, source FROM posts WHERE brand_id = 1 AND production_id = ? AND removed_at IS NULL', r.numbers.production_id).map(x => ({ ...x })),
      [{ kind: 'linked', piece: p.id, post_id: vid, job_id: 'live-job', source: 'social-mcp' }]);
    assert.equal(r.post.post_id, vid, 'the answer still shows the piece\'s post');
    assert.ok(one(`SELECT id FROM metric_snapshots WHERE production_id = ? AND brand_id = 1 AND source = 'tiktok'`, r.numbers.production_id), 'its first numbers are in');
  } finally { globalThis.fetch = realFetch; }
});
