// A production's own TikTok post (lib/posted.js, routes/posting.js): a draft only has a publish_id, so once it is
// posted a person pastes the post's link on the production's page; the video id is read from it, and the scheduler
// pulls the post's numbers into metric_snapshots, as for sprint variants. The unit page shows views and share rate per
// piece. TikTok runs in demo mode; one test stubs the Display API in real mode. No network, nothing paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-posted-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});

// A database from before: metric_snapshots had variant_id NOT NULL, and it holds a variant's numbers.
{
  const old = new DatabaseSync(path.join(dir, 'engine.db'), { enableForeignKeyConstraints: false });
  old.exec(`CREATE TABLE metric_snapshots (
    id INTEGER PRIMARY KEY, variant_id INTEGER NOT NULL REFERENCES variants(id), source TEXT NOT NULL,
    impressions INTEGER, views INTEGER, views_2s INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
    saves INTEGER, clicks INTEGER, results INTEGER, spend REAL, taken_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO metric_snapshots (variant_id, source, views, shares) VALUES (7, 'manual', 100, 3);`);
  old.close();
}

const posted = await import('../lib/posted.js');
const tiktok = await import('../lib/tiktok.js');
const production = await import('../lib/production.js');
const scheduler = await import('../lib/scheduler.js');
const { createApp } = await import('../server.js');
const { db, one, all, run } = await import('../lib/db.js');
const { UPLOAD_DIR } = await import('../lib/config.js');

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=2&password=test-password-only' });
  cookies[2] = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await fetch(base + u, { headers: { cookie: cookies[2] } })).text();
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[2], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const snapshots = id => all('SELECT * FROM metric_snapshots WHERE production_id = ? ORDER BY id', id);

// A finished piece of a content unit: someone's own video with our words, ready to post.
const radarId = Number(run(`INSERT INTO radar_items (url, platform, why, analysis, analysis_status) VALUES ('https://www.tiktok.com/@a/video/1', 'tiktok', 'the group chat never decides', ?, 'done')`,
  JSON.stringify({ format_name: 'POV group chat', adaptations: [{ title: 'Group chat', hook: 'Who picks dinner?' }] })).lastInsertRowid);
const finished = title => {
  const file = `prod-test-${Math.random().toString(16).slice(2)}.mp4`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', path.join(UPLOAD_DIR, file)]);
  return Number(run(`INSERT INTO productions (kind, upload_kind, title, radar_item_id, adaptation, status, duration, outputs) VALUES ('upload', 'video', ?, ?, 0, 'done', 1, ?)`,
    title, radarId, JSON.stringify([{ kind: 'video', file, label: 'Video 9:16', mime: 'video/mp4' }])).lastInsertRowid);
};

test('metric_snapshots from before is rebuilt once: production rows have no variant, the old rows stay', () => {
  const cols = db.prepare('PRAGMA table_info(metric_snapshots)').all();
  assert.ok(cols.some(c => c.name === 'production_id'));
  assert.equal(cols.find(c => c.name === 'variant_id').notnull, 0);
  assert.deepEqual({ ...one('SELECT variant_id, source, views, shares FROM metric_snapshots') }, { variant_id: 7, source: 'manual', views: 100, shares: 3 });
});

test('the video id comes from a post link, a photo post, the id itself or a short link from the app', async () => {
  assert.deepEqual(await posted.postOf('https://www.tiktok.com/@feedme/video/7412345678901234567?is_from_webapp=1&sender_device=pc'),
    { id: '7412345678901234567', url: 'https://www.tiktok.com/@feedme/video/7412345678901234567' });
  assert.equal((await posted.postOf('https://www.tiktok.com/@feedme/photo/7412345678901234568')).id, '7412345678901234568');
  assert.deepEqual(await posted.postOf(' 7412345678901234569 '), { id: '7412345678901234569', url: null });
  assert.equal((await posted.postOf('www.tiktok.com/@feedme/video/7412345678901234571')).url, 'https://www.tiktok.com/@feedme/video/7412345678901234571', 'without https://');
  const follow = async () => 'https://www.tiktok.com/@feedme/video/7412345678901234570?_r=1';
  assert.equal((await posted.postOf('https://vm.tiktok.com/ZMabc123/', { follow })).id, '7412345678901234570');
  await assert.rejects(posted.postOf('https://vm.tiktok.com/ZMabc123/', { follow: async () => null }), /no video id/);
  await assert.rejects(posted.postOf('https://www.tiktok.com/@feedme'), /no video id/);
  await assert.rejects(posted.postOf('https://example.com/video/7412345678901234567'), /Paste the link of the TikTok post/);
  await assert.rejects(posted.postOf(''), /Paste the link of the TikTok post/);
});

