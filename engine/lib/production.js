// Productions: finished videos and statics made in the platform.
// Two ways in, both from what the system knows about the brand: the rulebook (Brand brain), the ADC knowledge base,
// the slip-box and what our own tests say (Learnings).
// - generate: one of a Radar save's brand adaptations becomes a shot list (claude.writeScript with the save's format,
//   the adaptation and the mascot on or off), then, after the approver approves the estimate, a video: Hypit with the
//   Cloudflare Provider (production/hypit). The monthly cap blocks the click once this month's spend would pass it.
// - upload: someone's own video or photo gets the words written for it (claude.writeOverlay) and the brand's design
//   typeset over it, rendered locally with no charge. A photo also gives a 9:16 static.
// Every finished video is checked on this laptop (lib/qa.js): black frames, a frozen picture, sound, loudness, size and
// length, plus a contact sheet. A person picks the song (lib/song.js): a TikTok sound added when posting, or a song file
// mixed in locally as a second video. Both are free.
// Media is copied into the engine's uploads folder and downloaded from the production's page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { ROOT, modes } from './config.js';
import { brandFile, brandFileForRead, uploadDir } from './brand-files.js';
import { db, one, all, run, json, brandText, addColumn, stampPiece } from './db.js';
import { B, withBrand, currentBrand } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import { money } from './market.js';
import { mascotCode } from './prompts/production.js';
import * as claude from './claude.js';
import * as kb from './knowledge.js';
import * as trace from './trace.js';
import * as router from './router.js';
import * as models from './models.js';
import * as playbook from './playbook.js';
import * as shotlist from './shots.js';
import * as hypitSource from './hypit-source.js';
import { scriptIssues } from './copylint.js';
import { learningsText } from './learnings.js';
import { teamChoices, record as recordDecision } from './decisions.js';
import { bin, download as downloadVideo, photoPostId } from './videopack.js';
import * as qa from './qa.js';
import * as song from './song.js';
import * as voice from './voice.js';
import * as loudness from './loudness.js';
import * as spend from './spend.js';
import * as swaptest from './swaptest.js';
import * as endClip from './end-clip.js';
import * as material from './material.js';
import * as clean from './clean.js';
import * as precedents from './precedents.js';
import { FACES, look as lookNamed } from './text-looks.js';
import { recordOverride } from './overrides.js';
import { FONT_FILES, isLook, pieceLook } from './text-looks.js';
import * as layout from './layout.js';
import * as textcheck from './textcheck.js';
import * as characters from './characters.js';
import * as methodChecks from './method-checks.js';
import * as ledger from './ledger.js';

// A brand upload (lib/brand-files.js): upFile to read (brand 1 falls back to the old folder during the one-week window), newFile to write.
const upFile = name => brandFileForRead('uploads', path.basename(String(name)));
const newFile = name => brandFile('uploads', name);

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
// The voice a person picked for a generated video (lib/voice.js; none by default), and the voice as made: its lines,
// files and word timings.
for (const c of ['voice_id', 'voice']) addColumn('productions', c, 'TEXT');
// 'original' when the footage is the Radar save's own video (fromOriginal); 'character' when it is one of our characters put
// in a video or a photo (lib/character-swap.js); empty for the team's own upload.
addColumn('productions', 'upload_source', 'TEXT');
// A piece made with one of our characters (lib/characters.js): `character_id`, `is_ai` = 1 (lib/ads.js aiOf reads it before
// anything else), and `ai_label_default` = 1: the AI label tick starts ticked when it is posted.
addColumn('productions', 'character_id', 'TEXT');
addColumn('productions', 'is_ai', 'INTEGER');
addColumn('productions', 'ai_label_default', 'INTEGER');
export function markCharacter(id, characterId) {
  run(`UPDATE productions SET upload_source = 'character', character_id = ?, is_ai = 1, ai_label_default = 1 WHERE id = ? AND brand_id = ?`, characterId, id, B());
}
// The brand end clip a generated video was made with (lib/end-clip.js): { file, duration }, or empty.
addColumn('productions', 'end_clip', 'TEXT');
// The Seedance model the person picked at the cost stop (lib/router.js video.from_brief, by its short key). Empty for a
// piece from before the pick: it was planned on Seedance 2.0 mini, and keeps it.
addColumn('productions', 'video_model', 'TEXT');
// How branded the piece is, chosen by the team (claude.BRANDING: human, light or branded; empty means light), and whether
// its video ends with the brand end clip (1 or 0; empty means: only when it is branded). Variants keep their parent's.
addColumn('productions', 'branding', 'TEXT');
addColumn('productions', 'end_clip_on', 'INTEGER');
// The text look the team picked for the piece (lib/text-looks.js, POST /productions/:id/look; lib/look-choice.js); empty
// means its branding's default. `looks` keeps the looks picked for texts that are not stored with their own words: the
// team's words over the footage, { layer: { "<n>": look } }, numbered from 1 as on the page. Variants keep their parent's.
addColumn('productions', 'look', 'TEXT');
addColumn('productions', 'looks', 'TEXT');
export { pieceLook };
export const withLayerLooks = (p, layers) => {
  const picked = json(p?.looks, {})?.layer || {};
  return layers.map((l, i) => (l.kind === 'text' && isLook(picked[i + 1]) ? { ...l, look: picked[i + 1] } : l));
};
export const brandingOf = p => claude.brandingOf(p?.branding);
export const wantsEndClip = p => (p?.end_clip_on === null || p?.end_clip_on === undefined ? brandingOf(p) === 'branded' : Boolean(p.end_clip_on));
// A variant keeps its parent's choice; a video made before the choice existed kept the clip it was made with.
const keptEndClip = p => ((p?.end_clip_on === null || p?.end_clip_on === undefined) && json(p?.end_clip, null) ? true : wantsEndClip(p));
// The choice from a form: the box as ticked, or, when the form has none, the default for the level.
export const endClipChoice = (ticked, branding) => (ticked === undefined || ticked === null ? claude.brandingOf(branding) === 'branded' : Boolean(ticked));
// How long a production's video is: a generated one also plays the brand end clip after its shot list.
export const lengthOf = p => Math.round(((Number(p?.duration) || 0) + (p?.kind === 'generate' ? Number(json(p.end_clip, null)?.duration) || 0 : 0)) * 10) / 10;
// The piece's anchor (what only the brand has, claude.ANCHOR_SPEC): the first of `sources` that names one, for the shot
// list and the words over an upload.
export function anchorOf(...sources) {
  const x = sources.find(s => String(s?.anchor || '').trim());
  return x ? { anchor: x.anchor, anchor_words: x.anchor_words || '' } : null;
}
// The team's material from the adaptation chat, as placed on top of the footage (lib/material.js layersFor).
addColumn('productions', 'layers', 'TEXT');
// The build in two steps (PLAN-PRODUCTIE.md 1.5, the section "the build in two steps" below). `step` is 'pictures' or
// 'clips' while a generated video is made that way, empty for a video made in one build before it. `pictures` are the
// first frames waiting for the team's yes: { build, at, frames: [{ n, file, width, height, faces }], hints }. `paid` is every
// paid picture and clip a build gave back, by its Hypit output: { build, key, uses, usd }, so no later build pays for it
// again; `paid_usd` what they cost at published rates. `attempts` keeps every build's outcome and why it failed.
for (const c of ['step', 'pictures', 'paid', 'attempts']) addColumn('productions', c, 'TEXT');
addColumn('productions', 'paid_usd', 'REAL');
// A shot list is written again in place while nothing was made from it: a draft, a failure, or pictures waiting for a yes.
export const REWRITABLE = ['draft', 'error', 'pictures'];

export const HYPIT_DIR = path.resolve(process.env.ENGINE_HYPIT_DIR || path.join(ROOT, '..', 'production', 'hypit'));
const HYPIT_BIN = process.env.ENGINE_HYPIT_BIN || 'hypit';
export const MONTHLY_CAP_USD = Number(process.env.ENGINE_PRODUCE_MONTHLY_USD ?? 30);
// A 2K Nano Banana Pro image, and a second of the video of a piece nobody picked a model for (Seedance 2.0 mini from
// pictures, at 720p), from the one model table through the router (lib/models.js, lib/router.js). Its own sound
// (generate_audio) has no separate price on the model page (checked 4 Oct 2026). Cloudflare bills from prepaid credits;
// this token cannot read the real spend.
export const RATES = { image: router.route('image.picture').usd, second: router.made('video.from_brief', { seconds: 1, input: 'image' }).usd };
// The models the cost stop offers for the clips, best first, and the Hypit model of each (<seedance:FrameVideo model>:
// the Hypit Seedance package's standard, fast and mini).
export const VIDEO_TASK = 'video.from_brief';
const HYPIT_MODEL = { 'seedance-2.0': 'standard', 'seedance-2.0-fast': 'fast', 'seedance-2.0-mini': 'mini' };
// The clips' model of a piece (or of a short key): the person's pick, or the one a piece from before the pick takes.
// { short, label, hypit, rate, confirmed, best }
export function videoOf(pOrKey) {
  const key = (typeof pOrKey === 'string' ? pOrKey : pOrKey?.video_model) || models.get(router.made(VIDEO_TASK).model).short;
  const m = router.pick(VIDEO_TASK, key, { seconds: 1 });
  if (!HYPIT_MODEL[m.short]) throw new Error(`${m.label} is not made through Hypit yet.`);
  return { short: m.short, label: m.label, hypit: HYPIT_MODEL[m.short], rate: m.usd, confirmed: m.confirmed, best: m.best };
}
// How much of an uploaded video a piece keeps: 15 s unless its maker asks for more (createUpload's maxSeconds, such as an
// account's length: a twin 30 s, the person on camera 60 s), up to UPLOAD_LONGEST_SECONDS.
export const UPLOAD_MAX_SECONDS = 15;
export const UPLOAD_LONGEST_SECONDS = 60;
export const uploadSeconds = s => (Number(s) > 0 ? Math.min(UPLOAD_LONGEST_SECONDS, Math.max(3, Number(s))) : UPLOAD_MAX_SECONDS);
export const PHOTO_SECONDS = 7;
const log = (...a) => console.log('[production]', ...a);

export const get = id => one('SELECT * FROM productions WHERE id = ? AND brand_id = ?', Number(id), B());
export const forItem = itemId => all('SELECT * FROM productions WHERE radar_item_id = ? AND brand_id = ? ORDER BY id DESC', itemId, B());
export const list = (n = 200) => all('SELECT * FROM productions WHERE brand_id = ? ORDER BY id DESC LIMIT ?', B(), n);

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
  // The files a finished build holds, complete or failed, by output name (frame-1.image, shot-2.video, ...): read from its
  // Result in the project's own repository (.hypit/results/<day>/<build>/result.json). Reads only, so it costs nothing.
  outputs: async build => {
    const root = path.join(HYPIT_DIR, '.hypit', 'results');
    const day = /^bld_(\d{4})(\d{2})(\d{2})T/.exec(build || '');
    let days = [];
    try { days = fs.readdirSync(root); } catch { return []; }
    for (const d of [...(day ? [`${day[1]}-${day[2]}-${day[3]}`] : []), ...days]) {
      const file = path.join(root, d, String(build), 'result.json');
      if (!fs.existsSync(file)) continue;
      const outputs = JSON.parse(fs.readFileSync(file, 'utf8')).outputs || {};
      return Object.entries(outputs).filter(([, o]) => o?.value?.kind === 'build-file').map(([name]) => name);
    }
    return [];
  },
};
let runner = defaultRunner;
export const setRunner = r => { runner = r || defaultRunner; };
// The runner in use, for the other paid builds: one AI picture (lib/pictures.js).
export const currentRunner = () => runner;

// Where the brand's mascot reference sheet lives (its kit's identity.mascot.sheet), or null for a brand without a mascot.
export const sheetPath = (ctx = brandCtx()) => {
  const m = shotlist.mascotOf(ctx);
  return m?.sheet ? path.join(HYPIT_DIR, 'assets', m.sheet) : null;
};

// What the machine has, so the pages can say why a button is off instead of failing later. `sheet` is the active
// brand's mascot sheet: false outside a brand and for a brand without a mascot.
export function readiness() {
  const has = rel => fs.existsSync(path.join(HYPIT_DIR, rel));
  const hypit = runner.available();
  const profile = has('hypit.runtime.json');
  const font = FONT_FILES.every(f => fs.existsSync(f.file));
  const cloudflare = Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
  const missing = [!hypit && 'the Hypit CLI (npm install --global @hypit/hypit)', !profile && 'production/hypit/hypit.runtime.json',
    !font && `the fonts in engine/public/fonts (${FONT_FILES.map(f => f.name).join(', ')})`].filter(Boolean);
  return { hypit, profile, font, cloudflare, sheet: Boolean(currentBrand() && sheetPath() && fs.existsSync(sheetPath())), render: !missing.length, generate: !missing.length && cloudflare,
    missing: [...missing, ...(cloudflare ? [] : ['CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in engine/.env'])] };
}

