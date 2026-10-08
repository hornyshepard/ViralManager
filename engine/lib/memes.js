// The daily meme batch of the Meme account (PLAN-CONTURI, 8 Oct 2026). Dumitru, 8 Oct: the meme line has its own budget,
// $40 a month; Alina starts the batch herself, with the cost shown on every batch; the yes between the pictures and the
// clips (#85) stays.
// 1. Start: Vetto writes N food memes in one Claude call (lib/prompts/production.js writeMemes) and makes only their
//    pictures (lib/production.js startGenerate, the first of the two steps). N starts at the account's posts a day.
// 2. The cost is said before anything is spent: the pictures, the writing, the clips that would follow, and the month on
//    the meme budget ("$12.40 of $40 this month"), from what was really spent (lib/spend.js, the meme line). A batch that
//    would pass the budget does not start and says how many memes fit in what is left. Every meme's clip is held in the
//    budget from the start, so a picture is never paid for a meme whose clip the month could not pay.
// 3. Use / Skip on each picture, then one yes: clips only for the ones marked Use (lib/production.js approveClips). Skip
//    pays nothing more and gives its clip's money back to the budget.
// 4. Each meme is made for the account from the start (lib/social-accounts.js setPiece), so when it is finished it waits
//    in that account's queue on To post. It is generated (AI-made), so posting it asks for the AI label.
// The look is native: branding "human" (no FeedMe colours, codes or end clip) and TikTok's own text, or the look the
// account starts from (vetto-flow's account settings, when set). Nothing is paid twice: a meme that failed is tried again
// through the same two steps, which keep every picture and clip already paid (lib/production.js stepPlan).
import { db, one, all, run, json, brandText, addColumn } from './db.js';
import { modes } from './config.js';
import * as production from './production.js';
import * as spend from './spend.js';
import * as social from './social-accounts.js';
import * as trace from './trace.js';
import { isLook } from './text-looks.js';
import { writeMemes, MEME_SECONDS, MEMES_MAX } from './prompts/production.js';

// A batch: how many memes were asked for, its state while it is written and started, what it holds in the budget until
// its memes hold their own share, and what its writing really cost (the generation log, lib/trace.js).
// status: 'writing' (Claude), 'starting' (the pictures are being made, one meme after the other), 'made' (every meme
// is on its way and carries its own state), 'error' (nothing was made: the reason is in `error`).
db.exec(`CREATE TABLE IF NOT EXISTS meme_batches (
  id INTEGER PRIMARY KEY, account_id INTEGER, n INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'writing', stage TEXT, error TEXT,
  held_usd REAL NOT NULL DEFAULT 0, write_usd REAL, shown_usd REAL, generations TEXT, created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, approved_at TEXT DEFAULT CURRENT_TIMESTAMP, chosen_by INTEGER, chosen_at TEXT
)`);
addColumn('meme_batches', 'finished_at', 'TEXT');
const log = (...a) => console.log('[memes]', ...a);

export const SECONDS = MEME_SECONDS;
export const MAX = MEMES_MAX;
export const DEFAULT_N = 3;
const r2 = x => Math.round(x * 100) / 100;
export const usd = x => `$${(Math.round(Number(x || 0) * 100) / 100).toFixed(2)}`;

// ---------------------------------------------------------------- money
// One meme: its picture (one Nano Banana Pro first frame) and its clip (MEME_SECONDS of Seedance 2.0 Mini), at the
// published rates (lib/production.js RATES), as its shot list bills them.
export const pictureUsd = () => r2(production.RATES.image);
export const clipUsd = () => r2(SECONDS * production.RATES.second);
// The writing: one Claude call for the batch. Before the first one it is an estimate per meme; after, the average that the
// generation log recorded for the last batches, per meme written.
const WRITE_PER_MEME = 0.035;
const WRITE_BASE = 0.02;
export function writeEstimate(n) {
  const r = one(`SELECT SUM(cost_usd) AS usd, SUM(items) AS items FROM (SELECT cost_usd, items FROM generations
    WHERE task = 'memes' AND cost_usd IS NOT NULL AND items > 0 ORDER BY id DESC LIMIT 10)`);
  if (r?.items) return r2(Math.max(0.01, (r.usd / r.items) * n));
  // Claude in demo mode writes for free.
  if (modes.claude === 'demo') return 0;
  return r2(WRITE_BASE + WRITE_PER_MEME * n);
}
// What a batch of n costs, said before it starts: now (the pictures and the writing) and after the yes (the clips, at most).
export function costs(n) {
  const k = Math.min(MAX, Math.max(1, Number(n) || DEFAULT_N));
  const pictures = r2(k * pictureUsd());
  const clips = r2(k * clipUsd());
  const writing = writeEstimate(k);
  return { n: k, picture: pictureUsd(), clip: clipUsd(), pictures, clips, writing, now: r2(pictures + writing), total: r2(pictures + clips + writing) };
}

