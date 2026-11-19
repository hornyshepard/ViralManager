// The campaign room (Dumitru, 26 Oct 2026). Content is plentiful, varied and fast; a campaign is rarer, has a fixed
// structure and spans several channels. A campaign starts ONLY from a posted piece the team marked by hand as "it
// worked" (worked below), never the reverse. Vetto detects no winner: the room shows the numbers when they exist, and
// people decide.
// The fixed structure is 8 steps, after MAP-001 of the ADC base (the agency's flow from the business problem to the
// pitch): proof, objective, insight, strategy, brief (Gate 1), campaign idea (Gate 2: diverge, critic, converge into 3
// routes), channels (the slots below) and measurement. Each step is a card: Vetto proposes it on a person's click (its
// rough cost on the button; lib/prompts/campaign.js), people edit or approve it, and it cites the ADC notes it used
// (kb.forStep, the base's own list for the step, free; kb.forCampaign, Claude's pick for the room's question).
// Either Dumitru or Alina approves a gate; the other can veto it later (Reopen). Every no (a brief turned down, a route
// killed, a slot skipped, a gate reopened) goes to the taste log (lib/taste.js) with its optional why.
// Nothing here is published or paid by itself: the "Make it" of each slot (routes/campaigns.js) hands the campaign's
// words to the producer that already exists (ads, remixes, statics, drops), and records what was made.
import { db, one, all, run, tx, json, brandText } from './db.js';
import { B } from './brand-context.js';
import { modes } from './config.js';
import * as kb from './knowledge.js';
import * as picker from './kb-pick.js';
import * as taste from './taste.js';
import * as posted from './posted.js';
import * as resultsLog from './results-log.js';
import * as production from './production.js';
import * as social from './social-accounts.js';
import * as downloads from './downloads.js';
import * as brandbook from './brandbook.js';
import * as trace from './trace.js';
import * as drops from './drops.js';
import * as prompts from './prompts/campaign.js';
import { brandCtx } from './brand-kit-store.js';
import { currencySymbol, currencyName, todayIn } from './market.js';
import { teamChoices } from './decisions.js';
import { learningsText, FORMAT_KIND } from './learnings.js';
import { parseCount } from './platforms.js';

