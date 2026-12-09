// The four gaps the phase 5 proof checker found on staging (9 Dec 2026), one test each, on real data:
//   1. the Hub says the brand's one next step (brandNext), not a list of its own;
//   2. a row an agent wrote with no person's words says so, in the log, the API and the goal view;
//   3. a typed goal number can carry a note ("test value"), said in the goal view's why;
//   4. a confirmed goal counts the Goals stage as decided on the test file.
// Nothing is paid; no model is called.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-phase5-gaps-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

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
  goals.add({ name: 'FeedMe app downloads', metric: 'downloads', target: 1500, until: '2030-03-31' }, { isMain: true });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

test('1. the Hub reads the brand\'s one next step: the same as the API, with no step list of its own', async () => {
  const p = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Hub test', script: 'Hook', state: 'generated' } })).piece;
  const step = (await api('/stages')).next_step;
  assert.match(step.label, /^Approve or send back piece /, step.label);
  const r = await fetch(`${base}/r16/data.json?space=hub`, { headers: { cookie } });
  const { data } = await r.json();
  assert.equal(data.nextStep.label, step.label, 'the Hub\'s data carries the same step');
  assert.equal(data.nextStep.why, step.why);
  const src = fs.readFileSync(new URL('../public/r16/spaces/hub.js', import.meta.url), 'utf8');
  assert.match(src, /D\.nextStep/);
  assert.doesNotMatch(src, /const steps = /, 'the Hub keeps no list of loop steps');
  assert.doesNotMatch(src, /Measure the \$\{/);
  assert.ok(p.id);
});

test('2. an agent\'s row with no person\'s words says so: in the log, the API and the goal view', async () => {
  decisions.record({ about: 'goal', kind: 'goal_confirmed', subject: { type: 'goal', id: goals.main().id }, what: 'Words test: generated → approved', verdict: 'yes',
    words: 'approved by the proof checker', userId: 1, said_in: 'api', writtenBy: 'agent', wordsBy: null });
  const row = decisions.listDecisions({ limit: 50 }).find(d => d.what === 'Words test: generated → approved');
  assert.equal(row.words_by, null);
  assert.match(row.words_note, /^words: not a person's \(written by an agent with .+'s key\)$/);
  assert.match(row.by, /words not a person's/);
  const viaApi = (await api('/decisions')).decisions.find(d => d.what === 'Words test: generated → approved');
  assert.equal(viaApi.words_note, row.words_note, 'the API says it');
  const inView = (await goalView.view('main')).decisions.find(d => d.what === 'Words test: generated → approved');
  assert.equal(inView.words_note, row.words_note, 'the goal view says it');
  // a person's own words, passed on by an agent, are not flagged
  assert.equal(decisions.wordsLine({ written: 'agent', wordsBy: 'person', name: 'Dumitru' }), null);
  assert.equal(decisions.wordsLine({ written: 'person', wordsBy: 'person', name: 'Dumitru' }), null);
});

test('3. a typed goal number can carry a note, said in the goal view\'s why, the API and the MCP', async () => {
  const typed = await api('/goal/number', { method: 'POST', body: { value: 22, note: 'test value' } });
  assert.equal(typed.status, 200, typed.error);
  assert.equal(typed.note, 'test value');
  assert.equal((await api('/goal/number')).note, 'test value');
  const view = await goalView.view('main');
  assert.equal(view.latest.note, 'test value');
  assert.match(view.why, /\(note: test value\)/, view.why);
  // typed again with no note, the old note goes with the replaced number
  await api('/goal/number', { method: 'POST', body: { value: 23 } });
  const again = await goalView.view('main');
  assert.equal(again.latest.note, null);
  assert.doesNotMatch(again.why, /note:/);
  const mcp = fs.readFileSync(new URL('../../tools/vetto-mcp/server.mjs', import.meta.url), 'utf8');
  assert.match(mcp, /note: \{ type: 'string', description: 'A short note kept with the number/);
  assert.match(mcp, /\.\.\.\(note \? \{ note \} : \{\}\)/);
  // the app's place to type it is the goal's page (M11, 9 Dec 2026): its form has the note field
  const posting = fs.readFileSync(new URL('../routes/posting.js', import.meta.url), 'utf8');
  assert.match(posting, /<label class="span2">Note <input name="note" maxlength="\$\{downloads\.NOTE_MAX\}"/, 'the goal\'s page has the note field');
});

test('4. a confirmed goal counts the Goals stage as decided on the test file', async () => {
  const saved = await api('/stages/goals', { method: 'POST', body: { summary: 'A second version of the goals.', body: { goals: [] } } });
  assert.equal(saved.status, 200, saved.error);
  // the API says what the page says: a confirmed goal decides the Goals stage
  assert.equal((await api('/stages')).stages.find(s => s.stage === 'goals').status, 'approved');
  const text = await (await fetch(`${base}/core/test`, { headers: { cookie } })).text();
  assert.match(text, /<b>0<\/b><span>waiting for a decision/, 'Goals proposed again does not wait');
  assert.match(text, /<b>1 of 8<\/b><span>stages approved/, 'the decided Goals stage counts as approved');
  assert.doesNotMatch(text, /<b>Goals<\/b><span>first stage not approved/);
});

test('5. a yes to the brand\'s current goal, caps and way, in the person\'s words, through the one decision log', async () => {
  run(`INSERT OR REPLACE INTO brand_settings (brand_id, key, value) VALUES (1, 'way', ?)`, JSON.stringify({ key: 'local', label: '4 weeks local', why: 'x' }));
  const before = (await goalView.view('main')).goal.target;
  const noWords = await api('/decisions/confirm', { method: 'POST', body: { about: 'goal' } });
  assert.equal(noWords.status, 400);
  assert.equal((await api('/decisions/confirm', { method: 'POST', body: { about: 'sale', words: 'x' } })).status, 400);
  for (const about of ['goal', 'caps', 'way']) {
    const r = await api('/decisions/confirm', { method: 'POST', body: { about, words: `Da, ${about} e bun`, said_by: 'person' } });
    assert.equal(r.status, 200, r.error);
    assert.ok(r.decision_id);
  }
  const log = (await api('/decisions')).decisions.filter(d => /^Da, (goal|caps|way) e bun$/.test(d.words || ''));
  assert.deepEqual(log.map(d => d.about).sort(), ['goal', 'spend', 'way']);
  for (const d of log) { assert.equal(d.verdict, 'yes'); assert.equal(d.written_by, 'agent'); assert.equal(d.words_by, 'person'); assert.equal(d.words_note, null); }
  assert.match(log.find(d => d.about === 'spend').what, /caps confirmed: .* USD a month/);
  assert.match(log.find(d => d.about === 'way').what, /4 weeks local/);
  // an agent's own words are said not to be a person's
  const own = await api('/decisions/confirm', { method: 'POST', body: { about: 'goal', words: 'checked by the proof checker' } });
  assert.equal(own.status, 200);
  assert.match((await api('/decisions')).decisions.find(d => d.words === 'checked by the proof checker').words_note, /^words: not a person's/);
  // the goal view shows them, and no value changed
  const inView = (await goalView.view('main')).decisions.filter(d => /^Da, goal e bun$/.test(d.words || ''));
  assert.equal(inView.length, 1);
  assert.equal((await goalView.view('main')).goal.target, before);
  const mcp = fs.readFileSync(new URL('../../tools/vetto-mcp/server.mjs', import.meta.url), 'utf8');
  assert.match(mcp, /name: 'vetto_confirm'/);
});
