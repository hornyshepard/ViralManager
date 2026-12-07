// The Design MCP's engine half (lib/design-engine.js, steps 3-5, 7 Dec 2026): review, plan, check. Demo mode, no network:
// Claude's answers come from the demo answers (lib/prompts/design.js) or from a stub of the one Claude address; the render
// is off (ENGINE_DESIGN_RENDER=0) except in the one test that needs Chrome and is skipped without it.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-design-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', ENGINE_DESIGN_RENDER: '0' });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { modes, config } = await import('../lib/config.js');
const design = await import('../lib/design-engine.js');
const { brandSetting } = await import('../lib/onboarding.js');

let server, base, key;
const realFetch = globalThis.fetch;
let claudeAnswers = [];   // what the stubbed Claude says next, one per call
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/experiments/key`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  key = one('SELECT api_token FROM memberships WHERE user_id = 1 AND brand_id = 1').api_token;
});
after(() => { server.close(); modes.claude = 'demo'; globalThis.fetch = realFetch; fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, body, method = 'POST') => realFetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });

// Claude, stubbed: in this mode the engine sends one request per call to the Claude address, and gets the next answer.
function stubClaude(...answers) {
  claudeAnswers = answers;
  modes.claude = 'real';
  config.claude.apiKey = 'sk-test';
  globalThis.fetch = async (url, opts) => {
    if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
    const a = claudeAnswers.shift() ?? {};
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(a) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
const demoClaude = () => { modes.claude = 'demo'; globalThis.fetch = realFetch; };

const page = (over = {}) => ({
  url: 'https://brand.example/',
  tokens: { colours: [{ value: '#111111', role: 'text' }, { value: '#ffffff', role: 'background' }, { value: '#ff5a36', role: 'accent' }],
    fonts: [{ family: 'Poppins', role: 'heading' }, { family: 'Lora', role: 'body' }], spacing: [8, 16], radii: [4] },
  sections: [
    { id: 'hero', kind: 'hero', heading: 'Coffee, roasted every week', text: 'Small batches for small cafes.', ctas: [{ label: 'Shop now' }, { label: 'Learn more' }, { label: 'Contact' }], images: [{ src: 'https://brand.example/img/hero.jpg', alt: 'A roaster at work' }] },
    { id: 'plans', kind: 'pricing', heading: 'Plans for every cafe', text: 'Three plans, one price each.' },
  ],
  screenshots: [], answers: {}, ...over });

const review = async p => { const r = await api('/design/review', { page: p }); return { status: r.status, body: await r.json() }; };

test('review: bad input is a 400 with every error; so are answers that do not fit', async () => {
  let r = await review({ url: 'ftp://x', sections: [] });
  assert.equal(r.status, 400);
  assert.ok(r.body.errors.length >= 2 && r.body.errors.some(e => e.startsWith('url')), r.body.errors.join(' | '));
  r = await review(page({ answers: { page_for: { pick: ['teleport'] } } }));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /answers/);
  assert.equal((await realFetch(`${base}/api/v1/design/review`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
});

test('review: findings come with evidence found in the input; a finding with a section that is not there is dropped', async () => {
  demoClaude();
  let r = await review(page());
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.review_id && r.body.summary && r.body.findings.length);
  for (const f of r.body.findings) assert.ok(f.id && f.gate && f.issue && ['high', 'medium', 'low'].includes(f.severity) && f.evidence.length, JSON.stringify(f));
  assert.ok(r.body.findings.some(f => f.section === 'hero' && f.evidence.includes('hero')), 'the demo reads the hero');

  stubClaude({ summary: 'S', findings: [
    { gate: 'brief', section: 'hero', issue: 'Three equal actions compete.', severity: 'high', evidence: ['hero', 'Shop now'] },
    { gate: 'brief', section: 'ghost', issue: 'A section that is not on the page.', severity: 'high', evidence: ['Shop now'] },
    { gate: 'craft', section: 'plans', issue: 'No evidence at all.', severity: 'low', evidence: [] },
    { gate: 'craft', section: 'plans', issue: 'Evidence invented.', severity: 'low', evidence: ['Free shipping on everything forever'] },
    { gate: 'craft', section: 'plans', issue: 'A bad severity.', severity: 'huge', evidence: ['plans'] },
  ] });
  r = await review(page());
  const mine = r.body.findings.filter(f => f.gate !== 'craft' || f.section !== 'page');
  assert.deepEqual(mine.map(f => f.issue), ['Three equal actions compete.']);
  assert.equal(r.body.dropped, 4);
  demoClaude();
});

test('review: contrast, font families and colours are computed in code, with no Claude', async () => {
  assert.equal(Math.round(design.contrast([0, 0, 0], [255, 255, 255])), 21);
  assert.equal(Math.round(design.contrast([119, 119, 119], [255, 255, 255]) * 100) / 100, 4.48);   // #777 on white: a known fail
  const p = page({ tokens: { colours: [{ value: '#777777', role: 'text' }, { value: '#ffffff', role: 'background' }, { value: '#111111', role: 'text' }],
    fonts: ['A', 'B', 'C', 'D'].map(family => ({ family })) } });
  const r = await review(p);
  const f = r.body.findings;
  const c = f.find(x => /contrast 4\.48:1/.test(x.issue));
  assert.ok(c && c.section === 'page' && c.severity === 'medium' && c.evidence.includes('#777777'), 'the #777 on white pair fails');
  assert.ok(!f.some(x => /#111111 on #ffffff/.test(x.issue)), 'a passing pair is not reported');
  assert.ok(f.some(x => /4 font families/.test(x.issue)));
  const many = page({ tokens: { colours: ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ff8800'].map(value => ({ value })) } });
  assert.ok((await review(many)).body.findings.some(x => /7 different colours/.test(x.issue)));
});

test('plan: every change ties to a finding; "request" counts only when a request is given', async () => {
  const rv = (await review(page())).body;
  stubClaude({ changes: [
    { finding: rv.findings[0].id, section: 'hero', change: 'Make one button filled.', why: 'One action leads.' },
    { finding: 'f99', section: 'hero', change: 'Tied to nothing.', why: 'x' },
    { finding: 'request', section: 'hero', change: 'Cites a request that was not made.', why: 'x' },
  ], keep: ['Coffee, roasted every week'], tokens: { colours: [], fonts: [] } });
  let r = await (await api('/design/plan', { review_id: rv.review_id })).json();
  assert.deepEqual(r.changes.map(c => c.change), ['Make one button filled.']);
  assert.equal(r.look, 'keep');
  assert.ok(r.plan_id);

  stubClaude({ changes: [{ finding: 'request', section: 'nowhere', change: 'Bigger headline.', why: 'Asked.' }, { finding: 'f99', change: 'No.', why: 'x' }], keep: [], tokens: {} });
  r = await (await api('/design/plan', { review_id: rv.review_id, request: 'Make the headline bigger' })).json();
  assert.deepEqual(r.changes.map(c => [c.finding, c.section]), [['request', 'page']], 'a request change stays, a section not on the page becomes "page"');
  demoClaude();
  const demo = await (await api('/design/plan', { review_id: rv.review_id })).json();
  const ids = new Set(rv.findings.map(f => f.id));
  assert.ok(demo.changes.length && demo.changes.every(c => ids.has(c.finding)));
  assert.equal((await api('/design/plan', { review_id: rv.review_id, look: 'neon' })).status, 400);
  assert.equal((await api('/design/plan', { review_id: 99999 })).status, 404);
});

test('plan: look keep reuses the page colours and fonts whatever Claude says; bold may bring new ones, with a why', async () => {
  const p = page();
  const rv = (await review(p)).body;
  const proposed = { changes: [], keep: [], tokens: { colours: [{ value: '#00ff00', why: 'new' }], fonts: [{ family: 'Comic Sans MS', why: 'new' }] } };
  stubClaude(proposed);
  let r = await (await api('/design/plan', { review_id: rv.review_id, look: 'keep' })).json();
  assert.deepEqual(r.tokens.colours.map(c => c.value), p.tokens.colours.map(c => c.value));
  assert.deepEqual(r.tokens.fonts.map(f => f.family), ['Poppins', 'Lora']);
  stubClaude({ ...proposed, tokens: { colours: [{ value: '#00ff00', role: 'accent', why: 'A louder accent.' }, { value: '#12345', why: 'not a colour' }, { value: '#abcdef' }], fonts: [] } });
  r = await (await api('/design/plan', { review_id: rv.review_id, look: 'bold' })).json();
  assert.equal(r.look, 'bold');
  assert.deepEqual(r.tokens.colours, [{ value: '#00ff00', role: 'accent', why: 'A louder accent.' }], 'only valid colours with a why');
  assert.deepEqual(r.tokens.fonts.map(f => f.family), ['Poppins', 'Lora'], 'no valid font proposed: the page\'s own');
  demoClaude();
});

const GOOD = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body{background:#ffffff;color:#111111;font-family:Poppins}h1{color:#111111}.btn{background:#ff5a36;color:#111111}
@media (max-width:600px){.btn{width:100%}}</style></head><body>
<header><h1>Coffee, roasted every week</h1></header><section id="hero"><img src="https://brand.example/img/hero.jpg" alt="A roaster at work"><a class="btn">Shop now</a></section>
<section><h2>Plans for every cafe</h2></section></body></html>`;

