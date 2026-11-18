// Choosing ADC notes (lib/knowledge.js, lib/kb-pick.js): the campaign room's curated notes per step, Claude picking the
// room's notes for its question (the curated ones when it cannot), and content kept on word matching. Claude is simulated.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './as-feedme.js';   // the prompts run as brand 1

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-kb-retrieval-'));
const kbDir = path.join(dir, 'kb');
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(kbDir, rel)), { recursive: true }); fs.writeFileSync(path.join(kbDir, rel), text); };
const zettel = (id, skill, title, idea) => `---\nid: ${id}\ntitle: ${title}\ntype: zettel\nkind: principle\nskill: ${skill}\nlevel: 1\ntags: [t]\nstatus: seed\n---\n\n# ${title}\n\n> **Ideea în o frază:** ${idea}\n\n## Aplicare\n\n- Aplică ${id}.\n`;
const NOTES = [
  ['EXP-001', 'experiential-marketing', 'Experiența e o ofertă economică distinctă', 'Activarea vinde o experiență.'],
  ['EXP-003', 'experiential-marketing', 'Experiența are patru etape', 'Pre-consum, cumpărare, consum, amintire.'],
  ['IDE-003', 'creative-ideation', 'Big Idea îmbină strategia cu surpriza', 'Ideea mare.'],
  ['IDE-023', 'creative-ideation', 'Grilele de evaluare a ideilor', 'Trei întrebări.'],
  ['CPY-002', 'copywriting', 'Promisiunea este sufletul reclamei', 'Promisiunea.'],
  ['SOC-046', 'social-influencer', 'Fyre Festival: execuția ratată', 'Un avertisment.'],
];
for (const [id, skill, title, idea] of NOTES) put(`20-skills/${skill}/notes/${id}-x.md`, zettel(id, skill, title, idea));
put('30-maps/MAP-001-fluxul-agentiei.md', `---\nid: MAP-001\ntitle: Fluxul\ntype: map\n---\n\n## 1. Problema de business\n\n- [[CPY-002-promisiunea|CPY-002]] — x\n\n## 5. Ideea\n\n- [[IDE-003-big-idea|IDE-003]] — big idea\n- [[IDE-023-grile|IDE-023]] — grile\n- [[IDE-999-lipseste|IDE-999]] — not in the index\n\n## 6. Execuția\n\n- [[CPY-002-promisiunea|CPY-002]]\n`);
put('20-skills/experiential-marketing/SKILL.md', `# Marketing experiențial\n\n## Ce înseamnă\n\n- [[CPY-002-x|CPY-002]] is not a route\n\n## Cum folosește un agent AI acest skill\n\n1. **Când ți se cere o activare:** pornește de la [[EXP-001-x|EXP-001]] și [[EXP-003-x|EXP-003]], ca avertisment [[SOC-046-x|SOC-046]].\n2. **Când auditezi experiența:** [[EXP-003-x|EXP-003]].\n5. **Când scrii un brief pentru o experiență:** [[EXP-001-x|EXP-001]].\n\n## Toate notele (generat automat)\n\n- [[EXP-001-x|EXP-001]]\n`);
put('20-skills/creative-ideation/SKILL.md', `## Cum folosește un agent AI acest skill\n\n1. **Când ți se cere să generezi idei** [[IDE-003-x|IDE-003]]\n2. **Când evaluezi concepte** [[IDE-023-x|IDE-023]] apoi [[IDE-003-x|IDE-003]]\n5. **Big Idea** [[IDE-003-x|IDE-003]]\n`);

Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_KB_DIR: kbDir, ANTHROPIC_API_KEY: 'sk-test', ENGINE_KB_PICK: 'campaign' });
// Claude is simulated: it answers with `answer` (a string, or an HTTP status to fail with) and every request is kept.
const sent = [];
let answer = '{"ids": []}';
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url).includes('api.anthropic.com')) return realFetch(url, opts);
  sent.push(JSON.parse(opts.body));
  if (typeof answer === 'number') return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: answer });
  return new Response(JSON.stringify({ content: [{ type: 'text', text: answer }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
};

const kb = await import('../lib/knowledge.js');
const { one } = await import('../lib/db.js');
// The prompts read the brand context: brand 1's imported kit (scripts/brand1-kit.js).
await (async () => { const { db } = await import('../lib/db.js'); const { importKit } = await import('../lib/brand-kit-store.js'); const { BRAND1_KIT } = await import('../scripts/brand1-kit.js'); importKit(db, 1, BRAND1_KIT, { mode: 'replace' }); })();
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('forStep: the map\'s section first, then the routes in the base\'s order, once each, only indexed notes', () => {
  kb.index();
  assert.deepEqual(kb.forStep('big_idea').map(n => n.id), ['IDE-003', 'IDE-023'], 'map 5, then routes 1 and 5 add nothing new; IDE-999 is not indexed');
  assert.deepEqual(kb.forStep('event_activation').map(n => n.id), ['EXP-001', 'EXP-003', 'SOC-046'], 'routes 1 and 5 of experiential marketing; no map section');
  assert.deepEqual(kb.forStep('idea_evaluation').map(n => n.id), ['IDE-023', 'IDE-003'], 'route 2 as written; skills without a SKILL.md are skipped');
  assert.deepEqual(kb.forStep('business_problem').map(n => n.id), ['CPY-002']);
  assert.equal(kb.forStep('event_activation', { limit: 1 }).length, 1);
  assert.throws(() => kb.forStep('nope'), /Unknown campaign step/);
  for (const s of Object.values(kb.STEPS)) assert.ok(s.label && Array.isArray(s.routes));
});

test('content keeps word matching: no call; Claude picks the shortlist only with ENGINE_KB_PICK=all', async () => {
  sent.length = 0;
  const words = kb.lexical('lines', 'one line for the group chat that never decides').map(n => n.id);
  assert.deepEqual((await kb.inspiration('lines', 'one line for the group chat that never decides')).map(n => n.id), words);
  assert.equal(sent.length, 0, 'content asks Claude nothing by default');

  process.env.ENGINE_KB_PICK = 'all';
  // Sonnet once wrote JavaScript inside its JSON (20 Oct 2026): the ids still count, in order; an unknown id and a
  // note outside the purpose's skills are dropped.
  answer = '{"ids": ["CPY-002", "XYZ-999", "IDE-023", "EXP-001", "IDE-003"].slice(0, 18)}';
  assert.deepEqual((await kb.inspiration('lines', 'one line for the group chat that never decides')).map(n => n.id), ['CPY-002', 'IDE-023', 'IDE-003']);
  const body = sent[0];
  assert.equal(body.model, 'claude-sonnet-5-5');
  assert.deepEqual(body.system.at(-1).cache_control, { type: 'ephemeral' }, 'the catalogue is cached between tasks');
  assert.doesNotMatch(body.system.at(-1).text, /EXP-00/, 'lines draw on copy, insight, brand, social and ideation, not events');
  assert.match(body.messages[0].content, /one line for the group chat[\s\S]*What will be made: campaign lines[\s\S]*copywriting 6/);
  for (const a of [529, 'no ids here']) {
    answer = a;
    assert.deepEqual((await kb.inspiration('lines', 'one line for the group chat that never decides')).map(n => n.id), words, `answer ${a}: word matching`);
  }
  process.env.ENGINE_KB_PICK = 'campaign';
});

test('forCampaign: Claude picks from the whole base for the step\'s question; the curated notes when it cannot', async () => {
  sent.length = 0;
  const logged = one(`SELECT COUNT(*) n FROM generations WHERE task = 'kb_pick'`).n;
  answer = '{"ids": ["EXP-003", "SOC-046", "XYZ-999"]}';
  assert.deepEqual((await kb.forCampaign('event_activation', 'plan a one-evening street activation in Amsterdam')).map(n => n.id), ['EXP-003', 'SOC-046']);
  const body = sent[0];
  assert.match(body.system.at(-1).text, /^CATALOGUE\n[\s\S]*^IDE-003 \[creative-ideation\] Big Idea îmbină strategia cu surpriza :: Ideea mare\.$/m);
  assert.match(body.system.at(-1).text, /EXP-001[\s\S]*SOC-046/, 'the whole base, every skill');
  assert.match(body.messages[0].content, /street activation in Amsterdam[\s\S]*What will be made: one step of a campaign built from content that already performed: Event and activation\.\nPick 13 notes\./);
  assert.equal(one(`SELECT COUNT(*) n FROM generations WHERE task = 'kb_pick'`).n, logged + 1, 'the pick is in the generation log, with its cost');

  const curated = kb.forStep('event_activation', { limit: 10 }).map(n => n.id);
  for (const a of [529, '{"ids": []}', 'no ids here']) {
    answer = a;
    assert.deepEqual((await kb.forCampaign('event_activation', 'a street activation')).map(n => n.id), curated, `answer ${a}: the curated notes`);
  }
  const before = sent.length;
  process.env.ENGINE_KB_PICK = 'off';
  assert.deepEqual((await kb.forCampaign('event_activation', 'a street activation')).map(n => n.id), curated);
  process.env.ENGINE_KB_PICK = 'campaign';
  assert.equal(sent.length, before, 'switched off: no call');
  await assert.rejects(kb.forCampaign('nope', 'x'), /Unknown campaign step/);
});
