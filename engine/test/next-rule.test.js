// The one next step (phase 5, part 2; lib/next.js brandNext): one rule for a brand, in a fixed order, the same step on
// every page and in every answer of the API and the MCP. Each branch of the rule on its own (pickNext, no database), then
// one brand walked through the branches with real data, and at each point the platform's pages, the API and the MCP
// (vetto_test_file, vetto_insights, vetto_scoreboard { goal }, over stdio) and the goal's own view name the same step. Nothing is paid; no model is called.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-next-rule-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

// lib/next.js first: lib/html.js imports it, so it must load on its own, before the modules it reads.
const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');
const goals = await import('../lib/goals.js');
const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');

// ---------------------------------------------------------------- each branch, on facts
const goal = { id: 7, name: 'Orders a week' };
const piece = (code, extra = {}) => ({ id: `pc_${code.toLowerCase()}`, code, batch: { id: 3 }, state_label: 'script written', ...extra });
// Every branch has something to say: the rule must take them in its order.
const full = () => ({
  kit: ['market.language'],
  goal: null,
  numbers: [{ piece: 'pc_a1', title: 'A1' }],
  decisions: {
    stage: { stage: 'profile', label: 'Profile', version: 2, status: 'proposed' },
    pieces: [piece('A2', { state_label: 'generated' })],
    pictures: [{ yes: true, label: '#9 Van: its pictures wait for a yes', href: '/productions/9#pictures' }],
    drafts: { list: [{ id: 4, title: 'Draft', usd: 1.2 }], usd: 1.2 },
  },
  stage: { stage: 'channels', n: 4, label: 'Channels', status: 'empty', missing: ['nothing saved yet'] },
  piece: { label: 'Post 1 ready piece', why: 'Made.', href: '/to-post', button: 'Open the queue', tool: { name: 'vetto_piece_post', args: {} } },
  posted: 3,
});

test('the order: kit, goal, numbers due, a decision, a stage, a piece, then read the number', () => {
  const x = full();
  const seen = [];
  const clear = {
    kit: () => { x.kit = []; }, goal: () => { x.goal = goal; }, numbers: () => { x.numbers = []; },
    decision: () => { x.decisions = {}; }, stage: () => { x.stage = null; }, piece: () => { x.piece = null; },
  };
  for (;;) {
    const s = next.pickNext(x);
    seen.push(s.branch);
    if (s.branch === 'read') break;
    if (s.branch === 'decision' && (x.decisions.stage || x.decisions.pieces?.length || x.decisions.pictures?.length || x.decisions.drafts?.list?.length)) {
      // the decisions go one by one, in their own order
      if (x.decisions.stage) x.decisions.stage = null;
      else if (x.decisions.pieces.length) x.decisions.pieces = [];
      else if (x.decisions.pictures.length) x.decisions.pictures = [];
      else x.decisions.drafts = { list: [], usd: 0 };
      if (!x.decisions.stage && !x.decisions.pieces.length && !x.decisions.pictures.length && !x.decisions.drafts.list.length) clear.decision();
      continue;
    }
    clear[s.branch]();
  }
  assert.deepEqual(seen, ['kit', 'goal', 'numbers', 'decision', 'decision', 'decision', 'decision', 'stage', 'piece', 'read']);
  assert.deepEqual(next.NEXT_ORDER, ['kit', 'goal', 'numbers', 'decision', 'stage', 'piece', 'read']);
});

test('kit: what Vetto cannot write without, answered in the onboarding questions', () => {
  const s = next.pickNext({ ...full(), kit: ['words.category', 'market.language'] });
  assert.equal(s.branch, 'kit');
  assert.equal(s.label, 'Finish the brand kit');
  assert.match(s.why, /without its category, language\./);
  assert.equal(s.href, '/onboarding/brand');
  assert.deepEqual(s.tool, { name: 'vetto_brand_questions', args: {} });
});

