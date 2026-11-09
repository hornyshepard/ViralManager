// The brand's documents in Atlas (lib/brand-docs.js, routes/atlas-docs.js; Dumitru, 9 Nov 2026). The client writes them:
// Vetto fills nothing in, every text says who wrote it, every save keeps the one it replaced, and an earlier version can
// come back. Nothing here calls Claude or costs anything.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const { one, all } = await import('../lib/db.js');
const docs = await import('../lib/brand-docs.js');
const { createApp } = await import('../server.js');

let server, base, cookie;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'uid=1&password=test-password-only' })).headers.get('set-cookie').split(';')[0];
});
after(() => server.close());

const get = async url => { const r = await fetch(base + url, { headers: { cookie } }); return { status: r.status, text: await r.text() }; };
const post = async (url, form = {}) => decodeURIComponent((await fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' } })).headers.get('location') || '');

test('seven documents, each with plain questions, and nothing written for the client', () => {
  assert.deepEqual(docs.KINDS, ['brand', 'journey', 'marketing', 'content', 'plan', 'campaign', 'measure']);
  for (const d of docs.DOCS) {
    assert.ok(d.name && d.line && d.sections.length >= 3, d.kind);
    assert.equal(new Set(d.sections.map(s => s.key)).size, d.sections.length, `${d.kind}: section keys are unique`);
    for (const s of d.sections) assert.match(s.q, /\?$/, `${d.kind}.${s.key} is a question`);
  }
  const fresh = docs.list();
  assert.equal(fresh.length, 7);
  assert.ok(fresh.every(d => d.written === 0 && d.last === null));
  assert.equal(one('SELECT COUNT(*) n FROM brand_docs').n, 0);
});

test('a save keeps who wrote it and the text it replaced; an earlier version comes back as a new one', () => {
  assert.deepEqual(docs.save('brand', 'known_for', '  First line\r\nsecond line ', 1), { changed: true });
  assert.deepEqual(docs.save('brand', 'known_for', 'First line\nsecond line', 1), { changed: false }, 'the same text again changes nothing');
  docs.save('brand', 'known_for', 'Another idea', 2);
  let d = docs.read('brand');
  const s = d.sections.find(x => x.key === 'known_for');
  assert.equal(s.text, 'Another idea');
  assert.equal(s.by, 2);
  assert.equal(s.versions, 1);
  assert.equal(d.written, 1);
  const h = docs.history('brand', 'known_for');
  assert.deepEqual(h.map(v => v.text), ['First line\nsecond line']);
  docs.restore('brand', 'known_for', h[0].id, 1);
  d = docs.read('brand');
  assert.equal(d.sections.find(x => x.key === 'known_for').text, 'First line\nsecond line');
  assert.deepEqual(docs.history('brand', 'known_for').map(v => v.text), ['Another idea', 'First line\nsecond line'], 'nothing is lost');
  docs.save('brand', 'known_for', '', 1);
  assert.equal(docs.read('brand').written, 0, 'an empty text clears the section');
  assert.equal(docs.history('brand', 'known_for').length, 3);
  assert.throws(() => docs.save('brand', 'nope', 'x', 1), /no such section/);
  assert.throws(() => docs.save('nope', 'known_for', 'x', 1), /no such document/);
});

test('a section of the client’s own sits under the fixed ones and can be taken out without losing its text', () => {
  assert.throws(() => docs.addOwn('content', '   ', 'x', 1), /title/);
  const key = docs.addOwn('content', 'What we never post', 'Recipes', 1);
  let d = docs.read('content');
  assert.equal(d.sections.at(-1).key, key);
  assert.equal(d.sections.at(-1).q, 'What we never post');
  assert.equal(d.sections.at(-1).own, true);
  docs.save('content', key, 'Recipes and prices', 1);
  assert.equal(docs.read('content').sections.at(-1).text, 'Recipes and prices');
  assert.throws(() => docs.removeOwn('content', 'themes'), /your own/);
  docs.removeOwn('content', key);
  d = docs.read('content');
  assert.ok(!d.sections.some(x => x.key === key));
  assert.equal(all('SELECT * FROM brand_doc_versions WHERE section = ?', key).length, 2, 'its history stays');
  assert.throws(() => docs.save('content', key, 'again', 1), /not there any more/);
});

test('the Documents tab of Atlas and a document page', async () => {
  const list = await get('/atlas/docs');
  assert.equal(list.status, 200);
  for (const d of docs.DOCS) assert.match(list.text, new RegExp(`href="/atlas/docs/${d.kind}"`));
  assert.match(list.text, /href="\/atlas\/docs"[^>]*aria-current/, 'the tab is lit');

  assert.match(await post('/atlas/docs/journey/stops', { text: 'One more app <b>on the phone</b>' }), /\/atlas\/docs\/journey\/edit\?ok=Saved\.#s-stops/);
  const page = await get('/atlas/docs/journey/edit');
  assert.equal(page.status, 200);
  assert.match(page.text, /What stops them from going on\?/);
  assert.match(page.text, /One more app &lt;b&gt;on the phone&lt;\/b&gt;/, 'the text is escaped');
  assert.match(page.text, /Written by /);
  assert.match(page.text, /1 of 5 sections written by you/);

  // read as a document: the headings and the text, no questions, the empty sections named once
  const doc = await get('/atlas/docs/journey');
  assert.equal(doc.status, 200);
  assert.match(doc.text, /<h2>What stops them<\/h2>/);
  assert.match(doc.text, /One more app &lt;b&gt;on the phone&lt;\/b&gt;/);
  assert.doesNotMatch(doc.text, /What stops them from going on\?/);
  assert.match(doc.text, /Not written yet: The steps, What they think, What they feel, Where they meet us/);
  assert.match(doc.text, /href="\/atlas\/docs\/journey\/edit"/);
  assert.match((await get('/atlas/docs/plan')).text, /Nothing written yet/);

  assert.match(await post('/atlas/docs/journey/own', { title: 'Who we lose', text: '' }), /Your section is added/);
  assert.match((await get('/atlas/docs/journey/edit')).text, /Who we lose/);
  assert.match(await post('/atlas/docs/journey/own', { title: '' }), /err=Give the section a title first/);
  assert.match(await post('/atlas/docs/journey/nope', { text: 'x' }), /err=There is no such section/);
  assert.equal((await get('/atlas/docs/nope')).status, 404);
  assert.equal((await get('/atlas/docs/nope/edit')).status, 404);
  assert.match((await get('/atlas/docs')).text, /1 of 6 sections written by you/);
});
