// The taste log (lib/taste.js): every no to something Vetto proposed is recorded, with one optional line of why given
// after the no ("Why? (optional)", never blocking it). The recent reasons reach the prompts as precedents (decisions
// .teamChoices, "What they said no to, and why", after the results) and the Brand brain's "What we're learning". Chips
// come from the team's own most-used reasons. No network, nothing paid.
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-taste-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });

const taste = await import('../lib/taste.js');
const decisions = await import('../lib/decisions.js');
const proposals = await import('../lib/proposals.js');
const { createApp } = await import('../server.js');
const { one, all, run } = await import('../lib/db.js');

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
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = async (u, uid = 1) => (await fetch(base + u, { headers: { cookie: cookies[uid] } })).text();
const post = (u, body, uid = 1, headers = {}) => fetch(base + u, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookies[uid], 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });
const fresh = () => run('DELETE FROM taste_reasons');

const later = () => new Promise(r => setTimeout(r, 5));

test('record keeps every no; only the ones with a why become lines, newest first', async () => {
  fresh();
  const bare = taste.record({ kind: 'radar_save', refId: 7, userId: 1, what: 'Bigger-Than-Life Chart' });
  taste.record({ kind: 'Brand Proposal', refId: 3, userId: 2, what: 'Voice: Use emoji', reason: 'not how we talk' });
  await later();
  assert.equal(one('SELECT kind FROM taste_reasons WHERE ref_id = 3').kind, 'brand_proposal', 'the kind is a slug');
  assert.deepEqual(taste.lines(), ['No to "Voice: Use emoji" (a Brand brain suggestion): not how we talk'], 'a bare no is no line');
  assert.equal(taste.explain(bare, 'too close to the original', { userId: 1 }), true);
  assert.deepEqual(taste.lines(), ['No to "Bigger-Than-Life Chart" (a Radar save): too close to the original',
    'No to "Voice: Use emoji" (a Brand brain suggestion): not how we talk'], 'the newest why first');
  assert.equal(taste.text({ limit: 1 }), '- No to "Bigger-Than-Life Chart" (a Radar save): too close to the original');
  assert.equal(taste.reasonOf('brand_proposal', 3), 'not how we talk');
  assert.equal(taste.reasonOf('brand_proposal', 99), '');
});

test('the why is added once, only by the person who said no; a new kind reads as its words', () => {
  fresh();
  const id = taste.record({ kind: 'campaign_route', refId: 1, userId: 2, what: 'Route B: the fridge confession' });
  assert.equal(taste.explain(id, 'too sad for a food app', { userId: 1 }), false, 'not Dumitru on Alina\'s no');
  assert.equal(taste.explain(id, '   ', { userId: 2 }), false, 'an empty why is nothing');
  assert.equal(taste.explain(id, 'too sad for a food app', { userId: 2 }), true);
  assert.equal(taste.explain(id, 'something else', { userId: 2 }), false, 'never over a why already given');
  assert.equal(taste.get(id).reason, 'too sad for a food app');
  const long = taste.record({ kind: 'some_new_gate', userId: 1, verdict: 'edit', reason: 'x'.repeat(500), what: 'the brief' });
  assert.equal(taste.get(long).reason.length, taste.REASON_MAX, 'one line, cut');
  assert.match(taste.lines({ limit: 1 })[0], /^Changed "the brief" \(some new gate\): x+…$/);
  assert.deepEqual(taste.lines({ verdict: 'no' }), ['No to "Route B: the fridge confession" (a campaign route): too sad for a food app']);
  assert.throws(() => taste.record({ kind: '', userId: 1 }), /kind/);
  assert.throws(() => taste.record({ kind: 'radar_save', verdict: 'maybe' }), /verdict/);
});

test('a no taken back (Restore) is no taste; demo text never reaches a line', () => {
  fresh();
  taste.record({ kind: 'radar_save', refId: 5, userId: 1, what: 'A save', reason: 'wrong link' });
  assert.equal(taste.withdraw('radar_save', 5), true);
  assert.equal(taste.withdraw('radar_save', 5), false);
  taste.record({ kind: 'brand_proposal', refId: 9, userId: 1, what: 'Voice: [demo] a line', reason: 'placeholder' });
  assert.deepEqual(taste.lines(), []);
});

