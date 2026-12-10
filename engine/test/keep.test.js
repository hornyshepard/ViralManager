// Keep, build step 4 of research/start-chat/PLAN.md (10 Dec 2026): what was read stays in the talk until the person
// ticks what is right. The proof of §6 row 4: C70 keep (a kept fact becomes an almanac card with its source; one not
// ticked does not), C73 (another brand's site is never kept as facts), a brand book's look becomes a PROPOSED look
// version (from a file, no logo picked, not approved), D7 (a file taken out takes its facts out of the almanac).
// Claude is simulated (only Anthropic's address is stubbed; the local server is real): nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-keep-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const realFetch = globalThis.fetch;
let answer = {};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.anthropic.com')) return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 4000, output_tokens: 400 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts);
  return new Response('not here', { status: 404 });
};

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');
const web = await import('../lib/safe-fetch.js');
const almanac = await import('../lib/almanac.js');
const { withBrand } = await import('../lib/brand-context.js');

async function pdfOf(n) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++) doc.addPage([300, 300]).drawText(`Page ${i}`, { x: 20, y: 150, size: 14, font });
  return Buffer.from(await doc.save());
}
const RIVAL = '<!doctype html><html><head><title>Rival Café</title><style>.cta{background:#FF6B00}</style></head><body><h1>Brunch all day</h1></body></html>';
let site, siteBase, server, base, key, cookie, pdf;
before(async () => {
  web.testing.allowLoopback = true;
  site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(RIVAL); }).listen(0);
  await new Promise(r => site.once('listening', r));
  siteBase = `http://127.0.0.1:${site.address().port}`;
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  cookie = (await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
  pdf = await pdfOf(6);
});
after(() => { web.testing.allowLoopback = false; site.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const form = (fields, files = []) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  for (const [field, name, buf, type] of files) f.append(field, new Blob([buf], { type }), name);
  return f;
};
const page = (p, body) => realFetch(`${base}${p}`, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie }, body });
const api = async (p, body) => {
  const json = body && !(body instanceof FormData);
  const r = await realFetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(json ? { 'content-type': 'application/json' } : {}) },
    body: json ? JSON.stringify(body) : body });
  return { status: r.status, ...(await r.json()) };
};
const sentCards = () => withBrand(1, () => almanac.chapters()).flatMap(c => c.cards).filter(c => c.source?.kind === 'sent');

// A PDF sent from the API and read in one turn, with these facts.
async function readPdf(name, facts, extra = {}) {
  const up = await api('/attachments', form({}, [['file', name, pdf, 'application/pdf']]));
  assert.equal(up.ok, true);
  answer = { kind: 'ask', understood: 'You sent a file.', say: 'Read.', question: 'What next?', options: ['Go on'],
    attachments: [{ ref: 'A1', about: `The file ${name}`, facts, ...extra }] };
  const turn = await api('/talks', { talk: up.talk, text: 'Read this', attachments: ['A1'] });
  assert.equal(turn.ok, true);
  return up.talk;
}

test('C70 keep: only the ticked facts become almanac cards, each with its source and chapter', async () => {
  const id = await readPdf('Spring brief.pdf', [
    { text: 'The spring menu has 6 new dishes', where: 'page 4', quote: 'six new dishes', chapter: 'strategy' },
    { text: 'The audience is office workers nearby', where: 'page 5', chapter: 'people' },
    { text: 'A wrong guess the person does not tick', where: 'page 6', chapter: 'market' }]);
  assert.equal(sentCards().length, 0, 'nothing is known before a tick');
  // the talk page shows a tick per fact and the three ways to keep
  const body = await page(`/flows/talk/${id}`).then(r => r.text());
  assert.match(body, /action="\/flows\/talk\/\d+\/attachments\/A1\/keep"/);
  assert.match(body, /name="fact" value="3"/);
  assert.match(body, />Keep the ticked facts</);
  // ticks 1 and 2 on the page
  const res = await page(`/flows/talk/${id}/attachments/A1/keep`, new URLSearchParams([['fact', '1'], ['fact', '2'], ['as', 'fact']]));
  assert.equal(res.status, 302);
  assert.doesNotMatch(res.headers.get('location'), /err=/);
  const cards = sentCards();
  assert.deepEqual(cards.map(c => c.chapter).sort(), ['people', 'strategy']);
  const strat = cards.find(c => c.chapter === 'strategy');
  assert.equal(strat.title, 'You sent: Spring brief.pdf');
  assert.deepEqual(strat.items, ['The spring menu has 6 new dishes (page 4)']);
  assert.match(strat.source.label, /^You sent: Spring brief\.pdf, \d+ [A-Z][a-z]{2}$/);
  assert.match(strat.source.ref, /^attachment:\d+$/);
  assert.ok(!JSON.stringify(cards).includes('wrong guess'), 'a fact not ticked stays in the talk');
  // the API answers what is kept; a new list replaces the last one
  const again = await api(`/talks/${id}/attachments/A1/keep`, { facts: [3], as: 'fact' });
  assert.equal(again.kept, 1);
  assert.deepEqual(again.attachment.kept, [3]);
  assert.match(again.vetto_says, /1 fact from A1 is now in what Vetto knows/);
  assert.deepEqual(sentCards().map(c => c.chapter), ['market']);
  // a number that is not there is refused
  const wrong = await api(`/talks/${id}/attachments/A1/keep`, { facts: [9] });
  assert.equal(wrong.status, 400);
  assert.match(wrong.error, /facts 1 to 3: there is no 9/);
  // D7: the person takes the file out, its facts leave the almanac
  await api(`/talks/${id}/attachments/A1/remove`, {});
  assert.equal(sentCards().length, 0);
});