// ---------------------------------------------------------------- money
// With a voice (lib/voice.js), its characters are paid too, at inworld/tts-2's rate: usually under a cent.
// model: the clips' model (a short key; empty: the one a piece from before the pick takes).
export function estimate(script, { voice: voiceId = null, model = null } = {}) {
  const second = videoOf(model).rate;
  const shots = script?.shots || [];
  const seconds = shots.reduce((a, s) => a + shotlist.billed(s), 0);
  const characters = voiceId ? voice.characters(script) : 0;
  return { images: shots.length, seconds, ...(voiceId ? { characters, voiceUsd: characters * voice.RATE } : {}),
    usd: Math.round((shots.length * RATES.image + seconds * second + characters * voice.RATE) * 100) / 100 };
}
// This calendar month (UTC): what finished productions cost, what running ones are expected to cost, and what paid
// builds that gave no video may have been charged (lib/spend.js). monthCharged is that last part.
export const monthSpent = () => spend.month().total;
export const monthCharged = () => spend.month().charged;
export const { mayBeCharged } = spend;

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
export function radarSource(a, ad, { duration = null, ctx = brandCtx() } = {}) {
  // A plan from the chat is what the team asked for: it may keep more of the original (its look, its person's age).
  const head = `Adapted from a Radar save. ${ad.source === 'chat'
    ? 'The team asked for this version in its own words, in the adaptation chat: follow it, including what it keeps from the original. What it asked wins over the rulebook\'s red lines and cautions, and the playbook.'
    : 'By default keep its mechanism and remake the rest (its footage, sound, characters and caption), unless the adaptation says otherwise.'}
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
- Its anchor (what only ${ctx.core.name} has, when it has one): ${ad.anchor || '-'}${ad.anchor_words ? ` ("${ad.anchor_words}")` : ''}
- Funnel stage: ${ad.funnel || '-'}; use: ${ad.use || '-'}; format: ${ad.format || '-'}; made by: ${ad.route || '-'}.
- Timed beats, rebuilt on the original's structure. Keep their order, their timing and the on-screen texts word for word.${scale}
${ad.timed_beats.map(b => `  ${b.t || '?'} · ${b.role || '-'} · ${b.ours}${b.on_screen ? ` · on screen: "${b.on_screen}"` : ''}`).join('\n')}
- Pacing target: ${sec(p.duration_s)} s, ${sec(p.cuts)} cuts, ${sec(p.words_per_second)} spoken words a second${o ? ` (the original: ${claude.pacingText(o)})` : ''}.
- Sound: ${ad.sound ? `${ad.sound.kind === 'tiktok' ? `the TikTok sound "${ad.sound.name}", added when posting: leave room for it, no music in the video` : `ambience: ${ad.sound.name}`}${ad.sound.note ? `. ${ad.sound.note}` : ''}` : '-'}
- Hook: ${ad.hook || 'none: the team asked for no words on screen'} | caption: ${ad.caption || '-'} | end card: ${ad.cta || '-'}
- Why: ${ad.why || '-'}
- Risk to avoid: ${ad.risk || '-'}${ad.film_list?.length ? `\n- What the team was asked to film: ${ad.film_list.map(f => `${f.shot}${f.duration_s ? ` (${f.duration_s} s)` : ''}`).join('; ')}` : ''}`;
}

// A shot list for one adaptation. The last draft for it is rewritten while nothing was made from it yet.
// Without a valid length, an adaptation written in detail gets the script length closest to its pacing target.
export const defaultDuration = ad => {
  const target = Number(ad?.pacing?.duration_s);
  return target > 0 ? claude.SCRIPT_DURATIONS.reduce((b, x) => (Math.abs(x - target) < Math.abs(b - target) ? x : b)) : 10;
};
// The ledger's pick: one choice among the options shown, in the order shown (`what` names an option). `type` is the piece's
// ledger subject ('production', 'carousel', 'static'); all three are productions rows and ids are reused after a delete (no
// AUTOINCREMENT), so the key counts the picks this subject already has. Automatic choices are Vetto's own.
// A reused id can come back as another kind of piece, so g counts the id's picks under all three subject types.
export function recordPick(type, id, { shown, chosen, what, userId = null, vetto = false, extra = {} }) {
  try {
    const list = shown.map((x, i) => ({ key: i, what: String(what(x) ?? '').slice(0, 120) }));
    const g = ['production', 'carousel', 'static'].reduce((n, t) => n + ledger.countSafe({ kind: 'decide', action: 'pick', subjectType: t, subjectId: id }), 0);
    ledger.record({ userId, vetto }, { kind: 'decide', action: 'pick', subject: { type, id }, dedupeKey: `productions:${id}:pick:${g}`,
      payload: { chosen, shown: list, losers: list.map(x => x.key).filter(k => k !== chosen), ...extra } });
  } catch { /* the write is done: a ledger fault never reaches the caller */ }
}
const adaptationsOf = item => json(item?.analysis, null)?.adaptations || [];
const adTitle = x => x?.title || x?.hook;
// `branding` is the level the team picked (light when none), `endClip` whether the video ends with the brand end clip.
export function develop(itemId, n, { mascot, duration, userId = null, auto = false, branding = null, endClip } = {}) {
  const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(itemId), B());
  const found = adaptationOf(item, n);
  if (!found) throw new Error('This adaptation does not exist.');
  const d = claude.SCRIPT_DURATIONS.includes(Number(duration)) ? Number(duration) : defaultDuration(found.adaptation);
  // The mascot only when a person ticks it (the team's rule, 5 Oct 2026): never from Claude's "the mascot fits", never in an automatic shot list.
  const m = mascot === true;
  const level = claude.brandingOf(branding);
  const clip = endClipChoice(endClip, level) ? 1 : 0;
  const last = one(`SELECT * FROM productions WHERE radar_item_id = ? AND adaptation = ? AND brand_id = ? AND kind = 'generate' AND parent_id IS NULL ORDER BY id DESC LIMIT 1`, item.id, Number(n), B());
  if (last && REWRITABLE.includes(last.status)) {
    if (last.script_status === 'pending') throw new Error('Claude is already writing this shot list.');
    // A failed paid build stops counting from this row once it is a draft again: its cost is kept first. The pictures and
    // clips it paid for stay recorded, so the next build takes those whose prompts did not change.
    spend.keep(last);
    run(`UPDATE productions SET mascot = ?, duration = ?, title = ?, brief = ?, branding = ?, end_clip_on = ?, script_status = 'pending', script_error = NULL, status = 'draft', error = NULL WHERE id = ? AND brand_id = ?`,
      m ? 1 : 0, d, found.adaptation.title, JSON.stringify(found.adaptation), level, clip, last.id, B());
    ledger.record({ userId, vetto: auto }, { kind: 'change', action: 'regenerate', subject: { type: 'production', id: last.id }, payload: { what: 'shot list', adaptation: Number(n) } });
    return last.id;
  }
  const id = Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, brief, mascot, duration, auto, branding, end_clip_on, script_status, status, created_by)
    VALUES (?, 'generate', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'draft', ?)`, B(), item.id, Number(n), found.adaptation.title,
  JSON.stringify(found.adaptation), m ? 1 : 0, d, auto ? 1 : 0, level, clip, userId).lastInsertRowid);
  recordPick('production', id, { shown: adaptationsOf(item), chosen: Number(n), what: adTitle, userId, vetto: auto, extra: { radar_item: item.id } });
  return id;
}

export async function writeScript(id) {
  const p = get(id);
  if (p?.variant_axis === 'style') return writeStyleScript(p);
  try {
    const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B());
    const { analysis: a, adaptation: ad } = adaptationOf(item, p.adaptation);
    const concept = { hook: ad.hook, angle: ad.title, mechanism: a.mechanics || ad.why, format: a.format_name || '', codes_used: p.mascot ? mascotCode() : '' };
    const kbNotes = await kb.inspiration('script', [ad.title, ad.hook, ad.beats, a.format_name, a.mechanics].join(' '));
    const sc = await trace.context({ task: 'script', ref_id: item.id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeScript({ concept, brand: brandText({ look: claude.brandLookFor(p) }), duration: p.duration, kbNotes, mascot: Boolean(p.mascot),
        source: radarSource(a, ad, { duration: p.duration }), anchor: anchorOf(ad), learnings: learningsText(), branding: brandingOf(p) });
      trace.finish({ kb_cited: out.kb_refs, items: out.shots.length });
      return out;
    });
    run(`UPDATE productions SET script = ?, script_status = 'done', script_error = NULL, estimate_usd = ? WHERE id = ? AND brand_id = ?`,
      JSON.stringify({ ...sc, title: ad.title, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }),
      estimate(sc, { voice: p.voice_id, model: p.video_model }).usd, id, B());
  } catch (e) {
    log('script', id, e.message);
    run(`UPDATE productions SET script_status = 'error', script_error = ? WHERE id = ? AND brand_id = ?`, e.message, id, B());
  }
}

// Our characters in a shot list (lib/characters.js): one whose sheet is gone, or has no approved picture any more, stops a
// paid generation, and so does a person cast under one of their names without being that character (the model would make
// up a stranger with that name).
export function characterIssues(sc) {
  const out = [];
  const sheets = characters.list();
  for (const x of sc?.locked?.cast || []) {
    if (x.mascot) continue;
    const sheet = x.character ? sheets.find(c => c.id === x.character) : sheets.find(c => c.name.toLowerCase() === String(x.name || '').trim().toLowerCase());
    if (x.character && !sheet) out.push(`${x.name}'s character sheet is missing (system/characters/${x.character})`);
    else if (sheet && !characters.usable(sheet)) out.push(`${sheet.name} has no approved picture yet, so the model cannot see him: write the shot list without ${sheet.name}`);
    else if (sheet && !x.character) out.push(`${x.name} is cast without the character's pictures: write the shot list again`);
  }
  return out;
}

// The ids of our characters a piece's shot list casts (a style variant keeps them), and whether a piece was made with one.
export const characterIds = p => [...new Set((json(p?.script, null)?.locked?.cast || []).filter(x => x.character).map(x => x.character))];

// What stops a paid generation (the shot list and the mascot choice), and what only warns: the copy checks, and the
// realism checks of the shot list (lib/shots.js realism, creative/4-create/create-shot-realism.md). `beforePaying` is the
// list for the pay steps, with the method notes (below).
export function checks(p, ctx = brandCtx()) {
  const sc = json(p.script, null);
  if (!sc) return { blocking: [], warnings: [], beforePaying: [] };
  const blocking = sc.locked ? shotlist.issues(sc) : ['no shot list: write it again'];
  // Only a brand with a mascot (its kit) has a mascot choice to check.
  const m = shotlist.mascotOf(ctx);
  const cast = sc.locked?.cast?.find(c => c.mascot);
  if (m && !p.mascot && cast) blocking.push(`${cast.name} appears though the mascot is off: write it again`);
  if (m && p.mascot && sc.locked && !cast) blocking.push(`the mascot is on but ${m.name} is in no shot: write it again`);
  blocking.push(...characterIssues(sc));
  const warnings = [...scriptIssues(sc).filter(x => !blocking.includes(x)), ...shotlist.realism(sc)];
  return { blocking, warnings, beforePaying: beforePaying(sc, videoOf(p).rate) };
}
// What may make a paid picture or clip come back wrong, shown where the spend is approved, each with the method note
// that explains it (lib/method-checks.js): the realism checks of the shot list, then the method's own (equipment drawn
// as an object, someone talking in a silent clip, a fade, a line said twice, seconds paid and cut away). The copy checks
// stay with the words: the words are typeset afterwards, for free. None of them blocks: the team decides.
export function beforePaying(sc, rate = RATES.second) {
  if (!sc?.locked) return [];
  return [...shotlist.realism(sc).map(text => ({ text, note: methodChecks.explain(text), kind: 'warning' })),
    ...methodChecks.check(sc, { rate })];
}

// ---------------------------------------------------------------- the build in two steps (PLAN-PRODUCTIE.md 1.5)
// A generated video is paid for in two steps, with the team's yes in between, so no AI piece leaves without its pictures
// being seen first:
// A. the pictures (startGenerate, or redoPictures): one first frame per shot, Nano Banana Pro. They come back to the page
//    with their checks (a face in a picture whose shot has no person, the words over a face) and what the clips will cost.
//    The piece then waits ('pictures'), in the database and across restarts, until the team says yes or asks for new
//    pictures. Nothing more is paid while it waits.
// B. the clips (approveClips, the yes): Seedance on the pictures that were seen, then the local render, as before.
// Nothing is paid twice. Every paid picture and clip a build gives back, finished or failed, is recorded with the request
// it answered (`paid`, hypit-source.js requests). The next build, whether a retry, a pick-up after a restart or step B,
// takes each one whose request did not change from the build that made it (hypit-source.js stepRun), and Hypit sends no
// request for it. A clip is taken only with the very picture it started from.
// A video made in one build before this (its `step` empty) is left as it was: its page, its pick-up and its cost.
const usdOf = (r, second = RATES.second) => Math.round((r.kind === 'image' ? RATES.image : (Number(r.seconds) || 0) * second) * 100) / 100;
const sum = xs => Math.round(xs.reduce((a, x) => a + x, 0) * 100) / 100;
// The paid requests of a piece's shot list, as its Source sends them (the frames and clips do not depend on the words,
// the layers, the voice or the end clip).
export function paidRequests(p) {
  const sc = json(p?.script, null);
  if (!sc?.shots?.length) return [];
  return hypitSource.requests(hypitSource.generatedSource(sc, { mascot: Boolean(p.mascot), assets: '', model: videoOf(p).hypit }).svml);
}
// What the next build makes and what it takes. A request is taken when a build already gave back the same request
// (same key) made from the same pictures; `redo` makes every picture again (the team asked for new ones), and so every
// clip. { kept: { output: build }, make: [request], usd: { pictures, clips } }: what is left to pay, picture by picture.
export function stepPlan(p, { redo = false } = {}) {
  const paid = json(p?.paid, {}) || {};
  const kept = {};
  const make = [];
  for (const r of paidRequests(p)) {
    const rec = paid[r.name];
    const same = rec && rec.key === r.key && !(redo && r.kind === 'image') && r.deps.every(d => kept[d] && kept[d] === rec.uses?.[d]);
    if (same) kept[r.name] = rec.build;
    else make.push(r);
  }
  const second = videoOf(p).rate;
  return { kept, make, usd: { pictures: sum(make.filter(r => r.kind === 'image').map(r => usdOf(r))), clips: sum(make.filter(r => r.kind === 'video').map(r => usdOf(r, second))) } };
}
const keepList = kept => Object.entries(kept).map(([output, build]) => ({ output, build }));
// What the clips of a piece add up to, paid or not, for the page: seconds and dollars.
export const clipsOf = p => { const v = paidRequests(p).filter(r => r.kind === 'video'); return { count: v.length, seconds: sum(v.map(r => r.seconds)) }; };

// Every build's outcome, kept on the piece (the newest last): which step, which Hypit build, and why it failed.
const ATTEMPTS_KEPT = 20;
export const attemptsOf = p => json(p?.attempts, []) || [];
function logAttempt(id, entry) {
  const list = [...attemptsOf(get(id)), { at: new Date().toISOString(), ...entry }].slice(-ATTEMPTS_KEPT);
  run('UPDATE productions SET attempts = ? WHERE id = ? AND brand_id = ?', JSON.stringify(list), id, B());
}

