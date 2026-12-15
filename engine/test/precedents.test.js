// Precedents as data (production plan, step 1.1; Dumitru, 7 Oct 2026: for content there are no rules, only precedents).
// The brand brain's entries read as precedents with nothing migrated or lost, and the prompts read the same rows as
// before. The pieces make precedents too: the voice is read from every finished piece's words (with the same numbers as
// the text check's hints), production records the look, the font, the branding and the recipe, publishing attaches the
// posts and numbers. A precedent starts as an experiment, and only a person changes its strength. Claude runs in demo
// mode (blank key): nothing is paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-precedents-'));
const env = {
  ENGINE_DATA_DIR: dir, ENGINE_ENV_FILE: path.join(dir, 'none.env'), ENGINE_OEMBED: 'off', ENGINE_VIDEO_PACK: 'off', ENGINE_KB_SYNC: 'off',
  ENGINE_KB_DIR: path.join(dir, 'kb'), ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_AUTO_DEVELOP: 'off', APP_PASSWORD: 'test-password-only',
  ANTHROPIC_API_KEY: '', TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '', PUBLIC_BASE_URL: 'http://localhost:0', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '',
};
Object.assign(process.env, env);

const db = await import('../lib/db.js');
const { one, all, run } = db;
const { createApp } = await import('../server.js');
const P = await import('../lib/precedents.js');
const tc = await import('../lib/textcheck.js');
const proposals = await import('../lib/proposals.js');

let server, base;
const cookies = {};
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const uid of [1, 2]) {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
    cookies[uid] = r.headers.get('set-cookie').split(';')[0];
  }
  (await import('../lib/db.js')).run("UPDATE memberships SET role = 'viewer' WHERE user_id = 2");   // Alina reads: owners and editors edit the Brain now (Dec 2026), a viewer reads only
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const block = (page, id) => { const at = page.indexOf(`id="${id}"`); return page.slice(at, page.indexOf('</article>', at)); };

// A finished piece with these words (the first is the hook), as the app stores an upload's words.
const piece = (words, { status = 'done', branding = null } = {}) => Number(run(`INSERT INTO productions (brand_id, kind, title, status, overlay, branding) VALUES (1, 'upload', ?, ?, ?, ?)`,
  words[0], status, JSON.stringify({ beats: words.map(text => ({ text })) }), branding).lastInsertRowid);
const ids = {};

