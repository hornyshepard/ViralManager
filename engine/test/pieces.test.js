// Pieces and their states (lib/pieces.js, phase 4 part A): a piece made in Claude is a unit of a batch, with its state in
// VETTO.md's words, every move kept with who, when and the words, its files as links and its cost under the brand's cap;
// every call leaves its step in the step log; the board shows the state and the cost.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-pieces-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');

let server, base, key, viewer, cookie, account;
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

const api = async (p, { method = 'GET', body, auth = key, chat = false } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(chat ? { 'x-vetto-client': 'mcp', 'x-vetto-conversation': 'conv-pieces', 'x-vetto-tool': 'vetto_new_piece' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, request: r.headers.get('x-vetto-request'), ...(await r.json()) };
};

test('a brand with no account: a piece is saved and approved; posted asks for the account, then takes it', async () => {
  assert.equal(one('SELECT COUNT(*) n FROM social_accounts WHERE brand_id = 1').n, 0, 'the brand starts with no account');
  const made = await api('/pieces', { method: 'POST', chat: true, body: { kind: 'video', made_in: 'claude', subject: 'First coffee', script: 'Hook: the first bica of the day' } });
  assert.equal(made.ok, true, made.error);
  const p = made.piece;
  assert.equal(p.batch.account, null, 'the brand\'s own batch: no account invented');
  assert.equal(one('SELECT account_id FROM board_batches WHERE id = ? AND brand_id = 1', p.batch.id).account_id, 0);
  for (const state of ['sent_to_generation', 'generated']) assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state } })).piece.state, state);
  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', chat: true, body: { state: 'approved', words: 'Yes, post it tomorrow', said_by: 'person' } })).piece.state, 'approved');

  // posting needs the account it went out on: with none, Vetto says so and nothing changes
  const refused = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'posted', post: 'https://www.tiktok.com/@cafebica/video/7400000000000000009' } });
  assert.equal(refused.status, 409);
  assert.match(refused.error, /no account yet\. Add it on Posting → Accounts/);
  assert.equal((await api(`/pieces/${p.id}`)).piece.state, 'approved', 'nothing changed');
  assert.equal((await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'hand', batch: String(p.batch.id), state: 'posted' } })).status, 409, 'a new piece saved as posted asks too');
  assert.equal(one(`SELECT status FROM steps WHERE brand_id = 1 AND action = '/api/v1/pieces/:id/state' ORDER BY id DESC LIMIT 1`).status, 'stopped', 'a gate: the step says it stopped and why');

  // the board shows the brand's own batch on a tab of its own
  const data = await (await fetch(`${base}/batches/api`, { headers: { cookie } })).json();
  const own = data.accounts.find(a => a.brand);
  assert.ok(own && own.id === -1 && /no account yet/.test(own.name), JSON.stringify(data.accounts));
  assert.equal(data.batches.find(b => b.id === p.batch.id).account, -1);
  assert.match(await (await fetch(`${base}/batches`, { headers: { cookie } })).text(), /id="vb-board"/, 'the board opens, not "No account yet"');

  // with the account added, posted takes it: the batch moves onto it
  account = Number(run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Pieces test', 'tiktok', 'piecestest')`).lastInsertRowid);
  const posted = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'posted', account: '@piecestest' } });
  assert.equal(posted.ok, true, posted.error);
  assert.equal(posted.piece.batch.account, 'Pieces test');
  assert.equal(one('SELECT account_id FROM board_batches WHERE id = ? AND brand_id = 1', p.batch.id).account_id, account);
});

