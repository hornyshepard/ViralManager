// Signal → Coverage (lib/coverage.js, routes/coverage.js, 9 Dec 2026): what the press wrote, collected once a day from
// free sources, kept once, gated on the brand's name, checked by the person, with the share of voice. The network is
// never reached: every collect gets a stub fetch.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-coverage-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const coverage = await import('../lib/coverage.js');
const outreach = await import('../lib/outreach.js');
const measure = await import('../lib/measure.js');
const sch = await import('../lib/scheduler.js');
const { withBrand } = await import('../lib/brand-context.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

let server, base, cookie, other;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  other = Number(run(`INSERT INTO brands (slug, name) VALUES ('coverage-other', 'Other Café')`).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => {
  for (const t of ['coverage_items', 'coverage_counts', 'outreach_people', 'outreach_lists']) run(`DELETE FROM ${t}`);
  run(`DELETE FROM brand_settings WHERE key LIKE 'coverage_%' OR key = 'last_coverage_day'`);
});

const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };

// What the sources answer, by the URL asked.
const GDELT = { articles: [
  { url: 'https://www.example.pt/food/feedme-opens-in-lisbon?utm_source=x', title: 'FeedMe opens in Lisbon', seendate: '20261207T101500Z', domain: 'example.pt' },
  { url: 'https://news.example.com/apps/group-ordering', title: 'Five apps for group ordering', seendate: '20261206T080000Z', domain: 'news.example.com' },
] };
const NEWS = `<?xml version="1.0"?><rss><channel>
  <item><title>FeedMe opens in Lisbon - Example PT</title><link>https://news.google.com/rss/articles/CBMiabc?oc=5</link>
    <pubDate>Mon, 07 Dec 2026 10:20:00 GMT</pubDate><source url="https://www.example.pt">Example PT</source></item>
  <item><title>Why FeedMe&amp;#39;s split pay matters - Tech Daily</title><link>https://news.google.com/rss/articles/CBMidef?oc=5</link>
    <pubDate>Tue, 08 Dec 2026 09:00:00 GMT</pubDate><source url="https://techdaily.example">Tech Daily</source></item>
</channel></rss>`;
const ALERT = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom">
  <entry><title type="html">&lt;b&gt;FeedMe&lt;/b&gt; in the city guide</title>
    <link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://guide.example.org/feedme&amp;ct=ga"/>
    <published>2026-12-08T12:00:00Z</published><content type="html">The guide lists &lt;b&gt;FeedMe&lt;/b&gt;</content></entry>
