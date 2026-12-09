// Remixes (the head creative and the team, 8 Oct 2026: "yes, start"): Vetto never adapts a saved trend 1:1. It
// writes three remixes, each on its own axis, and the team picks one.
// - The brand: the trend's structure plus the brand's angle and story (the brand brain's notes).
// - An odd mix: the trend's structure plus a reference from far away (another sector, culture, meme; or another save).
// - The audience: from the audience's context (vetto-brand's lib/audience.js contextFor, once it exists; until then the
//   ICP in the brand notes and the accounts' "For whom").
// Each says what it keeps from the trend, what is new, for whom and why now. "Use" sends it to the adaptation chat as the
// team's message (lib/adapt.js say), and the plan Claude writes for it saves itself; "Make it" stays as it is. "Try
// again" writes three new ones from a note of the team's. One Claude call per set, cost shown.
// Every new save gets its first set by itself (D2, the team 8 Oct 2026: "3 remixes automatically", about $0.05, instead of an
// automatic plan at about $0.07): auto() runs once its analysis is done. The plan still comes only with Use.
import { db, one, all, run, tx, json, brandText, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { longDateIn } from './market.js';
import { modes } from './config.js';
import * as trace from './trace.js';
import * as adapt from './adapt.js';
import * as social from './social-accounts.js';
import { canAdapt } from './batch.js';
import { teamChoices } from './decisions.js';
import { writeRemixes, REMIX_AXES, REMIX_ORDER } from './prompts/radar-adapt.js';
import * as originality from './originality.js';
import * as ledger from './ledger.js';
import * as standing from './standing.js';

db.exec(`CREATE TABLE IF NOT EXISTS remix_sets (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT,
  note TEXT NOT NULL DEFAULT '', account_id INTEGER, remixes TEXT, used TEXT NOT NULL DEFAULT '[]', mode TEXT,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
);
CREATE INDEX IF NOT EXISTS remix_sets_item ON remix_sets (radar_item_id, id);`);
// 1: the set was started by itself, at the save (auto), not by a person's click.
addColumn('remix_sets', 'auto', 'INTEGER NOT NULL DEFAULT 0');
// A new save's automatic remixes: 1 = they come once the analysis is done; 2 = today's cap stopped them (Now says so);
// 0 or empty = nothing to do (done, refused, or a save from before 11 Oct 2026).
addColumn('radar_items', 'auto_remix', 'INTEGER');

const log = (...a) => console.log('[remix]', ...a);
export { REMIX_AXES, REMIX_ORDER };
// One set of three, text only (no frames): an estimate until the generation log has 'remix' answers to average.
export const REMIX_USD = 0.05;
export const NOTE_MAX = 400;
// Automatic sets a day (UTC) per brand, at most: 20 × about $0.05 = about $1 a day. ENGINE_AUTO_REMIX_DAY changes it, and
// ENGINE_AUTO_REMIX=off stops them, both without a code change (a restart reads them). Since phase 3, PR D the count is
// each brand's own, and a set starts only inside the brand's standing yes (lib/standing.js): 0 USD a day, none.
export const AUTO_PER_DAY = 20;
export const autoCap = () => {
  const n = Number(process.env.ENGINE_AUTO_REMIX_DAY);
  return Number.isInteger(n) && n >= 0 ? n : AUTO_PER_DAY;
};
// Automatic remixes are on: a real Claude key (no key, no demo remixes on every save), and not switched off.
export const autoOn = () => modes.claude === 'real' && process.env.ENGINE_AUTO_REMIX !== 'off';
export const autoToday = () => one(`SELECT COUNT(*) n FROM remix_sets WHERE auto = 1 AND brand_id = ? AND created_at >= datetime('now', 'start of day')`, B()).n;
// Other saves offered for the odd mix: at most this many, two per author, the newest first.
export const REFERENCES = 8;

const parse = s => (s ? { ...s, remixes: json(s.remixes, []) || [], used: json(s.used, []) || [] } : null);
// A save's sets, newest first; the newest is the one the page shows, the earlier ones fold under it.
export const sets = id => all('SELECT * FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC', Number(id), B()).map(parse);
export const latest = id => parse(one('SELECT * FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', Number(id), B()));
export const get = setId => parse(one('SELECT * FROM remix_sets WHERE id = ? AND brand_id = ?', Number(setId), B()));

// ---------------------------------------------------------------- what Claude gets
const firstLine = t => String(t || '').split('\n')[0].trim();
const firstSentence = t => (/^.*?[.!?](?=\s|$)/.exec(String(t || '').trim())?.[0] || String(t || '').trim()).slice(0, 160);
const label = (a, dim) => a?.anatomy?.labels?.[dim]?.value || null;

// Other saves for the odd mix: a different shape or feeling from this one, at most two per author, newest first.
// Archived saves are put away, so they are not offered.
export function references(item, n = REFERENCES) {
  const a = json(item.analysis, null) || {};
  const mine = ['framework', 'emotion', 'humor'].map(d => label(a, d));
  const per = new Map();
  const out = [];
  for (const r of all(`SELECT id, author_name, analysis FROM radar_items WHERE brand_id = ? AND id != ? AND status != 'archived' AND analysis IS NOT NULL ORDER BY id DESC LIMIT 300`, B(), item.id)) {
    if (out.length >= n) break;
    const x = json(r.analysis, null) || {};
    if (!firstLine(x.format_name)) continue;
    const theirs = ['framework', 'emotion', 'humor'].map(d => label(x, d));
    if (mine.every(Boolean) && theirs.every((v, k) => v === mine[k])) continue;
    const who = r.author_name || '';
    if ((per.get(who) || 0) >= 2) continue;
    per.set(who, (per.get(who) || 0) + 1);
    out.push({ id: r.id, author: who, format: firstLine(x.format_name), line: firstSentence(x.format_definition) });
  }
  return out;
}

// The audience's context in words. vetto-brand's sheet (lib/audience.js contextFor) when it is there; it may answer
// with text or with { summary, likes, language, examples }. Until then: the accounts' "For whom", and the prompt
// points Claude at the ICP and Audience notes, which are in the brand notes already.
const listText = v => (Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? x.title || x.text || x.name || '' : x)).filter(Boolean).join('; ')
  : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}: ${listText(x)}`).join('; ') : String(v ?? ''));
export function sheetText(c) {
  if (!c) return '';
  if (typeof c === 'string') return c.trim().slice(0, 3000);
  if (typeof c !== 'object') return '';
  const lines = [c.summary && `- In short: ${c.summary}`, c.likes && `- What they like: ${listText(c.likes)}`, c.language && `- How they talk: ${listText(c.language)}`,
    c.examples && `- From the Radar: ${listText(c.examples)}`].filter(Boolean);
  return lines.join('\n').slice(0, 3000);
}
// The people of the Brand brain's ICP (8 Oct 2026), asked for when the account has no sheet of its own.
export const PERSONAS = ['Jane', 'Nico', 'Andrew'];
async function sheetFor(accountId) {
  try {
    const m = await import('./audience.js');
    if (typeof m.contextFor !== 'function') return '';
    return sheetText(await m.contextFor({ accountId: accountId ?? null, persona: null }))
      || sheetText(await m.contextFor({ accountId: null, persona: PERSONAS }));
  } catch { return ''; }
}
export async function audienceFor(accountId = null) {
  const sheet = await sheetFor(accountId);
  if (sheet) return { text: sheet, source: 'sheet' };
  const cards = social.list().map(a => [a.name, String(json(a.plan, {})?.audience || '').trim()]).filter(([, w]) => w);
  return { text: [`No audience sheet yet: start from the ICP and Audience notes in the brand notes above.`,
    ...cards.map(([n, w]) => `- ${n} account, for whom: ${w}`)].join('\n'), source: cards.length ? 'cards' : 'icp' };
}

// Today in the brand's time zone, as the prompt reads it.
export const todayText = (d = new Date()) => longDateIn(brandCtx().market.timezone, d);

// ---------------------------------------------------------------- the set
// "Remix it" / "Try again": a new set, written in the background (run). One at a time per save. Throws in the team's
// words. `accountId` is the account the next piece likely goes on (the one Make it suggests), for the audience axis.
export function start(id, userId, { note = '', accountId = null, auto = false } = {}) {
  const i = one('SELECT id, signal, analysis, analysis_status, status FROM radar_items WHERE id = ? AND brand_id = ?', Number(id), B());
  if (!i) throw new Error('This save does not exist.');
  if (i.signal === 'study') throw new Error('An account study is read for its format only.');
  if (i.status === 'archived') throw new Error('This save is archived. Bring it back first.');
  if (i.analysis_status === 'pending') throw new Error('Wait for the analysis to finish.');
  if (json(i.analysis, null)?.format_name === undefined) throw new Error('Analyze the save first.');
  const n = String(note ?? '').trim();
  if (n.length > NOTE_MAX) throw new Error(`Keep the note under ${NOTE_MAX} characters.`);
  const earlier = [];
  const setId = tx(() => {
    if (one(`SELECT id FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? AND status = 'pending'`, i.id, B())) throw new Error('Vetto is still writing the last remixes.');
    earlier.push(...all('SELECT id FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 5', i.id, B()).map(x => x.id));
    return Number(run('INSERT INTO remix_sets (brand_id, radar_item_id, note, account_id, created_by, auto) VALUES (?, ?, ?, ?, ?, ?)', B(), i.id, n, social.get(accountId)?.id ?? null, userId ?? null, auto ? 1 : 0).lastInsertRowid);
  });
  // "Try again" or a note on a save's remixes is a regeneration; the automatic first set and a first click are not.
  if (!auto && (n || earlier.length)) ledger.record({ userId }, { kind: 'change', action: 'regenerate', subject: { type: 'remix_set', id: setId }, dedupeKey: `remix_sets:${setId}:regen`,
    payload: { what: 'remixes', ...(n && { instruction: n }), previous_ids: earlier, radar_item: i.id } });
  return setId;
}

// ---------------------------------------------------------------- by themselves, at the save
// Why a save gets no automatic remixes, or null. The same guards an automatic plan had: a real key and not switched
// off, the day's cap, and nothing for a save that is archived, adapted already (a plan, a chat, parts being read:
// batch.canAdapt, which also leaves out account studies and saves not analysed), the second copy of a video saved twice,
// or a save that has remixes already (one set per save; "Try again" is a person's click).
export function autoBlock(i) {
  if (modes.claude !== 'real') return 'no key';
  if (process.env.ENGINE_AUTO_REMIX === 'off') return 'switched off';
  if (!i) return 'no save';
  if (i.status === 'archived') return 'archived';
  if (i.duplicate_of) return `the same video as #${i.duplicate_of}`;
  if (!canAdapt(i)) return 'adapted already, or not ready';
  if (one('SELECT id FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? LIMIT 1', i.id, B())) return 'it has remixes';
  if (autoToday() >= autoCap()) return 'cap';
  return null;
}

