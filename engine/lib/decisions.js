// What the team chose (5 Oct 2026: the brand is found over time, and people decide). Read from what the platform
// already records, with no tracking of its own:
// - the adaptations they developed, filmed or made a carousel from (productions by save and adaptation; not the
//   shot lists written automatically when a save arrives), and the plans they saved from the chat;
// - what they wrote in the adaptation chat; Gate 1 yes and no, with the reason;
// - the words they changed on carousels and statics, against what was proposed;
// - the warnings they went past (the overrides table, when it exists);
// - what they said no to, and why (the taste log, lib/taste.js): a suggestion dismissed, a save archived, a remix passed
//   over…, with the one line of why they gave;
// - what they posted, and how it did (metric_snapshots): a TikTok video linked to its piece, a post marked by hand or
//   made outside Vetto (posts kept by hand, the daily log in lib/results-log.js), a test variant; with its account and its
//   format when they are known. The posts with numbers, ranked by share rate, are the results.
// teamChoices() is the short text the prompts get, as preference and never as a rule; learning() is the Brand brain's
// "What we're learning"; proposals.suggest() turns it into rule changes a person can use or dismiss.
import { db as logDb, one, all, run, json, addColumn, pieceRows } from './db.js';
import * as steps from './steps.js';
import { B } from './brand-context.js';
import { postFormatStats, FORMAT_KIND } from './learnings.js';
import * as taste from './taste.js';
import { memoryLines } from './learning/memory.js';

const KIND = { generate: 'AI footage', carousel: 'a carousel', static: 'a static', variant: 'variants' };
const cut = (s, n = 70) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const hasTable = name => Boolean(one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, name));
// Demo text never reaches a prompt or the rulebook.
const real = list => list.filter(x => !x.text.includes('[demo]'));
const madeAs = (p, ad) => (p.kind !== 'upload' ? KIND[p.kind] || p.kind : p.upload_source === 'outside' ? 'a post made outside Vetto'
  : ad?.route === 'original' ? 'the original video' : p.upload_kind === 'photo' ? 'their own photo' : 'their own footage');

const hasColumn = (table, column) => hasTable(table) && all(`PRAGMA table_info(${table})`).some(c => c.name === column);
// The latest numbers of a posted piece, as words: "1,200 views, share rate 1.50%". Each is its last known value: a
// snapshot typed in the evening may hold only some of them.
function numbers(column, id) {
  const last = k => one(`SELECT ${k} AS v FROM metric_snapshots WHERE ${column === 'variant' ? 'variant_id' : 'production_id'} = ? AND brand_id = ? AND ${k} IS NOT NULL
    AND ${pieceRows()} ORDER BY taken_at DESC, id DESC LIMIT 1`, id, B())?.v ?? null;
  const views = last('views');
  if (!views) return { views: 0, rate: null, text: '' };
  const rate = (last('shares') || 0) / views;
  return { views, rate, text: `${views.toLocaleString('en')} views, share rate ${(rate * 100).toFixed(2)}%` };
}
// Where a post is and what it is, in a few words: " on Meme, format "skit"", or ''.
function postFacts(accountId, productionId) {
  const on = accountId && hasTable('social_accounts') ? one('SELECT name FROM social_accounts WHERE id = ? AND brand_id = ?', accountId, B())?.name : null;
  const format = productionId && hasTable('precedents') ? one(`SELECT p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id
    WHERE p.brand_id = ? AND p.kind = ? AND e.production_id = ? ORDER BY e.id DESC LIMIT 1`, B(), FORMAT_KIND, productionId)?.value : null;
  return `${on ? ` on ${on}` : ''}${format ? `${on ? ',' : ''} format "${cut(format, 40)}"` : ''}`;
}

// Every post, newest first, `limit` of each kind: { name, href, at, n (numbers), facts, text }.
function posts(limit) {
  const acct = hasColumn('productions', 'account_id') ? 'p.account_id' : 'NULL';
  const linked = all(`SELECT p.id, p.title, COALESCE(p.tiktok_linked_at, p.finished_at, p.created_at) AS at, ${acct} AS account_id FROM productions p
    WHERE p.brand_id = ? AND p.tiktok_video_id IS NOT NULL ORDER BY p.id DESC LIMIT ?`, B(), limit);
  const marked = hasTable('posts') ? all(`SELECT p.id, p.title, MAX(m.posted_at) AS at, COALESCE(${acct}, MAX(m.account_id)) AS account_id
    FROM hand_posts m JOIN productions p ON p.id = m.production_id AND p.brand_id = m.brand_id WHERE p.brand_id = ? AND p.tiktok_video_id IS NULL GROUP BY p.id ORDER BY at DESC LIMIT ?`, B(), limit) : [];
  return [
    ...[...linked, ...marked].map(p => ({ n: numbers('production', p.id), href: `/productions/${p.id}`, name: cut(p.title, 60), at: String(p.at || ''), facts: postFacts(p.account_id, p.id) })),
    ...all(`SELECT v.id, v.sprint_id, v.created_at, c.hook FROM variants v JOIN concepts c ON c.id = v.concept_id AND c.brand_id = v.brand_id WHERE v.brand_id = ? AND v.tiktok_video_id IS NOT NULL ORDER BY v.id DESC LIMIT ?`, B(), limit)
      .map(v => ({ n: numbers('variant', v.id), href: `/sprints/${v.sprint_id}/lab`, name: cut(v.hook, 60), at: String(v.created_at || ''), facts: '' })),
  ].sort((a, b) => b.at.localeCompare(a.at)).map(x => ({ ...x, text: `posted "${x.name}"${x.facts}${x.n.text ? ` (${x.n.text})` : ''}` }));
}

