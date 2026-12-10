// Start 7a (research/start-chat/PLAN.md 3.1-3.4 and 3.5's "what cannot be removed", 10 Dec 2026): the node model.
// - A step may take params, checked per kind; an attachment named there is this talk's, at this brand, of the right kind.
// - A kind's needs are data: post_queue needs the approval, a piece from a saved post the why (C31), a piece with a real
//   person shown the consent (C84). A missing one goes in right before the step.
// - One check, checkPlan, where the talk draws (cleanSteps), where the canvas saves (save) and where a step runs (advance).
// - A stop that was in the plan is not taken away while the step that needs it stays (C80), refused with the reason.
// - The files sent in the talk become the plan's first reading steps (a plan from an attached PDF).
// Nothing here calls Claude or anything paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-plan-nodes-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '' });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const flows = await import('../lib/flows.js');
const talk = await import('../lib/talk.js');
const att = await import('../lib/attachments.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGNQWOAARAwQCgAbjgQBYGw5mAAAAABJRU5ErkJggg==', 'base64');
let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const kinds = g => flows.ordered(g).map(n => n.kind);
// A talk with a picture (A1), as Start keeps it; a PDF (A2) the way the documents PR will keep one (kind pdf).
function talkWithFiles({ pdf = false } = {}) {
  const t = talk.open(1);
  att.add(t.id, [{ name: 'dish.png', buffer: PNG }], { userId: 1 });
  if (pdf) run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, mime, bytes, r2_name, created_by) VALUES (1, ?, 2, 'pdf', 'brief.pdf', 'application/pdf', 1000, ?, 1)`, t.id, `${t.id}-2-brief.pdf`);
  return t;
}
const readAs = (t, r, read) => run(`UPDATE attachments SET status = 'read', read = ? WHERE brand_id = 1 AND talk_id = ? AND n = ?`, JSON.stringify(read), t.id, Number(r.slice(1)));

test('params are checked per kind: the file is this talk\'s and of the right kind; a bad step is refused, or left out by the talk', () => {
  const t = talkWithFiles({ pdf: true }), other = talkWithFiles();
  const g = flows.chain(['start_chat', { kind: 'read_image', params: { attachment: 'a1', junk: 'x' } }, { kind: 'read_doc', params: { attachment: 'A2', pages: '1-10, 12' } }, 'plan_ideas']);
  const ok = flows.checkPlan(g.nodes, g.edges, { talkId: t.id });
  assert.deepEqual(ok.nodes.find(n => n.kind === 'read_image').params, { attachment: 'A1' }, 'upper case, unknown keys gone');
  assert.deepEqual(ok.nodes.find(n => n.kind === 'read_doc').params, { attachment: 'A2', pages: '1-10,12' });

  const refused = (steps, opts, re) => { const c = flows.chain(steps); assert.throws(() => flows.checkPlan(c.nodes, c.edges, opts), e => e instanceof flows.PlanError && re.test(e.message)); };
  refused(['start_chat', { kind: 'read_doc' }], { talkId: t.id }, /Read the PDF or document: it needs the file it reads/);
  refused(['start_chat', { kind: 'read_doc', params: { attachment: 'A1' } }], { talkId: t.id }, /A1 is a picture, not a PDF or document/);
  refused(['start_chat', { kind: 'read_doc', params: { attachment: 'A2' } }], { talkId: other.id }, /there is no A2 in this talk/);
  refused(['start_chat', { kind: 'read_image', params: { attachment: 'A1' } }], {}, /comes from no talk/);
  refused(['start_chat', { kind: 'read_doc', params: { attachment: 'A2', pages: 'all of it' } }], { talkId: t.id }, /not a list of pages/);
  refused(['start_chat', { kind: 'read_site', params: { url: 'javascript:alert(1)' } }], {}, /not a web address/);
  refused(['start_chat', { kind: 'read_figma', params: { url: 'https://example.com/file/x' } }], {}, /not a Figma link/);
  refused(['start_chat', { kind: 'read_post', params: { save: 99999 } }], {}, /no save #99999 at this brand/);

  // the talk drew it: a typed step with no params is left out, nothing is refused to the person
  assert.deepEqual(talk.cleanSteps(['start_chat', 'read_doc', 'plan_ideas']), ['start_chat', 'plan_ideas']);
  // since Start 7b the talk's prompt lists the typed steps with their params, and what a plan always keeps
  const pr = talk.prompt([{ who: 'person', text: '3 statics' }], { cards: [], plans: [], state: null, lang: null });
  assert.match(pr, /read_doc \{"attachment": "A1", "pages"\?: "1-10"\}: Read the PDF or document/);
  assert.match(pr, /Nothing goes out without a yes: the approval before To post stays\./);
});

test('needs are data: the approval before To post, the why before a piece from a saved post (C31), the consent when a real person is shown (C84)', () => {
  const plan = (steps, opts = {}) => { const c = flows.chain(steps); return kinds(flows.checkPlan(c.nodes, c.edges, opts)); };
  assert.deepEqual(plan(['start_chat', 'post_queue']), ['start_chat', 'pick_approve', 'post_queue']);
  assert.deepEqual(plan(['start_save', 'make_video']), ['start_save', 'ask_why', 'pick_understood', 'make_video']);
  assert.deepEqual(plan(['start_save', 'make_video'], { ask: 'https://www.tiktok.com/@a/video/1 one like this, because of the hook' }), ['start_save', 'pick_understood', 'make_video'], 'a why said with the link');
  const save = Number(run(`INSERT INTO radar_items (brand_id, url, title) VALUES (1, 'https://www.tiktok.com/@a/video/2', 'A dance')`).lastInsertRowid);
  assert.deepEqual(plan(['start_chat', { kind: 'read_post', params: { save } }, 'make_static']), ['start_chat', 'read_post', 'ask_why', 'pick_brief', 'pick_understood', 'make_static']);
  assert.deepEqual(plan(['start_chat', { kind: 'read_post', params: { save, why: 'the sound' } }, 'make_static']), ['start_chat', 'read_post', 'pick_brief', 'pick_understood', 'make_static']);

  const t = talkWithFiles();
  assert.deepEqual(plan(['start_chat', { kind: 'read_image', params: { attachment: 'A1' } }, 'make_static'], { talkId: t.id }), ['start_chat', 'read_image', 'pick_brief', 'pick_understood', 'make_static'], 'a dish: no consent');
  assert.deepEqual(plan(['start_chat', { kind: 'read_image', params: { attachment: 'A1', person: true } }, 'make_static'], { talkId: t.id }), ['start_chat', 'read_image', 'consent', 'pick_brief', 'pick_understood', 'make_static'], 'marked as a real person');
  readAs(t, 'A1', { shows: 'A customer at the counter', person: true, source: 'A1, dish.png' });
  assert.deepEqual(plan(['start_chat', { kind: 'read_image', params: { attachment: 'A1' } }, 'make_static'], { talkId: t.id }), ['start_chat', 'read_image', 'consent', 'pick_brief', 'pick_understood', 'make_static'], 'read as a real person');
  const t2 = talkWithFiles();
  assert.deepEqual(plan(['start_chat', { kind: 'read_image', params: { attachment: 'A1' } }, 'make_character'], { talkId: t2.id }), ['start_chat', 'read_image', 'consent', 'pick_understood', 'make_character'], 'a character into a picture sent');
  // once there, a need is not added twice
  assert.deepEqual(plan(['start_chat', 'pick_approve', 'plan_ideas', 'post_queue']), ['start_chat', 'pick_approve', 'plan_ideas', 'post_queue']);
});

test('C80: a stop in the plan is not taken away while the step that needs it stays, on the canvas and through its API; the rest is the person\'s call', async () => {
  const f = flows.createPlan({ name: 'Statics', ask: '3 statics', kinds: ['start_chat', 'plan_ideas', 'make_static', 'post_queue'], userId: 1 });
  assert.deepEqual(kinds(f), ['start_chat', 'plan_ideas', 'pick_brief', 'pick_understood', 'make_static', 'pick_approve', 'post_queue'], 'createPlan lays the stops out in their place');
  const drop = k => { const gone = f.nodes.find(n => n.kind === k).id; return { nodes: f.nodes.filter(n => n.id !== gone), edges: f.edges.filter(e => e.from !== gone && e.to !== gone) }; };
  assert.throws(() => flows.save(f.id, drop('pick_approve')), /Nothing goes out without a yes: the approval before To post stays\./);
  assert.throws(() => flows.save(f.id, drop('pick_understood')), /No paid step without "What I understood"/);
  assert.throws(() => flows.save(f.id, drop('pick_brief')), /made only after its brief is approved/);
  assert.deepEqual(kinds(flows.get(f.id)), kinds(f), 'nothing was saved');

  // through the canvas's own API: refused with the reason, 400
  const r = await fetch(`${base}/flows/api/${f.id}/save`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(drop('pick_approve')) });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Nothing goes out without a yes/);

  // the approval and To post both taken away: allowed (nothing goes out); a draft step taken away: allowed
  const post = f.nodes.find(n => n.kind === 'post_queue').id, appr = f.nodes.find(n => n.kind === 'pick_approve').id;
  const g = flows.save(f.id, { nodes: f.nodes.filter(n => ![post, appr].includes(n.id)), edges: f.edges.filter(e => ![post, appr].includes(e.from) && ![post, appr].includes(e.to)) });
  assert.ok(!kinds(g).includes('post_queue') && !kinds(g).includes('pick_approve'));
  const ideas = g.nodes.find(n => n.kind === 'plan_ideas').id;
  const g2 = flows.save(f.id, { nodes: g.nodes.filter(n => n.id !== ideas), edges: g.edges.filter(e => e.from !== ideas && e.to !== ideas) });
  assert.ok(!kinds(g2).includes('plan_ideas'));
  // an edge taken away from the approval: it goes back in before To post (the canvas, the API and the MCP meet one rule)
  const h = flows.createPlan({ name: 'Post', ask: 'a video', kinds: ['start_chat', 'pick_approve', 'post_queue'], userId: 1 });
  const cut = h.edges.filter(e => !(h.nodes.find(n => n.id === e.to)?.kind === 'post_queue'));
  const saved = flows.save(h.id, { nodes: h.nodes, edges: cut });
  const into = saved.edges.filter(e => e.to === saved.nodes.find(n => n.kind === 'post_queue').id).map(e => saved.nodes.find(n => n.id === e.from).kind);
  assert.deepEqual(into, ['pick_approve']);
});

test('a plan from an attached PDF: the talk\'s files are its first reading steps, read without a stop; what was read can be kept', () => {
  const t = talkWithFiles({ pdf: true });
  readAs(t, 'A1', { shows: 'A bowl of ramen, steam, a dark table', person: false, source: 'A1, dish.png' });
  run(`UPDATE talks SET messages = ?, reply = ?, status = 'ways' WHERE id = ?`, JSON.stringify([{ who: 'person', text: 'Plan the month from this brief', at: new Date().toISOString() }]),
    JSON.stringify({ kind: 'ways', ways: [{ key: 'way1', name: 'Straight to the pieces', count: 3, steps: ['start_chat', 'keep_facts', 'plan_ideas', 'make_static', 'post_queue'] }] }), t.id);
  const { flow } = talk.pick(t.id, 'way1', { userId: 1, words: 'the first one' });
  assert.equal(flow.talk_id, t.id);
  assert.deepEqual(kinds(flow), ['start_chat', 'read_image', 'read_doc', 'keep_facts', 'plan_ideas', 'pick_brief', 'pick_understood', 'make_static', 'pick_approve', 'post_queue']);
  assert.deepEqual(flow.nodes.filter(n => n.params).map(n => n.params.attachment), ['A1', 'A2']);

  const asked = flows.advance(flow.id, { userId: 1 });
  const f = flows.get(flow.id), by = k => f.nodes.find(n => n.kind === k);
  assert.equal(by('read_image').state, 'done', 'reading never stops for a yes');
  assert.match(by('read_image').out.text, /^A1 read: A bowl of ramen/);
  assert.equal(by('read_doc').state, 'done');
  assert.match(by('read_doc').out.text, /A2 \(brief\.pdf\) is not read yet\. It is read in the talk with Claude, under the content cap and with no stop/);
  assert.equal(by('keep_facts').state, 'waiting');
  assert.deepEqual(by('keep_facts').out.items.map(i => i.title), ['A bowl of ramen, steam, a dark table']);
  assert.deepEqual(asked.map(n => n.kind), ['keep_facts']);

  // the file taken out of the talk: the next run refuses, with the reason, before anything runs
  att.remove(t.id, 'A2', { userId: 1 });
  assert.throws(() => flows.advance(flow.id, { userId: 1 }), /Read the PDF or document: there is no A2 in this talk/);
});

test('C84: a real customer in the picture, "put Frank in": the consent comes before any make step, in words, kept in the decision log; no to it stops', () => {
  const t = talkWithFiles();
  readAs(t, 'A1', { shows: 'A customer holding a burger', person: true, source: 'A1, dish.png' });
  run(`UPDATE talks SET messages = ?, reply = ?, status = 'ways' WHERE id = ?`, JSON.stringify([{ who: 'person', text: 'Put Frank in this photo', at: new Date().toISOString() }]),
    JSON.stringify({ kind: 'ways', ways: [{ key: 'way1', name: 'Frank in', count: 1, steps: ['start_chat', 'make_character', 'pick_approve', 'post_queue'] }] }), t.id);
  const { flow } = talk.pick(t.id, 'way1', { userId: 1, words: 'yes' });
  assert.deepEqual(kinds(flow), ['start_chat', 'read_image', 'consent', 'pick_understood', 'make_character', 'pick_approve', 'post_queue']);
  flows.advance(flow.id, { userId: 1 });
  let f = flows.get(flow.id);
  const consent = f.nodes.find(n => n.kind === 'consent');
  assert.equal(consent.state, 'waiting');
  assert.equal(f.nodes.find(n => n.kind === 'make_character').state, 'idle', 'no cost stop before the consent');
  assert.throws(() => flows.answer(f.id, consent.id, { pick: 0 }, { userId: 1 }), /Say it in your own words: who agreed to be shown/);
  f = flows.answer(f.id, consent.id, { pick: 0, own: 'Ana, the customer, said yes by email on 9 Dec' }, { userId: 1 });
  assert.equal(f.nodes.find(n => n.kind === 'consent').state, 'done');
  const d = one(`SELECT * FROM decision_log WHERE brand_id = 1 AND kind = 'flow_consent' AND subject_id = ? ORDER BY id DESC`, String(f.id));
  assert.ok(d, 'the consent is in the decision log');
  assert.match(JSON.stringify(d), /Ana, the customer, said yes by email on 9 Dec/);
  assert.equal(f.nodes.find(n => n.kind === 'pick_understood').state, 'waiting', 'then "What I understood", then the cost stop');

  // the consent cannot be taken away now that it is there
  const gone = f.nodes.find(n => n.kind === 'consent').id;
  assert.throws(() => flows.save(f.id, { nodes: f.nodes.filter(n => n.id !== gone), edges: f.edges.filter(e => e.from !== gone && e.to !== gone) }), /Nobody real is shown without their consent/);

  // a no to the consent stops the plan: nothing after it runs
  const { flow: g } = (() => {
    const t2 = talkWithFiles();
    readAs(t2, 'A1', { shows: 'A customer', person: true, source: 'A1' });
    run(`UPDATE talks SET messages = ?, reply = ?, status = 'ways' WHERE id = ?`, JSON.stringify([{ who: 'person', text: 'Frank in', at: new Date().toISOString() }]),
      JSON.stringify({ kind: 'ways', ways: [{ key: 'w', name: 'Frank in', count: 1, steps: ['start_chat', 'make_character'] }] }), t2.id);
    return talk.pick(t2.id, 'w', { userId: 1, words: 'yes' });
  })();
  flows.advance(g.id, { userId: 1 });
  const c2 = flows.get(g.id).nodes.find(n => n.kind === 'consent');
  const after = flows.answer(g.id, c2.id, { pick: 1 }, { userId: 1 });
  assert.equal(after.status, 'done');
  assert.ok(after.nodes.filter(n => ['pick_understood', 'make_character'].includes(n.kind)).every(n => n.state === 'skipped'));
});

test('a way over what is left of the content cap is drawn and says so', async () => {
  const spend = await import('../lib/spend.js');
  const was = spend.status().limits.cap;
  spend.setLimits(1, { cap: 0.05 });
  try {
    const w = talk.wayOut({ key: 'a', name: 'Videos', steps: ['start_chat', 'make_video'], count: 3 }, 0, 3);
    assert.ok(w.usd > 0.05);
    assert.match(w.over, /^About [\d.]+ USD is over what is left of the content cap \([\d.]+ USD\): raise the cap or make fewer\.$/);
    assert.equal(flows.overCap(0), null, 'a free way is never over');
  } finally { spend.setLimits(1, { cap: was }); }
});