// A new save, once its analysis is done (lib/jobs.js analyzeRadar): its first set, written now, for the account Make it
// would suggest to the person who saved it. Only a save marked at the save (auto_remix = 1), and only once: the mark goes
// before anything is written. From the mark to the set nothing waits, so two saves finishing together cannot both pass
// the cap. Returns { set } or { skipped: why }. A failure is the set's error, shown as "The remixes stopped".
export async function auto(id) {
  let accountsToday = () => [];
  try { ({ accountsToday } = await import('./ideas.js')); } catch { /* no suggested account: the audience falls back to the ICP */ }
  const i = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(id), B());
  if (Number(i?.auto_remix) !== 1) return { skipped: 'not a new save' };
  let why = autoBlock(i);
  if (!run('UPDATE radar_items SET auto_remix = ? WHERE id = ? AND brand_id = ? AND auto_remix = 1', why === 'cap' ? 2 : 0, i.id, B()).changes) return { skipped: 'taken' };
  // the brand's standing yes (lib/standing.js): held back like the cap, so a person's click still remixes it
  if (!why) {
    const held = standing.take('remix', REMIX_USD, { refId: i.id });
    if (held) { why = held; run('UPDATE radar_items SET auto_remix = 2 WHERE id = ? AND brand_id = ?', i.id, B()); }
  }
  if (why) {
    log(`#${i.id}: no automatic remixes (${why === 'cap' ? `today's cap of ${autoCap()} is reached` : why})`);
    return { skipped: why };
  }
  let setId;
  try {
    let account = null;
    try { account = accountsToday(i.saved_by).find(r => r.suggested)?.account || null; } catch { /* the ICP, as above */ }
    setId = start(i.id, i.saved_by, { accountId: account?.id ?? null, auto: true });
  } catch (e) {
    log(`#${i.id}: no automatic remixes (${e.message})`);
    return { skipped: e.message };
  }
  log(`#${i.id}: 3 remixes by themselves, about $${REMIX_USD.toFixed(2)}; the plan comes with Use`);
  await write(setId);
  return { set: setId };
}
// A save marked for its remixes whose analysis finished just before a restart: auto() again (lib/jobs.js recover), in
// its own brand: { id, brand_id }.
export const autoPending = () => all(`SELECT id, brand_id FROM radar_items WHERE auto_remix = 1 AND analysis_status = 'done' AND status != 'archived' /* every brand */`);

