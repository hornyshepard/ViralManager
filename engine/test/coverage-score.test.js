// Pull-through (lib/coverage-score.js, 10 Dec 2026): each mention read against its outreach list's key messages. Paid
// (Workers AI), so: the estimate first, the person's yes, the brand cap, the cost counted. No real call is made here:
// Workers AI and the article pages are stand-ins.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-coverage-score-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const score = await import('../lib/coverage-score.js');
const coverage = await import('../lib/coverage.js');
const outreach = await import('../lib/outreach.js');
const spend = await import('../lib/spend.js');
const { METRICS, progressOf } = await import('../lib/goal-metrics.js');
const { withBrand } = await import('../lib/brand-context.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie, other;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  other = Number(run(`INSERT INTO brands (slug, name) VALUES ('score-other', 'Other Café')`).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { for (const t of ['coverage_scores', 'coverage_score_runs', 'coverage_items', 'outreach_people', 'outreach_lists']) run(`DELETE FROM ${t}`); });

const MAIN = 'Opens 7 March in Lisbon';
const SECOND = 'Every plan under 12 euros';
// A list with two messages and two mentions: one article page that carries the main message, one that does not.
function seed() {
  const l = outreach.create({ name: 'Launch week', messages: [MAIN, SECOND] });
  coverage.add({ url: 'https://press.example/launch', title: 'FeedMe opens in Lisbon', outlet: 'Press' });
  coverage.add({ url: 'https://blog.example/apps', title: 'Apps we like: FeedMe', outlet: 'Blog' });
  run('UPDATE coverage_items SET list_id = ? WHERE brand_id = 1', l.id);
  return l;
}
const PAGES = {
  'https://press.example/launch': '<html><p>FeedMe opens 7 March in Lisbon with a launch party for the whole city.</p><p>The founders say the app was built for groups who order together.</p></html>',
  'https://blog.example/apps': '<html><p>We tried a handful of apps this month and liked the colours of this one.</p><p>Nothing about prices or cities was said at the event.</p></html>',
};
const fetchFn = async url => ({ ok: Boolean(PAGES[url]), status: PAGES[url] ? 200 : 404, text: async () => PAGES[url] || '' });
// Workers AI stand-in: embeddings put a sentence near a message when they share words; the judge says verbatim when the
// main message's words are in the sentences, lost otherwise, and quotes the first sentence.
function fakeAi() {
  const calls = [];
  const vec = t => ['opens', 'lisbon', 'march', 'euros', 'plan', 'apps', 'groups'].map(w => (String(t).toLowerCase().includes(w) ? 1 : 0.01));
  const ai = async (model, input) => {
    calls.push(model);
    if (model === score.MODELS.embed) return { data: input.text.map(vec) };
    const user = input.messages[1].content;
    const near = user.split('\n- ').slice(1);
    const carries = /Key message: Opens 7 March in Lisbon/.test(user) && /opens 7 March in Lisbon/i.test(user.split('Sentences:')[1]);
    return { response: JSON.stringify(carries ? { score: 3, kind: 'verbatim', quote: near[0] } : { score: 0, kind: 'lost', quote: 'a sentence that is not in the article' }) };
  };
  return { ai, calls };
}

test('the tables belong to a brand; the two goal metrics are known and start unknown', () => {
  for (const t of ['coverage_score_runs', 'coverage_scores']) {
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`, `${t}_brand`), `index on ${t}`);
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`, `${t}_brand_required`), `trigger on ${t}`);
  }
  assert.ok(METRICS.mentions && METRICS.pull_through);
  const g = metric => ({ metric, from: '2026-12-01', until: '2026-12-31' });
  assert.equal(progressOf(g('mentions'), { brandId: 1, today: '2026-12-10' }), null);
  assert.equal(progressOf(g('pull_through'), { brandId: 1, today: '2026-12-10' }), null);
});

test('the estimate: mentions with key messages × their messages, in dollars, before anything is paid', () => {
  assert.equal(score.estimate().pairs, 0);
  seed();
  coverage.add({ url: 'https://loose.example/x', title: 'FeedMe again', outlet: 'Loose' });   // no list: no messages
  run(`UPDATE coverage_items SET list_id = NULL WHERE brand_id = 1 AND outlet = 'Loose'`);
  const e = score.estimate();
  assert.equal(e.items, 2);
  assert.equal(e.pairs, 4);
  assert.equal(e.no_messages, 1);
  assert.ok(e.usd > 0 && e.usd < 0.05, `about a cent, ${e.usd}`);
  assert.match(e.text, /2 articles, 4 checks against the key messages ≈ \$0\.0\d on Cloudflare Workers AI/);
});

test('no yes, no run; no keys, no run; the brand cap stops it', () => {
  seed();
  assert.throws(() => score.start({ deps: { ai: fakeAi().ai } }), e => e.status === 402 && /This is paid/.test(e.message));
  assert.throws(() => score.start({ confirm: true }), e => e.status === 503 && /Cloudflare keys/.test(e.message));
  spend.setLimits(1, { cap: 0.001 });   // under the estimate
  try { assert.throws(() => score.start({ confirm: true, deps: { ai: fakeAi().ai } }), /cap/i); }
  finally { spend.setLimits(1, { cap: null }); }
  assert.equal(one('SELECT COUNT(*) AS n FROM coverage_score_runs').n, 0);
});