// This month on the meme budget (lib/spend.js, the meme line): { total, charged, reserved, cap, left }.
export const budget = () => spend.month({ line: 'meme' });
export const budgetText = (b = budget()) => `${usd(b.total)} of ${usd(b.cap).replace(/\.00$/, '')} this month`;
// How many memes, with their clips, fit in what is left.
export function fitIn(left = budget().left) {
  for (let k = MAX; k >= 1; k--) if (costs(k).total <= left + 1e-9) return k;
  return 0;
}

// The meme line's own spend, on top of its pieces' (lib/spend.js): the writing (what the generation log recorded, paid
// even when the answer was not usable) and what a batch holds while it is written and started.
spend.countAlso(() => {
  const w = one(`SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM generations WHERE task = 'memes' AND created_at >= datetime('now', 'start of month')`);
  const h = one(`SELECT COALESCE(SUM(held_usd), 0) AS usd FROM meme_batches WHERE status IN ('writing', 'starting')`);
  return { made: w.usd, charged: 0, reserved: h.usd };
}, { line: 'meme' });

// A batch that was being written or started when the app stopped: what was not started yet is let go (its hold too).
// The memes already started are picked up by lib/production.js recover; a meme that was written but not started yet
// waits on the page, with "Make its picture".
run(`UPDATE meme_batches SET held_usd = 0, status = CASE WHEN status = 'writing' THEN 'error' ELSE 'made' END,
  error = CASE WHEN status = 'writing' THEN 'Interrupted by a restart while the memes were being written. Nothing was paid for pictures.' ELSE error END, stage = NULL
  WHERE status IN ('writing', 'starting')`);

// ---------------------------------------------------------------- the account
// The Meme account: its App Store campaign code is "meme" (scripts/add-test-accounts.js), or its plan starts from the meme
// starter (vetto-flow's account plans). The name is provisional, so it is not used.
export const isMemeAccount = a => Boolean(a) && !a.archived_at && (a.ct === 'meme' || json(a.plan, {})?.starter === 'meme');
export const accounts = () => social.list().filter(isMemeAccount);
export function accountFor(id = null) {
  if (id) {
    const a = social.get(id);
    return isMemeAccount(a) ? a : null;
  }
  return accounts()[0] || null;
}
// How many memes a day: the account's posts a day, else 3.
export const perDay = a => Math.min(MAX, Math.max(1, Number(a?.daily_target) || DEFAULT_N));
// The look a meme is drawn in: the one the account starts from, else TikTok's own (branding "human" picks it).
const lookOf = a => { const l = json(a?.defaults, {})?.look; return isLook(l) ? String(l) : null; };

// ---------------------------------------------------------------- batches and their memes
export const get = id => one('SELECT * FROM meme_batches WHERE id = ?', Number(id)) || null;
export const piecesOf = b => (b ? all('SELECT * FROM productions WHERE meme_batch_id = ? ORDER BY id', b.id) : []);
export const isMeme = p => Boolean(p?.meme_batch_id);
const busyStates = ['writing', 'starting'];
// A meme's state on the page: 'draft' (written, picture not made yet), 'making' (its picture or its clip is being made),
// 'choose' (its picture waits for Use / Skip), 'queued' (Use was chosen, its clip waits its turn), 'done', 'skipped',
// 'error'.
export function stateOf(p) {
  if (['running', 'writing'].includes(p.status)) return 'making';
  if (p.status === 'pictures') return p.meme_choice === 'use' ? (queued.has(p.id) ? 'queued' : 'use-later') : 'choose';
  return ['draft', 'done', 'skipped', 'error'].includes(p.status) ? p.status : 'error';
}
// The latest batch of the account, with its memes and counts.
export function latest(accountId) {
  const b = one('SELECT * FROM meme_batches WHERE account_id = ? ORDER BY id DESC LIMIT 1', Number(accountId)) || null;
  return b ? withPieces(b) : null;
}
function withPieces(b) {
  const pieces = piecesOf(b).map(p => ({ ...p, state: stateOf(p) }));
  const count = s => pieces.filter(p => p.state === s).length;
  return { ...b, pieces, counts: { draft: count('draft'), making: count('making'), choose: count('choose'), queued: count('queued') + count('use-later'), done: count('done'), skipped: count('skipped'), error: count('error') } };
}
export const busy = b => Boolean(b) && (busyStates.includes(b.status) || b.counts.making > 0 || queued.size > 0 && b.pieces.some(p => queued.has(p.id)));
// A batch is open while something in it still needs the team or is being made: a new one starts after it.
export const open = b => Boolean(b) && (busy(b) || b.counts.choose > 0);
const activeBatch = () => one(`SELECT id FROM meme_batches WHERE status IN ('writing', 'starting') LIMIT 1`);
// Memes made today on an account, for "2 of 3 today": the ones kept (done or being made after a Use).
export const madeToday = accountId => one(`SELECT COUNT(*) AS n FROM productions WHERE meme_batch_id IS NOT NULL AND account_id = ?
  AND (status = 'done' OR meme_choice = 'use') AND date(created_at, 'localtime') = date('now', 'localtime')`, Number(accountId)).n;

