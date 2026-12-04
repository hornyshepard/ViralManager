// The creative slip-box (../creative) and the code that enforces it: note structure, vocabularies in sync,
// copy and timing checks, and the sample-size formula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.ENGINE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-creative-'));
const pb = await import('../lib/playbook.js');
const { lint, words, scriptIssues, experienceClaims, BANNED, DEAD_OPENERS, BAIT } = await import('../lib/copylint.js');
const { requiredSample } = await import('../lib/evaluate.js');
const shotlist = await import('../lib/shots.js');
const { getBrandContext } = await import('../lib/brand-kit-store.js');
const { FEEDME_BRAND_ID } = await import('../lib/brand.js');

const notes = pb.notes();
const byId = Object.fromEntries(notes.map(n => [n.id, n]));

test('slip-box notes are atomic, unique and linked', () => {
  // Only the index files and the numbered stage folders (1-capture … 6-connect) hold notes; other folders under
  // creative/ (studio jobs, accounts, campaigns…) live there untracked on the Mac and are not part of the slip-box.
  const inSlipBox = f => !f.includes(path.sep) || /^\d-/.test(f.split(path.sep)[0]);
  const files = fs.readdirSync(pb.CREATIVE_DIR, { recursive: true }).filter(f => f.endsWith('.md') && inSlipBox(f));
  const meta = files.filter(f => ['00-index.md', 'SOURCES.md', 'LICENSES-THIRD-PARTY.md'].includes(path.basename(f)));
  assert.equal(notes.length, files.length - meta.length, 'every note except the index, the sources and the licenses has frontmatter');
  assert.equal(new Set(notes.map(n => n.id)).size, notes.length, 'ids are unique');
  for (const n of notes) {
    assert.ok(n.stage && n.source, `${n.id} has a stage and a source`);
    for (const t of n.use) assert.ok(pb.TASKS.includes(t), `${n.id}: unknown task "${t}"`);
    const linked = [...n.links, ...[...n.body.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1])];
    for (const l of linked) assert.ok(byId[l], `${n.id} links to a missing note "${l}"`);
    assert.ok(n.body.split(/\s+/).length < 400, `${n.id} stays short`);
  }
  const index = fs.readFileSync(path.join(pb.CREATIVE_DIR, '00-index.md'), 'utf8');
  for (const n of notes) assert.ok(index.includes(`](${n.file})`), `the index lists ${n.id}`);
});

test('every generation task gets notes, and the version is stable', () => {
  for (const t of pb.TASKS) assert.ok(pb.forTask(t).length > 500, `notes for ${t}`);
  assert.ok(!pb.forTask('concepts').includes('[['), 'links are flattened in prompts');
  assert.match(pb.version(), /^[0-9a-f]{10}$/);
  assert.equal(pb.version(), pb.version());
});

test('the vocabularies in code match the notes', () => {
  const has = (id, values) => { for (const v of values) assert.ok(byId[id].body.includes(v), `${id} defines "${v}"`); };
  has('create-angles', pb.ANGLE_TYPES);
  has('create-hook-types', pb.HOOK_TYPES);
  has('explain-awareness', pb.AWARENESS);
  has('create-hook-tests', pb.HOOK_TESTS);
  has('refine-iterate', pb.ELEMENTS);
  has('create-script-frameworks', pb.FRAMEWORKS);
  has('create-lines', pb.LINE_FAMILIES);
  has('create-language-qa', BANNED.filter(w => !['game changer', 'mouthwatering'].includes(w)));
  has('create-language-qa', [...DEAD_OPENERS, ...BAIT]);
  has('create-hook-killers', pb.HOOK_KILLERS);
  has('create-shot-list', [shotlist.mascotOf(getBrandContext(FEEDME_BRAND_ID)).name, `${shotlist.SHOT_MIN}–${shotlist.SHOT_MAX} s`, `**Cast**, at most ${shotlist.MAX_CAST}`, `**Food**, at most ${shotlist.MAX_FOOD}`, `at least ${shotlist.BILLED_MIN} s per shot`]);
  has('create-shot-realism', [...shotlist.CAMERA_MOVES, ...shotlist.SPEEDS, ...shotlist.FILLER.slice(0, 6), `${shotlist.PROMPT_WORDS} words`, `under ${shotlist.SHORT_SHOT} s`]);
  assert.equal(pb.pick(' Identity ', pb.HOOK_TYPES), 'identity');
  assert.equal(pb.pick('vibes', pb.HOOK_TYPES), null);
  const k = pb.hookChecks({ true: true, '3_second': true, extra: true });
  assert.deepEqual(Object.keys(k), pb.HOOK_TESTS);
  assert.equal(pb.passCount(k), 2);
});

