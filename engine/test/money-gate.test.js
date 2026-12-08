// Phase 4, part D: the money gate closed on every paid path (VETTO.md 4, 9 "Cap", 12). Every paid call asks the brand's
// cap first and is written after, success or failure: a call that failed after the provider took it may have been
// billed, so it counts. Nothing here reaches a provider: Anthropic, treg and Cloudflare are fakes, and the skill
// scripts' gate (tools/vetto-cost/vetto_cost.py) is run against this engine with a fake paid call.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-money-gate-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '1', ENGINE_KB_PICK: 'all',
  CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', TREG_TOKEN: 'treg-test-only' });

// Anthropic: never answers in time (the call was sent: it may have been billed).
let claudeCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (/api\.anthropic\.com/.test(String(url))) { claudeCalls++; throw new DOMException('The operation timed out.', 'TimeoutError'); }
  return realFetch(url, opts);
};

const { createApp } = await import('../server.js');
const { ask } = await import('../lib/claude/client.js');
const kbPick = await import('../lib/kb-pick.js');
const spend = await import('../lib/spend.js');
const trends = await import('../lib/trends.js');
const scans = await import('../lib/brand-scan.js');
const { one, all, run } = await import('../lib/db.js');

const ROOT = path.join(import.meta.dirname, '..', '..');
const COST_PY = path.join(ROOT, 'tools', 'vetto-cost');
const KEY = 'money-gate-test-key-1';
let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { run('DELETE FROM outside_costs'); spend.setLimits(1, { cap: 100, adsCap: null }); });

// The gate as a skill script uses it, in its own Python process, against this engine (async: the engine answers in
// this process). HOME is the test's, so a pending cost never lands in the real ~/.vetto.
const python = args => new Promise((resolve, reject) => {
  const p = spawn('python3', ['-I', ...args], { env: { PATH: process.env.PATH, HOME: dir, VETTO_URL: base, VETTO_KEYS: `feedme=${KEY}`, VETTO_COST: 'on' } });
  let stdout = '', stderr = '';
  p.stdout.on('data', d => { stdout += d; }); p.stderr.on('data', d => { stderr += d; });
  p.on('error', reject); p.on('close', status => resolve({ status, stdout, stderr }));
});
const py = code => python(['-c', `import sys; sys.path.insert(0, ${JSON.stringify(COST_PY)})\nimport vetto_cost as vc\n${code}`]);
const fill = usd => run(`INSERT INTO outside_costs (brand_id, what, provider, usd) VALUES (1, 'already spent', 'test', ?)`, usd);
const outside = what => all("SELECT what, usd FROM outside_costs WHERE brand_id = 1 AND what LIKE ? ORDER BY id", `${what}%`).map(r => ({ ...r }));

test('a skill script\'s paid call is refused over the brand\'s cap: the provider is never called', async () => {
  fill(99);   // 99 of 100 USD this month
  const r = await py(`
called = []
try:
    vc.paid("feedme", 5, "character-swap: over the cap", "cloudflare", lambda: called.append(1))
except vc.CostError as e:
    print("STOP", e)
print("called", len(called))`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /STOP This call \(~\$5\.00\) is over what is left of the spend cap for this brand: \$1\.00 of \$100\.00 left/);
  assert.match(r.stdout, /called 0/);
  assert.deepEqual(outside('character-swap: over the cap'), [], 'nothing written for a call that never ran');
  // the command line answers the same, with the STOP exit code
  const cli = await python([path.join(COST_PY, 'vetto_cost.py'), 'check', '--brand', 'feedme', '--usd', '5']);
  assert.equal(cli.status, 2);
  assert.match(cli.stderr, /STOP: This call \(~\$5\.00\) is over what is left of the spend cap/);
});

test('a billed failure is written at its estimate; a refusal before it ran is not', async () => {
  const r = await py(`
import urllib.error
def boom():
    raise urllib.error.URLError(TimeoutError("timed out"))   # sent, no answer: it may have been billed
def refused():
    raise vc.Refused("HTTP 400: bad input")                     # refused before it ran: not billed
def ok():
    return b"video"
for name, fn in (("timeout", boom), ("refused", refused)):
    try:
        vc.paid("feedme", 0.6, "character-swap: " + name, "cloudflare", fn)
    except Exception as e:
        print("failed", name, type(e).__name__)
print(vc.paid("feedme", 0.15, "character-swap: ok", "cloudflare", ok)[0])`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /failed timeout URLError/);
  assert.match(r.stdout, /failed refused Refused/);
  assert.deepEqual(outside('character-swap: timeout'), [{ what: 'character-swap: timeout [failed, may be billed]', usd: 0.6 }]);
  assert.deepEqual(outside('character-swap: refused'), []);
  assert.deepEqual(outside('character-swap: ok'), [{ what: 'character-swap: ok', usd: 0.15 }]);
});

