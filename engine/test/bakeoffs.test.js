// Bake-offs and a brand's own model (lib/bakeoffs.js, the model router's PR 6): the estimate before any call, the record,
// the person's pick in their own words, the winner served at that brand only, the owner's tier choice in Stage → Spend,
// and the same through the API. Nothing here calls a model or spends.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-bakeoffs-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { withBrand, runWithoutBrand } = await import('../lib/brand-context.js');
const router = await import('../lib/router.js');
const bakeoffs = await import('../lib/bakeoffs.js');

let server, base, cookie, key, other;
const realFetch = globalThis.fetch;
let outside = 0;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
  other = Number(run(`INSERT INTO brands (slug, name) VALUES ('bakeoff-other', 'Other')`).lastInsertRowid);
  // nothing may leave the machine but the calls to this test's own server
  globalThis.fetch = async (url, opts) => { if (!String(url).startsWith(base)) { outside++; throw new Error('no call out'); } return realFetch(url, opts); };
});
after(() => { globalThis.fetch = realFetch; server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, { method = 'GET', body } = {}) => fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
  headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
const feedme = fn => withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, fn);
const otherBrand = fn => withBrand({ id: other, slug: 'bakeoff-other', name: 'Other' }, fn);

test('the estimate prices every candidate as the router does, before any call; 2 or 3 models, each one a model the kind may take', () => {
  const e = feedme(() => bakeoffs.estimate({ kind: 'text.write', candidates: ['claude-sonnet-5-5', 'claude-opus-5-5'], inputTokens: 1e6, outputTokens: 1e5 }));
  assert.deepEqual(e.candidates.map(c => [c.model, c.usd]), [['claude-sonnet-5-5', 3], ['claude-opus-5-5', 6]]);
  assert.equal(e.usd, 9);
  const v = feedme(() => bakeoffs.estimate({ kind: 'video.from_brief', candidates: ['seedance-2.0', 'seedance-2.0-mini'], seconds: 10 }));
  assert.equal(v.usd, 2.4);
  assert.equal(v.confirmed, false, 'Seedance 2.0\'s price is not confirmed, and the estimate says so');
  assert.throws(() => feedme(() => bakeoffs.estimate({ kind: 'text.write', candidates: ['claude-opus-5-5'] })), /2 or 3 models/);
  assert.throws(() => feedme(() => bakeoffs.estimate({ kind: 'video.from_brief', candidates: ['seedance-2.0', 'kling-v3-omni'] })), /video\.from_brief offers seedance-2\.0, seedance-2\.0-mini/);
  assert.throws(() => feedme(() => bakeoffs.estimate({ kind: 'text.write', candidates: ['claude-opus-5-5', 'bytedance/seedance-2.0'] })), /not a text model/);
  assert.equal(outside, 0);
});

test('a decided bake-off gives its kind the winner at that brand only; the pick needs the person\'s words and is in the decision log', () => {
  assert.equal(feedme(() => router.route('script').model), 'claude-sonnet-5-5');
  const b = feedme(() => bakeoffs.record({ kind: 'text.write', input: 'Three hooks for the group-order post', userId: 1,
    candidates: [{ model: 'claude-sonnet-5-5', output: 'A', usd: 0.02 }, { model: 'claude-opus-5-5', output: 'B', usd: 0.04 }], judged_by: { by: 'judge', model: 'claude-haiku-5-5', scores: { 'claude-opus-5-5': 0.8 } } }));
  assert.equal(b.winner, null);
  assert.equal(feedme(() => router.route('script').model), 'claude-sonnet-5-5', 'nothing changes before the pick');
  assert.throws(() => feedme(() => bakeoffs.decide(b.id, { winner: 'claude-opus-5-5', words: '' })), /own words/);
  assert.throws(() => feedme(() => bakeoffs.decide(b.id, { winner: 'claude-haiku-5-5', words: 'Haiku' })), /winner: one of/);
  const d = feedme(() => bakeoffs.decide(b.id, { winner: 'claude-opus-5-5', words: 'Opus writes the better hooks for us', userId: 1, said_in: 'chat' }));
  assert.equal(d.winner, 'claude-opus-5-5');
  assert.throws(() => feedme(() => bakeoffs.decide(b.id, { winner: 'claude-sonnet-5-5', words: 'again' })), /Already decided/);

  const r = feedme(() => router.route('script'));
  assert.deepEqual([r.model, r.source, r.ref], ['claude-opus-5-5', 'bakeoff', `bakeoff:${b.id}`]);
  assert.match(r.why, new RegExp(`the winner of bake-off ${b.id} at this brand`));
  assert.equal(feedme(() => router.route('talk').model), 'claude-sonnet-5-5', 'only the kind of the bake-off');
  assert.deepEqual(otherBrand(() => [router.route('script').model, router.route('script').source]), ['claude-sonnet-5-5', 'default'], 'another brand keeps the default (VETTO.md §12)');
  assert.equal(runWithoutBrand(() => router.route('script').model), 'claude-sonnet-5-5', 'outside any brand: the default');

  const row = one(`SELECT * FROM decision_log WHERE about = 'model' AND subject_type = 'bakeoff' AND subject_id = ?`, String(b.id));
  assert.equal(row.words, 'Opus writes the better hooks for us');
  assert.match(row.what, /text\.write: Claude Opus 5\.5 over Claude Sonnet 5\.5, from bake-off/);
  assert.equal(row.said_in, 'chat');
});

