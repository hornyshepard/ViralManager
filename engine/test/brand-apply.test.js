// scripts/brand-apply.js: applies the approved Brand brain proposals (system/BRAND-BRAIN-PROPOSAL.json or .md) to a
// rulebook, like the Brand brain's Save. Runs on a temporary database that mirrors the rows the proposal was written for.
import './as-feedme.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-apply-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });
const { one, all, run, snapshotBrand, brandVersion } = await import('../lib/db.js');
(await import('./people.js')).formerSeed();   // the two people the code seeded before PR4
const ba = await import('../scripts/brand-apply.js');

const DB = path.join(dir, 'engine.db');
const JSON_FILE = ba.DEFAULT_FROM;
const MD_FILE = JSON_FILE.replace(/\.json$/, '.md');
const proposals = ba.loadProposals(JSON_FILE);
const byId = Object.fromEntries(proposals.map(p => [p.id, p]));
const STATUS_NOW = Object.fromEntries(JSON.parse(fs.readFileSync(JSON_FILE, 'utf8')).rows.map(r => [r.id, r.status_now]));
const FIXED = [
  [12, 'Red line', 'No footage or audio from other creators. We keep the mechanism and remake it original.'],
  [16, 'Final test', 'Would you send this to your group chat without feeling used by a brand?'],
];

const plain = rows => rows.map(r => ({ ...r }));
const rules = () => plain(all('SELECT id, section, rule, yes_example, no_example, status FROM brand_rules ORDER BY id'));
const rule = id => one('SELECT * FROM brand_rules WHERE id = ?', id);
const backups = () => (fs.existsSync(path.join(dir, 'backups')) ? fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('engine-before-brand-apply-')) : []);
const cli = (...a) => execFileSync(process.execPath, ['scripts/brand-apply.js', ...a], { cwd: ENGINE, encoding: 'utf8', stdio: 'pipe' });

// The rulebook as it was when the proposal was written (version 7), plus two "fixed" rows it must never touch.
beforeEach(() => {
  run('DELETE FROM brand_rules');
  proposals.forEach((p, i) => run('INSERT INTO brand_rules (brand_id, id, position, section, rule, yes_example, no_example, status) VALUES (1, ?, ?, ?, ?, ?, ?, ?)',
    p.id, i, p.section, p.current, '', '', STATUS_NOW[p.id]));
  for (const [id, section, text] of FIXED) run(`INSERT INTO brand_rules (brand_id, id, position, section, rule, status) VALUES (1, ?, ?, ?, ?, 'fixed')`, id, 100 + id, section, text);
  snapshotBrand(null);
  fs.rmSync(path.join(dir, 'backups'), { recursive: true, force: true });
});

test('the markdown and the JSON propose the same rows', () => {
  const md = ba.loadProposals(MD_FILE);
  assert.equal(md.length, proposals.length);
  for (const p of proposals) {
    const m = md.find(r => r.id === p.id);
    assert.ok(m, `row ${p.id} is in the markdown`);
    for (const k of ['section', 'rule', 'yes', 'no']) assert.equal(m[k] ?? null, p[k] ?? null, `row ${p.id}: ${k}`);
    if (p.rule != null) assert.equal(m.current, p.current, `row ${p.id}: current text`);
  }
});

test('every proposal has a YES and a NO, fits the Save limits and uses no long dashes', () => {
  for (const p of proposals) {
    assert.ok(p.yes.trim() && p.no.trim(), `row ${p.id} has both examples`);
    for (const k of ['rule', 'yes', 'no']) {
      if (p[k] == null) continue;
      assert.ok(p[k].length <= 2000, `row ${p.id}: ${k} fits`);
      assert.ok(!p[k].includes('—'), `row ${p.id}: ${k} has no long dash`);
    }
  }
  // The Offer and Audience rows are confirmed: only their examples are proposed.
  for (const p of proposals.filter(p => STATUS_NOW[p.id] === 'ok')) assert.equal(p.rule, null, `row ${p.id} keeps its text`);
});

test('without --db it refuses, and an id outside the proposal stops everything', () => {
  const before = rules(), v = brandVersion();
  assert.throws(() => cli('--approve', '4'), e => /--db/.test(e.stderr));
  assert.throws(() => cli('--db', DB, '--approve', '4'), e => /--brand <slug>/.test(e.stderr));
  assert.throws(() => cli('--db', DB, '--brand', 'feedme', '--approve', '4,999'), e => /Not in the proposal: 999/.test(e.stderr));
  assert.deepEqual(rules(), before);
  assert.equal(brandVersion(), v);
  assert.deepEqual(backups(), []);
});

