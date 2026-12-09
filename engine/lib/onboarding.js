// Onboarding (.claude/board/PLAN-CONTURI-BRANDURI.md, stage S7; approved design creative/brand-book/round16/start.js,
// decisions of 3 Nov 2026 in DECIZII.md). Three parts, in this order:
//   1. the ACCOUNT onboarding, once per person: who you are (name, optional photo), your role at the brand (read-only,
//      from memberships). Kept on the person: users.onboarded_at, users.photo. ("What will you do", one of five spaces,
//      was asked here until 24 Nov 2026; the brand's needs screen replaced it, piece 1d. users.work keeps what was
//      given, and the step still takes it if a page sends it.) A person is not a brand, and user_settings rows need a brand
//      (brand_id NOT NULL), so a person who has no brand yet (an invited newcomer, stage S6) still has a place for it;
//      the gate also reads it on every page, and a column is one read with the user row the session already loads.
//   2. the BRAND onboarding, only for an owner whose current brand has brands.onboarded_at NULL: its name, the logo
//      (optional), then ten questions, one per screen (QUESTIONS, below; the onboarding plan approved 24 Nov 2026,
//      vetto-nodes/plan-onboarding.html, piece 1a), then "What we understood": the answers said back as six plain
//      lines, each with "Not right" to write it your way (piece 1c), then what Vetto would start with: Brand, Content
//      and Growth, each Start here, Later or Not needed, suggested from the answers and changed with a tap (piece 1d).
//      Saved to brands (name, onboarded_at) and brand_settings (logo, answers, understood, needs, link: the website
//      named in question 7, and found: what the brand scan found, with the lines said to be off). Since 25 Nov 2026 the
//      website and accounts of question 7 are scanned while the rest is answered (lib/brand-scan.js), and "What we
//      found" comes after "What we understood". FeedMe (brand 1) was made before onboarding existed: it is marked onboarded here.
//   3. the tour on the Hub (public/fx/tour.js), offered once per person and brand after the onboarding, replayable from
//      the account menu. Kept in user_settings (user, brand, 'tour'): { offered, finished }.
// Existing people were onboarded before this existed: the column is filled for them once, when it is added.
import { db, one, all, run } from './db.js';
import { config } from './config.js';
import { FEEDME_BRAND_ID } from './brand.js';
import { SLUG } from './brand-request.js';
import { unnamedBrand } from './invitations.js';
import * as scans from './brand-scan.js';
import * as intake from './intake.js';
import { languageName } from './market.js';

