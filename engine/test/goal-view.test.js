// The transparency view of a goal (lib/goal-view.js, phase 5 part 1): the page Core → Test file → a goal, GET
// /api/v1/goals/:id and the MCP's vetto_scoreboard { goal } give the same answer: baseline, target, last day, the latest
// number and where it came from, the pieces made for the goal with their state, cost, post and numbers, the money against
// the caps, the decisions with the person's words, the next step. No network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-goal-view-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run, token, today } = await import('../lib/db.js');
const goals = await import('../lib/goals.js');
const goalView = await import('../lib/goal-view.js');
const downloads = await import('../lib/downloads.js');
const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');

let server, base, key, cookie, goal, piece;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return today(d); };

test('a goal with nothing yet: the view says the number is not known and where it will come from', async () => {
  goal = goals.add({ name: 'More orders on weekdays', metric: 'orders a week', baseline: 20, target: 30, from: daysAgo(3), by: '2030-03-07' }, { isMain: true, source: 'intake' });
  const v = await goalView.view(goal.id);
  assert.equal(v.goal.counts, 'orders a week');
  assert.deepEqual([v.goal.baseline, v.goal.target, v.goal.until], [20, 30, '2030-03-07']);
  assert.equal(v.latest.value, null, 'not known yet, never 0');
  assert.match(v.why, /No number has come in yet for orders a week/);
  assert.deepEqual(v.pieces, []);
  assert.ok(v.next, 'there is always a next step while the test file is not done');
  assert.equal(await goalView.view(99999), null);
  assert.equal((await goalView.view('main')).goal.id, goal.id, '"main" is the main goal');
});