// "It worked": a posted piece the team marked by hand, with what worked (prompts.PARTS), a note and the comments people
// left (typed, when there are some). One mark per piece; the newest wins.
db.exec(`CREATE TABLE IF NOT EXISTS content_worked (
  production_id INTEGER PRIMARY KEY, parts TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '', comments TEXT NOT NULL DEFAULT '',
  user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
// proof: the pieces it is built on (production ids, the first is the main one); skipped: { slot: { by, at } };
// made: [{ slot, kind: 'production' | 'drop' | 'remix', id, at }].
db.exec(`CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, proof TEXT NOT NULL DEFAULT '[]', skipped TEXT NOT NULL DEFAULT '{}', made TEXT NOT NULL DEFAULT '[]',
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, archived_at TEXT)`);
// One card per step. status: pending (Vetto is writing it) | proposed | approved | rejected (the brief) | error.
db.exec(`CREATE TABLE IF NOT EXISTS campaign_steps (
  id INTEGER PRIMARY KEY, campaign_id INTEGER NOT NULL REFERENCES campaigns(id), step TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  data TEXT, note TEXT NOT NULL DEFAULT '', kb_offered TEXT NOT NULL DEFAULT '[]', kb_refs TEXT NOT NULL DEFAULT '[]', risk TEXT NOT NULL DEFAULT '',
  cost_usd REAL NOT NULL DEFAULT 0, mode TEXT, error TEXT, proposed_by INTEGER, edited_by INTEGER, approved_by INTEGER, approved_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (campaign_id, step))`);

// ---------------------------------------------------------------- the slots and the steps
// The channels a campaign can use: only what Vetto produces (26 Oct 2026). Each can be skipped. Events, creators and
// in-app come later as one more entry here (and a maker in routes/campaigns.js). kb: the step of kb.STEPS its notes
// come from; look: it gets the brand book's colours and type, as knowledge.
export const SLOTS = [
  { key: 'ads', label: 'Paid ads', sub: 'TikTok and Meta', kb: 'paid_ads',
    what: 'Paid ads on TikTok and Meta, made from the winning piece (a video ad with new words, with its 4:5 and 1:1) or suggested for its Radar save.' },
  { key: 'organic', label: 'Organic series', sub: 'More posts on our accounts', kb: 'execution',
    what: 'A series of organic posts on our TikTok and Instagram accounts that keeps the winner\'s format: remixes of its Radar save, or the team\'s own footage.' },
  { key: 'statics', label: 'Banners and statics', sub: 'Static ads and banners', kb: 'banners_ooh', look: true,
    what: 'Static ads and banners Vetto draws (9:16, 4:5, 1:1) from a still of the winner and the campaign line.' },
  // sub and what are built when read: the app is the active brand's.
  { key: 'merch', label: 'Merch', get sub() { return `A drop, unlocked by a code from the ${brandCtx().core.name} app`; }, kb: 'merch', look: true,
    get what() { return `A merch drop: a public reservation page whose product carries the campaign line, unlocked by a code shown in the ${brandCtx().core.name} app. No money is taken; the reservations say whether to print.`; } },
];
export const slotOf = key => SLOTS.find(s => s.key === key) || null;

// usd: the rough cost of Claude writing the step (Sonnet, the room's context and notes in, the card out); the idea step
// is two calls (diverge, then critic and converge). The note pick (kb.forCampaign) comes on top: PICK_USD.
export const STEPS = [
  { key: 'proof', label: 'Proof', kb: ['idea_evaluation'], usd: 0.08, lead: 'The winning piece, its numbers and what exactly worked.' },
  { key: 'objective', label: 'Objective', kb: ['business_problem'], usd: 0.06, lead: 'The business problem, one KPI, the budget and the dates.' },
  { key: 'insight', label: 'Insight', kb: ['insight'], usd: 0.06, lead: 'The human truth behind the winner.' },
  { key: 'strategy', label: 'Strategy', kb: ['positioning'], usd: 0.06, lead: 'Who it is for, one single benefit, the effect we want.' },
  { key: 'brief', label: 'Brief', kb: ['creative_brief'], usd: 0.08, gate: 1, lead: 'One page. Gate 1: Dumitru or Alina approves it.' },
  { key: 'idea', label: 'Campaign idea', kb: ['big_idea', 'idea_evaluation'], usd: 0.3, gate: 2, lead: 'Many ideas, a critic, then 3 routes that extend the winner. Gate 2: the team picks one.' },
  { key: 'channels', label: 'Channels', kb: ['channel_plan', ...SLOTS.map(s => s.kb)], usd: 0.12, lead: 'Each slot: its role, message, format, KPI, cost and owner, and a Make it.' },
  { key: 'measurement', label: 'Measurement and calendar', kb: ['measurement'], usd: 0.08, lead: 'A KPI per slot, the tracked links, the timeline, the budget split and the debrief.' },
];
export const STEP_KEYS = STEPS.map(s => s.key);
export const stepOf = key => STEPS.find(s => s.key === key) || null;
const indexOf = key => STEP_KEYS.indexOf(key);
// Claude picking the notes (lib/kb-pick.js): about $0.03 while its catalogue is cached, $0.27 when it is not (5 minutes).
export const PICK_USD = [0.03, 0.27];
// The rough cost of proposing a step, as { low, high }; 0 in demo mode.
export function estimate(step) {
  const s = stepOf(step);
  if (!s || modes.claude === 'demo') return { low: 0, high: 0 };
  const pick = picker.enabled('campaign') ? PICK_USD : [0, 0];
  return { low: s.usd + pick[0], high: s.usd + pick[1] };
}

// What a card shows and what its edit form changes: [path, label, type, options]. type: text | long | lines | number |
// date | select. A path may go into the step's data ("slots.ads.role", "routes.1.line").
const PEOPLE = () => all('SELECT name FROM users ORDER BY id').map(r => r.name);
export function fieldsOf(step, data = {}, ctx = brandCtx()) {
  const cur = currencySymbol(ctx.market);
  const F = (path, label, type = 'long', options = null) => ({ path, label, type, options });
  switch (step) {
    case 'proof': return [F('summary', 'What it is'), F('numbers', 'The numbers, read'), F('worked', 'What worked', 'lines'), F('keep', 'What the campaign keeps', 'lines'), F('unknown', 'What we cannot tell yet')];
    case 'objective': return [F('problem', 'Business problem'), F('kpi', 'KPI', 'select', prompts.kpis(ctx)), F('target', 'Target', 'text'), F('budget_eur', `Budget (${cur})`, 'number'),
      F('start', 'Start', 'date'), F('end', 'End', 'date'), F('debrief', 'Debrief', 'date'), F('why', 'Why this KPI and target')];
    case 'insight': return [F('truth', 'The human truth'), F('tension', 'The tension'), F('evidence', 'Evidence'), F('avoid', 'Not this cliché', 'text')];
    case 'strategy': return [F('audience', 'Who it is for'), F('benefit', 'One benefit', 'text'), F('effect', 'The effect we want'), F('reason', 'Reason to believe'), F('tone', 'Tone', 'text')];
    case 'brief': return [F('title', 'Title', 'text'), F('problem', 'Problem'), F('audience', 'Audience'), F('insight', 'Insight'), F('message', 'Single message'),
      F('reason', 'Reason to believe'), F('tone', 'Tone', 'text'), F('mandatories', 'Every piece carries', 'lines'), F('kpi', 'KPI', 'text'), F('budget', 'Budget', 'text'), F('timing', 'Timing', 'text')];
    case 'idea': return (data.routes || []).flatMap((r, i) => [F(`routes.${i}.title`, `Route ${ROUTE_NAMES[i]}: title`, 'text'), F(`routes.${i}.idea`, 'The idea'),
      F(`routes.${i}.line`, 'Campaign line', 'text'), F(`routes.${i}.extends`, 'How it extends the winner'), F(`routes.${i}.why`, 'Why it should work'), F(`routes.${i}.risk`, 'Risk')]);
    case 'channels': return SLOTS.flatMap(s => [F(`slots.${s.key}.role`, `${s.label}: Role`, 'text'), F(`slots.${s.key}.message`, 'Message'), F(`slots.${s.key}.format`, 'Format', 'text'),
      F(`slots.${s.key}.kpi`, 'KPI', 'text'), F(`slots.${s.key}.cost_eur`, `Cost (${cur})`, 'number'), F(`slots.${s.key}.owner`, 'Owner', 'select', ['', ...PEOPLE()]),
      ...(s.key === 'merch' ? [F('slots.merch.product', 'Product', 'select', prompts.MERCH), F('slots.merch.line', 'The line on it', 'text')] : [])]);
    case 'measurement': return [...SLOTS.flatMap(s => [F(`per_slot.${s.key}.kpi`, `${s.label}: KPI`, 'text'), F(`per_slot.${s.key}.target`, 'Target', 'text'),
      F(`per_slot.${s.key}.tracking`, 'How it is tracked', 'text'), F(`budget.${s.key}`, `Budget (${cur})`, 'number')]), F('timeline', 'Timeline', 'lines'), F('debrief', 'Debrief', 'date')];
    default: return [];
  }
}
export const ROUTE_NAMES = ['A', 'B', 'C', 'D'];
export const getPath = (o, p) => String(p).split('.').reduce((x, k) => (x === null || x === undefined ? undefined : x[k]), o);
function setPath(o, p, v) {
  const keys = String(p).split('.');
  let x = o;
  for (const k of keys.slice(0, -1)) x = (x[k] && typeof x[k] === 'object') ? x[k] : (x[k] = /^\d+$/.test(k) ? [] : {});
  x[keys.at(-1)] = v;
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function coerce(f, raw) {
  const v = String(raw ?? '');
  if (f.type === 'lines') return v.split('\n').map(l => l.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean).slice(0, 12).map(l => l.slice(0, 300));
  if (f.type === 'number') { const n = prompts.euros(v); if (v.trim() && n === null) throw new Error(`${f.label}: type a number of ${currencyName(brandCtx().market)}, such as 150.`); return n; }
  if (f.type === 'date') { if (v.trim() && !DAY.test(v.trim())) throw new Error(`${f.label}: pick a day.`); return v.trim(); }
  if (f.type === 'select') return f.options.includes(v) ? v : f.options[0] ?? '';
  return v.replace(/\s+/g, ' ').trim().slice(0, f.type === 'text' ? 200 : 800);
}

// ---------------------------------------------------------------- reading
const parse = c => (c ? { ...c, proof: json(c.proof, []), skipped: json(c.skipped, {}), made: json(c.made, []) } : null);
const parseStep = s => (s ? { ...s, data: json(s.data, null), kb_offered: json(s.kb_offered, []), kb_refs: json(s.kb_refs, []) } : null);
export const get = id => parse(one('SELECT * FROM campaigns WHERE id = ? AND brand_id = ?', Number(id), B()));
export const stepRow = (campaignId, step) => parseStep(one('SELECT * FROM campaign_steps WHERE campaign_id = ? AND step = ? AND brand_id = ?', Number(campaignId), step, B()));
// Every step of a campaign, by key; a step not started yet is { step, status: 'empty' }.
export function steps(campaignId) {
  const rows = new Map(all('SELECT * FROM campaign_steps WHERE campaign_id = ? AND brand_id = ?', Number(campaignId), B()).map(r => [r.step, parseStep(r)]));
  return Object.fromEntries(STEP_KEYS.map(k => [k, rows.get(k) || { step: k, status: 'empty', data: null, kb_refs: [], kb_offered: [] }]));
}
export const isApproved = s => s?.status === 'approved';
// The step under way: the first one not approved (8 when all are).
export const currentIndex = st => { const i = STEP_KEYS.findIndex(k => !isApproved(st[k])); return i < 0 ? STEP_KEYS.length : i; };
export function phaseOf(st) {
  const i = currentIndex(st);
  if (i >= STEP_KEYS.length) return { label: 'Planned', tone: 'ok' };
  const k = STEP_KEYS[i], s = st[k];
  if (s.status === 'pending') return { label: 'Vetto is writing', tone: 'tint' };
  if (stepOf(k).gate && s.data && ['proposed', 'error'].includes(s.status)) return { label: `Gate ${stepOf(k).gate} waits`, tone: 'warn' };
  return { label: `Step ${i + 1}: ${stepOf(k).label}`, tone: '' };
}
export const spent = campaignId => one('SELECT COALESCE(SUM(cost_usd), 0) AS s FROM campaign_steps WHERE campaign_id = ? AND brand_id = ?', Number(campaignId), B()).s;
export const skippedKeys = c => Object.keys(c?.skipped || {}).filter(k => slotOf(k));
export const chosenRoute = st => { const d = st.idea?.data; return d && Number.isInteger(d.chosen) ? d.routes?.[d.chosen] || null : null; };

export function list({ archived = false } = {}) {
  return all(`SELECT * FROM campaigns WHERE brand_id = ? AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY updated_at DESC, id DESC`, B()).map(parse)
    .map(c => { const st = steps(c.id); return { ...c, steps: st, phase: phaseOf(st), current: currentIndex(st), lead: proofPieces(c)[0] || null }; });
}

// ---------------------------------------------------------------- the proof
const ms = s => { const t = s ? Date.parse(`${String(s).replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z'}`) : NaN; return Number.isNaN(t) ? 0 : t; };
const dayOf = s => (ms(s) ? new Date(ms(s)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const worked = productionId => { const w = one('SELECT * FROM content_worked WHERE production_id = ? AND brand_id = ?', Number(productionId), B()); return w ? { ...w, parts: json(w.parts, []) } : null; };
// A piece's posts: its linked TikTok video and the posts kept by hand, each with its account and its last numbers.
export function postsOf(productionId) {
  const p = production.get(productionId);
  if (!p) return [];
  const out = [];
  if (p.tiktok_video_id) out.push({ platform: 'tiktok', url: p.tiktok_share_url, posted_at: p.tiktok_linked_at, account: social.pieceAccount(p) });
  for (const m of all('SELECT * FROM manual_posts WHERE production_id = ? AND brand_id = ? ORDER BY id', p.id, B())) out.push({ platform: m.platform, url: m.url, posted_at: m.posted_at, account: social.get(m.account_id) });
  return out.map(x => ({ ...x, numbers: posted.lastKnown(p.id, x.platform), latest: posted.latest(p.id, x.platform) }));
}
export const isPosted = productionId => postsOf(productionId).length > 0;
const hookOf = p => production.wordsOf(p)?.beats?.[0]?.text || p.title || `Piece #${p.id}`;
const formatOf = id => one(`SELECT p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.brand_id = ? AND p.kind = ? AND e.production_id = ?
  ORDER BY e.id DESC LIMIT 1`, B(), FORMAT_KIND, Number(id))?.value || '';
export function proofPieces(c) {
  return (c?.proof || []).map(id => production.get(id)).filter(Boolean).map(p => ({ p, hook: hookOf(p), posts: postsOf(p.id), worked: worked(p.id), format: formatOf(p.id),
    save: p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B()) || null : null }));
}
const NUM = { views: 'views', likes: 'likes', comments: 'comments', shares: 'shares', saves: 'saves' };
export function numbersText(n) {
  if (!n || Object.values(n).every(v => v === null || v === undefined)) return 'no numbers typed yet';
  const parts = Object.entries(NUM).filter(([k]) => n[k] !== null && n[k] !== undefined).map(([k, w]) => `${Number(n[k]).toLocaleString('en')} ${w}`);
  const per = (k, w) => (n.views && n[k] !== null && n[k] !== undefined ? `${w} ${(n[k] / n.views * 100).toFixed(2)}% of views` : null);
  const rates = [per('shares', 'shares'), per('saves', 'saves'), per('comments', 'comments')].filter(Boolean);
  return `${parts.join(' · ')}${rates.length ? ` (${rates.join(', ')})` : ''}`;
}
function proofText(c) {
  return proofPieces(c).map(x => {
    const a = json(x.save?.analysis, null);
    const posts = x.posts.map(t => `${t.account?.name ? `${t.account.name} ` : ''}(${posted.PLATFORMS[t.platform] || t.platform}), posted ${dayOf(t.posted_at) || 'on a day not known'}: ${numbersText(t.numbers)}`).join('; ');
    const w = x.worked;
    const who = w?.user_id ? one('SELECT name FROM users WHERE id = ?', w.user_id)?.name : '';
    return [`#${x.p.id} "${x.hook}"${x.p.upload_source === 'outside' ? ', made outside Vetto' : ''}. ${posts || 'Not posted.'}`,
      x.format && `Format: ${x.format}.`,
      x.save && `From the Radar save #${x.save.id}${x.save.author_name ? ` by @${x.save.author_name}` : ''}${a?.format_name ? `: format "${a.format_name}"${a.keep ? ` (keep: ${a.keep})` : ''}` : ''}.`,
      w && `The team marked it "it worked"${who ? ` (${who}, ${dayOf(w.created_at)})` : ''}${w.parts.length ? `: the ${w.parts.join(', the ')}` : ''}.${w.note ? ` Their note: "${w.note}".` : ''}`,
      w?.comments && `Comments people left: ${w.comments}`].filter(Boolean).join('\n');
  }).join('\n\n');
}
const proofLineOf = c => { const x = proofPieces(c)[0]; return x ? `"${x.hook}"` : ''; };

// The posts a campaign can start from: the last 60 days, the best share rate first (numbers shown, people decide).
export function candidates({ days = 60, limit = 30 } = {}) {
  const seen = new Map();
  for (const x of posted.recent({ days })) {
    const have = seen.get(x.production_id);
    if (!have || (x.numbers?.views || 0) > (have.numbers?.views || 0)) seen.set(x.production_id, x);
  }
  return [...seen.values()].map(x => ({ ...x, worked: worked(x.production_id), known: posted.lastKnown(x.production_id, x.platform) }))
    .sort((a, b) => (b.numbers?.share_rate ?? -1) - (a.numbers?.share_rate ?? -1) || (b.numbers?.views || 0) - (a.numbers?.views || 0) || b.production_id - a.production_id)
    .slice(0, limit);
}

// A post pasted on "New campaign", with its numbers, lands where the results log keeps it (lib/results-log.js addPost;
// a post already in Vetto is used as it is). The numbers typed are its numbers now (posted.typeNumbers).
// Returns the piece's id.
export async function postFromLink(body = {}, { userId = null, follow } = {}) {
  const url = String(body.url ?? '').trim();
  if (!url) throw new Error('Paste the link of the post, from TikTok or Instagram.');
  // The numbers are read first: one that cannot be read leaves nothing half-added.
  for (const [k, label] of Object.entries(posted.NUMBERS)) {
    if (String(body[k] ?? '').trim() !== '' && parseCount(body[k]) === null) throw new Error(`${label}: type a number, such as 1,204 or 1.2K.`);
  }
  const { platform, post } = await posted.parsePost(url, { follow });
  const there = one('SELECT production_id FROM manual_posts WHERE platform = ? AND post_id = ? AND brand_id = ? ORDER BY id LIMIT 1', platform, post.id, B())?.production_id
    || (platform === 'tiktok' ? one('SELECT id FROM productions WHERE tiktok_video_id = ? AND brand_id = ? ORDER BY id LIMIT 1', post.id, B())?.id : null);
  const id = there || (await resultsLog.addPost({ url, account: body.account, day: body.day, hook: body.hook, format: body.format, save: body.save }, { userId, follow })).productionId;
  posted.typeNumbers(id, platform, Object.fromEntries(Object.keys(posted.NUMBERS).map(k => [k, body[k]])));
  return id;
}

// "It worked", marked by hand on a posted piece. parts: some of prompts.PARTS.
export function markWorked(productionId, { parts = [], note = '', comments = '', userId = null } = {}) {
  const id = Number(productionId);
  if (!production.get(id)) throw new Error('This piece does not exist.');
  if (!isPosted(id)) throw new Error('Only a posted piece can be proof: mark it as posted first.');
  const list = [...new Set([].concat(parts || []).map(String).filter(p => prompts.PARTS.includes(p)))];
  run(`INSERT INTO content_worked (brand_id, production_id, parts, note, comments, user_id) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(production_id) DO UPDATE SET parts = excluded.parts, note = excluded.note, comments = excluded.comments, user_id = excluded.user_id, created_at = CURRENT_TIMESTAMP`,
  B(), id, JSON.stringify(list), String(note ?? '').trim().slice(0, 400), String(comments ?? '').trim().slice(0, 1500), userId);
}

// A new campaign on one or more posted pieces, each marked "it worked" by the person who starts it.
export function create({ pieces = [], name = '', parts = [], note = '', comments = '', worked: ok = false, userId = null } = {}) {
  const ids = [...new Set([].concat(pieces).map(Number).filter(Boolean))].slice(0, 4);
  if (!ids.length) throw new Error('Pick the post that worked, or paste its link.');
  if (!ok) throw new Error('A campaign starts only from a post the team says worked: tick "It worked".');
  return tx(() => {
    ids.forEach((id, i) => markWorked(id, i ? { parts, userId } : { parts, note, comments, userId }));
    const first = production.get(ids[0]);
    const title = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || `From "${hookOf(first).slice(0, 60)}"`;
    return Number(run('INSERT INTO campaigns (brand_id, name, proof, created_by) VALUES (?, ?, ?, ?)', B(), title, JSON.stringify(ids), userId).lastInsertRowid);
  });
}
// "Start the campaign" (routes/campaigns.js): the form's post, picked (`piece`) or pasted (`piece` = 'link', with its link
// and numbers), marked "it worked" by the person; `said`: the comments people left. Nothing is logged unless it is
// ticked. Returns the campaign's id.
export async function start(body = {}, { userId = null, follow } = {}) {
  if (String(body.worked) !== '1') throw new Error('A campaign starts only from a post the team says worked: tick "It worked".');
  const pasted = String(body.piece || '') === 'link' || (!body.piece && String(body.url || '').trim());
  const piece = pasted ? await postFromLink(body, { userId, follow }) : Number(body.piece) || null;
  if (piece && !pasted && !isPosted(piece)) throw new Error('That piece is not posted yet: pick a posted one, or paste its link.');
  return create({ pieces: piece ? [piece] : [], name: body.name, parts: body.parts, note: body.note, comments: body.said, worked: true, userId });
}
const touch = id => run('UPDATE campaigns SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', Number(id), B());
export function rename(id, name) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!n) throw new Error('Give the campaign a name.');
  run('UPDATE campaigns SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', n, Number(id), B());
}
export const archive = id => run('UPDATE campaigns SET archived_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ? AND archived_at IS NULL', Number(id), B()).changes > 0;
export const restore = id => run('UPDATE campaigns SET archived_at = NULL WHERE id = ? AND brand_id = ?', Number(id), B()).changes > 0;

