// Skills save their pieces into Vetto (phase 4, part B, 8 Dec 2026; VETTO.md section 11: what is not saved in Vetto
// does not exist). The skills' own scripts run here against a test engine: vetto-studio's studio.py makes a picture in
// its test mode (VETTO_STUDIO_MOCK=1: no provider call, nothing paid) and the piece moves through its states as the job
// goes; tools/vetto-cost/vetto_piece.py (what ad-ladder, ad-creative, brand-design and character-swap call) saves a
// piece; with no brand or no key, a script says plainly that the piece is NOT saved and how to save it.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-skill-pieces-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');

const REPO = path.resolve(import.meta.dirname, '..', '..');
const STUDIO = path.join(REPO, '.agents/skills/vetto-studio/scripts/studio.py');
const PIECE = path.join(REPO, 'tools/vetto-cost/vetto_piece.py');
const python = spawnSync('python3', ['--version']).status === 0;
const home = path.join(dir, 'vetto-home');

let server, base, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  fs.mkdirSync(path.join(home, 'creative/studio'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'brief.txt'), 'A first bica of the day, a phone on the counter.\n');
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// A skill's script, in its own process: Vetto's address and key from the environment, its folder and home in the
// test's temp folder (no pending file in the real ~/.vetto), the money gate on, the test mode on.
function py(script, args, extra = {}) {
  const env = { PATH: process.env.PATH, HOME: home, VETTO_HOME: home, VETTO_URL: base, VETTO_KEYS: `feedme=${key}`,
    VETTO_COST: 'on', VETTO_STUDIO_MOCK: '1', ...extra };
  // async: the test engine runs in this process and must answer while the script waits
  return new Promise((resolve, reject) => {
    const c = spawn('python3', ['-I', script, ...args], { env, timeout: 60000 });
    let out = '', err = '';
    c.stdout.on('data', d => { out += d; });
    c.stderr.on('data', d => { err += d; });
    c.on('error', reject);
    c.on('close', code => resolve({ code, out: `${out}\n${err}` }));
  });
}
// the piece a script printed (its JSON, before the one plain line on stderr)
const pieceOf = out => JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
const api = async p => (await fetch(`${base}/api/v1${p}`, { headers: { authorization: `Bearer ${key}` } })).json();
// A static or carousel is made only after its brief is approved (briefs.js): the brief filled and the person's yes, as
// the chat would send them, before the skill's paid step.
const BRIEF = { purpose: 'Remember the first bica of the day', audience: 'Office people near the cafe', action: 'Come by', link: 'none',
  facts: 'First bica of the day', branded: 'yes', look: 'Warm light, marble', marks: { logo: 'no', face: 'no', mascot: 'no', character: 'no' },
  references: [{ ref: 'lens:save:1', source: 'lens' }, { ref: 'lens:save:2', source: 'lens' }, { ref: 'lens:save:3', source: 'lens' }],
  format: '1080x1920', blocks: ['picture', 'headline'], copy: 'Headline: the first one.', language: 'Portuguese', made_where: 'engine' };