// Writes the set: one Claude call. The set before it goes in too, so "Try again" moves on from it, and so does who
// already uses the format (lib/originality.js, free), so the remixes move away from them.
export async function write(setId) {
  const s = get(setId);
  if (!s || s.status !== 'pending') return;
  try {
    const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', s.radar_item_id, B());
    if (!item) throw new Error('This save does not exist.');
    const a = json(item.analysis, null) || {};
    const pack = json(item.pack, null);
    const before = one(`SELECT remixes FROM remix_sets WHERE radar_item_id = ? AND brand_id = ? AND id < ? AND status = 'done' ORDER BY id DESC LIMIT 1`, item.id, B(), s.id);
    const account = social.get(s.account_id);
    const audience = await audienceFor(account?.id ?? null);
    const remixes = await trace.context({ task: 'remix', ref_id: item.id }, () => writeRemixes({ item, analysis: a, brand: brandText(), pack: pack && !pack.failed ? pack : null,
      audience: audience.text, account: account?.name || null, references: references(item), note: s.note, earlier: json(before?.remixes, []) || [],
      teamChoices: teamChoices(), crowd: originality.crowdLine(originality.formatCrowd(item)), today: todayText() }));
    if (!remixes.length) throw new Error('Claude wrote no remix. Try again.');
    run(`UPDATE remix_sets SET status = 'done', error = NULL, remixes = ?, mode = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(remixes), modes.claude, s.id, B());
  } catch (e) {
    log(s.radar_item_id, e.message);
    run(`UPDATE remix_sets SET status = 'error', error = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), s.id, B());
  }
}

