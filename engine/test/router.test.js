// The model router (lib/router.js) and its one price table (lib/models.js), PR 1 of research/model-router/PLAN.md.
// The day-one rule: every answer is today's choice, model by model, at today's price, so moving the callers onto the
// router (PR 2) changes nothing. Each old table is checked against lib/models.js; where they differ, the difference has
// to be in models.KNOWN_DIFFERENCES, a list that only shrinks. Nothing here calls a model or spends.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const router = await import('../lib/router.js');
const models = await import('../lib/models.js');
const { config } = await import('../lib/config.js');
const trace = await import('../lib/trace.js');
const flows = await import('../lib/flows.js');
const production = await import('../lib/production.js');
const swap = await import('../lib/character-swap.js');
const voice = await import('../lib/voice.js');
const realbg = await import('../lib/real-background.js');
const images = await import('../lib/images.js');
const textcheck = await import('../lib/textcheck.js');
const kbPick = await import('../lib/kb-pick.js');
const stagePrompt = await import('../lib/prompts/stage.js');
const { RANK_MODEL } = await import('../lib/prompts/learning.js');
const gate = await import('../../production/hypit/packages/provider-cloudflare/src/gate.js');

// No call leaves the machine while the router answers.
let calls = 0;
const realFetch = globalThis.fetch;
before(() => { globalThis.fetch = async () => { calls++; throw new Error('the router must not call out'); }; });
after(() => { globalThis.fetch = realFetch; });

test('every task kind answers with a model, a price, a reason and where the choice came from', () => {
  for (const kind of router.KINDS) {
    const r = router.route(kind, { count: 2, seconds: 5, characters: 100, inputTokens: 1000, outputTokens: 500 });
    assert.equal(r.kind, kind);
    assert.ok(r.model, kind);
    assert.ok(r.why, kind);
    assert.ok(['default', 'env', 'brand', 'bakeoff', 'person'].includes(r.source), kind);
    assert.ok(Number.isFinite(r.usd) && r.usd >= 0, `${kind}: ${r.usd}`);
    assert.ok(Array.isArray(r.alternatives));
  }
  assert.equal(calls, 0);
});

test('a task with no route is refused', () => {
  assert.throws(() => router.route('make_a_logo'), router.RouteError);
  assert.throws(() => router.kindOf(undefined), router.RouteError);
});

test('every text task the engine names has a tier', () => {
  const names = new Set();
  const walk = dir => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/task: '([a-z_]+)'/g)) names.add(m[1]);
    }
  };
  walk(path.join(import.meta.dirname, '..', 'lib'));
  assert.ok(names.size > 20, `found only ${names.size} task names`);
  for (const n of names) assert.doesNotThrow(() => router.kindOf(n), `the task "${n}" has no tier in lib/router.js`);
});

test('the text tiers (PR 5, approved 9 Dec 2026): checking on Haiku 5.5, the talk and writing on Sonnet 5.5, thinking on Opus 5.5', () => {
  for (const t of ['proofread', 'kb_pick', 'learning_rank', 'judge', 'inspect_image', 'design_critic']) assert.equal(router.route(t).model, 'claude-haiku-5-5', t);
  for (const t of ['talk', 'script', 'rewrite', 'remix', 'adapt_chat', 'other']) assert.equal(router.route(t).model, 'claude-sonnet-5-5', t);
  for (const t of ['profile', 'compare', 'tensions', 'campaign_diverge', 'campaign_brief', 'analysis', 'store_audit', 'stage_recommend', 'design_plan']) assert.equal(router.route(t).model, 'claude-opus-5-5', t);
  assert.equal(router.route('talk').source, 'default');
  assert.deepEqual(router.TIER_MODELS, { 'text.check': 'claude-haiku-5-5', 'text.talk': 'claude-sonnet-5-5', 'text.write': 'claude-sonnet-5-5', 'text.think': 'claude-opus-5-5', 'text.top': 'claude-fable-5-2' });
  for (const m of Object.values(router.TIER_MODELS)) assert.ok(models.get(m)?.confirmed, `${m} has a confirmed price`);
  // the modules that keep their own MODEL read the same
  assert.equal(router.route('proofread').model, textcheck.MODEL);
  assert.equal(router.route('kb_pick').model, kbPick.MODEL);
  assert.equal(router.route('stage_recommend').model, stagePrompt.MODEL());
  // prices from the one table: a million tokens in and a hundred thousand out
  const usd = t => router.route(t, { inputTokens: 1e6, outputTokens: 1e5 }).usd;
  assert.deepEqual([usd('proofread'), usd('talk'), usd('profile')], [0.15, 3, 6]);
});

