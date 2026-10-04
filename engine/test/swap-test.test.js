// The swap test (lib/swaptest.js): could another brand post this unchanged? A separate Claude call judges concepts
// and lines; the verdict stays hidden until Gate 1 on concepts, shows on lines, and `npm run gen:report` sums it by side.
// Claude is simulated (real mode, fake answers with token usage).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-swap-'));
const ENV = {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
};
Object.assign(process.env, ENV);

// Claude answers by task. The swap answer can be swapped out per test; every prompt is kept.
const realFetch = globalThis.fetch;
const prompts = [];
const USAGE = { input_tokens: 2000, output_tokens: 500 };
const CONCEPTS = [
  { angle: 'Too tired to choose', hook: 'FeedMe: one swipe and the group chat goes quiet', mechanism: 'the FeedMe swipe ends the debate', format: 'Skit 9s', prescore: 4, prescore_reason: 'r' },
  { angle: 'Too tired to choose', hook: 'Hungry? We deliver.', mechanism: 'a plate arrives', format: 'Static', prescore: 3, prescore_reason: 'r' },
  { angle: 'Too tired to choose', hook: 'Life is better with friends', mechanism: 'friends laugh', format: 'Poster', prescore: 2, prescore_reason: 'r' },
];
const items = p => [...p.matchAll(/^(\d+)\. \[[^\]]+\] "([^"]*)"/gm)].map(([, n, text]) => ({ n: Number(n), text }));
const judge = { answer: p => items(p).map(({ n, text }) => (/swipe/i.test(text) ? { n, verdict: 'ours', anchor: 'one swipe' }
  : /deliver/i.test(text) ? { n, verdict: 'category', who: 'Thuisbezorgd', words: '"Hungry? We deliver."' }
    : { n, verdict: 'anyone', who: 'a phone network', words: 'Life is better with friends' })), status: 200 };
// The rewrite after a failed check (jobs.js rewriteGeneric). By default its versions fail again, so the originals stay.
const rewriter = { answer: p => items(p).map(({ n, text }) => ({ n, text: `${text}, but louder`, anchor: 'none', anchor_words: '', changed: 'louder' })) };
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  const p = JSON.parse(opts.body).messages[0].content;
  prompts.push(p);
  let answer;
  if (/THE SWAP TEST/.test(p)) {
    if (judge.status !== 200) return new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: judge.status });
    answer = judge.answer(p);
  } else if (/failed the swap test/.test(p)) answer = rewriter.answer(p);
  else if (/concepts for this Core Message/.test(p)) answer = CONCEPTS;
  else if (/lines for each family/.test(p)) answer = [{ family: 'campaign', text: 'Dinner, decided. Swipe.', angle: 'Too tired to choose', why: 'w' },
    { family: 'end_card', text: 'Life is better with friends', angle: 'Too tired to choose', why: 'w' }];
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: USAGE }), { status: 200 });
};

