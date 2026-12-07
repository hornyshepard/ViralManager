// The brand scan (lib/brand-scan.js, routes/brand-scan.js): REM's evidence collection per brand, piece 1 of 5.
// No test reaches the web: the collector is a fake (setRunner) that answers with REM's recorded Cal AI bundle
// (test/fixtures/rem-calai.evidence.json, from REM's examples). Only the bundle's loading and its pure helpers are real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-scan-'));
Object.assign(process.env, { ENGINE_DATA_DIR: path.join(dir, 'data') });

const { createApp } = await import('../server.js');
const { one, run, all: all_ } = await import('../lib/db.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const scans = await import('../lib/brand-scan.js');
const { TABLE_SPACE } = await import('../lib/spaces.js');
const { BRAND_TABLES } = await import('../lib/brand.js');

const CALAI = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'rem-calai.evidence.json'), 'utf8'));
const calls = [];
let hold = null; // a promise the fake waits on, so a test can see a scan while it runs
const fake = async (input, opts) => {
  calls.push({ input, opts });
  opts.onStage?.('website', 'start');
  opts.onStage?.('website', 'done');
  if (hold) await hold;
  if (input.includes('broken')) throw new Error(`scrapecreators /v1/x: key sk_live_${'a'.repeat(40)} refused`);
  opts.onStage?.('paid', 'error', 'SCRAPECREATORS_API_KEY not set');
  return { ...CALAI, credits: { scrapecreators: opts.maxCredits ? 12 : null }, content: [
    { id: 'c1', platform: 'meta_ads', kind: 'ad', url: 'https://www.facebook.com/ads/library/?id=1', title: 'Snap a photo, get the calories', status: 'active', metrics: { runningDays: 185, variants: 12 } },
    { id: 'c2', platform: 'tiktok', kind: 'video', url: 'https://www.tiktok.com/@calai/video/1', title: 'pov: you count calories with a photo', metrics: { views: 120000 } }] };
};
scans.setRunner(fake);

