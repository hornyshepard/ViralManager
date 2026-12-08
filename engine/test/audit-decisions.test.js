// The four decisions after the audit of 8 Dec 2026, one test each, on real data where the database is involved:
//   1. the next step follows VETTO.md §7: the way the brand picked leads, and a confirmed goal is never "Approve or veto Goals";
//   2. a piece belongs to a goal through its batch: two goals at the same time each count only their own pieces;
//   3. a person approves or vetoes a piece on the batch board's sheet: words for a yes, a reason for a veto;
//   4. only a person approves: an agent's approve through the API is a proposal; the log says who wrote it, in whose words.
// Nothing is paid; no model is called.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-audit-decisions-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const next = await import('../lib/next.js');
const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');
const goals = await import('../lib/goals.js');
const goalView = await import('../lib/goal-view.js');
const decisions = await import('../lib/decisions.js');

let server, base, key, cookie;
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
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const page = async (p, body) => {
  const r = await fetch(`${base}${p}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};

// ------------------------------------------------------------------ 1. the next step follows the way (facts only)
const facts = (way, days, extra = {}) => ({
  kit: [], numbers: [], posted: 2, decisions: {},
  goal: { id: 1, name: 'Orders a week', days_left: days },
  way: way ? { key: way, label: way } : null,
  stages: [
    { stage: 'profile', n: 2, label: 'Profile', status: 'empty', missing: ['nothing saved yet'] },
    { stage: 'channels', n: 4, label: 'Channels', status: 'empty', missing: ['nothing saved yet'] },
    { stage: 'sale', n: 5, label: 'Sale', status: 'empty', missing: ['nothing saved yet'] },
    { stage: 'content', n: 8, label: 'Content', status: 'empty', missing: ['nothing saved yet'] },
  ],
  stage: { stage: 'profile', n: 2, label: 'Profile', status: 'empty', missing: ['nothing saved yet'] },
  piece: { label: 'Post 1 ready piece', why: 'Made.', href: '/to-post', button: 'Open the queue', tool: null },
  ...extra,
});

test('1. the next step: the way leads after kit, goal and numbers; the goal\'s deadline brings the pieces forward', () => {
  // a 90-day campaign is won by its stages: Channels first (Profile is not a stage this way needs), then the pieces
  const camp = next.pickNext(facts('campaign_90', 60));
  assert.deepEqual([camp.branch, camp.label], ['stage', 'Work Channels']);
  assert.match(camp.why, /Your way of working, "campaign_90", needs it/);
  // 14 days or less to the goal's last day: pieces lead whatever the way
  const late = next.pickNext(facts('campaign_90', next.LEAD_DAYS));
  assert.deepEqual([late.branch, late.label], ['piece', 'Post 1 ready piece']);
  assert.match(late.why, /14 days left to the goal's last day/);
  // a local business is won by posting: the piece first, then its own stages in its order (Sale, then Content)
  assert.equal(next.pickNext(facts('local', 60)).branch, 'piece');
  assert.equal(next.pickNext(facts('local', 60, { piece: null })).label, 'Work Sale');
  // a decision that holds a piece back from a post still comes before the way's stages
  const held = next.pickNext(facts('campaign_90', 60, { decisions: { pieces: [{ id: 'pc_x', code: 'Ce mâncăm? #2', batch: { id: 3 }, proposal: { words: 'ok' } }] } }));
  assert.equal(held.label, 'Approve or send back piece Ce mâncăm? #2');
  assert.match(held.why, /An agent proposed to approve it/);
  // what is missing still comes first, way or not
  assert.equal(next.pickNext(facts('local', 60, { kit: ['market.language'] })).branch, 'kit');
  assert.equal(next.pickNext(facts('local', 60, { goal: null })).branch, 'goal');
  // no way: the old order, but a confirmed goal is never "Approve or veto Goals"
  const noWay = next.pickNext(facts(null, null, { decisions: { stage: { stage: 'goals', label: 'Goals', version: 2, status: 'proposed' } } }));
  assert.doesNotMatch(noWay.label, /Goals/);
  assert.equal(noWay.label, 'Work Profile');
});

test('1. a brand with a confirmed goal and a Goals v2 proposed: the next step is not "Approve or veto Goals"', async () => {
  goals.add({ name: 'FeedMe app downloads', metric: 'downloads', target: 1500, until: '2030-03-31' }, { isMain: true });
  const saved = await api('/stages/goals', { method: 'POST', body: { summary: 'A second version of the goals.', body: { goals: [] } } });
  assert.equal(saved.status, 200, saved.error);
  run(`INSERT OR REPLACE INTO brand_settings (brand_id, key, value) VALUES (1, 'way', ?)`, JSON.stringify('campaign_90'));
  const facts1 = await next.nextFacts();
  assert.ok(!facts1.stages.some(s => s.stage === 'goals'), 'the Goals stage is decided by the confirmed goal');
  assert.equal(facts1.way.key, 'campaign_90');
  const step = (await api('/stages')).next_step;
  assert.doesNotMatch(step.label, /Goals/, step.label);
});

// ------------------------------------------------------------------ 2. pieces belong to a goal through their batch
test('2. two goals at the same time: each counts only the pieces of its own batches; a batch can move', async () => {
  const main = goals.main();
  const other = goals.add({ name: 'Reviews', metric: 'Google reviews', baseline: 5, target: 30, from: '2026-01-01', until: '2030-03-31' });
  const a = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Ce mâncăm?', script: 'Hook' } })).piece;
  const b = (await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'claude', subject: 'Leave a review', script: 'Card', goal: other.id } })).piece;
  assert.equal(a.batch.goal.id, main.id, 'with no goal named, the batch is for the main goal');
  assert.equal(b.batch.goal.id, other.id);
  assert.equal(a.code, 'Ce mâncăm? #1', 'a piece is named after its batch');
  const ids = async g => (await goalView.view(g)).pieces.map(p => p.id);
  assert.deepEqual(await ids(main.id), [a.id]);
  assert.deepEqual(await ids(other.id), [b.id]);
  // the API and its filter
  assert.deepEqual((await api(`/pieces?goal=${other.id}`)).pieces.map(p => p.id), [b.id]);
  const listed = await api(`/batches?goal=${other.id}`);
  assert.deepEqual(listed.batches.map(x => x.id), [b.batch.id]);
  // a piece added to a batch of another goal is refused, not moved silently
  const wrong = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'claude', batch: String(b.batch.id), script: 'x', goal: main.id } });
  assert.equal(wrong.status, 400);
  // the batch moves to the main goal: its pieces count there from now on
  assert.equal((await api(`/batches/${b.batch.id}`, { method: 'POST', body: {} })).status, 400, 'a move names the goal');
  assert.equal((await api(`/batches/${b.batch.id}`, { method: 'POST', body: { goal: main.id } })).status, 200);
  assert.deepEqual((await ids(main.id)).sort(), [a.id, b.id].sort());
  assert.deepEqual(await ids(other.id), []);
});

test('2. a batch made before goals had batches gets the main goal; with no name it keeps its old code', async () => {
  const id = Number(run(`INSERT INTO board_batches (brand_id, account_id, letter, level, code) VALUES (1, 0, 'P', 'TOFU', 'P4')`).lastInsertRowid);
  run(`INSERT INTO board_units (batch_id, brand_id, n, status) VALUES (?, 1, 2, 'idea')`, id);
  const listed = (await api('/batches')).batches.find(x => x.id === id);
  assert.equal(listed.goal.id, goals.main().id);
  assert.equal(listed.name, 'P4');
  assert.ok((await api(`/pieces?batch=${id}`)).pieces.some(p => p.code === 'P4 #2'));
});

// ------------------------------------------------------------------ 3. approve or veto on the batch board's sheet
test('3. on the board a person approves with words and vetoes with a reason; the log says the person wrote it', async () => {
  const p = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Sheet test', script: 'Hook', state: 'generated' } })).piece;
  const url = `/batches/api/piece/${p.id}/state`;
  const noWords = await page(url, { state: 'approved' });
  assert.equal(noWords.status, 400);
  assert.match(noWords.error, /words/i);
  const yes = await page(url, { state: 'approved', words: 'Da, ăsta merge' });
  assert.equal(yes.status, 200, yes.error);
  assert.equal(yes.piece.state, 'approved', 'a person on the page approves at once');
  assert.ok(yes.batch || yes.units || yes.id, 'the board gets its batch back to redraw');
  const row = (await api(`/pieces/${p.id}`)).piece.history.find(h => h.to === 'approved');
  assert.deepEqual([row.written_by, row.words_by, row.said_in, row.words], ['person', 'person', 'page', 'Da, ăsta merge']);
  const logged = decisions.listDecisions({ limit: 20 }).find(d => d.written_by && d.said_in === 'page' && /ăsta merge/.test(d.words || ''));
  assert.ok(logged, 'the decision log keeps the yes');
  assert.equal(logged.words_by, 'person');
  // a veto sends it back, and needs a reason
  const noReason = await page(url, { state: 'script_written' });
  assert.equal(noReason.status, 400);
  const veto = await page(url, { state: 'script_written', reason: 'The hook is too slow' });
  assert.equal(veto.piece.state, 'script_written', veto.error);
  // the sheet has the controls
  const src = fs.readFileSync(new URL('../public/r16/batches-board.js', import.meta.url), 'utf8');
  for (const hook of ['data-pa', 'data-pv', 'data-pm', 'data-dw']) assert.ok(src.includes(hook), `the sheet has ${hook}`);
});

// ------------------------------------------------------------------ 4. only a person approves
test('4. an agent\'s approve through the API is a proposal; the person\'s quoted words approve, written by the agent', async () => {
  const p = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Proposal test', script: 'Hook', state: 'generated' } })).piece;
  const prop = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'approved', words: 'Checks pass, ready to post' } });
  assert.equal(prop.proposed, true);
  assert.equal(prop.piece.state, 'generated', 'the piece stays generated');
  assert.equal(prop.piece.proposal.words, 'Checks pass, ready to post');
  // a new piece asked as approved is saved generated, with the proposal
  const born = await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Proposal test', script: 'Two', state: 'approved', words: 'ok' } });
  assert.deepEqual([born.proposed, born.piece.state], [true, 'generated']);
  // the board shows the proposal on the card
  const data = await (await fetch(`${base}/batches/api`, { headers: { cookie } })).json();
  const u = data.batches.flatMap(x => x.units).find(x => x.piece?.uid === p.id || x.uid === p.id);
  assert.ok(u, 'the piece is on the board');
  assert.equal((u.piece?.proposal || u.proposal).words, 'Checks pass, ready to post');
  // the person's own words, passed on by the agent and marked as theirs
  const yes = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'approved', words: 'Da, postează-l', said_by: 'person' } });
  assert.equal(yes.piece.state, 'approved');
  assert.equal(yes.piece.proposal, null);
  const h = (await api(`/pieces/${p.id}`)).piece.history.find(x => x.to === 'approved');
  assert.deepEqual([h.written_by, h.words_by], ['agent', 'person']);
  assert.match(h.by, /an agent with .+'s key, passing on the person's own words/);
  // a bad said_by is not taken as a person
  const q = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Proposal test', script: 'Three', state: 'generated' } })).piece;
  assert.equal((await api(`/pieces/${q.id}/state`, { method: 'POST', body: { state: 'approved', words: 'yes', said_by: 'boss' } })).status, 400);
  assert.equal((await api(`/pieces/${q.id}`)).piece.state, 'generated', 'nothing changed');
});

// ------------------------------------------------------------------ 5. the levels are written TOF / MOF / BOF
test('5. levels read TOF / MOF / BOF everywhere; stored as TOFU / MOFU / BOFU; both forms taken as input', async () => {
  const board = await import('../lib/board.js');
  assert.deepEqual(['TOF', 'tof', 'TOFU', 'mofu', 'BOF', 'x', ''].map(board.levelKey), ['TOFU', 'TOFU', 'TOFU', 'MOFU', 'BOFU', null, null]);
  assert.deepEqual(['TOFU', 'MOFU', 'BOFU'].map(board.levelLabel), ['TOF', 'MOF', 'BOF']);
  // the API: the short form in, the short form out, the old value stored
  const mof = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Level test', script: 'x', level: 'MOF' } })).piece;
  assert.equal(mof.batch.level, 'MOF');
  const { one } = await import('../lib/db.js');
  assert.equal(one('SELECT level FROM board_batches WHERE id = ?', mof.batch.id).level, 'MOFU', 'stored as before');
  const bofu = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Level test 2', script: 'x', level: 'BOFU' } })).piece;
  assert.equal(bofu.batch.level, 'BOF', 'the old form is still taken');
  assert.equal((await api('/batches')).batches.find(b => b.id === mof.batch.id).level, 'MOF');
  // the board: labels sent with the levels, the page writes them, the caption hint too
  const data = await (await fetch(`${base}/batches/api`, { headers: { cookie } })).json();
  assert.deepEqual(Object.values(data.levels).map(l => l.label), ['TOF', 'MOF', 'BOF']);
  assert.match(data.captionHint.TOFU, /^TOF: /);
  const src = fs.readFileSync(new URL('../public/r16/batches-board.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\$\{b\.level\}/, 'the board never writes the stored level');
  // the r16 pages read the label; the MCP takes both forms
  const r16 = await import('../lib/r16-data.js');
  const live = r16.liveData({ brandId: 1 });
  assert.equal(live.batches.find(b => b.id === mof.batch.id)?.level, 'MOF', 'Studio and Atlas read the label');
  const mcp = fs.readFileSync(new URL('../../tools/vetto-mcp/server.mjs', import.meta.url), 'utf8');
  assert.match(mcp, /enum: \['TOF', 'MOF', 'BOF', 'TOFU', 'MOFU', 'BOFU'\]/);
  assert.match(mcp, /level \(TOF, MOF, BOF\)/);
});
