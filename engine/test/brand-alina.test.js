// What Alina sees on the Brand brain (Option B, 8 Oct 2026; vetto-brand text.md §4.7): the same groups, read; no
// fields, no menus, no Edit, no suggestions; only "N suggestions wait for Dumitru". Dumitru sees Review instead.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const { one } = await import('../lib/db.js');
const proposals = await import('../lib/proposals.js');
const { createApp } = await import('../server.js');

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
after(() => server.close());
const get = async (u, uid = 1) => { const r = await fetch(base + u, { headers: { cookie: cookies[uid] } }); return { status: r.status, text: await r.text() }; };
const voice = () => one(`SELECT * FROM brand_rules WHERE section = 'Voice'`);

test('nothing waits: no line for Alina, no Review for Dumitru', async () => {
  assert.equal(proposals.pending().length, 0);
  assert.doesNotMatch((await get('/brand', 2)).text, /wait for the owner|waits for the owner/);
  assert.doesNotMatch((await get('/brand')).text, /class="bb-review"/);
});

test('Alina: the groups, read; "N suggestions wait for Dumitru"; no fields, menus, Edit or cards', async () => {
  proposals.propose({ ruleId: voice().id, yes: 'no thoughts just swiping', source: 'test' });
  assert.match((await get('/brand', 2)).text, /<p class="bb-wait"><span class="dot" aria-hidden="true"><\/span>1 suggestion waits for the owner or an editor\.<\/p>/);
  proposals.propose({ ruleId: voice().id, text: 'Short, lowercase.', source: 'test' });
  proposals.propose({ ruleId: voice().id, text: 'Short, lowercase, in meme language.', source: 'test', kind: 'summary' });
  for (const g of ['shows', 'are', 'who', 'sound', 'look', 'stop', 'offer', 'grow', 'review']) {
    const page = (await get(`/brand?g=${g}`, 2)).text;
    assert.match(page, /3 suggestions wait for the owner or an editor\./, g);
    assert.doesNotMatch(page, /name="(rule|section|yes|no|status|summary|pstrength)_\d+|name="status"|<select|<textarea/, `${g}: no fields or menus`);
    assert.doesNotMatch(page, /bb-edit-btn|\/brand\/proposals\/|class="bb-sugg|data-g="review"|class="bb-review"|Add a precedent|Suggest updates/, `${g}: no Edit, no suggestions`);
    assert.match(page, /<nav class="bb-groups" aria-label="Brand brain groups">/, `${g}: the same groups`);
  }
  assert.match((await get('/brand?g=review', 2)).text, /<section class="bb-group" id="g-(shows|are)"[^>]*aria-labelledby="h-\1" >/, 'Review is Dumitru\'s: she lands on the first group');
  const dumitru = (await get('/brand?g=sound')).text;
  assert.doesNotMatch(dumitru, /wait for the owner/);
  assert.match(dumitru, /<div class="bb-review"><p><b>3 suggestions<\/b><\/p><a class="button primary" href="\/brand\?g=review">Review<\/a><\/div>/);
});
