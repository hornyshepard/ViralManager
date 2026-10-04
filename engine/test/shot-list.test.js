// The shot list (lib/shots.js, creative/4-create/create-shot-list.md): the lock, one prompt per shot composed in code,
// the checks, the concept page and the shots.json export. Claude is simulated (real mode, a fixed script).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-shots-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const SCRIPT = {
  framework: 'setup-payoff', hook: 'Fridge: empty.', duration: 10,
  beats: [{ start: 0.2, end: 3.8, text: 'Fridge: empty.' }, { start: 4.2, end: 8, text: 'Dinner: decided.', style: 'coral' }],
  voice: [{ start: 0.5, end: 2.5, text: 'Nothing. Again.' }, { start: 5, end: 7, text: 'Oh, fries.' }],
  locked: {
    cast: [{ name: 'Sam', look: 'early twenties, curly dark hair, oversized grey hoodie' }, { name: 'blob', look: 'a green slime' },
      { name: 'Sam', look: 'a duplicate' }, { name: 'Ana', look: 'a' }, { name: 'Bo', look: 'b' }],
    scene: { place: 'a student kitchen at night', light: 'one warm lamp', palette: 'cream walls, a coral mug' },
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }],
  },
  shots: [
    { start: 4, end: 10, action: 'the fries arrive', camera: 'close-up, slow push-in', emotion: 'delighted', uses: ['FRIES', 'sam', 'Blob', 'Elvis'],
      prompt: 'A hand slides the fries onto the counter; Sam grins while BLOB peeks over the cone' },
    { start: 0, end: 4, action: 'Sam at the open fridge', camera: 'medium shot, static', emotion: 'bored', uses: ['Sam'], prompt: 'Sam stares into a nearly empty fridge.' },
  ],
  prompt: 'Vertical 9:16, one continuous take.', caption: 'Fridge: empty. #FeedMe', cta: 'Stop scrolling. Just eat.',
};
const realFetch = globalThis.fetch;
const prompts = [];
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  prompts.push(JSON.parse(opts.body).messages[0].content);
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(SCRIPT) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};

