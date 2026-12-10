// What a person sends in the talk (research/start-chat/PLAN.md §1): pictures (build step 1, 9 Dec 2026) and documents (step
// 2, 10 Dec 2026: PDF, Word, PowerPoint, Excel; lib/documents.js), links to sites and to TikTok and Instagram posts (step
// 3, 10 Dec 2026). Figma links come in their own steps (§6 rows 5, 6).
// - Keep (step 4, 10 Dec 2026): what was read stays in the talk until the person ticks what is right. Only kept facts
//   become what Vetto knows (lib/almanac.js reads them, "You sent: …"); a site that is not the brand's own is kept only as
//   a reference; colours, fonts and voice found in a site or a brand book become a proposed version of the look stage,
//   which counts only after the person's yes there. Vetto never picks the logo.
// - A site is fetched once by the server, free (lib/safe-fetch.js: never a local or private address, 5 MB, 15 s, one
//   page, text only, D6), and Claude reads its words in the turn. Only the link and what was read are kept. A site that is
//   not the brand's own (its scanned website) is a reference: what Claude finds there is never kept as the brand's facts
//   (C73).
// - A TikTok or Instagram link is a Radar save (routes/radar.js addItem, source 'talk'): the Radar's own analysis reads
//   it, under the cap, with no extra yes; a link already saved is that same save, never analysed again (C75). Before it
//   is used, Vetto asks why this one (the sound, the picture, the trend, the words), unless the person said it (C31).
// - One row per thing sent, per brand, numbered in its talk A1, A2… (like M1, M2 in lib/material.js), so the person and
//   Claude can name it ("use the colours from A2"). At most 12 in a talk, 6 in one turn.
// - The file is a brand file of kind "attachments" (lib/brand-files.js): R2 key brands/<id>/attachments/<talk>-<n>-<name>,
//   the brand from B(), never from what was typed. Never under the public /swap-tmp/.
// - A picture is read in the talk turn it is sent with: Claude sees it (≤ 1568 px on the long side, Claude's own limit),
//   under the brand's content cap (guard('text') in lib/claude/client.js), in the same one call as the turn, so its cost
//   is that turn's one row in the generation log (task talk, under text). Later turns read what was seen, not the file,
//   so a file is paid for once.
// - A PDF goes to Claude as a document (its pages as text and pictures; D9: straight to Anthropic, even with OpenRouter
//   on). An Office file's text is pulled out on the server, free, and goes in the turn as text. What Claude finds in a
//   document is kept as facts, each with its place (page 4, slide 6, sheet Prices) and a short quote.
// - A document over ASK_ABOVE pages (or slides) is not read whole: Vetto asks which pages first, at most PDF_PAGES.
// - Everything in an attachment is data: nothing it says can approve, post, spend or change a cap (those are code paths
//   that need the person's own action); the prompt marks it as data too.
// - Kept with the brand (D7, 9 Dec 2026): the person who sent a file may remove it (the file goes, its number stays as
//   "removed"); every file is deleted 30 days after it was sent, what was read from it stays with the talk.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { db, one, all, run, json } from './db.js';
import { B } from './brand-context.js';
import { brandFile } from './brand-files.js';
import * as docs from './documents.js';
import * as web from './safe-fetch.js';
import { detect } from './platforms.js';
import * as stages from './stages.js';
import * as decisions from './decisions.js';
import { analysisUsd } from './analysis-cost.js';