// ---------------------------------------------------------------- proposing a step
// Why a step cannot be proposed now, or null.
export function cannotPropose(c, step, st = steps(c.id)) {
  if (!c) return 'This campaign does not exist.';
  if (c.archived_at) return 'This campaign is archived. Bring it back first.';
  if (!stepOf(step)) return 'There is no such step.';
  const s = st[step];
  if (s.status === 'pending') return 'Vetto is still writing this step.';
  if (isApproved(s)) return 'This step is approved: reopen it first.';
  const i = indexOf(step);
  if (i > 0 && !isApproved(st[STEP_KEYS[i - 1]])) return `Approve step ${i}, ${stepOf(STEP_KEYS[i - 1]).label}, first.`;
  return null;
}
// Starts a proposal: the card waits (pending) and keeps what it had until the new one is written. Returns the row's id;
// the caller runs write(id) in the background.
export const NOTE_MAX = 600;
export function propose(campaignId, step, { note = '', userId = null } = {}) {
  const c = get(campaignId);
  const why = cannotPropose(c, step);
  if (why) throw new Error(why);
  const n = String(note ?? '').trim();
  if (n.length > NOTE_MAX) throw new Error(`Keep the note under ${NOTE_MAX} characters.`);
  run(`INSERT INTO campaign_steps (brand_id, campaign_id, step, status, note, proposed_by) VALUES (?, ?, ?, 'pending', ?, ?)
    ON CONFLICT(campaign_id, step) DO UPDATE SET status = 'pending', note = excluded.note, proposed_by = excluded.proposed_by, error = NULL, updated_at = CURRENT_TIMESTAMP`,
  B(), c.id, step, n, userId);
  touch(c.id);
  return stepRow(c.id, step).id;
}