// What "Use" says in the chat: the team's message, so Claude writes the plan for exactly this remix.
export const useText = x => [`Make this remix (${REMIX_AXES[x.axis]?.label.toLowerCase() || x.axis}): ${x.title}.`,
  `- Keep from the trend: ${x.keeps}`, `- What is new: ${x.twist}`, x.for_whom && `- For: ${x.for_whom}`, x.why_now && `- Why now: ${x.why_now}`,
  x.hook && `- Hook: "${x.hook}"`, "Keep the trend's structure, beats and pace; the new part is what makes it ours."].filter(Boolean).join('\n');

// "Use" on remix `k` of a set: a chat message the caller has answered (adapt.answer). Returns the message id.
export function use(id, setId, k, userId) {
  const s = get(setId);
  if (!s || s.radar_item_id !== Number(id)) throw new Error('These remixes are not this save\'s.');
  if (s.status !== 'done') throw new Error('These remixes are not written yet.');
  const n = Number(k);
  const x = Number.isInteger(n) ? s.remixes[n] : null;
  if (!x) throw new Error('This remix does not exist.');
  // say() refuses while Claude answers another message, and keeps its own transaction.
  const mid = adapt.say(id, userId, useText(x), [], { remix: { set: s.id, k: n, axis: x.axis } });
  run('UPDATE remix_sets SET used = ? WHERE id = ? AND brand_id = ?', JSON.stringify([...(get(s.id).used || []), { k: n, mid, by: userId ?? null }]), s.id, B());
  const shown = s.remixes.map((r, i) => ({ key: i, what: String(r.title || '').slice(0, 120), axis: r.axis }));
  ledger.record({ userId }, { kind: 'decide', action: 'pick', subject: { type: 'remix_set', id: s.id }, dedupeKey: `remix_sets:${s.id}:use:${n}`,
    payload: { chosen: n, shown, losers: shown.map(x => x.key).filter(k => k !== n), radar_item: s.radar_item_id } });
  return mid;
}

// The plan each used remix got: the chat's answer after its message, once saved ({ k → { n, mid } }).
export function plansOf(s) {
  const out = new Map();
  for (const u of s?.used || []) {
    const m = one(`SELECT id, saved_as FROM adapt_messages WHERE radar_item_id = ? AND brand_id = ? AND role = 'assistant' AND id > ? ORDER BY id LIMIT 1`, s.radar_item_id, B(), u.mid);
    out.set(u.k, m ? { mid: m.id, n: m.saved_as } : null);
  }
  return out;
}

// Jobs live in memory: a restart marks a set being written as stopped, so "Try again" works again.
export const recover = () => Number(run(`UPDATE remix_sets SET status = 'error', error = 'Interrupted by a restart. Try again.', finished_at = CURRENT_TIMESTAMP WHERE status = 'pending' /* every brand */`).changes);
