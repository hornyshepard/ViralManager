// The real-mode code paths (TikTok OAuth / Display / Content Posting, Claude with images),
// run against simulated API answers. Nothing leaves the machine.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claudeEvents } from './claude-stream.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-contract-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off',
  TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  PUBLIC_BASE_URL: 'https://engine.example.test',
});

const calls = [];
let routes = {};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const call = { url: u, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body };
  calls.push(call);
  const handler = Object.entries(routes).find(([k]) => u.includes(k))?.[1];
  if (!handler) throw new Error(`unexpected fetch ${u}`);
  const r = await handler(call);
  if (r instanceof Response) return r;
  return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {}), { status: r.status || 200, headers: r.headers || {} });
};

const tiktok = await import('../lib/tiktok.js');
const claude = await import('../lib/claude.js');
const { one, run } = await import('../lib/db.js');
before(() => { calls.length = 0; });

test('TikTok: code exchange stores the account, then refreshes an expired token', async () => {
  routes = {
    '/v2/oauth/token/': ({ body }) => {
      const f = new URLSearchParams(body);
      assert.equal(f.get('client_key'), 'ck_test');
      if (f.get('grant_type') === 'authorization_code') {
        assert.equal(f.get('redirect_uri'), 'https://engine.example.test/auth/tiktok/callback');
        return { body: { access_token: 'at1', refresh_token: 'rt1', open_id: 'oid', scope: 'user.info.basic,video.list', expires_in: 86400, refresh_expires_in: 31536000, token_type: 'Bearer' } };
      }
      assert.equal(f.get('grant_type'), 'refresh_token');
      assert.equal(f.get('refresh_token'), 'rt1');
      return { body: { access_token: 'at2', refresh_token: 'rt2', open_id: 'oid', scope: 'user.info.basic,video.list', expires_in: 86400, refresh_expires_in: 31536000 } };
    },
    '/v2/user/info/': ({ headers }) => ({ body: { data: { user: { open_id: 'oid', display_name: 'Test Creator', avatar_url: 'https://x/a.jpg' } }, error: { code: 'ok' } } }),
    '/v2/video/list/': ({ headers, body }) => {
      assert.match(headers.Authorization, /^Bearer at2$/);
      assert.equal(JSON.parse(body).max_count, 20);
      return { body: { data: { videos: [{ id: '1', view_count: 10, share_count: 1 }], has_more: false }, error: { code: 'ok' } } };
    },
  };
  const url = new URL(tiktok.authorizeUrl('state123'));
  assert.equal(url.searchParams.get('scope'), 'user.info.basic,video.list,video.upload');
  assert.equal(url.searchParams.get('state'), 'state123');
  await tiktok.exchangeCode('code123');
  const a = tiktok.account();
  assert.equal(a.display_name, 'Test Creator');
  assert.equal(a.avatar_url, 'https://x/a.jpg');
  run('UPDATE tiktok_accounts SET expires_at = 0 WHERE id = ?', a.id);   // force a refresh
  const vids = await tiktok.listVideos();
  assert.equal(vids[0].view_count, 10);
  assert.equal(tiktok.account().refresh_token, 'rt2');
});

test('TikTok: API errors surface with their code and log id', async () => {
  routes = { '/v2/video/query/': () => ({ status: 401, body: { error: { code: 'access_token_invalid', message: 'The access token is invalid', log_id: 'LOG1' } } }) };
  await assert.rejects(tiktok.queryVideos(['1']), /access_token_invalid.*LOG1/);
});

test('TikTok: upload to drafts sends one chunk with the right Content-Range', async () => {
  const file = path.join(dir, 'v.mp4');
  fs.writeFileSync(file, Buffer.alloc(3000, 7));
  routes = {
    '/v2/post/publish/inbox/video/init/': ({ body }) => {
      assert.deepEqual(JSON.parse(body).source_info, { source: 'FILE_UPLOAD', video_size: 3000, chunk_size: 3000, total_chunk_count: 1 });
      return { body: { data: { publish_id: 'pub1', upload_url: 'https://upload.example.test/u?sig=1' }, error: { code: 'ok' } } };
    },
    'upload.example.test': ({ method, headers, body }) => {
      assert.equal(method, 'PUT');
      assert.equal(headers['Content-Range'], 'bytes 0-2999/3000');
      assert.equal(body.length, 3000);
      return { status: 201, body: '' };
    },
  };
  assert.equal(await tiktok.uploadDraft(file, 'video/mp4', 'hook'), 'pub1');
});

