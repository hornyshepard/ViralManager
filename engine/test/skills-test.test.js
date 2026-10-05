// The generation log, the knowledge base in lines and scripts, the brief link, and the skills test with its blind vote.
// Claude is simulated (real mode, fake answers with token usage); a small fixture knowledge base is indexed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-skills-'));
const kbDir = path.join(dir, 'kb');
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(kbDir, rel)), { recursive: true }); fs.writeFileSync(path.join(kbDir, rel), text); };
const zettel = (id, skill, title) => `---\nid: ${id}\ntitle: ${title}\ntype: zettel\nkind: principle\nskill: ${skill}\ntags: [hook]\nstatus: seed\n---\n\n# ${title}\n\n> **Ideea în o frază:** ${title}.\n\n## Aplicare\n\n- Fă asta.\n`;
put('20-skills/copywriting/notes/CPY-0101.md', zettel('CPY-0101', 'copywriting', 'Un cuvânt concret bate un adjectiv'));
put('20-skills/consumer-insight/notes/INS-0101.md', zettel('INS-0101', 'consumer-insight', 'Tensiunea trăită a grupului'));
put('20-skills/storytelling-content/notes/STO-0101.md', zettel('STO-0101', 'storytelling-content', 'Finalul se scrie primul'));

Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off',
  ENGINE_KB_DIR: kbDir, ENGINE_KB_SYNC: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

// Claude answers by task; every prompt is kept so the test can read what each side received.
const realFetch = globalThis.fetch;
const prompts = [];
const USAGE = { input_tokens: 10000, output_tokens: 3000 };
const line = (family, text, extra = {}) => ({ family, text, angle: 'too tired to choose', message_link: 'Choosing is the hard part; one swipe ends it.',
  rules_used: ['Voice', 'Code: slogan (the slogan)', 'Humour: situations', 'Voiceover', 'Code', 'Not a section'], why: 'Short enough to repeat.', kb_refs: ['CPY-0101', 'XYZ-0001'], hook_type: 'specificity', angle_type: 'pain', ...extra });
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  const p = JSON.parse(opts.body).messages[0].content;
  prompts.push(p);
  let answer;
  if (/lines for each family/.test(p)) answer = [line('campaign', 'Dinner, decided. Swipe.'), line('end_card', 'Swipe. Done. Eat.'), line('caption_opener', 'Anything is fine, said the group chat, 45 minutes ago.')];
  else if (/concepts for this Core Message/.test(p)) answer = [{ angle: 'Too tired to choose', hook: 'The group chat said anything', mechanism: 'm', format: 'Skit 9s', prescore: 4, prescore_reason: 'r', message_link: 'l', rules_used: ['Voice'], kb_refs: ['INS-0101'] }];
  // the swap test: lines with "Swipe" are FeedMe's, the rest any food app's
  else if (/THE SWAP TEST/.test(p)) answer = [...p.matchAll(/^(\d+)\. \[[^\]]+\] "([^"]*)"/gm)].map(([, n, text]) => (/swipe/i.test(text)
    ? { n: Number(n), verdict: 'ours', anchor: 'Swipe' } : { n: Number(n), verdict: 'category', who: 'another delivery app', words: text.split(' ').slice(0, 2).join(' ') }));
  else if (/-second script/.test(p)) answer = { framework: 'pov', hook: 'h', beats: [{ start: 0.2, end: 2, text: 'h' }], prompt: 'p', caption: 'c', cta: 'Swipe.', kb_refs: ['STO-0101', 'CPY-9999'] };
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: USAGE }), { status: 200 });
};

