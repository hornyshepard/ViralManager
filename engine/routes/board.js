// The batch board (lib/board.js, 27 Oct 2026): the team's batch board artifact, as a tab of Ideas.
// - /batches: the board (9 Nov 2026, below): every video a card on its stage or its day, drawn by
//   public/r16/batches-board.js and saved through /batches/api/…; it opens on the account each person last looked at,
//   and on the week with ?view=week. The week shows each batch's filming on its day, next to the videos planned;
// - /batches/:account: the board on that account (the old address of the account's tab);
// - /batches/status and /batches/calendar: the old addresses of Status and the calendar, now parts of the board.
// The POST /batches/:id… routes below the API are the board before 9 Nov: a form per card that works without JavaScript.
import fs from 'node:fs';
import { Router } from 'express';
import multer from 'multer';
import { multerDest } from '../lib/brand-files.js';
import { html, raw, page, pageHead, flash, chip, info, icon } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import * as board from '../lib/board.js';
import * as social from '../lib/social-accounts.js';
import * as pieces from '../lib/pieces.js';
import * as briefs from '../lib/briefs.js';
import * as figmaJobs from '../lib/figma-jobs.js';
import * as references from '../lib/references.js';

export const boardRouter = Router();

const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const wantsJson = req => /application\/json/.test(req.get('accept') || '');
// The board's styles and script, versioned by the files' own time, so a change shows on the next reload.
const version = f => { try { return fs.statSync(new URL(`../public/${f}`, import.meta.url)).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
const numeric = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : next('route'));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const isUrl = s => /^https?:\/\/\S+$/i.test(String(s || '').trim());
const sizeText = n => (!n ? '' : n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

// ---------------------------------------------------------------- uploads: a reference or the final content
const upload = multer({
  storage: multer.diskStorage({ destination: multerDest('uploads'), filename: (req, f, cb) => cb(null, board.fileName(f.mimetype)) }),
  limits: { fileSize: board.FILE_MAX_MB * 1024 * 1024, files: 6, fields: 400 },
  fileFilter: (req, f, cb) => {
    if (!f.originalname) return cb(null, false); // a file field left empty
    const ok = board.fileOk(f.mimetype) && Boolean(board.slotOf(String(f.fieldname).replace(/_file$/, '')));
    if (!ok) (req.refused ||= []).push(f.originalname);
    cb(null, ok);
  },
});
const dropFiles = req => { for (const f of req.files || []) fs.rmSync(f.path, { force: true }); };
const receive = (req, res, next) => upload.any()(req, res, err => {
  if (err) { dropFiles(req); req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? `That file is over ${board.FILE_MAX_MB} MB. Upload a shorter cut, or paste a link.` : err.message; }
  next();
});
// A card's fields and files, saved; throws with a sentence a person can act on.
function saveCard(req) {
  if (req.uploadError) throw new Error(req.uploadError);
  if (req.refused?.length) throw new Error(`${req.refused.join(', ')}: upload an image, a video (MP4, MOV, WebM) or a PDF, or paste a link.`);
  const b = board.update(req.params.id, req.body, req.user.id);
  for (const f of req.files || []) board.setFile(b.id, String(f.fieldname).replace(/_file$/, ''), f);
  return board.get(b.id);
}

// "?who=" picks whose work shows, then the address comes back clean.
boardRouter.use('/batches', requireUser, (req, res, next) => {
  if (req.method !== 'GET' || req.query.who === undefined) return next();
  const who = board.people().some(p => String(p.id) === String(req.query.who)) ? String(req.query.who) : '';
  board.setPick(req.user.id, { who });
  const rest = new URLSearchParams(req.query);
  rest.delete('who');
  res.redirect(`${req.baseUrl}${req.path === '/' ? '' : req.path}${rest.size ? `?${rest}` : ''}`);
});

// ---------------------------------------------------------------- the board (9 Nov 2026)
// The team's redesign of Batches (the prototype reviewed on 6-9 Nov, approved 9 Nov 2026): every video is a card on
// Idea · Scripted · Made · Posted, or on a day of the week; a new batch in two short steps; a card's sheet shows only what
// its stage needs. The page is drawn by public/r16/batches-board.js from GET /batches/api and saves each change through
// POST /batches/api/…, which answer with the batch as the board holds it. Old addresses (/batches/:account) open it.
// The board's styles go into its shadow root, from the script's own address (same version).
const boardAssets = () => raw(`<script src="/static/r16/batches-board.js?v=${version('r16/batches-board.js')}${version('r16/batches-board.css')}" defer></script>`);
const fileOut = f => (f?.file ? { name: f.name || 'file', url: `/batches/files/${f.file}`, type: f.type || '' } : null);
const initials = name => String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export function clientUnit(b, u) {
  return { uid: b.id * 1000 + u.n, n: u.n, tactic: u.tactic, type: u.type, format: u.format, status: u.status, owner: u.owner_id || 0,
    plan: u.plan_on || '', postAt: u.post_at || '', postedOn: u.posted_on || '', script: u.script || '', caption: u.caption || '',
    ref: u.ref_link || '', refFile: fileOut(u.ref_file), final: u.final_link || '', finalFile: fileOut(u.final_file),
    prep: board.prepItems(u), place: u.place || '', onCamera: u.on_camera || '', counted: board.countState(u),
    // its state as a piece (lib/pieces.js), in VETTO.md's words, and what it cost; null for a card that is no piece yet
    piece: pieces.onBoard(u) };
}
export const clientBatch = b => ({ id: b.id, account: b.account_id || -1, name: board.batchName(b), level: b.level, subject: b.subject, angle: b.angle,
  film: { on: b.film_on || '', at: b.film_at || '', place: b.film_place || '', by: b.film_by || '' },
  copiedFrom: b.copied_from_account || 0, units: b.units.map(u => clientUnit(b, u)) });
// Batches saved from Claude before the brand has an account (lib/pieces.js BRAND_LEVEL) show on a tab of their own, named
// after the brand, until their first piece is posted on an account. It holds no new batch and is no target of a copy.
// The tab's id on the page is -1: 0 means "every account" there. Its batches carry account -1 to the page (clientBatch).
const OWN_TAB = -1;
const ownTab = req => (board.list(pieces.BRAND_LEVEL).length
  ? { id: OWN_TAB, name: `${req.brand?.name || 'Brand'} · no account yet`, kind: 'Brand', handle: '', platform: '', brand: true } : null);
const boardAccounts = req => { const own = ownTab(req); return own ? [...board.accounts(), own] : board.accounts(); };
function boardData(req) {
  const accs = boardAccounts(req);
  return {
    today: board.ymd(new Date()), me: req.user.id, pick: board.pick(req.user.id),
    accounts: accs.map(a => ({ id: a.id, name: a.name, kind: a.kind, handle: a.handle || '', platform: a.platform, ...(a.brand ? { brand: true } : {}) })),
    people: board.people().map(p => ({ id: p.id, name: p.name, i: initials(p.name) })),
    levels: Object.fromEntries(board.LEVEL_KEYS.map(k => [k, { letter: board.LEVELS[k].letter, label: board.levelLabel(k), feel: board.LEVELS[k].feel, tactics: board.LEVELS[k].tactics }])),
    tactics: board.tactics(), angles: board.angles(), ownAngles: board.ownAngles(),
    types: board.TYPES.map(([k, label]) => [k, label]), formats: board.FORMATS.flatMap(([, list]) => list.map(([k, label]) => [k, label])),
    statuses: board.STATUSES, pieceStates: pieces.STATES, captionHint: board.CAPTION_HINT(brandCtx()), unitsNew: board.UNITS_NEW, unitsMax: board.UNITS_MAX, fileMaxMb: board.FILE_MAX_MB, accept: board.ACCEPT,
    batches: accs.flatMap(a => board.list(a.brand ? pieces.BRAND_LEVEL : a.id)).map(clientBatch),
  };
}

boardRouter.get('/batches', requireUser, (req, res) => {
  const accs = boardAccounts(req);
  const acc = accs.find(a => String(a.id) === String(req.query.acc)) || accs.find(a => String(a.id) === String(board.pick(req.user.id).tab)) || accs[0];
  if (acc && String(req.query.acc || '') === String(acc.id)) board.setPick(req.user.id, { tab: String(acc.id) });
  res.send(page(req, 'Batches', html`${flash(req)}${boardAssets()}
    ${pageHead({ title: 'Batches',
      lead: 'Every piece is a card.' })}
    ${accs.length ? html`<div id="vb-board" data-acc="${acc.id}" data-view="${req.query.view === 'week' ? 'week' : 'board'}"><p class="meta">Loading the board…</p>
      <noscript><p>The board needs JavaScript. Turn it on in the browser and reload the page.</p></noscript></div>`
    : html`<div class="empty"><p><b>No account yet.</b></p>
      <p>The board has one tab per account. Add the accounts you post on, then come back to plan their batches.</p>
      <a class="button" href="/to-post/accounts">Add an account</a></div>`}`));
});

// What the board reads, and what each change sends back: the batch as it is now (and the lists a change may grow).
const api = fn => async (req, res) => {
  try { res.json({ ok: true, ...(await fn(req)) }); } catch (e) { dropFiles(req); res.status(400).json({ ok: false, error: e.message }); }
};
const sendBatch = id => ({ batch: clientBatch(board.get(id)), angles: board.angles(), ownAngles: board.ownAngles(), tactics: board.tactics() });
const live = id => { const b = board.get(id); if (!b) throw new Error('This batch was deleted. Reload the page.'); return b; };
boardRouter.get('/batches/api', requireUser, (req, res) => res.json(boardData(req)));
boardRouter.post('/batches/api/pick', requireUser, api(req => {
  const who = board.people().some(p => String(p.id) === String(req.body.who)) ? String(req.body.who) : '';
  const tab = board.accounts().some(a => String(a.id) === String(req.body.tab)) ? String(req.body.tab) : undefined;
  board.setPick(req.user.id, { who, ...(tab ? { tab } : {}) });
  return {};
}));
// A piece's state moved by a person on the card's sheet (8 Dec 2026, the team: approve or veto in the app, creating stays in
// Claude). The person's own words are required, as in the API: approved keeps their yes, a step back (a veto) its reason.
// Written by the person (decision log: written_by person, words_by person), never as a proposal.
boardRouter.post('/batches/api/piece/:uid/state', requireUser, api(async req => {
  const b = req.body || {};
  const r = await pieces.move(String(req.params.uid), { state: b.state, words: b.words, reason: b.reason, said_in: 'page' }, req.user.id);
  return { ...sendBatch(r.piece.batch.id), piece: r.piece };
}));
// A design piece's brief on its sheet (research/figma-plugin/PLAN.md §2.3, B2): one question at a time, the references the
// person picks (lib/references.js), and "Approve the brief" with their words. All of it is said in the page, by a person.
const pieceOf = uid => pieces.get(String(uid), { history: false });
boardRouter.get('/batches/api/piece/:uid/brief', requireUser, api(req => { const p = pieceOf(req.params.uid); return { brief: briefs.ofPiece(p), figma_job: figmaJobs.ofPiece(p.id) }; }));
// "Make it in Figma" on a piece whose brief is approved (lib/figma-jobs.js, route A): a job the person's Claude builds with
// the Vetto MCP and the Figma MCP. file: the brand's Figma file, when the person pastes it.
boardRouter.post('/batches/api/piece/:uid/figma-job', requireUser, api(req => {
  const p = pieceOf(req.params.uid);
  return { figma_job: figmaJobs.create({ piece: p.id, file: req.body?.file || null, note: req.body?.note || '' }, req.user.id) };
}));
boardRouter.post('/batches/api/piece/:uid/brief', requireUser, api(req => {
  const p = pieceOf(req.params.uid);
  const b = req.body || {};
  const brief = briefs.write({ target: 'piece', piece: p }, { fields: b.fields, approve: b.approve, words: b.words }, req.user.id, { said_in: 'page' });
  return { brief, piece: pieces.get(p.id, { history: false }).brief };
}));
boardRouter.get('/batches/api/references', requireUser, api(req => references.candidates({ purpose: 'brief', brief: req.query.brief || null, ask: req.query.ask || '', limit: 9 })));
boardRouter.post('/batches/api/references/picks', requireUser, api(req => references.recordPick({ ...(req.body || {}), purpose: 'brief' }, req.user.id, { said_in: 'page' })));
boardRouter.post('/batches/api/new', requireUser, api(req => sendBatch(board.createBatch(req.body.account, req.body, req.user.id).id)));
boardRouter.post('/batches/api/angle/delete', requireUser, api(req => { board.removeAngle(req.body.name); return { angles: board.angles(), ownAngles: board.ownAngles() }; }));
boardRouter.post('/batches/api/angle', requireUser, api(req => { const name = board.addAngle(req.body.name, req.user.id); return { name, angles: board.angles(), ownAngles: board.ownAngles() }; }));
boardRouter.post('/batches/api/:id', requireUser, numeric, api(async req => {
  const b = live(req.params.id);
  board.update(b.id, req.body || {}, req.user.id);
  const counted = await board.toNumbers(b.id, { userId: req.user.id });
  return { ...sendBatch(b.id), errors: Object.fromEntries(counted.filter(c => c.error).map(c => [c.n, c.error])) };
}));
// A file for a unit (u2_ref_file or u2_final_file): the same upload as the card's, answered as JSON.
boardRouter.post('/batches/api/:id/file', requireUser, numeric, receive, api(req => { live(req.params.id); saveCard(req); return sendBatch(req.params.id); }));
boardRouter.post('/batches/api/:id/file/remove', requireUser, numeric, api(req => { board.setFile(live(req.params.id).id, req.body.slot, null); return sendBatch(req.params.id); }));
boardRouter.post('/batches/api/:id/unit/add', requireUser, numeric, api(req => { const n = board.addUnit(live(req.params.id).id); return { n, ...sendBatch(req.params.id) }; }));
boardRouter.post('/batches/api/:id/unit/remove', requireUser, numeric, api(req => { board.removeUnit(req.params.id, req.body.n); return sendBatch(req.params.id); }));
boardRouter.post('/batches/api/:id/unit/restore', requireUser, numeric, api(req => { board.restoreUnit(req.params.id, req.body.n); return sendBatch(req.params.id); }));
// A card dropped on a card of another batch joins it; both batches come back (the first as null when it was emptied).
const both = m => { const f = board.get(m.from); return { moved: m, from: f ? clientBatch(f) : null, to: clientBatch(board.get(m.to)) }; };
boardRouter.post('/batches/api/:id/unit/join', requireUser, numeric, api(req => both(board.joinUnit(req.params.id, req.body.n, req.body.to))));
boardRouter.post('/batches/api/unit/unjoin', requireUser, api(req => {
  const m = typeof req.body.moved === 'string' ? JSON.parse(req.body.moved) : req.body.moved || {};
  board.unjoinUnit(m);
  return { moved: m, from: clientBatch(board.get(m.from)), to: clientBatch(board.get(m.to)) };
}));
boardRouter.post('/batches/api/:id/delete', requireUser, numeric, api(req => { board.remove(req.params.id); return {}; }));
boardRouter.post('/batches/api/:id/restore', requireUser, numeric, api(req => { board.restore(req.params.id); return sendBatch(req.params.id); }));
boardRouter.post('/batches/api/:id/copy', requireUser, numeric, api(req => sendBatch(board.copy(live(req.params.id).id, req.body.to, req.user.id))));

// ---------------------------------------------------------------- one account's batches
// A file on a unit: its picture or video in a 9:16 frame, or its name, with × to take it off.
export function fileView(b, slot, f) {
  if (!f?.file) return '';
  const src = `/batches/files/${f.file}`;
  const kind = /^image\//.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'video' : 'file';
  return html`<figure class="bd-thumb">
    ${kind === 'image' ? html`<a class="bd-frame" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${f.name || 'The uploaded picture'}" loading="lazy" decoding="async"></a>`
    : kind === 'video' ? html`<a class="bd-frame" href="${src}" target="_blank" rel="noopener"><video src="${src}#t=0.1" muted playsinline preload="metadata" aria-hidden="true"></video><span class="sr-only">Play ${f.name || 'the video'}</span></a>`
    : html`<a class="bd-frame bd-doc" href="${src}" target="_blank" rel="noopener">${icon('film')}<span class="sr-only">Open ${f.name}</span></a>`}
    <figcaption><a href="${src}" target="_blank" rel="noopener">${f.name || 'Open the file'}</a><span class="meta">${sizeText(f.size)}</span>
      <button class="small quiet danger" formaction="/batches/${b.id}/file/remove" name="slot" value="${slot}" aria-label="Remove ${f.name || 'the file'}">Remove</button></figcaption>
  </figure>`;
}
// What a Posted unit's final link did (board.countState): its post is in Numbers, or what to paste so it is. `error`:
// why the save just now could not count it.
const IN_NUMBERS = html`<a class="pill ok" href="/to-post/posted">In Numbers</a>`;
const COUNT_WORDS = {
  nolink: ['tint', 'No post link', 'Paste the link of the TikTok or Instagram post, and its numbers come into Numbers.'],
  notpost: ['warn', 'Not in Numbers', 'Only a post’s link is counted: paste the link of the TikTok or Instagram post.'],
  waiting: ['warn', 'Not in Numbers', 'It is counted on the next save.'],
};
function countView(u, error = '') {
  const s = board.countState(u);
  if (s === 'counted') return IN_NUMBERS;
  const w = COUNT_WORDS[s];
  return w ? html`<p class="bd-count">${chip(w[0], w[1])}<span>${error || w[2]}</span></p>` : '';
}
// The same, as one word on a unit's line on Status, after its timing.
function whenView(u, now, error = '') {
  const t = whenChip(u, now);
  if (t) return t;
  const s = board.countState(u);
  if (s === 'counted') return IN_NUMBERS;
  const w = COUNT_WORDS[s];
  return w ? html`<span class="pill ${w[0]}" title="${error || w[2]}">${w[1]}</span>` : '';
}
// What changes in a slot as the unit is saved: the Radar save a reference points at, what the final link did, the file.
export function slotLive(b, u, which, error = '') {
  const save = which === 'ref' ? board.saveOf(u.ref_link) : null;
  const counted = which === 'final' ? countView(u, error) : '';
  // no space between them: an empty slot is :empty, and takes no room
  return html`${save ? html`<a class="pill tint bd-saveref" href="/units/${save.id}">From Radar · save #${save.id}${save.title ? ` · ${save.title}` : ''}</a>` : ''}${counted}${fileView(b, `u${u.n}_${which}`, u[`${which}_file`])}`;
}
// Why the account's units are made, across its batches, next to the rough guide for social media. data-mix carries the
// counts, so the page swaps it only when they change.
export function mixView(accountId) {
  const m = board.mix(accountId);
  if (!m.total) return '';
  const key = [...m.types.map(t => `${t.key}:${t.n}`), m.untyped].join(',');
  const guide = board.MIX_GUIDE.map(([k, range]) => `${range} ${board.typeLabel(k).toLowerCase()}`).join(', ');
  return html`<div class="bd-mix" data-mix="${key}" role="group" aria-label="Type mix"><span class="bd-label">Type mix</span>
    ${m.types.map(t => html`<span class="pill">${t.label} <b>${t.pct}%</b> · ${plural(t.n, 'unit')}</span>`)}
    ${m.untyped ? html`<span class="pill warn">${plural(m.untyped, 'unit')} with no type</span>` : ''}
    ${info('bd-mix', 'About the type mix', `Why this account’s units are made, across its batches: the type answers “why am I making this?”, the format “in what form?”. Pick the type first. A rough guide for social media: about ${guide}. A reference to compare with, not a rule.`)}</div>`;
}

// An account's old address opens the board on that account (a link to #b-<id> still lands on its batch).
boardRouter.get('/batches/:id', requireUser, numeric, (req, res) => {
  const a = board.accounts().find(x => x.id === Number(req.params.id));
  if (!a) return res.status(404).send('This account is not on the board. It may have been archived on Posting → Accounts.');
  const q = new URLSearchParams(req.query);
  q.set('acc', a.id);
  res.redirect(`/batches?${q}`);
});

boardRouter.post('/batches', requireUser, (req, res) => {
  try {
    const id = board.create(req.body.account, req.user.id);
    res.redirect(`/batches/${Number(req.body.account)}?ok=${encodeURIComponent('New batch added.')}#b-${id}`);
  } catch (e) { back(res, req.body.account ? `/batches/${Number(req.body.account)}` : '/batches', e.message, true); }
});

