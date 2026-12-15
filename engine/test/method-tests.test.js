// The content method's tests (method/TESTS.md, 12 Oct 2026) as proposed experiments on the Brand brain. The table is read
// by its column names; each test becomes a precedent of kind method_test, Open until someone tries it; seeding twice adds
// nothing; a result keeps the test card's shape (what we tried, on which pieces, how it came out, how strong); only a
// person sets a strength. Nothing here calls a model or pays: every request off this machine fails the test.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-method-tests-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
});
const REPO_METHOD = path.resolve(import.meta.dirname, '..', '..', 'method');

// No paid call, no call off this machine at all.
const realFetch = globalThis.fetch;
const offMachine = [];
globalThis.fetch = (url, opts) => {
  const u = String(url?.url || url);
  if (!/^http:\/\/127\.0\.0\.1:/.test(u)) { offMachine.push(u); return Promise.reject(new Error(`no network in this test: ${u}`)); }
  return realFetch(url, opts);
};

const { one, all, run } = await import('../lib/db.js');
const { createApp } = await import('../server.js');
const P = await import('../lib/precedents.js');
const M = await import('../lib/methodtests.js');

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
  (await import('../lib/db.js')).run("UPDATE memberships SET role = 'viewer' WHERE user_id = 2");   // Alina reads: owners and editors edit the Brain now (Dec 2026), a viewer reads only
});
after(() => {
  server.close();
  globalThis.fetch = realFetch;
  delete process.env.ENGINE_METHOD_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const rows = () => all("SELECT * FROM precedents WHERE kind = 'method_test' ORDER BY id");
const evidence = key => all(`SELECT e.* FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.kind = 'method_test' AND p.value = ? ORDER BY e.id`, key);
const card = (page, key) => { const at = page.indexOf(`id="test-${key}"`); return at < 0 ? '' : page.slice(at, page.indexOf('</article>', at)); };

// ---------------------------------------------------------------- the parser
test('TESTS.md reads as 16 tests: question, change, the notes they feed, cost, all waiting for a yes', () => {
  const r = M.parseTests(fs.readFileSync(path.join(REPO_METHOD, 'TESTS.md'), 'utf8'));
  assert.equal(r.tests.length, 16);
  assert.deepEqual(r.tests.map(t => t.key), Array.from({ length: 16 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`));
  const t08 = r.tests.find(t => t.key === 'T08');
  assert.match(t08.question, /Seedance 2\.0 Mini speak a quoted line/);
  assert.match(t08.change, /6 words, 8 words, 14 words/);
  assert.deepEqual(t08.notes, ['line-length-math', 'lip-sync-from-audio', 'P02']);
  assert.equal(t08.cost, 1.08);
  assert.equal(r.tests.find(t => t.key === 'T10').cost, 2.56);
  assert.equal(r.tests.find(t => t.key === 'T16').cost, 0, 'the accounts test has no generation cost');
  assert.ok(r.tests.every(t => t.needsYes === true && t.question && t.change && t.notes.length));
  assert.equal(Math.round(r.tests.reduce((s, t) => s + t.cost, 0) * 100) / 100, 17.15);
  assert.deepEqual(r.order, ['T08', 'T10', 'T03', 'T01', 'T09'], 'the order if money is tight');
  // Every note a test feeds is in the method (a note, or a playbook such as P02).
  for (const t of r.tests) for (const id of t.notes) assert.ok(M.note(id), `${t.key} feeds ${id}, which the method has`);
  assert.equal(M.note('P02').title, 'A talking-head reel');
  assert.equal(M.note('closing-frame').status, 'contested');
});

test('the parser reads the table by its column names, and survives reordered columns, escaped pipes and loose cells', () => {
  const md = `# Tests\n\nSome text | with a pipe.\n\n` +
    `Cost | # | Question | What we change | Notes it feeds | Extra\n` +
    `---:|:--|---|---|---|---\n` +
    `$1.20 | T3 | **Does** a \`short\` prompt win? | 40 words \\| 250 words | [[prompt-size-by-job]]; [one](notes/x.md) , prompt-size-by-job | x\n` +
    `free | 7 | Warm-up? | four accounts | warm-up-and-cadence | \n` +
    `|  |  |  |  |  |  |\n` +
    `\n**Order if money is tight:** 07, 03, 99.\n`;
  const r = M.parseTests(md);
  assert.deepEqual(r.tests.map(t => [t.key, t.cost]), [['T03', 1.2], ['T07', 0]]);
  assert.equal(r.tests[0].question, 'Does a short prompt win?');
  assert.equal(r.tests[0].change, '40 words | 250 words');
  assert.deepEqual(r.tests[0].notes, ['prompt-size-by-job', 'one']);
  assert.deepEqual(r.order, ['T07', 'T03'], 'a number that is not a test is left out');
  // Comma decimals, and a cost nobody wrote.
  const r2 = M.parseTests('| # | Question | Cost |\n|---|---|---|\n| 1 | A? | 0,72 USD |\n| 2 | B? | ? |\n');
  assert.deepEqual(r2.tests.map(t => t.cost), [0.72, null]);
});

test('a broken table is said out loud, not read as fewer tests', () => {
  assert.throws(() => M.parseTests('# Nothing here\n\nNo table.'), /no table/);
  assert.throws(() => M.parseTests('| # | Question |\n|---|---|\n'), /no rows/);
  assert.throws(() => M.parseTests('| # | Question |\n|---|---|\n| 1 | A? |\n| 01 | B? |\n'), /test 01 is there twice/);
  assert.throws(() => M.parseTests('| # | Question |\n|---|---|\n| one | A? |\n'), /not a test number/);
  assert.throws(() => M.parseTests('| # | Question |\n|---|---|\n| 1 |  |\n'), /no question/);
});

test('a result note keeps the test card\'s shape, and reads back', () => {
  const c = { tried: 'with and without the closing line', pieces: '#4, #5', result: 'The\nlast frames held.', cost: '1.08 USD', next: 'Adapt it' };
  const n = M.noteOf(c);
  assert.equal(n.split('\n').length, 5);
  assert.deepEqual(M.cardOf(n), { ...c, result: 'The last frames held.' });
  assert.deepEqual(M.cardOf('a note written by hand'), { result: 'a note written by hand' });
});

// ---------------------------------------------------------------- the seed
test('the seed adds the 16 tests once, Open; a dry run and a second run add nothing', () => {
  const dry = M.seed({ dryRun: true });
  assert.equal(dry.added.length, 16);
  assert.equal(rows().length, 0, 'a dry run writes nothing');
  const first = M.seed();
  assert.deepEqual([first.tests, first.added.length, first.changed.length, first.kept.length], [16, 16, 0, 0]);
  const list = rows();
  assert.equal(list.length, 16);
  assert.ok(list.every(r => r.strength === 'open' && r.source === 'proposal' && r.set_by === null), 'proposed, untried, nobody set it');
  assert.match(list[0].description, /^Does a closing sentence stop the last frames reverting\? Change: 6 s talking clip/);
  const again = M.seed();
  assert.deepEqual([again.added.length, again.changed.length, again.kept.length], [0, 0, 16]);
  assert.equal(rows().length, 16, 'nothing twice');
  assert.equal(all("SELECT * FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.kind = 'method_test'").length, 0, 'no evidence made up');
});

test('the tests have their own group: they stay out of "What our pieces show"', () => {
  assert.ok(!P.overview().kinds.some(k => k.kind === 'method_test'));
});

// ---------------------------------------------------------------- the page
test('the Tests group shows each test: question, state, cost, a yes, the notes it feeds; Dumitru can record a result', async () => {
  const page = (await get('/brand?g=tests')).text;
  assert.equal((page.match(/id="test-T\d\d"/g) || []).length, 16);
  assert.match(page, /<h2 id="h-tests">Tests<\/h2><span class="bb-meta">16 tests · about \$17\.15<\/span>/);
  const t01 = card(page, 'T01');
  assert.match(t01, /Does a closing sentence stop the last frames reverting\?/);
  assert.match(t01, /<span class="pill">Untried</);
  assert.match(t01, /About \$1\.08 · needs a yes/);
  assert.match(t01, /No\. 4 if money is tight/);
  assert.match(t01, /<a href="\/brand\/method\/closing-frame">Give the clip a defined last picture<\/a> <span class="muted">· contested/);
  assert.match(t01, /<a href="\/brand\/method\/failure-end-revert">/);
  assert.match(t01, /Record result/);
  assert.match(card(page, 'T08'), /First if money is tight/);
  assert.match(card(page, 'T08'), /href="\/brand\/method\/P02">A talking-head reel/);
  assert.match(card(page, 'T16'), /No generation cost · needs a yes/);
  // The strength menu has no choice made for the person.
  assert.match(t01, /<option value="" disabled selected>Choose<\/option><option value="experiment">Being tested<\/option><option value="strong">Worked<\/option><option value="didnt_work">Didn&#39;t work<\/option>/);
  // Alina reads the tests; recording is Dumitru's, like the strengths.
  const alina = (await get('/brand?g=tests', 2)).text;
  assert.equal((alina.match(/id="test-T\d\d"/g) || []).length, 16);
  assert.doesNotMatch(alina, /Record result/);
});

test('a result keeps the card\'s shape, and only the person sets the strength', async () => {
  // No strength chosen: nothing is written.
  let r = await post('/brand/tests/T08/result', { tried: 'three line lengths', result: 'lips matched up to 8 words' });
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /err=Choose how strong it is/);
  assert.equal(evidence('T08').length, 0);
  // No result: nothing either.
  r = await post('/brand/tests/T08/result', { strength: 'strong' });
  assert.match(decodeURIComponent(r.headers.get('location')), /err=Say how it came out/);
  // Alina cannot record (the strengths are Dumitru's).
  r = await post('/brand/tests/T08/result', { result: 'x', strength: 'strong' }, 2);
  assert.equal(r.status, 403);
  assert.equal(one("SELECT strength FROM precedents WHERE kind = 'method_test' AND value = 'T08'").strength, 'open');
  // A cost that is not a number.
  r = await post('/brand/tests/T08/result', { result: 'x', strength: 'experiment', cost: 'a lot' });
  assert.match(decodeURIComponent(r.headers.get('location')), /err=The cost is a number/);
  // A test that is not in TESTS.md.
  r = await post('/brand/tests/T99/result', { result: 'x', strength: 'experiment' });
  assert.match(decodeURIComponent(r.headers.get('location')), /err=This test is not in method\/TESTS\.md/);

  r = await post('/brand/tests/t08/result', { tried: 'three line lengths in 4 s', pieces: '#7 and two renders', result: 'Lips matched up to 8 words; 14 words rushed.', cost: '1,08', strength: 'experiment', next: 'adapt' });
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /g=tests&ok=T08: recorded\. Being tested\.#test-T08$/);
  const ev = evidence('T08');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].source, 'result');
  assert.equal(ev[0].production_id, null);
  assert.equal(ev[0].recorded_by, 1);
  assert.equal(ev[0].note, 'Tried: three line lengths in 4 s\nPieces: #7 and two renders\nResult: Lips matched up to 8 words; 14 words rushed.\nCost: 1.08 USD\nNext: Adapt it');
  const p = one("SELECT * FROM precedents WHERE kind = 'method_test' AND value = 'T08'");
  assert.deepEqual([p.strength, p.set_by], ['experiment', 1], 'the strength this person chose');

  const t08 = card((await get('/brand?g=tests')).text, 'T08');
  assert.match(t08, /<span class="pill tint">Being tested</);
  assert.match(t08, /<dt>Result<\/dt><dd>Lips matched up to 8 words; 14 words rushed\.<\/dd>/);
  assert.match(t08, /<dt>Pieces<\/dt><dd><a href="\/productions\/7">#7<\/a> and two renders<\/dd>/);
  assert.match(t08, /<dt>Next<\/dt><dd>Adapt it<\/dd>/);

  // Seeding again keeps the person's strength and the result.
  M.seed();
  assert.equal(one("SELECT strength FROM precedents WHERE kind = 'method_test' AND value = 'T08'").strength, 'experiment');
  assert.equal(evidence('T08').length, 1);
  // And the other agents read the tests with the precedents.
  const data = JSON.parse((await get('/brand/precedents.json')).text);
  assert.equal(data.tests.tests.length, 16);
  assert.equal(data.tests.tests.find(t => t.key === 'T08').results[0].result, 'Lips matched up to 8 words; 14 words rushed.');
});

test('a result on a test the seed has not added yet proposes it first, then records', () => {
  run("DELETE FROM precedents WHERE kind = 'method_test' AND value = 'T13'");
  const r = M.recordResult({ test: 'T13', result: 'Kelvin read better.', strength: 'didnt_work', userId: 1 });
  assert.equal(r.test, 'T13');
  const p = one("SELECT * FROM precedents WHERE kind = 'method_test' AND value = 'T13'");
  assert.deepEqual([p.strength, p.source, p.set_by], ['didnt_work', 'proposal', 1]);
  assert.match(evidence('T13')[0].note, /^Tried: Same portrait, two phrasings, 3 each\nResult: Kelvin read better\.$/, 'what we tried defaults to the change');
  assert.throws(() => M.recordResult({ test: 'T13', result: 'x', strength: 'open' }), /Choose how strong/);
});

test('a note the tests feed opens to read; an unknown one is not found', async () => {
  const r = await get('/brand/method/closing-frame');
  assert.equal(r.status, 200);
  assert.match(r.text, /Give the clip a defined last picture/);
  assert.match(r.text, /Status: contested · 6-clips/);
  assert.match(r.text, /<b>Starting point\.<\/b>/);
  assert.match(r.text, /Tests that feed it: <a href="\/brand\?g=tests#test-T01">T01<\/a>/);
  assert.match(r.text, /<a href="\/brand\/method\/laugh-lands-last">/);
  assert.equal((await get('/brand/method/P02')).status, 200);
  assert.equal((await get('/brand/method/no-such-note')).status, 404);
  assert.equal((await get('/brand/method/..%2F..%2FREADME')).status, 404);
});

test('when TESTS.md changes, the seed updates the question, keeps every strength, and a test taken out stays with its results', () => {
  const copy = path.join(dir, 'method');
  fs.cpSync(REPO_METHOD, copy, { recursive: true });
  const file = path.join(copy, 'TESTS.md');
  const md = fs.readFileSync(file, 'utf8')
    .replace('Does a closing sentence stop the last frames reverting?', 'Does a closing line stop the last frames slipping back?')
    .replace(/^\| 08 \|.*\n/m, '');
  fs.writeFileSync(file, md);
  process.env.ENGINE_METHOD_DIR = copy;
  try {
    const r = M.seed();
    assert.deepEqual([r.tests, r.added, r.changed], [15, [], ['T01']]);
    assert.match(one("SELECT description FROM precedents WHERE kind = 'method_test' AND value = 'T01'").description, /^Does a closing line stop/);
    assert.equal(rows().length, 16, 'nothing deleted');
    const l = M.list();
    assert.equal(l.tests.length, 15);
    assert.deepEqual(l.gone.map(g => [g.key, g.state, g.results.length]), [['T08', 'Being tested', 1]]);
    assert.equal(one("SELECT strength FROM precedents WHERE kind = 'method_test' AND value = 'T08'").strength, 'experiment');
    // A missing TESTS.md is said, not hidden.
    fs.rmSync(file);
    assert.match(M.list().error, /TESTS\.md is not here/);
    assert.match(M.seed().error, /TESTS\.md is not here/);
  } finally { delete process.env.ENGINE_METHOD_DIR; }
});

test('nothing left this machine: no model, no paid call', () => {
  assert.deepEqual(offMachine, []);
});