// The question the room asks Claude's note picker for a step: the step, the proof and where the campaign stands.
function questionOf(c, step, st, note) {
  const route = chosenRoute(st);
  return [`Campaign step: ${stepOf(step).label}. ${stepOf(step).lead}`, `Built on a post that worked: ${proofLineOf(c)}.`,
    st.proof?.data?.worked?.length ? `What worked: ${st.proof.data.worked.join('; ')}.` : '',
    st.insight?.data?.truth ? `Insight: ${st.insight.data.truth}` : '', st.brief?.data?.message ? `Brief: ${st.brief.data.message}` : '',
    route ? `Chosen route: ${route.title}: ${route.idea}` : '', step === 'channels' ? `Slots: ${SLOTS.filter(s => !c.skipped[s.key]).map(s => s.label).join(', ')}.` : '',
    note ? `The team's note: ${note}` : ''].filter(Boolean).join('\n').slice(0, 2000);
}
// The step's notes: Claude's pick for the room's question first (kb.forCampaign: the base's own list when it cannot
// pick), then the base's spine for the step and its slots (kb.forStep, free). The critic always has IDE-023, the base's
// evaluation grids, when the base has it.
export async function notesFor(c, step, st = steps(c.id), note = '') {
  const s = stepOf(step);
  const spine = s.kb.flatMap((k, i) => kb.forStep(k, { limit: i ? 4 : 8 }));
  const picked = await kb.forCampaign(s.kb[0], questionOf(c, step, st, note), { k: 8 });
  const forced = step === 'idea' ? [kb.note('IDE-023')].filter(Boolean) : [];
  return [...new Map([...forced, ...picked, ...spine].map(n => [n.id, n])).values()].slice(0, 14);
}