test('the check asks the ads cap when the call is an ad budget', async () => {
  spend.setLimits(1, { adsCap: 10 });
  const r = await (await fetch(`${base}/api/v1/spend/check`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ usd: 25, kind: 'ads' }) })).json();
  assert.equal(r.allowed, false);
  assert.match(r.why, /This call \(~\$25\.00\) is over what is left of the ads cap for this brand: \$10\.00 of \$10\.00 left/);
  const ok = await (await fetch(`${base}/api/v1/spend/check`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ usd: 5, kind: 'ads' }) })).json();
  assert.deepEqual([ok.allowed, ok.kind, ok.cap_usd], [true, 'ads', 10]);
});

test('a Claude call that timed out after it was sent is written as billed, under the brand\'s month', async () => {
  const before_ = spend.brandMonth(1).parts.text;
  await assert.rejects(ask('a prompt of some length', { task: 'gate-timeout' }), /no answer in/);
  assert.equal(claudeCalls, 3, 'tried three times');
  const rows = all("SELECT error, input_tokens, stop_reason FROM generations WHERE task = 'gate-timeout'");
  assert.equal(rows.length, 3, 'each sent attempt is written');
  assert.ok(rows.every(g => g.error && g.stop_reason === 'failed' && g.input_tokens > 0));
  assert.ok(spend.brandMonth(1).parts.text > before_, 'and counted under the cap');
  // the note picker calls Claude on its own: the same rule
  await assert.rejects(kbPick.pick([{ id: 'ABC-001', skill: 'copywriting', title: 'desk', idea: 'i' }], { query: 'q', what: 'w' }), /timed out/);
  const pick = one("SELECT error, stop_reason FROM generations WHERE task = 'kb_pick' ORDER BY id DESC LIMIT 1");
  assert.equal(pick?.stop_reason, 'failed');
});

test('a treg call with no answer in time counts at its most; one that never left counts nothing', async () => {
  const timeout = async () => { throw new DOMException('The operation timed out.', 'TimeoutError'); };
  await assert.rejects(trends.accountVideos({ token: 't', handle: 'x', idempotencyKey: 'k' }, timeout), e => e.costUsd === trends.MAX_CALL_USD);
  const offline = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(trends.accountVideos({ token: 't', handle: 'x', idempotencyKey: 'k' }, offline), e => e.costUsd === 0);
});

