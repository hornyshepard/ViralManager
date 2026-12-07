// Ideas (Option B, 8 Oct 2026): one idea is one save and everything made from it, the plan, the pieces, the ads and
// the results. The old "Content units" (routes/units.js, /units/:id) stay as they are; this file only reads.
// - list(): every save in use, with a poster, one state chip and where it came from (the Ideas page);
// - idea(): one save on its page: the path (Saved · Planned · Made · Posted · Results), the plans, the pieces, the
//   results, and the one next step, read from the data.
// One number per thing, shared with the page it links to: "ready" is posted.toPost()'s set (done, not posted), "to
// approve" is batch.readyDrafts() plus pictures that wait for a yes, a plan "needs footage" as on Now (next.openPlans).
import { one, all, json } from './db.js';
import { B } from './brand-context.js';
import * as production from './production.js';
import * as batch from './batch.js';
import * as posted from './posted.js';
import * as ads from './ads.js';
import * as social from './social-accounts.js';
import * as plans from './account-plans.js';
import { deepOf, ROUTE_LABEL } from './adapt.js';
import { pictureFile } from './videopack.js';
import { openPlans, isPosted, at } from './next.js';
import { BRANDING } from './claude.js';
import { look as lookNamed, pieceLook } from './text-looks.js';
import * as remix from './remix.js';
import * as originality from './originality.js';

