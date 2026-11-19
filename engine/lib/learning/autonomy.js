// The autonomy ladder. L0: Vetto suggests. L1: Vetto pre-selects its top pick for a person to confirm. L2: Vetto picks
// and sends an inbox draft through the injected send (the publishing port; never a TikTok post). The gate is read from
// the ledger over the last 14 days of the team's own picks: how often Vetto's top was the pick, and how often the picked
// piece went out (sent or posted) unchanged. A passing gate only proposes the next level (an admin's yes moves it, see
// store.APPLY.autonomy); a failing gate drops one level by itself and records the drop.
import * as ledger from '../ledger.js';
import * as store from './store.js';
import { predictionFor } from './predict.js';

export const WINDOW_DAYS = 14, TOP_MATCH = 0.70, UNCHANGED = 0.50, MIN_SETS = 10;
export const LEVELS = ['L0', 'L1', 'L2'];
const DAY = 864e5;
const pct = x => `${Math.round(x * 100)}%`;
const after = (list, at) => list.filter(e => e.at >= at);

export const level = () => (LEVELS.includes(store.setting('autonomy_level')) ? store.setting('autonomy_level') : 'L0');
const rank = l => LEVELS.indexOf(l);

// The production a pick chose: the pick's production_id, else the chosen option's piece.
function chosenProduction(pick, pred) {
  if (pick.payload.production_id != null) return Number(pick.payload.production_id);
  const o = (pred.payload.options || []).find(x => String(x.key) === String(pick.payload.chosen));
  return o?.piece?.type === 'production' ? Number(o.piece.id) : null;
}

// {sets, topMatch, drafts, unchanged, passes, reason}. sets: the team's picks of predicted sets in the window (Vetto's
// own L2 picks prove nothing and are left out). drafts: the picked pieces later sent or posted. unchanged: of those, the
// share with no edit by a person after the pick and no caption change at posting (null with no drafts).
export function gate(now = Date.now()) {
  const since = new Date(now - WINDOW_DAYS * DAY);
  let sets = 0, matched = 0, drafts = 0, kept = 0;
  for (const pick of store.eventsAll({ kind: 'decide', action: 'pick', since })) {
    if (pick.actor_type === 'vetto' || pick.payload?.autonomy || Date.parse(pick.at) > now) continue;
    const pred = ledger.events({ kind: 'predict', action: 'rank', subjectType: pick.subject_type, subjectId: pick.subject_id, limit: 1 })[0];
    if (!pred) continue;
    sets++;
    if (String(pred.payload.top) === String(pick.payload.chosen)) matched++;
    const pid = chosenProduction(pick, pred);
    if (pid == null) continue;
    const on = type => ({ subjectType: type, subjectId: pid });
    const out = [...after(ledger.events({ kind: 'decide', action: 'send', ...on('production') }), pick.at),
      ...after(ledger.events({ kind: 'outcome', action: 'posted', ...on('production') }), pick.at)];
    if (!out.length) continue;
    drafts++;
    const edits = ['carousel', 'static', 'production'].flatMap(t => after(ledger.events({ kind: 'change', ...on(t) }), pick.at)).filter(e => e.actor_type !== 'vetto');
    const caption = out.some(e => e.kind === 'outcome' && e.payload?.caption_changed === true);
    if (!edits.length && !caption) kept++;
  }
  const topMatch = sets ? matched / sets : null;
  const unchanged = drafts ? kept / drafts : null;
  const reason = sets < MIN_SETS ? `${sets} of ${MIN_SETS} sets picked in ${WINDOW_DAYS} days`
    : topMatch < TOP_MATCH ? `top pick matched ${pct(topMatch)} (needs ${pct(TOP_MATCH)})`
      : unchanged === null ? 'no picked piece sent yet'
        : unchanged < UNCHANGED ? `${pct(unchanged)} went out unchanged (needs ${pct(UNCHANGED)})` : 'the gate passes';
  return { sets, topMatch, drafts, unchanged, passes: reason === 'the gate passes', reason };
}

const isoWeek = t => {   // ISO 8601 week of the UTC day: the week's Thursday decides the year
  const d = new Date(t); d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const y = d.getUTCFullYear();
  return `${y}-W${String(Math.ceil(((d - Date.UTC(y, 0, 1)) / DAY + 1) / 7)).padStart(2, '0')}`;
};

// One nightly turn: {level, gate, proposed, dropped, line}. Up only by proposal (once a week per level); down one level
// when the gate fails, once a day.
export function step(now = Date.now()) {
  const g = gate(now);
  const from = level();
  if (g.passes && rank(from) < LEVELS.length - 1) {
    const next = LEVELS[rank(from) + 1];
    const proposed = Boolean(store.addProposal({ kind: 'autonomy', title: `Move to ${next}`, ref: next, evidence: g,
      body: `Vetto's top pick matched ${pct(g.topMatch)} of ${g.sets} sets and ${pct(g.unchanged)} went out unchanged.`,
      dedupeKey: `autonomy:${next}:${isoWeek(now)}` }));
    return { level: from, gate: g, proposed, dropped: false, line: `Autonomy: ${from}. The gate passes; moving to ${next} waits for your yes.` };
  }
  if (!g.passes && rank(from) > 0) {
    const to = LEVELS[rank(from) - 1];
    const id = ledger.record({ vetto: true }, { kind: 'decide', action: 'change', subject: { type: 'autonomy', id: 'level' }, at: new Date(now).toISOString(),
      payload: { what: 'autonomy_level', from, to, reason: g.reason }, dedupeKey: `autonomy:drop:${new Date(now).toISOString().slice(0, 10)}` });
    if (id) {
      store.setSetting('autonomy_level', to);
      return { level: to, gate: g, proposed: false, dropped: true, line: `Autonomy dropped from ${from} to ${to}: ${g.reason}.` };
    }
  }
  return { level: level(), gate: g, proposed: false, dropped: false, line: `Autonomy: ${level()}. ${g.reason[0].toUpperCase()}${g.reason.slice(1)}.` };
}

// The option key to pre-select for a person to confirm (L1 and up, learning on), or null.
export function preselect(set) {
  if (!store.learningOn() || rank(level()) < 1) return null;
  const p = predictionFor(set)?.payload;
  const top = (p?.options || []).find(o => String(o.key) === String(p.top));
  return top && !top.blocked ? p.top : null;
}

// L2 only: picks Vetto's top for the set (recorded as Vetto's pick) and sends the piece once through send(piece), which
// only makes an inbox draft. -> {picked, sent}, or null (below L2, learning off, no prediction, already picked, top
// blocked or without a piece).
export async function autoPick(set, { send }) {
  if (!store.learningOn() || level() !== 'L2' || typeof send !== 'function') return null;
  const p = predictionFor(set)?.payload;
  const options = p?.options || [];
  const top = options.find(o => String(o.key) === String(p?.top));
  if (!top || top.blocked || !top.piece) return null;
  if (ledger.count({ kind: 'decide', action: 'pick', subjectType: String(set.type), subjectId: String(set.id) })) return null;
  const shown = options.map(o => o.key);
  const id = ledger.record({ vetto: true }, { kind: 'decide', action: 'pick', subject: set, dedupeKey: `autopick:${set.type}:${set.id}`,
    payload: { chosen: top.key, shown, losers: shown.filter(k => String(k) !== String(top.key)), autonomy: 'L2',
      ...(top.piece.type === 'production' ? { production_id: Number(top.piece.id) } : {}) } });
  if (!id) return null;
  let sent = false;
  try { sent = Boolean(await send(top.piece)); } catch { sent = false; }
  return { picked: top.key, sent };
}
