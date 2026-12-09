// The brief on the batch board's sheet (research/figma-plugin/PLAN.md B2, 9 Dec 2026): a static's brief is filled one
// question at a time on the page, its references picked there with the shared picker's cards, and approved by the
// person with their words; the card shows the brief's state; the Content stage carries the rule. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brief-page-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { run, one, token } = await import('../lib/db.js');
const stages = await import('../lib/stages.js');

let server, base, key, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  for (const [i, t] of ['Warm light', 'Close up', 'Cream ground'].entries()) {
    run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis_status, created_at) VALUES (1, ?, 'tiktok', 'save', 'a', ?, 'pending', '2026-12-0${i + 1}')`, `https://www.tiktok.com/@a/video/${i + 1}`, t);
  }
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const page = async (p, body) => {
  const r = await fetch(`${base}/batches/api${p}`, { method: body ? 'POST' : 'GET', headers: { cookie, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

test('B2: a static\'s brief on the sheet, one question at a time, references picked on the page, approved with the person\'s words', async () => {
  const p = (await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'figma', subject: 'Monday bica', script: 'A poster' } })).piece;
  // the board shows the piece with its brief missing
  const board = await page('');
  const unit = board.batches.flatMap(b => b.units).find(u => u.piece?.uid === p.id);
  assert.deepEqual([unit.piece.brief.state, unit.piece.brief.state_label], ['missing', 'brief missing']);

  let br = (await page(`/piece/${p.id}/brief`)).brief;
  assert.equal(br.next.key, 'purpose');
  const answers = [['purpose', 'Monday is on us'], ['funnel', 'TOFU'], ['audience', 'Office people'], ['action', 'Come by'], ['link', 'none'], ['facts', 'none'],
    ['branded', 'yes'], ['look', 'The approved look'], ['marks', { logo: true, face: false, mascot: false, character: false }]];
  for (const [k, v] of answers) {
    if (br.next?.key !== k) continue;   // what Vetto already knew is not asked
    const r = await page(`/piece/${p.id}/brief`, { fields: { [k]: v } });
    assert.equal(r.ok, true, r.error);
    br = r.brief;
  }
  assert.equal(br.next.key, 'references');

  // the picker's cards, then the person's three picks, said in the page
  const c = await page(`/references?brief=${br.id}`);
  assert.ok(c.cards.length >= 3, JSON.stringify(c));
  assert.equal(c.pinterest.search, false);
  let last;
  for (const card of c.cards.slice(0, 2)) last = await page('/references/picks', { brief: br.id, card_id: card.id, source: card.source, url: card.url, verdict: 'yes' });
  last = await page('/references/picks', { brief: br.id, url: 'https://www.pinterest.com/pin/77/', verdict: 'yes' });
  assert.equal(last.ok, true, last.error);
  assert.equal(last.pick.embed, 'pinterest');
  br = last.brief;
  assert.ok(!br.missing.includes('references'));
  assert.equal(one("SELECT said_in FROM reference_picks WHERE brief_id = ? ORDER BY id DESC", br.id).said_in, 'page');

  for (const [k, v] of [['format', '1080x1350'], ['blocks', ['headline', 'picture', 'cta']], ['copy', 'Headline: Monday is on us.'], ['language', 'Portuguese'], ['made_where', 'figma-hand']]) {
    if (br.next?.key !== k) continue;
    br = (await page(`/piece/${p.id}/brief`, { fields: { [k]: v } })).brief;
  }
  assert.deepEqual([br.missing, br.state], [[], 'written']);
  // the gate holds until the yes; the person's yes on the page approves it, in their words
  assert.match((await page(`/piece/${p.id}/state`, { state: 'generated', words: 'go' })).error, /brief is approved/);
  assert.equal((await page(`/piece/${p.id}/brief`, { approve: true })).status, 400, 'words are needed');
  const yes = await page(`/piece/${p.id}/brief`, { approve: true, words: 'Da, e exact ce voiam' });
  assert.deepEqual([yes.brief.state, yes.brief.approved.words, yes.piece.state], ['approved', 'Da, e exact ce voiam', 'approved']);
  const d = one("SELECT * FROM decision_log WHERE kind = 'brief_approved' ORDER BY id DESC");
  assert.equal(d.said_in, 'page');
  assert.equal((await page(`/piece/${p.id}/state`, { state: 'generated', words: 'made in Figma' })).ok, true);

  // a video has no brief on the sheet
  const v = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'A clip', script: 's' } })).piece;
  assert.equal((await page('')).batches.flatMap(b => b.units).find(u => u.piece?.uid === v.id).piece.brief, null);
});

test('B2: the Content stage carries the brief rule, and the board page loads the shared picker\'s styles', async () => {
  assert.ok(stages.method('content').rules.some(r => /approved brief before it is made/.test(r)));
  const js = fs.readFileSync(new URL('../public/r16/batches-board.js', import.meta.url), 'utf8');
  assert.match(js, /\/static\/picker\.css/);
  assert.match(js, /VettoPicker\.picker\(/);
});