test('goal: no goal, then the Goals stage, with its method in the MCP', () => {
  const s = next.pickNext({ ...full(), kit: [] });
  assert.equal(s.branch, 'goal');
  assert.equal(s.label, 'Set the goal');
  assert.equal(s.href, '/core/test?open=goals#s-goals');
  assert.deepEqual(s.tool, { name: 'vetto_method', args: { stage: 'goals' } });
});

test('numbers: a post about 24 h old; a piece posted by hand is measured with vetto_piece_state', () => {
  const base = { ...full(), kit: [], goal };
  const p = next.pickNext(base);
  assert.equal(p.branch, 'numbers');
  assert.equal(p.label, 'Type the numbers of 1 post');
  assert.equal(p.href, next.NUMBERS_PAGE);
  assert.deepEqual(p.tool, { name: 'vetto_piece_state', args: { id: 'pc_a1', state: 'measured_24h' } });
  const tiktok = next.pickNext({ ...base, numbers: [{ production: 12, title: 'A TikTok' }, { piece: 'pc_a1' }] });
  assert.equal(tiktok.label, 'Type the numbers of 2 posts');
  assert.equal(tiktok.tool, null, 'a TikTok post of the engine is typed on the page (or pulled), not through a tool');
});

test('decision: a stage version first, then a piece\'s yes, then the pictures and the drafts (an approver\'s)', () => {
  const base = { ...full(), kit: [], goal, numbers: [] };
  const st = next.pickNext(base);
  assert.deepEqual([st.branch, st.label, st.href, st.by], ['decision', 'Approve or veto Profile v2', '/core/test?open=profile#s-profile', null]);
  assert.deepEqual(st.tool, { name: 'vetto_decide', args: { stage: 'profile', version: 2 } });
  const pc = next.pickNext({ ...base, decisions: { ...base.decisions, stage: null } });
  assert.deepEqual([pc.label, pc.href], ['Approve or send back piece A2', '/batches/3']);
  assert.deepEqual(pc.tool, { name: 'vetto_piece_state', args: { id: 'pc_a2', state: 'approved' } });
  const pic = next.pickNext({ ...base, decisions: { ...base.decisions, stage: null, pieces: [] } });
  assert.deepEqual([pic.label, pic.href, pic.by], ['Look at the pictures · 1', '/productions/9#pictures', 'approver']);
  const dr = next.pickNext({ ...base, decisions: { drafts: base.decisions.drafts } });
  assert.deepEqual([dr.label, dr.href, dr.by], ['Approve the drafts · 1', '/productions#ready', 'approver']);
  assert.match(dr.why, /About \$1\.20 in all/);
});

test('stage: the first stage not done; a vetoed one is written again with Vetto, answering the veto', () => {
  const base = { ...full(), kit: [], goal, numbers: [], decisions: {} };
  const empty = next.pickNext(base);
  assert.deepEqual([empty.branch, empty.label, empty.why, empty.href], ['stage', 'Work Channels', 'Stage 4 of the test file has nothing saved yet.', '/core/test?open=channels#s-channels']);
  assert.deepEqual(empty.tool, { name: 'vetto_method', args: { stage: 'channels' } });
  const gaps = next.pickNext({ ...base, stage: { ...base.stage, status: 'approved_with_gaps', missing: ['a reason per channel'] } });
  assert.equal(gaps.why, 'It still lacks a reason per channel.');
  const vetoed = next.pickNext({ ...base, stage: { ...base.stage, status: 'vetoed', version: 3, reason: 'too generic' } });
  assert.deepEqual([vetoed.label, vetoed.why], ['Write Channels again', 'v3 was vetoed: "too generic". A new version answers that.']);
  assert.deepEqual(vetoed.tool, { name: 'vetto_recommend', args: { stage: 'channels' } });
});

