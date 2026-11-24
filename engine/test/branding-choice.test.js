// Branding is a choice per piece (Dumitru, 5 Oct 2026: "Not all content needs to be branded. Not everything has to be
// unique."). The swap test measures how branded a piece is and never rewrites by itself; "Make it more FeedMe" rewrites one
// line on request, with "Undo". The branding level (human, light, branded) steers the prompts, and the brand end clip is
// a tick per video, on by default only for a branded piece. Variants keep both.
// Claude is simulated (real mode, a stubbed fetch); Hypit is a fake runner, so nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-branding-'));
const hypitDir = path.join(dir, 'hypit');
for (const f of ['hypit.runtime.json', 'assets/fonts/BarlowCondensed-Bold.ttf']) {
  fs.mkdirSync(path.dirname(path.join(hypitDir, f)), { recursive: true });
  fs.writeFileSync(path.join(hypitDir, f), 'x');
}
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: hypitDir, ENGINE_PRODUCE_MONTHLY_USD: '30', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
});

const clipFile = path.join(dir, 'swipe.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '3', '-pix_fmt', 'yuv420p', clipFile]);

const SCRIPT = {
  framework: 'setup-payoff', hook: 'Five people. One order.', duration: 10,
  beats: [{ start: 0.2, end: 3.6, text: 'Five people. One order.' }, { start: 4, end: 8, text: 'Nobody decides.', style: 'pink' }], voice: [],
  locked: { capture: 'handheld', light: 'one warm lamp from camera-left', cast: [{ name: 'Sam', look: 'a man in his early twenties with curly dark hair and a grey hoodie' }],
    scene: { place: 'a student kitchen at night', palette: 'cream walls, a coral mug', props: ['a coral mug', 'a charger cable', 'a tea towel'] },
    food: [{ name: 'fries', look: 'a paper cone of thick-cut fries' }] },
  shots: [
    { start: 0, end: 4, action: 'Sam waits at the counter', camera: 'medium shot, static', emotion: 'bored, eyes half shut', uses: ['Sam'],
      opening: 'Sam leans on the counter, seen at chest height', prompt: 'Sam drums his fingers on the counter, slowly', end_state: 'Sam still at the counter' },
    { start: 4, end: 10, action: 'the fries arrive; Sam grins', camera: 'medium shot, slow push-in', emotion: 'delighted, a wide grin', uses: ['Sam', 'fries'],
      opening: 'Sam turns to the cone of fries on the counter', prompt: 'Sam leans in toward the fries, grinning', end_state: 'Sam close to the fries' },
  ],
  prompt: 'Vertical 9:16, one continuous take.', caption: 'Nobody decides.', cta: '',
};
const LINES = [{ family: 'campaign', text: 'Dinner, decided.', angle: 'Too tired to choose', why: 'short' },
  { family: 'campaign', text: 'Life is better with friends', angle: 'Too tired to choose', why: 'warm' }];
const realFetch = globalThis.fetch;
const prompts = [];
const textOf = c => (typeof c === 'string' ? c : c.find(x => x.type === 'text').text);
const items = p => [...p.matchAll(/^(\d+)\. \[[^\]]+\] "([^"]*)"/gm)].map(([, n, text]) => ({ n: Number(n), text }));
const taskOf = p => (/THE SWAP TEST/.test(p) ? 'swap' : /asked to make these pieces more FeedMe/.test(p) ? 'rewrite'
  : /lines for each family/.test(p) ? 'lines' : /Write \d+ variants? of it/.test(p) ? 'variants' : /The team uploaded its own/.test(p) ? 'overlay' : 'script');
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  const prompt = textOf(JSON.parse(opts.body).messages[0].content);
  prompts.push(prompt);
  const task = taskOf(prompt);
  const reply = task === 'swap' ? items(prompt).map(({ n, text }) => (/decided/i.test(text) ? { n, verdict: 'category', who: 'Thuisbezorgd', words: 'Dinner, decided.' }
    : { n, verdict: 'anyone', who: 'a phone network', words: 'Life is better with friends' }))
    : task === 'rewrite' ? items(prompt).map(({ n }) => ({ n, text: 'One swipe each. Dinner, decided.', anchor: 'the swipe', anchor_words: 'one swipe', changed: 'built on the swipe' }))
      : task === 'lines' ? LINES
        : task === 'variants' ? [{ title: 'v', beats: [{ start: 0.2, end: 2, text: 'same night again' }], cta: '', caption: 'c', variant_note: 'a phone POV at night' }]
          : task === 'overlay' ? { title: 'Mine', beats: [{ start: 0.3, end: 2.5, text: 'same night again' }], cta: '', caption: 'c', fit_note: '' } : SCRIPT;
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};