// The results: the posts with numbers (at least MIN_VIEWS views, so a handful of views is no rate), best share rate
// first, and the weakest when there are more than three. Signal, not proof: organic reach is not controlled.
export const MIN_VIEWS = 100;
function results(pool) {
  const measured = pool.filter(x => x.n.rate !== null && x.n.views >= MIN_VIEWS).sort((a, b) => b.n.rate - a.n.rate || b.n.views - a.n.views);
  const said = x => `"${x.name}"${x.facts}: ${(x.n.rate * 100).toFixed(2)}% shared, ${x.n.views.toLocaleString('en')} views`;
  return [...measured.slice(0, 3).map(x => ({ ...x, text: said(x) })),
    ...(measured.length > 3 ? [{ ...measured.at(-1), weakest: true, text: `weakest ${said(measured.at(-1))}` }] : [])];
}

// Every kind of choice, newest first, `limit` of each. Each entry is { text, href, ... }.
export function collect({ limit = 6 } = {}) {
  // One entry per adaptation, with every way it was made (a carousel and their own footage).
  const byAdaptation = new Map();
  const source = hasColumn('productions', 'upload_source') ? 'p.upload_source' : 'NULL';
  for (const p of all(`SELECT p.id, p.kind, p.upload_kind, ${source} AS upload_source, p.radar_item_id, p.adaptation, p.title, p.variant_axis, p.parent_id, r.analysis
    FROM productions p LEFT JOIN radar_items r ON r.id = p.radar_item_id AND r.brand_id = ?
    WHERE p.brand_id = ? AND COALESCE(p.auto, 0) = 0 AND p.radar_item_id IS NOT NULL ORDER BY p.id DESC LIMIT ?`, B(), B(), limit * 4)) {
    const key = `${p.radar_item_id}:${p.adaptation ?? `p${p.parent_id ?? p.id}`}:${p.kind === 'variant' ? p.variant_axis : ''}`;
    const ad = p.adaptation !== null ? json(p.analysis, null)?.adaptations?.[p.adaptation] : null;
    const e = byAdaptation.get(key) || byAdaptation.set(key, { href: `/productions/${p.id}`, name: cut(ad?.title || p.title, 60), variant: p.kind === 'variant' ? p.variant_axis || 'new' : null, ways: [] }).get(key);
    if (!e.variant && !e.ways.includes(madeAs(p, ad))) e.ways.push(madeAs(p, ad));
  }
  const developed = [...byAdaptation.values()].map(e => ({ ...e,
    text: e.variant ? `made ${e.variant} variants of "${e.name}"` : `developed "${e.name}" as ${e.ways.join(' and ')}` }));
  const saved = all(`SELECT id, radar_item_id, plan FROM adapt_messages WHERE brand_id = ? AND role = 'assistant' AND saved_as IS NOT NULL ORDER BY id DESC LIMIT ?`, B(), limit)
    .map(m => ({ href: `/radar/${m.radar_item_id}`, text: `saved the chat plan "${cut(json(m.plan, {})?.title, 60)}"` }));
  const asked = all(`SELECT id, radar_item_id, text FROM adapt_messages WHERE brand_id = ? AND role = 'user' ORDER BY id DESC LIMIT ?`, B(), limit)
    .map(m => ({ href: `/radar/${m.radar_item_id}`, text: `wrote "${cut(m.text, 90)}"` }));
  const gate = all(`SELECT g.vote, g.reason, c.id, c.hook FROM gate_votes g JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id WHERE g.brand_id = ? AND g.gate = 1 ORDER BY g.id DESC LIMIT ?`, B(), limit)
    .map(g => ({ yes: g.vote === 1, reason: g.reason || '', href: `/concepts/${g.id}`,
      text: g.vote ? `passed "${cut(g.hook, 60)}" at Gate 1` : `rejected "${cut(g.hook, 60)}" at Gate 1${g.reason ? ` because ${cut(g.reason, 80)}` : ''}` }));
  // The results are ranked over the last 30 posts of each kind, not only the newest few.
  const pool = real(posts(Math.max(limit, 30)));
  return { developed: real(developed).slice(0, limit), saved: real(saved), asked: real(asked), gate: real(gate), edits: real(edits(limit)),
    overrides: real(overrides(limit)), posted: pool.slice(0, limit), results: results(pool), pool, saidNo: saidNo(limit), taste: tasteLeans() };
}

// The taste the team approved (research/visual-onboarding/PLAN.md): the newest approved Visual language version that a
// taste game proposed (lib/taste-play.js), as its leans: a preference for how the content feels, never a rule. Read
// here from brand_stages, so this file needs no other module; a vetoed or only proposed version says nothing.
function tasteLeans() {
  if (!hasTable('brand_stages')) return [];
  const r = one(`SELECT version, body, vetto FROM brand_stages WHERE brand_id = ? AND stage = 'look' AND status = 'approved' ORDER BY version DESC LIMIT 1`, B());
  if (!r || json(r.vetto, {})?.from !== 'taste_game') return [];
  const b = json(r.body, {}) || {};
  const leans = (Array.isArray(b.dos) ? b.dos : []).map(x => String(x).replace(/\s*\(\d+ picks?\)$/, '').replace(/^Lean /, '')).filter(x => x && !/^Keep the brand/.test(x));
  const text = [b.picked?.chosen ? String(b.picked.chosen).replace(/\.$/, '') : '', ...leans].filter(Boolean);
  return text.length ? [{ href: '/core/taste', text: `${cut([...new Set(text)].join('; '), 220)} (Visual language v${r.version}, from the taste game)` }] : [];
}