test('a paid brand scan that fails keeps what it spent', async () => {
  scans.setRunner(async () => { throw Object.assign(new Error('treg went away halfway'), { credits: { usd: 0.07 } }); });
  await scans.start(1, { link: 'https://example.com', name: 'Example', paid: true, userId: 1 });
  let s;
  for (let i = 0; i < 50 && (s = one('SELECT status, cost_usd FROM brand_scans WHERE brand_id = 1 ORDER BY id DESC LIMIT 1')).status === 'running'; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([s.status, s.cost_usd], ['error', 0.07]);
});

test('every skill script that calls a paid provider goes through the gate', () => {
  const PAID = /\/ai\/run|api\.replicate\.com|treg\.to\/call|api\.anthropic\.com|api\.elevenlabs|api\.openai\.com/;
  const GATE = /vetto_cost|_gate\.run|import _gate/;
  const skills = path.join(ROOT, '.agents', 'skills');
  const files = fs.readdirSync(skills, { recursive: true }).filter(f => /scripts\/.+\.(py|mjs|js)$/.test(f)).map(f => path.join(skills, f));
  const paid = files.filter(f => PAID.test(fs.readFileSync(f, 'utf8')));
  assert.ok(paid.length >= 6, `found ${paid.length} paid scripts`);
  // a helper module that a gated script imports (sc.mjs, by study.mjs) passes through its importer
  const gated = f => GATE.test(fs.readFileSync(f, 'utf8')) || files.some(g => g !== f && GATE.test(fs.readFileSync(g, 'utf8')) && fs.readFileSync(g, 'utf8').includes(`./${path.basename(f)}`));
  assert.deepEqual(paid.filter(f => !gated(f)).map(f => path.relative(ROOT, f)), []);
});

// Hypit used by hand (production/hypit/packages/provider-cloudflare/src/gate.js): every Cloudflare call of the Provider
// goes through the same helper, vetto_cost.py, against this engine. The paid call is a fake: nothing reaches Cloudflare.
const hypitGate = await import('../../production/hypit/packages/provider-cloudflare/src/gate.js');
const gateEnv = more => ({ PATH: process.env.PATH, HOME: dir, VETTO_URL: base, VETTO_KEYS: `feedme=${KEY}`, VETTO_COST: 'on', VETTO_BRAND: 'feedme', ...more });
const IMAGE = { model: 'google/nano-banana-pro', input: { image_size: '2K' }, kind: 'image', need: 'need-1' };

test('Hypit by hand: no brand, no key or over the cap, the Cloudflare call never runs', async () => {
  let called = 0;
  const call = async () => { called++; return 'artifact'; };
  await assert.rejects(hypitGate.createGate({ env: gateEnv({ VETTO_BRAND: '' }) }).paid(IMAGE, call),
    e => e.code === 'VETTO_SPEND_STOP' && /no brand\. Start the Hypit worker with the brand that pays/.test(e.message));
  await assert.rejects(hypitGate.createGate({ env: gateEnv({ VETTO_BRAND: 'other-brand' }) }).paid(IMAGE, call),
    /nothing was paid: No Vetto key for brand 'other-brand'/);
  await assert.rejects(hypitGate.createGate({ env: gateEnv({ VETTO_URL: '' }) }).paid(IMAGE, call), /VETTO_URL is not set/);
  fill(99.9);   // at least 99.90 of 100 USD this month (other tests' spend counts too)
  const video = { model: 'bytedance/seedance-2.0-mini', input: { duration: 5, resolution: '720p' }, kind: 'video', need: 'shot-2' };
  await assert.rejects(hypitGate.createGate({ env: gateEnv() }).paid(video, call),
    /This call \(~\$0\.45\) is over what is left of the spend cap for this brand: \$0\.\d\d of \$100\.00 left this month\. Raise it in Stage → Spend\. \(brand feedme, this call ~\$0\.45\)/);
  fill(1);      // past 100 of 100
  await assert.rejects(hypitGate.createGate({ env: gateEnv() }).paid(IMAGE, call), /Spend cap reached for this brand: \$10\d\.\d\d of \$100\.00 this month/);
  assert.equal(called, 0);
  assert.deepEqual(outside('hypit:'), [], 'nothing written for calls that never ran');
});

test('Hypit by hand: the cost is written after the call, a billed failure at its estimate, a refusal not at all', async () => {
  const gate = hypitGate.createGate({ env: gateEnv() });
  const phases = [];
  const report = async p => { phases.push(p); };
  assert.equal(await gate.paid({ ...IMAGE, report }, async () => 'artifact'), 'artifact');
  assert.deepEqual(outside('hypit: need-1'), [{ what: 'hypit: need-1 image (google/nano-banana-pro)', usd: 0.15 }]);
  assert.match(phases.join('\n'), /Vetto: allowed for feedme, ~\$0\.15/);
  assert.match(phases.join('\n'), /Vetto: counted ~\$0\.15 for feedme/);
  const timeout = Object.assign(new Error('Cloudflare bytedance/seedance-2.0-mini: no answer (timed out after 600 s)'), { name: 'TimeoutError' });
  const video = { model: 'bytedance/seedance-2.0-mini', input: { duration: 4, resolution: '480p' }, kind: 'video', need: 'shot-3' };
  await assert.rejects(gate.paid(video, async () => { throw timeout; }), /timed out/);
  assert.deepEqual(outside('hypit: shot-3'), [{ what: 'hypit: shot-3 video (bytedance/seedance-2.0-mini) [failed, may be billed]', usd: 0.16 }]);
  const refused = Object.assign(new Error('Cloudflare bytedance/seedance-2.0-mini returned HTTP 400'), { billed: false });
  await assert.rejects(gate.paid({ ...video, need: 'shot-4' }, async () => { throw refused; }), /HTTP 400/);
  assert.deepEqual(outside('hypit: shot-4'), []);
  assert.equal(spend.brandMonth(1).total >= 0.31, true, 'both count under the brand\'s cap');
});

test('Hypit run by the engine (HYPIT_SPEND=engine): the gate stands aside, the engine already counts the build', () => {
  assert.equal(hypitGate.createGate({ env: { HYPIT_SPEND: 'engine' } }), null);
  assert.match(fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8'), /HYPIT_SPEND=engine/);
  // every Cloudflare call of the Provider passes through the gate
  const provider = fs.readFileSync(path.join(ROOT, 'production/hypit/packages/provider-cloudflare/src/provider.js'), 'utf8');
  assert.match(provider, /return gate\.paid\(\{ model, input, kind/);
  assert.equal((provider.match(/await run\(context,/g) || []).length, 3, 'image, video and voice all go through run()');
  assert.throws(() => hypitGate.estimateUsd('some/new-model', {}), /No rate for some\/new-model/);
});
