// One checker for a Figma piece (lib/figma-check.js, research/figma-plugin/PLAN.md §1.5, decision 3): ported from
// creative/studio/figma-artworks/qa/check_piece.py. A reading with every fault planted on purpose gets each of the 12
// checks, and the same findings as the Python checker when python3 is here (C100). The API answers the plugin and Claude
// with the brand's facts from Vetto (C95); a viewer, a wrong reading or a wrong node id are refused.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-figma-check-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const fc = await import('../lib/figma-check.js');
const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');
const QA = new URL('../../creative/studio/figma-artworks/qa/', import.meta.url).pathname;
const FEEDME = JSON.parse(fs.readFileSync(path.join(QA, 'brands/feedme.json'), 'utf8'));

let server, base, key, viewer;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Vera', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  viewer = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', ?)`, uid, viewer);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { body, auth = key } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

// Layers in the reader's shape (pre-order: i is the index, p the parent, b = [x, y, w, h] in the frame).
const S = (c, o = 1) => ({ t: 'SOLID', o, c });
const T = (i, n, c, b, { fam = 'Onest', sty = 'Regular', sz = 40, fill = S('#1A1A1A'), miss = 0, ...more } = {}) =>
  ({ i, id: `1:${i}`, n, k: 'TEXT', p: 0, v: 1, b, op: 1, f: fill ? [fill] : undefined, tx: { c, fam, sty, sz, miss, mixed: 0, auto: 'HEIGHT' }, ...more });
const R = (i, n, b, f, more = {}) => ({ i, id: `1:${i}`, n, k: 'RECTANGLE', p: 0, v: 1, b, op: 1, f, ...more });
// A 9:16 story with every fault planted.
const STORY = { root: { id: '1:0', name: 'Planted faults · 9:16', w: 1080, h: 1920, type: 'FRAME' }, nodes: [
  { i: 0, id: '1:0', n: 'Planted faults · 9:16', k: 'FRAME', p: null, v: 1, b: [0, 0, 1080, 1920], op: 1, f: [S('#FFFFFF')] },
  R(1, 'photo', [0, 300, 1080, 600], [{ t: 'IMAGE', o: 1, img: 1 }]),
  T(2, 'grey on photo', 'Order with friends', [100, 400, 600, 80], { fill: S('#888888') }),
  T(3, 'pale words', 'Small pale words here', [100, 1000, 600, 40], { sz: 20, fill: S('#EEEEEE') }),
  T(4, 'gradient words', 'Shiny small words', [100, 1080, 400, 40], { sz: 30, fill: { t: 'GRADIENT_LINEAR', o: 1, s: [['#FF2F89', 1, 0], ['#7B61FF', 1, 1]] } }),
  R(5, 'badge', [600, 1080, 200, 100], [{ t: 'GRADIENT_LINEAR', o: 1, s: [['#FF2F89', 1, 0], ['#FFD400', 1, 1]] }],
    { st: [S('#00C2FF')], sw: 4, fx: [{ t: 'DROP_SHADOW', c: '#FF2F89', a: 0.6, r: 24, ox: 0, oy: 0 }] }),
  T(6, 'too high', 'Way up top', [100, 60, 400, 60], { fam: 'Inter' }),
  T(7, 'off the edge', 'Edge', [1000, 1200, 200, 50]),
  R(8, 'black band', [0, 1300, 1080, 120], [S('#000000')]),
  { i: 9, id: '1:9', n: 'FeedMe face', k: 'INSTANCE', p: 0, v: 1, b: [800, 1450, 100, 100], op: 1, f: [S('#FF2F89')], mc: 'Marks / logo' },
  { i: 10, id: '1:10', n: 'safe zone guide', k: 'FRAME', p: 0, v: 1, b: [72, 270, 868, 978], op: 1 },
  T(11, 'offer', 'Get up to €20 off, split pay', [100, 1560, 600, 40], { sz: 30 }),
  T(12, 'generic', 'A delicious journey', [100, 1610, 600, 40], { sz: 30 }),
  T(13, 'on top', 'Overlapping words', [120, 1565, 500, 40], { sz: 30 }),
] };
// A 300x250 banner: a font this computer lacks, and too heavy at 1x.
const BANNER = { root: { id: '2:0', name: 'Banner · 300x250', w: 300, h: 250, type: 'FRAME' }, export: { png: 400 * 1024, jpg: 210 * 1024 }, nodes: [
  { i: 0, id: '2:0', n: 'Banner · 300x250', k: 'FRAME', p: null, v: 1, b: [0, 0, 300, 250], op: 1, f: [S('#F4EBDD')] },
  { ...T(1, 'headline', 'Monday is on us', [20, 20, 260, 40], { fam: 'Gotham Rounded', sz: 24, miss: 1 }), id: '2:1' },
] };

function python(spec) {
  const py = spawnSync('python3', ['--version']);
  if (py.status !== 0) return null;
  const out = fs.mkdtempSync(path.join(dir, 'py-'));
  const f = path.join(out, 'piece.json');
  fs.writeFileSync(f, JSON.stringify(spec));
  spawnSync('python3', ['-I', path.join(QA, 'check_piece.py'), f, '--brand', 'feedme', '--out', out], { encoding: 'utf8' });
  const name = fs.readdirSync(out).find(x => x.startsWith('check-') && x.endsWith('.json'));
  return JSON.parse(fs.readFileSync(path.join(out, name), 'utf8'));
}

test('C100: every check fires on the planted faults, with the same findings as check_piece.py', (t) => {
  const story = fc.check(STORY, FEEDME), banner = fc.check(BANNER, FEEDME);
  const found = new Set([...story, ...banner].map(r => `${r.check} ${r.level}`));
  for (const want of ['fonts fail', 'contrast fail', 'on-picture fail', 'paint fail', 'safe-zone fail', 'clipping fail', 'clipping warn', 'black warn', 'marks warn',
    'guides warn', 'copy warn', 'facts warn', 'facts fail', 'export fail']) assert.ok(found.has(want), `${want} missing: ${[...found].join(', ')}`);
  const at = (rs, id, chk) => rs.filter(r => r.id === id && r.check === chk).map(r => r.level);
  assert.deepEqual(at(story, '1:3', 'contrast'), ['fail'], 'pale words on white');
  assert.deepEqual(at(story, '1:6', 'safe-zone'), ['fail'], 'too high for 9:16');
  assert.deepEqual(at(story, '1:6', 'fonts'), ['fail'], 'Inter');
  assert.match(banner.find(r => r.check === 'fonts').msg, /missing font Gotham Rounded/);
  assert.match(banner.find(r => r.check === 'export').msg, /210 KB/);
  const s = fc.summary(STORY, story);
  assert.equal(s.result, 'fail');
  assert.deepEqual(s.checks.map(c => c.check), fc.CHECKS);
  assert.equal(s.checks.find(c => c.check === 'export').result, 'pass');
  assert.equal(s.findings[0].level, 'fail', 'fails first');
  const py = [python(STORY), python(BANNER)];
  if (!py[0]) return t.skip('python3 is not here: the parity half is skipped');
  assert.deepEqual(story, py[0]);
  assert.deepEqual(banner, py[1]);
});

test('a clean piece passes; a reading in the wrong shape is refused with why, never half-read', () => {
  const clean = { root: { id: '3:0', name: 'Clean · 4:5', w: 1080, h: 1350 }, nodes: [
    { i: 0, id: '3:0', n: 'Clean', k: 'FRAME', p: null, v: 1, b: [0, 0, 1080, 1350], op: 1, f: [S('#F4EBDD')] },
    T(1, 'headline', 'Monday is on us', [100, 100, 800, 120], { fam: 'Lilita One', sz: 96 }) ] };
  assert.deepEqual(fc.check(clean, FEEDME), []);
  assert.equal(fc.summary(clean, []).result, 'pass');
  assert.throws(() => fc.check({ nodes: [] }), /root and nodes/);
  assert.throws(() => fc.check({ root: { w: 10, h: 10 }, nodes: [{ i: 1 }] }), /nodes\[0\]\.i must be 0/);
  assert.throws(() => fc.check({ root: { w: 10, h: 10 }, nodes: [{ i: 0, p: 3 }] }), /earlier layer/);
  assert.throws(() => fc.check({ root: { w: 10, h: 10 }, nodes: [{ i: 0, f: [{ t: 'SOLID', c: 'red' }] }] }), /#RRGGBB/);
  assert.throws(() => fc.reader('1:2\'); figma.closePlugin(); //'), /frame's id/);
  assert.match(fc.reader('I12:34;56:78'), /const ROOT_ID = 'I12:34;56:78';/);
});

test('the brand\'s facts come from Vetto: kit and look fonts, the brief\'s amounts and what is coming soon', () => {
  const f = fc.factsFor({ kitFonts: ['Lilita One', 'Onest'], lookFonts: ['Onest', 'TikTok Sans', null],
    brief: { fields: { facts: 'Sign-up voucher €10; group order. Split pay (coming soon), business accounts: coming soon' } } });
  assert.deepEqual(f.fonts, ['Lilita One', 'Onest', 'TikTok Sans']);
  assert.deepEqual(f.amounts_allowed, ['€10']);
  assert.deepEqual(f.not_built, ['split pay', 'business accounts']);
  assert.deepEqual(f.needs_tick, fc.NEEDS_TICK);
  assert.deepEqual(fc.factsFor({}).amounts_allowed, []);
  assert.deepEqual(fc.factsFor({ mascot: 'Sig' }).needs_tick, [...fc.NEEDS_TICK, 'Sig'], 'the brand\'s own mascot, by its kit name');
  assert.deepEqual(fc.factsFor({ brief: { fields: { facts: '$5 off, then 12 USD a month, or 9 euros' } } }).amounts_allowed, ['$5', '12USD', '9euros'], 'any currency');
  assert.equal(fc.factsFor({}).accent_only, undefined);
  assert.deepEqual(fc.factsFor({ lookColours: [{ hex: '#ff2f89', role: 'accent only' }, { hex: '#2B0F3A', role: 'background' }] }).accent_only.colours, ['#FF2F89']);
});

test('an accent colour used as the ground fails; an open line\'s fill is never read as a ground or a block', () => {
  const facts = { ...FEEDME, accent_only: { colours: ['#FF2F89'], max_share: 0.25 } };
  const pink = { root: { id: '5:0', name: 'Pink ground · 1:1', w: 1080, h: 1080 }, nodes: [
    { i: 0, id: '5:0', n: 'Pink ground', k: 'FRAME', p: null, v: 1, b: [0, 0, 1080, 1080], op: 1, f: [S('#FF2F89')] } ] };
  const r = fc.check(pink, facts);
  assert.deepEqual(r.map(x => [x.check, x.level, x.node]), [['brand', 'fail', 'Pink ground']]);
  assert.match(r[0].msg, /#FF2F89 covers about 100%/);
  assert.deepEqual(fc.check(pink, FEEDME), [], 'no accent rule, no finding');
  // a black underline drawn as an open path: Figma paints its stroke only, so its black fill is no "black block"
  const line = { root: { id: '6:0', name: 'Underline · 1:1', w: 1080, h: 1080 }, nodes: [
    { i: 0, id: '6:0', n: 'Underline', k: 'FRAME', p: null, v: 1, b: [0, 0, 1080, 1080], op: 1, f: [S('#F4EBDD')] },
    { i: 1, id: '6:1', n: 'rule', k: 'VECTOR', p: 0, v: 1, b: [0, 500, 1080, 200], op: 1, open: 1, f: [S('#000000')], st: [S('#1A1A1A')], sw: 2 } ] };
  assert.deepEqual(fc.check(line, FEEDME), []);
  assert.deepEqual(fc.check({ ...line, nodes: [line.nodes[0], { ...line.nodes[1], open: 0 }] }, FEEDME).map(x => x.check), ['black']);
  assert.equal(line.nodes[1].f.length, 1, 'the reading itself is not changed');
});

test('C95: through the API, white words on a light ground and a word outside the story\'s safe zone fail, layers named', async () => {
  const made = await api('/pieces', { body: { kind: 'story', made_in: 'figma', subject: 'Monday story', level: 'TOFU', script: 'A story for Monday' } });
  assert.equal(made.status, 200, made.error);
  const id = made.piece.id;
  const spec = { root: { id: '4:0', name: 'Monday · 9:16', w: 1080, h: 1920 }, nodes: [
    { i: 0, id: '4:0', n: 'Monday · 9:16', k: 'FRAME', p: null, v: 1, b: [0, 0, 1080, 1920], op: 1, f: [S('#F4EBDD')] },
    T(1, 'headline', 'Monday is on us', [100, 600, 800, 120], { fill: S('#FFFFFF'), fam: 'Lilita One', sz: 30 }),
    T(2, 'cta', 'Come by', [100, 1500, 400, 80], { fam: 'Lilita One' }) ] };
  const r = await api(`/pieces/${id}/check`, { body: { spec } });
  assert.equal(r.status, 200, r.error);
  assert.equal(r.check.result, 'fail');
  const f = r.check.findings.map(x => [x.check, x.level, x.node]);
  assert.ok(f.some(x => x[0] === 'contrast' && x[1] === 'fail' && x[2] === 'headline'), JSON.stringify(f));
  assert.ok(f.some(x => x[0] === 'safe-zone' && x[1] === 'fail' && x[2] === 'cta'), JSON.stringify(f));
  assert.ok(r.facts.fonts.length > 0, 'the kit\'s fonts');
  assert.match(r.check.by_eye, /eye order/);
  assert.deepEqual(r.piece.id, id);

  assert.equal((await api(`/pieces/${id}/check`, { body: { spec }, auth: viewer })).status, 403, 'a viewer reads only');
  assert.equal((await api(`/pieces/${id}/check`, { body: { spec: { nodes: 'x' } } })).status, 400);
  assert.equal((await api('/pieces/pc_nothing/check', { body: { spec } })).status, 404);
  const rd = await api('/figma/reader?node=12:34');
  assert.match(rd.code, /const ROOT_ID = '12:34';/);
  assert.equal((await api('/figma/reader?node=nope')).status, 400);
});