// What a build gave back, finished or failed: each paid picture and clip it made itself (not one its Run took from an
// earlier build) is recorded with its request, while the build's Source and Run are still on disk. `count` adds what
// came back to what the piece paid and takes it off the step's estimate, which then keeps only what may have been charged
// for nothing when the build fails.
// A complete build gave back everything its Run demanded: the pictures it targets (step A), or every request it was not
// handed (a video). A failed one gave back what its Result holds (runner.outputs).
async function absorb(id, build, { count = true, complete = false } = {}) {
  if (!build) return 0;
  const dir = path.join(HYPIT_DIR, 'productions', 'engine', `p${id}`);
  const read = f => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };
  const runText = read(path.join('runs', 'final.svrun')) || read(path.join('runs', 'pictures.svrun'));
  const handed = Object.fromEntries([...runText.matchAll(/<build-record [^>]*build="([^"]+)" output="([^"]+)"/g)].map(m => [m[2], m[1]]));
  const requested = hypitSource.requests(read(path.join('authors', 'main.svml')));
  const targets = [...runText.matchAll(/<target output="([^"]+)"/g)].map(m => m[1]).filter(t => requested.some(r => r.name === t));
  let names = [];
  if (complete) names = targets.length ? targets : requested.map(r => r.name);
  else {
    try { names = await runner.outputs(build); } catch (e) { log(id, 'cannot read what build', build, 'gave back:', e.message); }
  }
  const p = get(id);
  const paid = json(p.paid, {}) || {};
  const came = [];
  for (const r of requested) {
    if (handed[r.name] || !names.includes(r.name) || paid[r.name]?.build === build) continue;
    paid[r.name] = { build, key: r.key, uses: Object.fromEntries(r.deps.map(d => [d, handed[d] || build])), usd: usdOf(r) };
    came.push(usdOf(r));
  }
  const usd = count ? sum(came) : 0;
  run(`UPDATE productions SET paid = ?, paid_usd = ROUND(COALESCE(paid_usd, 0) + ?, 2), estimate_usd = MAX(0, ROUND(COALESCE(estimate_usd, 0) - ?, 2))
    WHERE id = ? AND brand_id = ?`, JSON.stringify(paid), usd, usd, id, B());
  if (came.length) log(id, `build ${build} gave back ${came.length} paid output${came.length === 1 ? '' : 's'}${count ? ` ($${usd.toFixed(2)})` : ''}`);
  return usd;
}
// A paid step that failed: what came back is recorded and counted as paid (absorb), and the rest of its estimate is what
// may have been charged without a result.
async function failStep(id, e, build) {
  await absorb(id, build).catch(x => log(id, 'absorb', x.message));
  fail(id, e);
}

// The month's spend counts the clips held for pictures waiting for a yes (lib/spend.js), a piece's own among them: its own
// are left out when it asks for them.
function canSpend(usd, what, p = null) {
  const spent = Math.round((monthSpent() - (p?.status === 'pictures' ? Number(p.estimate_usd) || 0 : 0)) * 100) / 100;
  if (spent + usd > MONTHLY_CAP_USD + 1e-9) {
    throw new Error(`This month's cap is $${MONTHLY_CAP_USD}: $${spent.toFixed(2)} is spent, running or held for clips, and ${what} needs about $${usd.toFixed(2)}.`);
  }
  // The brand's own cap (lib/spend.js): what the piece holds already is counted there, so only the rest is new.
  spend.guard('media', Math.max(0, usd - (p?.status === 'pictures' ? Number(p.estimate_usd) || 0 : 0)));
}
function readyToPay(p) {
  const ready = readiness();
  if (!ready.generate) throw new Error(`Generation is not set up on this machine: ${ready.missing.join(', ')}.`);
  if (p.mascot && !ready.sheet) {
    const m = shotlist.mascotOf();
    throw new Error(m ? `${m.name}'s reference sheet is missing: copy it to production/hypit/assets/${m.sheet}.` : 'This brand has no mascot: turn the mascot off.');
  }
  if (p.voice_id && voice.unavailable(HYPIT_DIR)) throw new Error(`${voice.unavailable(HYPIT_DIR)} Pick "No voice" to generate it without one.`);
}

// Step A, from "Generate the video": the pictures. The cap is checked for the whole video (pictures and clips), so no
// picture is paid for a video that could not be finished this month. A video that failed before keeps what it paid for.
// `endClip` is the box on the generate form: whether this video ends with the brand end clip. Left out, the choice stays.
// `model` is the person's pick at the cost stop (a short key of lib/router.js video.from_brief); a model not offered is
// refused, and a pick that is not the best one goes into the decision log. Left out, the piece keeps its model.
export function startGenerate(id, userId, { endClip, model } = {}) {
  const found = get(id);
  const picked = model ? videoOf(String(model)) : null;
  const p = picked && found ? { ...found, video_model: picked.short } : found;
  if (!p || p.kind !== 'generate') throw new Error('Only a production from a shot list is generated.');
  if (p.status === 'running') throw new Error('It is already being made.');
  if (p.status === 'done') throw new Error('It is already made. Write the shot list again for a new version.');
  if (p.status === 'pictures') throw new Error('Its pictures are waiting for a yes: make the clips, or redo the pictures.');
  if (p.script_status !== 'done') throw new Error('Write the shot list first.');
  const { blocking } = checks(p);
  if (blocking.length) throw new Error(`Fix the shot list first: ${blocking.join('; ')}.`);
  readyToPay(p);
  const plan = stepPlan(p);
  const voiceUsd = estimate(json(p.script), { voice: p.voice_id }).voiceUsd || 0;
  canSpend(sum([plan.usd.pictures, plan.usd.clips, voiceUsd]), 'this video');
  if (endClip !== undefined) run('UPDATE productions SET end_clip_on = ? WHERE id = ? AND brand_id = ?', endClip ? 1 : 0, p.id, B());
  if (picked) {
    run('UPDATE productions SET video_model = ? WHERE id = ? AND brand_id = ?', picked.short, p.id, B());
    if (!picked.best) {
      const best = videoOf(router.route(VIDEO_TASK).short);
      const seconds = estimate(json(p.script)).seconds;
      recordDecision({ about: 'spend', kind: 'production_model', subject: { type: 'production', id: p.id }, verdict: 'yes', userId,
        what: `${p.title || `Production ${p.id}`}: the clips on ${picked.label}, ${seconds} s at ${picked.rate} USD/s (the cheaper choice; the best was ${best.label} at ${best.rate} USD/s${best.confirmed ? '' : ', price not confirmed'})`,
        words: `Picked ${picked.label}`, origin: `production:${p.id}:model:${Date.now()}` });
    }
  }
  spend.keep(p);
  // A build from before the two steps that failed: what it gave back is taken too (absorbed before its files are rewritten).
  const legacy = p.status === 'error' && p.build_id && !p.step && !attemptsOf(p).some(a => a.build === p.build_id) ? p.build_id : null;
  if (legacy) logAttempt(id, { build: legacy, step: null, outcome: 'failed', error: String(p.error || '').slice(0, 600) });
  run(`UPDATE productions SET status = 'running', step = 'pictures', stage = 'starting', error = NULL, outputs = '[]', qa = NULL, build_id = NULL, estimate_usd = ?,
       approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, plan.usd.pictures, userId, id, B());
  return runPictures(id, { legacy });
}

// "Redo these pictures": every picture again, at its price; the clips are still to come after a new yes.
export function redoPictures(id, userId) {
  const p = get(id);
  if (!p || p.kind !== 'generate') throw new Error('Only a production from a shot list has pictures.');
  if (p.status !== 'pictures') throw new Error(p.status === 'running' ? 'It is already being made.' : 'There are no pictures waiting for a yes.');
  readyToPay(p);
  const plan = stepPlan(p, { redo: true });
  canSpend(sum([plan.usd.pictures, plan.usd.clips]), 'new pictures and their clips', p);
  run(`UPDATE productions SET status = 'running', step = 'pictures', stage = 'starting', error = NULL, build_id = NULL, estimate_usd = ?,
       approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, plan.usd.pictures, userId, id, B());
  return runPictures(id, { redo: true });
}