const shots = await import('../lib/shots.js');
const { scriptIssues } = await import('../lib/copylint.js');
const jobs = await import('../lib/jobs.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await realFetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text(), headers: r.headers }; };

const sid = Number(run(`INSERT INTO sprints (number, core_message) VALUES (3, 'cm')`).lastInsertRowid);
run(`INSERT INTO test_rules (sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);
const cid = Number(run(`INSERT INTO concepts (sprint_id, hook, source, status) VALUES (?, 'Fridge: empty.', 'claude', 'brand_ok')`, sid).lastInsertRowid);

test('the lock: at most three people, no duplicates, and the mascot on top, with its look from the reference sheet', () => {
  const lock = shots.cleanLock(SCRIPT.locked);
  assert.deepEqual(lock.cast.map(c => c.name), ['Sam', 'Ana', 'Bo', 'BLOB']);
  assert.deepEqual(lock.cast[3], { name: 'BLOB', look: 'the FeedMe mascot, on-model from its reference sheet', mascot: true }, 'Claude\'s "green slime" is dropped');
  assert.equal(lock.scene.light, 'one warm lamp');
  assert.equal(shots.cleanLock(null), null);
  const t = v => Math.min(10, Math.max(0, Number(v) || 0));
  assert.deepEqual(shots.cleanShot(SCRIPT.shots[0], t, lock).uses, ['Sam', 'BLOB', 'fries'], 'locked names only, in the lock\'s spelling and order');
});

test('a shot that names the mascot or a locked dish gets its look, even when Claude left it out', () => {
  // Concept #19, 4 Oct 2026: BLOB acted in three shots but was in neither the cast nor any shot's "uses".
  const raw = [{ start: 0, end: 2.5, prompt: 'BLOB opens the fridge and stares at the empty shelves', uses: [] },
    { start: 2.5, end: 5, prompt: "Roomie's hand, a BLOBBY lamp", uses: [] }];
  const lock = shots.cleanLock({ cast: [{ name: 'Roomie', look: 'messy bun' }], food: [{ name: 'empty shelves', look: 'a jar of pickles' }], scene: { place: 'k' } }, raw);
  assert.deepEqual(lock.cast.map(c => c.name), ['Roomie', 'BLOB']);
  const [a, b] = raw.map(s => shots.cleanShot(s, Number, lock));
  assert.deepEqual(a.uses, ['BLOB', 'empty shelves']);
  assert.deepEqual(b.uses, ['Roomie'], 'whole words only');
  assert.match(shots.compose({ locked: lock }, a), /BLOB is the FeedMe mascot, on-model from its reference sheet\. empty shelves: a jar of pickles\./);
  assert.equal(shots.cleanLock({ cast: [], scene: {} }, raw.slice(1)).cast.length, 0, 'no mascot when no shot names it');
  assert.deepEqual([a, { start: 0, end: 6.2 }, { start: 0, end: 5 }].map(shots.billed), [4, 7, 5], 'whole seconds, at least 4');
});

test('each shot\'s prompt is composed in code: its direction, the looks it uses, the scene and the fixed rules', () => {
  const lock = shots.cleanLock(SCRIPT.locked);
  const t = v => Number(v);
  const script = { ...SCRIPT, locked: lock, shots: SCRIPT.shots.map(s => shots.cleanShot(s, t, lock)) };
  const p = shots.compose(script, script.shots[0]);
  assert.equal(p, 'A hand slides the fries onto the counter; Sam grins while BLOB peeks over the cone. '
    + 'Sam: early twenties, curly dark hair, oversized grey hoodie. BLOB is the FeedMe mascot, on-model from its reference sheet. '
    + 'fries: a paper cone of thick-cut fries. Scene: a student kitchen at night; one warm lamp; palette cream walls, a coral mug. ' + shots.RULES);
  assert.doesNotMatch(shots.compose(script, script.shots[1]), /fries|BLOB/, 'only what the shot uses');
  assert.equal(shots.compose({ ...script, locked: null }, script.shots[0]), '');
  assert.deepEqual(shots.voiceFor(script, { start: 0, end: 4 }), ['Nothing. Again.']);
  assert.deepEqual(shots.voiceFor(script, { start: 4, end: 10 }), ['Oh, fries.']);
});

test('shot checks: from 0 to the end, no gaps or overlaps, 1.5 to 10 s, a prompt each; old scripts are not checked', () => {
  const lock = shots.cleanLock(SCRIPT.locked);
  const s = (start, end, prompt = 'p') => ({ start, end, prompt, uses: [] });
  const check = list => shots.issues({ duration: 15, locked: lock, shots: list });
  assert.deepEqual(check([s(0, 5), s(5, 15)]), []);
  assert.deepEqual(check([s(0.5, 5), s(5, 14)]), ['shot 1 starts at 0.5s (from 0)', 'the shots end at 14s, before the video (15s)']);
  assert.deepEqual(check([s(0, 1), s(1, 12), s(12.5, 15, '')]), ['shot 1: 1s (min 1.5s)', 'shot 2: 11s (max 10s, one clip)', 'gap between shot 2 and shot 3', 'shot 3: no prompt']);
  assert.deepEqual(check([s(0, 6), s(5, 15)]), ['shot 2 overlaps shot 1']);
  assert.deepEqual(shots.issues({ duration: 10, locked: { ...lock, scene: { place: '' } }, shots: [] }), ['lock: no scene', 'no shots']);
  assert.deepEqual(shots.issues({ duration: 10, shots: [{ start: 0, end: 10, action: 'old' }] }), [], 'written before the lock');
});

test('a written script carries the lock and one prompt per shot, on the page and in shots.json', async () => {
  await jobs.script(cid, 10);
  const p = prompts.at(-1);
  assert.match(p, /A video model forgets between shots/, 'the slip-box note is in the script prompt');
  assert.match(p, /locked \(what looks the same in every shot/);
  assert.match(p, /each 1\.5-10 s/);
  const sc = JSON.parse(one('SELECT script FROM concepts WHERE id = ?', cid).script);
  assert.deepEqual(sc.shots.map(s => [s.start, s.end]), [[0, 4], [4, 10]], 'in time order');
  assert.deepEqual(scriptIssues(sc), []);

  const page = (await get(`/concepts/${cid}`)).text;
  assert.match(page, /<h3>The same in every shot<\/h3>/);
  assert.match(page, /<b>BLOB<\/b>: the FeedMe mascot, on-model from its reference sheet/);
  assert.match(page, /<td class="time">0–4 s<\/td>/);
  assert.match(page, /Sam stares into a nearly empty fridge\. Sam: early twenties/);
  assert.match(page, /<td>&quot;Oh, fries\.&quot;<\/td>/);
  assert.match(page, /Download the shot list/);
  assert.match(page, /Video to generate: 10 s for 2 shots/);
  assert.match(page, /Timing and copy checks pass/);

  const r = await get(`/concepts/${cid}/shots.json`);
  assert.match(r.headers.get('content-disposition'), /fm-s03-c\d+-shots\.json/);
  const list = JSON.parse(r.text);
  assert.equal(list.duration, 10);
  assert.deepEqual(list.shots.map(s => [s.n, s.seconds, s.billed_seconds, s.voice]), [[1, 4, 4, ['Nothing. Again.']], [2, 6, 6, ['Oh, fries.']]]);
  assert.equal(list.billed_seconds, 10);
  assert.ok(list.shots.every(s => s.prompt.endsWith(shots.RULES)));
  assert.deepEqual(list.issues, []);
  assert.equal(list.provenance.concept_id, cid);

  const item = JSON.parse((await get(`/concepts/${cid}/campaign.json`)).text);
  assert.deepEqual(Object.keys(item), ['id', 'title', 'source_url', 'idea', 'duration', 'seed', 'prompt', 'hook', 'beats', 'voice', 'caption', 'cta', 'provenance'],
    'the make_videos.py item keeps its shape');
});

test('a script from before the shot list still shows, with a hint, and has no shots.json', async () => {
  run('UPDATE concepts SET script = ? WHERE id = ?', JSON.stringify({ framework: 'setup-payoff', duration: 10, hook: 'h', beats: [{ start: 0.2, end: 3, text: 'h' }],
    voice: [], shots: [{ start: 0, end: 10, action: 'one take' }], prompt: 'p', caption: 'c', cta: 'Swipe.' }), cid);
  const page = (await get(`/concepts/${cid}`)).text;
  assert.match(page, /<li>0–10 s · one take<\/li>/);
  assert.match(page, /write the script again for the lock and one prompt per shot/);
  assert.doesNotMatch(page, /Download the shot list/);
  assert.equal((await get(`/concepts/${cid}/shots.json`)).status, 404);
});
