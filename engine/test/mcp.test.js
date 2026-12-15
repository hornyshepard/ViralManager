// The Vetto MCP (tools/vetto-mcp/server.mjs) end to end, 30 Nov 2026: every tool through the MCP server, against a
// real engine on a free port, the way an outside developer (Toqan) would use it. Also: one version everywhere, the keys
// a new brand gets, the key's own cap, and the two rate fences by the visitor's address and by key.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-mcp-'));
// ENGINE_TRUST_PROXY=1 as in the image (Dockerfile): the Worker is the one hop, and it sets X-Forwarded-For from
// CF-Connecting-IP (cloudflare/src/engine-fetch.js forwarded()).
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', ENGINE_TRUST_PROXY: '1' });

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');
const scans = await import('../lib/brand-scan.js');
const writer = await import('../lib/prompts/stage.js');
const strategyWriter = await import('../lib/prompts/strategy.js');
const goalsLib = await import('../lib/goals.js');
const lens = await import('../lib/lens-api.js');
const mediaGen = await import('../lib/media-gen.js');
const auth = await import('../lib/auth.js');
const { clearLimits } = await import('../lib/ratelimit.js');
beforeEach(clearLimits);   // the fence of 120 calls a minute per key counts per test, not per file
const { promisify } = await import('node:util');
const require_execFile = (await import('node:child_process')).execFile;
const execFile = promisify((await import('node:child_process')).execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MCP_DIR = path.join(HERE, '..', '..', 'tools', 'vetto-mcp');
const MCP = path.join(MCP_DIR, 'server.mjs');
const KEYS_FILE = path.join(dir, 'vetto-keys.json');

// No scan reaches the web: the collector answers with one ad.
scans.setRunner(async (input, opts) => {
  opts.onStage?.('website', 'start');
  opts.onStage?.('website', 'done');
  return { input, channels: [], content: [{ id: 'c1', platform: 'meta_ads', kind: 'ad', url: 'https://www.facebook.com/ads/library/?id=7', title: 'Two pizzas, one price', status: 'active', metrics: { runningDays: 40 } }] };
});

let server, base, key, nikolasKey;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  // someone outside the team: a member (not an admin) who owns a brand
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Nikolas', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  nikolasKey = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'owner', ?)`, uid, nikolasKey);
});
after(() => { server.close(); scans.setRunner(null); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, { method = 'GET', body, auth = key, ip } = {}) => fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
  headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}) },
  body: body ? JSON.stringify(body) : undefined });

// One MCP server as a child process, talking JSON-RPC over stdio.
function mcp(env, onRequest) {
  const child = spawn(process.execPath, [MCP], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS_FILE: KEYS_FILE, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const seen = new Map(), requests = [];   // requests: what the server asked the client (elicitation)
  let buf = '', wake = null, n = 0;
  child.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) { const m = JSON.parse(line); if (m.method) { requests.push(m); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: onRequest?.(m) })}\n`); } else seen.set(m.id, m); } }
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
  // a tool: its parsed answer, or throws with its error text
  const tool = async (name, args = {}) => {
    const r = (await ask('tools/call', { name, arguments: args })).result;
    const text = r.content[0].text;
    if (r.isError) throw Object.assign(new Error(text), { tool: name });
    return JSON.parse(text);
  };
  return { ask, tool, requests, raw: async (name, args = {}) => (await ask('tools/call', { name, arguments: args })).result, close: () => child.kill() };
}

// Lens data for one brand, as the radar scan, the analysis and a tension run write it, plus another brand's rows that must
// never show: a trend video, a save, and a tension that names that save's id.
function seedLens(brandId) {
  const now = Math.floor(Date.now() / 1000), DAY = 86400;
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('lens-other', 'Other')`).lastInsertRowid);
  const analysis = (hook, why) => JSON.stringify({ format_name: 'Kitchen POV', hook: { verbal: hook, why }, structure: [{ t: '0-2s', block: 'hook', what: 'a pan', job: 'stop the scroll' }],
    anatomy: { version: 'radar-anatomy-v2', labels: { hook_type: { value: 'curiosity', confidence: 0.9 } } } });
  const pack = views => JSON.stringify({ stats: { views, share_rate: 0.01, upload_date: '20261001' }, creator: { outlier: views / 1000 } });
  const save = (b, n) => Number(run(`INSERT INTO radar_items (brand_id, url, author_name, author_url, analysis, analysis_status, pack, platform) VALUES (?, ?, 'chef', 'https://www.tiktok.com/@chef', ?, 'done', ?, 'tiktok')`,
    b, `https://www.tiktok.com/@chef/video/${n}`, analysis(`Hook ${n}`, 'The gap closes at the end'), pack(n * 1000)).lastInsertRowid);
  const saves = [save(brandId, 11), save(brandId, 12)];
  const foreign = save(other, 13);
  const video = (b, id, author, followers, plays) => {
    run(`INSERT INTO trend_videos (brand_id, id, author, followers, "desc", hashtags, created_at, share_url, first_term, first_seen) VALUES (?, ?, ?, ?, 'cooking', '[]', ?, ?, 'quick dinner', ?)`,
      b, id, author, followers, now - 2 * DAY, `https://www.tiktok.com/@${author}/video/${id}`, now - DAY);
    run('INSERT INTO trend_snapshots (brand_id, video_id, plays, followers, taken_at) VALUES (?, ?, ?, ?, ?)', b, id, plays, followers, now - DAY);
  };
  video(brandId, '1', 'big', 1e6, 2e6);      // 2 plays per follower
  video(brandId, '2', 'small', 1e4, 1e5);    // 10 plays per follower: first
  video(other, '3', 'theirs', 1e3, 1e7);
  const runId = Number(run(`INSERT INTO tension_runs (brand_id, status) VALUES (?, 'done')`, brandId).lastInsertRowid);
  run('INSERT INTO tensions (brand_id, run_id, label, summary, item_ids, strength) VALUES (?, ?, ?, ?, ?, 3)', brandId, runId, 'No time to cook', 'Weeknights', JSON.stringify([...saves, foreign]));
  return { saves, foreign, other };
}

test('one version: the server, its package.json and the README say the same', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(MCP_DIR, 'package.json'), 'utf8'));
  const readme = fs.readFileSync(path.join(MCP_DIR, 'README.md'), 'utf8');
  const s = mcp({ VETTO_KEYS: `feedme=${key}` });
  try {
    const init = await s.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.serverInfo.version, pkg.version);
    assert.match(readme, new RegExp(`version ${pkg.version.replace(/\./g, '\\.')}`), 'the README names the version');
    assert.doesNotMatch(readme, /\/Users\//, 'the README has no path of one machine');
  } finally { s.close(); }
});

