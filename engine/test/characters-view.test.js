// What the character pages look like (routes/characters-view.js, lib/html.js face/castChip, vetto-design 11 Oct 2026):
// the tab under Brand brain, the cards, the sheet in short (outfit rows, what never changes), "Put a character in" as a
// chat in focus mode, the faces in ⌘K, the instructions' length in the cost "i". The test's own sheets
// (test/fixtures/characters); nothing is paid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'characters');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-characters-view-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), ENGINE_CHARACTERS_DIR: FIXTURES });

const view = await import('../routes/characters-view.js');
const { castChip, face, lookShort } = await import('../lib/html.js');
const { run } = await import('../lib/db.js');
const { createApp } = await import('../server.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'uid=1&password=test-password-only' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const get = async u => { const r = await fetch(base + u, { headers: { cookie } }); return { status: r.status, text: await r.text(), type: r.headers.get('content-type') }; };
const primaries = t => (t.match(/class="(?:button )?primary"/g) || []).length;

test('the outfit in rows with its colours, the rules in short', () => {
  assert.deepEqual(view.outfitRows('A plain boxy pale-blue jacket as one rigid block with a standing collar of two triangles, open over a plain white crew-neck tee that glows slightly, plain baggy dark grey trousers with each leg one block, and chunky white sneakers, each one block, no laces.'),
    [{ text: 'Boxy pale-blue jacket', colour: '#A2B8D7' }, { text: 'White crew-neck tee', colour: '#F4F5F2' }, { text: 'Baggy dark grey trousers', colour: '#3B3A44' }, { text: 'Chunky white sneakers', colour: '#F4F5F2' }]);
  assert.deepEqual(view.outfitRows('A short pale-blue cotton zip-up jacket with a small stand-up collar and no lapels, worn open over a plain white crew-neck T-shirt, washed black baggy jeans and chunky white leather sneakers.').map(r => r.text),
    ['Short pale-blue cotton zip-up jacket', 'White crew-neck T-shirt', 'Washed black baggy jeans', 'Chunky white leather sneakers']);
  assert.deepEqual(view.outfitRows('Whatever he likes.'), [{ text: 'Whatever he likes', colour: null }], 'a sentence it cannot split stays one row');
  assert.equal(view.shortRule('the short pentagon face with the pointed chin, not much longer than it is wide'), 'Short pentagon face with the pointed chin');
  assert.equal(view.shortRule('calm, ordinary, slightly blank; young and smooth-faced'), 'Calm, ordinary, slightly blank');
  assert.equal(view.shortRule('a calm, ordinary young man, like someone filmed on a phone'), 'Calm, ordinary young man');
});

test('a name never alone: the face and the look go with it', () => {
  const chip = String(castChip({ name: 'Fred May', character: 'fred-may' }, { remove: { action: '/x', fields: { cast: 'fred-may' } }, of: 'the plan' }));
  assert.match(chip, /<span class="cast"><span class="face s24"><img src="\/characters\/fred-may\/face\?w=96" alt=""/);
  assert.match(chip, /<a href="\/characters\/fred-may">Fred May<\/a><\/span><span class="look">PS2<\/span>/);
  assert.match(chip, /<form method="post" action="\/x"><input type="hidden" name="cast" value="fred-may"><button class="x" aria-label="Take Fred May out of the plan">/);
  assert.match(String(castChip({ name: 'Sam' })), /<span class="cast"><span class="nm">Sam<\/span><\/span>/, 'someone without a sheet keeps the name only');
  assert.match(String(face('frank-mey', { size: 40 })), /face s40[\s\S]*\?w=160/);
  assert.equal(lookShort('realistic'), 'Real');
});

test('/characters: a tab of Brand brain, two cards, the face in its small size', async () => {
  const t = (await get('/characters')).text;
  const core = t.match(/<nav class="veil-rows" aria-label="Core tabs">([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...core.matchAll(/<span class="veil-n">([^<]+)<\/span>/g)].map(m => m[1]), ['Overview', 'Brain', 'Rules', 'Almanac', 'Characters', 'What we found', 'Test file', 'What Vetto did']);
  assert.match(core, /<a class="veil-row cur" href="\/characters"[^>]*aria-current="page">/);
  assert.match(t, /data-frame-space="core"/, 'Core is the space');
  assert.match(t, /<ul class="chars">/);
  assert.match(t, /href="\/characters\/put\?character=fred-may">[\s\S]*?Make something with him/);
  assert.match(t, /Nobody Yet[\s\S]*?See his pictures/, 'without an approved picture: his pictures, not the flow');
  assert.equal(primaries(t), 0, 'two equal actions, no Spectrum');
  assert.equal((await get('/characters/fred-may/face?w=96')).type, 'image/jpeg');
  assert.equal((await get('/characters/someone/face')).status, 404);
  assert.match((await get('/brand')).text, /<a class="veil-row cur" href="\/brand"[^>]*aria-current="page"><span class="veil-n">Brain<\/span>[\s\S]*?<a class="veil-row" href="\/characters"/);
});

test('one sheet: the one primary starts the flow with him; outfit, never changes, the full words closed', async () => {
  const t = (await get('/characters/fred-may')).text;
  assert.match(t, /<a class="button primary" href="\/characters\/put\?character=fred-may">/);
  assert.equal(primaries(t), 1);
  assert.match(t, /<h2 id="h-outfit">Outfit<\/h2>/);
  assert.match(t, /<h2 id="h-never">Never changes<\/h2>/);
  assert.match(t, /<details class="more"><summary>The full description, as Vetto reads it/);
  assert.match(t, /class="ref [^"]*"[\s\S]*?width="\d+" height="\d+"/, 'a picture has its shape before it loads');
});

test('"Put a character in": a chat on a page of its own, the whole phone, one thing at a time', async () => {
  const start = (await get('/characters/put')).text;
  assert.match(start, /<body class="app focus"[ >]/);
  assert.match(start, /<div class="focusbar"><a class="button quiet icon" href="\/characters" aria-label="Close\. Nothing is made until you say yes">/);
  assert.match(start, /What goes in\? A video or a photo\./);
  assert.match(start, /<nav class="seg" aria-label="Where from">/);
  const upload = (await get('/characters/put?from=upload')).text;
  assert.match(upload, /<input type="file" name="file"/);
  assert.match(upload, /<li class="turn v " data-wait="file"><p class="say">Who goes in\?<\/p>/, 'who waits for the file');
  assert.match(upload, /data-wait="file who"/, 'the line waits for both');
  assert.match(upload, /<input type="radio" id="w-nobody" disabled>/, 'a character without an approved picture shows, but cannot be picked');
  const pre = (await get('/characters/put?character=fred-may&from=upload')).text;
  assert.match(pre, /Fred May it is\. What does he go into\?/);
  assert.match(pre, /<input type="hidden" name="character" value="fred-may">/);
  assert.doesNotMatch(pre, /Who goes in\?/);
  assert.match(pre, /data-fill="say">Same moves, our own place<\/button>/);
  assert.equal(primaries(start) + primaries(upload) + primaries(pre), 0, 'nothing is spent here: no Spectrum');
});

test('⌘K finds the characters by name, with their face', async () => {
  const t = (await get('/radar')).text;
  const dlg = t.match(/<dialog class="cmdk" id="cmdk"[\s\S]*?<\/dialog>/)[0];
  assert.match(dlg, /<p class="grp" role="presentation">Characters<\/p><a class="opt" role="option" href="\/characters\/frank-mey" data-text="frank mey real look"><span class="gl"><span class="face s28">/);
  assert.match(dlg, /href="\/characters"[^>]*><span class="gl">[\s\S]*?Core · Characters/);
  assert.match(dlg, /href="\/characters\/put"[\s\S]*?Put a character in/);
});

test('the cost "i" says how long the instructions are, and warns past about 2,000 characters', () => {
  const id = Number(run(`INSERT INTO character_swaps (brand_id, character_id, source_kind, source_ref, source_title, media, meta, route, plan, status, estimate_usd)
    VALUES (1, 'fred-may', 'upload', NULL, 'An uploaded file', 'video', '{"duration":6,"duration_kept":6}', 'replace', '{"who_replaced":"the dancer","people":1,"scene":"a street at night","framing":"full"}', 'ready', 0.18)`).lastInsertRowid);
  const req = { path: `/characters/swaps/${id}`, query: {}, user: { id: 1, role: 'admin', name: 'Dumitru' }, session: { via: 'own' } };
  const s = { id, character_id: 'fred-may', source_kind: 'upload', source_title: 'An uploaded file', media: 'video', meta: '{"duration":6,"duration_kept":6}', route: 'replace',
    plan: '{"who_replaced":"the dancer","people":1,"scene":"a street at night","framing":"full"}', status: 'ready', estimate_usd: 0.18, calls: '[]', created_at: '2026-10-11 20:00:00' };
  const plain = view.swapPage(req, s);
  assert.match(plain, /Here is what I understood\./);
  assert.match(plain, /Fred May takes the place of the dancer\./);
  assert.match(plain, /The original sound stays\. 6 s\./);
  assert.match(plain, /data-prompt-chars="\d+">Instructions for the model \(Pruna\): [\d,]+ characters\./, 'the length from the estimate, in the cost "i"');
  // the line itself: nothing without the field, the model's name, the warning in its own words past about 2,000
  assert.equal(view.promptLine({}).html, '');
  assert.match(String(view.promptLine({ prompt_chars: 900, prompt_for: 'Pruna', prompt_warning: null }).html), /<p class="meta" data-prompt-chars="900">Instructions for the model \(Pruna\): 900 characters\.<\/p>/);
  const long = view.promptLine({ prompt_chars: 2400, prompt_for: 'Seedance', prompt_warning: 'The prompt for Seedance is 2,400 characters. Above about 2,000 a video model drops details.' });
  assert.equal(long.long, true);
  assert.match(String(long.html), /<p class="warn-text small" data-prompt-chars="2400">Instructions for the model \(Seedance\): 2,400 characters\. Above about 2,000 a video model drops details\.<\/p>/);
  assert.match(String(view.promptLine({ prompt_chars: 2400 }).html), /2,400 characters\. Long: a video model follows a shorter one better\./, 'an estimate without the warning field still warns');
});
