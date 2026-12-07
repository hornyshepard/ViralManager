// Phase 3, PR F (lib/stages.js, lib/stage-handoff.js): the stages fit any brand (SMS optional, a waitlist or a lead form
// as the sale, partners in research, the voice in Look, a stage the owner marks not needed), a yes to Vetto's own version
// names the version the person saw, and an approved stage hands off: Look's colours and fonts to the kit (a font Vetto has
// no file for is asked for), Profile's chosen segment to the prompts, Content's batches to the Board, linked by code.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-handoff-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const stages = await import('../lib/stages.js');
const social = await import('../lib/social-accounts.js');
const board = await import('../lib/board.js');
const { brandCtx } = await import('../lib/brand-kit-store.js');
const { SYSTEM } = await import('../lib/prompts/shared.js');

const KEY = 'handoff-test-key-1';
let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', KEY);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, { method = 'GET', body } = {}) => {
  const r = await fetch(`${base}/api/v1${p}`, { method, redirect: 'manual',
    headers: { authorization: `Bearer ${KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json()) };
};

test('the stages fit any brand: no SMS, a waitlist or a lead form, partners, the voice', () => {
  assert.deepEqual(stages.missing('system', { funnel: [{ stage: 'TOFU', next_step: 'DM us' }], tools: { email: 'Brevo' }, plan: [{ who: 'Ana', does: 'posts', how_often: 'daily' }] }), [],
    'a brand with no SMS lacks nothing');
  assert.ok(stages.missing('system', { funnel: [{ stage: 'TOFU', next_step: 'x' }], tools: { email: 'none' }, plan: [{}] }).some(m => /email is none/.test(m)));
  const place = kind => ({ places: [{ kind, url: 'https://b2b.example/demo', counts: 'a lead with a work email', link_code: 'lead1', checked: { ok: true } }] });
  assert.deepEqual(stages.missing('sale', place('lead_form')), []);
  assert.deepEqual(stages.missing('sale', place('waitlist')), []);
  assert.ok(stages.missing('sale', place('kiosk')).length, 'a kind outside the list is still flagged');
  const research = { scope: ['partners'], why_scope: 'An affiliate test', findings: { partners: [{ text: 'Pays 8%', source: 'https://p.example/terms' }] } };
  assert.ok(stages.missing('research', research).some(m => m.startsWith('partners:')));
  assert.deepEqual(stages.missing('research', { ...research, partners: [{ name: 'Partner A', url: 'https://p.example', terms: '8% per sale' }] }), []);
  assert.ok(stages.missing('look', { source: 'none', designer_needs: ['a logo'] }).some(m => m.startsWith('voice.tone')));
  assert.deepEqual(stages.missing('look', { source: 'none', designer_needs: ['a logo'], voice: { tone: 'Warm, short, Portuguese' } }), []);
  const { method } = { method: stages.method('look') };
  assert.match(method.shape, /voice/);
  assert.match(stages.method('research').shape, /partners/);
});

test('a stage the owner marks not needed is skipped, says why, and comes back when a version is saved', async () => {
  assert.throws(() => stages.decide('sale', { verdict: 'skipped', reason: 'No shop', role: 'editor' }, 1), /Only the brand's owner/);
  let r = await api('/stages/sale/decide', { method: 'POST', body: { verdict: 'skipped' } });
  assert.equal(r.status, 400);
  assert.match(r.error, /why/);
  r = await api('/stages/sale/decide', { method: 'POST', body: { verdict: 'skipped', reason: 'B2B: the sale is a call, not a page', words: 'Nu avem nevoie' } });
  assert.equal(r.decided.status, 'skipped');
  assert.equal(r.decided.words, 'Nu avem nevoie');
  let o = await api('/stages');
  const sale = o.stages.find(s => s.stage === 'sale');
  assert.equal(sale.status, 'skipped');
  assert.deepEqual(sale.missing, []);
  assert.equal(sale.skipped_why, 'B2B: the sale is a call, not a page');
  // a later stage is not warned about a skipped one
  const saved = await api('/stages/look', { method: 'POST', body: { summary: 'x', body: { source: 'none', designer_needs: ['a logo'], voice: { tone: 'Plain' } } } });
  assert.ok(!saved.not_approved_above.includes('Point of sale'));
  // approving a skipped version is refused; a new version brings the stage back
  r = await api('/stages/sale/decide', { method: 'POST', body: { verdict: 'approved', version: r.decided.version } });
  assert.equal(r.status, 409);
  await api('/stages/sale', { method: 'POST', body: { summary: 'A lead form after all', body: { places: [] } } });
  o = await api('/stages');
  assert.equal(o.stages.find(s => s.stage === 'sale').status, 'proposed');
  assert.deepEqual((await api('/stages/sale')).history.map(v => v.status), ['proposed', 'skipped']);
});

test('a yes to a version Vetto wrote names the version the person saw', async () => {
  stages.save('goals', { summary: 'Vetto: 30 orders a week', body: { primary: { what: 'Orders', metric: 'orders a week', baseline: 'unknown', target: 30, by: '2027-03-01' }, secondary: [],
    recommendations: [{ text: 'Post the menu daily', serves: 'primary' }] } }, null, { author: 'vetto', vetto: { recommendations: [] } });
  const v = stages.latest('goals').version;
  let r = await api('/stages/goals/decide', { method: 'POST', body: { verdict: 'approved', words: 'Da' } });
  assert.equal(r.status, 409);
  assert.match(r.error, new RegExp(`version ${v}`));
  assert.equal(stages.latest('goals').status, 'proposed');
  // a veto needs no version: a no is never blind
  r = await api('/stages/goals/decide', { method: 'POST', body: { verdict: 'approved', version: v, words: 'Da, aprob v' + v } });
  assert.equal(r.decided.status, 'approved');
});

test('Look approved: the colours and fonts reach the kit, a missing font file is asked for, the old look is archived', async () => {
  const before = brandCtx().look;
  await api('/stages/look', { method: 'POST', body: { summary: 'Found on the site', body: { source: 'found', from: [{ kind: 'website', ref: 'https://cafe.example' }],
    colours: [{ hex: '#1a1a1a', role: 'text' }, { hex: '#F4EBDD', role: 'background', name: 'cream' }, { hex: '#d9480f', role: 'CTA', name: 'burnt orange' }, { hex: 'orange', role: 'bad' }],
    fonts: [{ name: 'Lilita One', use: 'display' }, { name: 'Onest', use: 'reading' }, { name: 'Gotham Rounded', use: 'reading bold' }],
    voice: { tone: 'Warm and short', says: ['bica'], never: ['delicious'] } } } });
  const v = stages.latest('look').version;
  const r = await api('/stages/look/decide', { method: 'POST', body: { verdict: 'approved', version: v } });
  assert.equal(r.decided.status, 'approved');
  const h = r.handed_off;
  assert.equal(h.kit, 'look');
  assert.equal(h.colours, 3, 'a colour without a hex is left out');
  assert.deepEqual(h.fonts.sort(), ['display', 'reading']);
  assert.equal(h.fonts_needed.length, 1);
  assert.equal(h.fonts_needed[0].family, 'Gotham Rounded');
  assert.match(h.fonts_needed[0].ask, /Upload/);
  const look = brandCtx().look;
  assert.deepEqual(look.colours.map(c => [c.hex, c.role]), [['#1A1A1A', 'structure'], ['#F4EBDD', 'ground'], ['#D9480F', 'impulse']]);
  assert.equal(look.fonts.display.file, 'LilitaOne-Regular.ttf');
  assert.equal(look.fonts.reading.family, 'Onest');
  const archived = JSON.parse(one('SELECT value FROM brand_settings WHERE brand_id = 1 AND key = ?', `archive:kit:look:v${v}`).value);
  assert.deepEqual(archived.colours, JSON.parse(JSON.stringify(before.colours)), 'the look it replaced is kept');
  assert.ok(h.voice, 'the voice is handled: added, or the rulebook\'s kept');
});

test('Profile approved: the chosen segment reaches the prompts', async () => {
  assert.doesNotMatch(SYSTEM(brandCtx()), /The test aims at one segment/, 'no chosen segment, no line');
  const body = { product: 'Coffee and pastries', segments: [{ name: 'Remote workers', who: 'people who work from cafés', pain: 'no table with a plug' },
    { name: 'Tourists', who: 'visitors near the river', pain: 'tourist traps' }], positioning: 'p', message: 'm', ideas: ['i'], based_on: ['scan'] };
  let s = await api('/stages/profile', { method: 'POST', body: { summary: 'Two segments', body } });
  assert.ok(s.missing.some(m => m.startsWith('chosen_segment')), 'two segments: say which one the test aims at');
  s = await api('/stages/profile', { method: 'POST', body: { summary: 'Remote workers', body: { ...body, chosen_segment: 'Remote workers' } } });
  assert.deepEqual(s.missing, []);
  const r = await api('/stages/profile/decide', { method: 'POST', body: { verdict: 'approved', version: s.saved.version } });
  assert.deepEqual(r.handed_off, { kit: 'audience', focus: 'Remote workers' });
  const ctx = brandCtx();
  assert.match(ctx.audience.focus, /^Remote workers: people who work from cafés; what hurts: no table with a plug/);
  assert.match(SYSTEM(ctx), /The test aims at one segment, picked by the team: Remote workers/);
});

test('Content approved: each batch becomes a batch on the Board of its account, linked by code, once', async () => {
  const acc = social.add({ name: 'Café Test', platform: 'instagram', handle: 'cafe_test_pr_f' }, 1);
  const body = { batches: [
    { name: 'Morning bica', funnel: 'TOFU', origin: 'vetto', channel: 'Instagram', account: '@cafe_test_pr_f', angle: 'Fun', from: '2027-01-05', mode: 'paid', budget_usd: 50, promo_days: 5, code: 'bica1',
      units: [{ what: 'The first pour', format: 'reel', hook: 'Lisbon wakes up here' }, { what: 'Menu', format: 'carousel' }] },
    { name: 'Lunch deal', funnel: 'retention', origin: 'team', channel: 'Instagram', from: '2027-01-08', mode: 'organic', units: [{ what: 'The plate' }] },
    { name: 'LinkedIn note', funnel: 'MOFU', origin: 'team', channel: 'LinkedIn', from: '2027-01-08', mode: 'organic', units: [{ what: 'A post' }] },
  ] };
  const s = await api('/stages/content', { method: 'POST', body: { summary: 'Three batches', body } });
  const r = await api('/stages/content/decide', { method: 'POST', body: { verdict: 'approved', version: s.saved.version } });
  const b = r.handed_off.board;
  assert.deepEqual(b.made.map(x => x.name), ['Morning bica', 'Lunch deal']);
  assert.equal(b.skipped.length, 1);
  assert.match(b.skipped[0], /LinkedIn note: no LinkedIn account/);
  const batch = board.get(b.made[0].batch_id);
  assert.equal(batch.account_id, acc);
  assert.equal(batch.code, 'bica1');
  assert.equal(batch.level, 'TOFU');
  assert.equal(batch.angle, 'Fun');
  assert.deepEqual(batch.units.map(u => [u.format, u.status, u.plan_on]), [['short_video', 'scripted', '2027-01-05'], ['carousel', 'scripted', '2027-01-05']]);
  assert.equal(batch.units[0].script, 'Lisbon wakes up here\nThe first pour');
  assert.equal(board.get(b.made[1].batch_id).level, 'BOFU', 'retention sits at the bottom of the board');
  // approving a new version of the same plan adds no copy
  const s2 = await api('/stages/content', { method: 'POST', body: { summary: 'Same, again', body } });
  const r2 = await api('/stages/content/decide', { method: 'POST', body: { verdict: 'approved', version: s2.saved.version } });
  assert.deepEqual(r2.handed_off.board.made, []);
  assert.equal(r2.handed_off.board.already_there.length, 2);
});