test('every tool through the MCP server, in the order a test runs', async () => {
  const s = mcp({ VETTO_KEYS: `feedme=${key}` });
  const used = new Set();
  const t = (name, args) => { used.add(name); return s.tool(name, args); };
  try {
    await s.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    const listed = (await s.ask('tools/list', {})).result.tools;
    const names = listed.map(x => x.name);
    assert.equal(names.length, 97);   // + vetto_rules and vetto_set_rule (the brand's own rules, Dec 2026); + vetto_brand (break #4, Dec 2026); + vetto_piece_pictures and vetto_reference_upload (kept pictures go up); + the four Figma job tools (route A, 14 Dec 2026); + the five plan tools (Start 8: vetto_plan, _edit, _change, _run, _answer); + vetto_generate and vetto_generation (the platform pays, 10 Dec 2026); + vetto_read_post (Radar ask-first, 10 Dec 2026); + vetto_keep (Start PR 4); + vetto_piece_check (P4, 10 Dec 2026); + vetto_coverage_score and the two strategies tools (PR 6, 10 Dec 2026); + 3 coverage tools; design_save_mock went on 9 Dec 2026 (no web pages yet); + 3 outreach tools; + the two brief tools; + the reference picker's two; + vetto_route; + the taste game's two; + vetto_bakeoff
    // the router's task kinds are the same in the MCP and the engine (lib/router.js)
    assert.deepEqual(listed.find(x => x.name === 'vetto_route').inputSchema.properties.task.enum, (await import('../lib/router.js')).KINDS);
    // "by hand" is listed wherever "hand" is, so a strict client sends it (phase 6, fix F2)
    const schemaOf = n => listed.find(x => x.name === n).inputSchema.properties;
    for (const [tool, field] of [['vetto_new_piece', 'made_in'], ['vetto_pieces', 'made_in'], ['vetto_piece_post', 'source']]) {
      assert.ok(schemaOf(tool)[field].enum.includes('hand') && schemaOf(tool)[field].enum.includes('by hand'), `${tool} ${field}`);
    }

    // who and where
    const [b] = await t('vetto_brands');
    assert.equal(b.you.role, 'owner');
    assert.equal(b.you.key_cap, null, 'a team key has no cap of its own');
    let ins = await t('vetto_insights', {});
    assert.ok(Array.isArray(ins.insights));
    let file = await t('vetto_test_file', {});
    assert.equal(file.first_open_stage.stage, 'research');
    // the almanac: six chapters, read first (phase 3, PR G)
    used.add('vetto_brand');   // its own test below, with its own key: one more call here passes the fence of 120 a minute per key
    const alm = await t('vetto_almanac', {});
    assert.equal(alm.chapters.length, 6);
    assert.match(alm.rule, /Read here first/);
    assert.ok(Array.isArray((await t('vetto_almanac', { q: 'goals' })).cards));

    // the talk before a plan (lib/talk.js, 8 Dec 2026): ask first, ways, the plan only after the pick
    let talked = await t('vetto_talk', { text: 'make me a website' });
    assert.equal(talked.talk.kind, 'cannot');
    talked = await t('vetto_talk', { text: 'Carousels', talk: talked.talk.id });
    assert.equal(talked.talk.status, 'ready');
    const picked = await t('vetto_pick_way', { talk: talked.talk.id, way: talked.talk.ways[0].key });
    assert.equal(picked.talk.status, 'made');
    assert.match(picked.flow.path, /^\/flows\/\d+$/);
    // the plan once drawn, from the chat (Start 8): seen, changed in words (a before/after, then the yes), by parts, run, answered.
    // Through an editor's own key and server, so this test stays under one key's 120 calls a minute.
    const pkk = token(), puid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Plans', 'member', ?)`, token()).lastInsertRowid);
    run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', ?)`, puid, pkk);
    const ps = mcp({ VETTO_KEYS: `feedme=${pkk}` });
    const pl = (name, args) => { used.add(name); return ps.tool(name, args); };
    try {
      await ps.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
      const drawn = await pl('vetto_plan', { plan: picked.flow.id });
      assert.equal(drawn.plan.id, picked.flow.id);
      assert.ok(drawn.can_add.length > 10);
      const before = await pl('vetto_plan_change', { plan: picked.flow.id, text: 'make it 4 statics instead of carousels' });
      assert.equal(before.change.applied, false);
      assert.match(before.vetto_says, /only on their yes/);
      const applied = await pl('vetto_plan_change', { plan: picked.flow.id, text: 'make it 4 statics instead of carousels', confirm: true, base: before.change.base });
      assert.equal(applied.change.applied, true);
      assert.ok(applied.plan.steps.some(x => x.kind === 'make_static'));
      const edited = await pl('vetto_plan_edit', { plan: picked.flow.id, count: 2 });
      assert.equal(edited.plan.count, 2);
      const ran = await pl('vetto_plan_run', { plan: picked.flow.id });
      assert.ok(ran.plan.waiting.length, 'it stops at its first stop');
      const at = ran.plan.steps.find(x => ran.plan.waiting.includes(x.id));
      const answered = await pl('vetto_plan_answer', { plan: picked.flow.id, node: at.id, ...(at.options?.length ? { pick: 0 } : { own: 'People skip breakfast' }), words: 'that one', said_by: 'person' });
      assert.equal(answered.plan.steps.find(x => x.id === at.id).state, 'done', `${at.kind} answered`);
    } finally { ps.close(); }
    // a research ask: the research stage, never "what to make" (toqi on staging, 8 Dec 2026)
    const researched = await t('vetto_talk', { text: 'analyse our product, market, culture of our market and ICPs.' });
    assert.equal(researched.talk.kind, 'research');
    assert.equal(researched.talk.research.href, '/core/test?open=research');
    assert.equal(researched.talk.question, null);
    assert.match(researched.vetto_says, /vetto_method \{ stage: "research" \}/);
    // a picture sent in the talk (lib/attachments.js; read in a turn: test/attachments.test.js)
    const pic = path.join(dir, 'dish.png');
    fs.writeFileSync(pic, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGNQWOAARAwQCgAbjgQBYGw5mAAAAABJRU5ErkJggg==', 'base64'));
    const attached = await t('vetto_attach', { path: pic });
    assert.equal(attached.attachments[0].ref, 'A1');
    assert.equal((await t('vetto_attachments', { talk: attached.talk })).attachments[0].state, 'uploaded');
    // keep (Start PR 4, test/keep.test.js): nothing is kept from a file not read yet
    await assert.rejects(t('vetto_keep', { talk: attached.talk, attachment: 'A1', as: 'reference' }), /not read yet/);
    // reading a post is a yes to its cost (test/radar-ask.test.js): a picture is not a post
    await assert.rejects(t('vetto_read_post', { talk: attached.talk, attachment: 'A1', words: 'yes' }), /not a saved post/);

    // the test file: method, a version, the person's veto, Vetto's own version, the person's yes
    const method = await t('vetto_method', { stage: 'research' });
    assert.ok(method.method.rules.length);
    let saved = await t('vetto_save_stage', { stage: 'research', summary: 'Two rivals', body: { scope: ['brand'], why_scope: 'a shop test', findings: { brand: [{ text: 'Sells pizza', source: 'https://example.com' }] } }, sources: ['https://example.com'] });
    assert.equal(saved.saved.version, 1);
    assert.ok(Array.isArray(saved.vetto_says));
    let d = await t('vetto_decide', { stage: 'research', verdict: 'vetoed', reason: 'Too thin on rivals' });
    assert.equal(d.status ?? d.decided?.status ?? 'vetoed', 'vetoed');
    writer.setWriter(async () => ({ summary: 'Brand and two rivals', body: { scope: ['brand'], why_scope: 'shop', findings: { brand: [{ text: 'Sells pizza', source: 'scan' }] } },
      recommendations: [{ text: 'Read Rival A ads first', why: '12 live ads', rests_on: 'material' }], insights: ['No price on the site'], questions: ['Who are your rivals?'] }));
    try {
      const rec = await t('vetto_recommend', { stage: 'research', ask: 'what do you see?', confirm: true });
      assert.equal(rec.saved.author, 'vetto');
      assert.equal(rec.saved.version, 2);
    } finally { writer.setWriter(null); }
    // a yes to Vetto's own version names the version the person saw (phase 3, PR F)
    await assert.rejects(t('vetto_decide', { stage: 'research', verdict: 'approved' }), /written by Vetto/);
    d = await t('vetto_decide', { stage: 'research', verdict: 'approved', version: 2 });
    const stage = await t('vetto_stage', { stage: 'research' });
    assert.equal(stage.approved.version, 2);
    // the decision log: the veto and the yes, the newest first, as said in the chat (lib/decisions.js)
    const log = (await t('vetto_decisions', { about: ['stage'] })).decisions;
    assert.deepEqual(log.slice(0, 2).map(x => [x.verdict, x.what, x.said_in]), [['yes', 'Research v2', 'chat'], ['no', 'Research v1', 'chat']]);
    const part =await t('vetto_stage', { stage: 'research', part: 'findings' });
    assert.equal(part.findings.brand[0].text, 'Sells pizza');

    // the scan: start, read, a veto on a finding, written again
    let scan = await t('vetto_scan_start', { link: 'pizza.example', name: 'Pizza' });
    await scans.settled(scan.scan.id);
    scan = await t('vetto_scan', { id: scan.scan.id });
    assert.equal(scan.scan.status, 'done');
    const latest = await t('vetto_scan', {});
    assert.equal(latest.latest.id, scan.scan.id);
    const mark = await t('vetto_scan_mark', { id: scan.scan.id, kind: 'item', key: 'https://www.facebook.com/ads/library/?id=7', mark: 'veto' });
    assert.ok(mark.mark);
    const again = await t('vetto_scan_update', { id: scan.scan.id });
    assert.ok(again.scan);

    // the brand's own rules: add one, read them back (the switch, change and remove are tested in test/rules.test.js)
    const rule = await t('vetto_set_rule', { text: 'Never show the logo', kind: 'never', applies_to: 'all' });
    assert.equal(rule.rule.kind, 'never');
    assert.ok((await t('vetto_rules', {})).rules.some(r => r.id === rule.rule.id));

    // links, an experiment with two arms, a day each, the call, the scoreboard
    const link = await t('vetto_make_link', { code: 'pz_bio', label: 'Bio', kind: 'bio', target: 'https://example.com/pizza' });
    assert.match(link.link.url, /\/go\/pz_bio$/);
    const ls = await t('vetto_links', {});
    assert.ok(ls.links.some(l => l.code === 'pz_bio'));
    // outreach: a list with its key messages and the pitch's link, two people, one written to; Vetto sends nothing
    const ol = (await t('vetto_outreach_list', { name: 'Opening, food press', messages: ['Opens 7 March in Lisbon', 'Every pizza under 12 euros'], link_code: 'pz_bio' })).list;
    assert.equal(ol.messages[0].main, true);
    const added = await t('vetto_outreach_people', { list: ol.id, people: [{ name: 'Ana', outlet: 'Time Out', tier: 1 }, { name: 'Rui', outlet: 'Blog' , tier: 3 }] });
    assert.equal(added.added.length, 2);
    const wrote = (await t('vetto_outreach_people', { person: added.added[0].id, state: 'written' })).person;
    assert.equal(wrote.state, 'written');
    assert.ok(wrote.written_on);
    const renamed = (await t('vetto_outreach_list', { list: ol.id, name: 'Opening week, food press' })).list;
    assert.equal(renamed.name, 'Opening week, food press');
    const ors = await t('vetto_outreach', {});
    assert.equal(ors.lists.find(x => x.id === ol.id).counts.written, 1);
    // coverage: what is searched, a pasted article (a mention), the person's no on it, the list read back (no collect: free but online)
    const cs = (await t('vetto_coverage_search', { terms: ['Pizza Place'], competitors: ['Other Pizza'] })).settings;
    assert.deepEqual(cs.competitors, ['Other Pizza']);
    const ci = (await t('vetto_coverage_add', { url: 'https://example.com/news/pizza-place-opens', title: 'Pizza Place opens', outlet: 'Example News' })).item;
    assert.equal(ci.mention, true);
    assert.equal((await t('vetto_coverage_add', { item: ci.id, keep: 'no' })).item.checked, 'no');
    const cov = await t('vetto_coverage', { show: 'off' });
    assert.ok(cov.items.some(i => i.id === ci.id));
    assert.match(cov.not_searched, /Instagram/);
    // pull-through: read only without confirm (the estimate; nothing paid)
    const sc = await t('vetto_coverage_score', {});
    assert.ok(sc.estimate && typeof sc.estimate.text === 'string');
    // strategies: needs_yes with the estimate and the cap check, then a stubbed proposal, a veto with its reason, the team's own idea
    const fm = one("SELECT id FROM brands WHERE slug = 'feedme'").id;
    if (!goalsLib.main(fm)) goalsLib.add({ name: 'Sign-ups by spring', metric: 'sign-ups', baseline: 0, target: 300, by: '2099-03-31', from: '2000-01-01' }, { brandId: fm, isMain: true });
    const held = await t('vetto_strategies', { propose: true });
    assert.equal(held.needs_yes, true);
    assert.equal(held.spend_check.allowed, true);
    strategyWriter.setWriter(async () => ({ summary: 'Two ways', peso: { owned: 'shorts', earned: 'an open day' }, ideas: [
      { kind: 'content', title: 'A week of shorts', why: 'owned reach', score: { strategy: 3, distinct: 2, brand_link: 4, cost: 5, risk: 5 } },
      { kind: 'pr', title: 'An open day', headline: 'A shop opens its doors', key_messages: ['Opens 7 March in Lisbon'], score: { strategy: 4, distinct: 4, brand_link: 4, cost: 3, risk: 4 } }] }));
    try {
      const prop = (await t('vetto_strategies', { propose: true, confirm: true, words: 'yes' })).proposal;
      assert.equal(prop.ideas.length, 2);
      const vetoed = (await t('vetto_strategy_idea', { idea: prop.ideas[0].id, verdict: 'vetoed', reason: 'We tried shorts' })).idea;
      assert.equal(vetoed.decision, 'vetoed');
    } finally { strategyWriter.setWriter(null); }
    const own = (await t('vetto_strategy_idea', { kind: 'partnership', title: 'A shop next door' })).idea;
    assert.equal(own.origin, 'team');
    assert.equal((await t('vetto_strategies', {})).counts.vetoed, 1);
    const e = (await t('vetto_start_experiment', { name: 'Pizza · two for one', outcome: 'Order', value_each: 12 })).experiment;
    const changed = (await t('vetto_update_experiment', { id: e.id, question: 'Does two for one sell?', status: 'paused' })).experiment;
    assert.equal(changed.status, 'paused');
    assert.equal(changed.question, 'Does two for one sell?');
    await t('vetto_update_experiment', { id: e.id, status: 'running' });
    const A = (await t('vetto_add_arm', { experiment_id: e.id, label: 'A · price', code: 'pz_r1_a', target: 'https://example.com/pizza' })).arm;
    const B = (await t('vetto_add_arm', { experiment_id: e.id, label: 'B · taste', code: 'pz_r1_b', target: 'https://example.com/pizza' })).arm;
    await t('vetto_save_day', { code: 'pz_r1_a', spend: 5, impressions: 1200, outcomes: 2 });
    const day = await t('vetto_save_day', { arm: B.id, spend: 5, impressions: 1100, outcomes: 0 });
    assert.equal(day.experiment.totals.revenue, 24);
    const all = await t('vetto_experiments', {});
    assert.equal(all.experiments[0].rounds[0].arms.length, 2);
    assert.equal((await t('vetto_stop_arm', { arm_id: B.id })).stopped, true);
    const board = await t('vetto_scoreboard');
    assert.equal(board[0].experiments.find(r => r.id === e.id).roas, 2.4);
    assert.ok('main_goal' in board[0], 'the scoreboard leads with the brand\'s main goal');
    assert.ok(A.url.endsWith('/go/pz_r1_a'));

    // money: check, a cost, the month
    const check = await t('vetto_spend_check', { usd: 1 });
    assert.equal(check.allowed, true);
    // the router: the model a task takes and the choices, then the check priced by Vetto itself (model router, PR 3)
    const route = (await t('vetto_route', { task: 'video.from_brief', count: 2, seconds: 8 })).route;
    assert.equal(route.model, 'bytedance/seedance-2.0');
    assert.equal(route.usd, 2.4);
    assert.deepEqual(route.alternatives.map(a => [a.model, a.usd]), [['bytedance/seedance-2.0-mini', 1.44]]);
    const priced = await t('vetto_spend_check', { task: 'video.from_brief', model: 'bytedance/seedance-2.0-mini', count: 2, seconds: 8 });
    assert.equal(priced.allowed, true);
    assert.deepEqual([priced.estimate.model, priced.estimate.usd, priced.estimate.confirmed], ['bytedance/seedance-2.0-mini', 1.44, true]);
    await assert.rejects(t('vetto_spend_check', { task: 'video.from_brief', model: 'kwaivgi/kling-v3-omni-video', seconds: 8 }), /model: one of/);
    // a bake-off: the estimate before any call (free), then the list (model router, PR 6)
    const bake = await t('vetto_bakeoff', { action: 'estimate', kind: 'text.write', candidates: ['claude-sonnet-5-5', 'claude-opus-5-5'], inputTokens: 1000000, outputTokens: 100000 });
    assert.equal(bake.estimate.usd, 9);
    assert.deepEqual((await t('vetto_bakeoff', { action: 'list' })).bakeoffs, []);
    const cost = await t('vetto_cost', { what: 'One picture', provider: 'cloudflare', usd: 0.04, stage: 'content', model: 'google/nano-banana-pro', task: 'image.picture' });
    assert.ok(cost.cost.id);
    const sp = await t('vetto_spend', {});
    assert.ok(sp.costs.some(c => c.what === 'One picture' && c.model === 'google/nano-banana-pro' && c.task === 'image.picture'));
    // a picture made by the platform (lib/media-gen.js): the estimate, the yes, the job, then its file on this machine
    const ref = path.join(dir, 'ref.png');
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108020000009077053e0000000c4944415408d763f8cfc0000003010100c9fe92ef0000000049454e44ae426082', 'hex');
    fs.writeFileSync(ref, png);
    const sent = [];
    mediaGen.setProvider({ async generate(a) { sent.push(a); return { bytes: png, mediaType: 'image/png' }; } });
    try {
      const est = await t('vetto_generate', { kind: 'image', prompt: 'a bowl of ramen like image 1', refs: [ref] });
      assert.equal(est.needs_yes, true);
      assert.equal(sent.length, 0, 'the estimate calls no model');
      const go = await t('vetto_generate', { kind: 'image', prompt: 'a bowl of ramen like image 1', refs: [ref], confirm: true, words: 'da' });
      await mediaGen.settled(go.job.id);
      assert.match(sent[0].input.image_input[0], /^data:image\/png;base64,/, 'the picture on this machine went as a reference');
      const to = path.join(dir, 'generated');
      const got = await t('vetto_generation', { id: go.job.id, to });
      assert.equal(got.job.state, 'done');
      assert.deepEqual(fs.readFileSync(got.saved[0]), png, 'the file is on this machine');
      assert.ok((await t('vetto_generation', {})).jobs.some(j => j.id === go.job.id));
    } finally { mediaGen.setProvider(null); }

    // a piece made in this chat (phase 4, part A): saved in a new batch, moved, its files and its cost, then read back
    const acct = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'MCP pieces', 'tiktok', 'mcppieces')`).lastInsertRowid);
    const np = await t('vetto_new_piece', { kind: 'carousel', made_in: 'claude', made_with: 'brand-design', subject: 'Pizza night', account: String(acct), script: 'Slide 1: two pizzas', skill: 'vetto-studio' });
    assert.deepEqual([np.piece.code, np.piece.state], ['Pizza night #1', 'script_written'], 'a piece is named after its batch');
    // a carousel is made only after its brief is approved (research/figma-plugin/PLAN.md §2)
    await assert.rejects(s.tool('vetto_piece_state', { id: np.piece.id, state: 'generated' }), /brief is approved/);
    const br = await t('vetto_piece_brief', { id: np.piece.id });
    assert.equal(br.brief.next.key, 'purpose');
    const filled = await t('vetto_piece_brief', { id: np.piece.id, fields: { purpose: 'Pizza night is Friday', funnel: 'TOFU', audience: 'Students', action: 'Order Friday', link: 'none', facts: 'none',
      branded: true, look: 'The brand book', marks: { logo: true, face: false, mascot: false, character: false }, references: [{ ref: 'a' }, { ref: 'b' }, { ref: 'c' }],
      format: '1080x1350', slides: 3, blocks: ['headline', 'picture'], copy: 'Slide 1: two pizzas', language: 'English', made_where: 'figma-claude' } });
    assert.equal(filled.brief.state, 'written');
    assert.equal((await t('vetto_piece_brief', { id: np.piece.id, approve: true, words: 'Yes, go', said_by: 'person' })).brief.state, 'approved');
    const av = await t('vetto_brief', { new: 'avatar', fields: { who: 'A pizza chef' } });
    assert.equal((await t('vetto_brief', { id: av.brief.id })).brief.fields.who, 'A pizza chef');
    // the reference picker: cards to pick from, Pinterest only as a pasted link, the person's pick joins the avatar's brief
    const refs = await t('vetto_references', { brief: av.brief.id, purpose: 'avatar', ask: 'Which chef feels like us?' });
    assert.deepEqual([refs.ask, refs.pinterest.search], ['Which chef feels like us?', false]);
    const pk = await t('vetto_reference_pick', { brief: av.brief.id, purpose: 'avatar', url: 'https://www.pinterest.com/pin/42/', verdict: 'yes', reason: 'that apron', said_by: 'person' });
    assert.deepEqual([pk.pick.source, pk.brief.fields.references.length], ['pinterest', 1]);
    // the taste game: the same play as the page; only the person picks; the last pick proposes a Visual language version.
    // Its 16 calls go through an editor's own key and server, so this test stays under one key's 120 calls a minute.
    const tk = token(), tuid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Taste', 'member', ?)`, token()).lastInsertRowid);
    run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', ?)`, tuid, tk);
    const ts = mcp({ VETTO_KEYS: `feedme=${tk}` });
    const tt = (name, args) => { used.add(name); return ts.tool(name, args); };
    try {
      let tg = await tt('vetto_taste_game', { start: true });
      assert.deepEqual([tg.playing, tg.mode, tg.n, tg.cards.length], [true, 'pair', 1, 2]);
      assert.match(tg.play_url, /\/core\/taste$/);
      assert.match(tg.cards[0].colours.bg, /^#[0-9a-f]{6}$/i);
      await assert.rejects(tt('vetto_taste_pick', { n: 1, pick: 'left', said_by: 'agent' }), /Only the person picks/);
      assert.equal((await tt('vetto_taste_game', {})).n, 1, 'a refused pick does not move the game');
      tg = await tt('vetto_taste_pick', { n: 1, pick: 'neither', reason: 'Too cold', said_by: 'person' });
      for (let n = 2; n <= 12; n++) tg = await tt('vetto_taste_pick', { n, pick: n % 2 ? 'left' : 'right', said_by: 'person' });
      assert.equal(tg.mode, 'grid');
      tg = await tt('vetto_taste_pick', { grid: tg.cards.slice(0, 3).map(c => c.id), said_by: 'person' });
      assert.equal(tg.done, true);
      assert.ok(tg.proposed.version, 'a Visual language version is proposed');
      assert.equal((await tt('vetto_taste_game', {})).last.version, tg.proposed.version);
    } finally { ts.close(); }
    assert.equal((await t('vetto_piece_state', { id: np.piece.id, state: 'generated' })).piece.state_label, 'generated');
    // only a person approves: the agent's own approve is a proposal, the piece stays generated
    const pr = await t('vetto_piece_state', { id: np.piece.id, state: 'approved', words: 'The checker passed it' });
    assert.deepEqual([pr.proposed, pr.piece.state, pr.piece.proposal.words], [true, 'generated', 'The checker passed it']);
    const ap = await t('vetto_piece_state', { id: np.piece.id, state: 'approved', words: 'Yes, that one', said_by: 'person' });
    assert.equal(ap.piece.state, 'approved');
    // its batch belongs to a goal (the main one by default); vetto_batches lists them and moves one
    const bl = await t('vetto_batches', {});
    const itsBatch = bl.batches.find(x => x.id === np.piece.batch.id);
    assert.ok(itsBatch, 'the piece\'s batch is listed');
    assert.equal(itsBatch.goal?.id ?? null, np.piece.batch.goal?.id ?? null, 'the batch and its piece name the same goal');
    assert.equal((await t('vetto_piece_files', { id: np.piece.id, files: [{ url: 'https://www.figma.com/design/x/Pizza', role: 'final' }] })).piece.files.length, 1);
    // the pictures the person kept go up from this machine (lib/brand-pictures.js: test/pictures.test.js checks the bytes)
    const kept = path.join(dir, 'kept.png');
    fs.writeFileSync(kept, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGNQWOAARAwQCgAbjgQBYGw5mAAAAABJRU5ErkJggg==', 'base64'));
    const upped = await t('vetto_piece_pictures', { id: np.piece.id, paths: [kept] });
    assert.match(upped.piece.files.at(-1).url, /^\/brand\/pictures\/pc-[0-9a-f]{12}\.png$/);
    await assert.rejects(t('vetto_piece_pictures', { id: np.piece.id, paths: [path.join(dir, 'notes.txt')] }), /only pictures/);
    // never a link, never a file whose first bytes are not a picture (a link named .png may point at a secret)
    fs.writeFileSync(path.join(dir, 'secret.txt'), 'SECRET-TOKEN');
    fs.symlinkSync(path.join(dir, 'secret.txt'), path.join(dir, 'innocent.png'));
    fs.writeFileSync(path.join(dir, 'fake.png'), 'not a picture at all');
    await assert.rejects(t('vetto_piece_pictures', { id: np.piece.id, paths: [path.join(dir, 'innocent.png')] }), /not a link/);
    await assert.rejects(t('vetto_piece_pictures', { id: np.piece.id, paths: [path.join(dir, 'fake.png')] }), /not a PNG, JPG or WebP/);
    await assert.rejects(t('vetto_reference_upload', { path: path.join(dir, 'fake.png'), said_by: 'person' }), /not a PNG, JPG or WebP/);
    assert.equal((await t('vetto_reference_upload', { path: kept, said_by: 'person', purpose: 'taste' })).pick.source, 'upload');
    // the check of its Figma frame (P4): step 1 the reader for use_figma, step 2 what it read; pale words on cream fail
    const step1 = await t('vetto_piece_check', { id: np.piece.id, node: '12:34' });
    assert.match(step1.code, /const ROOT_ID = '12:34';/);
    assert.match(step1.next, /use_figma/);
    const ck = await t('vetto_piece_check', { id: np.piece.id, spec: { root: { id: '12:34', name: 'Slide 1', w: 1080, h: 1350 }, nodes: [
      { i: 0, id: '12:34', n: 'Slide 1', k: 'FRAME', p: null, v: 1, b: [0, 0, 1080, 1350], op: 1, f: [{ t: 'SOLID', o: 1, c: '#F4EBDD' }] },
      { i: 1, id: '12:35', n: 'headline', k: 'TEXT', p: 0, v: 1, b: [100, 100, 800, 60], op: 1, f: [{ t: 'SOLID', o: 1, c: '#FFFFFF' }], tx: { c: 'Pizza night', fam: 'Onest', sty: 'Regular', sz: 20, miss: 0 } }] } });
    assert.deepEqual([ck.check.result, ck.check.findings[0].check, ck.check.findings[0].node], ['fail', 'contrast', 'headline']);
    // a Figma job (route A, 14 Dec 2026): Vetto asks, this Claude builds with the Figma MCP and links the frames back.
    // Through an editor's own key and server, so this test stays under one key's 120 calls a minute.
    const fk = token(), fuid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Figma', 'member', ?)`, token()).lastInsertRowid);
    run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', ?)`, fuid, fk);
    const fs0 = mcp({ VETTO_KEYS: `feedme=${fk}` });
    const ft = (name, args) => { used.add(name); return fs0.tool(name, args); };
    try {
      await fs0.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
      const fj = await ft('vetto_figma_job_make', { piece: np.piece.id, note: 'As the brief says' });
      assert.deepEqual([fj.job.state, fj.job.piece], ['open', np.piece.id]);
      assert.equal((await ft('vetto_figma_jobs', {})).open, 1);
      const one0 = await ft('vetto_figma_jobs', { id: fj.job.id });
      assert.ok(one0.job.figma_code || one0.job.cannot_place, 'the code to run, or why it cannot be placed');
      assert.equal((await ft('vetto_figma_jobs', { id: fj.job.id, take: true, file: 'https://www.figma.com/design/ABCDEFGHIJKL/Pizza' })).job.state, 'taken');
      const fd = await ft('vetto_figma_job_done', { id: fj.job.id, frames: [{ node: '12:34', name: 'Slide 1' }] });
      assert.equal(fd.job.state, 'done');
      assert.ok(fd.piece.files.some(f => f.url === 'https://www.figma.com/design/ABCDEFGHIJKL/?node-id=12-34' && f.made_with === 'figma-mcp'));
      const fj2 = await ft('vetto_figma_job_make', { piece: np.piece.id });
      assert.equal((await ft('vetto_figma_job_drop', { id: fj2.job.id, reason: 'Built by hand' })).job.state, 'dropped');
    } finally { fs0.close(); }
    assert.equal((await t('vetto_piece_cost', { id: np.piece.id, what: 'Three slides', provider: 'cloudflare', usd: 0.12 })).piece.cost_usd, 0.12);
    // its post, as social-mcp records it after it went out (phase 4, part C)
    const pp = await t('vetto_piece_post', { id: np.piece.id, platform: 'tiktok', account: '@mcppieces', url: 'https://www.tiktok.com/@mcppieces/photo/7400000000000000123', job_id: 'mcpjob1' });
    assert.deepEqual([pp.piece.state, pp.piece.post, pp.post.job_id, pp.post.source], ['posted', 'https://www.tiktok.com/@mcppieces/photo/7400000000000000123', 'mcpjob1', 'social-mcp']);
    // a piece made by hand, in the person's words: stored as "hand", and found by them
    const byHand = await t('vetto_new_piece', { kind: 'static', made_in: 'by hand', batch: String(np.piece.batch.id), script: 'A poster' });
    assert.equal(byHand.piece.made_in, 'hand');
    assert.ok((await t('vetto_pieces', { made_in: 'by hand' })).pieces.some(x => x.id === byHand.piece.id));
    // its checkpoints (phase 5, part 4): a post on an account posted by hand asks for its numbers at 24 h, 48 h and 7 days
    const pn = await t('vetto_piece_numbers', { id: np.piece.id });
    assert.deepEqual(pn.posts[0].checkpoints.map(c => [c.mark, c.state]), [['24h', 'upcoming'], ['48h', 'upcoming'], ['7d', 'upcoming']]);
    assert.ok(Array.isArray((await t('vetto_checkpoints', {})).due));
    await assert.rejects(t('vetto_checkpoint', { piece: np.piece.id, mark: '24h', views: 10 }), /not due yet/);
    // the goal's number of the day, typed from the chat in the same place as Signal (the audit of 8 Dec 2026)
    const typedNumber = await t('vetto_goal_number', { value: 120 });
    assert.deepEqual([typedNumber.typed, typedNumber.value, typedNumber.source, typedNumber.goal.metric], ['day', 120, 'hand', 'downloads']);
    assert.ok(typedNumber.by, 'the person\'s name');
    assert.equal((await t('vetto_goal_number', {})).value, 120);
    // a yes to the goal the brand has, in the person's words, through the one decision log
    const confirmed = await t('vetto_confirm', { about: 'goal', words: 'Da, ăsta e scopul', said_by: 'person' });
    assert.equal(confirmed.about, 'goal');
    assert.ok((await t('vetto_decisions', { about: ['goal'] })).decisions.some(d => d.words === 'Da, ăsta e scopul' && d.words_by === 'person'));
    const read = await t('vetto_pieces', { id: np.piece.id });
    assert.equal(read.piece.history.find(h => h.to === 'approved').said_in, 'chat');
    assert.ok((await t('vetto_pieces', { batch: String(np.piece.batch.id) })).pieces.some(x => x.id === np.piece.id));

    // the step log: this conversation's own calls, as one piece of work, each with its tool and the skill it followed
    const mine = await t('vetto_steps', { this_conversation: true, skill: 'vetto-tests' });
    assert.equal(mine.work.length, 1, 'one conversation, one piece of work');
    const piece = mine.work[0];
    assert.equal(piece.source, 'mcp');
    assert.ok(piece.steps.some(x => x.tool === 'vetto_cost' && x.says.startsWith('Recorded a cost') && x.cost_usd === 0.04));
    assert.ok(piece.steps.some(x => x.tool === 'vetto_goal_number' && x.says.startsWith('Typed the goal\'s number of a day')), 'its own words, not the route\'s');
    assert.ok(piece.steps.every(x => x.tool), 'every step names its tool');

    // a new brand from the chat: the questions, then the brand; its key is kept and never shown
    const qs = await t('vetto_brand_questions', {});
    assert.equal(qs.questions.length, 15);
    assert.deepEqual(qs.questions.filter(q => q.first).map(q => q.key), ['sell', 'payer', 'have', 'goals', 'market', 'lang'], 'the questions that split the roads first');
    // with the answers, Vetto proposes the goal, the caps and the ways of working (phase 3, PR E)
    const nonna = { sell: { pick: ['product'], text: 'Wood-fired pizza, delivered' }, payer: { pick: ['people'] }, goals: { pick: ['customers'] }, market: { pick: ['other'], text: 'Rome, Italy' }, lang: { pick: ['local'] } };
    const prop = await t('vetto_brand_questions', { answers: nonna });
    assert.equal(prop.goal.label, 'orders a week');
    assert.ok(prop.why.metric && prop.ways.length >= 1);
    const raw = await s.raw('vetto_create_brand', { name: 'Pizza Nonna', website: 'pizzanonna.example', answers: nonna, goal: prop.goal, caps: prop.caps, way: prop.ways[0].key, words: 'Yes, go with that' });
    used.add('vetto_create_brand');
    assert.ok(!raw.isError, raw.content[0].text);
    const made = JSON.parse(raw.content[0].text);
    assert.equal(made.slug, 'pizza-nonna');
    assert.equal(made.goal.source, 'intake');
    assert.equal(made.way.key, prop.ways[0].key);
    const newKey = one('SELECT api_token FROM memberships WHERE brand_id = ? AND user_id = 1', made.brand.id).api_token;
    assert.ok(newKey && !raw.content[0].text.includes(newKey), 'the new key is never in the answer');
    assert.equal(fs.statSync(KEYS_FILE).mode & 0o777, 0o600, 'the keys file is the person\'s own');
    assert.equal(JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')).keys['pizza-nonna'], newKey);
    file = await t('vetto_test_file', { brand: 'pizza-nonna' });
    assert.equal(file.slug, 'pizza-nonna');
    const nb = await t('vetto_brands');
    assert.deepEqual(nb.map(x => x.slug).sort(), ['feedme', 'pizza-nonna']);
    assert.equal(nb.find(x => x.slug === 'pizza-nonna').onboarding.website, 'pizzanonna.example');

    // Lens, read-only: what the brand's audience already sees, each answer with its evidence
    const seeded = seedLens(1);
    clearLimits();   // the lens half: this one test makes more than 120 calls on one key
    const L = (name, args = {}) => t(name, { brand: 'feedme', ...args });
    const ov = await L('lens_overview', {});
    assert.equal(ov.saves.analysed, 2);
    assert.equal(ov.tensions.n, 1);
    const tr = await L('lens_trends', { limit: 5 });
    assert.deepEqual(tr.videos.map(v => v.url), ['https://www.tiktok.com/@small/video/2', 'https://www.tiktok.com/@big/video/1'], 'best score first');
    const sv = await L('lens_saves', {});
    assert.equal(sv.newest_first[0].hook_type, 'curiosity');
    const one1 = await L('lens_saves', { id: seeded.saves[0] });
    assert.equal(one1.save.hook.why, 'The gap closes at the end');
    const pt = await L('lens_patterns', { by: 'hook_type' });
    assert.equal(pt.groups[0].value, 'curiosity');
    assert.equal(pt.groups[0].n, 2);
    const tn = await L('lens_tensions', {});
    assert.equal(tn.tensions[0].label, 'No time to cook');
    assert.deepEqual(tn.tensions[0].evidence.map(e => e.id), seeded.saves, 'only this brand\'s saves, never another\'s');
    const ac = await L('lens_accounts', {});
    assert.equal(ac.accounts[0].key, 'tiktok:chef');
    const a1 = await L('lens_accounts', { key: 'tiktok:chef' });
    assert.equal(a1.account.label_mix.hook_type[0].value, 'curiosity');
    const ad = await L('lens_ads', { q: 'pizza' });
    assert.equal(ad.matched, 0, 'no library in a fresh engine: an empty answer, not an error');

    // sign-up from the chat (the full journey is its own test below)
    assert.equal((await t('vetto_signup', { email: 'every@tool.test' })).sent_to, 'every@tool.test');
    const sv2 = await t('vetto_verify', { email: 'every@tool.test', code: auth.issueSignupCode('every@tool.test') });
    assert.equal(sv2.brands.length, 1);

    // the radar widened: suggestions with their sources, the person's yes, a scan's plan, then the scan on a fake treg
    const sg = await L('lens_suggest', {});
    const tension = sg.terms.find(x => x.term === 'No time to cook');
    assert.equal(tension.sources[0].kind, 'tension');
    assert.deepEqual(tension.sources[0].evidence.filter(e => e.id).map(e => e.id), seeded.saves, 'a tension cites this brand\'s saves only');
    assert.deepEqual(sg.accounts.map(a => a.handle), ['small', 'big'], 'creators by best score; another brand\'s never');
    assert.match(sg.accounts[0].source.detail, /^@small: best video/);
    await assert.rejects(L('lens_watch', { add_accounts: ['not a handle!'] }), /Not a TikTok @handle/);
    const w = await L('lens_watch', { add_terms: ['weeknight dinners'], add_accounts: ['@small'] });
    assert.ok(w.watching.terms.includes('weeknight dinners'));
    assert.deepEqual(w.watching.accounts, ['small']);
    assert.ok(!(await L('lens_suggest', {})).accounts.some(a => a.handle === 'small'), 'a followed account is not suggested again');
    const plan = await L('lens_scan_now', {});
    assert.equal(plan.plan.calls, w.watching.terms.length + 1);
    assert.deepEqual(plan.plan.would_follow, ['@small']);
    assert.equal(plan.ran, undefined, 'without confirm nothing runs');
    const aweme = (id, author) => ({ aweme_id: id, create_time: Math.floor(Date.now() / 1000) - 3600, desc: 'pasta #weeknight', share_url: `https://www.tiktok.com/@${author}/video/${id}`,
      author: { unique_id: author, follower_count: 2000 }, statistics: { play_count: 9000 }, text_extra: [{ hashtag_name: 'weeknight' }] });
    const calls = [];
    lens.setScanFetcher(async url => {
      calls.push(url);
      const body = url.includes('unique_id=') ? { data: { aweme_list: [aweme('501', 'small')] } } : { data: { search_item_list: [{ aweme_info: aweme(`6${calls.length}`, 'cook') }] } };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'X-Treg-Cost-Micro': '1000' } });
    });
    process.env.TREG_TOKEN = 'test-token';
    try {
      const ran = await L('lens_scan_now', { confirm: true });
      assert.equal(ran.ran.accounts, 1);
      assert.equal(ran.ran.terms, w.watching.terms.length);
      assert.ok(ran.ran.runs.some(r => r.term === '@small' && r.videos === 1));
      assert.ok(calls.some(u => u.includes('tiktok-app-v3-fetch-user-post-videos?unique_id=small')));
    } finally { delete process.env.TREG_TOKEN; lens.setScanFetcher(null); }
    assert.ok((await L('lens_trends', { limit: 25 })).videos.some(v => v.url === 'https://www.tiktok.com/@small/video/501'), 'the followed account\'s video is on the radar');

    assert.deepEqual(names.filter(n => !used.has(n) && !n.startsWith('design_')), [], 'every tool was called (the design tools have their own tests, against a fake engine)');
  } finally { s.close(); }
});