test('pieces, numbers, money, decisions: the view explains the latest number', async () => {
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Café Bica', 'instagram', 'cafebica.proof')`);
  const made = await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', made_with: 'vetto-studio', subject: 'Morning bica', script: 'Hook: the first bica' } });
  assert.equal(made.ok, true, made.error);
  piece = made.piece;
  await api(`/pieces/${piece.id}/costs`, { method: 'POST', body: { usd: 0.36, what: 'Seedance 4 s', provider: 'cloudflare' } });
  // only a person approves (8 Dec 2026): through the API, approved without the person's words marked is a proposal
  const proposed = await api(`/pieces/${piece.id}/state`, { method: 'POST', body: { state: 'approved', words: 'The checker says it is ready' } });
  assert.equal(proposed.proposed, true, proposed.error);
  assert.equal(proposed.piece.state, piece.state, 'the piece stays where it was');
  assert.equal(proposed.piece.proposal.words, 'The checker says it is ready');
  const yes = await api(`/pieces/${piece.id}/state`, { method: 'POST', body: { state: 'approved', words: 'Da, e bun, postează-l', said_by: 'person' } });
  assert.equal(yes.piece.state, 'approved', yes.error);
  assert.equal(yes.piece.proposal, null, 'the person\'s yes answers the proposal');
  assert.deepEqual(yes.piece.batch.goal, { id: goal.id, name: goal.name }, 'a new batch is for the main goal');
  const post = await api(`/pieces/${piece.id}/post`, { method: 'POST', body: { url: 'https://www.instagram.com/reel/DBicaView1/', source: 'hand' } });
  assert.equal(post.ok, true, post.error);
  const prod = one('SELECT production_id FROM posts WHERE brand_id = 1 AND piece = ?', piece.id).production_id;
  assert.ok(prod, 'an Instagram post goes into Numbers');
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, likes) VALUES (1, ?, 'typed:instagram', 340, 21)`, prod);
  downloads.saveProgress(26, 1);

  const v = await goalView.view(goal.id);
  assert.equal(v.latest.value, 26);
  assert.match(v.latest.from, /typed on the goal's page/);
  assert.equal(v.pieces.length, 1);
  const p = v.pieces[0];
  assert.equal(p.state, 'posted');
  assert.equal(p.cost_usd, 0.36);
  assert.equal(p.posts[0].url, 'https://www.instagram.com/reel/DBicaView1/');
  assert.deepEqual(p.numbers.latest, { views: 340, likes: 21 });
  assert.match(p.numbers.from, /typed on Numbers/);
  assert.equal(v.money.pieces_usd, 0.36);
  assert.ok(v.money.content.cap_usd > 0 && 'spent_usd' in v.money.ads);
  const d = v.decisions.find(x => x.piece === piece.id);
  assert.deepEqual([d.verdict, d.words], ['yes', 'Da, e bun, postează-l'], 'the person\'s own words');
  assert.match(v.why, /^26 orders a week is the total typed by .+ on the goal's page/);
  assert.match(v.why, /up 6 from 20 \(the start\)/);
  assert.match(v.why, /before it 1 piece was posted, the most viewed .+ with 340 views, and Vetto does not tie the number to one of them\./);
});

test('a stage veto is in the decisions with its words', async () => {
  const saved = await api('/stages/research', { method: 'POST', body: { summary: 'Lisbon cafés', body: {} } });
  assert.equal(saved.ok, true, saved.error);
  const veto = await api('/stages/research/decide', { method: 'POST', body: { verdict: 'vetoed', reason: 'Prea general, vreau cartierul' } });
  assert.equal(veto.ok, true, veto.error);
  const d = (await goalView.view(goal.id)).decisions.find(x => x.about === 'stage');
  assert.deepEqual([d.what, d.verdict, d.words], ['Research v1', 'veto', 'Prea general, vreau cartierul']);
});

test('a piece counts for its batch\'s goal only: a goal running at the same time does not share it', async () => {
  const later = goals.add({ name: 'Reviews', metric: 'Google reviews', baseline: 5, target: 30, from: '2030-01-01', by: '2030-03-07' });
  assert.deepEqual((await goalView.view(later.id)).pieces, []);
  assert.match((await goalView.view(later.id)).pieces_rule, /A batch belongs to one goal/);
  assert.match((await goalView.view(later.id)).why, /only the main goal's own number is typed on the goal's page/);
  goals.end(later.id);
});

test('the API and the page give the same view; a goal that is not there is a 404', async () => {
  const list = await api('/goals');
  assert.ok(list.goals.some(g => g.id === goal.id && g.main));
  const a = await api(`/goals/${goal.id}`);
  assert.equal(a.ok, true, a.error);
  const { ok, status, ...fromApi } = a;
  assert.deepEqual(fromApi, JSON.parse(JSON.stringify(await goalView.view(goal.id))));
  assert.equal((await api('/goals/main')).goal.id, goal.id);
  assert.equal((await api('/goals/99999')).status, 404);

  const res = await fetch(`${base}/core/test/goals/${goal.id}`, { headers: { cookie } });
  assert.equal(res.status, 200);
  const html = await res.text();
  for (const s of ['More orders on weekdays', '340 views', 'Da, e bun, postează-l', 'Prea general, vreau cartierul', 'Within', 'Vetto does not tie the number']) {
    assert.ok(html.includes(s.replace(/'/g, '&#39;')), `the page shows ${s}`);
  }
  const file = await (await fetch(`${base}/core/test`, { headers: { cookie } })).text();
  assert.ok(file.includes(`href="/core/test/goals/${goal.id}"`), 'the test file links each goal to its view');
  assert.equal((await fetch(`${base}/core/test/goals/99999`, { headers: { cookie } })).status, 404);
});

test('the MCP: vetto_scoreboard with goal answers the same view', async () => {
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: `feedme=${key}`, VETTO_KEYS_FILE: path.join(dir, 'keys.json') }, stdio: ['pipe', 'pipe', 'inherit'] });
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
    const r = await ask(2, 'tools/call', { name: 'vetto_scoreboard', arguments: { goal: String(goal.id) } });
    assert.ok(!r.result.isError, r.result.content[0].text);
    const { slug, ...fromMcp } = JSON.parse(r.result.content[0].text);
    const { ok, status, ...fromApi } = await api(`/goals/${goal.id}`);
    assert.equal(slug, 'feedme');
    assert.deepEqual(fromMcp, fromApi, 'the same request, the same answer');
    const all = await ask(3, 'tools/call', { name: 'vetto_scoreboard', arguments: {} });
    assert.ok(JSON.parse(all.result.content[0].text)[0].main_goal, 'without goal it stays the scoreboard');
    const none = await ask(4, 'tools/call', { name: 'vetto_scoreboard', arguments: { goal: 99999 } });
    assert.equal(none.result.isError, true);
  } finally { child.kill(); }
});

// Phase 5 closed: the view reads the one reader per piece and the one decision log.
test('a post kept by hand shows its three checkpoints, and the numbers typed at one measure it', async () => {
  const made = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'claude', made_with: 'vetto-studio', subject: 'Pastel de nata', script: 'Hook: two for one' } });
  assert.equal(made.ok, true, made.error);
  const pc = made.piece;
  const post = await api(`/pieces/${pc.id}/post`, { method: 'POST', body: { url: 'https://www.instagram.com/p/DBicaHand2/', source: 'hand' } });
  assert.equal(post.ok, true, post.error);
  run('UPDATE posts SET posted_at = ? WHERE brand_id = 1 AND piece = ?', new Date(Date.now() - 25 * 3600e3).toISOString().replace('T', ' ').slice(0, 19), pc.id);

  let p = (await goalView.view(goal.id)).pieces.find(x => x.id === pc.id);
  assert.deepEqual(p.numbers.checkpoints.map(c => [c.mark, c.state]), [['24h', 'due'], ['48h', 'upcoming'], ['7d', 'upcoming']]);
  assert.equal(p.numbers.measured, false);
  assert.match(p.numbers.says, /asks for numbers now/);
  const page = await (await fetch(`${base}/core/test/goals/${goal.id}`, { headers: { cookie } })).text();
  assert.match(page, /24 h due now/, 'the page shows the checkpoint that asks for numbers');

  const typed = await api('/checkpoints', { method: 'POST', body: { piece: pc.id, mark: '24h', views: '1.2K', likes: 40 } });
  assert.equal(typed.ok, true, typed.error);
  p = (await goalView.view(goal.id)).pieces.find(x => x.id === pc.id);
  const c24 = p.numbers.checkpoints.find(c => c.mark === '24h');
  assert.deepEqual([c24.state, c24.views, c24.likes], ['taken', 1200, 40]);
  assert.equal(p.numbers.measured, true);
  assert.equal(p.numbers.latest.views, 1200);
});

test('the decisions come from the one decision log: a goal set at intake is marked as made this goal', async () => {
  const decisions = await import('../lib/decisions.js');
  decisions.record({ about: 'goal', kind: 'intake', subject: { type: 'goal', id: goal.id }, what: 'orders a week: 20 → 30', verdict: 'yes',
    words: 'Da, 30 pe săptămână', userId: 1, said_in: 'page' });
  decisions.record({ about: 'way', kind: 'way', subject: { type: 'way', id: 'local_4w' }, what: '4 weeks local', verdict: 'yes', words: 'Pe ăsta', userId: 1, said_in: 'page' });
  const v = await goalView.view(goal.id);
  const g = v.decisions.find(d => d.about === 'goal');
  assert.deepEqual([g.verdict, g.words, g.made_this_goal], ['yes', 'Da, 30 pe săptămână', true]);
  assert.ok(v.decisions.find(d => d.about === 'way' && d.what === '4 weeks local'), 'the way picked is there too');
  const fromLog = (await api('/decisions')).decisions.length;
  assert.ok(v.decisions.length <= fromLog && v.decisions.length >= 3, 'the same log the API reads');
});
