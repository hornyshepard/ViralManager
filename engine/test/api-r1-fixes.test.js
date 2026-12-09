// The API's answers after round 1 of the phase 6 test set (.claude/board/TEST-RUN-PHASE6-R1-2026-12-09.md, section 3):
// one "next" in the test file's answer (C59: next_step is THE next, the first stage not approved is first_open_stage);
// the talk's own thinking listed in the spend's costs like any other cost; the talk's way pick keeps the person's words
// (what they said, passed on with said_by, or on the page the button they tapped).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-api-r1-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', EMAIL_API_KEY: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '' });

const talk = await import('../lib/talk.js');
const stages = await import('../lib/stages.js');
const decisions = await import('../lib/decisions.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, body) => fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET',
  headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

test('the test file answers one next: next_step; the first stage not approved is first_open_stage (C59)', async () => {
  const r = await api('/stages');
  assert.equal(r.ok, true);
  assert.ok(!('next' in r), 'no second "next" beside next_step');
  assert.ok(r.next_step, 'THE next step');
  assert.deepEqual(Object.keys(r.first_open_stage).sort(), ['label', 'stage', 'status']);
  assert.equal(r.first_open_stage.stage, r.stages.find(s => s.status !== 'approved' && s.status !== 'skipped').stage);
});

test('the talk\'s thinking is listed in the spend\'s costs, like what the chat paid for', async () => {
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (1, 'talk', 'claude-haiku-4-5', 0.008)`);
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (1, 'stage', 'claude-haiku-4-5', 0.05)`);   // not the talk's
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('other-r1', 'Other')`).lastInsertRowid);
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (?, 'talk', 'claude-haiku-4-5', 0.5)`, other);     // another brand's
  stages.addCost({ what: 'A picture', provider: 'cloudflare', usd: 0.04 });
  const r = await api('/spend');
  const talks = r.costs.filter(c => c.source === 'talk');
  assert.equal(talks.length, 1, JSON.stringify(r.costs));
  assert.deepEqual([talks[0].what, talks[0].usd, talks[0].provider], [stages.TALK_COST_WHAT, 0.008, 'claude-haiku-4-5']);
  assert.ok(r.costs.some(c => c.source === 'chat' && c.what === 'A picture' && c.usd === 0.04));
  assert.ok(r.parts.text >= 0.008, 'and still counted in the text part');
});

test('the talk\'s way pick keeps the person\'s words: passed on through the API, or the button tapped on the page', async () => {
  const ways = async () => { let t = await talk.say(null, 'something nice for friday'); t = await talk.say(t.id, 'Carousels'); assert.equal(t.status, 'ready'); return t; };
  // through the API (the MCP's vetto_pick_way), with the person's words
  const a = await ways();
  const r = await api(`/talks/${a.id}/pick`, { way: a.reply.ways[0].key, words: 'The first one, go', said_by: 'person' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const pickOf = id => decisions.listDecisions({ brand: 1 }).find(x => x.kind === 'talk_way' && x.subject.id === String(id));
  const d = pickOf(a.id);
  assert.deepEqual([d.words, d.words_by, d.words_note], ['The first one, go', 'person', null]);
  // on the page: the tap on "Use this way" is the person's, with the way's name
  const b = await ways();
  const w = b.reply.ways[1];
  const p = await fetch(`${base}/flows/talk/${b.id}/pick`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: `way=${w.key}` });
  assert.equal(p.status, 302);
  const e = pickOf(b.id);
  assert.deepEqual([e.words, e.words_by, e.said_in], [`Use this way: ${w.name}`, 'person', 'page']);
  // said_by is checked
  const c = await ways();
  const bad = await api(`/talks/${c.id}/pick`, { way: c.reply.ways[0].key, words: 'ok', said_by: 'robot' });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /said_by: person or agent/);
});
