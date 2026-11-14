// The account on the other "Make it" buttons of routes/productions.js (vetto-flow's request after #94): "Adapt it" (the
// team's own video or photo), "Write the shot list" and the carousel. A piece made there keeps its account and starts
// from its branding, look and length; with no account yet the forms are as before. The length: an upload keeps 15 s
// unless its maker gives more (createUpload's maxSeconds, an account's length), up to 60 s. Nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-account-make-it-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

// A 40-second video: longer than 15 s and than Dublura's 30 s, shorter than 60 s.
const long = path.join(dir, 'long.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=10', '-t', '40', '-pix_fmt', 'yuv420p', long]);

const { one, run } = await import('../lib/db.js');
const production = await import('../lib/production.js');
const social = await import('../lib/social-accounts.js');
const plans = await import('../lib/account-plans.js');
const { createApp } = await import('../server.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async url => (await fetch(base + url, { headers: { cookie } })).text();
const post = async (url, form = {}) => decodeURIComponent((await fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' } })).headers.get('location') || '');
async function upload(fields = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  form.append('file', new Blob([fs.readFileSync(long)], { type: 'video/mp4' }), 'long.mp4');
  const r = await fetch(`${base}/productions/upload`, { method: 'POST', redirect: 'manual', body: form, headers: { cookie } });
  return decodeURIComponent(r.headers.get('location') || '');
}
const newest = () => production.get(one('SELECT MAX(id) AS id FROM productions').id);
const ITEM = () => Number(run(`INSERT INTO radar_items (brand_id, url, platform, why, analysis, analysis_status) VALUES (1, ?, 'tiktok', 'w', ?, 'done')`,
  `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`, JSON.stringify({ format_name: 'x', adaptations: [{ title: 'A', hook: 'nobody picks', beats: 'x', why: 'y' }] })).lastInsertRowid);

test('the length at creation: 15 s by default, what the maker gives, never more than 60 s', () => {
  assert.equal(production.uploadSeconds(), production.UPLOAD_MAX_SECONDS);
  assert.equal(production.uploadSeconds(null), 15);
  assert.equal(production.uploadSeconds(30), 30);
  assert.equal(production.uploadSeconds(90), production.UPLOAD_LONGEST_SECONDS);
  assert.equal(production.UPLOAD_LONGEST_SECONDS, 60);
  assert.equal(production.uploadSeconds(1), 3, 'a video piece is at least 3 s');
});

test('with no account yet the forms are as before, and an upload keeps 15 s', async () => {
  const page = await get('/productions');
  assert.doesNotMatch(page, /For the account/);
  assert.match(page, /up to 15 s, or its account's length, up to 60 s/);
  await upload({ branding: 'light' });
  const p = newest();
  assert.equal(p.duration, 15);
  assert.equal(p.account_id, null);
  assert.equal(p.branding, 'light');
});

let dublura, alina;
test('"Adapt it" for an account: the piece keeps it, with its branding, look and length', async () => {
  dublura = social.add({ name: 'Dublura', ct: 'dublura' });
  plans.save(dublura, { starter: 'twin' });
  alina = social.add({ name: 'Alina', ct: 'alina' });
  plans.save(alina, { starter: 'person' });
  const page = await get('/productions');
  assert.equal(page.match(/<select name="account">/g)?.length, 2, 'in "Adapt it" and in the carousel form');
  assert.match(page, /Dublura · Human, no brand · TikTok Classic · 30 s/);

  assert.match(await upload({ account: dublura, branding: '' }), /Making it for Dublura/);
  const d = newest();
  assert.equal(d.account_id, dublura);
  assert.equal(d.duration, 30, 'Dublura\'s length');
  assert.equal(d.branding, 'human');
  assert.equal(d.look, 'tiktok-classic');

  await upload({ account: alina, branding: '' });
  assert.equal(newest().duration, 40, 'the person on camera keeps up to 60 s: the whole 40 s video');
  // A branding the person picked wins over the account's.
  await upload({ account: dublura, branding: 'branded' });
  assert.equal(newest().branding, 'branded');
  assert.equal(newest().account_id, dublura);
  // The piece's page says which account it is for, and what it changed.
  assert.match(await get(`/productions/${newest().id}`), /For <b>Dublura<\/b> · Branding: Branded/);
});

test('"Write the shot list" for an account; written again, it keeps the account', async () => {
  const item = ITEM();
  const radar = await get(`/radar/${item}`);
  assert.match(radar, /action="\/radar\/\d+\/adaptations\/0\/develop"[\s\S]*?<select name="account">/, 'the account in the shot list form');
  const to = await post(`/radar/${item}/adaptations/0/develop`, { account: dublura, branding: '', duration: '10' });
  assert.match(to, /Writing the shot list for Dublura/);
  const p = newest();
  assert.equal(p.kind, 'generate');
  assert.equal(p.account_id, dublura);
  assert.equal(p.branding, 'human');
  // Written again from its own page: no account choice there, and the account stays.
  const page = await get(`/productions/${p.id}`);
  assert.doesNotMatch(page.split('Shot list')[1] || '', /<select name="account">/);
  await post(`/radar/${item}/adaptations/0/develop`, { branding: 'light', duration: '10' });
  const again = production.get(p.id);
  assert.equal(again.id, p.id, 'the same draft, written again');
  assert.equal(again.account_id, dublura);
});

test('a carousel for an account; an archived account is refused', async () => {
  assert.match(await post('/productions/carousel', { title: 'Mysteries', count: 4, account: alina, branding: '' }), /For Alina/);
  const c = newest();
  assert.equal(c.kind, 'carousel');
  assert.equal(c.account_id, alina);
  assert.match(await get(`/productions/${c.id}`), /For <b>Alina<\/b>/);
  social.archive(dublura);
  const before = one('SELECT COUNT(*) AS n FROM productions').n;
  assert.match(await post('/productions/carousel', { title: 'x', count: 2, account: dublura }), /not in use any more/);
  assert.match(await upload({ account: dublura }), /not in use any more/);
  assert.equal(one('SELECT COUNT(*) AS n FROM productions').n, before, 'nothing made');
});