// What they said no to, and why (lib/taste.js), newest first: only the nos with a reason. Gate 1's own reasons stay in
// its line. Each links to the thing when it still has a page (a deleted variant has none).
const HREF = { radar_save: id => `/radar/${id}`, older_saves: () => '/radar?archived=1', remix: id => `/units/${id}`, pictures: id => `/productions/${id}`,
  character_frame: id => `/characters/swaps/${id}` };
const saidNo = limit => taste.recent({ limit, verdict: 'no' }).map(r => ({ href: r.ref_id && HREF[r.kind] ? HREF[r.kind](r.ref_id) : null,
  reason: r.reason, kind: r.kind, text: taste.sentence(r) }));

// The words a person changed: a carousel's slides against the adaptation's on-screen words, a static's headline
// against the ad suggestion's hook it was made from.
function edits(limit) {
  const out = [];
  for (const p of all(`SELECT id, brief, slides FROM productions WHERE brand_id = ? AND kind = 'carousel' AND brief IS NOT NULL ORDER BY id DESC LIMIT ?`, B(), limit)) {
    const beats = json(p.brief, {})?.timed_beats || [];
    (json(p.slides, []) || []).forEach((s, i) => {
      const was = String(beats[i]?.on_screen || '').trim(), now = String(s?.text || '').trim();
      if (was && now && was !== now) out.push({ href: `/productions/${p.id}`, text: `changed "${cut(was, 50)}" to "${cut(now, 50)}" on a carousel` });
    });
  }
  for (const p of all(`SELECT id, design FROM productions WHERE brand_id = ? AND kind = 'static' AND design IS NOT NULL ORDER BY id DESC LIMIT ?`, B(), limit)) {
    const d = json(p.design, {});
    if (!d?.ad?.set) continue;
    const hook = json(one('SELECT data FROM ad_suggestions WHERE id = ? AND brand_id = ?', d.ad.set, B())?.data, {})?.ads?.[d.ad.n]?.hook;
    const now = String(d.words?.headline || '').trim();
    if (hook && now && hook.trim() !== now) out.push({ href: `/productions/${p.id}`, text: `changed the ad hook "${cut(hook, 50)}" to "${cut(now, 50)}" on a static` });
  }
  return out.slice(0, limit);
}

// The warnings a person went past (lib/overrides.js, when it is there).
function overrides(limit) {
  if (!hasTable('overrides')) return [];
  try {
    return all('SELECT kind, ref_id, note FROM overrides WHERE brand_id = ? ORDER BY id DESC LIMIT ?', B(), limit)
      .map(o => ({ href: null, text: `went past the "${cut(String(o.kind).replace(/_/g, ' '), 40)}" warning${o.note ? `: ${cut(o.note, 80)}` : ''}` }));
  } catch { return []; }
}

// ---------------------------------------------------------------- for the prompts
// The results come first, so a long chat never pushes them out of the 1,200 characters; then what they said no to, and why.
const LINES = [['results', 'Their results, best share rate first'], ['taste', 'The taste they approved (how the content should feel)'], ['saidNo', 'What they said no to, and why'], ['developed', 'They developed'], ['saved', 'They saved from the chat'],
  ['asked', 'They wrote in the chat'], ['gate', 'Gate 1'], ['edits', 'They changed the words'], ['overrides', 'They went past warnings'],
  ['posted', 'They posted']];
const strip = t => t.replace(/^(developed|saved the chat plan|wrote|posted|went past the|No to) /, '');
export const MAX_CHARS = 1200;

// "What the team chose recently", under 1,200 characters, or '' when there is nothing yet. Preference, not rule:
// the prompts frame it that way (claude.teamBlock).
export function teamChoices({ limit = 4 } = {}) {
  const c = collect({ limit });
  const lines = LINES.filter(([k]) => c[k].length).map(([k, label]) => `- ${label}: ${c[k].map(x => (k === 'gate' || k === 'edits' ? x.text.replace(/ at Gate 1/, '') : strip(x.text))).join('; ')}.`);
  let out = '';
  for (const l of lines) {
    const room = MAX_CHARS - out.length - 1;
    if (room < 40) break;
    out += `${out ? '\n' : ''}${l.length > room ? `${l.slice(0, room - 1).trimEnd()}…` : l}`;
  }
  // What Vetto learned (lib/learning/memory.js, its own MEMORY_MAX), only with learning on and only when there is some.
  const mem = memoryLines();
  if (mem.length) out += `${out ? '\n' : ''}${mem.join('\n')}`;
  return out;
}