// The suggestion rule (3 Dec 2026): a hashtag on more rising videos ranks first and cites those videos; a tag on one
// video, a noise tag, and every row of another brand (however big) never count. Runs after the test above (seedLens).
test('lens_suggest ranks hashtags by the rising videos that carry them, cites them, and never reads another brand', async () => {
  const now = Math.floor(Date.now() / 1000), DAY = 86400;
  const other = one(`SELECT id FROM brands WHERE slug = 'lens-other'`).id;
  const url = id => `https://www.tiktok.com/@c${id}/video/${id}`;
  const video = (b, id, tags, plays) => {
    run(`INSERT INTO trend_videos (brand_id, id, author, followers, "desc", hashtags, created_at, share_url, first_term, first_seen) VALUES (?, ?, ?, 1000, 'x', ?, ?, ?, 'quick dinner', ?)`,
      b, id, `c${id}`, JSON.stringify(tags), now - DAY, url(id), now - DAY);
    run('INSERT INTO trend_snapshots (brand_id, video_id, plays, followers, taken_at) VALUES (?, ?, ?, 1000, ?)', b, id, plays, now - DAY);
  };
  video(1, '21', ['CheapEats', 'fyp'], 50000);
  video(1, '22', ['cheapeats', 'mealprep'], 40000);
  video(1, '23', ['cheapeats', 'mealprep'], 30000);
  video(1, '24', ['onlyonce'], 9e6);
  video(1, '25', ['flop', 'mealprep'], 10);   // not rising (score under 1): its tags do not count
  for (const id of ['31', '32', '33', '34', '35']) video(other, id, ['mealprep', 'theirtag'], 1e8);
  const r = await (await api('/lens/suggest')).json();
  assert.equal(r.ok, true);
  assert.equal(r.terms[0].term, 'cheapeats', 'the tag on the most rising videos first');
  const [first, second] = r.terms.filter(t => t.sources.some(s => s.kind === 'trend_hashtag'));
  assert.deepEqual([first.term, second.term], ['cheapeats', 'mealprep']);
  assert.deepEqual(first.sources[0].evidence.map(e => e.url).sort(), [url('21'), url('22'), url('23')]);
  assert.match(first.sources[0].detail, /^#cheapeats: tag on 3 of \d+ rising videos, 120K plays$/);
  assert.equal(first.sources[0].count, 3);
  assert.equal(first.check.rising_videos, 3);
  assert.equal(second.sources[0].count, 2, 'another brand\'s five videos with the tag are not counted');
  assert.deepEqual(second.sources[0].evidence.map(e => e.url).sort(), [url('22'), url('23')]);
  for (const t of ['fyp', 'onlyonce', 'flop', 'theirtag']) assert.ok(!r.terms.some(x => x.term === t), `${t} is not suggested`);
  assert.ok(!r.accounts.some(a => /^c3\d$/.test(a.handle)), 'another brand\'s creators are never suggested');
});

test('a long stage comes as an outline, and a part in full', async () => {
  const big = { competitors: Array.from({ length: 300 }, (_, i) => ({ name: `Rival ${i}`, note: 'x'.repeat(90) })), findings: { brand: [{ text: 'Sells pizza', source: 'scan' }] } };
  // a key of its own: the test before it spends most of a minute's 120 calls of the shared key
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Long stage', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  const own = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'owner', ?)`, uid, own);
  assert.equal((await api('/stages/profile', { method: 'POST', auth: own, body: { summary: 'Long', body: big } })).status, 200);
  const s = mcp({ VETTO_KEYS: `feedme=${own}` });
  try {
    const o = await s.tool('vetto_stage', { brand: 'feedme', stage: 'profile' });
    assert.match(o.long, /outline/);
    assert.match(o.latest.body_parts.competitors, /characters$/);
    // a part of 33 KB comes in pages of at most the budget, so every rival is read
    const p = await s.tool('vetto_stage', { brand: 'feedme', stage: 'profile', part: 'competitors' });
    assert.ok(p.pages >= 2 && p.page === 1);
    const rest = await s.tool('vetto_stage', { brand: 'feedme', stage: 'profile', part: 'competitors', page: 2 });
    assert.equal(p.competitors.length + rest.competitors.length + (p.pages > 2 ? (await s.tool('vetto_stage', { brand: 'feedme', stage: 'profile', part: 'competitors', page: 3 })).competitors.length : 0), 300);
    await assert.rejects(s.tool('vetto_stage', { brand: 'feedme', stage: 'profile', part: 'nope' }), /No part "nope"/);
  } finally { s.close(); }
});

// Break #10: a paid scan of 125 posts was one 158 KB answer that Claude Code refused. Now a summary, then parts, then pictures.
test('a big scan comes as a summary, a part in pages, and the feed as pictures; no answer passes 20 KB', async () => {
  const scanView = await import('../lib/scan-view.js');
  const BUDGET = 20000;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Big scan', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  const own = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'owner', ?)`, uid, own);
  const post = (platform, i) => ({ id: `${platform}:${i}`, platform, kind: i % 3 ? 'post' : 'video', url: `https://www.${platform}.com/p/${i}/`, text: `Caption ${i} ${'pizza '.repeat(60)}`,
    thumb: `https://scontent.cdninstagram.com/v/${platform}${i}.jpg`, video: `https://scontent.cdninstagram.com/v/${platform}${i}.mp4?${'x'.repeat(400)}`, author: '@pizza',
    date: `2026-10-${String(1 + (i % 28)).padStart(2, '0')}`, metrics: { likes: 100 + i, views: 1000 + i }, tags: ['top'] });
  const content = [...Array.from({ length: 70 }, (_, i) => post('instagram', i)), ...Array.from({ length: 40 }, (_, i) => post('tiktok', i)),
    ...Array.from({ length: 15 }, (_, i) => ({ ...post('meta_ads', i), kind: 'ad', status: 'active' }))];
  assert.equal(content.length, 125);
  const bundle = { brand: 'Pizza', target: { domain: 'pizza.example' }, identity: { founders: [{ name: 'Ana Pop', role: 'Founder' }] }, scorecard: [{ channel: 'organic_instagram', status: 'active', strength: 3, signal: 'posts weekly', evidence: ['e1'] }],
    content, evidence: Array.from({ length: 30 }, (_, i) => ({ id: `e${i}`, source: 'instagram', kind: 'derivation', title: `Evidence ${i}`, data: { blob: 'z'.repeat(3000) } })), unknowns: [] };
  const id = Number(run(`INSERT INTO brand_scans (brand_id, input, handles, paid, status, stages, bundle) VALUES (1, 'pizza.example', '{}', 1, 'done', '{}', ?)`, JSON.stringify(bundle)).lastInsertRowid);
  assert.ok(JSON.stringify(bundle).length > 150000, 'the fixture is as big as the real one');
  // a small JPEG for the stub of the picture fetch
  const jpeg = await new Promise((res, rej) => require_execFile('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=640x640', '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'],
    { encoding: 'buffer' }, (e, out) => (e ? rej(e) : res(out))));
  scanView.setFetcher(async u => (/instagram(27|55)\.jpg/.test(u) ? { ok: false, status: 403 } : { ok: true, status: 200, arrayBuffer: async () => jpeg }));
  const s = mcp({ VETTO_KEYS: `feedme=${own}` });
  try {
    for (const args of [{ brand: 'feedme' }, { brand: 'feedme', id }]) {
      const r = await s.raw('vetto_scan', args);
      assert.ok(r.content[0].text.length <= BUDGET, `the summary is ${r.content[0].text.length} characters`);
      const o = JSON.parse(r.content[0].text);
      const sc = o.scan || o.latest;
      assert.equal(sc.id, id);
      assert.equal(sc.parts.instagram.items, 70);
      assert.equal(sc.parts.ads.items, 15);
      assert.ok(!('bundle' in sc), 'the whole bundle is not sent');
      assert.equal(o.app_url.endsWith('/core/scan'), true, 'the scan still links to Core → Scan');
    }
    const p1 = await s.tool('vetto_scan', { brand: 'feedme', id, part: 'instagram' });
    assert.equal(p1.items.length, 20);
    assert.equal(p1.pages, 4);
    assert.ok(p1.items.every(i => !('thumb' in i) && !('video' in i)));
    const last = await s.tool('vetto_scan', { brand: 'feedme', id, part: 'instagram', page: 4 });
    assert.equal(last.items.length, 10);
    for (const part of ['instagram', 'ads', 'evidence', 'tiktok']) {
      const r = await s.raw('vetto_scan', { brand: 'feedme', id, part });
      assert.ok(r.content[0].text.length <= BUDGET, `part ${part} is ${r.content[0].text.length} characters`);
    }
    await assert.rejects(s.tool('vetto_scan', { brand: 'feedme', id, part: 'nope' }), /No part "nope"/);
    // the feed: the newest 12 as image blocks, one picture the CDN refused is said, not hidden
    const r = await s.raw('vetto_scan', { brand: 'feedme', id, part: 'instagram', images: true });
    const imgs = r.content.filter(c => c.type === 'image');
    assert.ok(imgs.length >= 1 && imgs.length <= 12);
    assert.equal(imgs[0].mimeType, 'image/jpeg');
    assert.ok(Buffer.from(imgs[0].data, 'base64').length < 60000, 'a thumbnail, not the original');
    assert.ok(r.content[0].text.length <= BUDGET);
    const o = JSON.parse(r.content[0].text);
    assert.equal(o.pictures.shown.length, imgs.length);
    assert.ok(!r.content[0].text.includes(imgs[0].data.slice(0, 60)), 'picture data is not in the text');
    assert.equal(imgs.length + o.pictures.missing.length, 12);
    assert.match(o.pictures.missing[0].why, /403/);
    assert.ok('likes' in o.pictures.shown[0] && o.pictures.shown[0].caption && o.pictures.shown[0].date);
  } finally { s.close(); scanView.setFetcher(null); }
});

