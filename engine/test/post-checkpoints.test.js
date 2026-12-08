// Measurement per piece (phase 5, part 4, 8 Dec 2026): every post gets its 24 h, 48 h and 7 days checkpoints, however
// it went out. A post Vetto cannot read by itself (by hand, Instagram, a test account that exists only in Vetto, another
// channel) asks for its numbers when a checkpoint is due; they come in by hand through the page, /api/v1 and the MCP,
// with the source "hand". The reader per piece shows each post with its checkpoints. No network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-post-checkpoints-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');
const cps = await import('../lib/post-checkpoints.js');
const posted = await import('../lib/posted.js');

const H = 3600000;
let server, base, key, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  // the phase 3 brand's test account: it exists only in Vetto, so nothing can be read from it
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Café Bica (test)', 'instagram', 'cafebica.proof')`);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body, chat = false } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(chat ? { 'x-vetto-client': 'mcp', 'x-vetto-conversation': 'conv-measure' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const page = (u, body) => fetch(base + u, body ? { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }
  : { headers: { cookie } });
const approvedPiece = async subject => {
  const made = await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', made_with: 'vetto-studio', subject, script: `Hook: ${subject}` } });
  assert.equal(made.ok, true, made.error);
  assert.equal((await api(`/pieces/${made.piece.id}/state`, { method: 'POST', body: { state: 'approved', words: 'Yes', said_by: 'person' } })).piece.state, 'approved');
  return made.piece;
};
const ago = h => new Date(Date.now() - h * H).toISOString();
const states = r => r.posts[0].checkpoints.map(c => [c.mark, c.state]);

