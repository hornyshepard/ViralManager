// The autonomy ladder (lib/learning/autonomy.js): L0 suggests, L1 pre-selects Vetto's top pick for a person to
// confirm, L2 picks and sends an inbox draft through the injected send. The gate is read from the ledger (14 days of
// picks: how often the top was the pick, how often the picked piece went out unchanged). Up only on an admin's yes;
// down by itself when the gate fails. No TikTok call: send is a spy here.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-autonomy-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run } = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
await import('../lib/posted.js');
await import('../lib/r16-data.js');
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const calibration = await import('../lib/learning/calibration.js');
const autonomy = await import('../lib/learning/autonomy.js');
const nightly = await import('../lib/learning/nightly.js');

const NOW = Date.UTC(2026, 10, 19, 10);
const H = 3600e3, DAY = 24 * H;
const iso = t => new Date(t).toISOString();
let b = 0, n = 0;
const brand = fn => {
  const slug = `autonomy-${++b}`;
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
  return withBrand({ id, slug, name: slug }, () => { store.setLearning(true); return fn(id); });
};
// A predicted set (top a), picked; the picked piece sent as a draft, edited after the pick or posted with a new caption.
const pickSet = ({ match = true, sent = true, edited = false, captionChanged = null, at = NOW - 3 * DAY, vetto = false } = {}) => {
  const subject = { type: 'auto_set', id: `s${++n}` };
  const piece = k => ({ type: 'production', id: 900000 + 2 * n + (k === 'a' ? 0 : 1) });
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject, at: iso(at),
    payload: { set: 'x', top: 'a', options: ['a', 'b'].map((key, i) => ({ key, rank: i + 1, p: 0.5, piece: piece(key) })) } });
  const chosen = match ? 'a' : 'b';
  const pid = piece(chosen).id;
  ledger.record(vetto ? { vetto: true } : {}, { kind: 'decide', action: 'pick', subject, at: iso(at + H), payload: { chosen, shown: [], losers: [], production_id: pid, ...(vetto ? { autonomy: 'L2' } : {}) } });
  if (edited) ledger.record({}, { kind: 'change', action: 'edit', subject: { type: 'carousel', id: pid }, at: iso(at + 2 * H), payload: { changes: [{ field: 'title', before: 'x', after: 'y' }] } });
  if (sent) ledger.record({}, { kind: 'decide', action: 'send', subject: { type: 'production', id: pid }, at: iso(at + 3 * H), payload: { channel: 'tiktok_inbox' } });
  if (captionChanged !== null) ledger.record({}, { kind: 'outcome', action: 'posted', subject: { type: 'production', id: pid }, at: iso(at + 4 * H), payload: { posted: true, how: 'link', caption_changed: captionChanged } });
  return subject;
};
// 10 sets: 7 top matches; all 10 sent, 5 of them edited after the pick.
const boundary = () => { for (let i = 0; i < 10; i++) pickSet({ match: i < 7, edited: i % 2 === 0 }); calibration.score(NOW); };

test('gate passes at exactly 70% top match and 50% unchanged with 10 sets', () => brand(() => {
  boundary();
  pickSet({ at: NOW - 20 * DAY });   // outside the 14 days
  pickSet({ vetto: true });         // Vetto's own L2 pick proves nothing
  calibration.score(NOW);
  const g = autonomy.gate(NOW);
  assert.deepEqual([g.sets, g.topMatch, g.drafts, g.unchanged, g.passes], [10, 0.7, 10, 0.5, true], JSON.stringify(g));
}));

test('gate fails with 9 sets', () => brand(() => {
  for (let i = 0; i < 9; i++) pickSet();
  calibration.score(NOW);
  const g = autonomy.gate(NOW);
  assert.deepEqual([g.sets, g.topMatch, g.unchanged, g.passes], [9, 1, 1, false]);
  assert.match(g.reason, /9 of 10 sets/);
}));

test('a caption edit after the pick counts as changed', () => brand(() => {
  pickSet({ sent: false, captionChanged: true });
  pickSet({ sent: false, captionChanged: false });
  pickSet({ sent: false });   // neither sent nor posted: not a draft
  calibration.score(NOW);
  const g = autonomy.gate(NOW);
  assert.deepEqual([g.sets, g.drafts, g.unchanged], [3, 2, 0.5]);
}));