const claude = await import('../lib/claude.js');
const jobs = await import('../lib/jobs.js');
const production = await import('../lib/production.js');
const conceptProduction = await import('../lib/concept-production.js');
const endClip = await import('../lib/end-clip.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const UPLOADS = (await import('../lib/brand-files.js')).uploadDir(1);   // brand 1's uploads (lib/brand-files.js)
const { developForm } = await import('../routes/productions.js');

production.setRunner({
  available: () => true,
  build: async ({ onBuild }) => { onBuild('bld_brand_1'); return 'bld_brand_1'; },
  get: async ({ to }) => { fs.copyFileSync(clipFile, to); return to; },
  status: async () => ({ done: true, outcome: 'complete' }),
});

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
const post = (u, body = {}) => realFetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
const tasks = from => prompts.slice(from).map(taskOf);

// A Radar save with one adaptation, so shot lists can be written for it.
const AD = { title: 'Group order', hook: 'Five people. One order.', beats: 'the chat, then the fries', why: 'it is true', anchor: 'none: a human piece', anchor_words: '' };
const itemId = Number(run(`INSERT INTO radar_items (brand_id, url, analysis, analysis_status) VALUES (1, ?, ?, 'done')`, 'https://www.tiktok.com/@x/video/1',
  JSON.stringify({ format_name: 'POV', adaptations: [AD] })).lastInsertRowid);

// ---------------------------------------------------------------- the swap test measures; the button rewrites
test('the swap test only measures: lines are judged once and nothing is rewritten by itself', async () => {
  const sid = Number(run(`INSERT INTO sprints (brand_id, number, core_message, hypothesis, angles) VALUES (1, 1, 'Dinner without the debate', 'h', ?)`, JSON.stringify(['Too tired to choose'])).lastInsertRowid);
  run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (1, ?, 1, 'share_rate', 0.2, 1000, 'k', 'r')`, sid);
  const from = prompts.length;
  await jobs.lines(sid, { count: 2 });
  assert.deepEqual(tasks(from), ['lines', 'swap'], 'the lines and one swap test: no rewrite, no second judge');
  const lines = [one('SELECT * FROM campaign_lines WHERE text = ?', 'Dinner, decided.'), one('SELECT * FROM campaign_lines WHERE text = ?', 'Life is better with friends')];
  assert.deepEqual(lines.map(l => JSON.parse(l.swap_test).verdict), ['category', 'anyone']);
  assert.ok(lines.every(l => l.swap_rewrite === null), 'the originals stay, unrecorded');
  const page = await get(`/sprints/${sid}`);
  assert.match(page, /how branded: <span class="pill ">any food app<\/span>/);
  assert.match(page, /Make it more FeedMe<\/button><span class="muted">one Claude call, about \$0\.01-0\.03<\/span>/);
  assert.doesNotMatch(page, /failed/i, 'never says failed');
});

test('"Make it more FeedMe" rewrites one line in one Claude call, and Undo brings the original back', async () => {
  const l = one('SELECT * FROM campaign_lines WHERE text = ?', 'Life is better with friends');
  const from = prompts.length;
  const r = await post(`/lines/${l.id}/more-feedme`);
  assert.equal(r.status, 302);
  assert.deepEqual(tasks(from), ['rewrite'], 'one call, only for this line');
  assert.match(prompts.at(-1), /1\. \[line, campaign, at most \d+ words\] "Life is better with friends" \| a phone network could post it, because of: "Life is better with friends"/);
  assert.doesNotMatch(prompts.at(-1), /Dinner, decided\./, 'only the line that was clicked');
  const now = one('SELECT * FROM campaign_lines WHERE id = ?', l.id);
  const record = JSON.parse(now.swap_rewrite);
  assert.deepEqual([now.text, now.anchor, now.swap_test, record.by, record.from], ['One swipe each. Dinner, decided.', 'the swipe', null, 'request', 'Life is better with friends']);
  const page = await get(`/sprints/${l.sprint_id}`);
  assert.match(page, /made more FeedMe on request, before: "Life is better with friends"/);
  assert.match(page, new RegExp(`action="/lines/${l.id}/more-feedme/undo"`));
  await post(`/lines/${l.id}/more-feedme/undo`);
  const back = one('SELECT * FROM campaign_lines WHERE id = ?', l.id);
  assert.deepEqual([back.text, JSON.parse(back.swap_test).verdict, back.swap_rewrite], ['Life is better with friends', 'anyone', null]);
  assert.deepEqual(tasks(from), ['rewrite'], 'Undo costs nothing');
});

// ---------------------------------------------------------------- the branding level
test('the three branding levels change the prompts of the shot list, the words on an upload and the variants', async () => {
  const anchor = { anchor: 'group ordering', anchor_words: 'one swipe each' };
  const said = {};
  for (const level of Object.keys(claude.BRANDING)) {
    await claude.writeScript({ concept: { hook: 'Five people. One order.' }, brand: 'rulebook', anchor, branding: level });
    const script = prompts.at(-1);
    await claude.writeOverlay({ brand: 'rulebook', kind: 'photo', duration: 7, anchor, branding: level });
    const overlay = prompts.at(-1);
    await claude.writeVariants({ brand: 'rulebook', axis: 'caption', count: 1, parent: { title: 't', beats: [{ start: 0.2, end: 2, text: 'x' }] }, duration: 10, branding: level, anchor });
    said[level] = [script, overlay, prompts.at(-1)];
  }
  for (const p of said.human) {
    assert.match(p, /Branding: human, no brand\. Make it a relatable, human piece/);
    assert.doesNotMatch(p, /Show or say the anchor within the piece/);
  }
  assert.match(said.human[0], /cta \(the end-card line, at most 5 words; may be empty\)/, 'a human piece may end without an end card');
  for (const p of said.light) assert.match(p, /Branding: light\. Its anchor \(what only FeedMe has\): group ordering \("one swipe each"\)\. Use at most one FeedMe code, only where it fits naturally .*none is fine/);
  for (const p of said.branded) assert.match(p, /Branding: branded\. Its anchor .* Show or say the anchor within the piece, through FeedMe's real codes/);
  assert.equal(claude.anchorRule(null), claude.anchorRule(null, { branding: 'light' }), 'light is the default');
  assert.match(claude.anchorRule({ anchor: 'none: a human piece' }, { branding: 'branded' }), /Pick its anchor from the brand brain first/, '"none" is no anchor');
});

test('the adaptation chat asks for no anchor: the team\'s words decide how branded a piece is', async () => {
  const from = prompts.length;
  const a = { format_name: 'POV', structure: [{ t: '0-2s', block: 'hook', what: 'x' }], adaptations: [] };
  await claude.adaptChat({ item: { url: 'u', platform: 'tiktok' }, analysis: a, brand: 'rulebook', messages: [{ role: 'user', name: 'Alina', text: 'no brand at all' }] }).catch(() => null);
  const [chat] = prompts.slice(from);
  // The chat is a short editor prompt (#55): the team's words win, and nothing in it asks for an anchor.
  assert.doesNotMatch(chat, /is not done: rewrite it|Before writing each piece, pick its anchor/);
});

test('the level is stored per production from the shot-list forms and the upload; light by default', async () => {
  const light = production.develop(itemId, 0, {});
  assert.deepEqual([production.get(light).branding, production.get(light).end_clip_on], ['light', 0]);
  await production.writeScript(light);
  assert.match(prompts.at(-1), /Branding: light\./);
  run(`UPDATE productions SET status = 'done' WHERE id = ?`, light);
  const r = await post(`/radar/${itemId}/adaptations/0/develop`, { branding: 'human', duration: '10' });
  const human = Number(r.headers.get('location').split('/').pop());
  assert.equal(production.get(human).branding, 'human');
  await new Promise(res => setTimeout(res, 50));
  assert.match(prompts.at(-1), /Branding: human, no brand/);
  assert.match(await get(`/productions/${human}`), /branding: human, no brand/);
  run(`UPDATE productions SET status = 'done' WHERE id = ?`, human);
});

// The 90/10 rule (Dumitru, 7 Oct 2026): most pieces look hand-made, so FeedMe's colours and typeface reach a shot list's
// prompt only at the branded level. The brand brain's entries arrive as precedents, with their strength.
test('the brand look reaches the shot list only for a branded piece; the entries carry their strength', async () => {
  const light = production.develop(itemId, 0, {});
  await production.writeScript(light);
  assert.doesNotMatch(prompts.at(-1), /Code: colours|Code: typeface|#FF2F89|Lilita One for headlines/, 'light: no brand look');
  assert.match(prompts.at(-1), /^- \[strong precedent\] Final test: /m);
  run(`UPDATE productions SET status = 'done' WHERE id = ?`, light);
  const branded = production.develop(itemId, 0, { branding: 'branded' });
  await production.writeScript(branded);
  assert.match(prompts.at(-1), /^- \[strong precedent\] Code: colours: Cream #FCF1D4, ink #16100C, pink #FF2F89/m);
  assert.match(prompts.at(-1), /^- \[strong precedent\] Code: typeface: Lilita One for headlines/m);
  run(`UPDATE productions SET status = 'done' WHERE id = ?`, branded);
});

// ---------------------------------------------------------------- the brand end clip, per video
test('the end clip box is ticked by default only for a branded piece', async () => {
  fs.copyFileSync(clipFile, path.join(UPLOADS, 'endclip-test.mp4'));
  endClip.save('endclip-test.mp4', { duration: 3, width: 360, height: 640, audio: false });
  assert.deepEqual(['human', 'light', 'branded', null].map(b => production.endClipChoice(undefined, b)), [false, false, true, false]);
  assert.equal(production.endClipChoice(false, 'branded'), false, 'a person can untick it');
  assert.equal(production.endClipChoice(true, 'human'), true, 'or tick it on a human piece');
  assert.equal(production.wantsEndClip({ branding: 'branded', end_clip_on: null }), true, 'a row without a choice follows its level');
  assert.equal(production.wantsEndClip({ branding: 'light', end_clip_on: null }), false);
  const form = String(developForm(itemId, 0, AD, null));
  assert.match(form, /<input type="checkbox" name="end_clip" value="1" data-follows="branding" > Add the brand end clip \(3 s\)/, 'unticked for the default level');
  assert.match(form, /<option value="light" [^>]*selected>Light<\/option>/);
});

test('the end clip is in the video only when ticked; the length and the page follow the choice', async () => {
  const made = {};
  for (const tick of [true, false]) {
    const id = production.develop(itemId, 0, { branding: 'branded', endClip: tick });
    await production.writeScript(id);
    assert.equal(production.get(id).end_clip_on, tick ? 1 : 0);
    const page = await get(`/productions/${id}`);
    assert.match(page, tick ? /<b>Brand end clip:<\/b> ticked\. 3 s of the real app play after the shots.*The video will be 13 s/ : /<b>Brand end clip:<\/b> not added\. The video will be 10 s/);
    await production.startGenerate(id, 1);
    await production.approveClips(id, 1); // the yes after the pictures (two-step.test.js)
    const svml = fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'authors', 'main.svml'), 'utf8');
    made[tick] = { p: production.get(id), svml };
    run(`UPDATE productions SET status = 'done' WHERE id = ?`, id);
  }
  assert.match(made.true.svml, /<asset:Video id="end-clip"/);
  assert.doesNotMatch(made.false.svml, /end-clip/);
  assert.deepEqual([production.lengthOf(made.true.p), production.lengthOf(made.false.p)], [13, 10]);
  assert.equal(made.false.p.end_clip, null, 'nothing recorded when not ticked');
});

test('the words start from the level: TikTok Classic on a human or light piece, the brand look when Branded', async () => {
  const svmlOf = async branding => {
    const id = production.develop(itemId, 0, { branding, endClip: false });
    await production.writeScript(id);
    await production.startGenerate(id, 1);
    await production.approveClips(id, 1); // the yes after the pictures (two-step.test.js)
    run(`UPDATE productions SET status = 'done' WHERE id = ?`, id);
    return fs.readFileSync(path.join(hypitDir, 'productions', 'engine', `p${id}`, 'authors', 'main.svml'), 'utf8');
  };
  for (const level of ['human', 'light']) {
    const svml = await svmlOf(level);
    assert.match(svml, /font=\{native\}/, level);
    assert.match(svml, /style=\{tiktok-classic-beat-pink\}/, `${level}: the "pink" beat is drawn in TikTok Classic`);
    assert.doesNotMatch(svml, /LilitaOne|#FF2F89|motion=\{pop\}/, `${level}: no brand typeface, pink or pop`);
  }
  const branded = await svmlOf('branded');
  assert.match(branded, /<asset:Font id="display" [^>]*LilitaOne-Regular\.ttf/);
  assert.match(branded, /style=\{beat-pink\} motion=\{pop\}/);
  assert.ok(fs.existsSync(path.join(hypitDir, 'assets', 'fonts', 'TikTokSans-Bold.ttf')), 'TikTok Sans is copied for Hypit');
});

test('the generate form saves the tick; a concept\'s "Make the video" takes the level and the box', async () => {
  const id = production.develop(itemId, 0, { branding: 'branded' });
  assert.equal(production.get(id).end_clip_on, 1, 'branded: ticked by default');
  await production.writeScript(id);
  await production.startGenerate(id, 1, { endClip: false });
  await production.approveClips(id, 1); // the yes after the pictures (two-step.test.js)
  assert.equal(production.get(id).end_clip_on, 0);
  assert.equal(production.get(id).end_clip, null);
  run(`UPDATE productions SET status = 'done' WHERE id = ?`, id);
  const sid = one('SELECT id FROM sprints LIMIT 1').id;
  const cid = Number(run(`INSERT INTO concepts (brand_id, sprint_id, angle, hook, mechanism, format, status, source) VALUES (1, ?, 'a', 'Five people. One order.', 'm', 'Skit', 'approved', 'claude')`, sid).lastInsertRowid);
  const pid = conceptProduction.develop(cid, { branding: 'human', endClip: true });
  assert.deepEqual([production.get(pid).branding, production.get(pid).end_clip_on], ['human', 1]);
  await conceptProduction.writeScript(pid);
  assert.match(prompts.at(-1), /Branding: human, no brand/);
  assert.match(prompts.at(-1), /Keep its hook and its mechanism, and its anchor when it has one\./);
});

// ---------------------------------------------------------------- variants keep both
test('variants keep their parent\'s branding level and end clip choice, and write at that level', async () => {
  const parent = production.develop(itemId, 0, { branding: 'human', endClip: true });
  await production.writeScript(parent);
  run(`UPDATE productions SET status = 'done', outputs = '[]' WHERE id = ?`, parent);
  const ids = await production.createVariants(parent, { axis: 'style', count: 2 });
  for (const id of ids) assert.deepEqual([production.get(id).branding, production.get(id).end_clip_on], ['human', 1]);
  const from = prompts.length;
  await production.runVariants(parent, ids);
  const written = prompts.slice(from);
  assert.match(written.find(p => taskOf(p) === 'variants'), /Branding: human, no brand/, 'the variants are written at the parent\'s level');
  assert.ok(written.filter(p => taskOf(p) === 'script').every(p => /Branding: human, no brand/.test(p)), 'and so are their shot lists');
  assert.ok(!written.some(p => taskOf(p) === 'rewrite'), 'no rewrite by itself');
});
