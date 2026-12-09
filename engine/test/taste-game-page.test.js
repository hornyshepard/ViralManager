// The taste game in the app (routes/taste-game.js, lib/taste-play.js): start, pick through the pairs and the grid, come
// back half-way, and the last pick proposes a look-stage version that waits for a person's yes. Nothing is paid.
// No test reaches the web.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-taste-game-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one } = await import('../lib/db.js');
const stages = await import('../lib/stages.js');
const play = await import('../lib/taste-play.js');
const references = await import('../lib/references.js');
const { all } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' }))
    .headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async p => { const r = await fetch(`${base}${p}`, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = async (p, body) => {
  const r = await fetch(`${base}${p}`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body || {}) });
  const t = await r.text();
  try { return { status: r.status, ...JSON.parse(t) }; } catch { return { status: r.status, text: t }; }
};
const dataOf = text => JSON.parse(/<script type="application\/json" id="taste-data">([\s\S]*?)<\/script>/.exec(text)[1]);
const costs = () => one('SELECT COUNT(*) AS n FROM outside_costs')?.n ?? 0;

test('a whole play: start, 12 pairs (one "neither" with its reason), back half-way, the grid; a look version is proposed, not approved', async () => {
  const spentBefore = costs();
  const looksBefore = stages.history('look').length;
  let page = await get('/core/taste');
  assert.equal(page.status, 200);
  assert.match(page.text, /Start/);
  assert.equal((await post('/core/taste/start')).status, 302);

  page = await get('/core/taste');
  let view = dataOf(page.text).view;
  assert.equal(view.mode, 'pair');
  assert.equal(view.n, 1);
  assert.equal(view.cards.length, 2);
  for (const c of view.cards) { assert.equal(c.source, 'drawn'); assert.match(c.draw.bg, /^#[0-9A-F]{6}$/i); assert.ok(c.draw.font); }
  assert.match(page.text, /\/static\/fx\/picker\.js/);

  // "neither" without a reason is refused, with one it is taken
  assert.equal((await post('/core/taste/pick', { n: 1, pick: 'neither' })).status, 400);
  view = await post('/core/taste/pick', { n: 1, pick: 'neither', reason: 'Too loud' });
  assert.equal(view.n, 2);
  for (let n = 2; n <= 5; n++) view = await post('/core/taste/pick', { n, pick: 'left' });
  // back on the page half-way: the same pair is next
  assert.equal(dataOf((await get('/core/taste')).text).view.n, 6);
  for (let n = 6; n <= 12; n++) view = await post('/core/taste/pick', { n, pick: n % 2 ? 'left' : 'right' });
  assert.equal(view.mode, 'grid');
  assert.equal(view.cards.length, 9);
  assert.equal((await post('/core/taste/pick', { grid: [view.cards[0].id, view.cards[1].id] })).status, 400);
  const end = await post('/core/taste/pick', { grid: view.cards.slice(0, 3).map(c => c.id) });
  assert.equal(end.ok, true);
  assert.equal(end.done, true);
  assert.ok(end.proposed.version, 'a look version is proposed');

  const look = stages.latest('look');
  assert.equal(stages.history('look').length, looksBefore + 1);
  assert.equal(look.version, end.proposed.version);
  assert.equal(look.status, 'proposed');
  assert.equal(look.author, 'vetto');
  assert.equal(look.vetto.from, 'taste_game');
  assert.equal(look.body.source, 'picked');
  assert.equal(look.body.references.length, 3);
  assert.ok(look.body.donts.includes('Said "neither" because: Too loud'));
  // FeedMe has its own logo and colours: none proposed
  assert.equal(play.hasLogo(), true);
  assert.deepEqual(look.body.colours, []);
  assert.deepEqual(look.body.fonts, []);
  // the result page, and nothing paid
  page = await get('/core/taste');
  assert.match(page.text, /What Vetto learned/);
  assert.match(page.text, new RegExp(`Visual language v${look.version}`));
  assert.match(page.text, /Play again/);
  assert.equal(costs(), spentBefore);
  // every pick is a row of the shared reference picks: 11 cards picked, 1 neither with its reason, the grid's 3
  const seed = play.plays().at(-1).seed;
  const rows = all('SELECT * FROM reference_picks WHERE set_id = ? ORDER BY id', `taste:${seed}`);
  assert.equal(rows.length, 15);
  assert.ok(rows.every(r => r.purpose === 'taste' && r.source === 'drawn' && r.said_in === 'page' && r.card_id.startsWith(`drawn:${seed}:`)));
  assert.deepEqual(rows.filter(r => r.verdict === 'neither').map(r => r.reason), ['Too loud']);
  assert.equal(rows.filter(r => r.verdict === 'yes').length, 14);
  assert.deepEqual(rows.slice(-3).map(r => r.card_id), view.cards.slice(0, 3).map(c => c.id));
  // the neither's reason is in the taste log; no taste pick is a line of the decision log by itself
  const tasted = all("SELECT * FROM taste_reasons WHERE kind = 'reference_pick'");
  assert.equal(tasted.length, 1);
  assert.equal(tasted[0].reason, 'Too loud');
  assert.equal(all("SELECT id FROM decision_log WHERE kind = 'reference_pick'").length, 1, 'only the neither, through the taste log');
  // a pick with no game going on is refused
  assert.equal((await post('/core/taste/pick', { n: 1, pick: 'left' })).status, 400);
});

test('a new play keeps the older ones', async () => {
  const before = play.plays().length;
  await post('/core/taste/start');
  await post('/core/taste/start'); // a second start while one is going on starts nothing new
  assert.equal(play.plays().length, before + 1);
  assert.ok(play.plays().slice(0, -1).every(p => p.done_at));
});

test('the drawn cards are a source of the shared picker, for the taste game only', async () => {
  const taste = references.candidates({ purpose: 'taste', sources: ['drawn'] });
  assert.ok(taste.cards.length >= 2);
  for (const c of taste.cards) { assert.equal(c.source, 'drawn'); assert.match(c.id, /^drawn:/); assert.match(c.draw.bg, /^#[0-9a-f]{6}$/i); }
  assert.equal(references.candidates({ purpose: 'brief', sources: ['drawn'] }).cards.length, 0);
  assert.ok(references.sources().includes('drawn'));
});
