// The ledger's backfill: writes the history that existed before capture went live (taste, votes, picks, chat, posting,
// sprint decisions, generations) as learning_events with source 'backfill', `at` = the time of the original row.
// It must never double what live capture wrote, so every source either uses the live key exactly, or is skipped by its
// subject (live keys carry a generation counter, `:<k>` / `:<g>` / `:say:<k>`, that a key match cannot catch). Running it
// twice adds nothing: the second run finds its own keys and its own subjects.
// Each source is written in its own transaction, so a failure in one never undoes or blocks the rest, and a run that
// stopped part way is finished safely by running it again.
//   backfill({ dryRun })  → { dryRun, sources: { <name>: { new, skipped, failed } }, errors: [{ source, message }], total, lost }
// Runs for the current brand (withBrand / enterBrand) and reads only that brand's rows. Never run it on a real database
// without --dry-run first (scripts/ledger-backfill.js).
import { db, all, json, tx } from './db.js';
import { B } from './brand-context.js';
import * as ledger from './ledger.js';
import { subjectOf } from './taste.js';
import { cellKey } from './hooks.js';
import { proposalWhat } from './proposals.js';
import { STORE_FIELDS } from './prompts/marketing.js';
// Loaded for their tables (and the columns they add): the script runs without the server, and on a database the current
// server has not booted against these tables would not exist yet. Each is read by a source below.
import './store-page.js';   // store_choices, store_audits
import './remix.js';        // remix_sets
import './adapt.js';        // adapt_messages
import './production.js';   // productions
import './pictures.js';     // picture_jobs
import './posted.js';       // posts (manual_posts copied in)
import './trace.js';        // generations

// What the past did not keep, for the script to say out loud.
export const LOST = [
  'withdrawn taste rows (a no that was taken back left no row)',
  'deleted Gate 1 votes (an undone vote left no row)',
  'unmarked manual posts (an unmarked post left no row)',
  'the "before" of past slide edits, beyond the adaptation\'s own beat (only the beat survives to compare with)',
];

// SQLite's CURRENT_TIMESTAMP is UTC without a zone ("2026-11-18 10:00:00"): read as local time it would shift the row.
const iso = (t) => {
  if (!t) return null;
  const s = String(t);
  return /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)?$/.test(s) ? `${s.replace(' ', 'T')}Z` : s;
};
const num = (x) => (Number.isInteger(x) && x >= 0 ? x : null);
const DECIDED = `((kind = 'decide' AND action IN ('keep', 'veto')) OR (kind = 'change' AND action = 'edit'))`;

