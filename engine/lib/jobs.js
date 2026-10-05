// Background work. Each job records its status in the row it belongs to, so pages can show progress.
import fs from 'node:fs';
import { one, all, run, tx, brandText, brandVersion, brandSections, json } from './db.js';
import { modes } from './config.js';
import * as claude from './claude.js';
import { oembed } from './tiktok.js';
import * as videopack from './videopack.js';
import { currentRules } from './evaluate.js';
import * as kb from './knowledge.js';
import * as playbook from './playbook.js';
import { learningsText } from './learnings.js';
import { teamChoices } from './decisions.js';
import * as trace from './trace.js';
import * as production from './production.js';
import * as adapt from './adapt.js';
import { LINE_MAX_WORDS } from './copylint.js';

const log = (...a) => console.log('[job]', ...a);

// Video packs are heavy (download, ffmpeg, Whisper): run them one at a time.
let packChain = Promise.resolve();
const serial = fn => { const p = packChain.then(fn, fn); packChain = p.catch(() => {}); return p; };

// Public Instagram reels download like TikToks (yt-dlp, no login). When Instagram refuses, the save waits
// for "Analyze again" or a screen recording. A recording (any platform) is measured like a download, then deleted.
const IG_PAUSE_MS = Number(process.env.ENGINE_IG_PAUSE_MS ?? 4000);
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function analyzeRadar(id) {
  const item = one('SELECT * FROM radar_items WHERE id = ?', id);
  if (!item) return;
  const stage = s => run('UPDATE radar_items SET analysis_stage = ? WHERE id = ?', s, id);
  const recording = item.recording && fs.existsSync(item.recording) ? item.recording : null;
  const instagram = item.platform === 'instagram';
  try {
    if (!instagram) {
      stage('reading the TikTok page');
      const meta = await oembed(item.url);
      run(`UPDATE radar_items SET title = COALESCE(?, title), author_name = COALESCE(?, author_name),
           author_url = COALESCE(?, author_url), thumbnail_url = COALESCE(?, thumbnail_url), video_id = COALESCE(?, video_id)
           WHERE id = ?`, meta.title, meta.author_name, meta.author_url, meta.thumbnail_url, meta.video_id, id);
    }
    // The same video saved twice (a short link and a full one, or by two people) counts once.
    const markDuplicate = () => {
      const cur = one('SELECT video_id FROM radar_items WHERE id = ?', id);
      const first = cur.video_id ? one('SELECT id, pack FROM radar_items WHERE video_id = ? AND id < ? AND duplicate_of IS NULL ORDER BY id LIMIT 1', cur.video_id, id) : null;
      run('UPDATE radar_items SET duplicate_of = ? WHERE id = ?', first ? first.id : null, id);
      return first;
    };
    const original = markDuplicate();
    let pack = null;
    const donor = original?.pack ? JSON.parse(original.pack) : null;
    const own = json(item.pack, null);
    if (recording) {
      if (!videopack.toolStatus().local) throw new Error('ffmpeg is not installed, so the recording cannot be measured.');
      stage('waiting for the video queue');
      try {
        pack = await serial(() => videopack.buildPack(id, item.url, stage, { localFile: recording, stats: json(item.manual_stats, null) }));
        run('UPDATE radar_items SET pack = ? WHERE id = ?', JSON.stringify(pack), id);
      } catch (e) {
        log('pack', id, e.message, e.stderr || '');
        run('UPDATE radar_items SET pack = ? WHERE id = ?', JSON.stringify({ failed: true, error: e.message.slice(0, 300) }), id);
        // An Instagram save has no caption to fall back on: without the recording there is nothing to analyze.
        if (instagram) throw new Error(`The recording could not be measured: ${e.message.slice(0, 200)}`);
      }
    } else if (donor && !donor.failed) {
      pack = { ...donor, from_item: donor.from_item || original.id };
      run('UPDATE radar_items SET pack = ? WHERE id = ?', JSON.stringify(pack), id);
    } else if (instagram) {
      // "Analyze again" reuses the frames already measured; otherwise the public reel is downloaded, no login.
      if (own && !own.failed) pack = own;
      else if (videopack.toolStatus().enabled && process.env.ENGINE_INSTAGRAM_DOWNLOAD !== 'off') {
        stage('waiting for the video queue');
        try {
          // One at a time with a pause after each, so Instagram sees a person's pace, not a burst.
          pack = await serial(async () => {
            try { return await videopack.buildPack(id, item.url, stage, { platform: 'instagram' }); } finally { await sleep(IG_PAUSE_MS); }
          });
        } catch (e) {
          // Without the video there is nothing to analyze (no caption either): wait for a retry or a recording.
          log('pack', id, e.message, e.stderr || '');
          run(`UPDATE radar_items SET analysis_status = 'waiting', analysis_stage = NULL, analysis_error = ? WHERE id = ?`, e.message.slice(0, 300), id);
          return;
        }
        const s = pack.stats || {};
        run(`UPDATE radar_items SET pack = ?, title = COALESCE(?, title), author_name = COALESCE(?, author_name), author_url = COALESCE(?, author_url) WHERE id = ?`,
          JSON.stringify(pack), (s.description || s.title || '').slice(0, 300) || null,
          s.channel ? `@${s.channel}` : s.uploader, s.channel ? `https://www.instagram.com/${s.channel}/` : s.uploader_url, id);
      } else {
        run(`UPDATE radar_items SET analysis_status = 'waiting', analysis_stage = NULL, analysis_error = NULL WHERE id = ?`, id);
        return;
      }
    } else if (videopack.toolStatus().enabled) {
      stage('waiting for the video queue');
      try {
        pack = await serial(() => videopack.buildPack(id, item.url, stage));
        run('UPDATE radar_items SET pack = ?, video_id = COALESCE(video_id, ?) WHERE id = ?', JSON.stringify(pack), pack?.stats?.id || null, id);
        if (!original) markDuplicate();
      } catch (e) {
        log('pack', id, e.message, e.stderr || '');
        run('UPDATE radar_items SET pack = ? WHERE id = ?', JSON.stringify({ failed: true, error: e.message.slice(0, 300) }), id);
      }
    }
    stage('analyzing');
    await writeAnalysis(id, pack);
  } catch (e) {
    log('radar', id, e.message);
    run(`UPDATE radar_items SET analysis_status = 'error', analysis_error = ?, analysis_stage = NULL WHERE id = ?`, e.message, id);
  } finally {
    if (recording) { fs.rmSync(recording, { force: true }); run('UPDATE radar_items SET recording = NULL WHERE id = ?', id); }
  }
}

