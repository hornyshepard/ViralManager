// Who approves a paid step, and what a piece costs in all: the rule in one place, so every paid route, every page and
// Dumitru's Now read the same answer. Dumitru, 15 Oct 2026, to "may Alina approve small spends herself, e.g. up to $3 a
// piece? If not, a Send to Dumitru with the price, on his Now": "da, e ok".
// - Dumitru (admin), logged in with his own password, approves every step, as before.
// - Alina (editor), logged in with her own password, approves a step when its piece comes to at most the editor's limit
//   in all: what the piece cost already (its pictures, its clips, pictures made again, a build that may have been
//   charged), this step, and the steps still to come (the clips after the pictures). So small steps cannot add up past
//   the limit. The limit is ENGINE_EDITOR_APPROVAL_USD: $3 when unset, 0 turns it off (then every spend goes to Dumitru).
// - Above it she asks: "Send to Dumitru · $X" keeps who asked, when and the price (spend_requests). Dumitru's Now shows
//   the request with the yes on the card, and that yes starts the same step. One open request a piece: asking again
//   updates it, and a request is approved once, so a step is never paid twice.
// - Unchanged: a session opened with the shared password approves nothing (requireOwnLogin on every paid route), the box
//   "I approve…" is ticked for every spend, the price shows before the click, and each step still checks the monthly cap
//   itself (lib/production.js, lib/character-swap.js, lib/pictures.js). The batch of drafts (routes/batch.js) stays
//   Dumitru's: it approves a total over several pieces, not one piece.
// - Who approved what is kept (spend_approvals): each step started, what it pays now, the piece's total, who approved it
//   and who asked. The piece's page, Now and the month on /productions read it.
// The steps: a generated video (production: generate, clips, redo), "Put a character in" (swap: make, anchor,
// anchor-redo, background) and the AI pictures of a static or a carousel (pictures: pictures).
import { db, one, all, run, json } from './db.js';
import { html, chip, localTime } from './html.js';
import * as production from './production.js';
import * as spend from './spend.js';
import * as swap from './character-swap.js';
import * as pictures from './pictures.js';
import * as characters from './characters.js';

