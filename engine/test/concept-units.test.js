// A sprint concept's content unit (lib/concept-production.js conceptUnit, routes/units.js /units/c<id>), Gate 2 waiting
// for a concept's video (routes/gates.js, decided by Dumitru on 5 Oct 2026), and account studies analysed without
// adaptations (lib/claude.js analyzeRadarItem, lib/jobs.js). Productions are added as rows, as their steps add them.
// Claude runs in demo mode, and in real mode with a fake answer where the prompt is read. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-concept-units-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, CLAUDE_RETRY_MS: '5' });

const conceptProduction = await import('../lib/concept-production.js');
const ads = await import('../lib/ads.js');
const jobs = await import('../lib/jobs.js');
const claude = await import('../lib/claude.js');
const config = await import('../lib/config.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
// The prompts read the brand context: brand 1's imported kit (scripts/brand1-kit.js).
await (async () => { const { db } = await import('../lib/db.js'); const { importKit } = await import('../lib/brand-kit-store.js'); const { BRAND1_KIT } = await import('../scripts/brand1-kit.js'); importKit(db, 1, BRAND1_KIT, { mode: 'replace' }); })();

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => { const r = await fetch(base + u, { redirect: 'manual', headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(body).toString() });
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const prod = cols => {
  const keys = Object.keys(cols);
  return Number(run(`INSERT INTO productions (brand_id, ${keys.join(', ')}) VALUES (1, ${keys.map(() => '?').join(', ')})`, ...Object.values(cols)).lastInsertRowid);
};
const qa = status => JSON.stringify({ videos: { 'v.mp4': { label: 'Video 9:16', status, checks: [] } } });
const status = id => one('SELECT status FROM concepts WHERE id = ?', id).status;

const sprintId = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (1, 9, 'The group chat cannot decide. FeedMe can.')`).lastInsertRowid);
run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (1, ?, 1, 'share_rate', 0.2, 1000, 'stop', 'organic')`, sprintId);
const concept = (st, hook) => Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, source, status, anchor, anchor_words)
  VALUES (1, ?, 'Group chat chaos', ?, 'the chat argues, the swipe decides', 'POV skit', 'demo', ?, 'the swipe', 'just swipe')`, sprintId, hook, st).lastInsertRowid);

test('a concept with productions is a content unit: its pieces, their variants and the showcase', async () => {
  const cid = concept('panel_ok', 'The group chat has 12 opinions.\nThe swipe has one.');
  const empty = concept('brand_ok', 'Nothing made from it');
  const brief = JSON.stringify({ from: 'concept', concept_id: cid, hook: 'The group chat has 12 opinions.', anchor: 'the swipe', anchor_words: 'just swipe' });
  const root = prod({ kind: 'generate', concept_id: cid, title: 'The group chat has 12 opinions.', brief, status: 'done', script_status: 'done', duration: 10,
    script: JSON.stringify({ hook: '12 opinions. 1 swipe.', caption: 'the chat never decides', cta: 'Stop scrolling. Just eat.' }),
    outputs: JSON.stringify([{ kind: 'video', file: 'c1.mp4', label: 'Video 9:16' }]), qa: qa('pass') });
  // A variant keeps only its parent_id, as lib/production.js createVariants makes it; a variant of a variant too.
  const v1 = prod({ kind: 'variant', parent_id: root, brief, variant_axis: 'tone', variant_note: 'deadpan instead of hype', title: 'Deadpan cut', status: 'done',
    outputs: JSON.stringify([{ kind: 'video', file: 'c2.mp4', label: 'Video 9:16' }]), qa: qa('warn') });
  const v2 = prod({ kind: 'variant', parent_id: v1, brief, variant_axis: 'caption', title: 'Caption variant', status: 'draft', script_status: 'done' });
  const radar = Number(run(`INSERT INTO radar_items (brand_id, url, why, signal) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'us', 'save')`).lastInsertRowid);
  const radarPiece = prod({ kind: 'generate', radar_item_id: radar, adaptation: 0, title: 'From the Radar', status: 'draft' });

  const u = conceptProduction.conceptUnit(cid);
  assert.equal(u.id, `c${cid}`);
  assert.deepEqual(u.pieces.map(x => x.id), [v2, v1, root], 'the variants come with it, found through parent_id');
  assert.equal(u.families.length, 1);
  assert.deepEqual(u.families[0].variants.map(x => x.id), [v1, v2]);
  assert.deepEqual(u.pieces.find(x => x.id === root).anchor, { anchor: 'the swipe', anchor_words: 'just swipe' }, 'the anchor comes from the concept');
  assert.deepEqual(ads.showcase(u).map(x => x.id), [root, v1], 'only finished pieces, best checks first');
  assert.deepEqual(conceptProduction.conceptUnit(empty).pieces, []);
  assert.equal(conceptProduction.conceptUnit(99999), null);
  assert.ok(!ads.unit(radar).pieces.some(x => [root, v1, v2].includes(x.id)), "a Radar save's unit keeps to its own pieces");
  assert.deepEqual(conceptProduction.conceptUnits().map(x => [x.id, x.pieces, x.variants, x.finished]), [[cid, 3, 2, 2]], 'only concepts with productions');

  // Ideas (routes/ideas.js) lists the saves; the sprint concepts with pieces fold under "From the tests".
  const list = (await get('/ideas')).text;
  assert.match(list, /<summary>From the tests · 1<\/summary>/);
  assert.match(list, new RegExp(`href="/units/c${cid}"`));
  assert.match(list, /sprint 9 · 3 pieces/);
  assert.match(list, new RegExp(`href="/ideas/${radar}"`));
  assert.doesNotMatch(list, new RegExp(`href="/units/c${empty}"`));

  const page = await get(`/units/c${cid}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /<h2>The concept<\/h2>/);
  assert.match(page.text, /A sprint 9 concept \(passed the panel\): 3 pieces\./);
  assert.match(page.text, /Sprint 9<\/a>: &quot;The group chat cannot decide\. FeedMe can\.&quot;/);
  assert.match(page.text, /<dt>Anchor<\/dt><dd>the swipe \(&quot;just swipe&quot;\)/);
  for (const id of [root, v1, v2]) assert.match(page.text, new RegExp(`id="piece-${id}"`));
  assert.doesNotMatch(page.text, new RegExp(`id="piece-${radarPiece}"`));
  assert.match(page.text, new RegExp(`Variant · tone of <a href="#piece-${root}">#${root}</a>`));
  assert.match(page.text, new RegExp(`<input type="hidden" name="back" value="/units/c${cid}#piece-${root}">`), 'the 4:5 and 1:1 button comes back here');
  assert.doesNotMatch(page.text, /action="\/units\/c\d+\/ads"/, 'no ad suggestions for a concept yet');
  assert.match(page.text, /ad suggestions are written in the content unit of a Radar save/);
  assert.match(page.text, new RegExp(`href="/units/c${cid}\\?view=showcase"`));

  const show = (await get(`/units/c${cid}?view=showcase`)).text;
  assert.match(show, /From a sprint 9 concept: "The group chat has 12 opinions\.\nThe swipe has one\." <a href="\/concepts\/\d+">See the concept<\/a>/);
  assert.match(show, new RegExp(`id="piece-${root}"[\\s\\S]*id="piece-${v1}"`));
  assert.doesNotMatch(show, new RegExp(`id="piece-${v2}"`), 'the unfinished variant is not shown');
  assert.match(show, new RegExp(`<a class="crumb" href="/units/c${cid}">`));

  assert.equal((await get('/units/c99999')).status, 404);
  assert.equal((await get('/units/cx')).status, 404);
  assert.match((await get(`/concepts/${cid}`)).text, new RegExp(`<a href="/units/c${cid}">Its content unit</a>`), 'the concept page links to it');
  // The reframe form sends the person back to the concept's unit (routes/statics.js local).
  const r = await post(`/productions/${root}/reframe`, { mode: 'blur', back: `/units/c${cid}#piece-${root}` });
  assert.match(r.headers.get('location'), new RegExp(`^/units/c${cid}\\?(ok|err)=.*#piece-${root}$`));
});

