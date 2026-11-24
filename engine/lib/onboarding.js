// Onboarding (.claude/board/PLAN-CONTURI-BRANDURI.md, stage S7; approved design creative/brand-book/round16/start.js,
// decisions of 3 Nov 2026 in DECIZII.md). Three parts, in this order:
//   1. the ACCOUNT onboarding, once per person: who you are (name, optional photo), your role at the brand (read-only,
//      from memberships), what you will do in Vetto (one or more of five, at least one). Kept on the person:
//      users.onboarded_at, users.photo, users.work. A person is not a brand, and user_settings rows need a brand
//      (brand_id NOT NULL), so a person who has no brand yet (an invited newcomer, stage S6) still has a place for it;
//      the gate also reads it on every page, and a column is one read with the user row the session already loads.
//   2. the BRAND onboarding, only for an owner whose current brand has brands.onboarded_at NULL: its name, the logo
//      (optional), then ten questions, one per screen (QUESTIONS, below; the onboarding plan approved 24 Nov 2026,
//      vetto-nodes/plan-onboarding.html, piece 1a), then "What we understood": the answers said back as six plain
//      lines, each with "Not right" to write it your way (piece 1c). Saved to brands (name, onboarded_at) and
//      brand_settings (logo, answers, understood, and link: the website named in question 7). FeedMe (brand 1) was
//      made before onboarding existed: it is marked onboarded here.
//   3. the tour on the Hub (public/fx/tour.js), offered once per person and brand after the onboarding, replayable from
//      the account menu. Kept in user_settings (user, brand, 'tour'): { offered, finished }.
// Existing people were onboarded before this existed: the column is filled for them once, when it is added.
import { db, one, all, run } from './db.js';
import { config } from './config.js';
import { FEEDME_BRAND_ID } from './brand.js';