test('a setting on the machine still wins over the tier default, and says so', () => {
  const was = { ...process.env };
  Object.assign(process.env, { CLAUDE_MODEL: 'claude-sonnet-5', CLAUDE_SYNTH_MODEL: 'claude-opus-5', CLAUDE_PROOFREAD_MODEL: 'claude-haiku-4-5' });
  try {
    assert.deepEqual([router.route('talk').model, router.route('script').model, router.route('talk').source], ['claude-sonnet-5', 'claude-sonnet-5', 'env']);
    assert.equal(router.route('analysis').model, 'claude-opus-5', 'thinking reads CLAUDE_SYNTH_MODEL, not CLAUDE_MODEL');
    assert.equal(router.route('proofread').model, 'claude-haiku-4-5');
    assert.equal(router.route('kb_pick').model, 'claude-haiku-5-5', 'checking has no tier-wide setting');
    assert.match(router.route('talk').why, /set by CLAUDE_MODEL/);
  } finally {
    for (const k of ['CLAUDE_MODEL', 'CLAUDE_SYNTH_MODEL', 'CLAUDE_PROOFREAD_MODEL']) if (k in was) process.env[k] = was[k]; else delete process.env[k];
  }
});

test('through OpenRouter every text call goes to its one model, the ranker to its own', () => {
  const was = config.openrouter.apiKey;
  config.openrouter.apiKey = 'or-test';
  try {
    for (const t of ['proofread', 'kb_pick', 'talk', 'profile']) {
      const r = router.route(t);
      assert.equal(r.model, config.openrouter.model, t);
      assert.equal(r.source, 'env');
    }
    assert.equal(router.route('learning_rank').model, RANK_MODEL);
    // the model the code asks for stays as it is: OpenRouter replaces it at the call (lib/claude/client.js)
    assert.equal(router.route('proofread', { asked: true }).model, textcheck.MODEL);
  } finally { config.openrouter.apiKey = was; }
});

test('day one: the video cost stop offers what the plan offers today, at the same prices', () => {
  for (const [kind, task] of [['make_video', 'video.from_brief'], ['make_character', 'video.character']]) {
    for (const [count, length] of [[1, 8], [3, 5], [10, 12]]) {
      const old = flows.offerOf(kind, count, length);
      const now = router.offer(task, { count, seconds: length });
      assert.deepEqual(now.map(m => m.short), old.map(m => m.key), `${kind} keys`);
      assert.deepEqual(now.map(m => Math.round(m.usd * 100) / 100), old.map(m => m.usd), `${kind} ${count}×${length}`);
      assert.deepEqual(now.map(m => [m.label, m.confirmed, m.why, m.best]), old.map(m => [m.label, m.confirmed, m.why, m.best]), kind);
    }
  }
  // what the deep app makes it with today (flows.MADE_WITH), until a plan's pick is passed on
  assert.equal(models.get(router.route('video.from_brief').makes).short, flows.MADE_WITH.video);
  assert.equal(router.route('video.character').makes, null);
  assert.equal(models.get(router.route('video.character').model).short, flows.MADE_WITH.character);
});

test('day one: swaps, pictures, voice and the cut-out cost what their own modules say', () => {
  const sec = (task, input) => router.route(task, { seconds: 1, input }).usd;
  assert.equal(router.route('image.picture').usd, production.RATES.image);
  assert.equal(router.route('image.picture').usd, swap.RATES.image);
  assert.equal(router.route('image.picture').model, swap.MODELS.nano);
  assert.equal(sec('video.swap_real'), swap.RATES.kling);
  assert.equal(router.route('video.swap_real').model, swap.MODELS.kling);
  assert.deepEqual(router.route('video.swap_real').alternatives.map(a => a.model), [swap.MODELS.animate, swap.MODELS.replace]);
  assert.ok(router.route('video.swap_real', { seconds: 1 }).alternatives.every(a => a.usd === swap.RATES.pruna));
  assert.equal(sec('video.swap_other'), swap.RATES.seedance);
  assert.equal(router.route('video.swap_other').model, swap.MODELS.seedance);
  assert.equal(models.unitRate('bytedance/seedance-2.0-mini', 'image'), production.RATES.second);
  assert.equal(router.route('voice', { characters: 1 }).usd, voice.RATE);
  assert.equal(router.route('voice').model, voice.MODEL);
  assert.equal(sec('cutout'), realbg.RATE);
  assert.equal(router.route('cutout').model, realbg.MODEL);
  assert.equal(router.route('image.carousel').usd, images.IMAGE_USD);
  assert.equal(router.route('image.carousel').model, images.MODEL);
});