// Claude's reading of a save, from its video pack (or the caption and the note only), written to the row.
// An account study gets the same reading without adaptations (claude.analyzeRadarItem), so no ADC notes for them either.
async function writeAnalysis(id, pack) {
  const fresh = one('SELECT * FROM radar_items WHERE id = ?', id);
  const kbNotes = fresh.signal === 'study' ? []
    : kb.inspiration('adaptations', [fresh.why, fresh.territory, fresh.mechanism, fresh.title, pack?.speech?.text?.slice(0, 600)].join(' '));
  const a = await trace.context({ task: 'analysis', ref_id: id, kb_offered: kbNotes.map(n => n.id) }, async () => {
    const out = await claude.analyzeRadarItem(fresh, brandText(), pack, videopack.packImages(id, pack), kbNotes);
    trace.finish({ kb_cited: out.kb_refs, items: out.adaptations.length });
    return out;
  });
  // The adaptations written in detail or saved from the chat stay, at their index (lib/adapt.js).
  const latest = one('SELECT analysis FROM radar_items WHERE id = ?', id);
  a.adaptations = adapt.keepDeep(json(latest?.analysis, null), a.adaptations);
  run(`UPDATE radar_items SET analysis = ?, analysis_status = 'done', analysis_error = NULL, analysis_mode = ?, analysis_stage = NULL,
       status = CASE WHEN status = 'new' THEN 'analyzed' ELSE status END WHERE id = ?`, JSON.stringify(a), modes.claude, id);
  autoDevelop(id, a);
}

