// The knowledge base: indexing a clone, choosing notes for a task, Claude citing them, and the pages.
// Runs on a small fixture base; nothing is pulled from GitHub (ENGINE_KB_SYNC=off).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-kb-'));
const kbDir = path.join(dir, 'kb');
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(kbDir, rel)), { recursive: true }); fs.writeFileSync(path.join(kbDir, rel), text); };
const zettel = (id, skill, kind, title, idea, apply, extra = '') => `---
id: ${id}
title: ${title}
type: zettel
kind: ${kind}
skill: ${skill}
also: [brand-strategy]
level: 1
tags: [hook, test]
sources:
  - SRC-001 | cap. 1
status: seed
---

# ${title}

> **Ideea în o frază:** ${idea}

## Explicație

Text. ${extra}

| Coloana | Alta |
|---|---|
| a | b |

## Aplicare

- ${apply}
- Al doilea pas.

## Legături

- **vezi** [[IDE-0101]] — aceeași familie.
`;
put('_meta/skills.json', JSON.stringify({ skills: [{ code: 'IDE', slug: 'creative-ideation', name: 'Ideație' }, { code: 'CPY', slug: 'copywriting', name: 'Copywriting' }] }));
put('_meta/templates/zettel.md', '---\nid: XXX-000\ntitle: Template\ntype: zettel\n---\nskip me');
put('20-skills/creative-ideation/notes/IDE-0101-ideea-vine-din-tensiune.md', zettel('IDE-0101', 'creative-ideation', 'method', 'Ideea bună vine dintr-o tensiune trăită', 'Pornește de la tensiunea grupului care nu decide.', 'Scrie tensiunea într-o propoziție înainte de hook.'));
put('20-skills/copywriting/notes/CPY-0101-hookul-in-trei-secunde.md', zettel('CPY-0101', 'copywriting', 'principle', 'Hook-ul se joacă în primele trei secunde', 'Primele trei secunde decid dacă rămâi.', 'Pune conflictul în primul cadru.', '<script>alert(1)</script> vezi [[CPY-0101-hookul|CPY-0101]]'));
put('20-skills/ai-marketing/notes/AIM-0101-chatbot.md', zettel('AIM-0101', 'ai-marketing', 'concept', 'Chatbotul predă unui om', 'Escaladare.', 'Definește pragul.'));
put('10-sources/SRC-001-carte.md', '---\nid: SRC-001\ntitle: O carte\ntype: source\n---\n\n# O carte\n');

Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off',
  ENGINE_KB_DIR: kbDir, ENGINE_KB_SYNC: 'off', APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});
// Claude is simulated; requests to the test server go through.
const realFetch = globalThis.fetch;
let claudeAnswer = null, lastPrompt = '';
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  lastPrompt = JSON.parse(opts.body).messages[0].content;
  lastPrompt = typeof lastPrompt === 'string' ? lastPrompt : lastPrompt.map(c => c.text || '').join('');
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(claudeAnswer) }], stop_reason: 'end_turn' }), { status: 200 });
};

const kb = await import('../lib/knowledge.js');
const claude = await import('../lib/claude.js');
const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');

let server, base;
before(async () => { server = createApp().listen(0); await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('index: notes and books, templates skipped, sections read', () => {
  assert.equal(kb.index(), 4);
  assert.deepEqual(kb.status().counts, { source: 1, zettel: 3 });
  assert.equal(kb.note('XXX-000'), undefined);
  const n = kb.note('IDE-0101');
  assert.equal(n.idea, 'Pornește de la tensiunea grupului care nu decide.');
  assert.match(n.application, /^- Scrie tensiunea/);
  assert.deepEqual(JSON.parse(n.tags), ['hook', 'test']);
});

test('choosing notes: the task\'s skills only, ranked by the task', () => {
  const picked = kb.inspiration('concepts', 'the group chat never decides: tensiunea grupului').map(n => n.id);
  assert.equal(picked[0], 'IDE-0101');
  assert.ok(picked.includes('CPY-0101'));
  assert.ok(!picked.includes('AIM-0101'), 'AI marketing is not a concept-writing skill');
  assert.match(kb.brief([kb.note('CPY-0101')]), /^\[CPY-0101\] Hook-ul se joacă .* :: Primele trei .* :: Apply: Pune conflictul în primul cadru\. \/ Al doilea pas\./);
});

test('Claude gets the notes and cites them; unknown ids are dropped', async () => {
  const kbNotes = kb.inspiration('concepts', 'group chat');
  claudeAnswer = [{ angle: 'a', hook: 'The group chat said anything', mechanism: 'm', format: 'f', codes_used: '', radar_item_ids: [], prescore: 4, prescore_reason: 'r', kb_refs: ['IDE-0101', 'XYZ-9999'] }];
  const list = await claude.generateConcepts({ sprint: { number: 1, core_message: 'cm', hypothesis: 'h' }, rules: null, angles: [], brand: '-', radar: [], parent: null, count: 1, kbNotes });
  assert.match(lastPrompt, /ADVERTISING KNOWLEDGE BASE/);
  assert.match(lastPrompt, /\[IDE-0101\] Ideea bună vine dintr-o tensiune trăită/);
  assert.deepEqual(list[0].kb_refs, ['IDE-0101']);

  claudeAnswer = { format_name: 'f', fit_score: 4, adaptations: [{ title: 't', hook: 'h', beats: 'b', why: 'w' }], kb_refs: ['CPY-0101', 'AIM-0101'] };
  const a = await claude.analyzeRadarItem({ url: 'u', why: 'w' }, '-', null, [], kb.inspiration('adaptations', 'hook'));
  assert.deepEqual(a.kb_refs, ['CPY-0101'], 'only notes that were offered count');
  // without notes the prompt has no knowledge-base block
  await claude.analyzeRadarItem({ url: 'u', why: 'w' }, '-', null, [], []);
  assert.doesNotMatch(lastPrompt, /KNOWLEDGE BASE/);
});

test('pages: list, search, a note rendered safely, and where it is used', async () => {
  const login = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = async u => (await realFetch(base + u, { headers: { cookie } })).text();
  const list = await get('/knowledge');
  assert.match(list, /Ideație/);
  assert.match(list, /href="\/knowledge\/CPY-0101"/);
  assert.match(await get('/knowledge?q=chatbot'), /AIM-0101/);
  const note = await get('/knowledge/CPY-0101');
  assert.ok(!note.includes('<script>alert(1)</script>'), 'note text is escaped');
  assert.match(note, /&lt;script&gt;/);
  assert.match(note, /<a href="\/knowledge\/IDE-0101">IDE-0101<\/a>/);
  assert.match(note, /<table class="tbl">/);
  assert.match(note, /Not used yet/);

  const sid = Number(run(`INSERT INTO sprints (number, core_message) VALUES (1, 'cm')`).lastInsertRowid);
  run(`INSERT INTO test_rules (sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);
  const cid = Number(run(`INSERT INTO concepts (sprint_id, hook, source, kb_refs) VALUES (?, 'A hook', 'claude', '["CPY-0101"]')`, sid).lastInsertRowid);
  assert.match(await get(`/concepts/${cid}`), /href="\/knowledge\/CPY-0101"/);
  assert.match(await get('/knowledge/CPY-0101'), /Sprint 1 concept: <a href="\/concepts\/\d+">A hook<\/a>/);
  assert.match(await get('/knowledge/NOPE-1'), /is not in the base/);
  assert.match(await get('/'), /Knowledge base from GitHub/);
});
