// Adapting a Radar save (system/CONTENT-BRAIN.md, section 5): part by part, in the adaptation chat. Nothing is adapted
// before a person says how (the owner, 6 Oct 2026).
// - The four parts (lib/parts.js): the analysis reads the original's style, layout, copy and strategy; a save analysed
//   before that gets them with "Read the 4 parts" (readParts). The team gives a direction for every part and says what
//   to make; sayParts turns that into one chat message, and Claude answers it with a plan (claude.adaptChat).
// - The chat: the owner or the editor may also say what, how and from which material in their own words. A plan becomes an
//   adaptation with one click. A message can carry photos, videos and sound files (lib/material.js): the plan places
//   them on top of the footage, in `media`.
// Plans saved from the chat are appended to the save's analysis.adaptations, marked `deep`, so the shot list and the
// upload flow work on them and productions that point to an earlier index keep pointing to the same adaptation. A new
// analysis keeps them, and so do the adaptations the older "Adapt in detail" wrote. A saved plan gets the swap test on
// its hook: a measure of how branded it is, never a rewrite. A person may click "Make it more <brand>" on one
// (moreBrand below), and "Undo" brings the original back.
import fs from 'node:fs';
import { db, one, all, run, tx, json, addColumn, brandText } from './db.js';
import { B } from './brand-context.js';
import { modes } from './config.js';
import * as claude from './claude.js';
import * as videopack from './videopack.js';
import { brandDir } from './brand-files.js';
import * as playbook from './playbook.js';
import * as trace from './trace.js';
import * as swaptest from './swaptest.js';
import { learningsText } from './learnings.js';
import { teamChoices } from './decisions.js';
import { lint } from './copylint.js';
import { UPLOAD_MAX_SECONDS, PHOTO_SECONDS } from './production.js';
import { html } from './html.js';
import * as material from './material.js';
import * as brandbook from './brandbook.js';
import * as parts from './parts.js';
import * as ledger from './ledger.js';
import { mascotOf } from './shots.js';
import { brandCtx } from './brand-kit-store.js';
import * as textcheck from './textcheck.js';

