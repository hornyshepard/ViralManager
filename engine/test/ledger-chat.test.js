// Ledger capture, adapt chat (Task 7): messages, directions, retry, more Feed-Me and its undo.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-ledger-chat-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

await import('../server.js');
const { db, run, one } = await import('../lib/db.js');
const adapt = await import('../lib/adapt.js');

const rows = () => db.prepare('SELECT * FROM learning_events ORDER BY id').all();
const pl = r => JSON.parse(r.payload);
const saveOf = (extra = {}) => Number(run(`INSERT INTO radar_items (brand_id, url, platform, signal, author_name, title, analysis, analysis_status, status)
  VALUES (1, ?, 'tiktok', 'save', 'a', 't', ?, 'done', 'analyzed')`, `https://www.tiktok.com/@a/video/${Math.floor(Math.random() * 1e12)}`,
JSON.stringify({ format_name: 'Chart', adaptations: [{ title: 'One', hook: 'Okay so dinner', timed_beats: [{ on_screen: 'Okay so dinner' }] }], ...extra })).lastInsertRowid);
const free = id => run(`UPDATE radar_items SET chat_status = 'done' WHERE id = ?`, id);

test('a chat message records say with channel adapt and the text (capped 2000)', () => {
  const item = saveOf();
  const before = rows().length;
  const mid = adapt.say(item, 1, 'Make it shorter please');
  const r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(`${r[0].kind}/${r[0].action}`, 'say/message');
  assert.equal(r[0].subject_type, 'radar_item'); assert.equal(r[0].subject_id, String(item));
  assert.equal(r[0].actor_type, 'person'); assert.equal(r[0].actor_id, 1);
  assert.deepEqual(pl(r[0]), { channel: 'adapt', text: 'Make it shorter please', role: 'user', message_id: mid });
  free(item);
  const long = saveOf();
  const b2 = rows().length;
  adapt.say(long, 1, 'x'.repeat(adapt.MESSAGE_MAX));
  assert.ok(pl(rows()[b2]).text.length <= 2000);
  // a refused message records nothing
  assert.throws(() => adapt.say(long, 1, 'again'));
  assert.equal(rows().length, b2 + 1);
});

test("Vetto's directions record say with actor vetto", () => {
  const item = saveOf();
  const before = rows().length;
  adapt.say(item, 1, 'Part by part: keep the hook', [], { directions: { hook: 'keep' } });
  const r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(r[0].actor_type, 'vetto'); assert.equal(r[0].actor_id, null);
  assert.equal(pl(r[0]).channel, 'adapt'); assert.equal(pl(r[0]).directions, true);
});

test('retry and more Feed-Me record regenerate once each; undo Feed-Me records one undo linked to it', async () => {
  const item = saveOf();
  run(`UPDATE radar_items SET chat_status = 'error' WHERE id = ?`, item);
  run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, user_id, text) VALUES (1, ?, 'user', 1, 'hello')`, item);
  let before = rows().length;
  adapt.retry(item, 1);
  let r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(`${r[0].kind}/${r[0].action}`, 'change/regenerate');
  assert.equal(r[0].subject_type, 'radar_item'); assert.equal(r[0].subject_id, String(item));
  assert.equal(pl(r[0]).what, 'chat answer');
  assert.equal(r[0].actor_id, 1);
  // a refused retry records nothing
  assert.throws(() => adapt.retry(item, 1));
  assert.equal(rows().length, before + 1);

  before = rows().length;
  const a = JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', item).analysis);
  await adapt.moreFeedMe(item, 0, 1);
  r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(`${r[0].kind}/${r[0].action}`, 'change/regenerate');
  assert.equal(pl(r[0]).what, 'more on-brand hook'); assert.equal(pl(r[0]).adaptation, 0);
  assert.equal(r[0].actor_id, 1);
  assert.notEqual(JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', item).analysis).adaptations[0].hook, a.adaptations[0].hook);

  const regen = r[0];
  before = rows().length;
  adapt.undoFeedMe(item, 0, 1);
  r = rows().slice(before);
  assert.equal(r.length, 1);
  assert.equal(`${r[0].kind}/${r[0].action}`, 'decide/undo');
  assert.equal(pl(r[0]).undid, 'regenerate');
  assert.equal(r[0].parent_id, regen.id);
  assert.equal(r[0].subject_type, regen.subject_type); assert.equal(r[0].subject_id, regen.subject_id);
});

test('a message containing a token-shaped string is stored redacted', () => {
  const item = saveOf();
  const before = rows().length;
  adapt.say(item, 1, 'use key sk-abcdefghijklmnopqrstuvwx and Bearer abc.def.ghi please');
  const p = pl(rows()[before]);
  assert.ok(!p.text.includes('sk-abcdefghijklmnop')); assert.ok(!p.text.includes('abc.def.ghi'));
  assert.match(p.text, /\[redacted\]/);
  // the chat itself keeps what the team wrote
  assert.match(one('SELECT text FROM adapt_messages WHERE radar_item_id = ?', item).text, /sk-abcdef/);
});
