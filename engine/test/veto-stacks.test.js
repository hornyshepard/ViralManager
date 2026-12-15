// What you vetoed (Core's Brand brain, round 15 "D", 2 Nov 2026): every no with a why, stacked by its reason, the
// tallest first, at most 5 columns of up to 3 things; from 3 nos for one reason a "Learned" card that is a proposal
// only, made a precedent by Dumitru's yes, once. Nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-vetoes-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { run, one, all } = await import('../lib/db.js');
const taste = await import('../lib/taste.js');

let server, base, admin, editor;
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return r.headers.get('set-cookie').split(';')[0];
};
const get = async (u, cookie) => (await fetch(base + u, { redirect: 'manual', headers: { cookie, accept: 'text/html' } })).text();
const post = (u, cookie, body) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const vetoes = t => t.match(/<section class="bb-learning vt" id="vetoes">[\s\S]*?<\/section>/)[0];
const cols = s => [...s.matchAll(/<li class="vt-col( top)?">([\s\S]*?)<\/li>\s*(?=<li class="vt-col|<\/ol>)/g)].map(m => ({
  top: Boolean(m[1]),
  items: [...m[2].matchAll(/<li class="vt-item">([^<]*)<\/li>/g)].map(x => x[1]),
  n: Number(m[2].match(/<b class="vt-n">(\d+)<\/b>/)[1]),
  why: m[2].match(/<span class="vt-why">([^<]*)<\/span>/)[1],
}));
const no = (what, reason, verdict = 'no') => run(`INSERT INTO taste_reasons (brand_id, kind, what, reason, verdict) VALUES (1, 'remix', ?, ?, ?)`, what, reason, verdict);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login(1);  // Dumitru
  editor = await login(2); // Alina
  (await import('../lib/db.js')).run("UPDATE memberships SET role = 'viewer' WHERE user_id = 2");   // Alina reads: owners and editors edit the Brain now (Dec 2026), a viewer reads only
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('with no vetoes with a why, an honest empty state', async () => {
  no('A bare no', ''); // a no with no why stays out
  const s = vetoes(await get('/brand', admin));
  assert.match(s, /<h3>What you vetoed<\/h3>/);
  assert.match(s, /Nothing vetoed yet\. Every no you give, with a why, lands here\./);
  assert.doesNotMatch(s, /vt-col/);
});

test('two nos for one reason: a stack, no proposal yet', async () => {
  no('Hook one', 'Too salesy');
  no('Hook two', 'too salesy  ');
  const s = vetoes(await get('/brand', admin));
  assert.deepEqual(cols(s).map(c => [c.n, c.why]), [[2, 'too salesy']]);
  assert.doesNotMatch(s, /Learned · from the tallest stack/);
});

test('grouped by reason (case and spaces aside), the tallest first, at most 5 columns of up to 3 things', async () => {
  no('Hook three', ' TOO SALESY');
  no('Hook four', 'Too salesy');
  for (const w of ['Meme A', 'Meme B', 'Meme C']) no(w, 'Not food');
  for (const w of ['Ad A', 'Ad B']) no(w, 'Off brand');
  no('Edit only', 'Off brand', 'edit'); // not a no
  no('[demo] thing', 'Off brand');      // demo never counts
  for (const r of ['Too long', 'Wrong account', 'Old trend']) no(`x ${r}`, r);
  const c = cols(vetoes(await get('/brand', admin)));
  assert.equal(c.length, 5);
  assert.deepEqual(c.slice(0, 3).map(x => [x.n, x.why.toLowerCase()]), [[4, 'too salesy'], [3, 'not food'], [2, 'off brand']]);
  assert.deepEqual(c.map(x => x.top), [true, false, false, false, false]);
  assert.deepEqual(c[0].items, ['Hook four', 'Hook three', 'Hook two'], 'the newest 3, the newest at the bottom of the stack');
  assert.deepEqual(c.slice(3).map(x => x.why), ['Old trend', 'Wrong account'], 'equal stacks: the newest first');
  assert.ok(c.every(x => x.items.length <= 3));
  assert.deepEqual(c[2].items, ['Ad B', 'Ad A']);
  assert.equal(c[0].why, 'Too salesy', "a reason's newest spelling names it");
});

test('3 or more nos: a proposal card; Dumitru says yes once, Alina reads it', async () => {
  const t = await get('/brand', admin);
  const s = vetoes(t);
  assert.match(s, /Learned · from the tallest stack/);
  assert.match(s, /Vetto stops proposing what the team said no to because &quot;Too salesy&quot; \(4 nos\)/);
  assert.match(s, /<form method="post" action="\/brand\/vetoes\/learn"><input type="hidden" name="reason" value="too salesy">/);
  const a = vetoes(await get('/brand', editor));
  assert.match(a, /A proposal: say yes in the Brand brain\./);
  assert.doesNotMatch(a, /vetoes\/learn/);
  assert.equal((await post('/brand/vetoes/learn', editor, { reason: 'too salesy' })).status, 403);
  // Nothing was written by showing it.
  assert.equal(one(`SELECT COUNT(*) AS n FROM brand_proposals WHERE source = 'learned from your vetoes'`).n, 0);

  const r = await post('/brand/vetoes/learn', admin, { reason: 'too salesy' });
  assert.equal(r.status, 302);
  assert.match(decodeURIComponent(r.headers.get('location')), /ok=Learned/);
  const rule = one(`SELECT * FROM brand_rules WHERE section = 'Red line: Too salesy'`);
  assert.equal(rule.status, 'to confirm', 'an experiment, not a strong rule');
  assert.match(rule.no_example, /Hook four/);
  assert.equal(all(`SELECT status FROM brand_proposals WHERE source = 'learned from your vetoes'`).map(p => p.status).join(), 'used');

  // Once only: the card goes, and a second yes is refused.
  assert.doesNotMatch(vetoes(await get('/brand', admin)), /Learned · from the tallest stack/);
  const again = await post('/brand/vetoes/learn', admin, { reason: 'too salesy' });
  assert.match(decodeURIComponent(again.headers.get('location')), /err=Vetto already proposed this one/);
  assert.equal(all(`SELECT id FROM brand_rules WHERE section = 'Red line: Too salesy'`).length, 1);
});

test('stacks() in the library: the same grouping', () => {
  const s = taste.stacks();
  assert.deepEqual(s.map(x => x.n), [4, 3, 2, 1, 1]);
  assert.equal(s[0].key, 'too salesy');
});
