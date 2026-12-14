// Figma jobs (lib/figma-jobs.js, route A of research/start-chat/PLAN.md §2.4, 14 Dec 2026): the platform asks, the person's
// Claude builds the piece in Figma through the official Figma MCP and links the frames back. Here: a job only for a static
// or a carousel with an approved brief; one open job a piece; the job's code, run against a stand-in for Figma's Plugin API
// as use_figma runs it, adds the kit and places the brief's frames on the job's page with the plugin's own mark, and places
// nothing when a font is missing; done links the frames (made by Claude in Figma), moves the piece to generated, never
// approves; a viewer writes nothing. And the toqi test of 14 Dec: a picture job made without a piece is given to its piece
// afterwards, its cost moved, never counted twice.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-figma-jobs-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, one, token } = await import('../lib/db.js');

let server, base, key, viewer, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Vera', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  viewer = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', ?)`, uid, viewer);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { body, auth = key } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

// The batch board's own calls (the piece's sheet), signed in as a person.
const page = async (p, body) => {
  const r = await fetch(`${base}/batches/api${p}`, { method: body ? 'POST' : 'GET', headers: { cookie, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

const REFS = [1, 2, 3].map(n => ({ ref: `https://www.pinterest.com/pin/${n}/`, source: 'pinterest-link' }));
const FULL = { purpose: 'Remember that the first bica is free on Mondays', audience: 'Office people near Cais do Sodré', action: 'Come on Monday',
  link: 'none', facts: 'First bica free on Mondays', branded: 'yes', look: 'The approved look', marks: { logo: 'no', face: 'no', mascot: 'no', character: 'no' },
  references: REFS, format: '1080x1350', slides: 3, blocks: ['headline', 'picture', 'cta'],
  copy: 'Headline: Monday is on us.\nCTA: Come by.\nheadline: Bring a friend\nheadline: Cais do Sodré', language: 'English', made_where: 'figma-claude' };

// A stand-in for the Plugin API use_figma gives: pages, frames, text, fonts, styles. The job's code runs as an async body.
function fakeFigma({ fonts = [], fileKey = 'FILEKEY123' } = {}) {
  let id = 0;
  const node = type => ({ type, id: `9:${++id}`, name: '', children: [], data: {}, x: 0, y: 0, width: 100, height: 100,
    appendChild(c) { this.children.push(c); c.parent = this; }, resize(w, h) { this.width = w; this.height = h; },
    setPluginData(k, v) { this.data[k] = v; }, getPluginData(k) { return this.data[k] || ''; } });
  const first = Object.assign(node('PAGE'), { name: 'Page 1', selection: [] });
  const root = { children: [first] };
  const styles = { paint: [], text: [] };
  const figma = { fileKey, root, currentPage: first, viewport: { scrollAndZoomIntoView() {} },
    createPage: () => { const p = Object.assign(node('PAGE'), { selection: [] }); root.children.push(p); return p; },
    setCurrentPageAsync: async p => { figma.currentPage = p; },
    createFrame: () => node('FRAME'), createText: () => Object.assign(node('TEXT'), { fontName: { family: 'Inter', style: 'Regular' }, characters: '' }),
    listAvailableFontsAsync: async () => fonts.flatMap(([family, ...st]) => st.map(style => ({ fontName: { family, style } }))),
    loadFontAsync: async () => {},
    getLocalPaintStylesAsync: async () => styles.paint, getLocalTextStylesAsync: async () => styles.text,
    createPaintStyle: () => { const s = { name: '' }; styles.paint.push(s); return s; }, createTextStyle: () => { const s = { name: '' }; styles.text.push(s); return s; } };
  const runCode = code => vm.runInNewContext(`(async () => {\n${code}\n})()`, { figma, console });
  return { figma, root, styles, runCode };
}