// A card: the fields it sent and its files. The page's script asks for JSON and gets the batch back; a form gets the page.
// A unit now Posted with its post's link goes into Numbers (board.toNumbers); the save stands even when that cannot be done.
boardRouter.post('/batches/:id', requireUser, numeric, receive, async (req, res) => {
  const b0 = board.get(req.params.id);
  try {
    const saved = saveCard(req);
    const counted = await board.toNumbers(saved.id, { userId: req.user.id });
    const b = counted.length ? board.get(saved.id) : saved;
    const why = Object.fromEntries(counted.filter(c => c.error).map(c => [c.n, c.error]));
    if (wantsJson(req)) {
      const live = {};
      for (const u of b.units) {
        for (const which of ['ref', 'final']) live[`u${u.n}_${which}`] = String(slotLive(b, u, which, why[u.n]));
        live[`u${u.n}_when`] = String(whenView(u, undefined, why[u.n]));
      }
      return res.json({ ok: true, values: board.values(b), feel: board.LEVELS[b.level].feel, captionHint: board.CAPTION_HINT(brandCtx())[b.level] || '', live, angles: board.angles(), tactics: board.tactics(), mix: String(mixView(b.account_id)) });
    }
    const added = counted.filter(c => !c.error).map(c => c.code);
    const failed = counted.filter(c => c.error).map(c => `${c.code} is not in Numbers: ${c.error}`);
    const said = [req.files?.length ? 'File uploaded.' : 'Saved.', added.length ? `${added.join(', ')} ${added.length > 1 ? 'are' : 'is'} in Numbers.` : '', ...failed];
    back(res, statusBack(req) || `/batches/${b.account_id}#b-${b.id}`, said.filter(Boolean).join(' '), failed.length > 0);
  } catch (e) {
    dropFiles(req);
    if (wantsJson(req)) return res.status(400).json({ ok: false, error: e.message });
    back(res, statusBack(req) || (b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches'), e.message, true);
  }
});

boardRouter.post('/batches/:id/copy', requireUser, numeric, receive, (req, res) => {
  const b0 = board.get(req.params.id);
  try {
    saveCard(req);
    const to = social.get(req.body.copy_to);
    const nid = board.copy(req.params.id, req.body.copy_to, req.user.id);
    back(res, `/batches/${to.id}#b-${nid}`, `Copied to ${to.name}. Adapt each script to its voice.`);
  } catch (e) { dropFiles(req); back(res, b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches', e.message, true); }
});

boardRouter.post('/batches/:id/delete', requireUser, numeric, receive, (req, res) => {
  dropFiles(req);
  try {
    const b = board.remove(req.params.id);
    res.redirect(`/batches/${b.account_id}?undo=${b.id}`);
  } catch (e) { back(res, '/batches', e.message, true); }
});
boardRouter.post('/batches/:id/restore', requireUser, numeric, (req, res) => {
  try {
    const b = board.restore(req.params.id);
    back(res, `/batches/${b.account_id}#b-${b.id}`, 'The batch is back.');
  } catch (e) { back(res, '/batches', e.message, true); }
});

// More videos (P4...): the card's fields are saved with it. Removing one is undone with Undo.
boardRouter.post('/batches/:id/unit/add', requireUser, numeric, receive, (req, res) => {
  const b0 = board.get(req.params.id);
  try {
    dropFiles(req);
    req.files = [];
    const b = saveCard(req);
    const n = board.addUnit(b.id);
    back(res, `/batches/${b.account_id}#b-${b.id}`, `${board.pieceCode(b, n)} added.`);
  } catch (e) { back(res, b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches', e.message, true); }
});
boardRouter.post('/batches/:id/unit/remove', requireUser, numeric, receive, (req, res) => {
  const b0 = board.get(req.params.id);
  dropFiles(req);
  try {
    const n = Number(req.body.n);
    const b = board.removeUnit(req.params.id, n);
    res.redirect(`/batches/${b.account_id}?unit=${b.id}-${n}#b-${b.id}`);
  } catch (e) { back(res, b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches', e.message, true); }
});
boardRouter.post('/batches/:id/unit/restore', requireUser, numeric, (req, res) => {
  const b0 = board.get(req.params.id);
  try {
    const b = board.restoreUnit(req.params.id, req.body.n);
    back(res, `/batches/${b.account_id}#b-${b.id}`, `${board.pieceCode(b, Number(req.body.n))} is back.`);
  } catch (e) { back(res, b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches', e.message, true); }
});

// A file's ×: the card's fields are saved with it, so nothing typed is lost.
boardRouter.post('/batches/:id/file/remove', requireUser, numeric, receive, (req, res) => {
  const b0 = board.get(req.params.id);
  try {
    dropFiles(req);
    req.files = [];
    const b = saveCard(req);
    board.setFile(b.id, req.body.slot, null);
    back(res, `/batches/${b.account_id}#b-${b.id}`, 'File removed.');
  } catch (e) { back(res, b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches', e.message, true); }
});

// A tactic the team added comes off the list; Undo puts it back.
boardRouter.post('/batches/:id/tactic/delete', requireUser, numeric, receive, (req, res) => {
  const b0 = board.get(req.params.id);
  dropFiles(req);
  const to = b0 ? `/batches/${b0.account_id}` : '/batches';
  try {
    const [level, ...rest] = String(req.body.tactic || '').split('|');
    board.removeTactic(level, rest.join('|'));
    res.redirect(`${to}?untactic=${encodeURIComponent(req.body.tactic)}${b0 ? `#b-${b0.id}` : ''}`);
  } catch (e) { back(res, to, e.message, true); }
});
boardRouter.post('/batches/tactics/restore', requireUser, (req, res) => {
  const [level, ...rest] = String(req.body.tactic || '').split('|');
  board.restoreTactic(level, rest.join('|'));
  back(res, /^\/batches\/\d+$/.test(String(req.body.back)) ? req.body.back : '/batches', `“${rest.join('|')}” is back on the list.`);
});

// The files the board holds; only the ones a unit points at.
boardRouter.get('/batches/files/:name', requireUser, (req, res) => {
  const p = board.filePath(req.params.name);
  if (!p) return res.status(404).send('This file is no longer on the board.');
  res.sendFile(p, { headers: { 'Cache-Control': 'private, max-age=3600' } });
});

// ---------------------------------------------------------------- status: every unit, its day and its status
// Late says by how much; Today says so; the other days need no word, the group says it.
function whenChip(u, now = board.ymd(new Date())) {
  const t = board.timing(u, now);
  return t === 'late' ? chip('warn', `Late · ${plural(board.daysLate(u, now), 'day')}`) : t === 'today' ? chip('tint', 'Today') : '';
}
// A line of Status sent without JavaScript goes back to its place on Status.
const statusBack = req => (/^\/batches\/(status|calendar)(\?[\w=&-]+)?(#[\w-]+)?$/.test(String(req.body?.back || '')) ? req.body.back : '');
// Status and the calendar are parts of the board now (12 Nov 2026): their old addresses open it, Status on the
// stages, the calendar on the week.
boardRouter.get('/batches/status', requireUser, (req, res) => res.redirect('/batches'));
boardRouter.get('/batches/calendar', requireUser, (req, res) => {
  const acc = board.accounts().find(a => String(a.id) === String(req.query.acc));
  res.redirect(`/batches?view=week${acc ? `&acc=${acc.id}` : ''}`);
});
