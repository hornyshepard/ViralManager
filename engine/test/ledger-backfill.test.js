// Ledger backfill (Task 10): history written once, never doubling live capture, for the current brand only.
// Pre-ledger rows are seeded by direct SQL; live rows by the app's own code, then the backfill must add nothing for them.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-backfill-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/blob-sheet.png']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '50', CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef' });

const { createApp } = await import('../server.js');
const { db, run, one } = await import('../lib/db.js');
const { B, withBrand } = await import('../lib/brand-context.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const ledger = await import('../lib/ledger.js');
const { backfill } = await import('../lib/ledger-backfill.js');
const taste = await import('../lib/taste.js');
const hooks = await import('../lib/hooks.js');
const store = await import('../lib/store-page.js');
const proposals = await import('../lib/proposals.js');
const remix = await import('../lib/remix.js');
const production = await import('../lib/production.js');
const carousel = await import('../lib/carousel.js');
const statics = await import('../lib/statics.js');
const pictures = await import('../lib/pictures.js');
const adapt = await import('../lib/adapt.js');
const posted = await import('../lib/posted.js');
const ailabel = await import('../lib/ailabel.js');
const trace = await import('../lib/trace.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_bf_1'); return 'bld_bf_1'; },
  get: async ({ to }) => { fs.writeFileSync(to, PNG); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});