// A new curator save arrives with its strongest adaptation already written as a shot list, ready to generate.
// Only once per save (relabelling does not repeat it), never for account studies or duplicates; a video is never
// generated without someone approving its cost. ENGINE_AUTO_DEVELOP=off turns it off.
function autoDevelop(id, a) {
  const item = one('SELECT signal, duplicate_of FROM radar_items WHERE id = ?', id);
  if (process.env.ENGINE_AUTO_DEVELOP === 'off' || item.signal !== 'save' || item.duplicate_of || !a.adaptations?.length) return;
  if (production.forItem(id).length) return;
  spawn(production.writeScript(production.develop(id, 0, { auto: true })));
}

// Labels an analyzed save again with the current anatomy schema, from the pack it already has: no new download.
// One at a time. If Claude fails, the previous analysis stays and the error is noted.
let labelChain = Promise.resolve();
export function relabelRadar(id) {
  const p = labelChain.then(async () => {
    const item = one('SELECT pack, analysis_status FROM radar_items WHERE id = ?', id);
    if (!item || item.analysis_status !== 'done') return;
    const pack = json(item.pack, null);
    run(`UPDATE radar_items SET analysis_status = 'pending', analysis_stage = 'labelling' WHERE id = ?`, id);
    try { await writeAnalysis(id, pack && !pack.failed ? pack : null); } catch (e) {
      log('relabel', id, e.message);
      run(`UPDATE radar_items SET analysis_status = 'done', analysis_error = ?, analysis_stage = NULL WHERE id = ?`, `Labelling failed: ${e.message}`, id);
    }
  });
  labelChain = p.catch(() => {});
  return p;
}

export async function tensions(runId) {
  try {
    const items = all(`SELECT * FROM radar_items WHERE signal = 'save' AND duplicate_of IS NULL AND created_at >= datetime('now', '-30 days') ORDER BY id DESC LIMIT 150`);
    if (!items.length) throw new Error('No saves in the last 30 days.');
    const groups = await claude.groupTensions(items, brandText());
    tx(() => {
      for (const g of groups) {
        run('INSERT INTO tensions (run_id, label, summary, item_ids, strength) VALUES (?, ?, ?, ?, ?)',
          runId, g.label, g.summary, JSON.stringify(g.item_ids), g.strength);
      }
      run(`UPDATE tension_runs SET status = 'done', mode = ? WHERE id = ?`, modes.claude, runId);
    });
  } catch (e) {
    log('tensions', runId, e.message);
    run(`UPDATE tension_runs SET status = 'error', error = ? WHERE id = ?`, e.message, runId);
  }
}