test('passing gate creates a level-up proposal, not a level change', () => brand(() => {
  boundary();
  const r = autonomy.step(NOW);
  assert.equal(autonomy.level(), 'L0');
  const [p] = store.proposals({ kind: 'autonomy' });
  assert.equal(p.title, 'Move to L1');
  assert.equal(p.ref, 'L1');
  assert.equal(p.evidence.passes, true);
  assert.equal(p.dedupe_key, 'autonomy:L1:2026-W47');
  assert.equal(r.line, 'Autonomy: L0. The gate passes; moving to L1 waits for your yes.');
  autonomy.step(NOW + H);
  assert.equal(store.proposals({ kind: 'autonomy' }).length, 1, 'once a week');
  store.APPLY.autonomy(store.decideProposal(p.id, 'approved'));
  assert.equal(autonomy.level(), 'L1');
}));

test('failing gate drops one level and records it', () => brand(async () => {
  store.setSetting('autonomy_level', 'L2');
  for (let i = 0; i < 10; i++) pickSet({ match: i < 5 });
  calibration.score(NOW);
  const r = autonomy.step(NOW);
  assert.equal(autonomy.level(), 'L1');
  const [e] = ledger.events({ kind: 'decide', action: 'change', subjectType: 'autonomy', subjectId: 'level' });
  assert.equal(e.actor_type, 'vetto');
  assert.deepEqual([e.payload.from, e.payload.to], ['L2', 'L1']);
  assert.match(r.line, /^Autonomy dropped from L2 to L1: top pick matched 50%/);
  assert.equal(store.proposals({ kind: 'autonomy' }).length, 0);
  store.setSetting('last_learning_day', null);
  const night = await nightly.run(new Date(NOW + DAY));
  assert.equal(autonomy.level(), 'L0', 'the nightly ladder step drops again');
  assert.ok(night.report.lines.some(l => l.startsWith('Autonomy dropped from L1 to L0')), JSON.stringify(night.report.lines));
  const items = store.snapshot('2026-11-20').items;
  assert.equal(items.ladder.level, 'L0');
  assert.ok(items.memory, 'the ladder merges with the memory items');
}));

test('autoPick does nothing below L2', () => brand(async () => {
  const set = { type: 'auto_set', id: 'below' };
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: set, payload: { set: 'x', top: 'a', options: [{ key: 'a', piece: { type: 'production', id: 1 } }, { key: 'b' }] } });
  const sent = [];
  for (const l of ['L0', 'L1']) {
    store.setSetting('autonomy_level', l);
    assert.equal(await autonomy.autoPick(set, { send: async p => { sent.push(p); return true; } }), null);
  }
  assert.equal(sent.length, 0);
  assert.equal(ledger.count({ kind: 'decide', action: 'pick', subjectType: 'auto_set', subjectId: 'below' }), 0);
}));

test('at L2 autoPick records a vetto pick and calls send once', () => brand(async () => {
  store.setSetting('autonomy_level', 'L2');
  const set = { type: 'auto_set', id: 'l2' };
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: set, payload: { set: 'x', top: 'b', options: [{ key: 'b', piece: { type: 'production', id: 77 } }, { key: 'a', piece: { type: 'production', id: 76 } }] } });
  const sent = [];
  const send = async p => { sent.push(p); return { draft: true }; };
  assert.deepEqual(await autonomy.autoPick(set, { send }), { picked: 'b', sent: true });
  assert.deepEqual(sent, [{ type: 'production', id: 77 }]);
  const [e] = ledger.events({ kind: 'decide', action: 'pick', subjectType: 'auto_set', subjectId: 'l2' });
  assert.equal(e.actor_type, 'vetto');
  assert.deepEqual(e.payload, { chosen: 'b', shown: ['b', 'a'], losers: ['a'], autonomy: 'L2', production_id: 77 });
  assert.equal(await autonomy.autoPick(set, { send }), null, 'already picked');
  assert.equal(sent.length, 1);
  const blocked = { type: 'auto_set', id: 'blocked' };
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: blocked, payload: { set: 'x', top: 'a', options: [{ key: 'a', blocked: true }, { key: 'b' }] } });
  assert.equal(await autonomy.autoPick(blocked, { send }), null);
  assert.equal(sent.length, 1);
}));

test('preselect returns predicted top at L1, null at L0', () => brand(() => {
  const set = { type: 'auto_set', id: 'pre' };
  ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject: set, payload: { set: 'x', top: 3, options: [{ key: 3 }, { key: 1 }] } });
  assert.equal(autonomy.preselect(set), null);
  store.setSetting('autonomy_level', 'L1');
  assert.equal(autonomy.preselect(set), 3);
  assert.equal(autonomy.preselect({ type: 'auto_set', id: 'none' }), null);
  store.setLearning(false);
  assert.equal(autonomy.preselect(set), null, 'learning off: nothing pre-selected');
}));
