// Background work. Each job records its status in the row it belongs to, so pages can show progress.
import fs from 'node:fs';
import path from 'node:path';
import { one, all, run, tx, brandText, brandVersion, brandSections, json } from './db.js';
import { B, withBrand } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { modes } from './config.js';
import * as claude from './claude.js';
import { oembed } from './tiktok.js';
import * as videopack from './videopack.js';
import { brandFileForRead } from './brand-files.js';
import { currentRules } from './evaluate.js';
import * as kb from './knowledge.js';
import * as playbook from './playbook.js';
import { learningsText } from './learnings.js';
import { teamChoices } from './decisions.js';
import * as trace from './trace.js';
import * as production from './production.js';
import * as adapt from './adapt.js';
import * as remix from './remix.js';
import * as batch from './batch.js';
import * as swaptest from './swaptest.js';
import * as campaigns from './campaigns.js';

const log = (...a) => console.log('[job]', ...a);

// Video packs are heavy (download, ffmpeg, Whisper): run them one at a time.
let packChain = Promise.resolve();
const serial = fn => { const p = packChain.then(fn, fn); packChain = p.catch(() => {}); return p; };

// Public Instagram reels download like TikToks (yt-dlp, no login). When Instagram refuses, the save waits
// for "Analyze again" or a screen recording. A recording (any platform) is measured like a download, then deleted.
const IG_PAUSE_MS = Number(process.env.ENGINE_IG_PAUSE_MS ?? 4000);
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function analyzeRadar(id) {
  const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  if (!item) return;
  const stage = s => run('UPDATE radar_items SET analysis_stage = ? WHERE id = ? AND brand_id = ?', s, id, B());
  // The recording is a file name in the brand's uploads; a row from before the brand folders holds an absolute path.
  const recFile = !item.recording ? null : path.isAbsolute(item.recording) && fs.existsSync(item.recording) ? item.recording
    : brandFileForRead('uploads', path.basename(item.recording), item.brand_id);
  const recording = recFile && fs.existsSync(recFile) ? recFile : null;
  const instagram = item.platform === 'instagram';
  // 'web': a winning ad from the Ads library (lib/library-adapt.js), downloaded only when its link is a video file.
  const web = item.platform === 'web';
  try {
    if (!instagram && !web) {
      stage('reading the TikTok page');
      const meta = await oembed(item.url);
      run(`UPDATE radar_items SET title = COALESCE(?, title), author_name = COALESCE(?, author_name),
           author_url = COALESCE(?, author_url), thumbnail_url = COALESCE(?, thumbnail_url), video_id = COALESCE(?, video_id)
           WHERE id = ? AND brand_id = ?`, meta.title, meta.author_name, meta.author_url, meta.thumbnail_url, meta.video_id, id, B());
    }
    // The same video saved twice (a short link and a full one, or by two people) counts once.
    const markDuplicate = () => {
      const cur = one('SELECT video_id FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
      const first = cur.video_id ? one('SELECT id, pack FROM radar_items WHERE brand_id = ? AND video_id = ? AND id < ? AND duplicate_of IS NULL ORDER BY id LIMIT 1', B(), cur.video_id, id) : null;
      run('UPDATE radar_items SET duplicate_of = ? WHERE id = ? AND brand_id = ?', first ? first.id : null, id, B());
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
        run('UPDATE radar_items SET pack = ? WHERE id = ? AND brand_id = ?', JSON.stringify(pack), id, B());
      } catch (e) {
        log('pack', id, e.message, e.stderr || '');
        run('UPDATE radar_items SET pack = ? WHERE id = ? AND brand_id = ?', JSON.stringify({ failed: true, error: e.message.slice(0, 300) }), id, B());
        // An Instagram save has no caption to fall back on: without the recording there is nothing to analyze.
        if (instagram) throw new Error(`The recording could not be measured: ${e.message.slice(0, 200)}`);
      }
    } else if (donor && !donor.failed) {
      pack = { ...donor, from_item: donor.from_item || original.id };
      run('UPDATE radar_items SET pack = ? WHERE id = ? AND brand_id = ?', JSON.stringify(pack), id, B());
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
          run(`UPDATE radar_items SET analysis_status = 'waiting', analysis_stage = NULL, analysis_error = ? WHERE id = ? AND brand_id = ?`, e.message.slice(0, 300), id, B());
          return;
        }
        const s = pack.stats || {};
        run(`UPDATE radar_items SET pack = ?, title = COALESCE(?, title), author_name = COALESCE(?, author_name), author_url = COALESCE(?, author_url) WHERE id = ? AND brand_id = ?`,
          JSON.stringify(pack), (s.description || s.title || '').slice(0, 300) || null,
          s.channel ? `@${s.channel}` : s.uploader, s.channel ? `https://www.instagram.com/${s.channel}/` : s.uploader_url, id, B());
      } else {
        run(`UPDATE radar_items SET analysis_status = 'waiting', analysis_stage = NULL, analysis_error = NULL WHERE id = ? AND brand_id = ?`, id, B());
        return;
      }
    } else if (videopack.toolStatus().enabled && (!web || /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(item.url))) {
      stage('waiting for the video queue');
      try {
        pack = await serial(() => videopack.buildPack(id, item.url, stage, { platform: web ? 'web' : 'tiktok' }));
        run('UPDATE radar_items SET pack = ?, video_id = COALESCE(video_id, ?) WHERE id = ? AND brand_id = ?', JSON.stringify(pack), pack?.stats?.id || null, id, B());
        if (!original) markDuplicate();
      } catch (e) {
        log('pack', id, e.message, e.stderr || '');
        run('UPDATE radar_items SET pack = ? WHERE id = ? AND brand_id = ?', JSON.stringify({ failed: true, error: e.message.slice(0, 300) }), id, B());
      }
    }
    stage('analyzing');
    await writeAnalysis(id, pack);
    // A new save gets its 3 remixes by itself, once (lib/remix.js auto decides, with its guards); not awaited, so the
    // analysis is done for the page and the Shortcut while they are written.
    spawn(remix.auto(id));
  } catch (e) {
    log('radar', id, e.message);
    run(`UPDATE radar_items SET analysis_status = 'error', analysis_error = ?, analysis_stage = NULL WHERE id = ? AND brand_id = ?`, e.message, id, B());
  } finally {
    if (recording) { fs.rmSync(recording, { force: true }); run('UPDATE radar_items SET recording = NULL WHERE id = ? AND brand_id = ?', id, B()); }
  }
}

