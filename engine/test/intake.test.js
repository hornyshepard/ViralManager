// The intake that adapts (phase 3, PR E; lib/intake.js, lib/onboarding.js, routes/onboarding.js, POST /api/v1/brands):
// the questions branch, Vetto proposes the goal, the two caps and the ways of working with their reasons, the kit fills
// itself so a new brand can produce at once, the scan starts from an Instagram alone, and an owner answers again.
// The two roads of the plan's proof: a Lisbon café through the page, a B2B brand through the API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-intake-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const onb = await import('../lib/onboarding.js');
const intake = await import('../lib/intake.js');
const goals = await import('../lib/goals.js');
const spend = await import('../lib/spend.js');
const scans = await import('../lib/brand-scan.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const { promptMissing } = await import('../lib/brand-kit.js');
const { setPassword } = await import('../lib/auth.js');
const decisions = await import('../lib/decisions.js');

let server, base;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const post = (p, who, body) => fetch(base + p, { method: 'POST', headers: { ...who, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
const get = (p, who) => fetch(base + p, { headers: { ...who, Accept: 'text/html' }, redirect: 'manual' });
async function owner(name, slug) {
  const brand = Number(run('INSERT INTO brands (slug, name) VALUES (?, ?)', slug, name).lastInsertRowid);
  const id = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'member', ?, CURRENT_TIMESTAMP)`, `Owner of ${name}`, `tok-${slug}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', id, brand, 'owner', `m-${slug}`);
  await setPassword(id, 'test-password-only');
  return { brand, id };
}

const CAFE = {
  sell: { pick: ['product'], text: 'Specialty coffee and pastéis, roasted in Alfama' },
  payer: { pick: ['people'] },
  have: { pick: ['social', 'shop'], accounts: 'instagram.com/cafe.alfama' },
  goals: { pick: ['customers'] },
  market: { pick: ['other'], text: 'Lisbon, Portugal' },
  lang: { pick: ['local'] },
  deal: { pick: ['call'] },          // not asked: people pay, not businesses
  visit: { pick: ['walkin'] },
  ads: { pick: ['small'] },
  time: { pick: ['hour'] },
};
const B2B = {
  sell: { pick: ['service'], text: 'Compliance audits for fintechs' },
  payer: { pick: ['business'] },
  have: { pick: ['website'], text: 'auditly.example' },
  goals: { pick: ['leads'] },
  market: { pick: ['NL'] },
  lang: { pick: ['en'] },
  deal: { pick: ['call'] },
  visit: { pick: ['walkin'] },       // not asked: no place people come to
  channels: { pick: ['linkedin'] },
};

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { scans.setRunner(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the questions branch: the first ones to everyone, then only what the road needs; an answer not asked is not kept', () => {
  const first = onb.QUESTIONS.filter(q => q.road).map(q => q.key);
  assert.deepEqual(first, ['sell', 'payer', 'have', 'goals', 'market', 'lang']);
  const cafe = onb.answers(CAFE);
  assert.ok(!('deal' in cafe), 'people pay the café: "how does a business start" is not asked');
  assert.deepEqual(cafe.visit.pick, ['walkin'], 'a place people come to: how they buy is asked');
  assert.ok(cafe.ads, 'more customers: the ads question is asked');
  const b2b = onb.answers(B2B);
  assert.deepEqual(b2b.deal.pick, ['call']);
  assert.ok(!('visit' in b2b) && !('ads' in b2b), 'no place, and leads alone without money asked… ads only on the roads that buy');
});

test('the market comes from the answers: country, city, currency, locale and language, nothing guessed', () => {
  const m = intake.marketOf(onb.answers(CAFE));
  assert.deepEqual({ ...m }, { country: 'PT', country_name: 'Portugal', place: 'Lisbon', currency: 'EUR', locale: 'pt-PT', language: 'pt', missing: [] });
  const nl = intake.marketOf(onb.answers(B2B));
  assert.equal(nl.country_name, 'the Netherlands');
  assert.equal(nl.language, 'en', 'English picked over Dutch');
  const unknown = intake.marketOf(onb.answers({ market: { pick: ['other'], text: 'somewhere nice' } }));
  assert.deepEqual(unknown.missing, ['country', 'currency', 'language'], 'a place Vetto cannot name is said, not guessed');
  assert.equal(intake.categoryOf(onb.answers(CAFE)), 'Specialty coffee and pastéis');
});

test('Vetto proposes the number, where it starts, the target, the day and both caps, each with why, and 1-3 ways', () => {
  const p = intake.proposal(onb.answers(CAFE), { today: '2026-12-07' });
  assert.equal(p.goal.label, 'orders a week');
  assert.equal(p.goal.baseline, null, 'the starting point is unknown, and said so');
  assert.equal(p.goal.until, '2027-03-07');
  assert.deepEqual(p.caps, { monthly_usd: 100, ads_usd: 150 });
  for (const k of ['metric', 'baseline', 'target', 'until', 'monthly', 'ads']) assert.ok(p.why[k], `a reason for ${k}`);
  assert.deepEqual(p.ways.map(w => w.key), ['local', 'campaign_90', 'format_test']);
  assert.ok(p.ways.every(w => w.label && w.why && w.line));
  const q = intake.proposal(onb.answers(B2B), { today: '2026-12-07' });
  assert.equal(q.goal.label, 'leads a month');
  assert.equal(q.caps.ads_usd, 0, 'no ads asked: no ads cap but 0');
  assert.deepEqual(q.ways.map(w => w.key), ['format_test', 'outreach']);
  assert.ok(intake.proposal(onb.answers({ goals: { pick: ['downloads'] } })).goal.metric === 'downloads');
});

test('the café, through the page: the proposal, then the goal, caps and way confirmed; the kit is whole', async () => {
  const { brand, id } = await owner('Café Alfama', 'cafe-alfama');
  run('UPDATE users SET onboarded_at = CURRENT_TIMESTAMP WHERE id = ?', id);
  const who = await login(id);
  const pr = await (await post('/onboarding/proposal', who, { answers: CAFE })).json();
  assert.equal(pr.goal.label, 'orders a week');
  assert.equal(pr.market.currency, 'EUR');
  const r = await post('/onboarding/brand', who, { name: 'Café Alfama', answers: CAFE,
    goal: { ...pr.goal, baseline: 12, target: 40 }, caps: { monthly_usd: 80, ads_usd: 150 }, way: 'local', words: 'Yes to all three' });
  assert.equal(r.status, 200, await r.clone().text());
  const g = goals.main(brand);
  assert.equal(g.source, 'intake');
  assert.equal(g.label, 'orders a week');
  assert.equal(g.baseline, 12, 'the starting point the person typed');
  assert.equal(g.target, 40);
  assert.equal(spend.limits(brand).cap, 80);
  assert.equal(spend.adsCap(brand), 150);
  assert.equal(intake.wayOf(brand).key, 'local');
  const log = decisions.listDecisions({ brand }).filter(x => ['intake', 'caps', 'way'].includes(x.kind));
  assert.equal(log.length, 3, 'the goal, the caps and the way are three decisions');
  assert.ok(log.every(x => x.words === 'Yes to all three' && x.said_in === 'page'), JSON.stringify(log));
  assert.equal(log.find(x => x.kind === 'caps').what, 'caps confirmed: 80 USD a month, 150 USD for ads');
  const ctx = getBrandContext(brand);
  assert.deepEqual(promptMissing(ctx), [], 'the kit is whole: a production can start');
  assert.equal(ctx.market.language, 'pt', 'Vetto writes in the brand\'s language');
  assert.equal(ctx.words.category, 'Specialty coffee and pastéis');
});

test('the B2B brand, through the API: the same proposal, then the brand with its goal, caps and way', async () => {
  const { id } = await owner('Parent Co', 'parent-co');
  const H = { authorization: 'Bearer m-parent-co', 'content-type': 'application/json' };
  const qs = await (await fetch(`${base}/api/v1/questions`, { headers: H })).json();
  const list = (qs.data || qs).questions;
  assert.deepEqual(list.find(q => q.key === 'deal').asked_only_when, [{ question: 'payer', picked_any_of: ['business', 'both'] }]);
  assert.ok(list.find(q => q.key === 'sell').first);
  const pr = await (await fetch(`${base}/api/v1/questions/proposal`, { method: 'POST', headers: H, body: JSON.stringify({ answers: B2B }) })).json();
  const p = pr.data || pr;
  assert.equal(p.goal.label, 'leads a month');
  // the goal, the caps and the way are the person's decisions: without their words, nothing is made
  const unsaid = await fetch(`${base}/api/v1/brands`, { method: 'POST', headers: H,
    body: JSON.stringify({ name: 'Auditly', answers: B2B, goal: p.goal, caps: { monthly_usd: 50, ads_usd: 0 }, way: 'outreach', words: { goal: 'Yes, leads it is' } }) });
  assert.equal(unsaid.status, 400);
  assert.match((await unsaid.json()).error, /words: the caps, the way are decisions/);
  const made = await (await fetch(`${base}/api/v1/brands`, { method: 'POST', headers: H,
    body: JSON.stringify({ name: 'Auditly', answers: B2B, goal: p.goal, caps: { monthly_usd: 50, ads_usd: 0 }, way: 'outreach',
      words: { goal: 'Yes, leads it is', caps: 'Fifty a month, no ads yet', way: 'Outreach, go' } }) })).json();
  const d = made.data || made;
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.equal(d.goal.label, 'leads a month');
  assert.equal(d.brand_cap_usd, 10, 'a key outside the team never makes a brand above its own cap');
  assert.equal(d.ads_cap_usd, 0);
  assert.equal(d.way.key, 'outreach');
  assert.deepEqual(d.skipped, []);
  const ctx = getBrandContext(d.brand.id);
  assert.deepEqual(promptMissing(ctx), []);
  assert.equal(ctx.market.country, 'NL');
  assert.equal(ctx.identity.site, 'auditly.example');
  assert.ok(id);
  // the decision log: the goal, the caps (with the amounts) and the way, each with the person's own words, from the API
  const log = decisions.listDecisions({ brand: d.brand.id });
  const of = kind => log.find(x => x.kind === kind);
  assert.equal(of('intake').about, 'goal');
  assert.equal(of('intake').words, 'Yes, leads it is');
  assert.deepEqual([of('caps').what, of('caps').words], ['caps confirmed: 10 USD a month, 0 USD for ads', 'Fifty a month, no ads yet']);
  assert.deepEqual([of('way').subject.id, of('way').words], ['outreach', 'Outreach, go']);
  assert.ok(log.filter(x => ['intake', 'caps', 'way'].includes(x.kind)).every(x => x.said_in === 'api' && x.who?.name === 'Owner of Parent Co'));
  // a way not proposed is said, not saved
  const bad = await (await fetch(`${base}/api/v1/brands`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'Auditly 2', answers: B2B, way: 'local', words: 'Local' }) })).json();
  assert.match((bad.data || bad).skipped[0], /way: not one of/);
});