for (const c of ['adapt_status', 'adapt_stage', 'adapt_error', 'chat_status', 'chat_error', 'parts_status', 'parts_error']) addColumn('radar_items', c, 'TEXT');
db.exec(`CREATE TABLE IF NOT EXISTS adapt_messages (
  id INTEGER PRIMARY KEY, radar_item_id INTEGER NOT NULL, role TEXT NOT NULL, user_id INTEGER, text TEXT NOT NULL DEFAULT '',
  plan TEXT, needs TEXT, mode TEXT, saved_as INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
// The directions a message gave part by part (lib/parts.js directionsOf), or NULL for a message in the team's own words.
addColumn('adapt_messages', 'parts', 'TEXT');
// The remix a message asked for ({ set, k, axis }, lib/remix.js use), or NULL. Its plan saves itself (answer below).
addColumn('adapt_messages', 'remix', 'TEXT');

const log = (...a) => console.log('[adapt]', ...a);
export const MESSAGE_MAX = 2000;
export const HISTORY = 10;

// ---------------------------------------------------------------- storage
const analysisOf = id => json(one('SELECT analysis FROM radar_items WHERE id = ? AND brand_id = ?', id, B())?.analysis, null);
const writeAnalysis = (id, a) => run('UPDATE radar_items SET analysis = ? WHERE id = ? AND brand_id = ?', JSON.stringify(a), id, B());
export const deepOf = a => (a?.adaptations || []).map((x, n) => ({ x, n })).filter(e => e.x?.deep);

// A new analysis of the save brings fresh adaptations; the deep ones stay at their index. The fresh ones take the
// places of the earlier ones in order, and any extra go at the end.
export function keepDeep(old, fresh = []) {
  const before = old?.adaptations || [];
  if (!before.some(x => x?.deep)) return fresh;
  const queue = [...fresh];
  const out = before.map(x => (x?.deep ? x : queue.length ? queue.shift() : x));
  return [...out, ...queue];
}

// Appends adaptations to the save's latest analysis (read again here, not the copy a job started from).
// Returns their indexes. Synchronous, so nothing else writes in between.
export function append(id, list) {
  const a = analysisOf(id);
  if (!a) return [];
  a.adaptations = a.adaptations || [];
  const at = list.map(x => a.adaptations.push(x) - 1);
  writeAnalysis(id, a);
  return at;
}

// Changes the adaptations of one set (the same `set` stamp), in their order.
function updateSet(id, set, fn) {
  const a = analysisOf(id);
  if (!a) return;
  let k = 0;
  a.adaptations = (a.adaptations || []).map(x => (x?.deep && x.set === set ? fn(x, k++) : x));
  writeAnalysis(id, a);
}

// ---------------------------------------------------------------- what Claude gets
function inputs(item) {
  const a = json(item.analysis, null);
  if (!a || a.format_name === undefined) throw new Error('Analyze the save first.');
  const pack = json(item.pack, null);
  const p = pack && !pack.failed ? pack : null;
  // Without a video: the ad's own picture, when the analysis saved one (videopack.savePicture).
  const images = p ? videopack.packImages(item.id, p) : videopack.pictureImages(item.id);
  return { a, pack: p, images, brand: brandText(), learnings: learningsText(), teamChoices: teamChoices() };
}
const traceFor = (task, id, kbNotes) => ({ task, ref_id: id, arm: 'full', kb_offered: kbNotes.map(n => n.id),
  playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') });

// ---------------------------------------------------------------- the four parts
// A save analysed before the analysis read its parts: one Claude call over its frames, on a person's click.
export const readingOf = item => json(item?.analysis, null)?.parts || null;
export function startRead(id) {
  const i = one('SELECT signal, analysis, analysis_status, parts_status FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!i) throw new Error('This save does not exist.');
  if (i.signal === 'study') throw new Error('An account study is read for its format only.');
  if (i.analysis_status === 'pending') throw new Error('Wait for the analysis to finish.');
  if (json(i.analysis, null)?.format_name === undefined) throw new Error('Analyze the save first.');
  const changed = run(`UPDATE radar_items SET parts_status = 'pending', parts_error = NULL WHERE id = ? AND brand_id = ? AND COALESCE(parts_status, '') != 'pending'`, id, B()).changes;
  if (!changed) throw new Error('Claude is already reading the parts of this save.');
}
export async function readParts(id) {
  try {
    const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
    if (!item) return;
    const { a, pack, images } = inputs(item);
    const reading = await trace.context({ task: 'parts', ref_id: id }, () => claude.readParts({ item, analysis: a, pack, images }));
    if (!reading) throw new Error('Claude did not read the parts. Try again.');
    // Read again: the analysis may have changed while Claude read.
    const now = analysisOf(id);
    if (now) writeAnalysis(id, { ...now, parts: reading });
    run(`UPDATE radar_items SET parts_status = 'done', parts_error = NULL WHERE id = ? AND brand_id = ?`, id, B());
  } catch (e) {
    log('parts', id, e.message);
    run(`UPDATE radar_items SET parts_status = 'error', parts_error = ? WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), id, B());
  }
}

