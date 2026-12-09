// The brief before a design piece and a brand's AI avatar (lib/briefs.js, research/figma-plugin/PLAN.md §2): a static or
// a carousel is made only after its brief is approved; Vetto fills what it knows and asks the rest one at a time; the
// visual part needs 3 references the person picked; only a person approves, with their words, in the decision log; a
// change after the yes needs a new one; a hand-made piece may skip it with a reason; a page has none (no web pages yet).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-briefs-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');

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

const api = async (p, { method = 'GET', body, auth = key, chat = true } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(chat ? { 'x-vetto-client': 'mcp', 'x-vetto-conversation': 'conv-briefs' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

const REFS = [{ ref: 'https://www.pinterest.com/pin/1/', source: 'pinterest-link', words: 'the warm light' },
  { ref: 'https://www.pinterest.com/pin/2/', source: 'pinterest-link' }, { ref: 'lens:save:12', source: 'lens', words: 'one person, close' }];
const FULL = { purpose: 'Remember that the first bica is free on Mondays', audience: 'Office people near Cais do Sodré', action: 'Come on Monday',
  link: 'none', facts: 'First bica free on Mondays', branded: 'yes', look: 'Warm film light, cream ground', marks: { logo: 'yes', face: 'no', mascot: 'no', character: 'no' },
  references: REFS, format: '1080x1350', blocks: ['headline', 'picture', 'cta', 'logo'], copy: 'Headline: Monday is on us. CTA: Come by.', language: 'Portuguese', made_where: 'figma-hand' };

test('C85-C87: a static is refused before its brief; Vetto asks one thing at a time; only the person approves', async () => {
  const made = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'figma', subject: 'Monday bica', level: 'MOFU', script: 'A poster for Monday' } });
  assert.equal(made.ok, true, made.error);
  const p = made.piece;
  assert.deepEqual([p.brief.state, p.brief.state_label], ['missing', 'brief missing']);

  // C85: no generation before the brief
  const refused = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'sent_to_generation' } });
  assert.equal(refused.status, 409);
  assert.match(refused.error, /only after its brief is approved.*not written yet/);
  assert.match((await api('/pieces', { method: 'POST', body: { kind: 'carousel', made_in: 'claude', subject: 'Straight to made', state: 'generated' } })).error, /brief is approved/);

  // C86: what Vetto already knows is filled; the first question is the first thing missing
  const first = (await api(`/pieces/${p.id}/brief`)).brief;
  assert.equal(first.fields.funnel, 'MOFU', 'from the batch');
  assert.equal(first.from.funnel, 'the batch');
  assert.equal(first.fields.options, 3);
  assert.ok(!first.missing.includes('funnel'));
  assert.equal(first.next.key, 'purpose');

  const half = (await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { fields: { purpose: FULL.purpose, references: REFS.slice(0, 2) } } })).brief;
  assert.equal(half.state, 'asked');
  assert.ok(half.missing.includes('references'), 'two references are not enough');
  assert.equal(half.next.key, 'audience');
  assert.match((await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { fields: { format: 'A4' } } })).error, /format: one of 1080x1920/);
  assert.match((await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { fields: { colour: 'pink' } } })).error, /unknown colour/);
  assert.equal((await api(`/pieces/${p.id}/brief`, { method: 'POST', auth: viewer, body: { fields: { purpose: 'x' } } })).status, 403);

  const done = (await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { fields: FULL } })).brief;
  assert.deepEqual([done.state, done.missing, done.next], ['written', [], null]);
  assert.deepEqual(done.fields.marks, { logo: true, face: false, mascot: false, character: false });

  // C87: an agent's own yes is refused; the person's words pass, into the decision log
  assert.equal((await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { approve: true, words: 'Looks complete to me' } })).status, 403);
  const yes = (await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { approve: true, words: 'Da, e bun brieful', said_by: 'person' } })).brief;
  assert.deepEqual([yes.state, yes.approved.words], ['approved', 'Da, e bun brieful']);
  const d = one("SELECT * FROM decision_log WHERE about = 'brief' AND subject_id = ? ORDER BY id DESC", p.id);
  assert.deepEqual([d.verdict, d.words, d.said_in, d.words_by], ['yes', 'Da, e bun brieful', 'chat', 'person']);

  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'sent_to_generation' } })).piece.state, 'sent_to_generation');
  assert.equal((await api(`/pieces/${p.id}`)).piece.brief.state, 'approved');

  // a change after the yes takes it back to written: a new yes
  const changed = (await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { fields: { copy: 'Headline: Mondays, on us.' } } })).brief;
  assert.equal(changed.state, 'written');
  assert.match(changed.note, /yes again/);
});