// Everything the page and a card need for one account: the account, the default N, the cost of the next batch, the
// budget, how many fit, the latest batch and whether a new one can start (and why not).
export function today(accountId = null) {
  const account = accountFor(accountId);
  const b = budget();
  if (!account) return { account: null, budget: b, why: 'There is no meme account yet: an account with the campaign code "meme" (To post → Accounts).' };
  // The batch starts at what is left of today's pace (3 a day, 2 made: 1), or a whole day's pace once it is met.
  const made = madeToday(account.id);
  const pace = perDay(account);
  const n = made > 0 && made < pace ? pace - made : pace;
  const batch = latest(account.id);
  const fits = fitIn(b.left);
  const ready = production.readiness();
  const why = !ready.generate ? `Generation is not set up on this machine: ${ready.missing.join(', ')}.`
    : activeBatch() ? 'A batch is being written or started now.'
    : open(batch) ? 'Today\'s batch still has pictures to choose or clips being made.'
    : !fits ? `Nothing fits in the meme budget this month: ${budgetText(b)}.` : null;
  return { account, n, pace, costs: costs(Math.min(n, fits || n)), wanted: costs(n), budget: b, fits, batch, canStart: !why, why, made };
}

// ---------------------------------------------------------------- 1. start
// The memes already made for the account (their words), and the team's choices on them, for the next batch's prompt.
function history(accountId) {
  const rows = all(`SELECT script, meme_choice, status FROM productions WHERE meme_batch_id IS NOT NULL AND account_id = ? ORDER BY id DESC LIMIT 40`, Number(accountId));
  const words = p => (json(p.script, null)?.beats || []).map(b => b.text).join(' / ');
  return { made: rows.map(words).filter(Boolean),
    used: rows.filter(p => p.meme_choice === 'use').map(words).filter(Boolean),
    skipped: rows.filter(p => p.meme_choice === 'skip').map(words).filter(Boolean) };
}

// One job at a time on the meme line: a batch's writing and pictures, the clips after a yes, a meme tried again. Hypit
// runs one build after the other anyway, and the page shows the memes advance one by one.
let chain = Promise.resolve();
const enqueue = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
// Settles once every job on the meme line so far is finished (for tests and a careful shutdown).
export const idle = () => chain;
const queued = new Set();
let writer = writeMemes;
// Tests hand in their own writer (the Claude call), to count it.
export const setWriter = fn => { writer = fn || writeMemes; };

// Checks everything, holds the batch's whole cost in the meme budget and starts it. `shown` is the cost now that the page
// showed on the button: when the cost has changed since, nothing starts. Returns { id, done }.
export function start(accountId, { n = null, userId = null, shown = null } = {}) {
  const account = accountFor(accountId);
  if (!account) throw new Error(accountId ? 'That is not a meme account: its campaign code is not "meme".' : 'There is no meme account yet: an account with the campaign code "meme" (To post → Accounts).');
  const t = today(account.id);
  const k = Math.min(MAX, Math.max(1, Number(n) || t.n));
  const ready = production.readiness();
  if (!ready.generate) throw new Error(`Generation is not set up on this machine: ${ready.missing.join(', ')}.`);
  if (activeBatch()) throw new Error('A batch is being written or started now. Wait for its pictures.');
  if (open(t.batch)) throw new Error('Today\'s batch still has pictures to choose or clips being made. Finish it first.');
  const c = costs(k);
  const b = budget();
  if (c.total > b.left + 1e-9) {
    const fits = fitIn(b.left);
    throw new Error(`${k} meme${k === 1 ? '' : 's'} with ${k === 1 ? 'its clip' : 'their clips'} would cost about ${usd(c.total)} and the meme budget has ${usd(b.left)} left (${budgetText(b)}). `
      + (fits ? `That is enough for ${fits} meme${fits === 1 ? '' : 's'}: start ${fits}.` : 'Nothing fits this month: the budget starts again on the 1st.'));
  }
  if (shown !== null && shown !== undefined && shown !== '' && Math.abs(Number(shown) - c.now) > 0.005) {
    throw new Error(`The cost changed to ${usd(c.now)} now (it said ${usd(shown)}): look at it again.`);
  }
  const id = Number(run(`INSERT INTO meme_batches (account_id, n, status, stage, held_usd, shown_usd, created_by) VALUES (?, ?, 'writing', ?, ?, ?, ?)`,
    account.id, k, `writing ${k} meme${k === 1 ? '' : 's'}`, c.total, c.now, userId).lastInsertRowid);
  return { id, done: enqueue(() => make(id, account, userId)) };
}

