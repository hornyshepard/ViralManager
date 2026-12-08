// The brand's almanac (lib/almanac.js, routes/almanac.js, GET /api/v1/almanac, phase 3, PR G): six chapters of short
// cards made only from what Vetto already holds, each with its source; an empty chapter says what fills it; a question
// finds its cards; the method of a stage carries its cards and Vetto's own prompt reads them first; another brand's cards
// never show. No test reaches the web.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-almanac-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');
const stages = await import('../lib/stages.js');
const almanac = await import('../lib/almanac.js');
const { userText, setWriter } = await import('../lib/prompts/stage.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');

const KEY = 'almanac-test-key-1';
let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' }))
    .headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async p => { const r = await fetch(`${base}/api/v1${p}`, { headers: { authorization: `Bearer ${KEY}` } }); return { status: r.status, ...(await r.json()) }; };

const RESEARCH = {
  scope: ['brand', 'competitors', 'market', 'niche'], why_scope: 'A café test: who else serves breakfast nearby, and who comes',
  findings: { brand: [{ text: 'Opens at 7, the only one on the street', source: 'https://cafe.example' }], market: [{ text: 'Breakfast searches up in winter', source: 'https://trends.example', kind: 'demand' }],
    competitors: [{ text: 'Rival bakery runs 4 ads', source: 'https://ads.example/1' }], niche: [{ text: 'Remote workers: laptops from 9', source: 'https://tiktok.example/1' }] },
  competitors: [{ name: 'Padaria Rival', url: 'https://rival.example', price: '2.10 EUR pastel (seen 1 Dec 2026)', message: 'Since 1920', praise: ['fresh at 7'], complaints: ['no seats'] }],
  ad_messages: [{ brand: 'Padaria Rival', text: 'Since 1920', source: 'https://ads.example/1' }],
  voice: [{ finding: 'They want a table with a plug', type: 'desire', quotes: [{ text: 'impossible to find a plug in Baixa', source: 'https://reddit.example/1' }] }],
  openings: [{ opening: 'Nobody says "work here" in the morning' }],
  unknowns: [{ what: 'Prices at the rival', check: 'visit the shop' }],
  culture_audience: { segments: [{ id: 's1', name: 'Remote workers', one_line: 'laptops from 9, two coffees', pain: 'no plug' }], code: { s1: { words: [{ w: 'nómada' }], humour: ['self-irony about rent'] } },
    humour: { lessons: ['Joke about rent, never about locals'], red_lines: ['tourists as fools'] } },
};

test('an empty chapter keeps its place and says what fills it; the strategy chapter reads the kit and the rulebook', () => {
  const ch = almanac.chapters();
  assert.deepEqual(ch.map(c => c.key), ['strategy', 'research', 'people', 'market', 'competitors', 'culture']);
  assert.ok(ch.find(c => c.key === 'people').cards.length === 0);
  assert.match(ch.find(c => c.key === 'people').fill, /Research stage/);
  const s = ch.find(c => c.key === 'strategy').cards;
  assert.ok(s.some(c => c.id === 'strategy.brand' && c.source.kind === 'kit'), 'the kit says what the brand is');
  assert.ok(s.some(c => c.id.startsWith('strategy.rules-') && c.source.kind === 'rulebook'), 'the rulebook, one card per section');
  for (const c of almanac.cards()) {
    assert.ok(c.source?.label, `${c.id} says where it comes from`);
    assert.ok(c.text.length <= 420 && (c.items || []).length <= 8, `${c.id} stays short`);
  }
});

