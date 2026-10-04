// Productions: finished videos and statics made in the platform (system/INTEGRATION-PLAN.md, stages 4 and 7).
// Two ways in, both from what the system knows about the brand: the rulebook (Brand brain), the ADC knowledge base,
// the slip-box and what our own tests say (Learnings).
// - generate: one of a Radar save's FeedMe adaptations becomes a shot list (claude.writeScript with the save's format,
//   the adaptation and the mascot on or off), then, after Dumitru approves the estimate, a video: Hypit with the
//   Cloudflare Provider (production/hypit). The monthly cap blocks the click once this month's spend would pass it.
// - upload: someone's own video or photo gets the words written for it (claude.writeOverlay) and the FeedMe design
//   typeset over it, rendered locally with no charge. A photo also gives a 9:16 static.
// Every finished video is checked on this laptop (lib/qa.js): black frames, a frozen picture, sound, loudness, size and
// length, plus a contact sheet. A person picks the song (lib/song.js): a TikTok sound added when posting, or a song file
// mixed in locally as a second video. Both are free.
// Media is copied into the engine's uploads folder and downloaded from the production's page.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { ROOT, UPLOAD_DIR, modes } from './config.js';
import { db, one, all, run, json, brandText, addColumn } from './db.js';
import * as claude from './claude.js';
import * as kb from './knowledge.js';
import * as trace from './trace.js';
import * as playbook from './playbook.js';
import * as shotlist from './shots.js';
import * as hypitSource from './hypit-source.js';
import { scriptIssues } from './copylint.js';
import { learningsText } from './learnings.js';
import { bin } from './videopack.js';
import * as qa from './qa.js';
import * as song from './song.js';

db.exec(`CREATE TABLE IF NOT EXISTS productions (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, radar_item_id INTEGER, adaptation INTEGER, title TEXT, brief TEXT,
  mascot INTEGER NOT NULL DEFAULT 0, duration REAL, auto INTEGER NOT NULL DEFAULT 0,
  script TEXT, script_status TEXT, script_error TEXT,
  upload TEXT, upload_kind TEXT, upload_meta TEXT, overlay TEXT,
  status TEXT NOT NULL DEFAULT 'draft', stage TEXT, error TEXT, build_id TEXT, outputs TEXT NOT NULL DEFAULT '[]',
  estimate_usd REAL, cost_usd REAL, created_by INTEGER, approved_by INTEGER, approved_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
)`);
// The song a person picked (lib/song.js): its kind ('none', 'tiktok' or 'file'), title, link, file, start point in the
// song (seconds), level (dB) and who confirmed the rights to a file. qa holds the checks of the finished videos (lib/qa.js).
for (const c of ['song_kind', 'song_title', 'song_url', 'song_file', 'qa']) addColumn('productions', c, 'TEXT');
for (const c of ['song_start', 'song_gain']) addColumn('productions', c, 'REAL');
addColumn('productions', 'song_rights_by', 'INTEGER');

export const HYPIT_DIR = path.resolve(process.env.ENGINE_HYPIT_DIR || path.join(ROOT, '..', 'production', 'hypit'));
const HYPIT_BIN = process.env.ENGINE_HYPIT_BIN || 'hypit';
export const MONTHLY_CAP_USD = Number(process.env.ENGINE_PRODUCE_MONTHLY_USD ?? 30);
// Published rates on 4 Oct 2026 (production/hypit/packages/provider-cloudflare): about $0.14 a 2K Nano Banana Pro image,
// Seedance 2.0 Mini per second at 720p. Its own sound (generate_audio) has no separate price on the model page (checked
// 4 Oct 2026). Cloudflare bills from prepaid credits; this token cannot read the real spend.
export const RATES = { image: 0.14, second: 0.09 };
export const UPLOAD_MAX_SECONDS = 15;
export const PHOTO_SECONDS = 7;
const log = (...a) => console.log('[production]', ...a);

export const get = id => one('SELECT * FROM productions WHERE id = ?', Number(id));
export const forItem = itemId => all('SELECT * FROM productions WHERE radar_item_id = ? ORDER BY id DESC', itemId);
export const list = (n = 200) => all('SELECT * FROM productions ORDER BY id DESC LIMIT ?', n);

