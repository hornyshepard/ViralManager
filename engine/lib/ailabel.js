// The TikTok AI label (system/CONTENT-BRAIN.md section 4). A draft sent to the TikTok inbox (lib/tiktok.js, Content
// Posting API) cannot carry the label, so a person turns it on in TikTok. Before an AI-made piece goes to the drafts,
// that person may tick "I will turn on TikTok's AI label for this post". The tick is optional (the owner, 5 Oct 2026: the
// team decides, the machine warns): without it the page shows WARNING and the draft still goes. The engine records
// whether it was ticked, who sent it and when, and a send without the tick is an override (lib/overrides.js).
// AI-made is lib/ads.js aiOf: generated footage, a variant of it, a carousel with a slide ticked as AI, or an asset
// uploaded with "Made with AI".
// Two ways out: a finished production from its own page (routes/posting.js), and a sprint variant from its posting kit
// (routes/sprints.js). Either goes to the TikTok account a person picks (lib/tiktok-accounts.js).
import path from 'node:path';
import { brandFileForRead } from './brand-files.js';
import { one, run, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as ledger from './ledger.js';
import { localTime } from './html.js';
import * as production from './production.js';
import * as tiktok from './tiktok.js';
import * as accounts from './tiktok-accounts.js';
import { aiOf } from './ads.js';
import { recordOverride } from './overrides.js';

// ai_label_tick: 1 ticked, 0 sent without the tick, NULL not sent yet (a row ticked before the column existed has
// ai_label_at and a NULL tick: it was ticked, since the tick was required then).
for (const t of ['productions', 'variants']) { addColumn(t, 'ai_label_by', 'INTEGER'); addColumn(t, 'ai_label_at', 'TEXT'); addColumn(t, 'ai_label_tick', 'INTEGER'); }
// A production's own TikTok draft, as a sprint variant has one.
for (const c of ['publish_id', 'publish_status', 'publish_error']) addColumn('productions', c, 'TEXT');

export const TICK = 'I will turn on TikTok\'s AI label for this post';
export const WARNING = 'This looks AI-made: TikTok asks for its AI label on realistic AI content. You decide.';

// A production's parents, for aiOf: a variant follows the piece it was made from.
function parents(p) {
  const byId = new Map();
  for (let cur = p; cur?.parent_id && !byId.has(cur.parent_id);) {
    cur = production.get(cur.parent_id);
    if (cur) byId.set(cur.id, cur);
  }
  return byId;
}
export const isAi = p => aiOf(p, parents(p));

// The warning for an AI-made piece sent without the tick, or null. It never stops the draft.
export const warning = (ai, tick) => (ai && !tick ? WARNING : null);
// `table` is productions or variants. Whether it was ticked, who sent it and when; a send without the tick is an override.
export function record(table, id, userId, tick = true) {
  const t = table === 'variants' ? 'variants' : 'productions';
  run(`UPDATE ${t} SET ai_label_by = ?, ai_label_at = CURRENT_TIMESTAMP, ai_label_tick = ? WHERE id = ? AND brand_id = ?`, userId, tick ? 1 : 0, id, B());
  if (!tick) recordOverride({ kind: t === 'variants' ? 'variant_ai_label' : 'ai_label', refId: id, userId, note: `Sent to the TikTok drafts without the AI label tick. ${WARNING}` });
}

const whoAt = row => `${(row.ai_label_by ? one('SELECT name FROM users WHERE id = ?', row.ai_label_by)?.name : null) || 'someone'}, ${localTime(row.ai_label_at)}`;
// Who ticked it and when, for the pages: "ticked by <name>, 5 Oct, 14:02", or null.
export const ticked = row => (row?.ai_label_at && row.ai_label_tick !== 0 ? `ticked by ${whoAt(row)}` : null);
// Who sent it without the tick and when, or null.
export const skipped = row => (row?.ai_label_at && row.ai_label_tick === 0 ? `sent without the tick by ${whoAt(row)}` : null);
// The line on a piece's card: whether the label is needed, and whether someone has ticked it.
export const labelText = (row, ai) => (!ai ? 'not needed'
  : ticked(row) ? `set in TikTok: ${ticked(row)}`
  : skipped(row) ? `not ticked: ${skipped(row)}. The team decided`
  : 'needed: realistic AI footage, not ticked yet');

// ---------------------------------------------------------------- a production's draft
// The video it sends: the one with the song file mixed in when there is one, else the video.
export const draftFile = p => (p?.status === 'done' ? production.songVideo(p) || production.baseVideo(p) : null);

// `accountId` is the TikTok account picked on the page; without it, the sender's default (lib/tiktok-accounts.js).
// Returns the draft's publish id, the account it went to, and the warning, when it went without the tick.
export async function sendProduction(id, { tick = false, userId = null, accountId = null } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  const file = draftFile(p);
  if (!file) throw new Error('Only a finished video goes to the TikTok drafts.');
  if (p.publish_id) throw new Error('This video is already in the TikTok drafts.');
  const ai = isAi(p);
  const account = accounts.chosen(accountId, userId);
  try {
    const pid = await tiktok.uploadDraft(brandFileForRead('uploads', path.basename(file.file)), file.mime, p.title, account);
    accounts.recordSend('productions', p.id, { publishId: pid, accountId: account.id, userId });
    if (ai) record('productions', p.id, userId, tick);
    ledger.record({ userId }, { kind: 'decide', action: 'send', subject: { type: 'production', id: p.id }, dedupeKey: `productions:${p.id}:send:${pid}`,
      payload: { channel: 'tiktok_inbox', publish_id: pid, account_id: account.id ?? null } });
    return { pid, account, warning: warning(ai, tick) };
  } catch (e) {
    run('UPDATE productions SET publish_error = ? WHERE id = ? AND brand_id = ?', e.message, p.id, B());
    throw e;
  }
}

export async function statusOf(id) {
  const p = production.get(id);
  if (!p?.publish_id) throw new Error('This video is not in the TikTok drafts.');
  const st = await accounts.statusOf('productions', p);
  run('UPDATE productions SET publish_status = ?, publish_error = ? WHERE id = ? AND brand_id = ?', st.status, st.fail_reason || null, p.id, B());
  return st.status;
}