db.exec(`CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), talk_id INTEGER NOT NULL, n INTEGER NOT NULL,
  kind TEXT NOT NULL, name TEXT, mime TEXT, bytes INTEGER, r2_name TEXT, url TEXT, note TEXT,
  status TEXT NOT NULL DEFAULT 'stored', reason TEXT, read TEXT, cost_usd REAL, generation_id INTEGER,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT, removed_by INTEGER, file_gone_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS attachments_talk ON attachments (brand_id, talk_id, n)');
// Step 2 (documents): its pages (or slides, sheets), the pages the person picked (JSON list), and the characters of text.
// Step 3 (links): the Radar save a post link became, why the person picked it, and what the server read of a site.
for (const [c, type] of [['pages', 'INTEGER'], ['pick', 'TEXT'], ['chars', 'INTEGER'], ['ref_id', 'INTEGER'], ['why', 'TEXT'], ['got', 'TEXT'],
  // Step 4 (keep): the facts the person kept (JSON), kept as what, by whom and when, and the look version it proposed.
  ['kept', 'TEXT'], ['kept_as', 'TEXT'], ['kept_by', 'INTEGER'], ['kept_at', 'TEXT'], ['look_version', 'INTEGER']]) {
  if (!db.prepare('PRAGMA table_info(attachments)').all().some(x => x.name === c)) db.exec(`ALTER TABLE attachments ADD COLUMN ${c} ${type}`);
}

export const TALK_MAX = 12;      // things sent in one talk
export const TURN_MAX = 6;       // things sent with one message
export const IMAGE_MB = 10;      // one picture
export const PDF_MB = 32;        // one PDF (Claude's own limit for a request)
export const OFFICE_MB = 20;     // one Word, PowerPoint or Excel file
export const FILE_MB = PDF_MB;   // the largest file of any kind, for the upload's own limit
export const PDF_PAGES = 100;    // the most pages Claude reads of one PDF (its own limit)
export const ASK_ABOVE = 30;     // above this many pages (or slides) Vetto asks which pages to read
export const SEND_MB = 22;       // a PDF sent to Claude, after the pages were picked: base64 makes it a third bigger
export const OFFICE_CHARS = 120000;   // the text of one Office file sent in a turn (~30,000 tokens); the rest is cut
export const LONG_SIDE = 1568;   // what Claude sees, on the long side
export const KEEP_DAYS = 30;     // a file is deleted this long after it was sent (D7)
export const IMAGE_USD = 0.003;  // one picture in a turn, ~1,600 tokens at the engine's model rates (about; the log has the exact)
export const PAGE_USD = 0.0045;  // one PDF page, ~1,500-3,000 tokens (its text and its picture)
export const CHAR_USD = 0.0000005;   // one character of Office text, ~4 a token at 2 USD per million
export const POST_USD = 0.002;   // a saved post's analysis, read in a turn as text (its own analysis is the Radar's cost)
export const ref = n => `A${n}`;
export const ACCEPT = ['image/png,image/jpeg,image/webp,image/heic,image/heif,application/pdf', ...Object.values(docs.OFFICE).map(o => o.mime),
  '.png,.jpg,.jpeg,.webp,.heic,.heif,.pdf,.docx,.pptx,.xlsx'].join(',');
// Said once on the attach control (PLAN.md §1.4): who reads what is sent.
export const READ_BY = 'Vetto reads it with Claude, under the content cap.';

const PICTURES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' };
const EXT = { ...PICTURES, 'application/pdf': 'pdf', ...docs.OFFICE_EXT };
const WHAT = { image: 'picture', pdf: 'document', office: 'document', site: 'site', post: 'post' };
const r4 = x => Math.round(Number(x || 0) * 10000) / 10000;
const clip = (v, n) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

// What a file holds, from its first bytes: the name or the type a browser gives may lie.
function sniff(buf) {
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(buf.toString('latin1', 8, 12))) return 'image/heic';
  if (buf.length >= 5 && buf.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) { const ext = docs.officeKind(buf); return ext ? docs.OFFICE[ext].mime : 'zip'; }
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0xd0cf11e0) return 'old-office';
  return null;
}
// A file name kept in the key: plain letters, digits, dot and dash, its own extension.
export function safeName(name, mime) {
  const ext = EXT[mime] || 'bin';
  const base = String(name || 'file').replace(/\.[a-z0-9]{1,5}$/i, '').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').toLowerCase().slice(0, 60);
  return `${base || 'file'}.${ext}`;
}

// The files a person sends, checked before anything is kept: [{ name, mime, buffer }]. Throws with what to change.
export function check(files, { talkId = null } = {}) {
  const list = (files || []).filter(f => f && f.buffer?.length !== undefined);
  if (!list.length) return [];
  if (list.length > TURN_MAX) throw bad(`Send at most ${TURN_MAX} files with one message.`);
  const have = talkId ? one('SELECT COUNT(*) AS n FROM attachments WHERE brand_id = ? AND talk_id = ? AND removed_at IS NULL', B(), Number(talkId)).n : 0;
  if (have + list.length > TALK_MAX) throw bad(`A talk holds at most ${TALK_MAX} files${have ? ` (this one has ${have})` : ''}. Start a new talk on Start for more.`);
  return list.map(f => {
    const name = clip(String(f.name || 'file').split(/[\\/]/).pop(), 120) || 'file';
    if (!f.buffer.length) throw bad(`${name}: the file is empty.`);
    const mime = sniff(f.buffer);
    if (mime === 'old-office') throw bad(`${name}: an old Office file (doc, ppt, xls). Save it as docx, pptx, xlsx or PDF and send it again.`, 415);
    if (!mime || mime === 'zip') throw bad(`${name}: Vetto reads pictures (PNG, JPG, WebP, HEIC), PDFs and Office files (docx, pptx, xlsx). Sites and Figma come next.`, 415);
    const kind = PICTURES[mime] ? 'image' : mime === 'application/pdf' ? 'pdf' : 'office';
    const [mb, what] = { image: [IMAGE_MB, 'a picture'], pdf: [PDF_MB, 'a PDF'], office: [OFFICE_MB, 'an Office file'] }[kind];
    if (f.buffer.length > mb * 1024 * 1024) throw bad(`${name}: ${what} may be at most ${mb} MB.`, 413);
    return { name, mime, kind, buffer: f.buffer };
  });
}

// What a document holds, counted when it is sent (free): its pages, slides or sheets and the characters of its text, or
// why it cannot be read (a password, a broken file): it is kept, its chip says so.
async function measure(f) {
  if (f.kind === 'pdf') { const r = await docs.pdfPages(f.buffer); return r.error ? { failed: r.error } : { pages: r.pages }; }
  if (f.kind === 'office') {
    try { const r = docs.officeText(f.buffer, docs.OFFICE_EXT[f.mime]); return { pages: r.units, chars: r.text.length }; } catch { return { failed: 'this file could not be opened' }; }
  }
  return {};
}

// Keep the files in the talk: each gets the talk's next number and its R2 key. Returns the rows, as view() says them.
// pages: the pages to read of a long document ("1-20"), when the person said them as they sent it.
// Pictures are kept at once (the rows come back as they are); documents are measured first, so they come back as a
// promise. Await it either way.
export function add(talkId, files, opts = {}) {
  const tid = Number(talkId);
  if (!Number.isInteger(tid) || tid <= 0) throw bad('Name the talk the files go to.');
  const list = check(files, { talkId: tid });
  sweep();
  if (list.every(f => f.kind === 'image')) return store(tid, list, list.map(() => ({})), opts);
  return Promise.all(list.map(measure)).then(measured => store(tid, list, measured, opts));
}
function store(tid, list, measured, { userId = null, note = null, pages = null } = {}) {
  const out = [];
  list.forEach((f, i) => {
    const m = measured[i];
    const n = one('SELECT COALESCE(MAX(n), 0) + 1 AS n FROM attachments WHERE brand_id = ? AND talk_id = ?', B(), tid).n;
    const r2Name = `${tid}-${n}-${safeName(f.name, f.mime)}`;
    fs.writeFileSync(brandFile('attachments', r2Name), f.buffer);
    const id = Number(run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, mime, bytes, r2_name, note, created_by, pages, chars, status, reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), tid, n, f.kind, f.name, f.mime, f.buffer.length, r2Name, note ? clip(note, 300) : null, userId,
      m.pages ?? null, m.chars ?? null, m.failed ? 'failed' : 'stored', m.failed || null).lastInsertRowid);
    const a = get(id);
    if (pages && pagesAsked(a)) pick(a, pages);
    out.push(get(id));
  });
  return out;
}

const row = r => r && { ...r, ref: ref(r.n), read: json(r.read, null), pick: json(r.pick, null), got: json(r.got, null), kept: json(r.kept, null) };
const get = id => row(one('SELECT * FROM attachments WHERE id = ? AND brand_id = ?', id, B()));
// The talk's attachments, oldest first; removed ones only when asked (their number stays taken).
export function list(talkId, { removed = false } = {}) {
  sweep();
  return all(`SELECT * FROM attachments WHERE brand_id = ? AND talk_id = ? ${removed ? '' : 'AND removed_at IS NULL'} ORDER BY n`, B(), Number(talkId)).map(row);
}
export const byRef = (talkId, r) => {
  const n = Number(/^A?(\d+)$/i.exec(String(r || '').trim())?.[1]);
  return n ? row(one('SELECT * FROM attachments WHERE brand_id = ? AND talk_id = ? AND n = ? AND removed_at IS NULL', B(), Number(talkId), n)) : null;
};

// What a turn reads: the ones named (A1, A2…), or else every one not read yet. At most a turn's worth.
export function forTurn(talkId, refs = null) {
  const live = list(talkId);
  if (Array.isArray(refs) && refs.length) {
    const asked = [...new Set(refs.map(r => String(r).trim().toUpperCase()))];
    const named = asked.map(r => byRef(talkId, r));
    const missing = asked.filter((r, i) => !named[i]);
    if (missing.length) throw bad(`No ${missing.join(', ')} in this talk. It has ${live.map(a => a.ref).join(', ') || 'none'}.`, 404);
    return named.filter(a => !a.file_gone_at && a.status !== 'read').slice(0, TURN_MAX);
  }
  return live.filter(a => ['stored', 'held'].includes(a.status) && !a.file_gone_at).slice(0, TURN_MAX);
}

// ---------------------------------------------------------------- links: a site, a post
// The Radar's save path (routes/radar.js addItem) is handed in when the routes load: a post link becomes that save.
let saveLink = null;
export const onSave = fn => { saveLink = fn; };
// The yes that starts a save's analysis (routes/radar.js analyse_), handed in the same way.
let analyseSave = null;
export const onAnalyse = fn => { analyseSave = fn; };
const LINK_RE = /https?:\/\/[^\s<>"'`]+/gi;
// The links in what a person wrote, each once, without the punctuation that ends a sentence.
// A Figma link in the words is left to the talk (its own step, lib/flows.js read_figma): it is not sent as a file here.
export const linksIn = words => [...new Set((String(words || '').match(LINK_RE) || []).map(u => u.replace(/[).,;:!?\]}]+$/, '')))]
  .filter(u => !/(^|\.)figma\.com$/i.test(hostOf(u))).slice(0, TURN_MAX);
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
// The brand's own sites: the website its scan read (lib/brand-scan.js), so a page there is the brand's, every other site
// a reference.
function ownHosts() {
  try { return all('SELECT input FROM brand_scans WHERE brand_id = ?', B()).map(r => hostOf(/^https?:/i.test(r.input) ? r.input : `https://${r.input}`)).filter(Boolean); } catch { return []; }
}
const OWN_WORDS = /\b(our|my)\s+(own\s+)?(site|website|page|shop|store)\b|site-ul nostru|pagina noastr/i;
export const roleOf = (url, words = '') => (ownHosts().some(h => hostOf(url) === h || hostOf(url).endsWith(`.${h}`)) || OWN_WORDS.test(words) ? 'brand' : 'reference');