// Claude's reading of a save, from its video pack (or the caption and the note only), written to the row, with its four
// parts (lib/parts.js). It writes no adaptations: the team adapts a save part by part (claude.analyzeRadarItem).
async function writeAnalysis(id, pack) {
  const fresh = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  let images = videopack.packImages(id, pack);
  // A picture ad from the Ads library: its own picture, saved with the save, instead of a video's frames.
  const picture = fresh.platform === 'web' && !/\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(fresh.url);
  if (!images.length && picture && await videopack.savePicture(id, [fresh.url, fresh.thumbnail_url])) images = videopack.pictureImages(id);
  const a = await trace.context({ task: 'analysis', ref_id: id }, () => claude.analyzeRadarItem(fresh, brandText(), pack, images));
  // The adaptations written in detail or saved from the chat stay, at their index (lib/adapt.js).
  const latest = one('SELECT analysis FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
  a.adaptations = adapt.keepDeep(json(latest?.analysis, null), a.adaptations);
  run(`UPDATE radar_items SET analysis = ?, analysis_status = 'done', analysis_error = NULL, analysis_mode = ?, analysis_stage = NULL,
       status = CASE WHEN status = 'new' THEN 'analyzed' ELSE status END WHERE id = ? AND brand_id = ?`, JSON.stringify(a), modes.claude, id, B());
}

// Labels an analyzed save again with the current anatomy schema, from the pack it already has: no new download.
// One at a time. If Claude fails, the previous analysis stays and the error is noted.
let labelChain = Promise.resolve();
export function relabelRadar(id) {
  const p = labelChain.then(async () => {
    const item = one('SELECT pack, analysis_status FROM radar_items WHERE id = ? AND brand_id = ?', id, B());
    if (!item || item.analysis_status !== 'done') return;
    const pack = json(item.pack, null);
    run(`UPDATE radar_items SET analysis_status = 'pending', analysis_stage = 'labelling' WHERE id = ? AND brand_id = ?`, id, B());
    try { await writeAnalysis(id, pack && !pack.failed ? pack : null); } catch (e) {
      log('relabel', id, e.message);
      run(`UPDATE radar_items SET analysis_status = 'done', analysis_error = ?, analysis_stage = NULL WHERE id = ? AND brand_id = ?`, `Labelling failed: ${e.message}`, id, B());
    }
  });
  labelChain = p.catch(() => {});
  return p;
}

export async function tensions(runId) {
  try {
    const items = all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal = 'save' AND duplicate_of IS NULL AND created_at >= datetime('now', '-30 days') ORDER BY id DESC LIMIT 150`, B());
    if (!items.length) throw new Error('No saves in the last 30 days.');
    const groups = await claude.groupTensions(items, brandText());
    tx(() => {
      for (const g of groups) {
        run('INSERT INTO tensions (brand_id, run_id, label, summary, item_ids, strength) VALUES (?, ?, ?, ?, ?, ?)',
          B(), runId, g.label, g.summary, JSON.stringify(g.item_ids), g.strength);
      }
      run(`UPDATE tension_runs SET status = 'done', mode = ? WHERE id = ? AND brand_id = ?`, modes.claude, runId, B());
    });
  } catch (e) {
    log('tensions', runId, e.message);
    run(`UPDATE tension_runs SET status = 'error', error = ? WHERE id = ? AND brand_id = ?`, e.message, runId, B());
  }
}

// The Radar saves behind a sprint: its tension's saves, or the latest analyzed ones.
function sprintRadar(sprint) {
  const tension = sprint.tension_id ? one('SELECT * FROM tensions WHERE id = ? AND brand_id = ?', sprint.tension_id, B()) : null;
  const ids = tension ? json(tension.item_ids, []) : [];
  return ids.length
    ? all(`SELECT * FROM radar_items WHERE brand_id = ? AND id IN (${ids.map(() => '?').join(',')})`, B(), ...ids)
    : all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal = 'save' AND analysis_status = 'done' ORDER BY id DESC LIMIT 20`, B());
}

// What Claude gets for a sprint's concepts or lines. The skills test (lib/skilltests.js) switches the skill system off
// with `skills`: the slip-box (playbook) and the ADC notes (kb). Everything else stays the same on both sides:
// the rulebook, the sprint, the Radar saves, the test evidence and the team's recent choices.
export const FULL = { playbook: true, kb: true };
export async function sprintInputs(sprint, { purpose = 'concepts', parent = null, skills = FULL } = {}) {
  const tension = sprint.tension_id ? one('SELECT * FROM tensions WHERE id = ? AND brand_id = ?', sprint.tension_id, B()) : null;
  const angles = json(sprint.angles, []);
  const query = [sprint.core_message, sprint.hypothesis, angles.join(' '), tension?.label, tension?.summary, parent?.hook].join(' ');
  return {
    sprint, rules: currentRules(sprint.id), angles, brand: brandText(), sections: brandSections(), radar: sprintRadar(sprint), parent,
    kbNotes: skills.kb ? await kb.inspiration(purpose === 'lines' ? 'lines' : 'concepts', query) : [],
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

// The swap test (lib/swaptest.js) on rows just saved. It runs after the save, in a trace of its own (no skills side),
// and a failure only leaves the rows unchecked. It measures how branded each one is: nothing is rewritten by itself.
async function swapCheck(table, ids, items, sprintId) {
  try {
    const verdicts = await trace.context({ task: 'swap', sprint_id: sprintId }, () => claude.swapTest(items, brandText()));
    tx(() => ids.forEach((id, i) => verdicts[i] && run(`UPDATE ${table} SET swap_test = ? WHERE id = ? AND brand_id = ?`, JSON.stringify(verdicts[i]), id, B())));
  } catch (e) { log('swap test', table, e.message); }
}

// "Make it more <brand>" on one concept's hook or one line, when a person clicks it: one Claude call (claude.rewriteGeneric).
// The new text replaces the old; swap_rewrite keeps the original, its anchor and its verdict, so "Undo" brings it back.
const MORE = { concepts: { column: 'hook', item: c => ({ kind: 'concept', text: c.hook, format: c.format }) },
  campaign_lines: { column: 'text', item: l => ({ kind: 'line', text: l.text, family: l.family }) } };
export async function moreBrand(table, id) {
  const spec = MORE[table];
  const row = one(`SELECT * FROM ${table} WHERE id = ? AND brand_id = ?`, Number(id), B());
  if (!row) throw new Error('It does not exist.');
  if (swaptest.parseRecord(row.swap_rewrite)?.kept === 'rewrite') throw new Error(`It was already made more ${brandCtx().core.name}: undo it first.`);
  const r = await swaptest.moreBrand({ ...spec.item(row), anchor: row.anchor, anchor_words: row.anchor_words }, json(row.swap_test, null),
    list => trace.context({ task: 'rewrite', sprint_id: row.sprint_id }, () => claude.rewriteGeneric(list, brandText())));
  run(`UPDATE ${table} SET ${spec.column} = ?, anchor = ?, anchor_words = ?, swap_test = NULL, swap_rewrite = ? WHERE id = ? AND brand_id = ?`,
    r.text, r.anchor || row.anchor, r.anchor_words || row.anchor_words, JSON.stringify(r.record), row.id, B());
}
export function undoBrand(table, id) {
  const spec = MORE[table];
  const row = one(`SELECT * FROM ${table} WHERE id = ? AND brand_id = ?`, Number(id), B());
  const r = swaptest.parseRecord(row?.swap_rewrite);
  if (r?.kept !== 'rewrite') throw new Error('There is nothing to undo.');
  run(`UPDATE ${table} SET ${spec.column} = ?, anchor = ?, anchor_words = ?, swap_test = ?, swap_rewrite = NULL WHERE id = ? AND brand_id = ?`,
    r.from, r.anchor ?? row.anchor, r.anchor_words ?? row.anchor_words, r.before ? JSON.stringify(r.before) : null, row.id, B());
}

export async function concepts(sprintId, { parentId = null, count = 12 } = {}) {
  const sprint = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', sprintId, B());
  try {
    const parent = parentId ? one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', parentId, B()) : null;
    const inputs = await sprintInputs(sprint, { parent });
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
      const out = list.map(c => Number(run(`INSERT INTO concepts (brand_id, sprint_id, parent_id, angle, hook, mechanism, format, codes_used, radar_item_ids,
             prescore, prescore_reason, brand_version, source, kb_refs, angle_type, hook_type, awareness_stage, hook_checks, changed,
             kept, playbook_version, hook_audit, message_link, rules_used, anchor, anchor_words) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          B(), sprintId, parentId, c.angle, c.hook, c.mechanism, c.format, c.codes_used, JSON.stringify(c.radar_item_ids),
          c.prescore, c.prescore_reason, v, modes.claude === 'demo' ? 'demo' : 'claude', JSON.stringify(c.kb_refs || []),
          c.angle_type, c.hook_type, c.awareness_stage, c.hook_checks ? JSON.stringify(c.hook_checks) : null,
          c.changed.length ? JSON.stringify(c.changed) : null, c.kept || null, pv, c.hook_audit ? JSON.stringify(c.hook_audit) : null,
          c.message_link || null, JSON.stringify(c.rules_used || []), c.anchor || null, c.anchor_words || null).lastInsertRowid));
      run(`UPDATE sprints SET concepts_status = 'done', concepts_error = NULL WHERE id = ? AND brand_id = ?`, sprintId, B());
      return out;
    });
    await swapCheck('concepts', ids, list.map(c => ({ kind: 'concept', text: c.hook, format: c.format, mechanism: c.mechanism })), sprintId);
  } catch (e) {
    log('concepts', sprintId, e.message);
    run(`UPDATE sprints SET concepts_status = 'error', concepts_error = ? WHERE id = ? AND brand_id = ?`, e.message, sprintId, B());
  }
}

export async function script(conceptId, duration) {
  try {
    const concept = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', conceptId, B());
    const sprint = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', concept.sprint_id, B());
    const kbNotes = await kb.inspiration('script', [concept.hook, concept.angle, concept.mechanism, concept.format, sprint?.core_message].join(' '));
    const s = await trace.context(traceFor('script', { sprint, kbNotes, playbook: true }, { arm: 'full', ref_id: conceptId }), async () => {
      const out = await claude.writeScript({ concept, brand: brandText(), duration, kbNotes });
      trace.finish({ kb_cited: out.kb_refs, items: out.beats.length });
      return out;
    });
    run(`UPDATE concepts SET script = ?, script_status = 'done', script_error = NULL WHERE id = ? AND brand_id = ?`,
      JSON.stringify({ ...s, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }), conceptId, B());
  } catch (e) {
    log('script', conceptId, e.message);
    run(`UPDATE concepts SET script_status = 'error', script_error = ? WHERE id = ? AND brand_id = ?`, e.message, conceptId, B());
  }
}

export async function lines(sprintId, { count = 12 } = {}) {
  const sprint = one('SELECT * FROM sprints WHERE id = ? AND brand_id = ?', sprintId, B());
  try {
    const inputs = await sprintInputs(sprint, { purpose: 'lines' });
    const list = await trace.context(traceFor('lines', inputs, { arm: 'full' }), async () => {
      const out = await claude.writeLines({ ...inputs, count });
      trace.finish({ kb_cited: cited(out), items: out.length });
      return out;
    });
    if (!list.length) throw new Error('Claude did not write any line.');
    const pv = playbook.version();
    const ids = tx(() => {
      const out = list.map(l => Number(run(`INSERT INTO campaign_lines (brand_id, sprint_id, family, text, hook_type, angle_type, why, playbook_version, source, angle, message_link, rules_used, kb_refs, anchor, anchor_words)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), sprintId, l.family, l.text, l.hook_type, l.angle_type, l.why, pv,
          modes.claude === 'demo' ? 'demo' : 'claude', l.angle || null, l.message_link || null, JSON.stringify(l.rules_used || []), JSON.stringify(l.kb_refs || []),
          l.anchor || null, l.anchor_words || null).lastInsertRowid));
      run(`UPDATE sprints SET lines_status = 'done', lines_error = NULL WHERE id = ? AND brand_id = ?`, sprintId, B());
      return out;
    });
    await swapCheck('campaign_lines', ids, list.map(l => ({ kind: 'line', text: l.text, family: l.family })), sprintId);
  } catch (e) {
    log('lines', sprintId, e.message);
    run(`UPDATE sprints SET lines_status = 'error', lines_error = ? WHERE id = ? AND brand_id = ?`, e.message, sprintId, B());
  }
}