test('a dry run prints the plan and changes nothing', () => {
  const before = rules(), v = brandVersion();
  const out = cli('--db', DB, '--brand', 'feedme', '--approve', '4', '--dry-run');
  assert.match(out, /#4 Voice: to confirm → ok, new text/);
  assert.match(out, /#26 Offer: proof: skipped, already "ok"/);
  assert.match(out, /Dry run: nothing was changed/);
  assert.deepEqual(rules(), before);
  assert.equal(brandVersion(), v);
  assert.deepEqual(backups(), []);
});

test('approved rows become ok, the rest "to confirm", and a new version is saved after a backup', () => {
  const v = brandVersion();
  const out = cli('--db', DB, '--brand', 'feedme', '--approve', '4,11,25', '--by', 'Dumitru');
  assert.match(out, new RegExp(`Saved as rulebook version ${v + 1}`));

  // Approved: new text, examples, "ok". The recurring format leaves "to create".
  for (const id of [4, 11]) {
    const r = rule(id);
    assert.equal(r.status, 'ok');
    assert.equal(r.rule, byId[id].rule);
    assert.equal(r.yes_example, byId[id].yes);
    assert.equal(r.no_example, byId[id].no);
  }
  // Not approved: the text and examples go in, the status is "to confirm".
  assert.equal(rule(1).status, 'to confirm');
  assert.equal(rule(1).rule, byId[1].rule);
  assert.equal(rule(1).no_example, byId[1].no);
  // An "ok" row: approved, so only its examples change; not approved, untouched.
  assert.equal(rule(25).status, 'ok');
  assert.equal(rule(25).rule, byId[25].current);
  assert.equal(rule(25).yes_example, byId[25].yes);
  assert.equal(rule(26).yes_example, '');
  assert.equal(rule(26).status, 'ok');
  // "fixed" rows are never touched.
  for (const [id, , text] of FIXED) assert.deepEqual([rule(id).rule, rule(id).status, rule(id).yes_example], [text, 'fixed', '']);

  // The version reads like the Save route's (db.snapshotBrand), under Dumitru's name.
  const ver = one('SELECT * FROM brand_versions WHERE id = ?', brandVersion());
  assert.equal(ver.id, v + 1);
  assert.equal(ver.created_by, one(`SELECT id FROM users WHERE name = 'Dumitru'`).id);
  assert.deepEqual(JSON.parse(ver.snapshot), plain(all('SELECT section, rule, yes_example, no_example, status FROM brand_rules ORDER BY position')));

  // The backup holds the rulebook from before.
  const [file] = backups();
  assert.ok(file, 'a backup was made');
  const old = new DatabaseSync(path.join(dir, 'backups', file), { readOnly: true });
  assert.deepEqual({ ...old.prepare('SELECT rule, status FROM brand_rules WHERE id = 4').get() }, { rule: byId[4].current, status: 'to confirm' });
  assert.equal(old.prepare('SELECT MAX(id) AS v FROM brand_versions').get().v, v);
  old.close();
});

test('a row edited in the Brand brain after the proposal is skipped, unless --force', () => {
  run('UPDATE brand_rules SET rule = ? WHERE id = 2', 'Edited by hand on 6 Oct.');
  const res = ba.apply(DB, proposals, { brand: 'feedme', approve: [] });
  assert.match(res.steps.find(s => s.id === 2).skip, /changed after the proposal/);
  assert.equal(rule(2).rule, 'Edited by hand on 6 Oct.');
  assert.equal(rule(1).rule, byId[1].rule);
  ba.apply(DB, proposals, { brand: 'feedme', approve: ['2'], force: true });
  assert.equal(rule(2).rule, byId[2].rule);
  assert.equal(rule(2).status, 'ok');
});

test('the markdown applies the same as the JSON, and "all" approves every row', () => {
  ba.apply(DB, ba.loadProposals(MD_FILE), { brand: 'feedme', approve: ['all'] });
  const fromMd = rules();
  run('DELETE FROM brand_rules');
  proposals.forEach((p, i) => run('INSERT INTO brand_rules (brand_id, id, position, section, rule, yes_example, no_example, status) VALUES (1, ?, ?, ?, ?, ?, ?, ?)',
    p.id, i, p.section, p.current, '', '', STATUS_NOW[p.id]));
  for (const [id, section, text] of FIXED) run(`INSERT INTO brand_rules (brand_id, id, position, section, rule, status) VALUES (1, ?, ?, ?, ?, 'fixed')`, id, 100 + id, section, text);
  ba.apply(DB, proposals, { brand: 'feedme', approve: ['all'] });
  assert.deepEqual(rules(), fromMd);
  assert.ok(proposals.every(p => rule(p.id).status === 'ok'));
});