// The Radar saves behind a sprint: its tension's saves, or the latest analyzed ones.
function sprintRadar(sprint) {
  const tension = sprint.tension_id ? one('SELECT * FROM tensions WHERE id = ?', sprint.tension_id) : null;
  const ids = tension ? json(tension.item_ids, []) : [];
  return ids.length
    ? all(`SELECT * FROM radar_items WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids)
    : all(`SELECT * FROM radar_items WHERE signal = 'save' AND analysis_status = 'done' ORDER BY id DESC LIMIT 20`);
}

// What Claude gets for a sprint's concepts or lines. The skills test (lib/skilltests.js) switches the skill system off
// with `skills`: the slip-box (playbook) and the ADC notes (kb). Everything else stays the same on both sides:
// the rulebook, the sprint, the Radar saves, the test evidence and the team's recent choices.
export const FULL = { playbook: true, kb: true };
export function sprintInputs(sprint, { purpose = 'concepts', parent = null, skills = FULL } = {}) {
  const tension = sprint.tension_id ? one('SELECT * FROM tensions WHERE id = ?', sprint.tension_id) : null;
  const angles = json(sprint.angles, []);
  const query = [sprint.core_message, sprint.hypothesis, angles.join(' '), tension?.label, tension?.summary, parent?.hook].join(' ');
  return {
    sprint, rules: currentRules(sprint.id), angles, brand: brandText(), sections: brandSections(), radar: sprintRadar(sprint), parent,
    kbNotes: skills.kb ? kb.inspiration(purpose === 'lines' ? 'lines' : 'concepts', query) : [],
    playbook: skills.playbook, learnings: learningsText(), teamChoices: teamChoices(),
  };
}

// The trace context for a generation: which notes went into the prompt.
export const traceFor = (task, inputs, extra = {}) => ({
  task, sprint_id: inputs.sprint?.id ?? null, kb_offered: inputs.kbNotes.map(n => n.id),
  playbook_version: inputs.playbook ? playbook.version() : null,
  playbook_notes: inputs.playbook ? playbook.idsForTask(task) : [], ...extra,
});
const cited = list => list.flatMap(x => x.kb_refs || []);
const wordCount = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;

// The swap test (lib/swaptest.js) on rows just saved. It runs after the save, in a trace of its own (no skills side),
// and a failure only leaves the rows unchecked. What another brand could post then gets one rewrite (rewriteGeneric).
async function swapCheck(table, ids, items, sprintId, column) {
  try {
    const verdicts = await trace.context({ task: 'swap', sprint_id: sprintId }, () => claude.swapTest(items, brandText()));
    tx(() => ids.forEach((id, i) => verdicts[i] && run(`UPDATE ${table} SET swap_test = ? WHERE id = ?`, JSON.stringify(verdicts[i]), id)));
    await rewriteGeneric(table, column, items.map((x, i) => ({ ...x, id: ids[i], verdict: verdicts[i] })), sprintId);
  } catch (e) { log('swap test', table, e.message); }
}

// Every item judged "any food app" or "any brand" is rewritten once on a FeedMe anchor and judged again. The rewrite
// replaces the text only when the judge then says only FeedMe could post it; otherwise the original stays. Either way
// `swap_rewrite` records both versions, so Gate 1 shows what changed. Never more than one rewrite: no loop, no runaway cost.
async function rewriteGeneric(table, column, items, sprintId) {
  const failed = items.filter(x => ['category', 'anyone'].includes(x.verdict?.verdict));
  if (!failed.length) return;
  const rewrites = await trace.context({ task: 'rewrite', sprint_id: sprintId }, () =>
    claude.rewriteGeneric(failed.map(x => ({ ...x, words: x.verdict.words, who: x.verdict.who })), brandText()));
  // A rewrite must keep the length: a line stays within its family's limit, a hook within a third more words (at least 8).
  const fits = (x, r) => wordCount(r.text) <= (x.kind === 'line' ? LINE_MAX_WORDS[x.family] || 8 : Math.max(8, Math.ceil(wordCount(x.text) * 1.34)));
  const tooLong = failed.map((x, i) => ({ ...x, rewrite: rewrites[i] })).filter(x => x.rewrite && !fits(x, x.rewrite));
  if (tooLong.length) tx(() => tooLong.forEach(x => run(`UPDATE ${table} SET swap_rewrite = ? WHERE id = ?`,
    JSON.stringify({ kept: 'original', reason: 'too long', from: x.text, to: x.rewrite.text, changed: x.rewrite.changed, before: x.verdict, after: null }), x.id)));
  const tried = failed.map((x, i) => ({ ...x, rewrite: rewrites[i] })).filter(x => x.rewrite && fits(x, x.rewrite));
  if (!tried.length) return;
  const again = await trace.context({ task: 'swap', sprint_id: sprintId }, () =>
    claude.swapTest(tried.map(x => ({ ...x, text: x.rewrite.text })), brandText()));
  tx(() => tried.forEach((x, i) => {
    const after = again[i] || null;
    const kept = after?.verdict === 'ours' ? 'rewrite' : 'original';
    const record = JSON.stringify({ kept, from: x.text, to: x.rewrite.text, changed: x.rewrite.changed, before: x.verdict, after });
    if (kept === 'rewrite') {
      run(`UPDATE ${table} SET ${column} = ?, anchor = ?, anchor_words = ?, swap_test = ?, swap_rewrite = ? WHERE id = ?`,
        x.rewrite.text, x.rewrite.anchor, x.rewrite.anchor_words, JSON.stringify(after), record, x.id);
    } else run(`UPDATE ${table} SET swap_rewrite = ? WHERE id = ?`, record, x.id);
  }));
  log('swap test', table, `${tried.length} rewritten, ${tried.filter((x, i) => again[i]?.verdict === 'ours').length} kept`);
}

export async function concepts(sprintId, { parentId = null, count = 12 } = {}) {
  const sprint = one('SELECT * FROM sprints WHERE id = ?', sprintId);
  try {
    const parent = parentId ? one('SELECT * FROM concepts WHERE id = ?', parentId) : null;
    const inputs = sprintInputs(sprint, { parent });
    const task = parent ? 'iterate' : 'concepts';
    const list = await trace.context(traceFor(task, inputs, { arm: 'full' }), async () => {
      const out = await claude.generateConcepts({ ...inputs, count });
      trace.finish({ kb_cited: cited(out), items: out.length });
      return out;
    });
    if (!list.length) throw new Error('Claude did not propose any concept.');
    const v = brandVersion();
    const pv = playbook.version();
    const ids = tx(() => {
      const out = list.map(c => Number(run(`INSERT INTO concepts (sprint_id, parent_id, angle, hook, mechanism, format, codes_used, radar_item_ids,
             prescore, prescore_reason, brand_version, source, kb_refs, angle_type, hook_type, awareness_stage, hook_checks, changed,
             kept, playbook_version, hook_audit, message_link, rules_used, anchor, anchor_words) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sprintId, parentId, c.angle, c.hook, c.mechanism, c.format, c.codes_used, JSON.stringify(c.radar_item_ids),
          c.prescore, c.prescore_reason, v, modes.claude === 'demo' ? 'demo' : 'claude', JSON.stringify(c.kb_refs || []),
          c.angle_type, c.hook_type, c.awareness_stage, c.hook_checks ? JSON.stringify(c.hook_checks) : null,
          c.changed.length ? JSON.stringify(c.changed) : null, c.kept || null, pv, c.hook_audit ? JSON.stringify(c.hook_audit) : null,
          c.message_link || null, JSON.stringify(c.rules_used || []), c.anchor || null, c.anchor_words || null).lastInsertRowid));
      run(`UPDATE sprints SET concepts_status = 'done', concepts_error = NULL WHERE id = ?`, sprintId);
      return out;
    });
    await swapCheck('concepts', ids, list.map(c => ({ kind: 'concept', text: c.hook, format: c.format, mechanism: c.mechanism })), sprintId, 'hook');
  } catch (e) {
    log('concepts', sprintId, e.message);
    run(`UPDATE sprints SET concepts_status = 'error', concepts_error = ? WHERE id = ?`, e.message, sprintId);
  }
}