// ---------------------------------------------------------------- columns, once
const userCols = () => db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!userCols().includes('onboarded_at')) {
  db.exec('ALTER TABLE users ADD COLUMN onboarded_at TEXT');
  // everyone already here came in before onboarding: they are not asked again (?onboarding=account shows it to them)
  db.exec('UPDATE users SET onboarded_at = CURRENT_TIMESTAMP');
}
for (const [c, type] of [['photo', 'TEXT'], ['work', 'TEXT']]) if (!userCols().includes(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${type}`);
// FeedMe existed before brand onboarding: the team never sees it for FeedMe
run('UPDATE brands SET onboarded_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE id = ? AND onboarded_at IS NULL', FEEDME_BRAND_ID);

// ---------------------------------------------------------------- what the steps say
// The roles (lib/brand.js ROLES), what each can do: shown read-only in the account onboarding.
export const ROLE_INFO = {
  owner: { label: 'Owner', line: 'Everything, and the brand itself', can: ['Makes, decides and posts, like an editor', 'Invites people and changes their roles', 'Sets the money limits, renames or deletes the brand'] },
  editor: { label: 'Editor', line: 'Makes, decides and posts', can: ['Saves, batches, productions, posts and numbers', 'Keeps or vetoes proposals', 'Cannot change people, roles or money limits'] },
  viewer: { label: 'Viewer', line: 'Reads every space', can: ['Sees every space and every number', 'Changes nothing', 'Good for a client or a manager'] },
};
// What a person will mostly do, one per space. Stored; the Hub does not use it yet.
export const WORK = [
  ['core', 'Shaping who the brand is', 'Core · Who are we?'],
  ['lens', 'Saving and reading what the audience sees', 'Lens · What does our audience already see?'],
  ['studio', 'Making the content', 'Studio · What are we making?'],
  ['signal', 'Posting, and typing the numbers', 'Signal · Did it work?'],
  ['stage', 'Campaigns for what worked', 'Stage · How do we make it bigger?'],
];
const WORK_KEYS = new Set(WORK.map(([k]) => k));

// The ten questions of the brand onboarding (24 Nov 2026). Not everyone needs a brand, content and growth: the answers
// say which, so every question can be skipped, and "Not sure" is an answer. Each says why it is asked. A question has
// options (max: how many can be picked, none = any; exclusive: an option that stands alone, like "Not sure yet"), a
// text (optional words; when: shown only once that option is picked; link: a web address; adds: words a tap puts in
// the field, to start a line), or both. His rule (18 Nov 2026): a person can always pick or write, so a question with
// options has "Something else" with words of its own, except the time a week, which is a scale (piece 1b).
// feeds: which need it tells Vetto about (brand, content, growth), for the step that comes after the questions.
export const QUESTIONS = [
  { key: 'sell', short: 'What you sell', q: 'What do you sell?', why: 'So every piece talks about the right thing.', feeds: ['brand', 'growth'], max: 1,
    options: [['product', 'A product'], ['service', 'A service'], ['software', 'An app or software'], ['other', 'Something else']],
    text: { label: 'In one sentence', placeholder: 'For example: specialty coffee, roasted every week', max: 200 } },
  { key: 'payer', short: 'Who pays', q: 'Who pays you?', why: 'Businesses and people buy differently, and they live on different channels.', feeds: ['growth'], max: 1,
    options: [['business', 'Businesses'], ['people', 'People'], ['both', 'Both'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'Who pays you', max: 120, when: 'other' } },
  { key: 'for', short: 'Who it is for', q: 'Who is it for, in your words?', why: 'We write for one real person, not for “everyone”.', feeds: ['brand', 'content'],
    options: [], text: { label: 'Who they are', placeholder: 'For example: small cafés in the north, and people who brew at home', max: 600, long: true, hint: 'Anything that helps. Tap one to start a line.', adds: ['Age', 'Job', 'City'] } },
  { key: 'why', short: 'Why you', q: 'Why do people pick you over the alternative?', why: 'This is your positioning. “Not sure yet” is a fine answer: Vetto helps find it.', feeds: ['brand'],
    options: [['cheaper', 'Cheaper'], ['quality', 'Better quality'], ['faster', 'Faster'], ['local', 'Local, we know them'], ['only', 'Only one that does it'], ['unsure', 'Not sure yet']],
    exclusive: ['unsure'], text: { label: 'Or in your words', placeholder: 'What people say when they pick you', max: 300 } },
  { key: 'stage', short: 'Where you are', q: 'Where are you now?', why: 'A launch and a growing business need different first steps.', feeds: ['growth'], max: 1,
    options: [['idea', 'An idea'], ['first', 'First customers'], ['growing', 'Growing'], ['known', 'Well known'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'Where you are now', max: 120, when: 'other' } },
  { key: 'goals', short: 'Next 90 days', q: 'What do you want in the next 90 days?', why: 'This picks what Vetto starts with.', feeds: ['brand', 'content', 'growth'], max: 2,
    options: [['aware', 'More people know us'], ['customers', 'More customers'], ['regular', 'Post regularly'], ['brand', 'A clear brand'], ['launch', 'Launch something'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'What you want', max: 160, when: 'other' } },
  { key: 'have', short: 'What you have', q: 'What do you already have?', why: 'We use what you have. Nothing here is required.', feeds: ['brand', 'growth'],
    options: [['website', 'Website'], ['logo', 'Logo and colours'], ['social', 'Social accounts'], ['ads', 'Ads running'], ['customers', 'Customer list'], ['nothing', 'Nothing yet']],
    exclusive: ['nothing'], text: { label: 'Your website', placeholder: 'brand.com', max: 200, when: 'website', link: true } },
  { key: 'channels', short: 'Your channels', q: 'Where are your people?', why: 'The plan only makes pieces for these channels.', feeds: ['content', 'growth'],
    options: [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['elsewhere', 'Somewhere else'], ['unsure', 'Not sure, help me pick']], exclusive: ['unsure'],
    text: { label: 'Where', placeholder: 'For example: YouTube, a newsletter, a forum', max: 120, when: 'elsewhere' } },
  { key: 'make', short: 'What you make', q: 'What can you make yourself?', why: 'Pieces you can finish in minutes, not ones that need a crew.', feeds: ['content'],
    options: [['film', 'Film myself'], ['photos', 'Take photos'], ['write', 'Write'], ['other', 'Something else'], ['none', 'Nothing, draft it all']], exclusive: ['none'],
    text: { label: 'In your words', placeholder: 'What you can make', max: 120, when: 'other' } },
  { key: 'time', short: 'Time a week', q: 'How much time a week for this?', why: 'This sets how many pieces a week. You can change it any time.', feeds: ['content'], max: 1,
    options: [['15m', '15 minutes'], ['hour', 'About an hour'], ['hours', 'A few hours']] },
];

// ---------------------------------------------------------------- reading
// The brand a person works in now, and their role there: the session's brand when it names one they are in (stage S3
// puts it there), else their first brand. null when they have none.
export function membershipOf(user, session = {}) {
  if (!user) return null;
  const rows = all(`SELECT m.brand_id, m.role, b.name, b.slug, b.onboarded_at FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.user_id = ? AND m.removed_at IS NULL AND b.archived_at IS NULL ORDER BY m.brand_id`, user.id);
  return rows.find(r => r.brand_id === Number(session?.bid)) || rows[0] || null;
}

// What this person still has to do: 'account', 'brand' or null.
export function due(user, session = {}) {
  if (!user) return null;
  const row = one('SELECT onboarded_at FROM users WHERE id = ?', user.id);
  if (!row?.onboarded_at) return 'account';
  const m = membershipOf(user, session);
  return m && m.role === 'owner' && !m.onboarded_at ? 'brand' : null;
}

// The previews (?onboarding=account|brand) are for owners, and never on the production address.
export const previewAllowed = () => !/^https:\/\/(www\.)?vetto\.world$/i.test(config.baseUrl);
export function canPreview(user, session = {}) {
  return previewAllowed() && membershipOf(user, session)?.role === 'owner';
}

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export const brandSetting = (brandId, key) => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', brandId, key)?.value ?? null;

// What the account onboarding starts from.
export function accountState(user, session = {}) {
  const u = one('SELECT * FROM users WHERE id = ?', user.id);
  const m = membershipOf(user, session);
  return {
    name: u.name || '', email: u.email || '', photo: u.photo || '', work: parse(u.work, []).filter(k => WORK_KEYS.has(k)),
    brand: m ? { id: m.brand_id, name: m.name, line: parse(brandSetting(m.brand_id, 'answers'), {})?.sell?.text || '', empty: !m.onboarded_at } : null,
    role: m ? m.role : null, roles: ROLE_INFO, work_options: WORK,
  };
}

// What the brand onboarding starts from: what the brand already holds.
export function brandState(user, session = {}) {
  const m = membershipOf(user, session);
  if (!m) return null;
  const answers = parse(brandSetting(m.brand_id, 'answers'), {}) || {};
  // a website saved before the questions existed starts question 7
  const site = brandSetting(m.brand_id, 'link');
  if (site && !answers.have) answers.have = { pick: ['website'], text: site };
  const fixed = Object.fromEntries((parse(brandSetting(m.brand_id, 'understood'), []) || []).filter(l => l.by === 'you').map(l => [l.key, l.text]));
  return { id: m.brand_id, name: m.name, logo: brandSetting(m.brand_id, 'logo') || '', answers, fixes: fixed, questions: QUESTIONS };
}

// ---------------------------------------------------------------- checking what comes in
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max);
// A picture as the browser made it: a small PNG, JPEG or WebP data URL (public/onboarding.js draws it at 256 px).
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const IMAGE_MAX = 200 * 1024;
function image(v, what) {
  if (v == null || v === '') return '';
  const s = String(v);
  if (!IMAGE.test(s)) throw new Error(`${what} must be a PNG, JPEG or WebP picture.`);
  if (s.length > IMAGE_MAX) throw new Error(`${what} is too big. Pick a smaller picture.`);
  return s;
}
// The answers to the ten questions: { key: { pick: [values], text } }, only what each question allows. A question left
// out, or with nothing picked and nothing written, was skipped and is not kept.
export function answers(v) {
  const out = {};
  const src = v && typeof v === 'object' ? v : {};
  for (const q of QUESTIONS) {
    const a = src[q.key];
    if (!a || typeof a !== 'object') continue;
    const allowed = new Set(q.options.map(([k]) => k));
    let pick = [...new Set((Array.isArray(a.pick) ? a.pick : []).map(String))].filter(k => allowed.has(k));
    const alone = pick.find(k => (q.exclusive || []).includes(k));
    if (alone) pick = [alone];
    if (q.max && pick.length > q.max) throw new Error(`${q.q} Pick up to ${q.max}.`);
    let text = '';
    if (q.text && (!q.text.when || pick.includes(q.text.when))) {
      text = q.text.long ? cleanLong(a.text, q.text.max) : clean(a.text, q.text.max);
      if (text && q.text.link) text = link(text);
    }
    if (pick.length || text) out[q.key] = { pick, text };
  }
  return out;
}
function link(v) {
  const s = clean(v, 200);
  if (!s) return '';
  if (/\s/.test(s) || !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(s)) throw new Error('The link does not look like a web address.');
  return s;
}

// ---------------------------------------------------------------- what we understood (piece 1c)
// The answers said back as six plain lines, the way Vetto will start from them. Written from the answers alone, by
// these words: no Claude call, nothing paid, the same answers give the same lines. A line Vetto cannot write yet is
// empty. The look line never offers to make one (his rule, 18 Nov 2026: Vetto does not design a brand's identity).
// step: the question the line comes from, so "Change the answer" goes there.
export const UNDERSTOOD = [
  { key: 'sell', label: 'What you sell', step: 'sell' },
  { key: 'for', label: 'Who it is for', step: 'for' },
  { key: 'why', label: 'Why you', step: 'why' },
  { key: 'now', label: 'Where you are', step: 'stage' },
  { key: 'where', label: 'Where and how', step: 'channels' },
  { key: 'look', label: 'Your look', step: 'have' },
];
const UND_KEYS = new Set(UNDERSTOOD.map(u => u.key));
const qOf = key => QUESTIONS.find(q => q.key === key);
const labelOf = (key, v) => (qOf(key).options.find(([k]) => k === v) || [])[1] || '';
const andList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const sentence = s => { const t = String(s || '').trim().replace(/\s*\n+\s*/g, '; '); return t ? `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}` : ''; };
const PHRASE = {
  why: { cheaper: 'a lower price', quality: 'better quality', faster: 'speed', local: 'being local and knowing them', only: 'being the only one that does it' },
  stage: { idea: 'You are at the idea stage', first: 'You have your first customers', growing: 'You are growing', known: 'You are well known' },
  goals: { aware: 'more people to know you', customers: 'more customers', regular: 'to post regularly', brand: 'a clear brand', launch: 'to launch something' },
  payer: { business: 'Businesses pay you', people: 'People pay you', both: 'Businesses and people pay you' },
  make: { film: 'you film yourself', photos: 'you take photos', write: 'you write' },
  time: { '15m': 'About 15 minutes a week', hour: 'About an hour a week', hours: 'A few hours a week' },
};
export function understood(a = {}) {
  const at = k => a[k] || { pick: [], text: '' }, picked = k => at(k).pick || [], words = k => (at(k).text || '').trim();
  const lines = {};
  // what you sell: their sentence, with the kind of thing it is
  { const kind = picked('sell')[0], label = kind && kind !== 'other' ? labelOf('sell', kind) : '';
    lines.sell = words('sell') ? sentence(`${words('sell')}${label ? ` (${label.toLowerCase()})` : ''}`) : sentence(label); }
  // who it is for, and who pays
  { const pay = picked('payer')[0], payWords = pay === 'other' ? (words('payer') ? `${words('payer')} pays you` : '') : PHRASE.payer[pay] || '';
    lines.for = [sentence(words('for')), sentence(payWords)].filter(Boolean).join(' '); }
  // why people pick you
  { const p = picked('why');
    const first = p.includes('unsure') ? 'Not sure yet. Vetto helps you find it.' : p.length ? sentence(`People pick you for ${andList(p.map(k => PHRASE.why[k]))}`) : '';
    lines.why = [first, words('why') ? `In your words: “${words('why')}”.` : ''].filter(Boolean).join(' '); }
  // where you are, and what you want in 90 days
  { const st = picked('stage')[0], now = st === 'other' ? sentence(words('stage')) : sentence(PHRASE.stage[st]);
    const g = picked('goals').map(k => (k === 'other' ? words('goals') : PHRASE.goals[k])).filter(Boolean);
    lines.now = [now, g.length ? sentence(`In 90 days you want ${andList(g)}`) : ''].filter(Boolean).join(' '); }
  // where you post, what you make, how much time
  { const ch = picked('channels'), names = ch.filter(k => k !== 'unsure' && k !== 'elsewhere').map(k => labelOf('channels', k));
    if (ch.includes('elsewhere') && words('channels')) names.push(words('channels'));
    const where = ch.includes('unsure') ? 'Not sure where yet: Vetto helps you pick.' : names.length ? sentence(andList(names)) : '';
    const mk = picked('make'), make = mk.includes('none') ? 'Vetto drafts everything.'
      : mk.length ? sentence(andList(mk.map(k => (k === 'other' ? words('make') : PHRASE.make[k])).filter(Boolean))) : '';
    lines.where = [where, make, sentence(PHRASE.time[picked('time')[0]])].filter(Boolean).join(' '); }
  // the look: what they have, as it is; never one Vetto makes
  lines.look = picked('have').includes('logo') ? 'Your logo and colours, as they are. Vetto uses them and does not redesign them.'
    : a.have ? 'No logo or colours yet. Vetto works in each platform\'s own style and does not design one.' : '';
  return UNDERSTOOD.map(u => ({ ...u, text: lines[u.key] || '' }));
}

// A person's own words for a line ("Not right"): { key: text }, only the six lines, short.
export function fixes(v) {
  const out = {};
  for (const [k, t] of Object.entries(v && typeof v === 'object' ? v : {})) {
    if (!UND_KEYS.has(k)) continue;
    const text = cleanLong(t, 400);
    if (text) out[k] = text;
  }
  return out;
}

// ---------------------------------------------------------------- saving
// The account onboarding. Returns where to go next.
export function saveAccount(user, body = {}, session = {}) {
  const name = clean(body.name, 60);
  if (!name) throw new Error('Your name is needed: it is how the team sees you.');
  const work = [...new Set((Array.isArray(body.work) ? body.work : []).map(String))].filter(k => WORK_KEYS.has(k));
  if (!work.length) throw new Error('Pick at least one thing you will do in Vetto.');
  const photo = image(body.photo, 'The photo');
  run('UPDATE users SET name = ?, photo = ?, work = ?, onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?',
    name, photo || null, JSON.stringify(work), user.id);
  const next = due(user, session);
  if (next === 'brand') return '/onboarding/brand';
  offerTour(user.id, membershipOf(user, session)?.brand_id);
  return '/';
}

// The brand onboarding: the owner's current brand, its name, its logo and the answers to the questions. Returns where
// to go next.
export function saveBrand(user, body = {}, session = {}) {
  const m = membershipOf(user, session);
  if (!m || m.role !== 'owner') { const e = new Error('Only the brand\'s owner sets it up.'); e.status = 403; throw e; }
  const name = clean(body.name, 60);
  if (!name) throw new Error('The brand needs a name.');
  const a = answers(body.answers), mine = fixes(body.fixes);
  // the six lines as they start: Vetto's words, or the person's own where they said "Not right"
  const lines = understood(a).map(({ key, label, text }) => (mine[key] ? { key, label, text: mine[key], by: 'you' } : { key, label, text, by: 'vetto' }));
  const values = { logo: image(body.logo, 'The logo'), answers: Object.keys(a).length ? a : null, link: a.have?.text || '',
    understood: lines.some(l => l.text) ? lines : null };
  const put = db.prepare('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value');
  const drop = db.prepare('DELETE FROM brand_settings WHERE brand_id = ? AND key = ?');
  db.exec('BEGIN');
  try {
    run('UPDATE brands SET name = ?, onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?', name, m.brand_id);
    for (const [k, v] of Object.entries(values)) {
      if (v === '' || v == null) drop.run(m.brand_id, k);
      else put.run(m.brand_id, k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    db.exec('COMMIT');
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  offerTour(user.id, m.brand_id);
  return '/';
}

// ---------------------------------------------------------------- the tour
const TOUR = 'tour';
export function tourState(userId, brandId) {
  if (!brandId) return { offered: true, finished: false, known: false };
  const row = one('SELECT value FROM user_settings WHERE user_id = ? AND brand_id = ? AND key = ?', userId, brandId, TOUR);
  const v = parse(row?.value, null);
  // no row: a person who was here before the tour existed is not offered it (the account menu has it)
  return v ? { offered: v.offered !== false, finished: Boolean(v.finished), known: true } : { offered: true, finished: false, known: false };
}
export function setTour(userId, brandId, patch = {}) {
  if (!brandId) return null;
  const now = tourState(userId, brandId);
  const v = { offered: patch.offered === undefined ? now.offered : Boolean(patch.offered), finished: patch.finished === undefined ? now.finished : Boolean(patch.finished) };
  run(`INSERT INTO user_settings (user_id, brand_id, key, value) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, brand_id, key) DO UPDATE SET value = excluded.value`, userId, brandId, TOUR, JSON.stringify(v));
  return v;
}
// After an onboarding: the Hub offers the tour once.
export const offerTour = (userId, brandId) => setTour(userId, brandId, { offered: false });
