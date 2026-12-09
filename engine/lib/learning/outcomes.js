// What happened after a pick, as ledger events the learning jobs read: the result checkpoints (24h/48h/7d against the
// account's rolling median, owned by lib/checkpoints.js, which records outcome/checkpoint itself), the daily follower
// count, and a pick that was never posted (ignore/abandoned). Each is written once: the dedupe keys make a rerun harmless.
import { pulledDays } from '../followers.js';
import { B } from '../brand-context.js';
import * as ledger from '../ledger.js';
import * as cp from '../checkpoints.js';
import { eventsAll } from './store.js';

export const MIN_POSTS = 5;          // a median on fewer earlier posts judges nothing (checkpoints.js keeps 3 for its own view)
export const ABANDON_DAYS = 3;
const DAY = 864e5;
const day = t => new Date(t).toISOString().slice(0, 10);

// A checkpoint row (result_checkpoints) that may score a prediction.
export const scorable = r => r?.ratio != null && Number(r.median_n) >= MIN_POSTS;

// The checkpoints that are due, through lib/checkpoints.js. Returns how many it added.
export const checkpoints = (now = Date.now()) => cp.capture({ now: new Date(now).getTime() });

// outcome/followers: one per account and day of the last 14 days, from the TikTok account days.
export function followers(now = Date.now()) {
  let added = 0;
  const since = day(new Date(now).getTime() - 14 * DAY);
  // the pulled days through the one followers reader (lib/followers.js, M4); the events keep their key and payload
  for (const r of pulledDays(B(), { from: since, to: day(now), order: true })) {
    if (r.followers == null) continue;
    const id = ledger.record({ vetto: true }, { kind: 'outcome', action: 'followers', subject: { type: 'account', id: r.account_ref },
      dedupeKey: `followers:${r.account_ref}:${r.day}`, payload: { day: r.day, account_ref: r.account_ref, followers: r.followers, gained: r.followers_gained } });
    if (id) added++;
  }
  return added;
}

// ignore/abandoned: a pick of the last 30 days whose chosen piece was not posted within ABANDON_DAYS.
export function abandoned(now = Date.now()) {
  const t = new Date(now).getTime();
  let added = 0;
  for (const pick of eventsAll({ kind: 'decide', action: 'pick', since: new Date(t - 30 * DAY) })) {
    const pid = pick.payload?.production_id ?? pick.payload?.shown?.find(s => s.key === pick.payload?.chosen)?.production_id;
    if (pid == null || t - Date.parse(pick.at) < ABANDON_DAYS * DAY) continue;
    if (ledger.count({ kind: 'outcome', action: 'posted', subjectType: 'production', subjectId: pid })) continue;
    const id = ledger.record({ vetto: true }, { kind: 'ignore', action: 'abandoned', subject: { type: pick.subject_type, id: pick.subject_id }, parent: pick.id,
      dedupeKey: `abandoned:${pick.id}`, payload: { chosen: pick.payload.chosen, production_id: pid, days: ABANDON_DAYS } });
    if (id) added++;
  }
  return added;
}
