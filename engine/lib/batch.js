// Batches: more pieces a day with fewer clicks (6 Oct 2026, the goal is 5-10 pieces a day). Each batch shows its total
// first and needs a click; the team can stop it.
// - Generate the ticked drafts: every generate draft whose shot list is written and passes its checks can be ticked on
//   /productions. The approver approves the total with their own login, then they start one after another (Hypit builds one at a
//   time), each through production.startGenerate. Each is checked against the monthly cap before it starts: the first
//   that would pass it waits there, says so, and the ones behind it wait too.
//   The queue lives in memory. A draft waiting in it is marked on its row (queue_note), so a restart can say what was
//   not started instead of starting it by itself. A build already started is picked up by production.recover.
// - Adapt the ticked saves, part by part: the same directions for every part (lib/parts.js) for several Radar saves.
//   Each save gets them as a chat message and Claude answers with a plan (lib/adapt.js), at most ADAPT_AT_ONCE at a
//   time, so Claude's rate limits are respected. A save whose parts are not read yet is read first.
import { one, all, run, json, addColumn } from './db.js';
import { B, withBrand } from './brand-context.js';
import * as production from './production.js';
import * as adapt from './adapt.js';
import * as parts from './parts.js';

const log = (...a) => console.log('[batch]', ...a);
const round = x => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- generate the ticked drafts
addColumn('productions', 'queue_note', 'TEXT');
const QUEUED = 'queued';
export const RESTARTED = 'It was in the generate queue and was not started: the app restarted. Tick it again.';

// Why a production cannot go into the queue, or null.
export function notReady(p) {
  if (!p || p.kind !== 'generate') return 'only a draft with a shot list is generated';
  if (p.status !== 'draft') return p.status === 'done' ? 'it is already made' : p.status === 'running' ? 'it is already being made' : 'it is not a draft';
  if (p.script_status !== 'done') return 'its shot list is not written';
  const { blocking } = production.checks(p);
  if (blocking.length) return `fix the shot list first: ${blocking.join('; ')}`;
  return null;
}
export const costOf = p => production.estimate(json(p.script, null), { voice: p.voice_id, model: p.video_model }).usd;
// The two steps of a generated video (lib/production.js, 1.5): the pictures, paid when it starts, and the clips (with
// the voice), paid only after a yes on its pictures. They add up to costOf.
export function stepsOf(p) {
  const e = production.estimate(json(p.script, null), { voice: p.voice_id, model: p.video_model });
  const pictures = round(e.images * production.RATES.image);
  return { pictures, clips: round(e.usd - pictures) };
}

// One queue for the machine (Hypit builds one at a time, one Cloudflare account pays): each job carries its brand, is
// made inside it, and a brand sees and clears only its own.
const queue = [];
let draining = null;
const inQueue = id => queue.some(j => j.id === Number(id) && ['waiting', 'held', 'running'].includes(j.state));
const mine = () => { const b = B(); return queue.filter(j => j.brand === b); };
export const jobs = () => mine().map(j => ({ ...j }));
export const active = () => mine().some(j => j.state === 'waiting' || j.state === 'running');

// The drafts that can be ticked, the oldest first, so the ones waiting longest go first.
export const readyDrafts = () => all(`SELECT * FROM productions WHERE brand_id = ? AND kind = 'generate' AND status = 'draft' AND script_status = 'done' ORDER BY id`, B())
  .filter(p => !notReady(p) && !inQueue(p.id));

// The total for the ticked drafts, in the order given, and how many of them fit under this month's cap in that order.
export function generateTotal(ids) {
  const list = [...new Set(ids.map(Number))].map(id => production.get(id)).filter(p => p && !notReady(p));
  const usd = round(list.reduce((a, p) => a + costOf(p), 0));
  const spent = production.monthSpent();
  const cap = production.MONTHLY_CAP_USD;
  let room = cap - spent;
  let fit = 0;
  for (const p of list) { if (costOf(p) > room + 1e-9) break; room -= costOf(p); fit++; }
  return { list, count: list.length, usd, spent, cap, fit };
}

