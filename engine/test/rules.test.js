// The brand's own rules (lib/rules.js, Dec 2026): saved in the kit, written by an owner or an editor and not by a viewer, read by the
// prompts. The logo switch drives the "no logos" of a picture prompt; the old safety lines are read into the list.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-rules-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const { withBrand } = await import('../lib/brand-context.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const rules = await import('../lib/rules.js');
const images = await import('../lib/images.js');
const shots = await import('../lib/shots.js');
const src = await import('../lib/hypit-source.js');
const { checkImage } = await import('../lib/hard-rules.js');
const { setPassword } = await import('../lib/auth.js');

let server, base, T;
const cookies = {};
const inBrand = fn => withBrand({ id: T, slug: 'testbrand', name: 'Test Brand' }, fn);
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const form = (who, url, body) => fetch(`${base}/b/testbrand${url}`, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies[who], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const api = (who, p, body) => fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer m-rules-${who}`, ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined }).then(async r => ({ status: r.status, body: await r.json() }));
const stored = () => inBrand(() => brandCtx().hard_rules);

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['owner', 'editor', 'viewer']) {
    const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'member', ?, CURRENT_TIMESTAMP)`, `Rules ${role}`, `tok-rules-${role}`).lastInsertRowid);
    run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, role, `m-rules-${role}`);
    await setPassword(uid, 'test-password-only');
    cookies[role] = await login(uid);
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a rule an editor adds is saved in the kit and read back; the old safety lines come into the list and stay in safety', async () => {
  const before = (await api('editor', '/rules')).body;
  assert.ok(before.rules.some(r => r.text === 'No weapons' && r.kind === 'never' && r.applies_to === 'image'), 'the old safety line reads as a rule');
  const r = await api('editor', '/rules', { text: 'Never show the logo', kind: 'never', applies_to: 'all' });
  assert.equal(r.status, 200);
  assert.equal(r.body.rule.set_by, 'Rules editor');
  const got = (await api('viewer', '/rules')).body;
  assert.ok(got.rules.some(x => x.id === r.body.rule.id && x.text === 'Never show the logo'), 'saved and readable by a viewer');
  const kit = stored();
  assert.ok(kit.rules.some(x => x.text === 'No weapons'), 'migrated into the stored list');
  assert.ok(kit.safety.includes('No weapons') && kit.safety.includes('Never show the logo'), 'the checker still reads safety');
  assert.match(got.app_url, /\/core\/rules$/);
  // change and remove
  const c = await api('owner', '/rules', { id: r.body.rule.id, kind: 'prefer' });
  assert.equal(c.body.rule.kind, 'prefer');
  assert.ok(!stored().safety.includes('Never show the logo'), 'a prefer rule leaves safety');
  const d = await api('owner', '/rules', { id: r.body.rule.id, remove: true });
  assert.equal(d.status, 200);
  assert.ok(!stored().rules.some(x => x.id === r.body.rule.id));
  assert.equal((await api('owner', '/rules', { id: 'nope', remove: true })).status, 404);
  assert.equal((await api('owner', '/rules', { text: 'x', kind: 'sometimes' })).status, 400);
});

test('an owner and an editor write rules, a viewer only reads: API and page', async () => {
  const n = () => stored().rules.length;
  const start = n();
  assert.equal((await api('viewer', '/rules', { text: 'Viewer rule' })).status, 403);
  assert.equal((await api('viewer', '/rules/switch', { name: 'logo', value: 'on' })).status, 403);
  assert.equal(n(), start);
  assert.equal((await form('viewer', '/core/rules', { text: 'Viewer rule' })).status, 403);
  assert.equal((await form('viewer', '/core/rules/switch', { name: 'logo', value: 'on' })).status, 403);
  assert.equal(n(), start);
  for (const who of ['editor', 'owner']) {
    assert.equal((await form(who, '/core/rules', { text: `Page rule by ${who}`, kind: 'always', applies_to: 'copy' })).status, 302, who);
  }
  assert.equal(n(), start + 2);
  const page = await (await fetch(`${base}/b/testbrand/core/rules`, { headers: { cookie: cookies.viewer } })).text();
  assert.match(page, /Page rule by editor/);
  assert.doesNotMatch(page, /action="\/core\/rules"/, 'a viewer has no form');
  const editorPage = await (await fetch(`${base}/b/testbrand/core/rules`, { headers: { cookie: cookies.editor } })).text();
  assert.match(editorPage, /Add the rule/);
});