// The team's directions for every part, as one chat message (claude.adaptChat answers it). Throws, in the team's words,
// when a part has no direction or the save's parts are not read yet.
export const sayParts = (id, userId, body = {}) => sayDirections(id, userId, parts.directionsOf(body));
export function sayDirections(id, userId, d) {
  const i = one('SELECT analysis FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!i) throw new Error('This save does not exist.');
  if (!readingOf(i)) throw new Error('Read the 4 parts of the original first.');
  return say(id, userId, parts.requestText(d), [], { directions: d });
}

// One original's own file can carry the plan (route "original"): a video the platform downloads. A photo post or a
// picture ad from the web cannot.
export const ownUsable = (item, pack = json(item?.pack, null)) => Boolean(pack && !pack.failed && pack.kind !== 'photo');

// ---------------------------------------------------------------- the swap test on a set's hooks
// The judge sees each hook as a concept and says how branded it is. Nothing is rewritten: branding is the team's choice
// per piece. A failed check leaves the set unchecked: it never costs the work it checks.
const wordCount = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const firstLine = t => String(t || '').split('\n')[0];

export async function brandCheck(id, set) {
  try {
    const list = deepOf(analysisOf(id)).filter(e => e.x.set === set).map(e => e.x);
    // A plan with no words on screen (the team asked for none) has no hook to test.
    if (!list.some(x => x.hook)) return;
    const items = list.map(x => ({ kind: 'concept', text: x.hook, format: x.format, mechanism: x.idea }));
    const verdicts = await trace.context({ task: 'swap', ref_id: id }, () => claude.swapTest(items, brandText()));
    updateSet(id, set, (x, k) => (verdicts[k] ? { ...x, swap_test: verdicts[k] } : x));
  } catch (e) { log('swap test', id, e.message); }
}

// "Make it more <brand>" on one adaptation: its hook is written again in one Claude call (claude.rewriteGeneric), and
// the first beat changes with it when it shows the hook. The original stays in swap_rewrite, for "Undo".
const withHook = (x, from, to) => ({ ...x, hook: to,
  timed_beats: (x.timed_beats || []).map((b, m) => (m === 0 && b.on_screen.trim().toLowerCase() === from.trim().toLowerCase() ? { ...b, on_screen: to } : b)) });
function adaptationAt(id, n) {
  const a = analysisOf(id);
  const x = a?.adaptations?.[Number(n)];
  if (!x) throw new Error('This adaptation does not exist.');
  return { a, x };
}
const adaptationSubject = (id, n) => ({ type: 'adaptation', id: `${id}:${Number(n)}` });
export async function moreBrand(id, n, userId = null) {
  const { x } = adaptationAt(id, n);
  if (!x.hook) throw new Error('This plan has no words on screen to rewrite.');
  if (swaptest.parseRecord(x.swap_rewrite)?.kept === 'rewrite') throw new Error(`It was already made more ${brandCtx().core.name}: undo it first.`);
  const r = await swaptest.moreBrand({ kind: 'concept', text: x.hook, format: x.format, anchor: x.anchor, anchor_words: x.anchor_words }, x.swap_test,
    list => trace.context({ task: 'rewrite', ref_id: id }, () => claude.rewriteGeneric(list, brandText())));
  // Read again: the analysis may have changed while Claude wrote.
  const { a, x: now } = adaptationAt(id, n);
  a.adaptations[Number(n)] = { ...withHook(now, now.hook, r.text), anchor: r.anchor || now.anchor, anchor_words: r.anchor_words || now.anchor_words,
    swap_test: null, swap_rewrite: r.record };
  writeAnalysis(id, a);
  ledger.record({ userId }, { kind: 'change', action: 'regenerate', subject: adaptationSubject(id, n), payload: { what: 'more on-brand hook', adaptation: Number(n), previous: x.hook } });
}
export function undoBrand(id, n, userId = null) {
  const { a, x } = adaptationAt(id, n);
  const r = swaptest.parseRecord(x.swap_rewrite);
  if (r?.kept !== 'rewrite') throw new Error('There is nothing to undo.');
  a.adaptations[Number(n)] = { ...withHook(x, x.hook, r.from), anchor: r.anchor ?? x.anchor, anchor_words: r.anchor_words ?? x.anchor_words,
    swap_test: r.before || null, swap_rewrite: null };
  writeAnalysis(id, a);
  const s = adaptationSubject(id, n);
  let parent = null;   // the newest more-on-brand event of this adaptation: a failed lookup leaves the undo unlinked
  try { parent = db.prepare(`SELECT id FROM learning_events WHERE brand_id = ? AND subject_type = ? AND subject_id = ? AND kind = 'change' AND action = 'regenerate' AND json_extract(payload, '$.what') = 'more on-brand hook' ORDER BY id DESC LIMIT 1`).get(B(), s.type, s.id)?.id ?? null; } catch { /* unlinked */ }
  ledger.record({ userId }, { kind: 'decide', action: 'undo', subject: s, parent, payload: { undid: 'regenerate' } });
  return r; // the rewrite taken back: a no to it (lib/taste.js)
}

// ---------------------------------------------------------------- the adaptation chat
export const messages = id => {
  const files = Map.groupBy(material.forItem(id), f => f.message_id);
  return all(`SELECT m.*, u.name AS user_name FROM adapt_messages m LEFT JOIN users u ON u.id = m.user_id
  WHERE m.radar_item_id = ? AND m.brand_id = ? ORDER BY m.id`, id, B()).map(m => ({ ...m, plan: json(m.plan, null), needs: json(m.needs, []), parts: json(m.parts, null),
    remix: json(m.remix, null), files: files.get(m.id) || [] }));
};

// A message from the team, with its files (material.inspect rows): stored, then answered in the background (answer).
// One answer at a time per save. When the message is refused, the caller deletes the files. `directions` are the parts
// directions the message was written from (sayParts); `remix` is the remix it asks for (lib/remix.js use).
export function say(id, userId, text, files = [], { directions = null, remix = null } = {}) {
  const t = String(text ?? '').trim();
  if (!t) throw new Error(files.length ? 'Write what to do with the files.' : 'Write what you want first.');
  if (t.length > MESSAGE_MAX) throw new Error(`Keep it under ${MESSAGE_MAX} characters.`);
  const i = one('SELECT analysis FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!i) throw new Error('This save does not exist.');
  if (json(i.analysis, null)?.format_name === undefined) throw new Error('Analyze the save first.');
  const mid = tx(() => {
    const changed = run(`UPDATE radar_items SET chat_status = 'pending', chat_error = NULL WHERE id = ? AND brand_id = ? AND COALESCE(chat_status, '') != 'pending'`, id, B()).changes;
    if (!changed) throw new Error('Claude is still answering the last message.');
    const mid = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, user_id, text, parts, remix) VALUES (?, ?, 'user', ?, ?, ?, ?)`, B(), id, userId, t,
      directions ? JSON.stringify(directions) : null, remix ? JSON.stringify(remix) : null).lastInsertRowid);
    if (files.length) material.attach(id, mid, userId, files);
    return mid;
  });
  // After the tx. Directions written part by part are Vetto's; a message ids are reused (radar.js deletes them with their save), so the key counts.
  ledger.record({ userId, vetto: Boolean(directions) }, { kind: 'say', action: 'message', subject: { type: 'radar_item', id },
    dedupeKey: `adapt_messages:${mid}:say:${ledger.countSafe({ kind: 'say', action: 'message', subjectType: 'radar_item' })}`,
    payload: { channel: 'adapt', text: t, role: 'user', message_id: mid, ...(directions ? { directions: true } : {}), ...(files.length ? { files: files.length } : {}) } });
  return mid;
}

// After a failed answer: the last message is answered again.
export function retry(id, userId = null) {
  const last = one('SELECT id, role FROM adapt_messages WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 1', id, B());
  if (last?.role !== 'user') throw new Error('There is no message waiting for an answer.');
  const changed = run(`UPDATE radar_items SET chat_status = 'pending', chat_error = NULL WHERE id = ? AND brand_id = ? AND chat_status = 'error'`, id, B()).changes;
  if (!changed) throw new Error('Claude is already answering.');
  ledger.record({ userId }, { kind: 'change', action: 'regenerate', subject: { type: 'radar_item', id }, payload: { what: 'chat answer', message_id: last.id } });
}

export async function answer(id) {
  try {
    const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
    if (!item) return;
    const { a, pack, images, brand, teamChoices: choices } = inputs(item);
    const history = messages(id).slice(-HISTORY).map(m => ({ role: m.role, name: m.user_name, text: m.text, plan: m.plan,
      files: m.files.map(f => `${f.ref} (${f.kind}, "${f.name}")`) }));
    const mat = await material.forClaude(id, images.length);
    // A frame of the original with a grid and the things found in it, last: Claude covers them by id.
    const grid = await material.gridFrame(item, { packDir: brandDir('radar') });
    const gridImages = grid ? [{ data: fs.readFileSync(grid.file).toString('base64') }] : [];
    const lastAsk = [...messages(id)].reverse().find(m => m.role === 'user');
    const asked = lastAsk?.text || '';
    // The directions of the last message, when it was written part by part: the parts Vetto proposes get the playbook
    // and Learnings. Otherwise the chat is the team's editor: no slip-box or ADC notes, no Learnings (claude.adaptChat).
    const directions = lastAsk?.parts || null;
    const r = await trace.context(traceFor('adapt_chat', id, []), async () => {
      const out = await claude.adaptChat({ item, analysis: a, brand, pack, images: [...images, ...mat.images, ...gridImages], packImages: images.length,
        teamChoices: choices, messages: history, maxSeconds: UPLOAD_MAX_SECONDS, photoSeconds: PHOTO_SECONDS, material: mat.list, materialLines: mat.lines,
        grid: grid && { t: grid.t, regions: grid.regions || [] }, brandKit: brandbook.asksForKit(asked) ? brandbook.kitText() : '',
        reading: a.parts || null, directions, own: ownUsable(item, pack), learnings: parts.proposes(directions) ? learningsText() : '' });
      trace.finish({ kb_cited: out.plan?.kb_refs || [], items: out.plan ? 1 : 0 });
      return out;
    });
    if (!r.reply && !r.plan) throw new Error('Claude gave no answer. Try again.');
    tx(() => {
      const mid = Number(run(`INSERT INTO adapt_messages (brand_id, radar_item_id, role, text, plan, needs, mode) VALUES (?, ?, 'assistant', ?, ?, ?, ?)`, B(), id, r.reply,
        r.plan ? JSON.stringify(r.plan) : null, JSON.stringify(r.needs), modes.claude).lastInsertRowid);
      // A plan asked for with a remix's Use saves itself: nothing is lost when another remix is used next.
      if (r.plan && lastAsk?.remix) savePlan(id, mid, lastAsk.user_id);
      run(`UPDATE radar_items SET chat_status = 'done', chat_error = NULL WHERE id = ? AND brand_id = ?`, id, B());
    });
  } catch (e) {
    log('chat', id, e.message);
    run(`UPDATE radar_items SET chat_status = 'error', chat_error = ? WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), id, B());
  }
}

