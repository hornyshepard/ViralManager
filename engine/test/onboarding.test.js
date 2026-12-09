// Onboarding (lib/onboarding.js, routes/onboarding.js): when the account and the brand onboarding show and when they
// are skipped, what they save, FeedMe never asked, editors and viewers never get the brand part, the owners' preview,
// and the tour offered once.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-onboarding-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir });

const { createApp } = await import('../server.js');
const { one, run } = await import('../lib/db.js');
const onb = await import('../lib/onboarding.js');

let server, base;
const HTML = { Accept: 'text/html,application/xhtml+xml' };
const login = async uid => {
  const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `uid=${uid}&password=test-password-only` });
  return { cookie: r.headers.get('set-cookie').split(';')[0] };
};
const get = (p, who, headers = HTML) => fetch(base + p, { headers: { ...who, ...headers }, redirect: 'manual' });
const post = (p, who, body) => fetch(base + p, { method: 'POST', headers: { ...who, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
const put = (p, who, body) => fetch(base + p, { method: 'PUT', headers: { ...who, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
// a person who joined after onboarding existed, in a brand, with a role
function person(name, brandId, role) {
  const id = Number(run('INSERT INTO users (name, role, api_token) VALUES (?, ?, ?)', name, 'editor', `tok-${name}-${Math.random()}`).lastInsertRowid);
  run('INSERT INTO memberships (user_id, brand_id, role) VALUES (?, ?, ?)', id, brandId, role);
  return id;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let fresh;   // a brand made after onboarding existed, not set up yet
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  fresh = Number(run(`INSERT INTO brands (slug, name) VALUES ('sample', 'Sample brand')`).lastInsertRowid);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the team that was here before is never asked, and FeedMe counts as set up', async () => {
  assert.ok(one('SELECT onboarded_at FROM brands WHERE id = 1').onboarded_at, 'FeedMe is onboarded');
  assert.ok(one('SELECT onboarded_at FROM users WHERE id = 1').onboarded_at, 'Dumitru is onboarded');
  const dumitru = await login(1), alina = await login(2);
  for (const who of [dumitru, alina]) {
    // One start page (M10, 9 Dec 2026): / sends to Start, /light, which opens
    assert.equal((await get('/', who)).headers.get('location'), '/light');
    assert.equal((await get('/light', who)).status, 200, 'Start opens');
  }
  assert.equal(onb.due({ id: 1 }), null, 'Dumitru owns FeedMe, which is set up: no brand onboarding');
  assert.equal((await post('/onboarding/brand', dumitru, { name: 'FeedMe' })).status, 409, 'FeedMe cannot be onboarded again');
  assert.equal((await get('/onboarding/brand', dumitru)).headers.get('location'), '/light');
  assert.equal((await (await get('/onboarding/tour.json', dumitru, {})).json()).offer, false, 'no tour pushed on the team; the menu has it');
});

test('a new person is sent to the account onboarding first, from any page, and only from pages', async () => {
  const id = person('Sam', 1, 'editor'), sam = await login(id);
  assert.equal(onb.due({ id }), 'account');
  for (const p of ['/', '/hub', '/radar', '/core']) assert.equal((await get(p, sam)).headers.get('location'), '/onboarding/account', p);
  assert.notEqual((await get('/r16/data.json?space=hub', sam, { Accept: 'application/json' })).status, 302, 'JSON is not held back');
  assert.equal((await get('/account', sam)).status, 200, 'the password page stays open');
  const page = await (await get('/onboarding/account', sam)).text();
  assert.match(page, /<body class="start"/);
  assert.doesNotMatch(page, /r16-top/, 'no frame before the onboarding is done');
  const data = JSON.parse(/<script type="application\/json" id="onb-data">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.equal(data.kind, 'account');
  assert.equal(data.role, 'editor');
  assert.equal(data.brand.name, 'FeedMe');
  assert.deepEqual(data.roles.editor.can.length, 3);
  assert.equal(data.work_options, undefined, '"what will you do" is no longer asked: the brand\'s needs screen replaced it');
  assert.equal((await get('/onboarding/brand', sam)).headers.get('location'), '/onboarding/account', 'the brand part waits for the account part');
});

test('the account onboarding checks what it saves, then the Hub offers the tour once', async () => {
  const id = person('Pat', 1, 'viewer'), pat = await login(id);
  const bad = async (body, re) => { const r = await post('/onboarding/account', pat, body); assert.equal(r.status, 400); assert.match((await r.json()).error, re); };
  await bad({ name: '  ', work: ['lens'] }, /name/);
  await bad({ name: 'Pat', work: ['lens'], photo: 'data:text/html;base64,PHA+' }, /PNG, JPEG or WebP/);
  await bad({ name: 'Pat', work: ['lens'], photo: `data:image/png;base64,${'A'.repeat(onb.IMAGE_MAX)}` }, /too big/);
  assert.equal(one('SELECT onboarded_at FROM users WHERE id = ?', id).onboarded_at, null, 'nothing saved by a refused answer');
  const r = await post('/onboarding/account', pat, { name: '  Pat   Lee ', photo: PNG });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).next, '/light', 'a viewer goes to the Hub: no brand onboarding');
  const u = one('SELECT name, photo, work, onboarded_at FROM users WHERE id = ?', id);
  assert.equal(u.name, 'Pat Lee');
  assert.equal(u.photo, PNG);
  assert.equal(u.work, null, 'nothing asked, nothing kept');
  assert.ok(u.onboarded_at);
  assert.equal((await get('/light', pat)).status, 200);
  assert.equal((await post('/onboarding/account', pat, { name: 'Again', work: ['core'] })).status, 409, 'once only');
  assert.equal((await get('/onboarding/account', pat)).headers.get('location'), '/light');
  const tour = await (await get('/onboarding/tour.json', pat, {})).json();
  assert.equal(tour.offer, true, 'the Hub offers the tour');
  assert.equal(tour.brand, 'FeedMe');
  assert.equal((await put('/onboarding/tour', pat, { offered: true })).status, 200);
  assert.equal((await (await get('/onboarding/tour.json', pat, {})).json()).offer, false, 'offered once');
  await put('/onboarding/tour', pat, { finished: true });
  assert.deepEqual(onb.tourState(id, 1), { offered: true, finished: true, known: true });
});

test('the owner of a new brand: account, then brand, with the questions; only what each question allows is kept', async () => {
  const id = person('Olga', fresh, 'owner'), olga = await login(id);
  assert.equal(onb.due({ id }), 'account');
  const r1 = await post('/onboarding/account', olga, { name: 'Olga', work: ['core', 'studio'] });
  assert.equal((await r1.json()).next, '/onboarding/brand');
  assert.equal(onb.due({ id }), 'brand');
  assert.equal((await get('/', olga)).headers.get('location'), '/onboarding/brand');
  assert.equal(onb.tourState(id, fresh).offered, true, 'no tour before the brand is set up');
  const page = await (await get('/onboarding/brand', olga)).text();
  const data = JSON.parse(/<script type="application\/json" id="onb-data">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.equal(data.kind, 'brand');
  assert.equal(data.name, 'Sample brand', 'the name the brand was made with, to keep or change');
  // the ten questions go to the page, each with why it is asked; "Not sure" kinds of answers stand alone
  // they branch since phase 3, PR E: the first ones split the roads, then deal, visit and ads only on their road
  assert.equal(data.questions.length, 15);
  assert.deepEqual(data.questions.map(q => q.key), ['sell', 'payer', 'have', 'goals', 'market', 'lang', 'deal', 'visit', 'ads', 'for', 'why', 'stage', 'channels', 'make', 'time']);
  assert.deepEqual(data.questions.filter(q => q.road).map(q => q.key), ['sell', 'payer', 'have', 'goals', 'market', 'lang']);
  assert.deepEqual(data.questions.filter(q => q.show).map(q => q.key), ['deal', 'visit', 'ads']);
  assert.ok(data.questions.every(q => q.q && q.why && q.short && (q.options.length || q.text)), 'a question, why it is asked, options or words');
  assert.deepEqual(data.questions.find(q => q.key === 'channels').options.map(([k]) => k), ['tiktok', 'instagram', 'linkedin', 'elsewhere', 'unsure'], 'not only TikTok');
  // his rule: a person can always pick or write; only the time a week is a scale with no words of its own
  assert.deepEqual(data.questions.filter(q => !q.text).map(q => q.key), ['time']);
  assert.deepEqual(data.questions.find(q => q.key === 'for').text.adds, ['Age', 'Job', 'City']);
  assert.deepEqual(data.answers, {});

  assert.equal((await post('/onboarding/brand', olga, { name: '' })).status, 400, 'a brand needs a name');
  assert.equal((await post('/onboarding/brand', olga, { name: 'Bloom', answers: { have: { pick: ['website'], text: 'not a link' } } })).status, 400, 'the website is a web address');
  const tooMany = await post('/onboarding/brand', olga, { name: 'Bloom', answers: { goals: { pick: ['aware', 'customers', 'launch'] } } });
  assert.equal(tooMany.status, 400);
  assert.match((await tooMany.json()).error, /Pick up to 2/);
  assert.equal((await post('/onboarding/brand', olga, { name: 'Bloom', logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400, 'a logo is a small PNG, JPEG or WebP');
  assert.equal(one('SELECT onboarded_at FROM brands WHERE id = ?', fresh).onboarded_at, null);

  const r2 = await post('/onboarding/brand', olga, {
    name: 'Bloom', logo: PNG,
    answers: {
      sell: { pick: ['product', 'made-up'], text: '  Flowers by the hour  ' },
      payer: { pick: ['people'] },
      for: { text: 'People who forget\r\nbirthdays' },
      why: { pick: ['quality', 'unsure'], text: 'They are fresh' },
      goals: { pick: ['customers', 'regular'] },
      have: { pick: ['website', 'social'], text: 'bloom.example' },
      channels: { pick: ['instagram', 'linkedin'] },
      make: { pick: ['photos'], text: 'words with no "Something else" picked are not kept' },
      stage: { pick: ['other'], text: '  Back after a break  ' },
      nope: { pick: ['x'] },
    },
  });
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).next, '/light');
  const b = one('SELECT name, slug, onboarded_at FROM brands WHERE id = ?', fresh);
  assert.equal(b.name, 'Bloom');
  assert.equal(b.slug, 'sample', 'the address stays');
  assert.ok(b.onboarded_at);
  const setting = k => onb.brandSetting(fresh, k);
  assert.equal(setting('logo'), PNG);
  assert.equal(setting('link'), 'bloom.example', 'the website named in question 7');
  assert.deepEqual(JSON.parse(setting('answers')), {
    sell: { pick: ['product'], text: 'Flowers by the hour' },
    payer: { pick: ['people'], text: '' },
    for: { pick: [], text: 'People who forget\nbirthdays' },
    why: { pick: ['unsure'], text: 'They are fresh' },
    goals: { pick: ['customers', 'regular'], text: '' },
    have: { pick: ['website', 'social'], text: 'bloom.example' },
    channels: { pick: ['instagram', 'linkedin'], text: '' },
    stage: { pick: ['other'], text: 'Back after a break' },
    make: { pick: ['photos'], text: '' },
  }, 'an unknown option or question is dropped, "Not sure yet" stands alone, words count only with "Something else", a skipped question is not kept');
  assert.equal(setting('headline'), null, 'the old headline, niche and audience steps are gone');
  // what we understood (piece 1c): the six lines Vetto starts from, in Vetto's words where nobody said "Not right"
  const lines = JSON.parse(setting('understood'));
  assert.deepEqual(lines.map(l => [l.key, l.by]), [['sell', 'vetto'], ['for', 'vetto'], ['why', 'vetto'], ['now', 'vetto'], ['where', 'vetto'], ['look', 'vetto']]);
  assert.equal(lines[0].text, 'Flowers by the hour (a product).');
  assert.equal(lines[2].text, 'Not sure yet. Vetto helps you find it. In your words: “They are fresh”.');
  assert.match(lines[5].text, /^No logo or colours yet\. .*does not design one\.$/, 'Vetto never offers to make an identity');
  // what Vetto would start with (piece 1d): suggested from the answers, none changed here
  assert.deepEqual(JSON.parse(setting('needs')), [{ key: 'brand', state: 'start', by: 'vetto' }, { key: 'content', state: 'start', by: 'vetto' }, { key: 'growth', state: 'start', by: 'vetto' }]);
  assert.equal(onb.due({ id }), null);
  assert.equal((await get('/light', olga)).status, 200, 'then Start');
  assert.equal((await (await get('/onboarding/tour.json', olga, {})).json()).offer, true, 'with the tour offered');
  assert.equal(one('SELECT name FROM brands WHERE id = 1').name, 'FeedMe', 'another brand is untouched');
});

test('what we understood: the answers said back as six plain lines; "Not right" keeps the person\'s own words', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('nord', 'Nord')`).lastInsertRowid);
  const id = person('Sanne', other, 'owner'), sanne = await login(id);
  await post('/onboarding/account', sanne, { name: 'Sanne', work: ['studio'] });
  const answers = { sell: { pick: ['product'], text: 'Specialty coffee, roasted every week' }, payer: { pick: ['both'] }, for: { text: 'small cafés in the north\nhome brewers' },
    why: { pick: ['quality', 'local'] }, stage: { pick: ['growing'] }, goals: { pick: ['customers', 'regular'] }, have: { pick: ['website', 'logo'], text: 'nord.example' },
    channels: { pick: ['instagram', 'linkedin', 'elsewhere'], text: 'a newsletter' }, make: { pick: ['photos'] }, time: { pick: ['hour'] } };
  const r = await post('/onboarding/understood', sanne, { answers });
  assert.equal(r.status, 200);
  const { rows } = await r.json();
  assert.deepEqual(rows.map(x => [x.label, x.text]), [
    ['What you sell', 'Specialty coffee, roasted every week (a product).'],
    ['Who it is for', 'Small cafés in the north; home brewers. Businesses and people pay you.'],
    ['Why you', 'People pick you for better quality and being local and knowing them.'],
    ['Where you are', 'You are growing. In 90 days you want more customers and to post regularly.'],
    ['Where and how', 'Instagram, LinkedIn and a newsletter. You take photos. About an hour a week.'],
    ['Your look', 'Your logo and colours, as they are. Vetto uses them and does not redesign them.'],
  ]);
  assert.deepEqual(rows.map(x => x.step), ['sell', 'for', 'why', 'stage', 'channels', 'have'], 'each line knows the question it comes from');
  assert.ok((await (await post('/onboarding/understood', sanne, {})).json()).rows.every(x => x.text === ''), 'no answers: nothing yet, never made up');
  assert.equal((await post('/onboarding/understood', sanne, { answers: { goals: { pick: ['aware', 'brand', 'launch'] } } })).status, 400);
  assert.equal(onb.brandSetting(other, 'understood'), null, 'reading the lines saves nothing');

  const done = await post('/onboarding/brand', sanne, { name: 'Nord', answers, fixes: { why: '  People come for the roast days.  ', look: '', nope: 'dropped',
    // What's off (piece 2a): what is wrong, by a tap, with or without new words; an unknown reason is dropped
    sell: { text: '', why: ['Too vague', 'Not good enough'] }, for: { text: 'Cafés first.', why: ['Missing something'] } } });
  assert.equal(done.status, 200);
  const lines = JSON.parse(onb.brandSetting(other, 'understood'));
  assert.deepEqual(lines.find(l => l.key === 'why'), { key: 'why', label: 'Why you', text: 'People come for the roast days.', by: 'you' });
  assert.equal(lines.find(l => l.key === 'look').by, 'vetto', 'an empty correction keeps Vetto\'s line');
  assert.deepEqual(lines.find(l => l.key === 'sell'), { key: 'sell', label: 'What you sell', text: 'Specialty coffee, roasted every week (a product).', by: 'vetto', why: ['Too vague'] },
    'what is off stays with Vetto\'s line; never a bare "not good enough"');
  assert.deepEqual(lines.find(l => l.key === 'for'), { key: 'for', label: 'Who it is for', text: 'Cafés first.', by: 'you', why: ['Missing something'] });
  assert.deepEqual(onb.LINE_OFF, ['Too vague', 'Not us', 'Wrong about us', 'Missing something']);
  assert.equal(lines.length, 6);
});

test('what Vetto would start with: Brand, Content, Growth suggested from the answers, changed with a tap, at least one to start', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('roast', 'Roast')`).lastInsertRowid);
  const id = person('Ruud', other, 'owner'), ruud = await login(id);
  await post('/onboarding/account', ruud, { name: 'Ruud' });
  const answers = { why: { pick: ['quality', 'local'] }, stage: { pick: ['growing'] }, goals: { pick: ['customers', 'regular'] }, have: { pick: ['website', 'logo'], text: 'roast.example' },
    channels: { pick: ['instagram', 'linkedin'] }, time: { pick: ['hour'] } };
  const { needs, states } = await (await post('/onboarding/understood', ruud, { answers })).json();
  assert.deepEqual(states.map(([k]) => k), ['start', 'later', 'no']);
  assert.deepEqual(needs.map(n => [n.key, n.state]), [['brand', 'no'], ['content', 'start'], ['growth', 'start']], 'not everyone needs all three');
  assert.equal(needs[0].why, 'You already have a logo, colours and a reason people pick you. Vetto uses them as they are.');
  assert.equal(needs[1].why, 'You want to post regularly. Vetto plans and drafts pieces for Instagram and LinkedIn, for about an hour a week.');
  assert.ok(needs.every(n => n.line), 'each says what it is');
  const unsure = (await (await post('/onboarding/understood', ruud, { answers: { why: { pick: ['unsure'] } } })).json()).needs;
  assert.equal(unsure.find(n => n.key === 'brand').state, 'start', 'not sure why people pick you: brand first');
  const empty = (await (await post('/onboarding/understood', ruud, {})).json()).needs;
  assert.deepEqual(empty.map(n => n.state), ['later', 'start', 'later'], 'with no answers Vetto still starts somewhere: content');

  const none = await post('/onboarding/brand', ruud, { name: 'Roast', answers, needs: { brand: 'no', content: 'later', growth: 'no' } });
  assert.equal(none.status, 400);
  assert.match((await none.json()).error, /at least one to start with/);
  const ok = await post('/onboarding/brand', ruud, { name: 'Roast', answers, needs: { brand: 'start', content: 'start', growth: 'later', nope: 'start' } });
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(onb.brandSetting(other, 'needs')), [{ key: 'brand', state: 'start', by: 'you' }, { key: 'content', state: 'start', by: 'vetto' }, { key: 'growth', state: 'later', by: 'you' }]);
});

test('every question can be skipped: a brand with only its name is set up', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('quiet', 'Quiet')`).lastInsertRowid);
  const id = person('Quinn', other, 'owner'), quinn = await login(id);
  await post('/onboarding/account', quinn, { name: 'Quinn', work: ['studio'] });
  const r = await post('/onboarding/brand', quinn, { name: 'Quiet', answers: { have: { pick: ['nothing'], text: 'ignored: no website picked' } } });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(onb.brandSetting(other, 'answers')), { have: { pick: ['nothing'], text: '' } });
  assert.equal(onb.brandSetting(other, 'link'), null);
});

test('editors and viewers of a brand that is not set up never get the brand onboarding', async () => {
  const other = Number(run(`INSERT INTO brands (slug, name) VALUES ('later', 'Later')`).lastInsertRowid);
  for (const role of ['editor', 'viewer']) {
    const id = person(`An ${role}`, other, role), who = await login(id);
    const r = await post('/onboarding/account', who, { name: `An ${role}`, work: ['lens'] });
    assert.equal((await r.json()).next, '/light', `${role}: straight to the Hub`);
    assert.equal(onb.due({ id }), null);
    assert.equal((await get('/light', who)).status, 200);
    assert.equal((await get('/onboarding/brand', who)).headers.get('location'), '/light');
    assert.equal((await post('/onboarding/brand', who, { name: 'Taken over' })).status, 403);
    assert.equal((await get('/light?onboarding=brand', who)).status, 200, 'no preview for them either');
  }
  assert.equal(one('SELECT name, onboarded_at FROM brands WHERE id = ?', other).onboarded_at, null);
});

test('an owner can see both onboardings again with ?onboarding=, and nothing is saved', async () => {
  const dumitru = await login(1);
  assert.equal((await get('/?onboarding=account', dumitru)).headers.get('location'), '/onboarding/account?preview=1');
  assert.equal((await get('/radar?onboarding=brand', dumitru)).headers.get('location'), '/onboarding/brand?preview=1');
  const acc = await (await get('/onboarding/account?preview=1', dumitru)).text();
  assert.match(acc, /Preview · nothing you enter is saved/);
  assert.match(acc, /"preview":true/);
  const br = await (await get('/onboarding/brand?preview=1', dumitru)).text();
  assert.match(br, /"name":"FeedMe"/);
  const before = one('SELECT name, work FROM users WHERE id = 1');
  assert.deepEqual(await (await post('/onboarding/account', dumitru, { name: 'Someone else', work: ['core'], preview: true })).json(), { next: '/light', preview: true });
  assert.deepEqual(await (await post('/onboarding/brand', dumitru, { name: 'Not FeedMe', preview: true })).json(), { next: '/light', preview: true });
  assert.deepEqual({ ...one('SELECT name, work FROM users WHERE id = 1') }, { ...before });
  assert.equal(one('SELECT name FROM brands WHERE id = 1').name, 'FeedMe');
  // without ?preview=1 the done steps stay closed
  assert.equal((await get('/onboarding/account', dumitru)).headers.get('location'), '/light');
  const alina = await login(2);
  assert.equal((await get('/light?onboarding=account', alina)).status, 200, 'an editor gets no preview');
  assert.equal((await get('/onboarding/account?preview=1', alina)).headers.get('location'), '/light');
});

test('the tour: in the menu on every framed page, its script loaded, its stops on the round 16 pages', async () => {
  const t = await (await get('/radar', await login(1))).text();
  assert.match(t, /<a class="me-row" href="\/\?tour=1" data-tour-start[^>]*><span class="me-n">Take the tour<\/span>/);
  assert.match(t, /<script src="\/static\/fx\/tour\.js\?v=\w+" defer><\/script>/);
  const js = fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'fx', 'tour.js'), 'utf8');
  const ids = [...js.matchAll(/\{ id: '(\w+)', space: '(\w+)'/g)].map(m => m[1]);
  assert.deepEqual(ids, ['hello', 'bar', 'switch', 'spaces', 'base', 'tabs', 'custom', 'ask', 'me', 'go', 'core', 'lens', 'studio', 'signal', 'stage', 'atlas', 'end'], '16 stops after the welcome, in the approved order');
  // every block a stop lights is a block of that space's dashboard
  for (const [space, block] of [['core', 'deck'], ['lens', 'focus'], ['signal', 'tonight'], ['stage', 'worked'], ['atlas', 'map']]) {
    const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'r16', 'spaces', `${space}.js`), 'utf8');
    assert.match(src, new RegExp(`\\b${block}: \\{ title`), `${space} has the block ${block}`);
  }
  for (const attr of ['data-core-keep', 'data-lens-adapt', 'data-stage-mark', 'data-atlas-acc']) {
    const space = attr.split('-')[1];
    assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'r16', 'spaces', `${space}.js`), 'utf8'), new RegExp(attr), attr);
  }
});
