// The content method on a piece's page (lib/method.js, routes/method.js): the recipes read from method/playbooks, the
// proposed recipe per kind of piece, the ticks kept in the database, the review grid a person fills in (never the
// platform), the retries against the repair protocol's two, the run manifest from data the engine already has, and the
// reader for method/. Nothing here calls a model or pays.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const method = await import('../lib/method.js');
const routes = await import('../routes/method.js');
const { createApp } = await import('../server.js');
const { run, one } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // Dumitru logs in with his own password, as he does to approve a spend; Alina keeps the shared one.
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => server?.close());
const get = async (u, uid = 2) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const post = (u, body, uid = 2) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const postJson = (u, body, uid = 2) => fetch(base + u, { method: 'POST', headers: { cookie: cookies[uid], 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });

const shot = (n, extra = {}) => ({ start: n * 2, end: n * 2 + 2, action: `beat ${n}`, camera: 'static', prompt: `shot ${n} prompt`, ...extra });
const script = (shots, extra = {}) => JSON.stringify({ framework: 'setup-payoff', voice: [], shots: Array.from({ length: shots }, (_, i) => shot(i)), written_at: '2026-10-12T08:00:00.000Z', ...extra });
const add = (cols) => {
  const keys = Object.keys(cols);
  return Number(run(`INSERT INTO productions (brand_id, ${keys.join(', ')}) VALUES (1, ${keys.map(() => '?').join(', ')})`, ...keys.map(k => cols[k])).lastInsertRowid);
};
const piece = id => one('SELECT * FROM productions WHERE id = ?', id);

test('every playbook in method/ reads as a recipe, and every link in its steps opens a page of the method', () => {
  const counts = Object.fromEntries(method.playbooks().map(p => [p.id, p.steps.length]));
  assert.deepEqual(counts, { P01: 8, P02: 9, P03: 8, P04: 8, P05: 5, P06: 6, P07: 6, P08: 7, P09: 6, P10: 6, P11: 6, P12: 5, P13: 10, P14: 9, P15: 9, P16: 9 });
  const p02 = method.playbook('P02');
  assert.equal(p02.title, 'A talking-head reel');
  assert.deepEqual(p02.steps[2], { n: 3, stage: 'S2', label: 'Story · Split', text: p02.steps[2].text });
  assert.match(p02.steps[2].text, /^Break the script into segments/);
  assert.equal(method.playbook('P07').steps[2].label, 'Decide the route with the team');
  for (const p of method.playbooks()) {
    assert.ok(p.title && p.steps.every((s, i) => s.n === i + 1 && s.text), p.id);
    for (const x of [...p.steps.map(s => s.text), p.watch, p.cost].join(' ').matchAll(/\[\[([^\]]+)\]\]/g)) assert.ok(method.hrefFor(x[1]), `${p.id}: [[${x[1]}]]`);
  }
});

test('the parser reads a playbook it has never seen: numbered bold steps after **Steps**, until the list ends', () => {
  const pb = method.parsePlaybook('# P99. Test\n\n**Use when** testing.\n\n**Steps**\n1. **S6.** One clip ([[qa-rubric]]).\n2. **Ask the team.** Then go.\n\n3. **S1.** Not a step: after the list.\n**Cost.** 1 USD.\n', 'P99-test.md');
  assert.equal(pb.id, 'P99');
  assert.equal(pb.use, 'testing.');
  assert.equal(pb.cost, '1 USD.');
  assert.deepEqual(pb.steps.map(s => [s.n, s.stage, s.label]), [[1, 'S6', 'Clips'], [2, '', 'Ask the team']]);
});

