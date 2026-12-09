// Ledger capture at posting: inbox sends, posted links (with whether the live caption differs), manual posts and their
// undo. TikTok is stubbed at fetch with a sentinel token that must never reach a ledger row. No network, nothing paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-posting-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

await import('../server.js');
const posted = await import('../lib/posted.js');
const ailabel = await import('../lib/ailabel.js');
const ledger = await import('../lib/ledger.js');
const { run, one } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const SENTINEL = 'SENTINEL-ACCESS-TOKEN-9f3a';
const now = Math.floor(Date.now() / 1000);
run('DELETE FROM tiktok_accounts');
run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope)
  VALUES (1, 'real', 'open-test', ?, 'SENTINEL-REFRESH-1b2c', ?, ?, 'video.list,video.upload')`, SENTINEL, now + 86400, now + 86400);

const finished = (caption) => {
  const file = `led-test-${Math.random().toString(16).slice(2)}.mp4`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', path.join(UPLOADS, file)]);
  return Number(run(`INSERT INTO productions (brand_id, kind, upload_kind, title, adaptation, status, duration, outputs, overlay) VALUES (1, 'upload', 'video', 'T', 0, 'done', 1, ?, ?)`,
    JSON.stringify([{ kind: 'video', file, label: 'Video 9:16', mime: 'video/mp4' }]), JSON.stringify({ caption })).lastInsertRowid);
};
const evs = (action) => ledger.events({ kind: action === 'send' ? 'decide' : 'outcome', action });
const stub = (videos) => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/v2/post/publish/inbox/video/init/')) return new Response(JSON.stringify({ data: { publish_id: 'v_pub_123', upload_url: 'https://upload.test/put' }, error: { code: 'ok' } }), { headers: { 'content-type': 'application/json' } });
    if (u === 'https://upload.test/put') return new Response('', { status: 200 });
    if (u.startsWith('https://open.tiktokapis.com/v2/video/query/')) {
      const asked = JSON.parse(opts.body).filters.video_ids;
      return new Response(JSON.stringify({ data: { videos: videos.filter(v => asked.includes(v.id)) }, error: { code: 'ok' } }), { headers: { 'content-type': 'application/json' } });
    }
    return real(url, opts);
  };
  return () => { globalThis.fetch = real; };
};
const noSecrets = () => {
  const all = JSON.stringify(ledger.events());
  assert.ok(!all.includes(SENTINEL) && !all.includes('SENTINEL-REFRESH') && !/Bearer/.test(all), 'no token in any ledger row');
};

test('sending to the TikTok inbox records send with publish_id', async () => {
  const id = finished('cap');
  const restore = stub([]);
  try { await ailabel.sendProduction(id, { userId: 2 }); } finally { restore(); }
  const e = evs('send').filter(r => r.subject_id === String(id));
  assert.equal(e.length, 1);
  assert.equal(e[0].subject_type, 'production');
  assert.equal(e[0].payload.channel, 'tiktok_inbox'); assert.equal(e[0].payload.publish_id, 'v_pub_123');
  assert.ok(e[0].payload.account_id);
  assert.equal(e[0].actor_id, 2);
  noSecrets();
});

test('linking a posted video records posted with how=link and caption_changed', async () => {
  const id = finished('Our caption #fyp');
  const vid = '7500000000000000001';
  const restore = stub([{ id: vid, share_url: `https://www.tiktok.com/@feedme/video/${vid}`, video_description: 'Edited in the app', view_count: 1 }]);
  try { await posted.link(id, `https://www.tiktok.com/@feedme/video/${vid}`); } finally { restore(); }
  const e = evs('posted').filter(r => r.subject_id === String(id));
  assert.equal(e.length, 1);
  assert.deepEqual([e[0].payload.posted, e[0].payload.how, e[0].payload.caption_changed], [true, 'link', true]);
  assert.equal(e[0].payload.caption_sent, 'Our caption #fyp'); assert.equal(e[0].payload.caption_live, 'Edited in the app');
  noSecrets();
});

test('a live caption equal to the one sent is caption_changed false', async () => {
  const id = finished('Same words');
  const vid = '7500000000000000002';
  const restore = stub([{ id: vid, video_description: ' Same words ', view_count: 1 }]);
  try { await posted.link(id, `https://www.tiktok.com/@feedme/video/${vid}`); } finally { restore(); }
  assert.equal(evs('posted').find(r => r.subject_id === String(id)).payload.caption_changed, false);
});