test('a piece made in Claude: a new batch, its state, its files, its cost, every move kept', async () => {
  assert.ok(account, 'the brand has its account by now');
  // a new batch from its subject, on the account named
  const made = await api('/pieces', { method: 'POST', chat: true, body: { kind: 'video', made_in: 'claude', made_with: 'vetto-studio', subject: 'Rainy day pasta',
    account: '@piecestest', batch_code: 'rain-1', script: 'Hook: it rains, you cook.', files: [{ url: '/Users/alina/Movies/rain.mp4', role: 'source' }] } });
  assert.equal(made.ok, true, made.error);
  const p = made.piece;
  assert.match(p.id, /^pc_[0-9a-f]{12}$/);
  assert.equal(p.code, 'Rainy day pasta #1', 'a piece is named after its batch, plus its number');
  assert.deepEqual([p.batch.subject, p.batch.code, p.batch.account], ['Rainy day pasta', 'rain-1', 'Pieces test']);
  assert.deepEqual([p.kind, p.made_in, p.made_with, p.state, p.state_label, p.board_status], ['video', 'claude', 'vetto-studio', 'script_written', 'script written', 'scripted']);
  assert.equal(p.files[0].name, 'rain.mp4', 'a Mac path is kept as a link');
  assert.equal(p.cost_usd, 0);

  // a second piece in the same batch, by its code
  const two = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'figma', batch: 'rain-1', reference: 'https://www.tiktok.com/@a/video/1' } });
  assert.deepEqual([two.piece.code, two.piece.state, two.piece.batch.id], ['Rainy day pasta #2', 'reference_found', p.batch.id]);
  // "by hand" (and "manual") is "hand", as for a post's source (phase 6, fix F2); the list finds it by either word
  const byHand = await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'By hand', subject: 'Hand-made poster', script: 'A poster' } });
  assert.equal(byHand.piece.made_in, 'hand');
  assert.ok((await api('/pieces?made_in=manual')).pieces.some(x => x.id === byHand.piece.id));
  assert.match((await api('/pieces', { method: 'POST', body: { kind: 'static', made_in: 'by pigeon', batch: 'rain-1', script: 'x' } })).error, /made_in: one of engine, claude, figma, hand/);

  // the states, forward; approved keeps the person's words; a step back keeps the reason
  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'sent_to_generation' } })).piece.state, 'sent_to_generation');
  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'generated' } })).piece.board_status, 'made');
  const noWords = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'approved' } });
  assert.equal(noWords.status, 400);
  assert.match(noWords.error, /words/);
  const yes = await api(`/pieces/${p.id}/state`, { method: 'POST', chat: true, body: { state: 'approved', words: 'Da, asta e, postăm mâine.', said_by: 'person' } });
  assert.equal(yes.piece.state_label, 'approved');
  const noReason = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'generated' } });
  assert.equal(noReason.status, 400, 'a step back is a no and says why');
  const back = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'generated', reason: 'The hands look wrong in the last second' } });
  assert.equal(back.piece.state, 'generated');
  assert.equal(back.piece.board_status, 'made', 'the board never steps back');
  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'done' } })).status, 400, 'no vague words');

  // files and cost: the cost is a row of the brand's outside costs, under its cap
  const f = await api(`/pieces/${p.id}/files`, { method: 'POST', body: { files: [{ url: 'https://www.figma.com/design/abc/Ad', name: 'Cover', role: 'final' }, { url: '/Users/alina/Movies/rain.mp4' }] } });
  assert.equal(f.piece.files.length, 2, 'a link already there is not added twice');
  const c = await api(`/pieces/${p.id}/costs`, { method: 'POST', chat: true, body: { usd: 0.72, what: 'Seedance 2.0 mini, 8 s', provider: 'cloudflare' } });
  assert.equal(c.piece.cost_usd, 0.72);
  const cost = one('SELECT * FROM outside_costs WHERE id = ? AND brand_id = 1', c.cost.id);
  assert.equal(cost.piece, p.id);
  assert.match(cost.what, /^Rainy day pasta #1 · Seedance/);

  // one piece: the whole history, with who, where and the words
  const one1 = (await api(`/pieces/${p.id}`)).piece;
  assert.deepEqual(one1.history.map(h => h.to), ['script_written', 'sent_to_generation', 'generated', 'approved', 'generated']);
  const approved = one1.history.find(h => h.to === 'approved');
  assert.deepEqual([approved.words, approved.said_in, approved.from], ['Da, asta e, postăm mâine.', 'chat', 'generated']);
  assert.ok(approved.by, 'who said it');
  assert.equal(one1.history.at(-1).reason, 'The hands look wrong in the last second');
  assert.equal(one1.cost_rows.length, 1);

  // the list: by batch and by state
  const listed = await api(`/pieces?batch=rain-1`);
  assert.deepEqual(listed.pieces.map(x => x.code), ['Rainy day pasta #1', 'Rainy day pasta #2']);
  assert.equal(listed.states.length, 10);
  assert.deepEqual((await api('/pieces?state=reference_found')).pieces.map(x => x.id), [two.piece.id]);

  // the trace: every call is a step, with its plain sentence and its cost
  const steps = all(`SELECT action, method, source, status, cost_usd FROM steps WHERE brand_id = 1 AND action LIKE '/api/v1/pieces%' ORDER BY id`);
  assert.ok(steps.some(s => s.method === 'POST' && s.action === '/api/v1/pieces' && s.source === 'mcp'));
  assert.ok(steps.some(s => s.action === '/api/v1/pieces/:id/costs' && Math.abs(s.cost_usd - 0.72) < 1e-9), 'the cost shows on its step');
  assert.ok(steps.some(s => s.status === 'refused'), 'a refused move is a step too');
  const work = await api('/steps?conversation=conv-pieces');
  assert.ok(work.work[0].steps.some(s => s.says.startsWith('Saved a new piece in a batch')), JSON.stringify(work.work[0].steps.map(s => s.says)));
});

