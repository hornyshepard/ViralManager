// Stock clips: free footage from Pixabay for each moment of a plan, a third way to make a video next to AI footage and
// the team's own (system/CONTENT-BRAIN.md, section 8: the idea comes from MoneyPrinterTurbo, MIT; no code copied).
// 1. Claude splits the plan into moments and writes what each shows, with one- or two-word searches (claude.planStock).
// 2. Code searches Pixabay. A clip is kept only when its own tags carry every word of the search: the free test of
//    5 Oct 2026 showed the library matches loosely. Portrait or 4K clips come first, as their 9:16 crop stays sharp.
// 3. Claude sees three frames of each clip (claude.checkStock): fit, logos, recognisable faces, the best second to start.
// 4. A person picks one clip per moment. The clips are cut and joined into one footage file, then it is a production
//    like the team's own upload: the words go over it on this laptop (lib/production.js runUpload), with the free
//    variants, the song and the checks. Two short Claude calls; the clips and the render are free.
// Pixabay's API rules: searches are cached for 24 hours, files are downloaded (never shown from Pixabay's servers), and
// the pages say where the clips come from.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { DATA_DIR, UPLOAD_DIR } from './config.js';
import { db, one, run, json, addColumn } from './db.js';
import * as claude from './claude.js';
import * as trace from './trace.js';
import * as production from './production.js';
import { bin } from './videopack.js';

db.exec('CREATE TABLE IF NOT EXISTS stock_searches (query TEXT PRIMARY KEY, body TEXT NOT NULL, at INTEGER NOT NULL)');
// The plan, the clips found for each moment, their checks and the picks (lib/stock.js).
addColumn('productions', 'stock', 'TEXT');

export const PROVIDER = { name: 'Pixabay', url: 'https://pixabay.com/' };
export const STOCK_DIR = path.join(DATA_DIR, 'stock');
export const CANDIDATES = 3;
const CACHE_MS = 24 * 3600 * 1000;
const PREVIEW_DAYS = 3;
const FULL_MAX_BYTES = 400 * 1024 * 1024;
export const configured = () => Boolean(process.env.PIXABAY_API_KEY);
const log = (...a) => console.log('[stock]', ...a);
const r1 = v => Math.round(v * 10) / 10;
const hex = () => crypto.randomBytes(6).toString('hex');

// The network, replaceable in tests.
const defaultFetch = (url, opts) => fetch(url, opts);
let fetcher = defaultFetch;
export const setFetcher = fn => { fetcher = fn || defaultFetch; };

function sh(cmd, args, timeout = 300000) {
  return new Promise((resolve, reject) => execFile(bin(cmd) || cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' },
    (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr).trim().split('\n').pop()?.slice(0, 160) || err.message}`)) : resolve(stdout))));
}

// ---------------------------------------------------------------- search
// Pixabay's answer as clips: the file to cut from (portrait at least 1080 wide, else 4K, else 1080p marked soft), a
// smaller file to preview and check, and the thumbnail. Pixabay's own order is kept; soft clips go last.
export function clipsOf(body, term, minSeconds = 0) {
  const words = String(term).toLowerCase().split(/\s+/).filter(w => w.length > 2).map(w => w.slice(0, 5));
  const smallest = (list, k) => list.reduce((a, b) => (b[k] < a[k] ? b : a));
  const out = [];
  for (const [order, v] of (body?.hits || []).entries()) {
    if ((Number(v.duration) || 0) < minSeconds + 0.5) continue;
    const tags = String(v.tags || '').toLowerCase();
    if (!words.every(w => tags.includes(w))) continue;
    const files = Object.values(v.videos || {}).filter(f => f?.url && f.width && f.height)
      .map(f => ({ url: f.url, width: Number(f.width), height: Number(f.height), thumb: f.thumbnail || null }));
    const portrait = files.filter(f => f.height > f.width && f.width >= 1080);
    const tall = files.filter(f => f.height >= 2160);
    const hd = files.filter(f => f.height >= 1080);
    const full = portrait.length ? smallest(portrait, 'width') : tall.length ? smallest(tall, 'height') : hd.length ? smallest(hd, 'height') : null;
    if (!full) continue;
    const small = files.filter(f => Math.min(f.width, f.height) >= 720);
    const preview = small.length ? smallest(small, 'height') : full;
    out.push({ id: Number(v.id), page: String(v.pageURL || ''), by: String(v.user || ''), duration: Number(v.duration), tags: String(v.tags || ''),
      quality: portrait.length ? 'portrait' : tall.length ? '4k' : 'soft', full: { url: full.url, width: full.width, height: full.height },
      preview: { url: preview.url, width: preview.width, height: preview.height }, thumb: files.find(f => f.thumb)?.thumb || null, order });
  }
  return out.sort((a, b) => (a.quality === 'soft') - (b.quality === 'soft') || a.order - b.order).map(({ order, ...c }) => c);
}

export async function search(term, { minSeconds = 0 } = {}) {
  if (!configured()) throw new Error('Stock clips need PIXABAY_API_KEY in engine/.env.');
  const q = String(term).trim().toLowerCase().slice(0, 100);
  const key = `pixabay:${q}`;
  const hit = one('SELECT body, at FROM stock_searches WHERE query = ?', key);
  let body = hit && Date.now() - hit.at < CACHE_MS ? json(hit.body, null) : null;
  if (!body) {
    const params = new URLSearchParams({ key: process.env.PIXABAY_API_KEY, q, video_type: 'film', per_page: '40', safesearch: 'true' });
    let res;
    try { res = await fetcher(`https://pixabay.com/api/videos/?${params}`, { signal: AbortSignal.timeout(30000) }); } catch (e) { throw new Error(`Pixabay did not answer (${e.name === 'TimeoutError' ? 'no answer in 30 s' : e.message}).`); }
    // The key is in the address, so an error never repeats it.
    if (!res.ok) throw new Error(res.status === 429 ? 'Pixabay: too many searches in a minute. Wait a minute and try again.' : `Pixabay answered HTTP ${res.status}.`);
    body = await res.json();
    run(`INSERT INTO stock_searches (query, body, at) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET body = excluded.body, at = excluded.at`, key, JSON.stringify(body), Date.now());
  }
  return clipsOf(body, q, minSeconds);
}

