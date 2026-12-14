// A make step waits for a real piece (10 Dec 2026). Staging, Toqi, flow 22 ("make a figma post"): "Build it in Figma"
// passed by itself, "Approve or veto" asked a yes on nothing, and the plan said the piece was in To post when nothing
// was made. Now a make step is done only when a piece exists (frames the plugin sent, a piece Claude saved, a Figma link
// or a piece id given on the step); approval opens only on a piece and shows it; To post names and links it; the plan's
// name is a clean title. Nothing is paid: no model is called.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-flow-make-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
const flows = await import('../lib/flows.js');
const pieces = await import('../lib/pieces.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const node = (f, k) => f.nodes.find(n => n.kind === k);
const DESIGN = ['start_chat', 'brand_check', 'pick_brief', 'make_figma', 'pick_approve', 'post_queue'];
const FRAME = 'https://www.figma.com/design/abc123/Toqi?node-id=1-2';
// a figma flow, run up to "Build it in Figma" (the brief answered yes)
function atFigma(ask = 'make a figma post') {
  const f = flows.createPlan({ name: flows.nameFor(ask), ask, kinds: DESIGN, count: 1 });
  flows.advance(f.id);
  return flows.answer(f.id, node(flows.get(f.id), 'pick_brief').id, { pick: 0 });
}
const noReady = f => {
  for (const n of f.nodes.filter(x => ['post_queue', 'pick_approve'].includes(x.kind))) {
    assert.doesNotMatch(JSON.stringify(n.out || {}), /ready for To post|In To post/i, `${n.kind}: no "ready" without a piece`);
  }
};

test('with no plugin and no piece, "Build it in Figma" stops and stays waiting; approve and To post never open on nothing', () => {
  let f = atFigma();
  const m = node(f, 'make_figma');
  assert.equal(m.state, 'waiting', 'it never passes by itself');
  assert.equal(m.out.making, true);
  assert.match(m.out.text, /^Nothing is built yet: this step waits until the piece exists/);
  assert.match(m.out.text, /Vetto Figma plugin.*Import plugin from manifest.*Place it.*Send the frames/);
  assert.match(m.out.text, /Paste the Figma link/);
  assert.match(m.out.text, /Make it in Figma.*Vetto MCP and the official Figma MCP.*build my Vetto Figma jobs/);
  assert.match(m.out.figma, /^Figma: not connected to this brand yet/, 'the Figma note is the step\'s state');
  assert.deepEqual(m.out.items.map(i => i.title), ['Check again', 'Make it by image generation instead']);
  assert.match(m.out.items[1].why, /About 0\.08 USD a static, only after your yes/);
  assert.equal(node(f, 'pick_approve').state, 'idle', 'no approval stop on nothing');
  assert.equal(node(f, 'post_queue').state, 'idle');
  assert.equal(f.status, 'waiting');
  noReady(f);
  // running again changes nothing; checking again with nothing made says so and keeps waiting
  flows.advance(f.id);
  f = flows.answer(f.id, m.id, { pick: 0 });
  assert.equal(node(f, 'make_figma').state, 'waiting');
  assert.match(node(f, 'make_figma').out.note, /Nothing yet: no frames sent and no piece saved/);
  assert.equal(node(f, 'pick_approve').state, 'idle');
  assert.throws(() => flows.answer(f.id, m.id, { own: 'looks great' }), /Paste the piece's link/);
  assert.throws(() => flows.answer(f.id, m.id, { own: 'pc_0000000000ff' }), /has no file yet/);
  noReady(flows.get(f.id));
});

test('with frames placed by the plugin, the flow goes on: approve shows the piece and its brief, To post names and links it', async () => {
  let f = atFigma();
  const m = node(f, 'make_figma');
  // the plugin's Send: a piece of the brand gets its frame as a final file, made in Figma
  const p = pieces.create({ kind: 'static', made_in: 'figma', state: 'reference_found', reference: 'https://example.com/ref.png', subject: 'Figma post' });
  pieces.addFiles(p.id, [{ url: FRAME, name: 'Frame 1', role: 'final', made_in: 'figma', made_with: 'figma-plugin' }]);
  f = flows.answer(f.id, m.id, { pick: 0 });
  const made = node(f, 'make_figma');
  assert.equal(made.state, 'done');
  assert.equal(made.out.piece.id, p.id);
  assert.equal(made.out.piece.link, FRAME);
  const ap = node(f, 'pick_approve');
  assert.equal(ap.state, 'waiting', 'now there is something to see');
  assert.equal(ap.out.piece.id, p.id);
  assert.match(ap.out.text, /^Look at Figma post #1 \(https:\/\/www\.figma\.com\/design\/abc123/);
  assert.ok(ap.out.brief, 'the piece\'s brief line goes with it');
  f = flows.answer(f.id, ap.id, { pick: 0 });
  const pq = node(f, 'post_queue');
  assert.equal(pq.state, 'done');
  assert.equal(pq.out.piece.id, p.id);
  assert.match(pq.out.text, /^Figma post #1 is ready for To post: https:\/\/www\.figma\.com\/design\/abc123/);
  assert.equal(f.status, 'done');
});

test('a pasted Figma link is a piece; a piece made before the step waited is not taken for it', () => {
  // the piece of the test above was sent before this step began to wait: Check again does not take it
  let f = atFigma();
  const m = node(f, 'make_figma');
  f = flows.answer(f.id, m.id, { pick: 0 });
  assert.equal(node(f, 'make_figma').state, 'waiting');
  f = flows.answer(f.id, m.id, { own: FRAME });
  assert.equal(node(f, 'make_figma').state, 'done');
  assert.equal(node(f, 'pick_approve').out.piece.link, FRAME);
  assert.match(node(f, 'pick_approve').out.text, /The Figma frame/);
});

test('switched to image generation: "What I understood" and the cost with a yes; after the yes it waits for the piece, never done', () => {
  let f = atFigma();
  f = flows.answer(f.id, node(f, 'make_figma').id, { pick: 1 });
  assert.equal(node(f, 'make_figma'), undefined, 'the step is the generated one now');
  const u = node(f, 'pick_understood');
  assert.ok(u, '"What I understood" comes before the cost');
  assert.equal(u.state, 'waiting');
  f = flows.answer(f.id, u.id, { pick: 0 });
  const s = node(f, 'make_static');
  assert.equal(s.state, 'cost');
  assert.equal(s.out.usd, 0.08);
  f = flows.answer(f.id, s.id, { yes: true, words: 'Yes, go on' });
  const after = node(f, 'make_static');
  assert.equal(after.state, 'waiting', 'a yes to the cost is not a piece');
  assert.equal(after.out.making, true);
  assert.equal(after.out.approved, true);
  assert.match(after.out.text, /Nothing is made yet: this step waits until the piece exists/);
  assert.equal(node(f, 'pick_approve').state, 'idle');
  noReady(f);
});

test('the same for a video: after the yes to its cost, approve waits for the piece', () => {
  const f0 = flows.createPlan({ name: 'Videos', ask: '2 tiktok videos', kinds: ['start_chat', 'make_video', 'pick_approve', 'post_queue'], count: 2 });
  flows.advance(f0.id);
  let f = flows.get(f0.id);
  f = flows.answer(f.id, node(f, 'pick_understood').id, { pick: 0 });
  f = flows.answer(f.id, node(f, 'make_video').id, { yes: true, words: 'Yes' });
  assert.equal(node(f, 'make_video').state, 'waiting');
  assert.equal(node(f, 'pick_approve').state, 'idle');
  noReady(f);
});

test('a plan with no make step has nothing to approve: no stop, and To post is skipped, never "ready"', () => {
  const f0 = flows.createPlan({ name: 'Nothing', ask: 'check the brand', kinds: ['start_chat', 'brand_check', 'pick_approve', 'post_queue'] });
  flows.advance(f0.id);
  const f = flows.get(f0.id);
  assert.equal(node(f, 'pick_approve').state, 'done');
  assert.equal(node(f, 'pick_approve').out.text, 'Nothing was made, so there is nothing to approve.');
  assert.equal(node(f, 'post_queue').state, 'skipped');
  noReady(f);
});

test('the plan\'s name is a clean title, never the talk\'s answers glued on', () => {
  const said = 'make a figma post\nOne static (a single image)\nFigma: connect the Vetto Figma plugin';
  assert.equal(flows.nameFor('make a figma post', null, said), 'A Figma post (one static)');
  assert.equal(flows.nameFor('make me a design poster'), 'A poster');
  assert.equal(flows.nameFor('3 carousels in figma'), 'Three Figma carousels');
  assert.equal(flows.nameFor('3 short videos about our food delivery app'), '3 short videos about our food delivery app', 'other plans keep their words');
});