let piece, job;
test('a job only for a static or a carousel whose brief is approved; one open job a piece; a viewer asks nothing', async () => {
  await api('/stages/look', { body: { summary: 'Found on the site', body: { source: 'found', from: [{ kind: 'website', ref: 'https://cafe.example' }],
    colours: [{ hex: '#F4EBDD', role: 'background' }, { hex: '#1A1A1A', role: 'text' }, { hex: '#D9480F', role: 'CTA' }],
    fonts: [{ name: 'Lilita One', use: 'display' }, { name: 'Onest', use: 'reading' }], voice: { tone: 'Warm and short' } } } });
  const look = await api('/stages/look');
  assert.equal((await api('/stages/look/decide', { body: { verdict: 'approved', version: look.latest.version } })).decided.status, 'approved');

  const video = (await api('/pieces', { body: { kind: 'video', made_in: 'claude', subject: 'Monday bica', script: 'A clip' } })).piece;
  assert.equal((await api('/figma/jobs', { body: { piece: video.id } })).status, 422);

  piece = (await api('/pieces', { body: { kind: 'carousel', made_in: 'claude', subject: 'Monday bica', script: 'Three slides for Monday' } })).piece;
  await api(`/pieces/${piece.id}/brief`, { body: { fields: FULL } });
  const early = await api('/figma/jobs', { body: { piece: piece.id } });
  assert.equal(early.status, 409);
  assert.match(early.error, /brief written: it is built only after the person approves its brief/);

  assert.equal((await api(`/pieces/${piece.id}/brief`, { body: { approve: true, words: 'Da, e bun', said_by: 'person' } })).brief.state, 'approved');
  assert.equal((await api('/figma/jobs', { body: { piece: piece.id }, auth: viewer })).status, 403);
  assert.equal((await api('/figma/jobs', { body: { piece: piece.id, file: 'https://example.com/x' } })).status, 400, 'only a Figma link');

  const made = await api('/figma/jobs', { body: { piece: piece.id, file: 'https://www.figma.com/design/FILEKEY123/Bica', note: 'Warm, not loud' } });
  assert.equal(made.status, 200, made.error);
  job = made.job;
  assert.deepEqual([job.state, job.state_label, job.piece, job.file, job.note], ['open', 'waiting for Claude', piece.id, 'https://www.figma.com/design/FILEKEY123/Bica', 'Warm, not loud']);
  assert.match(job.page, /^Vetto · /);
  const again = await api('/figma/jobs', { body: { piece: piece.id } });
  assert.deepEqual([again.job.id, again.job.again], [job.id, true], 'one open job a piece');
  const listed = await api('/figma/jobs');
  assert.deepEqual([listed.open, listed.jobs[0].id], [1, job.id]);
});

test('the job carries the brief, the look, the layout, the kit and the code; the code places the frames as the plugin does', async () => {
  const j = (await api(`/figma/jobs/${job.id}`)).job;
  assert.equal(j.brief.state, 'approved');
  assert.equal(j.look.approved, true);
  assert.deepEqual(j.layout.frames.map(f => [f.w, f.h, f.layers.map(l => l.name).join(',')]), Array(3).fill([1080, 1350, 'headline,picture,cta']));
  assert.deepEqual(j.kit.paints.map(p => p.hex), ['#F4EBDD', '#1A1A1A', '#D9480F']);
  assert.equal(j.next.length, 5);
  assert.match(j.next[1], /use_figma/);
  assert.match(j.figma_code, /it changes and deletes nothing/);

  // a font missing on this computer: nothing placed, never Inter in its place
  const lack = fakeFigma({ fonts: [['Onest', 'Regular']] });
  const no = await lack.runCode(j.figma_code);
  assert.deepEqual([...no.missing_fonts], ['Lilita One']);
  assert.equal(lack.root.children.find(p => p.name === j.page).children.length, 0);

  const f = fakeFigma({ fonts: [['Lilita One', 'Regular'], ['Onest', 'Regular', 'Bold']] });
  const out = await f.runCode(j.figma_code);
  const page = f.root.children.find(p => p.name === j.page);
  assert.ok(page, 'the job\'s page is made');
  assert.equal(out.page.name, j.page);
  assert.equal(out.file_key, 'FILEKEY123');
  assert.equal(out.frames.length, 3);
  assert.deepEqual(page.children.map(x => [x.width, x.height]), Array(3).fill([1080, 1350]));
  assert.deepEqual(page.children.map(x => x.children[0].characters), ['Monday is on us.', 'Bring a friend', 'Cais do Sodré']);
  const mark = JSON.parse(page.children[0].getPluginData('vetto'));
  assert.deepEqual([mark.piece, mark.slug], [piece.id, 'feedme'], 'the plugin\'s mark: its Send and Check know the frame');
  assert.deepEqual([out.kit.paints, f.styles.paint.length], [3, 3]);
  assert.ok(f.styles.paint.every(s => s.name.startsWith('Vetto/')));
});

test('take, then done: the frames are the piece\'s, made by Claude in Figma, the piece generated, never approved', async () => {
  assert.equal((await api(`/figma/jobs/${job.id}/take`, { body: {}, auth: viewer })).status, 403);
  const taken = await api(`/figma/jobs/${job.id}/take`, { body: {} });
  assert.equal(taken.job.state, 'taken');
  assert.ok(taken.job.figma_code, 'a taken job still has its code');

  assert.equal((await api(`/figma/jobs/${job.id}/done`, { body: { frames: [] } })).status, 400);
  assert.equal((await api(`/figma/jobs/${job.id}/done`, { body: { frames: [{ url: 'https://www.figma.com/design/FILEKEY123/Bica' }] } })).status, 400, 'a frame link needs its node-id');
  const d = await api(`/figma/jobs/${job.id}/done`, { body: { frames: [{ node: '9:2', name: 'slide 1' }, { url: 'https://www.figma.com/design/FILEKEY123/Bica?node-id=9-3' }], note: 'Pictures still to place' } });
  assert.equal(d.status, 200, d.error);
  assert.equal(d.job.state, 'done');
  assert.equal(d.piece.state, 'generated');
  const files = d.piece.files.filter(x => /figma\.com/.test(x.url));
  assert.deepEqual(files.map(x => [x.made_in, x.made_with, x.role]), Array(2).fill(['claude', 'figma-mcp', 'final']));
  assert.match(files[0].url, /FILEKEY123\/\?node-id=9-2$/);
  assert.match(d.next, /their own words/);
  assert.equal((await api(`/figma/jobs/${job.id}/done`, { body: { frames: [{ node: '9:2' }] } })).status, 409);
  const after = (await api(`/figma/jobs/${job.id}`)).job;
  assert.equal(after.figma_code, undefined, 'a done job gives no code to run');

  // a new job for the same piece may be asked again; dropping one needs a reason
  const two = (await api('/figma/jobs', { body: { piece: piece.id } })).job;
  assert.notEqual(two.id, job.id);
  assert.equal((await api(`/figma/jobs/${two.id}/drop`, { body: {} })).status, 400);
  assert.equal((await api(`/figma/jobs/${two.id}/drop`, { body: { reason: 'The person built it by hand' } })).job.state, 'dropped');
});