test('linking twice records posted once', async () => {
  const id = finished('Twice');
  const vid = '7500000000000000003';
  const restore = stub([{ id: vid, video_description: 'x', view_count: 1 }]);
  try {
    await posted.link(id, `https://www.tiktok.com/@feedme/video/${vid}`);
    await posted.link(id, `https://www.tiktok.com/@feedme/video/${vid}`);
  } finally { restore(); }
  assert.equal(evs('posted').filter(r => r.subject_id === String(id)).length, 1);
});

test('markPosted records posted how=manual; unmark records undo with parent', async () => {
  const id = finished('By hand');
  await posted.markPosted(id, 'https://www.instagram.com/p/ABC123xyz/', { userId: 2 });
  const e = evs('posted').filter(r => r.subject_id === String(id));
  assert.equal(e.length, 1);
  assert.deepEqual([e[0].payload.posted, e[0].payload.how], [true, 'manual']);
  const m = one('SELECT id FROM hand_posts WHERE production_id = ?', id);
  posted.unmark(m.id);
  const u = ledger.events({ kind: 'decide', action: 'undo' }).filter(r => r.subject_id === String(id));
  assert.equal(u.length, 1);
  assert.equal(u[0].parent_id, e[0].id); assert.equal(u[0].payload.undid, 'posted');
});

test('markWithoutLink records posted how=manual', () => {
  const id = finished('Queue');
  posted.markWithoutLink(id, { userId: 2 });
  const e = evs('posted').filter(r => r.subject_id === String(id));
  assert.equal(e.length, 1); assert.equal(e[0].payload.how, 'manual');
});

test('mark, unmark, mark again records two posted rows and one undo parented on the first', () => {
  const id = finished('Again');
  posted.markWithoutLink(id, { userId: 2 });
  const m1 = one('SELECT id FROM hand_posts WHERE production_id = ?', id);
  posted.unmark(m1.id, { userId: 2 });
  posted.markWithoutLink(id, { userId: 2 });
  const e = evs('posted').filter(r => r.subject_id === String(id));
  assert.equal(e.length, 2);
  const u = ledger.events({ kind: 'decide', action: 'undo' }).filter(r => r.subject_id === String(id));
  assert.equal(u.length, 1);
  assert.equal(u[0].parent_id, e[0].id); assert.equal(u[0].actor_id, 2);
});

test('linking to video A then video B records two posted rows', async () => {
  const id = finished('Relink');
  const [a, b] = ['7500000000000000011', '7500000000000000012'];
  const restore = stub([{ id: a, video_description: 'x', view_count: 1 }, { id: b, video_description: 'y', view_count: 1 }]);
  try {
    await posted.link(id, `https://www.tiktok.com/@feedme/video/${a}`);
    await posted.link(id, `https://www.tiktok.com/@feedme/video/${b}`);
  } finally { restore(); }
  assert.equal(evs('posted').filter(r => r.subject_id === String(id)).length, 2);
});

test('link records the actor; caption_live is null without video_description even with a title', async () => {
  const id = finished('Actor');
  const vid = '7500000000000000021';
  const restore = stub([{ id: vid, title: 'A title', view_count: 1 }]);
  try { await posted.link(id, `https://www.tiktok.com/@feedme/video/${vid}`, { userId: 2 }); } finally { restore(); }
  const e = evs('posted').find(r => r.subject_id === String(id));
  assert.equal(e.actor_id, 2);
  assert.equal(e.payload.caption_live, null); assert.equal(e.payload.caption_changed, null);
});

test('addLink forwards the actor to link', async () => {
  const id = finished('AddLink');
  const vid = '7500000000000000031';
  const restore = stub([{ id: vid, video_description: 'z', view_count: 1 }]);
  try {
    posted.markWithoutLink(id, { userId: 3 });
    const m = one('SELECT id FROM hand_posts WHERE production_id = ?', id);
    await posted.addLink(m.id, `https://www.tiktok.com/@feedme/video/${vid}`, { userId: 4 });
  } finally { restore(); }
  const e = evs('posted').filter(r => r.subject_id === String(id));
  assert.equal(e.at(-1).actor_id, 4);
});

