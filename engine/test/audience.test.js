// Audience context (Marino's creative strategist, 8 Oct 2026): one sheet per audience in the Brand brain, and
// contextFor() for the prompts, built only from the sheets a person used or wrote.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const db = await import('../lib/db.js');
const { one, run } = db;
await import('../lib/social-accounts.js');
const proposals = await import('../lib/proposals.js');
const audience = await import('../lib/audience.js');
const view = await import('../lib/brandview.js');

const account = (name, ct) => Number(run('INSERT INTO social_accounts (brand_id, name, platform, ct) VALUES (1, ?, ?, ?)', name, 'tiktok', ct).lastInsertRowid);
const MEME = account('Meme', 'meme');
const FEEDME = account('FeedMe', 'feedme');

const MEME_TEXT = [
  'Who: 16-24, scrolling TikTok in the Netherlands and abroad; they follow pages, not brands.',
  'Week: school or a first job; most scrolling late in the evening and in bed.',
  'Watch: anime edits, reality TV clips, Netflix series everybody quotes.',
  'Listen: sped-up sounds, the sound of the week, Dutch rap.',
  'Scroll: meme pages, POV captions, "me when" formats, cats.',
  'Words: lowercase, "pov:", "me when", "not me", "real", "ngl".',
  'Cringe: a brand that explains the joke, hashtags in the hook, "fellow kids" slang.',
  'Food: snacks at 3am, fries, whatever is closest; food as a mood.',
  'Saves: #67 a meme to remake in our own way; #70 fake breaking news; #71 the jaw-drop reveal.',
  'A line that is in no field stays as text.',
  '(Source: vetto-brand, 8 Oct 2026; Radar saves.)',
].join('\n');
const sheet = (section, text, yes = '', no = '') => proposals.propose({ section, text, yes, no, why: 'test', source: 'vetto-brand, 8 Oct 2026' });

test('nothing used yet: null, and a sheet still waiting as a suggestion does not count', () => {
  assert.equal(audience.contextFor(), null);
  assert.equal(audience.contextFor({ accountId: MEME }), null);
  assert.equal(audience.contextFor({ persona: 'Jane' }), null);
  sheet('Audience context: Meme account', MEME_TEXT, 'pov: it is 3am and the fridge is empty', 'Discover our app today! (Marketing voice.)');
  assert.equal(audience.contextFor({ accountId: MEME }), null, 'a suggestion is not used yet');
});

test('a used sheet: the block for its account, short, with what they like, their words and the saves', () => {
  const p = one(`SELECT * FROM brand_proposals WHERE section = 'Audience context: Meme account' AND status = 'pending'`);
  const before = db.brandText();
  const sections = db.brandSections();
  proposals.use(p.id, 1);
  const r = one(`SELECT * FROM brand_rules WHERE section = 'Audience context: Meme account'`);
  assert.equal(r.status, 'to confirm', 'used: an experiment');

  const c = audience.contextFor({ accountId: MEME });
  assert.ok(c.startsWith(audience.HEAD));
  assert.match(c, /^- \[experiment\] Meme account$/m);
  assert.match(c, /^ {2}Who: 16-24, scrolling TikTok in the Netherlands and abroad; they follow pages, not brands\.$/m);
  assert.match(c, /^ {2}What they like: they watch anime edits, reality TV clips, Netflix series everybody quotes; listen to sped-up sounds, .*; scroll meme pages/m);
  assert.match(c, /^ {2}Their words: lowercase, "pov:"/m);
  assert.match(c, /^ {2}Cringe to them: a brand that explains the joke/m);
  assert.match(c, /^ {2}Food in their life: snacks at 3am/m);
  assert.match(c, /^ {2}Saves that caught them: #67 .*#70 .*#71 /m);
  assert.match(c, /^ {2}A line that is in no field stays as text\.$/m);
  assert.match(c, /A line that lands: pov: it is 3am and the fridge is empty \| A line that does not: Discover our app today!/);
  assert.doesNotMatch(c, /Source:/, 'where it comes from stays on the page');
  assert.ok(c.length < 1600, `short: ${c.length} characters`);

  // Only through contextFor: the general brand text and its section names stay as they were.
  assert.equal(db.brandText(), before);
  assert.deepEqual(db.brandSections(), sections);
  assert.equal(audience.contextFor({ accountId: FEEDME }), null, 'another account has no sheet');
  assert.equal(audience.contextFor({ accountId: 999 }), null, 'no such account');
});

test('an account keeps its sheet under a new name (by its campaign code) and is found by its @handle too', () => {
  run(`UPDATE social_accounts SET name = 'snack.dump', ct = NULL, handle = 'meme' WHERE id = ?`, MEME);
  assert.match(audience.contextFor({ accountId: MEME }) || '', /\] Meme account/, 'by its @handle');
  run(`UPDATE social_accounts SET name = 'snack.dump', ct = 'meme', handle = NULL WHERE id = ?`, MEME);
  assert.match(audience.contextFor({ accountId: String(MEME) }) || '', /\] Meme account/, 'by its campaign code; an id as text works');
  run(`UPDATE social_accounts SET name = 'Meme', ct = 'meme' WHERE id = ?`, MEME);
});