// ---------------------------------------------------------------- the Hypit runner (replaceable in tests)
const strip = s => String(s).replace(/\u001b\[[0-9;]*m/g, '');
const lastLines = (text, n = 4) => strip(text).split('\n').map(l => l.trim()).filter(l => l && !/deprecat/i.test(l)).slice(-n).join(' · ');
// "· Working · 3/12 steps complete · 1 Generating with bytedance/seedance-2.0-mini (…) · 1m 47s" → "3/12 steps · Generating with …"
export function progressOf(line) {
  const parts = strip(line).split(' · ').map(x => x.trim());
  if (!parts.includes('Working')) return null;
  const steps = parts.find(x => /steps complete/.test(x))?.replace(' complete', '');
  const phase = parts.find(x => /^\d+ \D/.test(x))?.replace(/^\d+ /, '');
  return [steps, phase].filter(Boolean).join(' · ') || null;
}

const hypitPath = () => bin(HYPIT_BIN) || (path.isAbsolute(HYPIT_BIN) && fs.existsSync(HYPIT_BIN) ? HYPIT_BIN : null);
export const defaultRunner = {
  available: () => Boolean(hypitPath()),
  build: ({ runFile, onBuild, onProgress }) => new Promise((resolve, reject) => {
    const child = spawn(hypitPath(), ['build', runFile, '--follow'], { cwd: HYPIT_DIR, env: process.env });
    let buildId = null; let tail = '';
    const onLine = line => {
      const id = /\b(bld_[A-Za-z0-9_]+)/.exec(line)?.[1];
      if (id && !buildId) { buildId = id; onBuild?.(id); }
      const p = progressOf(line);
      if (p) onProgress?.(p);
      tail = (tail + line + '\n').slice(-4000);
    };
    readline.createInterface({ input: child.stdout }).on('line', onLine);
    readline.createInterface({ input: child.stderr }).on('line', onLine);
    const timer = setTimeout(() => child.kill('SIGTERM'), 45 * 60 * 1000);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 && /Build complete/.test(strip(tail))) resolve(buildId);
      else reject(new Error(`Hypit build ${buildId || ''} did not complete: ${lastLines(tail)}`.replace(/\s+/g, ' ')));
    });
  }),
  get: ({ build, output, to }) => new Promise((resolve, reject) => {
    execFile(hypitPath(), ['get', build, '--output', output, '--to', to], { cwd: HYPIT_DIR, env: process.env, timeout: 300000 },
      (err, stdout, stderr) => (err ? reject(new Error(`Hypit could not export ${output}: ${lastLines(`${stdout}\n${stderr}`, 2)}`)) : resolve(to)));
  }),
  // { done, outcome: complete | failed | cancelled, phase } from `hypit status --json`. Reads only, so it costs nothing.
  status: build => new Promise((resolve, reject) => {
    execFile(hypitPath(), ['status', build, '--json'], { cwd: HYPIT_DIR, env: process.env, timeout: 60000 }, (err, stdout, stderr) => {
      let b = null;
      try { b = JSON.parse(stdout).build; } catch { /* reported below */ }
      if (!b?.work) return reject(new Error(`Hypit cannot read build ${build}: ${lastLines(`${stdout}\n${stderr}`, 2) || err?.message}`));
      resolve({ done: b.work.state === 'done', outcome: b.work.outcome || null, phase: b.commands?.[0]?.progress?.phase || null });
    });
  }),
};
let runner = defaultRunner;
export const setRunner = r => { runner = r || defaultRunner; };

// What the machine has, so the pages can say why a button is off instead of failing later.
export function readiness() {
  const has = rel => fs.existsSync(path.join(HYPIT_DIR, rel));
  const hypit = runner.available();
  const profile = has('hypit.runtime.json');
  const font = has('assets/fonts/BarlowCondensed-Bold.ttf');
  const cloudflare = Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
  const missing = [!hypit && 'the Hypit CLI (npm install --global @hypit/hypit)', !profile && 'production/hypit/hypit.runtime.json',
    !font && 'production/hypit/assets/fonts/BarlowCondensed-Bold.ttf'].filter(Boolean);
  return { hypit, profile, font, cloudflare, sheet: has('assets/blob-sheet.png'), render: !missing.length, generate: !missing.length && cloudflare,
    missing: [...missing, ...(cloudflare ? [] : ['CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in engine/.env'])] };
}

// ---------------------------------------------------------------- money
export function estimate(script) {
  const shots = script?.shots || [];
  const seconds = shots.reduce((a, s) => a + shotlist.billed(s), 0);
  return { images: shots.length, seconds, usd: Math.round((shots.length * RATES.image + seconds * RATES.second) * 100) / 100 };
}
// This calendar month (UTC): what finished productions cost plus what running ones are expected to cost.
export const monthSpent = () => one(`SELECT COALESCE(SUM(CASE WHEN status = 'done' THEN cost_usd WHEN status = 'running' THEN estimate_usd ELSE 0 END), 0) AS s
  FROM productions WHERE kind = 'generate' AND approved_at >= datetime('now', 'start of month')`).s;

