// The team decides and always has a veto (Dumitru, 5 Oct 2026): the machine warns, it never forbids. The three red
// lines seeded as 'fixed' (other creators' footage, an AI person as a customer, the AI label) become cautions in a
// rulebook made before that day, once, and only where the team never edited them; a new rulebook version shows it.
// An override (lib/overrides.js) records who went past a warning, and when.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-cautions-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ANTHROPIC_API_KEY: '' });

// A rulebook as the seed wrote it before 5 Oct 2026, one red line edited by the team and one marked "ok".
const OLD = [
  ['Red line', 'No footage or audio from other creators. We keep the mechanism and remake it original.', 'fixed'],
  ['Red line', 'We never present an AI-generated person as a real customer.', 'fixed'],
  ['Red line', 'Realistic AI content gets the TikTok AI label.', 'fixed'],
  ['Red line', 'We laugh at situations, not at people.', 'to confirm'],
  ['Final test', 'Would you send this to your group chat without feeling used by a brand?', 'fixed'],
];
{
  const old = new DatabaseSync(path.join(dir, 'engine.db'));
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, role TEXT NOT NULL, api_token TEXT NOT NULL UNIQUE);
    CREATE TABLE brand_rules (id INTEGER PRIMARY KEY, position INTEGER NOT NULL, section TEXT NOT NULL, rule TEXT NOT NULL DEFAULT '',
      yes_example TEXT NOT NULL DEFAULT '', no_example TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '');
    CREATE TABLE brand_versions (id INTEGER PRIMARY KEY, snapshot TEXT NOT NULL, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO users (name, role, api_token) VALUES ('Dumitru', 'admin', 'a'), ('Alina', 'editor', 'b');`);
  const add = old.prepare('INSERT INTO brand_rules (position, section, rule, status) VALUES (?, ?, ?, ?)');
  OLD.forEach(([section, rule, status], i) => add.run(i, section, rule, status));
  add.run(10, 'Red line', 'We never present an AI-generated person as a real customer. Unless the team says so.', 'fixed');
  add.run(11, 'Red line', 'Realistic AI content gets the TikTok AI label.', 'ok');
  old.prepare('INSERT INTO brand_versions (snapshot) VALUES (?)').run('[]');
  old.close();
}

const db = await import('../lib/db.js');
const { recordOverride, overridesOf, byLine } = await import('../lib/overrides.js');

test('the seeded red lines become cautions, once, only where they are still as seeded', () => {
  const rules = db.all('SELECT position, section, rule, status FROM brand_rules ORDER BY position');
  const at = pos => rules.find(r => r.position === pos);
  assert.deepEqual([at(0).section, at(0).rule, at(0).status], ['Caution', 'Reusing another creator\'s footage or audio: check the rights first. The team decides.', 'to confirm']);
  assert.deepEqual([at(1).section, at(1).rule, at(1).status], ['Caution', 'An AI-generated person shown as a real customer can mislead viewers. The team decides.', 'to confirm']);
  assert.deepEqual([at(2).section, at(2).rule, at(2).status], ['Caution', 'TikTok asks for its AI label on realistic AI content. The team decides.', 'to confirm']);
  assert.deepEqual([at(3).section, at(3).status], ['Red line', 'to confirm'], 'the other red line stays');
  assert.equal(at(4).status, 'fixed', 'the final test stays');
  assert.deepEqual([at(10).section, at(10).status], ['Red line', 'fixed'], 'a row the team edited is left as it is');
  assert.deepEqual([at(11).section, at(11).status], ['Red line', 'ok'], 'a row the team marked ok is left as it is');

  // The change is a rulebook version of its own, so it shows in the rulebook's history.
  const v = db.one('SELECT * FROM brand_versions ORDER BY id DESC LIMIT 1');
  assert.ok(v.id > 1);
  const snap = JSON.parse(v.snapshot);
  assert.equal(snap.filter(r => r.section === 'Caution').length, 3);
  assert.ok(!snap.some(r => r.rule === OLD[0][1]));

  // The prompts read them as cautions the team decides on.
  const text = db.brandText();
  assert.match(text, /- \[experiment\] Caution: Reusing another creator's footage or audio: check the rights first\. The team decides\./);
  assert.doesNotMatch(text, /- Red line: No footage or audio from other creators/);

  // Once: a second run changes nothing and adds no version.
  const versions = db.one('SELECT COUNT(*) n FROM brand_versions').n;
  assert.equal(db.softenRedLines(), 0);
  assert.equal(db.one('SELECT COUNT(*) n FROM brand_versions').n, versions);
});

test('an override records who went past a warning, and when', () => {
  const id = recordOverride({ kind: 'static_draw', refId: 7, userId: 2, note: 'The words say "up to".' });
  assert.ok(id > 0);
  const [o] = overridesOf('static_draw', 7);
  assert.deepEqual([o.kind, o.ref_id, o.user_id, o.name, o.note], ['static_draw', 7, 2, 'Alina', 'The words say "up to".']);
  assert.ok(o.created_at);
  assert.match(byLine(o), /^Alina, /);
  const cols = db.all('PRAGMA table_info(overrides)').map(c => c.name);
  assert.deepEqual(cols, ['id', 'kind', 'ref_id', 'user_id', 'note', 'created_at', 'brand_id']);
  assert.throws(() => recordOverride({ refId: 1 }), /needs its kind/);
});

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
