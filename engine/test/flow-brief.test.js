// B3 of research/figma-plugin/PLAN.md (9 Dec 2026): a way that makes statics or carousels gets a "Write the brief" stop
// before "What I understood" and its cost; a yes goes on, a no stops the plan with nothing spent; a video has no such
// stop; a plan whose format becomes a static, or a canvas with a static, gets the stop too. Nothing is paid.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-flow-brief-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
const flows = await import('../lib/flows.js');
const talk = await import('../lib/talk.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const kinds = f => f.nodes.map(n => n.kind);
const node = (f, k) => f.nodes.find(n => n.kind === k);

test('a way for statics or carousels has "Write the brief" before "What I understood"; a video has none', () => {
  for (const ask of ['make 3 statics for Monday', 'two carousels about splitting the bill']) {
    const st = flows.stepsFor(ask);
    assert.ok(st.indexOf('pick_brief') >= 0 && st.indexOf('pick_brief') === st.indexOf('pick_understood') - 1, `${ask}: ${st.join(' > ')}`);
  }
  assert.ok(!flows.stepsFor('three tiktok videos').includes('pick_brief'));
  // the talk's ways go through cleanSteps: the straight way gets it too, once
  const w = talk.cleanSteps(['start_chat', 'plan_ideas', 'make_carousel', 'make_static', 'pick_approve']);
  assert.deepEqual(w.filter(k => k === 'pick_brief').length, 1);
  assert.ok(w.indexOf('pick_brief') < w.indexOf('make_carousel'));
});

test('the plan stops at the brief: a yes goes on to "What I understood", a no stops with nothing spent, own words are refused', () => {
  const f = flows.createPlan({ name: 'Statics', ask: 'make 2 statics', kinds: ['start_chat', 'make_static', 'pick_approve'], count: 2 });
  assert.deepEqual(kinds(f), ['start_chat', 'pick_brief', 'pick_understood', 'make_static', 'pick_approve']);
  flows.advance(f.id);
  let g = flows.get(f.id);
  const b = node(g, 'pick_brief');
  assert.equal(b.state, 'waiting');
  assert.match(b.out.text, /brief is written and approved.*Studio → Batches.*vetto_piece_brief.*no web pages/s);
  assert.deepEqual(b.out.items.map(i => i.title), ['Yes: each piece gets its brief first', 'No, stop here']);
  assert.equal(node(g, 'pick_understood').state, 'idle', 'nothing past the brief yet');
  assert.throws(() => flows.answer(f.id, b.id, { own: 'skip it' }), /the brief comes first, or stop here/);
  g = flows.answer(f.id, b.id, { pick: 0 });
  assert.equal(node(g, 'pick_brief').state, 'done');
  assert.equal(node(g, 'pick_understood').state, 'waiting', 'then "What I understood", then the cost');

  const f2 = flows.createPlan({ name: 'No', kinds: ['start_chat', 'make_carousel'], count: 1 });
  flows.advance(f2.id);
  const g2 = flows.answer(f2.id, node(flows.get(f2.id), 'pick_brief').id, { pick: 1 });
  assert.match(node(g2, 'pick_brief').out.text, /No brief, so nothing is made/);
  assert.equal(node(g2, 'make_carousel').state, 'skipped');
  assert.equal(g2.status, 'done');
});

test('a plan whose format becomes a static gets the brief stop when it runs on', () => {
  const f = flows.createPlan({ name: 'Video', ask: 'make 1 video', kinds: ['start_chat', 'make_video'], count: 1 });
  flows.advance(f.id);
  let g = flows.get(f.id);
  assert.ok(!kinds(g).includes('pick_brief'));
  g = flows.answer(f.id, node(g, 'pick_understood').id, { own: 'make it a static' });
  assert.equal(node(g, 'make_static')?.kind, 'make_static', 'the step after redraws');
  g = flows.answer(f.id, node(g, 'pick_understood').id, { pick: 0 });
  assert.equal(node(g, 'pick_brief')?.state, 'waiting', 'the static waits for its brief before any cost');
  assert.notEqual(node(g, 'make_static').state, 'cost');
});