async function approveBrief(id, extra = {}) {
  const post = async body => (await fetch(`${base}/api/v1/pieces/${id}/brief`, { method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  await post({ fields: { ...BRIEF, ...extra } });
  const r = await post({ approve: true, words: 'Da, brieful e bun', said_by: 'person' });
  assert.equal(r.brief?.state, 'approved', JSON.stringify(r));
}
const job = () => fs.readdirSync(path.join(home, 'creative/studio')).filter(f => /^\d{8}-/.test(f)).sort().pop();
const jobJson = j => JSON.parse(fs.readFileSync(path.join(home, 'creative/studio', j, 'job.json'), 'utf8'));

test('vetto-studio: a job becomes a piece and moves through its states, with its file and its cost', { skip: !python && 'no python3' }, async () => {
  let r = await py(STUDIO, ['new', path.join(dir, 'brief.txt'), '--brief', 'Cafe Bica, first coffee of the day', '--slug', 'bica-first',
    '--brand', 'feedme', '--kind', 'static', '--code', 'R1 · I07 · F01 · C01 · K1']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Vetto: saved as piece .+ #\d+ \(pc_[0-9a-f]+\)/, r.out);
  const j = job();
  const id = jobJson(j).piece;
  assert.match(id, /^pc_/);
  let p = (await api(`/pieces/${id}`)).piece;
  assert.equal(p.state, 'reference_found');
  assert.equal(p.kind, 'static');
  assert.equal(p.made_in, 'claude');
  assert.equal(p.made_with, 'vetto-studio');
  assert.match(p.script, /Code: R1 · I07 · F01 · C01 · K1/);
  assert.ok(p.files.some(f => f.role === 'reference' && f.url.endsWith('ref/brief.txt')), JSON.stringify(p.files));
  await approveBrief(id);

  // the paid step in its test mode: the gate asks Vetto, the piece is sent to generation, the result is linked and
  // generated, the cost is written on the piece (the brand's cap counts it once)
  r = await py(STUDIO, ['image', j, '--prompt', 'a pink cup on a marble counter', '--ratio', '9:16', '--tag', 'v1', '--go']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Vetto: allowed/);
  assert.match(r.out, /generated, 0\.15 USD/, r.out);
  p = (await api(`/pieces/${id}`)).piece;
  assert.equal(p.state, 'generated');
  assert.equal(p.cost_usd, 0.15);
  assert.match(p.cost_rows[0].what, /\[mock, nothing paid\]/);
  assert.ok(p.files.some(f => f.role === 'final' && f.url.endsWith('out/v1.jpg')));

  // a second round adds its file, never moves the piece back
  r = await py(STUDIO, ['image', j, '--prompt', 'the same, warmer light', '--ratio', '9:16', '--tag', 'v2', '--go']);
  assert.equal(r.code, 0, r.out);
  p = (await api(`/pieces/${id}`)).piece;
  assert.equal(p.state, 'generated');
  assert.equal(p.cost_usd, 0.3);

  // a no on one file changes nothing; the person's yes approves the piece, with their words
  r = await py(STUDIO, ['pick', j, 'v2.jpg', 'no', '--why', 'too orange']);
  assert.equal(r.code, 0, r.out);
  assert.equal((await api(`/pieces/${id}`)).piece.state, 'generated');
  r = await py(STUDIO, ['pick', j, 'v1.jpg', 'yes', '--why', 'the light is right', '--words', 'Da, asta e, o postăm']);
  assert.equal(r.code, 0, r.out);
  p = (await api(`/pieces/${id}`)).piece;
  assert.equal(p.state, 'approved');
  assert.deepEqual(p.history.map(h => h.to), ['reference_found', 'sent_to_generation', 'generated', 'approved']);
  assert.equal(p.history.at(-1).words, 'Da, asta e, o postăm');

  // the brand's list of pieces shows it, made in Claude
  const list = await api('/pieces?made_in=claude');
  assert.ok(list.pieces.some(x => x.id === id && x.state === 'approved'));
});

test('vetto-studio: a job with no brand says plainly it is not saved, and `piece` saves it later, stopping at the brief', { skip: !python && 'no python3' }, async () => {
  let r = await py(STUDIO, ['new', path.join(dir, 'brief.txt'), '--brief', 'no brand yet', '--slug', 'no-brand']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /NOT SAVED IN VETTO: this job names no brand.*studio\.py piece \d{8}-no-brand --brand SLUG/s, r.out);
  const j = job();
  assert.equal(jobJson(j).piece, undefined);
  r = await py(STUDIO, ['image', j, '--prompt', 'a cup', '--ratio', '9:16', '--go'], { VETTO_COST: 'off' });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /NOT SAVED IN VETTO/);

  // a picture made with no brief: the piece is saved, but it stops before generation until its brief is approved
  r = await py(STUDIO, ['piece', j, '--brand', 'feedme']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /only after its brief is approved/, r.out);
  const id = jobJson(j).piece;
  let p = (await api(`/pieces/${id}`)).piece;
  assert.equal(p.state, 'reference_found');
  await approveBrief(id);
  r = await py(PIECE, ['state', '--brand', 'feedme', '--piece', id, '--to', 'generated', '--file', path.join(home, 'creative/studio', j, 'out/img.jpg')]);
  assert.equal(r.code, 0, r.out);
  p = (await api(`/pieces/${id}`)).piece;
  assert.equal(p.state, 'generated');
  assert.ok(p.files.some(f => f.url.endsWith('out/img.jpg')));
});

test('vetto_piece.py: a skill saves a coded idea, moves it, links its file; without a key it says NOT SAVED', { skip: !python && 'no python3' }, async () => {
  let r = await py(PIECE, ['new', '--brand', 'feedme', '--kind', 'carousel', '--made-with', 'ad-ladder', '--subject', 'Cafe Bica launch',
    '--batch-code', 'bica-launch', '--level', 'TOFU', '--script', 'Code: R0 · I03 · F02 · C05 · K0\nHook: every group has one',
    '--state', 'script_written']);
  assert.equal(r.code, 0, r.out);
  const made = pieceOf(r.out);
  assert.equal(made.state, 'script_written');
  assert.equal(made.batch.code, 'bica-launch');
  r = await py(PIECE, ['new', '--brand', 'feedme', '--kind', 'static', '--made-with', 'ad-ladder', '--batch', 'bica-launch', '--script', 'Code: R1 · I07 · F01 · C01 · K1']);
  assert.equal(r.code, 0, r.out);
  assert.equal((await api('/pieces?batch=bica-launch')).pieces.length, 2, 'the second idea joins the same batch');

  r = await py(PIECE, ['state', '--brand', 'feedme', '--piece', made.id, '--to', 'generated']);
  assert.match(r.out, /NOT SAVED IN VETTO: .*only after its brief is approved/s, 'a carousel waits for its brief');
  await approveBrief(made.id, { slides: 5 });
  r = await py(PIECE, ['state', '--brand', 'feedme', '--piece', made.id, '--to', 'generated', '--file', 'https://www.figma.com/design/abc/Bica?node-id=1-2']);
  assert.equal(r.code, 0, r.out);
  const p = (await api(`/pieces/${made.id}`)).piece;
  assert.equal(p.state, 'generated');
  assert.equal(p.files[0].url, 'https://www.figma.com/design/abc/Bica?node-id=1-2');

  r = await py(PIECE, ['cost', '--brand', 'feedme', '--piece', made.id, '--usd', '0.15', '--what', 'one picture (test)', '--provider', 'cloudflare']);
  assert.equal(r.code, 0, r.out);
  assert.equal((await api(`/pieces/${made.id}`)).piece.cost_usd, 0.15);

  r = await py(PIECE, ['new', '--brand', 'nobody', '--kind', 'static', '--made-with', 'brand-design', '--subject', 'x']);
  assert.equal(r.code, 3);
  assert.match(r.out, /NOT SAVED IN VETTO: No Vetto key for brand 'nobody'.*To save it: /s);
  r = await py(PIECE, ['new', '--kind', 'static', '--made-with', 'brand-design', '--subject', 'x']);
  assert.equal(r.code, 3);
  assert.match(r.out, /NOT SAVED IN VETTO: no brand was named/);
});

test('character-swap: its gate sends the piece to generation, writes the cost on it, links the output as generated', { skip: !python && 'no python3' }, async () => {
  const saved = await py(PIECE, ['new', '--brand', 'feedme', '--kind', 'video', '--made-with', 'character-swap', '--subject', 'Frank in the bica clip',
    '--reference', 'https://www.tiktok.com/@someone/video/7400000000000000001']);
  assert.equal(saved.code, 0, saved.out);
  const { id } = pieceOf(saved.out);
  const out = path.join(dir, 'swap-v1.mp4');
  fs.writeFileSync(out, 'not a real video: the provider call is a stand-in');
  // the gate itself, with a stand-in for the provider call (no Cloudflare, nothing paid)
  const script = path.join(dir, 'gate_demo.py');
  fs.writeFileSync(script, [
    'import sys, types',
    `sys.path.insert(0, ${JSON.stringify(path.join(REPO, '.agents/skills/character-swap/scripts'))})`,
    'import _gate',
    `a = types.SimpleNamespace(brand="feedme", piece=${JSON.stringify(id)}, dry=False)`,
    `_gate.run(a, ${JSON.stringify(REPO)}, 0.84, "test clip swap (stand-in, nothing paid)", lambda: b"ok")`,
    `_gate.made(a, ${JSON.stringify(REPO)}, ${JSON.stringify(out)})`,
    'a.piece = None',
    `_gate.made(a, ${JSON.stringify(REPO)}, ${JSON.stringify(out)})`,
  ].join('\n'));
  const r = await py(script, []);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /NOT SAVED IN VETTO: .*swap-v1\.mp4 belongs to no piece/);
  const p = (await api(`/pieces/${id}`)).piece;
  assert.deepEqual(p.history.map(h => h.to), ['reference_found', 'sent_to_generation', 'generated']);
  assert.equal(p.cost_usd, 0.84);
  assert.ok(p.files.some(f => f.url === out));
});
