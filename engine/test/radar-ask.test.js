// Saving to Radar spends nothing (10 Dec 2026, Dumitru: "Da, repară"). The Café Bica proof on staging saved a TikTok from
// the talk and its analysis started by itself: $0.13, against an estimate of $0.08, with no yes. Now:
//   1. a save from the talk, the Radar form's "Save only", a trend or the Shortcut (outside the standing yes) starts no
//      analysis and records no cost; the analysis waits as 'ask' with its estimate, and starts on the person's yes
//      (the button with the estimate on it, or vetto_read_post with their words, kept in the decision log);
//   2. the estimate follows the model the router gives the analysis and the size of the calls really made;
//   3. "Still missing" items carry no full stop of their own (they are joined with commas);
//   4. the save's note is the reason only, not the whole message with its links.
// Claude is simulated (only Anthropic's address is stubbed): nothing here is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-radar-ask-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
  EMAIL_API_KEY: '', ANTHROPIC_API_KEY: 'sk-test', OPENROUTER_API_KEY: '', CLAUDE_RETRY_MS: '5' });

const realFetch = globalThis.fetch;
let answer = {};
const analysed = [];   // the analysis calls made, by the prompt they carried
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.anthropic.com')) {
    const body = JSON.parse(opts.body);
    const content = body.messages[0].content;
    const text = typeof content === 'string' ? content : content.at(-1).text;
    if (!/talking with a person on the brand's Start page/.test(text)) { analysed.push(JSON.stringify(body)); return new Response('{}', { status: 500 }); }
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 5000, output_tokens: 300 } }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts);
  return new Response('not here', { status: 404 });
};

const { createApp } = await import('../server.js');
const { one, all, run, token } = await import('../lib/db.js');
const { modes } = await import('../lib/config.js');
const cost = await import('../lib/analysis-cost.js');
const models = await import('../lib/models.js');
const { withBrand } = await import('../lib/brand-context.js');

