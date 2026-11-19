// Isolation test (PR2a task 13): every prompt builder, run under Test Brand with neutral garden-tool arguments, sends no brand 1 word
// to Claude. The list of builders is read from the exports, so a new one must be added to CASES or SKIP or this test fails.
// Demo answers, comments and UI copy are not checked here (task 14 covers them).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { withTestBrand } from './fixtures/testbrand-kit.js';
import { findForbidden } from './brand1-words.js';

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', ENGINE_CREATIVE_DIR: path.join(FIXTURES, 'creative-neutral') });

// Claude, simulated: every request is kept, the answer is empty. (The sweep at the end talks to its own server with the real fetch.)
const realFetch = globalThis.fetch;
const requests = [];
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { modes } = await import('../lib/config.js');
modes.claude = 'real';
after(() => { modes.claude = 'real'; });
const ads = await import('../lib/prompts/ads.js');
const brand = await import('../lib/prompts/brand.js');
const campaign = await import('../lib/prompts/campaign.js');
const legacy = await import('../lib/prompts/legacy-sprints.js');
const marketing = await import('../lib/prompts/marketing.js');
const production = await import('../lib/prompts/production.js');
const radar = await import('../lib/prompts/radar-adapt.js');
const shared = await import('../lib/prompts/shared.js');
const kbPick = await import('../lib/kb-pick.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const { importKit } = await import('../lib/brand-kit-store.js');
const { db } = await import('../lib/db.js');
const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
const { withBrand } = await import('../lib/brand-context.js');

// ---------------------------------------------------------------- neutral fixtures (garden tools, no brand 1 word)
const BRAND = '- [strong precedent] Voice: plain and practical.\n- [experiment] Hook length: at most 8 words.';
const KB = [{ id: 'adc-101', title: 'The specific beats the general', idea: 'One concrete detail sells more than an adjective.', application: 'Name one object the viewer owns.' }];
const IMG = [{ media_type: 'image/jpeg', data: 'AAAA' }];
const CONCEPT = { hook: 'One rake.\nOne pile.', angle: 'leaves everywhere', angle_type: 'pain', hook_type: 'identity', awareness_stage: 'problem-aware', mechanism: 'Relatable pain', format: 'Skit 9s' };
const PARENT = { title: 'The pile', beats: [{ start: 0.2, end: 3, text: 'me and the leaves' }, { start: 3.2, end: 6, text: 'one rake does it' }], cta: 'Get the rake.', caption: 'every autumn #garden' };
const ADAPTATION = { title: 'The pile', hook: 'the leaves piled up', beats: 'hook · rake · pile', why: 'it is every autumn' };
const SPRINT = { number: 2, core_message: 'Rake once.', hypothesis: 'A rake beats a broom.', angles: JSON.stringify(['leaves everywhere']) };
const RADAR = [{ id: 21, territory: 'Autumn', mechanism: 'POV', why: 'us', title: 'leaves', analysis: JSON.stringify({ format_name: 'Pile', keep: 'the pile', adaptations: [] }), pack: null }];
const ITEM = { id: 7, url: 'https://www.tiktok.com/@maker/video/7', platform: 'tiktok', author_name: 'maker', title: 'raking leaves', territory: 'Autumn', mechanism: 'POV', why: 'it is relatable', signal: 'save' };
const ANALYSIS = { format_name: 'The leaf pile', format_definition: 'A rake, a pile.', structure: [{ t: '0-2s', block: 'hook', what: 'the rake', job: 'stop the scroll' }], keep: 'the pile', avoid: 'the voice',
  adaptations: [{ title: 'Pile', hook: 'one more leaf', route: 'film', format: 'video' }] };
const ROOM = { brand: BRAND, kit: '- Colours: green #00AA00.', learnings: '- post format = POV: share rate 1.20% over 3 posts (12,000 views)', teamChoices: '', today: '2026-10-26',
  goal: 'Test Brand app downloads, 2026-10-01 to 2026-10-31: 240 of 1,500 typed so far.', people: ['Tess', 'Theo'], skipped: [], steps: 'STEP 1. PROOF (approved by Tess):\n- What worked: Line: "one rake" (210 shares)',
  proof: '#41 "one rake, one pile". Maker (TikTok), posted 20 Oct 2026: 12,400 views · 210 shares.\nFormat: POV.', proofLine: '"one rake, one pile"', feelings: '- Autumn tidy-up: leaves everywhere',
  finalTest: 'Would you send this to a neighbour without feeling sold to?' };
const SLOTS = [{ key: 'ads', label: 'Paid ads', what: 'Paid ads on TikTok and Meta.' }, { key: 'organic', label: 'Organic series', what: 'More posts on our accounts.' }];
const SWAP_ITEMS = Array.from({ length: 22 }, (_, i) => ({ kind: i % 2 ? 'line' : 'concept', text: `Rake line ${i + 1}: one rake, one pile`, family: i % 2 ? 'end_card' : undefined, format: i % 2 ? undefined : 'Static' }));
const ACCT = { key: 'tiktok:spadeco', name: 'Spadeco', platform: 'tiktok', handle: 'spadeco', ids: [11, 12] };
const PROFILE = { summary: 's', how_they_win: [{ claim: 'q' }], playbook: [{ structure: 'Q', how_it_goes: 'a' }], signature: 'd', never_do: 'n', confidence: 'thin' };
const CHARACTER = { name: 'Gerd', look: 'realistic', who: 'A real, ordinary man of about 40 with a grey beard.', style: '' };

// One neutral call per builder. The key is the exported name.
const CASES = {
  suggestAds: () => ads.suggestAds({ brand: BRAND, unit: 'THE SAVE: the leaf pile\nPIECES: #41 video (finished)', pieces: [{ id: 41, finished: true, ai: false }], claims: 'Say "sturdy", never "indestructible".',
    learnings: 'Questions won.', kbNotes: KB, count: 4 }),
  brandProfile: () => brand.brandProfile(ACCT, ['#11 | skit | "who rakes?" | hook question | 40k views'], { hook_type: [['question', 2]] }, BRAND),
  compareBrands: () => brand.compareBrands([{ key: 'tiktok:spadeco', name: 'Spadeco', profile: PROFILE, mix: { hook_type: [['question', 2]] } }, { key: 'tiktok:leafco', name: 'Leafco', profile: {}, mix: {} }], BRAND),
  rewriteGeneric: () => brand.rewriteGeneric([{ kind: 'line', text: 'One rake, one pile.', family: 'end_card', words: 'rake', who: 'any garden shop' }, { kind: 'concept', text: 'pov: leaves', format: 'Static' }], BRAND),
  suggestBrandUpdates: () => brand.suggestBrandUpdates({ rules: [{ id: 3, section: 'Voice', rule: 'plain, short', status: 'ok', yes_example: 'one rake', no_example: '' }],
    teamChoices: '- Tess kept "one rake"', decided: [{ status: 'dismissed', section: 'Voice', text: 'Use emoji', why: 'not how we talk' }] }),
  swapTest: () => brand.swapTest(SWAP_ITEMS, BRAND),
  critiqueIdeas: () => campaign.critiqueIdeas({ room: ROOM, ideas: [{ lens: 'insight', title: 'The pile', idea: 'Minutes.', extends: 'the line' }, { lens: 'stunt', title: 'Rake night', idea: 'One night.', extends: '' }], kbNotes: KB }),
  divergeIdeas: () => campaign.divergeIdeas({ room: ROOM, kbNotes: KB, note: 'stranger' }),
  writeStep: async () => { for (const step of ['proof', 'objective', 'insight', 'strategy', 'brief', 'channels', 'measurement']) await campaign.writeStep({ step, room: { ...ROOM, steps: step === 'proof' ? '' : ROOM.steps }, kbNotes: KB, slots: SLOTS }); },
  generateConcepts: async () => {
    await legacy.generateConcepts({ sprint: SPRINT, rules: { primary_metric: 'share rate' }, angles: ['leaves everywhere'], brand: BRAND, radar: RADAR, count: 3, learnings: 'Questions won.', kbNotes: KB, sections: ['Voice'] });
    await legacy.generateConcepts({ sprint: SPRINT, rules: null, angles: [], brand: BRAND, radar: [], count: 2, playbook: false, parent: { hook: 'one rake', mechanism: 'POV', format: 'Skit 9s', angle: 'leaves everywhere' } });
  },
  groupTensions: () => legacy.groupTensions([{ id: 21, territory: 'Autumn', analysis: RADAR[0].analysis, why: 'us', title: 'leaves' }], BRAND),
  writeLines: () => legacy.writeLines({ sprint: SPRINT, brand: BRAND, radar: RADAR, learnings: 'Short won.', count: 6, kbNotes: KB, sections: ['Voice'] }),
  hookMatrix: () => marketing.hookMatrix({ brief: 'Next ad: rakes.', skill: '=== SKILL: ad-creative ===', context: '# Test Brand', audience: 'Jane, 40', posts: [] }),
  storeAudit: () => marketing.storeAudit({ listing: { title: 'Rake', subtitle: 'Tools', description: 'Garden tools.', rating: 5, ratings: 4, screenshots: 5, languages: ['DE'] }, skill: '=== SKILL: aso ===', context: '# Test Brand' }),
  writeHeadlines: () => production.writeHeadlines({ brand: BRAND, words: { headline: 'One rake', sub: 'one pile', cta: 'Shop', voucher: 7 }, ad: { primary_text: 'Rake the lot.' }, count: 3 }),
  writeOverlay: async () => {
    await production.writeOverlay({ brand: BRAND, kind: 'video', duration: 9, images: IMG, adaptation: ADAPTATION, source: 'From a Radar save.', transcript: 'okay look at this pile' });
    await production.writeOverlay({ brand: BRAND, kind: 'photo', duration: 7, images: IMG, branding: 'human' });
  },
  writeScript: async () => {
    await production.writeScript({ concept: CONCEPT, brand: BRAND, duration: 10, kbNotes: KB, mascot: null, anchor: { anchor: 'the rake', anchor_words: 'one rake' }, learnings: 'Short hooks won.' });
    await production.writeScript({ concept: CONCEPT, brand: BRAND, duration: 15, mascot: true, source: 'From a Radar save: the leaf pile.', anchor: null, branding: 'branded' });
    await production.writeScript({ concept: { hook: 'one rake' }, brand: BRAND, duration: 7, mascot: false, branding: 'human', anchor: { anchor: 'none: a human piece' } });
  },
  writeSwap: () => production.writeSwap({ character: CHARACTER, media: 'video', duration: 10, prompt: 'Gerd instead of the man, same rake', images: IMG, cuts: [4.1, 7.9] }),
  writeVariants: async () => {
    for (const axis of ['hook', 'cta', 'caption', 'visual']) await production.writeVariants({ brand: BRAND, axis, count: 3, parent: PARENT, kind: 'video', duration: 10, images: IMG, adaptation: ADAPTATION });
  },
  adaptChat: () => radar.adaptChat({ item: ITEM, analysis: ANALYSIS, brand: BRAND, brandKit: 'green #00AA00', learnings: 'Short won.', messages: [{ role: 'user', name: 'Tess', text: 'Adapt it part by part.' }] }),
  analyzeRadarItem: async () => { await radar.analyzeRadarItem(ITEM, BRAND, null, []); await radar.analyzeRadarItem({ ...ITEM, signal: 'study' }, BRAND, null, []); },
  readParts: () => radar.readParts({ item: ITEM, analysis: ANALYSIS, pack: null, images: [] }),
  writeRemixes: () => radar.writeRemixes({ item: ITEM, analysis: ANALYSIS, brand: BRAND, today: 'Wednesday, 18 November 2026', note: 'stranger', earlier: [] }),
  pick: () => kbPick.pick([{ id: 'STO-008', skill: 'storytelling-content', title: 't', idea: 'i' }], { query: 'rake day', what: 'a short script', k: 1 }),
};

// Exports of lib/prompts/*.js and lib/kb-pick.js that are async but not prompt builders, or cannot run offline. None yet.
const SKIP = {};

const MODULES = { 'prompts/ads.js': ads, 'prompts/brand.js': brand, 'prompts/campaign.js': campaign, 'prompts/legacy-sprints.js': legacy, 'prompts/marketing.js': marketing,
  'prompts/production.js': production, 'prompts/radar-adapt.js': radar, 'prompts/shared.js': shared, 'kb-pick.js': kbPick };

const textOf = r => `${JSON.stringify(r.system)}\n${r.messages.map(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')}`;
const asked = async run => {
  requests.length = 0;
  try { await run(); } catch (e) { if (!requests.length) throw e; }   // an empty answer may fail the parse after the request went out
  assert.ok(requests.length, 'asked Claude');
  return requests.map(textOf).join('\n');
};

test('every async prompt builder is in CASES or SKIP', async () => {
  const names = [];
  for (const [file, mod] of Object.entries(MODULES)) {
    for (const [name, fn] of Object.entries(mod)) if (typeof fn === 'function' && fn.constructor.name === 'AsyncFunction') names.push([file, name]);
  }
  assert.ok(names.length > 0);
  for (const [file, name] of names) assert.ok(name in CASES || name in SKIP, `add ${name} to CASES or SKIP (${file})`);
  const seen = new Set(names.map(n => n[1]));
  for (const name of [...Object.keys(CASES), ...Object.keys(SKIP)]) assert.ok(seen.has(name), `${name} is not an async export any more: remove it from CASES or SKIP`);
  for (const [name, why] of Object.entries(SKIP)) assert.ok(String(why).length > 10, `${name}: give a real reason`);
});

// Stored JSON key names that carry brand 1's name inside the schema text of two prompts. Renaming them moves brand 1's snapshots,
// so PR5 does it (with a read fallback), next to moreFeedMe and FEEDME_BRAND_ID. Only these exact whole-word tokens are stripped.
const DEFERRED_KEYS = {
  feedme_version: 'stored JSON key, renamed in PR5 with a read fallback',
  why_for_feedme: 'stored JSON key, renamed in PR5 with a read fallback',
};
const stripDeferred = text => Object.keys(DEFERRED_KEYS).reduce((t, k) => t.replace(new RegExp(`\\b${k}\\b`, 'g'), ''), text);

test('Test Brand: no brand 1 word in any prompt builder', () => withTestBrand(async () => {
  const leaks = [];
  let all = '';
  for (const [name, run] of Object.entries(CASES)) {
    const text = await asked(run);
    all += `\n${text}`;
    const found = findForbidden(stripDeferred(text));
    if (found.length) leaks.push(`${name}: ${found.join(', ')}`);
  }
  assert.deepEqual(leaks, []);
  for (const [key, why] of Object.entries(DEFERRED_KEYS)) {
    assert.ok(why.length > 10, `${key}: give a real reason`);
    assert.ok(new RegExp(`\\b${key}\\b`).test(all), `${key} no longer appears in any prompt: remove it from DEFERRED_KEYS`);
  }
}));

test('brand 1 sanity: the checker is live', async () => {
  importKit(db, 1, BRAND1_KIT, { mode: 'replace' });
  const text = await withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, () => asked(() => CASES.hookMatrix()));
  assert.ok(findForbidden(text).length > 0, 'brand 1 words appear under brand 1');
});