// The one-line ways to adapt a save that the analysis writes are "spins" (vetto-brand, 8 Oct 2026; review of B, #7):
// "Idea" is only the place, a save and everything made from it.
export const ONE_LINER = { one: 'spin', many: 'spins' };
// A save with nothing planned or made is "older" after this many days: it folds under the active ones.
export const OLDER_DAYS = 7;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const firstLine = t => String(t || '').split('\n')[0].trim();
const day = s => (at(s) ? new Date(at(s)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const PLATFORM = { instagram: 'Instagram', web: 'Web', tiktok: 'TikTok' };

// The stages, in the order of the filter. A save has exactly one: what it waits on, closest to a post first.
export const STAGES = {
  ready: 'Ready', making: 'Making', approve: 'To approve', footage: 'Needs footage', failed: 'Failed', fix: 'Needs a fix',
  posted: 'Posted', plan: 'Planned', new: 'New',
};
export const FILTERS = [['active', 'Active'], ['footage', 'Needs footage'], ['approve', 'To approve'], ['ready', 'Ready'], ['posted', 'Posted']];

// A save's poster: the middle frame of its contact sheet (lib/videopack.js: a 4x3 grid of 240x426 cells, 4 px apart),
// cropped in CSS; a photo post's sheet is its first slide, shown whole. An ads-library save shows its picture.
export function posterOf(i, pack = json(i?.pack, null)) {
  if (pack && !pack.failed && pack.sheets?.hook) {
    return { src: `/radar/${pack.from_item || i.id}/media/${pack.sheets.hook}`, cell: !['photo', 'slides'].includes(pack.kind) };
  }
  const pic = pictureFile(i.id);
  return pic ? { src: `/radar/${i.id}/media/${pic}`, cell: false } : null;
}

export const titleOf = (i, a = json(i?.analysis, null) || {}) => firstLine(a.format_name) || firstLine(i.title) || i.author_name || `Save #${i.id}`;
export const sourceOf = i => i.source?.startsWith('trend:') ? `Trend radar · ${day(i.created_at)}` : [i.author_name, i.signal === 'library' ? 'Ads library' : PLATFORM[i.platform] || 'TikTok', day(i.created_at)].filter(Boolean).join(' · ');

// A piece rendering now (or its shot list being written): "Making" is only ever this (review of B, #19).
const rendering = p => ['running', 'writing'].includes(p.status) || p.script_status === 'pending';
const replaced = (p, ps) => ps.some(q => q.id > p.id && q.status === 'done' && q.kind === p.kind && (q.adaptation ?? null) === (p.adaptation ?? null));

// What the whole page needs once: the saves, their pieces, the posts made by hand, the drafts that can be approved.
function load() {
  const items = all(`SELECT * FROM radar_items WHERE brand_id = ? AND status != 'archived' ORDER BY id DESC`, B());
  const prods = all('SELECT * FROM productions WHERE brand_id = ? AND radar_item_id IS NOT NULL ORDER BY id', B());
  const marked = new Set(all('SELECT DISTINCT production_id AS id FROM manual_posts WHERE brand_id = ?', B()).map(r => r.id));
  const approvable = new Set(batch.readyDrafts().map(p => p.id));
  const open = Map.groupBy(openPlans(items, prods, a => deepOf(a)), x => x.save.id);
  // Each save's newest set of remixes (lib/remix.js): every new save gets one by itself.
  const remixes = new Map(all(`SELECT s.radar_item_id AS id, s.status, s.remixes FROM remix_sets s
    WHERE s.brand_id = ? AND s.id = (SELECT MAX(x.id) FROM remix_sets x WHERE x.radar_item_id = s.radar_item_id AND x.brand_id = s.brand_id)`, B()).map(r => [r.id, { status: r.status, n: (json(r.remixes, []) || []).length }]));
  return { items, bySave: Map.groupBy(prods, p => p.radar_item_id), marked, approvable, open, remixes, auto: remix.autoOn() };
}
// A new save whose 3 remixes come by themselves once it is read (lib/remix.js auto): being read, or just read. Not a
// save whose analysis stopped or waits for a recording (that is its next step), nor the second copy of a video.
export const remixesComing = (i, on = remix.autoOn()) => on && Number(i?.auto_remix) === 1 && !i.duplicate_of && ['pending', 'done'].includes(i.analysis_status);

// One save's counts and stage.
function stateOf(i, ctx) {
  const a = json(i.analysis, null) || {};
  const ps = ctx.bySave.get(i.id) || [];
  const done = ps.filter(p => p.status === 'done');
  const ready = done.filter(p => !isPosted(p, ctx.marked));
  const postedN = done.length - ready.length;
  const approve = ps.filter(p => p.status === 'pictures' || ctx.approvable.has(p.id));
  const open = ctx.open.get(i.id) || [];
  const deep = deepOf(a).length;
  const oneLiners = (a.adaptations || []).filter(x => !x?.deep).length;
  const failed = ps.filter(p => p.status === 'error' && !replaced(p, ps));
  const fix = ps.filter(p => p.kind === 'generate' && p.status === 'draft' && (p.script_status === 'error'
    || (p.script_status === 'done' && !ctx.approvable.has(p.id))));
  const rx = i.signal === 'study' ? null : ctx.remixes.get(i.id) || null;
  const c = { pieces: ps.length, ready: ready.length, posted: postedN, approve: approve.length, deep, oneLiners,
    open: open.length, footage: open.filter(x => x.material).length, failed: failed.length, fix: fix.length,
    remix: rx?.status || (remixesComing(i, ctx.auto) ? 'coming' : null) };
  const key = c.ready ? 'ready' : ps.some(rendering) ? 'making' : c.approve ? 'approve' : c.footage ? 'footage'
    : c.failed ? 'failed' : c.fix ? 'fix' : c.posted ? 'posted' : c.open || deep || ps.length ? 'plan' : 'new';
  // Not planned yet: where its remixes are (read, written, ready to pick, stopped), else its spins.
  const fresh = i.analysis_status === 'pending' ? 'Reading it' : c.remix === 'pending' || c.remix === 'coming' ? 'Remixing'
    : c.remix === 'done' && rx.n ? plural(rx.n, 'remix', 'remixes') : c.remix === 'error' ? 'Remixes stopped'
    : oneLiners ? plural(oneLiners, ONE_LINER.one, ONE_LINER.many) : 'New';
  const label = key === 'ready' ? `${c.ready} ready` : key === 'plan' && (c.open || deep) ? plural(c.open || deep, 'plan')
    : key === 'new' ? fresh : STAGES[key];
  const tone = { ready: 'ok', posted: 'ok', approve: 'warn', footage: 'warn', fix: 'warn', failed: 'bad' }[key] || (key === 'new' && fresh === 'Remixes stopped' ? 'bad' : '');
  // The last thing that happened to it: the save, a piece, a plan.
  const last = Math.max(at(i.created_at), ...ps.map(p => Math.max(at(p.created_at), at(p.finished_at))), ...open.map(x => x.at));
  const older = key === 'new' && Date.now() - at(i.created_at) > OLDER_DAYS * 86400000;
  return { key, label, tone, counts: c, last, older };
}

// The Ideas page: every save with something on it beyond the save (remixes, coming or written, a spin, a plan, a
// piece), newest activity first. A save with nothing yet stays in the Radar, where it is adapted; an account study
// shows once a piece is made.
export function list() {
  const ctx = load();
  return ctx.items.map(i => ({ i, s: stateOf(i, ctx) }))
    .filter(({ i, s }) => s.counts.pieces || (i.signal !== 'study' && (s.counts.deep || s.counts.open || s.counts.oneLiners || s.counts.remix)))
    .map(({ i, s }) => ({ id: i.id, title: titleOf(i), source: sourceOf(i), poster: posterOf(i), ...s }))
    .sort((x, y) => y.last - x.last || y.id - x.id);
}

// The counts on the filter, from the same list the grid shows, so a chip and its filter always agree.
export function filterCounts(rows) {
  const active = rows.filter(r => !r.older);
  return Object.fromEntries(FILTERS.map(([k]) => [k, k === 'active' ? active.length : rows.filter(r => r.key === k).length]));
}
export const shown = (rows, filter) => (filter === 'active' ? rows.filter(r => !r.older) : rows.filter(r => r.key === filter));

// A piece's picture for a thumbnail: its video (with the song first) or its first image, as indexes into its outputs.
export function mediaOf(p) {
  const out = json(p?.outputs, []);
  const k = f => { const n = out.findIndex(f); return n >= 0 ? n : null; };
  return { id: p.id, video: k(o => o.kind === 'video' && o.song) ?? k(o => o.kind === 'video'), image: k(o => o.kind === 'image') };
}

// ---------------------------------------------------------------- one idea
const SHORT_BRANDING = { human: 'Human', light: 'Light', branded: 'Branded' };
// "TikTok Classic · Human · 7 s": how a piece looks and how long it is, read from the piece (review of B, #12).
export function settingsOf(p) {
  const out = json(p.outputs, []);
  const len = p.kind === 'carousel' ? plural(out.filter(o => o.slide).length || (json(p.slides, []) || []).length, 'slide')
    : p.kind === 'static' ? 'Static' : Number(p.duration) > 0 ? `${Math.round(Number(p.duration))} s` : '';
  const brand = SHORT_BRANDING[production.brandingOf(p)] || '';
  return [p.kind === 'carousel' || p.kind === 'static' ? '' : lookNamed(pieceLook(p)).label, brand, len].filter(Boolean).join(' · ');
}

// A piece's chip, in the glossary's words.
export function pieceState(p, { ready, posted: wasPosted, approvable, redone = null }) {
  if (wasPosted) return { label: 'Posted', tone: 'ok' };
  if (ready) return { label: p.publish_id ? 'In TikTok drafts' : 'Ready', tone: 'ok' };
  if (p.status === 'pictures') return { label: 'Pictures to approve', tone: 'warn' };
  if (rendering(p)) return { label: 'Making', tone: '' };
  if (approvable) return { label: `To approve · $${batch.costOf(p).toFixed(2)}`, tone: 'warn' };
  if (p.status === 'error') return redone ? { label: `Redone as #${redone}`, tone: '' } : { label: 'Failed', tone: 'bad' };
  if (p.status === 'draft') return { label: p.script_status === 'error' ? 'Needs a fix' : 'Not made yet', tone: p.script_status === 'error' ? 'warn' : '' };
  return { label: p.status, tone: '' };
}

// The steps, in words. The step it is on is named by what happens there ("To post"), never shown as done (review #8).
const STEPS = [['saved', 'Saved', 'Save'], ['planned', 'Planned', 'To plan'], ['made', 'Made', 'To make'], ['posted', 'Posted', 'To post'], ['results', 'Results', 'To measure']];
export function pathOf(c, hasNumbers) {
  const done = { saved: true, planned: c.deep > 0 || c.open > 0 || c.pieces > 0, made: c.ready + c.posted > 0, posted: c.posted > 0, results: hasNumbers };
  const now = STEPS.findIndex(([k]) => !done[k]);
  return STEPS.map(([k, doneLabel, nowLabel], n) => ({ key: k, label: n === now ? nowLabel : doneLabel, state: done[k] ? 'done' : n === now ? 'now' : 'later' }));
}

// The accounts to make a piece for, each with today's pace: posted today, waiting in To post, still short. The one
// shortest today is suggested (the decision of 8 Oct: the account is chosen at "Make it"); else the person's last one.
export function accountsToday(userId = null) {
  const list = social.list();
  if (!list.length) return [];
  const today = posted.postedTodayBy();
  const waiting = new Map();
  for (const x of posted.toPost()) if (x.account) waiting.set(x.account.id, (waiting.get(x.account.id) || 0) + 1);
  const rows = list.map(a => {
    const target = Number(a.daily_target) || 0;
    const t = today.get(a.id) || 0;
    const w = waiting.get(a.id) || 0;
    return { account: a, target, today: t, waiting: w, short: Math.max(0, target - t - w), starts: plans.settingsLine(plans.startsFrom(a.id)) };
  });
  const most = Math.max(...rows.map(r => r.short));
  const last = userId ? all('SELECT account_id id FROM productions WHERE brand_id = ? AND created_by = ? AND account_id IS NOT NULL ORDER BY id DESC LIMIT 1', B(), userId)[0]?.id : null;
  const pick = most > 0 ? rows.find(r => r.short === most) : rows.find(r => r.account.id === last) || null;
  return rows.map(r => ({ ...r, suggested: r === pick }));
}

// The plans of a save: the ones saved (adapt.deepOf) and the last one in the chat while it is not saved. Each says how
// it is made, what it needs, what was made from it, and the chat message that makes it for free when it is built on
// the original video (POST /radar/:id/chat/:mid/make, with the account).
function plansOf(i, a, ps, open) {
  const msgs = all(`SELECT id, saved_as, plan, created_at FROM adapt_messages WHERE radar_item_id = ? AND brand_id = ? AND role = 'assistant' AND plan IS NOT NULL ORDER BY id`, i.id, B());
  const savedMsg = new Map(msgs.filter(m => m.saved_as !== null).map(m => [m.saved_as, m.id]));
  const out = deepOf(a).map(({ x, n }) => {
    const o = open.find(p => p.saved && p.n === n);
    return { key: `a${n}`, n, title: firstLine(x.title) || `Plan ${n + 1}`, route: x.route || '', how: ROUTE_LABEL[x.route] || '', goal: x.funnel || '',
      open: Boolean(o), material: Boolean(o?.material), what: o?.what || '', made: ps.filter(p => p.adaptation === n),
      mid: x.route === 'original' ? savedMsg.get(n) ?? null : null, href: `/radar/${i.id}#adaptation-${n + 1}`, x };
  });
  const chat = open.find(p => !p.saved);
  if (chat) {
    const m = msgs.findLast(x => x.saved_as === null);
    const x = json(m?.plan, null) || {};
    out.push({ key: `m${m?.id}`, n: null, title: chat.title, route: chat.route, how: ROUTE_LABEL[chat.route] || '', goal: x.funnel || '', open: true,
      material: chat.material, what: chat.what, made: [], mid: chat.route === 'original' ? m?.id ?? null : null, href: chat.href, unsaved: true, x });
  }
  return out;
}

export function idea(id) {
  const ctx = load();
  const i = ctx.items.find(x => x.id === Number(id));
  if (!i) return null;
  const a = json(i.analysis, null) || {};
  const state = stateOf(i, ctx);
  const u = ads.unit(i.id);
  const ps = ctx.bySave.get(i.id) || [];
  const pieces = u.pieces.map(x => {
    const done = x.p.status === 'done';
    const wasPosted = done && isPosted(x.p, ctx.marked);
    const numbers = wasPosted ? posted.latest(x.id) || posted.latest(x.id, 'instagram') : null;
    return { ...x, account: social.pieceAccount(x.p), settings: settingsOf(x.p), posted: wasPosted, ready: done && !wasPosted, numbers,
      state: pieceState(x.p, { ready: done && !wasPosted, posted: wasPosted, approvable: ctx.approvable.has(x.id),
        redone: x.p.status === 'error' ? ps.find(q => q.id > x.id && q.status === 'done' && q.kind === x.p.kind && (q.adaptation ?? null) === (x.p.adaptation ?? null))?.id ?? null : null }) };
  }).sort((x, y) => Number(y.ready) - Number(x.ready) || y.id - x.id);
  // Pieces of one plan often share a title and differ only in its end ("… (single graphic, M1 reaction)"). Cut to two
  // lines, they would all read the same (review of B, #15): the part in brackets goes on its own line.
  const base = t => /^(.*?)\s*\(([^()]+)\)\s*$/.exec(firstLine(t));
  for (const x of pieces) {
    const m = base(x.title);
    if (m && pieces.some(y => y !== x && base(y.title)?.[1] === m[1])) Object.assign(x, { shortTitle: m[1], variantOf: m[2] });
  }
  const planList = plansOf(i, a, ps, ctx.open.get(i.id) || []);
  const results = pieces.filter(x => x.posted);
  const hasNumbers = results.some(x => x.numbers);
  const adSets = one(`SELECT COUNT(*) n FROM ad_suggestions WHERE radar_item_id = ? AND brand_id = ? AND status = 'done'`, i.id, B()).n;
  // The remixes (lib/remix.js): the newest set on the Plan tab, the earlier ones folded under it.
  const remixSets = remix.sets(i.id);
  // How original each one is (lib/originality.js, free): the trend's format, each plan, each remix.
  const octx = originality.context();
  const format = originality.formatCrowd(i, octx);
  for (const p of planList) p.fresh = originality.checkPlan(p.x, i, format);
  const remixChecks = new Map(remixSets.flatMap(s => s.remixes.map((x, k) => [`${s.id}-${k}`, originality.checkRemix(x, i, octx, format)])));
  return { i, a, pack: json(i.pack, null), title: titleOf(i, a), source: sourceOf(i), poster: posterOf(i), ...state,
    pieces, plans: planList, results, hasNumbers, adSets, oneLiners: state.counts.oneLiners, path: pathOf(state.counts, hasNumbers),
    remix: remixSets[0] || null, remixSets, fresh: { format, remix: remixChecks } };
}

// The one next step on an idea's page, from the data, closest to a post first. { label, why, href | make, button }.
// Approving a spend and the pictures' yes are Dumitru's (admin); the others see who has it.
export function nextFor(d, { admin = true } = {}) {
  const ready = d.pieces.filter(x => x.ready);
  if (ready.length) {
    const x = ready[0];
    return { label: `Post #${x.id}${ready.length > 1 ? ` and ${ready.length - 1} more` : ''}`, why: `${firstLine(x.title)}${x.account ? `, for ${x.account.name}` : ''}. It is in the queue.`,
      href: '/to-post', button: 'Open the queue' };
  }
  const pics = d.pieces.find(x => x.p.status === 'pictures');
  if (pics && admin) return { label: `Look at the pictures of #${pics.id}`, why: 'The clips are paid only after your yes.', href: `/productions/${pics.id}#pictures`, button: 'Look' };
  const making = d.pieces.find(x => rendering(x.p));
  if (making) return { label: `#${making.id} is being made`, why: 'It shows here when it is done. Nothing to do.', href: `/productions/${making.id}`, button: 'Open it', quiet: true };
  const approve = d.pieces.find(x => x.state.label.startsWith('To approve'));
  if (approve) {
    return admin ? { label: `Approve #${approve.id}`, why: `${firstLine(approve.title)}. ${approve.state.label.split(' · ')[1]} once you approve; nothing is spent before.`, href: `/productions/${approve.id}`, button: 'Review' }
      : { label: `#${approve.id} waits for an approver`, why: 'It costs money, so the owner or an approver approves it. Nothing to do here.', href: `/productions/${approve.id}`, button: 'Open it', quiet: true };
  }
  const toMake = d.plans.find(p => p.open && !p.material);
  if (toMake) {
    return toMake.mid ? { label: `Make “${toMake.title}”`, why: 'From the original video, with our words. Free, made on the laptop.', make: toMake, button: 'Make it' }
      : { label: `Make “${toMake.title}”`, why: `${toMake.how ? `${toMake.how[0].toUpperCase()}${toMake.how.slice(1)}. ` : ''}Its page has the ways to make it.`, href: toMake.href, button: 'Open the plan' };
  }
  const footage = d.plans.find(p => p.open && p.material);
  if (footage) return { label: `Film or send for “${footage.title}”`, why: footage.what, href: footage.href, button: 'Upload' };
  const failed = d.pieces.find(x => x.state.tone === 'bad' || x.state.label === 'Needs a fix');
  if (failed) return { label: `Fix #${failed.id}`, why: `${firstLine(failed.title)}: ${failed.state.label.toLowerCase()}.`, href: `/productions/${failed.id}`, button: 'Fix' };
  const best = d.results.filter(x => x.numbers).sort((x, y) => (y.numbers.views || 0) - (x.numbers.views || 0))[0];
  if (best) {
    const plan = d.plans.find(p => p.n !== null && p.n === best.p.adaptation);
    return { label: 'Make another like this', why: `#${best.id} did best here: ${posted.metricsText(best.numbers)}. Same recipe, one thing changes.`,
      ...(plan?.mid ? { make: plan } : { href: plan?.href || `/radar/${d.i.id}#chat` }), button: 'Make another' };
  }
  if (d.i.analysis_status === 'pending') {
    return { label: 'Vetto is reading the video', why: remixesComing(d.i) ? 'About a minute. Then it writes 3 remixes by itself.' : 'It takes about a minute. The page shows it when it is done.',
      href: `/radar/${d.i.id}`, button: 'Open the save', quiet: true };
  }
  if (['error', 'waiting'].includes(d.i.analysis_status)) {
    return { label: d.i.analysis_status === 'waiting' ? 'Add a screen recording' : 'Read it again', why: d.i.analysis_status === 'waiting' ? 'The video did not download. A screen recording works.' : 'The analysis stopped.', href: `/radar/${d.i.id}`, button: 'Open the save' };
  }
  if (d.counts.posted) return { label: 'Add its numbers', why: 'Views and vouchers, per account, in the evening.', href: '/to-post/tonight', button: 'Add numbers' };
  // The plan being written, or stopped: never a silent wait.
  if (d.i.chat_status === 'pending') return { label: 'Vetto is writing the plan', why: 'It shows on the Plan tab in about a minute. Nothing to do.', href: `/ideas/${d.i.id}?tab=plan`, button: 'Open the plans', quiet: true };
  if (d.i.chat_status === 'error') return { label: 'The plan stopped', why: d.i.chat_error || 'Claude did not answer.', href: `/radar/${d.i.id}#chat`, button: 'Ask again' };
  // Not planned yet: three remixes first, so nothing is adapted 1:1 (lib/remix.js); a new save gets them by itself.
  // An account study is read for its format only, so it keeps the parts.
  const s = d.remix;
  const usd = `about $${remix.REMIX_USD.toFixed(2)}`;
  if (d.i.signal !== 'study' && d.a.format_name !== undefined) {
    if (s?.status === 'pending') return { label: 'Vetto is writing 3 remixes', why: 'About half a minute. Then pick one: its plan comes when you Use it.', href: `/ideas/${d.i.id}?tab=plan#remix`, button: 'Open them', quiet: true };
    if (s?.status === 'done' && s.remixes.length) {
      return { label: s.remixes.length === 1 ? 'Use the remix' : `Pick one of ${s.remixes.length} remixes`, why: 'Each keeps the trend and makes it ours another way. Use one, and Vetto writes its plan.',
        href: `/ideas/${d.i.id}?tab=plan#remix`, button: 'See the remixes' };
    }
    // Today's cap stopped the automatic ones (lib/remix.js auto): a person's click still works, with its cost.
    const capped = Number(d.i.auto_remix) === 2 ? `The automatic remixes were held: today's cap (${remix.autoCap()}) or the owner's daily sum for automatic work. ` : '';
    if (!s) return { label: 'Remix it', why: `${capped}3 ways to make this trend ours: the brand, an odd mix, the audience. ${usd[0].toUpperCase()}${usd.slice(1)}.`, post: `/ideas/${d.i.id}/remix`, button: 'Remix it' };
    if (s.status === 'error') return { label: 'The remixes stopped', why: `${s.error} Again: ${usd}.`, post: `/ideas/${d.i.id}/remix`, button: 'Try again' };
  }
  return { label: 'Plan it part by part', why: `Give each of its 4 parts a direction; Claude writes the plan (about $${batch.adaptCostOf(d.i).toFixed(2)}).`, href: `/radar/${d.i.id}#parts`, button: 'Plan it' };
}
