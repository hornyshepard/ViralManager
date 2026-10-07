// Content units, the showcase and ad suggestions (lib/ads.js, lib/winning.js, routes/units.js).
// A Radar save with a deep adaptation, a finished piece, its variants (the Iterate step's parent_id, variant_axis and
// variant_note, added here as that step adds them) and an unfinished upload. The winning-ads library is a small fixture
// with made-up brands, never real Spyglass data. Claude runs in demo mode, and in real mode with fake answers where the
// prompt is read. Nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-units-'));
const ENV = {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: '', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
};
Object.assign(process.env, ENV);

// The fixture library: made-up brands. snackly-1-weak is the same ad as snackly-1 (same media link) with a weaker record.
const media = n => `https://example.com/media/${n}.mp4`;
const thumb = n => `https://example.com/thumbs/${n}.webp`;
const LIB = {
  source: 'Spyglass (test fixture)', collected_at: '2026-10-01T10:00:00Z', note: 'fixture', queries: ['food delivery app order dinner'],
  items: [
    { id: 'fx:snackly-1', brand: 'Snackly', channel: 'META_AD', format: 'VIDEO', categories: ['Day in the life'], title: 'Too tired to choose dinner?',
      hook: 'Long day, empty fridge, one swipe', days_run: 40, impressions: 'Top 4%', active: true, start: '2026-08-20', query: 'food delivery app order dinner',
      thumbnail_url: thumb('snackly-1'), media_url: media('snackly-1') },
    { id: 'fx:snackly-1-weak', brand: 'Snackly', channel: 'META_AD', format: 'VIDEO', title: 'Too tired to choose dinner?', days_run: 3, impressions: 'Top 80%',
      media_url: media('snackly-1') },
    ...[2, 3, 4].map(n => ({ id: `fx:snackly-${n}`, brand: 'Snackly', channel: 'META_AD', format: 'VIDEO', categories: ['Skit'], title: `Dinner swipe skit ${n}`,
      hook: 'group chat cannot decide dinner', days_run: 20 + n, impressions: 'Top 20%', active: true, query: 'group order dinner', media_url: media(`snackly-${n}`) })),
    { id: 'fx:bitebox-1', brand: 'Bitebox', channel: 'TIKTOK', format: 'VIDEO', categories: ['Text Overlay'], title: 'what should we eat tonight',
      hook: null, days_run: null, views: '1.2M views', active: true, query: 'what should we eat tonight', thumbnail_url: thumb('bitebox-1'), media_url: media('bitebox-1') },
    { id: 'fx:noshwave-1', brand: 'Noshwave', channel: 'META_AD', format: 'IMAGE', categories: ['Discount or Offer'], title: 'First order voucher',
      hook: 'your first order, on us', days_run: 5, impressions: 'Top 60%', active: false, query: 'food delivery voucher', media_url: media('noshwave-1') },
    { id: 'fx:stretchly-1', brand: 'Stretchly', channel: 'META_AD', format: 'VIDEO', categories: ['Tutorial'], title: 'Morning yoga flow', hook: 'ten minutes of yoga',
      days_run: 2, impressions: 'Top 90%', query: 'yoga app', media_url: media('stretchly-1') },
    { brand: 'No id', title: 'dropped: no id' },
    { id: 'fx:empty', brand: 'Empty', channel: 'META_AD' },
  ],
  patterns: [{ brand: 'Snackly', type: 'AD_ANGLE', groups: [{ name: 'Tired after work, dinner decided', count: 12 }, { name: 'Group order', count: 4 }] }],
};
const libFile = path.join(dir, 'winning-ads.json');
const fixture = path.join(dir, 'export.json');
fs.writeFileSync(fixture, JSON.stringify(LIB));

// Claude in real mode answers from these; every prompt is kept.
const prompts = [];
// `swap` may judge an item itself (null: the default below); `rewrite` answers "Make it more FeedMe".
const answers = { ads: null, swap: null, rewrite: null };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  const p = JSON.parse(opts.body).messages[0].content;
  prompts.push(p);
  const answer = /THE SWAP TEST/.test(p)
    ? [...p.matchAll(/^(\d+)\. \[[^\]]+\] "([^"]*)"/gm)].map(([, n, text]) => answers.swap?.(Number(n), text) || (/swipe/i.test(text) ? { n: Number(n), verdict: 'ours', anchor: 'one swipe' }
      : { n: Number(n), verdict: 'category', who: 'another delivery app', words: text.split(' ').slice(0, 3).join(' ') }))
    : /The team asked to make these pieces more FeedMe/.test(p) ? answers.rewrite : answers.ads;
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 9000, output_tokens: 4000 } }), { status: 200 });
};