// ---------------------------------------------------------------- generate: a Radar adaptation → shot list → video
export function adaptationOf(item, n) {
  const a = json(item?.analysis, null);
  const ad = a?.adaptations?.[Number(n)];
  return ad ? { analysis: a, adaptation: ad } : null;
}
// What the shot list (writeScript) and the words over an upload (writeOverlay) learn about the save. An adaptation
// written in detail (lib/adapt.js) also brings its timed beats on the original's structure, the on-screen texts, the
// pacing target, the sound and its anchor, so the result follows the original's structure and timing. `duration` is
// the length of what is being made: the beats are scaled to it.
const sec = v => (v === null || v === undefined ? '?' : v);
export function radarSource(a, ad, { duration = null } = {}) {
  const head = `Adapted from a Radar save. Keep only its mechanism; never its footage, sound, characters or caption.
- Format: ${a.format_name || '-'}. ${a.format_definition || ''}
- Why it holds attention: ${a.mechanics || '-'}
- Keep: ${a.keep || '-'}
- Avoid: ${a.avoid || '-'}`;
  if (!ad.deep || !ad.timed_beats?.length) return `${head}\n- The adaptation: "${ad.title}". Beats: ${ad.beats || '-'}. Why: ${ad.why || '-'}`;
  const p = ad.pacing || {};
  const o = ad.original;
  const scale = duration && p.duration_s && Math.abs(duration - p.duration_s) >= 0.5 ? ` They were timed for ${p.duration_s} s; this one is ${duration} s: scale every time in the same proportions.` : '';
  return `${head}
- The adaptation: "${ad.title}". ${ad.idea || ''}
- Its anchor (what only FeedMe has; keep it): ${ad.anchor || '-'}${ad.anchor_words ? ` ("${ad.anchor_words}")` : ''}
- Funnel stage: ${ad.funnel || '-'}; use: ${ad.use || '-'}; format: ${ad.format || '-'}; made by: ${ad.route || '-'}.
- Timed beats, rebuilt on the original's structure. Keep their order, their timing and the on-screen texts word for word.${scale}
${ad.timed_beats.map(b => `  ${b.t || '?'} · ${b.role || '-'} · ${b.ours}${b.on_screen ? ` · on screen: "${b.on_screen}"` : ''}`).join('\n')}
- Pacing target: ${sec(p.duration_s)} s, ${sec(p.cuts)} cuts, ${sec(p.words_per_second)} spoken words a second${o ? ` (the original: ${claude.pacingText(o)})` : ''}.
- Sound: ${ad.sound ? `${ad.sound.kind === 'tiktok' ? `the TikTok sound "${ad.sound.name}", added when posting: leave room for it, no music in the video` : `ambience: ${ad.sound.name}`}${ad.sound.note ? `. ${ad.sound.note}` : ''}` : '-'}
- Hook: ${ad.hook} | caption: ${ad.caption || '-'} | end card: ${ad.cta || '-'}
- Why: ${ad.why || '-'}
- Risk to avoid: ${ad.risk || '-'}${ad.film_list?.length ? `\n- What the team was asked to film: ${ad.film_list.map(f => `${f.shot}${f.duration_s ? ` (${f.duration_s} s)` : ''}`).join('; ')}` : ''}`;
}

// A shot list for one adaptation. The last draft for it is rewritten while nothing was made from it yet.
// Without a valid length, an adaptation written in detail gets the script length closest to its pacing target.
export const defaultDuration = ad => {
  const target = Number(ad?.pacing?.duration_s);
  return target > 0 ? claude.SCRIPT_DURATIONS.reduce((b, x) => (Math.abs(x - target) < Math.abs(b - target) ? x : b)) : 10;
};
export function develop(itemId, n, { mascot, duration, userId = null, auto = false } = {}) {
  const item = one('SELECT * FROM radar_items WHERE id = ?', Number(itemId));
  const found = adaptationOf(item, n);
  if (!found) throw new Error('This adaptation does not exist.');
  const d = claude.SCRIPT_DURATIONS.includes(Number(duration)) ? Number(duration) : defaultDuration(found.adaptation);
  const m = mascot === undefined || mascot === null ? found.adaptation.mascot === true : Boolean(mascot);
  const last = one(`SELECT * FROM productions WHERE radar_item_id = ? AND adaptation = ? AND kind = 'generate' ORDER BY id DESC LIMIT 1`, item.id, Number(n));
  if (last && ['draft', 'error'].includes(last.status)) {
    if (last.script_status === 'pending') throw new Error('Claude is already writing this shot list.');
    run(`UPDATE productions SET mascot = ?, duration = ?, title = ?, brief = ?, script_status = 'pending', script_error = NULL, status = 'draft', error = NULL WHERE id = ?`,
      m ? 1 : 0, d, found.adaptation.title, JSON.stringify(found.adaptation), last.id);
    return last.id;
  }
  return Number(run(`INSERT INTO productions (kind, radar_item_id, adaptation, title, brief, mascot, duration, auto, script_status, status, created_by)
    VALUES ('generate', ?, ?, ?, ?, ?, ?, ?, 'pending', 'draft', ?)`, item.id, Number(n), found.adaptation.title,
  JSON.stringify(found.adaptation), m ? 1 : 0, d, auto ? 1 : 0, userId).lastInsertRowid);
}