let server, base, key, cookie, was;
before(async () => {
  was = modes.claude;
  modes.claude = 'real';   // the estimate is a real one (demo mode prices nothing)
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  cookie = (await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => { modes.claude = was; server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const page = (p, body) => realFetch(`${base}${p}`, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie }, body });
const api = async (p, body) => {
  const r = await realFetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};
const saveOf = url => one('SELECT * FROM radar_items WHERE url = ? AND brand_id = 1', url);
// nothing spent on this save: no analysis call carried its link, no cost row names it
const untouched = url => { const s = saveOf(url); return !analysed.some(b => b.includes(url.split('/').pop())) && !one(`SELECT id FROM generations WHERE task = 'analysis' AND ref_id = ?`, s.id); };
const tick = () => new Promise(r => setTimeout(r, 50));
const usd = () => withBrand(1, () => cost.analysisUsd());

test('the estimate: the analysis model\'s price for a typical call, then for the calls really made', () => {
  const m = withBrand(1, () => cost.modelOf());
  const rate = models.MODELS[m].rate;
  const typical = Math.ceil((cost.TYPICAL.input * rate[0] + cost.TYPICAL.output * rate[1]) / 1e6 * 100 - 1e-9) / 100;
  assert.equal(usd(), typical);
  assert.ok(usd() >= 0.13, `about what the staging analysis cost ($0.13), never the old $0.08 (${usd()})`);
  for (let i = 0; i < 3; i++) run(`INSERT INTO generations (brand_id, task, model, input_tokens, output_tokens, cost_usd) VALUES (1, 'analysis', ?, 30000, 6000, 0)`, m);
  assert.equal(usd(), Math.ceil((30000 * rate[0] + 6000 * rate[1]) / 1e6 * 100 - 1e-9) / 100, 'from the size of the calls made');
  run(`DELETE FROM generations WHERE task = 'analysis'`);
  modes.claude = 'demo';
  try { assert.equal(usd(), 0, 'demo mode prices nothing'); } finally { modes.claude = 'real'; }
});

test('saving a link from the talk spends nothing; the save waits for a yes; its note is the reason only', async () => {
  const url = 'https://www.tiktok.com/@itsjulianmu/video/7430983833593367851';
  answer = { kind: 'ask', understood: 'You want 3 ranking videos.', say: 'A ranking needs a subject.', question: 'What should it rank?', options: ['Natas', 'Coffee'],
    missing: ['The TikTok (A2) is not read yet (inferred from your message only).', 'What the ranking should rank.'],
    attachments: [{ ref: 'A1', about: 'A nata ranking' }] };
  const r = await page('/flows/chat', new URLSearchParams({ ask: `Plan 3 short videos like this TikTok ${url} because I like the ranking format and the words` }));
  assert.equal(r.status, 302);
  await tick();
  const s = saveOf(url);
  assert.equal(s.source, 'talk');
  assert.equal(s.analysis_status, 'ask', 'not analysed by itself');
  assert.match(s.analysis_error, new RegExp(`costs about \\$${usd().toFixed(2)} and starts only after your yes`));
  assert.ok(untouched(url), 'no analysis call, no cost');
  // (b) the note is the reason, not the message with its links
  assert.equal(s.why, 'I like the ranking format and the words');
  // (a) the missing items, joined with commas, carry no full stop of their own
  const id = Number(one('SELECT MAX(id) AS id FROM talks WHERE brand_id = 1').id);
  const body = await page(`/flows/talk/${id}`).then(x => x.text());
  assert.match(body, /Still missing<\/b> The TikTok \(A2\) is not read yet \(inferred from your message only\), What the ranking should rank</);
  assert.doesNotMatch(body, /\)\., /);
  // the chip says the cost and offers the yes
  assert.match(body, new RegExp(`reading it costs about \\$${usd().toFixed(2)}, after your yes`));
  assert.match(body, new RegExp(`action="/flows/talk/${id}/attachments/A1/read"[^>]*><button[^>]*>Read it, about \\$${usd().toFixed(2)}<`));
  // the API says the same, with the estimate
  const listed = await api(`/talks/${id}/attachments`);
  assert.equal(listed.attachments[0].state, 'ask');
  assert.equal(listed.attachments[0].read_usd, usd());
  // the yes on the page: the analysis starts, and the yes is in the decision log
  const yes = await page(`/flows/talk/${id}/attachments/A1/read`, new URLSearchParams({}));
  assert.equal(yes.status, 302);
  assert.doesNotMatch(yes.headers.get('location'), /err=/);
  assert.notEqual(saveOf(url).analysis_status, 'ask');
  const d = one(`SELECT * FROM decision_log WHERE brand_id = 1 AND kind = 'radar_analysis' ORDER BY id DESC LIMIT 1`);
  assert.equal(d.about, 'spend');
  assert.equal(d.verdict, 'yes');
  assert.match(d.what, new RegExp(`Radar #${s.id}.*about \\$${usd().toFixed(2)}`));
});

test('the API: a post link saved free, the estimate said, read only on the person\'s words', async () => {
  const url = 'https://www.tiktok.com/@rival/video/7300000000000000999';
  const up = await api('/attachments', { url, note: 'for the hook' });
  assert.equal(up.ok, true);
  assert.equal(saveOf(url).analysis_status, 'ask');
  assert.match(up.vetto_says, new RegExp(`not read yet: saving spends nothing\\. Reading it \\(its analysis\\) costs about \\$${usd().toFixed(2)}`));
  assert.match(up.vetto_says, /only after the person's yes/);
  await tick();
  assert.ok(untouched(url), 'no analysis call, no cost');
  const read = await api(`/talks/${up.talk}/attachments/A1/read`, { words: 'Yes, read it' });
  assert.equal(read.ok, true);
  assert.equal(read.started, true);
  assert.equal(read.usd, usd());
  assert.match(read.vetto_says, /being read in Radar/);
  const d = one(`SELECT words, said_in FROM decision_log WHERE brand_id = 1 AND kind = 'radar_analysis' ORDER BY id DESC LIMIT 1`);
  assert.equal(d.words, 'Yes, read it');
  // a site is not a post
  const site = await api(`/talks/${up.talk}/attachments/A9/read`, { words: 'yes' });
  assert.equal(site.status, 404);
});

test('the Radar form: "Save only" spends nothing; "Save and read it" says its estimate and is the yes', async () => {
  const body = await page('/radar').then(x => x.text());
  assert.match(body, new RegExp(`<button name="read" value="0">Save only</button><button class="primary" name="read" value="1">Save and read it, about \\$${usd().toFixed(2)}</button>`));
  assert.match(body, /Save only spends nothing/);
  const only = 'https://www.tiktok.com/@a/video/7300000000000000111';
  const r = await page('/radar', new URLSearchParams({ url: only, read: '0' }));
  assert.match(decodeURIComponent(r.headers.get('location')), /Reading it costs about \$\d+\.\d\d: open it and tap Analyze/);
  await tick();
  assert.equal(saveOf(only).analysis_status, 'ask');
  assert.ok(untouched(only), 'no analysis call, no cost');
  const detail = await page(`/radar/${saveOf(only).id}`).then(x => x.text());
  assert.match(detail, new RegExp(`Analyze, about \\$${usd().toFixed(2)}`));
  // the yes
  const read = 'https://www.tiktok.com/@a/video/7300000000000000222';
  await page('/radar', new URLSearchParams({ url: read, read: '1' }));
  assert.notEqual(saveOf(read).analysis_status, 'ask', 'the press on the priced button starts it');
  // Analyze on the page of a save that waits
  await page(`/radar/${saveOf(only).id}/analyze`, new URLSearchParams({}));
  assert.notEqual(saveOf(only).analysis_status, 'ask');
});

test('a restart does not start a save that waits for its yes', async () => {
  const url = 'https://www.tiktok.com/@a/video/7300000000000000333';
  await page('/radar', new URLSearchParams({ url, read: '0' }));
  const jobs = await import('../lib/jobs.js');
  jobs.recoverInterrupted();
  await tick();
  assert.equal(saveOf(url).analysis_status, 'ask');
  assert.ok(untouched(url));
});