test('the brand brain\'s entries read as precedents, nothing lost, and the prompts read the same rows as before', () => {
  const rows = all('SELECT * FROM brand_rules ORDER BY position');
  const list = P.entries();
  assert.equal(list.length, rows.length, 'one precedent per entry');
  rows.forEach((r, i) => {
    const e = list[i];
    assert.deepEqual([e.ruleId, e.value, e.description, e.yes, e.no], [r.id, r.rule, r.section, r.yes_example, r.no_example], r.section);
    assert.equal(e.strength, { ok: 'strong', fixed: 'strong', 'to confirm': 'experiment' }[r.status] || 'open');
    assert.ok(e.since && e.sinceVersion, 'its date, from the brand brain\'s versions');
  });
  assert.deepEqual(['Voice', 'Territories', 'Code: typeface', 'Caution', 'Offer: proof', 'Trait 1'].map(s => P.kindOfSection(s)),
    ['voice', 'territory', 'font', 'caution', 'offer', 'persona']);
  assert.deepEqual(list.find(e => e.description === 'Voice').kinds, ['casing', 'name', 'hook_length', 'voice'], 'the voice evidence shows under Voice');

  // The prompts: what #71 produced, line for line, plus the fourth strength.
  const v71 = () => all(`SELECT * FROM brand_rules WHERE TRIM(rule) != '' ORDER BY position`)
    .filter(r => !r.rule.includes('___') && !db.LOOK_SECTIONS.test(r.section.trim())).map(r => {
      const ex = [r.yes_example && `YES: ${r.yes_example}`, r.no_example && `NO: ${r.no_example}`].filter(Boolean).join(' | ');
      return `- [${{ ok: 'strong precedent', fixed: 'strong precedent', 'to confirm': 'experiment' }[r.status] || 'open'}] ${r.section}: ${r.rule}${ex ? ` (${ex})` : ''}`;
    }).join('\n');
  run(`UPDATE brand_rules SET rule = 'Short, lowercase, meme language.', status = 'to confirm' WHERE section = 'Voice'`);
  assert.equal(db.brandText(), v71(), 'the same text as before');
  assert.match(db.brandText(), /^- \[experiment\] Voice: Short, lowercase, meme language\.$/m);
  assert.match(db.brandText(), /^- \[strong precedent\] Final test: /m);
  run(`UPDATE brand_rules SET status = 'did not work' WHERE section = 'Code: slogan'`);
  assert.match(db.brandText(), /^- \[didn't work\] Code: slogan: "Stop scrolling\. Just eat\."$/m, 'a precedent that did not work says so');
  assert.equal(P.entries().find(e => e.description === 'Code: slogan').strengthLabel, "Didn't work");
  run(`UPDATE brand_rules SET status = 'to confirm' WHERE section = 'Code: slogan'`);
});

test('the voice of the finished pieces, with the same numbers as the text check\'s hints', () => {
  ids.a = piece(['when the group chat cant pick', 'feedme picks']);
  ids.b = piece(['3am and the fridge is empty', 'feedme does it']);
  ids.c = piece(['Dinner Decided For You Tonight', 'Feed Me']);
  ids.d = piece(['no thoughts just swiping', 'FeedMe it']);
  ids.e = piece(['pov: you said you were not hungry and now you want everything', 'feed me plz']);
  ids.draft = piece(['Draft Words Here'], { status: 'draft' });

  const dry = P.syncPieces({ dryRun: true });
  assert.equal(dry.pieces, 5, 'the finished pieces only');
  assert.ok(dry.changes.length >= 13);
  assert.equal(one('SELECT COUNT(*) AS n FROM precedent_evidence').n, 0, 'a dry run records nothing');

  const casing = P.evidenceFor('casing');
  assert.equal(casing.summary, '4 of 5 finished pieces started their lines in lowercase, 1 with a capital.');
  assert.deepEqual([casing.basis, casing.total, casing.lean, casing.label, casing.under], ['finished', 5, 'lowercase', 'How the lines start', 'Voice']);
  assert.deepEqual(casing.values.map(v => [v.value, v.count, v.strength, v.source]), [['lowercase', 4, 'experiment', 'pieces'], ['capital', 1, 'experiment', 'pieces']],
    'a new precedent is an experiment');
  assert.deepEqual(casing.values[0].pieces.map(x => x.id), [ids.a, ids.b, ids.d, ids.e]);
  assert.deepEqual(casing.values[0].pieces[0], { ...casing.values[0].pieces[0], href: `/productions/${ids.a}`, stage: 'finished', posts: [], views: null });
  assert.equal(P.evidenceFor('name').summary, '"feedme" on 2 finished pieces, "Feed Me" on 1, "FeedMe" on 1.');
  assert.equal(P.evidenceFor('hook_length').summary, 'Finished hooks: 6 words in the middle (4 to 12), on 5 pieces.');
  assert.deepEqual(P.evidenceFor('hook_length').values.map(v => [v.value, v.count]), [['5-8 words', 3], ['1-4 words', 1], ['9 or more words', 1]]);

  // The text check counts the same pieces the same way.
  const t = tc.precedents();
  assert.equal(t.basis, casing.basis);
  assert.deepEqual(['lowercase', 'capital'].map(c => t.pieces.filter(x => x.casing === c).length), casing.values.map(v => v.count));
  assert.equal(t.pieces.filter(x => x.names.includes('feedme')).length, P.evidenceFor('name').values.find(v => v.value === 'feedme').count);

  // Safe to run again; it follows the words when they change.
  assert.equal(P.syncPieces().changes.length, 0, 'nothing twice');
  run('UPDATE productions SET overlay = ? WHERE id = ?', JSON.stringify({ beats: [{ text: 'No Thoughts, Just Swiping' }, { text: 'FeedMe it' }] }), ids.d);
  assert.equal(P.evidenceFor('casing').summary, '3 of 5 finished pieces started their lines in lowercase, 2 with a capital.', 'read again when the words change');
  run('UPDATE productions SET overlay = ? WHERE id = ?', JSON.stringify({ beats: [{ text: 'no thoughts just swiping' }, { text: 'FeedMe it' }] }), ids.d);
  assert.equal(P.evidenceFor('casing').summary, '4 of 5 finished pieces started their lines in lowercase, 1 with a capital.');
});

test('record: what a piece tried, replaced when recorded again; a note without a piece; never a strength', () => {
  const r = P.record({ kind: 'look', value: 'tiktok-classic', piece: ids.a, source: 'team choice', note: 'the default' });
  assert.deepEqual([r.kind, r.piece, r.precedents.length], ['look', ids.a, 1]);
  P.record({ kind: 'look', value: 'tiktok-classic', piece: ids.b });
  P.record({ kind: 'look', value: 'brand', piece: ids.c, reaction: 'edited', note: 'Alina made it branded' });
  P.record({ kind: 'look', value: 'tiktok-classic', piece: ids.a });   // again: still one row
  let look = P.evidenceFor('look');
  assert.equal(look.summary, '2 of 3 finished pieces used "tiktok-classic", 1 "brand".');
  assert.equal(look.under, 'Code: typeface');
  assert.equal(look.values[1].pieces[0].reaction, 'edited');
  assert.equal(look.values[1].pieces[0].note, 'Alina made it branded');
  // Recording another value for the same piece replaces it: a piece has one look.
  P.record({ kind: 'look', value: 'brand', piece: ids.b });
  look = P.evidenceFor('look');
  assert.deepEqual(look.values.map(v => [v.value, v.count]), [['brand', 2], ['tiktok-classic', 1]]);
  // Without a piece: a note on the precedent ("lowercase hooks had twice the share rate").
  P.record({ kind: 'casing', value: 'lowercase', source: 'result', note: 'lowercase hooks had twice the share rate in week 41' });
  const lower = P.evidenceFor('casing').values.find(v => v.value === 'lowercase');
  assert.deepEqual([lower.count, lower.notes[0].note, lower.notes[0].source], [4, 'lowercase hooks had twice the share rate in week 41', 'result']);
  // Any short kind is welcome; a new one is an experiment and reads from its slug.
  P.record({ kind: 'First frame', value: 'the food, close', piece: ids.a });
  const ff = P.evidenceFor('first_frame');
  assert.deepEqual([ff.label, ff.values[0].strength], ['First frame', 'experiment']);
  // What is refused, with a plain reason.
  assert.throws(() => P.record({ value: 'x', piece: ids.a }), /needs its kind/);
  assert.throws(() => P.record({ kind: 'look', piece: null }), /needs its value/);
  assert.throws(() => P.record({ kind: 'look', value: 'x', piece: 99999 }), /This piece does not exist/);
  assert.throws(() => P.record({ kind: 'look', value: 'x', piece: ids.a, source: 'gut' }), /Say where it comes from/);
  assert.throws(() => P.record({ kind: 'look', value: 'x', piece: ids.a, reaction: 'loved' }), /A reaction is used, edited, dismissed/);
  assert.throws(() => P.record({ kind: 'look', value: ['a', 'b'], piece: ids.a }), /One value per piece/);
  assert.throws(() => P.record({ kind: 'look', value: 'x', numbers: { views: 1 } }), /belong to a piece/);
  assert.throws(() => P.record({ kind: 'hook_length', value: 'many', piece: ids.a }), /number of words/);
  assert.equal(one(`SELECT COUNT(*) AS n FROM precedents WHERE strength != 'experiment'`).n, 0, 'nothing but a person sets a strength');
});

test('a person\'s own record for a piece stays: the reading of the words leaves it', () => {
  P.record({ kind: 'casing', value: 'capital', piece: ids.e, source: 'team choice', reaction: 'edited', note: 'we will capitalise it when it is posted' });
  P.syncPieces();
  const row = one(`SELECT p.value, e.source FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.kind = 'casing' AND e.production_id = ?`, ids.e);
  assert.deepEqual({ ...row }, { value: 'capital', source: 'team choice' });
  assert.equal(P.evidenceFor('casing').summary, '3 of 5 finished pieces started their lines in lowercase, 2 with a capital.');
  P.record({ kind: 'casing', value: 'lowercase', piece: ids.e, source: 'pieces' });
});

test('the Brand brain: the evidence under Voice, "What the pieces show" with links, and strengths Dumitru sets', async () => {
  const page = (await get('/brand')).text;
  assert.match(page, /<h2 id="h-shows">What our pieces show<\/h2>/);
  assert.match(page, /<a href="\/brand\?g=shows" data-g="shows" aria-current="true">\s*<span class="t">What our pieces show<\/span>/, 'first in the groups, and open first');
  const pieces = page.slice(page.indexOf('id="g-shows"'), page.indexOf('</section>', page.indexOf('id="g-shows"')));
  assert.match(pieces, /id="pieces-casing">\s*<details><summary><span class="what">How the lines start<\/span><span class="val"><b>Lowercase<\/b> <span>· 4 of 5 pieces<\/span><\/span><\/summary>/,
    'one line: the thing, the value on most pieces, the figure');
  assert.match(pieces, /Read from every finished piece\./);
  for (const id of [ids.a, ids.b, ids.d, ids.e]) assert.ok(pieces.includes(`<a href="/productions/${id}"`), `#${id} links to its piece`);
  assert.match(pieces, /lowercase hooks had twice the share rate in week 41/, 'a note from the results');
  const lower = P.evidenceFor('casing').values.find(v => v.value === 'lowercase');
  assert.match(pieces, new RegExp(`<select name="pstrength_${lower.id}" aria-label="Strength of lowercase"><option value="strong" >Strong precedent</option><option value="experiment" selected>Experiment</option>`));
  const voice = one(`SELECT id FROM brand_rules WHERE section = 'Voice'`).id;
  const v = block(page, `rule-${voice}`);
  assert.match(v, /<b>How the lines start:<\/b> 4 of 5 finished pieces started their lines in lowercase, 1 with a capital\. <a href="\/brand\?g=shows#pieces-casing">The pieces<\/a>/);
  assert.match(v, /<b>Hook length:<\/b> Finished hooks: 6 words in the middle \(4 to 12\), on 5 pieces\./);
  assert.match(v, /<div class="bb-note">Since \d+ \w+\./, 'since when it is in the brand brain, under the "i"');
  assert.doesNotMatch(block(page, `rule-${one(`SELECT id FROM brand_rules WHERE section = 'Humour'`).id}`), /bb-proof/, 'no evidence line where the pieces add nothing');

  // A person sets the strength; Alina sees it, Dumitru sets it.
  const editor = (await get('/brand', 2)).text;
  assert.doesNotMatch(editor, /name="pstrength_/);
  assert.match(editor, /<b>Lowercase<\/b>[\s\S]*?<span class="pill">Experiment<\/span>/);
  assert.equal((await post('/brand', { [`pstrength_${lower.id}`]: 'strong' }, 2)).status, 403);
  const r = await post('/brand', { [`pstrength_${lower.id}`]: 'strong', pstrength_99999: 'strong', [`pstrength_${lower.id + 1}`]: 'nonsense' });
  assert.equal(r.status, 302);
  const after = one('SELECT * FROM precedents WHERE id = ?', lower.id);
  assert.deepEqual([after.strength, after.set_by], ['strong', 1]);
  assert.equal(P.evidenceFor('casing').values[0].strengthLabel, 'Strong precedent');
  assert.match((await get('/brand')).text, /<option value="strong" selected>Strong precedent<\/option>/);
  assert.throws(() => P.setStrength(lower.id, 'certain'), /A strength is one of/);
});

test('the suggestions\' reactions (used, edited, dismissed) show under their entry', async () => {
  const voice = one(`SELECT id FROM brand_rules WHERE section = 'Voice'`).id;
  const a = proposals.propose({ ruleId: voice, yes: 'no thoughts just swiping', source: 'test' });
  const b = proposals.propose({ ruleId: voice, no: 'Order Now And Save', source: 'test' });
  const c = proposals.propose({ ruleId: voice, text: 'Short, lowercase, meme language. Hooks of 5-8 words.', source: 'test' });
  proposals.use(a, 1);
  proposals.dismiss(b, 1);
  proposals.editedIn(c, 1);
  assert.deepEqual(all('SELECT decided_how FROM brand_proposals WHERE id IN (?, ?, ?) ORDER BY id', a, b, c).map(x => x.decided_how), ['use', 'dismiss', 'edit']);
  const e = P.entries().find(x => x.ruleId === voice);
  assert.deepEqual(e.reactions, { used: 1, edited: 1, dismissed: 1 });
  assert.equal(e.source, 'proposal');
  assert.match(block((await get('/brand')).text, `rule-${voice}`), /Suggestions: 1 used, 1 edited, 1 dismissed\./);
});

test('once anything is posted, the posted pieces count, with their links and numbers', () => {
  run(`UPDATE productions SET tiktok_video_id = 'v1', tiktok_share_url = 'https://www.tiktok.com/@feedmeplzthanks/video/1' WHERE id = ?`, ids.b);
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, shares) VALUES (1, ?, 'tiktok', 900, 3), (1, ?, 'tiktok', 1500, 9)`, ids.b, ids.b);
  const res = P.attachResult({ piece: ids.b, post: 'https://www.instagram.com/reel/abc', numbers: { downloads: 7, views: 1300, junk: 'x' }, note: 'Instagram, same day' });
  assert.deepEqual(res.numbers, { downloads: 7, views: 1300 }, 'only numbers are kept');
  P.attachResult({ piece: ids.b, numbers: { downloads: 9 } });
  const casing = P.evidenceFor('casing');
  assert.equal(casing.basis, 'posted');
  assert.equal(casing.summary, '1 of 1 posted pieces started their lines in lowercase (best 1,500 views).');
  const lower = casing.values.find(v => v.value === 'lowercase');
  assert.deepEqual([lower.count, lower.others, lower.bestViews], [1, 3, 1500], 'the finished pieces wait as "not posted yet"');
  const b = lower.pieces[0];
  assert.deepEqual(b.posts, ['https://www.tiktok.com/@feedmeplzthanks/video/1', 'https://www.instagram.com/reel/abc']);
  assert.deepEqual([b.stage, b.numbers.downloads, b.numbers.shares, b.views], ['posted', 9, 9, 1500], 'the newest numbers, merged');
  assert.equal(tc.precedents().basis, 'posted', 'the text check counts the posted pieces too');
  assert.throws(() => P.attachResult({ piece: ids.b }), /Attach a post link, numbers or a note/);
  assert.throws(() => P.attachResult({ piece: ids.b, post: 'tiktok.com/x' }), /starts with https/);
  assert.throws(() => P.attachResult({ post: 'https://x.y' }), /Say which piece/);
});

test('recordPiece: the voice from the words, the branding from the piece, the rest as the team chose it', () => {
  const id = piece(['me when the group chat says anything', 'FeedMe it'], { branding: 'human' });
  const out = P.recordPiece(id, { look: 'tiktok-classic', font: 'TikTok Sans', recipe: 'meme-on-original', format: '', territory: null });
  assert.deepEqual(Object.keys(out).sort(), ['branding', 'font', 'look', 'recipe']);
  const kinds = all(`SELECT p.kind, p.value, e.source FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE e.production_id = ? ORDER BY p.kind`, id)
    .map(r => `${r.kind}=${r.value} (${r.source})`);
  assert.deepEqual(kinds, ['branding=human (team choice)', 'casing=lowercase (pieces)', 'font=TikTok Sans (team choice)', 'hook_length=5-8 words (pieces)',
    'look=tiktok-classic (team choice)', 'name=FeedMe (pieces)', 'recipe=meme-on-original (team choice)']);
  assert.equal(one(`SELECT description FROM precedents WHERE kind = 'branding' AND value = 'human'`).description, 'Branding: Human, no brand');
  assert.throws(() => P.recordPiece(null), /Say which piece/);
});

test('"Didn\'t work": a person marks an entry on the page, and the text check stops leaning on it', async () => {
  const voice = one(`SELECT * FROM brand_rules WHERE section = 'Voice'`);
  assert.equal(tc.precedents().voice.lean, 'lowercase');
  const form = { [`section_${voice.id}`]: voice.section, [`rule_${voice.id}`]: voice.rule, [`yes_${voice.id}`]: voice.yes_example, [`no_${voice.id}`]: voice.no_example, [`status_${voice.id}`]: 'did not work' };
  await post('/brand', form);
  assert.equal(one('SELECT status FROM brand_rules WHERE id = ?', voice.id).status, 'did not work');
  assert.match(db.brandText(), /^- \[didn't work\] Voice: /m);
  assert.deepEqual(tc.precedents().voice, { lean: null, strength: 'open' });
  assert.match(block((await get('/brand')).text, `rule-${voice.id}`), /<option value="did not work" selected>Didn&#39;t work<\/option>/);
  await post('/brand', { ...form, [`status_${voice.id}`]: 'to confirm' });
});

test('/brand/precedents.json: the precedents as data, for other tools', async () => {
  const r = await fetch(`${base}/brand/precedents.json`, { headers: { cookie: cookies[2] } });
  const j = await r.json();
  assert.deepEqual(j.strengths, P.STRENGTH_LABELS);
  assert.equal(j.basis, 'posted');
  assert.ok(j.kinds.some(k => k.kind === 'casing' && k.summary.startsWith('1 of 1 posted pieces')));
  assert.deepEqual(j.entries.find(e => e.description === 'Voice').evidence, ['casing', 'name', 'hook_length']);
  assert.equal(j.entries.length, one('SELECT COUNT(*) AS n FROM brand_rules').n);
});

test('npm run precedents:sync -- --brand feedme --dry-run says what it would record and records nothing; no brand, no run', () => {
  const id = piece(['brand new piece here', 'feedme']);
  const rows = one('SELECT COUNT(*) AS n FROM precedent_evidence').n;
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'precedents.js');
  assert.throws(() => execFileSync(process.execPath, [script, '--dry-run'], { env: { ...process.env, ...env }, encoding: 'utf8', stdio: 'pipe' }),
    /Say which brand with --brand/);
  assert.throws(() => execFileSync(process.execPath, [script, '--brand', 'nobody'], { env: { ...process.env, ...env }, encoding: 'utf8', stdio: 'pipe' }),
    /No live brand "nobody"/);
  const out = execFileSync(process.execPath, [script, '--brand', 'feedme', '--dry-run'], { env: { ...process.env, ...env }, encoding: 'utf8' });
  assert.match(out, new RegExp(`Would record #${id} how the lines start: "lowercase"`));
  assert.equal(one('SELECT COUNT(*) AS n FROM precedent_evidence').n, rows, 'nothing recorded');
  const real = execFileSync(process.execPath, [script, '--brand', 'feedme'], { env: { ...process.env, ...env }, encoding: 'utf8' });
  assert.match(real, new RegExp(`Recorded #${id} how the lines start: "lowercase"`));
  assert.match(real, /How the lines start: \d+ of \d+ posted pieces/);
});