export async function writeScript(id) {
  const p = get(id);
  try {
    const item = one('SELECT * FROM radar_items WHERE id = ?', p.radar_item_id);
    const { analysis: a, adaptation: ad } = adaptationOf(item, p.adaptation);
    const concept = { hook: ad.hook, angle: ad.title, mechanism: a.mechanics || ad.why, format: a.format_name || '', codes_used: p.mascot ? 'mascot (BLOB)' : '' };
    const kbNotes = kb.inspiration('script', [ad.title, ad.hook, ad.beats, a.format_name, a.mechanics].join(' '));
    const sc = await trace.context({ task: 'script', ref_id: item.id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeScript({ concept, brand: brandText(), duration: p.duration, kbNotes, mascot: Boolean(p.mascot),
        source: radarSource(a, ad, { duration: p.duration }), learnings: learningsText() });
      trace.finish({ kb_cited: out.kb_refs, items: out.shots.length });
      return out;
    });
    run(`UPDATE productions SET script = ?, script_status = 'done', script_error = NULL, estimate_usd = ? WHERE id = ?`,
      JSON.stringify({ ...sc, title: ad.title, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }),
      estimate(sc).usd, id);
  } catch (e) {
    log('script', id, e.message);
    run(`UPDATE productions SET script_status = 'error', script_error = ? WHERE id = ?`, e.message, id);
  }
}

// What stops a paid generation (the shot list and the mascot choice), and what only warns: the copy checks, and the
// realism checks of the shot list (lib/shots.js realism, creative/4-create/create-shot-realism.md).
export function checks(p) {
  const sc = json(p.script, null);
  if (!sc) return { blocking: [], warnings: [] };
  const blocking = sc.locked ? shotlist.issues(sc) : ['no shot list: write it again'];
  const blob = sc.locked?.cast?.some(c => c.mascot);
  if (!p.mascot && blob) blocking.push('BLOB appears though the mascot is off: write it again');
  if (p.mascot && sc.locked && !blob) blocking.push('the mascot is on but BLOB is in no shot: write it again');
  const warnings = [...scriptIssues(sc).filter(x => !blocking.includes(x)), ...shotlist.realism(sc)];
  return { blocking, warnings };
}

export function startGenerate(id, userId) {
  const p = get(id);
  if (!p || p.kind !== 'generate') throw new Error('Only a production from a shot list is generated.');
  if (p.status === 'running') throw new Error('It is already being made.');
  if (p.status === 'done') throw new Error('It is already made. Write the shot list again for a new version.');
  if (p.script_status !== 'done') throw new Error('Write the shot list first.');
  const { blocking } = checks(p);
  if (blocking.length) throw new Error(`Fix the shot list first: ${blocking.join('; ')}.`);
  const ready = readiness();
  if (!ready.generate) throw new Error(`Generation is not set up on this machine: ${ready.missing.join(', ')}.`);
  if (p.mascot && !ready.sheet) throw new Error('BLOB\'s reference sheet is missing: copy it to production/hypit/assets/blob-sheet.png.');
  const est = estimate(json(p.script)).usd;
  const spent = monthSpent();
  if (spent + est > MONTHLY_CAP_USD) {
    throw new Error(`This month's cap is $${MONTHLY_CAP_USD}: $${spent.toFixed(2)} is spent or running and this video needs about $${est.toFixed(2)}.`);
  }
  run(`UPDATE productions SET status = 'running', stage = 'starting', error = NULL, outputs = '[]', qa = NULL, build_id = NULL, estimate_usd = ?,
       approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?`, est, userId, id);
  return runGenerated(id);
}

// ---------------------------------------------------------------- the Hypit project of one production
function writeProject(id, build) {
  const dir = path.join(HYPIT_DIR, 'productions', 'engine', `p${id}`);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const d of ['authors', 'runs', 'assets']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const assets = path.relative(path.join(dir, 'authors'), path.join(HYPIT_DIR, 'assets')).split(path.sep).join('/');
  const { svml, recipes } = build({ dir, assets });
  fs.writeFileSync(path.join(dir, 'authors', 'main.svml'), svml);
  fs.writeFileSync(path.join(dir, 'recipes.svs'), recipes);
  fs.writeFileSync(path.join(dir, 'runs', 'final.svrun'), hypitSource.RUN);
  return { dir, runFile: path.relative(HYPIT_DIR, path.join(dir, 'runs', 'final.svrun')) };
}

