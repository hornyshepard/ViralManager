// P3 of research/figma-plugin/PLAN.md: the Vetto plugin for Figma places a piece from its approved brief and sends the
// frames back. The plugin's own pure part (figma-plugin/lib/core.js) runs here against the real API answers, with the
// same calls the panel makes: the piece list, the brief and the look, then the frame's link and the move to generated.
// C91 (a viewer sends nothing), C94 (made in figma with the plugin, generated, never approved), C96 (only an approved
// brief is placed), C97 (the plugin and Claude both send frames to one piece: both links kept, each with its maker).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-plugin-send-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, token } = await import('../lib/db.js');
const CORE = new URL('../../figma-plugin/lib/core.js', import.meta.url);
const C = vm.runInNewContext(`${fs.readFileSync(CORE, 'utf8')}; VettoCore`, {});
const plain = x => JSON.parse(JSON.stringify(x));   // the plugin's own sandbox makes its own arrays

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

// The panel's call: the key as Bearer, JSON, from origin null.
const api = async (p, { body, auth = key } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET',
    headers: { origin: 'null', authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

const REFS = [1, 2, 3].map(n => ({ ref: `https://www.pinterest.com/pin/${n}/`, source: 'pinterest-link' }));
const FULL = { purpose: 'Remember that the first bica is free on Mondays', audience: 'Office people near Cais do Sodré', action: 'Come on Monday',
  link: 'none', facts: 'First bica free on Mondays', branded: 'yes', look: 'The approved look', marks: { logo: 'no', face: 'no', mascot: 'no', character: 'no' },
  references: REFS, format: '1080x1350', slides: 3, blocks: ['headline', 'picture', 'cta'],
  copy: 'Headline: Monday is on us.\nCTA: Come by.\nheadline: Bring a friend\nheadline: Cais do Sodré', language: 'English', made_where: 'figma-hand' };

test('C96, C93: the panel lists the carousel greyed until its brief is approved, then lays out 3 frames from the real answers', async () => {
  await api('/stages/look', { body: { summary: 'Found on the site', body: { source: 'found', from: [{ kind: 'website', ref: 'https://cafe.example' }],
    colours: [{ hex: '#F4EBDD', role: 'background' }, { hex: '#1A1A1A', role: 'text' }, { hex: '#D9480F', role: 'CTA' }],
    fonts: [{ name: 'Lilita One', use: 'display' }, { name: 'Onest', use: 'reading' }], voice: { tone: 'Warm and short' } } } });
  const look = await api('/stages/look');
  assert.equal((await api('/stages/look/decide', { body: { verdict: 'approved', version: look.latest.version } })).decided.status, 'approved');

  const made = await api('/pieces', { body: { kind: 'carousel', made_in: 'claude', subject: 'Monday bica', level: 'MOFU', script: 'Three slides for Monday' } });
  assert.equal(made.status, 200, made.error);
  const id = made.piece.id;
  await api(`/pieces/${id}/brief`, { body: { fields: FULL } });
  let listed = C.piecesOf(await api('/pieces?limit=50')).find(p => p.id === id);
  assert.deepEqual([listed.ready, listed.brief_label], [false, 'brief written']);
  assert.match(C.layoutOf((await api(`/pieces/${id}/brief`)).brief, C.lookOf(await api('/stages/look')), listed).error, /not approved/);

  const yes = await api(`/pieces/${id}/brief`, { body: { approve: true, words: 'Da, e bun', said_by: 'person' } });
  assert.equal(yes.brief.state, 'approved', yes.error);
  listed = C.piecesOf(await api('/pieces?limit=50')).find(p => p.id === id);
  assert.equal(listed.ready, true);
  const layout = C.layoutOf((await api(`/pieces/${id}/brief`)).brief, C.lookOf(await api('/stages/look')), listed);
  assert.equal(layout.error, undefined);
  assert.deepEqual(plain(layout.frames).map(f => [f.w, f.h, f.layers.map(l => l.name).join(',')]), Array(3).fill([1080, 1350, 'headline,picture,cta']));
  assert.deepEqual(plain(layout.frames).map(f => f.layers[0].text), ['Monday is on us.', 'Bring a friend', 'Cais do Sodré']);
  assert.deepEqual([layout.logo, layout.fonts.join(',')], [false, 'Lilita One'], 'C89: the logo ticked no, no logo layer; headline and CTA both in the display font');
});

test('C91, C94, C97: Send links the frame, made in figma with the plugin, moves it to generated; Claude\'s frame is kept too', async () => {
  const piece = (await api('/pieces?limit=50')).pieces.find(p => p.kind === 'carousel');
  const frame = { id: '12:34', name: `${piece.code} · slide 1/3`, vetto: { env: 'staging', slug: 'feedme', piece: piece.id } };
  const plan = C.sendPlan([frame], { env: 'staging', slug: 'feedme', role: 'owner' }, 'FILEKEY');
  const s = plan.send[0];
  const file = { url: s.url, name: s.name, role: 'final', made_in: 'figma', made_with: 'figma-plugin' };

  // C91: a viewer's key is refused by the panel and by Vetto
  assert.match(C.sendPlan([frame], { env: 'staging', slug: 'feedme', role: 'viewer' }, 'FILEKEY').error, /reads only/);
  assert.equal((await api(`/pieces/${s.piece}/files`, { body: { files: [file] }, auth: viewer })).status, 403);

  // C94: the panel's two calls
  const got = (await api(`/pieces/${s.piece}`)).piece;
  assert.equal(C.movesToGenerated(got.state), true);
  const linked = (await api(`/pieces/${s.piece}/files`, { body: { files: [file] } })).piece;
  assert.deepEqual([linked.made_in, linked.made_with], ['figma', 'figma-plugin'], 'made where its frame was made');
  const moved = await api(`/pieces/${s.piece}/state`, { body: { state: 'generated' } });
  assert.equal(moved.status, 200, moved.error);
  let p = (await api(`/pieces/${s.piece}`)).piece;
  assert.equal(p.state, 'generated', 'never approved: the yes is given in Vetto');
  assert.equal(C.movesToGenerated(p.state), false, 'a second Send does not move it again');
  assert.equal(s.url, 'https://www.figma.com/design/FILEKEY/?node-id=12-34');

  // C97: Claude (route A) sends its own frame to the same piece: both links, each with its maker; the piece keeps its own
  const claude = await api(`/pieces/${s.piece}/files`, { body: { files: [{ url: 'https://www.figma.com/design/FILEKEY/?node-id=40-1', name: 'by Claude', role: 'final', made_in: 'claude', made_with: 'figma-mcp' }] } });
  p = claude.piece;
  assert.deepEqual(p.files.map(f => [f.url.split('node-id=')[1], f.made_in, f.made_with]), [['12-34', 'figma', 'figma-plugin'], ['40-1', 'claude', 'figma-mcp']]);
  assert.deepEqual([p.made_in, p.made_with], ['figma', 'figma-plugin']);
  assert.match((await api(`/pieces/${s.piece}/files`, { body: { files: [{ url: 'x', made_in: 'moon' }] } })).error, /made_in: one of/);
});