test('a recipe is proposed from the kind of piece and its shot list; the reason is said', () => {
  const pick = (p, ctx) => method.pickRecipe({ id: 1, radar_item_id: null, ...p }, ctx)?.id;
  assert.equal(pick({ kind: 'carousel' }), 'P06');
  assert.equal(pick({ kind: 'static' }), 'P06');
  assert.equal(pick({ kind: 'upload', upload_source: 'original', radar_item_id: 3 }), 'P07');
  assert.equal(pick({ kind: 'upload', upload_source: 'character' }), 'P07');
  assert.equal(pick({ kind: 'upload', upload_kind: 'photo' }), 'P06');
  assert.equal(pick({ kind: 'generate', script: script(1, { voice: [{ start: 0, end: 2, text: 'hi' }] }) }), 'P02');
  assert.equal(pick({ kind: 'generate', script: script(2) }), 'P03');
  assert.equal(pick({ kind: 'generate', script: script(6) }), 'P05');
  assert.equal(pick({ kind: 'generate', script: script(2) }, { account: { name: 'Meme' } }), 'P09');
  assert.equal(pick({ kind: 'generate', script: script(2), radar_item_id: 5 }, { item: { analysis: JSON.stringify({ format_name: 'Mukbang ASMR bite' }) } }), 'P10');
  assert.equal(pick({ kind: 'variant' }), undefined);
  const why = method.pickRecipe({ id: 1, kind: 'generate', script: script(6), radar_item_id: 4 });
  assert.match(why.why, /6 shots/);
  assert.deepEqual(why.also, ['P03', 'P07']);
});

test('ticks are kept per piece and per recipe; switching recipes loses nothing; a step outside the recipe is refused', () => {
  const id = add({ kind: 'generate', status: 'draft', title: 'Ticks', script: script(2), script_status: 'done', duration: 10 });
  let st = method.recipeState(piece(id));
  assert.equal(st.recipe.id, 'P03');
  assert.equal(st.done, 0);
  method.tickStep(id, 'P03', 1, true, 2);
  method.tickStep(id, 'P03', 4, true, 2);
  method.tickStep(id, 'P03', 4, true, 2); // twice is once
  assert.equal(method.recipeState(piece(id)).done, 2);
  method.chooseRecipe(id, { playbook: 'P05' }, 1);
  st = method.recipeState(piece(id));
  assert.equal(st.recipe.id, 'P05');
  assert.equal(st.done, 0);
  assert.equal(st.proposed.id, 'P03', 'the proposal stays visible');
  method.chooseRecipe(id, { playbook: '' }, 1);
  assert.equal(method.recipeState(piece(id)).done, 2, 'back on the proposal, its ticks are there');
  method.setSteps(id, 'P03', ['1'], 2);
  assert.deepEqual([...method.recipeState(piece(id)).ticks], [1]);
  assert.throws(() => method.tickStep(id, 'P03', 99, true), /no such step/);
  assert.throws(() => method.chooseRecipe(id, { playbook: 'P42' }), /no such recipe/);
  method.chooseRecipe(id, { hidden: true });
  assert.equal(method.recipeState(piece(id)).hidden, true);
  assert.equal(method.recipeState(piece(id)).recipe.id, 'P03', 'hiding keeps the choice');
});

test('the review grid is the person\'s: an empty form saves nothing, grades outside 0-2 are dropped, notes are kept', () => {
  const empty = method.qaFromForm({});
  assert.deepEqual(empty.checks, {});
  assert.equal(empty.retries, null, 'the retries are not filled in for the person');
  assert.throws(() => method.saveQa(1, empty), /Grade at least one/);
  const r = method.qaFromForm({ score_sequence: '2', score_lock: '0', time_lock: '4.2 s', seen_lock: 'the face changes', repair_lock: 'stronger lock line', score_motion: '3', decision: 'repair', retries: '1' });
  assert.deepEqual(Object.keys(r.checks), ['sequence', 'lock']);
  assert.equal(r.checks.lock.score, 0);
  assert.equal(r.checks.lock.time, '4.2 s');
  assert.equal(r.decision, 'repair');
  assert.equal(r.retries, 1);
  assert.deepEqual(method.qaSummary(r), { graded: 2, low: 1, zeros: 1, missing: [] });
  assert.deepEqual(method.qaSummary(method.qaFromForm({ score_audio: '1' })).missing, ['Audio']);
  assert.equal(method.QA_CHECKS.length, 7);
});