test('prices: by seconds, pictures and characters, and by what goes in', () => {
  assert.equal(router.route('video.from_brief', { seconds: 5, input: 'image' }).alternatives[0].usd, 0.45);   // mini from a picture
  assert.equal(router.route('video.swap_other', { seconds: 5 }).usd, 0.91);                                    // mini from a video
  assert.equal(router.route('video.swap_real', { seconds: 10 }).usd, 1.68);                                   // Kling
  assert.equal(router.route('video.from_brief', { count: 3, seconds: 8 }).usd, 3.6);                          // Seedance 2.0
  assert.equal(router.route('image.picture', { count: 2 }).usd, 0.28);
  assert.equal(router.route('voice', { characters: 400 }).usd, 0.01);
  const t = router.route('proofread', { inputTokens: 2000, outputTokens: 1000 });
  assert.equal(t.usd, Math.round(trace.cost(t.model, { input_tokens: 2000, output_tokens: 1000 }) * 1e6) / 1e6);
  assert.equal(router.route('proofread').usd, null);   // a text call with no token counts: no estimate
});

test('an unconfirmed price says so', () => {
  const r = router.route('video.from_brief', { seconds: 8 });
  assert.equal(r.model, 'bytedance/seedance-2.0');
  assert.equal(r.confirmed, false);
  assert.equal(r.alternatives[0].confirmed, true);
});

test('the old price tables agree with lib/models.js, except the known differences', () => {
  const found = [];
  for (const [id, p] of Object.entries(trace.PRICES)) {
    const m = models.get(id);
    if (!m) continue;
    if (m.unit === 'tokens' && JSON.stringify(m.rate) !== JSON.stringify(p)) found.push(`trace ${id}`);
  }
  const missing = Object.entries(models.MODELS).filter(([id, m]) => m.unit === 'tokens' && !trace.PRICES[id]).map(([id]) => id);
  for (const key of Object.keys(flows.VIDEO_MODELS)) {
    const v = flows.VIDEO_MODELS[key], m = models.get(key);
    assert.equal(models.idOf(key), v.id, key);
    assert.equal(models.unitRate(v.id, key === 'kling-v3-omni' ? 'video' : 'image'), v.usd_s, key);
    assert.equal(m.confirmed, v.confirmed, key);
  }
  // Hypit's own money gate prices the same Seedance seconds and voice characters
  for (const id of ['bytedance/seedance-2.0-mini', 'bytedance/seedance-2.0-fast', 'bytedance/seedance-2.0']) {
    assert.equal(gate.estimateUsd(id, { duration: 10, resolution: '720p' }), Math.round(models.unitRate(id, 'image') * 10 * 10000) / 10000, id);
  }
  assert.equal(gate.estimateUsd('inworld/tts-2', { text: 'x'.repeat(1000) }), models.unitRate('inworld/tts-2') * 1000);
  if (gate.estimateUsd('google/nano-banana-pro', {}) !== models.unitRate('google/nano-banana-pro')) found.push('gate nano-banana-pro');
  // each difference found is a known one, and each known one is still there (a fixed one leaves the list)
  assert.deepEqual(found, ['gate nano-banana-pro']);
  assert.deepEqual(missing, []);
  assert.equal(models.KNOWN_DIFFERENCES.length, 1);
});

test('the cost stop: a pick inside the offer is priced, one outside is refused, and the words put the best first', () => {
  assert.equal(router.pick('video.from_brief', 'seedance-2.0-mini', { seconds: 10 }).usd, 0.9);
  assert.equal(router.pick('video.from_brief', 'bytedance/seedance-2.0', { seconds: 10 }).usd, 1.5);
  assert.throws(() => router.pick('video.from_brief', 'kling-v3-omni'), e => e instanceof router.RouteError && /Pick one of the models offered: seedance-2\.0, seedance-2\.0-mini/.test(e.message));
  const text = router.stopText('video.from_brief', { seconds: 24 });
  assert.equal(text, 'Vetto recommends Seedance 2.0: about 3.60 USD (price not confirmed), the best Seedance: the most detail and the steadiest motion. '
    + 'Cheaper: Seedance 2.0 mini, about 2.16 USD, cheaper, with less detail and simpler motion; 1.44 USD less. You pick.');
  assert.doesNotMatch(router.stopText('video.character', { seconds: 10 }), /You pick/, 'one model: nothing to pick');
  assert.ok(router.offer('video.swap_real').length <= 3, 'the best and at most two others');
});