test('check: a good mock passes the code checks; a missing section, an off-palette colour and a placeholder image are flagged', async () => {
  const rv = (await review(page())).body;
  await api('/design/plan', { review_id: rv.review_id });
  let r = await (await api('/design/check', { review_id: rv.review_id, html: GOOD })).json();
  assert.equal(r.rendered, false);
  assert.equal(r.critic.verdict, 'skipped');
  assert.deepEqual(r.issues, [], JSON.stringify(r.issues));
  assert.equal(r.pass, true);

  const bad = GOOD.replace('<h2>Plans for every cafe</h2>', '<h2>Something else</h2>').replace('#ff5a36', '#00aa00').replace('https://brand.example/img/hero.jpg', 'https://placehold.co/600x400');
  r = await (await api('/design/check', { review_id: rv.review_id, html: bad })).json();
  const kinds = r.issues.map(i => `${i.kind}:${i.severity}`);
  assert.ok(kinds.includes('section_missing:high'), kinds.join());
  assert.ok(r.issues.some(i => i.kind === 'token' && i.evidence?.includes('#00aa00')), 'off-palette colour');
  assert.ok(r.issues.some(i => i.kind === 'image' && i.severity === 'high' && /placehold\.co/.test(i.detail)), 'placeholder');
  assert.equal(r.pass, false);

  // an image that is not the placeholder kind but is not the page's own either; no viewport; no responsive CSS
  const odd = GOOD.replace('https://brand.example/img/hero.jpg', 'https://cdn.other.example/a.jpg').replace(/<meta[^>]*>/, '').replace(/@media[^}]*}}/, '');
  r = await (await api('/design/check', { review_id: rv.review_id, html: odd })).json();
  assert.ok(r.issues.some(i => i.kind === 'image' && i.severity === 'medium'));
  assert.ok(r.issues.filter(i => i.severity === 'high').length >= 2, 'viewport and responsive CSS');
  assert.equal(r.pass, false);

  const low = GOOD.replace('.btn{background:#ff5a36;color:#111111}', '.btn{background:#ff5a36;color:#ffffff}');
  r = await (await api('/design/check', { review_id: rv.review_id, html: low })).json();
  assert.ok(r.issues.some(i => i.kind === 'contrast' && /#ffffff on #ff5a36/.test(i.detail)), 'a declared pair under 4.5:1');
  assert.equal((await api('/design/check', { review_id: rv.review_id, html: '' })).status, 400);
});

