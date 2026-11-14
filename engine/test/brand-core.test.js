// Core per brand (multi-brand plan, PR1b): the Brand brain, its versions and proposals, the precedents and their
// evidence, the taste log and the overrides belong to one brand. A second brand starts empty, never reads FeedMe's rows,
// cannot reach one by its id, and what it writes is its own. Through the library (inside withBrand) and through /b/<slug>/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-core-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const db = await import('../lib/db.js');
const { withBrand } = await import('../lib/brand-context.js');
const { FEEDME_BRAND_ID: F } = await import('../lib/brand.js');
const proposals = await import('../lib/proposals.js');
const precedents = await import('../lib/precedents.js');
const taste = await import('../lib/taste.js');
const overrides = await import('../lib/overrides.js');

const { one, all, run } = db;
let server, base, T, cookie;
const fm = {};
const asF = fn => withBrand(F, fn);
const asT = fn => withBrand(T, fn);

before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  T = Number(run(`INSERT INTO brands (slug, name, onboarded_at) VALUES ('testbrand', 'Test Brand', CURRENT_TIMESTAMP)`).lastInsertRowid);
  // An admin of the test brand only (requireAdmin still reads users.role until PR4).
  const uid = Number(run(`INSERT INTO users (name, role, api_token, onboarded_at) VALUES ('Ola', 'admin', 'tok-ola', CURRENT_TIMESTAMP)`).lastInsertRowid);
  run(`INSERT INTO memberships (user_id, brand_id, role, api_token) VALUES (?, ?, 'owner', 'm-ola')`, uid, T);
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  cookie = r.headers.get('set-cookie').split(';')[0];
  // FeedMe's rows, one of each.
  asF(() => {
    fm.rule = one(`SELECT * FROM brand_rules WHERE brand_id = ? AND section = 'Final test'`, F);
    fm.proposal = proposals.propose({ ruleId: fm.rule.id, text: 'FeedMe only text', source: 'test' });
    fm.precedent = precedents.propose({ kind: 'format', value: 'skit', description: 'FeedMe skit' }).id;
    fm.taste = taste.record({ kind: 'brand_proposal', refId: 1, reason: 'too loud for FeedMe', what: 'a FeedMe thing' });
    fm.override = overrides.recordOverride({ kind: 'static_draw', refId: 7, note: 'FeedMe went ahead' });
    fm.version = db.brandVersion();
  });
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a new brand starts empty: no rulebook, no version, no proposal, precedent, taste or override of FeedMe', () => asT(() => {
  assert.equal(db.brandText(), '');
  assert.deepEqual(db.brandSections(), []);
  assert.equal(db.brandVersion(), null);
  assert.deepEqual(proposals.pending(), []);
  assert.equal(proposals.auditLoaded(), false);
  assert.deepEqual(precedents.entries(), []);
  assert.deepEqual(precedents.evidenceFor('format').values, []);
  assert.deepEqual(taste.recent(), []);
  assert.deepEqual(taste.chips(), []);
  assert.deepEqual(taste.stacks(), []);
  assert.deepEqual(overrides.recent(), []);
  assert.deepEqual(overrides.overridesOf('static_draw', 7), []);
  assert.match(asF(() => db.brandText()), /group chat/, 'FeedMe keeps its own');
}));

test("FeedMe's ids do not reach FeedMe's rows from another brand", () => asT(() => {
  assert.equal(proposals.get(fm.proposal), undefined);
  assert.throws(() => proposals.use(fm.proposal), /does not exist/);
  assert.throws(() => proposals.dismiss(fm.proposal), /does not exist/);
  assert.throws(() => proposals.propose({ ruleId: fm.rule.id, text: 'x', source: 'test' }), /does not exist/);
  assert.throws(() => proposals.setSummary(fm.rule.id, 'short'), /does not exist/);
  assert.throws(() => precedents.setStrength(fm.precedent, 'strong'), /does not exist/);
  assert.equal(taste.get(fm.taste), null);
  assert.equal(taste.explain(fm.taste, 'why'), false);
  assert.equal(taste.withdraw('brand_proposal', 1), false);
  assert.equal(overrides.last('static_draw', 7), undefined);
  // Nothing of FeedMe's moved.
  asF(() => {
    assert.equal(proposals.get(fm.proposal).status, 'pending');
    assert.equal(one('SELECT strength FROM precedents WHERE id = ?', fm.precedent).strength, 'open');
    assert.equal(taste.get(fm.taste).reason, 'too loud for FeedMe');
  });
}));