let server, base, T;
const cookies = {};
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
const post = (who, body, brand = 'testbrand') => fetch(`${base}/b/${brand}/core/scan`, { method: 'POST', headers: { cookie: cookies[who], 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
const get = (who, url, brand = 'testbrand') => fetch(`${base}/b/${brand}${url}`, { headers: { cookie: cookies[who], accept: 'application/json' } });

before(async () => {
  T = await withTestBrand(async () => (await import('../lib/brand-context.js')).B());
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['owner', 'editor', 'viewer']) {
    const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'member', ?, CURRENT_TIMESTAMP)`, `Scan ${role}`, `tok-scan-${role}`).lastInsertRowid);
    run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, role, `m-scan-${role}`);
    cookies[role] = await login(uid);
  }
  cookies.feedme = await login(1);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// ---------------------------------------------------------------- the bundle and the table
test('the vendored REM bundle loads without the Anthropic SDK and finds its analysis rules', async () => {
  const rem = await import('../vendor/rem/rem.js');
  assert.equal(typeof rem.reverseEngineer, 'function');
  assert.equal(rem.VERSION, '0.1.0');
  const h = rem.loadHarness();
  assert.equal(h.version, '3', 'REM 5b78198 ships harness v3');
  assert.ok(Object.keys(h.files).some(f => f.startsWith('playbooks/')), 'the playbooks came along');
  assert.ok(!fs.readFileSync(path.join(import.meta.dirname, '..', 'vendor', 'rem', 'rem.js'), 'utf8').includes('@anthropic-ai/sdk'));
  assert.ok(fs.existsSync(path.join(import.meta.dirname, '..', 'vendor', 'rem', 'LICENSE')), 'the MIT licence travels with the code');
});

test('store and social links a page sets from its own scripts are found; a real link wins; outside scripts stay out', async () => {
  const { linksInScripts, extractAppIds, extractSocials } = await import('../vendor/rem/rem.js');
  const page = `<a href="https://www.tiktok.com/@realone">TikTok</a>
<script>const STORE = { ios: 'https://apps.apple.com/us/app/acme/id6700000001', play: 'https://play.google.com/store/apps/details?id=com.acme.app&utm_source=x' };
const IG = "https:\\/\\/www.instagram.com\\/acme.app"; const T = 'https://www.tiktok.com/@fromscript'; const C = \`https://calendar.google.com/x?t=\${title}\`;</script>
<script src="https://widget.example/w.js">var x = 'https://www.instagram.com/widgetco';</script>`;
  const scripted = linksInScripts(page);
  assert.deepEqual(extractAppIds(scripted), { apple: ['6700000001'], play: ['com.acme.app'] });
  assert.ok(!scripted.some(u => u.includes('widgetco')), 'a script with src is not read');
  assert.ok(!scripted.some(u => u.includes('$')), 'a template placeholder ends the link');
  const socials = { ...extractSocials(scripted), ...extractSocials(['https://www.tiktok.com/@realone']) };
  assert.equal(socials.instagram, 'acme.app', 'escaped slashes are read');
  assert.equal(socials.tiktok, 'realone', 'the anchor beats the script');
});

test('brand_scans is a brand table, in Core', () => {
  assert.ok(BRAND_TABLES.includes('brand_scans'));
  assert.equal(TABLE_SPACE.brand_scans, 'core');
});

// ---------------------------------------------------------------- what a person gives
test('a link must be a public web address; https is added when missing', () => {
  assert.equal(scans.link('calai.app'), 'https://calai.app');
  assert.equal(scans.link(' https://apps.apple.com/us/app/cal-ai/id6480417616 '), 'https://apps.apple.com/us/app/cal-ai/id6480417616');
  for (const bad of ['', 'not a link', 'javascript:alert(1)', 'file:///etc/passwd', 'localhost', `${'a'.repeat(300)}.com`]) {
    assert.throws(() => scans.link(bad), e => e.status === 400, bad);
  }
});

test('accounts come as links or as @handles, and are written the way REM reads them', async () => {
  assert.deepEqual(await scans.handles(['https://www.tiktok.com/@calai', 'instagram.com/calai.app', 'https://www.linkedin.com/company/cal-ai/']),
    { tiktok: 'calai', instagram: 'calai.app', linkedin: 'cal-ai' });
  assert.deepEqual(await scans.handles({ tiktok: '@calai', youtube: 'calai', x: 'https://x.com/calai_app', nope: 'x' }),
    { tiktok: 'calai', youtube: '@calai', x: 'calai_app' });
  assert.deepEqual(await scans.handles(null), {});
  await assert.rejects(scans.handles({ instagram: 'has space' }), e => e.status === 400 && /Instagram/.test(e.message));
});

test('the summary keeps channels with their evidence, the accounts and the founders found', () => {
  const s = scans.summary(CALAI);
  assert.equal(s.brand, 'Cal AI');
  assert.equal(s.domain, 'calai.app');
  assert.ok(s.active.includes('paid_meta'));
  const meta = s.channels.find(c => c.channel === 'paid_meta');
  assert.equal(meta.strength, 3);
  assert.match(meta.seen, /692 active/);
  assert.deepEqual(meta.evidence, ['E22']);
  assert.deepEqual(Object.keys(s.accounts).sort(), ['instagram', 'linkedin', 'tiktok']);
  assert.equal(s.founders.length, 3);
  assert.equal(s.founders[0].name, 'Zach Yadegari');
  assert.equal(s.counts.evidence, CALAI.evidence.length);
  assert.equal(s.credits, 12);
});

// ---------------------------------------------------------------- running
test('a scan runs in the background, keeps its stages and its bundle, and is free unless asked and possible', async () => {
  calls.length = 0;
  const s = await scans.start(T, { link: 'calai.app', handles: { tiktok: '@calai' }, paid: true, userId: null });
  assert.equal(s.status, 'running');
  assert.equal(s.paid, false, 'no Scrape Creators key here, so paid changes nothing');
  await scans.settled(s.id);
  assert.equal(calls[0].input, 'https://calai.app');
  assert.equal(calls[0].opts.maxCredits, 0, 'free: REM tries no paid call');
  assert.deepEqual(calls[0].opts.handles, { tiktok: 'calai' });
  const done = scans.scan(s.id, T);
  assert.equal(done.status, 'done');
  assert.equal(done.stages.website.state, 'done');
  assert.equal(done.stages.paid.state, 'error');
  assert.equal(done.summary.brand, 'Cal AI');
  assert.equal(done.bundle, undefined, 'the whole bundle only when asked');
  assert.equal(scans.scan(s.id, T, { bundle: true }).bundle.evidence.length, CALAI.evidence.length);
});

test('with a key, paid asks REM for at most SCAN_MAX_CREDITS', async () => {
  calls.length = 0;
  Object.assign(process.env, { SCRAPECREATORS_API_KEY: 'test-key-not-real', SCAN_MAX_CREDITS: '30' });
  try {
    const s = await scans.start(T, { link: 'calai.app', paid: true });
    await scans.settled(s.id);
    assert.equal(calls[0].opts.maxCredits, 30);
    const done = scans.scan(s.id, T);
    assert.equal(done.paid, true);
    assert.equal(done.credits, 12);
  } finally {
    Object.assign(process.env, { SCRAPECREATORS_API_KEY: '', SCAN_MAX_CREDITS: '' });
  }
});

test('one scan at a time per brand; a failed scan keeps a short error with no key in it', async () => {
  let open; hold = new Promise(r => { open = r; });
  const a = await scans.start(T, { link: 'calai.app' });
  const b = await scans.start(T, { link: 'other.app' });
  assert.equal(b.id, a.id, 'the running one comes back');
  open(); hold = null;
  await scans.settled(a.id);
  const f = await scans.start(T, { link: 'broken.app' });
  await scans.settled(f.id);
  const failed = scans.scan(f.id, T);
  assert.equal(failed.status, 'error');
  assert.match(failed.error, /refused/);
  assert.ok(!failed.error.includes('aaaaaaaaaaaaaaaa'), 'the key is cut out');
});

test('a scan running at a restart is marked stopped', () => {
  const id = Number(run(`INSERT INTO brand_scans (brand_id, input, status) VALUES (?, 'https://x.app', 'running')`, T).lastInsertRowid);
  assert.ok(scans.recover() >= 1);
  assert.equal(one('SELECT status FROM brand_scans WHERE id = ? AND brand_id = ?', id, T).status, 'stopped');
});

// ---------------------------------------------------------------- the routes
test('an owner or an editor starts a scan; a viewer cannot; the paid part is the owner\'s', async () => {
  assert.equal((await post('viewer', { link: 'calai.app' })).status, 403);
  assert.equal((await post('editor', { link: 'calai.app', paid: true })).status, 403);
  const r = await post('editor', { link: 'calai.app' });
  assert.equal(r.status, 200);
  const { scan } = await r.json();
  await scans.settled(scan.id);
  assert.equal((await post('owner', { link: 'not a link' })).status, 400);
  const o = await post('owner', { link: 'calai.app', paid: true });
  assert.equal(o.status, 200);
  await scans.settled((await o.json()).scan.id);
});

test('GET /core/scan.json answers with the latest scan; another brand never sees it', async () => {
  const mine = await (await get('viewer', '/core/scan.json')).json();
  assert.equal(mine.latest.status, 'done');
  assert.equal(mine.latest.summary.brand, 'Cal AI');
  assert.equal(mine.paidReady, false);
  assert.equal(mine.stages[0][0], 'website');
  const full = await get('viewer', `/core/scan/${mine.latest.id}.json`);
  assert.equal(full.status, 200);
  assert.ok((await full.json()).scan.bundle.evidence.length > 0);
  assert.equal((await get('feedme', `/core/scan/${mine.latest.id}.json`, 'feedme')).status, 404, 'brand 1 cannot open brand 2\'s scan');
  const theirs = await (await get('feedme', '/core/scan.json', 'feedme')).json();
  assert.notEqual(theirs.latest?.id, mine.latest.id);
});

// ---------------------------------------------------------------- piece 2: the onboarding
const onb = await import('../lib/onboarding.js');
const postOnb = (cookie, url, body) => fetch(base + url, { method: 'POST', headers: { cookie, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
const getOnb = (cookie, url) => fetch(base + url, { headers: { cookie, accept: 'application/json' } });
const HAVE = { have: { pick: ['website', 'social'], text: 'calai.app', accounts: 'tiktok.com/@calai, instagram.com/calai.app' } };

test('what we found: the strongest active channels, then the accounts and the founders, each with its evidence', () => {
  const f = scans.found({ summary: scans.summary(CALAI), paid: false });
  const channels = f.lines.filter(l => !['accounts', 'founders'].includes(l.key));
  assert.ok(channels.length <= scans.FOUND_MAX);
  assert.equal(channels[0].strength, 3);
  assert.equal(f.lines.find(l => l.key === 'paid_meta').label, 'Meta ads');
  assert.match(f.lines.find(l => l.key === 'accounts').text, /TikTok @/);
  assert.match(f.lines.find(l => l.key === 'founders').text, /Zach Yadegari/);
  assert.ok(!f.lines.find(l => l.key === 'founders').text.includes('Babak'), 'only three founders are kept, the fourth is left out');
  assert.equal(f.paidChecked, false);
  assert.ok(f.unseen > 0);
  assert.deepEqual(scans.found(null).lines, []);
});

test('a preview scan lives in memory only, is free, and is its brand\'s', async () => {
  const before = one('SELECT COUNT(*) AS n FROM brand_scans WHERE brand_id = ?', T).n;
  const s = await scans.start(T, { link: 'calai.app', paid: true, preview: true, userId: 7 });
  assert.match(String(s.id), /^p\d+$/);
  await scans.settled(s.id);
  assert.equal(one('SELECT COUNT(*) AS n FROM brand_scans WHERE brand_id = ?', T).n, before, 'no row kept');
  const p = scans.scan(s.id, T);
  assert.equal(p.status, 'done');
  assert.equal(p.paid, false);
  assert.equal(p.preview, true);
  assert.equal(scans.scan(s.id, 1), null, 'another brand never sees it');
});

test('question 7 keeps the accounts only with "Social accounts", and the scan needs the website', () => {
  assert.equal(onb.answers(HAVE).have.accounts, 'tiktok.com/@calai, instagram.com/calai.app');
  assert.equal(onb.answers({ have: { pick: ['website'], text: 'calai.app', accounts: 'tiktok.com/@calai' } }).have.accounts, undefined);
  assert.deepEqual(onb.scanInput(onb.answers(HAVE)), { link: 'calai.app', accounts: 'tiktok.com/@calai, instagram.com/calai.app' });
  assert.deepEqual(onb.scanInput(onb.answers({ have: { pick: ['social'], accounts: 'tiktok.com/@calai' } })).link, '');
});

test('the owner setting a brand up scans it, sees what was found, and keeps the lines said to be off', async () => {
  const fresh = Number(run(`INSERT INTO brands (slug, name) VALUES ('scanme', 'Scan Me')`).lastInsertRowid);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Owner new', 'member', 'tok-scan-new', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, fresh, 'owner', 'm-scan-new');
  const me = await login(uid);
  // nothing to read: no website, no app, no account
  assert.deepEqual(await (await postOnb(me, '/onboarding/scan', { answers: { have: { pick: ['logo'] } } })).json(), { skip: 'no website or accounts' });
  // an account alone is enough since phase 3, PR E: the scan starts from it, with no website
  const only = (await (await postOnb(me, '/onboarding/scan', { answers: { have: { pick: ['social'], accounts: 'tiktok.com/@scanme' } } })).json()).scan;
  assert.deepEqual(only.handles, { tiktok: 'scanme' });
  await scans.settled(only.id);
  assert.equal(calls.at(-1).input, '', 'REM is given no website');
  calls.length = 0;
  const r = await postOnb(me, '/onboarding/scan', { answers: HAVE, paid: true });
  assert.equal(r.status, 200);
  const { scan } = await r.json();
  assert.deepEqual(scan.handles, { tiktok: 'calai', instagram: 'calai.app' });
  assert.equal(scan.paid, false, 'no key here');
  await scans.settled(scan.id);
  const g = await (await getOnb(me, `/onboarding/scan/${scan.id}.json`)).json();
  assert.equal(g.scan.status, 'done');
  assert.ok(g.found.lines.length > 2);
  assert.equal(g.stages[0][0], 'website');
  assert.equal((await getOnb(cookies.owner, `/onboarding/scan/${scan.id}.json`)).status, 404, 'another brand\'s owner cannot read it');
  assert.equal((await postOnb(cookies.editor, '/onboarding/scan', { answers: HAVE })).status, 403, 'not the owner of a brand being set up');
  const save = await postOnb(me, '/onboarding/brand', { name: 'Scan Me', answers: HAVE,
    found: { scan: scan.id, off: { paid_meta: { why: ['Out of date', 'made up'], text: 'We paused Meta in October' }, nothing: {} } } });
  assert.equal(save.status, 200, await save.clone().text());
  const kept = JSON.parse(one(`SELECT value FROM brand_settings WHERE brand_id = ? AND key = 'found'`, fresh).value);
  assert.deepEqual(kept, { scan: scan.id, off: { paid_meta: { why: ['Out of date'], text: 'We paused Meta in October' } } });
  assert.equal(onb.foundChoice({ scan: scan.id }, T), null, 'a scan of another brand is not kept');
});

// ---------------------------------------------------------------- piece 3: said plainly
test('after a scan, Claude\'s plain words replace the scan\'s own, which are kept; a failed call keeps the scan\'s words', async () => {
  const seen = [];
  scans.setWriter(async ({ bundle, lines, guardrails }) => {
    seen.push({ brand: bundle.brand, keys: lines.map(l => l.key), guardrails });
    return { verdict: 'Cal AI seems to grow through Meta ads.', lines: { paid_meta: 'About 690 Meta ads are live now.' }, unseen: 'TikTok ads could not be checked.', model: 'fake' };
  });
  try {
    const s = await scans.start(T, { link: 'calai.app' });
    await scans.settled(s.id);
    const done = scans.scan(s.id, T);
    assert.equal(done.writtenStatus, 'done');
    assert.match(seen[0].guardrails, /Evidence rules/, 'REM\'s evidence rules go with the call');
    assert.ok(seen[0].keys.includes('paid_meta'));
    const f = scans.found(done);
    assert.equal(f.verdict, 'Cal AI seems to grow through Meta ads.');
    assert.equal(f.unseenText, 'TikTok ads could not be checked.');
    const meta = f.lines.find(l => l.key === 'paid_meta');
    assert.equal(meta.text, 'About 690 Meta ads are live now.');
    assert.match(meta.seen, /692 active/, 'the scan\'s own words stay with the line');
    assert.ok(f.lines.filter(l => l.key !== 'paid_meta').every(l => !l.seen), 'a line Claude left out keeps the scan\'s words');
    assert.equal(f.writing, false);

    scans.setWriter(async () => { throw new Error('Claude: overloaded'); });
    const e = await scans.start(T, { link: 'calai.app' });
    await scans.settled(e.id);
    const failed = scans.scan(e.id, T);
    assert.equal(failed.status, 'done', 'the scan itself is fine');
    assert.equal(failed.writtenStatus, 'error');
    assert.match(failed.written.error, /overloaded/);
    assert.match(scans.found(failed).lines.find(l => l.key === 'paid_meta').text, /692 active/);
  } finally { scans.setWriter(null); }
});

test('with no Claude key nothing is written, and a page never waits for words', async () => {
  const s = await scans.start(T, { link: 'calai.app' });
  await scans.settled(s.id);
  const done = scans.scan(s.id, T);
  assert.equal(done.writtenStatus, null);
  assert.equal(scans.found(done).writing, false);
});

test('words being written at a restart are marked failed', () => {
  const id = Number(run(`INSERT INTO brand_scans (brand_id, input, status, written_status) VALUES (?, 'https://x.app', 'done', 'writing')`, T).lastInsertRowid);
  scans.recover();
  assert.equal(one('SELECT written_status FROM brand_scans WHERE id = ? AND brand_id = ?', id, T).written_status, 'error');
  run('DELETE FROM brand_scans WHERE id = ? AND brand_id = ?', id, T);   // a row with no evidence: not the latest scan the page tests read
});

test('the plain words keep only the lines asked for, short', async () => {
  const { cleanScan } = await import('../lib/prompts/scan.js');
  const c = cleanScan({ verdict: 'v', lines: { a: 'x'.repeat(500), b: 'fine', c: 'not asked' }, unseen: 7 }, ['a', 'b']);
  assert.deepEqual(Object.keys(c.lines), ['a', 'b']);
  assert.ok(c.lines.a.length <= 220);
  assert.equal(c.unseen, '7');
  assert.deepEqual(cleanScan(null, ['a']), { verdict: '', lines: {}, unseen: '' });
});

// ---------------------------------------------------------------- piece 4: the page in Core
const page = (who, url, brand = 'testbrand') => fetch(`${base}/b/${brand}${url}`, { headers: { cookie: cookies[who] } }).then(async r => ({ status: r.status, text: await r.text() }));

test('the Core page: channels with their evidence, the posts and ads, what could not be seen, the evidence', async () => {
  const p = await page('viewer', '/core/scan');
  assert.equal(p.status, 200);
  assert.match(p.text, /What we found/);
  assert.match(p.text, /Meta ads/);
  assert.match(p.text, /href="#E22"/, 'a channel links to its evidence');
  assert.match(p.text, /id="E22"/, 'and the evidence is on the page');
  assert.match(p.text, /Posts and ads/);
  assert.match(p.text, /Could not see/);
  assert.match(p.text, /Check ↗/, 'an unknown has its manual check');
  assert.ok(!p.text.includes('action="/core/scan"'), 'a viewer gets no Scan again');
  const e = await page('editor', '/core/scan');
  assert.match(e.text, /action="\/core\/scan"/);
  assert.ok(!e.text.includes('name="paid"'), 'no key here, and an editor never sees the paid part');
  const one = await page('viewer', '/core/scan?platform=meta_ads');
  assert.equal(one.status, 200);
  assert.match(one.text, /class="pill tint" href="\/core\/scan\?platform=meta_ads#library"/);
  assert.match(one.text, /Snap a photo, get the calories/);
  assert.match(one.text, /ran 185 days/);
  assert.ok(!one.text.includes('pov: you count calories'), 'only Meta ads on that tab');
});

test('Scan again from the form, and what changed since the scan before', async () => {
  const r = await fetch(`${base}/b/testbrand/core/scan`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.editor, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'link=calai.app&accounts=tiktok.com%2F%40calai' });
  assert.equal(r.status, 302);
  await scans.settled(scans.latest(T).id);
  const p = await page('owner', '/core/scan');
  assert.match(p.text, /What changed/);
  assert.ok(!p.text.includes('This is the first scan'), 'there is a scan before this one');
  const bad = await fetch(`${base}/b/testbrand/core/scan`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.viewer, 'content-type': 'application/x-www-form-urlencoded' }, body: 'link=calai.app' });
  assert.equal(bad.status, 302);
  assert.match(decodeURIComponent(bad.headers.get('location')), /err=Only the brand's owner or an editor/);
});

test('the name the brand goes by: searched by, kept on the scan, offered again; onboarding sends the brand name', async () => {
  calls.length = 0;
  const r = await fetch(`${base}/b/testbrand/core/scan`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.editor, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'link=calai.app&name=%20getcalai%0A%20app%20' });
  assert.equal(r.status, 302);
  const s = scans.latest(T);
  await scans.settled(s.id);
  assert.equal(calls[0].opts.brandName, 'getcalai app', 'one line, trimmed');
  assert.equal(scans.latest(T).name, 'getcalai app');
  const p = await page('owner', '/core/scan');
  assert.match(p.text, /name="name" value="getcalai app"/);
  calls.length = 0;
  await post('editor', { link: 'calai.app' });
  await scans.settled(scans.latest(T).id);
  assert.ok(!('brandName' in calls[0].opts), 'no name: REM reads it from the site');
  assert.equal(scans.searchName('x'.repeat(80)).length, 60);
  // the onboarding page sends the brand name typed at its start, and a new name is a new scan
  const js = fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'onboarding.js'), 'utf8');
  assert.match(js, /name: D\.name \|\| ''/);
  assert.match(js, /JSON\.stringify\(\[haveNow\(\), D\.name \|\| ''\]\)/);
});