test('posted with its link: the post goes on the piece and into Numbers', async () => {
  const p = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'engine', subject: 'Posted pasta', account: String(account), state: 'approved', words: 'yes', said_by: 'person' } })).piece;
  const bad = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'posted', post: 'https://example.com/x' } });
  assert.equal(bad.status, 400);
  const r = await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'posted', post: 'https://www.tiktok.com/@piecestest/video/7400000000000000001' } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.piece.post, 'https://www.tiktok.com/@piecestest/video/7400000000000000001');
  assert.equal(r.piece.board_status, 'posted');
  assert.ok(r.numbers?.production_id, JSON.stringify(r.numbers));
  assert.equal((await api(`/pieces/${p.id}/state`, { method: 'POST', body: { state: 'measured_24h' } })).piece.state_label, 'measured (24 h)');
});

test('the rules: viewers read, a batch must exist, a brand with several accounts names one', async () => {
  assert.equal((await api('/pieces', { auth: viewer })).ok, true);
  assert.equal((await api('/pieces', { method: 'POST', auth: viewer, body: { kind: 'video', made_in: 'claude', subject: 'x' } })).status, 403);
  assert.equal((await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', batch: 'nope', script: 'x' } })).status, 404);
  assert.match((await api('/pieces', { method: 'POST', body: { kind: 'gif', made_in: 'claude', subject: 'x' } })).error, /kind/);
  run(`INSERT INTO social_accounts (brand_id, name, platform, handle) VALUES (1, 'Second', 'instagram', 'second')`);
  const loose = (await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'x', script: 'y', state: 'approved', words: 'ok', said_by: 'person' } })).piece;
  const which = await api(`/pieces/${loose.id}/state`, { method: 'POST', body: { state: 'posted' } });
  assert.equal(which.status, 409);
  assert.match(which.error, /send account, one of @piecestest, @second/, 'a brand on several accounts names the one it posted on');
  assert.match((await api('/pieces', { method: 'POST', body: { kind: 'video', made_in: 'claude', subject: 'x', script: 'y', account: '@nobody' } })).error, /no account "@nobody"/);
  assert.equal((await api('/pieces/pc_000000000000')).status, 404);
});

test('the board shows a piece\'s state and its cost; a card that is no piece shows none', async () => {
  const p = (await api('/pieces?batch=rain-1')).pieces[0];
  const data = await (await fetch(`${base}/batches/api`, { headers: { cookie } })).json();
  const b = data.batches.find(x => x.id === p.batch.id);
  assert.ok(b, 'the batch is on the board');
  const u = b.units.find(x => x.n === 1);
  assert.deepEqual([u.piece.label, u.piece.cost, u.piece.madeIn], ['generated', 0.72, 'claude']);
  const plain = data.batches.flatMap(x => x.units).find(x => !x.piece);
  assert.ok(!plain || plain.piece === null);
  // its files, as links for the sheet (proof of phase 4, gap 2)
  assert.deepEqual(u.piece.files.map(f => [f.url, f.name, f.role]), [['/Users/alina/Movies/rain.mp4', 'rain.mp4', 'source'], ['https://www.figma.com/design/abc/Ad', 'Cover', 'final']]);
});

// Proof of phase 4, gap 1: a cost recorded at $0 shows "$0"; a piece with no cost recorded shows none.
test('the board tells a $0 cost from no cost at all', async () => {
  const two = (await api('/pieces?batch=rain-1')).pieces.find(x => x.code === 'Rainy day pasta #2');
  const unitOf = async () => {
    const data = await (await fetch(`${base}/batches/api`, { headers: { cookie } })).json();
    return data.batches.find(x => x.id === two.batch.id).units.find(x => x.n === 2);
  };
  assert.equal((await unitOf()).piece.cost, null, 'no cost recorded: null');
  assert.equal((await api(`/pieces/${two.id}/costs`, { method: 'POST', body: { usd: 0, what: 'Free trial picture', provider: 'cloudflare' } })).piece.cost_usd, 0);
  assert.equal((await unitOf()).piece.cost, 0, 'a cost recorded at $0: 0');
  // and the page's own words for it
  const src = fs.readFileSync(new URL('../public/r16/batches-board.js', import.meta.url), 'utf8');
  const usd = new Function(`${src.match(/^\s*const usd = .*$/m)[0]}; return usd;`)();
  assert.deepEqual([usd(null), usd(undefined), usd(0), usd(0.72), usd(12)], ['', '', '$0', '$0.72', '$12']);
  assert.match(src, /\$\{pieceFiles\(u\)\}/, 'the sheet lists the piece\'s files');
});
