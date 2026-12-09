// The campaign room (lib/campaigns.js, routes/campaigns.js, lib/prompts/campaign.js): a campaign starts only from a posted
// piece the team marks "it worked" (picked, or pasted with its numbers into the results log); its 8 fixed steps are
// proposed on a click (demo mode: free), edited and approved, each citing the ADC notes it used; the gates' nos, a killed
// route and a skipped channel go to the taste log; Make it hands the campaign's words to the producers; the drop needs
// the code from the FeedMe app. The last test simulates Claude for one step: its cost and its notes are kept.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-campaigns-'));
const kbDir = path.join(dir, 'kb');
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(kbDir, rel)), { recursive: true }); fs.writeFileSync(path.join(kbDir, rel), text); };
const zettel = (id, skill, title) => `---\nid: ${id}\ntitle: ${title}\ntype: zettel\nkind: principle\nskill: ${skill}\nlevel: 1\ntags: [t]\nstatus: seed\n---\n\n# ${title}\n\n> **Ideea în o frază:** ${title}.\n\n## Aplicare\n\n- Aplică ${id}.\n`;
for (const [id, skill, title] of [['MKT-005', 'marketing-fundamentals', 'Problema de business vine înainte'], ['IDE-003', 'creative-ideation', 'Big Idea îmbină strategia cu surpriza'],
  ['IDE-023', 'creative-ideation', 'Grilele de evaluare a ideilor'], ['BRF-001', 'creative-brief', 'Brief-ul are o singură propoziție'], ['INS-043', 'consumer-insight', 'Insight-ul e un adevăr trăit']]) {
  put(`20-skills/${skill}/notes/${id}-x.md`, zettel(id, skill, title));
}
put('30-maps/MAP-001-fluxul-agentiei.md', '---\nid: MAP-001\ntitle: Fluxul\ntype: map\n---\n\n## 1. Problema de business\n\n- [[MKT-005-x|MKT-005]]\n\n## 2. Oamenii și insight-ul\n\n- [[INS-043-x|INS-043]]\n\n## 4. Brief-ul creativ\n\n- [[BRF-001-x|BRF-001]]\n\n## 5. Ideea\n\n- [[IDE-003-x|IDE-003]]\n');
put('20-skills/creative-ideation/SKILL.md', '## Cum folosește un agent AI acest skill\n\n1. **Idei** [[IDE-003-x|IDE-003]]\n2. **Evaluare** [[IDE-023-x|IDE-023]]\n');
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_KB_DIR: kbDir, CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const campaigns = await import('../lib/campaigns.js');
const kb = await import('../lib/knowledge.js');
const { modes, config } = await import('../lib/config.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

let server, base, alina, dumitru;
const login = async uid => (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
before(async () => {
  kb.index();
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  alina = await login(2);
  dumitru = await login(1);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, cookie = alina) => (await fetch(base + u, { headers: { cookie } })).text();
const post = (u, body = {}, cookie = alina) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(body).toString() });
const where = r => new URL(r.headers.get('location'), base);
const msg = r => { const q = where(r).searchParams; return q.get('err') || q.get('ok') || ''; };
let serial = 7000;
const tiktokLink = (handle, hours) => `https://www.tiktok.com/@${handle}/video/${(BigInt(Math.floor((Date.now() - hours * 3.6e6) / 1000)) << 32n) | BigInt(serial++)}`;
// The background job of a step, finished: the route spawns it; the test waits for the card to leave "pending".
const settle = async (cid, step) => { for (let i = 0; i < 200 && campaigns.stepRow(cid, step)?.status === 'pending'; i++) await new Promise(r => setTimeout(r, 10)); return campaigns.stepRow(cid, step); };
const proposeAndApprove = async (cid, step, userId = 2) => { await campaigns.write(campaigns.propose(cid, step, { userId })); return campaigns.approve(cid, step, { userId }); };

let cid, piece, link;
test('a campaign starts only from a post the team says worked; a pasted post and its numbers land in the results log', async () => {
  const page = await get('/campaigns');
  assert.match(page, /No campaign yet\./);
  assert.match(page, /<a class="button primary" href="\/campaigns\/new">New campaign<\/a>/, 'one primary: New campaign');
  assert.match(page, /<a class="veil-row cur" href="\/campaigns"[^>]*aria-current="page"><span class="veil-n">Campaigns<\/span>/, 'a page of Stage, lit in its list');

  link = tiktokLink('hongryroyalty', 40);
  const form = { piece: 'link', url: link, hook: 'nobody picks dinner in this flat', format: 'POV', views: '12,400', likes: '900', comments: '40', shares: '210', saves: '80',
    note: 'people tagged their flatmates', said: '"this is our flat"', name: '' };
  const refused = await post('/campaigns', form);
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /tick &quot;It worked&quot;[\s\S]*Nothing was started/);
  assert.equal(one('SELECT COUNT(*) n FROM manual_posts').n, 0, 'nothing is logged when it is not ticked');
  const typo = await post('/campaigns', { ...form, worked: '1', views: 'twelve' });
  assert.match(await typo.text(), /Views: type a number/);
  assert.equal(one('SELECT COUNT(*) n FROM manual_posts').n, 0, 'a number that cannot be read leaves nothing half-added');

  const r = await post('/campaigns', { ...form, worked: '1', parts: 'line' });
  assert.equal(r.status, 302);
  cid = Number(/\/campaigns\/(\d+)/.exec(where(r).pathname)[1]);
  assert.equal(where(r).hash, '#step-proof');
  assert.match(msg(r), /Next: propose step 1/);
  const c = campaigns.get(cid);
  piece = c.proof[0];
  const m = one('SELECT * FROM manual_posts WHERE production_id = ?', piece);
  assert.equal(m.url, link, 'the post is in the results log, like one added on Numbers');
  assert.equal(one('SELECT upload_source FROM productions WHERE id = ?', piece).upload_source, 'outside');
  assert.deepEqual(Object.values(campaigns.postsOf(piece)[0].numbers), [12400, 900, 40, 210, 80], 'its typed numbers');
  assert.deepEqual(campaigns.worked(piece).parts, ['line']);
  assert.equal(campaigns.worked(piece).note, 'people tagged their flatmates');
  assert.equal(campaigns.worked(piece).comments, '"this is our flat"', 'the comments people left, apart from the number of comments');
  assert.equal(c.name, 'From "nobody picks dinner in this flat"', 'no name: the hook');

  // The same link again is the same piece; a piece can also be picked from the posts.
  const again = await campaigns.start({ piece: 'link', url: link, worked: '1', shares: '230' }, { userId: 1 });
  assert.deepEqual(campaigns.get(again).proof, [piece]);
  assert.equal(one('SELECT COUNT(*) n FROM manual_posts').n, 1, 'never counted twice');
  assert.equal(campaigns.postsOf(piece)[0].numbers.shares, 230, 'the newest numbers win');
  const picked = await post('/campaigns', { piece: String(piece), worked: '1', name: 'Second' });
  assert.deepEqual(campaigns.get(Number(/\d+/.exec(where(picked).pathname)[0])).proof, [piece]);
  run('UPDATE campaigns SET archived_at = CURRENT_TIMESTAMP WHERE id != ?', cid);

  // The new page offers the posts with their numbers; ?piece= picks one.
  const fresh = await get(`/campaigns/new?piece=${piece}`);
  assert.match(fresh, new RegExp(`<input type="radio" name="piece" value="${piece}" checked>`));
  assert.match(fresh, /12,400 views · 900 likes · 40 comments · 230 shares · 80 saves \(shares 1\.85% of views/);
});

test('the room names the goal from the kit: brand 1 reads as before; a brand with no target has no goal line and no goal card', async () => {
  run(`INSERT INTO daily_downloads (brand_id, day, downloads) VALUES (1, '2026-10-02', 200), (1, '2026-10-03', 40)`);
  try {
    assert.equal(campaigns.roomOf(campaigns.get(cid), 'proof').goal, 'FeedMe app downloads, 2026-10-01 to 2026-10-31: 240 of 1,500 typed so far.');
  } finally { run(`DELETE FROM daily_downloads WHERE brand_id = 1 AND day IN ('2026-10-02', '2026-10-03')`); }

  const { withTestBrand, TESTBRAND_KIT } = await import('./fixtures/testbrand-kit.js');
  const { saveKitGroup } = await import('../lib/brand-kit-store.js');
  const { B } = await import('../lib/brand-context.js');
  const T = await withTestBrand(async () => {
    saveKitGroup(B(), 'goal', { ...TESTBRAND_KIT.goal, target: {} });
    const id = Number(run('INSERT INTO campaigns (brand_id, name, proof) VALUES (?, ?, ?)', B(), 'No goal', '[]').lastInsertRowid);
    assert.equal(campaigns.roomOf(campaigns.get(id), 'proof').goal, '');
    return B();
  });
  try {
    const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Tess', 'admin', 'tok-tess-goal', CURRENT_TIMESTAMP)`).lastInsertRowid);
    run('INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, ?, ?)', uid, T, 'owner', 'm-tess-goal');
    // Start (/light) is the way in since the Now page left (M10): no goal card there either
    const start = await get('/b/testbrand/light', await login(uid));
    assert.match(start, /<title>Start · Vetto<\/title>/);
    assert.doesNotMatch(start, /fb-goal/);
  } finally { await withTestBrand(async () => saveKitGroup(B(), 'goal', TESTBRAND_KIT.goal)); }
});

test('Posting → Posted offers "Make a campaign from this" on a posted piece', async () => {
  assert.match(await get('/to-post/posted'), new RegExp(`href="/campaigns/new\\?piece=${piece}"><span class="av" aria-hidden="true">✦</span><span><b>Make a campaign from this</b>`));
});

test('the 8 steps, in order: proposed on a click (demo, free), approved, each citing the notes it used', async () => {
  let page = await get(`/campaigns/${cid}`);
  assert.equal((page.match(/<li class="card cg-step/g) || []).length, 8);
  assert.match(page, /<button class="primary">Propose · demo, free<\/button>/, 'step 1 is the one primary');
  assert.match(page, /After step 1, Proof\./);
  assert.match((await post(`/campaigns/${cid}/steps/objective/propose`)).headers.get('location'), /err=Approve%20step%201/);

  const r = await post(`/campaigns/${cid}/steps/proof/propose`, { note: 'the flat, not friends' });
  assert.match(msg(r), /demo answer, free/);
  const proof = await settle(cid, 'proof');
  assert.equal(proof.status, 'proposed');
  assert.equal(proof.note, 'the flat, not friends');
  assert.equal(proof.mode, 'demo');
  assert.ok(proof.data.worked.length && proof.data.keep.length);
  assert.deepEqual(proof.kb_offered, ['IDE-023'], 'the base\'s notes for "evaluate the ideas"');
  page = await get(`/campaigns/${cid}`);
  assert.match(page, /ADC notes · 1 used/);
  assert.match(page, /<li><b>IDE-023<\/b> Grilele de evaluare a ideilor<\/li>/);

  // Edit, then approve; an approved step is not edited until it is reopened.
  assert.equal((await post(`/campaigns/${cid}/steps/proof/edit`, { keep: 'the line\n- the flat', unknown: 'a second account' })).status, 302);
  assert.deepEqual(campaigns.stepRow(cid, 'proof').data.keep, ['the line', 'the flat']);
  assert.equal(campaigns.stepRow(cid, 'proof').edited_by, 2);
  assert.match(msg(await post(`/campaigns/${cid}/steps/proof/approve`)), /Proof approved\. Next: objective\./);
  assert.match(msg(await post(`/campaigns/${cid}/steps/proof/edit`, { unknown: 'x' })), /reopen it to change it/);

  for (const step of ['objective', 'insight', 'strategy']) await proposeAndApprove(cid, step);
  assert.deepEqual(campaigns.stepRow(cid, 'objective').kb_offered, ['MKT-005']);
  assert.match(msg(await post(`/campaigns/${cid}/steps/objective/edit`, { budget_eur: 'lots' })), /reopen/);
  await campaigns.write(campaigns.propose(cid, 'brief', { userId: 2 }));
  assert.deepEqual(campaigns.stepRow(cid, 'brief').kb_offered, ['BRF-001']);
  assert.equal(campaigns.phaseOf(campaigns.steps(cid)).label, 'Gate 1 waits');
});

test('the gates: either of them approves; a no (brief, route, channel, veto) goes to the taste log and asks why after', async () => {
  // Gate 1: Alina turns the brief down; it is proposed again, then approved.
  const no = await post(`/campaigns/${cid}/brief/reject`);
  const why = Number(where(no).searchParams.get('why'));
  const t = one('SELECT * FROM taste_reasons WHERE id = ?', why);
  assert.deepEqual([t.kind, t.verdict, t.user_id, t.ref_id], ['campaign_brief', 'no', 2, cid]);
  assert.match(await get(where(no).pathname + where(no).search), /class="why-toast toast"/, 'Why? (optional), after the no');
  assert.match(msg(await post(`/campaigns/${cid}/steps/brief/approve`)), /turned down/);
  await campaigns.write(campaigns.propose(cid, 'brief', { userId: 2, note: 'shorter' }));
  assert.match(msg(await post(`/campaigns/${cid}/steps/brief/approve`)), /Gate 1 passed\. Next: campaign idea\./);

  // Gate 2: many ideas, the critic's scores, three routes; IDE-023 is always there for the critic.
  await campaigns.write(campaigns.propose(cid, 'idea', { userId: 2 }));
  const idea = campaigns.stepRow(cid, 'idea');
  assert.equal(idea.data.ideas.length, 12);
  assert.ok(idea.data.ideas.every(x => x.score?.strategy >= 1));
  assert.equal(idea.data.routes.length, 3);
  assert.equal(idea.kb_offered[0], 'IDE-023');
  let page = await get(`/campaigns/${cid}`);
  assert.match(page, /All 12 ideas, with the critic's scores/);
  assert.equal((page.match(/>Pick this route<\/button>/g) || []).length, 3);
  const kill = await post(`/campaigns/${cid}/routes/1/kill`);
  assert.match(where(kill).search, /why=\d+/);
  assert.equal(one(`SELECT COUNT(*) n FROM taste_reasons WHERE kind = 'campaign_route' AND verdict = 'no'`).n, 1);
  assert.match(msg(await post(`/campaigns/${cid}/steps/idea/approve`, { route: '1' })), /killed: bring it back first/);
  await post(`/campaigns/${cid}/routes/1/revive`);
  assert.equal(one(`SELECT COUNT(*) n FROM taste_reasons WHERE kind = 'campaign_route'`).n, 0, 'brought back: the no is withdrawn');
  assert.match(msg(await post(`/campaigns/${cid}/steps/idea/approve`, { route: '0' })), /Gate 2 passed/);
  assert.equal(campaigns.chosenRoute(campaigns.steps(cid)).title, '[demo] Route A');

  // The other one vetoes Gate 2 later: Reopen. The route goes, and the steps after it wait again.
  await proposeAndApprove(cid, 'channels');
  page = await get(`/campaigns/${cid}`, dumitru);
  assert.match(page, /Gate 2 approved by Alina[\s\S]*?>Veto: reopen<\/button>/, 'the other person vetoes');
  const veto = await post(`/campaigns/${cid}/steps/idea/reopen`, {}, dumitru);
  assert.match(where(veto).search, /why=\d+/);
  const v = one(`SELECT * FROM taste_reasons WHERE kind = 'campaign_route' ORDER BY id DESC LIMIT 1`);
  assert.deepEqual([v.verdict, v.user_id, v.what], ['no', 1, '[demo] Route A: "[demo] dinner, decided."']);
  const st = campaigns.steps(cid);
  assert.deepEqual([st.idea.status, st.idea.data.chosen, st.channels.status, st.brief.status], ['proposed', null, 'proposed', 'approved']);
  await post(`/campaigns/${cid}/steps/idea/approve`, { route: '2' }, dumitru);
  assert.equal(campaigns.stepRow(cid, 'idea').approved_by, 1);

  // A channel skipped is a no too; brought back, it is withdrawn. Claude leaves a skipped slot out.
  const skip = await post(`/campaigns/${cid}/slots/organic/skip`);
  assert.match(where(skip).search, /why=\d+/);
  assert.equal(one(`SELECT what FROM taste_reasons WHERE kind = 'campaign_slot'`).what.split(':')[0], 'Organic series');
  await campaigns.write(campaigns.propose(cid, 'channels', { userId: 2 }));
  assert.deepEqual(Object.keys(campaigns.stepRow(cid, 'channels').data.slots), ['ads', 'statics', 'merch']);
  await post(`/campaigns/${cid}/slots/organic/unskip`);
  assert.equal(one(`SELECT COUNT(*) n FROM taste_reasons WHERE kind = 'campaign_slot'`).n, 0);
  await post(`/campaigns/${cid}/slots/organic/skip`);
});

test('Make it: the static and the drop from the campaign; the drop needs the code from the FeedMe app', async () => {
  assert.match(msg(await post(`/campaigns/${cid}/make/statics`)), /Approve the channels first/);
  campaigns.approve(cid, 'channels', { userId: 2 });
  assert.match(msg(await post(`/campaigns/${cid}/make/organic`)), /skipped/);
  assert.match(msg(await post(`/campaigns/${cid}/make/ads`)), /finished video in Vetto/, 'the winner was made outside Vetto: no video to make the ad from');

  const s = await post(`/campaigns/${cid}/make/statics`);
  const sid = Number(/\/productions\/(\d+)/.exec(where(s).pathname)[1]);
  const p = one('SELECT * FROM productions WHERE id = ?', sid);
  assert.equal(p.kind, 'static');
  assert.equal(JSON.parse(p.design).words.headline, campaigns.wordsFor(campaigns.steps(cid), 'statics').line.slice(0, JSON.parse(p.design).words.headline.length));

  assert.match(msg(await post(`/campaigns/${cid}/make/merch`, { product: 'Cap', headline: 'nobody picks. the swipe does.', code: 'no' })), /code the FeedMe app shows/);
  const m = await post(`/campaigns/${cid}/make/merch`, { product: 'Cap', headline: 'nobody picks. the swipe does.', code: 'PLZ123' });
  assert.match(msg(m), /The drop page is live: .*\/d\/[\w-]+\?utm=c\d+\. Put the code PLZ123 in the FeedMe app\./);
  const d = one('SELECT * FROM drops WHERE campaign_id = ?', cid);
  assert.deepEqual([d.concept_id, d.product, d.headline, d.unlock_code], [null, 'Cap', 'nobody picks. the swipe does.', 'PLZ123']);
  assert.deepEqual(campaigns.get(cid).made.map(x => [x.slot, x.kind]), [['statics', 'production'], ['merch', 'drop']]);

  const pub = await (await fetch(`${base}/d/${d.slug}?utm=c${cid}`)).text();
  assert.match(pub, /Unlocked with a code from the FeedMe app/);
  assert.match(pub, /<input name="code" required/);
  const reserve = code => fetch(`${base}/d/${d.slug}`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: 'a@b.nl', size: 'M', consent: '1', utm: `c${cid}`, code }).toString() });
  assert.match((await reserve('nope')).headers.get('location'), /code=wrong&utm=c\d+/);
  assert.equal(one('SELECT COUNT(*) n FROM reservations').n, 0);
  assert.match((await reserve(' plz123 ')).headers.get('location'), /\?ok=1/);
  assert.equal(one('SELECT utm FROM reservations').utm, `c${cid}`);
  const page = await get(`/campaigns/${cid}`);
  assert.match(page, /1 reservation\b/);
  assert.match(page, /Made from this campaign/);
  assert.match(await get('/drops', dumitru), /From the campaign <a href="\/campaigns\/\d+">/);
});

test('the one-pager: the message, the chosen line and the channels; parts not approved are marked as drafts', async () => {
  await campaigns.write(campaigns.propose(cid, 'measurement', { userId: 2 }));
  const page = await get(`/campaigns/${cid}/export`);
  const st = campaigns.steps(cid);
  assert.ok(page.includes(st.brief.data.message.replace(/"/g, '&quot;')));
  assert.ok(page.includes(campaigns.chosenRoute(st).line));
  assert.match(page, /<h2>Measurement and calendar <span class="pill">draft<\/span><\/h2>/);
  assert.match(page, /<td>Paid ads<\/td>/);
  assert.doesNotMatch(page, /<td>Organic series<\/td>/, 'a skipped channel is left out');
  assert.match(page, /<title>.*· FeedMe<\/title>/);
});

test('the one-pager keeps brand 1 money without a thousands separator', async () => {
  const had = run(`UPDATE campaign_steps SET data = json_set(COALESCE(data, '{}'), '$.budget_eur', 1500) WHERE campaign_id = ? AND step = 'objective' AND brand_id = 1`, cid).changes;
  assert.ok(had, 'the campaign has an objective step');
  const page = await get(`/campaigns/${cid}/export`);
  assert.match(page, /budget €1500 ·/);
});

test('Claude writes a step from the room and its notes; the step keeps its cost, its notes and its trace', async () => {
  const was = { mode: modes.claude, key: config.claude.apiKey, pick: process.env.ENGINE_KB_PICK, fetch: globalThis.fetch };
  const sent = [];
  globalThis.fetch = async (url, opts = {}) => {
    if (!String(url).includes('api.anthropic.com')) return was.fetch(url, opts);
    const body = JSON.parse(opts.body);
    sent.push(body);
    const text = body.model === 'claude-sonnet-5-5' ? '{"ids": ["INS-043", "IDE-023", "NOPE-001"]}'
      : JSON.stringify({ truth: 'we all want to eat together', tension: 't', evidence: 'e', avoid: 'a', kb_refs: ['INS-043', 'ZZZ-000'], risk: '' });
    return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 10000, output_tokens: 2000 } }), { status: 200 });
  };
  Object.assign(modes, { claude: 'real' });
  config.claude.apiKey = 'sk-test';
  process.env.ENGINE_KB_PICK = 'campaign';
  try {
    const c2 = await campaigns.start({ piece: String(piece), worked: '1' }, { userId: 2 });
    for (const s of ['proof', 'objective']) { run(`INSERT INTO campaign_steps (brand_id, campaign_id, step, status, data, approved_by) VALUES (1, ?, ?, 'approved', '{}', 2)`, c2, s); }
    assert.deepEqual(campaigns.estimate('insight'), { low: 0.06 + 0.03, high: 0.06 + 0.27 });
    assert.match(await get(`/campaigns/${c2}`), /Propose · about \$0\.09–0\.33<\/button>/, 'the rough cost, on the button');
    await campaigns.write(campaigns.propose(c2, 'insight', { userId: 2, note: 'flatmates' }));
    const s = campaigns.stepRow(c2, 'insight');
    assert.equal(s.status, 'proposed');
    assert.deepEqual(s.kb_offered.slice(0, 2), ['INS-043', 'IDE-023'], 'Claude\'s pick first, then the base\'s list');
    assert.deepEqual(s.kb_refs, ['INS-043'], 'only notes it was offered');
    assert.equal(sent.length, 2, 'one pick, one step');
    const user = sent[1].messages[0].content;
    assert.match(user, /NOW: STEP 3 OF 8, INSIGHT\./);
    assert.match(user, /THE TEAM'S NOTE FOR THIS STEP: "flatmates"/);
    assert.match(user, /#\d+ "nobody picks dinner in this flat", made outside Vetto\. Hongry Royalty|"nobody picks dinner in this flat", made outside Vetto/);
    assert.match(user, /CONFIRMED OFFER FACTS/);
    assert.doesNotMatch(user, /FEEDME BRAND BOOK/, 'the brand book only for the banners and the merch');
    const g = one(`SELECT * FROM generations WHERE task = 'campaign_insight' ORDER BY id DESC LIMIT 1`);
    assert.equal(g.ref_id, c2);
    assert.deepEqual(JSON.parse(g.kb_cited), ['INS-043']);
    assert.ok(s.cost_usd > 0.04 && s.cost_usd < 0.2, `the step's cost with its pick: ${s.cost_usd}`);
    assert.equal(campaigns.spent(c2), s.cost_usd);
  } finally {
    Object.assign(modes, { claude: was.mode });
    config.claude.apiKey = was.key;
    process.env.ENGINE_KB_PICK = was.pick;
    globalThis.fetch = was.fetch;
  }
});

test('a restart leaves no card waiting: its step says so and can be proposed again', () => {
  const c3 = campaigns.create({ pieces: [piece], worked: true, userId: 1 });
  campaigns.propose(c3, 'proof', { userId: 1 });
  assert.equal(campaigns.recover(), 1);
  const s = campaigns.stepRow(c3, 'proof');
  assert.deepEqual([s.status, s.error], ['error', 'Interrupted by a restart. Propose it again.']);
  assert.equal(campaigns.cannotPropose(campaigns.get(c3), 'proof'), null);
});