test('piece: closest to a post first (ready, an approved piece), then what is half made, else a new save', () => {
  const f = { ready: [], attention: [], footage: null, toMake: [], waiting: [], toPick: [], remixing: [], toAdapt: [] };
  assert.equal(next.pieceStep(f), null);
  const post = next.pieceStep(f, { toPost: [piece('B1'), piece('B2')], making: [piece('B3')] });
  assert.deepEqual([post.label, post.href], ['Post piece B1 and 1 more', '/batches/3']);
  assert.deepEqual(post.tool, { name: 'vetto_piece_post', args: { id: 'pc_b1' } });
  const make = next.pieceStep(f, { making: [piece('B3')] });
  assert.deepEqual([make.label, make.why], ['Finish piece B3', 'It is at "script written".']);
  assert.deepEqual(make.tool, { name: 'vetto_piece_state', args: { id: 'pc_b3' } });
  const ready = next.pieceStep({ ...f, ready: [{ id: 1 }] }, { toPost: [piece('B1')] });
  assert.equal(ready.label, 'Post 1 ready piece', 'the engine\'s queue first: it holds the TikTok drafts');

  const base = { kit: [], goal, numbers: [], decisions: {}, stage: null };
  assert.equal(next.pickNext({ ...base, piece: make }).branch, 'piece');
  const none = next.pickNext({ ...base, piece: null, posted: 0 });
  assert.deepEqual([none.branch, none.label, none.href], ['piece', 'Save a video to the Radar', '/radar?add=1']);
});

test('read: everything made is posted and measured, so the next step is the number against the goal', () => {
  const s = next.pickNext({ kit: [], goal, numbers: [], decisions: {}, stage: null, piece: null, posted: 4 });
  assert.equal(s.branch, 'read');
  assert.equal(s.label, 'Read the number: Orders a week');
  assert.equal(s.href, '/core/test/goals/7');
  assert.deepEqual(s.tool, { name: 'vetto_scoreboard', args: {} });
});