// ---------------------------------------------------------------- for the Brand brain
// The patterns, as plain lines with links: what the team leans toward, then the recent choices themselves.
export function learning({ limit = 6 } = {}) {
  const c = collect({ limit });
  const out = [];
  const made = c.developed.filter(x => !x.variant);
  const ways = Map.groupBy(made.flatMap(x => x.ways.map(w => ({ w, href: x.href }))), x => x.w);
  const top = [...ways].sort((a, b) => b[1].length - a[1].length)[0];
  if (made.length >= 2 && top?.[1].length >= 2) out.push({ text: `What you develop is most often made as ${top[0]} (${top[1].length} of ${made.length}).`, href: top[1][0].href });
  if (c.gate.length) {
    const no = c.gate.filter(g => !g.yes);
    out.push({ text: `Gate 1: ${c.gate.length - no.length} yes, ${no.length} no${no.some(g => g.reason) ? `. Why no: ${no.filter(g => g.reason).map(g => cut(g.reason, 50)).join('; ')}` : ''}.`, href: null });   // the gates are retired (9 Dec 2026): no door to them
  }
  // What they said no to, and why: the reasons they give most (once one comes back), then the newest ones.
  if (c.saidNo.length) {
    const often = taste.chips({ limit: 3 }).filter(x => x.n >= 2);
    out.push({ text: `What you said no to, and why${often.length ? ` (most often: ${often.map(x => `"${cut(x.reason, 40)}" ${x.n} times`).join(', ')})` : ''}:`, href: null, head: true });
    for (const x of c.saidNo.slice(0, 4)) out.push({ text: `${x.text}.`, href: x.href, no: true });
  }
  const best = c.pool.filter(p => p.n.rate !== null && p.n.views >= MIN_VIEWS).sort((a, b) => b.n.rate - a.n.rate)[0];
  if (best) out.push({ text: `Best share rate so far: "${best.name}" (${best.n.text}).`, href: best.href });
  // The posts' share rate by the format the team typed (lib/learnings.js), once two formats can be compared.
  const byFormat = postFormatStats({ minViews: MIN_VIEWS });
  if (byFormat.length >= 2) out.push({ text: `By format: ${byFormat.map(f => `"${f.value}" ${(f.rate * 100).toFixed(2)}% shared over ${f.posts} ${f.posts === 1 ? 'post' : 'posts'}`).join('; ')}.`, href: '/to-post/posted' });
  for (const k of ['developed', 'saved', 'asked', 'edits', 'overrides', 'posted']) {
    for (const x of c[k].slice(0, 3)) out.push({ text: `${x.text[0].toUpperCase()}${x.text.slice(1)}.`, href: x.href });
  }
  return out;
}

// ================================================================ the decision log (phase 5, part 3, 8 Dec 2026)
// One place for every yes and veto a person gives, whatever it was about and wherever it was said: the app, Claude
// through the Vetto MCP, or the API by hand. Each row says who gave it, the brand, what it was about (a stage, a piece,
// a spend, a way of working, a goal, a proposal, a scan finding, a warning gone past), the person's own words, the time
// and the request id of the step log (lib/steps.js). record() is the one writer: the old places (the taste log, a
// stage's yes, a piece's approval, the standing yes, the onboarding, Gate 1, the scan marks, the hook and store keeps,
// a Brand brain proposal used, the overrides) call it, and their own tables stay as they were for their own pages.
// listDecisions() is the one reader (the goal view, GET /api/v1/decisions, the MCP's vetto_decisions).
// Rows are never changed or deleted: a why given later and a decision taken back are new rows that point at it
// (parent_id), folded in when read. Every row the old places held before this log is copied in once (migrate()), with
// its own time, and marked source 'migrated'; origin names the old row, so nothing is copied twice.
logDb.exec(`
CREATE TABLE IF NOT EXISTS decision_log (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id),   -- no DEFAULT, as learning_events
  about TEXT NOT NULL DEFAULT 'proposal',              -- ABOUT below
  kind TEXT NOT NULL DEFAULT '',                       -- what exactly: a taste kind (radar_save, hook…), gate1, standing_yes, caps…
  subject_type TEXT NOT NULL DEFAULT '',
  subject_id TEXT NOT NULL DEFAULT '',
  what TEXT NOT NULL DEFAULT '',                       -- the thing, in a few words, as the team sees it
  verdict TEXT NOT NULL DEFAULT 'no',                  -- yes | no | edit | skip; why and undo point at one (parent_id)
  words TEXT,                                          -- the person's own words, quoted, when they gave any
  reason TEXT NOT NULL DEFAULT '',                     -- why, for a no (their words or the reasons they tapped)
  user_id INTEGER,
  said_in TEXT,                                        -- page | chat | api
  request TEXT,                                        -- the step log's request id
  parent_id INTEGER,
  taste_id INTEGER,                                    -- its taste_reasons row, for a no's later why or its undo
  origin TEXT,                                         -- the old row it came from or stands for (taste_reasons:12…)
  source TEXT NOT NULL DEFAULT 'live',                 -- live | migrated
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS decision_log_at ON decision_log (brand_id, at);
CREATE INDEX IF NOT EXISTS decision_log_about ON decision_log (brand_id, about, at);
CREATE INDEX IF NOT EXISTS decision_log_subject ON decision_log (brand_id, subject_type, subject_id);
CREATE INDEX IF NOT EXISTS decision_log_taste ON decision_log (brand_id, taste_id);
CREATE INDEX IF NOT EXISTS decision_log_parent ON decision_log (brand_id, parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS decision_log_origin ON decision_log (brand_id, origin) WHERE origin IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS decision_log_no_update BEFORE UPDATE ON decision_log
  BEGIN SELECT RAISE(ABORT, 'decision_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS decision_log_no_delete BEFORE DELETE ON decision_log
  BEGIN SELECT RAISE(ABORT, 'decision_log is append-only'); END;
`);