const NO_CHROME = !(await import('../lib/carousel.js')).ready() && 'Chrome is not on this machine';
test('check: the blind critic sees only the renders; it never gets the plan; a "fail" verdict fails the check', { skip: NO_CHROME }, async () => {
  const rv = (await review(page())).body;
  await api('/design/plan', { review_id: rv.review_id, request: 'SECRET-PLAN-WORDS' });
  delete process.env.ENGINE_DESIGN_RENDER;
  const sent = [];
  stubClaude({ scores: { one_job: 1, audience: 1, idea: 1, not_templated: 1, craft: 1, phone: 1 }, verdict: 'pass', notes: 'Broken.' });
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { if (String(u).includes('api.anthropic.com')) sent.push(JSON.parse(o.body)); return real(u, o); };
  try {
    const r = await (await api('/design/check', { review_id: rv.review_id, html: GOOD.replace(/<img[^>]*>/, '') })).json();   // no picture: Chrome must not reach the network here
    assert.equal(r.rendered, true);
    assert.equal(r.critic.verdict, 'fail', 'scores under 2.5 are a fail whatever the verdict said');
    assert.equal(r.pass, false);
    const text = JSON.stringify(sent[0].messages);
    assert.ok(!text.includes('SECRET-PLAN-WORDS') && !text.includes('Make the'), 'the critic has not seen the plan');
    assert.equal(sent[0].messages[0].content.filter(b => b.type === 'image').length, 2, 'two renders');
  } finally { process.env.ENGINE_DESIGN_RENDER = '0'; demoClaude(); }
});

