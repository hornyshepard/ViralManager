// The intake, the same on the page and through the API / MCP (round 1 of the phase 6 test set, case C02; the team's
// decision of 9 Dec 2026): at most 8 questions shown, the rest behind "More questions"; a click on "Yes, confirm" is the
// person's yes, kept with who, when and the button's text; the MCP passes the person's words with said_by "person" and
// the request id. The same answers make the same rows both ways: the goal, the caps, the way and three decisions.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-intake-parity-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const onb = await import('../lib/onboarding.js');
const intake = await import('../lib/intake.js');
const goals = await import('../lib/goals.js');
const spend = await import('../lib/spend.js');
const decisions = await import('../lib/decisions.js');
const steps = await import('../lib/steps.js');
const { setPassword } = await import('../lib/auth.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const post = (p, who, body) => fetch(base + p, { method: 'POST', headers: { ...who, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
// a team member (an admin: no key cap, as the team's key in round 1) who owns a brand of their own
async function person(name, slug) {
  const brand = Number(run('INSERT INTO brands (slug, name) VALUES (?, ?)', slug, name).lastInsertRowid);
  const id = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES (?, 'admin', ?, CURRENT_TIMESTAMP)`, `Owner of ${name}`, `tok-${slug}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', id, brand, 'owner', `m-${slug}`);
  await setPassword(id, 'test-password-only');
  return { brand, id };
}

// Case C02: "I run a small bike repair shop in Utrecht and I want more bookings."
const BIKES = {
  sell: { pick: ['service'], text: 'I run a small bike repair shop in Utrecht and I want more bookings.' },
  payer: { pick: ['people'] },
  have: { pick: ['shop'] },
  goals: { pick: ['customers'] },
  market: { pick: ['NL'], text: 'Utrecht' },
  lang: { pick: ['local'] },
  visit: { pick: ['walkin', 'phone'] },
  ads: { pick: ['small'] },
};

test('at most 8 questions are shown: the 8 that change the plan most; the rest are optional, behind "More questions"', async () => {
  assert.equal(onb.SHOWN_MAX, 8);
  // before any answer, and for the bike shop: never more than 8 first
  for (const a of [{}, BIKES, { payer: { pick: ['both'] }, have: { pick: ['shop'] }, goals: { pick: ['customers'] } }]) {
    const { first, more } = onb.firstQuestions(a);
    assert.ok(first.length <= 8, JSON.stringify(first));
    assert.ok(more.length > 0, 'the rest wait behind "More questions"');
    for (const k of ['sell', 'payer', 'have', 'goals', 'market', 'lang']) assert.ok(first.includes(k), `${k}: a question that splits the paths is always shown`);
  }
  // the bike shop: the six that split the paths, how people buy and ads; the time a week waits
  assert.deepEqual(onb.firstQuestions(BIKES).first, ['sell', 'payer', 'have', 'goals', 'market', 'lang', 'visit', 'ads']);
  assert.ok(onb.firstQuestions(BIKES).more.includes('time'));
  // a road with all three of its own questions: how a business starts and ads change the proposal; how people buy waits
  const both = onb.firstQuestions({ payer: { pick: ['both'] }, have: { pick: ['shop'] }, goals: { pick: ['customers'] } });
  assert.deepEqual(both.first, ['sell', 'payer', 'have', 'goals', 'market', 'lang', 'deal', 'ads']);
  assert.equal(both.more[0], 'visit');
  // an answer behind "More questions" is still kept when given
  assert.deepEqual(onb.answers({ ...BIKES, time: { pick: ['hour'] } }).time, { pick: ['hour'], text: '' });

  // the page and the API say the same rule
  const { id } = await person('Rule Co', 'rule-co');
  const page = await (await fetch(`${base}/onboarding/brand.json`, { headers: { ...(await login(id)), Accept: 'application/json' } })).json();
  assert.equal(page.shownMax, 8);
  assert.ok(page.questions.every(q => q.rank > 0));
  const qsd = await (await fetch(`${base}/api/v1/questions`, { headers: { authorization: 'Bearer m-rule-co' } })).json();
  assert.equal(qsd.shown_max, 8);
  assert.match(qsd.note, /ask at most 8: those with the lowest rank/);
  const rank = Object.fromEntries(qsd.questions.map(q => [q.key, q.rank]));
  assert.deepEqual(Object.fromEntries(page.questions.map(q => [q.key, q.rank])), rank);
  assert.ok(rank.visit < rank.time && rank.ads < rank.visit && rank.lang < rank.deal);
});

test('the same intake through the page and through the MCP saves the same goal, caps, way and decisions with words', async () => {
  const P = await person('Spaak P', 'spaak-p'), M = await person('Spaak M', 'spaak-m');
  const pr = intake.proposal(onb.answers(BIKES));
  const goal = { ...pr.goal, baseline: 12, target: 30, until: '2027-03-09' };
  const caps = { monthly_usd: 100, ads_usd: 150 };

  // P: the page. The person writes nothing: two clicks on "Yes, confirm" (the goal and caps, then the way)
  const who = await login(P.id);
  const planAt = new Date(Date.now() - 60000).toISOString();
  const r = await post('/onboarding/brand', who, { name: 'Spaak P', answers: BIKES, goal, caps, way: 'local',
    yes: { goal: { button: 'Yes, confirm', at: planAt }, caps: { button: 'Yes, confirm', at: planAt }, way: { button: 'Yes, confirm' } } });
  assert.equal(r.status, 200, await r.clone().text());
  const pRequest = r.headers.get('x-vetto-request');

  // M: the MCP (POST /api/v1/brands), the person's own words passed on with said_by "person"
  const words = 'Yes: we do about 12 a week now, 30 by 9 March is fine, caps 100 and 150 are fine, start with 4 weeks local.';
  const res = await fetch(`${base}/api/v1/brands`, { method: 'POST', headers: { authorization: 'Bearer m-spaak-m', 'content-type': 'application/json', 'x-vetto-client': 'mcp' },
    body: JSON.stringify({ name: 'Spaak M', answers: BIKES, goal, caps, way: 'local', words, said_by: 'person' }) });
  const made = await res.json();
  assert.equal(made.ok, true, JSON.stringify(made));
  const mRequest = res.headers.get('x-vetto-request'), mBrand = made.brand.id;
  assert.ok(made.next_step, 'one next step');

  // the same values
  const pg = goals.main(P.brand), mg = goals.main(mBrand);
  const goalOf = g => ({ label: g.label, metric: g.metric, baseline: g.baseline, target: g.target, until: g.until, source: g.source });
  assert.deepEqual(goalOf(pg), goalOf(mg));
  assert.deepEqual(goalOf(pg), { label: 'orders a week', metric: 'custom', baseline: 12, target: 30, until: '2027-03-09', source: 'intake' });
  assert.deepEqual([spend.limits(P.brand).cap, spend.adsCap(P.brand)], [100, 150]);
  assert.deepEqual([spend.limits(mBrand).cap, spend.adsCap(mBrand)], [100, 150]);
  assert.equal(intake.wayOf(P.brand).key, 'local');
  assert.equal(intake.wayOf(mBrand).key, 'local');

  // the same decisions: three yeses, each with the person's words, whose they are, who and the request
  const rows = brand => decisions.listDecisions({ brand }).filter(x => ['intake', 'caps', 'way'].includes(x.kind))
    .sort((a, b) => a.kind.localeCompare(b.kind));
  const p = rows(P.brand), m = rows(mBrand);
  assert.equal(p.length, 3);
  assert.equal(m.length, 3);
  const shape = x => ({ about: x.about, kind: x.kind, subject: x.subject.type, what: x.what, verdict: x.verdict, words_by: x.words_by, has_words: Boolean(x.words), words_note: x.words_note });
  assert.deepEqual(p.map(shape), m.map(shape), 'the same rows both ways');
  for (const x of [...p, ...m]) {
    assert.equal(x.words_by, 'person', `${x.kind}: the person's words`);
    assert.equal(x.words_note, null, 'never "words: not a person\'s"');
    assert.ok(x.request, `${x.kind}: the request id`);
  }
  assert.ok(p.every(x => x.who?.id === P.id && x.said_in === 'page' && x.written_by === 'person' && x.request === pRequest));
  assert.ok(m.every(x => x.who?.id === M.id && x.said_in === 'chat' && x.words === words && x.request === mRequest));
  assert.ok(m.every(x => /passing on the person's own words/.test(x.by)));
  // the page's words: the button's text and what it confirmed; the time of the click
  const of = kind => p.find(x => x.kind === kind);
  assert.equal(of('intake').words, 'Yes, confirm: orders a week 12 → 30 by 9 Mar 2027');
  assert.equal(of('caps').words, 'Yes, confirm: 100 USD a month for content, 150 USD for ads');
  assert.equal(of('way').words, 'Yes, confirm: 4 weeks local');
  assert.equal(of('intake').at, planAt);
  assert.equal(of('caps').at, planAt);

  // the MCP's step is the new brand's, not the key's brand's (C02: it was logged in the parent brand)
  assert.ok(steps.byRequest(mBrand, mRequest), 'the step is in the new brand\'s log');
  assert.ok(!steps.byRequest(M.brand, mRequest));
});

test('a click is a yes only on the "Yes, confirm" button, at a time that can be true; said_by is person or agent', async () => {
  assert.equal(intake.clickOf({ button: 'Start from this' }), null);
  assert.equal(intake.clickOf(null), null);
  const future = intake.clickOf({ button: 'Yes, confirm', at: new Date(Date.now() + 864e5).toISOString() });
  assert.ok(Date.parse(future.at) <= Date.now(), 'a time ahead of now is now');
  const old = intake.clickOf({ button: 'Yes, confirm', at: '2020-01-01T00:00:00.000Z' });
  assert.ok(Date.now() - Date.parse(old.at) < 60000, 'a time older than a day is now');

  // without a click or words, the page keeps no words (and says so, as before)
  const P = await person('No Click', 'no-click');
  const pr = intake.proposal(onb.answers(BIKES));
  const r = await post('/onboarding/brand', await login(P.id), { name: 'No Click', answers: BIKES, caps: pr.caps, yes: { caps: { button: 'Delete everything' } } });
  assert.equal(r.status, 200);
  const caps = decisions.listDecisions({ brand: P.brand }).find(x => x.kind === 'caps');
  assert.equal(caps.words, null);

  // the API: said_by is checked
  await person('Bad Said', 'bad-said');
  const bad = await fetch(`${base}/api/v1/brands`, { method: 'POST', headers: { authorization: 'Bearer m-bad-said', 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Bad', answers: BIKES, caps: pr.caps, words: 'ok', said_by: 'robot' }) });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /said_by: person or agent/);
  // an agent's own words stay marked as not a person's
  await person('Agent Words', 'agent-words');
  const ag = await (await fetch(`${base}/api/v1/brands`, { method: 'POST', headers: { authorization: 'Bearer m-agent-words', 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Agent Words B', answers: BIKES, caps: pr.caps, words: 'Looks fine to me', said_by: 'agent' }) })).json();
  const c = decisions.listDecisions({ brand: ag.brand.id }).find(x => x.kind === 'caps');
  assert.equal(c.words_by, 'agent');
  assert.match(c.words_note, /not a person's/);
  assert.ok(one('SELECT id FROM brands WHERE id = ?', ag.brand.id));
});
