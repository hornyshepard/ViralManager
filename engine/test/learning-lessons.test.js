// Lessons (lib/learning/lessons.js): where the team's picks and the results agree, strongly, on a label value, Vetto
// proposes a precedent; it waits for an admin's yes, and only then becomes one (strong, or didn't work for a value both
// avoid). A no may be asked once more, never a third time. Brand-local. Nothing is paid.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-learning-lessons-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env') });

const { run, one } = await import('../lib/db.js');
const { B, withBrand } = await import('../lib/brand-context.js');
await import('../lib/posted.js');
await import('../lib/r16-data.js');
const anatomy = await import('../lib/anatomy.js');
const ledger = await import('../lib/ledger.js');
const store = await import('../lib/learning/store.js');
const lessons = await import('../lib/learning/lessons.js');
const memory = await import('../lib/learning/memory.js');
const nightly = await import('../lib/learning/nightly.js');

const NOW = Date.UTC(2026, 10, 19, 10);
let b = 0, n = 0;
const brand = fn => {
  const slug = `lessons-${++b}`;
  const id = Number(run(`INSERT INTO brands (slug, name, timezone) VALUES (?, ?, 'UTC')`, slug, slug).lastInsertRowid);
  return withBrand({ id, slug, name: slug }, () => { store.setLearning(true); return fn(id); });
};
const L = (n, lift) => ({ n, lift });
const both = (t, r) => ({ taste: { hook_type: { curiosity: t } }, results: { hook_type: { curiosity: r } } });
const precedentRow = () => one(`SELECT * FROM precedents WHERE brand_id = ? AND kind = 'hook_type' AND value = 'curiosity'`, B());
const waiting = () => store.proposals({ kind: 'precedent', status: 'pending' });

test('lesson only when taste and results agree past threshold', () => {
  assert.deepEqual(lessons.lessons(both(L(5, 0.4), L(6, 0.5))).map(x => [x.dim, x.value, x.taste, x.results, x.n]), [['hook_type', 'curiosity', 0.4, 0.5, { taste: 5, results: 6 }]]);
  assert.equal(lessons.lessons(both(L(5, 0.4), L(6, 0.5)))[0].sentence, 'Your picks favour curiosity (hook type), and results agree: it outperforms.');
  assert.equal(lessons.lessons(both(L(5, -0.4), L(6, -0.5)))[0].sentence, 'Your picks pass over curiosity (hook type), and results agree: it underperforms.');
  assert.deepEqual(lessons.lessons(both(L(5, 0.4), L(6, -0.5))), [], 'opposite signs: a disagreement, not a lesson');
  assert.deepEqual(lessons.lessons(both(L(5, 0.25), L(6, 0.5))), [], 'under PRECEDENT_LIFT');
  assert.deepEqual(lessons.lessons(both(L(4, 0.4), L(6, 0.5))), [], 'n=4');
  assert.deepEqual(lessons.lessons({ taste: {}, results: null }), []);
});

test('proposal waits; nothing becomes strong until approved', () => brand(() => {
  assert.equal(lessons.proposePrecedents(both(L(5, 0.4), L(6, 0.5))), 1);
  assert.equal(lessons.proposePrecedents(both(L(5, 0.4), L(6, 0.5))), 0, 'once while it waits');
  const [p] = waiting();
  assert.equal(p.ref, 'hook_type:curiosity');
  assert.equal(p.body, 'Your picks favour curiosity (hook type), and results agree: it outperforms.');
  assert.deepEqual(p.evidence, { taste: 0.4, results: 0.5, n: { taste: 5, results: 6 }, strength: 'strong' });
  assert.equal(precedentRow(), undefined, 'no precedent before the yes');
  assert.equal(memory.build().items.precedents.length, 0);
}));