// ---------------------------------------------------------------- files
async function download(url, to, { maxBytes = FULL_MAX_BYTES, timeout = 300000 } = {}) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok || !res.body) throw new Error(`Pixabay file: HTTP ${res.status}.`);
  if (Number(res.headers?.get?.('content-length')) > maxBytes) throw new Error('A stock clip is too big to download.');
  const part = `${to}.${hex()}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(part));
    fs.renameSync(part, to);
  } finally { fs.rmSync(part, { force: true }); }
  return to;
}
// The preview and the thumbnail of a clip, kept a few days in data/stock and shared by every production that finds it.
const previewName = c => `${c.id}-${c.preview.height}.mp4`;
const thumbName = c => `${c.id}.jpg`;
export const previewUrl = c => `/stock/${previewName(c)}`;
export const thumbUrl = c => (c.thumb && fs.existsSync(path.join(STOCK_DIR, thumbName(c))) ? `/stock/${thumbName(c)}` : '');
async function keepPreview(c) {
  fs.mkdirSync(STOCK_DIR, { recursive: true });
  const file = path.join(STOCK_DIR, previewName(c));
  if (!fs.existsSync(file)) await download(c.preview.url, file, { timeout: 120000 });
  const thumb = path.join(STOCK_DIR, thumbName(c));
  if (c.thumb && !fs.existsSync(thumb)) await download(c.thumb, thumb, { timeout: 60000 }).catch(e => log('thumbnail', c.id, e.message));
  return file;
}
export const fileOf = name => {
  const base = path.basename(String(name || ''));
  const file = path.join(STOCK_DIR, base);
  return /^\d+(-\d+)?\.(mp4|jpg)$/.test(base) && fs.existsSync(file) ? file : null;
};
// Previews older than a few days go: a production keeps only the clips it was made from, cut into its own footage.
export function prune({ days = PREVIEW_DAYS } = {}) {
  if (!fs.existsSync(STOCK_DIR)) return 0;
  const before = Date.now() - days * 24 * 3600 * 1000;
  let n = 0;
  for (const f of fs.readdirSync(STOCK_DIR)) {
    const file = path.join(STOCK_DIR, f);
    try { if (fs.statSync(file).mtimeMs < before) { fs.rmSync(file, { force: true }); n++; } } catch { /* gone already */ }
  }
  return n;
}

// Three places a moment could start in a clip, early, middle and late, each leaving the moment's length after it.
export const startsFor = (duration, len) => { const room = Math.max(0, Number(duration) - len - 0.2); return [0.1, 0.5, 0.9].map(f => r1(f * room)); };
// Three frames of a clip side by side, each cut to 9:16 as the video shows it: what Claude checks.
const CROP = 'crop=min(iw\\,ih*9/16):min(ih\\,iw*16/9),scale=144:256';
async function strip(file, at) {
  const inputs = at.flatMap(t => ['-ss', String(t), '-i', file]);
  const graph = `${at.map((_, i) => `[${i}:v]${CROP},setsar=1[f${i}]`).join(';')};${at.map((_, i) => `[f${i}]`).join('')}hstack=inputs=${at.length}`;
  return (await sh('ffmpeg', ['-v', 'error', ...inputs, '-filter_complex', graph, '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'], 120000)).toString('base64');
}

// ---------------------------------------------------------------- one production's clips
export const stockOf = p => json(p?.stock, null);
const saveStock = (id, st, stage = undefined) => (stage === undefined ? run('UPDATE productions SET stock = ? WHERE id = ?', JSON.stringify(st), id)
  : run('UPDATE productions SET stock = ?, stage = ? WHERE id = ?', JSON.stringify(st), stage, id));

// Clips for one moment, from its searches in order (or the person's own search), never one another moment already shows.
async function findFor(m, { exclude, term = null }) {
  const len = m.end - m.start;
  const found = [];
  for (const t of term ? [term] : m.terms) {
    for (const c of await search(t, { minSeconds: len })) {
      if (exclude.has(c.id) || found.some(x => x.id === c.id)) continue;
      found.push({ ...c, term: t });
      if (found.length >= CANDIDATES) return found;
    }
  }
  return found;
}

// The clip a moment starts with: the best fit, then one without a readable logo, then the library's order.
// Nothing that fits (0) is never picked for you.
export function choose(candidates) {
  let best = null;
  candidates.forEach((c, k) => {
    const score = c.check ? c.check.fit * 2 - (c.check.brands ? 1 : 0) : 1;
    if ((!c.check || c.check.fit > 0) && (best === null || score > best.score)) best = { k, score };
  });
  return best ? best.k : null;
}

// Searches, previews and checks the moments `which` of production `id`. `term` replaces a moment's own searches.
async function fill(id, which, { term = null } = {}) {
  const p = production.get(id);
  const st = stockOf(p);
  // A search again brings other clips: none that any moment already shows. When it finds none, the old ones stay.
  const exclude = new Set(st.moments.flatMap(m => (m.candidates || []).map(c => c.id)));
  const fresh = [];
  for (const i of which) {
    const m = st.moments[i];
    saveStock(id, st, `searching clips for moment ${i + 1} of ${st.moments.length}`);
    const found = await findFor(m, { exclude, term });
    m.note = found.length ? '' : `No ${m.candidates?.length ? 'other ' : ''}clips found${term ? ` for "${term}"` : ''}: try other words.`;
    if (found.length) { m.candidates = found; m.term_used = term || null; fresh.push(i); }
    for (const c of found) exclude.add(c.id);
  }
  const clips = [];
  const images = [];
  for (const i of fresh) {
    const m = st.moments[i];
    const len = m.end - m.start;
    saveStock(id, st, `checking the clips of moment ${i + 1}`);
    for (const c of m.candidates) {
      try {
        const file = await keepPreview(c);
        c.at = startsFor(c.duration, len);
        images.push({ data: await strip(file, c.at) });
        // Clips found with the team's own words are judged by those words.
        const shows = m.term_used ? `${m.term_used} (the team's own search; the plan said "${m.shows}")` : m.shows;
        clips.push({ c, moment: i, start: m.start, end: m.end, shows, at: c.at });
      } catch (e) { log(id, 'preview', c.id, e.message); c.missing = true; }
    }
    m.candidates = m.candidates.filter(c => !c.missing);
  }
  if (clips.length) {
    const verdicts = await trace.context({ task: 'stock_check', ref_id: id }, () => claude.checkStock({ clips, images }));
    clips.forEach(({ c }, k) => { c.check = verdicts[k]; });
  }
  for (const i of fresh) {
    const m = st.moments[i];
    m.choice = choose(m.candidates);
    const c = m.choice === null ? null : m.candidates[m.choice];
    m.start_at = c ? c.at[c.check?.best ?? 1] : 0;
  }
  st.checked_at = new Date().toISOString();
  saveStock(id, st);
}

