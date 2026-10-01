// The four hook killers (creative/4-create/create-hook-killers.md) and the copy checks that came with them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-hooks-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});
const pb = await import('../lib/playbook.js');
const { lint } = await import('../lib/copylint.js');
const config = await import('../lib/config.js');
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a killer counts only with the words that cause it', () => {
  const a = pb.hookAudit({ delay: { flag: true, words: '"Okay so"' }, confusion: { flag: true, words: '' }, irrelevance: { flag: 'yes', words: 'We' }, extra: { flag: true, words: 'x' } });
  assert.deepEqual(Object.keys(a), pb.HOOK_KILLERS);
  assert.deepEqual(a.delay, { flag: true, words: 'Okay so' });
  assert.deepEqual(a.confusion, { flag: false, words: '' }, 'no quote, no flag');
  assert.equal(a.irrelevance.flag, false, 'only true counts');
  assert.deepEqual(pb.killerFlags(a), ['delay']);
  assert.equal(pb.hookAudit(null), null);
});

test('copy checks: dead openers, empty POV, hollow contrast, bait; earned contrast passes', () => {
  assert.deepEqual(lint('Let me explain why the group chat fails'), ['dead opener: "let me explain"']);
  assert.deepEqual(lint('“You won’t believe this pizza”'), ['dead opener: "you won\'t believe"']);
  assert.deepEqual(lint('POV:'), ['empty "POV:": put the situation in the same line']);
  assert.deepEqual(lint('POV: the group chat at 23:58'), []);
  assert.match(lint("It's not about food, it's about the vibe").join(), /hollow/);
  assert.match(lint("This is not just dinner. It's an experience").join(), /hollow/);
  assert.deepEqual(lint("It's not the app, it's the 45 minutes"), [], 'a concrete Y is earned');
  assert.deepEqual(lint("The group chat won't decide. Your thumb will."), []);
  assert.deepEqual(lint('Read that again.'), ['bait: "read that again"']);
  assert.deepEqual(lint('Nobody eats. Story time ends.'), [], 'only at the start');
});

test('Claude audits each hook, and an iteration starts from what the audit flagged', async () => {
  const realFetch = globalThis.fetch;
  let prompt = '';
  globalThis.fetch = async (url, opts) => {
    prompt = JSON.parse(opts.body).messages[0].content;
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify([{ hook: 'Anything is fine. 45 minutes later.', prescore: 4,
      hook_audit: { delay: { flag: false, words: '' }, disinterest: { flag: true, words: 'Anything is fine' } } }]) }], stop_reason: 'end_turn' }), { status: 200 });
  };
  const was = { key: config.config.claude.apiKey, mode: config.modes.claude };
  config.config.claude.apiKey = 'sk-test'; config.modes.claude = 'real';
  try {
    const parent = { hook: 'Okay so the group chat', mechanism: 'm', format: 'f', angle: 'a', hook_audit: JSON.stringify({ delay: { flag: true, words: 'Okay so' } }) };
    const [c] = await claude.generateConcepts({ sprint: { number: 1, core_message: 'cm', hypothesis: 'h' }, rules: null, angles: [], brand: '-', radar: [], parent, count: 1 });
    assert.match(prompt, /hook_audit \(the four hook killers/);
    assert.match(prompt, /Its hook audit flagged: delay \("Okay so"\)\. Fix those first/);
    assert.match(prompt, /Four ways a hook dies/, 'the slip-box note is in the iterate prompt');
    assert.deepEqual(pb.killerFlags(c.hook_audit), ['disinterest']);
  } finally { globalThis.fetch = realFetch; config.config.claude.apiKey = was.key; config.modes.claude = was.mode; }
});

test('the audit stays hidden until the Gate 1 vote, then shows the quoted words', async () => {
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = async u => (await fetch(base + u, { headers: { cookie } })).text();
  const sid = Number(run(`INSERT INTO sprints (number, core_message) VALUES (1, 'cm')`).lastInsertRowid);
  run(`INSERT INTO test_rules (sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);
  const audit = JSON.stringify(pb.hookAudit({ delay: { flag: true, words: 'Okay so' } }));
  const cid = Number(run(`INSERT INTO concepts (sprint_id, hook, source, hook_audit, status) VALUES (?, 'Okay so the group chat', 'claude', ?, 'proposed')`, sid, audit).lastInsertRowid);
  assert.match(await get(`/concepts/${cid}`), /<dt>Hook audit<\/dt><dd>hidden until Gate 1/);
  run(`UPDATE concepts SET status = 'brand_ok' WHERE id = ?`, cid);
  assert.match(await get(`/concepts/${cid}`), /<span class="pill warn">delay<\/span> &quot;Okay so&quot;|<span class="pill warn">delay<\/span> "Okay so"/);
});
