// Ledger capture for the carousel port: the checker's cover pick, the person's cover pick and why, the checker's repaints of
// finals, and the Hub pick of a daily option. The painter is stubbed; covers run with Claude in demo mode, the finals with
// a stubbed vision answer. Nothing is paid and no network is used.
import './as-feedme.js';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });

const CLEAN = { contains_text: false, contains_logo: false, contains_people: false, breaks_safety: [], matches_description: true, notes: '' };
const TEXTY = { ...CLEAN, contains_text: true };
const answers = [];
globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answers.shift() ?? CLEAN) }],
  stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });

const { modes } = await import('../lib/config.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const images = await import('../lib/images.js');
const drafts = await import('../lib/cover-drafts.js');
const finals = await import('../lib/finals.js');
const daily = await import('../lib/daily-set.js');
const carousel = await import('../lib/carousel.js');
const { db, run } = await import('../lib/db.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGP8z8Dwn4EIAABBrQEAzgFkdQAAAABJRU5ErkJggg==', 'base64');
images.setPainter(async () => ({ bytes: PNG, mediaType: 'image/png', usd: 0.01 }));
const mode = modes.claude;
after(() => { images.setPainter(null); modes.claude = mode; });

const events = (action, subjectType) => db.prepare('SELECT * FROM learning_events WHERE brand_id = 1 AND action = ? AND subject_type = ? ORDER BY id')
  .all(action, subjectType).map(r => ({ ...r, payload: JSON.parse(r.payload) }));
let since = 0;
beforeEach(() => { since = db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM learning_events').get().id; answers.length = 0; modes.claude = 'demo'; });
const fresh = (action, subjectType) => events(action, subjectType).filter(r => r.id > since);

test('the checker\'s pick is recorded when the round finishes', async () => {
  const id = carousel.create({ count: 3, title: 'Ledger cover' });
  const r = drafts.startRound(id, {});
  await r.done;
  const [e] = fresh('pick', 'cover_round');
  assert.ok(e);
  assert.equal(e.subject_id, `${id}:1`);
  assert.equal(e.actor_type, 'vetto');
  assert.equal(e.dedupe_key, `cover_drafts:${id}:1:checker`);
  assert.equal(e.payload.by, 'checker');
  assert.equal(e.payload.shown.length, 4);
  assert.equal(e.payload.chosen, e.payload.shown[0], 'equal scores: the lower idx');
  assert.deepEqual(e.payload.losers, e.payload.shown.slice(1));
  assert.equal(Object.keys(e.payload.scores).length, 4);
});

test('the person\'s cover pick and its why are recorded', async () => {
  const id = carousel.create({ count: 3, title: 'Ledger pick' });
  await drafts.startRound(id, {}).done;
  since = db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM learning_events').get().id;
  const shown = db.prepare('SELECT id FROM cover_drafts WHERE production_id = ? AND brand_id = 1 ORDER BY idx').all(id).map(d => d.id);
  drafts.pick(id, shown[2], { userId: 1, why: 'Calmer light' });
  const [p, w] = fresh('pick', 'cover_round').concat(fresh('why', 'cover_round'));
  assert.equal(p.actor_type, 'person');
  assert.equal(p.actor_id, 1);
  assert.equal(p.dedupe_key, `cover_drafts:${id}:1:pick`);
  assert.deepEqual(p.payload, { chosen: shown[2], shown, losers: [shown[0], shown[1], shown[3]], checker: shown[0], agrees: false });
  assert.equal(w.parent_id, p.id);
  assert.deepEqual(w.payload, { reason: 'Calmer light' });
});

test('a checker repaint of a final is recorded', async () => {
  modes.claude = 'real';
  const id = carousel.create({ count: 2, title: 'Ledger finals' });
  fs.writeFileSync(path.join(UPLOADS, `ledger-draft-${id}.png`), PNG);
  fs.writeFileSync(path.join(UPLOADS, `ledger-cover-${id}.png`), PNG);
  const draft = Number(run(`INSERT INTO cover_drafts (brand_id, production_id, round, idx, prompt, seed, file, passed) VALUES (1, ?, 1, 0, 'a calm lawn', 1000, ?, 1)`,
    id, `ledger-draft-${id}.png`).lastInsertRowid);
  carousel.setGenerated(id, carousel.slideKey(id, 0), { file: `ledger-cover-${id}.png`, w: 1, h: 1, ai: true });
  run('UPDATE productions SET cover_draft_id = ? WHERE id = ? AND brand_id = 1', draft, id);
  answers.push(CLEAN, TEXTY);   // slide 0 is checked first, then slide 1's first paint has text in it
  await finals.paintFinals(id);
  const got = fresh('repaint', 'carousel');
  assert.equal(got.length, 1);
  const [e] = got;
  assert.equal(e.subject_id, String(id));
  assert.equal(e.actor_type, 'vetto');
  assert.equal(e.dedupe_key, `finals:${id}:1:1`);
  assert.deepEqual(e.payload, { target: 1, mode: 'checker', instruction: 'no_text_in_image', usd: 0.01 });
});

function dailySet() {
  const set = Number(run(`INSERT INTO daily_sets (brand_id, day, status) VALUES (1, ?, 'done')`, `2026-11-${10 + Math.floor(Math.random() * 1e6)}`).lastInsertRowid);
  for (const k of [0, 1, 2]) {
    run(`INSERT INTO daily_options (brand_id, set_id, k, production_id, exploration, label) VALUES (1, ?, ?, ?, ?, ?)`, set, k, 900 + k, k === 2 ? 1 : 0, `Option ${k}`);
  }
  return set;
}

test('the Hub pick is recorded with the option keys, the new angle last and marked', () => {
  const set = dailySet();
  daily.pick(set, 2, { userId: 1, why: 'Something new' });
  const [p] = fresh('pick', 'daily_set');
  const [w] = fresh('why', 'daily_set');
  assert.equal(p.subject_id, String(set));
  assert.equal(p.dedupe_key, `daily_sets:${set}:pick`);
  assert.deepEqual(p.payload, {
    chosen: 2, production_id: 902, losers: [0, 1], exploration_k: 2, exploration_chosen: true,
    shown: [{ key: 0, production_id: 900 }, { key: 1, production_id: 901 }, { key: 2, production_id: 902, exploration: true }],
  });
  assert.equal(w.parent_id, p.id);
  assert.deepEqual(w.payload, { reason: 'Something new' });
});

test('a repeated pick adds no second row', () => {
  const set = dailySet();
  daily.pick(set, 0, { userId: 1 });
  // A double submit that got past the day's guard (the row is reset here to let it through) is kept once by its key.
  run('UPDATE daily_sets SET picked_k = NULL WHERE id = ? AND brand_id = 1', set);
  daily.pick(set, 0, { userId: 1 });
  assert.equal(fresh('pick', 'daily_set').length, 1);
  assert.equal(fresh('why', 'daily_set').length, 0, 'no why given, none recorded');
});
