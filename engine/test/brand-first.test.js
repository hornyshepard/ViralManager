// Brand first (system/CONTENT-BRAIN.md, section 2): the rulebook comes first and wins, the slip-box gives methods
// and no lines to copy, branding is a choice per piece (a concept or line names its anchor when it has one), and demo
// text never reaches the rulebook.
// Claude is simulated (real mode, fake answers), so the prompts can be read.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-brand-first-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), APP_PASSWORD: 'test-password-only', ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5',
  CLAUDE_MODEL: 'claude-sonnet-5', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0',
});

const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const body = JSON.parse(opts.body);
  calls.push({ system: body.system, prompt: body.messages[0].content });
  const p = body.messages[0].content;
  const answer = /lines for each family/.test(p)
    ? [{ family: 'campaign', text: 'feed me pls. swipe.', anchor: 'the name play', anchor_words: 'feed me pls', angle: 'a', why: 'w' }]
    : [{ angle: 'a', hook: 'Swipe. Dinner picked.', mechanism: 'm', format: 'Static', anchor: 'the swipe', anchor_words: 'Swipe', prescore: 4, prescore_reason: 'r' }];
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
};

const db = await import('../lib/db.js');
const claude = await import('../lib/claude.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('the Offer and Audience sections are added empty, with a guide, and stay out of the prompts until filled', () => {
  const added = db.all(`SELECT section, rule, guide, status FROM brand_rules WHERE section LIKE 'Offer:%' OR section LIKE 'Audience:%' ORDER BY position`);
  assert.deepEqual(added.map(r => r.section), db.BRAND_SECTIONS_ADDED.map(([s]) => s));
  assert.ok(added.every(r => r.rule === '' && r.guide && r.status === 'to fill'));
  assert.doesNotMatch(db.brandText(), /Offer:|Audience:/);
  assert.ok(!db.brandSections().includes('Offer: proof'));
  db.run(`UPDATE brand_rules SET rule = 'Students first, then young professionals.' WHERE section = 'Audience: myths'`);
  assert.match(db.brandText(), /- Audience: myths: Students first/);
  assert.deepEqual(db.tidyRulebook(), { added: 0, cleaned: 0 }, 'added once only');
});

test('demo text is taken out of the rulebook, and the rest of the example stays', () => {
  const id = db.one(`SELECT id FROM brand_rules WHERE section = 'Voice'`).id;
  db.run(`UPDATE brand_rules SET yes_example = ? WHERE id = ?`, 'a real line\n[demo] Hook 1 for "[demo] Indecision"', id);
  const before = db.brandVersion();
  assert.deepEqual(db.tidyRulebook(), { added: 0, cleaned: 1 });
  assert.equal(db.one('SELECT yes_example FROM brand_rules WHERE id = ?', id).yes_example, 'a real line');
  assert.ok(db.brandVersion() > before, 'a new rulebook version is recorded');
});

test('the rulebook comes first and wins; the playbook gives methods; branding is a choice per piece, the anchor named when it has one', async () => {
  const sprint = { number: 2, core_message: 'The hardest part of food is choosing.', hypothesis: 'h', angles: '["a"]' };
  const concepts = await claude.generateConcepts({ sprint, rules: {}, angles: ['a'], brand: '- Voice: lowercase', radar: [], sections: ['Voice'] });
  const lines = await claude.writeLines({ sprint, brand: '- Voice: lowercase', sections: ['Voice'] });
  const [c, l] = calls;
  assert.doesNotMatch(c.system, /students in Amsterdam/, 'the audience comes from the ICP section');
  assert.match(c.system, /ICP section/);
  for (const { prompt } of [c, l]) {
    assert.match(prompt, /^FeedMe rulebook \(the brand: it comes first, and it wins when anything below disagrees with it\):/);
    assert.match(prompt, /Use its methods, not its example lines: never reuse an example's words or situation\. When it disagrees with the rulebook, the rulebook wins\./);
    assert.match(prompt, /Branding is a choice per piece: some pieces carry a FeedMe anchor, others are just relatable or funny, with little or no brand\. Both are fine; mix them\. Name the anchor when a piece has one\./);
    assert.doesNotMatch(prompt, /Before writing each piece, pick its anchor|could post with its own name on it is not done/, 'no piece has to be branded');
    assert.match(prompt, /anchor \(what only FeedMe has that this piece is built on, when it has one/);
    assert.match(prompt, /"none: a human piece" when it carries no brand/);
  }
  assert.deepEqual([concepts[0].anchor, concepts[0].anchor_words], ['the swipe', 'Swipe']);
  assert.deepEqual([lines[0].anchor, lines[0].anchor_words], ['the name play', 'feed me pls']);
});

test('the slip-box carries shapes, not the example lines that skills test #1 found copied', () => {
  const creative = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'creative');
  const text = fs.readdirSync(creative, { recursive: true }).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(path.join(creative, f), 'utf8')).join('\n');
  for (const line of ['02:47', 'Your thumb will', 'DIFFERENT STOMACH', 'Opinions: none', 'Stop debating. Just swipe']) assert.ok(!text.includes(line), line);
});