// The guard in the MCP server for any tool: an answer over the budget becomes an outline and a note, never the text.
test('the MCP server turns a too long answer of any tool into an outline', async () => {
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Guard', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  const own = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'owner', ?)`, uid, own);
  const big = { findings: { brand: Array.from({ length: 400 }, (_, i) => ({ text: `Finding ${i} ${'pizza '.repeat(30)}`, source: 'scan' })) } };
  assert.equal((await api('/stages/profile', { method: 'POST', auth: own, body: { summary: 'Big', body: big } })).status, 200);
  const s = mcp({ VETTO_KEYS: `feedme=${own}` });
  try {
    // a part that is one 90 KB object (not a list to page): the server's guard has to stop it
    const r = await s.raw('vetto_stage', { brand: 'feedme', stage: 'profile', part: 'findings' });
    const text = r.content[0].text;
    assert.ok(text.length <= 20000, `${text.length} characters`);
    const o = JSON.parse(text);
    assert.match(o.too_long, /outline/);
    assert.match(o.shape.findings, /characters$/);
  } finally { s.close(); }
});

test('a brand through the API: an owner outside the team gets it with a $10 cap and a capped key, at most 3', async () => {
  let r = await (await api('/questions', { auth: nikolasKey })).json();
  assert.ok(r.questions.find(q => q.key === 'sell').options.some(o => o.value === 'product'));
  r = await api('/brands', { method: 'POST', auth: nikolasKey, body: { name: 'Toqan Test Kitchen', answers: { sell: { pick: ['nope'] }, time: { pick: ['15m', 'hour'] } } } });
  assert.equal(r.status, 400, 'a wrong answer stops it before anything is made');
  assert.equal(one(`SELECT COUNT(*) AS n FROM brands WHERE name = 'Toqan Test Kitchen'`).n, 0);
  r = await (await api('/brands', { method: 'POST', auth: nikolasKey, body: { name: 'Toqan Test Kitchen', answers: { sell: { pick: ['service'], text: 'Lunch for offices' }, goals: { pick: ['customers'] } } } })).json();
  assert.equal(r.ok, true);
  assert.equal(r.brand.slug, 'toqan-test-kitchen');
  assert.equal(r.brand_cap_usd, 10);
  assert.equal(r.key_cap_usd, 10);
  assert.ok(r.understood.find(l => l.key === 'sell').text.includes('Lunch for offices'));
  const k = r.key;
  const me = await (await api('/brand', { auth: k })).json();
  assert.equal(me.brand.slug, 'toqan-test-kitchen');
  assert.equal(me.you.role, 'owner');
  assert.deepEqual(me.you.key_cap, { cap_usd: 10, spent_usd: 0, left_usd: 10 });
  assert.equal(one('SELECT monthly_cap_usd AS c FROM brands WHERE id = ?', me.brand.id).c, 10);

  // the key's own cap, apart from the brand's (raised here so only the key's stops): a cost under it, then the check says no and a cost or a Vetto stage past it answers 402
  run('UPDATE brands SET monthly_cap_usd = 200 WHERE id = ?', me.brand.id);
  assert.equal((await api('/costs', { method: 'POST', auth: k, body: { what: 'Pictures', provider: 'replicate', usd: 9.9 } })).status, 200);
  const check = await (await api('/spend/check', { method: 'POST', auth: k, body: { usd: 1 } })).json();
  assert.equal(check.allowed, false);
  assert.match(check.why, /This call \(~\$1\.00\) is over what is left of this key's own cap: \$0\.10 of \$10\.00 left/, 'under the cap it says what is left, not "reached"');
  assert.equal((await api('/costs', { method: 'POST', auth: k, body: { what: 'More', usd: 1 } })).status, 402);
  const rec = await api('/stages/research/recommend', { method: 'POST', auth: k, body: {} });
  assert.equal(rec.status, 402);
  assert.match((await rec.json()).error, /key's own cap/);
  assert.equal((await api('/stages/research', { method: 'POST', auth: k, body: { summary: 'x', body: {}, cost_usd: 2 } })).status, 402);
  assert.equal((await (await api('/spend', { auth: k })).json()).key_cap.spent_usd, 9.9);

  // at most 3 brands this way for someone outside the team; an editor makes none
  for (const n of ['Two', 'Three']) assert.equal((await api('/brands', { method: 'POST', auth: nikolasKey, body: { name: `Kitchen ${n}` } })).status, 200);
  const fourth = await api('/brands', { method: 'POST', auth: nikolasKey, body: { name: 'Kitchen Four' } });
  assert.equal(fourth.status, 403);
  assert.match((await fourth.json()).error, /3 brands/);
  const uid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Ed', 'member', ?)`, token()).lastInsertRowid);
  const edKey = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', ?)`, uid, edKey);
  assert.equal((await api('/brands', { method: 'POST', auth: edKey, body: { name: 'Ed Brand' } })).status, 403);
});

test('the MCP skill is generated from the vetto-tests skill and has not drifted', async () => {
  const { buildSkill } = await import('../../tools/vetto-mcp/build-skill.mjs');
  const shipped = fs.readFileSync(path.join(path.dirname(MCP), 'skill', 'SKILL.md'), 'utf8');
  assert.equal(shipped, buildSkill(), 'tools/vetto-mcp/skill/SKILL.md is generated: edit .agents/skills/vetto-tests/SKILL.md (or tools/vetto-mcp/skill-edits.json), then run node tools/vetto-mcp/build-skill.mjs');
  assert.doesNotMatch(shipped, /Floris|Romanian|Spyglass|Hongry|ADC notes|TikTok Ads MCP/, 'no team name or team-only tool in the skill for anyone');
});

test('the MCP files are downloadable without a key', async () => {
  const s = await fetch(`${base}/api/v1/mcp/server.mjs`);
  assert.equal(s.status, 200, await s.clone().text());
  assert.match(s.headers.get('content-type'), /javascript/);
  assert.equal(await s.text(), fs.readFileSync(MCP, 'utf8'));
  const k = await fetch(`${base}/api/v1/mcp/SKILL.md`);
  assert.equal(k.status, 200);
  assert.match(await k.text(), /^---\nname: vetto/);
  const lensSkill = await (await fetch(`${base}/api/v1/mcp/lens-SKILL.md`)).text();
  assert.match(lensSkill, /^---\nname: vetto/);
  assert.doesNotMatch(lensSkill, /vetto_test_file|vetto_save_stage|vetto_method/, 'the Lens skill names no hidden tool');
  assert.equal((await fetch(`${base}/api/v1/mcp/other.js`)).status, 401, 'anything else there needs a key');
});

test('the rate fences: 120 a minute per key, whatever the address; 600 a minute per visitor address before the key', async () => {
  const k = token(), other = token();
  const uid = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Rate', 'member', ?)`, token()).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', ?)`, uid, k);
  const uid2 = Number(run(`INSERT INTO users (name, role, api_token) VALUES ('Rate two', 'member', ?)`, token()).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', ?)`, uid2, other);
  for (let i = 0; i < 120; i++) assert.equal((await api('/links', { auth: k, ip: `10.0.${i % 2}.1` })).status, 200);
  const over = await api('/links', { auth: k, ip: '10.9.9.9' });
  assert.equal(over.status, 429, 'a new address does not reset the key');
  assert.match((await over.json()).error, /one key/);
  assert.equal((await api('/links', { auth: other, ip: '10.9.9.9' })).status, 200, 'another key from the same address still works');

  // the visitor's address is the one the Worker forwards: 600 guesses from it, then 429; another address is not stopped
  for (let i = 0; i < 600; i++) await api('/brand', { auth: 'guess', ip: '203.0.113.7' });
  assert.equal((await api('/brand', { auth: 'guess', ip: '203.0.113.7' })).status, 429);
  assert.equal((await api('/brand', { auth: 'guess', ip: '203.0.113.8' })).status, 401);
});

