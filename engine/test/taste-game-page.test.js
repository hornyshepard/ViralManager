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
const { one, run } = await import('../lib/db.js');
const steps = await import('../lib/steps.js');
const game = await import('../lib/taste-game.js');
const { say } = await import('../lib/step-words.js');
const stages = await import('../lib/stages.js');
const play = await import('../lib/taste-play.js');
const references = await import('../lib/references.js');
const { all } = await import('../lib/db.js');

const KEY = 'taste-game-test-key-1';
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

const api = async (p, body) => {
  const r = await fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, ...(await r.json()) };
};
// the picks a play takes, the same through the page and the API: a neither, then left and right by turn, then 3 of the grid
const PICKS = [{ n: 1, pick: 'neither', reason: 'Not us' }, ...Array.from({ length: 11 }, (_, i) => ({ n: i + 2, pick: i % 2 ? 'left' : 'right' }))];

test('parity: the same picks through the page and the API give the same profile, the same kind of steps, and only the person picks', async () => {
  const played = {}, since = steps.recent(1, { limit: 1 })[0]?.id || 0;
  for (const via of ['page', 'api']) {
    if (via === 'page') await post('/core/taste/start'); else assert.equal((await api('/taste/start', {})).status, 200);
    const seed = play.current().seed;
    let v;
    if (via === 'api') {
      // an agent's own pick is refused and does not move the game
      assert.equal((await api('/taste/pick', { n: 1, pick: 'left' })).status, 403);
      assert.equal((await api('/taste')).n, 1);
    }
    for (const p of PICKS) v = via === 'page' ? await post('/core/taste/pick', p) : await api('/taste/pick', { ...p, said_by: 'person' });
    assert.equal(v.mode, 'grid');
    const grid = v.cards.slice(0, 3).map(c => c.id);
    v = via === 'page' ? await post('/core/taste/pick', { grid }) : await api('/taste/pick', { grid, said_by: 'person' });
    assert.equal(v.done, true);
    // the profile is the rules' own, for this deck and these picks
    const d = game.deck(seed);
    const expected = game.profile(d, [...PICKS, { grid: grid.map(id => id.split(':').at(-1)) }]);
    assert.equal(v.proposed.line, expected.line);
    played[via] = { seed, version: v.proposed.version };
  }
  // the same steps, one per pick, each saving the play and the shared pick
  const log = steps.recent(1, { limit: 200 }).filter(x => x.id > since);
  const of = (source, action) => log.filter(x => x.source === source && x.action === action && x.status === 'done');
  const page = of('app', '/core/taste/pick'), api_ = of('api', '/api/v1/taste/pick');
  assert.equal(page.length, 13);
  assert.equal(api_.length, 13);
  const tables = x => [...new Set(x.writes.map(w => w.table || w))].sort();
  assert.deepEqual(tables(page[0]), tables(api_[0]));
  assert.ok(tables(api_[0]).includes('reference_picks'));
  // and the same words, in the app's log and the API's
  const words = x => say({ method: x.method, action: x.action, status: 'done', writes: [] });
  assert.equal(words(page[0]), 'Kept the person\'s pick in the taste game');
  assert.equal(words(api_[0]), words(page[0]));
  // the API's picks are kept as said in the chat or the API, the page's in the page
  assert.ok(all('SELECT said_in FROM reference_picks WHERE set_id = ?', `taste:${played.api.seed}`).every(r => r.said_in === 'api'));
  assert.ok(all('SELECT said_in FROM reference_picks WHERE set_id = ?', `taste:${played.page.seed}`).every(r => r.said_in === 'page'));
});

test('the approved taste reaches the prompts as a preference; a proposed one, or a newer look not from the game, does not', async () => {
  const decisions = await import('../lib/decisions.js');
  const look = stages.latest('look');
  assert.equal(look.vetto.from, 'taste_game');
  assert.doesNotMatch(decisions.teamChoices(), /The taste they approved/, 'only proposed: nothing yet');
  stages.decide('look', { verdict: 'approved', version: look.version, said_in: 'page', words: `Approve v${look.version}` }, 1);
  const t = decisions.teamChoices();
  assert.match(t, /The taste they approved \(how the content should feel\): .*from the taste game/);
  assert.match(t, new RegExp(`Visual language v${look.version}`));
  assert.ok(t.length <= decisions.MAX_CHARS + 2000);
  // a newer version vetoed leaves the approved one as it was; a newer approved one not from the game says nothing
  stages.save('look', { body: { source: 'none', designer_needs: ['a logo'], voice: { tone: 'Plain' } } }, 1);
  stages.decide('look', { verdict: 'approved', version: stages.latest('look').version, said_in: 'page', words: 'Approve' }, 1);
  assert.doesNotMatch(decisions.teamChoices(), /The taste they approved/);
});