// What Claude plans the moments from: the adaptation, or the shot list of the production it replaces.
function sourceOf(p, st) {
  if (st.from === 'production') {
    const sc = st.script || {};
    return `A FeedMe post, "${p.title}". Its shot list was written for AI footage; this version is made from stock clips instead.
${(sc.shots || []).map(s => `- ${s.start}-${s.end} s: ${s.action || s.prompt || ''}`).join('\n')}${sc.hook ? `\nHook: ${sc.hook}` : ''}`;
  }
  const item = one('SELECT * FROM radar_items WHERE id = ?', p.radar_item_id);
  const found = item ? production.adaptationOf(item, p.adaptation) : null;
  return found ? production.radarSource(found.analysis, found.adaptation, { duration: p.duration }) : `A FeedMe post, "${p.title}".`;
}

const failed = (id, e) => { log(id, e.message); run(`UPDATE productions SET status = 'error', stage = NULL, error = ? WHERE id = ?`, String(e.message).slice(0, 600), id); };
const ready = id => run(`UPDATE productions SET status = 'draft', stage = 'pick the clips', error = NULL WHERE id = ?`, id);

// Plans the moments (one Claude call), then searches and checks every moment (one more).
export async function runSearch(id) {
  try {
    prune();
    const p = production.get(id);
    const st = stockOf(p);
    const moments = await trace.context({ task: 'stock_plan', ref_id: id }, () => claude.planStock({ source: sourceOf(p, st), duration: Number(p.duration), words: st.words }));
    if (!moments.length) throw new Error('Claude planned no moments. Search again.');
    st.moments = moments.map(m => ({ ...m, candidates: [], choice: null, start_at: 0 }));
    st.planned_at = new Date().toISOString();
    saveStock(id, st, 'searching the clips');
    await fill(id, moments.map((_, i) => i));
    ready(id);
  } catch (e) { failed(id, e); }
}