test('a running scan shows its parts; another brand\'s scan is not found; no scan yet offers the form', async () => {
  let open; hold = new Promise(r => { open = r; });
  const s = await scans.start(T, { link: 'calai.app' });
  const p = await page('owner', '/core/scan');
  assert.match(p.text, /Scanning calai\.app/);
  assert.match(p.text, /Website &amp; pixels/);
  open(); hold = null;
  await scans.settled(s.id);
  assert.equal((await page('feedme', `/core/scan?id=${s.id}`, 'feedme')).status, 404);
  const fresh = await page('feedme', '/core/scan', 'feedme');
  assert.match(fresh.text, /No scan yet|What we found/);
});

test('a missing key reads as what it means, never as the setting\'s name', () => {
  assert.equal(scans.plain('SCRAPECREATORS_API_KEY not set'), 'Needs the paid part of a scan.');
  assert.equal(scans.plain('Account found but SCRAPECREATORS_API_KEY not set — no stats'), 'Account found; its numbers need the paid part of a scan.');
  assert.equal(scans.plain('SCRAPECREATORS_API_KEY not set — Reddit not checked'), 'Needs the paid part of a scan: Reddit not checked');
  assert.equal(scans.plain('No account linked from the site'), 'No account linked from the site');
});

// ---------------------------------------------------------------- treg: the paid part through one token (25 Nov 2026)
const spendLib = await import('../lib/spend.js');
const { ScrapeCreators } = await import('../vendor/rem/rem.js');
const fetched = [];
const stubFetch = answers => async (url, opts = {}) => {
  fetched.push({ url: String(url), headers: opts.headers || {} });
  const a = answers(String(url));
  return new Response(JSON.stringify(a.body ?? { success: true, ok: 1 }), { status: a.status || 200, headers: { 'content-type': 'application/json', ...(a.headers || {}) } });
};