const { createApp } = await import('../server.js');
const { one, all, run, addColumn } = await import('../lib/db.js');
const { modes, config } = await import('../lib/config.js');
const claude = await import('../lib/claude.js');
const ads = await import('../lib/ads.js');
const winning = await import('../lib/winning.js');
const library = await import('../lib/library.js');
const reframe = await import('../lib/reframe.js');

// ---------------------------------------------------------------- the unit
// The Iterate step's columns, as that step adds them; units made before it have none of them.
for (const c of ['variant_axis', 'variant_note']) addColumn('productions', c, 'TEXT');
addColumn('productions', 'parent_id', 'INTEGER');
run(`UPDATE brand_rules SET rule = '"do i need another account?" → yes, and signing up gives you a voucher.' WHERE section = 'Offer: objections'`);
run(`INSERT INTO kb_notes (id, type, title, skill, idea, application, body, path) VALUES ('ADV-0001', 'zettel', 'One ad answers one objection', 'advertising-strategy',
  'An ad that answers one objection beats one that lists features.', '- Name the objection in the hook', 'b', 'adv/0001.md')`);

const ANALYSIS = {
  format_name: 'Calm Flex Walk', format_definition: 'One caption over a calm walk.', mechanics: 'The small trigger and the big calm pose.', fit_score: 4,
  video_summary: 'Someone walks calmly while one caption stays on screen.',
  hook: { visual: 'a calm walk', on_screen_text: 'haters mad for no reason', verbal: '' },
  structure: [{ t: '0-1s', block: 'hook', what: 'the caption appears', job: 'stop the scroll' }, { t: '1-7s', block: 'payoff', what: 'the walk goes on', job: 'rewatch' }],
  keep: 'the caption over a calm walk', avoid: 'her face and her song',
  adaptations: [
    { title: 'Two-Second Main Character', hook: 'me after one swipe picked dinner', beats: 'walk, caption, swipe insert', why: 'Jane\'s pain', mascot: false },
    { title: 'Group Chat Settled', hook: 'the group chat agreed in one swipe', beats: 'walk to friends', why: 'Andrew\'s pain', mascot: false },
    { title: 'Deep: the voucher walk', hook: 'me walking off with a €10 voucher', beats: [{ t: '0-2s', what: 'the calm walk' }, { t: '2-6s', what: 'the app picks dinner' }],
      why: 'BOFU on the same mechanism', funnel: 'BOFU', use: 'ad', route: 'own footage', anchor: 'the swipe', anchor_words: 'one swipe' },
  ],
};
const itemId = Number(run(`INSERT INTO radar_items (url, platform, author_name, title, why, territory, signal, analysis, analysis_status, pack, status)
  VALUES ('https://www.tiktok.com/@walker/video/111', 'tiktok', 'Walker', 'me after one hate comment', 'the calm flex is us when dinner is decided', 'Indecision: what do we eat?',
  'save', ?, 'done', ?, 'analyzed')`, JSON.stringify(ANALYSIS), JSON.stringify({ duration: 7.2, cuts: 1, sheets: { hook: 'sheet.jpg', stamps: [0.3] } })).lastInsertRowid);
const studyId = Number(run(`INSERT INTO radar_items (url, why, signal, analysis, analysis_status) VALUES ('https://www.tiktok.com/@study/video/222', 'study', 'study', ?, 'done')`,
  JSON.stringify({ format_name: 'Studied format', adaptations: [{ title: 'x', hook: 'y', beats: 'z', why: 'w' }] })).lastInsertRowid);
const emptyId = Number(run(`INSERT INTO radar_items (url, why) VALUES ('https://www.tiktok.com/@empty/video/333', 'nothing yet')`).lastInsertRowid);