test('a run after the yes: verbatim with its quote, lost without a made-up quote, the cost kept under the cap', async () => {
  seed();
  const { ai, calls } = fakeAi();
  const jobs = [];
  const before1 = spend.brandMonth(1).total;
  const r = score.start({ confirm: true, userId: 1, deps: { ai, fetchFn, onRun: j => jobs.push(j) } });
  assert.equal(r.status, 'running');
  await Promise.all(jobs);
  assert.equal(calls.filter(m => m === score.MODELS.embed).length, 2, 'one embedding call per article');
  assert.equal(calls.filter(m => m === score.MODELS.judge).length, 4);
  const done = score.lastRun();
  assert.equal(done.status, 'done');
  assert.ok(done.usd > 0);
  assert.ok(spend.brandMonth(1).total >= before1 + done.usd - 1e-9, 'counted under the brand cap');
  const press = one(`SELECT * FROM coverage_scores WHERE brand_id = 1 AND message = ? AND item_id = (SELECT id FROM coverage_items WHERE outlet = 'Press')`, MAIN);
  assert.equal(press.kind, 'verbatim');
  assert.match(press.quote, /opens 7 March in Lisbon/);
  const blog = one(`SELECT * FROM coverage_scores WHERE brand_id = 1 AND message = ? AND item_id = (SELECT id FROM coverage_items WHERE outlet = 'Blog')`, MAIN);
  assert.equal(blog.kind, 'lost');
  assert.equal(blog.quote, null, 'a quote not in the article is dropped');
  assert.deepEqual(score.pullThrough(), { scored: 2, carried: 1, pct: 50 });
  assert.equal(score.estimate().pairs, 0, 'nothing left to score');
  const m = score.byMessage();
  assert.equal(m[0].main, true);
  assert.equal(m[0].carried, 1);
  // the person finds the message in the "lost" article: pull-through follows
  score.check(blog.id, { found: 'yes' }, 1);
  assert.equal(score.pullThrough().pct, 100);
  assert.equal(progressOf({ metric: 'pull_through', from: '2000-01-01', until: '2999-12-31' }, { brandId: 1, today: '2999-01-01' }), 100);
  assert.equal(progressOf({ metric: 'mentions', from: '2000-01-01', until: '2999-12-31' }, { brandId: 1, today: '2999-01-01' }), 2);
});

test('the model\'s answer is held to the rules', () => {
  assert.deepEqual(score.readVerdict({ response: 'Sure! {"score": 2, "kind": "verbatim", "quote": "abc"}' }, ['abc def']), { score: 2, kind: 'paraphrase', quote: 'abc' });
  assert.equal(score.readVerdict({ response: 'no json here' }, []).kind, 'lost');
  assert.equal(score.readVerdict({ response: '{"score": 9}' }, []).score, 3);
});

test('the page: the estimate and the keys it needs; the check of a lost one; another brand sees none of it', async () => {
  seed();
  let page = await (await fetch(`${base}/coverage`, { headers: { cookie } })).text();
  assert.match(page, /Key messages/);
  assert.match(page, /2 articles, 4 checks against the key messages/);
  assert.match(page, /needs the Cloudflare keys/);
  const r = await fetch(`${base}/coverage/score`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'confirm=1' });
  assert.match(new URL(r.headers.get('location'), base).searchParams.get('err'), /Cloudflare keys/);
  const { ai } = fakeAi();
  const jobs = [];
  score.start({ confirm: true, deps: { ai, fetchFn, onRun: j => jobs.push(j) } });
  await Promise.all(jobs);
  page = await (await fetch(`${base}/coverage`, { headers: { cookie } })).text();
  assert.match(page, /50%/);
  assert.match(page, /0 of 2 \(0%\)/, 'a message no mention carried says 0, not nothing');
  assert.equal(score.byMessage().find(m => !m.main).carried, 0);
  assert.match(page, /Last run: done, 4 checks, (under \$0\.01|\$0\.\d\d)\./);
  assert.match(page, /Lost, to check/);
  const lost = one(`SELECT id FROM coverage_scores WHERE brand_id = 1 AND kind = 'lost' ORDER BY id LIMIT 1`).id;
  const c = await fetch(`${base}/coverage/scores/${lost}`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'found=no' });
  assert.match(new URL(c.headers.get('location'), base).searchParams.get('ok'), /lost/);
  assert.equal(one('SELECT found FROM coverage_scores WHERE id = ?', lost).found, 'no');
  withBrand({ id: other, slug: 'score-other', name: 'Other Café' }, () => {
    assert.equal(score.estimate().pairs, 0);
    assert.equal(score.pullThrough().scored, 0);
    assert.throws(() => score.check(lost, { found: 'yes' }), /not in Vetto for this brand/);
  });
});
