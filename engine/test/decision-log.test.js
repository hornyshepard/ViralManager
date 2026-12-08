// The one decision log (lib/decisions.js, phase 5 part 3, 8 Dec 2026): every yes and veto a person gives goes to one
// place, with who, the brand, what it was about, their words, the time and the step log's request id.
//   1. The migration: every row the old places held (the taste log, a stage marked not needed, a piece approved or sent
//      back, Gate 1, the standing yes, the onboarding's goal and way, the scan marks, the keeps, the overrides) is copied in
//      once, with its own time; the old rows stay where they were.
//   2. The taste log still records every no, and its later why and its undo reach the log.
//   3. Parity: a yes or a veto given in the app and one given through the MCP read the same, and the app's reader, the API
//      and the MCP's vetto_decisions give the same rows.
// No network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-decision-log-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');
const decisions = await import('../lib/decisions.js');
const taste = await import('../lib/taste.js');
const stages = await import('../lib/stages.js');
const ledger = await import('../lib/ledger.js');
const standing = await import('../lib/standing.js');
const steps = await import('../lib/steps.js');
const { withBrand } = await import('../lib/brand-context.js');

const MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'vetto-mcp', 'server.mjs');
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

const api = async (p, { method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, request: r.headers.get('x-vetto-request'), body: await r.json() };
};
const count = (table, where = '1 = 1', ...args) => one(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`, ...args).c;
const byOrigin = (origin, brand = 1) => one('SELECT * FROM decision_log WHERE brand_id = ? AND origin = ?', brand, origin);

// One MCP server as a child process, JSON-RPC over stdio (as test/mcp.test.js).
function mcp() {
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: `feedme=${key}`, VETTO_KEYS_FILE: path.join(dir, 'keys.json') }, stdio: ['pipe', 'pipe', 'inherit'] });
  const seen = new Map();
  let buf = '', wake = null, n = 0;
  child.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) { const m = JSON.parse(line); if (!m.method) seen.set(m.id, m); } }
    wake?.();
  });
  const ask = async (method, params) => {
    const id = ++n;
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    for (;;) {
      if (seen.has(id)) return seen.get(id);
      await new Promise(r => { wake = r; setTimeout(r, 100); });
    }
  };
  const tool = async (name, args = {}) => {
    const r = (await ask('tools/call', { name, arguments: args })).result;
    if (r.isError) throw new Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  return { ask, tool, close: () => child.kill() };
}

// ---------------------------------------------------------------- 1. the migration
test('migrate: every old yes and veto is copied in once, with its own time and words; the old rows stay', () => {
  // what the old places held before the log existed, written the old way (straight into their own tables)
  const old = '2026-11-20 09:15:00';
  const noWhy = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, created_at, reason_at) VALUES (1, 'radar_save', 41, 'no', 'A pan on fire', 'Not our topic', 1, ?, ?)`, old, old).lastInsertRowid);
  const bare = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, created_at) VALUES (1, 'remix', 42, 'no', 'Three remixes', '', 2, ?)`, old).lastInsertRowid);
  const stageId = Number(run(`INSERT INTO brand_stages (brand_id, stage, version, summary, status, reason, made_by, decided_by, decided_at, said_in, words, decided_request)
    VALUES (1, 'goals', 7, 'Old goals', 'approved', '', 1, 1, ?, 'chat', 'Da, aprob v7', 'req-old-1')`, old).lastInsertRowid);
  const stageYes = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, created_at) VALUES (1, 'brand_stage', ?, 'yes', 'Goals v7', '', 1, ?)`, stageId, old).lastInsertRowid);
  const skipped = Number(run(`INSERT INTO brand_stages (brand_id, stage, version, summary, status, reason, made_by, decided_by, decided_at, said_in, words, decided_request)
    VALUES (1, 'system', 3, 'Not needed: a café', 'skipped', 'A café has no system to build', 1, 1, ?, 'page', 'We do not need it', 'req-old-2')`, old).lastInsertRowid);
  const approved = ledger.record({ userId: 1 }, { kind: 'change', action: 'piece_state', subject: { type: 'piece', id: 'pc_old1' },
    payload: { code: 'A1', from: 'generated', to: 'approved', words: 'Yes, this one', reason: null, said_in: 'chat', request: 'req-old-3' } });
  const back = ledger.record({ userId: 2 }, { kind: 'change', action: 'piece_state', subject: { type: 'piece', id: 'pc_old1' },
    payload: { code: 'A1', from: 'approved', to: 'generated', words: null, reason: 'The logo is wrong', said_in: 'page', request: null } });
  const forward = ledger.record({ userId: 1 }, { kind: 'change', action: 'piece_state', subject: { type: 'piece', id: 'pc_old1' },
    payload: { code: 'A1', from: 'script_written', to: 'generated', words: null, reason: null, said_in: 'api', request: null } });
  const keep = ledger.record({ userId: 1 }, { kind: 'decide', action: 'keep', subject: { type: 'hook_cell', id: 512 }, dedupeKey: 'hook_choices:512:keep:1',
    payload: { what: 'Cook once, eat twice', verdict_label: 'keep', taste_kind: 'hook' } });
  const keepUndo = ledger.record({ userId: 1 }, { kind: 'decide', action: 'undo', subject: { type: 'hook_cell', id: 512 }, parent: 'hook_choices:512:keep:1',
    dedupeKey: 'hook_choices:512:undo:1', payload: { undid: 'keep' } });
  const sy = Number(run(`INSERT INTO standing_yes (brand_id, usd_per_day, given_by, words, said_in, given_at) VALUES (1, 2, 1, 'Up to 2 dollars a day', 'page', ?)`, old).lastInsertRowid);
  const goal = Number(run(`INSERT INTO goals (brand_id, name, metric, label, target, baseline, from_day, until_day, source, made_by, created_at) VALUES (1, 'orders', 'orders', 'Orders a week', 30, 20, '2026-11-20', '2027-03-07', 'intake', 1, ?)`, old).lastInsertRowid);
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (1, 'way', ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value`,
    JSON.stringify({ key: 'local4', label: '4 weeks local', why: 'A café', by: 1, at: '2026-11-20T09:15:00.000Z' }));
  const scan = Number(run(`INSERT INTO brand_scans (brand_id, status, input) VALUES (1, 'done', '{}')`).lastInsertRowid);
  const mark = Number(run(`INSERT INTO brand_scan_marks (brand_id, scan_id, kind, key, label, mark, user_id, at) VALUES (1, ?, 'channel', 'instagram', 'Instagram', 'veto', 1, ?)`, scan, old).lastInsertRowid);
  const ov = Number(run(`INSERT INTO overrides (brand_id, kind, ref_id, user_id, note, created_at) VALUES (1, 'song_rights', 9, 1, 'Saved without the rights tick.', ?)`, old).lastInsertRowid);
  const sprint = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (1, 99, 'Old sprint')`).lastInsertRowid);
  const concept = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source) VALUES (1, ?, 'Dinner in 10', 'test')`, sprint).lastInsertRowid);
  const vote = Number(run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, reason, created_at) VALUES (1, ?, 1, 1, 0, 'Seen it before', ?)`, concept, old).lastInsertRowid);
  const before = { taste: count('taste_reasons'), stages: count('brand_stages'), events: count('learning_events'), standing: count('standing_yes'), marks: count('brand_scan_marks'), votes: count('gate_votes') };

  const n = decisions.migrate({ brandId: 1, force: true });
  assert.ok(n >= 13, `copied ${n}`);

  // the taste log's no with its why, at its own time; a bare no too
  const a = byOrigin(`taste_reasons:${noWhy}`);
  assert.deepEqual([a.about, a.kind, a.verdict, a.reason, a.user_id, a.source, a.at, a.taste_id], ['proposal', 'radar_save', 'no', 'Not our topic', 1, 'migrated', '2026-11-20T09:15:00.000Z', noWhy]);
  assert.equal(byOrigin(`taste_reasons:${bare}`).verdict, 'no');
  // a stage's yes keeps where it was said, the words and the request id from brand_stages
  const s = byOrigin(`taste_reasons:${stageYes}`);
  assert.deepEqual([s.about, s.verdict, s.words, s.said_in, s.request, s.subject_id], ['stage', 'yes', 'Da, aprob v7', 'chat', 'req-old-1', String(stageId)]);
  const sk = byOrigin(`brand_stages:${skipped}`);
  assert.deepEqual([sk.about, sk.verdict, sk.what, sk.words, sk.reason, sk.request], ['stage', 'skip', 'System v3', 'We do not need it', 'A café has no system to build', 'req-old-2']);
  // a piece: the yes with its words, the step back with its reason; a step forward is no decision
  const pa = byOrigin(`learning_events:${approved}`), pb = byOrigin(`learning_events:${back}`);
  assert.deepEqual([pa.about, pa.verdict, pa.words, pa.request, pa.said_in], ['piece', 'yes', 'Yes, this one', 'req-old-3', 'chat']);
  assert.deepEqual([pb.verdict, pb.reason, pb.user_id], ['no', 'The logo is wrong', 2]);
  assert.equal(byOrigin(`learning_events:${forward}`), undefined);
  // a keep, and its undo pointing at it
  const k = byOrigin(`learning_events:${keep}`), ku = byOrigin(`learning_events:${keepUndo}`);
  assert.deepEqual([k.about, k.kind, k.verdict, ku.verdict, ku.parent_id], ['proposal', 'hook', 'yes', 'undo', k.id]);
  // money, the onboarding, the scan, a warning, Gate 1
  const m = byOrigin(`standing_yes:${sy}`);
  assert.deepEqual([m.about, m.verdict, m.words, m.said_in], ['spend', 'yes', 'Up to 2 dollars a day', 'page']);
  assert.equal(byOrigin(`goals:${goal}`).about, 'goal');
  assert.deepEqual([byOrigin('way:local4:2026-11-20T09:15:00.000Z').about, byOrigin('way:local4:2026-11-20T09:15:00.000Z').what], ['way', '4 weeks local']);
  assert.deepEqual([byOrigin(`brand_scan_marks:${mark}`).about, byOrigin(`brand_scan_marks:${mark}`).verdict], ['finding', 'no']);
  assert.equal(byOrigin(`overrides:${ov}`).about, 'warning');
  assert.deepEqual([byOrigin(`gate_votes:${vote}`).verdict, byOrigin(`gate_votes:${vote}`).reason], ['no', 'Seen it before']);

  // the old rows stay; a second run copies nothing
  assert.deepEqual({ taste: count('taste_reasons'), stages: count('brand_stages'), events: count('learning_events'), standing: count('standing_yes'), marks: count('brand_scan_marks'), votes: count('gate_votes') }, before);
  assert.equal(decisions.migrate({ brandId: 1, force: true }), 0);
  // the reader folds the undo in
  const hook = decisions.listDecisions({ about: 'proposal', subject: { type: 'hook_cell', id: 512 } });
  assert.equal(hook.length, 1);
  assert.ok(hook[0].undone_at);
  // the log is append-only
  assert.throws(() => run('UPDATE decision_log SET verdict = ? WHERE id = ?', 'yes', a.id), /append-only/);
  assert.throws(() => run('DELETE FROM decision_log WHERE id = ?', a.id), /append-only/);
});