// ---------------------------------------------------------------- the sweep (PR2b task 13): the surfaces that are not prompts
// Test Brand has no mascot, no logo and no book, so those surfaces are asserted at their documented neutral behaviour: no
// mascot line in a shot or in the SVML, no logo in a static, "no brand book yet" on the book page, no face and no mascot in book.json.
import fs from 'node:fs';
import os from 'node:os';
const sweepDir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-isolation-sweep-'));
after(() => fs.rmSync(sweepDir, { recursive: true, force: true }));

const sweepScript = (shots, ctx) => {
  const raw = {
    duration: 10, title: '', beats: [{ start: 0.2, end: 3.8, text: 'One rake.' }, { start: 4.2, end: 8, text: 'One pile.' }], cta: 'Get the rake.',
    locked: { capture: 'handheld', light: 'soft morning light', scene: { place: 'a garden at dawn', palette: 'green and brown', props: ['a rake'] },
      cast: [{ name: 'Gus', look: 'a gardener in a straw hat' }], food: [{ name: 'leaves', look: 'a pile of brown leaves' }] },
    shots: [{ start: 0, end: 5, opening: 'Gus holds the rake', camera: 'medium shot, static', emotion: 'calm', prompt: 'Gus rakes the pile of leaves', end_state: 'Gus beside the pile', uses: ['Gus', 'leaves'] },
      { start: 5, end: 10, opening: 'The pile, close', camera: 'close-up', emotion: 'pleased', prompt: 'Gus smiles at the tidy lawn', end_state: 'Gus and the lawn', uses: ['Gus'] }],
  };
  const locked = shots.cleanLock(raw.locked, raw.shots, { ctx });
  return { ...raw, locked, shots: raw.shots.map(sh => shots.cleanShot(sh, Number, locked)) };
};