// Jobs live in memory, so a restart interrupts them. On startup: Radar analyses are queued again,
// tension runs, concept generation, scripts, campaign lines and the campaign room's steps are marked as interrupted so
// their buttons work again. The resets cover every brand; each piece of work started again runs in its own row's brand.
export function recoverInterrupted() {
  const radar = all(`SELECT id, brand_id FROM radar_items WHERE analysis_status = 'pending' /* every brand */`);
  const t = run(`UPDATE tension_runs SET status = 'error', error = 'Interrupted by a restart. Run it again.' WHERE status = 'pending' /* every brand */`).changes;
  const c = run(`UPDATE sprints SET concepts_status = 'error', concepts_error = 'Interrupted by a restart. Generate again.' WHERE concepts_status = 'pending' /* every brand */`).changes;
  run(`UPDATE sprints SET lines_status = 'error', lines_error = 'Interrupted by a restart. Write them again.' WHERE lines_status = 'pending' /* every brand */`);
  run(`UPDATE concepts SET script_status = 'error', script_error = 'Interrupted by a restart. Write it again.' WHERE script_status = 'pending' /* every brand */`);
  production.recover();
  batch.recover();
  const adapted = adapt.recover() + remix.recover();
  campaigns.recover();
  for (const r of radar) withBrand(r.brand_id, () => spawn(analyzeRadar(r.id)));
  // A new save analysed just before the restart, whose remixes had not started: they start now (still once).
  for (const r of remix.autoPending()) withBrand(r.brand_id, () => spawn(remix.auto(r.id)));
  if (radar.length || t || c) log(`recovered after restart: ${radar.length} radar analyses queued, ${t} tension runs and ${c} concept runs reset`);
  return { radar: radar.length, tensions: Number(t), concepts: Number(c), adapt: adapted };
}

// Fire-and-forget with error capture; returns the promise so tests can await it. The count tells the Cloudflare
// Worker that work is still running, so the container does not sleep under it (lib/health.js).
let running = 0;
export const inFlight = () => running;
export const spawn = p => { running++; return p.catch(e => log('unhandled', e)).finally(() => { running--; }); };