const qa = status => JSON.stringify({ videos: { 'v.mp4': { label: 'Video 9:16', status, checks: [] } } });
const prod = (cols) => {
  const keys = Object.keys(cols);
  return Number(run(`INSERT INTO productions (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(cols)).lastInsertRowid);
};
const P1 = prod({ kind: 'generate', radar_item_id: itemId, adaptation: 0, title: 'Two-Second Main Character', status: 'done', script_status: 'done', duration: 10,
  script: JSON.stringify({ hook: 'me after one swipe picked dinner', caption: 'one swipe. done.', cta: 'Stop scrolling. Just eat.' }), cost_usd: 1.18,
  outputs: JSON.stringify([{ kind: 'video', file: 'p1.mp4', label: 'Video 9:16' }, { kind: 'sheet', file: 'p1-sheet.png', label: 'Contact sheet' }]), qa: qa('pass'),
  song_kind: 'tiktok', song_title: 'original sound' });
const P2 = prod({ kind: 'variant', radar_item_id: itemId, adaptation: 0, parent_id: P1, variant_axis: 'tone', variant_note: 'deadpan instead of hype', title: 'Deadpan cut',
  status: 'done', outputs: JSON.stringify([{ kind: 'video', file: 'p2.mp4', label: 'Video 9:16' }]), qa: qa('warn') });
const P3 = prod({ kind: 'upload', radar_item_id: itemId, adaptation: 1, upload_kind: 'photo', upload: 'src-x.jpg', title: 'Unfinished photo', status: 'error', error: 'failed' });
const P4 = prod({ kind: 'variant', radar_item_id: itemId, parent_id: P2, variant_axis: 'caption', variant_note: 'a shorter caption', title: 'Caption variant',
  status: 'draft', script_status: 'done' });

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, withCookie = true) => { const r = await fetch(base + u, { redirect: 'manual', headers: withCookie ? { cookie } : {} }); return { status: r.status, text: await r.text(), location: r.headers.get('location') }; };
const post = (u, body = {}, withCookie = true) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { ...(withCookie ? { cookie } : {}), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const u = new URL(r.headers.get('location'), base); return u.searchParams.get('err') || u.searchParams.get('ok') || ''; };
const until = async (fn, ms = 5000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };
const real = async fn => { modes.claude = 'real'; config.claude.apiKey = 'sk-test'; try { return await fn(); } finally { modes.claude = 'demo'; config.claude.apiKey = ''; } };
// The html between one piece's card and the next, or the end of its family.
const familyOf = (page, id) => page.split('<div class="family">').find(f => f.includes(`id="piece-${id}"`)) || '';

test('the parse keeps the voucher to €5, €10, €15 or none, the copy to the placements and the button to the standard list', () => {
  for (const [v, want] of [[10, 10], ['10', 10], ['€15', 15], ['5 euro', 5], [null, null], ['', null], ['none', null], [20, undefined], ['up to 15', undefined], [7.5, undefined]]) {
    assert.equal(claude.voucherOf(v), want, String(v));
  }
  const long = 'Swipe real dishes nearby instead of reading menus, and the group gets one order when everyone swipes, so nobody has to decide for the whole chat tonight again.';
  const { ads: list, plan } = claude.cleanAds({ ads: [
    { hook: 'one swipe. dinner picked.', primary_text: 'Short.', headline: 'ok', cta_button: 'sign up', voucher: '€10', funnel: 'bofu', objective: 'Sign-ups',
      creative: { use: '#7', spark: true }, test: { variable: 'Hook', against: 3, metric: 'ctr' }, based_on: ['fx:a', 'fx:zzz'], why_based: 'its setup' },
    { hook: '' },
    { hook: 'the second ad', primary_text: long, headline: 'A headline that is clearly longer than forty characters', cta_button: 'Grab it', voucher: 20,
      funnel: 'TOFU', creative: { use: 999 }, test: { variable: 'everything', metric: 'vibes' } },
    { hook: 'third', primary_text: 'p', headline: 'h', cta_button: 'Order now', voucher: 'up to 15', creative: { use: 'new', brief: 'an AI generated clip' }, ai_footage: false },
  ], plan: { first: [1, 4], order: [3, 99] } }, { count: 6, pieces: [{ id: 7, finished: true, ai: true }], winning: [{ id: 'fx:a' }] });
  assert.equal(list.length, 3, 'an ad without a hook is dropped');
  const [a, b, c] = list;
  assert.deepEqual([a.voucher, a.cta_button, a.funnel, a.objective, a.creative.use, a.creative.spark, a.disclosure.ai_label], [10, 'Sign up', 'BOFU', 'sign-ups', 7, true, true]);
  assert.deepEqual([a.test.variable, a.test.metric, a.test.against, a.test.budget], ['hook', 'CTR', 'ad 2', 'equal'], 'Claude\'s ad 3 is ad 2 once the empty one is dropped');
  assert.deepEqual(a.based_on, ['fx:a'], 'only examples from the library count');
  assert.deepEqual(a.creative.formats, ['9:16', '4:5', '1:1']);
  // The feed formats are the ones lib/reframe.js makes, and their notes say how: the whole 9:16 over a blurred fill, by default.
  assert.deepEqual(claude.AD_FORMATS.slice(1).map(f => f.ratio), Object.keys(reframe.FORMATS));
  for (const f of claude.AD_FORMATS.slice(1)) assert.match(f.safe_zone, /^The whole 9:16 sits in the middle over a blurred fill: nothing is cut/, f.ratio);
  assert.equal(b.voucher, null);
  assert.ok(Array.from(b.primary_text).length <= claude.AD_LIMITS.primary_text && !/\s$/.test(b.primary_text));
  assert.ok(long.startsWith(b.primary_text), 'cut at a word, never rewritten');
  assert.ok(Array.from(b.headline).length <= claude.AD_LIMITS.headline);
  assert.deepEqual([b.cta_button, b.funnel, b.objective, b.creative.use, b.test.variable, b.test.metric], ['Download', 'MOFU', 'app installs', 'new', 'hook', 'hook rate']);
  for (const want of [/voucher "20" is not €5, €10 or €15/, /primary text cut to 125/, /headline cut to 40/, /"Grab it" is not a standard button: Download/, /piece #999 is not in this unit/, /cites no winning ad/]) {
    assert.ok(b.issues.some(x => want.test(x)), String(want));
  }
  assert.equal(c.voucher, null, '"up to 15" is not a voucher');
  assert.equal(c.disclosure.ai_label, true, 'an AI brief needs the label even when Claude says no');
  assert.deepEqual(plan, { first: [1, 3], why: '', order: [2] });
  for (const ad of list) assert.ok(claude.AD_CTAS.includes(ad.cta_button) && [null, ...claude.AD_VOUCHERS].includes(ad.voucher));

  // A real run (5 Oct 2026) cited Spyglass ids without their "spy:" prefix: they are the same ads, kept as the library writes them.
  const spy = { id: 'spy:dc2218d8-efa2-49d0-997d-1dfc132a6fbe' };
  const { ads: [d] } = claude.cleanAds({ ads: [{ hook: 'h', primary_text: 'p', headline: 'h', cta_button: 'Sign up',
    based_on: ['dc2218d8-efa2-49d0-997d-1dfc132a6fbe', '[spy:DC2218D8-efa2-49d0-997d-1dfc132a6fbe]', 'spy:not-in-the-library'], why_based: 'the dish first' }] },
  { winning: [spy] });
  assert.deepEqual(d.based_on, [spy.id]);
  assert.equal(d.why_based, 'the dish first');
  assert.ok(!d.issues.some(x => /cites no winning ad/.test(x)));
});

test('the winning-ads library: an import is checked and the same ad is kept once, with its stronger record', () => {
  execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ads-library.js'), 'import', fixture],
    { env: { ...process.env, ...ENV }, stdio: 'pipe' });
  const lib = winning.load(libFile);
  assert.equal(lib.items.length, 7, 'two dropped, one duplicate merged');
  const snack = lib.items.find(x => x.media_url === media('snackly-1'));
  assert.equal(snack.id, 'fx:snackly-1', 'the stronger record wins');
  assert.equal(snack.why_winner, 'ran 40 days, impressions Top 4%, still running');
  assert.ok(winning.strength(snack) > winning.strength(lib.items.find(x => x.id === 'fx:stretchly-1')));
  assert.equal(winning.viewCount('1.2M views'), 1200000);
  assert.equal(winning.viewCount('572K views'), 572000);
  assert.equal(winning.percentile('Top 4%'), 4);
  // The ones that fit a food unit come first, never more than 3 of one brand; patterns come with them.
  const { items, patterns } = ads.winningFor(ads.unit(itemId), lib);
  assert.equal(items.filter(x => x.brand === 'Snackly').length, 3);
  assert.equal(items.at(-1).id, 'fx:stretchly-1', 'the yoga ad fits least');
  assert.equal(patterns[0].brand, 'Snackly');
  // Importing again changes nothing.
  execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ads-library.js'), 'import', fixture],
    { env: { ...process.env, ...ENV }, stdio: 'pipe' });
  assert.equal(winning.load(libFile).items.length, 7);
});

test('the ads prompt reads the rulebook first, then the claims, the notes, the winning ads and the whole unit; the swap verdicts are stored', async () => {
  answers.ads = { ads: [
    { funnel: 'BOFU', objective: 'sign-ups', angle: 'objection', objection: '"do i need another account?"', hook: 'one swipe. dinner picked.',
      primary_text: 'Swipe real dishes nearby. Sign up and get a €10 voucher.', headline: '€10 voucher at sign-up', cta_button: 'Sign up', voucher: 10,
      creative: { use: P1, spark: true, safe_zone: 'the caption in the middle third' }, ai_footage: false, anchor: 'the swipe', anchor_words: 'one swipe',
      test: { variable: 'hook', against: 2, metric: 'hook rate', kill_rule: 'pause under the control after 3 days' },
      based_on: ['fx:snackly-1', 'spy:not-in-library'], why_based: 'the tired-after-work setup', kb_refs: ['ADV-0001', 'XYZ-9999'] },
    { funnel: 'MOFU', objective: 'app installs', angle: 'pain', pain: 'minutes of scrolling', hook: 'Deliveroo lists again? up to €15 off', primary_text: 'Get up to €15.',
      headline: 'Read our reviews', cta_button: 'Download', voucher: null, creative: { use: 'new', brief: 'an AI generated customer orders dinner' },
      test: { variable: 'angle', against: 1, metric: 'CTR' }, based_on: [] },
  ], plan: { first: [1, 2], why: 'two hooks on one body', order: [] } };
  const before = prompts.length;
  const sid = ads.start(itemId, { count: 6, userId: 1 });
  assert.equal(ads.get(sid).status, 'pending');
  await real(() => ads.suggest(sid));
  const row = ads.get(sid);
  assert.equal(row.status, 'done', row.error);
  const [p, swap] = prompts.slice(before);
  assert.ok(p.startsWith(`${claude.RULEBOOK}\n`), 'the rulebook comes first');
  assert.match(p, /- \[open\] Offer: objections: "do i need another account\?"/);
  assert.match(p, /- \[strong precedent\] Code: colours: Cream #FCF1D4/, 'a campaign ad wears the brand look (the 90/10 rule)');
  assert.match(p, /The Offer and Audience sections above decide every claim/);
  const at = s => { const k = p.indexOf(s); assert.ok(k >= 0, s); return k; };
  assert.ok(at('FeedMe brand brain') < at('How to claim') && at('How to claim') < at('ADVERTISING KNOWLEDGE BASE')
    && at('ADVERTISING KNOWLEDGE BASE') < at('WINNING ADS THAT WORK IN THIS MARKET') && at('WINNING ADS') < at('THE CONTENT UNIT'), 'the rulebook first, the unit after the layers');
  assert.match(p, /\*\*Cautions\*\* \(check before you use it; the team decides\)/, 'the claims note');
  assert.match(p, /\[ADV-0001\] One ad answers one objection/);
  assert.match(p, /\[fx:snackly-1\] Snackly · META_AD · VIDEO · Day in the life :: "Too tired to choose dinner\?" :: hook "Long day, empty fridge, one swipe" :: ran 40 days/);
  assert.match(p, /Snackly ad angles: Tired after work, dinner decided \(12\)/);
  assert.match(p, /Format: Calm Flex Walk\. One caption over a calm walk\./);
  assert.match(p, /Timed structure: 0-1s hook: the caption appears \| 1-7s payoff: the walk goes on/);
  assert.match(p, /3\. \[deep\] "Deep: the voucher walk": .*funnel: BOFU \| use: ad \| route: own footage \| anchor: the swipe/);
  assert.match(p, new RegExp(`#${P1} finished · generated video · AI-generated footage · from adaptation 1 · checks: pass · "Two-Second Main Character" · hook: "me after one swipe picked dinner"`));
  assert.match(p, new RegExp(`#${P2} finished · variant · AI-generated footage · variant of #${P1}, axis: tone \\(deadpan instead of hype\\)`), 'a variant of AI footage is AI');
  assert.match(p, new RegExp(`#${P3} not finished \\(error\\) · own photo · real footage or photo`));
  assert.match(p, /only the sign-up voucher, worth €5, €10 or €15|The only deal is the sign-up voucher, worth €5, €10 or €15/);
  assert.match(p, /Never name a competitor/);
  assert.match(p, /based_on \(array of 1-3 winning-ad ids/);
  assert.match(swap, /THE SWAP TEST/);
  assert.match(swap, /"one swipe\. dinner picked\."/);
  const data = JSON.parse(row.data);
  const [a, b] = data.ads;
  assert.deepEqual(a.based_on, ['fx:snackly-1']);
  assert.deepEqual(a.kb_refs, ['ADV-0001'], 'only offered notes count');
  assert.deepEqual(a.issues, []);
  assert.deepEqual(JSON.parse(row.swap).map(v => v?.verdict), ['ours', 'category']);
  for (const want of [/names a competitor \("Deliveroo"\)/, /names €15 but carries no voucher/, /says "up to"/, /testimonial or a review/, /AI person/, /cites no winning ad/]) {
    assert.ok(b.issues.some(x => want.test(x)), String(want));
  }
  assert.ok(data.winning.some(w => w.id === 'fx:snackly-1' && w.thumbnail_url === thumb('snackly-1')), 'the examples offered are kept with the set');
  const gen = one(`SELECT * FROM generations WHERE task = 'ads' ORDER BY id DESC LIMIT 1`);
  assert.equal(gen.ref_id, itemId);
  assert.deepEqual(JSON.parse(gen.kb_cited), ['ADV-0001']);
  assert.ok(one(`SELECT id FROM generations WHERE task = 'swap' AND ref_id = ?`, itemId));

  // The card: the copy to paste, the example it builds on with its picture and link; the ADC note id never shows.
  const page = (await get(`/units/${itemId}`)).text;
  assert.match(page, /<textarea class="copy" readonly rows="5">Swipe real dishes nearby\. Sign up and get a €10 voucher\.\n\nHeadline: €10 voucher at sign-up\nButton: Sign up<\/textarea>/);
  assert.ok(page.includes(`src="${thumb('snackly-1')}"`) && page.includes(`href="${media('snackly-1')}"`));
  assert.match(page, /Based on<\/b>: the tired-after-work setup/);
  assert.match(page, /€10 sign-up voucher/);
  assert.match(page, /Spark Ad/);
  assert.match(page, /only FeedMe/);
  assert.doesNotMatch(page, /ADV-0001/);
});

test('Suggest ads runs in the background with a status; a restart marks a running one as interrupted', async () => {
  const r = await post(`/units/${itemId}/ads`, { count: '4' });
  assert.equal(r.status, 302);
  assert.match(msg(r), /Writing the ad suggestions/);
  await until(() => ads.latest(itemId)?.mode === 'demo');
  const set = ads.latest(itemId);
  assert.equal(set.count, 4);
  const data = JSON.parse(set.data);
  assert.equal(data.ads.length, 4);
  for (const a of data.ads) {
    assert.match(a.hook, /^\[demo\]/);
    for (const k of ['funnel', 'objective', 'angle', 'hook', 'primary_text', 'headline', 'cta_button', 'voucher', 'creative', 'disclosure', 'anchor', 'anchor_words', 'test', 'based_on', 'why_based']) assert.ok(k in a, k);
  }
  assert.equal(JSON.parse(set.swap).length, 4, 'a verdict per hook');
  assert.ok(data.ads.some(a => a.creative.use === P1 || a.creative.use === P2), 'demo ads run on a finished piece');

  // While one runs, the button is off and the page refreshes; a second click is refused.
  const pending = ads.start(itemId);
  const busy = await get(`/units/${itemId}`);
  assert.match(busy.text, /http-equiv="refresh"/);
  assert.match(busy.text, /Claude is writing 6 ad suggestions/);
  assert.match(busy.text, /<button class="primary" disabled>/);
  assert.match(msg(await post(`/units/${itemId}/ads`)), /already writing/);
  // A restart: the module's recovery marks it interrupted, and the button works again.
  assert.equal(ads.recover(), 1);
  assert.equal(ads.get(pending).status, 'error');
  const after = await get(`/units/${itemId}`);
  assert.match(after.text, /The last suggestion failed: Interrupted by a restart\. Suggest again\./);
  assert.doesNotMatch(after.text, /http-equiv="refresh"/);
  assert.match(after.text, /Earlier suggestions \(1\)/, 'the real-mode set from the test before');
});

test('the unit page shows the original, the adaptations and every piece, with the variants under their parent', async () => {
  const { status, text } = await get(`/units/${itemId}`);
  assert.equal(status, 200);
  assert.match(text, /<h1[^>]*>Calm Flex Walk<\/h1>/);
  assert.ok(text.includes(`src="/radar/${itemId}/media/sheet.jpg"`), 'the contact sheet of the original');
  assert.match(text, /the calm flex is us when dinner is decided/);
  assert.match(text, /<b>hook<\/b> the caption appears/);
  assert.match(text, /href="https:\/\/www\.tiktok\.com\/@walker\/video\/111"/);
  assert.match(text, /3\. Deep: the voucher walk<\/b><span class="pill ok">deep<\/span>/);
  assert.match(text, /use: ad<\/span><span class="pill">route: own footage/);
  assert.match(text, /0-2s the calm walk · 2-6s the app picks dinner/);
  for (const id of [P1, P2, P3, P4]) assert.ok(text.includes(`id="piece-${id}"`), `piece ${id}`);
  // P2 and P4 (a variant of a variant) sit in P1's family, after it; the photo has its own.
  const fam = familyOf(text, P1);
  assert.ok(fam.indexOf(`id="piece-${P1}"`) < fam.indexOf(`id="piece-${P2}"`) && fam.indexOf(`id="piece-${P2}"`) < fam.indexOf(`id="piece-${P4}"`));
  assert.match(fam, /and 2 variants/);
  assert.ok(!fam.includes(`id="piece-${P3}"`));
  assert.match(fam, new RegExp(`Variant · tone of <a href="#piece-${P1}">#${P1}</a>`));
  assert.match(fam, /<b>tone:<\/b> deadpan instead of hype/);
  assert.ok(text.includes(`<video class="piece-media" src="/productions/${P1}/file/0#t=0.1"`));
  assert.ok(text.includes(`href="/productions/${P1}/file/0?download=1"`) && text.includes(`href="/productions/${P1}/file/1?download=1">Contact sheet`));
  assert.match(text, /checks passed/);
  assert.match(text, /TikTok sound: original sound/);
  assert.match(text, /\$1\.18/);
  assert.match(text, /Made: <a href="#piece-\d+">/, 'an adaptation links to its pieces');
  assert.match(text, /href="\/units"[^>]*>Content units/, 'the nav entry');
  assert.match(text, /Winning-ads library: 7 examples from Spyglass \(test fixture\)/);
  // The Radar save links to its unit; the list shows the saves with something in them.
  assert.ok((await get(`/radar/${itemId}`)).text.includes(`href="/units/${itemId}"`));
  const list = (await get('/units')).text;
  assert.ok(list.includes(`href="/units/${itemId}"`));
  assert.match(list, /3 adaptations · 1 deep/);
  assert.match(list, /4 pieces · 2 variants/);
  assert.match(list, /2 finished/);
  assert.ok(!list.includes(`href="/units/${studyId}"`) && !list.includes(`href="/units/${emptyId}"`), 'no study without pieces, no empty save');
  assert.equal((await get('/units/99999')).status, 404);
});

test('the showcase shows only the finished pieces, best first, and the ads', async () => {
  const { status, text } = await get(`/units/${itemId}?view=showcase`);
  assert.equal(status, 200);
  assert.match(text, /<body class="bare">/);
  assert.match(text, /<div class="showcase">/);
  const p1 = text.indexOf(`src="/productions/${P1}/file/0#t=0.1"`);
  const p2 = text.indexOf(`src="/productions/${P2}/file/0#t=0.1"`);
  assert.ok(p1 > 0 && p2 > p1, 'checks passed comes before warnings');
  for (const id of [P3, P4]) assert.ok(!text.includes(`piece-${id}`) && !text.includes(`/productions/${id}/`), `unfinished ${id} is left out`);
  assert.match(text, /me after one swipe picked dinner/);
  assert.match(text, /Ads to run/);
  assert.match(text, /2 finished pieces, best first/);
});

test('a pinned example is marked in the prompt; the swap check says how branded each hook is, and nothing is rewritten unless asked', async () => {
  assert.ok(library.pin(itemId, 'fx:bitebox-1'));
  const ad = (hook, extra = {}) => ({ funnel: 'MOFU', objective: 'app installs', angle: 'pain', pain: 'minutes of scrolling', hook, primary_text: 'Swipe real dishes nearby.',
    headline: 'Dinner, decided', cta_button: 'Download', voucher: null, creative: { use: P1 }, test: { variable: 'hook', against: 'the organic post', metric: 'hook rate' },
    based_on: ['fx:bitebox-1'], why_based: 'one line over simple footage', ...extra });
  answers.ads = { ads: [ad('one swipe. dinner picked.'), ad('long day? treat yourself'), ad('you deserve a break tonight')], plan: { first: [1, 2], order: [3] } };
  answers.swap = (n, text) => (/treat yourself|deserve a break/.test(text) && !/swipe/.test(text) ? { n, verdict: 'anyone', who: 'a spa', words: text.split(' ').slice(0, 2).join(' ') } : null);
  const before = prompts.length;
  const sid = ads.start(itemId, { count: 3 });
  try { await real(() => ads.suggest(sid)); } finally { answers.swap = null; library.unpin(itemId, 'fx:bitebox-1'); }
  const row = ads.get(sid);
  assert.equal(row.status, 'done', row.error);
  const [p, swap, ...more] = prompts.slice(before);
  assert.equal(more.length, 0, 'the ads and one swap check: no rewrite');
  assert.match(p, /\[fx:bitebox-1\] \(pinned by the team: build at least one ad on it\) Bitebox · TIKTOK/, 'the pinned example, marked');
  assert.ok(p.indexOf('[fx:bitebox-1]') < p.indexOf('[fx:snackly-1]'), 'and first');
  assert.match(p, /\[fx:snackly-1\] Snackly · META_AD/, 'the others are not marked');
  assert.match(p, /Each example marked "pinned by the team" grounds at least one ad\./);
  assert.match(swap, /THE SWAP TEST/);
  const data = JSON.parse(row.data);
  const verdicts = JSON.parse(row.swap);
  assert.deepEqual(data.ads.map(a => a.hook), ['one swipe. dinner picked.', 'long day? treat yourself', 'you deserve a break tonight'], 'the hooks as written');
  assert.deepEqual(verdicts.map(v => v.verdict), ['ours', 'anyone', 'anyone']);
  assert.ok(data.ads.every(a => a.swap_rewrite === undefined));
  assert.equal(data.winning[0].pinned, true, 'the set keeps which example was pinned');
  assert.ok(!one(`SELECT id FROM generations WHERE task = 'rewrite' AND ref_id = ?`, itemId));
  const card = (page, n) => page.slice(page.indexOf(`id="ad-${n}"`), page.indexOf('</article>', page.indexOf(`id="ad-${n}"`)));
  let page = (await real(() => get(`/units/${itemId}`))).text;
  assert.match(page, /plus a swap check that says how branded each hook is\. Nothing is rewritten unless you click (&quot;|")Make it more FeedMe(&quot;|") on an ad\./);
  assert.match(card(page, 1), /<dt>How branded<\/dt><dd><span class="pill ">only FeedMe<\/span> "one swipe"/);
  assert.doesNotMatch(card(page, 1), /more-feedme/);
  assert.match(card(page, 2), /<dt>How branded<\/dt><dd><span class="pill ">any brand<\/span> "long day\?"/);
  assert.ok(card(page, 2).includes(`action="/units/${itemId}/ads/${sid}/1/more-feedme"`));

  // "Make it more FeedMe" on ad 2: one Claude call, with the judge's words; "Undo" brings the original back.
  answers.rewrite = [{ n: 1, text: 'long day? one swipe picks dinner', anchor: 'the swipe', anchor_words: 'one swipe', changed: 'built on the swipe' }];
  const k = prompts.length;
  const r = await real(() => post(`/units/${itemId}/ads/${sid}/1/more-feedme`));
  assert.match(msg(r), /A more FeedMe hook is in/);
  assert.match(r.headers.get('location'), new RegExp(`^/units/${itemId}\\?set=${sid}&ok=.*#ad-2$`));
  const [rewrite, ...after] = prompts.slice(k);
  assert.equal(after.length, 0, 'one call, no swap test after it');
  assert.match(rewrite, /The team asked to make these pieces more FeedMe \("Make it more FeedMe"\)\. Rewrite each one so that only FeedMe could post it\./);
  assert.match(rewrite, /1\. \[concept hook for a MOFU ad, one on-screen hook\] "long day\? treat yourself" \| a spa could post it, because of: "long day\?"/);
  assert.doesNotMatch(rewrite, /^2\. \[/m, 'only the ad clicked');
  let set = ads.get(sid);
  let ad2 = JSON.parse(set.data).ads[1];
  assert.deepEqual([ad2.hook, ad2.anchor, ad2.anchor_words], ['long day? one swipe picks dinner', 'the swipe', 'one swipe']);
  const { at, ...rec } = ad2.swap_rewrite;
  assert.deepEqual(rec, { kept: 'rewrite', by: 'request', from: 'long day? treat yourself', to: 'long day? one swipe picks dinner', changed: 'built on the swipe',
    before: verdicts[1], anchor: '', anchor_words: '' });
  assert.ok(!Number.isNaN(Date.parse(at)));
  assert.deepEqual(JSON.parse(set.swap).map(v => v?.verdict ?? null), ['ours', null, 'anyone'], 'the verdict was the original\'s');
  assert.ok(one(`SELECT id FROM generations WHERE task = 'rewrite' AND ref_id = ?`, itemId));
  page = (await get(`/units/${itemId}?set=${sid}`)).text;
  assert.match(card(page, 2), /made more FeedMe on request, before: "long day\? treat yourself" · built on the swipe/);
  assert.ok(card(page, 2).includes(`action="/units/${itemId}/ads/${sid}/1/more-feedme/undo"`));
  assert.match(msg(await real(() => post(`/units/${itemId}/ads/${sid}/1/more-feedme`))), /already made more FeedMe: undo it first/);
  // A long rewrite is cut to the ad's 100 characters.
  answers.rewrite = [{ n: 1, text: `you deserve one swipe ${'and dinner '.repeat(20)}`, changed: 'longer' }];
  await real(() => post(`/units/${itemId}/ads/${sid}/2/more-feedme`));
  assert.equal(Array.from(JSON.parse(ads.get(sid).data).ads[2].hook).length, 100);
  answers.rewrite = null;

  const u = await post(`/units/${itemId}/ads/${sid}/1/more-feedme/undo`);
  assert.match(msg(u), /The original hook is back/);
  set = ads.get(sid);
  ad2 = JSON.parse(set.data).ads[1];
  assert.deepEqual([ad2.hook, ad2.anchor, ad2.anchor_words, ad2.swap_rewrite], ['long day? treat yourself', '', '', null]);
  assert.deepEqual(JSON.parse(set.swap)[1], verdicts[1], 'its verdict is back');
  assert.match(msg(await post(`/units/${itemId}/ads/${sid}/1/more-feedme/undo`)), /nothing to undo/);
});

test('a missing library says so, and the ads are written without it', async () => {
  fs.renameSync(libFile, `${libFile}.off`);
  try {
    assert.match((await get(`/units/${itemId}`)).text, /No winning-ads library yet/);
    const sid = ads.start(itemId, { count: 3 });
    await ads.suggest(sid);
    const data = JSON.parse(ads.get(sid).data);
    assert.deepEqual(data.winning, []);
    assert.ok(data.ads.every(a => a.based_on.length === 0 && !a.issues.some(x => /winning/.test(x))));
  } finally { fs.renameSync(`${libFile}.off`, libFile); }
});

test('every unit page needs a login', async () => {
  for (const u of ['/units', `/units/${itemId}`, `/units/${itemId}?view=showcase`]) {
    const r = await get(u, false);
    assert.equal(r.status, 302, u);
    assert.match(r.location, /^\/login/);
  }
  const n = all('SELECT id FROM ad_suggestions').length;
  const r = await post(`/units/${itemId}/ads`, {}, false);
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^\/login/);
  assert.equal(all('SELECT id FROM ad_suggestions').length, n, 'nothing started');
});