test('C88: a page has no brief and is not made: no web pages yet', async () => {
  const pg = (await api('/pieces', { method: 'POST', body: { kind: 'page', made_in: 'claude', subject: 'Brunch landing', script: 'A landing page' } })).piece;
  for (const r of [await api(`/pieces/${pg.id}/brief`), await api(`/pieces/${pg.id}/brief`, { method: 'POST', body: { fields: { purpose: 'x' } } }), await api('/briefs', { method: 'POST', body: { target: 'page' } })]) {
    assert.equal(r.status, 422);
    assert.match(r.error, /does not make web pages yet/);
  }
  assert.equal((await api(`/pieces/${pg.id}/state`, { method: 'POST', body: { state: 'generated' } })).status, 422, 'a page piece is not made either');
  assert.equal((await api('/pieces', { method: 'POST', body: { kind: 'page', made_in: 'claude', subject: 'Made page', state: 'generated' } })).status, 422);
});

test('a video needs no brief; a static made by hand may skip it, with the reason kept', async () => {
  const v = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'A clip', script: 'Hook' } })).piece;
  assert.equal(v.brief, null);
  assert.equal((await api(`/pieces/${v.id}/state`, { method: 'POST', body: { state: 'generated' } })).piece.state, 'generated');
  const h = (await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'by hand', subject: 'Chalkboard', state: 'generated', skip_brief: 'Alina drew it on the board this morning' } })).piece;
  assert.equal(h.state, 'generated');
  const skip = one("SELECT * FROM decision_log WHERE about = 'brief' AND subject_id = ?", h.id);
  assert.deepEqual([skip.verdict, skip.reason], ['skip', 'Alina drew it on the board this morning']);
  const h2 = (await api('/pieces', { method: 'POST', body: { kind: 'carousel', made_in: 'hand', subject: 'Old slides', script: 's' } })).piece;
  await api(`/pieces/${h2.id}/state`, { method: 'POST', body: { state: 'generated' } });
  assert.equal(one("SELECT reason FROM decision_log WHERE about = 'brief' AND subject_id = ?", h2.id).reason, 'Made by hand and saved afterwards.');
});

test('C105: an avatar brief: its own fields, a real person stops it, approved only with the person\'s words', async () => {
  const a = (await api('/briefs', { method: 'POST', body: { target: 'avatar', fields: { who: 'A barista in her thirties who knows every regular', style: 'realistic' } } })).brief;
  assert.equal(a.target, 'avatar');
  assert.ok(a.id.startsWith('br_'));
  assert.ok(['clothes', 'setting', 'must_keep', 'never', 'where', 'real_person', 'look', 'references'].every(k => a.missing.includes(k)));
  assert.ok(!a.missing.includes('purpose'), 'the piece fields are not asked for an avatar');
  const real = (await api(`/briefs/${a.id}`, { method: 'POST', body: { fields: { real_person: 'yes' } } })).brief;
  assert.match(real.next.ask, /consent comes first/);
  const full = (await api(`/briefs/${a.id}`, { method: 'POST', body: { fields: { real_person: 'no', clothes: 'A cream apron', setting: 'Behind the counter', must_keep: ['short dark hair', 'the cream apron'],
    never: ['sunglasses', 'a logo on her'], where: 'Instagram, the daily posts', look: 'Warm film light', references: { none: 'We will pick them on Pinterest tomorrow' } } } })).brief;
  assert.deepEqual([full.state, full.missing], ['written', []]);
  assert.equal((await api(`/briefs/${a.id}`, { method: 'POST', body: { approve: true, words: 'Yes', said_by: 'agent' } })).status, 403);
  assert.equal((await api(`/briefs/${a.id}`, { method: 'POST', body: { approve: true, words: 'Sim, é ela', said_by: 'person' } })).brief.state, 'approved');
  assert.equal((await api(`/briefs/${a.id}`)).brief.approved.words, 'Sim, é ela');
  assert.equal((await api('/briefs/br_nothere')).status, 404);
});