test('a media winner is offered first at its brand, with its why; the other model stays a choice', () => {
  const b = feedme(() => bakeoffs.record({ kind: 'video.from_brief', input: 'creative/studio/x/brief.json', userId: 1,
    candidates: [{ model: 'seedance-2.0', output: 'a.mp4', usd: 1.2 }, { model: 'seedance-2.0-mini', output: 'b.mp4', usd: 0.72 }] }));
  feedme(() => bakeoffs.decide(b.id, { winner: 'seedance-2.0-mini', words: 'The mini looked the same to us', userId: 1 }));
  const offer = feedme(() => router.offer('video.from_brief', { seconds: 8 }));
  assert.deepEqual(offer.map(m => [m.short, m.best]), [['seedance-2.0-mini', true], ['seedance-2.0', false]]);
  assert.equal(feedme(() => router.route('video.from_brief').source), 'bakeoff');
  assert.deepEqual(otherBrand(() => router.offer('video.from_brief').map(m => m.short)), ['seedance-2.0', 'seedance-2.0-mini']);
});

test('the owner\'s tier choice in Stage → Spend comes before a bake-off winner, is logged with their words, and goes back to the default', async () => {
  const page = await (await fetch(`${base}/stage/spend`, { headers: { cookie } })).text();
  assert.match(page, /<h2>Models for text<\/h2>/);
  assert.match(page, /<th scope="row">Writing: scripts, words, ads<\/th><td>Claude Opus 5\.5<\/td><td class="small">\$4 \/ \$20 per million tokens<\/td><td class="small">a bake-off winner here<\/td>/);
  assert.match(page, /Text calls are cents, so they do not stop for a yes/);

  const post = body => fetch(`${base}/stage/spend/models`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  let r = await post({ kind: 'video.from_brief', model: 'seedance-2.0' });
  assert.match(decodeURIComponent(r.headers.get('location')), /Only a text tier is chosen here/);
  r = await post({ kind: 'text.write', model: 'claude-fable-5-2', words: 'Fable for our launch week' });
  assert.match(decodeURIComponent(r.headers.get('location')), /Model saved/);
  assert.deepEqual(feedme(() => [router.route('script').model, router.route('script').source]), ['claude-fable-5-2', 'brand']);
  const row = one(`SELECT * FROM decision_log WHERE about = 'model' AND subject_type = 'tier' ORDER BY id DESC LIMIT 1`);
  assert.equal(row.words, 'Fable for our launch week');
  assert.match(row.what, /text\.write: Claude Fable 5\.2 for this brand, instead of Vetto's Claude Sonnet 5\.5/);
  await post({ kind: 'text.write', model: '' });
  assert.equal(feedme(() => router.route('script').source), 'bakeoff', 'back from the owner\'s choice: the bake-off winner again');

  // a task's own setting on the machine still wins over the brand's choice
  process.env.CLAUDE_PROOFREAD_MODEL = 'claude-haiku-4-5';
  try {
    feedme(() => bakeoffs.setTier('text.check', 'claude-sonnet-5-5', { userId: 1 }));
    assert.equal(feedme(() => router.route('proofread').model), 'claude-haiku-4-5');
    assert.equal(feedme(() => router.route('kb_pick').model), 'claude-sonnet-5-5');
  } finally { delete process.env.CLAUDE_PROOFREAD_MODEL; feedme(() => bakeoffs.setTier('text.check', null, { userId: 1 })); }
});

test('the same through the API: estimate, record, decide, list; vetto_route then names the bake-off', async () => {
  let j = await (await api('/bakeoffs/estimate', { method: 'POST', body: { kind: 'text.think', candidates: ['claude-opus-5-5', 'claude-fable-5-2'], inputTokens: 20000, outputTokens: 4000 } })).json();
  assert.equal(j.ok, true);
  assert.equal(j.estimate.usd, Math.round((0.08 + 0.08 + 0.16 + 0.16) * 1e6) / 1e6);
  j = await (await api('/bakeoffs', { method: 'POST', body: { kind: 'text.think', input: 'The brand profile of a bike-repair shop',
    candidates: [{ model: 'claude-opus-5-5', output: 'x', usd: 0.16 }, { model: 'claude-fable-5-2', output: 'y', usd: 0.32 }] } })).json();
  const id = j.bakeoff.id;
  const refused = await api(`/bakeoffs/${id}/decide`, { method: 'POST', body: { winner: 'claude-fable-5-2' } });
  assert.equal(refused.status, 400);
  j = await (await api(`/bakeoffs/${id}/decide`, { method: 'POST', body: { winner: 'claude-fable-5-2', words: 'Fable saw the tension Opus missed' } })).json();
  assert.equal(j.bakeoff.winner, 'claude-fable-5-2');
  j = await (await api('/route?task=profile')).json();
  assert.deepEqual([j.route.model, j.route.source], ['claude-fable-5-2', 'bakeoff']);
  j = await (await api('/bakeoffs?kind=text.think')).json();
  assert.deepEqual(j.bakeoffs.map(b => b.id), [id]);
  assert.equal((await api('/bakeoffs/99999/decide', { method: 'POST', body: { winner: 'x', words: 'y' } })).status, 404);
  assert.equal(outside, 0, 'nothing was called out');
});
