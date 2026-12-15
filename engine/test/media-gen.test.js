// Pictures and video made by the platform for the chat (lib/media-gen.js, 10 Dec 2026): the estimate is free, a job needs
// the person's yes in their words, the platform's own provider runs it in the background, the cost lands under the brand's
// and the key's caps, a refusal costs nothing, and the files come back only to the key's brand. No call leaves the machine.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-media-gen-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');
const mediaGen = await import('../lib/media-gen.js');
const spend = await import('../lib/spend.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108020000009077053e0000000c4944415408d763f8cfc0000003010100c9fe92ef0000000049454e44ae426082', 'hex');
const calls = [];
let answer = () => ({ bytes: PNG, mediaType: 'image/png' });
const fake = { async generate(a) { calls.push(a); return answer(a); } };

let server, base, key;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
});
after(() => { server.close(); mediaGen.setProvider(null); fs.rmSync(dir, { recursive: true, force: true }); });

const api = (p, { method = 'GET', body, auth = key } = {}) => fetch(p.startsWith('/api/') ? `${base}${p}` : `${base}/api/v1${p}`, { method,
  headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined });
const json = async r => ({ status: r.status, ...(await r.json()) });
const costs = () => all("SELECT * FROM outside_costs WHERE brand_id = 1 AND provider = 'cloudflare' ORDER BY id");

test('without the platform\'s key the estimate says so and nothing starts', async () => {
  mediaGen.setProvider(null);
  const e = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'a bowl of ramen' } }));
  assert.equal(e.ready, false);
  assert.match(e.not_ready, /CLOUDFLARE_API_TOKEN/);
  const s = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'a bowl of ramen', confirm: true, words: 'da' } }));
  assert.equal(s.status, 503);
});

test('the estimate is free and names the model, the price and the caps', async () => {
  mediaGen.setProvider(fake);
  const e = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'a bowl of ramen', count: 2 } }));
  assert.equal(e.needs_yes, true);
  assert.equal(e.model, 'google/nano-banana-pro');
  assert.ok(Math.abs(e.estimate_usd - 2 * e.each_usd) < 1e-9);
  assert.equal(e.spend_check.allowed, true);
  assert.match(e.paid_by, /no key on your machine/);
  const v = await json(await api('/generate', { method: 'POST', body: { kind: 'video', prompt: 'steam rising', seconds: 6 } }));
  assert.equal(v.model, 'bytedance/seedance-2.0', 'the best model first (quality first)');
  assert.ok(v.models.some(m => m.model === 'bytedance/seedance-2.0-mini'), 'the cheaper one is offered too');
  assert.equal(calls.length, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM media_jobs').n, 0);
});

test('what is asked is checked before any money', async () => {
  const bad = async (body, re) => { const r = await json(await api('/generate', { method: 'POST', body })); assert.equal(r.status, 400, JSON.stringify(r)); assert.match(r.error, re); };
  await bad({ kind: 'song', prompt: 'x' }, /kind/);
  await bad({ kind: 'image', prompt: '' }, /prompt/);
  await bad({ kind: 'video', prompt: 'x', seconds: 20 }, /seconds/);
  await bad({ kind: 'image', prompt: 'x', count: 9 }, /count/);
  await bad({ kind: 'image', prompt: 'x', ratio: '7:3' }, /ratio/);
  await bad({ kind: 'video', prompt: 'x', first: { data: PNG.toString('base64') }, refs: [{ data: PNG.toString('base64') }] }, /not both/);
  await bad({ kind: 'image', prompt: 'x', confirm: true }, /words/);
  await bad({ kind: 'image', prompt: 'x', refs: [{ data: Buffer.from('not a picture').toString('base64') }], confirm: true, words: 'da' }, /PNG, JPG or WebP/);
  assert.equal(calls.length, 0);
});

test('on the person\'s yes the platform makes it, counts it and keeps the yes', async () => {
  calls.length = 0;
  const s = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'ramen, image 1 as the bowl', count: 2, ratio: '4:5',
    refs: [{ data: PNG.toString('base64') }], confirm: true, words: 'Da, fă-le' } }));
  assert.equal(s.status, 200, JSON.stringify(s));
  assert.equal(s.job.state, 'running');
  await mediaGen.settled(s.job.id);
  const j = (await json(await api(`/generate/${s.job.id}`))).job;
  assert.equal(j.state, 'done');
  assert.equal(j.files.length, 2);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].model, 'google/nano-banana-pro');
  assert.equal(calls[0].input.aspect_ratio, '4:5');
  assert.match(calls[0].input.image_input[0], /^data:image\/png;base64,/);
  const c = costs();
  assert.equal(c.length, 2);
  assert.ok(Math.abs(c.reduce((a, x) => a + x.usd, 0) - j.estimate_usd) < 1e-6);
  assert.equal(c[0].made_by, 1, 'the key\'s person: the key\'s own cap counts it');
  const d = one("SELECT * FROM decision_log WHERE about = 'spend' AND subject_type = 'media_job' AND subject_id = ?", String(j.id));
  assert.equal(d.words, 'Da, fă-le');
  // the file, to the key's brand only
  const f = await api(j.files[0].download);
  assert.equal(f.status, 200);
  assert.deepEqual(Buffer.from(await f.arrayBuffer()), PNG);
  assert.equal((await api(j.files[0].download, { auth: 'not-a-key' })).status, 401);
  assert.equal((await api(`/generate/${j.id}/files/9`)).status, 404);
  // a clip from the picture just made: its first frame is the job's file
  calls.length = 0;
  answer = () => ({ bytes: Buffer.from('fake mp4'), mediaType: 'video/mp4' });
  const v = await json(await api('/generate', { method: 'POST', body: { kind: 'video', prompt: 'the steam rises', seconds: 5, model: 'bytedance/seedance-2.0-mini', first: { job: j.id, n: 1 }, confirm: true, words: 'da' } }));
  await mediaGen.settled(v.job.id);
  assert.equal(calls[0].model, 'bytedance/seedance-2.0-mini');
  assert.equal(calls[0].input.duration, 5);
  assert.match(calls[0].input.image, /^data:image\/png;base64,/);
  assert.equal((await json(await api(`/generate/${v.job.id}`))).job.files[0].media_type, 'video/mp4');
  answer = () => ({ bytes: PNG, mediaType: 'image/png' });
});