test('the research stage fills research, what people say, the market, competitors and culture, each card with its source', () => {
  stages.save('research', { summary: 'Café and one rival', body: RESEARCH });
  const by = Object.fromEntries(almanac.chapters().map(c => [c.key, c.cards]));
  assert.ok(by.research.some(c => c.id === 'research.unknowns' && /visit the shop/.test(c.items.join(' '))));
  const desire = by.people.find(c => c.id === 'people.voice-1');
  assert.match(desire.title, /^Desire: They want a table with a plug/);
  assert.match(desire.items[0], /impossible to find a plug in Baixa/);
  assert.match(desire.source.label, /Research v1, proposed \(not approved yet\)/);
  assert.ok(by.people.some(c => c.id === 'people.about-competitors' && c.items.includes('Padaria Rival, complaint: no seats')));
  assert.ok(by.market.some(c => c.id === 'market.openings'));
  const rival = by.competitors.find(c => c.title === 'Padaria Rival');
  assert.ok(rival.items.some(i => /Price: 2.10 EUR/.test(i)));
  assert.ok(by.competitors.some(c => c.id === 'competitors.ad-messages'));
  const seg = by.culture.find(c => c.title === 'Remote workers');
  assert.ok(seg.items.some(i => /Their words: nómada/.test(i)));
  assert.ok(by.culture.some(c => c.id === 'culture.humour' && c.items.some(i => /Red line: tourists as fools/.test(i))));
  // approved, the source says so
  stages.decide('research', { verdict: 'approved', version: 1 });
  assert.match(almanac.read('people.voice-1').source.label, /Research v1, approved/);
});

test('a question finds its cards; one card by id; the API gives the same', async () => {
  const hits = almanac.search('what do people complain about the rival');
  assert.ok(hits.length);
  assert.ok(hits.slice(0, 3).some(c => c.id === 'people.about-competitors' || c.title === 'Padaria Rival'));
  let r = await api('/almanac');
  assert.equal(r.chapters.length, 6);
  assert.equal(r.cards, almanac.count());
  r = await api('/almanac?q=humour');
  assert.ok(r.cards.some(c => c.id === 'culture.humour'));
  r = await api('/almanac?id=culture.humour');
  assert.equal(r.card.id, 'culture.humour');
  assert.equal((await api('/almanac?id=nope.none')).status, 404);
  r = await api('/almanac?chapter=competitors');
  assert.deepEqual(r.chapters.map(c => c.key), ['competitors']);
});

test('Vetto reads the almanac first: the method of a stage carries its cards, and Vetto\'s own prompt says them', () => {
  const m = stages.method('profile');
  assert.ok(m.almanac.some(c => c.id === 'people.voice-1'));
  assert.match(m.almanac_rule, /not asked again/);
  const text = userText({ brand: { name: 'FeedMe' }, method: m, onboarding: { answers: {}, understood: [] }, scan: null, latest: null });
  assert.match(text, /WHAT VETTO ALREADY KNOWS/);
  assert.match(text, /\[people\.voice-1\] Desire: They want a table with a plug/);
});

test('the Core page: six chapters, the cards, a search; another brand sees only its own', async () => {
  const p = await (await fetch(`${base}/core/almanac?q=plug`, { headers: { cookie } })).text();
  assert.match(p, /<h1[^>]*>Almanac<\/h1>/);
  assert.equal([...p.matchAll(/<li class="tf-row[^"]*" id="ch-/g)].length, 6);
  assert.match(p, /answer “plug”/);
  assert.match(p, /From: Research v1, approved/);
  assert.match(p, /href="[^"]*\/core\/almanac"/, 'a tab in Core');
  await withTestBrand(async () => {
    assert.ok(!almanac.cards().some(c => /Padaria Rival|plug/.test(JSON.stringify(c))), 'another brand never reads FeedMe\'s research');
  });
});

test('Vetto writes a stage in the brand\'s language, read from its kit (proof of phase 3: a Lisbon café gets Portuguese)', async () => {
  const m = stages.method('goals');
  const base = { brand: { name: 'Café' }, method: m, onboarding: { answers: {}, understood: [] }, scan: null, latest: null };
  assert.match(userText({ ...base, language: 'Portuguese' }), /in Portuguese, the brand's language/);
  assert.match(userText(base), /in English, the brand's language/, 'no language yet: English');
  let seen = null;
  setWriter(async input => { seen = input.language; return { summary: 'ok', body: {} }; });
  try {
    await stages.recommend('goals', {});
    assert.equal(seen, 'English', 'FeedMe\'s kit speaks English');
    await withTestBrand(async () => { await stages.recommend('goals', {}); });
    assert.equal(seen, 'German', 'a Berlin brand (de-DE) gets German');
  } finally { setWriter(null); }
});