test('sign-up from the chat: the Lens tool set, an emailed code, an account, a brand and its key, never shown', async () => {
  const keysFile = path.join(dir, 'signup-keys.json');
  const s = mcp({ VETTO_KEYS: '', VETTO_KEYS_FILE: keysFile, VETTO_TOOLS: 'lens' });
  try {
    const init = await s.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.match(init.result.instructions, /vetto_signup/, 'with no key, the instructions start with sign-up');
    const names = (await s.ask('tools/list', {})).result.tools.map(x => x.name);
    assert.ok(names.every(n => n.startsWith('lens_') || ['vetto_signup', 'vetto_verify', 'vetto_brands', 'vetto_brand_questions', 'vetto_create_brand', 'vetto_scan_start', 'vetto_scan'].includes(n)), names.join());
    assert.ok(names.includes('lens_overview') && names.includes('vetto_signup'));
    assert.ok(!names.includes('vetto_save_day'), 'the rest of Vetto stays hidden');
    assert.match((await s.ask('tools/call', { name: 'vetto_save_day', arguments: {} })).error.message, /No tool/);

    await assert.rejects(s.tool('vetto_signup', { email: 'not an email' }), /email/);
    assert.equal((await s.tool('vetto_signup', { email: 'Ana@NewShop.test' })).sent_to, 'ana@newshop.test');
    await assert.rejects(s.tool('vetto_verify', { email: 'ana@newshop.test', code: '000000' }), /does not work/);
    const code = auth.issueSignupCode('ana@newshop.test');
    const v = await s.tool('vetto_verify', { email: 'ana@newshop.test', code, name: 'Ana', brand_name: 'New Shop', website: 'newshop.test' });
    assert.equal(v.you.name, 'Ana');
    assert.equal(v.brands.length, 1);
    const [b] = v.brands;
    assert.equal(b.name, 'New Shop');
    assert.equal(b.role, 'owner');
    assert.equal(b.new, true);
    const key = one('SELECT m.api_token, m.api_cap_usd FROM memberships m JOIN brands x ON x.id = m.brand_id WHERE x.slug = ?', b.slug);
    assert.equal(key.api_cap_usd, null, 'no cap of its own (decided 3 Dec 2026)');
    assert.ok(!JSON.stringify(v).includes(key.api_token), 'the key is never in an answer');
    assert.equal(JSON.parse(fs.readFileSync(keysFile, 'utf8')).keys[b.slug], key.api_token, 'kept for the next session');
    await assert.rejects(s.tool('vetto_verify', { email: 'ana@newshop.test', code }), /does not work/, 'a code works once');

    // the new key opens the new brand only, and Lens answers for it (empty, not another brand's)
    const ov = await s.tool('lens_overview', { brand: b.slug });
    assert.equal(ov.slug, b.slug);
    assert.equal(ov.saves.total, 0);
  } finally { s.close(); }

  // signing up again keeps the account and its key (a Shortcut or another chat goes on working); no second brand
  const before = one('SELECT m.api_token FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email = ?', 'ana@newshop.test').api_token;
  const again = await fetch(`${base}/api/v1/signup/verify`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'ana@newshop.test', code: auth.issueSignupCode('ana@newshop.test') }) }).then(r => r.json());
  assert.equal(again.brands.length, 1);
  assert.equal(one('SELECT m.api_token FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email = ?', 'ana@newshop.test').api_token, before);

  // someone new who names no brand gets one after their email's domain
  const plain = await fetch(`${base}/api/v1/signup/verify`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'bo@pizzaplace.test', code: auth.issueSignupCode('bo@pizzaplace.test') }) }).then(r => r.json());
  assert.equal(plain.brands[0].name, 'Pizzaplace');

  // a disabled account gets the wrong-code answer, not a new account
  run(`INSERT INTO users (name, role, api_token, email, disabled_at) VALUES ('Gone', 'member', ?, 'gone@x.test', CURRENT_TIMESTAMP)`, token());
  const gone = await fetch(`${base}/api/v1/signup/verify`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'gone@x.test', code: auth.issueSignupCode('gone@x.test') }) });
  assert.equal(gone.status, 400);
  assert.equal(one(`SELECT COUNT(*) AS n FROM users WHERE email = 'gone@x.test' COLLATE NOCASE`).n, 1);
});

