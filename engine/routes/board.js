// The batch board (lib/board.js, 27 Oct 2026): the team's artifact "FeedMe batch board", as a tab of Ideas.
// - /batches: the board (9 Nov 2026, below): every video a card on its stage or its day, drawn by
//   public/r16/batches-board.js and saved through /batches/api/…; it opens on the account each person last looked at;
// - /batches/:account: the board on that account (the old address of the account's tab);
// - /batches/status?stage=: every unit of every account, by the day it is planned for: Late, Today, This week, Later,
//   No day yet. Each line sets its day and its status (Idea, Scripted, Made, Posted) and saves like a card;
// - /batches/calendar?week=YYYY-MM-DD: the week, Monday to Sunday: per day, the accounts, their videos and batches.
// "Show" (Everyone, Alina, Dumitru) keeps the batches where a unit is that person's and greys the others' units.
// A card is one form. Its fields save on their own (public/board.js sends the changed field and gets the batch back);
// its buttons (Copy, Delete, a file's ×) and an upload send the whole form in the background and the page updates in
// place (public/fx/swap.js). Without JavaScript, Save sends the card and the page comes back.
import fs from 'node:fs';
import { Router } from 'express';
import multer from 'multer';
import { UPLOAD_DIR } from '../lib/config.js';
import { html, raw, page, pageHead, flash, chip, info, tabs, unitTabs, face, icon, undoToast } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as board from '../lib/board.js';
import * as social from '../lib/social-accounts.js';

export const boardRouter = Router();

const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
const wantsJson = req => /application\/json/.test(req.get('accept') || '');
// The board's styles and script, versioned by the files' own time, so a change shows on the next reload.
const version = f => { try { return fs.statSync(new URL(`../public/${f}`, import.meta.url)).mtimeMs.toString(36).replace('.', ''); } catch { return '0'; } };
const assets = () => raw(`<link rel="stylesheet" href="/static/board.css?v=${version('board.css')}"><link rel="stylesheet" href="/static/r16/studio-batches.css?v=${version('r16/studio-batches.css')}"><script src="/static/board.js?v=${version('board.js')}" defer></script>`);
const numeric = (req, res, next) => (/^\d+$/.test(req.params.id) ? next() : next('route'));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const DAY = d => new Date(`${d}T12:00:00`);
const dayShort = d => DAY(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const weekday = d => DAY(d).toLocaleDateString('en-GB', { weekday: 'short' });
const isUrl = s => /^https?:\/\/\S+$/i.test(String(s || '').trim());
const sizeText = n => (!n ? '' : n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

// ---------------------------------------------------------------- uploads: a reference or the final content
const upload = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, f, cb) => cb(null, board.fileName(f.mimetype)) }),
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