export async function script(conceptId, duration) {
  try {
    const concept = one('SELECT * FROM concepts WHERE id = ?', conceptId);
    const sprint = one('SELECT * FROM sprints WHERE id = ?', concept.sprint_id);
    const kbNotes = kb.inspiration('script', [concept.hook, concept.angle, concept.mechanism, concept.format, sprint?.core_message].join(' '));
    const s = await trace.context(traceFor('script', { sprint, kbNotes, playbook: true }, { arm: 'full', ref_id: conceptId }), async () => {
      const out = await claude.writeScript({ concept, brand: brandText(), duration, kbNotes });
      trace.finish({ kb_cited: out.kb_refs, items: out.beats.length });
      return out;
    });
    run(`UPDATE concepts SET script = ?, script_status = 'done', script_error = NULL WHERE id = ?`,
      JSON.stringify({ ...s, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }), conceptId);
  } catch (e) {
    log('script', conceptId, e.message);
    run(`UPDATE concepts SET script_status = 'error', script_error = ? WHERE id = ?`, e.message, conceptId);
  }
}

export async function lines(sprintId, { count = 12 } = {}) {
  const sprint = one('SELECT * FROM sprints WHERE id = ?', sprintId);
  try {
    const inputs = sprintInputs(sprint, { purpose: 'lines' });
    const list = await trace.context(traceFor('lines', inputs, { arm: 'full' }), async () => {
      const out = await claude.writeLines({ ...inputs, count });
      trace.finish({ kb_cited: cited(out), items: out.length });
      return out;
    });
    if (!list.length) throw new Error('Claude did not write any line.');
    const pv = playbook.version();
    const ids = tx(() => {
      const out = list.map(l => Number(run(`INSERT INTO campaign_lines (sprint_id, family, text, hook_type, angle_type, why, playbook_version, source, angle, message_link, rules_used, kb_refs, anchor, anchor_words)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, sprintId, l.family, l.text, l.hook_type, l.angle_type, l.why, pv,
          modes.claude === 'demo' ? 'demo' : 'claude', l.angle || null, l.message_link || null, JSON.stringify(l.rules_used || []), JSON.stringify(l.kb_refs || []),
          l.anchor || null, l.anchor_words || null).lastInsertRowid));
      run(`UPDATE sprints SET lines_status = 'done', lines_error = NULL WHERE id = ?`, sprintId);
      return out;
    });
    await swapCheck('campaign_lines', ids, list.map(l => ({ kind: 'line', text: l.text, family: l.family })), sprintId, 'text');
  } catch (e) {
    log('lines', sprintId, e.message);
    run(`UPDATE sprints SET lines_status = 'error', lines_error = ? WHERE id = ?`, e.message, sprintId);
  }
}

// Jobs live in memory, so a restart interrupts them. On startup: Radar analyses are queued again,
// tension runs, concept generation, scripts and campaign lines are marked as interrupted so their buttons work again.
export function recoverInterrupted() {
  const radar = all(`SELECT id FROM radar_items WHERE analysis_status = 'pending'`);
  const t = run(`UPDATE tension_runs SET status = 'error', error = 'Interrupted by a restart. Run it again.' WHERE status = 'pending'`).changes;
  const c = run(`UPDATE sprints SET concepts_status = 'error', concepts_error = 'Interrupted by a restart. Generate again.' WHERE concepts_status = 'pending'`).changes;
  run(`UPDATE sprints SET lines_status = 'error', lines_error = 'Interrupted by a restart. Write them again.' WHERE lines_status = 'pending'`);
  run(`UPDATE concepts SET script_status = 'error', script_error = 'Interrupted by a restart. Write it again.' WHERE script_status = 'pending'`);
  production.recover();
  const adapted = adapt.recover();
  for (const r of radar) spawn(analyzeRadar(r.id));
  if (radar.length || t || c) log(`recovered after restart: ${radar.length} radar analyses queued, ${t} tension runs and ${c} concept runs reset`);
  return { radar: radar.length, tensions: Number(t), concepts: Number(c), adapt: adapted };
}

// Fire-and-forget with error capture; returns the promise so tests can await it.
export const spawn = p => p.catch(e => log('unhandled', e));