test('check: the render needs Chrome', { skip: NO_CHROME }, async () => {
  delete process.env.ENGINE_DESIGN_RENDER;
  try {
    const r = await design.render('<html><body style="background:#fff"><h1>Hi</h1><script>fetch("/x")</script></body></html>');
    assert.equal(r.images?.length, 2, r.note);
  } finally { process.env.ENGINE_DESIGN_RENDER = '0'; }
  assert.ok(!/<script/i.test(design.safeHtml('<head><script>1</script></head><body onload="x()">a</body>')) && /Content-Security-Policy/.test(design.safeHtml('<head></head>')));
});

test('the brand answers are saved only where it has none, and the questions then leave them out', async () => {
  run(`DELETE FROM brand_settings WHERE brand_id = 1 AND key = 'answers'`);
  run('INSERT INTO brand_settings (brand_id, key, value) VALUES (1, ?, ?)', 'answers', JSON.stringify({ sell: { pick: ['service'], text: '' } }));
  let q = await (await api('/design/questions', null, 'GET')).json();
  assert.ok(!q.questions.some(x => x.key === 'sell') && q.questions.some(x => x.key === 'payer'));
  const r = await review(page({ answers: { sell: { pick: ['product'] }, payer: { pick: ['business'] }, for: { pick: ['local'], text: 'Cafes in the north' }, page_for: { pick: ['sell'] } } }));
  assert.equal(r.status, 200);
  const saved = JSON.parse(brandSetting(1, 'answers'));
  assert.deepEqual(saved.sell, { pick: ['service'], text: '' }, 'an answer the brand has is never overwritten');
  assert.deepEqual(saved.payer, { pick: ['business'], text: '' });
  assert.deepEqual(saved.for, { pick: [], text: 'Local customers; Cafes in the north' });
  assert.equal(saved.page_for, undefined, 'page questions are not brand answers');
  q = await (await api('/design/questions', null, 'GET')).json();
  const keys = q.questions.map(x => x.key);
  assert.deepEqual(['sell', 'payer', 'for'].filter(k => keys.includes(k)), []);
  assert.ok(['page_for', 'why', 'stage', 'goals'].every(k => keys.includes(k)));
  // a second review with other answers does not change what is saved
  await review(page({ answers: { payer: { pick: ['people'] } } }));
  assert.deepEqual(JSON.parse(brandSetting(1, 'answers')).payer, { pick: ['business'], text: '' });
});

test('rows older than 30 days are purged', async () => {
  const old = Number(run(`INSERT INTO design_reviews (brand_id, key_id, page, created_at) VALUES (1, 1, '{}', datetime('now', '-31 days'))`).lastInsertRowid);
  const fresh = Number(run(`INSERT INTO design_reviews (brand_id, key_id, page, created_at) VALUES (1, 1, '{}', datetime('now', '-29 days'))`).lastInsertRowid);
  assert.equal((await review(page())).status, 200, 'a new review purges on write');
  assert.equal(one('SELECT 1 AS x FROM design_reviews WHERE brand_id = 1 AND id = ?', old), undefined);
  assert.ok(one('SELECT 1 AS x FROM design_reviews WHERE brand_id = 1 AND id = ?', fresh));
  run(`INSERT INTO design_reviews (brand_id, key_id, page, created_at) VALUES (1, 1, '{}', datetime('now', '-40 days'))`);
  assert.ok(design.purgeOld() >= 1);
});

test('the 21st review of a key in a day is a 429; a review that fails does not use up a place', async () => {
  const keyId = one('SELECT id FROM memberships WHERE api_token = ?', key).id;
  run('DELETE FROM design_reviews WHERE brand_id = 1');
  for (let i = 0; i < 19; i++) run('INSERT INTO design_reviews (brand_id, key_id, page) VALUES (1, ?, ?)', keyId, '{}');
  stubClaude();   // an empty answer is fine: the code findings still stand
  globalThis.fetch = async (u, o) => (String(u).includes('api.anthropic.com') ? new Response('{}', { status: 500 }) : realFetch(u, o));
  assert.equal((await review(page())).status, 502, 'Claude failing is a 502');
  demoClaude();
  assert.equal(one('SELECT COUNT(*) AS n FROM design_reviews WHERE brand_id = 1 AND key_id = ?', keyId).n, 19, 'the failed review left no row');
  assert.equal((await review(page())).status, 200, 'the 20th');
  const r = await review(page());
  assert.equal(r.status, 429, 'the 21st');
  assert.match(r.body.error, /20 design reviews a day/);
  // another day has room again
  run(`UPDATE design_reviews SET created_at = datetime('now', '-1 day') WHERE brand_id = 1 AND key_id = ?`, keyId);
  assert.equal((await review(page())).status, 200);
});
