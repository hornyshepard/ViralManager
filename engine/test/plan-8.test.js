// Start 8 (research/start-chat/PLAN.md 3.5, 3.6, §4 and §6 row 8, 10 Dec 2026): a drawn plan is seen, changed, run and
// answered from the chat as on Start, under the same rules.
// - C81 "make it 5 statics instead of videos": a before/after with the new cost; nothing changes before the yes.
// - C80 "remove the approve step": refused with the reason, in words and by parts.
// - C83 the same PDF and ask from Start and from the API: the same steps, and the same words in /core/steps.
// No Claude key here: the talk answers by plain words, nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-plan-8-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', EMAIL_API_KEY: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '' });

const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');
const flows = await import('../lib/flows.js');
const talk = await import('../lib/talk.js');
const { say } = await import('../lib/step-words.js');
const steps = await import('../lib/steps.js');

let server, base, cookie, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, body, headers = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined });
  last = r.headers.get('x-vetto-request');
  return { status: r.status, ...(await r.json()) };
};
const page = async (p, body) => {
  const r = await fetch(`${base}${p}`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body || {}) });
  last = r.headers.get('x-vetto-request');
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const kinds = f => flows.ordered(f).map(n => n.kind);
const videoPlan = () => flows.createPlan({ name: '3 videos', ask: 'Make 3 videos about our brunch', kinds: flows.stepsFor('Make 3 videos about our brunch'), userId: 1 });
// the step the last request left (lib/steps.js writes it as the answer ends)
let last = null;
const lastStep = () => steps.byRequest(1, last);
const stepNow = async () => { await new Promise(r => setTimeout(r, 30)); return lastStep(); };

test('C81: a change in words is a before/after with the new cost; applied only on yes, from the plan it was made from', async () => {
  const f = videoPlan();
  assert.ok(kinds(f).includes('make_video') && kinds(f).includes('plan_script'));
  const was = JSON.stringify(f.nodes);
  const c = await api(`/flows/${f.id}/change`, { text: 'Make it 5 statics instead of videos' });
  assert.equal(c.ok, true, c.error);
  assert.equal(c.change.applied, false);
  const after = c.change.after.map(s => s.kind);
  assert.ok(after.includes('make_static') && after.includes('pick_brief'), 'statics, each with its brief');
  assert.ok(!after.includes('make_video') && !after.includes('plan_script'), 'no video step, no hook and script');
  assert.deepEqual(c.change.count, { before: 3, after: 5 });
  assert.ok(c.change.usd.before > c.change.usd.after, `${c.change.usd.before} → ${c.change.usd.after}`);
  assert.ok(c.change.removed.includes('Make videos') && c.change.added.includes('Make statics'));
  assert.match(c.change.line, /Before: \d+ steps, about [\d.]+ USD\. After: .* Pieces: 3 → 5\. It changes only on your yes\./);
  assert.match(c.vetto_says, /only on their yes/);
  assert.equal(JSON.stringify(flows.get(f.id).nodes), was, 'nothing changed before the yes');

  // a yes on a plan that changed since is not applied blindly
  run('UPDATE flows SET updated_at = datetime(updated_at, \'+1 minute\') WHERE id = ?', f.id);
  const stale = await api(`/flows/${f.id}/change`, { text: 'Make it 5 statics instead of videos', confirm: true, base: c.change.base });
  assert.equal(stale.status, 400);
  assert.match(stale.error, /changed since/);

  const again = await api(`/flows/${f.id}/change`, { text: 'Make it 5 statics instead of videos' });
  const yes = await api(`/flows/${f.id}/change`, { text: 'Make it 5 statics instead of videos', confirm: true, base: again.change.base });
  assert.equal(yes.ok, true, yes.error);
  assert.equal(yes.change.applied, true);
  const g = flows.get(f.id);
  assert.deepEqual(kinds(g), after);
  assert.equal(g.count, 5);
  assert.equal(yes.plan.count, 5);
  assert.equal(say(await stepNow()), 'Changed a plan in words');
});

