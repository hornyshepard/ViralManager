// A brand's goals (lib/goals.js, phase 3 PR A): several at once, one main, each with a baseline (or "unknown"), a target
// and a last day; the approved Goals stage makes them, Signal's typed target follows, the kit mirrors the main one, and
// ROAS is read from the ad arms only. No fixed ROAS in the engine's own rules and prompts.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-goals-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, one } = await import('../lib/db.js');
const goals = await import('../lib/goals.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const writer = await import('../lib/prompts/stage.js');
const downloads = await import('../lib/downloads.js');

const KEY = 'goals-test-key-1';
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
const SIGNUPS = { primary: { what: 'More newsletter sign-ups', metric: 'sign-ups', baseline: 40, target: 400, by: '2027-01-31' },
  secondary: [{ what: 'Reviews', metric: 'Google reviews', baseline: 'unknown', target: 30, by: '2027-03-31' }, { what: 'Fame' }],
  recommendations: [{ text: 'A sign-up box on every post', serves: 'primary' }, { text: 'Ask for a review at the counter', serves: 'reviews' }] };

test('the Goals stage asks for a baseline and a last day, and its rules no longer fix ROAS', async () => {
  const { method } = await api('/stages/goals/method');
  assert.doesNotMatch(method.rules.join(' '), /number is ROAS/);
  assert.match(method.shape, /baseline/);
  const r = await api('/stages/goals', { method: 'POST', body: { summary: 'x', body: { primary: { what: 'Sell', metric: 'orders', target: 10 }, secondary: [], recommendations: [{ text: 'a', serves: 'primary' }] } } });
  assert.ok(r.missing.some(m => m.startsWith('primary.baseline')) && r.missing.some(m => m.startsWith('primary.by')));
});

test('approving the Goals stage makes the goals: the primary is main, the kit mirrors it, a secondary with a target is a goal too', async () => {
  const saved = await api('/stages/goals', { method: 'POST', body: { summary: 'Sign-ups', body: SIGNUPS } });
  const d = await api('/stages/goals/decide', { method: 'POST', body: { verdict: 'approved', version: saved.saved.version } });
  assert.equal(d.goals.length, 2);
  assert.deepEqual(d.goals_skipped, ['Fame: no target or day, kept as words only']);
  const { goals: gs } = await api('/stages');
  const m = gs.find(g => g.main);
  assert.deepEqual([m.metric, m.baseline, m.target, m.until, m.source], ['signups', 40, 400, '2027-01-31', 'stage']);
  const other = gs.find(g => !g.main && g.source === 'stage');
  assert.ok(gs.some(g => !g.main && g.source === 'signal'), 'the target typed before stays a goal, no longer main');
  assert.deepEqual([other.metric, other.label, other.baseline, other.baseline_note], ['custom', 'Google reviews', null, 'unknown']);
  const t = getBrandContext(1).goal.target;
  assert.deepEqual([t.metric, t.value, t.until], ['signups', 400, '2027-01-31']);
  // the scoreboard leads with the goals
  const board = await api('/experiments');
  assert.equal(board.goals[0].main, true);
  assert.ok('progress' in board.goals[0]);
});

test('Vetto\'s writer names the brand\'s own goal, never a fixed ROAS', () => {
  const text = writer.userText({ brand: { name: 'Brand' }, goal: goals.sentence(1), method: { label: 'Goals', n: 3, builds_on: [], asks: [], rules: [], shape: '', said_no_before: [], notes: [] },
    onboarding: {}, scan: null, latest: null });
  assert.match(text, /Main goal: More newsletter sign-ups \(Sign-ups: from 40 to 400 by 2027-01-31\)/);
  assert.doesNotMatch(text, /ROAS/);
  const own = fs.readFileSync(path.join(import.meta.dirname, '..', 'lib', 'prompts', 'stage.js'), 'utf8') + fs.readFileSync(path.join(import.meta.dirname, '..', 'lib', 'stages.js'), 'utf8');
  assert.doesNotMatch(own, /number is ROAS|single number is ROAS/);
});

test('a target typed on Signal becomes the main goal; the stage\'s goal stays, no longer main', () => {
  downloads.saveGoal({ metric: 'downloads', value: 1500, until: '2027-02-28' }, { brandId: 1 });
  const gs = goals.list({ brandId: 1 });
  assert.deepEqual([gs[0].metric, gs[0].target, gs[0].source, gs[0].main], ['downloads', 1500, 'signal', true]);
  assert.ok(gs.some(g => g.source === 'stage' && !g.main && g.status === 'approved'));
  downloads.clearGoal({ brandId: 1 });
  assert.equal(goals.main(1), null);
  assert.equal(one("SELECT status FROM goals WHERE brand_id = 1 AND source = 'signal' ORDER BY id DESC").status, 'ended');
  assert.equal(one("SELECT status FROM goals WHERE brand_id = 1 AND source = 'stage' AND metric = 'signups'").status, 'approved', 'the approved stage goal is not ended by Signal');
});

test('a ROAS goal reads the ad arms only: organic revenue never inflates it, and the kit target is cleared', async () => {
  const e = (await api('/experiments', { method: 'POST', body: { name: 'Shop', outcome: 'Buy', value_each: 10 } })).experiment.id;
  await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'A', code: 'gl_r1_a', target: 'https://example.com/a' } });
  await api(`/experiments/${e}/arms`, { method: 'POST', body: { label: 'Posts', kind: 'organic', code: 'gl_org', target: 'https://example.com/o' } });
  await api('/days', { method: 'POST', body: { code: 'gl_r1_a', spend: 10, impressions: 1000, outcomes: 2 } });
  await api('/days', { method: 'POST', body: { code: 'gl_org', outcomes: 50 } });
  const g = goals.add({ name: 'Prove the shop sells', metric: 'ROAS', baseline: 'unknown', target: 1.5, by: '2099-12-31', from: '2000-01-01' }, { brandId: 1, isMain: true });
  assert.equal(g.metric, 'roas');
  assert.equal(goals.progress(g, { brandId: 1 }).value, 2);
  assert.ok(!getBrandContext(1).goal.target.metric, 'no kit target: the pages cannot count ROAS');
  const r = (await api('/experiments')).experiments.find(x => x.id === e);
  assert.deepEqual([r.totals.revenue, r.totals.roas, r.organic_totals.revenue], [20, 2, 500]);
});

test('the Test file page shows the goals', async () => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const page = await (await fetch(`${base}/core/test`, { headers: { cookie } })).text();
  assert.match(page, /Prove the shop sells/);
  assert.match(page, /Started at/);
});