const kb = await import('../lib/knowledge.js');
const jobs = await import('../lib/jobs.js');
const trace = await import('../lib/trace.js');
const skilltests = await import('../lib/skilltests.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

let server, base;
const cookies = {};
before(async () => {
  kb.index();
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => { const r = await realFetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body, uid = 1) => realFetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: uid ? cookies[uid] : '', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const until = async (fn, ms = 5000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };

const sid = Number(run(`INSERT INTO sprints (number, core_message, hypothesis, angles) VALUES (1, 'The hardest part of food is choosing.', 'h', ?)`,
  JSON.stringify(['Too tired to choose', '20 minutes of scrolling'])).lastInsertRowid);
run(`INSERT INTO test_rules (sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);

test('lines: the knowledge base goes in, the brief link comes back, the call is logged with tokens and cost', async () => {
  prompts.length = 0;
  run(`UPDATE sprints SET lines_status = 'pending' WHERE id = ?`, sid);
  await jobs.lines(sid);
  assert.match(prompts[0], /ADVERTISING KNOWLEDGE BASE/);
  assert.match(prompts[0], /\[CPY-0101\]/);
  assert.match(prompts[0], /Creative playbook/);
  const l = one(`SELECT * FROM campaign_lines WHERE sprint_id = ? AND family = 'campaign'`, sid);
  assert.equal(l.angle, 'Too tired to choose', 'the angle is put back in the sprint\'s own words');
  assert.deepEqual(JSON.parse(l.rules_used), ['Voice', 'Code: slogan', 'Humour'], 'real rulebook sections, words after the name allowed');
  assert.deepEqual(JSON.parse(l.kb_refs), ['CPY-0101'], 'only notes that were offered');
  assert.equal(l.message_link, 'Choosing is the hard part; one swipe ends it.');

  const g = one(`SELECT * FROM generations WHERE task = 'lines' ORDER BY id DESC`);
  assert.equal(g.arm, 'full');
  assert.equal(g.sprint_id, sid);
  assert.equal(g.input_tokens, 10000);
  assert.equal(g.output_tokens, 3000);
  assert.equal(g.cost_usd, (10000 * 2 + 3000 * 10) / 1e6, 'Sonnet 5 list price');
  assert.ok(g.ms >= 0);
  assert.ok(JSON.parse(g.kb_offered).includes('CPY-0101'));
  assert.deepEqual(JSON.parse(g.kb_cited), ['CPY-0101']);
  assert.ok(JSON.parse(g.playbook_notes).length > 0, 'the slip-box notes in the prompt are listed');
  assert.match(g.prompt, /Core Message: The hardest part of food is choosing\./);
  assert.match(g.response, /Dinner, decided\. Swipe\./, 'the answer before cleaning is kept');
  assert.equal(g.items, 3);

  const page = (await get(`/sprints/${sid}`)).text;
  assert.match(page, /for &quot;Too tired to choose&quot;/);
  assert.match(page, /leans on Voice, Code: slogan, Humour/);
  assert.doesNotMatch(page, /CPY-0101/, 'note ids stay out of the interface');
});

test('scripts get the knowledge base too; a cut-off answer is logged as failed', async () => {
  const cid = Number(run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'A hook', 'claude', 'brand_ok')`, sid).lastInsertRowid);
  prompts.length = 0;
  await jobs.script(cid, 10);
  assert.match(prompts[0], /ADVERTISING KNOWLEDGE BASE/);
  assert.deepEqual(JSON.parse(one('SELECT script FROM concepts WHERE id = ?', cid).script).kb_refs, ['STO-0101']);
  assert.equal(one(`SELECT ref_id FROM generations WHERE task = 'script' ORDER BY id DESC`).ref_id, cid);

  const was = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [], stop_reason: 'max_tokens', usage: USAGE }), { status: 200 });
  await jobs.script(cid, 10);
  globalThis.fetch = was;
  const g = one(`SELECT * FROM generations WHERE task = 'script' ORDER BY id DESC`);
  assert.match(g.error, /cut off/);
  assert.ok(g.cost_usd > 0, 'a cut-off answer was paid for');
  const s = trace.summary().find(x => x.task === 'script');
  assert.equal(s.n, 2);
  assert.equal(s.failed, 1);
});