</feed>`;
function stub({ failGdelt = false, gdelt429 = 0, gdelt429For = null } = {}) {
  const asked = [];
  let refused = 0;
  const fetchFn = async url => {
    asked.push(url);
    const u = String(url);
    if (u.startsWith('https://api.gdeltproject.org/')) {
      if (refused < gdelt429 || (gdelt429For && decodeURIComponent(u).includes(`"${gdelt429For}"`))) { refused += 1; return { ok: false, status: 429, json: async () => ({}), text: async () => '' }; }
      if (failGdelt) return { ok: false, status: 429, json: async () => ({}), text: async () => '' };
      const isOther = decodeURIComponent(u).includes('"Rival"');
      return { ok: true, status: 200, json: async () => (isOther ? { articles: [{ url: 'https://a.example/rival-1', title: 'Rival 1', domain: 'a.example' }, { url: 'https://a.example/rival-2', title: 'Rival 2', domain: 'a.example' }, { url: 'https://a.example/rival-3', title: 'Rival 3', domain: 'a.example' }, { url: 'https://a.example/rivalry', title: 'A rivalry in football', domain: 'a.example' }] } : GDELT) };
    }
    if (u.startsWith('https://news.google.com/')) {
      const isOther = decodeURIComponent(u).includes('"Rival"');
      return { ok: true, status: 200, text: async () => (isOther ? '<rss><channel></channel></rss>' : NEWS) };
    }
    if (u.startsWith('https://alerts.example.com/')) return { ok: true, status: 200, text: async () => ALERT };
    throw new Error(`unexpected fetch ${u}`);
  };
  return { asked, fetchFn, sleep: async () => {} };
}

test('the tables belong to a brand: brand_id, its index and its trigger', () => {
  for (const t of ['coverage_items', 'coverage_counts']) {
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`, `${t}_brand`), `index on ${t}`);
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`, `${t}_brand_required`), `trigger on ${t}`);
  }
});

test('feeds: Google News titles lose their outlet, Google Alerts links are unwrapped, URLs are made canonical', () => {
  const n = coverage.parseFeed(NEWS, 'google_news');
  assert.equal(n[0].title, 'FeedMe opens in Lisbon');
  assert.equal(n[0].outlet, 'example.pt');
  assert.equal(n[0].published_on, '2026-12-07');
  assert.equal(n[1].title, 'Why FeedMe\'s split pay matters');
  const a = coverage.parseFeed(ALERT, 'rss');
  assert.equal(a[0].url, 'https://guide.example.org/feedme');
  assert.equal(a[0].title, 'FeedMe in the city guide');
  assert.equal(coverage.canonical('https://www.example.pt/food/feedme-opens-in-lisbon/?utm_source=x&fbclid=1#top'), 'example.pt/food/feedme-opens-in-lisbon');
  assert.equal(coverage.canonical('https://m.example.pt/food/feedme-opens-in-lisbon'), 'example.pt/food/feedme-opens-in-lisbon');
  assert.ok(coverage.names({ title: 'Why FeedMe matters' }, ['FeedMe']));
  assert.ok(!coverage.names({ title: 'FeedMeals launches' }, ['FeedMe']), 'a whole word only');
});

test('collect: every source, kept once, gated on the name; a second collect adds nothing', async () => {
  coverage.saveSettings({ terms: ['FeedMe'], feeds: ['https://alerts.example.com/feeds/1'] });
  const s = stub();
  const r = await coverage.collect({ fetchFn: s.fetchFn, sleep: s.sleep, now: new Date('2026-12-09T09:00:00Z') });
  assert.deepEqual(r.errors, []);
  assert.equal(s.asked.length, 3, 'GDELT, Google News, the one alert feed');
  assert.match(decodeURIComponent(s.asked[0]), /query="FeedMe"&mode=artlist&format=json&timespan=7d&maxrecords=250/);
  assert.match(decodeURIComponent(s.asked[1]), /q="FeedMe" when:7d/);
  const items = all('SELECT * FROM coverage_items WHERE brand_id = 1 ORDER BY id');
  // GDELT 2 + News 2 (one is the same article at the same outlet: kept once) + the alert 1
  assert.equal(items.length, 4);
  assert.equal(r.new, 4);
  const unsure = items.filter(i => i.gate === 'unsure');
  assert.equal(unsure.length, 1, 'the group-ordering roundup does not name FeedMe in its title');
  assert.equal(unsure[0].outlet, 'news.example.com');
  assert.equal(r.unsure, 1);
  const again = await coverage.collect({ fetchFn: stub().fetchFn, sleep: s.sleep });
  assert.equal(again.new, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM coverage_items WHERE brand_id = 1').n, 4);
});

test('one source failing does not stop the others; its error is kept on the run', async () => {
  coverage.saveSettings({ terms: ['FeedMe'] });
  const r = await coverage.collect({ ...stub({ failGdelt: true }) });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /GDELT news: api\.gdeltproject\.org answered 429/);
  assert.equal(r.new, 2, 'the two Google News items');
  assert.match(coverage.settings().last_error, /429/);
});

test('GDELT answering 429 gets one more try after its window; each call is kept with its time', async () => {
  coverage.saveSettings({ terms: ['FeedMe'] });
  let slept = 0;
  const s = stub({ gdelt429: 1 });
  const r = await coverage.collect({ fetchFn: s.fetchFn, sleep: async ms => { slept += ms; } });
  assert.deepEqual(r.errors, []);
  assert.ok(slept >= 8000, 'waited past the 5-second window');
  const g = r.calls.find(c => c.source === 'gdelt');
  assert.equal(g.tries, 2);
  assert.equal(g.items, 2);
  assert.equal(r.calls.find(c => c.source === 'google_news').items, 2);
  assert.deepEqual(coverage.settings().last_calls.map(c => c.source), ['gdelt', 'google_news']);
  const page = await (await fetch(`${base}/coverage`, { headers: { cookie } })).text();
  assert.match(page, /GDELT news for FeedMe: 2 items, [\d.]+ s, on the second try/);
  assert.match(page, /Google News for FeedMe: 2 items/);
});

test('share of voice counts only the sources that answered for every name', async () => {
  coverage.saveSettings({ terms: ['FeedMe'], competitors: ['Rival'] });
  const r = await coverage.collect({ ...stub({ gdelt429For: 'Rival' }), now: new Date('2026-12-09T09:00:00Z') });
  assert.deepEqual(r.share_sources, ['google_news']);
  const sov = coverage.shareOfVoice();
  assert.equal(sov.rows.find(x => x.ours).n, 2, 'our Google News titles only, not our GDELT URLs');
  assert.equal(sov.rows.find(x => x.term === 'Rival').n, 0);
  assert.equal(r.calls.filter(c => c.source === 'gdelt' && c.term === 'Rival')[0].tries, 2);
  const page = await (await fetch(`${base}/coverage`, { headers: { cookie } })).text();
  assert.match(page, /from Google News, the sources that answered for every name/);
});

test('share of voice: the same search and the same gate for each competitor, ours ÷ all', async () => {
  coverage.saveSettings({ terms: ['FeedMe'], competitors: ['Rival'] });
  let slept = 0;
  const s = stub();
  await coverage.collect({ fetchFn: s.fetchFn, sleep: async ms => { slept += ms; }, now: new Date('2026-12-09T09:00:00Z') });
  assert.ok(slept >= 5000, 'GDELT is asked once every 5 seconds');
  const sov = coverage.shareOfVoice();
  const us = sov.rows.find(r => r.ours), rival = sov.rows.find(r => r.term === 'Rival');
  assert.equal(us.n, 3, 'the items that name us: 1 GDELT URL + 2 Google News titles; the roundup that does not is left out');
  assert.equal(rival.n, 3, 'the same gate for the competitor: "A rivalry in football" is left out');
  assert.equal(sov.share, 50);
  // the Rival's articles are counted, not kept on our list
  assert.equal(one(`SELECT COUNT(*) AS n FROM coverage_items WHERE brand_id = 1 AND url LIKE '%rival%'`).n, 0);
});

test('the person checks: no keeps it out of the mentions, yes counts an unsure one', async () => {
  coverage.saveSettings({ terms: ['FeedMe'] });
  await coverage.collect({ ...stub(), now: new Date('2026-12-09T09:00:00Z') });
  const now = new Date('2026-12-09T12:00:00Z');
  const before1 = coverage.list({ now }).counts;
  assert.equal(before1.to_check, 1);
  const u = one(`SELECT id FROM coverage_items WHERE brand_id = 1 AND gate = 'unsure'`).id;
  assert.equal(coverage.check(u, { keep: 'yes' }).mention, true);
  const named = one(`SELECT id FROM coverage_items WHERE brand_id = 1 AND gate = 'named' ORDER BY id LIMIT 1`).id;
  assert.equal(coverage.check(named, { keep: 'no', note: 'a different FeedMe' }).mention, false);
  const after1 = coverage.list({ now }).counts;
  assert.equal(after1.to_check, 0);
  assert.equal(after1.mentions, before1.mentions);
  assert.equal(after1.not_about_us, 1);
  assert.throws(() => coverage.check(u, { keep: 'maybe' }), /keep: yes/);
});

test('what is searched: limits, https public feeds only, the brand name by default', () => {
  assert.deepEqual(coverage.settings().terms, ['FeedMe']);
  assert.throws(() => coverage.saveSettings({ competitors: ['a1', 'b2', 'c3', 'd4', 'e5'] }), /at most 4/);
  assert.throws(() => coverage.saveSettings({ feeds: ['http://alerts.example.com/x'] }), /https/);
  assert.throws(() => coverage.saveSettings({ feeds: ['https://localhost/x'] }), /not a public feed host/);
  assert.throws(() => coverage.saveSettings({ feeds: ['https://169.254.169.254/latest'] }), /not a public feed host/);
  assert.throws(() => coverage.saveSettings({ terms: ['x'] }), /2 to 60/);
  assert.deepEqual(coverage.saveSettings({ terms: 'FeedMe\nFeed Me\n' }).terms, ['FeedMe', 'Feed Me']);
});

test('it collects while an outreach list is open, or when turned on; the measuring week reads it', async () => {
  const now = new Date('2026-12-09T12:00:00Z');
  assert.equal(coverage.due(), false);
  assert.equal(measure.week({ now }).rows.find(r => r.key === 'coverage'), undefined, 'no row for a brand that does not collect');
  outreach.ensureFor(1);
  assert.equal(coverage.due(), true);
  assert.equal(measure.week({ now }).rows.find(r => r.key === 'coverage').state, 'red', 'nothing collected this week');
  await coverage.collect({ ...stub(), now: new Date('2026-12-08T09:00:00Z') });
  const row = measure.week({ now }).rows.find(r => r.key === 'coverage');
  assert.equal(row.state, 'orange', 'one item waits for a yes or no');
  assert.equal(row.href, '/coverage');
  run(`UPDATE coverage_items SET checked = 'yes' WHERE brand_id = 1 AND gate = 'unsure'`);
  assert.equal(measure.week({ now }).rows.find(r => r.key === 'coverage').state, 'green');
  run('DELETE FROM outreach_lists');
  coverage.saveSettings({ on: true });
  assert.equal(coverage.due(), true);
});

test('the scheduler collects once a day for a brand that collects', async () => {
  outreach.ensureFor(1);
  const s = stub();
  const jobs = [];
  const deps = { coverage: { fetchFn: s.fetchFn, sleep: s.sleep }, onCoverage: j => jobs.push(j), onDaily: () => {}, dailyBuild: async () => ({}), learning: {}, trendFetch: async () => { throw new Error('no'); } };
  await sch.tick(new Date('2026-12-09T09:00:00Z'), deps);
  await Promise.all(jobs);
  assert.equal(jobs.length, 1);
  assert.equal(one('SELECT COUNT(*) AS n FROM coverage_items WHERE brand_id = 1').n, 3, 'GDELT 2 + Google News 2, one of them the same article');
  await sch.tick(new Date('2026-12-09T15:00:00Z'), deps);
  assert.equal(jobs.length, 1, 'not twice the same day');
});

test('the page, the paste, the settings and the check; another brand sees none of it', async () => {
  let r = await post('/coverage/settings', { terms: 'FeedMe', competitors: 'Rival', feeds: '' });
  assert.equal(r.status, 302);
  assert.match(msg(r), /Saved/);
  r = await post('/coverage', { url: 'https://magazine.example/feedme-review', title: 'We tried FeedMe', outlet: 'Magazine' });
  assert.match(msg(r), /Added We tried FeedMe/);
  r = await post('/coverage', { url: 'https://magazine.example/feedme-review/?utm_campaign=x' });
  assert.match(msg(r), /already on the coverage list/);
  r = await post('/coverage', { url: 'javascript:alert(1)' });
  assert.match(msg(r), /http or https/);
  const id = one(`SELECT id FROM coverage_items WHERE brand_id = 1`).id;
  r = await post(`/coverage/items/${id}`, { keep: 'no', show: 'all' });
  assert.match(msg(r), /not about us/);
  const page = await (await fetch(`${base}/coverage?show=off`, { headers: { cookie } })).text();
  assert.match(page, /We tried FeedMe/);
  assert.match(page, /Rival/);
  assert.match(page, /not searched/);
  withBrand({ id: other, slug: 'coverage-other', name: 'Other Café' }, () => {
    assert.equal(coverage.list().items.length, 0);
    assert.deepEqual(coverage.settings().terms, ['Other Café']);
    assert.throws(() => coverage.check(id, { keep: 'yes' }), /not on the coverage list of this brand/);
  });
});

