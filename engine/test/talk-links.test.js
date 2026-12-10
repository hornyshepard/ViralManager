// Links in the talk, build step 3 of research/start-chat/PLAN.md (10 Dec 2026): a site and a TikTok or Instagram post.
// The proof of §6 row 3: C73 (a competitor's site + "do it like them": read free, one turn, kept as a reference, never as
// the brand's facts), C74 (local and private addresses refused, nothing fetched), C75 (a post already saved is the same
// save, no second analysis), C31 (a post + "make one like this": Vetto asks why this one before it is used).
// Claude is simulated (only Anthropic's address is stubbed); the site is served from this machine, which the safe fetch
// allows only through its tests-only switch. Nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-links-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

// Claude, simulated: the talk's turns are kept and answered with `answer`; anything else outside this machine is refused.
const realFetch = globalThis.fetch;
const asked = [];
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.anthropic.com')) {
    const content = JSON.parse(opts.body).messages[0].content;
    const text = typeof content === 'string' ? content : content.at(-1).text;
    if (!/talking with a person on the brand's Start page/.test(text)) return new Response('{}', { status: 500 });   // the Radar's own analysis: not here
    asked.push(text);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 6000, output_tokens: 400 } }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts);
  return new Response('not here', { status: 404 });
};

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');
const att = await import('../lib/attachments.js');
const web = await import('../lib/safe-fetch.js');
const talk = await import('../lib/talk.js');
const { withBrand } = await import('../lib/brand-context.js');