// ---------------------------------------------------------------- columns, once
const userCols = () => db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!userCols().includes('onboarded_at')) {
  db.exec('ALTER TABLE users ADD COLUMN onboarded_at TEXT');
  // everyone already here came in before onboarding: they are not asked again (?onboarding=account shows it to them)
  db.exec('UPDATE users SET onboarded_at = CURRENT_TIMESTAMP');
}
for (const [c, type] of [['photo', 'TEXT'], ['work', 'TEXT']]) if (!userCols().includes(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${type}`);
// Brand 1 existed before brand onboarding: the team never sees it for brand 1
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

// The questions of the brand onboarding (24 Nov 2026; they branch since phase 3, PR E, 7 Dec 2026). The first ones
// (road: true) split the roads: what you sell and to whom, where you are today, what you want to happen, the market and
// the language. Then only the questions that matter for that road: a question with show is asked only when an earlier
// answer picked one of show.any (show: { q, any }, or a list of them, any one is enough). An answer to a question that
// is not asked is not kept. Not everyone needs a brand, content and growth: the answers
// say which, so every question can be skipped, and "Not sure" is an answer. Each says why it is asked. A question has
// options (max: how many can be picked, none = any; exclusive: an option that stands alone, like "Not sure yet"), a
// text (optional words; when: shown only once that option, or one of a list, is picked; link: a web address; adds: words a tap puts in
// the field, to start a line), or both. His rule (18 Nov 2026): a person can always pick or write, so a question with
// options has "Something else" with words of its own, except the time a week, which is a scale (piece 1b).
// feeds: which need it tells Vetto about (brand, content, growth), for the step that comes after the questions.
export const QUESTIONS = [
  { key: 'sell', road: true, short: 'What you sell', q: 'What do you sell?', why: 'So every piece talks about the right thing.', feeds: ['brand', 'growth'], max: 1,
    options: [['product', 'A product'], ['service', 'A service'], ['software', 'An app or software'], ['other', 'Something else']],
    text: { label: 'In one sentence', placeholder: 'For example: specialty coffee, roasted every week', max: 200 } },
  { key: 'payer', road: true, short: 'Who pays', q: 'Who pays you?', why: 'Businesses and people buy differently, and they live on different channels.', feeds: ['growth'], max: 1,
    options: [['business', 'Businesses'], ['people', 'People'], ['both', 'Both'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'Who pays you', max: 120, when: 'other' } },
  { key: 'have', road: true, short: 'Where you are today', q: 'Where are you today?', why: 'We start from what you have. An Instagram alone is enough to start.', feeds: ['brand', 'growth'],
    options: [['social', 'Social accounts'], ['website', 'Website'], ['shop', 'A shop or a place'], ['app', 'An app'], ['logo', 'Logo and colours'], ['ads', 'Ads running'],
      ['customers', 'Customer list'], ['nothing', 'Nothing yet']],
    exclusive: ['nothing'], text: { label: 'Your website, or your app\'s App Store or Google Play link', placeholder: 'brand.com', max: 200, when: ['website', 'app'], link: true },
    // the brand's own accounts (25 Nov 2026): with the website, Vetto looks at what they already show (lib/brand-scan.js)
    more: { key: 'accounts', label: 'Your accounts', placeholder: 'tiktok.com/@yourbrand, instagram.com/yourbrand', max: 400, when: 'social',
      hint: 'Links or @names, as many as you like. Vetto only reads what is public.' } },
  { key: 'goals', road: true, short: 'Next 90 days', q: 'What do you want to happen in the next 90 days?', why: 'This picks the number Vetto proposes to move, and what it starts with.', feeds: ['brand', 'content', 'growth'], max: 2,
    options: [['aware', 'More people know us'], ['customers', 'More customers or orders'], ['downloads', 'More app downloads'], ['leads', 'More leads or sign-ups'],
      ['regular', 'Post regularly'], ['brand', 'A clear brand'], ['launch', 'Launch something'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'What you want', max: 160, when: 'other' } },
  { key: 'market', road: true, short: 'Your market', q: 'Where are your customers?', why: 'Prices, dates and posts follow the country. Vetto fills them in for you.', feeds: ['content', 'growth'], max: 1,
    options: [['NL', 'Netherlands'], ['RO', 'Romania'], ['PT', 'Portugal'], ['GB', 'United Kingdom'], ['US', 'United States'], ['other', 'Somewhere else']],
    text: { label: 'The city, and the country if it is not above', placeholder: 'For example: Lisbon', max: 80 } },
  { key: 'lang', road: true, short: 'Your language', q: 'What language do your posts speak?', why: 'Vetto writes and recommends in it.', feeds: ['content'], max: 1,
    options: [['local', 'The country\'s language'], ['en', 'English'], ['other', 'Another one']],
    text: { label: 'Which one', placeholder: 'For example: Portuguese', max: 40, when: 'other' } },
  // the roads' own questions: a business buyer, a place people come to, and money on ads
  { key: 'deal', short: 'How they start', q: 'How does a business start with you?', why: 'A call, a form or a checkout: the number Vetto counts follows it.', feeds: ['growth'], max: 1,
    show: { q: 'payer', any: ['business', 'both'] },
    options: [['call', 'A call or a demo'], ['quote', 'A form or a quote'], ['online', 'They buy online'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'How they start', max: 120, when: 'other' } },
  { key: 'visit', short: 'How they buy', q: 'How do people buy from you?', why: 'So Vetto counts what really happens: a visit, an order, a delivery.', feeds: ['growth'],
    show: { q: 'have', any: ['shop'] },
    options: [['walkin', 'They come in'], ['delivery', 'Delivery apps'], ['online', 'Online'], ['phone', 'Phone or messages'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'How they buy', max: 120, when: 'other' } },
  { key: 'ads', short: 'Ads', q: 'Will you pay for ads?', why: 'This sets the second cap, for ads, apart from making the content.', feeds: ['growth'], max: 1,
    show: { q: 'goals', any: ['customers', 'downloads', 'leads', 'launch'] },
    options: [['none', 'Not now'], ['small', 'A small test'], ['running', 'We already run ads']],
    text: { label: 'About how much a month, in USD', placeholder: '300', max: 12, when: 'running' } },
  { key: 'for', short: 'Who it is for', q: 'Who is it for, in your words?', why: 'We write for one real person, not for “everyone”.', feeds: ['brand', 'content'],
    options: [], text: { label: 'Who they are', placeholder: 'For example: small cafés in the north, and people who brew at home', max: 600, long: true, hint: 'Anything that helps. Tap one to start a line.', adds: ['Age', 'Job', 'City'] } },
  { key: 'why', short: 'Why you', q: 'Why do people pick you over the alternative?', why: 'This is your positioning. “Not sure yet” is a fine answer: Vetto helps find it.', feeds: ['brand'],
    options: [['cheaper', 'Cheaper'], ['quality', 'Better quality'], ['faster', 'Faster'], ['local', 'Local, we know them'], ['only', 'Only one that does it'], ['unsure', 'Not sure yet']],
    exclusive: ['unsure'], text: { label: 'Or in your words', placeholder: 'What people say when they pick you', max: 300 } },
  { key: 'stage', short: 'Where you are', q: 'Where are you now?', why: 'A launch and a growing business need different first steps.', feeds: ['growth'], max: 1,
    options: [['idea', 'An idea'], ['first', 'First customers'], ['growing', 'Growing'], ['known', 'Well known'], ['other', 'Something else']],
    text: { label: 'In your words', placeholder: 'Where you are now', max: 120, when: 'other' } },

  { key: 'channels', short: 'Your channels', q: 'Where are your people?', why: 'The plan only makes pieces for these channels.', feeds: ['content', 'growth'],
    options: [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['elsewhere', 'Somewhere else'], ['unsure', 'Not sure, help me pick']], exclusive: ['unsure'],
    text: { label: 'Where', placeholder: 'For example: YouTube, a newsletter, a forum', max: 120, when: 'elsewhere' } },
  { key: 'make', short: 'What you make', q: 'What can you make yourself?', why: 'Pieces you can finish in minutes, not ones that need a crew.', feeds: ['content'],
    options: [['film', 'Film myself'], ['photos', 'Take photos'], ['write', 'Write'], ['other', 'Something else'], ['none', 'Nothing, draft it all']], exclusive: ['none'],
    text: { label: 'In your words', placeholder: 'What you can make', max: 120, when: 'other' } },
  { key: 'time', short: 'Time a week', q: 'How much time a week for this?', why: 'This sets how many pieces a week. You can change it any time.', feeds: ['content'], max: 1,
    options: [['15m', '15 minutes'], ['hour', 'About an hour'], ['hours', 'A few hours']] },
];

// At most 8 questions are shown (the team's decision of 9 Dec 2026; VETTO.md §5: a few questions split the paths, then only the ones
// that matter for that goal): the 8 that change Vetto's proposal most, of those this road asks. The rest wait behind
// "More questions", optional. The order, the plan's weight first: the six that split the paths, the road's own questions
// (how a business starts sets the number, ads set the ads cap, how people buy sets what is counted), then the time a
// week (the monthly cap), then the ones that shape the pieces, not the plan. rank: its place in this order, from 1.
export const SHOWN_MAX = 8;
const RANK = ['sell', 'payer', 'have', 'goals', 'market', 'lang', 'deal', 'ads', 'visit', 'time', 'channels', 'for', 'why', 'stage', 'make'];
for (const q of QUESTIONS) q.rank = RANK.indexOf(q.key) + 1 || RANK.length + 1;
// The keys this road asks, given the answers so far: { first: the ≤ 8 shown, in the questions' order; more: the rest }.
export function firstQuestions(a = {}) {
  const asked = QUESTIONS.filter(q => shown(q, a));
  const first = new Set([...asked].sort((x, y) => x.rank - y.rank).slice(0, SHOWN_MAX).map(q => q.key));
  return { first: asked.filter(q => first.has(q.key)).map(q => q.key), more: asked.filter(q => !first.has(q.key)).map(q => q.key) };
}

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
  if (!m || m.role !== 'owner' || m.onboarded_at) return null;
  // a brand added beside one already set up (the account menu's "Add a brand", 25 Nov 2026) holds nothing back: it
  // waits in the menu until its owner finishes it. A newcomer's only brand is still set up first.
  const other = one(`SELECT 1 AS y FROM memberships x JOIN brands b ON b.id = x.brand_id WHERE x.user_id = ? AND x.removed_at IS NULL
    AND b.archived_at IS NULL AND b.onboarded_at IS NOT NULL AND b.id != ? LIMIT 1`, user.id, m.brand_id);
  return other ? null : 'brand';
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
    role: m ? m.role : null, roles: ROLE_INFO,
  };
}

// What the brand onboarding starts from: what the brand already holds.
export function brandState(user, session = {}) {
  const m = membershipOf(user, session);
  if (!m) return null;
  // a brand made by a brand-less invitation starts with a working name ("Maria's brand"): its owner names it here
  const name = unnamedBrand(m.slug) && !m.onboarded_at ? '' : m.name;
  const answers = parse(brandSetting(m.brand_id, 'answers'), {}) || {};
  // a website saved before the questions existed starts question 7
  const site = brandSetting(m.brand_id, 'link');
  if (site && !answers.have) answers.have = { pick: ['website'], text: site };
  const fixed = Object.fromEntries((parse(brandSetting(m.brand_id, 'understood'), []) || []).filter(l => l.by === 'you' || l.why)
    .map(l => [l.key, { text: l.by === 'you' ? l.text : '', why: l.why || [] }]));
  return { id: m.brand_id, name, logo: brandSetting(m.brand_id, 'logo') || '', answers, fixes: fixed, lineOff: LINE_OFF, foundReasons: FOUND_OFF,
    paidReady: scans.paidReady(), maxCredits: scans.maxCredits(), questions: QUESTIONS, shownMax: SHOWN_MAX };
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
// Is this question asked, given the answers before it? (show: { q, any } or a list; any one picked is enough.)
export function shown(q, a = {}) {
  if (!q.show) return true;
  return [].concat(q.show).some(c => (a[c.q]?.pick || []).some(k => c.any.includes(k)));
}
const whenOk = (when, pick) => !when || [].concat(when).some(w => pick.includes(w));
export function answers(v) {
  const out = {};
  const src = v && typeof v === 'object' ? v : {};
  for (const q of QUESTIONS) {
    // a question this road does not ask keeps no answer (the earlier answers are already in out: questions come in order)
    if (!shown(q, out)) continue;
    const a = src[q.key];
    if (!a || typeof a !== 'object') continue;
    const allowed = new Set(q.options.map(([k]) => k));
    let pick = [...new Set((Array.isArray(a.pick) ? a.pick : []).map(String))].filter(k => allowed.has(k));
    const alone = pick.find(k => (q.exclusive || []).includes(k));
    if (alone) pick = [alone];
    if (q.max && pick.length > q.max) throw new Error(`${q.q} Pick up to ${q.max}.`);
    let text = '';
    if (q.text && whenOk(q.text.when, pick)) {
      text = q.text.long ? cleanLong(a.text, q.text.max) : clean(a.text, q.text.max);
      if (text && q.text.link) text = link(text);
    }
    const more = q.more && whenOk(q.more.when, pick) ? clean(a[q.more.key], q.more.max) : '';
    if (pick.length || text) out[q.key] = { pick, text, ...(more ? { [q.more.key]: more } : {}) };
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
  goals: { aware: 'more people to know you', customers: 'more customers', downloads: 'more app downloads', leads: 'more leads', regular: 'to post regularly', brand: 'a clear brand', launch: 'to launch something' },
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
    const mk2 = intake.marketOf(a), lang = mk2.language ? languageName(mk2.language) : '';
    const market = mk2.country ? sentence(`In ${[mk2.place, mk2.country_name].filter(Boolean).join(', ')}${lang ? `, in ${lang}` : ''}`) : '';
    lines.where = [market, where, make, sentence(PHRASE.time[picked('time')[0]])].filter(Boolean).join(' '); }
  // the look: what they have, as it is; never one Vetto makes
  lines.look = picked('have').includes('logo') ? 'Your logo and colours, as they are. Vetto uses them and does not redesign them.'
    : a.have ? 'No logo or colours yet. Vetto works in each platform\'s own style and does not design one.' : '';
  return UNDERSTOOD.map(u => ({ ...u, text: lines[u.key] || '' }));
}

// ---------------------------------------------------------------- what Vetto would start with (piece 1d)
// Not everyone needs a brand, content and growth (his comment, 18 Nov 2026: no invisible obligation). The answers
// suggest each one's state, with the reason in plain words; the person changes any of them with a tap. At least one
// is "start": a brand that needs nothing now still starts somewhere, and content is where Vetto starts by default.
export const NEEDS = [
  { key: 'brand', label: 'Brand', line: 'Who you are, in words: positioning, voice, what you stand for. Never a logo.' },
  { key: 'content', label: 'Content', line: 'A plan and pieces to post, made for your channels and your time.' },
  { key: 'growth', label: 'Growth', line: 'Turning attention into customers: posts that bring people, links we can count.' },
];
export const NEED_STATES = [['start', 'Start here'], ['later', 'Later'], ['no', 'Not needed now']];
const NEED_KEYS = new Set(NEEDS.map(n => n.key)), STATE_KEYS = new Set(NEED_STATES.map(([k]) => k));
export function needs(a = {}) {
  const picked = k => (a[k]?.pick || []), goals = picked('goals'), why = picked('why'), stage = picked('stage')[0], have = picked('have');
  const ch = picked('channels').filter(k => k !== 'unsure' && k !== 'elsewhere').map(k => labelOf('channels', k));
  const time = { '15m': 'about 15 minutes', hour: 'about an hour', hours: 'a few hours' }[picked('time')[0]];
  const out = {};
  // brand: asked for, or the reason people pick you is not clear yet; not needed when the brand already has its look
  // and a reason; otherwise later
  if (goals.includes('brand') || why.includes('unsure') || stage === 'idea') {
    out.brand = { state: 'start', why: goals.includes('brand') ? 'You want a clear brand. Vetto helps you put it into words; it does not design a logo.'
      : why.includes('unsure') ? 'You are not sure yet why people pick you. Vetto helps you find it and say it.'
        : 'You are at the idea stage: knowing who you are comes first.' };
  } else if (have.includes('logo') && why.length) {
    out.brand = { state: 'no', why: 'You already have a logo, colours and a reason people pick you. Vetto uses them as they are.' };
  } else out.brand = { state: 'later', why: 'Not the first thing for you. Vetto learns who you are from what you make.' };
  // content: posting regularly or being known, or channels to post on
  if (goals.includes('regular') || goals.includes('aware') || ch.length) {
    out.content = { state: 'start', why: `${goals.includes('regular') ? 'You want to post regularly.' : goals.includes('aware') ? 'You want more people to know you.' : 'You have channels to post on.'}`
      + ` Vetto plans and drafts pieces${ch.length ? ` for ${andList(ch)}` : ''}${time ? `, for ${time} a week` : ''}.` };
  } else out.content = { state: 'later', why: 'Not asked for yet. Turn it on when you want to post.' };
  // growth: customers or a launch, or a business that has started
  if (goals.includes('customers') || goals.includes('launch') || goals.includes('downloads') || goals.includes('leads')) {
    out.growth = { state: 'start', why: goals.includes('launch') ? 'You want to launch something. Vetto plans how people hear about it and counts who comes.'
      : goals.includes('downloads') ? 'You want more downloads. Posts that bring people to your app, and links we can count.'
      : goals.includes('leads') ? 'You want more leads. Posts that bring the right people to talk to you, and links we can count.'
      : 'You want more customers. Posts that bring people to you, and links we can count.' };
  } else if (stage === 'first' || stage === 'growing') {
    out.growth = { state: 'later', why: 'You already have customers. Growth comes once the posting runs.' };
  } else out.growth = { state: 'later', why: 'Not now. Turn it on when you want more customers.' };
  if (!Object.values(out).some(n => n.state === 'start')) out.content = { state: 'start', why: 'Vetto starts with a few pieces to post, so there is something to learn from.' };
  return NEEDS.map(n => ({ ...n, ...out[n.key] }));
}
// The states the person kept: { brand, content, growth } from the page, checked; at least one "start".
export function needChoice(v, a = {}) {
  const base = needs(a), src = v && typeof v === 'object' ? v : {};
  const out = base.map(n => {
    const s = STATE_KEYS.has(String(src[n.key])) ? String(src[n.key]) : n.state;
    return { key: n.key, state: s, by: s === n.state ? 'vetto' : 'you' };
  });
  if (!out.some(n => n.state === 'start')) throw new Error('Pick at least one to start with.');
  return out;
}

// "Not right" on a line (piece 1c), with what is off (piece 2a): a tap on one or more of these, and/or the line in the
// person's own words. Never a bare "not good enough" (his comment, 18 Nov 2026).
export const LINE_OFF = ['Too vague', 'Not us', 'Wrong about us', 'Missing something'];
// { key: { text, why: [...] } } (a plain string is the text alone), only the six lines, short; nothing given, nothing kept.
export function fixes(v) {
  const out = {};
  for (const [k, raw] of Object.entries(v && typeof v === 'object' ? v : {})) {
    if (!UND_KEYS.has(k)) continue;
    const f = raw && typeof raw === 'object' ? raw : { text: raw };
    const text = cleanLong(f.text, 400);
    const why = [...new Set((Array.isArray(f.why) ? f.why : []).map(String))].filter(x => LINE_OFF.includes(x));
    if (text || why.length) out[k] = { text, why };
  }
  return out;
}

// ---------------------------------------------------------------- what we found (the brand scan, 25 Nov 2026)
// The website and the accounts of question 7, looked at while the person answers the rest (lib/brand-scan.js): a line
// of what was found that is off says why, like the lines of what we understood. Kept with the brand as { scan, off }.
export const FOUND_OFF = ['Not ours', 'Out of date', 'Numbers look wrong', 'We stopped this'];
// What the onboarding scans: the website of question 7 (a scan needs one) and the accounts written with it.
export function scanInput(a = {}) {
  const have = a.have || {};
  const p = have.pick || [];
  return { link: p.includes('website') || p.includes('app') ? have.text || '' : '', accounts: p.includes('social') ? have.accounts || '' : '' };
}
export function foundChoice(v, brandId) {
  const f = v && typeof v === 'object' ? v : {};
  const id = Number(f.scan);
  if (!id || !one('SELECT id FROM brand_scans WHERE id = ? AND brand_id = ?', id, brandId)) return null;
  // { line key: { why: [reasons], text } }, only the reasons offered, short; a line with neither is not kept
  const off = {};
  for (const [k, raw] of Object.entries(f.off && typeof f.off === 'object' ? f.off : {})) {
    if (!/^[a-z_]{2,40}$/.test(k) || !raw || typeof raw !== 'object') continue;
    const why = [...new Set((Array.isArray(raw.why) ? raw.why : []).map(String))].filter(x => FOUND_OFF.includes(x));
    const text = cleanLong(raw.text, 300);
    if (why.length || text) off[k] = { why, text };
  }
  return { scan: id, off };
}

// ---------------------------------------------------------------- saving
// The account onboarding. Returns where to go next.
export function saveAccount(user, body = {}, session = {}) {
  const name = clean(body.name, 60);
  if (!name) throw new Error('Your name is needed: it is how the team sees you.');
  // what you will do: no longer asked (piece 1d); kept when a page still sends it
  const work = [...new Set((Array.isArray(body.work) ? body.work : []).map(String))].filter(k => WORK_KEYS.has(k));
  const photo = image(body.photo, 'The photo');
  run('UPDATE users SET name = ?, photo = ?, work = COALESCE(?, work), onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?',
    name, photo || null, work.length ? JSON.stringify(work) : null, user.id);
  const next = due(user, session);
  if (next === 'brand') return '/onboarding/brand';
  offerTour(user.id, membershipOf(user, session)?.brand_id);
  return '/light';
}

// The brand onboarding: the owner's current brand, its name, its logo and the answers to the questions. Returns where
// to go next.
// The address of a brand named in its onboarding: its name in plain letters, with a number when it is taken.
export function slugFor(name, brandId) {
  const base = String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'brand';
  for (let n = 1; n < 1000; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (SLUG.test(slug) && !one('SELECT id FROM brands WHERE slug = ? AND id != ?', slug, brandId)) return slug;
  }
  return `brand-${brandId}`;
}

export function saveBrand(user, body = {}, session = {}) {
  const m = membershipOf(user, session);
  if (!m || m.role !== 'owner') { const e = new Error('Only the brand\'s owner sets it up.'); e.status = 403; throw e; }
  // on the page the person's yes is their click on "Yes, confirm" (body.yes, lib/intake.js confirm), kept as their words;
  // words they wrote, when the page sends any, win. The person is on the page: whose words is never in question.
  setUpBrand(m.brand_id, m.slug, { ...body, said_by: null }, { userId: user.id, said_in: 'page' });
  offerTour(user.id, m.brand_id);
  return '/light';
}

// What the brand onboarding writes, for the page above and for a brand made through the API (routes/api.js, 30 Nov
// 2026): the name (and the address, while it is still a working one), the logo, the answers, the six lines, the needs.
// Since phase 3, PR E (lib/intake.js): the kit's market and category where empty, so the brand can produce at once, and
// what the person confirmed of Vetto's proposal: the goal, the two caps, the way of working (body.goal, body.caps,
// body.way; each only when sent), with the person's words (body.words, and body.said_by when an agent passes them on) or,
// on the page, their click on "Yes, confirm" (body.yes) for the decision log. Returns { name, slug, understood, needs, kit, goal, caps, way, skipped }.
export function setUpBrand(brandId, slug, body = {}, { userId = null, said_in = null } = {}) {
  const m = { brand_id: brandId, slug };
  const name = clean(body.name, 60);
  if (!name) throw new Error('The brand needs a name.');
  const a = answers(body.answers), mine = fixes(body.fixes), picked = needChoice(body.needs, a);
  // the six lines as they start: Vetto's words, or the person's own where they said "Not right"
  // what is off, when said, stays with the line: the next round of Vetto's words learns from it
  const lines = understood(a).map(({ key, label, text }) => {
    const f = mine[key];
    if (!f) return { key, label, text, by: 'vetto' };
    return { key, label, text: f.text || text, by: f.text ? 'you' : 'vetto', ...(f.why.length ? { why: f.why } : {}) };
  });
  const values = { logo: image(body.logo, 'The logo'), answers: Object.keys(a).length ? a : null, link: a.have?.text || '',
    understood: lines.some(l => l.text) ? lines : null, needs: picked, found: foundChoice(body.found, m.brand_id) };
  // answering again without a new scan keeps what the last one found
  if (body.again === true && !values.found) delete values.found;
  const put = db.prepare('INSERT INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?) ON CONFLICT(brand_id, key) DO UPDATE SET value = excluded.value');
  const drop = db.prepare('DELETE FROM brand_settings WHERE brand_id = ? AND key = ?');
  db.exec('BEGIN');
  try {
    run('UPDATE brands SET name = ?, onboarded_at = COALESCE(onboarded_at, CURRENT_TIMESTAMP) WHERE id = ?', name, m.brand_id);
    if (unnamedBrand(m.slug)) run('UPDATE brands SET slug = ? WHERE id = ?', slugFor(name, m.brand_id), m.brand_id);
    for (const [k, v] of Object.entries(values)) {
      if (v === '' || v == null) drop.run(m.brand_id, k);
      else put.run(m.brand_id, k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    db.exec('COMMIT');
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  const kit = intake.fillKit(m.brand_id, a);
  const set = intake.confirm(m.brand_id, a, { goal: body.goal, caps: body.caps, way: body.way, words: body.words, said_by: body.said_by ?? null,
    yes: body.yes ?? null, said_in, userId });
  return { name, slug: one('SELECT slug FROM brands WHERE id = ?', m.brand_id)?.slug, understood: values.understood || [], needs: picked,
    kit, goal: set.goal, caps: set.caps, way: set.way, skipped: set.skipped };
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