test('REM\'s paid calls go through treg on Scrape Creators\' own paths, with the cost read from treg', async () => {
  const real = globalThis.fetch;
  fetched.length = 0;
  globalThis.fetch = stubFetch(() => ({ headers: { 'x-treg-cost-micro': '1880' } }));
  try {
    const sc = new ScrapeCreators('', 10, 'treg-test-token');
    const r = await sc.get('/v1/tiktok/profile', { handle: 'calai' });
    assert.equal(r.ok, 1);
    assert.match(fetched[0].url, /^https:\/\/treg\.to\/call\/scrapecreators\/v1\/tiktok\/profile\?handle=calai$/);
    assert.equal(fetched[0].headers['X-Treg-Token'], 'treg-test-token');
    assert.equal(fetched[0].headers['X-Treg-Route-Max-Cost'], '0.02', 'each call is capped');
    assert.equal(sc.costUsd, 0.00188);
    assert.equal(sc.via, 'treg');
    assert.equal(sc.spent, 1);
  } finally { globalThis.fetch = real; }
});

test('a path treg does not list goes straight to Scrape Creators when that key is set, and says so without it', async () => {
  const real = globalThis.fetch;
  fetched.length = 0;
  globalThis.fetch = stubFetch(url => (url.includes('treg.to') ? { status: 404, headers: { 'x-treg-error': '1' }, body: { error: 'no such tool' } } : {}));
  try {
    const both = new ScrapeCreators('sc-test-key', 10, 'treg-test-token');
    await both.get('/v1/linkedin/ads/search', { company: 'Cal AI' });
    assert.match(fetched[1].url, /^https:\/\/api\.scrapecreators\.com\/v1\/linkedin\/ads\/search/);
    assert.equal(fetched[1].headers['x-api-key'], 'sc-test-key');
    assert.equal(both.via, 'direct');
    const tregOnly = new ScrapeCreators('', 10, 'treg-test-token');
    await assert.rejects(tregOnly.get('/v1/linkedin/ads/search', { company: 'Other' }), /treg does not list this path/);
  } finally { globalThis.fetch = real; }
});