test('retries count failed builds and redone pictures on the current shot list, and start again when it is rewritten', () => {
  const at = m => `2026-10-12T0${m}:00:00.000Z`;
  const p = attempts => ({ script: script(3), attempts: JSON.stringify(attempts) });
  assert.equal(method.retriesOf(p([])), 0);
  assert.equal(method.retriesOf(p([{ at: at(9), step: 'pictures', outcome: 'done' }])), 0, 'the first round is not a retry');
  assert.equal(method.retriesOf(p([{ at: at(9), step: 'pictures', outcome: 'failed' }])), 0, 'a first try that failed is still the first');
  assert.equal(method.retriesOf(p([{ at: at(9), step: 'pictures', outcome: 'done' }, { at: at(9), step: 'pictures', outcome: 'done' }])), 1, 'a redo');
  assert.equal(method.retriesOf(p([{ at: at(9), step: 'pictures', outcome: 'done' }, { at: at(9), step: 'clips', outcome: 'failed' }, { at: at(9), step: 'clips', outcome: 'failed' }])), 2);
  assert.equal(method.retriesOf(p([{ at: at(7), step: 'pictures', outcome: 'done' }, { at: at(7), step: 'pictures', outcome: 'done' }, { at: at(9), step: 'pictures', outcome: 'done' }])), 0,
    'builds of the shot list before it was written again do not count');
  assert.equal(method.retriesOf({ script: script(3), status: 'error', build_id: 'old', attempts: JSON.stringify([{ at: at(9), build: 'b0', step: 'pictures', outcome: 'done' }]) }), 1,
    'a failed build from before the attempts were kept counts too');
});

test('the run manifest has every field of the template and is made from what the engine recorded', () => {
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, 'prod-m-video.mp4'), 'not really a video');
  const id = add({
    kind: 'generate', status: 'done', title: 'Manifest', script: script(2), script_status: 'done', duration: 4, build_id: 'bld_x', cost_usd: 0.92, estimate_usd: 0,
    approved_by: 1, finished_at: '2026-10-12 09:00:00',
    outputs: JSON.stringify([{ kind: 'video', file: 'prod-m-video.mp4', label: 'Video 9:16' }, { kind: 'video', file: 'prod-m-45.mp4', label: 'Video 4:5' }]),
    qa: JSON.stringify({ videos: { 'prod-m-video.mp4': { measured: { width: 1080, height: 1920, duration: 4.1 } } } }),
    paid: JSON.stringify({ 'frame-1.image': { build: 'bld_x', key: 'k1', usd: 0.14 }, 'shot-1.video': { build: 'bld_x', key: 'k2', usd: 0.36 } }),
  });
  const m = method.manifestOf(piece(id));
  const template = JSON.parse(fs.readFileSync(path.join(method.METHOD_DIR, 'templates', '12-run-manifest.json'), 'utf8'));
  for (const k of Object.keys(template)) assert.ok(k in m, `the manifest has ${k}`);
  assert.equal(m.model, 'bytedance/seedance-2.0-mini');
  assert.equal(m.aspect, '9:16');
  assert.equal(m.duration_seconds, 4.1);
  assert.equal(m.task_id, 'bld_x');
  assert.equal(m.approved_by, 'Dumitru');
  assert.equal(m.is_ai, true);
  assert.equal(m.human_review, 'pending');
  assert.match(m.prompt_sha256, /^[0-9a-f]{64}$/);
  assert.match(m.output_sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(m.inputs.map(i => [i.role, i.output, i.request_key]), [['first frame', 'frame-1.image', 'k1'], ['clip', 'shot-1.video', 'k2']]);
  assert.deepEqual(m.derived, [{ operation: 'Video 4:5', path: 'prod-m-45.mp4' }]);
  // Recorded once, and again only when the piece is rebuilt.
  method.recordManifest(piece(id));
  const first = one('SELECT * FROM method_manifests WHERE production_id = ?', id);
  method.recordManifest(piece(id));
  assert.equal(one('SELECT recorded_at FROM method_manifests WHERE production_id = ?', id).recorded_at, first.recorded_at);
  run("UPDATE productions SET build_id = 'bld_y' WHERE id = ?", id);
  assert.equal(method.recordManifest(piece(id)).task_id, 'bld_y');
  assert.equal(method.recordManifest({ ...piece(id), status: 'draft' }), null, 'nothing for a piece that is not finished');
});

