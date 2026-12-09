// The marketing skills in the app (4 Nov 2026): the skill loader (lib/marketing-skills.js), the boost test arithmetic
// (lib/boost-tests.js), the duplicate-post diagnosis (lib/diagnosis.js), the store page read and audit (lib/store-page.js)
// and the hook matrix (lib/hooks.js), in demo mode, plus their four pages (routes/marketing.js).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const skills = await import('../lib/marketing-skills.js');
const boost = await import('../lib/boost-tests.js');
const diagnosis = await import('../lib/diagnosis.js');
const store = await import('../lib/store-page.js');
const hooks = await import('../lib/hooks.js');
const marketing = await import('../lib/prompts/marketing.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => server.close());
const get = async u => { const r = await fetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };

test('the skill loader reads a skill whole, with its references, and says when one is missing', () => {
  assert.ok(skills.has('aso') && skills.has('ad-creative') && skills.has('ab-testing'));
  const t = skills.text('aso');
  assert.match(t, /=== SKILL: aso ===/);
  assert.match(t, /Vetto note/, 'the house rules note on top of the skill goes in');
  assert.match(t, /=== aso\/references\/scoring-criteria\.md ===/);
  assert.doesNotMatch(t, /^---\nname:/m, 'no front matter');
  assert.equal(skills.context(), '', 'no shared context file any more: the brand context is read from Vetto');
  assert.throws(() => skills.text('cold-email'), /No skill called/);
});

test('boost tests: the sample size, the read point and its lines, from last month\'s numbers', () => {
  assert.equal(boost.perVersion(0.012, 0.5), 6442);
  const p = boost.plan({});
  assert.equal(p.need, 6442);
  assert.equal(p.readAt, 7000);
  assert.equal(p.readAgainAt, 14000);
  assert.ok(p.scaleAt > 0.0145 && p.scaleAt < 0.0146, String(p.scaleAt));
  assert.ok(p.killAt > 0.0094 && p.killAt < 0.0095, String(p.killAt));
  assert.equal(p.days, 3, '2,500 impressions a day at 5 USD and 2 USD per 1,000');
  assert.ok(p.follows.need > 2_000_000, 'follows at 0.003% need millions of impressions');
  // more posts read, stricter lines
  const six = boost.plan({ posts: 6 });
  assert.ok(six.scaleAt > p.scaleAt && six.killAt < p.killAt);
  assert.ok(Math.abs(six.falseWinner - 0.265) < 0.01);
  // out-of-range inputs are clamped, never NaN
  const odd = boost.plan({ baseline: 'x', lift: -4, cpm: 1e9, posts: 0 });
  assert.equal(odd.inputs.baseline, boost.DEFAULTS.baseline);
  assert.equal(odd.inputs.lift, boost.LIMITS.lift[0]);
  assert.equal(odd.inputs.cpm, boost.LIMITS.cpm[1]);
  assert.equal(odd.inputs.posts, 1);
});

test('boost tests: a reading gets its verdict, and the test starts running', () => {
  const id = boost.create({ name: 'Pain vs app-first', variable: 'the first 2 seconds (hook)', inputs: {} }, 1);
  const t = boost.get(id);
  assert.equal(boost.verdict(t.plan, 3000, 60), 'wait');
  assert.equal(boost.verdict(t.plan, 7000, 110), 'scale');
  assert.equal(boost.verdict(t.plan, 7000, 60), 'kill');
  assert.equal(boost.verdict(t.plan, 7000, 84), 'read_again');
  assert.equal(boost.verdict(t.plan, 14000, 168), 'no_difference');
  assert.equal(boost.read(id, { label: 'A', impressions: 7200, views6s: 120 }, 1), 'scale');
  assert.equal(boost.get(id).status, 'running');
  assert.throws(() => boost.read(id, { label: 'B', impressions: 10, views6s: 11 }), /more 6-second views than impressions/);
  assert.equal(boost.read(9999, { impressions: 1, views6s: 0 }), null);
  assert.ok(boost.setStatus(id, 'scaled'));
  assert.equal(boost.setStatus(id, 'launched'), false);
});

test('diagnosis: the same caption on two accounts within two hours is one group; a big gap is flagged', () => {
  const acc = name => Number(run('INSERT INTO social_accounts (brand_id, name, platform) VALUES (1, ?, ?)', name, 'tiktok').lastInsertRowid);
  const fmpt2 = acc('FMPT2'), hongry = acc('Hongry Royalty');
  const postOf = (account, caption, at, views) => {
    const pid = Number(run(`INSERT INTO productions (brand_id, kind, title, overlay, status, account_id) VALUES (1, 'upload', ?, ?, 'done', ?)`, caption.slice(0, 40), JSON.stringify({ caption }), account).lastInsertRowid);
    run('INSERT INTO manual_posts (brand_id, production_id, platform, post_id, url, posted_at, account_id) VALUES (1, ?, ?, ?, ?, ?, ?)', pid, 'tiktok', String(pid), `https://www.tiktok.com/@x/video/${pid}`, at, account);
    if (views !== null) run("INSERT INTO metric_snapshots (brand_id, production_id, source, views) VALUES (1, ?, 'import', ?)", pid, views);
  };
  postOf(fmpt2, 'We asked the questions. They exposed each other 👀 #ceo', '2026-10-31 18:00:00', 5);
  postOf(hongry, 'we asked the questions, they exposed each other #foodapp', '2026-10-31 18:12:00', 478);
  postOf(fmpt2, 'Hope this helps', '2026-10-31 19:00:00', 673);
  postOf(hongry, 'Hope this helps', '2026-10-31 23:30:00', 9); // four hours apart: not a pair
  postOf(fmpt2, 'A totally different caption here', '2026-10-31 18:05:00', 300);
  postOf(fmpt2, 'We asked the questions. They exposed each other', '2026-10-31 18:20:00', 40); // same account: not a pair
  const groups = diagnosis.groups();
  assert.equal(groups.length, 1, 'one caption on two accounts; the far "Hope this helps" is not a copy');
  const g = groups[0];
  assert.deepEqual(g.copies.map(c => c.account), ['FMPT2', 'Hongry Royalty'], 'one copy per account: the later FMPT2 copy is not counted twice');
  assert.equal(g.minutes, 12);
  assert.ok(g.gap, 'one copy has 10× the other');
  assert.equal(diagnosis.keyOf('Hi, THERE! #tag 😂'), 'hi there');
});

test('the store page: Apple\'s answer and the page become one listing; nothing is guessed', async () => {
  assert.deepEqual(store.fromPage('<h1>x</h1><p class="subtitle svelte-k">Dinner&#39;s Sorted.</p> {"$kind":"Video"}'), { subtitle: "Dinner's Sorted.", previewVideo: true });
  assert.deepEqual(store.fromPage(''), { subtitle: null, previewVideo: null });
  const answer = { results: [{ trackName: 'feedmeplzthanks', sellerName: 'MIH AI BV', averageUserRating: 5, userRatingCount: 4, version: '1.0.6',
    currentVersionReleaseDate: new Date(Date.now() - 3 * 86400000).toISOString(), languageCodesISO2A: ['EN'], screenshotUrls: [1, 2, 3, 4, 5], description: 'Stop Scrolling.', price: 0 }] };
  const seen = [];
  const fetchFn = async url => { seen.push(url); return url.includes('itunes.apple.com') ? { json: async () => answer } : { text: async () => '<p class="subtitle">Dinner’s Sorted.</p>' }; };
  const id = await store.read(1, { fetchFn });
  const L = store.getRead(id).data;
  assert.equal(L.subtitle, 'Dinner’s Sorted.');
  assert.equal(L.ratings, 4);
  assert.equal(L.screenshots, 5);
  assert.equal(L.days_since_update, 3);
  assert.equal(L.preview_video, false);
  assert.equal(L.promo, null, 'the promotional text is not public: unknown, not empty');
  assert.ok(seen[0].includes('id=6778014184') && seen[0].includes('country=nl'));
  await assert.rejects(store.read(1, { fetchFn: async () => ({ json: async () => ({ results: [] }) }) }), /no app 6778014184/);
});

test('the store audit: the engine counts the total, keeps texts within Apple\'s limits and the offer facts', async () => {
  const listing = { subtitle: 'Dinner’s Sorted.', title: 'feedmeplzthanks' };
  const a = marketing.cleanAudit({ tier: 'challenger', parts: [{ key: 'title', score: 3 }, { key: 'description', score: 7 }, { key: 'visuals', score: 6 }, { key: 'ratings', score: 2 },
    { key: 'metadata', score: 5 }, { key: 'conversion', score: 14 }],
  texts: [{ field: 'subtitle', next: 'Food delivery, picked for you' }, { field: 'subtitle', next: 'A subtitle that is far too long for Apple' },
    { field: 'promo', next: 'Get up to €15 off' }, { field: 'nonsense', next: 'x' }] }, listing);
  assert.equal(a.scores.conversion, 10, 'a score is clamped to 10');
  assert.equal(a.total, 51);
  assert.equal(a.grade, 'C');
  assert.deepEqual(a.texts.map(t => t.field), ['subtitle']);
  assert.equal(a.texts[0].chars, 29);
  assert.equal(a.texts[0].now, 'Dinner’s Sorted.');

  const readId = store.lastRead().id;
  const id = store.start(readId, 1);
  assert.throws(() => store.start(readId, 1), /already running/);
  await store.audit(id);
  const done = store.getAudit(id);
  assert.equal(done.status, 'done');
  assert.equal(done.mode, 'demo');
  assert.equal(done.result.total, 46, 'the demo scores 3, 7, 6, 2, 5, 5');
  assert.ok(store.choose(id, 'subtitle', 'veto', 1));
  assert.equal(store.getAudit(id).choices.subtitle, 'veto');
  assert.ok(one("SELECT 1 FROM taste_reasons WHERE kind = 'store_text'"), 'a veto goes to the taste log');
  assert.ok(store.choose(id, 'subtitle', 'veto', 1), 'the same choice again undoes it');
  assert.equal(store.getAudit(id).choices.subtitle, undefined);
  assert.equal(store.choose(id, 'keywords', 'keep', 1), false, 'a field the audit did not propose');
});

test('the store page comes from the kit: brand 1 reads as before; no analytics or no app id, no store page', async () => {
  const { brandCtx, saveKitGroup } = await import('../lib/brand-kit-store.js');
  assert.deepEqual(store.storeOf(), { appId: '6778014184', country: 'nl', lang: 'en-GB' });
  assert.equal(store.lookupUrl(), 'https://itunes.apple.com/lookup?id=6778014184&country=nl&lang=en_gb');
  assert.equal(store.pageUrl(), 'https://apps.apple.com/nl/app/id6778014184?l=en-GB');
  const caps = brandCtx().capabilities, kit = brandCtx().store;
  const off = (group, value) => saveKitGroup(1, group, value);
  try {
    off('capabilities', { ...caps, analytics: false });
    assert.equal(store.storeOf(), null);
    const r = await get('/stage/store');
    assert.equal(r.status, 404);
    assert.doesNotMatch((await get('/campaigns')).text, /href="\/stage\/store"/, 'no Store page tab');
    assert.equal((await post('/stage/store/read', {})).status, 404);
    off('capabilities', caps);
    off('store', { ...kit, app_id: '' });
    assert.equal(store.storeOf(), null);
    assert.equal((await get('/stage/store')).status, 404);
  } finally { off('capabilities', caps); off('store', kit); }
  assert.equal((await get('/stage/store')).status, 200);
});

test('the hook matrix: 3 × 3 cells, one voucher at most, ad text within 80 characters', async () => {
  const h = marketing.cleanHooks({ segments: [{ name: 'A' }, { name: 'B' }], formats: [{ name: 'F' }],
    cells: [{ segment: 0, format: 0, voucher: 10, ad_text: 'x'.repeat(120) }, { segment: 1, format: 0, voucher: 15 }, { segment: 1, format: 0 }, { segment: 5, format: 0 }, { segment: 0, format: 0, voucher: 7 }] });
  assert.equal(h.cells.length, 2, 'out of range and repeated cells are dropped');
  assert.equal(h.cells[0].voucher, 10);
  assert.equal(h.cells[1].voucher, null, 'a second voucher cell loses its voucher');
  assert.equal([...h.cells[0].ad_text].length, 80);

  assert.throws(() => hooks.start({ brief: '  ' }, 1), /Write the brief/);
  const id = hooks.start({ brief: 'Next FMPT2 ad: group ordering' }, 1);
  await hooks.make(id);
  const m = hooks.get(id);
  assert.equal(m.status, 'done');
  assert.equal(m.result.cells.length, 9);
  assert.equal(m.result.cells.filter(c => c.voucher).length, 1);
  assert.ok(hooks.choose(id, 'B2', 'veto', 1));
  assert.ok(one("SELECT 1 FROM taste_reasons WHERE kind = 'hook'"));
  assert.ok(hooks.choose(id, 'B2', 'keep', 1));
  assert.equal(hooks.get(id).choices.B2, 'keep');
  assert.equal(one("SELECT COUNT(*) AS n FROM taste_reasons WHERE kind = 'hook'").n, 0, 'keeping a vetoed hook withdraws the veto');
  assert.equal(hooks.choose(id, 'Z9', 'keep', 1), false);
});

test('the four pages: each in its space\'s tabs, honest when empty, and the forms work', async () => {
  for (const [u, words, tab] of [['/stage/store', 'Store page', 'Store page'], ['/experiments/boost-tests', 'Boost tests', 'Experiments'], ['/studio/hooks', 'Hooks', 'Hooks'], ['/signal/diagnosis', 'Diagnosis', 'Diagnosis']]) {
    const r = await get(u);
    assert.equal(r.status, 200, u);
    assert.match(r.text, new RegExp(`<h1[^>]*>${words}</h1>`), u);
    // Boost tests sits under Experiments (M13, 9 Dec 2026): the page name in the bar is its tab's
    if (u === '/experiments/boost-tests') assert.match(r.text, /<button type="button" class="veil-curtab"[^>]*>Experiments</, `${u} sits under its tab`);
    else assert.match(r.text, new RegExp(`href="${u}"[^>]*aria-current="page"[^>]*>${tab}<|href="${u}"[^>]*aria-current="page"><span class="veil-n">${tab}<`), `${u} lights its tab`);
  }
  assert.match((await get('/stage/store')).text, /Audit it with the aso skill · free in demo mode/);
  assert.match((await get('/studio/hooks')).text, /Write the hooks · free in demo mode/);
  assert.match((await get('/signal/diagnosis')).text, /A copy held back\?/);

  const r = await post('/experiments/boost-tests/new', { name: 'Route test', variable: 'the sound', baseline: '1.2', lift: '50', cpm: '2', daily: '5', posts: '1', followRate: '0.003' });
  assert.equal(r.status, 302);
  const t = all('SELECT * FROM boost_tests WHERE name = ?', 'Route test')[0];
  assert.equal(JSON.parse(t.inputs).baseline, 0.012);
  assert.equal(r.headers.get('location').split('?')[0], '/experiments/boost-tests');
  // the old address of the form still counts (a page open since before the move)
  const read = await post(`/stage/tests/${t.id}/read`, { label: 'A', impressions: '7000', views6s: '60' });
  assert.match(decodeURIComponent(read.headers.get('location')), /^\/experiments\/boost-tests\?ok=Stop it/);
  const page = (await get('/experiments/boost-tests')).text;
  assert.match(page, /Route test/);
  assert.match(page, /to see a 50% lift/, 'a whole percent keeps its zero');
  assert.match(page, /≥ 1\.46%/);
  assert.match(page, new RegExp(`action="/experiments/boost-tests/${t.id}/read"`));
  // Experiments carries the door to them
  assert.match((await get('/experiments')).text, /<h2>Boost tests<\/h2><a class="button" href="\/experiments\/boost-tests">Open<\/a>/);

  const h = await post('/studio/hooks', { brief: 'A brief from the page' });
  assert.equal(h.status, 302);
  const mid = all('SELECT id FROM hook_matrices WHERE brief = ?', 'A brief from the page')[0].id;
  await until(() => hooks.get(mid).status === 'done');
  assert.match((await get('/studio/hooks')).text, /You hear/);
  // Brand 1 never grouped thousands in the voucher pill (Ruling 19: output byte-identical).
  const r1 = hooks.get(mid).result;
  run('UPDATE hook_matrices SET result = ? WHERE id = ? AND brand_id = 1', JSON.stringify({ ...r1, cells: r1.cells.map(c => ({ ...c, voucher: 1000 })) }), mid);
  assert.match((await get('/studio/hooks')).text, /Voucher test · €1000</);
});