test('what a brand writes is its own: rules, versions, proposals, precedents (same kind and value), taste, overrides', () => {
  asT(() => {
    run(`INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (?, 0, 'Voice', 'Short and dry.', '', '', 'ok')`, T);
    const v = db.snapshotBrand(null);
    assert.equal(db.brandVersion(), v);
    assert.match(db.brandText(), /Voice: Short and dry\./);
    const rule = one(`SELECT id FROM brand_rules WHERE brand_id = ? AND section = 'Voice'`, T).id;
    const p = proposals.propose({ ruleId: rule, text: 'Shorter.', source: 'test' });
    assert.deepEqual(proposals.pending().map(x => x.id), [p]);
    assert.equal(proposals.use(p).ruleId, rule);
    const mine = precedents.propose({ kind: 'format', value: 'skit', description: 'Test skit' });
    assert.equal(mine.added, true, 'the same kind and value is a new precedent in another brand');
    assert.notEqual(mine.id, fm.precedent);
    const t = taste.record({ kind: 'brand_proposal', refId: 1, reason: 'too quiet' });
    assert.deepEqual(taste.recent().map(r => r.id), [t]);
    overrides.recordOverride({ kind: 'static_draw', refId: 7, note: 'Test went ahead' });
    assert.deepEqual(overrides.overridesOf('static_draw', 7).map(o => o.note), ['Test went ahead']);
  });
  for (const table of ['brand_rules', 'brand_versions', 'brand_proposals', 'precedents', 'taste_reasons', 'overrides']) {
    assert.ok(one(`SELECT COUNT(*) AS n FROM ${table} WHERE brand_id = ?`, T).n > 0, `${table}: the test brand's rows`);
  }
  asF(() => {
    assert.equal(db.brandVersion(), fm.version, "FeedMe's version did not move");
    assert.doesNotMatch(db.brandText(), /Short and dry/);
    assert.deepEqual(taste.recent().map(r => r.reason), ['too loud for FeedMe']);
    assert.deepEqual(overrides.overridesOf('static_draw', 7).map(o => o.note), ['FeedMe went ahead']);
    assert.equal(precedents.evidenceFor('format').values.length, 0, 'no evidence was written on either');
  });
});

test("/b/testbrand/brand: shows only the test brand's Brand brain; a form naming FeedMe's rows changes nothing", async () => {
  const page = await (await fetch(`${base}/b/testbrand/brand`, { headers: { cookie } })).text();
  assert.match(page, /<h3>Voice<\/h3>/);
  assert.match(page, /Shorter\./, 'its Voice entry, as its proposal changed it');
  assert.doesNotMatch(page, /group chat without feeling used/);
  assert.doesNotMatch(page, /FeedMe only text/);
  const post = (p, body) => fetch(`${base}/b/testbrand${p}`, { method: 'POST', redirect: 'manual',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  assert.equal((await post(`/brand/rules/${fm.rule.id}/strength`, { status: 'did not work' })).status, 404);
  // A proposal that is not there is answered with a message on the page: FeedMe's gets the same answer as none at all.
  const answer = async id => { const r = await post(`/brand/proposals/${id}`, { do: 'use' }); return [r.status, r.headers.get('location')]; };
  assert.deepEqual(await answer(fm.proposal), await answer(999999));
  await post('/brand', { [`section_${fm.rule.id}`]: 'Taken', [`rule_${fm.rule.id}`]: 'Overwritten', [`status_${fm.rule.id}`]: 'ok' });
  const after = one('SELECT * FROM brand_rules WHERE id = ?', fm.rule.id);
  assert.deepEqual([after.section, after.rule, after.status], [fm.rule.section, fm.rule.rule, fm.rule.status]);
  assert.equal(asF(() => proposals.get(fm.proposal)).status, 'pending');
});

test('a brand table made while empty gets brand_id, its index and the trigger at once (lib/brand-migrate.js)', () => {
  const cols = all('PRAGMA table_info(taste_reasons)').map(c => c.name);
  assert.ok(cols.includes('brand_id'));
  assert.ok(one(`SELECT 1 AS x FROM sqlite_master WHERE type = 'trigger' AND name = 'taste_reasons_brand_required'`));
  assert.ok(one(`SELECT 1 AS x FROM sqlite_master WHERE type = 'index' AND name = 'taste_reasons_brand'`));
  assert.equal(one('SELECT COUNT(*) AS n FROM brand_rules WHERE brand_id IS NULL').n, 0);
});