async function make(id, account, userId) {
  const b = get(id);
  let written = [];
  try {
    written = await trace.context({ task: 'memes', ref_id: id }, async () => {
      const out = await writer({ n: b.n, brand: brandText({ look: false }), ...history(account.id) });
      trace.finish({ items: out.length });
      return out;
    });
    const gens = all(`SELECT id, cost_usd FROM generations WHERE task = 'memes' AND ref_id = ?`, id);
    run('UPDATE meme_batches SET write_usd = ?, generations = ? WHERE id = ?', r2(gens.reduce((a, g) => a + (g.cost_usd || 0), 0)), JSON.stringify(gens.map(g => g.id)), id);
    if (!written.length) throw new Error('Claude wrote no meme that can be made. Nothing was paid for pictures.');
  } catch (e) {
    log(id, e.message);
    return run(`UPDATE meme_batches SET status = 'error', stage = NULL, held_usd = 0, error = ? WHERE id = ?`, String(e.message).slice(0, 600), id);
  }
  // The memes, as pieces of the meme line made for the account, each with its shot list ready. What the batch holds is now
  // the pictures and clips of the memes not started yet (the writing is counted from the generation log).
  const each = r2(pictureUsd() + clipUsd());
  const look = lookOf(account);
  const ids = written.map(m => {
    const pid = Number(run(`INSERT INTO productions (kind, title, brief, mascot, duration, auto, branding, end_clip_on, look, script, script_status, status, estimate_usd,
        meme_batch_id, created_by) VALUES ('generate', ?, ?, 0, ?, 1, 'human', 0, ?, ?, 'done', 'draft', ?, ?, ?)`,
    m.title, JSON.stringify({ from: 'meme', title: m.title, hook: m.script.hook, situation: m.situation, format: m.format }), SECONDS, look,
    JSON.stringify({ ...m.script, title: m.title, mode: modes.claude, written_at: new Date().toISOString() }), production.estimate(m.script).usd, id, userId).lastInsertRowid);
    social.setPiece(pid, account.id);
    return pid;
  });
  run(`UPDATE meme_batches SET status = 'starting', stage = ?, held_usd = ? WHERE id = ?`, `making the pictures: 0 of ${ids.length}`, r2(each * ids.length), id);
  for (const [i, pid] of ids.entries()) {
    run('UPDATE meme_batches SET stage = ?, held_usd = ? WHERE id = ?', `making the pictures: ${i + 1} of ${ids.length}`, r2(each * (ids.length - i - 1)), id);
    try {
      await production.startGenerate(pid, userId);
    } catch (e) {
      // Not started (the cap, the shot list, the machine): it waits on the page with its reason, nothing paid for it.
      log(id, pid, e.message);
      run(`UPDATE productions SET error = ? WHERE id = ? AND status = 'draft'`, String(e.message).slice(0, 600), pid);
    }
  }
  run(`UPDATE meme_batches SET status = 'made', stage = NULL, held_usd = 0 WHERE id = ?`, id);
}

