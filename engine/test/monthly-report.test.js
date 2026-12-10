// Signal → Report (lib/monthly-report.js, routes/report.js, 10 Dec 2026): one month of a brand on one page, read from
// what the other parts keep. Free, read-only; a number Vetto does not have is "not known", never 0.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-report-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const report = await import('../lib/monthly-report.js');
const goals = await import('../lib/goals.js');
const outreach = await import('../lib/outreach.js');
const decisions = await import('../lib/decisions.js');
await import('../lib/strategies.js');
await import('../lib/post-records.js');
const { withBrand } = await import('../lib/brand-context.js');
const { createApp } = await import('../server.js');
const { run } = await import('../lib/db.js');

const KEY = 'report-test-key';
const NOW = new Date('2026-12-10T12:00:00Z');
let server, base, cookie;

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
  goals.add({ name: 'Sign-ups by spring', metric: 'sign-ups', baseline: 0, target: 300, by: '2027-03-31', from: '2026-11-01' }, { brandId: 1, isMain: true });
  // November: two posts (one with its link and 1,200 views), a mention, a person written to, a picked and a vetoed idea, two decisions
  run(`INSERT INTO posts (brand_id, kind, production_id, platform, url, posted_at) VALUES (1, 'hand', 501, 'tiktok', 'https://www.tiktok.com/@shop/video/1', '2026-11-05 10:00:00')`);
  run(`INSERT INTO posts (brand_id, kind, production_id, platform, posted_at) VALUES (1, 'hand', 502, 'instagram', '2026-11-20 10:00:00')`);
  run(`INSERT INTO posts (brand_id, kind, production_id, platform, url, posted_at) VALUES (1, 'hand', 503, 'tiktok', 'https://www.tiktok.com/@shop/video/3', '2026-12-02 10:00:00')`);
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views) VALUES (1, 501, 'tiktok', 900), (1, 501, 'tiktok', 1200)`);
  run(`INSERT INTO coverage_items (brand_id, url, canonical, title, outlet, published_on, source, gate) VALUES (1, 'https://news.example/a', 'news.example/a', 'The shop opens', 'News', '2026-11-12', 'pasted', 'named')`);
  const l = outreach.create({ name: 'Launch week', messages: ['Opens 7 March in Lisbon'] }, 1, 1);
  const p = outreach.addPerson(l.id, { name: 'Ana', outlet: 'News' }, 1, 1);
  run(`UPDATE outreach_people SET state = 'covered', written_on = '2026-11-10', updated_at = '2026-11-12 09:00:00' WHERE id = ?`, p.id);
  run(`INSERT INTO strategy_ideas (brand_id, kind, title, decision, reason, decided_at) VALUES (1, 'pr', 'An open day', 'picked', NULL, '2026-11-08 10:00:00'),
    (1, 'content', 'A week of shorts', 'vetoed', 'We tried shorts', '2026-11-09 10:00:00'), (1, 'ads', 'Spark ads', 'open', NULL, NULL)`);
  withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, () => {
    decisions.record({ about: 'proposal', kind: 'strategy_idea', subject: { type: 'strategy_idea', id: 1 }, what: 'PR idea: An open day', verdict: 'yes', words: 'yes, the open day', at: '2026-11-08T10:00:00Z', brandId: 1 });
    decisions.record({ about: 'proposal', kind: 'strategy_idea', subject: { type: 'strategy_idea', id: 2 }, what: 'Content idea: A week of shorts', verdict: 'no', reason: 'We tried shorts', at: '2026-11-09T10:00:00Z', brandId: 1 });
    decisions.record({ about: 'proposal', kind: 'strategy_idea', subject: { type: 'strategy_idea', id: 3 }, what: 'Something in December', verdict: 'yes', at: '2026-12-03T10:00:00Z', brandId: 1 });
  });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const nov = () => withBrand({ id: 1, slug: 'feedme', name: 'FeedMe' }, () => report.report({ month: '2026-11', now: NOW }));

test('the period: a month and its days, the month before and after, never a month to come', () => {
  const p = report.period('2026-11', NOW);
  assert.deepEqual([p.from, p.until, p.next_from, p.partial, p.prev, p.next], ['2026-11-01', '2026-11-30', '2026-12-01', false, '2026-10', '2026-12']);
  const d = report.period('2026-12', NOW);
  assert.equal(d.partial, true);
  assert.equal(d.next, null, 'no link to a month that has not started');
  assert.equal(report.period('nonsense', NOW).key, '2026-12', 'a bad month is this month');
  assert.equal(report.period('2027-02', NOW).until, '2027-02-28');
});

test('one month only: its posts, views, mentions, outreach, strategies and decisions', async () => {
  const r = await nov();
  assert.equal(r.work.posts, 2, 'the December post is not in November');
  assert.equal(r.work.linked, 1);
  assert.equal(r.work.measured, 1);
  assert.equal(r.work.views, 1200, 'a post counts its highest views once');
  assert.equal(r.work.top[0].url, 'https://www.tiktok.com/@shop/video/1');
  assert.equal(r.earned.mentions, 1);
  assert.equal(r.earned.pull_through, null, 'nothing scored: not a 0%');
  assert.deepEqual(r.earned.outreach, { lists: 1, written: 1, covered: 1 });
  assert.deepEqual(r.strategies.picked.map(s => s.title), ['An open day']);
  assert.deepEqual(r.strategies.vetoed, [{ kind: 'content', title: 'A week of shorts', reason: 'We tried shorts' }]);
  assert.equal(r.strategies.open, 1);
  assert.equal(r.decisions.yes, 1);
  assert.equal(r.decisions.no, 1);
  assert.equal(r.decisions.list.find(d => d.verdict === 'yes').words, 'yes, the open day');
  assert.equal(r.goals[0].name, 'Sign-ups by spring');
  assert.equal(r.next, undefined, 'a month that is over has no next step');
  assert.equal(r.money.spent_usd, 0);
});

test('the headline and the text say the main goal first, and a number not known as such', async () => {
  const r = await nov();
  assert.match(r.headline, /^November 2026: Sign-ups by spring, (no number yet, target 300|[0-9.,]+ of 300)/);
  assert.match(r.headline, /2 posts, 1 mention in the press\.$/);
  const t = report.text(r);
  assert.match(t, /monthly report, November 2026\n/);
  assert.match(t, /- 2 posts, 1 with their link, 1 with numbers, 1,200 views/);
  assert.match(t, /- Vetoed: A week of shorts \(We tried shorts\)/);
  assert.match(t, /- 2026-11-08 Yes to PR idea: An open day: "yes, the open day"/);
  assert.doesNotMatch(t, /Something in December/);
});

test('another brand sees none of it', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('report-other', 'Other Shop')`).lastInsertRowid);
  const r = await withBrand({ id: other, slug: 'report-other', name: 'Other Shop' }, () => report.report({ month: '2026-11', now: NOW }));
  assert.equal(r.work.posts, 0);
  assert.equal(r.earned.mentions, 0);
  assert.equal(r.decisions.yes + r.decisions.no, 0);
  assert.equal(r.goals.length, 0);
  assert.match(r.headline, /no goal set yet/);
});

test('the page, its text version and the API', async () => {
  const page = await (await fetch(`${base}/report?month=2026-11`, { headers: { cookie } })).text();
  assert.match(page, /Report, November 2026/);
  assert.match(page, /href="\/report\?month=2026-10"/);
  assert.match(page, /href="\/report\?month=2026-12"/);
  assert.match(page, /We tried shorts/);
  assert.match(page, /<textarea readonly/);
  const txt = await fetch(`${base}/report.txt?month=2026-11`, { headers: { cookie } });
  assert.match(txt.headers.get('content-type'), /text\/plain/);
  assert.match(await txt.text(), /PRESS AND OUTREACH/);
  const api = await (await fetch(`${base}/api/v1/report?month=2026-11`, { headers: { authorization: `Bearer ${KEY}` } })).json();
  assert.equal(api.report.work.posts, 2);
  assert.match(api.text, /^FeedMe: monthly report, November 2026/);
  const plain = await (await fetch(`${base}/api/v1/report?month=2026-11&format=text`, { headers: { authorization: `Bearer ${KEY}` } })).text();
  assert.equal(plain, api.text);
});