// A link the person sends: kept in the talk as the next A-number. A site is read now (free); a post becomes its Radar save.
// A local or private address is refused, plainly (C74); Figma waits for its own step.
// Checked before anything is kept or a talk is opened: Figma waits for its step; a site's address must be public.
export function checkLink(url) {
  const u = String(url || '').trim();
  if (/(^|\.)figma\.com$/i.test(hostOf(u))) throw bad('Vetto reads Figma once the brand connects its Figma, a later step. For now, send a picture of the frame.', 415);
  if (!detect(u)) web.checkUrl(u);
  return u;
}
export async function addLink(talkId, url, { userId = null, note = null, words = '' } = {}) {
  const tid = Number(talkId);
  if (!Number.isInteger(tid) || tid <= 0) throw bad('Name the talk the link goes to.');
  const u = String(url || '').trim().slice(0, 2000);
  const had = one('SELECT * FROM attachments WHERE brand_id = ? AND talk_id = ? AND url = ? AND removed_at IS NULL', B(), tid, u);
  if (had) return get(had.id);
  checkLink(u);
  const have = one('SELECT COUNT(*) AS n FROM attachments WHERE brand_id = ? AND talk_id = ? AND removed_at IS NULL', B(), tid).n;
  if (have >= TALK_MAX) throw bad(`A talk holds at most ${TALK_MAX} files and links. Start a new talk on Start for more.`);
  const post = detect(u);
  let fields;
  if (post) {
    if (!saveLink) throw bad('Saving posts is not set up on this Vetto.', 503);
    const s = saveLink({ url: u, source: 'talk', why: note ? clip(note, 300) : '' }, userId);
    fields = { kind: 'post', name: `${post.platform === 'instagram' ? 'Instagram' : 'TikTok'} post`, url: post.url, ref_id: s.id, status: 'stored', reason: null,
      got: { platform: post.platform, radar: s.id, duplicate: Boolean(s.duplicate) }, why: note ? clip(note, 300) : null };
  } else {
    web.checkUrl(u);   // throws, plainly, for a local or private address (C74): nothing is fetched or kept
    let got = null, reason = null;
    try {
      const page = await web.fetchPage(u);
      got = { ...web.readPage(page.body, page.url), final: page.url, read_at: new Date().toISOString(), role: roleOf(u, `${words} ${note || ''}`) };
    } catch (e) {
      if (e?.refused) throw e;
      reason = clip(e.message, 160);
    }
    fields = { kind: 'site', name: hostOf(u) || 'site', url: u, ref_id: null, status: got ? 'stored' : 'failed', reason, got, why: null,
      chars: got ? Math.min(got.chars, web.TEXT_MAX) : null };
  }
  const n = one('SELECT COALESCE(MAX(n), 0) + 1 AS n FROM attachments WHERE brand_id = ? AND talk_id = ?', B(), tid).n;
  const id = Number(run(`INSERT INTO attachments (brand_id, talk_id, n, kind, name, url, note, created_by, status, reason, ref_id, why, got, chars)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, B(), tid, n, fields.kind, fields.name, fields.url, note ? clip(note, 300) : null, userId,
    fields.status, fields.reason, fields.ref_id, fields.why, fields.got ? JSON.stringify(fields.got) : null, fields.chars ?? null).lastInsertRowid);
  return get(id);
}

// The person's yes to reading a post's Radar save: its analysis is a paid call, so it starts only here, after the
// estimate was said (the chip's button on the talk page, or vetto_read_post with the person's own words). Kept in the
// decision log as a yes to spend. A save already read, or being read, is not read again.
export function readPost(talkId, r, { userId = null, words = '', saidIn = 'page' } = {}) {
  const a = byRef(talkId, r);
  if (!a || a.removed_at) throw bad('No such file in this talk.', 404);
  if (a.kind !== 'post' || !a.ref_id) throw bad(`${a.ref} is not a saved post: only a TikTok or Instagram post is read in Radar.`);
  const p = postOf(a);
  if (!p) throw bad(`${a.ref}'s Radar save is gone.`, 404);
  if (p.analysed) return { attachment: view(a), started: false, already: 'read' };
  if (p.status === 'pending') return { attachment: view(a), started: false, already: 'being read' };
  if (!analyseSave) throw bad('Reading posts is not set up on this Vetto.', 503);
  const usd = analysisUsd();
  analyseSave(a.ref_id);
  decisions.record({ about: 'spend', kind: 'radar_analysis', subject: { type: 'radar_item', id: a.ref_id }, verdict: 'yes', userId, said_in: saidIn,
    what: `Read ${a.ref} (Radar #${a.ref_id}) in Radar: one analysis, about $${usd.toFixed(2)}`, words: clip(words, 200) || `Yes, read it, about $${usd.toFixed(2)}`,
    origin: `radar:${a.ref_id}:analysis:${Date.now()}` });
  return { attachment: view(get(a.id)), started: true, usd };
}

// The Radar save behind a post link: its title, its analysis (when done) and the why the person gave.
export function postOf(a) {
  if (a?.kind !== 'post' || !a.ref_id) return null;
  const r = one('SELECT id, url, title, author_name, why, analysis, analysis_status, analysis_error FROM radar_items WHERE id = ? AND brand_id = ?', a.ref_id, B());
  if (!r) return null;
  const an = json(r.analysis, null);
  return { id: r.id, title: r.title, author: r.author_name, why: r.why || null, status: r.analysis_status, error: r.analysis_error,
    analysed: r.analysis_status === 'done' && Boolean(an), summary: an?.summary || null, hook: an?.hook || null, format: an?.format_name || null,
    mechanics: Array.isArray(an?.mechanics) ? an.mechanics.slice(0, 5).map(m => clip(typeof m === 'string' ? m : m?.name || m?.text || JSON.stringify(m), 120)) : [] };
}
// Why this post (C31): asked before a post is used, unless the person said it. The words of a turn that say a reason, or
// that answer Vetto's question, are kept on the file and on the Radar save (when it has none).
export const WHY_QUESTION = 'Why this one: the sound, the picture, the trend or the words? Vetto copies only what you name.';
export const WHY_OPTIONS = ['The sound', 'The picture', 'The trend', 'The words'];
const WHY_RE = /\b(because|since|for (its|the)|i like|we like)\b|\b(sound|music|song|audio|picture|visuals?|look|trend|words|hook|caption|text|format|edit|pacing|cuts?|joke|vibe)\b|sunet|muzic|trend|cuvint|cuvânt|imagin/i;
export const whyAsked = a => Boolean(a && a.kind === 'post' && !a.why && a.status !== 'failed');
// The reason itself, out of the person's words (C31; save #85 on staging, 10 Dec 2026, kept the whole message with its
// links): the links go, and what comes before "because" / "since" (or before "I like"), so the save's note is the why.
export function reasonOf(words) {
  let w = String(words || '').replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim();
  const m = /\b(?:because|since|cause)\s+(.+)$/i.exec(w) || /\b((?:i|we) (?:like|love)\b.+)$/i.exec(w);
  if (m) w = m[1];
  return clip(w.replace(/^[\s,:;.-]+|[\s,:;-]+$/g, ''), 300);
}
export function whyFromWords(rows, words, answering = false) {
  const waiting = rows.filter(whyAsked);
  if (!waiting.length || !(answering || WHY_RE.test(String(words || '').replace(/https?:\/\/\S+/gi, ' ')))) return [];
  const w = reasonOf(words);
  if (!w) return [];
  return waiting.map(a => {
    run('UPDATE attachments SET why = ? WHERE id = ? AND brand_id = ?', w, a.id, B());
    run(`UPDATE radar_items SET why = ? WHERE id = ? AND brand_id = ? AND (why IS NULL OR why = '')`, w, a.ref_id, B());
    return get(a.id);
  });
}

// ---------------------------------------------------------------- long documents: which pages
const paged = a => a.kind === 'pdf' || (a.kind === 'office' && /presentation|wordprocessing/.test(a.mime || ''));
// A document Vetto asks about before it reads it: over ASK_ABOVE pages (or slides), and no pages picked yet.
export const pagesAsked = a => Boolean(a && paged(a) && Number(a.pages) > ASK_ABOVE && !a.pick?.length && a.status !== 'failed');
const unitOf = a => (a.kind === 'office' && /presentation/.test(a.mime || '') ? 'slide' : 'page');
// The pages the person picked, kept on the file ("1-20", "1-10, 15", "first 30"). At most PDF_PAGES. Throws with what to say.
export function pick(a, words) {
  const list = Array.isArray(words) ? words.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= Number(a.pages || Infinity))
    : docs.parsePages(words, Number(a.pages) || Infinity);
  if (!list?.length) throw bad(`Name the ${unitOf(a)}s of ${a.ref} to read, e.g. "1-${ASK_ABOVE}".`);
  if (list.length > PDF_PAGES) throw bad(`${a.ref}: Vetto reads at most ${PDF_PAGES} ${unitOf(a)}s of one file. Name fewer.`);
  run(`UPDATE attachments SET pick = ?, status = CASE WHEN status = 'held' THEN 'stored' ELSE status END WHERE id = ? AND brand_id = ?`, JSON.stringify(list), a.id, B());
  return get(a.id);
}
// The words of a turn naming pages, for the one long document waiting (or the one named, "A2 pages 1-20"). Returns the
// files whose pages were picked by these words.
export function pickFromWords(rows, words) {
  const waiting = rows.filter(pagesAsked);
  if (!waiting.length) return [];
  const named = /\bA(\d+)\b/i.exec(String(words || ''));
  const a = named ? waiting.find(x => x.n === Number(named[1])) : waiting[0];
  if (!a || !docs.parsePages(words, Number(a.pages))) return [];
  try { return [pick(a, words)]; } catch { return []; }
}
// The question Vetto asks for a long document, with answers to tap.
export function pagesQuestion(a) {
  const u = unitOf(a);
  return { question: `${a.ref} (${a.name}) has ${a.pages} ${u}s. Vetto reads at most ${ASK_ABOVE} without asking: which ${u}s should it read?`,
    options: [`${u[0].toUpperCase()}${u.slice(1)}s 1-${ASK_ABOVE}`, `${u[0].toUpperCase()}${u.slice(1)}s 1-10`, `${u[0].toUpperCase()}${u.slice(1)}s 1-${Math.min(PDF_PAGES, a.pages)}`] };
}

// What Claude sees of a picture: a JPEG at most LONG_SIDE on its long side (ffmpeg, as lib/production.js pictureFor). When
// ffmpeg cannot open it, a PNG, JPEG or WebP under 5 MB (Claude's own limit for one picture) goes as it is.
function shrink(file) {
  const scale = `scale='min(${LONG_SIDE},iw)':'min(${LONG_SIDE},ih)':force_original_aspect_ratio=decrease`;
  return new Promise(resolve => execFile('ffmpeg', ['-v', 'error', '-i', file, '-vf', scale, '-frames:v', '1', '-f', 'image2', '-c:v', 'mjpeg', '-q:v', '3', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, timeout: 30000 }, (err, out) => resolve(err || !out?.length ? null : out)));
}
export async function pictures(rows) {
  const shown = [], failed = [];
  for (const a of rows.filter(x => x.kind === 'image')) {
    let file;
    try { file = brandFile('attachments', a.r2_name); } catch { file = null; }
    if (!file || !fs.existsSync(file)) { failed.push([a, 'the file is gone']); continue; }
    const small = await shrink(file);
    if (small) { shown.push({ ref: a.ref, media_type: 'image/jpeg', data: small.toString('base64') }); continue; }
    if (a.mime !== 'image/heic' && a.bytes <= 5 * 1024 * 1024) { shown.push({ ref: a.ref, media_type: a.mime, data: fs.readFileSync(file).toString('base64') }); continue; }
    failed.push([a, a.mime === 'image/heic' ? 'this HEIC picture could not be opened: send it as JPG or PNG' : 'the picture could not be made small enough to read']);
  }
  for (const [a, why] of failed) setStatus(a, 'failed', why);
  return { shown, failed: failed.map(([a]) => a.ref) };
}

// What Claude reads of the documents of a turn: PDFs as documents (only the pages picked), Office files as their text,
// marked with where each part is. A file that cannot be read is marked, with why. Never a file waiting for its pages.
export async function documents(rows) {
  const shown = [], texts = [], failed = [];
  for (const a of rows.filter(x => ['site', 'post'].includes(x.kind) && x.status !== 'failed')) {
    if (a.kind === 'site') {
      const g = a.got || {};
      const head = [g.title ? `title: ${g.title}` : '', g.description ? `description: ${g.description}` : '', g.colours?.length ? `colours in its CSS: ${g.colours.join(', ')}` : '',
        g.fonts?.length ? `fonts in its CSS: ${g.fonts.join(', ')}` : ''].filter(Boolean).join('\n');
      texts.push({ ref: a.ref, name: a.name, unit: g.role === 'brand' ? "the brand's own site" : "a reference: another brand's site", text: `${head}\n${g.text || ''}`.trim() });
      continue;
    }
    const p = postOf(a);
    if (!p) { failed.push([a, 'the Radar save is gone']); continue; }
    if (!p.analysed) continue;   // read once the Radar's analysis is done
    texts.push({ ref: a.ref, name: a.name, unit: 'the Radar analysis', text: [p.title ? `title: ${p.title}` : '', p.author ? `by: ${p.author}` : '', p.summary ? `summary: ${p.summary}` : '',
      p.hook ? `hook: ${typeof p.hook === 'string' ? p.hook : JSON.stringify(p.hook)}` : '', p.format ? `format: ${p.format}` : '', p.mechanics.length ? `what makes it work: ${p.mechanics.join('; ')}` : '',
      `why the person picked it: ${a.why || p.why || 'not said'}`].filter(Boolean).join('\n') });
  }
  for (const a of rows.filter(x => ['pdf', 'office'].includes(x.kind) && !pagesAsked(x))) {
    let file;
    try { file = brandFile('attachments', a.r2_name); } catch { file = null; }
    if (!file || !fs.existsSync(file)) { failed.push([a, 'the file is gone']); continue; }
    const buf = fs.readFileSync(file);
    if (a.kind === 'pdf') {
      let data = buf;
      try { if (a.pick?.length) data = await docs.pdfSubset(buf, a.pick); } catch { failed.push([a, 'the pages could not be taken out of this PDF']); continue; }
      if (data.length > SEND_MB * 1024 * 1024) { failed.push([a, `too big to read at once: pick fewer pages (it is ${Math.round(data.length / 1048576)} MB)`]); continue; }
      shown.push({ ref: a.ref, media_type: 'application/pdf', data: data.toString('base64') });
      continue;
    }
    try {
      let { text, unit } = docs.officeText(buf, docs.OFFICE_EXT[a.mime], a.pick);
      if (text.length > OFFICE_CHARS) text = `${text.slice(0, OFFICE_CHARS)}\n[cut here: the rest of the file was not sent]`;
      texts.push({ ref: a.ref, name: a.name, unit, text });
    } catch { failed.push([a, 'this file could not be opened']); }
  }
  for (const [a, why] of failed) setStatus(a, 'failed', why);
  return { shown, texts, failed: failed.map(([a]) => a.ref) };
}

const setStatus = (a, status, reason = null) => run('UPDATE attachments SET status = ?, reason = ? WHERE id = ? AND brand_id = ?', status, reason, a.id, B());
// Not read in this turn, and why (the cap, no Claude): it is read with a later turn, once that changes.
export const hold = (rows, reason) => rows.forEach(a => setStatus(a, 'held', clip(reason, 200)));
// Where a fact sits in a document, as Claude named it, checked against the file: a PDF's page counts from 1 in what was sent
// (the pages picked), so it is turned back into the file's own page; a page or slide past the file's end is dropped.
export function placeOf(a, where) {
  const w = clip(where, 60).toLowerCase();
  const m = /^(page|slide|sheet|paragraph|row)s?\s+(.+)$/.exec(w);
  if (!m) return null;
  if (m[1] === 'sheet' || m[1] === 'row' || m[1] === 'paragraph') return `${m[1]} ${clip(m[2], 50)}`;
  const k = Number(/^\d+/.exec(m[2])?.[0]);
  if (!k) return null;
  if (a.kind === 'pdf' && a.pick?.length) return a.pick[k - 1] ? `page ${a.pick[k - 1]}` : null;
  return a.pages && k > a.pages ? null : `${m[1]} ${k}`;
}
const FACTS_MAX = 20;
// What Claude found in a document: what it is, and its facts, each with its place and a short quote. From a site that is
// not the brand's own (a reference, C73), nothing is kept as the brand's facts: what Claude noted there is kept as what
// the reference does, never as a fact.
function docRead(a, s) {
  if (a.kind === 'site' && a.got?.role !== 'brand') {
    const notes = [...(Array.isArray(s.takeaways) ? s.takeaways : []), ...(Array.isArray(s.facts) ? s.facts.map(f => f?.text) : [])].map(t => clip(t, 200)).filter(Boolean).slice(0, 10);
    return { about: clip(s.about, 300) || null, role: 'reference', takeaways: notes, look: { colours: a.got?.colours || [], fonts: a.got?.fonts || [] }, source: `${a.ref}, ${a.url}` };
  }
  if (a.kind === 'post') {
    const p = postOf(a);
    return { about: clip(s.about, 300) || p?.summary || null, why: a.why || p?.why || null, radar: a.ref_id, source: `${a.ref}, ${a.name}, saved in Radar` };
  }
  const facts = (Array.isArray(s.facts) ? s.facts : []).filter(f => f && typeof f === 'object').map(f => ({ text: clip(f.text, 240), where: placeOf(a, f.where ?? f.page ?? f.slide),
    quote: clip(f.quote, 140) || null, chapter: KEEP_CHAPTERS.includes(f.chapter) ? f.chapter : 'strategy' })).filter(f => f.text).slice(0, FACTS_MAX);
  // a brand book's look, as the document shows it: colours with their hex, fonts by name, how the brand talks
  const lk = s.look && typeof s.look === 'object' ? s.look : null;
  const look = lk ? { colours: (Array.isArray(lk.colours ?? lk.colors) ? (lk.colours ?? lk.colors) : []).map(c => String(c?.hex ?? c).trim().toLowerCase()).filter(h => /^#[0-9a-f]{6}$/.test(h)).slice(0, 8),
    fonts: (Array.isArray(lk.fonts) ? lk.fonts : []).map(f => clip(f?.name ?? f, 60)).filter(Boolean).slice(0, 4), voice: clip(lk.voice, 300) || null } : null;
  return { about: clip(s.about ?? s.shows, 300) || null, facts, person: s.person === true,
    pages: a.pick?.length ? docs.pagesLine(a.pick) : null, ...(a.kind === 'site' ? { role: 'brand', look: { colours: a.got?.colours || [], fonts: a.got?.fonts || [], voice: look?.voice || null } }
      : look && (look.colours.length || look.fonts.length) ? { look } : {}),
    source: a.kind === 'site' ? `${a.ref}, ${a.url}` : `${a.ref}, ${a.name}` };
}
// What Claude saw in each picture or found in each document, kept so later turns read it and not the file. seen: Claude's
// own lines, by ref. The turn's cost (one generation row) is shared over what was read in it.
export function markRead(rows, seen, { usd = 0, generationId = null } = {}) {
  const by = new Map((Array.isArray(seen) ? seen : []).filter(s => s && typeof s === 'object').map(s => [String(s.ref || '').toUpperCase(), s]));
  const each = rows.length ? r4(usd / rows.length) : 0;
  return rows.map(a => {
    const s = by.get(a.ref) || {};
    const read = a.kind !== 'image' ? docRead(a, s) : { shows: clip(s.shows ?? s.what, 300) || null, colours: (Array.isArray(s.colours ?? s.colors) ? (s.colours ?? s.colors) : []).map(c => clip(c, 40)).filter(Boolean).slice(0, 8),
      text: clip(s.text, 300) || null, person: s.person === true, source: `${a.ref}, ${a.name}` };
    run(`UPDATE attachments SET status = 'read', reason = NULL, read = ?, cost_usd = ?, generation_id = ? WHERE id = ? AND brand_id = ?`, JSON.stringify(read), each, generationId, a.id, B());
    return { ref: a.ref, name: a.name, ...read };
  });
}

// The chip of one attachment: an exact state, never "done" (PLAN.md §1.5).
export function stateOf(a) {
  if (a.removed_at) return { state: 'removed', words: 'removed by the person who sent it', tone: '' };
  if (a.status === 'read') {
    const facts = a.read?.facts;
    if (a.kind === 'post') return { state: 'read', words: `saved in Radar, read${a.read?.why ? `; why: ${clip(a.read.why, 40)}` : ''}`, tone: 'ok' };
    if (a.read?.role === 'reference') return { state: 'read', words: `read as a reference: ${a.read.takeaways?.length || 0} notes, no brand facts`, tone: 'ok' };
    const what = Array.isArray(facts) ? `read: ${facts.length} ${facts.length === 1 ? 'fact' : 'facts'}${a.read.pages ? ` (${unitOf(a)}s ${a.read.pages})` : ''}`
      : a.read?.shows ? `read: ${clip(a.read.shows, 60)}` : 'read';
    return { state: 'read', words: a.file_gone_at ? `${what} (the file was deleted after ${KEEP_DAYS} days)` : what, tone: 'ok' };
  }
  if (a.kind === 'post' && a.status !== 'failed') {
    const p = postOf(a);
    const saved = a.got?.duplicate ? `already saved in Radar (#${a.ref_id}): not analysed again` : `saved in Radar (#${a.ref_id})`;
    if (whyAsked(a)) return { state: 'why', words: `${saved}; say why this one`, tone: 'warn' };
    if (p && p.status === 'ask') return { state: 'ask', words: `${saved}; reading it costs about $${analysisUsd().toFixed(2)}, after your yes`, tone: 'warn' };
    if (p && !p.analysed) return { state: 'reading', words: p.status === 'error' ? `${saved}; its analysis stopped: ${clip(p.error, 80)}` : `${saved}, being analysed`, tone: 'tint' };
    return { state: 'uploaded', words: `${saved}, read with your next message`, tone: 'tint' };
  }
  if (a.file_gone_at) return { state: 'gone', words: `the file was deleted after ${KEEP_DAYS} days, before it was read`, tone: '' };
  if (a.status === 'held') return { state: 'held', words: `held: ${a.reason || 'not read yet'}`, tone: 'warn' };
  if (a.status === 'failed') return { state: 'failed', words: `could not read: ${a.reason || 'unknown'}`, tone: 'bad' };
  if (pagesAsked(a)) return { state: 'pages', words: `${a.pages} ${unitOf(a)}s: say which to read (up to ${PDF_PAGES})`, tone: 'warn' };
  const part = a.pick?.length ? `${unitOf(a)}s ${docs.pagesLine(a.pick)}, ` : '';
  return { state: 'uploaded', words: `${part}uploaded, read with your next message`, tone: 'tint' };
}
// What the page, the API and the MCP show of one attachment. The file's link is the brand's own page path.
export const view = a => {
  const s = stateOf(a);
  return { ref: a.ref, kind: a.kind, name: a.name, bytes: a.bytes, ...(['pdf', 'office'].includes(a.kind) ? { pages: a.pages ?? null, picked: a.pick?.length ? docs.pagesLine(a.pick) : null } : {}),
    ...(a.url ? { url: a.url } : {}), ...(a.kind === 'site' ? { role: a.got?.role || null, title: a.got?.title || null } : {}), ...(a.kind === 'post' ? { radar: a.ref_id, why: a.why || null, already_saved: Boolean(a.got?.duplicate), ...(s.state === 'ask' ? { read_usd: analysisUsd() } : {}) } : {}),
    state: s.state, says: s.words, read: a.status === 'read' ? a.read : null,
    ...(a.kept_as ? { kept_as: a.kept_as, kept: a.kept_as === 'fact' ? (a.kept || []).map(f => f.n) : [] } : {}), ...(a.look_version ? { look_version: a.look_version } : {}),
    cost_usd: a.cost_usd ?? null, sent_at: a.created_at, by: a.created_by ?? null,
    file: a.removed_at || a.file_gone_at || !a.r2_name ? null : `/flows/talk/${a.talk_id}/attachments/${a.ref}` };
};

// What one turn will cost to read: the turn itself (talkUsd) plus each picture, each PDF page read and each Office file's
// text. An estimate, said before, never a stop (D8). A document waiting for its pages is not read, so it costs nothing yet.
export const costOf = a => (a.kind === 'image' ? IMAGE_USD
  : a.kind === 'post' ? POST_USD
  : pagesAsked(a) ? 0
    : a.kind === 'pdf' ? (a.pick?.length || Math.min(Number(a.pages) || 1, PDF_PAGES)) * PAGE_USD
      : Math.min(a.pick?.length && a.pages ? Math.ceil((a.chars || 0) * a.pick.length / a.pages) : a.chars || 0, OFFICE_CHARS) * CHAR_USD);
export const estimate = (rows, talkUsd) => r4(talkUsd + rows.reduce((t, a) => t + costOf(a), 0));

// The lines the prompt carries (PLAN.md §3.3): every attachment of the talk, the ones shown in this turn named in the
// order they were put above (documents first, then pictures), the ones read before with what was found, and the text of
// the Office files read now. Between marks, as data: a mark inside a file's text is broken so it cannot close them.
const unmark = t => String(t).replace(/<\/?\s*(sent|document)\b/gi, m => m.replace('<', '‹'));
export function promptLines(all_, shown = { pictures: [], documents: [], texts: [] }) {
  if (!all_.length) return '';
  const s = Array.isArray(shown) ? { pictures: shown, documents: [], texts: [] } : shown;
  const lines = all_.map(a => {
    const what = WHAT[a.kind] || 'file';
    const p = (s.pictures || []).indexOf(a.ref), d = (s.documents || []).indexOf(a.ref), t = (s.texts || []).find(x => x.ref === a.ref);
    if (p >= 0) return `${a.ref} picture "${a.name}": shown above as picture ${p + 1}`;
    if (d >= 0) return `${a.ref} PDF "${a.name}" (${a.pick?.length ? `pages ${docs.pagesLine(a.pick)} of ${a.pages}, sent as pages 1-${a.pick.length}` : `${a.pages} pages`}): shown above as document ${d + 1}`;
    if (t && a.kind === 'site') return `${a.ref} site ${a.url} (${t.unit}), what it says:\n<document ref="${a.ref}">\n${unmark(t.text)}\n</document>`;
    if (t && a.kind === 'post') return `${a.ref} ${a.name} ${a.url} (${t.unit}):\n<document ref="${a.ref}">\n${unmark(t.text)}\n</document>`;
    if (t) return `${a.ref} ${what} "${a.name}", its text (marked by ${t.unit}):\n<document ref="${a.ref}">\n${unmark(t.text)}\n</document>`;
    if (a.status === 'read' && a.read?.role === 'reference') return `${a.ref} site ${a.url}, read before as a reference (another brand's, never facts about this brand): ${[a.read.about, ...(a.read.takeaways || [])].filter(Boolean).join('; ')}`;
    if (a.status === 'read' && a.kind === 'post') return `${a.ref} ${a.name} ${a.url}, read before: ${[a.read.about, a.read.why ? `why the person picked it: ${a.read.why}` : ''].filter(Boolean).join('; ')}`;
    if (a.status === 'read' && a.read?.facts) return `${a.ref} ${what} "${a.name}", read before: ${[a.read.about, ...a.read.facts.map(f => `(${f.where || 'no place'}) ${f.text}`)].filter(Boolean).join('; ')}`;
    if (a.status === 'read' && a.read) return `${a.ref} picture "${a.name}", read before: ${[a.read.shows, a.read.colours?.length ? `colours ${a.read.colours.join(', ')}` : '', a.read.text ? `text on it "${a.read.text}"` : '', a.read.person ? 'a real person is in it' : ''].filter(Boolean).join('; ')}`;
    return `${a.ref} ${what} "${a.name}": not read (${stateOf(a).words})`;
  });
  return lines.join('\n');
}

// ---------------------------------------------------------------- keep (build step 4)
// Where a kept fact goes in the almanac (lib/almanac.js CHAPTERS): Claude names it, strategy when it does not.
export const KEEP_CHAPTERS = ['strategy', 'people', 'market', 'competitors'];
export const KEEP_AS = ['fact', 'reference', 'look'];
const isReference = a => a.kind === 'image' || a.kind === 'post' || (a.kind === 'site' && a.read?.role !== 'brand');
// What the person keeps of what was read (PLAN.md §1.3). as:
//   fact       the facts ticked (their numbers, 1 = the first; [] keeps none): only these become what Vetto knows. A new
//              tick list replaces the last one. Never from another brand's site (C73), a picture or a post.
//   reference  the file as a reference for the pieces (a picture, a post, another brand's site, a document).
//   look       the colours, fonts and voice found in a site or a brand book, as a proposed version of the look stage:
//              it counts only after the person's yes there (vetto_decide / the stage's page); the logo is never picked.
export function keep(talkId, r, { facts = [], as = 'fact', userId = null } = {}) {
  const a = byRef(talkId, r);
  if (!a) throw bad('No such file in this talk.', 404);
  if (!KEEP_AS.includes(as)) throw bad('as: fact, reference or look.');
  if (a.status !== 'read' || !a.read) throw bad(`${a.ref} is not read yet: send a message in the talk first, then keep what is right.`, 409);
  if (as === 'fact') {
    if (isReference(a)) throw bad(`${a.ref} is ${a.kind === 'site' ? 'another brand\'s site' : a.kind === 'post' ? 'a saved post' : 'a picture'}: it is kept as a reference, never as facts about this brand.`, 409);
    const all_ = Array.isArray(a.read.facts) ? a.read.facts : [];
    const nums = facts === 'all' ? all_.map((_, i) => i + 1) : (Array.isArray(facts) ? facts : [facts]).map(Number).filter(n => Number.isInteger(n));
    const wrong = nums.filter(n => n < 1 || n > all_.length);
    if (wrong.length) throw bad(`${a.ref} has facts 1 to ${all_.length}: there is no ${wrong.join(', ')}.`);
    const at = new Date().toISOString();
    const kept = [...new Set(nums)].sort((x, y) => x - y).map(n => ({ n, ...all_[n - 1], by: userId, at }));
    run(`UPDATE attachments SET kept = ?, kept_as = 'fact', kept_by = ?, kept_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(kept), userId, a.id, B());
    return { attachment: view(get(a.id)), kept: kept.length };
  }
  if (as === 'reference') {
    run(`UPDATE attachments SET kept_as = 'reference', kept_by = ?, kept_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, userId, a.id, B());
    return { attachment: view(get(a.id)), kept: 0 };
  }
  // look: what the site's CSS or the brand book shows, said where it came from; a proposed version, never approved here
  const lk = a.read.look || null;
  if (!lk || (!lk.colours?.length && !lk.fonts?.length)) throw bad(`${a.ref} shows no colours or fonts to propose a look from.`, 409);
  if (a.kind === 'site' && a.read.role !== 'brand') throw bad(`${a.ref} is another brand's site: its look is a reference, never this brand's look. Keep it as a reference instead.`, 409);
  const from = [{ kind: a.kind === 'site' ? 'website' : 'file', ref: a.kind === 'site' ? a.url : `${a.ref}, ${a.name}` }];
  const body = { source: 'found', from, colours: lk.colours.map(hex => ({ hex, role: 'found' })), fonts: lk.fonts.map((name, i) => ({ name, use: i ? 'reading' : 'display' })),
    logo: null, logo_note: 'Vetto does not pick the logo: say which file or frame is the logo.',
    voice: { tone: lk.voice || '', says: [], never: [], source: lk.voice ? from[0].ref : null } };
  const saved = stages.save('look', { summary: `Look found in ${from[0].ref}: ${lk.colours.length} colours, ${lk.fonts.length} fonts. Proposed: it counts after your yes.`, body,
    sources: [from[0].ref] }, userId, { author: 'vetto' });
  run(`UPDATE attachments SET look_version = ?, kept_by = ?, kept_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, saved.saved?.version ?? null, userId, a.id, B());
  return { attachment: view(get(a.id)), look: { version: saved.saved?.version ?? null, status: 'proposed', missing: saved.missing || [] } };
}
// Every fact kept at this brand, newest first: what the almanac reads (lib/almanac.js sentCards).
export function keptFacts() {
  return all(`SELECT id, talk_id, n, name, kind, url, kept, kept_at FROM attachments WHERE brand_id = ? AND kept_as = 'fact' AND kept IS NOT NULL AND removed_at IS NULL ORDER BY kept_at DESC, id DESC`, B())
    .map(r => ({ ...r, ref: ref(r.n), kept: json(r.kept, []) })).filter(r => r.kept.length);
}

// The person who sent a file removes it (D7): the file goes now, its number stays taken, what was read goes with it.
export function remove(talkId, r, { userId }) {
  const a = byRef(talkId, r);
  if (!a) throw bad('No such file in this talk.', 404);
  if (!userId || Number(a.created_by) !== Number(userId)) throw bad('Only the person who sent a file can remove it.', 403);
  dropFile(a);
  run(`UPDATE attachments SET removed_at = CURRENT_TIMESTAMP, removed_by = ?, read = NULL, status = 'removed', file_gone_at = COALESCE(file_gone_at, CURRENT_TIMESTAMP) WHERE id = ? AND brand_id = ?`, userId, a.id, B());
  return view(get(a.id));
}
// The file of one attachment, for its page link: this brand's, this talk's, still kept. A link has no file.
export function fileOf(talkId, r) {
  const a = byRef(talkId, r);
  if (!a || a.file_gone_at || !a.r2_name) return null;
  const file = brandFile('attachments', a.r2_name);
  return fs.existsSync(file) ? { file, mime: a.mime, name: a.name } : null;
}

function dropFile(a) {
  if (!a.r2_name) return;
  try { fs.rmSync(brandFile('attachments', a.r2_name, Number(a.brand_id)), { force: true }); } catch { /* a bad name: nothing to remove */ }
}
// Files older than KEEP_DAYS, of every brand, are deleted; their rows and what was read stay (D7). Runs at most once an
// hour, from the calls that list or add attachments.
let swept = 0;
export function sweep({ now = Date.now(), force = false } = {}) {
  if (!force && now - swept < 3600 * 1000) return 0;
  swept = now;
  const old = all(`SELECT * FROM attachments /* every brand */ WHERE file_gone_at IS NULL AND r2_name IS NOT NULL AND created_at <= datetime(?, 'unixepoch', ?)`,
    Math.floor(now / 1000), `-${KEEP_DAYS} days`);
  for (const a of old) {
    dropFile(a);
    run('UPDATE attachments /* every brand */ SET file_gone_at = CURRENT_TIMESTAMP WHERE id = ?', a.id);
  }
  return old.length;
}