test('Gate 2 waits for the video: a concept whose video is being made cannot join a round', async () => {
  const waiting = concept('brand_ok', 'Waiting for its video');
  const free = concept('brand_ok', 'No video at all');
  const p = prod({ kind: 'generate', concept_id: waiting, title: 'Waiting', status: 'draft', script_status: 'pending' });
  const set = (st, script, extra = '') => run(`UPDATE productions SET status = ?, script_status = ?, build_id = ?, error = ? WHERE id = ?`,
    st, script, extra ? 'bld_1' : null, extra || null, p);
  for (const [st, script, extra] of [['draft', 'pending'], ['draft', 'done'], ['running', 'done'], ['writing', 'done'],
    ['error', 'done', 'Still running after 30 minutes. Hypit may still finish build bld_1: pick it up again later.']]) {
    set(st, script, extra);
    assert.equal(conceptProduction.videoInProduction(waiting)?.id, p, `${st} with the shot list ${script} is in production`);
  }
  for (const [st, script] of [['draft', 'error'], ['error', 'done'], ['done', 'done']]) {
    set(st, script);
    assert.equal(conceptProduction.videoInProduction(waiting), null, `${st} with the shot list ${script} is not`);
  }
  assert.equal(conceptProduction.videoInProduction(free), null, 'no production: allowed, as before');

  set('running', 'done');
  const form = (await get('/gates/panel')).text;
  assert.match(form, new RegExp(`value="${waiting}" disabled> <span>S9 · Waiting for its video <a class="pill warn" href="/productions/${p}">video in production</a>`));
  assert.match(form, new RegExp(`value="${free}" checked> <span>S9 · No video at all</span>`));
  assert.match(form, /joins a round once the video is finished/);

  assert.match(msg(await post('/gates/panel/rounds', { concept_ids: String(waiting) })), /Its video is still being made/);
  assert.equal(status(waiting), 'brand_ok');
  const r = await post('/gates/panel/rounds', [['concept_ids', String(waiting)], ['concept_ids', String(free)]]);
  assert.match(msg(r), /The round is open\..* One concept waits for its video\./);
  assert.deepEqual([status(waiting), status(free)], ['brand_ok', 'panel'], 'the waiting one stays in the queue');

  set('done', 'done');
  assert.match((await get('/gates/panel')).text, new RegExp(`value="${waiting}" checked>`), 'once finished it can go');
  await post('/gates/panel/rounds', { concept_ids: String(waiting) });
  assert.equal(status(waiting), 'panel');
});