// Before M3 (9 Dec 2026) manual_posts reused a deleted row's id; its rows keep their ids in posts, so the decision log's
// keys of a reused id stay as they were. A post is removed, never deleted, now: the tests below delete the row by hand to
// stand for that history.
const forget = id => run('DELETE FROM posts WHERE id = ? AND brand_id = 1', id);

test('a reused manual_posts id (as results-log and stats-import reused them) still records posted and undo each time', () => {
  const a = finished('Reuse A'), b = finished('Reuse B');
  posted.markWithoutLink(a, { userId: 2 });
  const mid = one('SELECT id FROM hand_posts WHERE production_id = ?', a).id;
  posted.unmark(mid);
  assert.ok(one('SELECT removed_at FROM posts WHERE id = ? AND brand_id = 1', mid).removed_at, 'a post marked by mistake is removed, not deleted');
  forget(mid);
  // a raw insert like results-log.js / stats-import.js did: SQLite hands the freed id to the new row
  const again = Number(run(`INSERT INTO posts (brand_id, production_id, platform, post_id, url, posted_by) VALUES (1, ?, 'tiktok', NULL, NULL, 2)`, b).lastInsertRowid);
  assert.equal(again, mid);
  posted.unmark(again);
  forget(again);
  const pa = evs('posted').filter(r => r.subject_id === String(a));
  const ub = ledger.events({ kind: 'decide', action: 'undo' }).filter(r => r.subject_id === String(b));
  assert.equal(pa.length, 1);
  assert.equal(ub.length, 1);   // the raw row logged no posted event of its own: its undo has no parent
  // a post marked again on the same id gets the next generation
  const c = finished('Reuse C');
  posted.markWithoutLink(c, { userId: 2 });
  const m3 = one('SELECT id FROM hand_posts WHERE production_id = ?', c).id;
  assert.equal(m3, mid);
  const pc = evs('posted').find(r => r.subject_id === String(c));
  assert.ok(pc, 'second mark on a reused id records posted');
  posted.unmark(m3);
  const uc = ledger.events({ kind: 'decide', action: 'undo' }).find(r => r.subject_id === String(c));
  assert.ok(uc && uc.parent_id === pc.id, 'its undo is parented on its own posted row');
});

test('addLink after markWithoutLink records a link row parented to the manual row, marked superseding', async () => {
  const id = finished('Collapse');
  const vid = '7500000000000000041';
  const restore = stub([{ id: vid, video_description: 'q', view_count: 1 }]);
  try {
    posted.markWithoutLink(id, { userId: 2 });
    const m = one('SELECT id FROM hand_posts WHERE production_id = ?', id);
    await posted.addLink(m.id, `https://www.tiktok.com/@feedme/video/${vid}`, { userId: 2 });
  } finally { restore(); }
  const e = evs('posted').filter(r => r.subject_id === String(id));
  assert.equal(e.length, 2);
  assert.equal(e[1].payload.how, 'link'); assert.equal(e[1].payload.supersedes, 'manual'); assert.equal(e[1].parent_id, e[0].id);
});

test('an undo of a raw row on a reused id is not parented on another production\'s posted event', async () => {
  const a = finished('Foreign A'), b = finished('Foreign B');
  const vid = '7500000000000000051';
  const restore = stub([{ id: vid, video_description: 'f', view_count: 1 }]);
  let mid;
  try {
    posted.markWithoutLink(a, { userId: 2 });
    mid = one('SELECT id FROM hand_posts WHERE production_id = ?', a).id;
    await posted.addLink(mid, `https://www.tiktok.com/@feedme/video/${vid}`, { userId: 2 });   // the row becomes the linked post, no undo
  } finally { restore(); }
  assert.equal(one('SELECT kind FROM posts WHERE id = ? AND brand_id = 1', mid).kind, 'linked');
  forget(mid);   // as before M3, when the link deleted the row kept by hand
  const again = Number(run(`INSERT INTO posts (brand_id, production_id, platform, post_id, url, posted_by) VALUES (1, ?, 'tiktok', NULL, NULL, 2)`, b).lastInsertRowid);
  assert.equal(again, mid);
  posted.unmark(again);
  const ub = ledger.events({ kind: 'decide', action: 'undo' }).filter(r => r.subject_id === String(b));
  assert.equal(ub.length, 1);
  assert.equal(ub[0].parent_id, null, 'no parent: b has no posted event');
  const ea = evs('posted').filter(r => r.subject_id === String(a));
  assert.ok(!ub.some(u => ea.some(e => e.id === u.parent_id)));
});