test('with a treg token the paid part is ready, says what it costs, is kept on the scan and counted in the brand\'s spend', async () => {
  Object.assign(process.env, { TREG_TOKEN: 'treg-test-token' });
  calls.length = 0;
  const realRunner = fake;
  scans.setRunner(async (input, opts) => ({ ...(await realRunner(input, opts)), credits: { scrapecreators: 35, usd: 0.0421, via: 'treg' } }));
  try {
    assert.equal(scans.paidReady(), true);
    assert.equal(scans.paidVia(), 'treg');
    assert.match(scans.paidNote(), /up to 50 calls through treg, about \$0\.10/);
    const before = spendLib.brandMonth(T).parts.trend;
    const s = await scans.start(T, { link: 'calai.app', paid: true });
    await scans.settled(s.id);
    const done = scans.scan(s.id, T);
    assert.equal(done.paid, true);
    assert.equal(done.costUsd, 0.0421);
    assert.equal(done.via, 'treg');
    assert.equal(scans.paidLine(done), 'with the paid part through treg, 35 calls, $0.04');
    assert.ok(Math.abs(spendLib.brandMonth(T).parts.trend - before - 0.0421) < 1e-9, 'in the treg data part of the spend');
    spendLib.setLimits(T, { subcaps: { trend: 0.01 } });
    await assert.rejects(scans.start(T, { link: 'calai.app', paid: true }), e => e.name === 'SpendCapError');
    const r = await post('owner', { link: 'calai.app', paid: true });
    assert.equal(r.status, 402);
    assert.match((await r.json()).error, /cap reached/);
    const free = await scans.start(T, { link: 'calai.app' });
    assert.equal(free.paid, false, 'a free scan still runs at the cap');
    await scans.settled(free.id);
  } finally {
    Object.assign(process.env, { TREG_TOKEN: '' });
    scans.setRunner(fake);
    spendLib.setLimits(T, { subcaps: { trend: null } });
  }
});