// A moment searched again: with the person's own words, or its own searches for other clips.
export async function researchMoment(id, i, term = '') {
  try {
    await fill(id, [i], { term: claude.stockTerm(term) || null });
    ready(id);
  } catch (e) { failed(id, e); }
}

// ---------------------------------------------------------------- start
export function canSearch(p) {
  return p?.upload_source === 'stock' && !p.upload && ['draft', 'error'].includes(p.status);
}
// From the page: the whole plan again (no moment), or one moment, with the person's own words or for other clips.
export function startSearch(id, moment = null, term = '') {
  const p = production.get(id);
  if (p?.upload_source !== 'stock') throw new Error('This production is not made from stock clips.');
  if (['running', 'writing'].includes(p.status)) throw new Error('Clips are already being searched or made for it.');
  if (!canSearch(p)) throw new Error('Its video is already made from the clips picked.');
  const i = moment === null || moment === '' ? null : Number(moment);
  if (i !== null && !stockOf(p)?.moments?.[i]) throw new Error('This moment does not exist.');
  run(`UPDATE productions SET status = 'writing', stage = ?, error = NULL WHERE id = ?`, i === null ? 'Claude is planning the moments' : `searching clips for moment ${i + 1}`, id);
  return i === null ? runSearch(id) : researchMoment(id, i, term);
}
const lengthOf = ad => r1(Math.min(production.UPLOAD_MAX_SECONDS, Math.max(5, Number(ad?.pacing?.duration_s) || 10)));
const insert = (row, st, userId) => Number(run(`INSERT INTO productions (kind, radar_item_id, adaptation, concept_id, title, brief, duration, upload_kind, upload_source,
  status, stage, stock, created_by) VALUES ('upload', ?, ?, ?, ?, ?, ?, 'video', 'stock', 'writing', 'Claude is planning the moments', ?, ?)`,
row.radar_item_id ?? null, row.adaptation ?? null, row.concept_id ?? null, row.title, row.brief ?? null, row.duration, JSON.stringify(st), userId).lastInsertRowid);

// From a Radar adaptation. A plan written in detail brings its on-screen words, word for word and at their times, as
// "Make it from the original video" does; any other adaptation gets its words from Claude once the footage exists.
export function fromAdaptation(itemId, n, { userId = null } = {}) {
  if (!configured()) throw new Error('Stock clips need PIXABAY_API_KEY in engine/.env.');
  const item = one('SELECT * FROM radar_items WHERE id = ?', Number(itemId));
  const found = item ? production.adaptationOf(item, n) : null;
  if (!found) throw new Error('This adaptation does not exist.');
  const busy = one(`SELECT id FROM productions WHERE radar_item_id = ? AND adaptation = ? AND upload_source = 'stock' AND status IN ('running', 'writing')`, item.id, Number(n));
  if (busy) throw new Error('Stock clips are already being found for this adaptation.');
  const ad = found.adaptation;
  const duration = lengthOf(ad);
  const words = ad.deep && ad.timed_beats?.length ? production.exactOverlay(ad, duration) : null;
  return insert({ radar_item_id: item.id, adaptation: Number(n), title: ad.title, brief: JSON.stringify(ad), duration }, { from: 'adaptation', words, moments: [] }, userId);
}