test('copy check flags the generic, not the specific', () => {
  assert.deepEqual(lint('02:47. Fridge: empty. Opinions: none.', { onScreen: true }), []);
  const bad = lint('Unlock delicious meals — treat yourself! #food', { onScreen: true, maxWords: 5 });
  for (const x of ['generic: "unlock"', 'generic: "delicious"', 'generic: "treat yourself"', 'exclamation mark on screen', 'hashtag on screen']) assert.ok(bad.includes(x), x);
  assert.ok(bad.some(x => x.startsWith('dash')));
  assert.ok(bad.some(x => x.includes('words (max 5)')));
  assert.deepEqual(lint('Essentially, the tastiest'), [], 'whole words only');
  assert.equal(words('“Anything is fine.” The group chat, 45 minutes later.'), 9);
});

test('script timing follows the budget', () => {
  const ok = { duration: 10, beats: [{ start: 0.2, end: 2.5, text: 'Me: I am full.' }, { start: 2.7, end: 8, text: 'DIFFERENT STOMACH.' }],
    voice: [{ start: 0.3, end: 2.3, text: 'I am full.' }], caption: 'Dinner stomach: closed. #FeedMe', cta: 'Stop scrolling. Just eat.' };
  assert.deepEqual(scriptIssues(ok), []);
  const late = scriptIssues({ ...ok, beats: [{ start: 1.6, end: 3, text: 'Late hook' }],
    voice: [{ start: 1, end: 2, text: 'one two three four five six' }], cta: 'Order now, it is so good!' });
  assert.ok(late.some(x => x.startsWith('first on-screen text at 1.6s')));
  assert.ok(late.some(x => x.includes('words/s (max 2.5)')));
  assert.ok(late.some(x => x.startsWith('CTA:')));
});

test('an AI voice states facts, not its own experience', () => {
  const claims = ['I love it.', 'My favourite app.', 'Honestly obsessed.', 'Finally got it.', 'Been wanting this for ages.', 'I use it every day.',
    'It changed my life.', 'I saved so much.', 'The most interesting thing I own.', "Can't live without it."];
  for (const c of claims) assert.equal(experienceClaims(c).length, 1, c);
  for (const ok of ["I'm starving.", 'Everyone swipes, the group gets one order.', 'I saved you a seat.', 'The most interesting thing you can own.', 'I ordered pizza at 3 am.'])
    assert.deepEqual(experienceClaims(ok), [], ok);
  const sc = { duration: 10, beats: [{ start: 0.2, end: 3, text: 'Me: I love it' }], voice: [{ start: 0.3, end: 3, text: 'Finally got it.' }], caption: 'x', cta: 'Swipe together.' };
  const flagged = scriptIssues(sc);
  assert.ok(flagged.includes('voice line 1: own experience "finally got it": an AI voice states facts, not what it tried'), 'the voice is always checked');
  assert.ok(!flagged.some(x => x.startsWith('beat 1: own experience')), 'on-screen words are checked only when the shot list casts generated people');
  const cast = scriptIssues({ ...sc, locked: { cast: [{ name: 'Sam' }], scene: { place: 'a kitchen' } } });
  assert.ok(cast.some(x => x.startsWith('beat 1: own experience')));
  assert.ok(notes.find(n => n.id === 'create-ai-voice-facts')?.use.includes('script'), 'the note reaches the script prompt');
});

test('sample size per variant (95% confidence, 80% power)', () => {
  assert.equal(requiredSample(0.25, 0.2), 1248);   // hook rate 25% → 30%
  assert.equal(requiredSample(0.01, 0.5), 7747);   // CTR 1.0% → 1.5%
  assert.equal(requiredSample(0.01, 0.2), 42691);  // share rate 1% → 1.2%: about 42,700, as in the note's table
  assert.equal(requiredSample(0.6, 1), null);
  assert.equal(requiredSample(0, 0.2), null);
});