// Who wrote a decision and whose words it keeps (the team's decision after the audit of 8 Dec 2026: only a person
// approves). written_by: 'person', in the app, or 'agent', through the API or the MCP with a person's key (user_id is
// the key's owner then); words_by: 'person' when the words are a person's, quoted (in the app, or passed on by an agent
// marked as said by the person), 'agent' when they are the agent's own (a checker's reason, say). Rows written before
// keep NULL and are read from where they were said (WRITER_OF_SAID).
addColumn('decision_log', 'written_by', 'TEXT');
addColumn('decision_log', 'words_by', 'TEXT');
export const WRITERS = ['person', 'agent'];
const WRITER_OF_SAID = { page: 'person', chat: 'agent', api: 'agent' };
export const ABOUT = ['stage', 'piece', 'brief', 'spend', 'way', 'goal', 'proposal', 'finding', 'warning', 'model'];
export const DECISION_VERDICTS = ['yes', 'no', 'edit', 'skip'];
export const SAID_IN = ['page', 'chat', 'api'];
const NOTE_VERDICTS = ['why', 'undo'];
const SAID_OF_SOURCE = { app: 'page', mcp: 'chat', api: 'api' };
const WORDS_MAX = 500, WHAT_MAX = 200;
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
// SQLite's CURRENT_TIMESTAMP ("2026-12-08 10:00:00", UTC) as the log writes time: ISO with Z.
export const isoAt = s => {
  const t = String(s ?? '').trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(t)) return `${t.replace(' ', 'T')}${t.includes('.') ? '' : '.000'}Z`;
  return t;
};
const warned = new Set();
const warnOnce = msg => { if (!warned.has(msg)) { warned.add(msg); console.warn(`[decisions] ${msg}`); } };
const brandOf = brandId => (Number(brandId) > 0 ? Number(brandId) : B());

// What a taste kind is about: a stage of the test file, or something the platform proposed.
export const aboutOfTaste = kind => (kind === 'brand_stage' ? 'stage' : 'proposal');
// The origin of a taste row's decision. Its id comes back after a withdraw (no AUTOINCREMENT), so a reused id is numbered:
// taste_reasons:12, then taste_reasons:12:1… The first is what migrate() writes for a row held before this log.
export function tasteOrigin(id, brandId = null) {
  const n = one(`SELECT COUNT(*) AS c FROM decision_log WHERE brand_id = ? AND taste_id = ? AND verdict IN ('yes','no','edit','skip')`, brandOf(brandId), Number(id)).c;
  return n ? `taste_reasons:${Number(id)}:${n}` : `taste_reasons:${Number(id)}`;
}