const buildVideo = (id, project) => runner.build({ runFile: project.runFile,
  onBuild: b => run('UPDATE productions SET build_id = ? WHERE id = ?', b, id), onProgress: s => run('UPDATE productions SET stage = ? WHERE id = ?', s, id) });

// The files of a finished build: the video, and for a photo also the static taken from it at full 1080×1920.
async function collect(p, buildId) {
  run('UPDATE productions SET stage = ? WHERE id = ?', 'exporting the video', p.id);
  const name = `prod-${p.id}-${crypto.randomBytes(6).toString('hex')}.mp4`;
  await runner.get({ build: buildId, output: 'final.video', to: path.join(UPLOAD_DIR, name) });
  const outputs = [{ kind: 'video', file: name, label: 'Video 9:16', mime: 'video/mp4' }];
  if (p.kind === 'upload' && p.upload_kind === 'photo') {
    const beat = json(p.overlay, {}).beats?.[0];
    const at = beat ? (beat.start + beat.end) / 2 : 1;
    const still = `prod-${p.id}-${crypto.randomBytes(6).toString('hex')}.png`;
    await sh('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', path.join(UPLOAD_DIR, name), '-frames:v', '1', path.join(UPLOAD_DIR, still)]);
    outputs.push({ kind: 'image', file: still, label: 'Static 9:16', mime: 'image/png' });
  }
  return outputs;
}

// What a production cost at published rates: a generated video its estimate, an upload nothing (rendered locally).
const costOf = p => (p.kind === 'generate' ? p.estimate_usd : 0);
const save = (id, outputs, cost, buildId, checked) => run(`UPDATE productions SET status = 'done', stage = NULL, error = NULL, outputs = ?, qa = ?, cost_usd = ?,
  build_id = COALESCE(?, build_id), finished_at = CURRENT_TIMESTAMP WHERE id = ?`, JSON.stringify(outputs), JSON.stringify(checked), cost, buildId, id);
// Every finished video is checked before it is shown as ready. The checks never stop it: a failed check is recorded.
async function finish(id, outputs, cost, buildId) {
  run('UPDATE productions SET stage = ? WHERE id = ?', 'checking the video', id);
  const checked = await checkVideos(get(id), outputs);
  save(id, checked.outputs, cost, buildId, checked.qa);
}
const fail = (id, e) => { log(id, e.message); run(`UPDATE productions SET status = 'error', stage = NULL, error = ? WHERE id = ?`, String(e.message).slice(0, 600), id); };

async function runGenerated(id) {
  try {
    const p = get(id);
    const sc = json(p.script);
    const project = writeProject(id, ({ assets }) => hypitSource.generatedSource(sc, { mascot: Boolean(p.mascot), assets }));
    const buildId = await buildVideo(id, project);
    await finish(id, await collect(get(id), buildId), costOf(p), buildId);
  } catch (e) { fail(id, e); }
}

// ---------------------------------------------------------------- picking up a build that outlived the app
// A Hypit build runs in Hypit's own Runtime, so a restart of the app does not stop it, and it has been paid for.
// The engine waits for it and exports the result instead of asking for a new build. This only reads Hypit's status
// and copies files, so it costs nothing. A failed or cancelled build is reported, and only then is "Generate" offered again.
const PICKUP_POLL_MS = Number(process.env.ENGINE_PICKUP_POLL_MS || 15000);
const PICKUP_MAX_MS = 45 * 60 * 1000;
const STILL_RUNNING = 'Hypit may still finish build';
export const canPickUp = p => p?.status === 'error' && Boolean(p.build_id) && String(p.error || '').includes(STILL_RUNNING);

export async function pickUp(id, { pollMs = PICKUP_POLL_MS, maxMs = PICKUP_MAX_MS } = {}) {
  const p = get(id);
  if (!p?.build_id) throw new Error('There is no Hypit build to pick up.');
  run(`UPDATE productions SET status = 'running', stage = ?, error = NULL WHERE id = ?`, `picking up Hypit build ${p.build_id}`, id);
  const t0 = Date.now();
  try {
    for (;;) {
      const s = await runner.status(p.build_id);
      if (s.done) {
        if (s.outcome !== 'complete') throw new Error(`Hypit build ${p.build_id} ended ${s.outcome || 'without a result'}. Generating it again pays again.`);
        return await finish(id, await collect(get(id), p.build_id), costOf(p), p.build_id);
      }
      if (Date.now() - t0 > maxMs) {
        return run(`UPDATE productions SET status = 'error', stage = NULL, error = ? WHERE id = ?`,
          `Still running after ${Math.round(maxMs / 60000)} minutes. ${STILL_RUNNING} ${p.build_id}: pick it up again later.`, id);
      }
      run('UPDATE productions SET stage = ? WHERE id = ?', `Hypit is still making it${s.phase ? `: ${s.phase}` : ''}`, id);
      await new Promise(r => setTimeout(r, pollMs));
    }
  } catch (e) { fail(id, e); }
}