test('an account study gets its analysis without the four parts; a curator save gets them; neither gets adaptations', async () => {
  const add = signal => Number(run(`INSERT INTO radar_items (brand_id, url, platform, territory, why, signal) VALUES (1, ?, 'tiktok', 'Group chat chaos', ?, ?)`,
    `https://www.tiktok.com/@acct/video/${Math.floor(Math.random() * 1e12)}`, signal === 'study' ? 'Account study: @acct' : 'the group chat never decides', signal).lastInsertRowid);
  const saveId = add('save');
  const studyId = add('study');
  await jobs.analyzeRadar(saveId);
  await jobs.analyzeRadar(studyId);
  const [saved, studied] = [saveId, studyId].map(id => JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis));
  assert.deepEqual(saved.adaptations, [], 'the team adapts a save part by part: the analysis writes none');
  assert.ok(saved.parts?.style, 'a curator save gets its four parts');
  assert.deepEqual(studied.adaptations, [], 'a study gets none');
  assert.equal(studied.parts, null, 'nor its parts: it is read for its format only');
  assert.ok(studied.format_name && studied.structure.length && studied.anatomy?.labels, 'the rest of the analysis stays');
  assert.equal(one('SELECT analysis_status s FROM radar_items WHERE id = ?', studyId).s, 'done');
  assert.doesNotMatch((await get(`/radar/${studyId}`)).text, /FeedMe adaptations/);

  // In real mode the study's prompt asks for none, and any Claude writes anyway are dropped.
  const realFetch = globalThis.fetch;
  const prompts = [];
  globalThis.fetch = async (url, opts) => {
    const c = JSON.parse(opts.body).messages[0].content;
    prompts.push(typeof c === 'string' ? c : c.map(x => x.text || '').join(''));
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ format_name: 'The calm flex', fit_score: 4,
      structure: [{ t: '0-2s', block: 'hook', what: 'w', job: 'j' }], adaptations: [{ title: 'A', hook: 'h', beats: 'b', why: 'w' }] }) }], stop_reason: 'end_turn' }), { status: 200 });
  };
  const was = { key: config.config.claude.apiKey, mode: config.modes.claude };
  config.config.claude.apiKey = 'sk-test'; config.modes.claude = 'real';
  try {
    const study = await claude.analyzeRadarItem({ url: 'u', why: 'Account study: @acct', signal: 'study' }, '-', null, []);
    const save = await claude.analyzeRadarItem({ url: 'u', why: 'w', signal: 'save' }, '-', null, []);
    assert.deepEqual(study.adaptations, []);
    assert.equal(study.format_name, 'The calm flex');
    assert.deepEqual(save.adaptations, [], 'any Claude writes anyway are dropped');
    assert.match(prompts[0], /from an account the team studies, not saved by the curator/);
    assert.doesNotMatch(prompts[0], /parts \(the original read in the four parts/);
    assert.match(prompts[1], /saved by the brand's curator/);
    assert.match(prompts[1], /parts \(the original read in the four parts the team adapts one by one/);
    for (const p of prompts) assert.doesNotMatch(p, /FeedMe versions|adaptations \(/, 'the analysis asks for no adaptations');
  } finally { globalThis.fetch = realFetch; config.config.claude.apiKey = was.key; config.modes.claude = was.mode; }
});