// "Save as adaptation": the plan becomes the save's next adaptation, with what Claude still needs from the team.
// Returns its index and its set, for the swap test that follows (a check only: the team asked for these words).
export function savePlan(id, messageId, userId) {
  const m = one('SELECT * FROM adapt_messages WHERE id = ? AND radar_item_id = ? AND brand_id = ?', messageId, id, B());
  const plan = json(m?.plan, null);
  if (!m || m.role !== 'assistant' || !plan) throw new Error('This message holds no plan.');
  if (m.saved_as !== null) throw new Error(`It is already saved as adaptation ${m.saved_as + 1}.`);
  const set = new Date().toISOString();
  const [n] = append(id, [{ ...plan, deep: true, source: 'chat', set, mode: m.mode, chat_message_id: m.id, needs: json(m.needs, []), saved_by: userId }]);
  if (n === undefined) throw new Error('Analyze the save first.');
  run('UPDATE adapt_messages SET saved_as = ? WHERE id = ? AND brand_id = ?', n, m.id, B());
  // Messages are deleted with their save (radar.js), so ids are reused: the key carries the keeps already recorded.
  ledger.record({ userId }, { kind: 'decide', action: 'keep', subject: { type: 'adapt_plan', id: m.id },
    dedupeKey: `adapt_messages:${m.id}:keep:${ledger.countSafe({ kind: 'decide', action: 'keep', subjectType: 'adapt_plan' })}`,
    payload: { what: plan.hook || plan.title || plan.idea || 'chat plan', verdict_label: 'saved as adaptation', adaptation: n, mode: m.mode, radar_item_id: id } });
  return { n, set };
}