test('the piece page shows the Recipe card; a tick saves at once and the form without JavaScript works too', async () => {
  const id = add({ kind: 'generate', status: 'draft', title: 'Page', script: script(2), script_status: 'done', duration: 10 });
  let page = await get(`/productions/${id}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /id="recipe"/);
  assert.match(page.text, /<b>P03<\/b> · A 15 to 30 second multi-shot ad or sketch/);
  assert.match(page.text, /Proposed because a short piece in 2 shots/);
  assert.match(page.text, /0 of 8 steps/);
  assert.match(page.text, /href="\/method\/n\/one-spectacle-per-clip\?from=%2Fproductions%2F\d+"/);
  assert.match(page.text, /\/static\/method\.css\?v=/);
  const r = await postJson(`/productions/${id}/method/steps`, { playbook: 'P03', step: 2, done: true });
  assert.deepEqual(await r.json(), { ok: true, done: 1, total: 8 });
  const bad = await postJson(`/productions/${id}/method/steps`, { playbook: 'P03', step: 40, done: true });
  assert.equal(bad.status, 400);
  const form = await post(`/productions/${id}/method/steps`, { playbook: 'P03', step: '1' });
  assert.equal(form.status, 302);
  assert.deepEqual([...method.recipeState(piece(id)).ticks], [1]);
  await post(`/productions/${id}/method/recipe`, { playbook: 'P05' });
  page = await get(`/productions/${id}`);
  assert.match(page.text, /<b>P05<\/b>/);
  assert.match(page.text, /Picked by the team/);
  await post(`/productions/${id}/method/recipe`, { hidden: '1' });
  page = await get(`/productions/${id}`);
  assert.match(page.text, /Recipe hidden \(P05, 0 of 5 steps\)/);
  assert.doesNotMatch(page.text, /data-method-steps/);
});

test('a finished video gets the review grid next to the checks; saving it changes nothing on the piece', async () => {
  const id = add({ kind: 'generate', status: 'done', title: 'Review', script: script(2), script_status: 'done', duration: 4, cost_usd: 0.5, finished_at: '2026-10-12 10:00:00',
    outputs: JSON.stringify([{ kind: 'video', file: 'prod-r-video.mp4', label: 'Video 9:16' }]) });
  const before = piece(id);
  let page = await get(`/productions/${id}`);
  assert.match(page.text, /id="qa-grid"/);
  assert.match(page.text, /not reviewed yet/);
  for (const c of method.QA_CHECKS) assert.ok(page.text.includes(c.name), c.name);
  assert.match(page.text, /name="score_sequence" value="" checked/, 'nothing is graded for the person');
  assert.match(page.text, /Run manifest: bytedance\/seedance-2.0-mini/);
  const r = await post(`/productions/${id}/method/qa`, { score_sequence: '2', score_motion: '1', time_motion: '3 s', repair_motion: 'one action per beat', decision: 'repair' });
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /Review%20saved.*#qa-grid$/);
  page = await get(`/productions/${id}`);
  assert.match(page.text, /2 of 7 graded · 1 below 2/);
  assert.match(page.text, /decision: <b>Repair<\/b>/);
  const after = piece(id);
  assert.equal(after.status, before.status);
  assert.equal(after.qa, before.qa, 'the automatic checks are untouched');
  const empty = await post(`/productions/${id}/method/qa`, {});
  assert.match(empty.headers.get('location'), /err=Grade/);
  const man = await fetch(`${base}/productions/${id}/manifest.json`, { headers: { cookie: cookies[2] } });
  assert.match(man.headers.get('content-disposition'), /FeedMe-\d+-manifest\.json/);
  assert.match((await man.json()).human_review, /^reviewed: repair by /);
  assert.equal((await fetch(`${base}/productions/${add({ kind: 'generate', status: 'draft', title: 'x' })}/manifest.json`, { headers: { cookie: cookies[2] } })).status, 404);
});

test('the retries line sits at the estimate of a new try and warns after two, without blocking it', async () => {
  const frames = JSON.stringify({ build: 'b', at: '2026-10-12T09:00:00.000Z', frames: [{ n: 1, file: 'f1.jpg' }, { n: 2, file: 'f2.jpg' }], hints: [] });
  const attempts = JSON.stringify([
    { at: '2026-10-12T09:00:00.000Z', step: 'pictures', outcome: 'done' },
    { at: '2026-10-12T09:10:00.000Z', step: 'pictures', outcome: 'done' },
    { at: '2026-10-12T09:20:00.000Z', step: 'pictures', outcome: 'done' },
  ]);
  const id = add({ kind: 'generate', status: 'pictures', title: 'Tries', script: script(2), script_status: 'done', duration: 4, pictures: frames, attempts, estimate_usd: 0.72 });
  const page = await get(`/productions/${id}`, 1);
  assert.match(page.text, /Retries on these shots: 2 \/ 2\./);
  assert.match(page.text, /suggests changing the plan/);
  assert.match(page.text, /Redo these pictures/, 'the redo is still offered: the warning does not block');
  const fresh = add({ kind: 'generate', status: 'draft', title: 'Fresh', script: script(1), script_status: 'done', duration: 4 });
  assert.doesNotMatch((await get(`/productions/${fresh}`, 1)).text, /Retries on/, 'a first try shows no retries line');
  assert.match(String(routes.retriesLine({ ...piece(fresh), status: 'error' }, { quiet: true })), /Retries on this shot: 0 \/ 2/);
});

test('the unit page shows each piece\'s recipe and progress', async () => {
  const item = Number(run("INSERT INTO radar_items (brand_id, url, platform, why, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'tiktok', 'w', ?, 'done')",
    JSON.stringify({ format_name: 'Test format', adaptations: [{ title: 'A' }] })).lastInsertRowid);
  const id = add({ kind: 'generate', status: 'draft', title: 'Unit piece', script: script(6), script_status: 'done', duration: 10, radar_item_id: item, adaptation: 0 });
  method.tickStep(id, 'P05', 1, true);
  const page = await get(`/units/${item}`);
  assert.equal(page.status, 200);
  assert.match(page.text, new RegExp(`<dt>Recipe</dt><dd><a href="/productions/${id}#recipe">P05</a> · 1 of 5 steps</dd>`));
});

test('the method reader opens notes, recipes, templates and sources, escapes their text and refuses anything else', async () => {
  const note = await get('/method/n/qa-rubric?from=/productions/1');
  assert.equal(note.status, 200);
  assert.match(note.text, /Review the video, not the prompt/);
  assert.match(note.text, /<a href="\/method\/n\/repair-protocol">repair-protocol<\/a>/);
  assert.match(note.text, /href="\/productions\/1#recipe"/);
  assert.match((await get('/method/p/P03')).text, /multi-shot/);
  assert.match((await get('/method/t/12')).text, /prompt_sha256/);
  assert.match((await get('/method/s/S11')).text, /<h1|<h2/);
  assert.equal((await get('/method')).status, 200);
  assert.equal((await get('/method/n/..%2F..%2Fengine%2F.env')).status, 404);
  assert.equal((await get('/method/x/README')).status, 404);
  assert.doesNotMatch((await get('/method/n/qa-rubric?from=https://evil.example')).text, /evil\.example/);
  assert.equal(routes.inline('<img src=x onerror=alert(1)> **b**'), '&lt;img src=x onerror=alert(1)&gt; <b>b</b>');
  assert.match(routes.markdown('| a | b |\n|---|---|\n| [[qa-rubric]] | 2 |'), /<td><a href="\/method\/n\/qa-rubric">qa-rubric<\/a><\/td>/);
});

test('the method stays out of the prompts: nothing in lib/ that writes a prompt reads it', () => {
  const lib = path.join(import.meta.dirname, '..', 'lib');
  const readers = fs.readdirSync(lib, { recursive: true }).filter(f => String(f).endsWith('.js'))
    .filter(f => /from '\.\.?\/(lib\/)?method\.js'|\bMETHOD_DIR\b/.test(fs.readFileSync(path.join(lib, f), 'utf8')) && !String(f).endsWith('method.js'));
  assert.deepEqual(readers, []);
});