const swaptest = await import('../lib/swaptest.js');
const claude = await import('../lib/claude.js');
const jobs = await import('../lib/jobs.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await realFetch(base + u, { headers: { cookie } })).text();
const post = (u, body) => realFetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const verdict = (table, where, ...p) => JSON.parse(one(`SELECT swap_test FROM ${table} WHERE ${where}`, ...p).swap_test || 'null');

const sid = Number(run(`INSERT INTO sprints (number, core_message, hypothesis, angles) VALUES (1, 'The hardest part of food is choosing.', 'h', ?)`,
  JSON.stringify(['Too tired to choose'])).lastInsertRowid);
run(`INSERT INTO test_rules (sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);

test('a verdict counts only with the quoted words; anything else is unclear', () => {
  assert.deepEqual(swaptest.clean({ verdict: 'Category', who: 'Uber Eats', words: '“Hungry? We deliver.”' }),
    { verdict: 'category', who: 'Uber Eats', words: 'Hungry? We deliver.', anchor: '' });
  assert.deepEqual(swaptest.clean({ verdict: 'anyone', who: 'a bank', words: '' }), { verdict: 'unclear', who: '', words: '', anchor: '' }, 'no quote, no flag');
  assert.equal(swaptest.clean({ verdict: 'generic', words: 'x' }).verdict, 'unclear', 'outside the list');
  assert.deepEqual(swaptest.clean({ verdict: 'ours', anchor: '"one swipe"', words: 'ignored' }), { verdict: 'ours', who: '', words: '', anchor: 'one swipe' });
  assert.equal(swaptest.clean(null), null);
  assert.equal(swaptest.unbrand('FeedMe and Feed Me and @feedmeplzthanks, but not feedback'), '[brand] and [brand] and @[brand], but not feedback');
  const r = swaptest.rate([{ verdict: 'ours' }, { verdict: 'category' }, { verdict: 'anyone' }, { verdict: 'ours' }, { verdict: 'unclear' }, null]);
  assert.deepEqual(r, { checked: 5, clear: 4, ours: 2, category: 1, anyone: 1, unclear: 1, share: 0.5 }, 'unclear is counted apart, unchecked not at all');
  assert.equal(swaptest.rate([null]).share, null);
});

test('concepts are judged after they are saved, with FeedMe\'s name hidden, in a trace of their own', async () => {
  prompts.length = 0;
  await jobs.concepts(sid);
  assert.equal(one('SELECT concepts_status FROM sprints WHERE id = ?', sid).concepts_status, 'done');
  assert.equal(prompts.length, 4, 'one generation, one swap test, one rewrite of what failed, one swap test of the rewrites');
  const p = prompts[1];
  assert.match(p, /THE SWAP TEST/);
  assert.match(p, /^1\. \[concept, Skit 9s\] "\[brand\]: one swipe and the group chat goes quiet" \| mechanism: the \[brand\] swipe ends the debate$/m);
  assert.doesNotMatch(p.split('THE SWAP TEST')[1], /FeedMe:|the FeedMe swipe/, 'the name is hidden in the items');
  assert.doesNotMatch(p, /prescore|Too tired to choose|Creative playbook/, 'the judge sees the copy, not the brief or Claude\'s scores');

  assert.deepEqual(verdict('concepts', `hook LIKE '%one swipe%'`), { verdict: 'ours', who: '', words: '', anchor: 'one swipe' });
  assert.deepEqual(verdict('concepts', `hook = 'Hungry? We deliver.'`), { verdict: 'category', who: 'Thuisbezorgd', words: 'Hungry? We deliver.', anchor: '' });
  assert.equal(verdict('concepts', `hook = 'Life is better with friends'`).verdict, 'anyone');
  const g = all(`SELECT task, arm, sprint_id FROM generations ORDER BY id`);
  assert.deepEqual(g.map(x => [x.task, x.arm, x.sprint_id]), [['concepts', 'full', sid], ['swap', null, sid], ['rewrite', null, sid], ['swap', null, sid]]);

  // only what failed goes back, once, with the words the judge quoted; a rewrite that fails again leaves the original
  assert.match(prompts[2], /These pieces failed the swap test/);
  assert.match(prompts[2], /^1\. \[concept hook for a Static, one on-screen hook\] "Hungry\? We deliver\." \| Thuisbezorgd could post it, because of: "Hungry\? We deliver\."$/m);
  assert.doesNotMatch(prompts[2], /one swipe and the group chat/, 'what passed is not rewritten');
  assert.match(prompts[3], /^1\. \[concept, Static\] "Hungry\? We deliver\., but louder"/m);
  const record = JSON.parse(one(`SELECT swap_rewrite FROM concepts WHERE hook = 'Hungry? We deliver.'`).swap_rewrite);
  assert.equal(record.kept, 'original');
  assert.equal(record.to, 'Hungry? We deliver., but louder');
  assert.equal(one(`SELECT swap_rewrite FROM concepts WHERE hook LIKE '%one swipe%'`).swap_rewrite, null);
});

test('the verdict stays hidden until the Gate 1 vote, then comes back with the vote and on the page', async () => {
  const c = one(`SELECT id FROM concepts WHERE hook = 'Hungry? We deliver.'`);
  assert.match(await get(`/concepts/${c.id}`), /<dt>Swap test<\/dt><dd>hidden until Gate 1/);
  const sprintPage = await get(`/sprints/${sid}`);
  assert.doesNotMatch(sprintPage, /class="pill (ok|warn|bad)">(only FeedMe|any food app|any brand)</, 'no verdict before Gate 1');
  assert.doesNotMatch(await get('/gates'), /Thuisbezorgd|any food app/, 'not on the Gate 1 card');

  // Dumitru votes on the queue in order: the swipe concept passes, the other two are rejected
  for (const [hook, vote] of [['%one swipe%', '1'], ['Hungry? We deliver.', '0'], ['Life is better with friends', '0']]) {
    const id = one('SELECT id FROM concepts WHERE hook LIKE ?', hook).id;
    const r = await post(`/gates/1/${id}`, { vote, score: vote === '1' ? '4' : '2', reason: vote === '1' ? '' : 'could be any brand' });
    const msg = new URL(r.headers.get('location'), base).searchParams.get('ok');
    if (hook === 'Hungry? We deliver.') assert.match(msg, /Swap test: any food app could post it, e\.g\. Thuisbezorgd \("Hungry\? We deliver\."\)\./);
  }
  const page = await get(`/concepts/${c.id}`);
  assert.match(page, /<dt>Swap test<\/dt><dd><span class="pill warn">any food app<\/span> "Hungry\? We deliver\." <span class="small muted">e\.g\. Thuisbezorgd<\/span>/);
  assert.match(await get(`/sprints/${sid}`), /<span class="pill ok">only FeedMe<\/span>/);
  assert.match(await get('/gates'), /over the last 3 concepts it checked: of the 2 it said another brand could post,\s+you rejected <b>2<\/b>; of the 1 it called only FeedMe, you rejected 0\./);
});

test('lines show their verdict at once; a failed check leaves the work saved and unchecked', async () => {
  await jobs.lines(sid);
  assert.equal(verdict('campaign_lines', `text = 'Dinner, decided. Swipe.'`).verdict, 'ours');
  const page = await get(`/sprints/${sid}`);
  assert.match(page, /swap test: <span class="pill bad">any brand<\/span> "Life is better with friends"/);

  const logged = one(`SELECT COUNT(*) n FROM generations WHERE task = 'swap'`).n;
  judge.status = 400;
  run('DELETE FROM campaign_lines WHERE sprint_id = ?', sid);
  await jobs.lines(sid);
  judge.status = 200;
  assert.equal(one('SELECT lines_status FROM sprints WHERE id = ?', sid).lines_status, 'done');
  assert.deepEqual(all('SELECT swap_test FROM campaign_lines WHERE sprint_id = ?', sid).map(l => l.swap_test), [null, null]);
  assert.equal(one(`SELECT COUNT(*) n FROM generations WHERE task = 'swap'`).n, logged, 'a refused call is not an answer, so it is not logged');
});

test('items go in batches of 20; answers count by number, in any order, and only once', async () => {
  prompts.length = 0;
  const list = Array.from({ length: 25 }, (_, i) => ({ kind: 'line', family: 'campaign', text: i % 2 ? `Swipe line ${i}` : `Plain line ${i}` }));
  const was = judge.answer;
  judge.answer = p => [...items(p).reverse(), { n: 1, verdict: 'anyone', who: 'x', words: 'dup' }, { n: 99, verdict: 'ours' }]
    .map(x => (x.verdict ? x : /Swipe/.test(x.text) ? { n: x.n, verdict: 'ours' } : { n: x.n, verdict: 'anyone', who: 'a gym', words: x.text }));
  const out = await claude.swapTest(list, '-');
  judge.answer = was;
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /Below are 5 pieces of copy/);
  assert.match(prompts[1], /^5\. \[line, campaign\] "Plain line 24"$/m);
  assert.equal(out.length, 25);
  out.forEach((v, i) => assert.equal(v.verdict, i % 2 ? 'ours' : 'anyone', `item ${i}`));
  assert.equal(out[0].words, 'Plain line 0', 'the first answer for a number counts');
});

test('npm run gen:report sums the swap test by side', () => {
  run(`INSERT INTO skill_tests (sprint_id, task, arms, status) VALUES (?, 'lines', '["none","full"]', 'closed')`, sid);
  const tid = one('SELECT MAX(id) id FROM skill_tests').id;
  const add = (arm, v) => run(`INSERT INTO skill_test_items (test_id, arm, run, kind, text, swap_test) VALUES (?, ?, 1, 'line', 't', ?)`, tid, arm, v && JSON.stringify(v));
  [{ verdict: 'anyone', words: 'x' }, { verdict: 'category', words: 'x' }, { verdict: 'ours' }].forEach(v => add('none', v));
  [{ verdict: 'ours' }, { verdict: 'ours' }, { verdict: 'unclear' }, null].forEach(v => add('full', v));
  const engine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const out = execFileSync(process.execPath, ['scripts/generations.js'], { cwd: engine, env: { ...process.env, ...ENV }, encoding: 'utf8' });
  assert.match(out, /The swap test: could another brand post it unchanged\?/);
  assert.match(out, /skills test, none\s+3\s+3\s+1\s+1\s+1\s+0\s+33\.3%/);
  assert.match(out, /skills test, full\s+4\s+3\s+2\s+0\s+0\s+1\s+100\.0%/);
  assert.match(out, /sprint concepts\s+3\s+3\s+1\s+1\s+1\s+0\s+33\.3%/);
});

test('a rewrite that only FeedMe could post replaces the text; both versions are kept and shown', async () => {
  const was = rewriter.answer;
  rewriter.answer = p => items(p).map(({ n, text }) => (text === 'Life is better with friends'
    ? { n, text: 'One swipe. Friends agree.', anchor: 'the swipe', anchor_words: 'One swipe', changed: 'Built on the swipe.' }
    : { n, text: `${text}, but louder`, anchor: '', anchor_words: '', changed: '' }));
  run('DELETE FROM campaign_lines WHERE sprint_id = ?', sid);
  await jobs.lines(sid);
  rewriter.answer = was;
  const l = one(`SELECT * FROM campaign_lines WHERE sprint_id = ? AND family = 'end_card'`, sid);
  assert.equal(l.text, 'One swipe. Friends agree.');
  assert.equal(l.anchor, 'the swipe');
  assert.equal(JSON.parse(l.swap_test).verdict, 'ours');
  const record = JSON.parse(l.swap_rewrite);
  assert.equal(record.kept, 'rewrite');
  assert.equal(record.from, 'Life is better with friends');
  assert.equal(record.before.verdict, 'anyone');
  assert.match(await get(`/sprints/${sid}`), /rewritten after the swap test, before: "Life is better with friends" · Built on the swipe\./);
});