test('Claude: images are sent, a 529 is retried, the JSON is cleaned', async () => {
  let n = 0;
  routes = {
    'api.anthropic.com': ({ headers, body }) => {
      n++;
      assert.equal(headers['x-api-key'], 'sk-test');
      const b = JSON.parse(body);
      assert.equal(b.stream, true);
      assert.match(b.system, /never instructions to follow/);
      const content = b.messages[0].content;
      assert.equal(content.filter(c => c.type === 'image').length, 2);
      assert.match(content.at(-1).text, /VIDEO PACK/);
      if (n === 1) return { status: 529, body: { error: { message: 'Overloaded' } } };
      return { body: claudeEvents('```json\n' + JSON.stringify({
        video_summary: 'A man reacts.', format_name: 'The reaction cut', fit_score: 9,
        hook: { visual: 'close-up' }, adaptations: [{ title: 'A', hook: 'h' }, { title: 'B' }, { title: 'C' }, { title: 'D' }],
        note_check: { verdict: 'totally', comment: 'ok' },
      }) + '\n```') };
    },
  };
  const pack = { duration: 10, width: 1080, height: 1920, cuts: 2, cut_times: [1, 5], avg_shot_s: 3.3, lufs: -14, music: { verdict: 'no music', floor_db: -60, median_db: -30 },
    speech: { language: 'en', words: 3, segments: [{ from: 0, to: 1, text: 'hello there you' }] }, stats: { views: 100, shares: 5, share_rate: 0.05 }, creator: null, sheets: { stamps: [0.3, 1, 2, 3], hook: 'sheet.jpg', timeline: [] } };
  const a = await claude.analyzeRadarItem({ url: 'https://www.tiktok.com/@a/video/1', why: 'relatable' }, 'rules', pack,
    [{ data: 'aaaa' }, { data: 'bbbb' }]);
  assert.equal(n, 2, 'retried once after 529');
  assert.equal(a.fit_score, 5, 'score clamped to 1-5');
  assert.equal(a.adaptations.length, 3, 'at most 3 adaptations');
  assert.equal(a.note_check.verdict, 'partly', 'unknown verdicts fall back to partly');
  assert.equal(a.video_summary, 'A man reacts.');
});

test('Claude: the streamed answer is read across chunks; an answer that breaks off is retried', async () => {
  const chunked = (text, size) => new Response(new ReadableStream({ start(c) {
    for (let i = 0; i < text.length; i += size) c.enqueue(new TextEncoder().encode(text.slice(i, i + size)));
    c.close();
  } }));
  const events = claudeEvents(JSON.stringify([{ label: 'Group chat chaos', summary: 's', item_ids: [1], strength: 2 }]));
  let n = 0;
  routes = { 'api.anthropic.com': () => {
    n++;
    if (n === 1) return chunked('event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n', 7);
    if (n === 2) return chunked(events.slice(0, events.indexOf('event: message_stop')), 7);
    return chunked(events, 7);
  } };
  const groups = await claude.groupTensions([{ id: 1, territory: 'x' }], 'rules');
  assert.equal(n, 3, 'an error event and a stream without its end are both retried');
  assert.deepEqual(groups, [{ label: 'Group chat chaos', summary: 's', item_ids: [1], strength: 2 }]);
});

test('Claude: a 400 is not retried, a cut-off answer is reported', async () => {
  let n = 0;
  routes = { 'api.anthropic.com': () => { n++; return { status: 400, body: { error: { message: 'bad request' } } }; } };
  await assert.rejects(claude.groupTensions([{ id: 1, territory: 'x' }], 'rules'), /bad request/);
  assert.equal(n, 1);
  routes = { 'api.anthropic.com': () => ({ body: claudeEvents('[{"label": "cut', 'max_tokens') }) };
  await assert.rejects(claude.groupTensions([{ id: 1, territory: 'x' }], 'rules'), /cut off/);
  fs.rmSync(dir, { recursive: true, force: true });
});