test('migrate: one brand\'s rows never reach another brand\'s log', () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('decision-other', 'Other')`).lastInsertRowid);
  const id = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id) VALUES (?, 'ad', 1, 'no', 'Their ad', 'Too salesy', 1)`, other).lastInsertRowid);
  decisions.migrate({ brandId: other, force: true });
  assert.equal(byOrigin(`taste_reasons:${id}`, other).brand_id, other);
  assert.equal(byOrigin(`taste_reasons:${id}`, 1), undefined);
  assert.ok(!decisions.listDecisions({ brand: 1 }).some(d => d.what === 'Their ad'));
  assert.equal(withBrand({ id: other, slug: 'decision-other', name: 'Other' }, () => decisions.listDecisions()).length, 1);
});

test('the first write of a brand in a process migrates the rest, and keeps its own row live', () => {
  const b = Number(run(`INSERT INTO brands (slug, name) VALUES ('decision-first', 'First')`).lastInsertRowid);
  run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id) VALUES (?, 'ad', 5, 'no', 'An old no', 'Too long', 1)`, b);
  const sy = withBrand({ id: b, slug: 'decision-first', name: 'First' }, () => standing.give(3, { userId: 1, words: 'Three a day', saidIn: 'page' }));
  const rows = all('SELECT origin, source FROM decision_log WHERE brand_id = ? ORDER BY id', b);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.find(r => r.origin === `standing_yes:${sy.id}`)?.source, 'live');
  assert.ok(rows.some(r => r.source === 'migrated' && r.origin.startsWith('taste_reasons:')));
});

// ---------------------------------------------------------------- 2. the taste log goes on
test('the taste log still records every no; its why and its undo reach the decision log', () => {
  const id = taste.record({ kind: 'variant', refId: 77, userId: 1, what: 'Variant B' });
  assert.equal(taste.get(id).verdict, 'no', 'the taste row is there, as before');
  let d = decisions.listDecisions({ subject: { type: 'variant', id: 77 } });
  assert.deepEqual([d.length, d[0].verdict, d[0].reason, d[0].who?.id, d[0].about], [1, 'no', '', 1, 'proposal']);
  assert.ok(taste.explain(id, 'Looks AI', { userId: 1 }));
  assert.equal(taste.reasonOf('variant', 77), 'Looks AI');
  d = decisions.listDecisions({ subject: { type: 'variant', id: 77 } });
  assert.equal(d[0].reason, 'Looks AI');
  assert.ok(taste.withdraw('variant', 77));
  d = decisions.listDecisions({ subject: { type: 'variant', id: 77 } });
  assert.ok(d[0].undone_at, 'taken back, still in the log');
  assert.equal(count('decision_log', "brand_id = 1 AND subject_type = 'variant' AND subject_id = '77'"), 3, 'the no, its why, its undo');
});

test('the standing yes and a filter by about, verdict and time', () => {
  const sy = standing.give(1.5, { userId: 1, words: 'One and a half a day', saidIn: 'page' });
  const [d] = decisions.listDecisions({ about: ['spend'], verdict: 'yes', since: '2026-12-01' }).filter(x => x.origin === `standing_yes:${sy.id}`);
  assert.deepEqual([d.about, d.kind, d.words, d.said_in, d.source], ['spend', 'standing_yes', 'One and a half a day', 'page', 'live']);
  assert.equal(decisions.listDecisions({ about: 'spend', until: '2000-01-01' }).length, 0);
  assert.ok(decisions.listDecisions({ about: 'piece' }).every(x => x.about === 'piece'));
});

// ---------------------------------------------------------------- 3. the app and the MCP read the same
test('parity: a veto in the app and a yes through the MCP land in the one log, and the app, the API and the MCP read it alike', async () => {
  stages.save('research', { summary: 'v1', body: { scope: ['brand'], why_scope: 'x', findings: { brand: [{ text: 'a', source: 'https://a.example' }] } } }, 1);
  // the app: a veto from the Test file page
  const page = await fetch(`${base}/core/test/research/decide`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ verdict: 'vetoed', reason: 'Too thin on competitors' }).toString() });
  assert.equal(page.status, 302);
  const pageRequest = page.headers.get('x-vetto-request');
  stages.save('research', { summary: 'v2', body: { scope: ['brand'], why_scope: 'x', findings: { brand: [{ text: 'b', source: 'https://b.example' }] } } }, 1);

  const s = mcp();
  try {
    await s.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    // the MCP: the person's yes in the chat, quoted
    await s.tool('vetto_decide', { stage: 'research', verdict: 'approved', words: 'Da, aprob v2' });
    // a piece approved through the MCP
    const np = await s.tool('vetto_new_piece', { kind: 'static', made_in: 'claude', subject: 'Decision log test', state: 'generated' });
    // only a person approves (8 Dec 2026): the agent passes on the person's quoted words, marked as said by the person
    await s.tool('vetto_piece_state', { id: np.piece.id, state: 'approved', words: 'Yes, post it', said_by: 'person' });

    const mine = decisions.listDecisions({ about: ['stage', 'piece'], since: '2026-12-01' });
    const veto = mine.find(d => d.about === 'stage' && d.verdict === 'no'), yes = mine.find(d => d.about === 'stage' && d.verdict === 'yes');
    const piece = mine.find(d => d.about === 'piece');
    // the same shape, whatever the door
    assert.deepEqual(Object.keys(veto).sort(), Object.keys(yes).sort());
    assert.deepEqual([veto.said_in, veto.reason, veto.who.id, veto.what], ['page', 'Too thin on competitors', 1, 'Research v1']);
    assert.deepEqual([yes.said_in, yes.words, yes.who.id, yes.what], ['chat', 'Da, aprob v2', 1, 'Research v2']);
    assert.deepEqual([piece.verdict, piece.words, piece.said_in, piece.subject.id], ['yes', 'Yes, post it', 'chat', np.piece.id]);
    // who wrote it and whose words: an agent with the key's owner, the person's words; the page's veto, the person
    assert.deepEqual([piece.written_by, piece.words_by], ['agent', 'person']);
    assert.match(piece.by, /^an agent with .+'s key, passing on the person's own words$/);
    assert.deepEqual([veto.written_by, veto.by], ['person', veto.who.name]);
    // each names its request in the step log: the page's from the app, the chat's from the MCP
    assert.equal(veto.request, pageRequest);
    assert.equal(steps.byRequest(1, veto.request)?.source, 'app');
    for (const d of [yes, piece]) assert.equal(steps.byRequest(1, d.request)?.source, 'mcp', `${d.what} came through the MCP`);

    // one reader: the lib, the API and the MCP give the same rows
    const q = { about: ['stage', 'piece'], since: '2026-12-01' };
    const lib = JSON.parse(JSON.stringify(decisions.listDecisions(q)));
    const viaApi = await api('/decisions?about=stage,piece&since=2026-12-01');
    assert.equal(viaApi.status, 200);
    assert.deepEqual(viaApi.body.decisions, lib);
    const viaMcp = await s.tool('vetto_decisions', q);
    assert.deepEqual(viaMcp.decisions, lib);
    // reading is free and changes nothing; it is in the step log too
    assert.ok(steps.byRequest(1, viaApi.request));
  } finally { s.close(); }
});
