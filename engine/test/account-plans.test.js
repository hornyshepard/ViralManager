// The account chosen at "Make it", its starting settings and its plan card (Dumitru, 8 Oct 2026: "da la toate trei,
// contul se alege înainte"). The accounts are lib/social-accounts.js's (#92); lib/account-plans.js fills their `plan`
// and `defaults`, and "How often" is their daily_target. A piece keeps its account (productions.account_id) and may
// change any starting setting; the change shows next to it. Nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-account-plans-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit') });

const take = path.join(dir, 'take.mov');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=30', '-t', '4', '-pix_fmt', 'yuv420p', take]);

const { one, run } = await import('../lib/db.js');
const plans = await import('../lib/account-plans.js');
const social = await import('../lib/social-accounts.js');
const next = await import('../lib/next.js');
const production = await import('../lib/production.js');
const jobs = await import('../lib/jobs.js');
const { accountLine } = await import('../routes/account-plans.js');
const { createApp } = await import('../server.js');

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    cookies[uid] = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `uid=${uid}&password=test-password-only` })).headers.get('set-cookie').split(';')[0];
  }
});
after(() => { production.setOriginalSource(null); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const DUMITRU = 1, ALINA = 2;
const get = async (url, uid = DUMITRU) => (await fetch(base + url, { headers: { cookie: cookies[uid] } })).text();
const post = async (url, form = {}, uid = DUMITRU) => decodeURIComponent((await fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
  headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' } })).headers.get('location') || '');
const sendClip = async () => {
  const form = new FormData();
  form.append('files', new Blob([fs.readFileSync(take)], { type: 'video/quicktime' }), 'take.mov');
  await fetch(`${base}/footage`, { method: 'POST', redirect: 'manual', body: form, headers: { cookie: cookies[ALINA] } });
  return one('SELECT id FROM footage ORDER BY id DESC LIMIT 1').id;
};
let dublura, meme;

test('lib/social-accounts.js keeps the card and the settings as JSON, and clears them with null', () => {
  const id = social.add({ name: 'Scratch' });
  assert.equal(social.setPlan(id, { starter: 'meme', audience: 'x' }), true);
  assert.equal(social.setDefaults(id, { branding: 'human', look: null, seconds: 8 }), true);
  const a = social.get(id);
  assert.deepEqual([JSON.parse(a.plan), JSON.parse(a.defaults)], [{ starter: 'meme', audience: 'x' }, { branding: 'human', look: null, seconds: 8 }]);
  assert.deepEqual(plans.startsFrom(id), { branding: 'human', look: 'tiktok-classic', seconds: 8, per_day: null }, 'the starter fills the look');
  social.setPlan(id, null);
  social.setDefaults(id, null);
  assert.deepEqual([social.get(id).plan, social.get(id).defaults], [null, null]);
  assert.equal(social.setPlan(999999, {}), false, 'no such account');
  run('DELETE FROM social_accounts WHERE id = ?', id);
});

test('with no account, nothing changes: the forms stay as they were and Home asks for no card', async () => {
  const clip = await sendClip();
  const page = await get('/footage');
  assert.doesNotMatch(page, /For the account/);
  assert.match(page, /<option value="human"[^>]*selected/);
  assert.equal((await next.contentFlow()).attention.filter(x => x.kind === 'plan').length, 0);
  assert.doesNotMatch(await get('/to-post/accounts', ALINA), /id="how-it-posts"/, 'no account, no How it posts');
  run(`UPDATE footage SET status = 'aside' WHERE id = ?`, clip);
});

test('every account without a card shows on Home and in How it posts on Accounts, with the card open to write', async () => {
  dublura = social.add({ name: 'Dublura' });
  meme = social.add({ name: 'Meme', handle: 'meme.feed', daily_target: '3' });
  const f = await next.contentFlow();
  const line = f.attention.find(x => x.kind === 'plan');
  assert.deepEqual([line.label, line.href], ['How it posts: 2 accounts without a card', '/to-post/accounts#how-it-posts'], 'a pace alone is not a card');
  assert.equal(next.attentionKind('plan'), 'Plan');
  const page = await get('/to-post/accounts', ALINA);
  assert.match(page, /<h3>Dublura<\/h3><span class="pill muted">0 of 5 written<\/span>/);
  assert.match(page, /<h3>Meme \(@meme\.feed\)<\/h3><span class="pill warn">1 of 5 written<\/span>/);
  assert.match(page, /<details open><summary class="small">Write the plan<\/summary>/);
  for (const label of ['For whom', 'What we test', 'Formats', 'How often', 'How we measure']) assert.match(page, new RegExp(`${label} <span class="meta">`));
  assert.match(page, /A new piece starts from:<\/b> Light · TikTok Classic\./, 'with no card: the app\'s defaults');
});

test('Alina writes the card: the starter fills the settings and the pace; what she sets wins; the pace is the Accounts page\'s', async () => {
  const to = await post(`/account-plans/${dublura}`, { starter: 'twin', audience: 'students in Amsterdam who order late', testing: 'does the edit matter, on the same footage?',
    formats: 'the FeedMe clips, a new hook', per_day: '', measure: 'views against FeedMe\'s', branding: '', look: '', seconds: '' }, ALINA);
  assert.match(to, /\/to-post\/accounts\?ok=The plan for Dublura is saved\.#how-\d+$/);
  const c = plans.get(dublura);
  assert.deepEqual([c.plan.starter, c.plan.by, plans.written(c), plans.filled(c)], ['twin', ALINA, 4, 5]);
  assert.equal(social.get(dublura).daily_target, 2, 'the twin\'s 2 a day, written as the account\'s pace');
  assert.deepEqual(plans.startsFrom(dublura), { branding: 'human', look: 'tiktok-classic', seconds: 30, per_day: 2 });
  // Meme keeps the pace it had (3), and is made Light by hand.
  await post(`/account-plans/${meme}`, { starter: 'meme', audience: 'a', testing: 'b', formats: 'c', per_day: '', measure: 'd', branding: 'light', seconds: '8' }, ALINA);
  assert.deepEqual(plans.startsFrom(meme), { branding: 'light', look: 'tiktok-classic', seconds: 8, per_day: 3 });
  assert.match(await post(`/account-plans/${meme}`, { per_day: '999' }, ALINA), /err=Posts a day: a number from 0 to 99, or empty\./);
  assert.equal(social.get(meme).daily_target, 3, 'a refused form changes nothing');
  const page = await get('/to-post/accounts', ALINA);
  assert.match(page, /<h3>Meme \(@meme\.feed\)<\/h3><span class="pill ok">5 of 5 written<\/span>/);
  assert.match(page, /<dt>How often<\/dt><dd>3 a day · 0 posted today<\/dd>/);
  assert.match(page, /A new piece starts from:<\/b> Human, no brand · TikTok Classic · 30 s\./);
  assert.equal((await next.contentFlow()).attention.filter(x => x.kind === 'plan').length, 0, 'every account has a card');
});

test('footage: "Make a piece" is for Dublura first, starts in its settings, and a change shows', async () => {
  const clip = await sendClip();
  const page = await get('/footage');
  assert.match(page, new RegExp(`<option value="${dublura}" selected>Dublura · Human, no brand · TikTok Classic · 30 s</option>`), 'the twin account first');
  assert.match(page, /<option value="">As the account<\/option>/);

  const to = await post(`/footage/${clip}/make`, { account: String(dublura), branding: '' });
  assert.match(to, /\?ok=Making it for Dublura\. Claude is writing the words/, 'the toast names the account chosen');
  const pid = Number(/^\/productions\/(\d+)\?/.exec(to)?.[1]);
  const p = production.get(pid);
  assert.deepEqual([p.account_id, p.branding, p.look], [dublura, 'human', 'tiktok-classic']);
  assert.deepEqual(plans.changes(p), [], 'it kept everything');
  assert.equal(String(accountLine(p)), '<b>Dublura</b>');
  assert.equal(social.pieceAccount(p).id, dublura, 'the account vetto-publish\'s queue reads');

  // Made Light instead: the branding changed from Dublura's start, and it shows.
  run(`UPDATE productions SET branding = 'light', look = NULL WHERE id = ?`, pid);
  assert.deepEqual(plans.changes(production.get(pid)), [{ what: 'Branding', piece: 'Light', start: 'Human, no brand' }]);
  assert.match(await get('/footage'), /<b>Dublura<\/b> · Branding: Light <span class="muted">\(Dublura starts at Human, no brand\)<\/span>/);
  // An archived account is refused before anything is made.
  const other = await sendClip();
  social.archive(meme);
  const before = one('SELECT COUNT(*) n FROM productions').n;
  assert.match(await post(`/footage/${other}/make`, { account: String(meme) }), /err=That account is not in use any more/);
  assert.equal(one('SELECT COUNT(*) n FROM productions').n, before);
  social.restore(meme);
  for (let i = 0; i < 100 && ['writing', 'running'].includes(production.get(pid).status); i++) await new Promise(r => setTimeout(r, 50));
});

test('"Make it now" in the chat takes the account too; the card counts today\'s posts on it', async () => {
  const id = Number(run(`INSERT INTO radar_items (brand_id, url, platform, why) VALUES (1, 'https://www.tiktok.com/@a/video/7777', 'tiktok', 'x')`).lastInsertRowid);
  await jobs.analyzeRadar(id);
  const mid = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan, needs, mode) VALUES (1, ?, 'assistant', 'Here it is.', ?, '[]', 'demo')`, id,
    JSON.stringify({ title: 'Same clip, our words', route: 'original', beats: [{ t: '0-4s', role: 'hook', ours: 'x', on_screen: 'our words' }] })).lastInsertRowid);
  production.setOriginalSource(async () => { throw new Error('no download in tests'); });
  const page = await get(`/radar/${id}`);
  assert.match(page, new RegExp(`action="/radar/${id}/chat/${mid}/make"><label>For the account <select name="account">`));
  assert.match(await post(`/radar/${id}/chat/${mid}/make`, { account: String(meme), branding: '' }), /ok=Making it now for Meme: it shows under the message in a minute\./, 'the toast names the account chosen');
  const p = production.forItem(id)[0];
  assert.deepEqual([p.account_id, p.branding, p.look], [meme, 'light', 'tiktok-classic'], 'Meme\'s start: Light, by hand');
  for (let i = 0; i < 100 && ['writing', 'running'].includes(production.get(p.id).status); i++) await new Promise(r => setTimeout(r, 50));
  // A post marked today on Meme: its card says 1 today.
  run(`INSERT INTO manual_posts (brand_id, production_id, platform, url, posted_at, account_id) VALUES (1, ?, 'tiktok', 'https://www.tiktok.com/@meme.feed/photo/1', CURRENT_TIMESTAMP, ?)`, p.id, meme);
  assert.match(await get('/to-post/accounts'), /<dt>How often<\/dt><dd>3 a day · 1 posted today<\/dd>/);
});

test('the plan card example: the kit audience when there is one, else a neutral line', async () => {
  const audience = () => plans.FIELDS.find(f => f.key === 'audience').placeholder;
  assert.equal(audience(), 'e.g. who they are, their age, when they watch', 'brand 1 has no audience in its kit');
  const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
  assert.equal(await withTestBrand(() => audience()), 'e.g. People with a small garden');
});