test('C81 more words: drop and add; words with no change are said, never guessed', async () => {
  const f = flows.createPlan({ name: 'ads', ask: 'Make 3 videos for ads', kinds: flows.stepsFor('Make 3 videos for ads'), userId: 1 });
  assert.ok(kinds(f).includes('measure_boost'));
  const c = await api(`/flows/${f.id}/change`, { text: 'Drop the boost, add a day\'s wait' });
  assert.equal(c.ok, true, c.error);
  const after = c.change.after.map(s => s.kind);
  assert.ok(!after.includes('measure_boost') && after.includes('wait_day'));
  assert.equal(c.change.count.after, 3, 'no number said: the pieces stay');
  const none = await api(`/flows/${f.id}/change`, { text: 'Hmm, not sure about this one' });
  assert.equal(none.status, 400);
  assert.match(none.error, /saw no change/);
});

test('C80: the approval before To post is not taken away, in words or by parts; the reason is said', async () => {
  const f = videoPlan();
  const w = await api(`/flows/${f.id}/change`, { text: 'Remove the approve step' });
  assert.equal(w.status, 400);
  assert.match(w.error, /Nothing goes out without a yes/);
  const approve = f.nodes.find(n => n.kind === 'pick_approve');
  const e = await api(`/flows/${f.id}/edit`, { remove: [approve.id] });
  assert.equal(e.status, 400);
  assert.match(e.error, /Nothing goes out without a yes/);
  assert.ok(flows.get(f.id).nodes.some(n => n.kind === 'pick_approve'));
  // the same from the canvas
  const s = await page(`/flows/api/${f.id}/save`, { nodes: f.nodes.filter(n => n.id !== approve.id), edges: f.edges.filter(x => x.from !== approve.id && x.to !== approve.id) });
  assert.equal(s.status, 400);
  assert.match(s.error, /Nothing goes out without a yes/);
});

test('edit by parts: add after a step, params checked against the talk, the pieces counted; a step that ran stays', async () => {
  const f = videoPlan();
  const numbers = f.nodes.find(n => n.kind === 'measure_numbers');
  const j = await api(`/flows/${f.id}/edit`, { add: [{ kind: 'measure_boost', after: numbers.id }], count: 4 });
  assert.equal(j.ok, true, j.error);
  assert.deepEqual(j.plan.steps.slice(-2).map(s => s.kind), ['measure_numbers', 'measure_boost']);
  assert.equal(j.plan.count, 4);
  assert.ok(j.plan.usd > 0);
  assert.equal(say(await stepNow()), 'Changed a plan');
  const bad = await api(`/flows/${f.id}/edit`, { add: [{ kind: 'read_doc', params: { attachment: 'A3' } }] });
  assert.equal(bad.status, 400);
  assert.match(bad.error, /comes from no talk/);
  const nope = await api(`/flows/${f.id}/edit`, { add: [{ kind: 'make_logo' }] });
  assert.equal(nope.status, 400);
  assert.match(nope.error, /no step called make_logo/);
  const p = await api(`/flows/${f.id}`);
  assert.equal(p.ok, true);
  assert.ok(p.can_add.some(k => k.kind === 'read_doc' && k.params.attachment === 'attachment, required'));
  assert.ok(!p.can_add.some(k => k.kind === 'start_chat'), 'a start is never added');
  assert.equal(say(await stepNow()), 'Read a plan');
});

test('run and answer from the API: it stops at the first pick; an answer needs the person\'s words', async () => {
  const f = videoPlan();
  const r = await api(`/flows/${f.id}/start`, {});
  assert.equal(r.ok, true, r.error);
  assert.equal(r.plan.status, 'waiting');
  const w = r.plan.steps.find(s => r.plan.waiting.includes(s.id));
  assert.equal(w.kind, 'pick_pain');
  assert.match(r.vetto_says, /waits at Pick a pain point/);
  const bare = await api(`/flows/${f.id}/answer`, { node: w.id, pick: 0 });
  assert.equal(bare.status, 400);
  assert.match(bare.error, /own words/);
  const a = await api(`/flows/${f.id}/answer`, { node: w.id, own: 'Brunch costs too much on Sundays', words: 'Brunch costs too much on Sundays', said_by: 'person' }, { 'x-vetto-client': 'mcp' });
  assert.equal(a.ok, true, a.error);
  assert.equal(a.plan.steps.find(s => s.id === w.id).state, 'done');
  assert.ok(a.plan.waiting.length && !a.plan.waiting.includes(w.id), 'it went on to the next stop');
  // a step that ran is not taken out
  const out = await api(`/flows/${f.id}/edit`, { remove: [w.id] });
  assert.equal(out.status, 400);
  assert.match(out.error, /already ran/);
  const missing = await api('/flows/99999');
  assert.equal(missing.status, 404);
});