// ---------------------------------------------------------------- the team's yes and veto (26 Nov 2026)
const json = (who, url, body) => fetch(`${base}/b/testbrand${url}`, { method: 'POST', headers: { cookie: cookies[who], 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
const ZACH_POST = { id: 'x:1', platform: 'x', kind: 'post', url: 'https://x.com/zach_yadegari/status/1', text: 'We raised', author: 'Zach Yadegari (@zach_yadegari)' };
const withPost = async (input, opts) => { const b = await fake(input, opts); return { ...b, content: [...b.content, ZACH_POST] }; };

test('brand_scan_marks is a brand table, in Core', () => {
  assert.ok(BRAND_TABLES.includes('brand_scan_marks'));
  assert.equal(TABLE_SPACE.brand_scan_marks, 'core');
});

test('a veto takes a channel, a post or a person out of the counts and the lines; a yes is kept; pressed again it is taken back', async () => {
  scans.setRunner(withPost);
  try {
    const s0 = await scans.start(T, { link: 'calai.app' });
    await scans.settled(s0.id);
    const s = scans.scan(s0.id, T, { bundle: true });
    assert.ok(s.summary.active.includes('paid_meta'));
    assert.equal(s.summary.counts.content, 3);
    assert.equal(s.marksChanged, 0);

    let r = await json('editor', `/core/scan/${s.id}/mark`, { kind: 'channel', key: 'paid_meta', mark: 'veto', label: 'Meta ads' });
    assert.equal(r.status, 200, await r.clone().text());
    assert.deepEqual(await r.json(), { kind: 'channel', key: 'paid_meta', mark: 'veto', changed: 1 });
    await json('editor', `/core/scan/${s.id}/mark`, { kind: 'channel', key: 'seo', mark: 'yes' });
    await json('editor', `/core/scan/${s.id}/mark`, { kind: 'item', key: 'https://www.tiktok.com/@calai/video/1', mark: 'veto' });
    await json('editor', `/core/scan/${s.id}/mark`, { kind: 'founder', key: '  zach   YADEGARI ', mark: 'veto' });
    const v = scans.scan(s.id, T, { bundle: true });
    assert.ok(!v.summary.active.includes('paid_meta'), 'a vetoed channel is not active');
    assert.equal(v.summary.channels.find(c => c.channel === 'paid_meta').vetoed, true);
    assert.ok(!scans.found(v).lines.some(l => l.key === 'paid_meta'));
    assert.equal(v.summary.counts.content, 1, 'the vetoed video and the vetoed person\'s post are out');
    assert.deepEqual(v.vetoed, { channels: ['paid_meta'], founders: ['Zach Yadegari'], content: 2 });
    assert.ok(!v.summary.founders.some(f => f.name === 'Zach Yadegari'));
    assert.equal(v.marks.channel.seo, 'yes');
    assert.equal(v.marksChanged, 4);

    // taken back: the video comes back
    r = await json('editor', `/core/scan/${s.id}/mark`, { kind: 'item', key: 'https://www.tiktok.com/@calai/video/1', mark: '' });
    assert.equal((await r.json()).mark, '');
    assert.equal(scans.scan(s.id, T).summary.counts.content, 2);
    await json('editor', `/core/scan/${s.id}/mark`, { kind: 'item', key: 'https://www.tiktok.com/@calai/video/1', mark: 'veto' });

    // each mark is in the learning ledger
    const events = all_(`SELECT action, subject_id FROM learning_events WHERE brand_id = ? AND subject_type = 'scan_finding' ORDER BY id`, T);
    assert.deepEqual(events.map(e => e.action), ['veto', 'keep', 'veto', 'veto', 'undo', 'veto']);
    assert.equal(events[3].subject_id, 'founder:zach yadegari');

    // the next scan: posts and people stay vetoed, a channel is read again
    const s2 = await scans.start(T, { link: 'calai.app' });
    await scans.settled(s2.id);
    const n = scans.scan(s2.id, T);
    assert.ok(n.summary.active.includes('paid_meta'), 'a channel mark belongs to its scan');
    assert.deepEqual(n.vetoed, { channels: [], founders: ['Zach Yadegari'], content: 2 });

    // who may mark, and what
    assert.equal((await json('viewer', `/core/scan/${s.id}/mark`, { kind: 'channel', key: 'seo', mark: 'veto' })).status, 403);
    assert.equal((await json('editor', `/core/scan/${s.id}/mark`, { kind: 'channel', key: 'not_a_channel', mark: 'veto' })).status, 400);
    assert.equal((await json('editor', `/core/scan/${s.id}/mark`, { kind: 'item', key: 'javascript:alert(1)', mark: 'veto' })).status, 400);
    assert.equal((await json('editor', `/core/scan/${s.id}/mark`, { kind: 'brand', key: 'x', mark: 'veto' })).status, 400);
    assert.equal((await fetch(`${base}/b/feedme/core/scan/${s.id}/mark`, { method: 'POST', headers: { cookie: cookies.feedme, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ kind: 'channel', key: 'seo', mark: 'veto' }) })).status, 404, 'another brand\'s scan is not found');
    assert.throws(() => scans.mark('p1', T, { kind: 'channel', key: 'seo', mark: 'veto' }), /No such scan/);
  } finally { scans.setRunner(fake); }
});

test('Update writes the words again with what the team said, and the page shows the marks, the people and the bar', async () => {
  scans.setRunner(withPost);
  const asked = [];
  scans.setWriter(async ({ lines, team }) => { asked.push({ keys: lines.map(l => l.key), team }); return { verdict: 'Mostly organic TikTok and Instagram.', lines: {}, unseen: '' }; });
  try {
    const s0 = await scans.start(T, { link: 'calai.app' });
    await scans.settled(s0.id);
    asked.length = 0;
    await json('editor', `/core/scan/${s0.id}/mark`, { kind: 'channel', key: 'paid_meta', mark: 'veto', label: 'Meta ads' });
    await json('editor', `/core/scan/${s0.id}/mark`, { kind: 'channel', key: 'seo', mark: 'yes' });
    let p = await page('owner', '/core/scan');
    assert.match(p.text, /data-scan-update(?! hidden)/, 'the bar shows with marks waiting');
    assert.match(p.text, /<b data-n>2 marks<\/b>/);
    assert.match(p.text, /class="scan-row is-active is-vetoed" id="ch-paid_meta"/);
    assert.match(p.text, /<h2>People found/);
    assert.match(p.text, /\/static\/scan\.js\?v=/);
    assert.match(p.text, /aria-label="Veto, not about the brand: Meta ads"/);
    // a viewer sees the team's word, not the buttons
    const pv = await page('viewer', '/core/scan');
    assert.ok(!pv.text.includes('class="scan-mark"'));
    assert.match(pv.text, /Vetoed/);

    const u = await fetch(`${base}/b/testbrand/core/scan/${s0.id}/update`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.editor, 'content-type': 'application/x-www-form-urlencoded' }, body: '' });
    assert.equal(u.status, 302);
    await scans.settled(s0.id);
    assert.equal(asked.length, 1);
    assert.ok(!asked[0].keys.includes('paid_meta'), 'the vetoed channel is not a line to write');
    assert.deepEqual(asked[0].team.vetoed.channels, ['Meta ads']);
    assert.deepEqual(asked[0].team.vetoed.people, ['Zach Yadegari'], 'the person vetoed in the test before stays vetoed');
    assert.deepEqual(asked[0].team.kept, ['Search (SEO)']);
    const done = scans.scan(s0.id, T);
    assert.equal(done.marksChanged, 0);
    assert.equal(done.written.verdict, 'Mostly organic TikTok and Instagram.');
    p = await page('owner', '/core/scan');
    assert.match(p.text, /data-scan-update hidden/);
    assert.equal((await fetch(`${base}/b/testbrand/core/scan/${s0.id}/update`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.viewer } })).status, 302);
    // without JavaScript a mark is a form that comes back to its row
    const f = await fetch(`${base}/b/testbrand/core/scan/${s0.id}/mark`, { method: 'POST', redirect: 'manual', headers: { cookie: cookies.editor, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'kind=channel&key=seo&mark=&at=ch-seo' });
    assert.equal(f.status, 302);
    assert.match(f.headers.get('location'), /core\/scan#ch-seo$/);
  } finally { scans.setRunner(fake); scans.setWriter(null); }
});