test('a refusal costs nothing and stops the rest; no answer counts as maybe billed', async () => {
  const before = costs().length;
  calls.length = 0;
  answer = () => { throw Object.assign(new Error('flagged by the safety filter'), { refused: true }); };
  const s = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'x', count: 3, confirm: true, words: 'da' } }));
  await mediaGen.settled(s.job.id);
  let j = (await json(await api(`/generate/${s.job.id}`))).job;
  assert.equal(j.state, 'failed');
  assert.equal(calls.length, 1, 'a refused prompt is not tried again');
  assert.equal(j.usd, 0);
  assert.equal(j.errors.length, 3);
  assert.equal(costs().length, before);
  answer = () => { throw new Error('timed out; the outcome is unknown'); };
  const t = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'x', confirm: true, words: 'da' } }));
  await mediaGen.settled(t.job.id);
  j = (await json(await api(`/generate/${t.job.id}`))).job;
  assert.equal(j.errors[0].billed, true);
  assert.ok(j.usd > 0);
  assert.match(costs().at(-1).what, /may be billed/);
  answer = () => ({ bytes: PNG, mediaType: 'image/png' });
});

test('the brand\'s cap and the key\'s own cap stop a job before it starts', async () => {
  calls.length = 0;
  run('UPDATE memberships SET api_cap_usd = 0.01 WHERE user_id = 1 AND brand_id = 1');
  const e = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'x' } }));
  assert.equal(e.spend_check.allowed, false);
  assert.match(e.spend_check.why, /key's own cap/);
  const k = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'x', confirm: true, words: 'da' } }));
  assert.equal(k.status, 402);
  run('UPDATE memberships SET api_cap_usd = NULL WHERE user_id = 1 AND brand_id = 1');
  const was = spend.limits(1).cap;
  spend.setLimits(1, { cap: 0.05 });
  const c = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'x', confirm: true, words: 'da' } }));
  assert.equal(c.status, 402);
  spend.setLimits(1, { cap: was });
  assert.equal(calls.length, 0);
});

test('a viewer reads but does not make', async () => {
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Viewer', 'member', ?, CURRENT_TIMESTAMP)`, token()).lastInsertRowid);
  const vk = token();
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, 1, 'viewer', ?)`, uid, vk);
  assert.equal((await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'x' }, auth: vk })).status, 403);
  assert.equal((await json(await api('/generate', { auth: vk }))).jobs.length > 0, true);
});

test('a job on a piece records how it was made (generated, model, cost, references) and follows the batch\'s precedents', async () => {
  mediaGen.setProvider(fake);
  answer = () => ({ bytes: PNG, mediaType: 'image/png' });
  const p = (await json(await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'Record test', script: 's', state: 'script_written' } }))).piece;
  await api('/precedents', { method: 'POST', body: { t: 'The logo in a picture', opts: ['No logo', 'Big logo'] } });
  const e = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'a bowl', piece: p.id } }));
  assert.match(e.prompt_added, /The logo in a picture: No logo/);
  calls.length = 0;
  const s = await json(await api('/generate', { method: 'POST', body: { kind: 'image', prompt: 'a bowl', piece: p.id, refs: [{ data: PNG.toString('base64') }], confirm: true, words: 'da' } }));
  await mediaGen.settled(s.job.id);
  assert.match(calls[0].input.prompt, /a bowl\n\nHouse choices for this batch \(precedents, not rules.*The logo in a picture: No logo/s, 'the model got the precedent in its prompt');
  const made = (await json(await api(`/pieces/${p.id}/record`))).made;
  assert.equal(made.kind, 'ai', 'generated: Vetto does not claim a real photo was used');
  assert.equal(made.model, 'google/nano-banana-pro');
  assert.match(made.cost, /^\$/);
  assert.equal(made.refs.length, 1);
  assert.deepEqual(made.applied.map(a => [a.t, a.v]), [['The logo in a picture', 'No logo']]);
  assert.equal(made.how, 'chat');
});