test('the param sheet on Start: the plan\'s cost and its talk\'s files come with it; a change in words there too', async () => {
  const f = videoPlan();
  const j = await fetch(`${base}/flows/api/${f.id}`, { headers: { cookie, accept: 'application/json' } }).then(r => r.json());
  assert.equal(j.ok, true);
  assert.equal(typeof j.usd, 'number');
  assert.deepEqual(j.files, []);
  assert.equal(j.flow.count, 3);
  const s = await page(`/flows/api/${f.id}/save`, { nodes: j.flow.nodes, edges: j.flow.edges, count: 2 });
  assert.equal(s.ok, true, s.error);
  assert.equal(s.flow.count, 2);
  assert.ok(s.usd < j.usd, 'fewer pieces, a lower cost');
  const c = await page(`/flows/api/${f.id}/change`, { text: 'make it 4 carousels instead of videos' });
  assert.equal(c.ok, true, c.error);
  assert.equal(c.change.applied, false);
  assert.ok(c.change.after.some(x => x.kind === 'make_carousel'));
  assert.equal(say(await stepNow()), 'Changed a plan in words');
});

// The same PDF in a talk, from Start and from the API (C83).
function talkWithPdf() {
  const t = talk.open(1);
  run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, pages, status, read, created_by) VALUES (1, ?, 1, 'pdf', 'brief.pdf', 12, 'read', ?, 1)`,
    t.id, JSON.stringify({ facts: [{ n: 1, text: 'Brunch on Sundays', page: 2 }], source: 'A1, brief.pdf' }));
  return t;
}
test('C83: the same PDF and ask from Start and from the API give the same steps, and the same words in /core/steps', async () => {
  const ask = 'Make 3 TikToks about our Sunday brunch';
  const tp = talkWithPdf(), ta = talkWithPdf();
  await page(`/flows/talk/${tp.id}/say`, { text: ask });
  const sp = await stepNow();
  const ja = await api('/talks', { talk: ta.id, text: ask }, { 'x-vetto-client': 'mcp' });
  const sa = await stepNow();
  assert.equal(ja.ok, true, ja.error);
  assert.equal(say(sp), say(sa));
  const wp = talk.get(tp.id).reply.ways, wa = talk.get(ta.id).reply.ways;
  assert.deepEqual(wp.map(w => w.steps), wa.map(w => w.steps));
  assert.ok(wa[0].steps.includes('read_doc'), 'the PDF is read first');
  await page(`/flows/talk/${tp.id}/pick`, { way: wp[0].key });
  const pp = await stepNow();
  const pa = await api(`/talks/${ta.id}/pick`, { way: wa[0].key, words: 'that one', said_by: 'person' }, { 'x-vetto-client': 'mcp' });
  assert.equal(pa.ok, true, pa.error);
  assert.equal(say(pp), say(await stepNow()));
  const fp = flows.get(talk.get(tp.id).flow_id), fa = flows.get(pa.flow.id);
  assert.deepEqual(kinds(fp), kinds(fa));
  assert.deepEqual(fp.nodes.find(n => n.kind === 'read_doc').params, { attachment: 'A1' });
  // and the plan's own actions read the same from both sides
  for (const [app, apiPath, body] of [[`/flows/api/${fp.id}/start`, `/flows/${fa.id}/start`, {}]]) {
    await page(app, body);
    const a = await stepNow();
    await api(apiPath, body, { 'x-vetto-client': 'mcp' });
    assert.equal(say(a), say(await stepNow()));
  }
  assert.deepEqual(flows.ordered(flows.get(fp.id)).map(n => n.state), flows.ordered(flows.get(fa.id)).map(n => n.state));
  assert.ok(all('SELECT * FROM steps WHERE brand_id = 1 AND action = ?', '/api/v1/flows/:id/start').length >= 1);
});
