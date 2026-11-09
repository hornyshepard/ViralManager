// The brand's documents, in Atlas (Dumitru, 9 Nov 2026; .claude/board/PLAN-ATLAS-DOCUMENTE.md, stage A1): brand
// strategy, customer journey, marketing strategy, content strategy, content plan, campaign plan, measurement plan.
// The client writes them. Each document is a list of sections, each with one plain question and an empty field; the
// sections are a starting point, not a form to finish: any can stay empty, and the client can add sections of their own.
// Vetto writes nothing here by itself: every saved text carries who wrote it and when, and every save keeps the text it
// replaced (brand_doc_versions), so any earlier version can come back. No Claude and no cost in this stage: the
// "how others thought" panel (A3) and the draft on request (A4) come later.
import { db, one, all, run, tx } from './db.js';
import { FEEDME_BRAND_ID } from './brand.js';

db.exec(`CREATE TABLE IF NOT EXISTS brand_docs (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), kind TEXT NOT NULL, section TEXT NOT NULL,
  title TEXT, text TEXT, by INTEGER REFERENCES users(id), at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT,
  UNIQUE (brand_id, kind, section)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS brand_doc_versions (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL DEFAULT 1 REFERENCES brands(id), kind TEXT NOT NULL, section TEXT NOT NULL,
  title TEXT, text TEXT, by INTEGER REFERENCES users(id), at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
db.exec('CREATE INDEX IF NOT EXISTS brand_doc_versions_section ON brand_doc_versions (brand_id, kind, section, id)');

// The brand of the request. One brand until the request carries its own (PLAN-CONTURI-BRANDURI.md, stage S3): then only
// this function changes.
export const brandOf = (req = null) => req?.brand?.id || FEEDME_BRAND_ID;

const s = (key, title, q, hint, placeholder) => ({ key, title, q, hint, placeholder });
// The seven documents, in one possible order. `line` is what the document answers. Each section has a `title`, its
// heading when the document is read, and a question, shown when it is written: the questions are the only help a client
// sees when they ask for none, so they stay short and plain.
export const DOCS = [
  { kind: 'brand', name: 'Brand strategy', line: 'Who we are, for whom, what we want to be known for, what we believe that others don’t.', sections: [
    s('result', 'The result in 12 months', 'Where do you want the brand to be in 12 months?', 'One result you could check, in your own words.', 'e.g. the app people in our city open first when they can’t decide what to eat'),
    s('audience', 'Who it is for', 'Who is it for?', 'The people you most want to reach. Who it is not for helps too.', 'e.g. friends who eat together and never agree'),
    s('known_for', 'What we want to be known for', 'What do you want the brand to be known for?', 'One sentence. You can come back to it any time.', 'e.g. turning “what do we eat?” into a one-minute game'),
    s('belief', 'What we believe', 'What do you believe that others in your field don’t?', 'Where you disagree with what everyone says.', 'e.g. people don’t need more choice, they need less'),
    s('proof', 'Our proof', 'What proof do you have?', 'Results, numbers, stories, people who would vouch for you.', 'e.g. reviews, a number from a test, a partner'),
    s('voice', 'Voice', 'How does the brand speak?', 'A few words, or a line it would say and one it never would.', 'e.g. short, warm, a little cheeky; never preachy'),
    s('persona', 'Persona', 'If the brand were a person, who would it be?', 'Optional. Some brands want a character, some don’t.', 'e.g. the friend who always picks the restaurant'),
  ] },
  { kind: 'journey', name: 'Customer journey', line: 'The way a person goes from “never heard of you” to “buys again”, and what they feel on the way.', sections: [
    s('stages', 'The steps', 'What are the steps from “never heard of you” to “buys again”?', 'Name them your way. Three is enough to start.', 'e.g. sees a post · follows · downloads · orders · orders again'),
    s('thinks', 'What they think', 'What does the person think at each step?', 'The question in their head.', 'e.g. “is this for me?” · “is it worth the download?”'),
    s('feels', 'What they feel', 'What do they feel at each step?', 'Curious, unsure, excited, annoyed…', ''),
    s('meets', 'Where they meet us', 'Where do they meet you at each step?', 'Platforms, places, people, the app itself.', 'e.g. TikTok · the profile · the App Store page'),
    s('stops', 'What stops them', 'What stops them from going on?', 'Doubts, effort, price, timing.', 'e.g. one more app on the phone'),
  ] },
  { kind: 'marketing', name: 'Marketing strategy', line: 'On which channels, with what money, for which goal, and how you know it works.', sections: [
    s('goal', 'Goal', 'What is the goal, and the number that shows it?', 'One number is easier to follow than five.', 'e.g. downloads per week'),
    s('channels', 'Channels', 'Which channels, and what is each one for?', '', 'e.g. TikTok to be found, Instagram to be liked'),
    s('paid', 'Organic and paid', 'How do organic and paid work together?', 'If you pay at all: what for and when.', 'e.g. boost a post only after it did well on its own'),
    s('budget', 'Budget', 'What can you spend, and on what?', 'A range is fine.', ''),
    s('pace', 'Pace', 'What pace can you keep?', 'Posts, tests, reviews: what is realistic for your team.', ''),
  ] },
  { kind: 'content', name: 'Content strategy', line: 'Which themes and formats, on which accounts, and what you learn from each post.', sections: [
    s('themes', 'Themes', 'What do you want to talk about?', 'The themes you keep coming back to.', ''),
    s('formats', 'Formats', 'Which formats do you bet on?', 'The shapes of content you want to try or keep.', 'e.g. street questions, before and after, memes'),
    s('types', 'Why we post', 'Why do you post: to teach, to entertain, to sell?', 'The mix you want, in your words.', ''),
    s('accounts', 'Accounts', 'Which accounts, and what is each one for?', 'Each account’s own plan stays on the Accounts tab.', ''),
    s('win', 'How we stand out', 'How do you want to stand out in a format?', 'Better made, brought from another field, or more of it.', ''),
    s('learn', 'How we learn', 'How will you learn from what you post?', 'What you look at, and when.', ''),
  ] },
  { kind: 'plan', name: 'Content plan', line: 'What you make this week, who makes it, for which account, on which day.', sections: [
    s('week', 'This week', 'What do you want to make this week?', 'Batches keep the details: this is the short version.', ''),
    s('who', 'Who', 'Who does what?', '', ''),
    s('accounts', 'Accounts', 'For which accounts?', '', ''),
    s('days', 'Days', 'On which days?', '', ''),
  ] },
  { kind: 'campaign', name: 'Campaign plan', line: 'An idea that worked, taken further on several channels.', sections: [
    s('idea', 'The idea', 'Which idea worked, and why do you want to take it further?', 'Campaigns keep each campaign’s steps.', ''),
    s('channels', 'Where it goes', 'Where do you want to take it?', 'Channels, places, partners, merch.', ''),
    s('gates', 'When we decide', 'When do you stop and decide?', 'The moments you want to look before going on.', ''),
  ] },
  { kind: 'measure', name: 'Measurement plan', line: 'Which numbers you watch, what “it worked” means to you, and how long you wait.', sections: [
    s('numbers', 'Numbers we watch', 'Which numbers do you watch?', 'Views, follows, link clicks, downloads, sales…', ''),
    s('worked', 'What “it worked” means', 'What does “it worked” mean to you?', 'Your own threshold. It can change.', 'e.g. three times the account’s usual views'),
    s('wait', 'How long we wait', 'How long do you wait before you judge a post?', '', 'e.g. three days'),
    s('rhythm', 'When we look back', 'When do you look back, if you want to?', 'Optional. A rhythm you set for yourself.', ''),
  ] },
];
export const KINDS = DOCS.map(d => d.kind);
export const doc = kind => DOCS.find(d => d.kind === kind) || null;

const OWN = 'own:';
const isOwn = section => String(section).startsWith(OWN);
const clean = (v, n) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);
export const TEXT_MAX = 4000;
export const TITLE_MAX = 120;

// A document with its sections in order: the fixed ones, then the client's own (oldest first). Each section has
// { key, title, q, hint, placeholder, own, text, by, by_name, at, versions } where `versions` counts the earlier texts.
export function read(kind, brandId = FEEDME_BRAND_ID) {
  const d = doc(kind);
  if (!d) return null;
  const rows = all(`SELECT d.*, u.name by_name FROM brand_docs d LEFT JOIN users u ON u.id = d.by
    WHERE d.brand_id = ? AND d.kind = ? AND d.removed_at IS NULL ORDER BY d.id`, brandId, kind);
  const counts = new Map(all(`SELECT section, COUNT(*) n FROM brand_doc_versions WHERE brand_id = ? AND kind = ? GROUP BY section`, brandId, kind)
    .map(r => [r.section, r.n]));
  const byKey = new Map(rows.map(r => [r.section, r]));
  const fill = (base, r) => ({ ...base, text: r?.text || '', by: r?.by || null, by_name: r?.by_name || null, at: r?.text ? r.at : null,
    versions: Math.max(0, (counts.get(base.key) || 0) - 1) });
  const fixed = d.sections.map(x => fill({ ...x, own: false }, byKey.get(x.key)));
  const own = rows.filter(r => isOwn(r.section)).map(r => fill({ key: r.section, title: r.title, q: r.title, hint: '', placeholder: '', own: true }, r));
  const sections = [...fixed, ...own];
  return { ...d, sections, written: sections.filter(x => x.text).length };
}

// The seven documents with how many sections the client wrote and when one last changed. No score, no "complete".
export function list(brandId = FEEDME_BRAND_ID) {
  return DOCS.map(d => {
    const r = read(d.kind, brandId);
    const last = one(`SELECT MAX(at) at FROM brand_docs WHERE brand_id = ? AND kind = ? AND removed_at IS NULL AND text IS NOT NULL AND text != ''`, brandId, d.kind)?.at || null;
    return { kind: d.kind, name: d.name, line: d.line, sections: r.sections.length, written: r.written, last };
  });
}

function keep(brandId, kind, section, title, text, userId) {
  run('INSERT INTO brand_doc_versions (brand_id, kind, section, title, text, by) VALUES (?, ?, ?, ?, ?, ?)', brandId, kind, section, title, text, userId);
}
function check(kind, section, brandId) {
  const d = doc(kind);
  if (!d) throw new Error('There is no such document.');
  if (isOwn(section)) {
    if (!one('SELECT 1 FROM brand_docs WHERE brand_id = ? AND kind = ? AND section = ? AND removed_at IS NULL', brandId, kind, section)) {
      throw new Error('That section is not there any more.');
    }
    return d;
  }
  if (!d.sections.some(x => x.key === section)) throw new Error('There is no such section.');
  return d;
}

// Saves one section as the person wrote it. An empty text clears the section (its earlier texts stay in the history).
// Saving the same text again changes nothing.
export function save(kind, section, text, userId, brandId = FEEDME_BRAND_ID) {
  check(kind, section, brandId);
  const t = clean(text, TEXT_MAX);
  const now = one('SELECT title, text FROM brand_docs WHERE brand_id = ? AND kind = ? AND section = ?', brandId, kind, section);
  if ((now?.text || '') === t) return { changed: false };
  tx(() => {
    run(`INSERT INTO brand_docs (brand_id, kind, section, text, by, at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT (brand_id, kind, section) DO UPDATE SET text = excluded.text, by = excluded.by, at = excluded.at`, brandId, kind, section, t, userId);
    keep(brandId, kind, section, now?.title || null, t, userId);
  });
  return { changed: true };
}

// A section of the client's own, under the fixed ones: a title (their question or heading) and, if they like, a text.
export function addOwn(kind, title, text, userId, brandId = FEEDME_BRAND_ID) {
  if (!doc(kind)) throw new Error('There is no such document.');
  const ti = clean(title, TITLE_MAX).replace(/\s+/g, ' ');
  if (!ti) throw new Error('Give the section a title first.');
  const t = clean(text, TEXT_MAX);
  const section = `${OWN}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  tx(() => {
    run('INSERT INTO brand_docs (brand_id, kind, section, title, text, by) VALUES (?, ?, ?, ?, ?, ?)', brandId, kind, section, ti, t, userId);
    keep(brandId, kind, section, ti, t, userId);
  });
  return section;
}

// Takes one of the client's own sections out of the document. The row and its history stay; nothing is deleted.
export function removeOwn(kind, section, brandId = FEEDME_BRAND_ID) {
  if (!isOwn(section)) throw new Error('Only a section of your own can be taken out; the others can just stay empty.');
  check(kind, section, brandId);
  run('UPDATE brand_docs SET removed_at = CURRENT_TIMESTAMP WHERE brand_id = ? AND kind = ? AND section = ?', brandId, kind, section);
}

// The earlier texts of a section, newest first, without the one shown now.
export function history(kind, section, brandId = FEEDME_BRAND_ID, limit = 10) {
  check(kind, section, brandId);
  return all(`SELECT v.id, v.text, v.at, u.name by_name FROM brand_doc_versions v LEFT JOIN users u ON u.id = v.by
    WHERE v.brand_id = ? AND v.kind = ? AND v.section = ? ORDER BY v.id DESC LIMIT ?`, brandId, kind, section, limit + 1).slice(1);
}

// Brings an earlier text back: saved as a new version by the person who chose it, so the history keeps growing.
export function restore(kind, section, versionId, userId, brandId = FEEDME_BRAND_ID) {
  check(kind, section, brandId);
  const v = one('SELECT text FROM brand_doc_versions WHERE id = ? AND brand_id = ? AND kind = ? AND section = ?', Number(versionId), brandId, kind, section);
  if (!v) throw new Error('That version is not there.');
  return save(kind, section, v.text, userId, brandId);
}