test('a post made by hand on the test account gets 3 checkpoints, and takes the numbers entered by hand', async () => {
  const p = await approvedPiece('Bica proof');
  const rec = await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'instagram', account: '@cafebica.proof', url: 'https://www.instagram.com/reel/DBicaProof1/', posted_at: ago(30) } });
  assert.equal(rec.ok, true, rec.error);
  assert.equal(rec.post.source, 'hand');
  assert.deepEqual(rec.measurement.checkpoints, ['24h', '48h', '7d'], 'a post made by hand has its three checkpoints too');
  assert.equal(rec.measurement.numbers_from, 'hand');
  assert.match(rec.measurement.how, /asks for the numbers when it is due/);

  // the reader per piece: one post, three checkpoints; the 24 h one asks now
  const m = await api(`/pieces/${p.id}/measure`);
  assert.equal(m.ok, true, m.error);
  assert.equal(m.piece.id, p.id);
  assert.equal(m.posts.length, 1);
  assert.equal(m.posts[0].how, 'hand');
  assert.equal(m.posts[0].checkpoints.length, 3);
  assert.deepEqual(states(m), [['24h', 'due'], ['48h', 'upcoming'], ['7d', 'upcoming']]);
  assert.deepEqual(m.checkpoints, { taken: 0, due: 1, waiting: 0, upcoming: 2, missed: 0 });
  assert.equal(m.next.mark, '24h');
  assert.match(m.says, /1 checkpoint asks for numbers now/);
  const key0 = m.posts[0].key;
  assert.match(key0, /^p\d+:instagram$/, 'the post is in Numbers, so it is keyed by its production');

  // the brand's due list names it
  const due = await api('/checkpoints');
  assert.ok(due.due.some(c => c.post === key0 && c.mark === '24h' && c.piece.id === p.id), JSON.stringify(due));

  // numbers entered by hand through /api/v1: source hand, the piece measured at 24 h, the numbers in Numbers too
  const bad = await api('/checkpoints', { method: 'POST', body: { piece: p.id, mark: '24h', views: 'lots' } });
  assert.equal(bad.status, 400);
  const e = await api('/checkpoints', { method: 'POST', chat: true, body: { piece: p.id, mark: '24 h', views: '1.2K', likes: 80, comments: '' } });
  assert.equal(e.ok, true, e.error);
  assert.deepEqual([e.checkpoint.state, e.checkpoint.source, e.checkpoint.numbers.views, e.checkpoint.numbers.likes, e.checkpoint.numbers.comments], ['taken', 'hand', 1200, 80, null]);
  assert.equal(e.replaced, false);
  assert.equal(e.piece.state, 'measured_24h', 'a taken checkpoint moves the piece forward');
  const snap = one(`SELECT source, views FROM metric_snapshots WHERE production_id = ? AND brand_id = 1 ORDER BY id DESC LIMIT 1`, Number(key0.slice(1).split(':')[0]));
  assert.deepEqual({ ...snap }, { source: 'typed:instagram', views: 1200 }, 'the numbers show in Numbers as typed');
  const ev = one(`SELECT payload FROM learning_events WHERE brand_id = 1 AND action = 'checkpoint' AND subject_type = 'piece' AND subject_id = ? ORDER BY id DESC LIMIT 1`, p.id);
  assert.equal(JSON.parse(ev.payload).source, 'hand', 'the checkpoint is in the decision log');
  const history = (await api(`/pieces/${p.id}`)).piece.history;
  assert.deepEqual([history.at(-1).from, history.at(-1).to, history.at(-1).said_in], ['posted', 'measured_24h', 'chat']);

  // the 48 h one is not due yet: refused, nothing saved
  const early = await api('/checkpoints', { method: 'POST', body: { piece: p.id, mark: '48h', views: 2000 } });
  assert.equal(early.status, 409);
  assert.match(early.error, /not due yet/);

  // later: 48 h and 7 days entered by hand (the clock moved on), each taken, the piece at measured (7 days)
  const posted0 = Date.parse(m.posts[0].posted_at);
  const at50 = cps.enter({ post: key0, mark: '48h', views: 2100 }, 1, { now: posted0 + 50 * H });
  assert.deepEqual([at50.checkpoint.state, at50.checkpoint.source, at50.piece.state], ['taken', 'hand', 'measured_48h']);
  const at8d = cps.enter({ post: key0, mark: '7d', views: 5400, saves: 12 }, 1, { now: posted0 + 8 * 24 * H });
  assert.equal(at8d.piece.state, 'measured_7d');
  const all3 = cps.forPiece(p.id, { now: posted0 + 8 * 24 * H });
  assert.deepEqual(states(all3), [['24h', 'taken'], ['48h', 'taken'], ['7d', 'taken']]);
  assert.ok(all3.posts[0].checkpoints.every(c => c.source === 'hand'));
  assert.deepEqual([all3.posts[0].latest.mark, all3.posts[0].latest.views, all3.posts[0].latest.saves], ['7d', 5400, 12]);
  assert.equal(all3.says, 'Every checkpoint is in.');

  // again: replaced, not added
  const again = cps.enter({ post: key0, mark: '7d', views: 5500 }, 1, { now: posted0 + 9 * 24 * H });
  assert.equal(again.replaced, true);
  assert.equal(one('SELECT COUNT(*) n FROM post_checkpoints WHERE brand_id = 1 AND post = ?', key0).n, 3);
});

test('a checkpoint left too long is missed, not due; numbers for it are refused', async () => {
  const p = await approvedPiece('Late bica');
  await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'linkedin', account: 'Café Bica (LinkedIn page)', url: 'https://www.linkedin.com/posts/cafe-bica_late-1', posted_at: ago(60) } });
  const m = await api(`/pieces/${p.id}/measure`);
  assert.match(m.posts[0].key, /^pp\d+$/, 'a post outside Numbers is keyed by its piece post');
  assert.deepEqual(states(m), [['24h', 'missed'], ['48h', 'due'], ['7d', 'upcoming']]);
  const r = await api('/checkpoints', { method: 'POST', body: { piece: p.id, mark: '24h', views: 10 } });
  assert.equal(r.status, 409);
  assert.match(r.error, /closed at .*The 48 h one is open now/);
  const ok = await api('/checkpoints', { method: 'POST', body: { post: m.posts[0].key, mark: '48h', likes: 7 } });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.checkpoint.numbers.likes, 7);
  assert.equal(ok.piece.state, 'measured_48h');
  assert.equal(all(`SELECT 1 FROM metric_snapshots WHERE source LIKE 'typed:linkedin%'`).length, 0, 'a LinkedIn post is no line in Numbers');
});