// ---------------------------------------------------------------- the page around both views
function frame(req, { tab, title, body, accs = board.accounts() }) {
  const who = board.pick(req.user.id).who || '';
  const n = board.counts();
  const team = board.people();
  const here = (t, extra = '') => (String(tab) === String(t) ? raw(`aria-current="page"${extra}`) : '');
  // "Show" keeps the rest of the address (Status's stage, the calendar's week), not a message or an Undo
  const showHref = id => {
    const q = new URLSearchParams(req.query);
    for (const k of ['ok', 'err', 'undo', 'untactic']) q.delete(k);
    q.set('who', id);
    return `${req.path}?${q}`;
  };
  return page(req, title, html`${flash(req)}${assets()}
    ${pageHead({ title: 'Batch board', actions: html`<span class="pill bd-sync" data-sync data-keep role="status" aria-live="polite" hidden></span>`,
      lead: html`One tab per account, then the week: what is filmed and posted each day, and where every video is. A batch is one subject at one level of the funnel, filmed in one session, made as three videos or more. Everything you type saves on its own. ${info('bd-batch', 'What is a batch?', 'One subject at one level of the funnel (TOFU, MOFU or BOFU), with an angle, made as three units: P1, P2 and P3. Each unit has a type (why it is made), a format (the form it ships in), a tactic, its reference, script and final content.')}` })}
    ${tabs(unitTabs(), req.path)}
    <div class="bd-nav">
      <nav class="seg bd-tabs" aria-label="Accounts, status and the calendar">${accs.map(a => html`<a href="/batches/${a.id}" ${here(a.id)}><span>${a.name}</span><span class="n">${n.get(a.id) || 0}</span></a>`)}
        <a href="/batches/calendar" class="bd-caltab" ${here('calendar')}>${icon('calendar', 's16')}<span>Calendar</span></a></nav>
      <div class="chips bd-who" role="group" aria-label="Show the work of"><span class="bd-who-l">Show</span>
        ${[['', 'Everyone'], ...team.map(p => [String(p.id), p.name])].map(([id, name]) => html`<a href="${showHref(id)}" class="${who === id ? 'on' : ''}" ${who === id ? raw('aria-current="true"') : ''}>${name}</a>`)}</div>
    </div>
    <div data-board-root data-who="${who}">${body}</div>`);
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
// Dumitru's redesign of Batches (the prototype he reviewed on 6-9 Nov, approved 9 Nov 2026): every video is a card on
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
    prep: board.prepItems(u), place: u.place || '', onCamera: u.on_camera || '', counted: board.countState(u) };
}
export const clientBatch = b => ({ id: b.id, account: b.account_id, letter: b.letter, level: b.level, subject: b.subject, angle: b.angle,
  film: { on: b.film_on || '', at: b.film_at || '', place: b.film_place || '', by: b.film_by || '' },
  copiedFrom: b.copied_from_account || 0, units: b.units.map(u => clientUnit(b, u)) });
function boardData(req) {
  const accs = board.accounts();
  return {
    today: board.ymd(new Date()), me: req.user.id, pick: board.pick(req.user.id),
    accounts: accs.map(a => ({ id: a.id, name: a.name, kind: a.kind, handle: a.handle || '', platform: a.platform })),
    people: board.people().map(p => ({ id: p.id, name: p.name, i: initials(p.name) })),
    levels: Object.fromEntries(board.LEVEL_KEYS.map(k => [k, { letter: board.LEVELS[k].letter, feel: board.LEVELS[k].feel, tactics: board.LEVELS[k].tactics }])),
    tactics: board.tactics(), angles: board.angles(), ownAngles: board.ownAngles(),
    types: board.TYPES.map(([k, label]) => [k, label]), formats: board.FORMATS.flatMap(([, list]) => list.map(([k, label]) => [k, label])),
    statuses: board.STATUSES, captionHint: board.CAPTION_HINT, unitsNew: board.UNITS_NEW, unitsMax: board.UNITS_MAX, fileMaxMb: board.FILE_MAX_MB, accept: board.ACCEPT,
    batches: accs.flatMap(a => board.list(a.id)).map(clientBatch),
  };
}