test('C73 keep: another brand\'s site is kept as a reference, never as facts or as this brand\'s look', async () => {
  answer = { kind: 'ask', understood: 'You want it like A1.', say: 'A1 is Rival Café.', question: 'What do you like?', options: ['The look'],
    attachments: [{ ref: 'A1', about: 'Rival Café', takeaways: ['A bold orange button'] }] };
  const res = await page('/flows/chat', new URLSearchParams({ ask: `Do it like them ${siteBase}/` }));
  assert.equal(res.status, 302);
  const id = Number(one('SELECT MAX(id) AS id FROM talks WHERE brand_id = 1').id);
  const fact = await api(`/talks/${id}/attachments/A1/keep`, { facts: 'all', as: 'fact' });
  assert.equal(fact.status, 409);
  assert.match(fact.error, /another brand's site: it is kept as a reference, never as facts/);
  const look = await api(`/talks/${id}/attachments/A1/keep`, { as: 'look' });
  assert.equal(look.status, 409);
  const ref = await api(`/talks/${id}/attachments/A1/keep`, { as: 'reference' });
  assert.equal(ref.ok, true);
  assert.equal(ref.attachment.kept_as, 'reference');
  assert.equal(sentCards().length, 0);
  const body = await page(`/flows/talk/${id}`).then(r => r.text());
  assert.match(body, /Kept as a reference\./);
  assert.doesNotMatch(body, />Keep the ticked facts</);
});

test('a brand book\'s look becomes a proposed look version: from the file, no logo, not approved', async () => {
  const before = withBrand(1, () => one(`SELECT COALESCE(MAX(version), 0) AS v FROM brand_stages WHERE brand_id = ? AND stage = 'look'`, 1).v);
  const id = await readPdf('Brand book.pdf', [{ text: 'The brand talks warmly', where: 'page 2', chapter: 'strategy' }],
    { look: { colours: ['#FF2F89', 'not a colour', '#111111'], fonts: ['Lilita One', 'Inter'], voice: 'Warm and short.' } });
  const body = await page(`/flows/talk/${id}`).then(r => r.text());
  assert.match(body, />Propose this look</);
  const out = await api(`/talks/${id}/attachments/A1/keep`, { as: 'look' });
  assert.equal(out.ok, true);
  assert.equal(out.look.status, 'proposed');
  assert.equal(out.look.version, before + 1);
  assert.match(out.vetto_says, /counts only after their yes/);
  const row = one(`SELECT body, status, author FROM brand_stages WHERE brand_id = ? AND stage = 'look' AND version = ?`, 1, out.look.version);
  const b = JSON.parse(row.body);
  assert.equal(b.source, 'found');
  assert.deepEqual(b.from, [{ kind: 'file', ref: 'A1, Brand book.pdf' }]);
  assert.deepEqual(b.colours.map(c => c.hex), ['#ff2f89', '#111111']);
  assert.deepEqual(b.fonts.map(f => f.name), ['Lilita One', 'Inter']);
  assert.equal(b.logo, null, 'Vetto never picks the logo');
  assert.equal(b.voice.tone, 'Warm and short.');
  assert.equal(row.status, 'proposed', 'not approved');
  assert.equal(row.author, 'vetto');
});