test('approve makes a strong precedent cited in memory', () => brand(() => {
  const uid = Number(run('INSERT INTO users (name, role, api_token) VALUES (?, ?, ?)', 'Ada', 'admin', `tok-${Math.random()}`).lastInsertRowid);
  lessons.proposePrecedents(both(L(5, 0.4), L(6, 0.5)));
  const p = store.decideProposal(waiting()[0].id, 'approved', uid);
  store.APPLY.precedent(p, uid);
  const row = precedentRow();
  assert.equal(row.strength, 'strong');
  assert.equal(row.set_by, uid);
  assert.equal(row.source, 'result');
  const cited = memory.build().items.precedents;
  assert.deepEqual(cited.map(x => [x.id, x.kind, x.value]), [[row.id, 'hook_type', 'curiosity']]);
  assert.ok(memory.build().text.includes('- Preference: curiosity.'), memory.build().text);
  lessons.proposePrecedents(both(L(5, 0.4), L(6, 0.5)));
  assert.equal(waiting().length, 0, 'an approved lesson is not proposed again');
}));

test('a lesson both sides avoid becomes didn\'t work, never a strong precedent', () => brand(() => {
  lessons.proposePrecedents(both(L(5, -0.4), L(6, -0.5)));
  const p = store.decideProposal(waiting()[0].id, 'approved', null);
  store.APPLY.precedent(p, null);
  assert.equal(precedentRow().strength, 'didnt_work');
  assert.equal(memory.build().items.precedents.length, 0);
}));

test('rejected precedent re-proposed once, then never', () => brand(() => {
  const lesson = both(L(5, 0.4), L(6, 0.5));
  lessons.proposePrecedents(lesson);
  store.decideProposal(waiting()[0].id, 'rejected');
  assert.equal(lessons.proposePrecedents(lesson), 1, 'asked once more');
  const [again] = waiting();
  assert.equal(again.dedupe_key, 'precedent:hook_type:curiosity:2');
  store.decideProposal(again.id, 'rejected');
  assert.equal(lessons.proposePrecedents(lesson), 0, 'never a third time');
  assert.equal(store.proposals({ kind: 'precedent' }).length, 2);
  assert.equal(precedentRow(), undefined);
}));

test('precedent proposals are brand-local', () => {
  brand(() => lessons.proposePrecedents(both(L(5, 0.4), L(6, 0.5))));
  brand(() => {
    assert.equal(waiting().length, 0);
    assert.equal(lessons.proposePrecedents(both(L(5, 0.4), L(6, 0.5))), 1, 'its own first proposal');
  });
});

// The nightly job: the learners see the brand's picks and its Radar corpus; the lesson lands in the report.
const labels = hook => Object.fromEntries(Object.keys(anatomy.DIMENSIONS).map(k => [k, { value: k === 'hook_type' ? hook : 'unclear', confidence: 0.9 }]));
test('nightly proposes the lesson and the report says it waits', () => brand(async () => {
  for (const k of [...'aaaaaaaccc']) {
    const subject = { type: 'lesson_set', id: `s${++n}` };
    ledger.record({ vetto: true }, { kind: 'predict', action: 'rank', subject, at: new Date(NOW - 5 * 864e5).toISOString(),
      payload: { set: 'x', top: 'a', options: [['a', 'curiosity'], ['b', 'proof'], ['c', 'identity']].map(([key, hook]) => ({ key, features: { hook_type: hook } })) } });
    ledger.record({}, { kind: 'decide', action: 'pick', subject, at: new Date(NOW - 5 * 864e5 + 3600e3).toISOString(), payload: { chosen: k, shown: [], losers: [] } });
  }
  for (const [hook, outlier] of [['curiosity', 4], ['proof', 1]]) for (let i = 0; i < 5; i++) {
    run(`INSERT INTO radar_items (brand_id, url, author_name, analysis, analysis_status, pack) VALUES (?, ?, 'c', ?, 'done', ?)`, B(), `https://www.tiktok.com/@c/video/${++n}`,
      JSON.stringify({ anatomy: { version: anatomy.VERSION, labels: labels(hook) } }), JSON.stringify({ creator: { outlier }, stats: { views: 1000, upload_date: '20261001' } }));
  }
  const r = await nightly.run(new Date(NOW));
  assert.equal(r.failed, false, JSON.stringify(r.steps));
  assert.ok(r.report.lines.includes('Your picks favour curiosity (hook type), and results agree: it outperforms.'), JSON.stringify(r.report.lines));
  assert.ok(r.report.lines.includes('Your picks pass over proof (hook type), and results agree: it underperforms.'));
  assert.equal(r.report.lines.at(-1), '2 precedents are waiting for your yes.');
  assert.equal(waiting().length, 2);
}));
