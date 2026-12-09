// Produce from a sprint concept (lib/concept-production.js) and Gate 2 with the video (routes/gates.js).
// "Make the video" on a concept's page writes a shot list from the concept, BLOB only when ticked, at the branding level
// the team picks (light by default); the production page's estimate, approval and build take over. The panel then sees the finished video, through the member's own link.
// Claude runs in demo mode; Hypit is replaced by a fake runner that hands back a small generated MP4 (ffmpeg).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-concept-video-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '30', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

// A 2 s 9:16 clip, made locally, stands in for what Hypit would hand back.
const clip = path.join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', clip]);

const production = await import('../lib/production.js');
const conceptProduction = await import('../lib/concept-production.js');
const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)

const builds = [];
production.setRunner({
  available: () => true,
  build: async ({ runFile, onBuild }) => { builds.push(runFile); onBuild('bld_concept_1'); return 'bld_concept_1'; },
  get: async ({ to }) => { fs.copyFileSync(clip, to); return to; },
  status: async () => { throw new Error('not used'); },
});

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // Approving a spend needs Dumitru's own password; Alina keeps the shared one.
  await (await import('../lib/auth.js')).setPassword(1, 'test-password-only');
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1, headers = {}) => {
  const r = await fetch(base + u, { redirect: 'manual', headers: { ...(uid ? { cookie: cookies[uid] } : {}), ...headers } });
  return { status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()), get text() { return this.body.toString(); } };
};
const post = (u, body, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const msg = r => decodeURIComponent(new URL(r.headers.get('location'), base).searchParams.get('err') || new URL(r.headers.get('location'), base).searchParams.get('ok') || '');

const sprintId = Number(run(`INSERT INTO sprints (brand_id, number, core_message, hypothesis) VALUES (1, 7, 'The group chat cannot decide. FeedMe can.', 'A swipe beats a vote')`).lastInsertRowid);
run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (1, ?, 1, 'share_rate', 0.2, 1000, 'stop', 'organic')`, sprintId);
const concept = (status, hook, extra = {}) => Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, codes_used, source, status, anchor, anchor_words, message_link, script)
  VALUES (1, ?, 'Group chat chaos', ?, 'the chat argues, the swipe decides', 'POV skit', ?, 'demo', ?, 'the swipe', 'just swipe', 'the swipe ends the argument', ?)`,
sprintId, hook, extra.codes ?? 'BLOB, the swipe', status, extra.script ? JSON.stringify(extra.script) : null).lastInsertRowid);
// A script already written on the concept's page (lib/jobs.js script): its words go into the shot list.
const written = { duration: 15, framework: 'setup-payoff', beats: [{ start: 0.1, end: 2.4, text: '12 people. 0 decisions.' }, { start: 2.6, end: 12, text: 'just swipe.', style: 'coral' }],
  voice: [{ start: 0.4, end: 2.2, text: 'who is picking tonight' }], caption: 'the chat never decides #FeedMe', cta: 'Stop scrolling. Just eat.', shots: [] };

const proposed = concept('proposed', 'Not judged yet');
const cid = concept('brand_ok', 'The group chat has 12 opinions.\nThe swipe has one.', { script: written });
const other = concept('brand_ok', 'Nobody reads the menu');
let pid;