db.exec(`CREATE TABLE IF NOT EXISTS spend_requests (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref INTEGER NOT NULL, step TEXT NOT NULL, params TEXT,
  usd REAL NOT NULL, total_usd REAL NOT NULL, asked_by INTEGER NOT NULL, asked_at TEXT DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'open', closed_by INTEGER, closed_at TEXT
);
CREATE TABLE IF NOT EXISTS spend_approvals (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref INTEGER NOT NULL, step TEXT NOT NULL, usd REAL NOT NULL, total_usd REAL NOT NULL,
  approved_by INTEGER NOT NULL, asked_by INTEGER, request_id INTEGER, approved_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);

const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
export const usd = x => `$${r2(x).toFixed(2)}`;
const firstLine = t => String(t || '').split('\n')[0].trim();
const nameOf = id => (id ? one('SELECT name FROM users WHERE id = ?', Number(id))?.name || 'someone' : null);

// ---------------------------------------------------------------- the limit and the rule
export const LIMIT_ENV = 'ENGINE_EDITOR_APPROVAL_USD';
export const DEFAULT_LIMIT = 3;
// Read each time, so a test or a restart with a new value needs nothing else. Unset: $3. Anything that is not a positive
// number (0, "off", a typo): off, so a mistake never lets more through.
export function editorLimit() {
  const v = process.env[LIMIT_ENV];
  if (v === undefined || String(v).trim() === '') return DEFAULT_LIMIT;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? r2(n) : 0;
}

export const APPROVERS = ['admin', 'editor'];
export const OWN = 'Approving a spend needs your own password: set it under Account, then log in with it.';
// The rule, for one person and one piece's total. { ok, ask, by, limit, total, why }: `ok` approves and starts now;
// `ask` sends it to Dumitru instead; `why` is the sentence for the page when it is not `ok`.
export function decide(user, via, total) {
  const limit = editorLimit();
  const base = { ok: false, ask: false, by: null, limit, total: r2(total) };
  if (!user) return { ...base, why: 'Log in first.' };
  if (!APPROVERS.includes(user.role)) return { ...base, why: 'Dumitru approves the spend.' };
  if (via !== 'own') return { ...base, why: OWN, own: false };
  if (user.role === 'admin') return { ...base, ok: true, by: 'admin' };
  if (limit > 0 && total <= limit + 1e-9) return { ...base, ok: true, by: 'editor' };
  return { ...base, ask: true, why: limit > 0 ? `This piece comes to about ${usd(total)} in all, over the ${usd(limit)} you approve yourself.` : 'Dumitru approves every spend for now.' };
}

// Whether Alina (an editor, with her own password) could give this step's yes herself: for her Now (lib/next.js).
export function editorMay(kind, ref, step, params = {}) {
  const limit = editorLimit();
  if (!limit) return false;
  try { return priceOf(kind, ref, step, params).total <= limit + 1e-9; } catch { return false; }
}

// The routes' guard, before the own-password check: Dumitru and Alina may reach a paid step; the rule above decides.
export function requireApprover(req, res, next) {
  if (APPROVERS.includes(req.user?.role)) return next();
  res.status(403).send('Only Dumitru or Alina approve a spend.');
}

// ---------------------------------------------------------------- what each step costs
// Each price: { usd: what this click pays, rest: what the piece's later steps add, spent: what it cost already,
// total: all three (the piece's price, against the limit), shown: the price on the step's button, what, button,
// title, href }. It throws, in plain words, when the step cannot be taken now.
const generated = id => {
  const p = production.get(id);
  if (!p || p.kind !== 'generate') throw new Error('Only a production from a shot list is generated.');
  return p;
};
const voiceOf = p => production.estimate(json(p.script, null), { voice: p.voice_id }).voiceUsd || 0;
const pieceTitle = p => `#${p.id} ${firstLine(p.title) || 'Untitled'}`;
const swapOf = id => {
  const s = swap.get(id);
  if (!s) throw new Error('This does not exist.');
  return s;
};
// Every call on a swap that came back, is running, or got no answer (it may have been charged): its real background too.
const swapSpent = s => r2((json(s.calls, []) || []).filter(c => ['done', 'running', 'unknown'].includes(c.outcome)).reduce((a, c) => a + (Number(c.usd) || 0), 0));
const swapTitle = s => `${characters.get(s.character_id)?.name || 'Our character'} in ${s.source_title || (s.media === 'photo' ? 'a photo' : 'a video')}`;
const pictured = id => {
  const p = production.get(id);
  if (!p || !['static', 'carousel'].includes(p.kind)) throw new Error('Pictures are generated for a static or a carousel.');
  return p;
};
const picturesSpent = p => r2(one(`SELECT COALESCE(SUM(usd), 0) AS usd FROM picture_jobs WHERE production_id = ?
  AND (status IN ('queued', 'running', 'done') OR (status = 'error' AND build_id IS NOT NULL))`, p.id).usd);
const countOf = params => Math.max(1, Number(params?.count) || params?.requests?.length || 1);

export const STEPS = {
  production: {
    generate: {
      price(id) {
        const p = generated(id);
        // the same words as production.startGenerate, which checks it again
        if (p.status === 'running') throw new Error('It is already being made.');
        if (p.status === 'done') throw new Error('It is already made. Write the shot list again for a new version.');
        if (p.status === 'pictures') throw new Error('Its pictures are waiting for a yes: make the clips, or redo the pictures.');
        if (p.script_status !== 'done') throw new Error('Write the shot list first.');
        if (production.canPickUp(p)) throw new Error('The video was already paid for: pick it up, at no cost.');
        const plan = production.stepPlan(p);
        return { usd: plan.usd.pictures, rest: plan.usd.clips + voiceOf(p), spent: spend.pieceSpent(p), what: 'the pictures', button: 'Make the pictures', title: pieceTitle(p), href: `/productions/${p.id}#generate` };
      },
      start: (id, userId, params) => ({ done: production.startGenerate(id, userId, { endClip: params.endClip }) }),
    },
    clips: {
      price(id) {
        const p = generated(id);
        if (p.status !== 'pictures') throw new Error(p.status === 'running' ? 'It is already being made.' : 'There are no pictures waiting for a yes: make the pictures first.');
        return { usd: production.stepPlan(p).usd.clips + voiceOf(p), rest: 0, spent: spend.pieceSpent(p), what: 'the clips', button: 'Make the clips', title: pieceTitle(p), href: `/productions/${p.id}#pictures` };
      },
      start: (id, userId) => ({ done: production.approveClips(id, userId) }),
    },
    redo: {
      price(id) {
        const p = generated(id);
        if (p.status !== 'pictures') throw new Error(p.status === 'running' ? 'It is already being made.' : 'There are no pictures waiting for a yes.');
        const plan = production.stepPlan(p, { redo: true });
        return { usd: plan.usd.pictures, rest: plan.usd.clips + voiceOf(p), spent: spend.pieceSpent(p), what: 'new pictures', button: 'Redo the pictures', title: pieceTitle(p), href: `/productions/${p.id}#pictures` };
      },
      start: (id, userId) => ({ done: production.redoPictures(id, userId) }),
    },
  },
  swap: {
    // On the anchor route this click pays the anchor pictures; the video waits for a second yes. The button shows the whole.
    make: {
      price(id) {
        const s = swapOf(id);
        // the same words as swap.make, which checks it again
        if (!['ready', 'refused', 'error'].includes(s.status) || !s.plan) {
          throw new Error({ running: 'It is already being made.', anchor: 'Its anchor picture is waiting for a yes.', done: 'It is made already.', error: 'Write the instructions again first.' }[s.status] || 'It is still being prepared.');
        }
        const est = swap.estimateOf(s);
        const anchors = r2(est.lines.filter(l => l.step === 'anchor').reduce((a, l) => a + l.usd, 0));
        const now = s.route === 'animate' && anchors > 0 ? anchors : est.usd;
        return { usd: now, rest: est.usd - now, shown: est.usd, spent: swapSpent(s), what: s.media === 'photo' ? 'the photo' : 'the video', button: s.status === 'error' ? 'Try again' : 'Make it', title: swapTitle(s), href: `/characters/swaps/${s.id}` };
      },
      start: (id, userId) => ({ done: swap.make(id, userId) }),
    },
    anchor: {
      price(id) {
        const s = swapOf(id);
        if (s.status !== 'anchor') throw new Error('There is no anchor picture waiting for a yes.');
        return { usd: swap.estimateOf(s).usd, rest: 0, spent: swapSpent(s), what: 'the video', button: 'Make the video', title: swapTitle(s), href: `/characters/swaps/${s.id}` };
      },
      start: (id, userId) => ({ done: swap.approveAnchor(id, userId) }),
    },
    'anchor-redo': {
      price(id, params = {}) {
        const s = swapOf(id);
        if (s.status !== 'anchor') throw new Error('There is no anchor picture waiting for a yes.');
        const est = swap.estimateOf(s);
        const single = params.piece !== null && params.piece !== undefined && params.piece !== '';
        return { usd: swap.RATES.image * (single ? 1 : Math.max(1, est.pieces.length)), rest: est.usd, spent: swapSpent(s), what: single ? `a new anchor picture for part ${Number(params.piece) + 1}` : 'a new anchor picture',
          button: 'Redo the anchor picture', title: swapTitle(s), href: `/characters/swaps/${s.id}` };
      },
      start: (id, userId, params) => ({ done: swap.redoAnchor(id, userId, { piece: params.piece ?? null }) }),
    },
    background: {
      price(id) {
        const s = swapOf(id);
        const offer = swap.backgroundOffer(s);
        // the same words as swap.makeBackground, which checks it again
        if (swap.backgroundOf(s).status === 'running') throw new Error('The real background is being made already.');
        if (!offer.offered) throw new Error(offer.reason || (offer.checking ? 'The camera is still being checked: try again in a moment.' : 'The real background is for a finished video.'));
        return { usd: offer.estimate.usd, rest: 0, spent: swapSpent(s), what: 'the real background', button: 'Keep the real background', title: swapTitle(s), href: `/characters/swaps/${s.id}#real-background-card` };
      },
      start: (id, userId) => ({ done: swap.makeBackground(id, userId) }),
    },
  },
  pictures: {
    // `params`: { count } for a price, { requests } (lib/pictures.js start) for a request Dumitru approves later.
    pictures: {
      price(id, params = {}) {
        const p = pictured(id);
        if (params.requests) pictures.check(p.id, params.requests);
        const n = countOf(params);
        return { usd: n * pictures.rate(), rest: 0, spent: picturesSpent(p), what: n === 1 ? 'the picture' : `${n} pictures`, button: n === 1 ? 'Generate the picture' : `Generate ${n} pictures`,
          title: pieceTitle(p), href: `/productions/${p.id}` };
      },
      start: async (id, userId, params) => ({ done: (await pictures.start(id, params.requests || [], { userId })).done }),
    },
  },
};

export function priceOf(kind, ref, step, params = {}) {
  const s = STEPS[kind]?.[step];
  if (!s) throw new Error('There is no such paid step.');
  const p = s.price(Number(ref), params);
  const now = r2(p.usd);
  const rest = r2(p.rest);
  const spent = r2(p.spent);
  return { ...p, usd: now, rest, spent, total: r2(spent + now + rest), shown: r2(p.shown ?? now) };
}

// ---------------------------------------------------------------- requests to Dumitru
const REQ = `SELECT r.*, u.name AS asked_name FROM spend_requests r LEFT JOIN users u ON u.id = r.asked_by`;
export const requestOf = (kind, ref) => one(`${REQ} WHERE r.kind = ? AND r.ref = ? AND r.status = 'open' ORDER BY r.id DESC LIMIT 1`, kind, Number(ref)) || null;
// The last request for a piece that Dumitru said no to, while nothing newer was asked: the page says so.
export function declinedOf(kind, ref) {
  const r = one(`${REQ} WHERE r.kind = ? AND r.ref = ? ORDER BY r.id DESC LIMIT 1`, kind, Number(ref));
  return r?.status === 'declined' ? r : null;
}
function close(id, status, userId) {
  return Number(run(`UPDATE spend_requests SET status = ?, closed_by = ?, closed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'open'`, status, userId, Number(id)).changes);
}

// "Send to Dumitru": who, when, the price. A piece has one open request; asking again brings it up to date.
export function ask(userId, kind, ref, step, params, price) {
  const open = requestOf(kind, ref);
  const args = [step, JSON.stringify(params || {}), price.shown, price.total, userId];
  if (open) {
    run(`UPDATE spend_requests SET step = ?, params = ?, usd = ?, total_usd = ?, asked_by = ?, asked_at = CURRENT_TIMESTAMP WHERE id = ?`, ...args, open.id);
    return requestOf(kind, ref);
  }
  run(`INSERT INTO spend_requests (step, params, usd, total_usd, asked_by, kind, ref) VALUES (?, ?, ?, ?, ?, ?, ?)`, ...args, kind, Number(ref));
  return requestOf(kind, ref);
}

// The open requests, for Dumitru's Now, each with today's price. One whose step cannot be taken any more (the piece was
// made, rewritten or deleted) is closed here as stale.
export function openRequests() {
  const out = [];
  for (const r of all(`${REQ} WHERE r.status = 'open' ORDER BY r.id`)) {
    let price;
    try { price = priceOf(r.kind, r.ref, r.step, json(r.params, {}) || {}); } catch { close(r.id, 'stale', null); continue; }
    out.push({ id: r.id, kind: r.kind, ref: r.ref, step: r.step, asked: r.asked_name || 'Someone', askedBy: r.asked_by, askedAt: r.asked_at, askedUsd: r.usd, ...price });
  }
  return out;
}

// Dumitru's yes on the card: the request is taken first, so a second click (or a second tab) finds it approved and pays
// nothing; if the step cannot start, the request is open again and the reason is said.
export async function approveRequest(id, req) {
  const r = one('SELECT * FROM spend_requests WHERE id = ?', Number(id));
  if (!r) throw new Error('This request does not exist.');
  if (!close(r.id, 'approved', req.user.id)) throw new Error(r.status === 'approved' ? 'It is approved already.' : 'This request is closed.');
  try {
    return { ...(await act(req, r.kind, r.ref, r.step, json(r.params, {}) || {}, { request: r })), request: r };
  } catch (e) {
    run(`UPDATE spend_requests SET status = 'open', closed_by = NULL, closed_at = NULL WHERE id = ?`, r.id);
    throw e;
  }
}

// Withdrawn by whoever asked, or "Not now" from Dumitru.
export function closeRequest(id, user) {
  const r = one('SELECT * FROM spend_requests WHERE id = ?', Number(id));
  if (!r || r.status !== 'open') throw new Error('This request is closed already.');
  if (user.role !== 'admin' && r.asked_by !== user.id) throw new Error('Only Dumitru or whoever asked can close it.');
  close(r.id, user.role === 'admin' && r.asked_by !== user.id ? 'declined' : 'withdrawn', user.id);
  return r;
}

// ---------------------------------------------------------------- the route side
// One paid step from a route, after its own checks (the tick): the price, the rule, then either the request to Dumitru
// (`ask`) or the step itself, recorded with who approved it. { done } is the step's work, for spawn(); { asked } the request.
export async function act(req, kind, ref, step, params = {}, { ask: asking = false, request = null } = {}) {
  const price = priceOf(kind, ref, step, params);
  const d = decide(req.user, req.session?.via, price.total);
  if (asking) {
    if (d.ok) throw new Error(d.by === 'admin' ? 'You approve spends yourself: tick the box and make it.' : `You can approve this yourself: the piece comes to about ${usd(price.total)} in all, within your ${usd(d.limit)}.`);
    if (!d.ask) throw new Error(d.why);
    return { asked: ask(req.user.id, kind, ref, step, params, price), price };
  }
  if (!d.ok) throw new Error(d.why);
  const open = request || requestOf(kind, ref);
  const started = await STEPS[kind][step].start(Number(ref), req.user.id, params);
  run(`INSERT INTO spend_approvals (kind, ref, step, usd, total_usd, approved_by, asked_by, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    kind, Number(ref), step, price.usd, price.total, req.user.id, open?.asked_by ?? null, open?.id ?? null);
  // Started from the piece's own page while a request waited: the request is answered too.
  if (open && !request) close(open.id, 'approved', req.user.id);
  return { done: started.done, price, decision: d };
}

// ---------------------------------------------------------------- who approved what
const LEDGER = `SELECT a.*, u.name AS approved_name, k.name AS asked_name FROM spend_approvals a
  LEFT JOIN users u ON u.id = a.approved_by LEFT JOIN users k ON k.id = a.asked_by`;
const WHAT = { generate: 'the pictures', clips: 'the clips', redo: 'new pictures', make: 'making it', anchor: 'the video', 'anchor-redo': 'a new anchor picture', background: 'the real background', pictures: 'pictures' };
export const historyOf = (kind, ref) => all(`${LEDGER} WHERE a.kind = ? AND a.ref = ? ORDER BY a.id`, kind, Number(ref));
// "Approved by Alina · $0.28 (the pictures), 15 Oct, 14:02; by Dumitru · $0.90 (the clips), asked by Alina, …"
export function historyLine(kind, ref) {
  const rows = historyOf(kind, ref);
  if (!rows.length) return '';
  return html`<span class="approved-by">${rows.map((a, k) => html`${k ? '; by ' : 'Approved by '}${a.approved_name || 'someone'} · ${usd(a.usd)} (${WHAT[a.step] || a.step})${a.asked_name && a.asked_by !== a.approved_by ? `, asked by ${a.asked_name}` : ''}, ${localTime(a.approved_at)}`)}.</span>`;
}

const THIS_MONTH = "approved_at >= datetime('now', 'start of month')";
// This month's approvals, newest first, with who approved and who asked, and the sum for each person. `since` is when
// approvals were first recorded (15 Oct 2026): before that only Dumitru could approve.
export function month() {
  const rows = all(`${LEDGER} WHERE a.${THIS_MONTH} ORDER BY a.id DESC`);
  const by = all(`SELECT a.approved_by AS id, u.name, ROUND(SUM(a.usd), 2) AS usd, COUNT(*) AS steps FROM spend_approvals a
    LEFT JOIN users u ON u.id = a.approved_by WHERE a.${THIS_MONTH} GROUP BY a.approved_by ORDER BY u.id`);
  const since = one('SELECT MIN(approved_at) AS t FROM spend_approvals').t;
  const started = one("SELECT datetime('now', 'start of month') AS t").t;
  return { rows: rows.map(a => ({ ...a, title: titleOf(a.kind, a.ref), what: WHAT[a.step] || a.step })), by, since: since && since > started ? since : null };
}
// The piece's name in a list, even when the step cannot be taken any more.
function titleOf(kind, ref) {
  if (kind === 'swap') { const s = swap.get(ref); return { text: s ? swapTitle(s) : `Swap #${ref}`, href: `/characters/swaps/${ref}` }; }
  const p = production.get(ref);
  return { text: p ? pieceTitle(p) : `#${ref}`, href: `/productions/${ref}` };
}
// What one person approved this month, for "Alina approved $2.20" lines.
export const approvedBy = userId => one(`SELECT ROUND(COALESCE(SUM(usd), 0), 2) AS usd, COUNT(*) AS steps FROM spend_approvals WHERE approved_by = ? AND ${THIS_MONTH}`, Number(userId));

// ---------------------------------------------------------------- the page side
// Everything a page needs for one paid step: { price, decision, request, declined, error }. `error` is the plain reason
// when the step cannot be taken now (the page then shows its own state, not the yes).
export function gate(req, kind, ref, step, params = {}) {
  let price = null;
  let error = null;
  try { price = priceOf(kind, ref, step, params); } catch (e) { error = e.message; }
  const decision = decide(req.user, req.session?.via, price?.total ?? 0);
  return { kind, ref: Number(ref), step, params, price, decision, error, request: requestOf(kind, ref), declined: declinedOf(kind, ref), me: req.user?.id ?? null, admin: req.user?.role === 'admin' };
}

const hidden = fields => Object.entries(fields || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
  .map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`);
// The line under an approve form: for Alina, that it fits her limit; for Dumitru, that Alina asked for it.
export function besideYes(g) {
  if (g.request && g.admin) return html`<p class="small muted">${g.request.asked_name || 'Someone'} asked for this, ${localTime(g.request.asked_at)}: about ${usd(g.request.usd)}.</p>`;
  if (g.decision.by === 'editor') return html`<p class="small muted">Within your ${usd(g.decision.limit)}: this piece comes to about ${usd(g.decision.total)} in all.</p>`;
  return '';
}
// When the yes is not this person's: "Waiting for Dumitru · $X" (with Withdraw for whoever asked), "Send to Dumitru · $X",
// or the reason (the own password, the role). `action`, `fields` and `extra` (visible fields, e.g. the end clip's box)
// make the request: the same route as the yes, with ask=1 and no tick. `primary` when it is the page's main action.
export function notYours(g, { action, fields = {}, extra = '', primary = false, cls = 'stack' } = {}) {
  const r = g.request;
  if (r) {
    return html`<div class="${cls}"><p class="row">${chip('warn', 'Waiting for Dumitru')}<span class="small">${usd(r.usd)} · asked by ${r.asked_by === g.me ? 'you' : r.asked_name}, ${localTime(r.asked_at)}</span></p>
      ${r.asked_by === g.me ? html`<form method="post" action="/approvals/${r.id}/close"><button class="quiet">Withdraw the request</button></form>` : ''}</div>`;
  }
  const d = g.decision;
  if (d.ask && g.price) {
    const no = g.declined ? html`<p class="small muted">Dumitru said not now, ${localTime(g.declined.closed_at)}. You can ask again.</p>` : '';
    return html`<form method="post" action="${action}" class="${cls}">${hidden(fields)}<input type="hidden" name="ask" value="1">
      ${no}${extra}<p class="small">${d.why} Dumitru approves it from his Now.</p>
      <button class="${primary ? 'primary' : ''}">Send to Dumitru · ${usd(g.price.shown)}</button></form>`;
  }
  if (d.own === false) return html`<p class="small muted">Approving a spend needs your own password: <a href="/account">set it</a>, then log in with it.</p>`;
  return html`<p class="small muted">${d.why}</p>`;
}

// Dumitru's card on Now (lib/next.js needsYou, routes/core.js): the yes on the card, with the tick and the price.
export function cardYes(ask, { own = true } = {}) {
  if (!own) return html`<p class="small muted">Approving needs your own password: <a href="/account">set it</a>, then log in with it.</p>`;
  return html`<div class="row ask-yes"><form method="post" action="/approvals/${ask.id}/approve" class="row">
      <label class="check"><input type="checkbox" name="confirm" value="1" required> I approve about ${usd(ask.shown)}</label>
      <button>${ask.button} · ${usd(ask.shown)}</button></form>
    <form method="post" action="/approvals/${ask.id}/close"><button class="quiet">Not now</button></form></div>`;
}

// Who gives the yes, in a few words, for the pages that explain it ("Alina approves up to $3 a piece, Dumitru the rest").
export function whoApproves() {
  const limit = editorLimit();
  const admin = one(`SELECT name FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`)?.name || 'Dumitru';
  const editors = all(`SELECT name FROM users WHERE role = 'editor' ORDER BY id`).map(u => u.name);
  return limit > 0 && editors.length ? `${editors.join(' or ')} approves up to ${usd(limit)} a piece, ${admin} the rest` : `${admin} approves it`;
}
// Where a request's piece is, for a way back.
export function hrefOf(r) {
  try { return priceOf(r.kind, r.ref, r.step, json(r.params, {}) || {}).href; } catch { return titleOf(r.kind, r.ref).href; }
}

// The quiet line on Now: the month's spend and what Alina approved of it, for both of them.
export function monthLine(user, { spent, cap }) {
  const editors = all(`SELECT u.id, u.name FROM users u WHERE u.role = 'editor' ORDER BY u.id`);
  const parts = editors.map(u => {
    const a = approvedBy(u.id);
    return a.steps ? `${u.id === user?.id ? 'you' : u.name} approved ${usd(a.usd)}` : null;
  }).filter(Boolean);
  return html`<a href="/productions#month">This month: ${usd(spent)} of ${usd(cap)}${parts.length ? ` · ${parts.join(', ')}` : ''}</a>`;
}