const server = createApp().listen(0);
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
const cookie = login.headers.get('set-cookie').split(';')[0];
const post = (u, body = {}) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const rows = () => db.prepare('SELECT * FROM learning_events ORDER BY id').all();
const ADS = [0, 1, 2].map(i => ({ title: `Adaptation ${i}`, hook: `hook ${i}`, beats: 'b' }));
const saveOf = () => Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis, analysis_status, status)
  VALUES (1, ?, 'tiktok', 'save', 'a', 't', ?, 'done', 'analyzed')`, `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`,
JSON.stringify({ format_name: 'Chart', adaptations: ADS })).lastInsertRowid);
const mkBrand = (slug) => Number(db.prepare(`INSERT INTO brands (slug, name, timezone, onboarded_at) VALUES (?, ?, 'UTC', CURRENT_TIMESTAMP)`).run(slug, slug).lastInsertRowid);
const mkSprint = (n) => Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (?, ?, 'x')`, B(), n).lastInsertRowid);
const mkConcept = (sprint, hook) => Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, source, status, anchor, anchor_words)
  VALUES (?, ?, 'a', ?, 'm', 'POV', 'demo', 'proposed', 'x', 'y')`, B(), sprint, hook).lastInsertRowid);
const T0 = '2026-01-02 03:04:05';
const T0_ISO = '2026-01-02T03:04:05.000Z';
const cells = [{ segment: 0, format: 0, hear: 'Okay so', read: 'x' }];

// ---- the pre-ledger history, one row per source (brand 1) and a little for another brand
const seed = {};
function seedHistory() {
  seed.taste = Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, created_at, reason_at) VALUES (?, 'radar_save', 9001, 'no', 'Old chart post', 'off brand', 1, ?, '2026-01-02 04:00:00')`, B(), T0).lastInsertRowid);
  const sprint = mkSprint(41), concept = mkConcept(sprint, 'Old hook line');
  seed.gate = Number(run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, score, reason, created_at) VALUES (?, ?, 1, 1, 1, 4, 'good', ?)`, B(), concept, T0).lastInsertRowid);
  seed.concept = concept;
  const mid = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', B(), 'old', 'done', JSON.stringify({ cells })).lastInsertRowid);
  seed.matrix = mid;
  run(`INSERT INTO hook_choices (brand_id, matrix_id, cell, verdict, chosen_by, chosen_at) VALUES (?, ?, 'A1', 'keep', 1, ?)`, B(), mid, T0);
  const rid = Number(run('INSERT INTO store_reads (brand_id, app_id, country, data) VALUES (?, ?, ?, ?)', B(), '9', 'nl', '{}').lastInsertRowid);
  seed.audit = Number(run('INSERT INTO store_audits (brand_id, read_id, status, result) VALUES (?, ?, ?, ?)', B(), rid, 'done', JSON.stringify({ texts: [{ field: 'title', next: 'Old title' }] })).lastInsertRowid);
  run(`INSERT INTO store_choices (brand_id, audit_id, field, verdict, chosen_by, chosen_at) VALUES (?, ?, 'title', 'keep', 1, ?)`, B(), seed.audit, T0);
  seed.proposal = proposals.propose({ section: 'Voice', text: 'Old proposal text.', why: 't', source: 'test' });
  run(`UPDATE brand_proposals SET status = 'used', decided_by = 1, decided_at = ?, decided_how = 'edit' WHERE id = ?`, T0, seed.proposal);
  const item = saveOf(), remixes = [0, 1, 2].map(i => ({ axis: 'brand', title: `Remix ${i}`, hook: 'h' }));
  seed.remix = Number(run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes, used, created_by, created_at) VALUES (?, ?, 'done', ?, ?, 1, ?)`, B(), item, JSON.stringify(remixes), JSON.stringify([{ k: 1, by: 1 }]), T0).lastInsertRowid);
  seed.item = item;
  seed.say = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, user_id, text, created_at) VALUES (?, ?, 'user', 1, 'old words', ?)`, B(), saveOf(), T0).lastInsertRowid);
  seed.prod = Number(run(`INSERT INTO productions (brand_id, kind, upload_kind, title, adaptation, status, radar_item_id, created_by, created_at, publish_id, publish_at, publish_by, tiktok_video_id, tiktok_linked_at)
    VALUES (?, 'generate', 'video', 'Old', 1, 'done', ?, 1, ?, 'v_old_1', ?, 1, '7400000000000000001', ?)`, B(), item, T0, T0, T0).lastInsertRowid);
  seed.pj = Number(run(`INSERT INTO picture_jobs (brand_id, production_id, target, mode, note, status, usd, approved_by, approved_at) VALUES (?, ?, 'main', 'new', 'warmer', 'done', 0.04, 1, ?)`, B(), seed.prod, T0).lastInsertRowid);
  seed.manual = Number(run(`INSERT INTO manual_posts (brand_id, production_id, platform, post_id, url, posted_by, posted_at) VALUES (?, ?, 'instagram', 'p1', 'https://x.test/p1', 1, ?)`, B(), seed.prod, T0).lastInsertRowid);
  seed.decision = Number(run(`INSERT INTO decisions (brand_id, sprint_id, outcome, evaluation, note, decided_by, created_at) VALUES (?, ?, 'scale', '{"a":1}', 'ok', 1, ?)`, B(), sprint, T0).lastInsertRowid);
  seed.gen = Number(run(`INSERT INTO generations (brand_id, task, model, cost_usd, ms, stop_reason, ref_id, created_at) VALUES (?, 'judge', 'claude-sonnet-5-5', 0.01, 5, 'end_turn', 3, ?)`, B(), T0).lastInsertRowid);
}
const OTHER = mkBrand('bfother');
withBrand(OTHER, () => {
  run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, user_id, created_at) VALUES (?, 'radar_save', 9002, 'yes', 'Other brand post', 1, ?)`, OTHER, T0);
  run(`INSERT INTO generations (brand_id, task, model, cost_usd, created_at) VALUES (?, 'judge', 'm', 0.01, ?)`, OTHER, T0);
});
seedHistory();

const SOURCES = ['taste_reasons', 'gate_votes', 'hook_choices', 'store_choices', 'brand_proposals', 'remix_sets', 'productions_pick', 'adapt_say',
  'picture_jobs', 'posting_send', 'posting_link', 'posting_manual', 'sprint_decisions', 'generations'];