test('the try list: a question only when Vetto holds its data, with the count as its reason', () => {
  const none = lens.menu('Shop', { trends: 0, tensions: 0, analysed: 0, saves: 0, accounts: 0, ads: 0 });
  assert.deepEqual(none.map(t => t.tool), ['vetto_scan_start', 'lens_suggest'], 'nothing yet: the scan, then widening');
  const some = lens.menu('Shop', { trends: 6, tensions: 3, analysed: 0, saves: 2, accounts: 0, ads: 1 });
  assert.deepEqual(some.map(t => t.tool), ['lens_trends', 'lens_tensions', 'lens_ads', 'lens_suggest']);
  assert.equal(some[0].ask, 'What is rising on TikTok for Shop?');
  assert.equal(some[0].because, '6 videos found in the last 30 days');
  assert.equal(some[1].because, '3 tensions found');
});

test('sign-up in the terminal: Enter takes the email, the code, a new brand, the brand picked, then the try list; tools use that brand', async () => {
  const keysFile = path.join(dir, 'cli-keys.json');
  const email = 'cli@two.test';
  const uid = Number(run(`INSERT INTO users (name, role, api_token, email, email_verified_at) VALUES ('Cli', 'member', ?, ?, CURRENT_TIMESTAMP)`, token(), email).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'owner', ?)`, uid, token());
  const cli = (args, feed) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP, 'signup', ...args], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: '', VETTO_KEYS_FILE: keysFile } });
    let out = '';
    child.stdout.on('data', d => { out += d; feed(out, l => child.stdin.write(`${l}\n`)); });
    child.on('close', c => resolve({ code: c, out }));
    child.on('error', reject);
    setTimeout(() => { child.kill(); reject(new Error(`stuck:\n${out}`)); }, 20000);
  });
  const sent = new Set();
  const once = (k, say, l) => { if (!sent.has(k)) { sent.add(k); say(typeof l === 'function' ? l() : l); } };
  const r = await cli([email], (out, say) => {
    if (out.includes('Email')) once('email', say, '');                       // Enter: the email given
    if (out.includes('Code sent')) once('code', say, () => auth.issueSignupCode(email));   // issued once: a new code ends the last
    if (out.includes('New brand')) once('brand', say, 'Cli Shop');
    if (out.includes('Website')) once('site', say, 'clishop.test');
    if (out.includes('TikTok')) once('accts', say, '');
    if (out.includes('Brand:')) once('pick', say, '2');
  });
  assert.equal(r.code, 0, r.out);
  const kept = JSON.parse(fs.readFileSync(keysFile, 'utf8'));
  assert.equal(Object.keys(kept.keys).length, 2, 'brand 1 and the new one');
  const picked = r.out.match(/✓ Brand\s+› (.+)\n/)[1];
  const slug = one('SELECT slug FROM brands WHERE name = ?', picked).slug;
  assert.equal(kept.default, slug, 'the picked brand is the default');
  assert.match(r.out, new RegExp(`Widen ${picked}'s radar`), 'the try list is shown');
  assert.ok(!r.out.includes(kept.keys[slug]), 'the key is never printed');

  // a git noreply address is not offered as the email
  const noreply = 'cli+1@users.noreply.github.com';
  const bare = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP, 'signup', noreply], { env: { ...process.env, VETTO_URL: base, VETTO_KEYS: '', VETTO_KEYS_FILE: path.join(dir, 'noreply-keys.json') } });
    let o = '';
    child.stdout.on('data', d => { o += d; child.stdin.end(); });
    child.on('close', () => resolve(o));
    child.on('error', reject);
    setTimeout(() => { child.kill(); reject(new Error(`stuck:\n${o}`)); }, 20000);
  });
  assert.match(bare, /Email/);
  assert.doesNotMatch(bare, /noreply/, 'no default from a noreply address');

  // the second time: no email, no code, straight to the brand
  sent.clear();
  const again = await cli([], (out, say) => { if (out.includes('Brand:')) once('pick', say, ''); });
  assert.equal(again.code, 0, again.out);
  assert.doesNotMatch(again.out, /Email|Code/);
  assert.match(again.out, new RegExp(`✓ Brand\\s+› ${picked}\\n`), 'Enter keeps the brand picked');

  // a tool that names no brand uses the picked one
  const s = mcp({ VETTO_KEYS: '', VETTO_KEYS_FILE: keysFile, VETTO_TOOLS: 'lens' });
  try {
    await s.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    const ov = await s.tool('lens_overview', {});
    assert.equal(ov.slug, slug);
    assert.ok(ov.try.length >= 1);
  } finally { s.close(); }
});

