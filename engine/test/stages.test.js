// The test file through the brand API (lib/stages.js, routes/api.js, tools/vetto-mcp): the eight stages saved as
// proposals with what they lack, the team's yes or veto (a veto says why), Vetto's method per stage, the content money
// against the arm that counts it, the chat's costs under the brand's cap, and the brand scan by key. No test reaches the web.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-stages-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run, today } = await import('../lib/db.js');
const scans = await import('../lib/brand-scan.js');
const spend = await import('../lib/spend.js');
const CALAI = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'rem-calai.evidence.json'), 'utf8'));
scans.setRunner(async () => ({ ...CALAI, credits: { scrapecreators: null } }));
const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');

const KEY = 'stages-test-key-1';
let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body, auth = KEY } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

test('an empty file: eight stages, each empty, research next', async () => {
  const r = await api('/stages');
  assert.equal(r.ok, true);
  assert.deepEqual(r.stages.map(s => s.stage), ['research', 'profile', 'goals', 'channels', 'sale', 'look', 'system', 'content']);
  // the brand's confirmed goal already decides the Goals stage (as the test file page counts it); the rest are empty
  assert.ok(r.stages.every(s => s.status === (s.stage === 'goals' ? 'approved' : 'empty')));
  assert.equal(r.first_open_stage.stage, 'research');
  assert.ok(!('next' in r), 'one next: next_step');
  assert.equal(r.content_money.planned_usd, 0);
  assert.equal(typeof r.spend_this_month.cap_usd, 'number');
  assert.equal((await api('/stages/nope')).status, 404);
});

test('the method of a stage: what to ask, the rules, the shape, what it builds on', async () => {
  const { method } = await api('/stages/goals/method');
  assert.equal(method.label, 'Goals');
  assert.ok(method.asks.length && method.rules.length);
  assert.match(method.shape, /recommendations/);
  assert.deepEqual(method.builds_on, []);
  assert.ok(Array.isArray(method.notes));
});

test('a version is saved as a proposal and says what it still lacks; then a complete one', async () => {
  let r = await api('/stages/research', { method: 'POST', body: { summary: 'First look', body: { scope: ['brand', 'competitors'], findings: { brand: [{ text: 'Sells hoodies' }] } } } });
  assert.equal(r.saved.version, 1);
  assert.equal(r.saved.status, 'proposed');
  assert.ok(r.missing.some(m => m.startsWith('why_scope')));
  assert.ok(r.missing.some(m => /findings.brand: every finding needs a source/.test(m)));
  assert.ok(r.missing.some(m => m.startsWith('competitors')));
  r = await api('/stages/research', { method: 'POST', body: { summary: 'Brand and two rivals', sources: ['scan:1'], notes: ['STR-001'], cost_usd: 0.4, body: {
    scope: ['brand', 'competitors'], why_scope: 'A shop test: who else sells this, at what price',
    findings: { brand: [{ text: 'Sells hoodies', source: 'https://example.com' }], competitors: [{ text: 'Rival A runs 12 ads', source: 'https://ads.example/1' }] },
    competitors: [{ name: 'Rival A', url: 'https://a.example' }] } } });
  assert.equal(r.saved.version, 2);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.saved.notes, ['STR-001']);
  const s = await api('/spend');
  assert.ok(s.costs.some(c => c.what === 'Research v2' && c.usd === 0.4), 'what making it cost is counted');
});

test('the team decides: a veto needs its reason, goes to the taste log; an approval opens the next stage', async () => {
  let r = await api('/stages/research/decide', { method: 'POST', body: { verdict: 'vetoed' } });
  assert.equal(r.status, 400);
  assert.match(r.error, /says why/);
  r = await api('/stages/research/decide', { method: 'POST', body: { verdict: 'vetoed', reason: 'Wrong rivals', version: 1 } });
  assert.equal(r.decided.status, 'vetoed');
  assert.equal(one(`SELECT reason FROM taste_reasons WHERE kind = 'brand_stage' AND verdict = 'no' ORDER BY id DESC`).reason, 'Wrong rivals');
  r = await api('/stages/research/decide', { method: 'POST', body: { verdict: 'approved' } });
  assert.equal(r.decided.version, 2);
  assert.equal(r.decided.status, 'approved');
  const o = await api('/stages');
  assert.equal(o.first_open_stage.stage, 'profile');
  const { method } = await api('/stages/profile/method');
  assert.equal(method.builds_on[0].stage, 'research');
  assert.ok(method.said_no_before.some(l => /Wrong rivals/.test(l)));
  const h = await api('/stages/research');
  assert.deepEqual(h.history.map(v => [v.version, v.status]), [[2, 'approved'], [1, 'vetoed']]);
});

test('a stage saved before the ones above it are approved is kept, with a warning', async () => {
  const r = await api('/stages/goals', { method: 'POST', body: { summary: 'ROAS', body: { primary: { what: 'Prove the shop sells', metric: 'ROAS', baseline: 'unknown', target: 1.5, by: '2027-01-31' }, secondary: [{ what: 'Emails' }],
    recommendations: [{ text: 'One price per product', serves: 'primary' }, { text: 'Collect emails at Buy', serves: 'emails' }, { text: 'Make a logo', serves: 'fame' }] } } });
  assert.deepEqual(r.not_approved_above, ['Profile']);
  assert.deepEqual(r.missing, ['recommendations: 1 serve no goal (serves must be "primary" or a secondary goal\'s what)']);
});