test('a dry run counts per source and writes nothing', () => {
  assert.equal(ledger.count(), 0, 'nothing in the ledger yet');
  const r = backfill({ dryRun: true });
  assert.equal(r.dryRun, true);
  for (const s of SOURCES) assert.ok(r.sources[s]?.new >= 1, `${s} has something to write`);
  assert.equal(r.sources.taste_reasons.new, 2, 'the veto and its why');
  assert.equal(ledger.count(), 0, 'and wrote nothing');
  assert.ok(r.lost.length >= 4);
});

test('a real run writes them, marked backfill with the original time, and a second run adds nothing', () => {
  const dry = backfill({ dryRun: true });
  const r = backfill();
  assert.equal(r.total, dry.total, 'the dry run said what the run did');
  assert.equal(ledger.count(), r.total);
  assert.ok(rows().every(e => e.source === 'backfill' && JSON.parse(e.provenance).source === 'backfill'));
  const veto = rows().find(e => e.dedupe_key === `taste_reasons:${seed.taste}:0`);
  assert.equal(`${veto.kind}/${veto.action}`, 'decide/veto'); assert.equal(veto.at, T0_ISO); assert.equal(veto.actor_id, 1);
  const why = rows().find(e => e.dedupe_key === `taste_reasons:${seed.taste}:0:why:1`);
  assert.equal(why.parent_id, veto.id); assert.equal(JSON.parse(why.payload).reason, 'off brand');
  assert.equal(rows().find(e => e.dedupe_key === `brand_proposals:${seed.proposal}:use`).at, T0_ISO);
  assert.equal(JSON.parse(rows().find(e => e.dedupe_key === `brand_proposals:${seed.proposal}:use`).payload).verdict_label, 'edited');
  assert.equal(rows().find(e => e.dedupe_key === `generations:${seed.gen}`).at, T0_ISO);
  const again = backfill();
  assert.equal(again.total, 0);
  assert.equal(ledger.count(), r.total);
});

test('only the given brand is touched', () => {
  assert.equal(db.prepare('SELECT COUNT(*) n FROM learning_events WHERE brand_id = ?').get(OTHER).n, 0, 'brand 1 run left the other brand alone');
  const r = withBrand(OTHER, () => backfill());
  assert.equal(r.total, 2);
  const o = db.prepare('SELECT * FROM learning_events WHERE brand_id = ?').all(OTHER);
  assert.equal(o.length, 2); assert.ok(o.every(e => e.source === 'backfill'));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM learning_events WHERE brand_id = 1').get().n, rows().length - 2);
});

// ---- live capture first, then the backfill: one row per thing, never two
const subjectEvents = (type, id) => rows().filter(e => e.subject_type === type && e.subject_id === String(id));
function live(type, id, fn) {
  return Promise.resolve(fn()).then(() => {
    const before = subjectEvents(type, id).length;
    assert.ok(before >= 1, `live capture wrote ${type}:${id}`);
    backfill();
    const after = subjectEvents(type, id);
    assert.equal(after.length, before, `the backfill added nothing to ${type}:${id}`);
    assert.ok(after.every(e => e.source === 'live'), 'and no backfill row on it');
  });
}