boardRouter.get('/batches', requireUser, (req, res) => {
  const accs = board.accounts();
  const acc = accs.find(a => String(a.id) === String(req.query.acc)) || accs.find(a => String(a.id) === String(board.pick(req.user.id).tab)) || accs[0];
  if (acc && String(req.query.acc || '') === String(acc.id)) board.setPick(req.user.id, { tab: String(acc.id) });
  res.send(page(req, 'Batches', html`${flash(req)}${boardAssets()}
    ${pageHead({ title: 'Batches', actions: html`<a class="button small quiet" href="/batches/calendar">${icon('calendar', 's16')}<span>Filming and posting days</span></a>`,
      lead: 'Every video is a card. Drag it to the next stage, or onto a day. Open a card and it shows only what its stage needs.' })}
    ${accs.length ? html`<div id="vb-board" data-acc="${acc.id}"><p class="meta">Loading the board…</p>
      <noscript><p>The board needs JavaScript. <a href="/batches/calendar">Filming and posting days</a> works without it.</p></noscript></div>`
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
boardRouter.post('/batches/api/:id/delete', requireUser, numeric, api(req => { board.remove(req.params.id); return {}; }));
boardRouter.post('/batches/api/:id/restore', requireUser, numeric, api(req => { board.restore(req.params.id); return sendBatch(req.params.id); }));
boardRouter.post('/batches/api/:id/copy', requireUser, numeric, api(req => sendBatch(board.copy(live(req.params.id).id, req.body.to, req.user.id))));

// ---------------------------------------------------------------- one account's batches
function selectOf(name, list, chosen, { empty = '', extra = '' } = {}) {
  const known = list.some(([v]) => String(v) === String(chosen ?? ''));
  return html`<select name="${name}">${empty !== '' || !chosen ? html`<option value="">${empty || 'Choose'}</option>` : ''}
    ${list.map(([v, label]) => html`<option value="${v}" ${String(v) === String(chosen ?? '') ? raw('selected') : ''}>${label}</option>`)}
    ${chosen && !known ? html`<option value="${chosen}" selected>${chosen}</option>` : ''}${extra}</select>`;
}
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
  return html`${save ? html`<a class="pill tint bd-saveref" href="/ideas/${save.id}">From Radar · save #${save.id}${save.title ? ` · ${save.title}` : ''}</a>` : ''}${counted}${fileView(b, `u${u.n}_${which}`, u[`${which}_file`])}`;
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
      return res.json({ ok: true, values: board.values(b), feel: board.LEVELS[b.level].feel, captionHint: board.CAPTION_HINT[b.level] || '', live, angles: board.angles(), tactics: board.tactics(), mix: String(mixView(b.account_id)) });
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
    back(res, `/batches/${b.account_id}#b-${b.id}`, `${b.letter}${n} added.`);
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
    back(res, `/batches/${b.account_id}#b-${b.id}`, `${b.letter}${Number(req.body.n)} is back.`);
  } catch (e) { back(res, b0 ? `/batches/${b0.account_id}#b-${b0.id}` : '/batches', e.message, true); }
});

// A batch moved to another day on the calendar: its filming, or its unposted videos of that day. Undo moves them back.
boardRouter.post('/batches/:id/move', requireUser, numeric, (req, res) => {
  const kind = req.body.kind === 'film' ? 'film' : 'post';
  try {
    const m = board.moveBatch(req.params.id, kind, String(req.body.from || ''), String(req.body.to || ''));
    const b = board.get(m.batch);
    if (kind === 'post' && !m.units.length) return calBack(res, req, `Nothing to move: every video of ${b.letter} on that day is posted.`, true);
    const q = new URLSearchParams({ moved: JSON.stringify(m) });
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.week || ''))) q.set('week', req.body.week);
    if (/^\d+$/.test(String(req.body.acc || ''))) q.set('acc', req.body.acc);
    res.redirect(`/batches/calendar?${q}#d-${m.to}`);
  } catch (e) { calBack(res, req, e.message, true); }
});
boardRouter.post('/batches/move/undo', requireUser, (req, res) => {
  try {
    const m = JSON.parse(String(req.body.moved || '{}'));
    board.moveBack(m);
    calBack(res, req, 'Moved back.', false, m.from ? `d-${m.from}` : '');
  } catch (e) { calBack(res, req, e.message === 'This batch was deleted.' ? e.message : 'Could not move it back.', true); }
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
const GROUPS = [['late', 'Late'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later'], ['none', 'No day yet']];
const STAGES = [['', 'To do'], ...board.STATUSES];
// A line of Status sent without JavaScript goes back to its place on Status.
const statusBack = req => (/^\/batches\/(status|calendar)(\?[\w=&-]+)?(#[\w-]+)?$/.test(String(req.body?.back || '')) ? req.body.back : '');
function line(u, ctx) {
  const k = f => `u${u.n}_${f}`;
  const a = ctx.accs.find(x => x.id === u.account_id);
  const owner = ctx.team.find(p => p.id === u.owner_id)?.name || 'Unassigned';
  const id = `u-${u.batch_id}-${u.n}`;
  return html`<li class="bd-line" id="${id}">
    <form method="post" action="/batches/${u.batch_id}" class="bd-line-form" data-board aria-label="${u.code} · ${u.subject || 'Untitled'} · ${a?.name || ''}">
      <input type="hidden" name="back" value="${ctx.base}${ctx.stage ? `${ctx.base.includes('?') ? '&' : '?'}stage=${ctx.stage}` : ''}#${id}">
      <div class="bd-line-idea"><b class="bd-code">${u.code}</b>
        <div><a href="/batches/${u.account_id}#b-${u.batch_id}">${u.subject || 'Untitled'}</a>
          <p class="meta">${[a?.name, u.level, board.typeLabel(u.type), u.tactic, owner].filter(Boolean).join(' · ')}</p></div></div>
      <label class="bd-plan"><span>Planned for</span><input type="date" name="${k('plan_on')}" value="${u.plan_on || ''}"></label>
      <label class="sb-time"><span>Posts at</span><input type="time" name="${k('post_at')}" value="${u.post_at || ''}"></label>
      <label class="bd-posted"><span>Posted on</span><input type="date" name="${k('posted_on')}" value="${u.posted_on || ''}"></label>
      <fieldset class="bd-status"><legend>Status</legend><div class="bd-seg">
        ${board.STATUSES.map(([s, label]) => html`<label><input type="radio" name="${k('status')}" value="${s}" ${s === u.status ? raw('checked') : ''}><span>${label}</span></label>`)}</div></fieldset>
      <div class="bd-when" data-live="${k('when')}">${whenView(u, ctx.now)}</div>
      <button class="small bd-save">Save</button>
    </form></li>`;
}

// Status is the lower part of the calendar now (round 16, ROUND16-PAGE-SYSTEM.md §6): the old address still opens it.
boardRouter.get('/batches/status', requireUser, (req, res) => {
  const stage = board.STATUSES.some(([s]) => s === req.query.stage) ? req.query.stage : '';
  res.redirect(`/batches/calendar${stage ? `?stage=${stage}` : ''}#status`);
});

// Every unit by its planned day (Late first), with its day, time and status: the calendar's lower part.
function statusPart(req, { accs, team, who, whoName, now, acc, base }) {
  const stage = board.STATUSES.some(([s]) => s === req.query.stage) ? req.query.stage : '';
  const every = board.units({ who }).filter(u => !acc || u.account_id === acc);
  const inStage = s => every.filter(u => (s ? u.status === s : u.status !== 'posted'));
  const todo = inStage('');
  const late = todo.filter(u => board.timing(u, now) === 'late').length;
  const undated = todo.filter(u => !u.plan_on).length;
  const ctx = { accs, team, now, stage, base };
  const rows = inStage(stage);
  const groups = stage === 'posted'
    ? [['posted', 'Posted', [...rows].sort((a, b) => (b.posted_on || '').localeCompare(a.posted_on || ''))]]
    : GROUPS.map(([t, label]) => [t, label, rows.filter(u => board.timing(u, now) === t)]).filter(g => g[2].length);
  const join = base.includes('?') ? '&' : '?';
  const first = accs[0];
  const empty = !accs.length
    ? html`<p><b>No account yet.</b></p><p>Add the accounts you post on; their units show here, with their day and status.</p><a class="button" href="/to-post/accounts">Add an account</a>`
    : !every.length
    ? (who ? html`<p><b>Nothing for ${whoName}</b></p><p>No unit is ${whoName}’s yet. Pick the owner on a unit, or <a href="${base}${join}who=">show everyone’s</a>.</p>`
      : html`<p><b>No units yet</b></p><p>Each batch has three videos or more. Start one on an account’s tab; its videos show here, with their day and status.</p>
        ${first ? html`<a class="button" href="/batches/${first.id}">Go to ${first.name}</a>` : ''}`)
    : stage ? html`<p><b>Nothing at ${board.statusLabel(stage)}</b></p><p><a href="${base}#status">Show what is still to do</a></p>`
      : html`<p><b>Everything is posted</b></p><p>Every unit is posted. <a href="${base}${join}stage=posted#status">See them</a>, or plan a new batch.</p>`;
  return html`<section class="bd-view sb-status" id="status" aria-labelledby="bd-st-title">
      <div class="bd-bar">
        <div><h2 id="bd-st-title">Status</h2><p class="meta">${[plural(todo.length, 'unit') + ' to do', late ? `${late} late` : '', undated ? `${undated} with no day yet` : '', whoName ? `${whoName}’s units` : ''].filter(Boolean).join(' · ')}</p></div>
      </div>
      <nav class="chips bd-stages" aria-label="Status">${STAGES.map(([s, label]) => html`<a href="${base}${s ? `${join}stage=${s}` : ''}#status" class="${stage === s ? 'on' : ''}" ${stage === s ? raw('aria-current="true"') : ''}>${label} <span class="n">${inStage(s).length}</span></a>`)}</nav>
      ${groups.length ? groups.map(([t, label, list]) => html`<section class="card bd-group" data-group="${t}" aria-labelledby="bd-g-${t}">
          <h3 id="bd-g-${t}">${label} <span class="meta">${list.length}</span></h3>
          <ol class="bd-lines">${list.map(u => line(u, ctx))}</ol></section>`)
      : html`<div class="empty bd-empty">${empty}</div>`}
    </section>`;
}

// ---------------------------------------------------------------- the calendar
function entryForm(e, d, ctx) {
  const a = ctx.accs.find(x => x.id === e.account_id);
  const mine = board.list(e.account_id).filter(b => !ctx.who || board.owns(b, ctx.who) || b.id === e.batch_id);
  const b = e.batch && !e.batch.deleted ? e.batch : null;
  const dim = ctx.who && !(b && board.owns(b, ctx.who));
  const r = board.readyCount(b);
  const ready = !e.videos ? '' : !e.batch ? chip('warn', 'Pick a batch') : e.batch.deleted ? chip('warn', 'Batch was deleted')
    : chip(r >= e.videos ? 'ok' : 'warn', `${r} of ${e.videos} ready${b && e.videos > b.units.length ? ` · the batch has ${b.units.length}` : ''}`);
  return html`<form class="bd-entry${dim ? ' dim' : ''}" method="post" action="/batches/calendar/${e.id}" data-swap data-autosubmit id="e-${e.id}">
    <input type="hidden" name="week" value="${ctx.monday}">
    <label><span class="sr-only">Account</span>${selectOf('account', ctx.accs.map(x => [x.id, x.name]), e.account_id)}</label>
    <label class="bd-videos"><input type="number" name="videos" min="0" max="${board.VIDEOS_MAX}" step="1" inputmode="numeric" value="${e.videos}"><span>${e.videos === 1 ? 'video' : 'videos'}</span></label>
    <label><span class="sr-only">Batch</span><select name="batch"><option value="">No batch yet</option>
      ${mine.map(x => html`<option value="${x.id}" ${x.id === e.batch_id ? raw('selected') : ''}>${x.letter} · ${x.subject || 'Untitled'} · ${x.level}</option>`)}
      ${e.batch?.deleted ? html`<option value="" selected>Deleted batch</option>` : ''}</select></label>
    ${ready}
    <div class="bd-entry-foot"><button class="small bd-save">Save</button>
      <button class="small quiet" formaction="/batches/calendar/${e.id}/remove" aria-label="Take ${a?.name || 'this account'} off ${weekday(d.day)} ${dayShort(d.day)}">Remove</button></div>
  </form>`;
}

// A batch on a day, filming or posting: letter, subject, level, what and when, its videos' stages, and Move.
const STAGE_DOT = s => html`<i class="sb-dot s-${s || 'idea'}" aria-hidden="true"></i>`;
function dayBatch(b, kind, day, vids, ctx) {
  const a = ctx.accs.find(x => x.id === b.account_id);
  const times = [...new Set(vids.map(u => u.post_at).filter(Boolean))].sort().join(', ');
  const meta = kind === 'film'
    ? [ctx.acc ? '' : a?.name, b.film_at, b.film_place, b.film_by, plural(b.units.length, 'video')]
    : [ctx.acc ? '' : a?.name, times, plural(vids.length, 'video')];
  const moveId = `mv-${kind}-${b.id}-${day}`;
  return html`<div class="sb-bt" data-kind="${kind}">
    <a class="sb-bt-main" href="/batches/${b.account_id}#b-${b.id}"><span class="sb-bt-l"><b>${b.letter || '?'}</b><span class="sb-lv">${b.level}</span><span class="sb-bt-s">${b.subject || 'Untitled'}</span></span>
      <span class="meta">${meta.filter(Boolean).join(' · ')}</span>
      ${kind === 'post' ? html`<span class="sb-dots">${vids.map(u => html`<span class="sb-vid" title="${u.code} · ${board.statusLabel(u.status)}">${STAGE_DOT(u.status)}${u.code}</span>`)}</span>` : ''}</a>
    <details class="sb-move"><summary>Move</summary>
      <form method="post" action="/batches/${b.id}/move" class="sb-move-f">
        <input type="hidden" name="kind" value="${kind}"><input type="hidden" name="from" value="${day}"><input type="hidden" name="week" value="${ctx.monday}">${ctx.acc ? html`<input type="hidden" name="acc" value="${ctx.acc}">` : ''}
        <label for="${moveId}" class="sr-only">${kind === 'film' ? 'Move the filming to' : 'Move these videos to'}</label><input type="date" id="${moveId}" name="to" value="${day}" required>
        <button class="small">Move here</button></form></details>
  </div>`;
}

boardRouter.get('/batches/calendar', requireUser, (req, res) => {
  board.setPick(req.user.id, { tab: 'calendar' });
  const accs = board.accounts();
  const team = board.people();
  const who = board.pick(req.user.id).who || '';
  const whoName = team.find(p => String(p.id) === who)?.name || '';
  const acc = accs.some(a => String(a.id) === String(req.query.acc)) ? Number(req.query.acc) : 0;
  const monday = board.mondayOf(String(req.query.week || ''));
  const thisWeek = board.mondayOf();
  const days = board.week(monday);
  const now = board.ymd(new Date());
  const end = days[6].day;
  const ctx = { accs, who, monday, acc };
  const q = (extra = {}) => { const p = new URLSearchParams({ ...(monday !== thisWeek ? { week: monday } : {}), ...(acc ? { acc } : {}), ...extra }); for (const [k, v] of [...p]) if (!v) p.delete(k); return p.size ? `?${p}` : ''; };
  const base = `/batches/calendar${q()}`;
  // the videos of the week: on the day they are planned for (a posted one on the day it was posted)
  const mine = u => (!acc || u.account_id === acc) && (!who || String(u.owner_id || '') === who);
  const all = board.units().filter(mine);
  const dayOf = u => (u.status === 'posted' ? u.posted_on || u.plan_on : u.plan_on);
  const inWeek = all.filter(u => dayOf(u) >= monday && dayOf(u) <= end);
  const films = board.filming(monday, end).filter(b => (!acc || b.account_id === acc) && (!who || board.owns(b, who)));
  const toFilm = films.reduce((s, b) => s + b.units.length, 0);
  const batchOf = new Map();
  const getB = id => { if (!batchOf.has(id)) batchOf.set(id, board.get(id)); return batchOf.get(id); };
  const shownAccs = acc ? accs.filter(a => a.id === acc) : accs;
  const day = d => {
    const P = inWeek.filter(u => dayOf(u) === d.day).sort((a, b) => (a.post_at || '99').localeCompare(b.post_at || '99'));
    const F = films.filter(b => b.film_on === d.day);
    const entries = d.entries.filter(e => !acc || e.account_id === acc);
    const done = P.filter(u => u.status === 'posted').length;
    const made = P.filter(u => u.status === 'made' || u.status === 'posted').length;
    const groups = [...new Set(P.map(u => u.batch_id))].map(id => [getB(id), P.filter(u => u.batch_id === id)]).filter(([b]) => b);
    return html`<li class="card bd-day${d.day === now ? ' today' : ''}" id="d-${d.day}" ${d.day === now ? raw('aria-current="date"') : ''}>
      <div class="bd-day-head"><b>${weekday(d.day)}</b><span class="meta">${dayShort(d.day)}${d.day === now ? ' · today' : ''}</span></div>
      ${!P.length && !F.length && !entries.length ? html`<p class="meta bd-planned">Nothing planned</p>` : html`<p class="sb-dsum"><span class="sb-count">${P.length ? plural(P.length, 'post') : 'Filming only'}</span>
        ${P.length && d.day <= now ? chip(done >= P.length ? 'ok' : 'warn', `${done} of ${P.length} posted`) : ''}
        ${P.length && made > done ? chip('ok', `${made} of ${P.length} ready`) : ''}</p>`}
      ${F.length ? html`<div class="sb-sect"><span class="bd-label">Filming</span>${F.map(b => dayBatch(b, 'film', d.day, b.units, ctx))}</div>` : ''}
      ${groups.length ? html`<div class="sb-sect"><span class="bd-label">Posting</span>${groups.map(([b, vids]) => dayBatch(b, 'post', d.day, vids, ctx))}</div>` : ''}
      ${entries.length ? html`<div class="sb-sect sb-plan"><span class="bd-label">Plan per account</span>${entries.map(e => entryForm(e, d, ctx))}</div>` : ''}
      ${accs.length ? html`<form method="post" action="/batches/calendar" data-swap><input type="hidden" name="day" value="${d.day}"><input type="hidden" name="week" value="${monday}">
        <button class="small quiet bd-add">${icon('plus', 's16')}<span>Plan an account</span></button></form>` : ''}
    </li>`;
  };
  const noDay = all.filter(u => !u.plan_on && u.status !== 'posted');
  let moved = null;
  try { moved = req.query.moved ? JSON.parse(String(req.query.moved)) : null; } catch { moved = null; }
  const mb = moved?.batch ? board.get(moved.batch) : null;
  const postsWeek = inWeek.length;
  res.send(frame(req, { tab: 'calendar', title: 'Calendar · Batch board', accs, body: html`
    <section class="bd-view" aria-labelledby="bd-cal-title">
      <div class="bd-bar">
        <div><h2 id="bd-cal-title">The week</h2><p class="meta">${dayShort(monday)} – ${dayShort(end)} ${DAY(end).getFullYear()}${monday === thisWeek ? ' · this week' : ''}</p></div>
        <nav class="row bd-weeknav" aria-label="Weeks"><a class="button small" href="/batches/calendar${q({ week: board.plusDays(monday, -7) })}" aria-label="Previous week">← Previous</a>
          <a class="button small" href="/batches/calendar${q({ week: '' })}" ${monday === thisWeek ? raw('aria-current="page"') : ''}>This week</a>
          <a class="button small" href="/batches/calendar${q({ week: board.plusDays(monday, 7) })}" aria-label="Next week">Next →</a></nav>
      </div>
      <nav class="chips sb-accs" aria-label="Accounts on the calendar">
        <a href="/batches/calendar${q({ acc: '' })}" class="${acc ? '' : 'on'}" ${acc ? '' : raw('aria-current="true"')}>All accounts</a>
        ${accs.map(a => html`<a href="/batches/calendar${q({ acc: a.id })}" class="${acc === a.id ? 'on' : ''}" ${acc === a.id ? raw('aria-current="true"') : ''}>${a.name}</a>`)}</nav>
      <p class="bd-sum"><span class="pill bd-sum-all"><b>${postsWeek}</b> ${postsWeek === 1 ? 'post' : 'posts'} this week</span>
        <span class="pill"><b>${films.length}</b> ${films.length === 1 ? 'batch' : 'batches'} to film · <b>${toFilm}</b> ${toFilm === 1 ? 'video' : 'videos'}</span>
        ${acc ? '' : shownAccs.map(a => html`<span class="pill">${a.name} · <b>${inWeek.filter(u => u.account_id === a.id).length}</b></span>`)}</p>
      ${accs.length ? '' : html`<div class="empty"><p><b>No account yet.</b></p><p>Add the accounts you post on, then plan their week here.</p><a class="button" href="/to-post/accounts">Add an account</a></div>`}
      <ol class="bd-week">${days.map(day)}</ol>
      ${noDay.length ? html`<section class="card sb-noday" aria-labelledby="sb-noday-t"><h3 id="sb-noday-t">No day yet <span class="meta">${noDay.length}</span></h3>
        <p class="sb-noday-l">${noDay.map(u => html`<a class="pill" href="/batches/${u.account_id}#b-${u.batch_id}">${STAGE_DOT(u.status)}<b>${acc ? '' : `${accs.find(a => a.id === u.account_id)?.name || ''} · `}${u.code}</b> ${u.subject || 'Untitled'}</a>`)}</p></section>` : ''}
    </section>
    ${statusPart(req, { accs, team, who, whoName, now, acc, base })}
    ${mb ? undoToast({ text: moved.kind === 'film' ? `Filming of ${mb.letter} · ${mb.subject || 'Untitled'} moved to ${weekday(moved.to)} ${dayShort(moved.to)}.`
      : `${plural((moved.units || []).length, 'video')} of ${mb.letter} moved to ${weekday(moved.to)} ${dayShort(moved.to)}.`, action: '/batches/move/undo', fields: { moved: JSON.stringify(moved), week: monday } }) : ''}` }));
});

const calBack = (res, req, msg, bad = false, at = '') => {
  const q = new URLSearchParams();
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.week || ''))) q.set('week', req.body.week);
  if (/^\d+$/.test(String(req.body.acc || ''))) q.set('acc', req.body.acc);
  back(res, `/batches/calendar${q.size ? `?${q}` : ''}${at ? `#${at}` : ''}`, msg, bad);
};
boardRouter.post('/batches/calendar', requireUser, (req, res) => {
  try {
    const id = board.addEntry(String(req.body.day || ''), req.user.id);
    calBack(res, req, 'Added. Pick the account, its videos and the batch.', false, `e-${id}`);
  } catch (e) { calBack(res, req, e.message, true); }
});
boardRouter.post('/batches/calendar/:id', requireUser, numeric, (req, res) => {
  try {
    const e = board.setEntry(req.params.id, req.body);
    calBack(res, req, 'Saved.', false, `d-${e.day}`);
  } catch (e) { calBack(res, req, e.message, true); }
});
boardRouter.post('/batches/calendar/:id/remove', requireUser, numeric, (req, res) => {
  const e = board.entry(req.params.id);
  board.removeEntry(req.params.id);
  calBack(res, req, e ? `${social.get(e.account_id)?.name || 'The account'} is off ${weekday(e.day)}.` : 'Removed.', false, e ? `d-${e.day}` : '');
});
