// The Hub's learning card (lib/learning/hub.js in data.json, public/r16/spaces/hub.js) and the proposals route
// (routes/learning.js): no learning key, tab or block for a brand with learning off; no cost or prompt text in the
// payload; only an admin decides, once, and only the brand's own proposals.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const { createApp } = await import('../server.js');
const { run, one } = await import('../lib/db.js');
const { B, withBrand } = await import('../lib/brand-context.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { liveData } = await import('../lib/r16-data.js');
const store = await import('../lib/learning/store.js');
const { learningData } = await import('../lib/learning/hub.js');
const ledger = await import('../lib/ledger.js');

const T = await withTestBrand(() => B());
const here = path.dirname(fileURLToPath(import.meta.url));
let server, base, admin, editor;

const person = (name, role) => {
  const id = Number(run('INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', name, role, `tok-${name}-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', id, T, role === 'admin' ? 'owner' : 'editor');
  return id;
};
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const decide = async (who, id, decision) => {
  const r = await fetch(`${base}/learning/proposals/${id}`, { method: 'POST', redirect: 'manual', headers: { ...who, 'content-type': 'application/json' }, body: JSON.stringify({ decision }) });
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch { /* plain text */ }
  return { status: r.status, body };
};
let k = 0;
const proposal = (extra = {}) => withTestBrand(() => store.addProposal({ kind: 'precedent', title: `Lesson ${++k}`, body: 'Keep hooks short.', evidence: { n: 6 }, dedupeKey: `t:${k}`, ...extra }));

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = person('Ada', 'admin');
  editor = person('Eddie', 'editor');
});
after(() => { server.close(); delete store.APPLY.precedent; });

// hub.js run with stand-in templates, as test/today.test.js runs it
function hub(D) {
  let space;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const R16 = { D: { postedOn: [], accounts: [], proposals: [], ...D }, T: { empty: o => `<p>${esc(o.bold)}</p>`, chips: () => '', insight: o => `<insight>${esc(o.title)}|${esc(o.text)}|${JSON.stringify(o.split)}</insight>`,
    deck: o => `<deck>${esc(o.small)}|${esc(o.text)}|${o.actions}</deck>`, pill: (l, o) => `<button ${o.attrs}>${l}</button>` },
  CH: {}, esc, num: n => String(n), count: String, svg: () => '', icon: () => '', SPACES: {}, css: () => {}, space: (_, cfg) => { space = cfg; } };
  vm.runInNewContext(fs.readFileSync(path.join(here, '../public/r16/spaces/hub.js'), 'utf8'), { R16, window: {}, document: {}, localStorage: { getItem: () => null, setItem() {} } });
  return space;
}

test('liveData has no learning key when learning is off', () => {
  assert.equal(store.learningOn(), false);
  assert.equal('learning' in liveData(), false);
  const s = hub({});
  assert.equal(JSON.stringify(s.tabs.map(t => t[0])), '["Today","Veto","Make","Measure"]');   // vm arrays: compared as JSON
  assert.equal(s.sections.some(x => x.id === 'learn'), false);
  assert.equal('learned' in s.blocks || 'yes' in s.blocks, false);
});

test('liveData has learning with the latest report when on', () => withTestBrand(() => {
  store.setLearning(true);
  try {
    store.saveSnapshot('2026-11-18', { report: { title: 'What I learned today', lines: ['old'] } });
    store.saveSnapshot('2026-11-19', { report: { title: 'What I learned today', lines: ['Not enough posts to judge yet.'] } });
    const L = liveData({ brandId: T }).learning;
    assert.deepEqual(L.report, { day: '2026-11-19', title: 'What I learned today', lines: ['Not enough posts to judge yet.'] });
    assert.deepEqual(Object.keys(L).sort(), ['calibration', 'ladder', 'proposals', 'replay', 'report']);
    const s = hub({ learning: L });
    assert.equal(JSON.stringify(s.tabs.at(-1)), '["Learn",["learned","yes"]]');
    assert.equal(s.sections.at(-1).id, 'learn');
    assert.match(s.blocks.learned.render(), /Not enough posts to judge yet\./);
    assert.match(s.blocks.learned.render(), /Top was your pick/);
  } finally { store.setLearning(false); }
}));

test('learning payload has no cost or prompt text', () => withTestBrand(() => {
  store.addPrompt({ label: 'shorter', text: 'SECRET RANKER PROMPT TEXT 7781' });
  store.addProposal({ kind: 'prompt_swap', title: 'Swap the ranker to "shorter"', body: 'The challenger "shorter" ranked better on replay.', evidence: { label: 'shorter', wins: 4 }, dedupeKey: 'swap:t' });
  run(`INSERT INTO generations (brand_id, task, model, cost_usd) VALUES (?, 'learning_rank', 'x', 0.003)`, T);
  const s = JSON.stringify(learningData());
  assert.equal(s.includes('cost_usd'), false);
  assert.equal(s.includes('SECRET RANKER PROMPT TEXT 7781'), false);
  assert.ok(s.includes('shorter'));
}));

test('POST /learning/proposals/:id needs admin', async () => {
  const id = await proposal();
  const r = await decide(await login(editor), id, 'approve');
  assert.equal(r.status, 403);
  assert.equal(await withTestBrand(() => store.proposal(id).status), 'pending');
});

test('POST approve records decide/keep and is 409 the second time', async () => {
  const applied = [];
  store.APPLY.precedent = (p, uid) => applied.push([p.id, p.status, uid]);
  const id = await proposal();
  const who = await login(admin);
  const r = await decide(who, id, 'approve');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.proposal.status, 'approved');
  assert.deepEqual(applied, [[id, 'approved', admin]]);
  const ev = await withTestBrand(() => ledger.events({ kind: 'decide', subjectType: 'learning_proposal', subjectId: String(id) }));
  assert.deepEqual(ev.map(e => e.action), ['keep']);
  assert.equal((await decide(who, id, 'approve')).status, 409);
  assert.equal((await decide(who, id, 'reject')).status, 409);
  assert.equal(applied.length, 1);
  const no = await proposal();
  assert.equal((await decide(who, no, 'reject')).status, 200);
  assert.deepEqual((await withTestBrand(() => ledger.events({ kind: 'decide', subjectType: 'learning_proposal', subjectId: String(no) }))).map(e => e.action), ['veto']);
  assert.equal(applied.length, 1, 'no apply on reject');
});

test('POST on another brand\'s proposal id is 404', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES ('learn-other', 'Other', 'UTC')`).lastInsertRowid);
  const id = withBrand({ id: other, slug: 'learn-other', name: 'Other' }, () => store.addProposal({ kind: 'precedent', title: 'Theirs', dedupeKey: 'o:1' }));
  assert.equal((await decide(await login(admin), id, 'approve')).status, 404);
  assert.equal(one('SELECT status FROM learning_proposals WHERE id = ?', id).status, 'pending');
});
