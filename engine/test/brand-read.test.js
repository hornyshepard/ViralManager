// The Brand brain, read (Option B, 8 Oct 2026; lib/brandview.js, routes/brand.js): 8 groups with plain names, one on
// screen; entries as plain text with Edit in place; the Audience's persons as cards; Yes and No on one line each, a No's
// reason as a label; the source as a "From:" note under an "i"; empty examples left out; Alina reads, with no fields.
// Names and text are display only: the database keeps every word.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const db = await import('../lib/db.js');
const { one, all, run } = db;
const view = await import('../lib/brandview.js');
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
const post = (u, body = {}, uid = 1) => fetch(base + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const ruleOf = section => one('SELECT * FROM brand_rules WHERE section = ? ORDER BY position LIMIT 1', section);
const entry = (page, id) => { const at = page.indexOf(`id="rule-${id}"`); return page.slice(at, page.indexOf('</article>', at)); };
const groupOf = (page, g) => { const at = page.indexOf(`data-group="${g}"`); return page.slice(at, page.indexOf('<section class="bb-group"', at + 10)); };

const ICP = `Jane, 19, student. Channel: TikTok. Goal: discover cool new places with tasty food. Pain: spends several minutes finding something new and interesting. What helps: the swipe way of choosing what to eat.
Nico, 26, corporate. Channels: TikTok Ads, word of mouth. Goal: order tasty food fast. Pain: has no time to cook at home. What helps: recommendations that adapt to him, group ordering.
Andrew, 21, fresh graduate / junior corporate. Channel: TikTok. Goal: order great food fast. Pain: does not want to spend a lot of time or money on food. What helps: group orders, offer pop-ups. (Source: FeedMe Brand deck.)`;
const VOICE = 'User-native: it should feel like a Gen-Z intern made it, not like marketing. Short, lowercase, in the language of memes and comments; the deck examples are in English. The name works as a phrase: "feed me plz, thanks". It is how we bring authenticity into an AI-slop content market, especially for memes and Gen-Z. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)';

test('the groups and plain names: every entry has one place; a new entry goes by its prefix', () => {
  assert.deepEqual(view.GROUPS.map(g => g.name).slice(0, 8), ['What our pieces show', 'Who we are', 'Who we talk to', 'How we sound', 'How we look',
    'Where we stop', 'What we offer', 'How we grow'], '8 groups, plain names');
  const seen = all('SELECT section, rule FROM brand_rules ORDER BY position').map(r => view.place(r.section, r.rule));
  assert.ok(seen.every(p => p.group !== 'more'), 'no seeded entry is left over');
  assert.deepEqual(view.place('ICP: who we talk to'), { group: 'who', name: 'Audience', rank: 4 });
  assert.equal(view.place('Territories').name, 'Topics');
  assert.equal(view.place('Trait 1', 'We are fun and playful, not serious.').name, 'Fun, not serious');
  assert.equal(view.place('Trait 3', 'We are progressive, bold and dynamic.').name, 'Bold, not traditional');
  assert.equal(view.place('Trait 2', 'We are ___, not ___.').name, 'Trait 2', 'a trait whose text changed keeps its own name');
  assert.equal(view.place('Caution', 'TikTok asks for its AI label on realistic AI content.').name, "TikTok's AI label");
  assert.equal(view.place('Final test').name, 'Group chat test');
  assert.deepEqual([view.place('Code: sound').group, view.place('Code: sound').name], ['look', 'Sound'], 'a new Code entry');
  assert.deepEqual([view.place('Moments: exam week').group, view.place('Moments: exam week').name], ['more', 'Moments: exam week']);
});

test('the text, read: the source leaves it for "From:", the persons become cards, a No reason becomes a label', () => {
  assert.deepEqual(view.splitSource(VOICE).from, ['Brand deck', 'Funnel Matrix deck']);
  assert.ok(!view.splitSource(VOICE).body.includes('Source:'));
  assert.equal(view.splitSource('Where: the Netherlands. (Confirmed, 4 Oct 2026.)').body, 'Where: the Netherlands. (Confirmed, 4 Oct 2026.)', 'facts in brackets stay');
  assert.deepEqual(view.splitSource('X. (Source: FeedMe Brand deck; features confirmed 4 Oct 2026.)').from, ['Brand deck', 'features confirmed 4 Oct 2026']);
  const p = view.people(view.splitSource(ICP).body);
  assert.deepEqual(p.people.map(x => `${x.name}, ${x.age}, ${x.role} · ${x.channel}`), ['Jane, 19, student · TikTok', 'Nico, 26, corporate · TikTok Ads, word of mouth',
    'Andrew, 21, fresh graduate / junior corporate · TikTok']);
  assert.deepEqual(p.people[0].fields, [{ label: 'Goal', value: 'discover cool new places with tasty food' },
    { label: 'Pain', value: 'spends several minutes finding something new and interesting' }, { label: 'Helps', value: 'the swipe way of choosing what to eat' }]);
  assert.deepEqual(view.people(`${ICP}\nAll three live in the Netherlands.`).rest, ['All three live in the Netherlands.'], 'a line that is not a person stays as text');
  assert.equal(view.people('Short, lowercase.'), null);
  for (const [no, tag] of [['"The easiest way to order food online." (Any delivery app could post it: no dish, no swipe, no name play.)', 'any brand in the category'],
    ['"When your friend orders a salad again 🙄" (It laughs at a person\'s choice, and any food account could post it.)', 'Laughs at a person'],
    ['"Perfect for students on a budget!" (Any app could post it. It has no FeedMe code and narrows the audience to students.)', 'Narrows the audience'],
    ['Boosting every post a little. (Spreads money over pieces nobody has tested.)', 'Untested spend'],
    ['"Up to 50% off your first order!" (An "up to" deal we do not have. Any app could post it.)', "Claims we can't make"],
    ['"Discover a world of culinary possibilities." (Corporate tone. Any delivery app could post it.)', 'Marketing voice'],
    ['A cartoon burger with a face saying "yum!" (Any food brand\'s mascot. It is not BLOB.)', "Any food brand's mascot"]]) {
    assert.equal(view.example(no).tag, tag, no);
  }
  assert.deepEqual(view.example('Content that feels marketed.'), { text: 'Content that feels marketed.', reason: '', tag: '' });
  assert.equal(view.words(' one  two\nthree '), 3);
});

test('the page: one group on screen, entries as text with Edit, persons as cards, From under the "i", no empty Yes or No', async () => {
  const icp = ruleOf('ICP: who we talk to') || { id: Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (1, 99, 'ICP: who we talk to', '', 'to confirm')`).lastInsertRowid) };
  run('UPDATE brand_rules SET rule = ?, yes_example = ?, no_example = ? WHERE id = ?', ICP, '', '', icp.id);
  const voice = ruleOf('Voice');
  run('UPDATE brand_rules SET rule = ?, yes_example = ?, no_example = ? WHERE id = ?', VOICE, 'babe wth is michelin / just feed me plz, thanks',
    '"The easiest way to order food online." (Any delivery app could post it: no dish, no swipe, no name play.)', voice.id);
  const before = { ...one('SELECT * FROM brand_rules WHERE id = ?', voice.id) };
  const page = (await get('/brand?g=who')).text;
  assert.equal(page.match(/<section class="bb-group"[^>]*>/g).filter(s => !s.includes('hidden')).length, 1, 'one group on screen');
  assert.match(page, /<section class="bb-group" id="g-who" data-group="who" aria-labelledby="h-who" >/);
  assert.match(page, /<a href="\/brand\?g=who" data-g="who" aria-current="true">\s*<span class="t">Who we talk to<\/span>/);
  assert.doesNotMatch(page, /name="(rule|section|yes|no|status)_/, 'no fields until Edit');
  // the place's own tabs (Brain · Characters, lib/html.js BRAND_TABS) are not group tabs
  assert.doesNotMatch(page.replace(/<nav class="tabs" aria-label="Section">[\s\S]*?<\/nav>/, ''), /doc-toc|class="tabs"/, 'no long list of anchors, no tabs');

  const a = entry(page, icp.id);
  assert.match(a, /<h3>Audience<\/h3>/);
  assert.equal((a.match(/class="bb-person"/g) || []).length, 3, 'three small cards');
  assert.match(a, /<b>Jane, 19<\/b><span>Student · TikTok<\/span>/);
  assert.match(a, /<dt>Goal<\/dt><dd>discover cool new places with tasty food<\/dd>/);
  assert.match(a, /<div class="bb-note">From: Brand deck\.( Since \d+ \w+\.)?<\/div>/, 'the source under the "i"');
  assert.doesNotMatch(a, /Source:|class="bb-yn"/, 'no source in the text; no empty Yes or No');
  assert.match(a, new RegExp(`href="/brand\\?g=who&amp;entry=${icp.id}#rule-${icp.id}" aria-label="Edit Audience">Edit</a>`));

  const v = entry((await get('/brand?g=sound')).text, voice.id);
  assert.match(v, /<div class="bb-text" data-long><p>User-native: it should feel like a Gen-Z intern made it/, 'plain text, folded when long');
  assert.match(v, /<summary><span class="o">Read all · 54 words<\/span>/);
  assert.match(v, /<div class="bb-note">From: Brand deck, Funnel Matrix deck\. Since/);
  assert.match(v, /<span class="k">Yes<\/span><span class="clip" tabindex="0">babe wth is michelin \/ just feed me plz, thanks<\/span><\/p>/);
  assert.match(v, /<span class="k">No<\/span><span class="clip" tabindex="0">&quot;The easiest way to order food online\.&quot;<\/span><span class="pill">any brand in the category<span class="sr-only">: Any delivery app could post it: no dish, no swipe, no name play\.<\/span><\/span>/,
    'the reason as a label, the whole reason for a screen reader');
  assert.deepEqual({ ...one('SELECT * FROM brand_rules WHERE id = ?', voice.id) }, before, 'reading changes nothing');
});

test('Edit in place: the entry becomes its form; Save writes it, makes a version and comes back to its group', async () => {
  const voice = ruleOf('Voice');
  const page = (await get(`/brand?g=sound&entry=${voice.id}`)).text;
  const form = page.slice(page.indexOf(`id="rule-${voice.id}"`) - 80, page.indexOf('</form>', page.indexOf(`id="rule-${voice.id}"`)));
  assert.match(form, /<form method="post" action="\/brand" class="bb-entry bb-edit" id="rule-\d+" data-dirty>/);
  for (const f of ['section_', 'rule_', 'yes_', 'no_', 'status_']) assert.ok(form.includes(`name="${f}${voice.id}"`), f);
  assert.equal((page.match(/<textarea name="rule_/g) || []).length, 1, 'only this entry is a form');
  const v = db.brandVersion();
  const r = await post('/brand', { g: 'sound', [`section_${voice.id}`]: 'Voice', [`rule_${voice.id}`]: 'Short, lowercase.', [`yes_${voice.id}`]: voice.yes_example,
    [`no_${voice.id}`]: '', [`status_${voice.id}`]: 'to confirm' });
  assert.match(decodeURIComponent(r.headers.get('location')), new RegExp(`^/brand\\?g=sound&ok=Saved as version ${v + 1}#rule-${voice.id}$`));
  assert.equal(one('SELECT rule FROM brand_rules WHERE id = ?', voice.id).rule, 'Short, lowercase.');
  assert.equal((await post(`/brand`, { [`section_${voice.id}`]: 'Voice' }, 2)).status, 403, 'only Dumitru edits');
});

test('a strength from its menu: one entry, a new version; nothing else changes', async () => {
  const humour = ruleOf('Humour');
  const before = { ...humour };
  assert.equal((await post(`/brand/rules/${humour.id}/strength`, { status: 'ok' }, 2)).status, 403);
  const r = await post(`/brand/rules/${humour.id}/strength`, { status: 'ok' });
  assert.match(decodeURIComponent(r.headers.get('location')), new RegExp(`^/brand\\?g=sound&ok=Humour: Strong precedent\\. Saved as version \\d+#rule-${humour.id}$`));
  const after = one('SELECT * FROM brand_rules WHERE id = ?', humour.id);
  assert.deepEqual({ ...after, status: before.status }, before, 'only the status');
  assert.equal(after.status, 'ok');
  assert.match(decodeURIComponent((await post(`/brand/rules/${humour.id}/strength`, { status: 'certain' })).headers.get('location')), /err=Choose a strength/);
  assert.equal((await post('/brand/rules/99999/strength', { status: 'ok' })).status, 404);
});

test('Alina reads: no fields, no Edit, no menus; an empty entry stays out; Dumitru sees it', async () => {
  const empty = Number(run(`INSERT INTO brand_rules (brand_id, position, section, rule, status) VALUES (1, 98, 'Code: sound', '', 'to fill')`).lastInsertRowid);
  const alina = (await get('/brand?g=look', 2)).text;
  assert.doesNotMatch(alina, /<textarea|<select|bb-edit-btn|name="status"|Add a precedent/);
  assert.match(alina, /<span class="pill">(Experiment|Strong precedent|Open)<\/span>/);
  assert.match(alina, /The owner or an editor edits this page\./);
  assert.ok(!alina.includes(`id="rule-${empty}"`), 'an entry with nothing written stays out for her');
  const dumitru = (await get('/brand?g=look')).text;
  assert.match(entry(dumitru, empty), /<h3>Sound<\/h3>[\s\S]*Nothing written yet\./);
  assert.match(groupOf(dumitru, 'look'), /id="end-clip"/, 'the end clip sits in How we look');
});