// ---------------------------------------------------------------- one brand, the platform against the MCP
let server, base, key, cookie, mcp;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
  // The MCP as Claude runs it, over stdio, against this engine.
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: `feedme=${key}` }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = [];
  let wake = null, id = 0;
  let rest = '';   // a reply longer than one pipe chunk (64 KB: tools/list) arrives in parts; only whole lines are read
  child.stdout.on('data', d => { const parts = (rest + d).split('\n'); rest = parts.pop(); lines.push(...parts.filter(Boolean)); wake?.(); });
  const ask = async (method, params) => {
    const n = ++id;
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`);
    for (;;) {
      const hit = lines.map(l => JSON.parse(l)).find(m => m.id === n);
      if (hit) return hit;
      await new Promise(r => { wake = r; setTimeout(r, 200); });
    }
  };
  await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  mcp = { child, tool: async (name, args = {}) => { const r = await ask('tools/call', { name, arguments: { brand: 'feedme', ...args } }); assert.ok(!r.result.isError, r.result.content[0].text); return JSON.parse(r.result.content[0].text); } };
});
after(() => { mcp?.child.kill(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const page = async p => (await fetch(`${base}${p}`, { headers: { cookie } })).text();
const unhtml = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
// The step each place names: the test file's bar, Start's line, the API's two answers, the MCP's two tools.
async function everywhere() {
  const file = unhtml(/<div class="next-bar[^"]*"><div><span>Next<\/span><b>([\s\S]*?)<\/b>/.exec(await page('/core/test'))?.[1] || '');
  const start = unhtml(/<p class="hz-next" id="hz-next">Next: <a href="[^"]*">([\s\S]*?)<\/a>/.exec(await page('/light'))?.[1] || '');
  const stages = (await api('/stages')).next_step;
  const insights = await api('/insights');
  const testFile = (await mcp.tool('vetto_test_file')).next_step;
  const said = await mcp.tool('vetto_insights');
  // the goal view (phase 5, part 1): its page, GET /api/v1/goals/main and vetto_scoreboard { goal: "main" }, while a goal runs
  const hasGoal = Boolean(goals.main());
  const goalPage = hasGoal ? unhtml(/<div class="next-bar[^"]*"><div><span>Next<\/span><b>([\s\S]*?)<\/b>/.exec(await page('/core/test/goals/main'))?.[1] || '') : null;
  const goalApi = hasGoal ? (await api('/goals/main')).next : null;
  const goalMcp = hasGoal ? (await mcp.tool('vetto_scoreboard', { goal: 'main' })).next : null;
  return { file, start, stages, insights, testFile, said, hasGoal, goalPage, goalApi, goalMcp };
}
async function same(branch, label) {
  const e = await everywhere();
  assert.equal(e.stages.branch, branch, `the rule says ${e.stages.branch}: ${e.stages.label}`);
  if (label) assert.equal(e.stages.label, label);
  for (const [where, l] of Object.entries({ 'test file': e.file, start: e.start })) assert.equal(l, e.stages.label, `the platform's ${where} names the same step`);
  assert.deepEqual(e.insights.next_step, e.stages, '/api/v1/insights and /api/v1/stages give the same step');
  assert.deepEqual(e.testFile, e.stages, 'the MCP\'s vetto_test_file gives the same step');
  assert.deepEqual(e.said.next_step, e.stages, 'the MCP\'s vetto_insights gives the same step');
  assert.equal(e.said.insights[0].key, `next:${branch}`, 'Vetto says it first in the chat');
  assert.equal(e.said.insights[0].tool, e.stages.tool?.name || null);
  assert.ok(e.stages.link.endsWith(`/b/feedme${e.stages.href}`), 'the link opens the step in the brand');
  if (e.hasGoal) {
    assert.equal(e.goalPage, e.stages.label, 'the goal\'s page names the same step');
    const asView = { what: e.stages.label, why: e.stages.why, where: e.stages.href, link: e.stages.link, tool: e.stages.tool, by: e.stages.by, branch: e.stages.branch };
    assert.deepEqual(e.goalApi, asView, 'GET /api/v1/goals/main gives the same step');
    assert.deepEqual(e.goalMcp, asView, 'the MCP\'s vetto_scoreboard { goal } gives the same step');
  }
  return e.stages;
}