// ---------------------------------------------------------------- 3. Use / Skip, then the yes
// What the clips cost for the memes marked Use: what is left to pay for each (a clip already paid is kept).
export const clipCost = p => r2(production.stepPlan(p).usd.clips);
// `choices` is { pieceId: 'use' | 'skip' } for memes whose pictures wait. Skip is final for that meme: no clip, and its
// clip's hold goes back to the budget. Use makes its clip, one after the other. `shown` is the clips' cost the button
// said: when the cost differs now, nothing changes. Returns { used, skipped, usd, done }.
export function choose(batchId, choices = {}, { userId = null, shown = null } = {}) {
  const b = get(batchId);
  if (!b) throw new Error('That batch does not exist.');
  const waiting = piecesOf(b).filter(p => p.status === 'pictures' && p.meme_choice !== 'use');
  const pick = p => String(choices[p.id] ?? choices[String(p.id)] ?? '');
  const use = waiting.filter(p => pick(p) === 'use');
  const skip = waiting.filter(p => pick(p) === 'skip');
  if (!use.length && !skip.length) throw new Error(waiting.length ? 'Pick Use or Skip on a picture first.' : 'No picture is waiting for a choice.');
  const total = r2(use.reduce((a, p) => a + clipCost(p), 0));
  if (shown !== null && shown !== undefined && shown !== '' && Math.abs(Number(shown) - total) > 0.005) {
    throw new Error(`The clips now cost ${usd(total)} (the button said ${usd(shown)}): look at them again.`);
  }
  // The clips of the memes marked Use are held already (their pictures wait), so they fit unless the budget changed under
  // them: checked for all of them at once, before any is started.
  const m = budget();
  const held = r2(use.reduce((a, p) => a + (Number(p.estimate_usd) || 0), 0));
  if (r2(m.total - held) + total > m.cap + 1e-9) throw new Error(`The meme budget has ${usd(Math.max(0, m.cap - m.total + held))} for these clips, and they need ${usd(total)}. Keep fewer.`);
  for (const p of skip) run(`UPDATE productions SET status = 'skipped', meme_choice = 'skip', stage = NULL WHERE id = ? AND status = 'pictures'`, p.id);
  for (const p of use) { run(`UPDATE productions SET meme_choice = 'use' WHERE id = ?`, p.id); queued.add(p.id); }
  run('UPDATE meme_batches SET chosen_by = ?, chosen_at = CURRENT_TIMESTAMP WHERE id = ?', userId, b.id);
  const done = Promise.all(use.map(p => enqueue(async () => {
    try { await production.approveClips(p.id, userId); } catch (e) { log(b.id, p.id, e.message); run('UPDATE productions SET error = ? WHERE id = ?', String(e.message).slice(0, 600), p.id); } finally { queued.delete(p.id); }
  })));
  return { used: use.map(p => p.id), skipped: skip.map(p => p.id), usd: total, done };
}

// ---------------------------------------------------------------- a meme again
// What trying a meme again costs, said on its button: the picture when it is not paid yet, and the clip when Use was
// chosen and the clip is not paid yet. A failed step keeps what came back (lib/production.js stepPlan).
export function retryCost(p) {
  const plan = production.stepPlan(p);
  return r2(plan.usd.pictures + (p.meme_choice === 'use' ? plan.usd.clips : 0));
}
export const canRetry = p => isMeme(p) && (['draft', 'error'].includes(p.status) || (p.status === 'pictures' && p.meme_choice === 'use' && !queued.has(p.id)));
// A meme that failed, or was written but not started, or whose Use waited when the app stopped: the next step again,
// paying only for what did not come back. After its picture, a meme marked Use goes on to its clip.
export function retry(pieceId, { userId = null, shown = null } = {}) {
  const p = production.get(pieceId);
  if (!canRetry(p)) throw new Error('This meme has nothing to try again.');
  const cost = retryCost(p);
  if (shown !== null && shown !== undefined && shown !== '' && Math.abs(Number(shown) - cost) > 0.005) throw new Error(`Trying it again costs ${usd(cost)} now (it said ${usd(shown)}): look again.`);
  if (activeBatch()) throw new Error('A batch is being written or started now. Try it again after.');
  // As at the start: a meme without its picture needs room for its picture and its clip; one waiting for its clip has the
  // clip held already.
  const plan = production.stepPlan(p);
  const needs = p.status === 'pictures' ? 0 : r2(plan.usd.pictures + plan.usd.clips);
  const m = budget();
  if (needs && m.total + needs > m.cap + 1e-9) throw new Error(`This meme needs about ${usd(needs)} with its clip and the meme budget has ${usd(m.left)} left (${budgetText(m)}).`);
  queued.add(p.id);
  const done = enqueue(async () => {
    try {
      if (p.status !== 'pictures') await production.startGenerate(p.id, userId);
      const now = production.get(p.id);
      if (now.status === 'pictures' && now.meme_choice === 'use') await production.approveClips(p.id, userId);
    } catch (e) { log(p.id, e.message); run('UPDATE productions SET error = ? WHERE id = ?', String(e.message).slice(0, 600), p.id); } finally { queued.delete(p.id); }
  });
  return { usd: cost, done };
}