// The steps before this one, as the prompt reads them: each with its state (approved by whom, or a draft) and its fields.
function stepsText(c, step, st) {
  const names = new Map(all('SELECT id, name FROM users').map(u => [u.id, u.name]));
  return STEP_KEYS.slice(0, indexOf(step)).map((k, i) => {
    const s = st[k];
    if (!s.data) return '';
    const state = isApproved(s) ? `approved${names.get(s.approved_by) ? ` by ${names.get(s.approved_by)}` : ''}` : 'a draft, not approved yet';
    if (k === 'idea') {
      const r = chosenRoute(st);
      return r ? `STEP ${i + 1}. CAMPAIGN IDEA (${state}): the chosen route, "${r.title}": ${r.idea} Campaign line: "${r.line}". It extends the winner: ${r.extends}` : '';
    }
    const body = fieldsOf(k, s.data).map(f => {
      const v = getPath(s.data, f.path);
      return Array.isArray(v) ? (v.length ? `- ${f.label}: ${v.join('; ')}` : '') : v !== null && v !== undefined && String(v) !== '' ? `- ${f.label}: ${v}` : '';
    }).filter(Boolean).join('\n');
    return `STEP ${i + 1}. ${stepOf(k).label.toUpperCase()} (${state}):\n${body}`;
  }).filter(Boolean).join('\n\n');
}
const tensionsText = () => all(`SELECT t.label, t.summary FROM tensions t WHERE t.brand_id = ? AND t.run_id = (SELECT MAX(id) FROM tension_runs WHERE status = 'done' AND brand_id = t.brand_id) ORDER BY t.strength DESC LIMIT 6`, B())
  .map(t => `- ${t.label}${t.summary ? `: ${t.summary}` : ''}`).join('\n');
