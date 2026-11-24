// The knowledge base (backend only): indexing a clone, choosing notes for a task, Claude citing them.
// Runs on a small fixture base; nothing is pulled from GitHub (ENGINE_KB_SYNC=off).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './as-feedme.js';   // the prompts run as brand 1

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

Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_KB_DIR: kbDir, ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5' });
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

test('the English edition parses the same way: idea, application and example', () => {
  const n = kb.parseNote(`---\nid: STO-0101\ntitle: Curiosity keeps people watching\ntype: zettel\n---\n\n# Curiosity\n\n> **The idea in one sentence:** raise a question in the first shot.\n\n## Explanation\n\nText.\n\n## Application\n\n- Write down the question the first shot asks.\n\n## Example\n\nThe Whopper Detour.\n\n## Links\n\n- **see** [[STO-0102]]\n`);
  assert.equal(n.idea, 'raise a question in the first shot.');
  assert.equal(n.application, '- Write down the question the first shot asks.');
  assert.equal(n.example, 'The Whopper Detour.');
});

test('choosing notes: the task\'s skills only, ranked by the task', async () => {
  const picked = (await kb.inspiration('concepts', 'the group chat never decides: tensiunea grupului')).map(n => n.id);
  assert.equal(picked[0], 'IDE-0101');
  assert.ok(picked.includes('CPY-0101'));
  assert.ok(!picked.includes('AIM-0101'), 'AI marketing is not a concept-writing skill');
  assert.match(kb.brief([kb.note('CPY-0101')]), /^\[CPY-0101\] Hook-ul se joacă .* :: Primele trei .* :: Apply: Pune conflictul în primul cadru\.$/);
});

test('Claude gets the notes and cites them; unknown ids are dropped', async () => {
  const kbNotes = await kb.inspiration('concepts', 'group chat');
  claudeAnswer = [{ angle: 'a', hook: 'The group chat said anything', mechanism: 'm', format: 'f', codes_used: '', radar_item_ids: [], prescore: 4, prescore_reason: 'r', kb_refs: ['IDE-0101', 'XYZ-9999'] }];
  const list = await claude.generateConcepts({ sprint: { number: 1, core_message: 'cm', hypothesis: 'h' }, rules: null, angles: [], brand: '-', radar: [], parent: null, count: 1, kbNotes });
  assert.match(lastPrompt, /ADVERTISING KNOWLEDGE BASE/);
  assert.match(lastPrompt, /\[IDE-0101\] Ideea bună vine dintr-o tensiune trăită/);
  assert.deepEqual(list[0].kb_refs, ['IDE-0101']);

  // The analysis writes no adaptations (6 Oct 2026), so it gets no notes and cites none.
  claudeAnswer = { format_name: 'f', fit_score: 4, kb_refs: ['CPY-0101'] };
  const a = await claude.analyzeRadarItem({ url: 'u', why: 'w' }, '-', null, []);
  assert.deepEqual(a.kb_refs, []);
  assert.doesNotMatch(lastPrompt, /KNOWLEDGE BASE/);
});

test('backend only: no Knowledge page or menu item; citations stay in the database', async () => {
  const login = await realFetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = async u => { const r = await realFetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
  assert.equal((await get('/knowledge')).status, 404);
  assert.equal((await get('/knowledge/CPY-0101')).status, 404);
  const home = (await get('/')).text;
  assert.doesNotMatch(home, /href="\/knowledge"/);
  assert.doesNotMatch(home, /Knowledge base/);

  const sid = Number(run(`INSERT INTO sprints (brand_id, number, core_message) VALUES (1, 1, 'cm')`).lastInsertRowid);
  run(`INSERT INTO test_rules (brand_id, sprint_id, version, primary_metric, threshold_rel, min_sample, kill_rule, rung) VALUES (1, ?, 1, 'share_rate', 0.2, 1000, 'k', '1 Organic / AI prototype')`, sid);
  const cid = Number(run(`INSERT INTO concepts (brand_id, sprint_id, hook, source, kb_refs) VALUES (1, ?, 'A hook', 'claude', '["CPY-0101"]')`, sid).lastInsertRowid);
  const page = await get(`/concepts/${cid}`);
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.text, /CPY-0101|Built on/);
  assert.equal(one('SELECT kb_refs FROM concepts WHERE id = ?', cid).kb_refs, '["CPY-0101"]');
});