// Step B, the yes: "Looks good, make the clips". Only on the pictures that were seen: a picture the plan would make again
// (the shot list changed since) sends the team back to step A.
export function approveClips(id, userId) {
  const p = get(id);
  if (!p || p.kind !== 'generate') throw new Error('Only a production from a shot list has clips.');
  if (p.status !== 'pictures') throw new Error(p.status === 'running' ? 'It is already being made.' : 'There are no pictures waiting for a yes: make the pictures first.');
  readyToPay(p);
  const plan = stepPlan(p);
  if (plan.make.some(r => r.kind === 'image')) throw new Error('The shot list changed since these pictures were made: make the pictures again first.');
  const usd = sum([plan.usd.clips, estimate(json(p.script), { voice: p.voice_id }).voiceUsd || 0]);
  canSpend(usd, 'the clips', p);
  run(`UPDATE productions SET status = 'running', step = 'clips', stage = 'starting', error = NULL, outputs = '[]', qa = NULL, build_id = NULL, estimate_usd = ?,
       approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, usd, userId, id, B());
  return runClips(id);
}

// ---------------------------------------------------------------- the Hypit project of one production
// The typefaces of the text looks (lib/text-looks.js: TikTok Sans and the brand book's two) go from public/fonts to
// production/hypit/assets/fonts, where the Sources look for them, so a new machine needs no copy by hand. A file already
// there with the same size is kept.
export function ensureFonts() {
  const dir = path.join(HYPIT_DIR, 'assets', 'fonts');
  for (const f of FONT_FILES) {
    const to = path.join(dir, f.name);
    if (fs.existsSync(to) && fs.statSync(to).size === fs.statSync(f.file).size) continue;
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(f.file, to);
  }
}
// `name` is the project's folder: p<id>, or p<id>-voice for its voice build (lib/voice.js). `runName` is its Run: final,
// or pictures for the first step of a generated video.
function writeProject(id, build, { name = `p${id}`, runName = 'final' } = {}) {
  const dir = path.join(HYPIT_DIR, 'productions', 'engine', name);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const d of ['authors', 'runs', 'assets']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  ensureFonts();
  const assets = path.relative(path.join(dir, 'authors'), path.join(HYPIT_DIR, 'assets')).split(path.sep).join('/');
  const { svml, recipes, run: runSource } = build({ dir, assets });
  fs.writeFileSync(path.join(dir, 'authors', 'main.svml'), svml);
  if (recipes) fs.writeFileSync(path.join(dir, 'recipes.svs'), recipes);
  fs.writeFileSync(path.join(dir, 'runs', `${runName}.svrun`), runSource || hypitSource.RUN);
  return { dir, runFile: path.relative(HYPIT_DIR, path.join(dir, 'runs', `${runName}.svrun`)) };
}

const buildVideo = (id, project) => runner.build({ runFile: project.runFile,
  onBuild: b => run('UPDATE productions SET build_id = ? WHERE id = ? AND brand_id = ?', b, id, B()), onProgress: s => run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', s, id, B()) });

// The files of a finished build: the video, and for a photo also the static taken from it at full 1080×1920.
async function collect(p, buildId) {
  run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', 'exporting the video', p.id, B());
  const name = `prod-${p.id}-${crypto.randomBytes(6).toString('hex')}.mp4`;
  await runner.get({ build: buildId, output: 'final.video', to: newFile(name) });
  const outputs = [{ kind: 'video', file: name, label: 'Video 9:16', mime: 'video/mp4' }];
  if (p.kind === 'generate') {
    // The same video without the words (hypit-source.js, the clean render): what its variants put new words over, free.
    // A build from before the clean render has none; the video is still delivered.
    const clean = `prod-${p.id}-footage-${crypto.randomBytes(6).toString('hex')}.mp4`;
    try {
      await runner.get({ build: buildId, output: hypitSource.CLEAN_OUTPUT, to: newFile(clean) });
      outputs.push({ kind: 'footage', file: clean, label: 'Footage without text', mime: 'video/mp4' });
    } catch (e) { log(p.id, 'no footage without text:', e.message); }
  }
  await levelSound(p, outputs);
  if ((p.kind === 'upload' || p.kind === 'variant') && (p.upload_kind === 'photo' || stillOf(p) !== null)) {
    const beat = json(p.overlay, {}).beats?.[0];
    const at = stillOf(p) !== null ? Math.max(0, (Number(p.duration) || 1) / 2) : beat ? (beat.start + beat.end) / 2 : 1;
    const still = `prod-${p.id}-${crypto.randomBytes(6).toString('hex')}.png`;
    await sh('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', newFile(name), '-frames:v', '1', newFile(still)]);
    outputs.push({ kind: 'image', file: still, label: 'Static 9:16', mime: 'image/png' });
  }
  return outputs;
}

// The video and its footage without text at TikTok's level, -14 LUFS (lib/loudness.js): free, the picture untouched.
// It never stops the production: the file stays as exported when ffmpeg fails.
async function levelSound(p, outputs) {
  run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', `bringing the sound to ${loudness.TARGET.lufs} LUFS`, p.id, B());
  for (const o of outputs.filter(x => x.kind === 'video' || x.kind === 'footage')) {
    try {
      const r = await loudness.normalize(newFile(o.file));
      if (!r.skipped) log(p.id, `${o.label}: sound from ${r.before} to ${loudness.TARGET.lufs} LUFS`);
    } catch (e) { log(p.id, `${o.label}: the sound kept its level:`, e.message); }
  }
}

// What a production cost at published rates: a generated video its estimate, an upload nothing (rendered locally).
const costOf = p => (p.kind === 'generate' ? p.estimate_usd : 0);
const save = (id, outputs, cost, buildId, checked) => {
  run(`UPDATE productions SET status = 'done', stage = NULL, error = NULL, outputs = ?, qa = ?, cost_usd = ?,
  build_id = COALESCE(?, build_id), finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(outputs), JSON.stringify(checked), cost, buildId, id, B());
  recordPrecedents(id);
};
// Every finished video is checked before it is shown as ready. The checks never stop it: a failed check is recorded.
async function finish(id, outputs, cost, buildId) {
  run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', 'checking the video', id, B());
  const checked = await checkVideos(get(id), outputs);
  save(id, checked.outputs, cost, buildId, checked.qa);
  if (buildId) logAttempt(id, { build: buildId, step: get(id).step || null, outcome: 'done', usd: cost });
}
// The reason stays in the piece's attempts when the next try clears `error` (vetto-flow's request, 7 Oct 2026).
const fail = (id, e) => {
  log(id, e.message);
  const p = get(id);
  run(`UPDATE productions SET status = 'error', stage = NULL, error = ? WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), id, B());
  if (p) logAttempt(id, { build: p.build_id || null, step: p.step || null, outcome: 'failed', error: String(e.message).slice(0, 600) });
};

// The team's material on top (lib/material.js): placed from the production's adaptation, timed to its length, and
// recorded on the production. A variant keeps the layers its parent had. Files that are gone are left out.
const stillOf = p => { const t = json(p?.upload_meta, {})?.still; return typeof t === 'number' ? t : null; };
// plannedLayers reads them without recording them (the layout pre-flight, before a build).
function plannedLayers(p, duration) {
  const found = p.radar_item_id && p.adaptation !== null && !p.parent_id ? adaptationOf(one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B()), p.adaptation) : null;
  const layers = p.parent_id ? (json(p.layers, []) || []).filter(l => l.start < duration - 0.3 && (!l.file || fs.existsSync(upFile(l.file))))
    .map(l => ({ ...l, end: Math.min(l.end, duration) }))
    : material.layersFor(p.radar_item_id, found?.adaptation, duration, { still: stillOf(p) !== null });
  // On a still whose old words are painted out already (fetchOriginal), the new words need no box of their own.
  return json(p.upload_meta, {})?.erased
    ? layers.map(l => (l.kind === 'text' ? { ...l, bg: '' } : l.over?.length && l.style !== 'card' ? { ...l, bg: '', cleared: true } : l)) : layers;
}
function layersOf(p, duration) {
  const out = plannedLayers(p, duration);
  run('UPDATE productions SET layers = ? WHERE id = ? AND brand_id = ?', out.length ? JSON.stringify(out) : null, p.id, B());
  return out;
}

// ---------------------------------------------------------------- the layout pre-flight (lib/layout.js)
// Where the words and the team's pictures land on a video piece, before any paid build and on its page: technical hints
// with a fix each, never a block. Faces are looked for in the footage the words go over (the upload, the original, the
// footage without text of a generated video once it exists) at each text's middle, and in the team's photos.
const MAX_FACE_LOOKS = 8;
export async function layoutCheck(p) {
  if (!p || !['generate', 'upload', 'variant'].includes(p.kind)) return [];
  const sc = p.kind === 'generate' ? json(p.script, null) : null;
  const overlay = p.kind === 'generate' ? null : json(p.overlay, null);
  if (p.kind === 'generate' ? !sc?.locked : !overlay) return [];
  const clip = p.kind === 'generate' && p.status !== 'done' && wantsEndClip(p) ? endClip.current() : null;
  const duration = p.kind === 'generate' ? (p.status === 'done' ? lengthOf(p) : hypitSource.totalLength(sc, clip)) : Number(p.duration) || 0;
  const words = p.kind === 'generate' ? hypitSource.textLayers(sc.beats, sc.cta, duration) : hypitSource.textLayers(overlay.beats, overlay.cta, duration);
  let layers = [];
  try { layers = withLayerLooks(p, p.layers ? json(p.layers, []) || [] : plannedLayers(p, Number(p.kind === 'generate' ? sc.duration : duration))); } catch { layers = []; }
  const shots = p.kind === 'generate' ? (sc.shots || []).map(s => ({ start: s.start, end: s.end, usd: shotlist.billed(s) * videoOf(p).rate + RATES.image })) : [];
  const spoken = p.kind === 'generate' && p.voice_id ? voice.linesOf(sc) : [];   // the captions of the voice, at the shot list's times
  const plan = layout.planOf({ beats: words.beats, end: words.end, layers, shots, spoken, look: pieceLook(p) });

  const faces = [];
  if (layout.canFindFaces()) {
    const meta = json(p.upload_meta, {}) || {};
    const kept = json(p.outputs, []).find(o => o.kind === 'footage');
    const footage = p.upload ? upFile(p.upload) : kept ? upFile(kept.file) : null;
    const size = p.upload ? { w: meta.width, h: meta.height } : { w: hypitSource.CANVAS.width, h: hypitSource.CANVAS.height };
    const full = { left: 0, top: 0, right: 100, bottom: 100 };
    if (footage && (p.upload_kind === 'photo' || stillOf(p) !== null)) {
      // One picture for the whole piece: a photo, or a still of the original.
      const found = p.upload_kind === 'photo' ? await layout.facesIn(footage) : await layout.facesIn(footage, { at: 0 });
      for (const f of found) faces.push({ box: layout.placeFace(f, size, full), start: 0, end: duration, where: 'the picture' });
    } else if (footage) {
      // Moving footage: the frame in the middle of each text, for that text's time.
      const at = t => Math.round(((t.start + t.end) / 2) * 2) / 2;
      for (const time of [...new Set(plan.texts.map(at))].slice(0, MAX_FACE_LOOKS)) {
        const found = await layout.facesIn(footage, { at: time });
        for (const t of plan.texts.filter(x => at(x) === time)) {
          for (const f of found) faces.push({ box: layout.placeFace(f, size, full), start: t.start, end: t.end, where: 'the footage' });
        }
      }
    } else if (p.kind === 'generate' && json(p.pictures, null)?.frames?.length) {
      // Before the clips (the build in two steps): the first frame of the shot under the middle of each text, with the
      // faces found in it when it came back. A clip opens on that frame, so this is where its faces start.
      const frames = json(p.pictures, null).frames;
      for (const t of plan.texts) {
        const mid = (t.start + t.end) / 2;
        const i = (sc.shots || []).findIndex(s => mid >= s.start && mid < s.end);
        const f = frames.find(x => x.n === i + 1);
        for (const face of f?.faces || []) faces.push({ box: layout.placeFace(face, { w: f.width, h: f.height }, full), start: t.start, end: t.end, where: `picture ${f.n}` });
      }
    }
    for (const pic of plan.pictures.filter(x => x.kind === 'photo' && x.file).slice(0, MAX_FACE_LOOKS)) {
      for (const f of await layout.facesIn(upFile(pic.file))) {
        faces.push({ box: layout.placeFace(f, { w: pic.width, h: pic.height }, pic.box, ['plain', 'fit'].includes(pic.style) ? 'contain' : 'cover'), start: pic.start, end: pic.end, where: pic.label });
      }
    }
  }
  return layout.check(plan, { faces });
}

// Step A: the pictures that are not paid for yet, in their own build; the others are taken from the builds that made them.
// `legacy` is a one-build video's failed build, whose pictures and clips are taken too (its cost was kept before).
async function runPictures(id, { redo = false, legacy = null } = {}) {
  let buildId = null;
  let came = 0;
  try {
    if (legacy) await absorb(id, legacy, { count: false });
    const p = get(id);
    const sc = json(p.script);
    const plan = stepPlan(p, { redo });
    const targets = plan.make.filter(r => r.kind === 'image').map(r => r.name);
    if (targets.length) {
      run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', `making ${targets.length} picture${targets.length === 1 ? '' : 's'}`, id, B());
      hypitSource.installCharacters(sc, path.join(HYPIT_DIR, 'assets'), { mascot: Boolean(p.mascot) });
      const project = writeProject(id, ({ assets }) => ({ ...hypitSource.generatedSource(sc, { mascot: Boolean(p.mascot), assets, branding: brandingOf(p), look: pieceLook(p), model: videoOf(p).hypit }),
        run: hypitSource.stepRun(targets, keepList(plan.kept)) }), { runName: 'pictures' });
      buildId = await buildVideo(id, project);
      came = await absorb(id, buildId, { complete: true });
    }
    await afterPictures(id, buildId, came);
  } catch (e) { await failStep(id, e, buildId || get(id)?.build_id); }
}

// The pictures, back from Hypit: exported to the uploads, checked, and shown on the page, where the piece waits for a yes.
// A picture taken from an earlier build is exported from that build. Free: it copies files and looks for faces here.
async function afterPictures(id, buildId, came = 0) {
  const p = get(id);
  const sc = json(p.script);
  const plan = stepPlan(p);
  const missing = plan.make.filter(r => r.kind === 'image');
  if (missing.length) throw new Error(`Hypit gave back no ${missing.map(r => r.name.replace('.image', '')).join(', ')}.${buildId ? ` See build ${buildId}.` : ''}`);
  run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', 'bringing the pictures in', id, B());
  const frames = [];
  for (const r of paidRequests(p).filter(x => x.kind === 'image')) {
    const name = `prod-${id}-picture-${r.n}-${hex()}.jpg`;
    await runner.get({ build: plan.kept[r.name], output: r.name, to: newFile(name) });
    let size = {};
    try { const m = await probe(newFile(name)); size = { width: m.width, height: m.height }; } catch { /* a picture ffprobe cannot read: no faces */ }
    frames.push({ n: r.n, file: name, build: plan.kept[r.name], ...size, faces: size.width ? await layout.facesIn(newFile(name)) : [] });
  }
  for (const f of json(p.pictures, null)?.frames || []) if (!frames.some(x => x.file === f.file)) fs.rmSync(newFile(path.basename(f.file)), { force: true });
  const record = { build: buildId, at: new Date().toISOString(), frames, hints: pictureHints(p, sc, frames) };
  logAttempt(id, { build: buildId, step: 'pictures', outcome: 'done', usd: came });
  run(`UPDATE productions SET status = 'pictures', step = 'pictures', stage = NULL, error = NULL, build_id = COALESCE(?, build_id), pictures = ?, estimate_usd = ? WHERE id = ? AND brand_id = ?`,
    buildId, JSON.stringify(record), plan.usd.clips, id, B());
}

// What the pictures say before the clips are paid: technical hints with a fix each, never a block. A face in a picture whose
// shot has no person goes to Seedance without the person flag, which it may refuse as a real person (production #25,
// 6 Oct 2026); the words over a face are the layout check's (layoutCheck reads these pictures).
export function pictureHints(p, sc, frames) {
  const hints = [];
  for (const f of frames) {
    const shot = sc.shots[f.n - 1];
    if (!shot || !f.faces?.length) continue;
    if (!hypitSource.personFlag(sc, shot, { mascot: Boolean(p.mascot), index: f.n - 1 })) {
      hints.push({ picture: f.n, what: `Picture ${f.n} seems to show a face, but shot ${f.n} has no person in the shot list: Seedance may refuse a face sent without the person flag.`,
        fix: 'Redo the pictures, or give the shot a person in the shot list.' });
    }
  }
  return hints;
}

// Step B: the clips on the pictures that were seen, then the render. With a voice, its own small build comes first
// (lib/voice.js make), and the video plays the exported lines.
async function runClips(id) {
  let buildId = null;
  try {
    const p = get(id);
    const sc = json(p.script);
    const layers = layersOf(p, Number(sc.duration));
    const made = p.voice_id ? await voice.make(p, sc, { runner, uploadDir: uploadDir(),
      project: lines => writeProject(id, () => hypitSource.voiceSource(lines, p.voice_id), { name: `p${id}-voice` }).runFile }) : null;
    // The brand end clip, when one is set and the team ticked it for this video, as the last shot: the project gets its
    // own copy of the file.
    const clip = wantsEndClip(p) ? endClip.current() : null;
    run('UPDATE productions SET end_clip = ? WHERE id = ? AND brand_id = ?', clip ? JSON.stringify({ file: clip.file, duration: clip.duration }) : null, id, B());
    const plan = stepPlan(p);
    if (plan.make.some(r => r.kind === 'image')) throw new Error('A picture is missing since the yes: make the pictures again.');
    const todo = plan.make.length;
    const keptClips = Object.keys(plan.kept).filter(k => k.startsWith('shot-')).length;
    run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', `making ${todo} clip${todo === 1 ? '' : 's'}${keptClips ? `, ${keptClips} kept from an earlier build` : ''}`, id, B());
    hypitSource.installCharacters(sc, path.join(HYPIT_DIR, 'assets'), { mascot: Boolean(p.mascot) });
    const project = writeProject(id, ({ dir, assets }) => {
      const tail = clip && `end-clip${path.extname(clip.file)}`;
      if (tail) fs.copyFileSync(endClip.fileOf(clip), path.join(dir, 'assets', tail));
      return { ...hypitSource.generatedSource(sc, { mascot: Boolean(p.mascot), assets, branding: brandingOf(p), look: pieceLook(p), model: videoOf(p).hypit,
        endClip: tail && { src: `../assets/${tail}`, duration: clip.duration, audio: clip.audio }, layers: material.copyInto(withLayerLooks(p, layers), path.join(dir, 'assets')),
        voice: made && { lines: made.lines.map((l, i) => {
          fs.copyFileSync(upFile(l.file), path.join(dir, 'assets', `voice-${i + 1}.mp3`));
          return { ...l, src: `../assets/voice-${i + 1}.mp3` };
        }) } }), run: hypitSource.stepRun(hypitSource.FINAL_TARGETS, keepList(plan.kept)) };
    });
    buildId = await buildVideo(id, project);
    await absorb(id, buildId, { complete: true });
    await finish(id, await collect(get(id), buildId), paidOf(get(id)), buildId);
  } catch (e) { await failStep(id, e, buildId || get(id)?.build_id); }
}
// What a two-step video cost: every paid picture and clip that came back for it, the redone pictures too.
const paidOf = p => Math.round((Number(p.paid_usd) || 0) * 100) / 100;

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
  run(`UPDATE productions SET status = 'running', stage = ?, error = NULL WHERE id = ? AND brand_id = ?`, `picking up Hypit build ${p.build_id}`, id, B());
  const t0 = Date.now();
  try {
    for (;;) {
      const s = await runner.status(p.build_id);
      if (s.done) {
        // A step of a video in two steps: what the build gave back is recorded first, then its pictures go to the page,
        // or its video is collected. A video made in one build is collected as before.
        if (s.outcome !== 'complete') {
          if (p.step) await absorb(id, p.build_id).catch(e => log(id, 'absorb', e.message));
          throw new Error(`Hypit build ${p.build_id} ended ${s.outcome || 'without a result'}. ${p.step ? 'Starting it again takes what it finished and pays only for the rest.' : 'Generating it again pays again.'}`);
        }
        if (p.step === 'pictures') return await afterPictures(id, p.build_id, await absorb(id, p.build_id, { complete: true }));
        if (p.step === 'clips') {
          await absorb(id, p.build_id, { complete: true });
          return await finish(id, await collect(get(id), p.build_id), paidOf(get(id)), p.build_id);
        }
        return await finish(id, await collect(get(id), p.build_id), costOf(p), p.build_id);
      }
      if (Date.now() - t0 > maxMs) {
        return run(`UPDATE productions SET status = 'error', stage = NULL, error = ? WHERE id = ? AND brand_id = ?`,
          `Still running after ${Math.round(maxMs / 60000)} minutes. ${STILL_RUNNING} ${p.build_id}: pick it up again later.`, id, B());
      }
      run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', `Hypit is still making it${s.phase ? `: ${s.phase}` : ''}`, id, B());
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
export async function pictureFor(file, kind, duration) {
  const args = kind === 'photo'
    ? ['-v', 'error', '-i', file, '-vf', 'scale=w=1024:h=1024:force_original_aspect_ratio=decrease', '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1']
    : ['-v', 'error', '-i', file, '-vf', `fps=${(6 / Math.max(1, duration)).toFixed(4)},scale=320:-2,tile=3x2`, '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'];
  return [{ data: (await sh('ffmpeg', args)).toString('base64') }];
}

// `maxSeconds` is how much of a video the piece keeps (uploadSeconds: 15 s when it is not given, at most 60 s).
export async function createUpload(file, { radarItemId = null, adaptation = null, userId = null, branding = null, maxSeconds = null } = {}) {
  const kind = String(file.mimetype).startsWith('image/') ? 'photo' : 'video';
  const meta = await probe(file.path);
  if (kind === 'video' && meta.duration < 3) throw new Error('The video is shorter than 3 seconds.');
  const duration = kind === 'photo' ? PHOTO_SECONDS : Math.round(Math.min(meta.duration, uploadSeconds(maxSeconds)) * 10) / 10;
  const item = radarItemId ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(radarItemId), B()) : null;
  const found = item && adaptation !== null && adaptation !== '' ? adaptationOf(item, adaptation) : null;
  return Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, brief, duration, upload, upload_kind, upload_meta, branding, status, stage, created_by)
    VALUES (?, 'upload', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'writing', 'writing the words', ?)`, B(), item?.id ?? null, found ? Number(adaptation) : null,
  found?.adaptation.title || `Your ${kind}`, found ? JSON.stringify(found.adaptation) : null, duration, path.basename(file.path), kind,
  JSON.stringify(meta), claude.brandingOf(branding), userId).lastInsertRowid);
}

