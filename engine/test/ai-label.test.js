// The TikTok AI label tick (lib/ailabel.js, routes/posting.js): a draft cannot carry the label, so an AI-made piece goes
// to the TikTok drafts only after a person ticks "I will turn on TikTok's AI label for this post". The server refuses
// without the tick; the production page and the unit and showcase cards show who ticked it and when.
// TikTok runs in demo mode: the draft is recorded locally, nothing leaves the laptop.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ailabel-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const ailabel = await import('../lib/ailabel.js');
const { aiOf } = await import('../lib/ads.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { UPLOAD_DIR } = await import('../lib/config.js');

const clip = path.join(UPLOAD_DIR, 'prod-test.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', clip]);
const VIDEO = JSON.stringify([{ kind: 'video', file: 'prod-test.mp4', label: 'Video 9:16', mime: 'video/mp4' }]);

const itemId = Number(run(`INSERT INTO radar_items (url, platform, territory, why, signal) VALUES ('https://www.tiktok.com/@a/video/1', 'tiktok', 'Group chat chaos', 'the group chat never decides', 'save')`).lastInsertRowid);
const piece = (kind, extra = {}) => {
  const row = { kind, radar_item_id: itemId, status: 'done', title: `A ${kind}`, outputs: VIDEO, ...extra };
  const cols = Object.keys(row);
  return Number(run(`INSERT INTO productions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(row)).lastInsertRowid);
};
const generated = piece('generate', { mascot: 0 });
const captionVariant = piece('variant', { parent_id: generated, variant_axis: 'caption', upload: 'src-a.mp4', upload_kind: 'video' });
const upload = piece('upload', { upload: 'src-b.mp4', upload_kind: 'video' });
const uploadVariant = piece('variant', { parent_id: upload, variant_axis: 'caption', upload: 'src-c.mp4', upload_kind: 'video' });
const orphan = piece('variant', { parent_id: 9999, variant_axis: 'caption', upload: 'src-d.mp4', upload_kind: 'video' });
const carousel = slides => piece('carousel', { slides: JSON.stringify(slides), outputs: '[]' });

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => (await (await fetch(base + u, { headers: { cookie: cookies[uid] } })).text());
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };
const drafts = () => one('SELECT COUNT(*) n FROM demo_videos WHERE posted = 0').n;

test('AI-made is generated footage, a variant of it, or a carousel with an AI slide; unknown counts as AI', () => {
  const p = id => one('SELECT * FROM productions WHERE id = ?', id);
  assert.equal(ailabel.isAi(p(generated)), true);
  assert.equal(ailabel.isAi(p(captionVariant)), true, 'new words over generated footage are still AI footage');
  assert.equal(ailabel.isAi(p(upload)), false);
  assert.equal(ailabel.isAi(p(uploadVariant)), false, 'new words over real footage stay real');
  assert.equal(ailabel.isAi(p(orphan)), true, 'a variant whose source is gone takes the safe side');
  assert.equal(ailabel.isAi(p(carousel([{ file: 'a.jpg' }, { file: 'b.jpg', ai: true }]))), true);
  assert.equal(ailabel.isAi(p(carousel([{ file: 'a.jpg' }]))), false);
  assert.equal(aiOf({ is_ai: 1 }), true, 'an asset uploaded as "Made with AI" answers for itself');
  assert.equal(aiOf({ is_ai: 0 }), false);
});

test('an AI-made video goes to the TikTok drafts only with the tick, refused on the server too', async () => {
  let page = await get(`/productions/${generated}`);
  assert.match(page, /<h2>TikTok draft<\/h2>/);
  assert.match(page, /Connect an account on the <a href="\/connect">TikTok<\/a> page/);
  assert.match(msg(await post(`/productions/${generated}/tiktok`, { ai_label: '1' })), /Connect a TikTok account first/);
  await post('/connect/demo');

  page = await get(`/productions/${generated}`);
  assert.match(page, /<input type="checkbox" name="ai_label" value="1" required> I will turn on TikTok&#39;s AI label for this post/);
  assert.match(page, /AI label: needed: realistic AI footage, not ticked yet\./);

  const before = drafts();
  assert.match(msg(await post(`/productions/${generated}/tiktok`)), /a TikTok draft cannot carry the AI label\. Tick "I will turn on TikTok's AI label for this post" to send it\./);
  assert.equal(one('SELECT publish_id FROM productions WHERE id = ?', generated).publish_id, null);
  assert.equal(drafts(), before, 'nothing reached TikTok');

  assert.match(msg(await post(`/productions/${generated}/tiktok`, { ai_label: '1' }, 2)), /Sent/);
  const p = one('SELECT * FROM productions WHERE id = ?', generated);
  assert.match(p.publish_id, /^demo_pub_/);
  assert.equal(p.ai_label_by, 2, 'Alina ticked it');
  assert.ok(p.ai_label_at);
  assert.equal(drafts(), before + 1);

  page = await get(`/productions/${generated}`);
  assert.match(page, /AI label: set in TikTok: ticked by Alina, /);
  assert.match(page, new RegExp(`Draft: <code>${p.publish_id}</code>`));
  assert.match(msg(await post(`/productions/${generated}/tiktok/status`)), /SEND_TO_USER_INBOX/);
  assert.match(msg(await post(`/productions/${generated}/tiktok`, { ai_label: '1' })), /already in the TikTok drafts/);

  assert.match(msg(await post(`/productions/${captionVariant}/tiktok`)), /cannot carry the AI label/, 'its variant needs the tick too');
});

test('real footage needs no tick; an unfinished piece does not go', async () => {
  const page = await get(`/productions/${upload}`);
  assert.doesNotMatch(page, /name="ai_label"/);
  assert.match(page, /AI label: not needed\./);
  assert.match(msg(await post(`/productions/${upload}/tiktok`)), /Sent/);
  const p = one('SELECT * FROM productions WHERE id = ?', upload);
  assert.ok(p.publish_id);
  assert.equal(p.ai_label_at, null, 'nothing to record');
  const draft = piece('generate', { status: 'draft', outputs: '[]' });
  assert.match(msg(await post(`/productions/${draft}/tiktok`, { ai_label: '1' })), /Only a finished video/);
});

test('the unit and showcase cards say who ticked the label and when', async () => {
  const unit = await get(`/units/${itemId}`);
  const card = id => unit.match(new RegExp(`<article class="card piece[^"]*" id="piece-${id}">[\\s\\S]*?</article>`))[0];
  assert.match(card(generated), /<dt>AI label<\/dt><dd>set in TikTok: ticked by Alina, [^<]+<\/dd>/);
  assert.match(card(captionVariant), /<dt>AI label<\/dt><dd>needed: realistic AI footage, not ticked yet<\/dd>/);
  assert.match(card(upload), /<dt>AI label<\/dt><dd>not needed<\/dd>/);
  const show = await get(`/units/${itemId}?view=showcase`);
  assert.match(show.match(new RegExp(`id="piece-${generated}">[\\s\\S]*?</figure>`))[0], /Made with AI: it carries the AI label when posted \(ticked by Alina, [^)]+\)\./);
});