test('"Make it in Figma" on the piece\'s sheet: the same job, shown under the approved brief', async () => {
  const before0 = await page(`/piece/${piece.id}/brief`);
  assert.equal(before0.figma_job.state, 'dropped', 'the sheet shows the piece\'s latest job');
  const made = await page(`/piece/${piece.id}/figma-job`, { file: 'https://www.figma.com/design/FILEKEY123/Bica' });
  assert.equal(made.status, 200, made.error);
  assert.deepEqual([made.figma_job.state, made.figma_job.piece, made.figma_job.file], ['open', piece.id, 'https://www.figma.com/design/FILEKEY123/Bica']);
  assert.equal((await page(`/piece/${piece.id}/brief`)).figma_job.id, made.figma_job.id);
  assert.equal((await api(`/figma/jobs/${made.figma_job.id}`)).job.figma_code.includes('Vetto Figma job'), true, 'Claude reads the job the page made');
  const js = fs.readFileSync(new URL('../public/r16/batches-board.js', import.meta.url), 'utf8');
  assert.match(js, /data-bgo="figma"/);
  assert.match(js, /\/figma-job`/);
});

test('a picture job made without a piece is given to its piece: its cost moves there, counted once', async () => {
  const p = (await api('/pieces', { body: { kind: 'static', made_in: 'claude', subject: 'Tape hands', script: 'One frame' } })).piece;
  const files = JSON.stringify([{ n: 1, name: 'gen-x-1-aa.jpg', media_type: 'image/jpeg', bytes: 10, usd: 0.14 }]);
  const jobId = Number(run(`INSERT INTO media_jobs (brand_id, kind, task, model, prompt, settings, refs, count, usd_estimate, usd, state, files)
    VALUES (1, 'image', 'image.picture', 'google/nano-banana-pro', 'Hands with tape', '{}', '[]', 1, 0.14, 0.14, 'done', ?)`, files).lastInsertRowid);
  run(`INSERT INTO outside_costs (brand_id, what, provider, usd) VALUES (1, ?, 'cloudflare', 0.14)`, `Picture 1/1, job ${jobId}`);
  run(`INSERT INTO outside_costs (brand_id, what, provider, usd) VALUES (1, ?, 'cloudflare', 0.14)`, `Picture 1/1, job ${jobId}0`);   // another job's
  const total = () => one('SELECT ROUND(SUM(usd), 4) AS usd FROM outside_costs WHERE brand_id = 1').usd;
  const before0 = total();

  const est = await api('/generate', { body: { kind: 'image', prompt: 'Hands with tape' } });
  assert.match(est.at_once.note, /At most 3 jobs/);
  assert.match(est.piece_note, /never add its cost again with vetto_piece_cost/);

  assert.equal((await api(`/generate/${jobId}/piece`, { body: { piece: p.id }, auth: viewer })).status, 403);
  const r = await api(`/generate/${jobId}/piece`, { body: { piece: p.id } });
  assert.equal(r.status, 200, r.error);
  assert.equal(r.moved_costs, 1, 'only this job\'s cost, not job 10\'s');
  assert.equal(r.job.piece, p.id);
  assert.equal(r.piece.cost_usd, 0.14);
  assert.equal(r.piece.state, 'script_written', 'a static with no approved brief stays where it is');
  assert.match(r.not_moved, /brief/);
  assert.ok(r.piece.files.some(f => /gen-x-1-aa\.jpg$/.test(f.url)));
  assert.equal(total(), before0, 'the brand\'s total is the same: counted once');
  assert.equal((await api(`/generate/${jobId}/piece`, { body: { piece: p.id } })).moved_costs, 0, 'again: nothing moves twice');
  const other = (await api('/pieces', { body: { kind: 'static', made_in: 'claude', subject: 'Tape hands', script: 'Two' } })).piece;
  assert.equal((await api(`/generate/${jobId}/piece`, { body: { piece: other.id } })).status, 409);
});