// A competitor's page, served here.
const RIVAL = `<!doctype html><html><head><title>Rival Café · Brunch all day</title>
<meta name="description" content="Brunch all day in the old town.">
<meta property="og:image" content="/hero.jpg">
<style>body{color:#2B2B2B;font-family:"Fraunces",serif} .cta{background:#FF6B00} .x{background:#ff6b00}</style>
<script>window.secret = "never read"</script></head>
<body><h1>Brunch all day</h1><p>Eggs Benedict for 9 USD. Bottomless coffee on Sundays.</p></body></html>`;
let site, siteBase, server, base, key, cookie;
before(async () => {
  web.testing.allowLoopback = true;   // the page is on this machine; every other private address stays refused
  site = http.createServer((req, res) => {
    if (req.url === '/go') { res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }); return res.end(); }
    if (req.url === '/file.zip') { res.writeHead(200, { 'content-type': 'application/zip' }); return res.end('PK'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(RIVAL);
  }).listen(0);
  await new Promise(r => site.once('listening', r));
  siteBase = `http://127.0.0.1:${site.address().port}`;
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  cookie = (await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => { web.testing.allowLoopback = false; site.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const page = (p, body) => realFetch(`${base}${p}`, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie }, body });
const api = async (p, body) => {
  const r = await realFetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const talks = () => one('SELECT COUNT(*) AS n FROM talks').n;
const genMax = () => one('SELECT COALESCE(MAX(id), 0) AS id FROM generations').id;
const lastTalk = () => withBrand(1, () => talk.get(one('SELECT MAX(id) AS id FROM talks WHERE brand_id = 1').id));

// C74: local and private addresses are refused, plainly, before anything is fetched or a talk is opened; a redirect to
// one is refused too, and so is a name that points at one.
test('C74: local and private addresses are refused, plainly; nothing is fetched', async () => {
  web.testing.allowLoopback = false;
  try {
    const n0 = talks();
    for (const url of ['http://localhost:8787/admin', 'http://169.254.169.254/latest/meta-data/', 'http://10.0.0.5/', 'http://[::1]:8787/', 'http://192.168.1.1/',
      'http://0x7f000001/', 'http://cafe.localhost/']) {
      const r = await api('/attachments', { url });
      assert.equal(r.status, 400, url);
      assert.match(r.error, /does not read local or private addresses/, url);
    }
    assert.equal((await api('/attachments', { url: 'ftp://example.com/menu' })).status, 400);
    assert.equal((await api('/attachments', { url: 'file:///etc/passwd' })).status, 400);
    // in the talk's words too: the page says why, and no talk is opened
    const res = await page('/flows/chat', new URLSearchParams({ ask: 'Read http://localhost:8787/admin and do the same' }));
    assert.match(decodeURIComponent(res.headers.get('location')), /does not read local or private addresses/);
    const said = await api('/talks', { text: 'like http://169.254.169.254/ please' });
    assert.equal(said.status, 400);
    assert.equal(talks(), n0, 'no talk opened');
    assert.equal(web.privateAddress('::ffff:127.0.0.1'), true);
    assert.equal(web.privateAddress('8.8.8.8'), false);
  } finally { web.testing.allowLoopback = true; }
  // a public page that sends Vetto on to a private one: refused at the redirect
  await assert.rejects(web.fetchPage(`${siteBase}/go`), /does not read local or private addresses/);
});

// C73: a competitor's site + "do it like them", from the page: read free when sent, one Claude turn, kept as a
// reference. Whatever Claude calls a fact there is never kept as the brand's fact, nor said as what Vetto knows.
test('C73: a competitor\'s site is read free, one turn, and kept as a reference, never as brand facts', async () => {
  answer = { kind: 'ask', understood: 'You want brunch posts like A1.', say: 'A1 is Rival Café: a brunch place with a bold orange look.',
    question: 'Which of their posts do you like most?', options: ['The menu', 'The look'],
    have: [{ text: 'Eggs Benedict costs 9 USD', attachment: 'A1' }, { text: 'Our goal is downloads', card: null }],
    attachments: [{ ref: 'A1', about: 'Rival Café, a brunch place', facts: [{ text: 'Eggs Benedict costs 9 USD', where: 'page 1' }], takeaways: ['A bold orange call to action'] }] };
  const n0 = asked.length, g0 = genMax();
  const res = await page('/flows/chat', new URLSearchParams({ ask: `Do it like them ${siteBase}/menu` }));
  assert.equal(res.status, 302);
  const t = lastTalk();
  assert.equal(asked.length, n0 + 1, 'one Claude turn');
  const prompt = asked.at(-1);
  assert.match(prompt, new RegExp(`A1 site ${siteBase.replace(/[.]/g, '\\.')}/menu \\(a reference: another brand's site\\)`));
  assert.match(prompt, /title: Rival Café · Brunch all day\ndescription: Brunch all day in the old town\.\ncolours in its CSS: #ff6b00, #2b2b2b\nfonts in its CSS: Fraunces/);
  assert.match(prompt, /Eggs Benedict for 9 USD/);
  assert.doesNotMatch(prompt, /never read/, 'scripts are left out');
  // kept as a reference: the "fact" becomes a note on what the reference does; no line of what Vetto knows cites it
  const sent = t.reply.sent[0];
  assert.equal(sent.role, 'reference');
  assert.equal(sent.facts, undefined);
  assert.deepEqual(sent.takeaways, ['A bold orange call to action', 'Eggs Benedict costs 9 USD']);
  assert.deepEqual(sent.look, { colours: ['#ff6b00', '#2b2b2b'], fonts: ['Fraunces'] });
  assert.ok(!t.reply.have.some(h => /You sent/.test(h.source)), 'no brand fact from a competitor\'s site');
  assert.equal(all('SELECT task FROM generations WHERE id > ?', g0).length, 1, 'one cost row, the turn');
  const a = withBrand(1, () => att.list(t.id))[0];
  assert.deepEqual([a.kind, a.r2_name, a.got.role], ['site', null, 'reference']);
  const body = await page(`/flows/talk/${t.id}`).then(r => r.text());
  assert.match(body, /read as a reference: 2 notes, no brand facts/);
  assert.match(body, /A reference: what it does is noted, never kept as facts about your brand/);
  // the brand's own site (its scanned website) is read for facts
  run(`INSERT INTO brand_scans (brand_id, input, status) VALUES (1, ?, 'done')`, siteBase.replace(/^http:\/\//, ''));
  answer = { kind: 'ask', understood: 'x', say: 'Read.', question: 'Which?', options: ['a', 'b'], attachments: [{ ref: 'A1', about: 'Our site', facts: [{ text: 'Brunch all day', where: 'page 1' }] }] };
  const own = await api('/attachments', { url: `${siteBase}/` });
  assert.equal(own.attachments[0].role, 'brand');
  const read = await api('/talks', { talk: own.talk, text: 'Use our site', attachments: ['A1'] });
  assert.deepEqual(read.talk.sent[0].facts.map(f => f.text), ['Brunch all day']);
  // what is not a page is kept as could not read
  const zip = await api('/attachments', { url: `${siteBase}/file.zip` });
  assert.match(zip.attachments[0].says, /could not read: it is not a web page \(application\/zip\)/);
});

// C31 + C75: a TikTok link with "make one like this" is saved in Radar (source talk) and Vetto asks why this one before
// it is used; the answer is kept on the save. The same link again is the same save: no second analysis.
test('C31 and C75: a TikTok link is a Radar save; Vetto asks why; the same link is never analysed twice', async () => {
  const url = 'https://www.tiktok.com/@rivalcafe/video/7300000000000000123';
  const r0 = one('SELECT COUNT(*) AS n FROM radar_items').n, n0 = asked.length;
  const first = await api('/talks', { text: `Make one like this ${url}` });
  assert.equal(first.ok, true);
  assert.equal(one('SELECT COUNT(*) AS n FROM radar_items').n, r0 + 1);
  const save = one('SELECT * FROM radar_items WHERE url = ? AND brand_id = 1', url);
  assert.equal(save.source, 'talk');
  assert.equal(first.talk.kind, 'ask');
  assert.equal(first.talk.question, att.WHY_QUESTION);
  assert.deepEqual(first.talk.options, att.WHY_OPTIONS);
  assert.equal(asked.length, n0, 'no Claude turn before the why');
  assert.match(first.talk.attachments[0].says, /saved in Radar \(#\d+\); say why this one/);
  // the analysis is the Radar's own; here it is done by hand, as if it ran
  for (let i = 0; i < 100 && ['pending', 'running'].includes(one('SELECT analysis_status AS s FROM radar_items WHERE id = ?', save.id).s); i++) await new Promise(r => setTimeout(r, 20));
  run(`UPDATE radar_items SET analysis_status = 'done', analysis = ? WHERE id = ?`, JSON.stringify({ summary: 'A barista flips a pancake to a trending sound', hook: 'Watch the flip', format_name: 'One-take trick' }), save.id);
  // the answer is the why: kept on the file and on the save, then the post is read
  answer = { kind: 'ask', understood: 'You want a video like A1, for its sound.', say: 'A1 works on its sound.', question: 'Which dish?', options: ['Pancakes', 'Eggs'],
    attachments: [{ ref: 'A1', about: 'A pancake flip to a trending sound' }] };
  const second = await api('/talks', { talk: first.talk.id, text: 'The sound' });
  assert.equal(asked.length, n0 + 1);
  assert.match(asked.at(-1), /A1 TikTok post .* \(the Radar analysis\):\n<document ref="A1">[\s\S]*summary: A barista flips a pancake to a trending sound[\s\S]*why the person picked it: The sound/);
  assert.equal(one('SELECT why FROM radar_items WHERE id = ?', save.id).why, 'The sound');
  assert.equal(second.talk.sent[0].why, 'The sound');
  assert.match(second.talk.attachments[0].says, /^saved in Radar, read; why: The sound/);
  // C75: the same link again, in a new talk, said with its reason: the same save, not analysed again, no question
  const again = await api('/attachments', { url, note: 'for the hook' });
  assert.equal(one('SELECT COUNT(*) AS n FROM radar_items').n, r0 + 1, 'no second save');
  assert.equal(again.attachments[0].radar, save.id);
  assert.equal(again.attachments[0].already_saved, true);
  assert.match(again.vetto_says, /already saved in Radar: the same save, not analysed again/);
  assert.equal(one('SELECT analysis_status AS s FROM radar_items WHERE id = ?', save.id).s, 'done', 'its analysis is not run again');
  answer = { kind: 'ask', understood: 'x', say: 'Read.', question: 'Which?', options: ['a', 'b'], attachments: [{ ref: 'A1', about: 'The flip' }] };
  const third = await api('/talks', { talk: again.talk, text: 'Make one like it', attachments: ['A1'] });
  assert.notEqual(third.talk.question, att.WHY_QUESTION, 'the why came with the link');
});

// The page's words, free: title, descriptions, picture, words, colours and fonts; links found in what was written.
test('what a page says, read free; the links in words', () => {
  const p = web.readPage(RIVAL, 'https://rival.example/menu');
  assert.equal(p.title, 'Rival Café · Brunch all day');
  assert.equal(p.image, 'https://rival.example/hero.jpg');
  assert.deepEqual(p.colours, ['#ff6b00', '#2b2b2b']);
  assert.equal(p.text, 'Brunch all day\nEggs Benedict for 9 USD. Bottomless coffee on Sundays.');
  assert.deepEqual(att.linksIn('See https://a.example/x, and (https://b.example/y). Also https://a.example/x'), ['https://a.example/x', 'https://b.example/y']);
  assert.throws(() => web.checkUrl('https://user:pw@rival.example/'), /without a name and password/);
});