// Adds the ticked drafts to the queue, in the order given, and starts it when it is idle. Returns what was added and
// what was left out, with why.
export function enqueue(ids, userId) {
  const added = [];
  const skipped = [];
  for (const id of [...new Set(ids.map(Number))]) {
    const p = production.get(id);
    const why = inQueue(id) ? 'it is already in the queue' : notReady(p);
    if (why) { skipped.push({ id, why }); continue; }
    queue.push({ id, brand: B(), by: userId, state: 'waiting', note: '', title: p.title || `Production #${id}`, usd: costOf(p) });
    run('UPDATE productions SET queue_note = ? WHERE id = ? AND brand_id = ?', QUEUED, id, B());
    added.push(id);
  }
  // One that waited for the cap is checked again: the cap may have been raised.
  for (const j of queue) if (j.state === 'held') { j.state = 'waiting'; j.note = ''; }
  if (added.length || queue.some(j => j.state === 'waiting')) drain();
  return { added, skipped };
}

// The ones not started yet leave the queue. One being made goes on.
export function clearWaiting() {
  const own = mine();
  const gone = own.filter(j => j.state === 'waiting' || j.state === 'held');
  for (const j of gone) run('UPDATE productions SET queue_note = NULL WHERE id = ? AND brand_id = ?', j.id, B());
  for (let i = queue.length - 1; i >= 0; i--) if (gone.includes(queue[i]) || (own.includes(queue[i]) && ['done', 'pictures', 'failed', 'skipped'].includes(queue[i].state))) queue.splice(i, 1);
  return gone.length;
}

export function drain() {
  if (!draining) draining = next().finally(() => { draining = null; });
  return draining;
}
export const idle = () => draining || Promise.resolve();

async function next() {
  for (;;) {
    const j = queue.find(x => x.state === 'waiting');
    if (!j) return;
    if (await withBrand(j.brand, () => step(j)) === 'held') return;
  }
}

// One job of the queue, inside its own brand. 'held' when it waits for the cap (the queue stops there).
async function step(j) {
  const p = production.get(j.id);
  const why = notReady(p);
  if (why) { Object.assign(j, { state: 'skipped', note: `Not started: ${why}.` }); run('UPDATE productions SET queue_note = NULL WHERE id = ? AND brand_id = ?', j.id, B()); return; }
  const usd = costOf(p);
  const spent = production.monthSpent();
  if (spent + usd > production.MONTHLY_CAP_USD + 1e-9) {
    const note = `Waits: it needs about $${usd.toFixed(2)} and this month is at $${spent.toFixed(2)} of the $${production.MONTHLY_CAP_USD} cap.`;
    Object.assign(j, { state: 'held', note, usd });
    run('UPDATE productions SET queue_note = ? WHERE id = ? AND brand_id = ?', note, j.id, B());
    for (const behind of queue.filter(x => x.state === 'waiting')) behind.note = `Waits behind #${j.id}.`;
    return 'held';
  }
  Object.assign(j, { state: 'running', note: '', usd });
  run('UPDATE productions SET queue_note = NULL WHERE id = ? AND brand_id = ?', j.id, B());
  try {
    await production.startGenerate(j.id, j.by);
    const after = production.get(j.id);
    // In two steps, a video stops at its pictures and waits for a yes (lib/production.js 1.5): its part of the queue is done.
    Object.assign(j, after?.status === 'done' ? { state: 'done', note: '' }
      : after?.status === 'pictures' ? { state: 'pictures', note: 'Its pictures wait for a yes: the clips are paid only after it.' }
      : { state: 'failed', note: after?.error || 'It did not finish.' });
  } catch (e) {
    log(j.id, e.message);
    Object.assign(j, { state: 'failed', note: e.message });
  }
}