test('sign-up codes: 3 per email in 15 minutes', async () => {
  const send = () => fetch(`${base}/api/v1/signup/code`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.9' }, body: JSON.stringify({ email: 'many@codes.test' }) });
  for (let i = 0; i < 3; i++) assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 429);
});

test('the install line: one script sets up Claude Code, Claude Desktop and Cursor with the Lens tools, keeping their other servers', async () => {
  const served = await fetch(`${base}/api/v1/mcp/install.sh`);
  assert.equal(served.status, 200);
  const script = await served.text();
  assert.doesNotMatch(script, /__VETTO_URL__/, 'the engine fills in its own address');
  const home = fs.mkdtempSync(path.join(dir, 'home-'));
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin);
  // a stand-in for the claude CLI that writes down what it was asked
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho "$@" >> "${home}/claude.log"\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(home, '.cursor'));
  fs.writeFileSync(path.join(home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x' } } }));
  const desktop = path.join(home, 'Library', 'Application Support', 'Claude');
  fs.mkdirSync(desktop, { recursive: true });
  // async: the engine answering the script's downloads runs in this process
  const env = { HOME: home, PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`, VETTO_URL: base, VETTO_SIGNUP: '0' };
  const { stdout: out } = await execFile('sh', ['-c', script], { env, encoding: 'utf8', timeout: 30000 });
  assert.match(out, /Claude Code, Claude Desktop, Cursor/);
  assert.equal(fs.readFileSync(path.join(home, '.vetto', 'vetto-mcp.mjs'), 'utf8'), fs.readFileSync(MCP, 'utf8'));
  assert.match(fs.readFileSync(path.join(home, '.claude', 'skills', 'vetto', 'SKILL.md'), 'utf8'), /^---\nname: vetto\n.*Vetto Lens in the chat/, 'the Lens skill for the Lens tools');
  const log = fs.readFileSync(path.join(home, 'claude.log'), 'utf8');
  assert.match(log, /mcp add vetto --scope user -e VETTO_URL=http:\/\/127\.0\.0\.1:\d+ -e VETTO_TOOLS=lens -- \S+node \S+vetto-mcp\.mjs/);
  const cursor = JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8'));
  assert.deepEqual(Object.keys(cursor.mcpServers).sort(), ['other', 'vetto'], 'the other servers stay');
  assert.deepEqual(cursor.mcpServers.vetto.env, { VETTO_URL: base, VETTO_TOOLS: 'lens' });
  const claudeDesktop = JSON.parse(fs.readFileSync(path.join(desktop, 'claude_desktop_config.json'), 'utf8'));
  assert.equal(claudeDesktop.mcpServers.vetto.command, process.execPath, 'a desktop app gets node by its full path');

  // uninstall: everything Vetto put there goes, and nothing else
  fs.mkdirSync(path.join(home, '.config', 'vetto'), { recursive: true });
  fs.writeFileSync(path.join(home, '.config', 'vetto', 'keys.json'), '{}');
  const { stdout: gone } = await execFile('sh', ['-c', script, 'sh', 'uninstall'], { env, encoding: 'utf8', timeout: 30000 });
  assert.match(gone, /Vetto is removed/);
  assert.match(fs.readFileSync(path.join(home, 'claude.log'), 'utf8'), /mcp remove vetto --scope user\n$/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8')).mcpServers), ['other']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(desktop, 'claude_desktop_config.json'), 'utf8')).mcpServers, {});
  for (const p of ['.vetto', '.claude/skills/vetto', '.config/vetto/keys.json']) assert.ok(!fs.existsSync(path.join(home, p)), `${p} is gone`);
});

// ---------------------------------------------------------------- Design tools (system/DESIGN-MCP.md): against a fake engine
// The engine routes are built apart; this is the contract they keep.
const QUESTIONS = [
  { key: 'sell', short: 'Sells', q: 'What does the page sell?', why: 'x', max: 1, options: [{ value: 'product', label: 'A product' }, { value: 'service', label: 'A service' }] },
  { key: 'goals', short: 'Goal', q: 'What should a visitor do?', why: 'x', max: 2, options: [{ value: 'buy', label: 'Buy' }, { value: 'signup', label: 'Sign up' }, { value: 'call', label: 'Call' }] },
];
async function fakeEngine() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : undefined });
      res.setHeader('content-type', 'application/json');
      if (req.url === '/api/v1/design/questions') return res.end(JSON.stringify({ ok: true, questions: QUESTIONS }));
      if (req.url === '/api/v1/design/check') return res.end(JSON.stringify({ ok: true, pass: true, issues: [], critic: { verdict: 'ok', notes: '' } }));
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise(r => srv.listen(0, r));
  return { url: `http://127.0.0.1:${srv.address().port}`, seen, close: () => srv.close() };
}
const INIT = caps => ({ protocolVersion: '2025-06-18', capabilities: caps, clientInfo: { name: 'test', version: '0' } });
const toolNames = async s => (await s.ask('tools/list', {})).result.tools.map(t => t.name);

test('design tool sets: design shows design_* and sign-up, lens stays as it was, lens,design shows both', async () => {
  const keys = `feedme=${key}`;
  const DESIGN = ['design_check', 'design_plan', 'design_questions', 'design_review'];
  const SIGNUP = ['vetto_brand_questions', 'vetto_brands', 'vetto_create_brand', 'vetto_signup', 'vetto_verify'];
  const lensOnly = mcp({ VETTO_KEYS: keys, VETTO_TOOLS: 'lens' }), designOnly = mcp({ VETTO_KEYS: keys, VETTO_TOOLS: 'design' });
  const both = mcp({ VETTO_KEYS: keys, VETTO_TOOLS: 'lens,design' }), all = mcp({ VETTO_KEYS: keys });
  try {
    const l = await toolNames(lensOnly), d = await toolNames(designOnly), b = await toolNames(both), a = await toolNames(all);
    assert.ok(l.includes('lens_overview') && !l.some(n => n.startsWith('design_')), 'lens: no design tools');
    assert.deepEqual([...d].sort(), [...DESIGN, ...SIGNUP].sort());
    assert.deepEqual([...b].sort(), [...new Set([...l, ...d])].sort());
    assert.ok(DESIGN.every(n => a.includes(n)) && a.includes('lens_overview') && a.includes('vetto_save_day'), 'the default is every tool');
    const init = await designOnly.ask('initialize', INIT({}));
    assert.match(init.result.instructions, /make web pages yet.*design_questions.*design_review.*design_plan.*design_check/s);
    assert.doesNotMatch(init.result.instructions, /lens_overview/);
    assert.match((await designOnly.ask('tools/call', { name: 'lens_overview', arguments: {} })).error.message, /No tool/);
  } finally { for (const s of [lensOnly, designOnly, both, all]) s.close(); }
});

test('no web pages yet (9 Dec 2026): design_save_mock is gone, the design tools say why', async () => {
  const s = mcp({ VETTO_KEYS: `feedme=${key}`, VETTO_TOOLS: 'design' });
  try {
    const listed = (await s.ask('tools/list', {})).result.tools;
    assert.ok(!listed.some(t => t.name === 'design_save_mock'), 'no tool writes a page');
    assert.match((await s.ask('tools/call', { name: 'design_save_mock', arguments: { url: 'https://brand.com/', html: 'x' } })).error.message, /No tool/);
    assert.match(listed.find(t => t.name === 'design_check').description, /no web pages yet/);
  } finally { s.close(); }
});

test('design_questions: a client with forms is asked with elicitation/create and its answers are mapped; without, the agent is told how to ask', async () => {
  const eng = await fakeEngine();
  const env = { VETTO_URL: eng.url, VETTO_KEYS: 'feedme=k1', VETTO_TOOLS: 'design' };
  let answer = { action: 'accept', content: { sell: 'service', goals: 'signup', stray: 'x' } };
  const withForm = mcp(env, () => answer);
  const noForm = mcp(env);
  try {
    await withForm.ask('initialize', INIT({ elicitation: {} }));
    const r = await withForm.tool('design_questions');
    assert.equal(r.asked_with, 'form');
    assert.deepEqual(r.answers, { sell: { pick: ['service'] }, goals: { pick: ['signup'] } });
    assert.equal(withForm.requests.length, 1);
    const ask = withForm.requests[0];
    assert.equal(ask.method, 'elicitation/create');
    assert.ok(ask.params.message);
    const props = ask.params.requestedSchema.properties;
    assert.equal(ask.params.requestedSchema.type, 'object');
    assert.equal(ask.params.requestedSchema.required, undefined, 'every field is optional');
    assert.deepEqual(props.sell, { type: 'string', title: 'Sells', description: 'What does the page sell?', enum: ['product', 'service'], enumNames: ['A product', 'A service'] });
    assert.equal(props.goals.type, 'string', 'the 2025-06-18 spec has no arrays: one list for a multi-pick');
    assert.equal(eng.seen[0].auth, 'Bearer k1');

    // declined: the agent asks instead
    answer = { action: 'decline' };
    const declined = await withForm.tool('design_questions');
    assert.equal(declined.asked_with, 'agent');
    assert.equal(declined.questions.length, 2);
    assert.match(declined.instruction, /AskUserQuestion/);

    // a client on the newer spec gets a list for a multi-pick question
    const newer = mcp(env, () => ({ action: 'accept', content: { goals: ['buy', 'call', 'nope'] } }));
    try {
      await newer.ask('initialize', { ...INIT({ elicitation: { form: {} } }), protocolVersion: '2025-11-25' });
      const n = await newer.tool('design_questions');
      assert.deepEqual(n.answers, { goals: { pick: ['buy', 'call'] } });
      assert.equal(newer.requests[0].params.requestedSchema.properties.goals.type, 'array');
    } finally { newer.close(); }

    // no elicitation capability: no request to the client, the questions come back
    await noForm.ask('initialize', INIT({}));
    const plain = await noForm.tool('design_questions');
    assert.equal(plain.asked_with, 'agent');
    assert.deepEqual(plain.questions.map(q => q.key), ['sell', 'goals']);
    assert.match(plain.instruction, /never as free text/);
    assert.equal(noForm.requests.length, 0);
  } finally { withForm.close(); noForm.close(); eng.close(); }
});

test('design_review, design_plan and design_check send the contract bodies; check reads a local file by path', async () => {
  const eng = await fakeEngine();
  const home = fs.mkdtempSync(path.join(dir, 'checkhome-'));
  const s = mcp({ VETTO_URL: eng.url, VETTO_KEYS: 'feedme=k1', VETTO_TOOLS: 'design', HOME: home });
  try {
    const page = { url: 'https://brand.com/', sections: [{ id: 'hero' }], answers: { sell: { pick: ['service'] } } };
    await s.tool('design_review', { page });
    await s.tool('design_plan', { review_id: 'r1' });
    await s.tool('design_plan', { review_id: 'r1', request: 'bigger headline', look: 'bold' });
    const built = path.join(home, 'new-version.html');
    fs.writeFileSync(built, '<main>mock</main>');
    assert.equal((await s.tool('design_check', { review_id: 'r1', path: built })).pass, true);
    await s.tool('design_check', { review_id: 'r1', html: '<b>inline</b>' });
    await assert.rejects(s.tool('design_check', { review_id: 'r1' }), /html, or as path/);
    await assert.rejects(s.tool('design_check', { review_id: 'r1', path: path.join(home, 'none.html') }), /Could not read/);
    assert.deepEqual(eng.seen.map(c => [c.method, c.url, c.body]), [
      ['POST', '/api/v1/design/review', { page }],
      ['POST', '/api/v1/design/plan', { review_id: 'r1' }],
      ['POST', '/api/v1/design/plan', { review_id: 'r1', request: 'bigger headline', look: 'bold' }],
      ['POST', '/api/v1/design/check', { review_id: 'r1', html: '<main>mock</main>' }],
      ['POST', '/api/v1/design/check', { review_id: 'r1', html: '<b>inline</b>' }],
    ]);
  } finally { s.close(); eng.close(); }
});

test('the install line with design: the design skill is installed and uninstall removes it', async () => {
  const script = await (await fetch(`${base}/api/v1/mcp/install.sh`)).text();
  const home = fs.mkdtempSync(path.join(dir, 'home-'));
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho "$@" >> "${home}/claude.log"\n`, { mode: 0o755 });
  const env = { HOME: home, PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`, VETTO_URL: base, VETTO_SIGNUP: '0' };
  const skills = path.join(home, '.claude', 'skills');

  await execFile('sh', ['-c', script], { env: { ...env, VETTO_TOOLS: 'design' }, encoding: 'utf8', timeout: 30000 });
  assert.match(fs.readFileSync(path.join(skills, 'vetto-design', 'SKILL.md'), 'utf8'), /^---\nname: vetto-design\n/);
  assert.ok(!fs.existsSync(path.join(skills, 'vetto')), 'no Lens skill for design alone');
  assert.match(fs.readFileSync(path.join(home, 'claude.log'), 'utf8'), /-e VETTO_TOOLS=design --/);

  await execFile('sh', ['-c', script], { env: { ...env, VETTO_TOOLS: 'lens,design' }, encoding: 'utf8', timeout: 30000 });
  assert.match(fs.readFileSync(path.join(skills, 'vetto', 'SKILL.md'), 'utf8'), /Vetto Lens in the chat/);
  assert.ok(fs.existsSync(path.join(skills, 'vetto-design', 'SKILL.md')));
  assert.match(fs.readFileSync(path.join(home, 'claude.log'), 'utf8'), /-e VETTO_TOOLS=lens,design --/);

  await execFile('sh', ['-c', script, 'sh', 'uninstall'], { env, encoding: 'utf8', timeout: 30000 });
  for (const p of ['vetto', 'vetto-design']) assert.ok(!fs.existsSync(path.join(skills, p)), `${p} is gone`);
});

test('the served design skill names only tools that exist, and the flow in order', async () => {
  const skill = await (await fetch(`${base}/api/v1/mcp/design-SKILL.md`)).text();
  assert.match(skill, /^---\nname: vetto-design\ndescription: .*improve my site's design.*redesign this page.*mock up a better version/s);
  const s = mcp({ VETTO_KEYS: `feedme=${key}`, VETTO_TOOLS: 'design' });
  try {
    const names = await toolNames(s);
    const named = [...new Set(skill.match(/\b(?:design|vetto|lens)_[a-z_]+/g))];
    assert.ok(named.length >= 6);
    assert.match(skill, /look: "bold"[\s\S]*request/, 'the skill offers the bold look and revisions by request');
    for (const n of named) assert.ok(names.includes(n), `${n} is a tool of the design set`);
    assert.match(skill, /no web pages yet/i);
    const order = ['design_questions', 'design_review', 'design_plan', 'design_check'].map(n => skill.indexOf(`\`${n}\``));
    assert.deepEqual([...order].sort((x, y) => x - y), order, 'the flow is in order');
  } finally { s.close(); }
});

// Break #4: vetto_brand gives the kit (with its hard rules), the Brain, the characters and the brand's files, within the chat's budget.
test('vetto_brand: kit, hard rules, Brain, characters and files, within 20,000 characters; downloads are the key\'s brand only', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vetto-home-'));
  const big = run(`INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (1, 9000, 'Voice', ?, ?, ?, 'fixed')`,
    'long rule '.repeat(3000), 'yes '.repeat(500), 'no '.repeat(500)).lastInsertRowid;
  const chars = fs.mkdtempSync(path.join(os.tmpdir(), 'vetto-chars-'));
  fs.mkdirSync(path.join(chars, 'ada'));
  fs.writeFileSync(path.join(chars, 'ada', 'face.png'), 'png');
  fs.writeFileSync(path.join(chars, 'ada', 'character.json'), JSON.stringify({ schema: 'vetto.character/1', id: 'ada', name: 'Ada', who: 'A baker', refs: [{ file: 'face.png', role: 'face', approved: true }] }));
  process.env.ENGINE_CHARACTERS_DIR = chars;
  const mine = token();   // its own key: the fence of 120 calls a minute is per key, and earlier tests used the others
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ana', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'owner', ?)`, uid, mine);
  const s = mcp({ VETTO_KEYS: `feedme=${mine}`, VETTO_HOME: home });
  try {
    const r = await s.raw('vetto_brand', { brand: 'feedme' });
    assert.ok(!r.isError, r.content[0].text);
    assert.ok(r.content[0].text.length <= 20000, `the answer is ${r.content[0].text.length} characters`);
    const o = JSON.parse(r.content[0].text);
    assert.ok(o.kit.hard_rules && 'ai_people' in o.kit.hard_rules, 'the kit carries hard_rules');
    assert.ok(o.kit.look.colours.length > 0 && o.kit.identity, 'the kit carries the look and the identity');
    assert.ok(!('store' in o.kit) && !('ads' in o.kit) && !('core' in o.kit), 'money, links and accounts stay out');
    assert.ok(o.brain.first.length > 0 && o.brain.sections.some(x => x.section === 'Voice'), 'the Brain comes as a summary by section');
    assert.equal(o.clipped, true, 'the long Brain entry is cut, not sent whole');
    assert.ok(o.characters.total > 0 && o.characters.items.length > 0);
    const logo = o.files.files.find(f => f.kind === 'logo');
    assert.ok(logo && /\/api\/v1\/brand\/files\/logo$/.test(logo.download), 'the logo is a download link');
    assert.ok(logo.saved_to && fs.statSync(logo.saved_to).size > 0, `the logo is downloaded to this machine: ${logo.save_error}`);
    assert.ok(!JSON.stringify(o).includes(mine), 'no key in the answer');
    assert.equal(typeof o.characters.items[0].pictures, 'number', 'the plain call has no picture links');
    const pic = (await s.tool('vetto_brand', { brand: 'feedme', part: 'characters' })).characters.items.flatMap(c => c.pictures)[0];
    assert.ok(pic && fs.existsSync(pic.saved_to), 'a character picture is downloaded from the characters part');
    // a part whole, the Brain by section
    const v = await s.tool('vetto_brand', { brand: 'feedme', part: 'brain', section: 'Voice', save: false });
    assert.ok(v.brain.entries.every(e => e.section === 'Voice') && !v.files && !v.kit);
    await assert.rejects(s.tool('vetto_brand', { brand: 'feedme', part: 'brain', section: 'Nope' }), /No Brain section/);
    // the files: a key is needed, a made-up name is refused
    assert.equal((await fetch(`${base}/api/v1/brand/files/logo`)).status, 401);
    assert.equal((await api('/brand/files/logo', { auth: mine })).status, 200);
    assert.equal((await api('/brand/files/character/ada/..%2F..%2Fpackage.json', { auth: mine })).status, 404);
    assert.equal((await api('/brand/files/font/__proto__', { auth: mine })).status, 404);
    assert.equal((await api('/brand/files/other', { auth: mine })).status, 404);
    assert.match((await (await api('/brand/kit', { auth: mine })).json()).app_url, /\/b\/feedme\/brand$/);
    assert.equal((await api('/brand/files/character/ada/face.png', { auth: mine })).status, 200);
  } finally { s.close(); delete process.env.ENGINE_CHARACTERS_DIR; fs.rmSync(chars, { recursive: true, force: true }); run('DELETE FROM brand_rules WHERE id = ?', big); fs.rmSync(home, { recursive: true, force: true }); }
});