test('the skills test: only the skill system differs between the sides', async () => {
  prompts.length = 0;
  const r = await post(`/sprints/${sid}/skill-tests`, { task: 'lines', set: 'two', runs: '1', hours: '24' });
  assert.equal(r.status, 302);
  const tid = Number(r.headers.get('location').split('/').pop());
  await until(() => skilltests.get(tid).status !== 'pending');
  const t = skilltests.get(tid);
  assert.equal(t.status, 'voting', t.error || '');
  assert.equal(prompts.length, 3, 'one generation per side, then one swap test for all of them');
  const [none, full] = ['none', 'full'].map(arm => prompts[all(`SELECT arm FROM generations WHERE test_id = ? ORDER BY id`, tid).findIndex(g => g.arm === arm)]);
  assert.doesNotMatch(none, /Creative playbook|KNOWLEDGE BASE|hook_type/);
  assert.match(full, /Creative playbook/);
  assert.match(full, /ADVERTISING KNOWLEDGE BASE/);
  for (const p of [none, full]) {
    assert.match(p, /FeedMe rulebook/);
    assert.match(p, /Core Message: The hardest part of food is choosing\./);
    assert.match(p, /message_link/);
  }
  const items = all('SELECT * FROM skill_test_items WHERE test_id = ?', tid);
  assert.equal(items.length, 6);
  // the swap test judges both sides in one call, mixed, without naming them, and is logged without a side
  const judge = prompts[2];
  assert.match(judge, /THE SWAP TEST/);
  assert.equal([...judge.matchAll(/^\d+\. \[line/gm)].length, 6);
  assert.doesNotMatch(judge, /Without skills|With skills|Slip-box|Creative playbook|KNOWLEDGE BASE/);
  assert.equal(one(`SELECT arm FROM generations WHERE test_id = ? AND task = 'swap'`, tid).arm, null);
  assert.ok(items.every(i => JSON.parse(i.swap_test).verdict), 'every item has a verdict');
  assert.deepEqual([...new Set(items.map(i => i.arm))].sort(), ['full', 'none']);
  assert.deepEqual(JSON.parse(items.find(i => i.arm === 'none').kb_refs), []);
  const g = all('SELECT arm, kb_offered FROM generations WHERE test_id = ?', tid);
  assert.equal(JSON.parse(g.find(x => x.arm === 'none').kb_offered).length, 0);
  assert.ok(JSON.parse(g.find(x => x.arm === 'full').kb_offered).length > 0);

  // concepts: the side without skills gets no tags, hook tests or hook audit to fill in
  prompts.length = 0;
  const c = skilltests.create(sid, { task: 'concepts', set: 'three', runs: 1 }, 1);
  await until(() => skilltests.get(c).status !== 'pending');
  assert.equal(skilltests.get(c).status, 'voting', skilltests.get(c).error || '');
  const byArm = Object.fromEntries(all('SELECT arm FROM generations WHERE test_id = ? ORDER BY id', c).map((x, i) => [x.arm, prompts[i]]));
  assert.doesNotMatch(byArm.none, /hook_audit|Creative playbook|KNOWLEDGE BASE/);
  assert.match(byArm.playbook, /hook_audit/);
  assert.doesNotMatch(byArm.playbook, /KNOWLEDGE BASE/);
  assert.match(byArm.full, /KNOWLEDGE BASE/);
  assert.equal(one(`SELECT COUNT(*) n FROM concepts WHERE sprint_id = ? AND source = 'claude' AND hook = 'The group chat said anything'`, sid).n, 0,
    'test items stay out of the sprint\'s concepts and Gate 1');
  skilltests.close(c);
});

test('the vote is blind, the result shows only when it is closed, and each voter counts once', async () => {
  const tid = one(`SELECT id FROM skill_tests WHERE task = 'lines' AND status = 'voting'`).id;
  const tokens = ['Ana', 'Bram', 'Chen'].map(name => {
    const token = `tok-${name}`;
    run(`INSERT INTO panel_members (first_name, consent_at, token) VALUES (?, datetime('now'), ?)`, name, token);
    return token;
  });
  const first = (await get(`/p/${tokens[0]}`, 0)).text;
  assert.match(first, /Would you send this to your group chat\?/);
  assert.match(first, /name="item_id"/);
  assert.doesNotMatch(first, /Without skills|With skills|Slip-box/, 'the side is not on the voter\'s page');

  // Ana and Bram say yes only to the side with skills, Chen to neither
  for (const [i, token] of tokens.entries()) {
    for (;;) {
      const page = (await get(`/p/${token}`, 0)).text;
      const id = /name="item_id" value="(\d+)"/.exec(page)?.[1];
      if (!id) break;
      const arm = one('SELECT arm FROM skill_test_items WHERE id = ?', Number(id)).arm;
      const r = await post(`/p/${token}/vote`, { item_id: id, vote: i < 2 && arm === 'full' ? '1' : '0' }, 0);
      assert.equal(r.status, 302);
    }
  }
  // a team member votes in the app
  for (;;) {
    const page = (await get(`/skill-tests/${tid}/vote`, 2)).text;
    const id = /name="item_id" value="(\d+)"/.exec(page)?.[1];
    if (!id) break;
    assert.doesNotMatch(page, /Without skills|With skills/);
    await post(`/skill-tests/${tid}/vote`, { item_id: id, vote: '1' }, 2);
  }
  const open = (await get(`/skill-tests/${tid}`)).text;
  assert.match(open, /<b>24<\/b><span>votes<\/span>/);
  assert.match(open, /<b>4<\/b><span>voters<\/span>/);
  assert.doesNotMatch(open, /said yes more often|Best rated/, 'no result while the vote is open');

  assert.equal((await post(`/skill-tests/${tid}/close`, {}, 2)).status, 403, 'only Dumitru closes it');
  await post(`/skill-tests/${tid}/close`, {});
  const r = skilltests.results(tid);
  const full = r.byArm.find(a => a.arm === 'full');
  const none = r.byArm.find(a => a.arm === 'none');
  assert.equal(full.votes, 12);
  assert.equal(full.yes, 9);
  assert.equal(none.yes, 3);
  assert.equal(full.cited, 1, 'one offered note cited per item');
  assert.equal(full.cost, 0.05, 'the swap test\'s call is not in a side\'s cost');
  assert.deepEqual([full.swap.ours, full.swap.clear, none.swap.ours, none.swap.clear], [2, 3, 2, 3]);
  assert.deepEqual(r.swapCost, { n: 1, total: 0.05 });
  assert.deepEqual(r.pairs.map(p => [p.a, p.b, p.wins, p.losses, p.ties]), [['full', 'none', 2, 0, 2]]);
  assert.equal(r.voters, 4);
  const page = (await get(`/skill-tests/${tid}`)).text;
  assert.match(page, /2 of 4 voters said yes more often to <b>With skills<\/b>, 0 to Without skills, 2 the same to both\. Sign test p = 0\.500\./);
  assert.match(page, /75\.0%/);
  assert.match(page, /\$0\.050/);
  assert.match(page, /<th class="num">Only FeedMe<\/th>/);
  assert.match(page, /66\.7%/);
  // the swap test measures how branded each side writes; it does not judge, so its pills carry no colour
  assert.match(page, /<b>Only FeedMe<\/b> is the swap test, a measure of how branded each side writes, not a goal: branding is a choice per piece, and a human piece with no brand is fine\./);
  assert.match(page, /swap test: <span class="pill ">any food app<\/span>/);
  assert.doesNotMatch(page, /class="pill (ok|warn|bad)">(only FeedMe|any food app|any brand)</);

  // the vote is closed: new votes are refused
  assert.equal(skilltests.vote(r.items[0].id, { memberId: 1 }, true), false);
  // a panel member's data is deleted: their votes stay, anonymous, and drop out of the per-voter comparison
  await post('/gates/panel/members/1/delete', {});
  assert.equal(one('SELECT COUNT(*) n FROM skill_test_votes WHERE panel_member_id IS NULL AND user_id IS NULL').n, 6);
  assert.equal(skilltests.results(tid).voters, 3);
});

test('sign test matches the binomial', () => {
  assert.equal(skilltests.signTest(0, 0), null);
  assert.equal(skilltests.signTest(8, 0), 2 / 256);
  assert.equal(skilltests.signTest(7, 1), 18 / 256);
  assert.equal(skilltests.signTest(4, 4), 1);
  assert.equal(trace.cost('claude-opus-5-5', { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  assert.equal(trace.cost('a-model-we-do-not-know', { input_tokens: 5 }), null);
});