export function backfill({ dryRun = false } = {}) {
  const brand = B();
  const sources = {};
  const planned = new Set();      // subjects and keys this run has chosen to write (a dry run writes none)
  const plannedKeys = new Set();
  const stat = (name) => (sources[name] ||= { new: 0, skipped: 0, failed: 0 });

  const keyExists = (k) => plannedKeys.has(k) || Boolean(db.prepare('SELECT 1 FROM learning_events WHERE brand_id = ? AND dedupe_key = ? LIMIT 1').get(brand, k));
  // The subject already has a keep / veto / edit of any source, backfilled ones and ones planned in this run too. Used
  // where a cell, proposal or plan has at most one decision (hook, store, proposal, adapt keep), never for taste rows
  // or gate votes: those subjects can repeat, so they are matched by their own row id (liveRow).
  const decided = (s) => planned.has(`d:${s.type}:${s.id}`)
    || Boolean(db.prepare(`SELECT 1 FROM learning_events WHERE brand_id = ? AND subject_type = ? AND subject_id = ? AND ${DECIDED} LIMIT 1`).get(brand, s.type, String(s.id)));
  // Live capture already wrote this very row: its key is <prefix><id>:<generation>, and the generation is brand-wide
  // so it is not knowable here: match the id, live source only (a ':' to ';' range, so id 5 never matches 50).
  const liveKeys = (prefix, id) => db.prepare(`SELECT dedupe_key FROM learning_events WHERE brand_id = ? AND source = 'live' AND dedupe_key >= ? AND dedupe_key < ?`)
    .all(brand, `${prefix}${id}:`, `${prefix}${id};`).map((x) => x.dedupe_key);
  const liveRow = (prefix, id) => liveKeys(prefix, id).some((k) => /^[a-z_]+:\d+:\d+$/.test(k));   // the row's own keep/veto/edit, not a why on it
  const picked = (id) => ['production', 'carousel', 'static'].some((t) => planned.has(`p:${t}:${id}`)
    || db.prepare(`SELECT 1 FROM learning_events WHERE brand_id = ? AND kind = 'decide' AND action = 'pick' AND subject_type = ? AND subject_id = ? LIMIT 1`).get(brand, t, String(id)));

  // Writes one event, once. Returns true when it is (or in a dry run would be) new.
  function put(name, ev, who = {}) {
    const st = stat(name);
    if (ev.dedupeKey && keyExists(ev.dedupeKey)) { st.skipped++; return false; }
    if (!ev.at) ev = { ...ev, at: undefined, payload: { ...ev.payload, approx_at: true } };   // no original time: say so, the row is stamped now
    if (!dryRun) {
      const id = ledger.record(who, { ...ev, source: 'backfill', provenance: { prompts_version: null, ...(ev.provenance || {}) } });
      if (id === null) { st.failed++; return false; }
    }
    if (ev.dedupeKey) plannedKeys.add(ev.dedupeKey);
    if (ev.kind === 'decide' && ['keep', 'veto'].includes(ev.action) || ev.kind === 'change' && ev.action === 'edit') planned.add(`d:${ev.subject.type}:${ev.subject.id}`);
    if (ev.kind === 'decide' && ev.action === 'pick') planned.add(`p:${ev.subject.type}:${ev.subject.id}`);
    st.new++;
    return true;
  }
  const skip = (name) => { stat(name).skipped++; };

  const choice = (name, subject, verdict, what, tasteKind, at, userId) => {
    if (decided(subject)) return skip(name);
    const base = `${name}:${subject.id}`;
    if (verdict === 'keep') put(name, { kind: 'decide', action: 'keep', subject, dedupeKey: `${base}:keep:1`, at, payload: { what, verdict_label: 'keep', taste_kind: tasteKind } }, { userId });
    else put(name, { kind: 'decide', action: 'veto', subject, dedupeKey: `${base}:veto:0`, at, payload: { what, taste_kind: tasteKind } }, { userId });
  };

  const steps = {
    // taste_reasons: live key taste_reasons:<id>:<k> (k brand-wide), pre-ledger rows are :0. A row is skipped only when
    // live capture wrote that very row (its id in a live key): a subject can hold many rows (a picture, a radar save),
    // and the older ones are history even when a newer one was captured live.
    taste_reasons() {
      for (const r of all('SELECT * FROM taste_reasons WHERE brand_id = ? ORDER BY id', brand)) {
        const subject = subjectOf(r), key = `taste_reasons:${r.id}:0`, what = String(r.what ?? ''), who = { userId: num(r.user_id) };
        if (liveRow('taste_reasons:', r.id)) { skip('taste_reasons'); continue; }
        const liveWhy = liveKeys('taste_reasons:', r.id).some((k) => k.includes(':why:'));   // a why added live to a row that had no event
        const payload = { what, taste_kind: r.kind };
        const ok = put('taste_reasons', r.verdict === 'edit'
          ? { kind: 'change', action: 'edit', subject, dedupeKey: key, at: iso(r.created_at), payload: { ...payload, changes: [{ field: 'text', before: null, after: what }] } }
          : { kind: 'decide', action: r.verdict === 'yes' ? 'keep' : 'veto', subject, dedupeKey: key, at: iso(r.created_at), payload }, who);
        if (r.reason && !liveWhy && (ok || keyExists(key))) put('taste_reasons', { kind: 'decide', action: 'why', subject, parent: key, dedupeKey: `${key}:why:1`, at: iso(r.reason_at || r.created_at), payload: { reason: r.reason } }, who);
      }
    },

    // gate_votes (Gate 1): live key gate_votes:<id>:<k>, subject gate1:<concept>. Several people vote on one concept,
    // so a vote is skipped only when live capture wrote that vote id. A vote whose concept is gone is skipped too.
    gate_votes() {
      for (const v of all(`SELECT g.*, c.hook FROM gate_votes g LEFT JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id WHERE g.brand_id = ? AND g.gate = 1 ORDER BY g.id`, brand)) {
        if (v.hook === null || v.hook === undefined || liveRow('gate_votes:', v.id)) { skip('gate_votes'); continue; }
        put('gate_votes', { kind: 'decide', action: v.vote ? 'keep' : 'veto', subject: { type: 'gate1', id: v.concept_id }, dedupeKey: `gate_votes:${v.id}:0`, at: iso(v.created_at),
          payload: { what: v.hook, verdict_label: v.vote ? 'this is us' : 'not us', taste_kind: 'gate1', score: v.score, ...(v.reason && { reason: v.reason }) } }, { userId: num(v.user_id) });
      }
    },

    // hook_choices: a keep is hook_choices:<ref>:keep:<n> live (n = the keeps the cell has), so a backfilled keep is :1 and a
    // later live undo finds it as its parent. A veto is a taste row's event, skipped when the cell already has one.
    hook_choices() {
      for (const c of all(`SELECT c.*, m.result FROM hook_choices c LEFT JOIN hook_matrices m ON m.id = c.matrix_id AND m.brand_id = c.brand_id WHERE c.brand_id = ? ORDER BY c.matrix_id, c.cell`, brand)) {
        const cell = json(c.result, null)?.cells?.find((x) => cellKey(x.segment, x.format) === c.cell);
        if (!cell) { skip('hook_choices'); continue; }
        choice('hook_choices', { type: 'hook_cell', id: c.matrix_id * 100 + cell.segment * 10 + cell.format }, c.verdict, cell.hear || cell.read, 'hook', iso(c.chosen_at), num(c.chosen_by));
      }
    },
    store_choices() {
      for (const c of all(`SELECT c.*, a.result FROM store_choices c LEFT JOIN store_audits a ON a.id = c.audit_id AND a.brand_id = c.brand_id WHERE c.brand_id = ? ORDER BY c.audit_id, c.field`, brand)) {
        const t = json(c.result, null)?.texts?.find((x) => x.field === c.field);
        if (!t) { skip('store_choices'); continue; }
        choice('store_choices', { type: 'store_cell', id: c.audit_id * 100 + Object.keys(STORE_FIELDS).indexOf(c.field) }, c.verdict, `${STORE_FIELDS[c.field]}: ${t.next}`, 'store_text', iso(c.chosen_at), num(c.chosen_by));
      }
    },

    // brand_proposals (decided): used is brand_proposals:<id>:use live; a dismissal is a taste row's veto, skipped when the subject has one
    brand_proposals() {
      for (const p of all(`SELECT * FROM brand_proposals WHERE brand_id = ? AND status IN ('used', 'dismissed') ORDER BY id`, brand)) {
        const subject = { type: 'proposal', id: p.id };
        if (decided(subject)) { skip('brand_proposals'); continue; }
        const who = { userId: num(p.decided_by) }, what = proposalWhat(p), at = iso(p.decided_at || p.created_at);
        if (p.status === 'used') put('brand_proposals', { kind: 'decide', action: 'keep', subject, dedupeKey: `brand_proposals:${p.id}:use`, at, payload: { what, verdict_label: p.decided_how === 'edit' ? 'edited' : 'used', taste_kind: 'brand_proposal' } }, who);
        else put('brand_proposals', { kind: 'decide', action: 'veto', subject, dedupeKey: `brand_proposals:${p.id}:dismiss`, at, payload: { what, taste_kind: 'brand_proposal' } }, who);
      }
    },

    // remix_sets.used: live key remix_sets:<set>:use:<k>, the same here
    remix_sets() {
      for (const s of all(`SELECT * FROM remix_sets WHERE brand_id = ? AND used IS NOT NULL AND used != '[]' ORDER BY id`, brand)) {
        const remixes = json(s.remixes, []) || [];
        const shown = remixes.map((r, i) => ({ key: i, what: String(r.title || '').slice(0, 120), axis: r.axis }));
        for (const u of json(s.used, []) || []) {
          const k = Number(u.k);
          if (!Number.isInteger(k) || !remixes[k]) { skip('remix_sets'); continue; }
          const msg = u.mid ? all('SELECT created_at FROM adapt_messages WHERE id = ? AND brand_id = ?', u.mid, brand)[0] : null;
          put('remix_sets', { kind: 'decide', action: 'pick', subject: { type: 'remix_set', id: s.id }, dedupeKey: `remix_sets:${s.id}:use:${k}`, at: iso(msg?.created_at || s.finished_at || s.created_at),
            payload: { chosen: k, shown, losers: shown.map((x) => x.key).filter((x) => x !== k), radar_item: s.radar_item_id } }, { userId: num(u.by ?? s.created_by) });
        }
      }
    },

    // productions made from an adaptation: live key productions:<id>:pick:<g> (g = the id's picks so far), so skipped by
    // subject. For a first pick this is the same as the key match (live :0 is the backfill key), so it is redundant there;
    // it only matters for a pick on a reused production id (live :1 or more), which no test builds. The losers are the
    // adaptations the save has now, hence approx.
    productions_pick() {
      for (const p of all(`SELECT p.*, r.analysis FROM productions p LEFT JOIN radar_items r ON r.id = p.radar_item_id AND r.brand_id = p.brand_id
        WHERE p.brand_id = ? AND p.radar_item_id IS NOT NULL AND p.adaptation IS NOT NULL AND p.parent_id IS NULL
          AND (p.kind IN ('generate', 'carousel') OR (p.kind = 'upload' AND p.upload_source = 'original')) ORDER BY p.id`, brand)) {
        if (picked(p.id)) { skip('productions_pick'); continue; }
        const list = (json(p.analysis, null)?.adaptations || []).map((x, i) => ({ key: i, what: String(x?.title || x?.hook || '').slice(0, 120) }));
        const original = p.kind === 'upload', chosen = original ? 'original' : Number(p.adaptation);
        put('productions_pick', { kind: 'decide', action: 'pick', subject: { type: p.kind === 'carousel' ? 'carousel' : 'production', id: p.id }, dedupeKey: `productions:${p.id}:pick:0`, at: iso(p.created_at),
          payload: { chosen, shown: list, losers: list.map((x) => x.key).filter((k) => k !== chosen), radar_item: p.radar_item_id, ...(original ? { adaptation: Number(p.adaptation) } : {}), approx: true } },
        { userId: num(p.created_by), vetto: Boolean(p.auto) });
      }
    },

    // adapt_messages: a say is adapt_messages:<id>:say:<k> live (k brand-wide), so skipped by payload.message_id
    adapt_say() {
      for (const m of all(`SELECT * FROM adapt_messages WHERE brand_id = ? AND role = 'user' ORDER BY id`, brand)) {
        const live = db.prepare(`SELECT 1 FROM learning_events WHERE brand_id = ? AND kind = 'say' AND action = 'message' AND json_extract(payload, '$.message_id') = ? LIMIT 1`).get(brand, m.id);
        if (live) { skip('adapt_say'); continue; }
        put('adapt_say', { kind: 'say', action: 'message', subject: { type: 'radar_item', id: m.radar_item_id }, dedupeKey: `adapt_messages:${m.id}:say:backfill`, at: iso(m.created_at),
          payload: { channel: 'adapt', text: m.text, role: 'user', message_id: m.id, ...(m.parts ? { directions: true } : {}) } }, { userId: num(m.user_id), vetto: Boolean(m.parts) });
      }
    },
    // a saved plan: live key adapt_messages:<id>:keep:<k> (k brand-wide), skipped when the plan already has a keep
    adapt_keep() {
      for (const m of all(`SELECT * FROM adapt_messages WHERE brand_id = ? AND saved_as IS NOT NULL ORDER BY id`, brand)) {
        const subject = { type: 'adapt_plan', id: m.id }, plan = json(m.plan, {}) || {};
        if (decided(subject)) { skip('adapt_keep'); continue; }
        put('adapt_keep', { kind: 'decide', action: 'keep', subject, dedupeKey: `adapt_messages:${m.id}:keep:0`, at: iso(m.created_at),
          payload: { what: plan.hook || plan.title || plan.idea || 'chat plan', verdict_label: 'saved as adaptation', adaptation: m.saved_as, mode: m.mode, radar_item_id: m.radar_item_id } });
      }
    },

    // carousel words against the brief's beats, as lib/decisions.js reads them. Live saves have no key. A carousel with a
    // live edit is skipped WHOLE, on purpose: its live edits compare against the slides before each save, so the beat
    // comparison here would say the same change again from a different "before".
    carousel_edits() {
      for (const p of all(`SELECT id, brief, slides, created_at FROM productions WHERE brand_id = ? AND kind = 'carousel' AND brief IS NOT NULL ORDER BY id`, brand)) {
        const liveEdit = db.prepare(`SELECT 1 FROM learning_events WHERE brand_id = ? AND kind = 'change' AND action = 'edit' AND subject_type = 'carousel' AND subject_id = ? AND source = 'live' LIMIT 1`).get(brand, String(p.id));
        const beats = json(p.brief, {})?.timed_beats || [], changes = [];
        (json(p.slides, []) || []).forEach((s, i) => {
          const was = String(beats[i]?.on_screen || '').trim(), now = String(s?.text || '').trim();
          if (was && now && was !== now) changes.push({ field: `slides[${i}].text`, before: was, after: now });
        });
        if (liveEdit || !changes.length) { skip('carousel_edits'); continue; }
        put('carousel_edits', { kind: 'change', action: 'edit', subject: { type: 'carousel', id: p.id }, dedupeKey: `carousels:${p.id}:edit:backfill`, at: iso(p.created_at), payload: { changes } });
      }
    },

    // picture_jobs: live key picture_jobs:<id>; a batch that failed before it started was never recorded live
    picture_jobs() {
      for (const j of all(`SELECT * FROM picture_jobs WHERE brand_id = ? ORDER BY id`, brand)) {
        if (String(j.error || '').startsWith('Not started:')) { skip('picture_jobs'); continue; }
        put('picture_jobs', { kind: 'change', action: 'repaint', subject: { type: 'picture_job', id: j.id }, dedupeKey: `picture_jobs:${j.id}`, at: iso(j.approved_at),
          payload: { target: j.target, mode: j.mode, instruction: String(j.note || '').trim(), usd: j.usd, production: j.production_id } }, { userId: num(j.approved_by) });
      }
    },

    // posting: a send and a link have the live keys exactly (the key carries the publish or video id, so a key match
    // is enough). A manual post is manual_posts:<mid>:posted:<g> live, so the mid is skipped when it has any key. That
    // skip is the same as a key match for g = 0 (redundant there) and only matters for g >= 1, which no test builds.
    posting_send() {
      for (const p of all(`SELECT * FROM productions WHERE brand_id = ? AND publish_id IS NOT NULL ORDER BY id`, brand)) {
        put('posting_send', { kind: 'decide', action: 'send', subject: { type: 'production', id: p.id }, dedupeKey: `productions:${p.id}:send:${p.publish_id}`, at: iso(p.publish_at),
          payload: { channel: 'tiktok_inbox', publish_id: p.publish_id, account_id: p.tiktok_account_id ?? null } }, { userId: num(p.publish_by) });
      }
    },
    posting_link() {
      for (const p of all(`SELECT * FROM productions WHERE brand_id = ? AND tiktok_video_id IS NOT NULL ORDER BY id`, brand)) {
        put('posting_link', { kind: 'outcome', action: 'posted', subject: { type: 'production', id: p.id }, dedupeKey: `productions:${p.id}:posted:${p.tiktok_video_id}`, at: iso(p.tiktok_linked_at),
          payload: { posted: true, how: 'link' } });
      }
    },
    posting_manual() {
      for (const m of all(`SELECT * FROM hand_posts WHERE brand_id = ? ORDER BY id`, brand)) {
        if (db.prepare('SELECT 1 FROM learning_events WHERE brand_id = ? AND dedupe_key >= ? AND dedupe_key < ? LIMIT 1').get(brand, `manual_posts:${m.id}:`, `manual_posts:${m.id};`)) { skip('posting_manual'); continue; }
        put('posting_manual', { kind: 'outcome', action: 'posted', subject: { type: 'production', id: m.production_id }, dedupeKey: `manual_posts:${m.id}:posted:0`, at: iso(m.posted_at),
          payload: { posted: true, how: 'manual' } }, { userId: num(m.posted_by) });
      }
    },

    // sprint decisions (no live capture yet: when it is added it must reuse decide/sprint_decision and decisions:<id>) and what Claude cost
    sprint_decisions() {
      for (const d of all(`SELECT * FROM decisions WHERE brand_id = ? ORDER BY id`, brand)) {
        put('sprint_decisions', { kind: 'decide', action: 'sprint_decision', subject: { type: 'sprint', id: d.sprint_id }, dedupeKey: `decisions:${d.id}`, at: iso(d.created_at),
          payload: { outcome: d.outcome, evaluation: json(d.evaluation, d.evaluation), note: d.note || '', variant_id: d.variant_id ?? null } }, { userId: num(d.decided_by) });
      }
    },
    generations() {
      for (const g of all(`SELECT * FROM generations WHERE brand_id = ? ORDER BY id`, brand)) {
        put('generations', { kind: 'cost', action: 'generation', subject: { type: 'generation', id: g.id }, dedupeKey: `generations:${g.id}`, at: iso(g.created_at),
          payload: { task: g.task, ref_id: g.ref_id ?? null, model: g.model, usd: g.cost_usd ?? null, usage: { input: g.input_tokens ?? null, output: g.output_tokens ?? null }, ms: g.ms ?? null, stop_reason: g.stop_reason ?? null, generation_id: g.id },
          provenance: { model: g.model, generation_ids: [g.id] } }, { vetto: true });
      }
    },
  };

  // One transaction per source; a source that throws (a row of a shape the code did not expect) is rolled back, named in
  // errors, and the others still run.
  const errors = [];
  for (const [name, fn] of Object.entries(steps)) {
    sources[name] ||= { new: 0, skipped: 0, failed: 0 };
    const was = { ...sources[name] }, plan = [new Set(planned), new Set(plannedKeys)];
    try { if (dryRun) fn(); else tx(fn); } catch (e) {
      Object.assign(sources[name], was);
      planned.clear(); plan[0].forEach((x) => planned.add(x));          // a rolled-back source leaves no plan behind
      plannedKeys.clear(); plan[1].forEach((x) => plannedKeys.add(x));
      errors.push({ source: name, message: String(e?.message || e) });
    }
  }
  const total = Object.values(sources).reduce((n, s) => n + s.new, 0);
  return { dryRun, sources, errors, total, lost: LOST };
}