// ---------------------------------------------------------------- upload: someone's video or photo, adapted
function sh(cmd, args, timeout = 120000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve(stdout))));
}
export async function probe(file) {
  const out = JSON.parse(String(await sh('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file])));
  const v = (out.streams || []).find(s => s.codec_type === 'video');
  if (!v) throw new Error('No picture found in the file.');
  const rotated = [90, 270].includes(Math.abs(Number(v.tags?.rotate || v.side_data_list?.find(x => x.rotation !== undefined)?.rotation || 0)));
  return { width: rotated ? v.height : v.width, height: rotated ? v.width : v.height, duration: Number(out.format?.duration) || 0,
    audio: (out.streams || []).some(s => s.codec_type === 'audio') };
}

// What Claude sees: the photo, or six frames of the video on one sheet.
async function pictureFor(file, kind, duration) {
  const args = kind === 'photo'
    ? ['-v', 'error', '-i', file, '-vf', 'scale=w=1024:h=1024:force_original_aspect_ratio=decrease', '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1']
    : ['-v', 'error', '-i', file, '-vf', `fps=${(6 / Math.max(1, duration)).toFixed(4)},scale=320:-2,tile=3x2`, '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'];
  return [{ data: (await sh('ffmpeg', args)).toString('base64') }];
}

export async function createUpload(file, { radarItemId = null, adaptation = null, userId = null } = {}) {
  const kind = String(file.mimetype).startsWith('image/') ? 'photo' : 'video';
  const meta = await probe(file.path);
  if (kind === 'video' && meta.duration < 3) throw new Error('The video is shorter than 3 seconds.');
  const duration = kind === 'photo' ? PHOTO_SECONDS : Math.round(Math.min(meta.duration, UPLOAD_MAX_SECONDS) * 10) / 10;
  const item = radarItemId ? one('SELECT * FROM radar_items WHERE id = ?', Number(radarItemId)) : null;
  const found = item && adaptation !== null && adaptation !== '' ? adaptationOf(item, adaptation) : null;
  return Number(run(`INSERT INTO productions (kind, radar_item_id, adaptation, title, brief, duration, upload, upload_kind, upload_meta, status, stage, created_by)
    VALUES ('upload', ?, ?, ?, ?, ?, ?, ?, ?, 'writing', 'writing the words', ?)`, item?.id ?? null, found ? Number(adaptation) : null,
  found?.adaptation.title || `Your ${kind}`, found ? JSON.stringify(found.adaptation) : null, duration, path.basename(file.path), kind,
  JSON.stringify(meta), userId).lastInsertRowid);
}

export async function runUpload(id) {
  try {
    const p = get(id);
    const meta = json(p.upload_meta, {});
    const file = path.join(UPLOAD_DIR, p.upload);
    const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ?', p.radar_item_id) : null;
    const found = item && p.adaptation !== null ? adaptationOf(item, p.adaptation) : null;
    const ad = found?.adaptation || null;
    const kbNotes = kb.inspiration('script', [ad?.title, ad?.hook, ad?.beats, found?.analysis?.format_name, p.upload_kind].join(' '));
    const overlay = await trace.context({ task: 'overlay', ref_id: id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeOverlay({ brand: brandText(), kind: p.upload_kind, duration: p.duration,
        images: await pictureFor(file, p.upload_kind, p.duration), adaptation: ad, source: found ? radarSource(found.analysis, ad, { duration: p.duration }) : '',
        kbNotes, learnings: learningsText() });
      trace.finish({ kb_cited: out.kb_refs, items: out.beats.length });
      return out;
    });
    run(`UPDATE productions SET overlay = ?, title = COALESCE(NULLIF(?, ''), title), status = 'running', stage = 'rendering' WHERE id = ?`,
      JSON.stringify(overlay), ad ? '' : overlay.title, id);
    const ext = path.extname(p.upload) || (p.upload_kind === 'photo' ? '.jpg' : '.mp4');
    const project = writeProject(id, ({ dir, assets }) => {
      fs.copyFileSync(file, path.join(dir, 'assets', `upload${ext}`));
      return hypitSource.suppliedSource({ kind: p.upload_kind, src: `../assets/upload${ext}`, ...meta }, overlay, { assets });
    });
    const buildId = await buildVideo(id, project);
    await finish(id, await collect(get(id), buildId), costOf(p), buildId);
  } catch (e) { fail(id, e); }
}

// ---------------------------------------------------------------- checks and the song
const hex = () => crypto.randomBytes(6).toString('hex');
export const baseVideo = p => json(p?.outputs, []).find(o => o.kind === 'video' && !o.song) || null;
export const songVideo = p => json(p?.outputs, []).find(o => o.kind === 'video' && o.song) || null;
// What a video should have: the production's length, and sound unless it is made from a photo or a silent clip.
const expectFor = (p, o) => ({ duration: Number(p.duration) || null,
  sound: Boolean(o.song) || p.kind === 'generate' || (p.upload_kind === 'video' && json(p.upload_meta, {}).audio === true) });

// Checks the videos among `outputs` (only the file `only` when given, keeping the earlier results) and makes the contact
// sheet of the video without the song when there is none yet. Returns the outputs, with the sheet, and the qa record.
async function checkVideos(p, outputs, { only = null } = {}) {
  const before = only ? json(p.qa, {}) || {} : {};
  const record = { videos: { ...(before.videos || {}) }, sheet: before.sheet || null };
  let out = [...outputs];
  try {
    for (const o of out.filter(x => x.kind === 'video' && (!only || x.file === only))) {
      const file = path.join(UPLOAD_DIR, o.file);
      const result = await qa.check(file, expectFor(p, o));
      record.videos[o.file] = { label: o.label, ...result };
      if (!o.song && !record.sheet) {
        const name = `prod-${p.id}-sheet-${hex()}.png`;
        const stamps = await qa.contactSheet(file, path.join(UPLOAD_DIR, name), result.measured);
        out = [...out.filter(x => x.kind !== 'sheet'), { kind: 'sheet', file: name, label: 'Contact sheet', mime: 'image/png' }];
        record.sheet = { file: name, stamps };
      }
    }
  } catch (e) {
    log(p.id, 'checks', e.message);
    record.error = `The checks could not run: ${e.message}`;
  }
  return { outputs: out, qa: record };
}

// What the Radar save says about its own sound (yt-dlp's track and artist, in the video pack), offered as the TikTok sound.
export function suggestedSound(p) {
  if (!p?.radar_item_id) return null;
  const item = one('SELECT url, platform, pack FROM radar_items WHERE id = ?', p.radar_item_id);
  const music = json(item?.pack, null)?.stats?.music;
  return music ? { title: String(music).slice(0, 200), url: item.platform === 'tiktok' ? item.url : null } : null;
}

const mixing = new Set();
const dropSongVideo = id => {
  const p = get(id);
  const old = songVideo(p);
  if (!old) return;
  const checked = json(p.qa, null);
  if (checked?.videos) delete checked.videos[old.file];
  run('UPDATE productions SET outputs = ?, qa = ? WHERE id = ?', JSON.stringify(json(p.outputs, []).filter(o => o.file !== old.file)),
    checked ? JSON.stringify(checked) : null, id);
  fs.rmSync(path.join(UPLOAD_DIR, path.basename(old.file)), { force: true });
};

// The song a person picked. `file` is an uploaded audio file (multer), already in the uploads folder.
// A new song file, or another kind of song, removes the old file and the video mixed with it.
export async function setSong(id, { kind, title, url, start, gain, rights } = {}, file = null, userId = null) {
  const p = get(id);
  if (!p) throw new Error('This production does not exist.');
  if (!song.KINDS.includes(kind)) throw new Error('Pick a TikTok sound, a song file or no song.');
  if (mixing.has(p.id)) throw new Error('The song is being mixed. Try again in a moment.');
  const text = v => String(v ?? '').trim().slice(0, 200);
  if (kind === 'tiktok') {
    if (!text(title)) throw new Error('Write the name of the TikTok sound.');
    if (text(url) && !song.cleanUrl(url)) throw new Error('The link must be a web address (https://…).');
    run(`UPDATE productions SET song_kind = 'tiktok', song_title = ?, song_url = ?, song_file = NULL, song_start = NULL, song_gain = NULL,
      song_rights_by = NULL WHERE id = ?`, text(title), song.cleanUrl(url), p.id);
  } else if (kind === 'file') {
    if (!file && !p.song_file) throw new Error('Choose the song file (mp3, m4a, wav or aac).');
    if (file && !rights) throw new Error('Tick "We have the rights to use this song" first.');
    const from = Math.max(0, Math.round((Number(start) || 0) * 10) / 10);
    const level = song.levelOf(gain).gain;
    const info = await song.audioInfo(path.join(UPLOAD_DIR, path.basename(file?.filename || p.song_file)));
    if (!info.audio) throw new Error('This file has no sound in it.');
    if (from >= info.duration - 0.5) throw new Error(`The song is ${info.duration.toFixed(1)} s long, so it cannot start at ${from} s.`);
    const name = text(title) || (file ? text(path.parse(String(file.originalname || '')).name) : p.song_title) || 'Song';
    run(`UPDATE productions SET song_kind = 'file', song_title = ?, song_url = NULL, song_file = ?, song_start = ?, song_gain = ?,
      song_rights_by = ? WHERE id = ?`, name, file ? file.filename : p.song_file, from, level, file ? userId : p.song_rights_by, p.id);
  } else {
    run(`UPDATE productions SET song_kind = 'none', song_title = NULL, song_url = NULL, song_file = NULL, song_start = NULL, song_gain = NULL,
      song_rights_by = NULL WHERE id = ?`, p.id);
  }
  if (p.song_file && (kind !== 'file' || file)) {
    fs.rmSync(path.join(UPLOAD_DIR, path.basename(p.song_file)), { force: true });
    dropSongVideo(p.id);
  }
}

// "Video with song": the finished video with the song file mixed in on this laptop (ffmpeg, free), then checked.
// The video without the song stays; mixing again replaces the earlier "Video with song".
export async function mixSong(id) {
  const p = get(id);
  if (!p) throw new Error('This production does not exist.');
  if (p.song_kind !== 'file' || !p.song_file) throw new Error('Add a song file first.');
  const base = baseVideo(p);
  if (p.status !== 'done' || !base) throw new Error('The video is not made yet.');
  if (mixing.has(p.id)) throw new Error('The song is already being mixed.');
  mixing.add(p.id);
  try {
    const name = `prod-${p.id}-song-${hex()}.mp4`;
    await song.mix({ video: path.join(UPLOAD_DIR, base.file), song: path.join(UPLOAD_DIR, path.basename(p.song_file)),
      start: p.song_start || 0, gain: p.song_gain || 0, to: path.join(UPLOAD_DIR, name) });
    dropSongVideo(p.id);
    const now = get(p.id);
    const outputs = json(now.outputs, []);
    outputs.splice(outputs.findIndex(o => o.file === base.file) + 1, 0, { kind: 'video', file: name, label: 'Video with song', mime: 'video/mp4', song: true });
    const checked = await checkVideos(now, outputs, { only: name });
    run('UPDATE productions SET outputs = ?, qa = ? WHERE id = ?', JSON.stringify(checked.outputs), JSON.stringify(checked.qa), p.id);
    return name;
  } finally { mixing.delete(p.id); }
}

// ---------------------------------------------------------------- housekeeping
// Jobs live in memory. A Hypit build keeps running in Hypit's own Runtime when the app stops, so its id is kept
// and the engine picks the build up by itself. What had no build yet is marked, to be started again.
export function recover() {
  run(`UPDATE productions SET script_status = 'error', script_error = 'Interrupted by a restart. Write it again.' WHERE script_status = 'pending'`);
  const stopped = all(`SELECT id, build_id FROM productions WHERE status IN ('running', 'writing')`);
  run(`UPDATE productions SET status = 'error', stage = NULL,
    error = 'Interrupted by a restart.' || CASE WHEN build_id IS NULL THEN '' ELSE ' ${STILL_RUNNING} ' || build_id || '.' END
    WHERE status IN ('running', 'writing')`);
  for (const p of stopped.filter(x => x.build_id)) pickUp(p.id).catch(e => log(p.id, e.message));
  return stopped.length;
}

export function remove(id) {
  const p = get(id);
  if (!p) return;
  if (['running', 'writing'].includes(p.status)) throw new Error('It is still being made.');
  for (const f of [p.upload, p.song_file, ...json(p.outputs, []).map(o => o.file)].filter(Boolean)) fs.rmSync(path.join(UPLOAD_DIR, path.basename(f)), { force: true });
  fs.rmSync(path.join(HYPIT_DIR, 'productions', 'engine', `p${p.id}`), { recursive: true, force: true });
  run('DELETE FROM productions WHERE id = ?', p.id);
}

// A file that belongs to a production: its outputs, the upload it was made from and its song file.
export function fileOf(p, name) {
  const files = [p.upload, p.song_file, ...json(p.outputs, []).map(o => o.file)].filter(Boolean);
  return files.includes(path.basename(name)) ? path.join(UPLOAD_DIR, path.basename(name)) : null;
}