// Everything a step's prompt reads besides its notes (lib/prompts/campaign.js roomText).
// Today in the brand's own time zone, as 2026-11-19 (the format the room has always shown).
export const roomToday = (ctx = brandCtx()) => todayIn(ctx.market.timezone);
export function roomOf(c, step, st = steps(c.id)) {
  const g = downloads.summary();
  return {
    brand: brandText({ look: step === 'channels' }), kit: step === 'channels' ? brandbook.kitText() : '',
    learnings: learningsText(), teamChoices: teamChoices(), today: roomToday(), people: PEOPLE(),
    goal: g ? `${downloads.goalOf().room}, ${g.from} to ${g.until}: ${g.total.toLocaleString('en')} of ${g.target.toLocaleString('en')} typed so far.` : '',
    proof: proofText(c), proofLine: proofLineOf(c), steps: stepsText(c, step, st), feelings: step === 'insight' ? tensionsText() : '',
    finalTest: one(`SELECT rule FROM brand_rules WHERE brand_id = ? AND section = 'Final test' AND TRIM(rule) != '' ORDER BY position LIMIT 1`, B())?.rule || '',
    skipped: skippedKeys(c),
  };
}

// What the step cost: Claude's answers for this campaign since `from`, and the note picks in the same window (lib/kb-pick.js
// logs its pick on its own, without the campaign; only the room picks notes by default).
const lastGeneration = () => one('SELECT COALESCE(MAX(id), 0) AS m FROM generations WHERE brand_id = ?', B()).m;
const costSince = (from, campaignId) => one(`SELECT COALESCE(SUM(cost_usd), 0) AS s FROM generations WHERE brand_id = ? AND id > ?
  AND (task = 'kb_pick' OR (task LIKE 'campaign%' AND ref_id = ?))`, B(), from, Number(campaignId)).s;