// One decision: { about, kind, subject: { type, id }, what, verdict, words, reason, userId, said_in, request, origin,
// tasteId, at, brandId }. said_in and request default to the request's own (the step log). Returns the row's id; the
// same origin twice gives the first row's id. Never throws: a problem in the log never breaks the person's action.
export function record({ about, kind = '', subject = null, what = '', verdict, words = null, reason = '', userId = null, said_in = null,
  request = null, origin = null, tasteId = null, parentId = null, at = null, brandId = null, source = 'live', writtenBy = null, wordsBy = null } = {}) {
  try {
    if (![...DECISION_VERDICTS, ...NOTE_VERDICTS].includes(verdict)) throw new Error(`verdict: one of ${DECISION_VERDICTS.join(', ')}`);
    if (!NOTE_VERDICTS.includes(verdict) && !ABOUT.includes(about)) throw new Error(`about: one of ${ABOUT.join(', ')}`);
    const brand = brandOf(brandId);
    // the rows held before this log come in first, so a why or an undo given now finds its decision
    // (all but the row being written now: its old table may already hold it, and it is written here as live)
    if (source !== 'migrated') migrate({ brandId: brand, skip: origin });
    const step = steps.current();
    const where = SAID_IN.includes(said_in) ? said_in : (step && Number(step.brand_id) === brand ? SAID_OF_SOURCE[step.source] || null : null);
    const req = request ? String(request).slice(0, 64) : (step && Number(step.brand_id) === brand ? step.request : null);
    const w = clip(words, WORDS_MAX) || null;
    const writer = WRITERS.includes(writtenBy) ? writtenBy : (source === 'migrated' ? null : WRITER_OF_SAID[where] || null);
    const wordsOf = w || reason ? (WRITERS.includes(wordsBy) ? wordsBy : writer === 'person' ? 'person' : null) : null;
    const r = run(`INSERT OR IGNORE INTO decision_log (brand_id, about, kind, subject_type, subject_id, what, verdict, words, reason, user_id, said_in, request,
      parent_id, taste_id, origin, source, written_by, words_by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
      brand, about || 'proposal', clip(kind, 60), clip(subject?.type, 60), subject?.id === null || subject?.id === undefined ? '' : String(subject.id).slice(0, 120),
      clip(what, WHAT_MAX), verdict, w, clip(reason, WORDS_MAX), userId === null || userId === undefined ? null : Number(userId), where, req,
      parentId === null || parentId === undefined ? null : Number(parentId), tasteId === null || tasteId === undefined ? null : Number(tasteId),
      origin ? String(origin).slice(0, 160) : null, source === 'migrated' ? 'migrated' : 'live', writer, wordsOf, at ? isoAt(at) : null);
    if (r.changes) return Number(r.lastInsertRowid);
    return origin ? one('SELECT id FROM decision_log WHERE brand_id = ? AND origin = ?', brand, String(origin).slice(0, 160))?.id ?? null : null;
  } catch (e) {
    warnOnce(e.message);
    return null;
  }
}

// The decision a later why or undo points at: by its taste row, by its origin, or the newest live one on a subject.
function target({ tasteId = null, origin = null, subjectType = null, subjectId = null, verdict = null } = {}, brand, skip = null) {
  migrate({ brandId: brand, skip });
  if (tasteId) return one(`SELECT * FROM decision_log WHERE brand_id = ? AND taste_id = ? AND verdict IN ('yes','no','edit','skip') ORDER BY id DESC LIMIT 1`, brand, Number(tasteId));
  if (origin) return one('SELECT * FROM decision_log WHERE brand_id = ? AND origin = ?', brand, String(origin));
  if (!subjectType) return null;
  return one(`SELECT d.* FROM decision_log d WHERE d.brand_id = ? AND d.subject_type = ? AND d.subject_id = ? AND d.verdict ${verdict ? '= ?' : "IN ('yes','no','edit','skip')"}
    AND NOT EXISTS (SELECT 1 FROM decision_log u WHERE u.brand_id = d.brand_id AND u.parent_id = d.id AND u.verdict = 'undo') ORDER BY d.id DESC LIMIT 1`,
  brand, String(subjectType), String(subjectId ?? ''), ...(verdict ? [verdict] : []));
}
// The why given after a no (the taste log's "Why? (optional)"): a new row on that decision.
export function why(ref, reason, { userId = null, brandId = null } = {}) {
  try {
    const brand = brandOf(brandId), d = target(ref, brand), r = clip(reason, WORDS_MAX);
    if (!d || !r) return null;
    return record({ about: d.about, kind: d.kind, subject: { type: d.subject_type, id: d.subject_id }, what: d.what, verdict: 'why', reason: r, words: r, userId, parentId: d.id, brandId: brand });
  } catch (e) { warnOnce(e.message); return null; }
}
// A decision taken back (Restore, the same choice again, a mark cleared): a new row; the decision reads as undone.
export function undo(ref, { userId = null, brandId = null, origin = null } = {}) {
  try {
    const brand = brandOf(brandId), d = target(ref, brand, origin);
    if (!d) return null;
    return record({ about: d.about, kind: d.kind, subject: { type: d.subject_type, id: d.subject_id }, what: d.what, verdict: 'undo', userId, parentId: d.id, brandId: brand, origin });
  } catch (e) { warnOnce(e.message); return null; }
}

// ---------------------------------------------------------------- the one reader
// The decisions of a brand, newest first: { brand, about (one or a list), since / until (a day or a time), verdict,
// subject: { type, id }, limit }. Each: { id, at, brand_id, who: { id, name }, about, kind, subject, what, verdict, words,
// reason, said_in, request, undone_at, source, origin }. A why given later is its reason; an undo sets undone_at.
export function listDecisions({ brand = null, about = null, since = null, until = null, verdict = null, subject = null, limit = 100 } = {}) {
  const b = brandOf(brand);
  migrate({ brandId: b });
  const abouts = [].concat(about ?? []).map(String).filter(a => ABOUT.includes(a));
  const verdicts = [].concat(verdict ?? []).map(String).filter(v => DECISION_VERDICTS.includes(v));
  const where = [`d.verdict IN ('yes','no','edit','skip')`], args = [b];
  if (abouts.length) { where.push(`d.about IN (${abouts.map(() => '?').join(',')})`); args.push(...abouts); }
  if (verdicts.length) { where.push(`d.verdict IN (${verdicts.map(() => '?').join(',')})`); args.push(...verdicts); }
  if (since) { where.push('d.at >= ?'); args.push(isoAt(since)); }
  if (until) { where.push('d.at < ?'); args.push(isoAt(until)); }
  if (subject?.type) { where.push('d.subject_type = ?'); args.push(String(subject.type)); }
  if (subject?.type && subject.id !== undefined && subject.id !== null) { where.push('d.subject_id = ?'); args.push(String(subject.id)); }
  const n = Math.max(1, Math.min(1000, Number(limit) || 100));
  const rows = all(`SELECT d.*, u.name AS who_name FROM decision_log d LEFT JOIN users u ON u.id = d.user_id
    WHERE d.brand_id = ? AND ${where.join(' AND ')} ORDER BY d.at DESC, d.id DESC LIMIT ?`, ...args, n);
  const notes = new Map();
  if (rows.length) {
    for (const x of all(`SELECT id, parent_id, verdict, reason, at FROM decision_log WHERE brand_id = ? AND verdict IN ('why','undo')
      AND parent_id IN (${rows.map(() => '?').join(',')}) ORDER BY id`, b, ...rows.map(r => r.id))) {
      const e = notes.get(x.parent_id) || notes.set(x.parent_id, {}).get(x.parent_id);
      if (x.verdict === 'why') e.why = x.reason;
      else e.undone_at = x.at;
    }
  }
  return rows.map(r => {
    const written = r.written_by || WRITER_OF_SAID[r.said_in] || null;
    return {
    id: r.id, at: r.at, brand_id: r.brand_id, who: r.user_id ? { id: r.user_id, name: r.who_name || null } : null,
    written_by: written, words_by: r.words_by || null, by: byLine({ written, wordsBy: r.words_by, name: r.who_name }),
    words_note: wordsLine({ written, wordsBy: r.words_by, name: r.who_name }),
    about: r.about, kind: r.kind, subject: { type: r.subject_type, id: r.subject_id }, what: r.what, verdict: r.verdict,
    words: r.words || null, reason: notes.get(r.id)?.why || r.reason || '', said_in: r.said_in || null, request: r.request || null,
    undone_at: notes.get(r.id)?.undone_at || null, source: r.source, origin: r.origin || null,
  }; });
}
// Who wrote a decision, in words, for the log's readers: "<name>"; "an agent with <name>'s key, in <name>'s words"…
export function byLine({ written = null, wordsBy = null, name = null } = {}) {
  const who = name || 'someone';
  if (written === 'agent') {
    const words = wordsBy === 'person' ? ', passing on the person\'s own words' : wordsBy === 'agent' ? ', in its own words' : ', words not a person\'s';
    return `an agent with ${who}'s key${words}`;
  }
  return name || null;
}
// Whose words a row holds, said plainly where an agent wrote it and no person's words came with it: such a row is never
// a person's yes. null when a person wrote it or an agent passed on a person's own words.
export function wordsLine({ written = null, wordsBy = null, name = null } = {}) {
  if (written !== 'agent' || wordsBy === 'person') return null;
  return `words: not a person's (written by an agent with ${name || 'someone'}'s key)`;
}

// ---------------------------------------------------------------- the rows held before this log, copied in once
// Each source: the old table, and how one of its rows reads as a decision. A table not made yet is skipped. Run on the
// first read of a brand (listDecisions) and by the tests; idempotent by origin.
const hasLogTable = name => Boolean(one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, name));
const migrated = new Set();
const TASTE_SUBJECT = { hook: 'hook_cell', store_text: 'store_cell', radar_save: 'radar_item', brand_proposal: 'proposal' };
const tasteSubject = r => ({ type: TASTE_SUBJECT[r.kind] || r.kind, id: r.ref_id ?? `taste_reasons:${r.id}` });
const PIECE_ORDER = ['script_written', 'reference_found', 'sent_to_generation', 'generated', 'approved', 'posted', 'boosted', 'measured_24h', 'measured_48h', 'measured_7d'];