// ---------------------------------------------------------------- housekeeping
// Jobs live in memory: a restart marks them interrupted so their buttons work again. Adaptations already appended stay.
export function recover() {
  const c = run(`UPDATE radar_items SET chat_status = 'error', chat_error = 'Interrupted by a restart. Ask for the answer again.' WHERE chat_status = 'pending' /* every brand */`).changes;
  const p = run(`UPDATE radar_items SET parts_status = 'error', parts_error = 'Interrupted by a restart. Read them again.' WHERE parts_status = 'pending' /* every brand */`).changes;
  return Number(c) + Number(p);
}

// ---------------------------------------------------------------- copy checks (create-language-qa, create-hook-killers)
// They flag; people decide. Nothing is rewritten here.
export function issues(x) {
  const out = [];
  const first = wordCount(firstLine(x.hook));
  if (first > 8) out.push(`hook: ${first} words on the first line (at most 8)`);
  for (const i of lint(x.hook, { onScreen: true })) out.push(`hook: ${i}`);
  (x.timed_beats || []).forEach((b, k) => { for (const i of lint(b.on_screen, { onScreen: true })) out.push(`beat ${k + 1}: ${i}`); });
  const tags = (x.caption?.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  const bare = String(x.caption || '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
  if (bare.length > 150) out.push(`caption: ${bare.length} characters (at most 150 plus hashtags)`);
  if (tags > 3) out.push(`caption: ${tags} hashtags (at most 3)`);
  for (const i of lint(x.caption)) out.push(`caption: ${i}`);
  if (x.cta) for (const i of lint(x.cta, { onScreen: true, maxWords: 5 })) out.push(`end card: ${i}`);
  if ((x.route === 'film' || x.route === 'photo') && !x.film_list?.length) out.push('no film list for a version the team shoots');
  // Typos and grammar on every word on screen (lib/textcheck.js): mistakes only, each with a suggested fix.
  for (const w of textcheck.screenText(textcheck.itemsOfAdaptation(x), { hints: false }).warnings) out.push(textcheck.line(w));
  return out;
}

// ---------------------------------------------------------------- views (the Radar page and the production page)
export const ROUTE_LABEL = { generate: 'AI footage', film: 'we film it', photo: 'our own photo', original: 'the original video' };
const USE_LABEL = { organic: 'organic', ad: 'ad', both: 'organic and ad' };
const NEED_LABEL = { film: 'Film', send: 'Send', confirm: 'Confirm', decide: 'Decide' };
const dash = v => (v === null || v === undefined || v === '' ? '–' : v);
const pace = p => [p?.duration_s !== null && p?.duration_s !== undefined && `${p.duration_s} s`,
  p?.cuts !== null && p?.cuts !== undefined && `${p.cuts} cut${p.cuts === 1 ? '' : 's'}`,
  p?.words_per_second !== null && p?.words_per_second !== undefined && `${p.words_per_second} words/s`].filter(Boolean).join(' · ') || '–';

export const tags = x => html`${x.funnel ? html`<span class="pill">${x.funnel}</span>` : ''}${x.use ? html`<span class="pill">${USE_LABEL[x.use]}</span>` : ''}
  ${x.format || x.route ? html`<span class="pill ${x.route === 'generate' ? '' : 'ok'}">${[x.format, ROUTE_LABEL[x.route]].filter(Boolean).join(' · ')}</span>` : ''}
  ${x.still_at !== undefined && x.still_at !== null ? html`<span class="pill ok">a picture, with the original's sound</span>` : ''}${x.mascot ? mascotOf() ? html`<span class="pill">${mascotOf().name} fits</span>` : '' : ''}${x.source === 'chat' ? html`<span class="pill muted">from the chat</span>` : ''}
  ${x.mode === 'demo' ? html`<span class="pill muted">demo</span>` : ''}`;

export const beatsTable = timed => (timed?.length ? html`<div class="table-wrap"><table class="tbl beats">
  <thead><tr><th>Time</th><th>Original's beat</th><th>Ours</th><th>On screen</th></tr></thead>
  <tbody>${timed.map(b => html`<tr><td class="time">${dash(b.t)}</td><td class="role">${dash(b.role)}</td><td>${b.ours}</td>
    <td class="on-screen${b.on_screen ? '' : ' none'}">${b.on_screen ? html`<b>${b.on_screen}</b>` : html`<span class="muted">–</span>`}</td></tr>`)}</tbody></table></div>` : '');

export const filmList = list => (list?.length ? html`<ol class="film-list">${list.map(f => html`<li><label class="check"><input type="checkbox">
  <span><b>${f.shot}</b>${f.duration_s !== null && f.duration_s !== undefined ? html` <span class="muted">· ${f.duration_s} s</span>` : ''}
  ${f.framing ? html`<span class="meta">Framing: ${f.framing}</span>` : ''}${f.who || f.props ? html`<span class="meta">${[f.who && `Who: ${f.who}`, f.props && `Props: ${f.props}`].filter(Boolean).join(' · ')}</span>` : ''}
  ${f.tip ? html`<span class="meta">Tip: ${f.tip}</span>` : ''}</span></label></li>`)}</ol>` : '');

export const needsList = needs => (needs?.length ? html`<ul class="plain needs">${needs.map(x => html`<li><label class="check"><input type="checkbox">
  <span><span class="pill ${x.kind === 'film' || x.kind === 'send' ? 'warn' : 'muted'}">${NEED_LABEL[x.kind] || x.kind}</span> ${x.item}</span></label></li>`)}</ul>` : '');

// The team's material on top of the footage (lib/material.js), as the plan places it.
const PLACE = { full: 'full frame', center: 'centre', top: 'top', bottom: 'bottom', 'top-left': 'top left', 'top-right': 'top right', 'bottom-left': 'bottom left', 'bottom-right': 'bottom right' };
const at = m => (m.over?.length ? `over ${m.over.join(' + ')} of the picture` : m.box ? `at ${m.box.x}% across, ${m.box.y}% down, ${m.box.w}% wide` : PLACE[m.position] || m.position);
export const mediaList = media => (media?.length ? html`<ul class="plain media-list small">${media.map(m => (m.kind === 'text'
  ? html`<li><span class="pill">Words</span> <b>${m.text}</b> · ${m.start}${m.end !== null && m.end !== undefined ? `–${m.end}` : '+'} s · ${at(m)}${m.bg ? `, over a ${m.bg} box` : ''}
    ${m.note ? html`<span class="meta">${m.note}</span>` : ''}</li>`
  : html`<li><span class="pill">${m.ref}</span> ${m.kind}${m.name ? html` <span class="muted">"${m.name}"</span>` : ''}
  · ${m.start}${m.end !== null && m.end !== undefined ? `–${m.end}` : '+'} s · ${m.kind === 'audio' ? `sound, ${m.volume}` : `${at(m)}${m.position === 'full' && !m.box ? '' : `${m.box ? '' : `, ${m.size}`}${m.style === 'plain' ? ', plain' : ''}`}${m.kind === 'video' ? (m.sound ? `, its sound ${m.volume}` : ', muted') : ''}`}${m.from_s ? ` · from ${m.from_s} s of the file` : ''}
  ${m.note ? html`<span class="meta">${m.note}</span>` : ''}</li>`))}</ul>` : '');

const soundLine = s => (!s ? '–' : s.kind === 'tiktok'
  ? html`<b>TikTok sound:</b> ${s.name}. Add it in TikTok when posting; a business account can use only the Commercial Music Library.${s.note ? html` <span class="muted">${s.note}</span>` : ''}`
  : html`<b>Ambience:</b> ${s.name}${s.note ? html` <span class="muted">${s.note}</span>` : ''}`);

// Everything a deep adaptation says, in reading order: the idea and anchor, the timed beats, pacing against the original,
// the sound, the words, the film list, why and the risk, then how branded it is and the copy checks.
// `more` is the address of "Make it more <brand>" for this adaptation, on the Radar page.
export function detailView(x, { checks = true, more = null } = {}) {
  const o = x.original;
  const problems = checks ? issues(x) : [];
  return html`
    ${x.idea ? html`<p>${x.idea}</p>` : ''}
    <p class="hook small-hook">${String(x.hook).split('\n').map((l, k) => html`${k ? html`<br>` : ''}${l}`)}</p>
    ${x.anchor ? html`<p class="small"><b>Anchor:</b> ${swaptest.anchorText(x)}</p>` : ''}
    ${beatsTable(x.timed_beats)}
    <dl class="dl small">
      <dt>Pacing</dt><dd>Ours: ${pace(x.pacing)}${o ? html`<br><span class="muted">Original: ${pace(o)}${o.avg_shot_s !== null ? ` · ${o.avg_shot_s} s a shot` : ''}</span>` : ''}</dd>
      <dt>Sound</dt><dd>${soundLine(x.sound)}</dd>
      <dt>Caption</dt><dd>${dash(x.caption)}</dd>
      <dt>End card</dt><dd>${dash(x.cta)}</dd>
    </dl>
    ${x.still_at !== undefined && x.still_at !== null ? html`<p class="small"><b>Picture:</b> the original frozen at ${x.still_at} s, for its whole length, over its own sound; also exported as a PNG.</p>` : ''}
    ${x.media?.length ? html`<h4>On top of the picture</h4>${mediaList(x.media)}<p class="small muted">The footage stays underneath; the top caption stays above it.</p>` : ''}
    ${x.film_list?.length ? html`<h4>What to shoot</h4>${filmList(x.film_list)}` : ''}
    ${x.needs?.length ? html`<h4>Still needed from the team</h4>${needsList(x.needs)}` : ''}
    <p class="small"><b>Why it works:</b> ${dash(x.why)}</p>
    ${x.risk ? html`<p class="small warn-text"><b>Risk:</b> ${x.risk}</p>` : ''}
    ${x.swap_test || x.swap_rewrite ? html`<p class="small"><b>${swaptest.LEAD}:</b> ${x.swap_test ? swaptest.badge(x.swap_test) : 'not checked'}${x.swap_rewrite ? swaptest.rewriteNote(x.swap_rewrite) : ''}</p>`
    : x.deep && x.source !== 'chat' ? html`<p class="small muted">${swaptest.LEAD}: not checked yet.</p>` : ''}
    ${more && x.hook && (x.swap_test || x.swap_rewrite) ? swaptest.moreButton(more, x.swap_rewrite, x.swap_test) : ''}
    ${problems.length ? html`<details><summary class="small">${problems.length} copy check${problems.length > 1 ? 's' : ''}</summary><ul class="small muted">${problems.map(p => html`<li>${p}</li>`)}</ul></details>` : ''}`;
}

// The adaptation a production was made from, on its page. Older adaptations keep their short form.
export function briefView(ad) {
  if (!ad.deep) return html`<section class="card"><h2>The adaptation</h2><p><b>${ad.title}</b></p><p class="hook small-hook">${ad.hook}</p><p class="small">${ad.beats}</p><p class="small muted">${ad.why}</p></section>`;
  return html`<section class="card adaptation-card deep"><h2>The adaptation</h2><p><b>${ad.title}</b></p><div class="tags">${tags(ad)}</div>${detailView(ad, { checks: false })}</section>`;
}
