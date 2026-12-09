// Vetto's voice in the chat (lib/insights.js, lib/prompts/stage.js, routes/api.js): what it sees in its own data, said
// after every write, and its own proposal for a stage. No test reaches a model: the writer is a fake.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-insights-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, today, addDays } = await import('../lib/db.js');
const writer = await import('../lib/prompts/stage.js');
const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');

const KEY = 'insights-test-key-1';
let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const keys = r => r.insights.map(i => i.key);

test('a new brand: Vetto says there is no scan yet and the next stage is research, for free', async () => {
  const r = await api('/insights');
  assert.ok(keys(r).includes('scan:none'));
  // The brand's one next step comes first (lib/next.js brandNext): the first stage, research, with its method.
  assert.equal(r.insights[0].key, 'next:stage');
  assert.match(r.headline, /to act on/);
  assert.equal(r.insights[0].tool, 'vetto_method');
  assert.deepEqual(r.next_step.tool, { name: 'vetto_method', args: { stage: 'research' } });
});

test('the experiments: a winner says to stop the loser, a dry arm and a missing evening are things to act on', async () => {
  const e = (await api('/experiments', { method: 'POST', body: { name: 'Shop', outcome: 'Buy', value_each: 30 } })).experiment.id;
  await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'A', code: 'in_a', target: 'https://example.com' } });
  await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'B', code: 'in_b', target: 'https://example.com' } });
  const d2 = addDays(-2);
  await api('/days', { method: 'POST', body: { code: 'in_a', day: d2, spend: 12, impressions: 2000, clicks: 60, outcomes: 2 } });
  const r = await api('/days', { method: 'POST', body: { code: 'in_b', day: d2, spend: 12, impressions: 2000, clicks: 10 } });
  const said = r.vetto_says.map(i => i.key);
  assert.ok(said.some(k => k.startsWith('ab:')), 'saving a day answers with what Vetto sees');
  const all = await api('/insights?about=experiments');
  const ab = all.insights.find(i => i.key.startsWith('ab:'));
  assert.equal(ab.level, 'act');
  assert.equal(ab.tool, 'vetto_stop_arm');
  assert.match(ab.text, /Stop B/);
  assert.ok(all.insights.some(i => i.key.startsWith('dry:') && /\$12 spent, 10 clicks/.test(i.text)));
  assert.ok(all.insights.some(i => i.key.startsWith('gap:') && i.text.includes(addDays(-1))));
  assert.equal(all.insights[0].level, 'act', 'worst first');
});

test('money planned before the sale is checked: Vetto says it when the content stage is saved', async () => {
  const r = await api('/stages/content', { method: 'POST', body: { summary: 'B1', body: { batches: [{ name: 'Hooks', funnel: 'TOFU', origin: 'vetto', channel: 'tiktok', from: today(),
    mode: 'paid', budget_usd: 5, promo_days: 3, code: 'in_a', units: [{ what: 'hook' }] }] } } });
  assert.ok(r.vetto_says.some(i => i.key.startsWith('over:')), 'saving the content stage answers with what Vetto sees in it');
  const all = await api('/insights?about=stages');
  assert.ok(all.insights.some(i => i.key === 'sale-before-money' && i.level === 'act'));
  const c = await api('/insights?about=content');
  assert.ok(c.insights.some(i => i.key.startsWith('over:') && /\$12 spent of a \$5 budget/.test(i.text)));
});

test('Vetto writes a stage itself: its version, its recommendations, insights and questions; a veto goes into the next prompt', async () => {
  assert.equal((await api('/stages/research/recommend', { method: 'POST', body: {} })).status, 503, 'no Claude key: it says so');
  let seen = null;
  writer.setWriter(async input => {
    seen = input;
    return { summary: 'Brand and two rivals', body: { scope: ['brand'], why_scope: 'shop test', findings: { brand: [{ text: 'Sells hoodies', source: 'scan' }] } },
      recommendations: [{ text: 'Look at Rival A ads first', why: '12 live ads', rests_on: 'material' }], insights: ['No price on the site'], questions: ['Who are your rivals?'], notes: ['STR-001'] };
  });
  try {
    let r = await api('/stages/research/recommend', { method: 'POST', body: { ask: 'what do you see?', material: 'Rival A: 12 ads on Meta (https://ads.example/1)', confirm: true } });
    assert.equal(r.saved.author, 'vetto');
    assert.equal(r.saved.vetto.recommendations[0].text, 'Look at Rival A ads first');
    assert.deepEqual(r.vetto.questions, ['Who are your rivals?']);
    assert.deepEqual(r.missing, []);
    assert.equal(seen.method.label, 'Research');
    assert.equal(seen.material.includes('Rival A'), true);
    await api('/stages/research/decide', { method: 'POST', body: { verdict: 'vetoed', reason: 'Too thin on competitors' } });
    r = await api('/stages/research/recommend', { method: 'POST', body: { confirm: true } });
    assert.equal(r.saved.version, 2);
    assert.equal(seen.latest.reason, 'Too thin on competitors');
    const text = writer.userText({ ...seen, brand: { name: 'FeedMe' } });
    assert.match(text, /VETOED version 1: "Too thin on competitors"/);
    assert.match(text, /Every finding has a source/);
    const ins = await api('/insights?about=stages');
    assert.ok(!ins.insights.some(i => i.key === 'veto:research'), 'a new version answered the veto');
  } finally { writer.setWriter(null); }
});

test('what Vetto writes is cleaned: at most five recommendations, plain fields, a body that is an object', () => {
  const c = writer.clean({ summary: 'x', body: [1], recommendations: Array.from({ length: 9 }, (_, i) => ({ text: `r${i}` })), insights: ['a', ''], questions: 'nope' });
  assert.deepEqual(c.body, {});
  assert.equal(c.recommendations.length, 5);
  assert.deepEqual(c.insights, ['a']);
  assert.deepEqual(c.questions, []);
});

test('the MCP server has Vetto\'s voice: insights and recommend', async () => {
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: `feedme=${KEY}` }, stdio: ['pipe', 'pipe', 'inherit'] });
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
    assert.match(init.result.instructions, /vetto_insights/);
    const tools = (await ask(2, 'tools/list', {})).result.tools.map(t => t.name);
    assert.ok(tools.includes('vetto_insights') && tools.includes('vetto_recommend'));
    const r = await ask(3, 'tools/call', { name: 'vetto_insights', arguments: { about: 'experiments' } });
    assert.ok(!r.result.isError, r.result.content[0].text);
    assert.ok(JSON.parse(r.result.content[0].text).insights.length > 0);
  } finally { child.kill(); }
});