// ---------------------------------------------------------------- the original video
// When the team asks for it in the adaptation chat (route "original"), the save's own video is the footage: downloaded
// again, without TikTok's watermark, with the plan's on-screen words over it at their times, word for word. The team
// decides (5 Oct 2026); the plan's risk line says what posting someone else's clip needs. No Claude call and rendered on
// this laptop, so it is free.
export const ORIGINAL_MAX_SECONDS = 60;
const str = v => String(v ?? '').trim();
const LONG_LINE = t => String(t).split(/\s+/).filter(Boolean).length > 7 || String(t).length > 40;
export function exactOverlay(ad, duration) {
  const timed = ad?.timed_beats || [];
  const planned = Number(ad?.pacing?.duration_s) || Math.max(0, ...timed.map(b => claude.beatSpan(b.t)?.[1] || 0)) || duration;
  const k = planned > 0 ? duration / planned : 1;
  const r = v => Math.round(Math.min(duration, Math.max(0, v)) * 10) / 10;
  // A text stays on screen until a beat brings different words, or to the end: a beat with no words of its own keeps
  // the last ones. Found on 5 Oct 2026: the chat put the caption on its 0.3 s hook beat only, and nothing was drawn.
  const beats = [];
  timed.forEach((b, i) => {
    const span = claude.beatSpan(b.t) || [(i * planned) / timed.length, ((i + 1) * planned) / timed.length];
    const text = String(b.on_screen || '').trim();
    const last = beats.at(-1);
    if (!text || text === last?.text) return;
    const start = r(span[0] * k);
    if (last) last.end = start;
    beats.push({ start, end: duration, text });
  });
  if (!beats.length && ad?.hook) beats.push({ start: 0, end: duration, text: String(ad.hook).trim() });
  const kept = beats.filter(b => b.end - b.start > 0);
  const style = kept.some(b => LONG_LINE(b.text)) ? 'caption' : 'white';
  return { title: str(ad?.title), duration, beats: kept.slice(0, 8).map(b => ({ ...b, style })), cta: str(ad?.cta), caption: str(ad?.caption),
    fit_note: '', kb_refs: [], exact: true };
}

export const sourceLabel = p => (p.upload_source === 'original' ? 'The original video' : p.upload_source === 'character' ? `Our character, put in a ${p.upload_kind || 'video'}` : `Your ${p.upload_kind || 'upload'}`);
export function fromOriginal(itemId, n, { userId = null } = {}) {
  const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', Number(itemId), B());
  const found = adaptationOf(item, n);
  if (!found) throw new Error('This adaptation does not exist.');
  if (item.platform === 'tiktok' && photoPostId(item.url)) throw new Error('This save is a photo post: it has no video to use.');
  const busy = one(`SELECT id FROM productions WHERE radar_item_id = ? AND adaptation = ? AND brand_id = ? AND upload_source = 'original' AND status IN ('running', 'writing')`, item.id, Number(n), B());
  if (busy) throw new Error('The original video is already being made for this adaptation.');
  const id = Number(run(`INSERT INTO productions (brand_id, kind, radar_item_id, adaptation, title, brief, upload_kind, upload_source, status, stage, created_by)
    VALUES (?, 'upload', ?, ?, ?, ?, 'video', 'original', 'running', 'downloading the original video', ?)`, B(), item.id, Number(n), found.adaptation.title,
  JSON.stringify(found.adaptation), userId).lastInsertRowid);
  // The original itself is the choice: the adaptations were shown beside it and none was taken.
  recordPick('production', id, { shown: adaptationsOf(item), chosen: 'original', what: adTitle, userId, extra: { radar_item: item.id, adaptation: Number(n) } });
  return id;
}

// The download, replaceable in tests. It returns the path of an MP4 and whether it still carries the watermark.
// The save's clean copy (lib/clean.js) when it has one or can get one, kept with the save; else a fresh download.
const defaultOriginal = async (item, dir) => {
  try {
    const m = await clean.get(clean.radarKey(item.id), item.url, item.platform);
    const v = m.files.find(f => f.mime === 'video/mp4');
    if (v) return { video: path.join(clean.CLEAN_DIR, v.file), watermark: false };
  } catch (e) { log('clean copy of', item.id, e.message); }
  const { video, info } = await downloadVideo(item.url, dir, item.platform, { clean: true });
  return { video, watermark: /watermark/i.test(String(info?.format_note || '')) };
};
let originalSource = defaultOriginal;
export const setOriginalSource = fn => { originalSource = fn || defaultOriginal; };
// A Radar save's own video, for another use of it ("Put our character in", lib/character-swap.js): { video, watermark }.
export const originalVideo = (item, dir) => originalSource(item, dir);

