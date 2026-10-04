// The TikTok AI label (system/CONTENT-BRAIN.md section 4). A draft sent to the TikTok inbox (lib/tiktok.js, Content
// Posting API) cannot carry the label, so a person turns it on in TikTok. Before an AI-made piece goes to the drafts,
// that person ticks "I will turn on TikTok's AI label for this post", and the engine records who ticked it and when.
// AI-made is lib/ads.js aiOf: generated footage, a variant of it, a carousel with a slide ticked as AI, or an asset
// uploaded with "Made with AI". The server refuses a draft without the tick; the form's `required` only helps.
// Two ways out: a finished production from its own page (routes/posting.js), and a sprint variant from its posting kit
// (routes/sprints.js).
import path from 'node:path';
import { UPLOAD_DIR } from './config.js';
import { one, run, addColumn } from './db.js';
import { localTime } from './html.js';
import * as production from './production.js';
import * as tiktok from './tiktok.js';
import { aiOf } from './ads.js';

for (const t of ['productions', 'variants']) { addColumn(t, 'ai_label_by', 'INTEGER'); addColumn(t, 'ai_label_at', 'TEXT'); }
// A production's own TikTok draft, as a sprint variant has one.
for (const c of ['publish_id', 'publish_status', 'publish_error']) addColumn('productions', c, 'TEXT');

export const TICK = 'I will turn on TikTok\'s AI label for this post';
export const REFUSED = `This is AI-made, and a TikTok draft cannot carry the AI label. Tick "${TICK}" to send it.`;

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

// The server's check: an AI-made piece goes out only with the tick.
export function check(ai, tick) { if (ai && !tick) throw new Error(REFUSED); }
// `table` is productions or variants.
export const record = (table, id, userId) => run(`UPDATE ${table === 'variants' ? 'variants' : 'productions'} SET ai_label_by = ?, ai_label_at = CURRENT_TIMESTAMP WHERE id = ?`, userId, id);

// Who ticked it and when, for the pages: "ticked by Alina, 5 Oct, 14:02", or null.
export function ticked(row) {
  if (!row?.ai_label_at) return null;
  const name = row.ai_label_by ? one('SELECT name FROM users WHERE id = ?', row.ai_label_by)?.name : null;
  return `ticked by ${name || 'someone'}, ${localTime(row.ai_label_at)}`;
}
// The line on a piece's card: whether the label is needed, and whether someone has ticked it.
export const labelText = (row, ai) => (!ai ? 'not needed' : ticked(row) ? `set in TikTok: ${ticked(row)}` : 'needed: realistic AI footage, not ticked yet');

// ---------------------------------------------------------------- a production's draft
// The video it sends: the one with the song file mixed in when there is one, else the video.
export const draftFile = p => (p?.status === 'done' ? production.songVideo(p) || production.baseVideo(p) : null);

export async function sendProduction(id, { tick = false, userId = null } = {}) {
  const p = production.get(id);
  if (!p) throw new Error('This production does not exist.');
  const file = draftFile(p);
  if (!file) throw new Error('Only a finished video goes to the TikTok drafts.');
  if (p.publish_id) throw new Error('This video is already in the TikTok drafts.');
  const ai = isAi(p);
  check(ai, tick);
  if (!tiktok.account()) throw new Error('Connect a TikTok account first, on the TikTok page.');
  try {
    const pid = await tiktok.uploadDraft(path.join(UPLOAD_DIR, path.basename(file.file)), file.mime, p.title);
    run(`UPDATE productions SET publish_id = ?, publish_status = 'PROCESSING_UPLOAD', publish_error = NULL WHERE id = ?`, pid, p.id);
    if (ai) record('productions', p.id, userId);
    return pid;
  } catch (e) {
    run('UPDATE productions SET publish_error = ? WHERE id = ?', e.message, p.id);
    throw e;
  }
}

export async function statusOf(id) {
  const p = production.get(id);
  if (!p?.publish_id) throw new Error('This video is not in the TikTok drafts.');
  const st = await tiktok.publishStatus(p.publish_id);
  run('UPDATE productions SET publish_status = ?, publish_error = ? WHERE id = ?', st.status, st.fail_reason || null, p.id);
  return st.status;
}