test('chips: the team\'s own reasons for a no, the most used first, this kind\'s before the others\'', () => {
  fresh();
  const no = (kind, reason) => taste.record({ kind, userId: 1, reason, what: 'x' });
  no('radar_save', 'Too generic'); no('radar_save', 'too generic'); no('radar_save', 'too generic');
  no('brand_proposal', 'off-brand'); no('brand_proposal', 'off-brand');
  no('remix', 'copy, not a remix');
  no('remix', 'a reason far too long to fit on a small chip, so it stays free text');
  taste.record({ kind: 'campaign_brief', userId: 1, verdict: 'yes', reason: 'clear', what: 'brief' });
  assert.deepEqual(taste.chips().map(c => [c.reason, c.n]), [['too generic', 3], ['off-brand', 2], ['copy, not a remix', 1]], 'the newest spelling');
  assert.deepEqual(taste.chips({ kind: 'remix' }).map(c => c.reason), ['copy, not a remix', 'too generic', 'off-brand']);
  assert.deepEqual(taste.chips({ limit: 1 }).map(c => c.reason), ['too generic']);
});

test('teamChoices: "What they said no to, and why" comes right after the results, newest first, inside the budget', async () => {
  fresh();
  // One post with numbers, so the results block is there (lib/decisions.js, PR 147).
  const pid = Number(run(`INSERT INTO productions (brand_id, kind, status, title, tiktok_video_id) VALUES (1, 'upload', 'done', 'the fridge is lying', '123')`).lastInsertRowid);
  run(`INSERT INTO metric_snapshots (brand_id, production_id, source, views, shares) VALUES (1, ?, 'manual', 2000, 30)`, pid);
  taste.record({ kind: 'remix', refId: 1, userId: 2, what: 'POV: your group chat picks dinner', reason: 'copy, not a remix' });
  await later();
  taste.record({ kind: 'brand_proposal', refId: 2, userId: 1, what: 'Voice: say "yummy"', reason: 'nobody says yummy' });
  taste.record({ kind: 'radar_save', refId: 3, userId: 1, what: 'a save with no why' });
  const t = decisions.teamChoices();
  const lines = t.split('\n');
  assert.match(lines[0], /^- Their results, best share rate first: "the fridge is lying"/);
  assert.equal(lines[1], '- What they said no to, and why: "Voice: say "yummy"" (a Brand brain suggestion): nobody says yummy; "POV: your group chat picks dinner" (remixes of a save): copy, not a remix.');
  assert.ok(!t.includes('a save with no why'), 'a no without a why stays out of the prompt');
  // Many long reasons: the block is cut, the whole stays under the budget, and the results are still first.
  await later();
  for (let i = 0; i < 12; i++) taste.record({ kind: 'ad', refId: i, userId: 1, what: `ad ${i} ${'w'.repeat(100)}`, reason: `reason ${i} ${'r'.repeat(180)}` });
  for (let i = 0; i < 6; i++) run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text) VALUES (1, 1, 'user', ?)`, `make it louder ${'z'.repeat(200)}`);
  const big = decisions.teamChoices({ limit: 6 });
  assert.ok(big.length <= decisions.MAX_CHARS, `${big.length} characters`);
  assert.match(big.split('\n')[0], /^- Their results/);
  assert.match(big.split('\n')[1], /^- What they said no to, and why: "ad 11 /);
  run('DELETE FROM adapt_messages'); run('DELETE FROM metric_snapshots'); run('DELETE FROM productions');
});

test('the Brand brain\'s "What we\'re learning" shows the nos and their why, with the reason given most', async () => {
  fresh();
  taste.record({ kind: 'radar_save', refId: 4, userId: 2, what: 'Tram guy eats a whole pizza', reason: 'too generic' });
  await later();
  taste.record({ kind: 'remix', refId: 4, userId: 2, what: 'POV: tram pizza', reason: 'too generic' });
  const l = decisions.learning();
  const head = l.find(x => x.head);
  assert.equal(head.text, 'What you said no to, and why (most often: "too generic" 2 times):');
  assert.deepEqual(l.filter(x => x.no).map(x => [x.text, x.href]), [['No to "POV: tram pizza" (remixes of a save): too generic.', '/ideas/4'],
    ['No to "Tram guy eats a whole pizza" (a Radar save): too generic.', '/radar/4']]);
  const page = await get('/brand?g=shows');
  assert.match(page, /<b>What you said no to, and why \(most often: &quot;too generic&quot; 2 times\):<\/b>/);
  assert.match(page, /No to &quot;Tram guy eats a whole pizza&quot; \(a Radar save\): too generic\./);
});

test('Dismiss on a Brand brain suggestion: done at once, then "What\'s off?" with set reasons and the team\'s own; the why is saved after', async () => {
  fresh();
  taste.record({ kind: 'brand_proposal', userId: 1, what: 'older', reason: 'too formal' });
  const rule = one('SELECT id, section FROM brand_rules ORDER BY position LIMIT 1');
  const pid = proposals.propose({ ruleId: rule.id, text: 'Always end with a question.', source: proposals.LEARNED_SOURCE });
  const r = await post(`/brand/proposals/${pid}`, { do: 'dismiss' });
  assert.equal(r.status, 302);
  assert.equal(proposals.get(pid).status, 'dismissed', 'the no does not wait for a why');
  const where = new URL(r.headers.get('location'), base);
  const id = Number(where.searchParams.get('why'));
  const row = taste.get(id);
  assert.deepEqual([row.kind, row.ref_id, row.verdict, row.reason, row.user_id], ['brand_proposal', pid, 'no', '', 1]);
  assert.match(row.what, /Always end with a question\./);

  const html = await get(where.pathname + where.search);
  assert.match(html, new RegExp(`<div class="why-toast toast"[^>]*data-why="${id}"`));
  assert.match(html, /What's off\? <span class="muted">Optional\. Tap what fits, or say it\.<\/span>/);
  // the set reasons for something about the brand (lib/taste.js offGroups), then the team's own, then words
  assert.match(html, /aria-label="Fit"><span class="why-g">Fit<\/span><label class="chip why-tag"><input type="checkbox" name="pick" value="Not us">Not us<\/label>/);
  assert.match(html, /<input type="checkbox" name="pick" value="Wrong about us">/);
  assert.match(html, /<input type="checkbox" name="chip" value="too formal">too formal<\/label>/, 'the team\'s own reason, one tap');
  assert.doesNotMatch(html, /Not good enough/, 'never a bare "not good enough"');
  assert.doesNotMatch(await get(where.pathname + where.search, 2), /why-toast/, 'only the person who said no is asked');

  // Without JavaScript: a plain post, back to the page without ?why=, with a confirmation.
  const back = `${where.pathname}${where.search.replace(/[?&]why=\d+/, '')}`;
  const saved = await post(`/taste/${id}`, { reason: 'we never end on a question', back });
  const to = new URL(saved.headers.get('location'), base);
  assert.equal(to.pathname, '/brand');
  assert.equal(to.searchParams.get('why'), null);
  assert.match(to.searchParams.get('ok'), /^Noted/);
  assert.equal(taste.get(id).reason, 'we never end on a question');
  assert.doesNotMatch(await get(where.pathname + where.search), /why-toast/, 'asked once: a why is never overwritten');
  assert.equal(taste.reasonOf('brand_proposal', pid), 'we never end on a question', 'proposals.suggest reads it as the dismissal\'s why');
});

test('What\'s off?: the reasons tapped and the words typed come in as one line; each kind has its own reasons', async () => {
  fresh();
  const id = taste.record({ kind: 'variant', refId: 7, userId: 1, what: 'A variant' });
  const r = await post(`/taste/${id}`, new URLSearchParams([['pick', 'Too salesy'], ['pick', 'Weak opening'], ['reason', ' Café owners hate being sold to. ']]), 1, { 'X-Vetto-Why': '1' });
  assert.equal((await r.json()).ok, true);
  assert.equal(taste.get(id).reason, 'Too salesy, Weak opening: Café owners hate being sold to.');
  const only = taste.record({ kind: 'radar_save', refId: 8, userId: 1, what: 'A save' });
  await post(`/taste/${only}`, new URLSearchParams([['pick', 'Seen it before']]), 1, { 'X-Vetto-Why': '1' });
  assert.equal(taste.get(only).reason, 'Seen it before');
  assert.deepEqual(taste.offGroups('variant').map(([g]) => g), ['Idea', 'Words', 'Look', 'Facts', 'Fit'], 'a piece');
  assert.deepEqual(taste.offGroups('radar_save').map(([g]) => g), ['Idea', 'Look', 'Fit'], 'a save');
  assert.deepEqual(taste.offGroups('brand_proposal').map(([g]) => g), ['Fit', 'Facts'], 'about the brand');
  assert.equal(taste.compose([], ''), '');
  assert.equal(taste.compose(['A', 'A', ' B '], 'x'.repeat(300)).length, taste.REASON_MAX);
});

test('What Vetto learned: the reasons it reads, by reason; Forget stops reading one (the nos stay), Bring back undoes it', async () => {
  fresh();
  for (const w of ['Hook A', 'Hook B', 'Hook C']) taste.record({ kind: 'hook', userId: 1, what: w, reason: 'Too salesy' });
  taste.record({ kind: 'variant', userId: 1, what: 'Variant D', reason: 'too salesy ' });
  taste.record({ kind: 'variant', userId: 1, what: 'Variant E', reason: 'Looks AI' });
  taste.record({ kind: 'variant', userId: 1, what: 'Variant F' });
  const list = taste.learned();
  assert.deepEqual(list.map(s => [s.reason, s.n]), [['too salesy', 4], ['Looks AI', 1]], 'the same words, case and spaces aside; a bare no is not a reason');
  assert.deepEqual(list[0].items, ['Variant D', 'Hook C', 'Hook B'], 'the newest few');

  const page = await get('/brand?g=shows');
  assert.match(page, /<section class="bb-learning lr" id="learned">\s*<h3>What Vetto learned<\/h3>/);
  assert.match(page, /<b>too salesy<\/b><small>From 4 nos · [^<]+ · like Variant D · Hook C · Hook B<\/small>/);

  const r = await post('/brand/learned/forget', { reason: 'too salesy' });
  assert.match(decodeURIComponent(r.headers.get('location')), /Forgotten\. Vetto stops reading it; the 4 nos stay\./);
  assert.deepEqual(taste.learned().map(s => s.reason), ['Looks AI']);
  assert.deepEqual(taste.forgotten().map(s => [s.reason, s.n]), [['too salesy', 4]]);
  assert.doesNotMatch(taste.text({ limit: 10 }), /salesy/i, 'out of the prompts');
  assert.ok(!taste.chips({ limit: 10 }).some(c => /salesy/i.test(c.reason)), 'out of the chips');
  assert.ok(!taste.stacks().some(s => /salesy/i.test(s.reason)), 'out of the stacks');
  assert.equal(one(`SELECT COUNT(*) AS n FROM taste_reasons WHERE reason LIKE '%salesy%'`).n, 4, 'the nos stay');
  assert.match(await get('/brand?g=shows'), /<summary>Forgotten \(1\)<\/summary>[\s\S]*<s>too salesy<\/s>/);

  // a no with several reasons (What's off?, piece 2a): each reason counts on its own, and forgetting one keeps the others
  await post('/brand/learned/remember', { reason: 'too salesy' });
  taste.record({ kind: 'hook', userId: 1, what: 'Hook G', reason: 'Too salesy, Weak opening: Café owners hate being sold to' });
  assert.deepEqual(taste.units('Too salesy, Weak opening: Café owners hate being sold to'), ['Too salesy', 'Weak opening', 'Café owners hate being sold to']);
  assert.deepEqual(taste.units('too formal, too long'), ['too formal, too long'], 'words typed before 2a stay one reason, commas and all');
  assert.equal(taste.learned().find(s => s.key === 'too salesy').n, 5);
  assert.ok(taste.learned().some(s => s.reason === 'Weak opening') && taste.learned().some(s => s.reason === 'Café owners hate being sold to'));
  taste.forget('too salesy');
  const text = taste.text({ limit: 10 });
  assert.doesNotMatch(text, /salesy/i);
  assert.match(text, /"Hook G" \(a hook from the hook matrix\): Weak opening: Café owners hate being sold to/, 'the rest of that no is still read');
  await post('/brand/learned/remember', { reason: 'too salesy' });
  assert.equal(taste.learned()[0].reason, 'Too salesy', 'its newest spelling names it');
  assert.match(taste.text({ limit: 10 }), /salesy/i, 'read again');
  assert.equal(taste.forget('no such reason'), 0);
});

test('the why in the background (a chip, JSON) and a back address that is not ours', async () => {
  fresh();
  const id = taste.record({ kind: 'radar_save', refId: 1, userId: 2, what: 'A save' });
  const r = await post(`/taste/${id}`, { chip: 'too generic', reason: '' }, 2, { 'X-Vetto-Why': '1' });
  assert.deepEqual(await r.json(), { ok: true, text: 'Noted. Vetto reads it as a precedent, not a rule.' });
  assert.equal(taste.get(id).reason, 'too generic');
  const other = taste.record({ kind: 'radar_save', refId: 2, userId: 2, what: 'Another' });
  const away = await post(`/taste/${other}`, { reason: 'meh', back: '//evil.example/x' }, 2);
  assert.equal(away.headers.get('location').startsWith('/?'), true, 'never another site');
  const empty = await post(`/taste/${taste.record({ kind: 'radar_save', userId: 2, what: 'x' })}`, { reason: '', back: '/radar?why=3&ok=Archived' }, 2);
  assert.equal(empty.headers.get('location'), '/radar', 'nothing typed: back, quietly');
});

// ---------------------------------------------------------------- the nos that ask why (the inventory in the PR)
const whyOf = r => Number(new URL(r.headers.get('location'), base).searchParams.get('why')) || null;
const rowOf = id => { const r = taste.get(id); return r && [r.kind, r.ref_id, r.verdict, r.what, r.reason]; };
const save = (analysis = {}) => Number(run(`INSERT INTO radar_items (brand_id, url, author_name, analysis_status, status, analysis) VALUES (1, ?, 'someone', 'done', 'analyzed', ?)`,
  `https://www.tiktok.com/@someone/video/${Math.floor(Math.random() * 1e12)}`, JSON.stringify({ format_name: 'POV: the group chat', ...analysis })).lastInsertRowid);
const REWRITE = { kept: 'rewrite', by: 'request', from: 'swipe. eat.', to: 'swipe. eat. FeedMe it.', changed: 'the name' };

test('Archive a save asks why after it; Restore takes the no back', async () => {
  fresh();
  const id = save();
  const r = await post(`/radar/${id}/archive`, {}, 2);
  assert.match(r.headers.get('location'), /^\/radar\?ok=[^#]*&why=\d+$/);
  assert.deepEqual(rowOf(whyOf(r)), ['radar_save', id, 'no', 'POV: the group chat', '']);
  assert.match(await get(r.headers.get('location'), 2), /class="why-toast toast"/);
  await post(`/radar/${id}/restore`, {}, 2);
  assert.equal(taste.get(whyOf(r)), null, 'brought back: no longer a no');
});

test('Undo of "Make it more FeedMe" is a no to the rewrite: on an adaptation and on an ad', async () => {
  fresh();
  const id = save({ adaptations: [{ title: 'Fridge', hook: REWRITE.to, timed_beats: [], swap_rewrite: REWRITE }] });
  const r = await post(`/radar/${id}/adaptations/0/more-brand/undo`, {}, 2);
  assert.match(r.headers.get('location'), new RegExp(`^/radar/${id}\\?ok=The%20original%20hook%20is%20back\\.&why=\\d+#adaptation-1$`));
  assert.deepEqual(rowOf(whyOf(r)), ['brand_rewrite', id, 'no', 'swipe. eat. FeedMe it.', '']);
  assert.equal(JSON.parse(one('SELECT analysis FROM radar_items WHERE id = ?', id).analysis).adaptations[0].hook, 'swipe. eat.');

  const set = Number(run(`INSERT INTO ad_suggestions (brand_id, radar_item_id, status, data, swap) VALUES (1, ?, 'done', ?, '[]')`, id,
    JSON.stringify({ ads: [{ hook: REWRITE.to, swap_rewrite: REWRITE }, { hook: 'second ad' }] })).lastInsertRowid);
  const u = await post(`/units/${id}/ads/${set}/0/more-brand/undo`, {}, 2);
  assert.match(u.headers.get('location'), new RegExp(`^/units/${id}\\?set=${set}&why=\\d+&ok=[^#]+#ad-1$`));
  assert.deepEqual(rowOf(whyOf(u)), ['brand_rewrite', set, 'no', 'swipe. eat. FeedMe it.', '']);

  // "Suggest ads again": a no to the set on the page, named by its first hooks.
  const again = await post(`/units/${id}/ads`, { count: '4' }, 2);
  assert.deepEqual(rowOf(whyOf(again)), ['ad', set, 'no', 'swipe. eat. / second ad', '']);
});

test('names from before the "more <brand>" rename: an old taste row still reads, an old address still undoes', async () => {
  fresh();
  // A row written before the rename keeps its old kind and reads with the same label as a new one.
  const old = taste.record({ kind: 'feedme_rewrite', refId: 7, what: 'an old rewrite', reason: 'Too salesy' });
  assert.equal(taste.kindLabel('feedme_rewrite'), taste.kindLabel('brand_rewrite'));
  assert.notEqual(taste.kindLabel('feedme_rewrite'), 'feedme rewrite', 'not read as a bare slug');
  assert.ok(taste.lines().includes(`No to "an old rewrite" (${taste.kindLabel('brand_rewrite')}): Too salesy`));
  assert.equal(taste.reasonOf('feedme_rewrite', 7), 'Too salesy');
  assert.equal(rowOf(old)[0], 'feedme_rewrite', 'the old row is left as it was');

  // A page opened before the rename posts to the old address: it reaches the same handler and writes the new kind.
  const id = save({ adaptations: [{ title: 'Fridge', hook: REWRITE.to, timed_beats: [], swap_rewrite: REWRITE }] });
  const r = await post(`/radar/${id}/adaptations/0/more-feedme/undo`, {}, 2);
  assert.match(r.headers.get('location'), new RegExp(`^/radar/${id}\\?ok=The%20original%20hook%20is%20back\\.&why=\\d+#adaptation-1$`));
  assert.deepEqual(rowOf(whyOf(r)), ['brand_rewrite', id, 'no', 'swipe. eat. FeedMe it.', '']);
});

test('remixes: "Try again" is a no to the set on the page; its note is the why, else the page asks', async () => {
  fresh();
  const REMIXES = JSON.stringify([{ axis: 'brand', title: 'Dinner decided, live' }, { axis: 'odd', title: 'Fridge index' }, { axis: 'audience', title: 'Over 30' }]);
  const withNote = save(), without = save();
  for (const id of [withNote, without]) run(`INSERT INTO remix_sets (brand_id, radar_item_id, status, remixes) VALUES (1, ?, 'done', ?)`, id, REMIXES);
  const a = await post(`/ideas/${withNote}/remix`, { note: 'stranger, and for people over 30' }, 2);
  assert.equal(whyOf(a), null, 'the note is the why: nothing more to ask');
  const row = one(`SELECT * FROM taste_reasons WHERE kind = 'remix' AND ref_id = ?`, withNote);
  assert.deepEqual([row.what, row.reason], ['Dinner decided, live / Fridge index / Over 30', 'stranger, and for people over 30']);
  const b = await post(`/ideas/${without}/remix`, {}, 2);
  assert.match(b.headers.get('location'), new RegExp(`^/ideas/${without}\\?tab=plan&why=\\d+#remix$`));
  assert.deepEqual(rowOf(whyOf(b)), ['remix', without, 'no', 'Dinner decided, live / Fridge index / Over 30', '']);
  const first = save();
  assert.equal(whyOf(await post(`/ideas/${first}/remix`, {}, 2)), null, 'the first set is no no');
});

test('deleting a variant Vetto wrote is a no, named by its hook before it goes; a piece of the team\'s own is not', async () => {
  fresh();
  const parent = Number(run(`INSERT INTO productions (brand_id, kind, status, title) VALUES (1, 'upload', 'done', 'the fridge is lying')`).lastInsertRowid);
  const v = Number(run(`INSERT INTO productions (brand_id, kind, status, title, parent_id, variant_axis, overlay) VALUES (1, 'variant', 'done', 'the fridge is lying', ?, 'tone', ?)`,
    parent, JSON.stringify({ beats: [{ text: 'my fridge has trust issues' }] })).lastInsertRowid);
  const r = await post(`/productions/${v}/delete`, {});
  assert.match(r.headers.get('location'), /^\/productions\?why=\d+&ok=Deleted\.$/);
  assert.deepEqual(rowOf(whyOf(r)), ['variant', v, 'no', 'my fridge has trust issues · tone', '']);
  assert.equal(whyOf(await post(`/productions/${parent}/delete`, {})), null);
});