test('live taste: veto, why, withdraw, and the same id recorded again', async () => {
  await live('radar_item', 7001, () => {
    const id = taste.record({ kind: 'radar_save', refId: 7001, verdict: 'no', what: 'Live post', userId: 1 });
    taste.explain(id, 'nope', { userId: 1 });
    assert.equal(taste.withdraw('radar_save', 7001), true);
    taste.record({ kind: 'radar_save', refId: 7001, verdict: 'no', what: 'Live post again', userId: 1 });
  });
});
test('live taste after a brand undo has a counter above 0, so its key is not the backfill key', async () => {
  taste.record({ kind: 'radar_save', refId: 7101, verdict: 'no', what: 'x', userId: 1 });
  assert.equal(taste.withdraw('radar_save', 7101), true);
  const id = taste.record({ kind: 'radar_save', refId: 7102, verdict: 'no', what: 'After the undo', userId: 1 });
  const e = subjectEvents('radar_item', 7102)[0];
  assert.equal(e.dedupe_key, `taste_reasons:${id}:${ledger.countSafe({ kind: 'decide', action: 'undo' })}`);
  assert.notEqual(e.dedupe_key, `taste_reasons:${id}:0`);
  await live('radar_item', 7102, () => {});
});
test('a taste subject with several rows: an old row is backfilled, with its why, though a newer one was live', async () => {
  const mk = (what, reason) => Number(run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, reason, user_id, created_at, reason_at) VALUES (?, 'radar_save', 7301, 'no', ?, ?, 1, ?, ?)`, B(), what, reason, T0, reason ? T0 : null).lastInsertRowid);
  const a = mk('Old one', 'too long'), b = mk('Old two', '');
  const c = taste.record({ kind: 'radar_save', refId: 7301, verdict: 'no', what: 'New live one', userId: 1 });
  const liveKey = subjectEvents('radar_item', 7301)[0].dedupe_key;
  backfill();
  const keys = subjectEvents('radar_item', 7301).map(e => e.dedupe_key).sort();
  assert.deepEqual(keys, [liveKey, `taste_reasons:${a}:0`, `taste_reasons:${a}:0:why:1`, `taste_reasons:${b}:0`].sort());
  assert.ok(c > b);
  assert.equal(backfill().total, 0);
});
test('live hook veto goes through taste and is not doubled', async () => {
  const mid = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', B(), 'v', 'done', JSON.stringify({ cells })).lastInsertRowid);
  const cid = Number(run(`INSERT INTO hook_choices (brand_id, matrix_id, cell, verdict, chosen_by, chosen_at) VALUES (?, ?, 'A1', 'veto', 1, ?)`, B(), mid, T0).lastInsertRowid);
  hooks.choose(mid, 'A1', 'veto', 1); hooks.choose(mid, 'A1', 'veto', 1); hooks.choose(mid, 'A1', 'veto', 1);
  assert.ok(cid);
  await live('hook_cell', mid * 100, () => {});
});
test('live hook keep and store keep are not doubled', async () => {
  const mid = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', B(), 'k', 'done', JSON.stringify({ cells })).lastInsertRowid);
  await live('hook_cell', mid * 100, () => hooks.choose(mid, 'A1', 'keep', 1));
  const rid = Number(run('INSERT INTO store_reads (brand_id, app_id, country, data) VALUES (?, ?, ?, ?)', B(), '2', 'nl', '{}').lastInsertRowid);
  const aid = Number(run('INSERT INTO store_audits (brand_id, read_id, status, result) VALUES (?, ?, ?, ?)', B(), rid, 'done', JSON.stringify({ texts: [{ field: 'title', next: 'Live title' }] })).lastInsertRowid);
  await live('store_cell', aid * 100, () => store.choose(aid, 'title', 'keep', 1));
});
test('live Gate 1 vote is not doubled, even after an undo and a re-vote', async () => {
  const cid = mkConcept(mkSprint(42), 'Live gate hook');
  await live('gate1', cid, async () => {
    await post(`/gates/1/${cid}`, { vote: '0', score: '2', reason: 'generic' });
    await post('/gates/1/undo');
    await post(`/gates/1/${cid}`, { vote: '1', score: '4' });
  });
});
test('a Gate 1 vote after another concept\'s undo has a later key than the backfill key', async () => {
  const sprint = mkSprint(43), c1 = mkConcept(sprint, 'First hook'), c2 = mkConcept(sprint, 'Second hook');
  // fresh row ids, so the backfill key :0 of the live vote's id is not already taken by an earlier test's vote
  for (let u = 10; u < 16; u++) run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, score, created_at) VALUES (?, ?, 1, ?, 1, 3, ?)`, B(), mkConcept(sprint, `Filler ${u}`), u, T0);
  await post(`/gates/1/${c1}`, { vote: '0', score: '2' });
  await post('/gates/1/undo');
  await post(`/gates/1/${c2}`, { vote: '1', score: '5' });
  const e = subjectEvents('gate1', c2)[0];
  assert.match(e.dedupe_key, /^gate_votes:\d+:[1-9]\d*$/);
  await live('gate1', c2, () => {});
});
test('two people vote on one concept: the live vote is not doubled and the other vote is backfilled', async () => {
  const cid = mkConcept(mkSprint(44), 'Shared hook');
  const other = Number(run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, score, created_at) VALUES (?, ?, 1, 2, 0, 1, ?)`, B(), cid, T0).lastInsertRowid);
  await post(`/gates/1/${cid}`, { vote: '1', score: '4' });
  const liveEv = subjectEvents('gate1', cid);
  assert.equal(liveEv.length, 1);
  backfill();
  const all2 = subjectEvents('gate1', cid);
  assert.equal(all2.length, 2);
  const bf = all2.find(e => e.source === 'backfill');
  assert.equal(bf.dedupe_key, `gate_votes:${other}:0`); assert.equal(bf.actor_id, 2);
  assert.equal(backfill().total, 0);
});
test('a gate vote whose concept is gone is counted skipped', () => {
  const NB = mkBrand('bfgone');
  withBrand(NB, () => {
    db.exec('PRAGMA foreign_keys = OFF');
    try { run(`INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, score, created_at) VALUES (?, 99999, 1, 1, 1, 3, ?)`, NB, T0); } finally { db.exec('PRAGMA foreign_keys = ON'); }
    const r = backfill();
    assert.equal(r.sources.gate_votes.new, 0); assert.equal(r.sources.gate_votes.skipped, 1);
  });
});
test('live proposals: use and dismiss are not doubled', async () => {
  const a = proposals.propose({ section: 'Voice', text: 'Live use.', why: 't', source: 'test' });
  const b = proposals.propose({ section: 'Voice', text: 'Live dismiss.', why: 't', source: 'test' });
  await live('proposal', a, () => proposals.use(a, 1));
  await live('proposal', b, () => proposals.dismiss(b, 1, 'no'));
});
test('live remix pick, develop pick and adapt say are not doubled', async () => {
  const item = saveOf();
  const remixes = [0, 1, 2].map(i => ({ axis: 'brand', title: `Remix ${i}`, hook: 'h', keeps: 'k', twist: 't' }));
  const set = Number(run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes) VALUES (1, ?, 'done', ?)`, item, JSON.stringify(remixes)).lastInsertRowid);
  await live('remix_set', set, () => remix.use(item, set, 1, 1));
  assert.equal(subjectEvents('radar_item', item).filter(e => e.action === 'message').length, 1, 'remix use said it through adapt');
  const item2 = saveOf();
  const pid = production.develop(item2, 1, { userId: 1 });
  await live('production', pid, () => {});
  assert.equal(subjectEvents('production', pid).filter(e => e.action === 'pick').length, 1);
  const item3 = saveOf();
  await live('radar_item', item3, () => { adapt.say(item3, 1, 'Make it shorter'); });
});
test('a live adapt keep on a second message has a later key than the backfill key', async () => {
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, why, signal, analysis, analysis_status, analysis_mode) VALUES (?, 'https://www.tiktok.com/@a/video/78', 'us', 'save', ?, 'done', 'claude')`, B(), JSON.stringify({ adaptations: [] })).lastInsertRowid);
  const msg = (hook) => Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan, needs, mode) VALUES (?, ?, 'assistant', 'here', ?, '[]', 'claude')`, B(), item, JSON.stringify({ title: 'Plan', hook })).lastInsertRowid);
  const m1 = msg('first plan'), m2 = msg('second plan');
  adapt.savePlan(item, m1, 1); adapt.savePlan(item, m2, 1);
  assert.match(subjectEvents('adapt_plan', m2)[0].dedupe_key, new RegExp(`^adapt_messages:${m2}:keep:[1-9]`));
  await live('adapt_plan', m2, () => {});
  await live('adapt_plan', m1, () => {});
});
test('a carousel from an adaptation with beats and a live save is not backfilled as edits as well', async () => {
  const item = Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis, analysis_status, status) VALUES (1, ?, 'tiktok', 'save', 'a', 't', ?, 'done', 'analyzed')`,
    `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, JSON.stringify({ adaptations: [{ title: 'One', hook: 'h', timed_beats: [{ on_screen: 'Beat one' }, { on_screen: 'Beat two' }] }] })).lastInsertRowid);
  const id = carousel.create({ radarItemId: item, adaptation: 0, userId: 1 });
  carousel.save(id, { text_0: 'Beat one', text_1: 'Beat two, our way' });
  assert.ok(subjectEvents('carousel', id).some(e => e.action === 'edit' && e.source === 'live'));
  await live('carousel', id, () => {});
  // and without a live save the same beats do give a backfilled edit
  const id2 = carousel.create({ radarItemId: item, adaptation: 0, userId: 1 });
  const slides = JSON.parse(one('SELECT slides FROM productions WHERE id = ?', id2).slides); slides[1].text = 'Changed before the ledger';
  run('UPDATE productions SET slides = ? WHERE id = ?', JSON.stringify(slides), id2);
  backfill();
  const e = subjectEvents('carousel', id2).find(x => x.action === 'edit');
  assert.equal(e.source, 'backfill'); assert.deepEqual(JSON.parse(e.payload).changes, [{ field: 'slides[1].text', before: 'Beat two', after: 'Changed before the ledger' }]);
});
test('live carousel pick, slide edit and picture repaint are not doubled', async () => {
  const id = carousel.create({ count: 2, userId: 1 });
  carousel.save(id, { text_0: 'first', text_1: 'second' });
  carousel.save(id, { text_0: 'first', text_1: 'second, better' });
  await live('carousel', id, () => {});
  const sid = await statics.create({ headline: 'Dinner, decided' });
  await (await pictures.start(sid, [{ target: 'main', note: 'cooler light' }], { userId: 1 })).done;
  const job = one('SELECT id FROM picture_jobs WHERE production_id = ?', sid);
  await live('picture_job', job.id, () => {});
});