test('parity: one brand through goal, stage, decision, piece, numbers and read, the same step everywhere', async () => {
  // goal: the brand's goal ended, none running
  const g = goals.main();
  goals.end(g.id);
  await same('goal', 'Set the goal');
  const back = goals.add({ name: 'FeedMe app downloads', metric: 'downloads', target: 1500, until: '2027-03-31' }, { isMain: true });

  // stage: nothing in the test file yet
  let s = await same('stage', 'Work Research');
  assert.deepEqual(s.tool, { name: 'vetto_method', args: { stage: 'research' } });

  // decision: a version saved from the chat waits for the person's word
  const saved = await api('/stages/research', { method: 'POST', body: { summary: 'Who buys, from where.', body: { market: 'Lisbon cafés' } } });
  assert.equal(saved.ok, true, saved.error);
  s = await same('decision', `Approve or veto Research v${saved.saved?.version ?? saved.version ?? 1}`);
  assert.equal(s.tool.name, 'vetto_decide');

  // the brand's owner says the test file's stages are not needed here: the content comes next
  for (const k of ['research', 'profile', 'goals', 'channels', 'sale', 'look', 'system', 'content']) {
    const d = await api(`/stages/${k}/decide`, { method: 'POST', body: { verdict: 'skipped', reason: 'Not for this test: the content only' } });
    assert.equal(d.ok, true, d.error);
  }

  // decision: a piece made in Claude, generated, waits for a yes
  const made = await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', made_with: 'vetto-studio', subject: 'Morning bica', state: 'generated' } });
  assert.equal(made.ok, true, made.error);
  const code = made.piece.code;
  s = await same('decision', `Approve or send back piece ${code}`);
  assert.deepEqual(s.tool, { name: 'vetto_piece_state', args: { id: made.piece.id, state: 'approved' } });

  // piece: approved, to post
  await api(`/pieces/${made.piece.id}/state`, { method: 'POST', body: { state: 'approved', words: 'Yes, post it', said_by: 'person' } });
  s = await same('piece', `Post piece ${code}`);
  assert.deepEqual(s.tool, { name: 'vetto_piece_post', args: { id: made.piece.id } });

  // numbers: posted by hand on the brand's Instagram account two days ago, nothing measured. (A post on a channel outside
  // Vetto's accounts, LinkedIn say, cannot be moved to measured yet: that is part 4 of phase 5, measurement per piece.)
  const social = await import('../lib/social-accounts.js');
  const plans = await import('../lib/account-plans.js');
  const acct = social.add({ name: 'FeedMe IG', platform: 'instagram', handle: '@feedme.proof' }, 1);
  plans.save(acct, { audience: 'Students', testing: 'Can a café post grow it?', formats: 'Reels', measure: 'Views' }, 1);
  const twoDays = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const p = await api(`/pieces/${made.piece.id}/post`, { method: 'POST', body: { url: 'https://www.instagram.com/p/DNextRule01/', account: '@feedme.proof', posted_at: twoDays } });
  assert.equal(p.ok, true, p.error);
  s = await same('numbers', 'Type the numbers of 1 post');
  assert.deepEqual(s.tool, { name: 'vetto_piece_state', args: { id: made.piece.id, state: 'measured_24h' } });

  // read: measured, nothing else in flight
  const m = await api(`/pieces/${made.piece.id}/state`, { method: 'POST', body: { state: 'measured_24h' } });
  assert.equal(m.ok, true, m.error);
  s = await same('read', `Read the number: ${back.name}`);
  assert.equal(s.href, `/core/test/goals/${back.id}`);
  assert.deepEqual(s.tool, { name: 'vetto_scoreboard', args: {} });
});

test('kit, on a new brand made through the API with nothing known: its next step, the same in its API, pages and MCP', async () => {
  const r = await api('/brands', { method: 'POST', body: { name: 'Next Rule Café', answers: {} } });
  assert.equal(r.status, 200, r.error);
  const step = r.next_step;
  assert.ok(step?.branch, 'the answer names one step');
  assert.ok(step.link.includes(`/b/${r.brand.slug}/`), 'in the new brand, not the key\'s');
  // nothing said about its market: Vetto cannot write for it yet, so the kit comes first
  assert.equal(step.branch, 'kit');
  assert.match(step.why, /country|currency|language|category/);
  // the new brand's own key, the platform's pages in the new brand, and the MCP with that key: the same step
  const own = async p2 => (await (await fetch(`${base}/api/v1${p2}`, { headers: { authorization: `Bearer ${r.key}` } })).json());
  assert.deepEqual((await own('/stages')).next_step, step);
  assert.deepEqual((await own('/insights')).next_step, step);
  const light = await page(`/b/${r.brand.slug}/light`);
  assert.equal(unhtml(/<p class="hz-next" id="hz-next">Next: <a href="[^"]*">([\s\S]*?)<\/a>/.exec(light)?.[1] || ''), step.label);
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: `${r.brand.slug}=${r.key}` }, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    const lines = [];
    let rest = '';
    child.stdout.on('data', d => { const parts = (rest + d).split('\n'); rest = parts.pop(); lines.push(...parts.filter(Boolean)); });
    const send = (id, method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    const wait = async id => { for (;;) { const hit = lines.map(l => JSON.parse(l)).find(m => m.id === id); if (hit) return hit; await new Promise(res => setTimeout(res, 50)); } };
    send(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    await wait(1);
    send(2, 'tools/call', { name: 'vetto_test_file', arguments: { brand: r.brand.slug } });
    assert.deepEqual(JSON.parse((await wait(2)).result.content[0].text).next_step, step, 'the MCP names the same step for the new brand');
  } finally { child.kill(); }
});