test('content: a paid batch needs budget, days and its arm; the money reads from the arm', async () => {
  let r = await api('/stages/content', { method: 'POST', body: { summary: 'Batch 1', body: { batches: [{ name: 'Hoodie hooks', funnel: 'TOFU', origin: 'vetto', channel: 'tiktok', from: today(), mode: 'paid', units: [{ what: 'hook 1' }] }] } } });
  assert.ok(['budget_usd', 'promo_days', 'code'].every(f => r.missing.some(m => m.includes(f))));
  const e = (await api('/experiments', { method: 'POST', body: { name: 'Shop', outcome: 'Buy', value_each: 30 } })).experiment.id;
  await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'A', code: 'hr_r1_a', target: 'https://example.com/shop' } });
  await api('/days', { method: 'POST', body: { code: 'hr_r1_a', spend: 5, impressions: 1200, outcomes: 1 } });
  r = await api('/stages/content', { method: 'POST', body: { summary: 'Batch 1', body: { batches: [{ name: 'Hoodie hooks', funnel: 'TOFU', origin: 'vetto', channel: 'tiktok', from: today(),
    mode: 'paid', budget_usd: 35, promo_days: 7, code: 'hr_r1_a', units: [{ what: 'hook 1' }] }, { name: 'Posts', funnel: 'MOFU', origin: 'team', channel: 'instagram', from: today(), mode: 'organic', units: [{ what: 'carousel' }] }] } } });
  assert.deepEqual(r.missing, []);
  const o = await api('/stages');
  assert.equal(o.content_money.planned_usd, 35);
  assert.equal(o.content_money.spent_usd, 5);
  assert.equal(o.content_money.batches[0].roas, 6);
});

test('money: the cap is asked before a paid call, and what the chat paid is counted in the brand\'s month', async () => {
  const before_ = spend.brandMonth(1).total;
  let r = await api('/spend/check', { method: 'POST', body: { usd: 2 } });
  assert.equal(r.allowed, true);
  r = await api('/costs', { method: 'POST', body: { what: '3 pictures', provider: 'cloudflare', usd: 0.42, stage: 'content' } });
  assert.ok(r.cost.id);
  assert.ok(Math.abs(spend.brandMonth(1).total - before_ - 0.42) < 1e-6);
  r = await api('/spend/check', { method: 'POST', body: { usd: 100000 } });
  assert.equal(r.ok, true, 'a no from the cap is an answer, not an error');
  assert.equal(r.allowed, false);
  assert.ok(r.why);
  assert.equal((await api('/costs', { method: 'POST', body: { usd: 1 } })).status, 400);
});

test('the brand scan by key: start, read what it found, mark, write again; paid is the owner\'s', async () => {
  let r = await api('/scan', { method: 'POST', body: { link: 'https://cal.ai', name: 'Cal AI' } });
  assert.equal(r.ok, true);
  await scans.settled(r.scan.id);
  r = await api('/scan');
  assert.equal(r.latest.status, 'done');
  assert.ok(Array.isArray(r.latest.found.lines));
  const id = r.latest.id;
  const ch = r.latest.summary.channels[0].channel;
  r = await api(`/scan/${id}/mark`, { method: 'POST', body: { kind: 'channel', key: ch, mark: 'veto' } });
  assert.equal(r.mark.mark, 'veto');
  r = await api(`/scan/${id}/update`, { method: 'POST', body: {} });
  assert.equal(r.scan.id, id);
  assert.equal((await api('/scan/99999')).status, 404);
  const uid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Editor', 'member', 'editor-user-token')`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', 'editor-key-1')`, uid);
  assert.equal((await api('/scan', { method: 'POST', auth: 'editor-key-1', body: { paid: true } })).status, 403);
});

test('a viewer reads the file and cannot save or decide', async () => {
  const uid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Viewer', 'member', 'viewer-user-token-2')`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', 'viewer-key-2')`, uid);
  assert.equal((await api('/stages', { auth: 'viewer-key-2' })).status, 200);
  assert.equal((await api('/stages/look', { method: 'POST', auth: 'viewer-key-2', body: { body: {} } })).status, 403);
});

test('the MCP server has the test file tools and reads it through the API', async () => {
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
    await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    const tools = (await ask(2, 'tools/list', {})).result.tools.map(t => t.name);
    for (const t of ['vetto_test_file', 'vetto_method', 'vetto_stage', 'vetto_save_stage', 'vetto_decide', 'vetto_spend', 'vetto_spend_check', 'vetto_cost', 'vetto_scan_start', 'vetto_scan', 'vetto_scan_mark', 'vetto_scan_update']) assert.ok(tools.includes(t), t);
    const file = await ask(3, 'tools/call', { name: 'vetto_test_file', arguments: {} });
    assert.ok(!file.result.isError, file.result.content[0].text);
    assert.equal(JSON.parse(file.result.content[0].text).stages.find(s => s.stage === 'research').status, 'approved');
    const m = await ask(4, 'tools/call', { name: 'vetto_method', arguments: { stage: 'sale' } });
    assert.equal(JSON.parse(m.result.content[0].text).method.label, 'Point of sale');
  } finally { child.kill(); }
});

test('brand_stages and outside_costs are brand tables: the file in Core, the costs in Hub with the other spend', async () => {
  const { BRAND_TABLES } = await import('../lib/brand.js');
  const { TABLE_SPACE } = await import('../lib/spaces.js');
  assert.ok(BRAND_TABLES.includes('brand_stages') && BRAND_TABLES.includes('outside_costs'));
  assert.equal(TABLE_SPACE.brand_stages, 'core');
  assert.equal(TABLE_SPACE.outside_costs, 'hub');
});