test('the Brain is edited by an editor, not by a viewer', async () => {
  assert.equal((await form('viewer', '/brand', { new_section: 'Voice: test', new_rule: 'x' })).status, 403);
  assert.equal((await form('editor', '/brand', { new_section: 'Voice: test', new_rule: 'x' })).status, 302);
});

test('the logo switch drives "no logos" in the picture prompt; no rule set keeps the old prompt', async () => {
  const prompt = () => inBrand(() => images.imagePrompt('a cup', { ctx: brandCtx() }));
  await api('owner', '/rules/switch', { name: 'logo', value: 'default' });
  assert.ok(prompt().includes('no logos'), 'default: unchanged');
  assert.equal(images.imagePrompt('a cup'), `a cup ${images.IMAGE_SUFFIX} ${images.NO_PEOPLE}`, 'no ctx: nothing of the brand is read');
  await api('owner', '/rules/switch', { name: 'logo', value: 'on' });
  assert.ok(!prompt().includes('no logos') && prompt().includes('no watermarks'), 'on: the ban is gone');
  await api('owner', '/rules/switch', { name: 'logo', value: 'off' });
  assert.ok(prompt().includes('no logos'), 'off: the ban stays');
});

test('the brand\'s rules and switches reach the prompts of pictures and clips', async () => {
  await api('owner', '/rules', { text: 'Never a red background', kind: 'never', applies_to: 'image' });
  await api('owner', '/rules', { text: 'Always warm light', kind: 'always', applies_to: 'video' });
  await api('owner', '/rules/switch', { name: 'ai_people', value: 'on' });
  await api('owner', '/rules/switch', { name: 'mascot', value: 'off' });
  const ctx = inBrand(() => brandCtx());
  assert.match(rules.promptRules(ctx, 'image'), /Never a red background/);
  assert.doesNotMatch(rules.promptRules(ctx, 'image'), /warm light/);
  assert.match(rules.promptRules(ctx, 'video'), /Always: Always warm light/);
  assert.match(inBrand(() => images.imagePrompt('a cup', { ctx })), /Never a red background/);
  assert.equal(rules.aiPeopleAllowed(ctx), true);
  assert.equal(rules.mascotAllowed(ctx), false);
  await api('owner', '/rules/switch', { name: 'ai_people', value: 'off' });
  assert.equal(rules.aiPeopleAllowed(inBrand(() => brandCtx())), false);
});

const clipScript = () => inBrand(() => {
  const draft = { duration: 4, locked: { capture: 'handheld', light: 'a warm desk lamp', scene: { place: 'a kitchen', palette: 'cream', props: [] }, cast: [{ name: 'Sam', look: 'a man with curly hair' }], food: [] },
    shots: [{ start: 0, end: 4, opening: 'Sam at the fridge', camera: 'medium shot, static', emotion: 'bored', prompt: 'Sam stares into the fridge', end_state: 'Sam at the fridge', uses: ['Sam'] }] };
  const locked = shots.cleanLock(draft.locked, draft.shots);
  return { ...draft, locked, shots: draft.shots.map(s => shots.cleanShot(s, Number, locked)) };
});