test('demo: the draft is posted, its link pasted, and its views and share rate show on the production and the unit', async () => {
  tiktok.connectDemo();
  const id = finished('Who picks dinner');
  let page = await get(`/productions/${id}`);
  assert.match(page, /Once it is posted, paste the post's link here/);
  assert.match(page, /action="\/productions\/\d+\/tiktok\/link#tiktok"/);

  assert.match(msg(await post(`/productions/${id}/tiktok`, {})), /Sent/);
  const pub = production.get(id).publish_id;
  assert.match(pub, /^demo_pub_/, 'a draft has only a publish_id');
  assert.equal(production.get(id).tiktok_video_id, null);
  page = await get(`/productions/${id}`);
  assert.match(page, /Demo: post the draft/);
  assert.match(msg(await post(`/productions/${id}/tiktok/simulate`, {})), /Demo: the draft is posted/);
  const link = posted.demoLink(production.get(id));
  assert.match(link, /^https:\/\/www\.tiktok\.com\/@demo\/video\/\d+$/);
  page = await get(`/productions/${id}`);
  assert.ok(page.includes(`value="${link}"`), 'the demo link is ready to paste');
  assert.doesNotMatch(page, /Demo: post the draft/);

  assert.match(msg(await post(`/productions/${id}/tiktok/link`, { url: 'not a link' })), /Paste the link of the TikTok post/);
  assert.match(msg(await post(`/productions/${id}/tiktok/link`, { url: 'https://www.tiktok.com/@demo/video/123456789012345678' })), /not on the connected TikTok account/);
  assert.match(msg(await post(`/productions/${id}/tiktok/link`, { url: `${link}?is_from_webapp=1` })), /Linked\. The first numbers were pulled\./);
  const p = production.get(id);
  assert.equal(p.tiktok_video_id, link.split('/').pop());
  assert.equal(p.tiktok_share_url, link);
  const [first] = snapshots(id);
  assert.equal(first.variant_id, null);
  assert.equal(first.source, 'tiktok');
  assert.ok(first.views > 0 && first.shares > 0);
  const rate = `share rate ${(first.shares / first.views * 100).toFixed(2)}%`;

  page = await get(`/productions/${id}`);
  assert.match(page, new RegExp(`Posted: <a href="${link}"[^>]*>${p.tiktok_video_id}</a>`));
  assert.ok(page.includes(`${first.views.toLocaleString('en')} views · ${rate}`));
  assert.match(page, /Change the post/);
  const unit = await get(`/units/${radarId}`);
  assert.match(unit, /<dt>On TikTok<\/dt><dd><a href="https:\/\/www\.tiktok\.com\/@demo\/video\/\d+"[^>]*>posted<\/a> · [\d,]+ views · share rate \d+\.\d\d%/);

  // The same post cannot measure two pieces.
  const other = finished('Another piece');
  assert.match(msg(await post(`/productions/${other}/tiktok/link`, { url: link })), new RegExp(`already linked to production #${id}`));
  assert.match(msg(await post(`/productions/${other}/tiktok/pull`, {})), /Link the TikTok post first/);

  // The scheduler pulls it every 6 hours, as it pulls the sprint variants; the button does the same now.
  run(`DELETE FROM settings WHERE key = 'last_metrics_pull'`);
  await scheduler.tick(new Date());
  assert.equal(snapshots(id).length, 2);
  assert.match(msg(await post(`/productions/${id}/tiktok/pull`, {})), /Numbers updated/);
  assert.equal(snapshots(id).length, 3);
  assert.equal(posted.latest(id).id, snapshots(id).at(-1).id);

  // Deleting the piece removes its numbers.
  production.remove(id);
  assert.equal(snapshots(id).length, 0);
  production.remove(other);
});

test('real mode: the Display API is read 20 posts at a time; a post must be on the connected account', async () => {
  run('DELETE FROM tiktok_accounts');
  const now = Math.floor(Date.now() / 1000);
  run(`INSERT INTO tiktok_accounts (mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
    VALUES ('real', 'open-test', 'token-test', 'refresh-test', ?, ?, 'video.list')`, now + 86400, now + 86400);
  const ids = Array.from({ length: 25 }, (_, i) => String(7400000000000000000n + BigInt(i)));
  const rows = ids.map(v => {
    const id = finished(`Piece ${v}`);
    run('UPDATE productions SET tiktok_video_id = ? WHERE id = ?', v, id);
    return id;
  });
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    if (!String(url).startsWith('https://open.tiktokapis.com/')) return realFetch(url, opts);
    assert.match(String(url), /^https:\/\/open\.tiktokapis\.com\/v2\/video\/query\/\?fields=/);
    assert.equal(opts.headers.Authorization, 'Bearer token-test');
    const asked = JSON.parse(opts.body).filters.video_ids;
    calls.push(asked);
    const videos = asked.filter(v => ids.includes(v)).map(v => ({ id: v, share_url: `https://www.tiktok.com/@feedme/video/${v}`, view_count: 1000, like_count: 80, comment_count: 5, share_count: 25 }));
    return new Response(JSON.stringify({ data: { videos }, error: { code: 'ok', message: '' } }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    assert.equal(await posted.pullAll(), 25);
    assert.deepEqual(calls.map(c => c.length), [20, 5]);
    assert.equal(posted.latest(rows[0]).share_rate, 0.025);
    assert.equal(posted.metricsText(posted.latest(rows[0])), '1,000 views · share rate 2.50%');
    const fresh = finished('Not on the account');
    await assert.rejects(posted.link(fresh, 'https://www.tiktok.com/@someone/video/7499999999999999999'), /not on the connected TikTok account/);
    assert.equal(production.get(fresh).tiktok_video_id, null);
  } finally { globalThis.fetch = realFetch; }
});
