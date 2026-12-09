// The reference picker (lib/references.js, research/figma-plugin/PLAN.md §2.6): candidates from what Vetto already holds,
// each with its source and why; Pinterest only as links the person pastes (never fetched); the person's picks kept with
// their words, in the decision log, and in the brief's references; a "not this" is never shown again; one brand never
// sees another's picks.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-refs-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run, token } = await import('../lib/db.js');

let server, base, key, keyB;
const fetched = [];
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  const b2 = Number(run("INSERT INTO brands (slug, name) VALUES ('other-refs', 'Other refs')").lastInsertRowid);
  keyB = token();
  run("INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (1, ?, 'owner', ?)", b2, keyB);
  run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis_status, created_at) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'tiktok', 'save', 'a', 'Warm light', 'pending', '2026-12-01')`);
  run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis_status, created_at) VALUES (1, 'https://www.tiktok.com/@b/video/2', 'tiktok', 'save', 'b', 'Close up', 'pending', '2026-12-02')`);
  run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis_status, created_at) VALUES (1, 'https://www.tiktok.com/@c/video/3', 'tiktok', 'save', 'c', 'Cream ground', 'pending', '2026-12-03')`);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (u, o) => { if (/pinterest|pin\.it/.test(String(u))) fetched.push(String(u)); return realFetch(u, o); };
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body, auth = key } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { authorization: `Bearer ${auth}`, 'x-vetto-client': 'mcp', 'x-vetto-conversation': 'conv-refs', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

test('C101-C104, C106: candidates with their source, picks with words, Pinterest as links only', async () => {
  const p = (await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'figma', subject: 'Refs', script: 'A poster' } })).piece;
  const br = (await api(`/pieces/${p.id}/brief`, { method: 'POST', body: { fields: { purpose: 'x' } } })).brief;

  const c = await api(`/references?brief=${br.id}&ask=${encodeURIComponent('Which feels like us?')}`);
  assert.equal(c.ok, true, c.error);
  assert.equal(c.ask, 'Which feels like us?');
  assert.ok(c.cards.some(x => x.source === 'lens' && x.id.startsWith('lens:')), 'the Lens saves are offered');
  assert.ok(c.cards.every(x => x.source && x.why), 'each card says where it came from and why');
  assert.equal(c.pinterest.search, false);
  assert.match(c.pinterest.note, /cannot search Pinterest yet/);   // C104

  // only the person picks
  assert.equal((await api('/references/picks', { method: 'POST', body: { brief: br.id, card_id: c.cards[0].id, source: c.cards[0].source, url: c.cards[0].url, verdict: 'yes' } })).status, 403);
  const one1 = await api('/references/picks', { method: 'POST', body: { brief: br.id, card_id: c.cards[0].id, source: c.cards[0].source, url: c.cards[0].url, verdict: 'yes', reason: 'that light', said_by: 'person' } });
  assert.equal(one1.brief.fields.references.length, 1);
  // a pasted Pinterest link: kept as a link, shown with Pinterest's embed, never fetched (C103)
  const pin = await api('/references/picks', { method: 'POST', body: { brief: br.id, url: 'https://www.pinterest.com/pin/123456789/', verdict: 'yes', said_by: 'person' } });
  assert.deepEqual([pin.pick.source, pin.pick.embed], ['pinterest', 'pinterest']);
  assert.equal((await api('/references/picks', { method: 'POST', body: { brief: br.id, url: 'https://evil.example/pin/1', source: 'pinterest', verdict: 'yes', said_by: 'person' } })).status, 400);
  // a "not this" with words: in the decision log with them (C102), and never shown again
  const no = await api('/references/picks', { method: 'POST', body: { brief: br.id, card_id: c.cards[1].id, source: c.cards[1].source, verdict: 'no', reason: 'too dark', said_by: 'person' } });
  assert.equal(no.pick.verdict, 'no');
  const d = one("SELECT * FROM decision_log WHERE about = 'brief' AND kind = 'reference_pick' AND verdict = 'no' ORDER BY id DESC");
  assert.deepEqual([d.reason, d.words_by], ['too dark', 'person']);
  const again = await api(`/references?brief=${br.id}`);
  assert.ok(!again.cards.some(x => x.id === c.cards[1].id), 'a refused reference is not shown again');
  assert.ok(!again.cards.some(x => x.id === c.cards[0].id), 'one already picked for this brief is not shown again');

  // C101: two picks are not enough for the brief; the third completes the references
  const b2 = (await api(`/pieces/${p.id}/brief`)).brief;
  assert.ok(b2.missing.includes('references'));
  await api('/references/picks', { method: 'POST', body: { brief: br.id, url: 'https://pin.it/abc123', verdict: 'yes', said_by: 'person' } });
  assert.ok(!(await api(`/pieces/${p.id}/brief`)).brief.missing.includes('references'));
  assert.equal((await api(`/references/picks?brief=${br.id}`)).picks.length, 4);
  // the taste game's picks (purpose taste) are kept apart from the brief's
  const t = await api('/references/picks', { method: 'POST', body: { purpose: 'taste', set_id: 'g1', round: 1, card_id: c.cards[2].id, source: c.cards[2].source, verdict: 'neither', said_by: 'person' } });
  assert.equal(t.pick.purpose, 'taste');
  assert.equal((await api('/references/picks?purpose=taste')).picks.length, 1);
  assert.equal((await api('/references?purpose=gossip')).status, 400);

  // C106: another brand sees none of it
  assert.equal((await api(`/references/picks`, { auth: keyB })).picks.length, 0);
  assert.equal((await api(`/references?brief=${br.id}`, { auth: keyB })).status, 404);
  assert.deepEqual(fetched, [], 'the server never fetched Pinterest');
});

test('a drawn card keeps only plain values: colours as hex, a font with no CSS, its text and its line', async () => {
  const { card } = await import('../lib/references.js');
  const c = card({ id: 'drawn:1', source: 'drawn', draw: { bg: '#FFF8EE', ink: 'red', accent: '#ff2f89', font: 'Lilita One; color: red}', layout: 'airy-centre',
    text: 'Cafe Bica', line: 'The first one of the day.', script: '<b>x</b>' } }, 1);
  assert.deepEqual(c.draw, { bg: '#FFF8EE', accent: '#ff2f89', font: 'Lilita One color: red', layout: 'airy-centre', text: 'Cafe Bica', line: 'The first one of the day.' });
  assert.equal(card({ id: 'x', source: 'drawn', draw: { ink: 'blue' } }, 1).draw, null);
});
