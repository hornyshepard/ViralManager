// The welcome (GET /hub, routes/core.js; Dumitru, 2 Nov 2026: "the welcome page I made in the first version, which
// sends you to the space you choose"). The greeting by the hour, one sentence of real counts with honest zeros, each
// number a chip that links into its space with its drawing and data-space (the space switch), "Since" only from the
// second visit, and a sign-in that asks for no page lands here. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-hub-welcome-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const { contentFlow } = await import('../lib/next.js');
const proposals = await import('../lib/proposals.js');
const { ROOT } = await import('../lib/config.js');

let server, base, cookie, landed;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  landed = r.headers.get('location');
  cookie = r.headers.getSetCookie().find(c => !c.startsWith('vetto_hello')).split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async u => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const sentence = t => t.match(/<p class="hw-sentence">([\s\S]*?)<\/p>/)[1];
const plain = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const chips = t => [...t.matchAll(/<a class="hw-chip" href="([^"]+)" data-space="([a-z]+)"><img src="([^"]+)"[^>]*><span>([^<]+)<\/span><\/a>/g)]
  .map(([, href, space, img, words]) => ({ href, space, img, words }));

test('a sign-in that asks for no page lands on the welcome; one that asks keeps its page', async () => {
  // the test password is the team's shared one, so the sign-in first asks for an own password, then goes on to `next`
  assert.equal(landed, '/account?next=%2Fhub');
  const asked = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only&next=%2Fradar' });
  assert.equal(asked.headers.get('location'), '/account?next=%2Fradar');
  assert.match(await (await fetch(`${base}/login`)).text(), /name="next" value="\/hub"/);
  const out = await fetch(`${base}/hub`, { redirect: 'manual' });
  assert.equal(out.status, 302);
  assert.equal(out.headers.get('location'), '/login?next=%2Fhub', 'a login is needed');
});

test('first visit: the greeting, honest zeros, the chips into each space, no "Since"', async () => {
  run('DELETE FROM settings WHERE key = ?', 'last_seen:1');
  const t = await get('/hub?welcome');
  assert.match(t, /<body class="app" data-space="hub" data-frame="threshold"/, 'the hub space, with the bar');
  assert.match(t, /<header class="header r16-top[" ]/);
  assert.match(t, /<header class="header r16-top veil-top" id="header" data-verb="start">/, 'the hub under Start, in the corner');
  assert.match(t, /<h1 id="hw-hello">Good (morning|afternoon|evening), Dumitru\.<\/h1>/);
  const h = new Date().getHours();
  assert.match(t, new RegExp(`Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, `));
  assert.doesNotMatch(t, /class="hw-when"/, 'nothing to be "since" on a first visit');
  assert.equal(plain(sentence(t)), 'Radar holds no saves waiting for a direction, no script is ready to make, and no proposal waits for your veto. No post is measured yet.');
  assert.deepEqual(chips(t).map(c => [c.space, c.href, c.img]), [
    ['lens', '/radar#adapt', '/static/brand/spaces/lens.svg'],
    ['studio', '/batches', '/static/brand/spaces/studio.svg'],
    ['core', '/brand', '/static/brand/spaces/core.svg'],
    ['signal', '/to-post/tonight', '/static/brand/spaces/signal.svg'],
  ]);
  assert.match(t, /<a class="button primary" href="\/">Enter Vetto/);
  assert.match(t, /<a class="hw-link" href="\/brand" data-space="core">Start with the veto<\/a>/);
  assert.ok(one('SELECT value FROM settings WHERE key = ?', 'last_seen:1')?.value, 'the visit is kept');
});

test('second visit: "Since" the last one, and the real counts', async () => {
  // what the counts read: a save read and not planned, scripted units on a live batch (and one on a deleted batch, not
  // counted), a pending proposal, numbers for two posts
  run(`INSERT INTO radar_items (brand_id, url, author_name, title, analysis, analysis_status) VALUES (1, 'https://www.tiktok.com/@a/video/1', 'polyphony_digital', 'a dinner video', '{"format_name":"Bigger-Than-Life Chart"}', 'done')`);
  const live = Number(run(`INSERT INTO board_batches (brand_id, account_id) VALUES (1, 1)`).lastInsertRowid);
  const gone = Number(run(`INSERT INTO board_batches (brand_id, account_id, deleted_at) VALUES (1, 1, CURRENT_TIMESTAMP)`).lastInsertRowid);
  for (const [b, n, status] of [[live, 1, 'scripted'], [live, 2, 'scripted'], [live, 3, 'idea'], [gone, 1, 'scripted']]) {
    run('INSERT INTO board_units (brand_id, batch_id, n, status) VALUES (1, ?, ?, ?)', b, n, status);
  }
  proposals.propose({ section: 'Voice', text: 'Say plz, never please.', source: 'test' });
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views) VALUES (1, 7, 'manual', 120), (1, 7, 'manual', 300), (1, 8, 'manual', 40)`);
  run('UPDATE settings SET value = ? WHERE key = ?', new Date(Date.now() - 3 * 864e5).toISOString(), 'last_seen:1');

  const saves = (await contentFlow()).toAdapt.length;
  assert.ok(saves > 0, 'the save waits for a direction');
  const t = await get('/hub?welcome');
  assert.match(t, /<p class="hw-when">Since [A-Z][a-z]+day \d{1,2} [A-Z][a-z]{2}<\/p>/);
  assert.equal(plain(sentence(t)), `Radar holds ${saves === 1 ? '1 save' : `${saves} saves`} waiting for a direction, 2 scripts are ready to make, and 1 proposal waits for your veto. 2 posts are measured.`);
  assert.deepEqual(chips(t).map(c => c.space), ['lens', 'studio', 'core', 'signal']);

  // the visit just made is the next "Since"
  assert.match(await get('/hub?welcome'), /<p class="hw-when">Since \d\d:\d\d today<\/p>/);
});

test('the opening logo plays on the welcome; the page draws nothing that moves at rest', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'fx', 'portal.js'), 'utf8');
  // the page's address without the brand prefix (vettoHere, PR 208), or the plain path where that is missing
  assert.match(js, /\(window\.vettoHere \? window\.vettoHere\(\) : location\.pathname\) === '\/hub'/);
  const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  const hw = css.slice(css.indexOf('the welcome (/hub'));
  assert.doesNotMatch(hw, /animation/, 'a still field');
});