// After a restart: the drafts that waited in the queue are marked, never started by themselves.
export function recover() {
  queue.length = 0;
  run(`UPDATE productions SET queue_note = NULL WHERE queue_note IS NOT NULL AND status != 'draft' /* every brand */`);
  return Number(run(`UPDATE productions SET queue_note = ? WHERE queue_note IS NOT NULL AND status = 'draft' /* every brand */`, RESTARTED).changes);
}
// A note left by a restart goes once the draft is ticked again or made.
export const noteOf = p => (p?.queue_note && p.queue_note !== QUEUED && !inQueue(p.id) ? p.queue_note : '');

// ---------------------------------------------------------------- adapt the ticked saves, part by part
// One chat answer per save (adapt_chat in the generation log), and one more call when its parts are not read yet.
export const ADAPT_USD = parts.PLAN_USD;
export const ADAPT_AT_ONCE = 2;
export const ADAPT_MAX = 20;
const analysed = i => json(i.analysis, null)?.format_name !== undefined;
// A save that is analysed and has nothing adapted yet: no plan saved, no chat started, nothing being read or answered.
// An archived save (lib/radar-archive.js) is put away: it is not to adapt until it is restored.
const chatted = () => new Set(all('SELECT DISTINCT radar_item_id AS id FROM adapt_messages WHERE brand_id = ?', B()).map(r => r.id));
export const canAdapt = (i, asked = chatted()) => Boolean(i) && i.signal !== 'study' && i.status !== 'archived' && i.analysis_status !== 'pending' && analysed(i)
  && !adapt.deepOf(json(i.analysis, null)).length && !asked.has(i.id) && i.chat_status !== 'pending' && i.parts_status !== 'pending';
export const adaptable = (items = all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal != 'study' AND status != 'archived' ORDER BY id DESC LIMIT 200`, B())) => {
  const asked = chatted();
  return items.filter(i => canAdapt(i, asked));
};
export const adaptCostOf = i => round(ADAPT_USD + (adapt.readingOf(i) ? 0 : parts.READ_USD));
export const adaptTotal = items => ({ count: items.length, usd: round(items.reduce((t, i) => t + adaptCostOf(i), 0)) });
export const adaptLine = items => `${items.length} save${items.length === 1 ? '' : 's'}, about $${adaptTotal(items).usd.toFixed(2)} in all`;

// Claude's turns: at most ADAPT_AT_ONCE saves are answered at a time, whatever starts them.
let busy = 0;
const turns = [];
const take = () => new Promise(resolve => { if (busy < ADAPT_AT_ONCE) { busy++; resolve(); } else turns.push(resolve); });
const give = () => { const t = turns.shift(); if (t) t(); else busy--; };
// A save without its parts is read first, then asked; then the chat answers.
const defaultRunner = async (id, userId, d) => {
  if (!adapt.readingOf(one('SELECT analysis FROM radar_items WHERE id = ? AND brand_id = ?', id, B()))) {
    await adapt.readParts(id);
    adapt.sayDirections(id, userId, d);
  }
  await adapt.answer(id);
};
let writeSet = defaultRunner;
export const setAdaptRunner = fn => { writeSet = fn || defaultRunner; };

// Gives each save the directions (or starts reading its parts), then answers them in turn. Returns the ones started,
// the ones refused with why, and the promise of the work.
export function startAdapt(ids, userId, d) {
  const started = [];
  const refused = [];
  const asked = chatted();
  for (const id of [...new Set(ids.map(Number))].slice(0, ADAPT_MAX)) {
    try {
      const i = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
      if (!canAdapt(i, asked)) throw new Error('it is not ready to adapt, or it is adapted already');
      if (adapt.readingOf(i)) adapt.sayDirections(id, userId, d); else adapt.startRead(id);
      started.push(id);
    } catch (e) { refused.push({ id, why: e.message }); }
  }
  const done = Promise.all(started.map(id => take().then(() => writeSet(id, userId, d)).catch(e => log('adapt', id, e.message)).finally(give)));
  return { started, refused, done };
}