test('Test Brand sweep: kitText, lookOf, statics, picture look, SVML, shot, proofread prompt', () => withTestBrand(async () => {
  const book = await import('../lib/brandbook.js');
  const statics = await import('../lib/statics.js');
  const pics = await import('../lib/pictures.js');
  const shots = await import('../lib/shots.js');
  const src = await import('../lib/hypit-source.js');
  const tc = await import('../lib/textcheck.js');
  const ctx = brandCtx();
  assert.equal(shots.mascotOf(ctx), null, 'Test Brand has no mascot');
  const out = {};
  out.kitText = book.kitText(ctx);
  out.lookOf = JSON.stringify(book.lookOf(ctx));
  const design = statics.designOf({ design: JSON.stringify({ words: { headline: 'rake it up', sub: 'one pile', cta: 'Shop', voucher: 7, points: ['a', 'b', 'c'] }, face: true, wordmark: true, mascot: true,
    layouts: Object.keys(statics.LAYOUTS), pictures: { main: { file: 'x.jpg', w: 10, h: 10 }, second: { file: 'y.jpg', w: 10, h: 10 }, screen: { file: 'z.jpg', w: 10, h: 10 } } }) });
  out.statics = ['headline', 'voucher'].map(l => statics.pageHtml(design, l, '4:5')).join('\n');
  const look = pics.BRAND_LOOK(ctx);
  assert.doesNotMatch(out.statics, /face\.svg|background-image|app-icon/, 'face and wordmark ticked, no logo: no logo or face image drawn');
  out.picture = [look.native, look.light, look.branded].join('\n');
  const sc = sweepScript(shots, ctx);
  out.svml = src.generatedSource(sc, { mascot: false, assets: '../../assets', ctx }).svml;
  const withMascot = src.generatedSource(sc, { mascot: true, assets: '../../assets', ctx }).svml;
  // The header comment says "mascot on" (the caller's flag); no asset, layer or text may name a mascot.
  assert.ok(!/undefined|mascot|sheet/i.test(withMascot.replace(/<!--.*?-->/g, '')), 'mascot: true for a brand with no mascot adds no mascot asset and no undefined');
  assert.deepEqual(findForbidden(withMascot), [], 'svml with mascot: true');
  out.shot = sc.shots.map(sh => shots.compose(sc, sh, { ctx })).join('\n');
  assert.ok(!/undefined|mascot/i.test(out.shot), 'no mascot or undefined in a shot prompt');
  out.proofread = tc.proofreadPrompt([{ where: 'Hook', text: 'one rake' }], ctx);
  for (const [name, text] of Object.entries(out)) {
    assert.ok(text.length > 10, `${name} produced something`);
    assert.deepEqual(findForbidden(text), [], name);
  }
}));

