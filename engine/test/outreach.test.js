// Stage → Outreach (lib/outreach.js, routes/outreach.js, 9 Dec 2026): the people a push writes to and the key messages
// coverage is checked against. Vetto sends nothing; it keeps the record, per brand.
import './as-feedme.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-outreach-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const outreach = await import('../lib/outreach.js');
const intake = await import('../lib/intake.js');
const { withBrand } = await import('../lib/brand-context.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base, cookie, other;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  other = Number(run(`INSERT INTO brands (slug, name) VALUES ('outreach-other', 'Other Café')`).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { for (const t of ['outreach_people', 'outreach_lists', 'tracked_links']) run(`DELETE FROM ${t}`); });

const post = (u, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const msg = r => { const q = new URL(r.headers.get('location'), base).searchParams; return q.get('err') || q.get('ok') || ''; };

test('the tables belong to a brand: brand_id, its index and its trigger', () => {
  for (const t of ['outreach_lists', 'outreach_people']) {
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`, `${t}_brand`), `index on ${t}`);
    assert.ok(one(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`, `${t}_brand_required`), `trigger on ${t}`);
  }
});

test('key messages: 1 to 4 claims someone could repeat, the main one first; one word is refused', () => {
  assert.throws(() => outreach.create({ name: 'Push' }), /at least one key message/);
  assert.throws(() => outreach.create({ name: 'Push', messages: ['innovation'] }), /at least three words/);
  assert.throws(() => outreach.create({ name: 'Push', messages: ['a b c', 'd e f', 'g h i', 'j k l', 'm n o'] }), /at most 4/);
  const l = outreach.create({ name: 'Opening, food press', messages: 'Opens 7 March in Lisbon\nEvery dish under 12 euros' });
  assert.deepEqual(l.messages.map(m => [m.main, m.text]), [[true, 'Opens 7 March in Lisbon'], [false, 'Every dish under 12 euros']]);
  assert.equal(outreach.messagesOf().length, 2);
});

test('the pitch link must be a tracked link of this brand', () => {
  assert.throws(() => outreach.create({ name: 'Push', messages: ['Opens 7 March in Lisbon'], link_code: 'nope_x' }), /not a tracked link/);
  run(`INSERT INTO tracked_links (brand_id, code, kind) VALUES (1, 'op_pitch', 'other')`);
  assert.equal(outreach.create({ name: 'Push', messages: ['Opens 7 March in Lisbon'], link_code: 'op_pitch' }).link_code, 'op_pitch');
});

test('people: once per name and outlet, a tier of 1 to 3, and where each stands with the day it was written', () => {
  const l = outreach.create({ name: 'Push', messages: ['Opens 7 March in Lisbon'] });
  const ana = outreach.addPerson(l.id, { name: 'Ana', outlet: 'Time Out', tier: 1 });
  assert.throws(() => outreach.addPerson(l.id, { name: 'ana', outlet: 'time out' }), /already on this list/);
  assert.throws(() => outreach.addPerson(l.id, { name: 'Rui', tier: 5 }), /tier/);
  assert.equal(ana.state, 'to_write');
  const w = outreach.setState(ana.id, { state: 'written', on: '2026-12-01' });
  assert.deepEqual([w.state, w.written_on], ['written', '2026-12-01']);
  assert.equal(outreach.setState(ana.id, { state: 'covered', note: 'Ran on 3 Dec' }).written_on, '2026-12-01', 'covered keeps the day it was written');
  assert.throws(() => outreach.setState(ana.id, { state: 'sent' }), /state: one of/);
  assert.throws(() => outreach.setState(ana.id, { state: 'written', on: '2999-01-01' }), /not in the future/);
  const got = outreach.get(l.id);
  assert.equal(got.counts.covered, 1);
  outreach.update(l.id, { archived: true });
  assert.throws(() => outreach.addPerson(l.id, { name: 'Rui' }), /archived/);
  assert.equal(outreach.lists().length, 0);
});

test('another brand sees none of it', () => {
  const l = outreach.create({ name: 'Push', messages: ['Opens 7 March in Lisbon'] });
  outreach.addPerson(l.id, { name: 'Ana' });
  withBrand({ id: other, slug: 'outreach-other', name: 'Other Café' }, () => {
    assert.equal(outreach.lists().length, 0);
    assert.equal(outreach.get(l.id), null);
    assert.throws(() => outreach.addPerson(l.id, { name: 'Rui' }), /not in Vetto/);
  });
});

test('the way "outreach", confirmed, gives the brand its first list, empty, once', () => {
  const answers = { goals: { pick: ['launch'] } };
  assert.ok(intake.proposal(answers).ways.some(w => w.key === 'outreach'), 'a launch is offered outreach');
  const r = intake.confirm(other, answers, { way: 'outreach', words: 'Yes, outreach', said_in: 'api', said_by: 'person' });
  assert.equal(r.way.key, 'outreach');
  const list = one('SELECT * FROM outreach_lists WHERE brand_id = ? AND id = ?', other, r.way.outreach_list);
  assert.equal(list.messages, '[]', 'the messages are the person\'s, so none is invented');
  const again = intake.confirm(other, answers, { way: 'outreach', words: 'Yes', said_in: 'api', said_by: 'person' });
  assert.equal(again.way.outreach_list, r.way.outreach_list);
});

test('the page: Stage → Outreach, a list, a person, a state, each said back', async () => {
  let page = await (await fetch(`${base}/outreach`, { headers: { cookie } })).text();
  assert.match(page, /A new list/);
  assert.match(page, /href="\/outreach"/, 'a Stage tab');
  let r = await post('/outreach', { name: 'Opening', messages: 'innovation' });
  assert.match(msg(r), /at least three words/);
  r = await post('/outreach', { name: 'Opening', messages: 'Opens 7 March in Lisbon\nEvery dish under 12 euros' });
  assert.match(msg(r), /Made the list Opening/);
  const l = outreach.lists()[0];
  r = await post(`/outreach/${l.id}/people`, { name: 'Ana', outlet: 'Time Out', tier: '1' });
  assert.match(msg(r), /Added Ana/);
  const ana = outreach.get(l.id).people[0];
  r = await post(`/outreach/people/${ana.id}`, { state: 'written' });
  assert.match(msg(r), /Ana: written to/);
  page = await (await fetch(`${base}/outreach`, { headers: { cookie } })).text();
  assert.match(page, /Opens 7 March in Lisbon/);
  assert.match(page, /Time Out/);
  r = await post(`/outreach/${l.id}`, { archived: '1' });
  assert.match(msg(r), /Archived Opening/);
});