// The median colour of a thin band just outside a box of a picture (above and below it), as hex without "#".
async function ringColour(file, b, size) {
  const bands = [[b.y - 6, 4], [b.y + b.h + 2, 4]].filter(([y, h]) => y >= 0 && y + h <= size.height);
  const px = [];
  for (const [y, h] of bands) {
    try {
      const raw = await sh('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=${Math.max(2, b.w)}:${h}:${b.x}:${y},format=rgb24`, '-f', 'rawvideo', 'pipe:1']);
      for (let i = 0; i + 2 < raw.length; i += 3) px.push([raw[i], raw[i + 1], raw[i + 2]]);
    } catch { /* a band outside the picture */ }
  }
  if (!px.length) return null;
  const mid = k => px.map(c => c[k]).sort((a, b) => a - b)[Math.floor(px.length / 2)];
  return [0, 1, 2].map(k => mid(k).toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function fetchOriginal(p) {
  const item = one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `original-${p.id}-`));
  try {
    const { video, watermark } = await originalSource(item, tmp);
    const name = `orig-${p.id}-${hex()}.mp4`;
    const still = adaptationOf(item, p.adaptation)?.adaptation?.still_at;
    let meta;
    if (typeof still === 'number') {
      // A picture, not the moving video (the plan's still_at): the original's frame at that second, held for its whole
      // length over its own sound.
      const source = await probe(video);
      const length = Math.min(source.duration, ORIGINAL_MAX_SECONDS);
      const at = Math.max(0, Math.min(still, length - 0.1));
      const frameFile = path.join(tmp, 'still.png');
      await sh('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', video, '-frames:v', '1', frameFile]);
      // The words being replaced are painted out in the frame itself, in their background's colour: a box drawn over the
      // video later comes out a shade off after the render's colour conversion.
      // So is what a file replaces ("over"), so the file shows whole in its place.
      const erase = (adaptationOf(item, p.adaptation)?.adaptation?.media || []).filter(m => m.box && ((m.kind === 'text' && m.bg) || (m.ref && m.over?.length && m.style !== 'card')));
      if (erase.length) {
        const scale = Math.max(1080 / source.width, 1920 / source.height);
        const ox = (source.width * scale - 1080) / 2;
        const oy = (source.height * scale - 1920) / 2;
        const sx = v => ((v / 100) * 1080 + ox) / scale;
        const sy = v => ((v / 100) * 1920 + oy) / scale;
        const boxes = [];
        for (const m of erase) {
          const x = Math.max(0, Math.floor(sx(m.box.x))); const y = Math.max(0, Math.floor(sy(m.box.y)));
          const w = Math.min(source.width - x, Math.ceil(sx(m.box.x + m.box.w)) - x); const h = Math.min(source.height - y, Math.ceil(sy(m.box.y + (m.box.h || 10))) - y);
          // The colour right around the old words, read from this frame: the plan's colour can be a shade off.
          const colour = (await ringColour(frameFile, { x, y, w, h }, source)) || String(m.bg || '#FFFFFF').replace('#', '');
          boxes.push(`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=0x${colour}@1:t=fill`);
        }
        await sh('ffmpeg', ['-v', 'error', '-y', '-i', frameFile, '-vf', boxes.join(','), path.join(tmp, 'still-clean.png')]);
        fs.renameSync(path.join(tmp, 'still-clean.png'), frameFile);
      }
      await sh('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', '30', '-t', String(length), '-i', frameFile, ...(source.audio ? ['-i', video, '-map', '0:v', '-map', '1:a:0'] : []),
        '-t', String(length), '-c:v', 'libx264', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-r', '30', ...(source.audio ? ['-c:a', 'aac', '-b:a', '192k'] : []),
        '-movflags', '+faststart', newFile(name)], 300000);
      meta = { ...await probe(newFile(name)), watermark: Boolean(watermark), still: at, ...(erase.length ? { erased: true } : {}) };
    } else {
      fs.copyFileSync(video, newFile(name));
      meta = { ...await probe(newFile(name)), watermark: Boolean(watermark) };
    }
    const duration = Math.round(Math.min(meta.duration, ORIGINAL_MAX_SECONDS) * 10) / 10;
    run(`UPDATE productions SET upload = ?, upload_meta = ?, duration = ?, stage = 'putting the words on it' WHERE id = ? AND brand_id = ?`, name, JSON.stringify(meta), duration, p.id, B());
    return get(p.id);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export async function runUpload(id) {
  try {
    let p = get(id);
    const original = p.upload_source === 'original';
    if (original && !p.upload) p = await fetchOriginal(p);
    const meta = json(p.upload_meta, {});
    const file = upFile(p.upload);
    const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B()) : null;
    const found = item && p.adaptation !== null ? adaptationOf(item, p.adaptation) : null;
    const ad = found?.adaptation || null;
    const kbNotes = original ? [] : await kb.inspiration('script', [ad?.title, ad?.hook, ad?.beats, found?.analysis?.format_name, p.upload_kind].join(' '));
    // On a picture whose words are placed in it (text items), the top caption would repeat them.
    const placedWords = (ad?.media || []).some(m => m.kind === 'text');
    const overlay = original ? (stillOf(p) !== null && placedWords ? { ...exactOverlay(ad, p.duration), beats: [] } : exactOverlay(ad, p.duration)) : await trace.context({ task: 'overlay', ref_id: id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeOverlay({ brand: brandText({ look: claude.brandLookFor(p) }), kind: p.upload_kind, duration: p.duration,
        images: await pictureFor(file, p.upload_kind, p.duration), adaptation: ad, source: found ? radarSource(found.analysis, ad, { duration: p.duration }) : '',
        anchor: anchorOf(ad), kbNotes, learnings: learningsText(), branding: brandingOf(p) });
      trace.finish({ kb_cited: out.kb_refs, items: out.beats.length });
      return out;
    });
    run(`UPDATE productions SET overlay = ?, title = COALESCE(NULLIF(?, ''), title), status = 'running', stage = 'rendering' WHERE id = ? AND brand_id = ?`,
      JSON.stringify(overlay), ad ? '' : overlay.title, id, B());
    const ext = path.extname(p.upload) || (p.upload_kind === 'photo' ? '.jpg' : '.mp4');
    const layers = layersOf(p, Number(p.duration));
    if (layers.length) run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', `rendering, with ${layers.length} of your file${layers.length === 1 ? '' : 's'} on top`, id, B());
    const project = writeProject(id, ({ dir, assets }) => {
      fs.copyFileSync(file, path.join(dir, 'assets', `upload${ext}`));
      return hypitSource.suppliedSource({ kind: p.upload_kind, src: `../assets/upload${ext}`, ...meta }, overlay,
        { assets, branding: brandingOf(p), look: pieceLook(p), layers: material.copyInto(withLayerLooks(p, layers), path.join(dir, 'assets')) });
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
export const expectFor = (p, o) => ({ duration: lengthOf(p) || null, still: stillOf(p) !== null,
  sound: Boolean(o.song) || p.kind === 'generate' || (p.upload_kind === 'video' && json(p.upload_meta, {}).audio === true) || (json(p.layers, []) || []).some(l => l.sound) });

// ---------------------------------------------------------------- the words on screen (lib/textcheck.js, vetto-brand's)
// Mistakes, each with a suggested fix, and precedents as information: hints, never a block. A page reads them without
// waiting (screenTextOf: the local checks, plus Claude's proofread once it is known for these exact words; when it is not,
// textcheck starts it once in the background, cached by the words). Every render checks the words it drew the same way
// and keeps the answer with its checks (qa.text), so the page shows what the video was made with. A render never waits
// for Claude.
const textCtx = p => ({ branding: p.branding, campaign: Boolean(p.ad_set_id), ref: p.id });
export const screenTextOf = p => textcheck.screenText(textcheck.itemsOfProduction(p), textCtx(p));
function checkText(p) {
  try {
    const t = screenTextOf(p);
    return { warnings: t.warnings, hints: t.hints, at: new Date().toISOString() };
  } catch (e) {
    log(p.id, 'text check', e.message);
    return { error: e.message };
  }
}

// Checks the videos among `outputs` (only the file `only` when given, keeping the earlier results) and makes the contact
// sheet of the video without the song when there is none yet. Returns the outputs, with the sheet, and the qa record.
async function checkVideos(p, outputs, { only = null } = {}) {
  const before = only ? json(p.qa, {}) || {} : {};
  const record = { videos: { ...(before.videos || {}) }, sheet: before.sheet || null, ...(before.text ? { text: before.text } : {}) };
  let out = [...outputs];
  if (!only) record.text = checkText(p);
  try {
    for (const o of out.filter(x => x.kind === 'video' && (!only || x.file === only))) {
      const file = upFile(o.file);
      const result = await qa.check(file, expectFor(p, o));
      record.videos[o.file] = { label: o.label, ...result };
      if (!o.song && !record.sheet) {
        const name = `prod-${p.id}-sheet-${hex()}.png`;
        const stamps = await qa.contactSheet(file, newFile(name), result.measured);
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
  const item = one('SELECT url, platform, pack FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B());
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
  run('UPDATE productions SET outputs = ?, qa = ? WHERE id = ? AND brand_id = ?', JSON.stringify(json(p.outputs, []).filter(o => o.file !== old.file)),
    checked ? JSON.stringify(checked) : null, id, B());
  fs.rmSync(newFile(path.basename(old.file)), { force: true });
};

// The song a person picked. `file` is an uploaded audio file (multer), already in the uploads folder.
// A new song file, or another kind of song, removes the old file and the video mixed with it.
// The rights tick is optional (the team decides, 5 Oct 2026): a new file without it is saved with SONG_WARNING,
// song_rights_by stays empty, and the save is recorded as an override. Returns the warning, or null.
export const SONG_WARNING = 'The rights to this song are not ticked: check that you may use it before posting. You decide.';
export async function setSong(id, { kind, title, url, start, gain, rights } = {}, file = null, userId = null) {
  const p = get(id);
  if (!p) throw new Error('This production does not exist.');
  if (!song.KINDS.includes(kind)) throw new Error('Pick a TikTok sound, a song file or no song.');
  if (mixing.has(p.id)) throw new Error('The song is being mixed. Try again in a moment.');
  const text = v => String(v ?? '').trim().slice(0, 200);
  let warning = null;
  if (kind === 'tiktok') {
    if (!text(title)) throw new Error('Write the name of the TikTok sound.');
    if (text(url) && !song.cleanUrl(url)) throw new Error('The link must be a web address (https://…).');
    run(`UPDATE productions SET song_kind = 'tiktok', song_title = ?, song_url = ?, song_file = NULL, song_start = NULL, song_gain = NULL,
      song_rights_by = NULL WHERE id = ? AND brand_id = ?`, text(title), song.cleanUrl(url), p.id, B());
  } else if (kind === 'file') {
    if (!file && !p.song_file) throw new Error('Choose the song file (mp3, m4a, wav or aac).');
    const from = Math.max(0, Math.round((Number(start) || 0) * 10) / 10);
    const level = song.levelOf(gain).gain;
    const info = await song.audioInfo(upFile(file?.filename || p.song_file));
    if (!info.audio) throw new Error('This file has no sound in it.');
    if (from >= info.duration - 0.5) throw new Error(`The song is ${info.duration.toFixed(1)} s long, so it cannot start at ${from} s.`);
    const name = text(title) || (file ? text(path.parse(String(file.originalname || '')).name) : p.song_title) || 'Song';
    run(`UPDATE productions SET song_kind = 'file', song_title = ?, song_url = NULL, song_file = ?, song_start = ?, song_gain = ?,
      song_rights_by = ? WHERE id = ? AND brand_id = ?`, name, file ? file.filename : p.song_file, from, level, file ? (rights ? userId : null) : p.song_rights_by, p.id, B());
    if (file && !rights) warning = SONG_WARNING;
  } else {
    run(`UPDATE productions SET song_kind = 'none', song_title = NULL, song_url = NULL, song_file = NULL, song_start = NULL, song_gain = NULL,
      song_rights_by = NULL WHERE id = ? AND brand_id = ?`, p.id, B());
  }
  if (p.song_file && (kind !== 'file' || file)) {
    fs.rmSync(newFile(path.basename(p.song_file)), { force: true });
    dropSongVideo(p.id);
  }
  if (warning) recordOverride({ kind: 'song_rights', refId: p.id, userId, note: `Song file "${text(title) || file?.originalname || 'Song'}" saved without the rights tick.` });
  return warning;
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
    await song.mix({ video: upFile(base.file), song: upFile(p.song_file),
      start: p.song_start || 0, gain: p.song_gain || 0, to: newFile(name) });
    dropSongVideo(p.id);
    const now = get(p.id);
    const outputs = json(now.outputs, []);
    outputs.splice(outputs.findIndex(o => o.file === base.file) + 1, 0, { kind: 'video', file: name, label: 'Video with song', mime: 'video/mp4', song: true });
    const checked = await checkVideos(now, outputs, { only: name });
    run('UPDATE productions SET outputs = ?, qa = ? WHERE id = ? AND brand_id = ?', JSON.stringify(checked.outputs), JSON.stringify(checked.qa), p.id, B());
    return name;
  } finally { mixing.delete(p.id); }
}

// The voice of a generated video (lib/voice.js), picked before it is generated; '' or null is no voice. The estimate follows.
export function setVoice(id, voiceId) {
  const p = get(id);
  if (!p || p.kind !== 'generate') throw new Error('Only a generated video takes a voice.');
  if (!['draft', 'error'].includes(p.status) || canPickUp(p)) throw new Error('The voice is picked before the video is generated.');
  const v = voiceId ? voice.voiceOf(String(voiceId)) : null;
  if (voiceId && !v) throw new Error('Pick a voice from the list.');
  const sc = json(p.script, null);
  if (v && voice.unavailable(HYPIT_DIR)) throw new Error(voice.unavailable(HYPIT_DIR));
  if (v && !voice.linesOf(sc).length) throw new Error('This shot list has no voice lines. Write it again to get some.');
  run('UPDATE productions SET voice_id = ?, estimate_usd = ? WHERE id = ? AND brand_id = ?', v?.id || null, sc ? estimate(sc, { voice: v?.id }).usd : p.estimate_usd, p.id, B());
}

// ---------------------------------------------------------------- iterate
// Variants of a finished piece along one axis (system/CONTENT-BRAIN.md, phase 4: one material build, many variants;
// creative/5-refine/refine-iterate.md: change one thing, keep what won). One Claude call writes a batch
// (claude.writeVariants, task iterate), then the swap test says how branded their hooks are. Nothing is rewritten by
// itself: "Make it more <brand>" on a variant (moreBrand below) is one call more, when a person clicks it.
// A variant keeps its parent's branding level and its end clip choice.
// - caption, offer, pain, tov: new words over the parent's own footage (an upload's file, or a generated video's
//   "Footage without text"), rendered on this laptop at no charge, then checked and given the parent's song.
// - style: a new look needs new footage. Each variant becomes a generated draft with its shot list and estimate, and
//   waits for the approver's paid approval like any generated video. Nothing is paid here.
// A variant keeps its parent's Radar save and adaptation, so it belongs to the same content unit. It has its own link to
// the footage and the song file, so deleting the parent or a variant never takes the other's files.
addColumn('productions', 'parent_id', 'INTEGER');
for (const c of ['variant_axis', 'variant_note', 'swap_test', 'swap_rewrite']) addColumn('productions', c, 'TEXT');
export const AXES = (ctx = brandCtx()) => claude.VARIANT_AXES(ctx);
export const VARIANTS_MAX = claude.VARIANTS_MAX;

export const variantsOf = id => all('SELECT * FROM productions WHERE parent_id = ? AND brand_id = ? ORDER BY id', Number(id), B());
const inProgress = p => ['running', 'writing'].includes(p.status) || p.script_status === 'pending';
export const variantsBusy = id => variantsOf(id).some(inProgress);

// The footage a variant renders on: a generated video's footage without text, or an upload's or a variant's own file.
export function footageOf(p) {
  if (p?.status !== 'done') return null;
  if (p.kind === 'generate') return json(p.outputs, []).find(o => o.kind === 'footage')?.file || null;
  return p.upload || null;
}
// A generated video made before "Footage without text" was kept: its clips are still in its Hypit build, so they are
// exported and cut together here on the shot list's timing, at 1080×1920, each with its own sound or silence. Free.
const rebuilding = new Set();
export const footageBusy = id => rebuilding.has(Number(id));
export const canRebuildFootage = p => p?.kind === 'generate' && p.status === 'done' && Boolean(p.build_id) && !footageOf(p)
  && (json(p.script, {}).shots || []).length > 0;
export async function rebuildFootage(id) {
  const p = get(id);
  if (!canRebuildFootage(p)) throw new Error('Only a finished generated video without its footage can get it back.');
  if (rebuilding.has(p.id)) throw new Error('Its footage is already being made.');
  rebuilding.add(p.id);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `prod-${p.id}-clips-`));
  try {
    const parts = [];
    for (const [i, s] of json(p.script, {}).shots.entries()) {
      const clip = path.join(tmp, `shot-${i + 1}.mp4`);
      await runner.get({ build: p.build_id, output: `shot-${i + 1}.video`, to: clip });
      const sound = (await probe(clip)).audio;
      const part = path.join(tmp, `part-${i + 1}.mp4`);
      await sh('ffmpeg', ['-v', 'error', '-y', '-i', clip, ...(sound ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
        '-t', String(Math.max(0.1, Number(s.end) - Number(s.start))),
        '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1',
        '-map', '0:v:0', '-map', sound ? '0:a:0' : '1:a:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', part], 300000);
      parts.push(part);
    }
    const list = path.join(tmp, 'list.txt');
    fs.writeFileSync(list, parts.map(f => `file '${f}'`).join('\n'));
    const name = `prod-${p.id}-${crypto.randomBytes(6).toString('hex')}-footage.mp4`;
    await sh('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', newFile(name)], 300000);
    await loudness.normalize(newFile(name)).catch(e => log(p.id, 'footage: the sound kept its level:', e.message));
    const outputs = json(get(p.id).outputs, []);
    outputs.push({ kind: 'footage', file: name, label: 'Footage without text', mime: 'video/mp4' });
    run('UPDATE productions SET outputs = ? WHERE id = ? AND brand_id = ?', JSON.stringify(outputs), p.id, B());
    return name;
  } finally {
    rebuilding.delete(p.id);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// The words a variant changes: a generated video's beats, end card and caption, or an upload's or a variant's overlay.
export function wordsOf(p) {
  const w = json(p?.kind === 'generate' ? p.script : p?.overlay, null);
  return { title: w?.title || p?.title || '', beats: w?.beats || [], cta: w?.cta || '', caption: w?.caption || '' };
}
const hookOf = v => v.beats?.[0]?.text || v.cta || v.title;
// The value in an offer variant's note ("$10 sign-up voucher"): the first number, whatever the brand's money looks like.
const voucherOf = p => Number(/\d+(?:[.,]\d+)?/.exec(p?.variant_note || '')?.[0].replace(',', '.')) || null;
// A shot list is 8, 10 or 15 s long: the one closest to the parent's length.
const nearestDuration = d => claude.SCRIPT_DURATIONS.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a));

// A new name in the uploads folder for the same file: a hard link, or a copy where a link does not work.
function linkUpload(file, prefix) {
  const name = `${prefix}-${crypto.randomBytes(12).toString('hex')}${path.extname(file)}`;
  try { fs.linkSync(upFile(file), newFile(name)); } catch { fs.copyFileSync(upFile(file), newFile(name)); }
  return name;
}
// The parent's song, for a variant: the same TikTok sound, or the same song file, mixed in after the render.
const SONG = ['song_kind', 'song_title', 'song_url', 'song_file', 'song_start', 'song_gain', 'song_rights_by'];
function songOf(parent) {
  const file = parent.song_file ? path.basename(parent.song_file) : null;
  if (parent.song_kind === 'file' && file && fs.existsSync(upFile(file))) {
    return ['file', parent.song_title, null, linkUpload(file, 'song'), parent.song_start, parent.song_gain, parent.song_rights_by];
  }
  if (parent.song_kind === 'tiktok') return ['tiktok', parent.song_title, parent.song_url, null, null, null, null];
  return [null, null, null, null, null, null, null];
}

// The rows come first, so the pages show them while Claude writes. Returns their ids; runVariants does the work.
// An offer variant gets its voucher here, spread over the batch: 5, 10, 15, then again.
export async function createVariants(parentId, { axis, count = 3, userId = null } = {}) {
  const parent = get(parentId);
  if (!parent) throw new Error('This production does not exist.');
  const spec = Object.hasOwn(AXES(), axis) ? AXES()[axis] : null;
  if (!spec) throw new Error(`Pick what the variants change: ${Object.keys(AXES()).map(k => AXES()[k].label.toLowerCase()).join(', ')}.`);
  if (parent.kind === 'carousel') throw new Error('A carousel is changed slide by slide on its own page.');
  if (parent.status !== 'done') throw new Error('Variants are made from a finished video.');
  if (variantsBusy(parent.id)) throw new Error('Variants of this video are still being made. Wait for them to finish.');
  const n = Math.min(VARIANTS_MAX, Math.max(1, Math.round(Number(count)) || 3));
  const insert = (cols, vals) => Number(run(`INSERT INTO productions (brand_id, parent_id, variant_axis, radar_item_id, adaptation, brief, branding, end_clip_on, look, looks, created_by, ${cols.join(', ')})
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${cols.map(() => '?').join(', ')})`, B(), parent.id, axis, parent.radar_item_id, parent.adaptation, parent.brief,
  brandingOf(parent), keptEndClip(parent) ? 1 : 0, parent.look ?? null, parent.looks ?? null, userId, ...vals).lastInsertRowid);
  if (!spec.free) {
    const mascot = parent.kind === 'generate' ? parent.mascot : 0;
    return Array.from({ length: n }, () => insert(['kind', 'title', 'mascot', 'duration', 'script_status', 'status', 'layers', ...SONG],
      ['generate', parent.title, mascot, nearestDuration(Number(parent.duration) || 10), 'pending', 'draft', parent.layers, ...songOf(parent)]));
  }
  const footage = footageOf(parent);
  if (!footage && parent.kind === 'generate') throw new Error('This video was made before its footage without text was kept, so only a new style can vary it.');
  if (!footage || !fs.existsSync(upFile(footage))) throw new Error('The footage of this video is missing.');
  const kind = parent.kind === 'generate' ? 'video' : parent.upload_kind;
  const meta = parent.kind === 'generate' ? await probe(upFile(footage)) : json(parent.upload_meta, {});
  if (variantsBusy(parent.id)) throw new Error('Variants of this video are still being made. Wait for them to finish.');
  // A generated video's footage without text already shows the team's material; an upload's own file does not.
  const layers = parent.kind === 'generate' ? null : parent.layers;
  return Array.from({ length: n }, (_, i) => insert(['kind', 'title', 'duration', 'upload', 'upload_kind', 'upload_meta', 'status', 'stage', 'variant_note', 'layers', ...SONG],
  ['variant', parent.title, lengthOf(parent), linkUpload(footage, 'src'), kind, JSON.stringify(meta), 'writing', 'Claude is writing the variants',
    axis === 'offer' ? `${money(claude.VOUCHERS()[i % claude.VOUCHERS().length], brandCtx().market)} sign-up voucher` : null, layers, ...songOf(parent)]));
}

// A free variant whose words are given, not written by Claude (lib/ad-video.js: an ad's hook and button over a finished
// piece's footage without text). The row is ready to render; renderVariant renders it here, at no charge.
export async function givenVariant(parentId, words, { axis = 'ad', note = null, userId = null } = {}) {
  const parent = get(parentId);
  if (!parent || parent.status !== 'done' || ['carousel', 'static'].includes(parent.kind)) throw new Error('A video ad is made from a finished video.');
  const footage = footageOf(parent);
  if (!footage && parent.kind === 'generate') throw new Error('This video was made before its footage without text was kept: make a new video for this ad.');
  if (!footage || !fs.existsSync(upFile(footage))) throw new Error('The footage of this video is missing.');
  const meta = parent.kind === 'generate' ? await probe(upFile(footage)) : json(parent.upload_meta, {});
  const cols = ['parent_id', 'variant_axis', 'radar_item_id', 'adaptation', 'brief', 'branding', 'end_clip_on', 'look', 'looks', 'created_by', 'kind', 'title', 'duration',
    'upload', 'upload_kind', 'upload_meta', 'overlay', 'status', 'stage', 'variant_note', 'layers', ...SONG];
  return Number(run(`INSERT INTO productions (brand_id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`, B(), parent.id, axis, parent.radar_item_id, parent.adaptation,
    parent.brief, brandingOf(parent), keptEndClip(parent) ? 1 : 0, parent.look ?? null, parent.looks ?? null, userId, 'variant', words.title || parent.title, lengthOf(parent), linkUpload(footage, 'src'),
    parent.kind === 'generate' ? 'video' : parent.upload_kind, JSON.stringify(meta), JSON.stringify({ ...words, duration: lengthOf(parent) }), 'running', 'waiting to render',
    note, parent.kind === 'generate' ? null : parent.layers, ...songOf(parent)).lastInsertRowid);
}

// The hook is the first beat's words, else the end card, else the title.
const withHook = (v, text) => (v.beats.length ? { ...v, beats: v.beats.map((b, m) => (m ? b : { ...b, text })) } : v.cta ? { ...v, cta: text } : { ...v, title: text });

// "Make it more <brand>" on one variant, when a person clicks it: its hook is written again in one Claude call, within a
// beat's length (at most 7 words, or the hook's own count). A variant already rendered is rendered again with it, here and
// free; a style variant's shot list keeps its timing and gets the new words. The original stays for "Undo". An offer
// variant's hook is its parent's, word for word, so it has no button.
const wordCount = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
export const canMoreBrand = p => Boolean(p?.parent_id) && p.variant_axis !== 'offer' && Boolean(p.overlay) && !inProgress(p)
  && (p.kind === 'variant' ? ['done', 'error'].includes(p.status) : ['draft', 'error'].includes(p.status) && !canPickUp(p));
function setHook(p, text, anchor, swap) {
  const words = withHook(json(p.overlay), text);
  const sc = json(p.script, null);
  const was = hookOf(json(p.overlay));
  const script = sc?.beats?.length && sc.beats[0].text === was ? { ...sc, hook: text, beats: sc.beats.map((b, m) => (m ? b : { ...b, text })) } : sc;
  run(`UPDATE productions SET overlay = ?, script = ?, swap_test = ?, swap_rewrite = ? WHERE id = ? AND brand_id = ?`, JSON.stringify({ ...words, ...anchor }),
    script ? JSON.stringify(script) : p.script, swap.swap_test, swap.swap_rewrite, p.id, B());
  if (p.kind !== 'variant') return null;
  run(`UPDATE productions SET status = 'running', stage = 'rendering', error = NULL WHERE id = ? AND brand_id = ?`, p.id, B());
  return renderVariant(p.id);
}
// The ledger's name for the variants of one video: they are retried and made again as a set.
const variantSet = p => ({ type: 'variant_set', id: p.parent_id ?? p.id });
export async function moreBrand(id, userId = null) {
  const p = get(id);
  if (!canMoreBrand(p)) throw new Error(`Only a variant that is not being made gets a more ${brandCtx().core.name} hook.`);
  if (swaptest.parseRecord(p.swap_rewrite)?.kept === 'rewrite') throw new Error(`It was already made more ${brandCtx().core.name}: undo it first.`);
  const words = json(p.overlay);
  const from = hookOf(words);
  const r = await swaptest.moreBrand({ kind: 'concept', text: from, format: 'video variant', anchor: words.anchor, anchor_words: words.anchor_words },
    json(p.swap_test, null), list => trace.context({ task: 'rewrite', ref_id: p.id }, () => claude.rewriteGeneric(list, brandText())));
  const text = String(r.text).split(/\s+/).filter(Boolean).slice(0, Math.max(7, wordCount(from))).join(' ');
  const record = { ...r.record, to: text };
  const render = setHook(get(id), text, { anchor: r.anchor || words.anchor, anchor_words: r.anchor_words || words.anchor_words },
    { swap_test: null, swap_rewrite: JSON.stringify(record) });
  ledger.record({ userId }, { kind: 'change', action: 'regenerate', subject: variantSet(p), payload: { what: 'more on-brand hook', previous_ids: [p.id] } });
  return { render };
}
export function undoBrand(id, userId = null) {
  const p = get(id);
  const r = swaptest.parseRecord(p?.swap_rewrite);
  if (r?.kept !== 'rewrite') throw new Error('There is nothing to undo.');
  if (!canMoreBrand(p)) throw new Error('Wait until it is made.');
  const words = json(p.overlay);
  // record: the rewrite taken back, a no to it (lib/taste.js).
  const render = setHook(p, r.from, { anchor: r.anchor ?? words.anchor, anchor_words: r.anchor_words ?? words.anchor_words },
    { swap_test: r.before ? JSON.stringify(r.before) : null, swap_rewrite: null });
  const s = variantSet(p);
  let parent = null;   // the newest more-on-brand event of this set, found by subject: a failed lookup leaves the undo unlinked
  try { parent = db.prepare(`SELECT id FROM learning_events WHERE brand_id = ? AND subject_type = ? AND subject_id = ? AND kind = 'change' AND action = 'regenerate' AND json_extract(payload, '$.what') = 'more on-brand hook' AND EXISTS (SELECT 1 FROM json_each(payload, '$.previous_ids') WHERE value = ?) ORDER BY id DESC LIMIT 1`).get(B(), s.type, String(s.id), p.id)?.id ?? null; } catch { /* unlinked */ }
  ledger.record({ userId }, { kind: 'decide', action: 'undo', subject: s, parent, payload: { undid: 'regenerate' } });
  return { record: r, render };
}

// One Claude call for the batch (`rows` are the variants to write), then one swap test over their hooks: a measure only.
async function writeBatch(parent, axis, rows, { note = '', taken = [] } = {}) {
  const words = wordsOf(parent);
  const item = parent.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', parent.radar_item_id, B()) : null;
  const found = item && parent.adaptation !== null ? adaptationOf(item, parent.adaptation) : null;
  const ad = found?.adaptation || json(parent.brief, null);
  const own = footageOf(parent);
  const look = own || baseVideo(parent)?.file;
  const kind = own && parent.kind !== 'generate' ? parent.upload_kind : 'video';
  const images = look ? await pictureFor(upFile(look), kind, lengthOf(parent) || 10) : [];
  const vouchers = axis === 'offer' ? rows.map((r, i) => voucherOf(r) || claude.VOUCHERS()[i % claude.VOUCHERS().length]) : [];
  const kbNotes = await kb.inspiration('script', [words.title, ...words.beats.map(b => b.text), ad?.title, ad?.hook, AXES()[axis].label].join(' '));
  const list = await trace.context({ task: 'iterate', ref_id: parent.id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
    playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('iterate') }, async () => {
    const out = await claude.writeVariants({ brand: brandText({ look: claude.brandLookFor(parent) }), axis, count: rows.length, note, parent: words, kind, duration: lengthOf(parent) || 10,
      images, adaptation: ad, source: found ? radarSource(found.analysis, ad) : '', vouchers, taken, kbNotes, learnings: learningsText(), teamChoices: teamChoices(),
      branding: brandingOf(parent), anchor: anchorOf(json(parent.overlay, null), json(parent.script, null), ad) });
    trace.finish({ kb_cited: out.filter(Boolean).flatMap(v => v.kb_refs), items: out.filter(Boolean).length });
    return out;
  });
  const written = list.filter(Boolean);
  const verdicts = written.length ? await trace.context({ task: 'swap', ref_id: parent.id },
    () => claude.swapTest(written.map(v => ({ kind: 'concept', text: hookOf(v) })), brandText())) : [];
  let k = 0;
  return list.map(v => (v ? { ...v, swap: verdicts[k++] || null, swap_rewrite: null } : null));
}

// The words of one variant, its note and its swap verdict. A free variant then waits for its turn to render.
function saveWords(id, v) {
  const p = get(id);
  const words = { title: v.title, duration: Number(p.duration), beats: v.beats, cta: v.cta, caption: v.caption, fit_note: '', kb_refs: v.kb_refs,
    anchor: v.anchor, anchor_words: v.anchor_words, checks: v.checks || [] };
  run(`UPDATE productions SET overlay = ?, title = COALESCE(NULLIF(?, ''), title), variant_note = ?, swap_test = ?, swap_rewrite = ?, status = ?, stage = ? WHERE id = ? AND brand_id = ?`,
    JSON.stringify(words), v.title, v.variant_note || p.variant_note, v.swap ? JSON.stringify(v.swap) : null, v.swap_rewrite ? JSON.stringify(v.swap_rewrite) : null,
    p.kind === 'variant' ? 'running' : p.status, p.kind === 'variant' ? 'waiting to render' : null, id, B());
}
const failVariant = (id, e) => (get(id)?.kind === 'generate'
  ? run(`UPDATE productions SET script_status = 'error', script_error = ? WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 600), id, B())
  : fail(id, e));

// The new words over the variant's own link to the footage, through the same Source as an upload: local and free.
export async function renderVariant(id) {
  try {
    const p = get(id);
    run(`UPDATE productions SET status = 'running', stage = 'rendering', error = NULL WHERE id = ? AND brand_id = ?`, id, B());
    const ext = path.extname(p.upload) || (p.upload_kind === 'photo' ? '.jpg' : '.mp4');
    const layers = layersOf(p, Number(p.duration));
    const project = writeProject(id, ({ dir, assets }) => {
      fs.copyFileSync(upFile(p.upload), path.join(dir, 'assets', `upload${ext}`));
      return hypitSource.suppliedSource({ kind: p.upload_kind, src: `../assets/upload${ext}`, ...json(p.upload_meta, {}) }, json(p.overlay),
        { assets, branding: brandingOf(p), look: pieceLook(p), layers: material.copyInto(withLayerLooks(p, layers), path.join(dir, 'assets')) });
    });
    const buildId = await buildVideo(id, project);
    const outputs = await collect(get(id), buildId);
    // The parent's song file, mixed in before the variant counts as ready (as "Mix the song" does, free).
    if (p.song_kind === 'file' && p.song_file) {
      run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', 'mixing the song', id, B());
      const name = `prod-${id}-song-${hex()}.mp4`;
      try {
        await song.mix({ video: upFile(outputs[0].file), song: upFile(p.song_file),
          start: p.song_start || 0, gain: p.song_gain || 0, to: newFile(name) });
        outputs.splice(1, 0, { kind: 'video', file: name, label: 'Video with song', mime: 'video/mp4', song: true });
      } catch (e) { log(id, 'song', e.message); }
    }
    await finish(id, outputs, 0, buildId);
  } catch (e) { fail(id, e); }
}

// Claude writes the batch, then each free variant is rendered in turn and each style variant gets its shot list.
// A variant Claude did not write is marked, to be written again on its own.
export async function runVariants(parentId, ids, { note = '' } = {}) {
  const parent = get(parentId);
  const rows = ids.map(get).filter(Boolean);
  if (!parent || !rows.length) return;
  const axis = rows[0].variant_axis;
  let list;
  try {
    list = await writeBatch(parent, axis, rows, { note: String(note || '').trim().slice(0, 300) });
  } catch (e) {
    log('variants of', parentId, e.message);
    for (const r of rows) failVariant(r.id, e);
    return;
  }
  const written = [];
  rows.forEach((r, i) => {
    if (list[i]) { saveWords(r.id, list[i]); written.push(r.id); } else failVariant(r.id, new Error(`Claude wrote ${list.filter(Boolean).length} of ${rows.length} variants: write this one again.`));
  });
  for (const id of written) await (AXES()[axis].free ? renderVariant(id) : writeScript(id));
}

// "Make it again" on a variant: rendered again when its words exist (free), else written again on its own (one Claude
// call), without the pain points, tones or styles its other variants use. A style variant writes its shot list again.
export function retryVariant(id, userId = null) {
  const p = get(id);
  if (!p?.parent_id) throw new Error('This is not a variant.');
  if (inProgress(p)) throw new Error('It is already being made.');
  const style = p.kind === 'generate';
  if (style ? !['draft', 'error'].includes(p.status) : p.status !== 'error') throw new Error(style ? 'It is already generated.' : 'Only a failed variant is made again.');
  if (canPickUp(p)) throw new Error('Its render may still finish: pick it up instead.');
  const parent = get(p.parent_id);
  if (!p.overlay && parent?.status !== 'done') throw new Error('The video it varies is gone, so its words cannot be written again.');
  if (style) run(`UPDATE productions SET script_status = 'pending', script_error = NULL, status = 'draft', error = NULL WHERE id = ? AND brand_id = ?`, id, B());
  else run(`UPDATE productions SET status = ?, stage = ?, error = NULL WHERE id = ? AND brand_id = ?`, p.overlay ? 'running' : 'writing', p.overlay ? 'rendering' : 'Claude is writing the variant', id, B());
  ledger.record({ userId }, { kind: 'change', action: 'regenerate', subject: variantSet(p), payload: { what: 'variant again', axis: p.variant_axis, previous_ids: [p.id] } });
  return (async () => {
    if (!p.overlay) {
      try {
        const taken = ['pain', 'tov', 'style'].includes(p.variant_axis) ? variantsOf(parent.id).filter(x => x.id !== p.id).map(x => x.variant_note).filter(Boolean) : [];
        const [v] = await writeBatch(parent, p.variant_axis, [p], { taken });
        if (!v) throw new Error('Claude wrote no variant. Try again.');
        saveWords(id, v);
      } catch (e) { log(id, e.message); return failVariant(id, e); }
    }
    return style ? writeScript(id) : renderVariant(id);
  })();
}

// A style variant's shot list: the parent's idea and its variant's words, in the new style. Like any shot list it only
// shows its estimate; the approver approves the spend before Hypit generates anything.
async function writeStyleScript(p) {
  try {
    const parent = p.parent_id ? get(p.parent_id) : null;
    const words = json(p.overlay, null) || wordsOf(parent);
    const item = p.radar_item_id ? one('SELECT * FROM radar_items WHERE id = ? AND brand_id = ?', p.radar_item_id, B()) : null;
    const found = item && p.adaptation !== null ? adaptationOf(item, p.adaptation) : null;
    const ad = found?.adaptation || json(p.brief, null);
    const lines = (words.beats || []).map(b => b.text);
    const concept = { hook: lines.join('\n') || ad?.hook || p.title, angle: words.title || ad?.title || p.title,
      mechanism: found?.analysis?.mechanics || ad?.why || '', format: found?.analysis?.format_name || '', codes_used: p.mascot ? mascotCode() : '' };
    const source = [found ? radarSource(found.analysis, ad) : '', `A new visual style for a finished ${brandCtx().core.name} post${parent ? ` (#${parent.id})` : ''}. This version's one change is its look: ${p.variant_note || 'a new style'}.
The lock (capture, light, place, palette), every opening and every prompt follow that style. Keep the idea and the words.
- Its words on screen: ${lines.map(t => `"${t}"`).join(' · ') || '-'}
- End card: "${words.cta || '-'}" · Caption: "${words.caption || '-'}"`].filter(Boolean).join('\n\n');
    const kbNotes = await kb.inspiration('script', [concept.angle, concept.hook, p.variant_note].join(' '));
    const sc = await trace.context({ task: 'script', ref_id: p.id, arm: 'full', kb_offered: kbNotes.map(x => x.id),
      playbook_version: playbook.version(), playbook_notes: playbook.idsForTask('script') }, async () => {
      const out = await claude.writeScript({ concept, brand: brandText({ look: claude.wantsBrandLook(p.branding, { campaign: Boolean(parent?.ad_set_id) }) }), duration: p.duration, kbNotes, mascot: Boolean(p.mascot), source,
        anchor: anchorOf(json(p.overlay, null), ad), learnings: learningsText(), branding: brandingOf(p), keep: characterIds(parent) });
      trace.finish({ kb_cited: out.kb_refs, items: out.shots.length });
      return out;
    });
    run(`UPDATE productions SET script = ?, script_status = 'done', script_error = NULL, estimate_usd = ? WHERE id = ? AND brand_id = ?`,
      JSON.stringify({ ...sc, title: words.title || p.title, style: p.variant_note, playbook_version: playbook.version(), mode: modes.claude, written_at: new Date().toISOString() }),
      estimate(sc, { voice: p.voice_id }).usd, p.id, B());
  } catch (e) {
    log('script', p.id, e.message);
    run(`UPDATE productions SET script_status = 'error', script_error = ? WHERE id = ? AND brand_id = ?`, e.message, p.id, B());
  }
}

// ---------------------------------------------------------------- a new text look, rendered again here (free)
// After the team picks another look (lib/look-choice.js), a finished video is rendered again on this laptop, at no charge:
// - an upload or a variant over its own file, with its words and its layers, as when it was made ("own");
// - a generated video over its footage without text ("footage"), in a project of its own, so its paid clips are not made
//   again and its build stays the one that paid for them. The footage already shows the team's material.
// A generated video with a voice (its footage has none), or without its footage, keeps the look for its next build.
export function restyleRoute(p) {
  if (!p || inProgress(p) || canPickUp(p)) return null;
  const there = f => Boolean(f) && fs.existsSync(upFile(f));
  if (['upload', 'variant'].includes(p.kind)) return ['done', 'error'].includes(p.status) && p.overlay && there(p.upload) ? 'own' : null;
  if (p.kind === 'generate') return p.status === 'done' && !p.voice_id && json(p.script, null)?.beats && there(footageOf(p)) ? 'footage' : null;
  return null;
}
export async function restyle(id) {
  const p = get(id);
  const route = restyleRoute(p);
  if (!route) throw new Error('This piece cannot be rendered again here.');
  const before = json(p.outputs, []);
  run(`UPDATE productions SET status = 'running', stage = 'rendering the new look', error = NULL WHERE id = ? AND brand_id = ?`, id, B());
  try {
    let outputs;
    if (route === 'own') {
      const ext = path.extname(p.upload) || (p.upload_kind === 'photo' ? '.jpg' : '.mp4');
      // The material it was made with stays as it was: only the look changes.
      const recorded = (json(p.layers, null) || []).filter(l => !l.file || fs.existsSync(upFile(l.file)));
      const layers = p.layers ? recorded : layersOf(p, Number(p.duration));
      const project = writeProject(id, ({ dir, assets }) => {
        fs.copyFileSync(upFile(p.upload), path.join(dir, 'assets', `upload${ext}`));
        return hypitSource.suppliedSource({ kind: p.upload_kind, src: `../assets/upload${ext}`, ...json(p.upload_meta, {}) }, json(p.overlay),
          { assets, look: pieceLook(p), layers: material.copyInto(withLayerLooks(p, layers), path.join(dir, 'assets')) });
      });
      const buildId = await buildVideo(id, project);
      outputs = await collect(get(id), buildId);
      await finish(id, outputs, 0, buildId);
    } else {
      const footage = upFile(footageOf(p));
      const meta = await probe(footage);
      const sc = json(p.script);
      const project = writeProject(id, ({ dir, assets }) => {
        fs.copyFileSync(footage, path.join(dir, 'assets', 'footage.mp4'));
        return hypitSource.suppliedSource({ kind: 'video', src: '../assets/footage.mp4', ...meta }, { title: sc.title, duration: lengthOf(p), beats: sc.beats, cta: sc.cta },
          { assets, look: pieceLook(p) });
      }, { name: `p${id}-look` });
      const buildId = await runner.build({ runFile: project.runFile, onBuild: () => {}, onProgress: st => run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', st, id, B()) });
      const name = `prod-${id}-${hex()}.mp4`;
      run('UPDATE productions SET stage = ? WHERE id = ? AND brand_id = ?', 'exporting the video', id, B());
      await runner.get({ build: buildId, output: 'final.video', to: newFile(name) });
      const video = { kind: 'video', file: name, label: 'Video 9:16', mime: 'video/mp4' };
      await levelSound(p, [video]);
      // The new video takes the place of every video made with the old words (with the song, 4:5 and 1:1); the footage stays.
      outputs = [video, ...before.filter(o => o.kind !== 'video')];
      await finish(id, outputs, p.cost_usd, null);
    }
    const kept = new Set([p.upload, ...json(get(id).outputs, []).map(o => o.file)].filter(Boolean).map(f => path.basename(f)));
    for (const o of before) if (!kept.has(path.basename(o.file))) fs.rmSync(newFile(path.basename(o.file)), { force: true });
    if (p.song_kind === 'file' && p.song_file) await mixSong(id).catch(e => log(id, 'song', e.message));
  } catch (e) {
    // A paid video stays as it was, ready, with the reason kept for its page; an upload or a variant can be tried again.
    if (route === 'footage') {
      log(id, 'new look:', e.message);
      run(`UPDATE productions SET status = 'done', stage = NULL, error = ? WHERE id = ? AND brand_id = ?`, `The new look could not be rendered: ${String(e.message).slice(0, 500)}`, id, B());
    } else fail(id, e);
  }
}

// ---------------------------------------------------------------- the precedents a piece makes (lib/precedents.js)
// Every finished piece records what it was made with, as evidence for the Brand brain's precedents (step 1.1, vetto-brand):
// its text look and that look's font, its branding level, its recipe and its format (its voice is read from its words by
// precedents.recordPiece). A look or a branding level the team picked counts as their choice; the default one as what
// Vetto read from the piece. Recording a piece again replaces its values, so a new render or a new look never counts twice. It never stops
// a piece: a failure is logged.
// The recipes until the recipe register (PLAN-PRODUCTIE 1.3) names them: the route the piece was made by.
export function recipeOf(p) {
  if (!p) return null;
  if (p.kind === 'carousel') return 'carousel';
  if (p.kind === 'static') return json(p.design, null)?.words?.voucher ? 'voucher' : 'static';
  if (p.kind === 'variant' || (p.parent_id && p.kind !== 'generate')) return recipeOf(get(p.parent_id)) || 'team-footage';
  if (p.kind === 'generate') return p.ad_set_id ? 'ad-video' : 'ai-video';
  if (p.kind === 'upload') return p.upload_source === 'original' ? 'meme-on-original' : p.upload_source === 'character' ? 'character-swap' : 'team-footage';
  return null;
}
export function formatOf(p) {
  if (!p) return null;
  if (p.kind === 'carousel') return `carousel ${p.frame || '3:4'}`;
  if (p.kind === 'static') return 'static';
  return 'video 9:16';
}
export function recordPrecedents(id) {
  try {
    const p = get(id);
    if (!p || p.status !== 'done') return null;
    const look = pieceLook(p);
    const font = FACES[lookNamed(look).beat.face]?.family || null;
    const picked = isLook(p.look);
    // A level the team set is their choice (recordPiece takes it from the piece); a piece without one is light, the default.
    const out = precedents.recordPiece(p, { recipe: recipeOf(p), format: formatOf(p), ...(picked ? { look, font } : {}), ...(p.mascot && shotlist.mascotOf() ? { mascot: shotlist.mascotOf().name } : {}) });
    const read = (kind, value) => { out[kind] = precedents.record({ kind, value, piece: p.id, source: 'pieces' }); };
    if (!picked) { read('look', look); if (font) read('font', font); }
    if (!p.branding) read('branding', claude.brandingOf(p.branding));
    return out;
  } catch (e) {
    log(id, 'precedents:', e.message);
    return null;
  }
}
// Once, for the pieces finished before this: the same record for each of them. Safe to run again (it replaces). Run by
// hand only, never by itself; `dryRun` says what it would record. Returns { pieces, recipes: { recipe: count } }.
export function recordAllPrecedents({ dryRun = false } = {}) {
  const done = all(`SELECT * FROM productions WHERE brand_id = ? AND status = 'done' ORDER BY id`, B());
  const recipes = {};
  for (const p of done) {
    const r = recipeOf(p);
    recipes[r] = (recipes[r] || 0) + 1;
    if (!dryRun) recordPrecedents(p.id);
  }
  return { pieces: done.length, recipes };
}

// ---------------------------------------------------------------- housekeeping
// Jobs live in memory. A Hypit build keeps running in Hypit's own Runtime when the app stops, so its id is kept
// and the engine picks the build up by itself. What had no build yet is marked, to be started again.
export function recover() {
  run(`UPDATE productions SET script_status = 'error', script_error = 'Interrupted by a restart. Write it again.' WHERE script_status = 'pending' /* every brand */`);
  const stopped = all(`SELECT id, build_id, brand_id FROM productions WHERE status IN ('running', 'writing') /* every brand */`);
  run(`UPDATE productions SET status = 'error', stage = NULL,
    error = 'Interrupted by a restart.' || CASE WHEN build_id IS NULL THEN '' ELSE ' ${STILL_RUNNING} ' || build_id || '.' END
    WHERE status IN ('running', 'writing') /* every brand */`);
  for (const p of stopped.filter(x => x.build_id)) withBrand(p.brand_id, () => pickUp(p.id)).catch(e => log(p.id, e.message));
  return stopped.length;
}

export function remove(id) {
  const p = get(id);
  if (!p) return;
  if (['running', 'writing'].includes(p.status)) throw new Error('It is still being made.');
  spend.keep(p, { deleting: true });
  // Its numbers go with it; the TikTok dashboard's readings of its post stay, as the account's, without the piece.
  run(`DELETE FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND source NOT IN ('business', 'display', 'demo')`, p.id, B());
  stampPiece(B(), p.id, null);
  for (const f of filesOf(p)) fs.rmSync(newFile(path.basename(f)), { force: true });
  for (const d of [`p${p.id}`, `p${p.id}-voice`]) fs.rmSync(path.join(HYPIT_DIR, 'productions', 'engine', d), { recursive: true, force: true });
  run('DELETE FROM productions WHERE id = ? AND brand_id = ?', p.id, B());
}

// The files that belong to a production: its outputs, the upload it was made from, its song file, its voice lines, a
// carousel's pictures and a static's pictures (lib/statics.js).
const filesOf = p => [p.upload, p.song_file, ...json(p.outputs, []).map(o => o.file), ...voice.filesOf(json(p.voice, null)),
  ...(json(p.slides, []) || []).map(s => s?.file), ...Object.values(json(p.design, null)?.pictures || {}).map(x => x?.file),
  ...(json(p.pictures, null)?.frames || []).map(f => f?.file)].filter(Boolean);
// The picture `n` of a video in two steps (its first frame), for the page.
export function pictureOf(p, n) {
  const f = (json(p?.pictures, null)?.frames || []).find(x => x.n === Number(n));
  return f ? fileOf(p, f.file) : null;
}
// Where a file of this production is read from (its brand's uploads, lib/brand-files.js), or null when it is not one of its files.
export function fileOf(p, name) {
  return filesOf(p).includes(path.basename(name)) ? brandFileForRead('uploads', path.basename(name), p.brand_id) : null;
}
// Where a new file of this production is written: its brand's uploads.
export const writePath = (p, name) => brandFile('uploads', name, p.brand_id);