const finished = (caption) => {
  const file = `bf-test-${Math.random().toString(16).slice(2)}.mp4`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', path.join(UPLOADS, file)]);
  return Number(run(`INSERT INTO productions (brand_id, kind, upload_kind, title, adaptation, status, duration, outputs, overlay) VALUES (1, 'upload', 'video', 'T', 0, 'done', 1, ?, ?)`,
    JSON.stringify([{ kind: 'video', file, label: 'Video 9:16', mime: 'video/mp4' }]), JSON.stringify({ caption })).lastInsertRowid);
};
test('live send, link and manual posts are not doubled', async () => {
  const now = Math.floor(Date.now() / 1000);
  run('DELETE FROM tiktok_accounts');
  run(`INSERT INTO tiktok_accounts (brand_id, mode, open_id, access_token, refresh_token, expires_at, refresh_expires_at, scope) VALUES (1, 'real', 'open-bf', 'tok-a', 'tok-b', ?, ?, 'video.list,video.upload')`, now + 86400, now + 86400);
  const real = globalThis.fetch;
  const vid = '7600000000000000001';
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/v2/post/publish/inbox/video/init/')) return new Response(JSON.stringify({ data: { publish_id: 'v_pub_bf', upload_url: 'https://upload.test/put' }, error: { code: 'ok' } }), { headers: { 'content-type': 'application/json' } });
    if (u === 'https://upload.test/put') return new Response('', { status: 200 });
    if (u.startsWith('https://open.tiktokapis.com/v2/video/query/')) return new Response(JSON.stringify({ data: { videos: [{ id: vid, video_description: 'x', view_count: 1 }] }, error: { code: 'ok' } }), { headers: { 'content-type': 'application/json' } });
    return real(url, opts);
  };
  try {
    const a = finished('cap');
    await ailabel.sendProduction(a, { userId: 2 });
    await live('production', a, () => posted.link(a, `https://www.tiktok.com/@feedme/video/${vid}`));
    assert.equal(subjectEvents('production', a).filter(e => e.action === 'send').length, 1);
    assert.equal(subjectEvents('production', a).filter(e => e.action === 'posted').length, 1);
    const b = finished('Queue');
    await live('production', b, () => { posted.markWithoutLink(b, { userId: 2 }); });
    const c = finished('Again');
    await live('production', c, () => {
      posted.markWithoutLink(c, { userId: 2 });
      posted.unmark(one('SELECT id FROM manual_posts WHERE production_id = ?', c).id, { userId: 2 });
      posted.markWithoutLink(c, { userId: 2 });
    });
  } finally { globalThis.fetch = real; }
});
test('a live generation is not doubled', async () => {
  const id = trace.context({ ref_id: 7 }, () => trace.record({ task: 'judge', model: 'claude-sonnet-5-5', usage: { input_tokens: 10, output_tokens: 5 }, ms: 3, stop_reason: 'end_turn' }));
  assert.ok(id);
  await live('generation', id, () => {});
});