test('the real clip path (generatedSource as lib/production.js calls it) carries the logo switch and the brand\'s clip rules', async () => {
  await api('owner', '/rules', { text: 'Never show a red background', kind: 'never', applies_to: 'video' });
  await api('owner', '/rules/switch', { name: 'logo', value: 'on' });
  const sc = clipScript();
  const svml = inBrand(() => src.generatedSource(sc, { mascot: false, assets: '', model: 'mini' }).svml);   // no ctx, as production.js
  const prompt = svml.match(/<text:Value id="shot-1-prompt">([^<]*)</)[1];
  assert.ok(prompt.includes('red background'), 'the rule is sent');
  assert.ok(!prompt.includes('captions, logos'), 'logo on: the clip is not told no logos');
  await api('owner', '/rules/switch', { name: 'logo', value: 'default' });
  assert.ok(inBrand(() => src.generatedSource(sc, { mascot: false, assets: '', model: 'mini' }).svml).includes('captions, logos'), 'default keeps the ban');
});

test('the word count is of what is sent, and the rules text is capped (never rules first)', async () => {
  const sc = clipScript();
  const wc = t => t.split(/\s+/).filter(Boolean).length;
  const long = n => `${'word '.repeat(n)}end`;
  const before = wc(inBrand(() => src.shotPrompt(sc, sc.shots[0])));
  for (let i = 0; i < 12; i++) await api('owner', '/rules', { text: `Prefer ${i} ${long(20)}`, kind: 'prefer', applies_to: 'video' });
  await api('owner', '/rules', { text: 'Never show a purple wall', kind: 'never', applies_to: 'video' });
  const ctx = inBrand(() => brandCtx());
  const sent = inBrand(() => src.shotPrompt(sc, sc.shots[0], ctx));
  assert.ok(sent.includes('purple wall'), 'a never rule survives the cap');
  const text = rules.promptRules(ctx, 'video');
  assert.ok(wc(text) <= rules.PROMPT_RULE_WORDS + 12, `capped: ${wc(text)} words`);
  assert.ok(wc(sent) - before < 100, 'many long rules do not flood the prompt');
  // realism counts the prompt with the rules: a base prompt just under the limit goes over with them
  const near = clipScript();
  near.shots[0].prompt = `Sam stares into the fridge ${'slowly '.repeat(wc(inBrand(() => shots.compose(near, near.shots[0], { ctx: null }))) > 0 ? shots.PROMPT_WORDS - wc(inBrand(() => shots.compose(near, near.shots[0], { ctx: null }))) - 3 : 0)}`;
  const bare = wc(inBrand(() => shots.compose(near, near.shots[0], { ctx: null })));
  const withRules = wc(inBrand(() => shots.compose(near, near.shots[0], { ctx })));
  assert.ok(bare <= shots.PROMPT_WORDS && withRules > shots.PROMPT_WORDS, `${bare} bare, ${withRules} with rules`);
  assert.ok(inBrand(() => shots.realism(near)).some(w => /clip prompt has \d+ words/.test(w)), 'the warning counts the rules');
});

test('the checker agrees with the switches: an allowed person or logo is not flagged, so no paid repaint', async () => {
  const facts = { contains_text: false, contains_logo: true, contains_people: true, breaks_safety: [], matches_description: true };
  await api('owner', '/rules/switch', { name: 'ai_people', value: 'default' });
  await api('owner', '/rules/switch', { name: 'logo', value: 'default' });
  const flagged = checkImage(facts, { ctx: inBrand(() => brandCtx()) });
  assert.deepEqual(flagged.results.filter(r => !r.passed).map(r => r.rule).filter(r => r !== 'safety'), ['no_brand_marks', 'no_unrequested_people']);
  await api('owner', '/rules/switch', { name: 'ai_people', value: 'on' });
  await api('owner', '/rules/switch', { name: 'logo', value: 'on' });
  const ok = checkImage({ ...facts, breaks_safety: facts.breaks_safety }, { ctx: inBrand(() => brandCtx()) });
  assert.ok(ok.results.find(r => r.rule === 'no_brand_marks').passed && ok.results.find(r => r.rule === 'no_unrequested_people').passed);
});
