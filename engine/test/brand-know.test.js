// vetto_brand's answer (lib/brand-know.js) always fits the chat (20,000 characters), on the real FeedMe: its seeded kit
// (scripts/brand1-kit.js) and the real system/characters, and on a brand with many references and many Brain entries.
// Before: the budget loop only cut strings, so the plain call threw "longer than the chat takes" for FeedMe itself.
import './as-feedme.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-know-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
const realCharacters = process.env.ENGINE_CHARACTERS_DIR;
delete process.env.ENGINE_CHARACTERS_DIR;   // the real system/characters (the setup points it at an empty folder)
await import('../server.js');
const { run } = await import('../lib/db.js');
const know = await import('../lib/brand-know.js');
after(() => { if (realCharacters) process.env.ENGINE_CHARACTERS_DIR = realCharacters; fs.rmSync(dir, { recursive: true, force: true }); });

const LIMIT = 20000;
const len = o => JSON.stringify(o).length;

// Every part, and every page of every list part, within the limit; returns the pages read.
function everyPart(section = null) {
  const whole = know.brandKnow({});
  assert.ok(len(whole) <= LIMIT, `the plain call is ${len(whole)} characters`);
  assert.ok(whole.kit.hard_rules, 'the summary keeps the hard rules');
  assert.deepEqual(Object.keys(whole.open).sort(), ['brain', 'characters', 'files', 'kit'], 'it says how to open each part');
  assert.ok(!/"download":"[^"]*\/character\//.test(JSON.stringify(whole)), 'no picture links in the summary');
  const kit = know.brandKnow({ part: 'kit' });
  assert.ok(len(kit) <= LIMIT, `the kit part is ${len(kit)} characters`);
  const seen = {};
  for (const [part, list] of [['brain', 'entries'], ['characters', 'items'], ['files', 'items']]) {
    let pages = 1;
    for (let page = 1; page <= pages; page++) {
      const o = know.brandKnow({ part, page, ...(part === 'brain' && section ? { section } : {}) });
      assert.ok(len(o) <= LIMIT, `${part} page ${page} is ${len(o)} characters`);
      pages = o[part].pages;
      seen[part] = (seen[part] || 0) + o[part][list].length;
    }
  }
  return seen;
}

test('the real FeedMe: the plain call, every part and every page fit the chat', () => {
  const seen = everyPart();
  assert.ok(seen.characters >= 2, 'the real characters are there');
  assert.ok(know.brandKnow({ part: 'characters' }).characters.items[0].pictures.length > 0, 'a character part carries the pictures');
});

test('30 long references and 250 Brain entries: the answer gets shorter, never fails', () => {
  for (let i = 0; i < 30; i++) {
    run(`INSERT INTO reference_picks (brand_id, purpose, card_id, source, url, thumb, verdict, reason) VALUES (1, 'taste', ?, 'web', ?, ?, 'yes', ?)`,
      `c${i}`, `https://example.com/${'u'.repeat(900)}${i}`, `https://example.com/${'t'.repeat(900)}${i}`, 'why '.repeat(400));
  }
  for (let i = 0; i < 250; i++) {
    run(`INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (1, ?, 'Voice', ?, ?, ?, 'fixed')`,
      9000 + i, `rule ${i} ${'x'.repeat(1500)}`, 'yes '.repeat(300), 'no '.repeat(300));
  }
  const seen = everyPart('Voice');
  assert.equal(seen.files >= 30, true, 'all 30 references are reachable by page');
  assert.ok(seen.brain >= 250, 'all the Voice entries are reachable by page');
  assert.throws(() => know.brandKnow({ part: 'nope' }), /part:/);
});