export function migrate({ brandId = null, force = false, skip = null } = {}) {
  const brands = brandId ? [Number(brandId)] : all('SELECT id FROM brands ORDER BY id').map(r => r.id);
  let n = 0;
  const put = (brand, row) => {
    if ((skip && row.origin === skip) || (row.origin && one('SELECT 1 AS x FROM decision_log WHERE brand_id = ? AND origin = ?', brand, row.origin))) return;
    if (record({ ...row, brandId: brand, source: 'migrated' })) n += 1;
  };
  for (const brand of brands) {
    if (migrated.has(brand) && !force) continue;
    migrated.add(brand);
    try {
      // the taste log: every no (and the stages' yes), with its why; a stage's yes or veto keeps where it was said
      if (hasLogTable('taste_reasons')) {
        const stageRow = hasLogTable('brand_stages') ? id => one('SELECT * FROM brand_stages WHERE id = ? AND brand_id = ?', id, brand) : () => null;
        const newestOnStage = new Map();
        for (const r of all(`SELECT id, ref_id FROM taste_reasons WHERE brand_id = ? AND kind = 'brand_stage' ORDER BY id`, brand)) newestOnStage.set(r.ref_id, r.id);
        for (const r of all('SELECT * FROM taste_reasons WHERE brand_id = ? ORDER BY id', brand)) {
          const s = r.kind === 'brand_stage' && newestOnStage.get(r.ref_id) === r.id ? stageRow(r.ref_id) : null;
          put(brand, { about: aboutOfTaste(r.kind), kind: r.kind, subject: r.kind === 'brand_stage' ? { type: 'brand_stage', id: r.ref_id } : tasteSubject(r),
            what: r.what, verdict: ['no', 'edit', 'yes'].includes(r.verdict) ? r.verdict : 'no', reason: r.reason, userId: r.user_id,
            words: s?.words || null, said_in: s?.said_in || null, request: s?.decided_request || null,
            origin: `taste_reasons:${r.id}`, tasteId: r.id, at: r.created_at });
        }
      }
      // a stage marked not needed (the taste log has no row for it)
      if (hasLogTable('brand_stages')) {
        for (const s of all(`SELECT * FROM brand_stages WHERE brand_id = ? AND status = 'skipped' ORDER BY id`, brand)) {
          put(brand, { about: 'stage', kind: 'brand_stage', subject: { type: 'brand_stage', id: s.id }, what: `${s.stage[0].toUpperCase()}${s.stage.slice(1)} v${s.version}`, verdict: 'skip',
            reason: s.reason, words: s.words, said_in: s.said_in, request: s.decided_request, userId: s.decided_by, origin: `brand_stages:${s.id}`, at: s.decided_at || s.created_at });
        }
      }
      if (hasLogTable('learning_events')) {
        // a piece approved (the person's words) or sent back (the reason): the state history in the ledger
        for (const e of all(`SELECT * FROM learning_events WHERE brand_id = ? AND action = 'piece_state' ORDER BY id`, brand)) {
          const p = json(e.payload, {});
          const back = p.from && PIECE_ORDER.indexOf(p.to) >= 0 && PIECE_ORDER.indexOf(p.to) < PIECE_ORDER.indexOf(p.from);
          if (p.to !== 'approved' && !back) continue;
          put(brand, { about: 'piece', kind: 'piece_state', subject: { type: 'piece', id: e.subject_id }, what: `${p.code || e.subject_id}: ${p.from || 'new'} → ${p.to}`,
            verdict: p.to === 'approved' ? 'yes' : 'no', words: p.words, reason: p.reason || '', said_in: p.said_in, request: p.request, userId: e.actor_id,
            origin: `learning_events:${e.id}`, at: e.at });
        }
        // a keep in the hook matrix or the store texts, a Brand brain proposal used; and their undos
        for (const e of all(`SELECT * FROM learning_events WHERE brand_id = ? AND kind = 'decide' AND action = 'keep' AND actor_type = 'person'
          AND subject_type IN ('hook_cell', 'store_cell', 'proposal') ORDER BY id`, brand)) {
          const p = json(e.payload, {});
          put(brand, { about: 'proposal', kind: p.taste_kind || e.subject_type, subject: { type: e.subject_type, id: e.subject_id }, what: p.what || '', verdict: 'yes',
            userId: e.actor_id, origin: `learning_events:${e.id}`, at: e.at });
        }
        for (const e of all(`SELECT * FROM learning_events WHERE brand_id = ? AND kind = 'decide' AND action = 'undo' AND parent_id IS NOT NULL ORDER BY id`, brand)) {
          const d = one('SELECT * FROM decision_log WHERE brand_id = ? AND origin = ?', brand, `learning_events:${e.parent_id}`);
          if (d) put(brand, { about: d.about, kind: d.kind, subject: { type: d.subject_type, id: d.subject_id }, what: d.what, verdict: 'undo', parentId: d.id, userId: e.actor_id, origin: `learning_events:${e.id}`, at: e.at });
        }
      }
      // Gate 1: yes or no on a concept, with the reason of a no
      if (hasLogTable('gate_votes') && hasLogTable('concepts')) {
        for (const g of all(`SELECT g.*, c.hook FROM gate_votes g LEFT JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id WHERE g.brand_id = ? AND g.user_id IS NOT NULL ORDER BY g.id`, brand)) {
          put(brand, { about: 'proposal', kind: `gate${g.gate}`, subject: { type: `gate${g.gate}`, id: g.concept_id }, what: g.hook || '', verdict: g.vote ? 'yes' : 'no',
            reason: g.reason || '', words: g.reason || null, userId: g.user_id, origin: `gate_votes:${g.id}`, at: g.created_at });
        }
      }
      // the standing yes: a sum a day for automatic work (0 ends it)
      if (hasLogTable('standing_yes')) {
        for (const s of all('SELECT * FROM standing_yes WHERE brand_id = ? ORDER BY id', brand)) put(brand, standingRow(s));
      }
      // the onboarding: the goal confirmed and the way of working picked
      if (hasLogTable('goals')) {
        for (const g of all(`SELECT * FROM goals WHERE brand_id = ? AND source = 'intake' ORDER BY id`, brand)) put(brand, goalRow(g));
      }
      const way = parse(one(`SELECT value FROM brand_settings WHERE brand_id = ? AND key = 'way'`, brand)?.value);
      if (way?.key) put(brand, wayRow(way));
      // the scan's findings marked yes or veto
      if (hasLogTable('brand_scan_marks')) {
        for (const m of all('SELECT * FROM brand_scan_marks WHERE brand_id = ? ORDER BY id', brand)) put(brand, markRow(m));
      }
      // the warnings a person went past
      if (hasLogTable('overrides')) {
        for (const o of all('SELECT * FROM overrides WHERE brand_id = ? ORDER BY id', brand)) put(brand, overrideRow(o));
      }
    } catch (e) { warnOnce(`migrate brand ${brand}: ${e.message}`); }
  }
  return n;
}
const parse = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