test('a person, several people, and an account with a person: the account first, each sheet once', () => {
  let pos = one('SELECT MAX(position) AS p FROM brand_rules').p;
  const add = (section, rule, status = 'to confirm') => run('INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (1, ?, ?, ?, ?, ?, ?)', ++pos, section, rule, '', '', status);
  add('Audience context: Jane', 'Who: 19, first-year student in Amsterdam.\nWords: "ok but where do we eat".');
  add('Audience context: Andrew', 'Who: 21, junior at an office in Amsterdam.', 'ok');
  add('Audience context: Nico', 'Who: 26, corporate.', 'did not work');
  add('Audience context: FeedMe account', '');

  const jane = audience.contextFor({ persona: 'Jane' });
  assert.match(jane, /^- \[experiment\] Jane \(a person we talk to\)$/m);
  assert.equal(audience.contextFor({ persona: 'jane, 19' }), jane, 'a name, however it is written');
  assert.match(audience.contextFor({ persona: ['Jane', 'Andrew'] }), /Jane[\s\S]*\[strong precedent\] Andrew/);
  assert.equal(audience.contextFor({ persona: 'Nico' }), null, "didn't work: left out");
  assert.equal(audience.contextFor({ accountId: FEEDME }), null, 'an empty entry: left out');
  const both = audience.contextFor({ accountId: MEME, persona: ['Jane', 'Jane'] });
  assert.ok(both.indexOf('Meme account') < both.indexOf('Jane'));
  assert.equal(both.match(/\] Jane/g).length, 1);
  assert.deepEqual(audience.entriesFor({ accountId: MEME, persona: 'Jane' }).map(s => [s.kind, s.name, s.strength]),
    [['account', 'Meme account', 'experiment'], ['person', 'Jane', 'experiment']]);
});

test('a long field is cut for the prompt; the page keeps it whole', () => {
  const long = `Watch: ${Array.from({ length: 80 }, (_, i) => `show${i}`).join(', ')}.`;
  const id = one(`SELECT id FROM brand_rules WHERE section = 'Audience context: Jane'`).id;
  run('UPDATE brand_rules SET rule = ? WHERE id = ?', `Who: 19.\n${long}`, id);
  const c = audience.contextFor({ persona: 'Jane' });
  const line = c.split('\n').find(l => l.includes('What they like'));
  assert.ok(line.length < 260 && line.endsWith('…'), line);
  assert.equal(audience.parse(`Who: 19.\n${long}`).fields.watch, long.slice(7));
});

test('reading a sheet: its fields, its lines in no field, where it comes from, the saves it names', () => {
  const s = audience.parse(MEME_TEXT);
  assert.deepEqual(Object.keys(s.fields), ['who', 'week', 'watch', 'listen', 'scroll', 'words', 'cringe', 'food', 'saves']);
  assert.deepEqual(s.rest, ['A line that is in no field stays as text.']);
  assert.deepEqual(s.from, ['vetto-brand, 8 Oct 2026', 'Radar saves']);
  assert.deepEqual(audience.saveIds(s.fields.saves), [67, 70, 71]);
  assert.deepEqual(audience.whoOf('Audience context: Meme account'), { kind: 'account', name: 'Meme account', key: 'meme' });
  assert.deepEqual(audience.whoOf('Audience context: Jane'), { kind: 'person', name: 'Jane', key: 'jane' });
  assert.equal(audience.whoOf('Audience: myths'), null);
  assert.equal(audience.sectionFor({ account: 'Dublura' }), 'Audience context: Dublura account');
  assert.equal(audience.sectionFor({ person: 'Nico' }), 'Audience context: Nico');
});

test('on the Brand brain a sheet sits in "Who we talk to", after Topics, as "Context: …"', () => {
  const p = view.place('Audience context: Meme account');
  assert.deepEqual([p.group, p.name], ['who', 'Context: Meme account']);
  assert.ok(p.rank > view.place('Territories').rank && p.rank < view.place('Voice').rank);
  assert.equal(view.place('Audience: myths').group, 'offer', 'the Offer group keeps its Audience entries');
});