test('Test Brand sweep: /brand/book, /brand/book.json, /r16/data.json, a drop page and the legal pages, over HTTP', () => withTestBrand(async () => {
  Object.assign(process.env, { ENGINE_DATA_DIR: sweepDir });
  const { createApp } = await import('../server.js');
  const { one, run } = await import('../lib/db.js');
  const T = one(`SELECT id FROM brands WHERE slug = 'testbrand'`).id;
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'editor', 'tok-tess-sweep', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'editor', 'm-tess-sweep')`, uid, T);
  db.exec('PRAGMA foreign_keys = OFF');   // the drop needs no concept for this page
  try { run(`INSERT INTO drops (concept_id, slug, product, headline, brand_id) VALUES (0, 'sweep-drop', 'tee', 'rake it', ?)`, T); } finally { db.exec('PRAGMA foreign_keys = ON'); }
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const get = async (u, session = true) => { const r = await realFetch(`${base}${u}`, { redirect: 'manual', headers: session ? { cookie } : {} }); return { status: r.status, text: await r.text() }; };
    // Dumitru and Alina still name the team in some copy (PR4, PR5 in leftover-allow.json); they are the only words allowed.
    const brandWords = t => findForbidden(t).filter(w => w !== 'Dumitru' && w !== 'Alina');
    const book = await get('/b/testbrand/brand/book');
    assert.equal(book.status, 200);
    assert.match(book.text, /no brand book yet/);
    const bj = await get('/b/testbrand/brand/book.json');
    assert.equal(bj.status, 200);
    assert.deepEqual([JSON.parse(bj.text).face, JSON.parse(bj.text).mascot], [null, null]);
    const r16 = await get('/b/testbrand/r16/data.json');
    assert.equal(r16.status, 200);
    assert.equal(JSON.parse(r16.text).data.brand.name, 'Test Brand');
    const drop = await get('/d/sweep-drop', false);
    assert.equal(drop.status, 200);
    assert.match(drop.text, /Test Brand/);
    // Positive control: brand 1's own book page trips the checker, so a clean Test Brand page above means something.
    const uid1 = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Bo', 'editor', 'tok-bo-sweep', CURRENT_TIMESTAMP)`).lastInsertRowid);
    run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'editor', 'm-bo-sweep')`, uid1);
    const login1 = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid1}&password=test-password-only` });
    const book1 = await realFetch(`${base}/b/feedme/brand/book`, { headers: { cookie: login1.headers.get('set-cookie').split(';')[0] } });
    assert.equal(book1.status, 200);
    assert.ok(findForbidden(await book1.text()).length > 0, 'brand 1 /brand/book holds brand 1 words');
    const legal = [await get('/legal/privacy', false), await get('/legal/terms', false)];
    for (const l of legal) { assert.equal(l.status, 200); assert.match(l.text, /Vetto/); }
    for (const [name, t] of Object.entries({ book: book.text, bookJson: bj.text, r16: r16.text, drop: drop.text, privacy: legal[0].text, terms: legal[1].text })) assert.deepEqual(brandWords(t), [], name);
  } finally { server.close(); }
}));