// ---- the real run's failure handling
test('a run that lost a write is finished by running it again, and writes nothing twice', () => {
  const NB = mkBrand('bfpartial');
  withBrand(NB, () => {
    run(`INSERT INTO taste_reasons (brand_id, kind, ref_id, verdict, what, user_id, created_at) VALUES (?, 'radar_save', 1, 'no', 'x', 1, ?)`, NB, T0);
    for (let i = 0; i < 2; i++) run(`INSERT INTO generations (brand_id, task, model, cost_usd, created_at) VALUES (?, 'judge', 'm', 0.01, ?)`, NB, T0);
    const w = console.warn; console.warn = () => {};
    let r1; try { ledger._failNext(); r1 = backfill(); } finally { console.warn = w; }
    assert.equal(Object.values(r1.sources).reduce((n, x) => n + x.failed, 0), 1);
    assert.equal(r1.total, 2);
    const r2 = backfill();
    assert.equal(r2.total, 1); assert.equal(Object.values(r2.sources).reduce((n, x) => n + x.failed, 0), 0);
    assert.equal(backfill().total, 0);
    assert.equal(ledger.count(), 3);
  });
});
test('a source that throws is named, rolled back, and the others still run; a missing time is said', () => {
  const NB = mkBrand('bfthrows');
  withBrand(NB, () => {
    const m = Number(run('INSERT INTO hook_matrices (brand_id, brief, status, result) VALUES (?, ?, ?, ?)', NB, 'b', 'done', '{"cells":"not a list"}').lastInsertRowid);
    run(`INSERT INTO hook_choices (brand_id, matrix_id, cell, verdict, chosen_by, chosen_at) VALUES (?, ?, 'A1', 'keep', 1, ?)`, NB, m, T0);
    run(`INSERT INTO generations (brand_id, task, model, cost_usd, created_at) VALUES (?, 'judge', 'm', 0.01, NULL)`, NB);
    const r = backfill();
    assert.deepEqual(r.errors.map(e => e.source), ['hook_choices']);
    assert.equal(r.sources.hook_choices.new, 0);
    assert.equal(r.sources.generations.new, 1);
    const g = ledger.events({ kind: 'cost' })[0];
    assert.equal(JSON.parse(JSON.stringify(g.payload)).approx_at, true);
  });
});

// ---- the script runs without the server: every table a source reads must exist after the backfill's own imports
test('on a fresh database, with only the backfill module loaded, every source can read its table', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-backfill-fresh-'));
  try {
    const code = `const { backfill } = await import('./lib/ledger-backfill.js'); const { withBrand } = await import('./lib/brand-context.js'); const { db } = await import('./lib/db.js');
      const r = withBrand(db.prepare('SELECT id FROM brands ORDER BY id LIMIT 1').get().id, () => backfill({ dryRun: true })); console.log('RESULT ' + JSON.stringify(r.errors));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, ENGINE_DATA_DIR: d }, encoding: 'utf8' });
    assert.match(out, /RESULT \[\]/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