// From a production with a shot list (AI footage not paid for yet, or already made): the same words over stock clips.
export function fromProduction(id, { userId = null } = {}) {
  if (!configured()) throw new Error('Stock clips need PIXABAY_API_KEY in engine/.env.');
  const p = production.get(id);
  const sc = json(p?.script, null);
  if (p?.kind !== 'generate' || !sc?.shots?.length) throw new Error('Write the shot list first.');
  const duration = r1(Math.min(production.UPLOAD_MAX_SECONDS, Number(p.duration) || 10));
  const words = { title: sc.title || p.title, duration, beats: sc.beats || [], cta: sc.cta || '', caption: sc.caption || '', fit_note: '', kb_refs: [] };
  return insert({ radar_item_id: p.radar_item_id, adaptation: p.adaptation, concept_id: p.concept_id, title: p.title, brief: p.brief, duration },
    { from: 'production', of: p.id, words, script: { hook: sc.hook || '', shots: sc.shots.map(s => ({ start: s.start, end: s.end, action: s.action || '' })) }, moments: [] }, userId);
}

// ---------------------------------------------------------------- make the video
// `picks` and `starts` come from the form, by moment: the clip's number and the second it starts at.
export function startMake(id, picks = {}, starts = {}) {
  const p = production.get(id);
  if (p?.upload_source !== 'stock') throw new Error('This production is not made from stock clips.');
  if (['running', 'writing'].includes(p.status)) throw new Error('It is already being made.');
  if (p.status === 'done') throw new Error('It is already made.');
  const st = stockOf(p);
  if (!p.upload) {
    if (!st?.moments?.length) throw new Error('Search the clips first.');
    st.moments.forEach((m, i) => {
      const k = Number(picks[i]);
      const c = Number.isInteger(k) ? m.candidates?.[k] : null;
      if (!c) throw new Error(`Pick a clip for moment ${i + 1}.`);
      const len = m.end - m.start;
      const at = Number(starts[i]);
      m.choice = k;
      m.start_at = r1(Math.min(Math.max(0, c.duration - len - 0.1), Math.max(0, Number.isFinite(at) ? at : m.start_at || 0)));
    });
    saveStock(id, st);
  }
  run(`UPDATE productions SET status = 'running', stage = ?, error = NULL WHERE id = ?`, p.upload ? 'putting the words on it' : 'downloading the clips', id);
  return (async () => {
    try {
      if (!p.upload) await makeFootage(id);
    } catch (e) { return failed(id, e); }
    return production.runUpload(id);
  })();
}

// Each picked clip, cut to its moment from the second picked, at 1080×1920 and 30 fps without sound (the song comes
// later), joined into one footage file in the uploads folder: the production's upload from here on.
async function makeFootage(id) {
  const p = production.get(id);
  const st = stockOf(p);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `stock-${id}-`));
  try {
    const parts = [];
    for (const [i, m] of st.moments.entries()) {
      const c = m.candidates[m.choice];
      run('UPDATE productions SET stage = ? WHERE id = ?', `downloading clip ${i + 1} of ${st.moments.length}`, id);
      const full = await download(c.full.url, path.join(tmp, `clip-${i}.mp4`));
      const part = path.join(tmp, `part-${i}.mp4`);
      await sh('ffmpeg', ['-v', 'error', '-y', '-ss', String(m.start_at || 0), '-i', full, '-t', String(r1(m.end - m.start)), '-an',
        '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,format=yuv420p',
        '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', part]);
      fs.rmSync(full, { force: true });
      parts.push(part);
    }
    run('UPDATE productions SET stage = ? WHERE id = ?', 'joining the clips', id);
    const list = path.join(tmp, 'list.txt');
    fs.writeFileSync(list, parts.map(f => `file '${f}'`).join('\n'));
    const name = `src-${crypto.randomBytes(12).toString('hex')}.mp4`;
    await sh('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', path.join(UPLOAD_DIR, name)]);
    const meta = await production.probe(path.join(UPLOAD_DIR, name));
    run(`UPDATE productions SET upload = ?, upload_meta = ?, duration = ?, stage = 'putting the words on it' WHERE id = ?`,
      name, JSON.stringify({ ...meta, audio: false }), r1(Math.min(meta.duration, production.UPLOAD_MAX_SECONDS)), id);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// The clips a finished video was made from, for its page: where each comes from and who filmed it.
export const credits = p => (stockOf(p)?.moments || []).map((m, i) => ({ moment: i, start: m.start, end: m.end, clip: m.candidates?.[m.choice] || null }))
  .filter(x => x.clip);
