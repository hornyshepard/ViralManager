// The brand API for Claude (routes/api.js) and the Vetto MCP that wraps it (tools/vetto-mcp/server.mjs): a key is a
// membership's own token, so it opens one brand; viewers read, owners and editors write; nothing spends.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-api-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run, today } = await import('../lib/db.js');
const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');

let server, base, cookie, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, { method = 'GET', body, auth = key } = {}) => fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
  headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });

test('the key is made on Signal → Experiments, and a new one ends the old', async () => {
  const old = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
  const r = await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  assert.equal(r.status, 302);
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
  assert.ok(key && key !== old);
  const page = await (await fetch(`${base}/experiments`, { headers: { cookie } })).text();
  assert.ok(page.includes(key), 'the page shows the person their own key');
  assert.equal((await api('/brand', { auth: old })).status, 401, 'the old key stopped working');
});

test('no key or a wrong key: 401 in JSON, never a sign-in page', async () => {
  for (const auth of [null, 'not-a-key']) {
    const r = await api('/brand', { auth });
    assert.equal(r.status, 401);
    assert.match((await r.json()).error, /No valid key/);
  }
});

test('the whole loop through the API: an experiment, two arms with links, two days, the call and the ROAS', async () => {
  let r = await (await api('/brand')).json();
  assert.equal(r.you.role, 'owner');
  assert.deepEqual(r.ab_rule, { min_impressions_per_arm: 1000, clicks_per_dollar_ratio: 1.5 });
  r = await (await api('/experiments', { method: 'POST', body: { name: 'Affiliate · Wick and Bloom', outcome: 'Sale', value_each: 3.2 } })).json();
  const e = r.experiment.id;
  const A = (await (await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'A · demo', code: 'wb_r1_a', target: 'https://example.com/wb' } })).json()).arm;
  const Bm = (await (await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'B · problem', code: 'wb_r1_b', target: 'https://example.com/wb' } })).json()).arm;
  assert.match(A.url, /\/go\/wb_r1_a$/);
  for (let i = 0; i < 30; i++) run('INSERT INTO link_clicks (brand_id, link_id, day) VALUES (1, (SELECT id FROM tracked_links WHERE code = ?), ?)', 'wb_r1_a', today());
  for (let i = 0; i < 10; i++) run('INSERT INTO link_clicks (brand_id, link_id, day) VALUES (1, (SELECT id FROM tracked_links WHERE code = ?), ?)', 'wb_r1_b', today());
  r = await (await api('/days', { method: 'POST', body: { code: 'wb_r1_a', spend: 5, impressions: 1100, outcomes: 4 } })).json();
  assert.equal(r.saved.spend, 5);
  r = await (await api('/days', { method: 'POST', body: { arm: Bm.id, spend: 5, impressions: 1050, outcomes: 1 } })).json();
  const round = r.experiment.rounds[0];
  assert.equal(round.call.verdict, 'winner');
  assert.equal(round.call.winner_arm, A.id);
  assert.equal(r.experiment.totals.spend, 10);
  assert.equal(r.experiment.totals.revenue, 16);
  assert.equal(r.experiment.totals.roas, 1.6);
  assert.equal(one('SELECT source FROM experiment_days WHERE arm_id = ?', A.id).source, 'api');
  r = await api('/days', { method: 'POST', body: { code: 'nope', spend: 1 } });
  assert.equal(r.status, 404);
  r = await api('/days', { method: 'POST', body: { arm: A.id, spend: 'lots' } });
  assert.equal(r.status, 400);
  assert.equal((await (await api('/arms/' + Bm.id + '/stop', { method: 'POST', body: {} })).json()).stopped, true);
  const links = (await (await api('/links')).json()).links;
  assert.deepEqual(links.filter(l => l.code.startsWith('wb_')).map(l => [l.code, l.taps]), [['wb_r1_a', 30], ['wb_r1_b', 10]]);
});

test('a viewer reads and cannot write', async () => {
  const uid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Viewer', 'member', 'viewer-user-token')`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', 'viewer-key-1')`, uid);
  assert.equal((await api('/experiments', { auth: 'viewer-key-1' })).status, 200);
  const r = await api('/experiments', { method: 'POST', auth: 'viewer-key-1', body: { name: 'Nope' } });
  assert.equal(r.status, 403);
  assert.equal((await api('/brand', { auth: 'viewer-user-token' })).status, 401, "a person's old token does not open the API");
});

test('the MCP server: lists its tools and reads the scoreboard through the API', async () => {
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: `feedme=${key}`, VETTO_KEYS_FILE: path.join(dir, "keys.json") }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = [];
  let wake = null;
  let rest = '';   // a reply longer than one pipe chunk (64 KB: tools/list) arrives in parts; only whole lines are read
  child.stdout.on('data', d => { const parts = (rest + d).split('\n'); rest = parts.pop(); lines.push(...parts.filter(Boolean)); wake?.(); });
  const ask = async (id, method, params) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    for (;;) {
      const hit = lines.map(l => JSON.parse(l)).find(m => m.id === id);
      if (hit) return hit;
      await new Promise(r => { wake = r; setTimeout(r, 200); });
    }
  };
  try {
    const init = await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.serverInfo.name, 'vetto');
    const tools = (await ask(2, 'tools/list', {})).result.tools.map(t => t.name);
    assert.ok(tools.includes('vetto_scoreboard') && tools.includes('vetto_save_day'));
    const board = await ask(3, 'tools/call', { name: 'vetto_scoreboard', arguments: {} });
    assert.ok(!board.result.isError, board.result.content[0].text);
    const rows = JSON.parse(board.result.content[0].text);
    assert.equal(rows.flatMap(b => b.experiments || []).find(x => x.experiment === 'Affiliate · Wick and Bloom').roas, 1.6);
    const bad = await ask(4, 'tools/call', { name: 'vetto_experiments', arguments: { brand: 'other' } });
    assert.equal(bad.result.isError, true);
    assert.ok(!bad.result.content[0].text.includes(key), 'a key never goes into an answer');
  } finally { child.kill(); }
});