test('an Instagram alone is enough to scan: no website, the accounts part runs', async () => {
  const { brand } = await owner('Only Insta', 'only-insta');
  let got = null;
  scans.setRunner(async (input, opts) => { got = { input, opts }; return { target: { kind: 'accounts' }, evidence: [], unknowns: [], sources: [], discovered: { socials: opts.handles }, credits: {} }; });
  const s = await scans.start(brand, { link: '', handles: 'instagram.com/only.insta' });
  await scans.settled(s.id);
  assert.equal(got.input, '');
  assert.deepEqual(got.opts.handles, { instagram: 'only.insta' });
  await assert.rejects(scans.start(brand, { link: '', handles: '' }), /Give the brand's website/, 'nothing at all is still refused');
  // and REM itself: a target of accounts runs the areas that need no website (offline: the ad libraries and accounts only)
  const rem = await import('../vendor/rem/rem.js');
  const b = await rem.reverseEngineer('', { handles: { instagram: 'only.insta' }, brandName: 'Only Insta', maxCredits: 0, only: ['paid', 'social'] });
  assert.equal(b.target.kind, 'accounts');
  assert.ok(b.unknowns.some(u => u.channel === 'organic_instagram' && /only\.insta/.test(u.manualCheck)));
  assert.equal(b.sources.find(x => x.source === 'website')?.status, 'skipped', 'no website part');
});

test('an owner answers again, with today\'s answers filled in; the new goal joins, nothing found is lost', async () => {
  const { brand, id } = await owner('Again Co', 'again-co');
  run('UPDATE users SET onboarded_at = CURRENT_TIMESTAMP WHERE id = ?', id);
  run('UPDATE brands SET onboarded_at = CURRENT_TIMESTAMP WHERE id = ?', brand);
  run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'answers', ?), (?, 'found', '{"scan":1,"off":{}}')`, brand, JSON.stringify({ sell: { pick: ['service'], text: 'Bike repair' } }), brand);
  const who = await login(id);
  assert.equal((await get('/onboarding/brand', who)).headers.get('location'), '/light', 'set up: not sent back by itself');
  const page = await (await get('/onboarding/brand?again=1', who)).text();
  const data = JSON.parse(/<script type="application\/json" id="onb-data">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.equal(data.again, true);
  assert.equal(data.answers.sell.text, 'Bike repair', 'today\'s answers are filled in');
  assert.equal((await post('/onboarding/brand', who, { name: 'Again Co', answers: CAFE })).status, 409, 'without again, a set-up brand is not set up twice');
  const pr = intake.proposal(onb.answers(CAFE));
  const r = await post('/onboarding/brand', who, { name: 'Again Co', answers: CAFE, goal: pr.goal, caps: pr.caps, way: 'format_test', again: true });
  assert.equal(r.status, 200);
  assert.equal(goals.main(brand).source, 'intake');
  assert.equal(onb.brandSetting(brand, 'found'), '{"scan":1,"off":{}}', 'what the last scan found is kept');
  assert.equal(JSON.parse(onb.brandSetting(brand, 'answers')).sell.text, CAFE.sell.text);
  // an editor never answers again for the owner
  const ed = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ed', 'member', 'tok-ed-again', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', ed, brand, 'editor');
  await setPassword(ed, 'test-password-only');
  const edw = await login(ed);
  assert.equal((await post('/onboarding/brand', edw, { name: 'Again Co', answers: CAFE, again: true })).status, 403);
  assert.ok(one('SELECT id FROM brands WHERE id = ?', brand));
});