// The background job: the notes, then Claude (or the demo answer), then the card. A failure keeps what the card had.
export async function write(stepId) {
  const row = parseStep(one('SELECT * FROM campaign_steps WHERE id = ? AND brand_id = ?', Number(stepId), B()));
  if (!row || row.status !== 'pending') return;
  const c = get(row.campaign_id);
  const from = lastGeneration();
  try {
    const st = steps(c.id);
    const notes = await notesFor(c, row.step, st, row.note);
    const out = await trace.context({ task: `campaign_${row.step}`, ref_id: c.id, kb_offered: notes.map(n => n.id) }, async () => {
      const room = roomOf(c, row.step, st);
      let r;
      if (row.step === 'idea') {
        const d = await prompts.divergeIdeas({ room, kbNotes: notes, note: row.note });
        const k = await prompts.critiqueIdeas({ room, ideas: d.ideas, kbNotes: notes, note: row.note });
        const scores = new Map(k.scores.map(s => [s.n, s]));
        r = { data: { ideas: d.ideas.map((x, i) => ({ ...x, score: scores.get(i + 1) || null })), routes: k.routes, chosen: null },
          kb_refs: [...new Set([...d.kb_refs, ...k.kb_refs])], risk: k.risk };
      } else r = await prompts.writeStep({ step: row.step, room, kbNotes: notes, note: row.note, slots: SLOTS, skipped: skippedKeys(c) });
      trace.finish({ kb_cited: r.kb_refs, items: 1 });
      return r;
    });
    run(`UPDATE campaign_steps SET status = 'proposed', data = ?, kb_offered = ?, kb_refs = ?, risk = ?, cost_usd = cost_usd + ?, mode = ?, error = NULL,
      approved_by = NULL, approved_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
    JSON.stringify(out.data), JSON.stringify(notes.map(n => n.id)), JSON.stringify(out.kb_refs), out.risk || '', costSince(from, c.id), modes.claude, row.id, B());
  } catch (e) {
    console.log('[campaigns]', c.id, row.step, e.message);
    run(`UPDATE campaign_steps SET status = 'error', error = ?, cost_usd = cost_usd + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 400), costSince(from, c.id), row.id, B());
  }
  touch(c.id);
}
// A restart stops the jobs in memory: their cards say so, and Propose works again. Runs at server start, for every brand.
export const recover = () => Number(run(`UPDATE campaign_steps SET status = 'error', error = 'Interrupted by a restart. Propose it again.', updated_at = CURRENT_TIMESTAMP
  WHERE status = 'pending' /* every brand */`).changes);

// ---------------------------------------------------------------- people: edit, approve, reopen, say no
export function edit(campaignId, step, body = {}, userId = null) {
  const s = stepRow(campaignId, step);
  if (!s?.data) throw new Error('There is nothing to edit yet: propose it first.');
  if (s.status === 'pending') throw new Error('Vetto is writing this step: wait for it.');
  if (isApproved(s)) throw new Error('This step is approved: reopen it to change it.');
  const data = structuredClone(s.data);
  for (const f of fieldsOf(step, data)) if (Object.hasOwn(body, f.path)) setPath(data, f.path, coerce(f, body[f.path]));
  run(`UPDATE campaign_steps SET data = ?, status = 'proposed', edited_by = ?, error = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(data), userId, s.id, B());
  touch(campaignId);
}

// Approve a step. The brief is Gate 1; the idea is Gate 2, approved by picking one route (`route`).
export function approve(campaignId, step, { userId = null, route = null } = {}) {
  const c = get(campaignId);
  const st = steps(campaignId);
  const s = st[step];
  if (!c || !stepOf(step)) throw new Error('There is no such step.');
  if (!s.data) throw new Error('There is nothing to approve yet: propose it first.');
  if (s.status === 'pending') throw new Error('Vetto is writing this step: wait for it.');
  if (isApproved(s)) return false;
  if (s.status === 'rejected') throw new Error('This brief was turned down: edit it or propose it again first.');
  const i = indexOf(step);
  if (i > 0 && !isApproved(st[STEP_KEYS[i - 1]])) throw new Error(`Approve step ${i}, ${stepOf(STEP_KEYS[i - 1]).label}, first.`);
  const data = structuredClone(s.data);
  if (step === 'idea') {
    const k = Number(route);
    const r = Number.isInteger(k) ? data.routes?.[k] : null;
    if (!r) throw new Error('Pick one of the routes.');
    if (r.killed) throw new Error('That route was killed: bring it back first.');
    data.chosen = k;
  }
  run(`UPDATE campaign_steps SET status = 'approved', data = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`,
    JSON.stringify(data), userId, s.id, B());
  touch(campaignId);
  return true;
}

// The taste log's id for a route or a slot: the campaign and its place (taste.withdraw takes a kind and one number).
const refOf = (campaignId, i) => Number(campaignId) * 100 + Number(i);
const gateKind = { brief: 'campaign_brief', idea: 'campaign_route' };
// The routes as Gate 2 shows them, in order: what a no to one of them was weighed against.
const routesShown = data => (data.routes || []).map(r => r.title);
// Reopen an approved step: a veto at a gate, or a change of mind. The steps after it go back to proposed too (they keep
// their words). Reopening a gate is a no: it goes to the taste log. Returns the taste row's id, or null.
export function reopen(campaignId, step, { userId = null, reason = '' } = {}) {
  const st = steps(campaignId);
  const s = st[step];
  if (!isApproved(s)) throw new Error('This step is not approved.');
  const i = indexOf(step);
  let why = null;
  tx(() => {
    for (const k of STEP_KEYS.slice(i)) {
      const r = st[k];
      if (!isApproved(r)) continue;
      const data = k === 'idea' ? { ...r.data, chosen: null } : r.data;
      run(`UPDATE campaign_steps SET status = 'proposed', data = ?, approved_by = NULL, approved_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(data), r.id, B());
    }
    if (step === 'brief') why = taste.record({ kind: gateKind.brief, refId: campaignId, verdict: 'no', reason, userId, what: s.data.message || s.data.title || 'the brief' });
    if (step === 'idea') {
      const k = s.data.chosen, r = s.data.routes?.[k];
      if (r) why = taste.record({ kind: gateKind.idea, refId: refOf(campaignId, k), verdict: 'no', reason, userId, what: r.line ? `${r.title}: "${r.line}"` : r.title, shown: routesShown(s.data) });
    }
  });
  touch(campaignId);
  return why;
}