test('a concept gets "Make the video" once it passes Gate 1', async () => {
  assert.doesNotMatch((await get(`/concepts/${proposed}`)).text, /\/produce"/, 'not before Gate 1');
  assert.match(msg(await post(`/concepts/${proposed}/produce`, { duration: '10' })), /passes Gate 1/);
  assert.equal(one('SELECT COUNT(*) n FROM productions WHERE concept_id = ?', proposed).n, 0);

  const page = (await get(`/concepts/${cid}`, 2)).text;
  assert.match(page, new RegExp(`<form method="post" action="/concepts/${cid}/produce"`));
  assert.match(page, /<input type="checkbox" name="mascot" value="1" > with BLOB \(only with the owner's or an approver's yes\)/, 'BLOB is never ticked for you');
  assert.match(page, /<option value="15" selected>15 s<\/option>/, 'the length of the script already written');
  assert.match(page, /<select name="branding"><option value="human"[^>]*>Human, no brand<\/option><option value="light"[^>]*selected>Light<\/option><option value="branded"[^>]*>Branded<\/option><\/select>/, 'branding is picked per piece, light unless a person picks another');
  assert.match(page, />Make the video<\/button>/);
});

test('"Make the video" writes a shot list from the concept, in the background, with BLOB off unless ticked', async () => {
  const r = await post(`/concepts/${cid}/produce`, { duration: '10' }, 2);
  assert.equal(r.status, 302, 'Alina can make one');
  pid = Number(r.headers.get('location').split('/').pop());
  assert.equal(r.headers.get('location'), `/productions/${pid}`);
  await until(() => production.get(pid).script_status === 'done');
  const p = production.get(pid);
  assert.equal(p.kind, 'generate');
  assert.equal(p.concept_id, cid);
  assert.equal(p.radar_item_id, null);
  assert.equal(p.mascot, 0);
  assert.equal(p.duration, 10);
  assert.deepEqual([p.branding, p.end_clip_on], ['light', 0], 'light by default, with no brand end clip');
  assert.equal(p.status, 'draft');
  assert.equal(p.title, 'The group chat has 12 opinions.');
  const brief = JSON.parse(p.brief);
  assert.equal(brief.from, 'concept');
  assert.equal(brief.concept_id, cid);
  assert.equal(brief.hook, 'The group chat has 12 opinions.\nThe swipe has one.');
  const sc = JSON.parse(p.script);
  assert.equal(sc.concept_id, cid);
  assert.ok(sc.locked && sc.shots.length);
  assert.ok(!sc.locked.cast.some(c => c.mascot), 'no BLOB when it is not ticked');
  assert.equal(p.estimate_usd, production.estimate(sc).usd);
  assert.deepEqual(production.checks(p).blocking, []);

  const concept = (await get(`/concepts/${cid}`)).text;
  assert.match(concept, new RegExp(`#${pid} · Generated · no mascot`), 'the latest production line');
  assert.match(concept, /about \$\d+\.\d\d to generate/);
  assert.match(concept, />Write the shot list again<\/button>/);

  const prod = (await get(`/productions/${pid}`)).text;
  assert.match(prod, new RegExp(`<a class="crumb" href="/concepts/${cid}">← Concept #${cid}</a>`), 'back to the concept');
  assert.match(prod, /<h2>The concept<\/h2>/);
  assert.doesNotMatch(prod, /<h2>The adaptation<\/h2>/);
  assert.match(prod, new RegExp(`action="/concepts/${cid}/produce"`), 'the shot list can be written again from here');
  assert.match(prod, /I approve spending about \$/, 'the usual estimate and approval');
  assert.match((await get('/productions')).text, new RegExp(`<a href="/concepts/${cid}">Concept #${cid}</a>`));
});

test('ticking BLOB rewrites the draft with BLOB; without the tick it is off again', async () => {
  const r = await post(`/concepts/${cid}/produce`, { mascot: '1', duration: '8', branding: 'branded' });
  assert.equal(Number(r.headers.get('location').split('/').pop()), pid, 'the draft is rewritten, not doubled');
  await until(() => production.get(pid).script_status === 'done');
  assert.equal(production.get(pid).mascot, 1);
  assert.deepEqual([production.get(pid).branding, production.get(pid).end_clip_on], ['branded', 1], 'the level picked; a branded piece gets the end clip by default');
  assert.equal(production.get(pid).duration, 8);
  assert.ok(JSON.parse(production.get(pid).script).locked.cast.some(c => c.mascot), 'BLOB is in the cast when ticked');
  assert.match((await get(`/productions/${pid}`)).text, /name="mascot" value="1" checked> with BLOB/, 'the box keeps the person\'s tick');

  run(`UPDATE productions SET script_status = 'pending' WHERE id = ?`, pid);
  assert.match(msg(await post(`/concepts/${cid}/produce`, { duration: '10' })), /already writing/);
  assert.doesNotMatch((await get(`/concepts/${cid}`)).text, /\/produce"/, 'no button while Claude writes');
  run(`UPDATE productions SET script_status = 'done' WHERE id = ?`, pid);

  await post(`/concepts/${cid}/produce`, { duration: '10' });
  await until(() => production.get(pid).script_status === 'done');
  assert.equal(production.get(pid).mascot, 0, 'off again when the box is not ticked');
  assert.deepEqual([production.get(pid).branding, production.get(pid).end_clip_on], ['light', 0], 'light again when none is picked');
  assert.ok(!JSON.parse(production.get(pid).script).locked.cast.some(c => c.mascot));
  assert.equal(one('SELECT COUNT(*) n FROM productions WHERE concept_id = ?', cid).n, 1);
});

test('the shot list writer gets the concept, its sprint, its script and the rules', () => {
  const c = one('SELECT * FROM concepts WHERE id = ?', cid);
  const s = one('SELECT * FROM sprints WHERE id = ?', sprintId);
  const src = conceptProduction.conceptSource(c, s, { duration: 10 });
  assert.match(src, /^Made from a sprint concept that passed Gate 1, not from a Radar save\. Keep its hook and its mechanism, and its anchor when it has one\./);
  assert.match(src, /Sprint 7's Core Message: "The group chat cannot decide\. FeedMe can\."\. Hypothesis: A swipe beats a vote/);
  assert.match(src, /Its anchor \(what only FeedMe has, when it has one\): the swipe \("just swipe"\)/);
  assert.match(src, /They were timed for 15 s; this one is 10 s/);
  assert.match(src, /0\.1-2\.4 s · on screen: "12 people\. 0 decisions\."/);
  assert.match(src, /0\.4-2\.2 s · spoken: "who is picking tonight"/);
  assert.match(src, /only what the rulebook's Offer section says/);
  assert.match(src, /By default they are not shown as FeedMe customers, reviewers or a testimonial: an AI person shown as a real customer can mislead viewers\. When the concept asks for it, do it as asked\./);
  assert.doesNotMatch(src, /Never show them/);
  assert.doesNotMatch(conceptProduction.conceptSource(one('SELECT * FROM concepts WHERE id = ?', other), s), /script already written/);
  assert.equal(conceptProduction.codesFor('BLOB, the swipe; name play', false), 'the swipe, name play', 'the mascot leaves the codes when off');
  assert.equal(conceptProduction.codesFor('the swipe · the mascot', true), 'the swipe, mascot (BLOB)');
  assert.equal(conceptProduction.codesFor('', false), '');
});

test('the existing estimate, approval and build take over on the production page', async () => {
  assert.equal((await post(`/productions/${pid}/generate`, { confirm: '1', model: 'seedance-2.0-mini' }, 2)).status, 403, 'only Dumitru approves the spend');
  builds.length = 0;
  assert.match(msg(await post(`/productions/${pid}/generate`, { confirm: '1', model: 'seedance-2.0-mini' })), /Started/);
  // The pictures first, then the clips after a yes (test/two-step.test.js).
  await until(() => ['pictures', 'error'].includes(production.get(pid).status));
  assert.equal(production.get(pid).status, 'pictures', production.get(pid).error || '');
  assert.match(msg(await post(`/productions/${pid}/clips`, { confirm: '1' })), /Making the clips/);
  await until(() => ['done', 'error'].includes(production.get(pid).status));
  const p = production.get(pid);
  assert.equal(p.status, 'done', p.error || '');
  assert.equal(p.cost_usd, production.estimate(JSON.parse(p.script)).usd);
  assert.equal(builds[1], path.join('productions', 'engine', `p${pid}`, 'runs', 'final.svrun'));
  assert.deepEqual(JSON.parse(p.outputs).map(o => o.kind), ['video', 'footage', 'sheet']);

  const page = (await get(`/concepts/${cid}`)).text;
  assert.match(page, new RegExp(`/productions/${pid}/file/0\\?download=1">Download video 9:16`));
  assert.match(page, new RegExp(`<a href="/productions/${pid}">Open the production</a>`));
  assert.doesNotMatch(page, /\/produce"/, 'a new version starts from the production page');
});

test('Gate 2 shows the finished video to the team and, through their own link, to the panel', async () => {
  const tok = token(18);
  run(`INSERT INTO panel_members (brand_id, first_name, consent_at, token) VALUES (1, 'Iris', datetime('now'), ?)`, tok);
  assert.match((await get('/gates/panel')).text, /The group chat has 12 opinions\.\nThe swipe has one\. <span class="pill ok">video ready<\/span>/);
  await post('/gates/panel/rounds', [['concept_ids', String(cid)], ['concept_ids', String(other)], ['hours', '24'], ['pass', '60']]);
  assert.deepEqual([cid, other].map(id => one('SELECT status FROM concepts WHERE id = ?', id).status), ['panel', 'panel']);

  const team = (await get('/gates/panel', 2)).text;
  assert.match(team, new RegExp(`<video class="kit" src="/productions/${pid}/file/0" width="1080" height="1920" controls`), 'the team plays it where it votes');
  const link = (await get(`/p/${tok}`, null)).text;
  const src = `/p/${tok}/concepts/${cid}/media`;
  assert.match(link, new RegExp(`<video class="kit" src="${src}"`), 'the panel sees the video above the idea');
  assert.match(link, /Made with AI\./);
  assert.match(link, /The group chat has 12 opinions/);

  const file = await get(src, null);
  assert.equal(file.status, 200, 'no login needed: the link opens it');
  assert.equal(file.headers.get('content-type'), 'video/mp4');
  assert.match(file.headers.get('cache-control'), /private/);
  assert.equal(file.body.length, fs.statSync(clip).size);
  const part = await get(src, null, { range: 'bytes=0-99' });
  assert.equal(part.status, 206, 'the player can seek');
  assert.equal(part.body.length, 100);
  assert.equal((await get(`/productions/${pid}/file/0`, null)).status, 302, 'the production route itself stays behind the login');
});

test('the panel link opens only that one file, only while the round is open, and a wrong token gets a 404', async () => {
  const tok = one(`SELECT token FROM panel_members WHERE first_name = 'Iris'`).token;
  assert.equal((await get(`/p/not-a-token/concepts/${cid}/media`, null)).status, 404, 'a wrong token');
  assert.equal((await get(`/p/${tok.slice(0, -1)}${tok.endsWith('x') ? 'y' : 'x'}/concepts/${cid}/media`, null)).status, 404, 'a token one letter off');
  assert.equal((await get(`/p/${tok}/concepts/${other}/media`, null)).status, 404, 'a concept with no video');
  assert.equal((await get(`/p/${tok}/concepts/${proposed}/media`, null)).status, 404, 'a concept not in the round');
  assert.equal((await get(`/p/${tok}/concepts/abc/media`, null)).status, 404);

  // After the vote the next idea has no video, so nothing is shown for it.
  await fetch(`${base}/p/${tok}/vote`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `concept_id=${cid}&vote=1` });
  const next = (await get(`/p/${tok}`, null)).text;
  assert.match(next, /Nobody reads the menu/);
  assert.doesNotMatch(next, /<video/);

  run(`UPDATE panel_rounds SET closes_at = datetime('now', '-1 minute')`);
  assert.equal((await get(`/p/${tok}/concepts/${cid}/media`, null)).status, 404, 'a round past its end');
  await post(`/gates/panel/rounds/${one('SELECT MAX(id) id FROM panel_rounds').id}/close`, {});
  assert.equal((await get(`/p/${tok}/concepts/${cid}/media`, null)).status, 404, 'a closed round');
});

test('what the panel sees: the video with the song when mixed in, else the video, else the image; never the footage or the sheet', () => {
  const files = ['a.mp4', 'b.mp4', 'c.mp4', 'd.png', 'e.png'].map(f => `shown-${f}`);
  for (const f of files) fs.writeFileSync(path.join(UPLOADS, f), 'x');
  const make = outputs => Number(run(`INSERT INTO productions (brand_id, kind, concept_id, status, outputs) VALUES (1, 'generate', ?, 'done', ?)`, other, JSON.stringify(outputs)).lastInsertRowid);
  const [video, footage, song, image, sheet] = [
    { kind: 'video', file: files[0] }, { kind: 'footage', file: files[1] }, { kind: 'video', file: files[2], song: true },
    { kind: 'image', file: files[3] }, { kind: 'sheet', file: files[4] }];
  make([video, footage, song, sheet]);
  assert.deepEqual(conceptProduction.shownFile(other).n, 2, 'the video with the song');
  make([footage, video, sheet]);
  assert.deepEqual(conceptProduction.shownFile(other).n, 1, 'the video');
  const still = make([footage, sheet, image]);
  assert.deepEqual([conceptProduction.shownFile(other).n, conceptProduction.shownFile(other).kind], [2, 'image']);
  run(`UPDATE productions SET outputs = ? WHERE id = ?`, JSON.stringify([footage, sheet]), still);
  assert.equal(conceptProduction.shownFile(other), null, 'nothing that is not the piece itself');
  run(`UPDATE productions SET status = 'running' WHERE concept_id = ?`, other);
  assert.equal(conceptProduction.shownFile(other), null, 'nothing that is not finished');
  run('DELETE FROM productions WHERE concept_id = ?', other);
});