// How the old rows read as decisions: the live writers use the same, so a row written now and one copied later match.
export const standingRow = s => ({ about: 'spend', kind: 'standing_yes', subject: { type: 'standing_yes', id: s.id },
  what: `${Number(s.usd_per_day).toFixed(2)} USD a day for automatic work`, verdict: Number(s.usd_per_day) > 0 ? 'yes' : 'no', words: s.words || null,
  said_in: s.said_in || null, userId: s.given_by, origin: `standing_yes:${s.id}`, at: s.given_at });
// The caps a person confirmed (the intake) or set (Stage → Spend): the decision, the amounts and their words.
export const capsRow = ({ brandId, monthly_usd, ads_usd, words = null, userId = null, said_in = null, how = 'confirmed' }) => ({
  about: 'spend', kind: 'caps', subject: { type: 'caps', id: brandId }, verdict: 'yes', words, userId, brandId, ...(said_in ? { said_in } : {}),
  what: `caps ${how}: ${monthly_usd} USD a month, ${ads_usd === null || ads_usd === undefined ? 'no cap' : `${ads_usd} USD`} for ads` });
export const goalRow = g => ({ about: 'goal', kind: 'intake', subject: { type: 'goal', id: g.id }, what: `${g.label || g.name}: ${g.baseline ?? '?'} → ${g.target} by ${g.until_day}`,
  verdict: 'yes', userId: g.made_by, origin: `goals:${g.id}`, at: g.created_at });
export const wayRow = w => ({ about: 'way', kind: 'way', subject: { type: 'way', id: w.key }, what: w.label || w.key, verdict: 'yes', reason: '',
  userId: w.by ?? null, origin: `way:${w.key}:${w.at || ''}`, at: w.at || null });
export const markRow = m => ({ about: 'finding', kind: `scan_${m.kind}`, subject: { type: `scan_${m.kind}`, id: m.key }, what: m.label || m.key,
  verdict: m.mark === 'yes' ? 'yes' : 'no', userId: m.user_id, origin: `brand_scan_marks:${m.id}`, at: m.at });
export const overrideRow = o => ({ about: 'warning', kind: o.kind, subject: { type: o.kind, id: o.ref_id ?? '' }, what: `went past the "${String(o.kind).replace(/_/g, ' ')}" warning`,
  verdict: 'yes', reason: o.note || '', userId: o.user_id, origin: `overrides:${o.id}`, at: o.created_at });