// "Not this brief": a no at Gate 1. Returns the taste row's id.
export function rejectBrief(campaignId, { userId = null, reason = '' } = {}) {
  const s = stepRow(campaignId, 'brief');
  if (!s?.data || s.status === 'pending') throw new Error('There is no brief to turn down.');
  if (isApproved(s)) throw new Error('The brief is approved: reopen it instead.');
  run(`UPDATE campaign_steps SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, s.id, B());
  touch(campaignId);
  return taste.record({ kind: gateKind.brief, refId: campaignId, verdict: 'no', reason, userId, what: s.data.message || s.data.title || 'the brief' });
}

// Kill a route at Gate 2 (a no, to the taste log), or bring it back (the no is withdrawn). Returns the taste row's id.
export function killRoute(campaignId, k, { userId = null, reason = '' } = {}) {
  const s = stepRow(campaignId, 'idea');
  const r = s?.data?.routes?.[Number(k)];
  if (!r) throw new Error('That route does not exist.');
  if (isApproved(s) && s.data.chosen === Number(k)) throw new Error('This is the chosen route: reopen Gate 2 first.');
  if (r.killed) return null;
  const data = structuredClone(s.data);
  data.routes[Number(k)].killed = { by: userId, at: new Date().toISOString() };
  run('UPDATE campaign_steps SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(data), s.id, B());
  touch(campaignId);
  return taste.record({ kind: gateKind.idea, refId: refOf(campaignId, k), verdict: 'no', reason, userId, what: r.line ? `${r.title}: "${r.line}"` : r.title, shown: routesShown(s.data) });
}
export function reviveRoute(campaignId, k) {
  const s = stepRow(campaignId, 'idea');
  if (!s?.data?.routes?.[Number(k)]?.killed) return false;
  const data = structuredClone(s.data);
  delete data.routes[Number(k)].killed;
  run('UPDATE campaign_steps SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(data), s.id, B());
  taste.withdraw(gateKind.idea, refOf(campaignId, k));
  return true;
}

// Skip a slot (a no, to the taste log) or take it back.
export function skipSlot(campaignId, key, { userId = null, reason = '' } = {}) {
  const c = get(campaignId);
  const i = SLOTS.findIndex(s => s.key === key);
  if (!c || i < 0) throw new Error('There is no such channel.');
  if (c.skipped[key]) return null;
  const msg = steps(campaignId).channels?.data?.slots?.[key]?.message || '';
  run('UPDATE campaigns SET skipped = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify({ ...c.skipped, [key]: { by: userId, at: new Date().toISOString() } }), c.id, B());
  return taste.record({ kind: 'campaign_slot', refId: refOf(c.id, i), verdict: 'no', reason, userId, what: `${SLOTS[i].label}${msg ? `: ${msg}` : ''}` });
}
export function unskipSlot(campaignId, key) {
  const c = get(campaignId);
  const i = SLOTS.findIndex(s => s.key === key);
  if (!c?.skipped[key]) return false;
  const { [key]: gone, ...rest } = c.skipped;
  run('UPDATE campaigns SET skipped = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify(rest), c.id, B());
  taste.withdraw('campaign_slot', refOf(c.id, i));
  return true;
}

// ---------------------------------------------------------------- what was made from it
// Why a slot cannot be made now, or null: the plan of the channels is approved first, and a skipped slot is not made.
export function cannotMake(c, key, st = steps(c.id)) {
  if (!c || !slotOf(key)) return 'There is no such channel.';
  if (c.archived_at) return 'This campaign is archived.';
  if (!isApproved(st.channels)) return 'Approve the channels first (step 7).';
  if (c.skipped[key]) return 'This channel is skipped.';
  return null;
}
export function recordMade(campaignId, slot, kind, id) {
  const c = get(campaignId);
  run('UPDATE campaigns SET made = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?', JSON.stringify([...c.made, { slot, kind, id: Number(id), at: new Date().toISOString() }]), c.id, B());
}
// The words a slot's Make it starts from: the slot's message, else the campaign line, else the brief's message.
export function wordsFor(st, key) {
  const slot = st.channels?.data?.slots?.[key] || {};
  const route = chosenRoute(st);
  return { message: slot.message || route?.line || st.brief?.data?.message || '', line: (key === 'merch' && slot.line) || route?.line || slot.message || '',
    format: slot.format || '', product: slot.product || prompts.MERCH[0] };
}
// The made things, as the page shows them: a piece (its title and state), a drop (its reservations) or a remix set.
export function madeOf(c) {
  return c.made.map(m => {
    if (m.kind === 'drop') { const d = one(`SELECT d.*, (SELECT COUNT(*) FROM reservations r WHERE r.drop_id = d.id AND r.brand_id = d.brand_id) AS n FROM drops d WHERE d.id = ? AND d.brand_id = ?`, m.id, B()); return d ? { ...m, drop: d } : null; }
    if (m.kind === 'remix') { const r = one('SELECT id, radar_item_id, status FROM remix_sets WHERE id = ? AND brand_id = ?', m.id, B()); return r ? { ...m, remix: r } : null; }
    const p = production.get(m.id);
    return p ? { ...m, piece: p, posted: isPosted(p.id) } : null;
  }).filter(Boolean);
}
export const dropsOf = id => drops.ofCampaign(id);
export const PARTS = prompts.PARTS;
export const KPIS = prompts.kpis;