test('numbers typed on Numbers while a checkpoint is open count for it; the page asks and takes them too', async () => {
  const p = await approvedPiece('Typed bica');
  await api(`/pieces/${p.id}/post`, { method: 'POST', body: { platform: 'instagram', account: '@cafebica.proof', url: 'https://www.instagram.com/reel/DBicaTyped/', posted_at: ago(26) } });
  const m0 = await api(`/pieces/${p.id}/measure`);
  const key0 = m0.posts[0].key, prod = Number(key0.slice(1).split(':')[0]);
  // the Numbers page shows the due checkpoint with its own form
  const html = await (await page('/to-post/tonight')).text();
  assert.match(html, /Checkpoints due · \d/);
  assert.ok(html.includes(`value="${key0}"`), 'its form names the post');
  // typed in the post's own card (posted.typeNumbers): the open 24 h checkpoint takes them, source hand
  assert.equal(posted.typeNumbers(prod, 'instagram', { views: '300', likes: '21' }), true);
  const m1 = await api(`/pieces/${p.id}/measure`);
  assert.deepEqual([m1.posts[0].checkpoints[0].state, m1.posts[0].checkpoints[0].source, m1.posts[0].checkpoints[0].numbers.views], ['taken', 'hand', 300]);
  assert.equal(m1.piece.state, 'measured_24h');

  // the page's own form, for another post
  const q = await approvedPiece('Page bica');
  await api(`/pieces/${q.id}/post`, { method: 'POST', body: { platform: 'facebook', account: 'Café Bica', url: 'https://www.facebook.com/cafebica/posts/2', posted_at: ago(25) } });
  const qk = (await api(`/pieces/${q.id}/measure`)).posts[0].key;
  const r = await page('/to-post/checkpoints', { post: qk, mark: '24h', views: '1,204', shares: '3' });
  assert.equal(r.status, 302);
  const q1 = await api(`/pieces/${q.id}/measure`);
  assert.deepEqual([q1.posts[0].checkpoints[0].source, q1.posts[0].checkpoints[0].numbers.views, q1.posts[0].checkpoints[0].numbers.shares], ['hand', 1204, 3]);
  assert.equal(one(`SELECT entered_by FROM post_checkpoints WHERE brand_id = 1 AND post = ? AND mark = '24h'`, qk).entered_by, 2, 'who typed them');
});

test('a post on a TikTok account connected through the API is pulled: its checkpoints wait, numbers are not typed', async () => {
  const now = Math.floor(Date.now() / 1000);
  run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES (1, 'real', 'open-measure', 'token-test', 'refresh-test', ?, ?, 'video.list')`, now + 86400, now + 86400);
  try {
    const prod = Number(run(`INSERT INTO productions (brand_id, kind, status, title, tiktok_video_id, tiktok_linked_at) VALUES (1, 'upload', 'done', 'Pulled', '7400000000000000999', datetime('now', '-30 hours'))`).lastInsertRowid);
    const due = cps.due();
    assert.ok(due.waiting.some(c => c.post === `p${prod}:tiktok` && c.mark === '24h'), 'waiting for the pull, not asking');
    assert.ok(!due.due.some(c => c.post === `p${prod}:tiktok`));
    assert.throws(() => cps.enter({ post: `p${prod}:tiktok`, mark: '24h', views: 5 }), /pulled from TikTok every 6 hours/);
  } finally { run(`DELETE FROM tiktok_accounts WHERE open_id = 'open-measure'`); }
});
