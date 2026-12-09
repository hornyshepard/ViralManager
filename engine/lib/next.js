// The next step, read from the data: what the person in front of the screen should do now.
// - The one next step for a brand (phase 5, part 2): brandNext, the only rule; every page and the API read it.
// - The content flow (Home, 6 Oct 2026): a Radar save becomes a plan, the plan a piece, the piece a post. contentFlow
//   counts what waits at each step and what needs attention; pieceStep is the rule's "piece to make or post".
// - The sprint loop (the tests): sprintNext and currentSprint, on the sprint pages and in their menu. Off Home's main path.
import { one, all, json } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';

const count = (sql, ...args) => one(sql, ...args).n;
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const usd = x => `$${Number(x || 0).toFixed(2)}`;
const firstLine = t => String(t || '').split('\n')[0].trim();
// SQLite keeps UTC as "YYYY-MM-DD HH:MM:SS"; a plan's set stamp is ISO. Both as milliseconds; 0 when missing.
export const at = s => {
  if (!s) return 0;
  const t = Date.parse(String(s).includes('T') ? s : `${String(s).replace(' ', 'T')}Z`);
  return Number.isNaN(t) ? 0 : t;
};

// ---------------------------------------------------------------- the month's goal
// The brand's target (kit goal.target), typed day by day on /downloads (lib/downloads.js).
// One line under the greeting, from downloads.summary(): the total so far once a day is typed, else the days left.
// After the month the line goes, and a brand with no goal (summary null) has none.
export function goalLine(s) {
  if (!s || s.today > s.until) return '';
  const n = x => Number(x).toLocaleString('en-GB');
  return s.days ? `${n(s.total)} of ${n(s.target)} ${s.label}, ${plural(s.daysLeft, 'day')} left.`
    : `${plural(s.daysLeft, 'day')} left to reach ${n(s.target)} ${s.label}.`;
}

// ---------------------------------------------------------------- the content flow
// Where the ready pieces go to be posted: vetto-publish's "To post today" (routes/posting.js).
export const POST_QUEUE = '/to-post';
// A piece is posted once its TikTok post is linked (lib/posted.js link), or once a person marked it as posted with the
// post's link: on Instagram, or a carousel or a static as a TikTok photo post (manual_posts, lib/posted.js markPosted).
// `marked` is the set of pieces with a post made by hand (markedPosts).
export const isPosted = (p, marked = new Set()) => Boolean(p?.tiktok_video_id) || marked.has(p?.id);
// The table is lib/posted.js's: contentFlow loads that file first.
const markedPosts = () => new Set(all('SELECT DISTINCT production_id AS id FROM manual_posts WHERE brand_id = ?', B()).map(r => r.id));
// A plan waits for the team when it is shot by the team (route film or photo), or asks them to film or send something.
export const needsMaterial = x => ['film', 'photo'].includes(x?.route) || (x?.needs || []).some(k => k?.kind === 'film' || k?.kind === 'send');
// What a waiting plan needs, in a few words.
const materialOf = x => {
  const shots = (x.film_list || []).length;
  const ask = (x.needs || []).find(k => k?.kind === 'film' || k?.kind === 'send');
  if (shots) return `${plural(shots, 'shot')} to ${x.route === 'photo' ? 'photograph' : 'film'}`;
  if (ask) return `${ask.kind === 'send' ? 'Send' : 'Film'}: ${ask.item}`;
  return x.route === 'photo' ? 'Our own photo' : 'Our own footage';
};

// The plans that wait to become a piece. A plan is a saved adaptation (adapt.deepOf) or, while it is not saved yet, the
// last plan in a save's chat. It is open until a piece is made from it, or until a newer piece is made from the same
// save: the team went another way, and the plan stays on the save's page.
export function openPlans(items, prods, deepOf) {
  const bySave = Map.groupBy(prods.filter(p => p.radar_item_id), p => p.radar_item_id);
  const lastMsg = new Map(all(`SELECT m.* FROM adapt_messages m WHERE m.brand_id = ? AND m.role = 'assistant' AND m.plan IS NOT NULL
    AND m.id = (SELECT MAX(x.id) FROM adapt_messages x WHERE x.radar_item_id = m.radar_item_id AND x.brand_id = m.brand_id AND x.role = 'assistant' AND x.plan IS NOT NULL)`, B())
    .map(m => [m.radar_item_id, m]));
  const out = [];
  for (const i of items) {
    const ps = bySave.get(i.id) || [];
    const lastPiece = Math.max(0, ...ps.map(p => at(p.created_at)));
    const save = { id: i.id, name: i.author_name || `Radar #${i.id}` };
    for (const { x, n } of deepOf(json(i.analysis, null))) {
      if (ps.some(p => p.adaptation === n) || (lastPiece && at(x.set) < lastPiece)) continue;
      out.push({ save, n, title: firstLine(x.title) || `Adaptation ${n + 1}`, route: x.route || '', saved: true, at: at(x.set),
        material: needsMaterial(x), what: materialOf(x), href: `/radar/${i.id}#adaptation-${n + 1}` });
    }
    const m = lastMsg.get(i.id);
    const plan = m && m.saved_as === null ? json(m.plan, null) : null;
    if (plan && at(m.created_at) > lastPiece) {
      const x = { ...plan, needs: json(m.needs, []) };
      out.push({ save, n: null, title: firstLine(x.title) || 'A plan in the chat', route: x.route || '', saved: false, at: at(m.created_at),
        material: needsMaterial(x), what: materialOf(x), href: `/radar/${i.id}#msg-${m.id}` });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

const KIND = { pickup: 'Free pick-up', footage: 'Footage', plan: 'Plan', error: 'Error', cap: 'Cap', waits: 'Waits', stuck: 'Stuck', fix: 'Fix' };
export const attentionKind = k => KIND[k] || k;
const short = t => { const s = firstLine(t); return s.length > 160 ? `${s.slice(0, 157)}…` : s; };
// An error in a few readable words: a provider's refusal by its code (Cloudflare's JSON is long), else its first line.
// The code itself goes under "Details" on Now (codeOf); a known one is said in plain words (vetto-brand, text.md §2.6).
const PLAIN = {
  'InputImageSensitiveContentDetected.PrivacyInformation': 'The video service refused a photo: it may show a real person.',
};
export const codeOf = e => /"code"\s*:\s*"([^"]+)"/.exec(String(e || ''))?.[1] || null;
export const readable = e => {
  const code = codeOf(e);
  const s = code ? PLAIN[code] || 'The video service refused it.' : short(e);
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

// Everything that stopped and will not move by itself: errors, paid builds waiting to be picked up for free, drafts the
// cap stops, a save whose analysis is stuck. Each says what happened and links to where it is fixed. An error that a
// newer piece from the same save and adaptation has replaced is left out; so is a column no code writes any more
// (radar_items.adapt_status, from the "Adapt in detail" removed on 6 Oct 2026).
function attention({ items, prods, production, batch, remixes, now }) {
  const out = [];
  const add = (kind, label, why, href, when) => out.push({ kind, label, why: readable(why), code: codeOf(why), href, at: at(when) });
  const title = p => `#${p.id} ${firstLine(p.title) || 'Untitled'}`;
  for (const i of items) {
    const who = `Radar #${i.id}${i.author_name ? ` ${i.author_name}` : ''}`;
    if (i.analysis_status === 'error') add('error', `${who}: the analysis failed`, i.analysis_error || 'Analyze it again.', `/radar/${i.id}`, i.created_at);
    if (i.analysis_status === 'waiting') add('waits', `${who}: needs a screen recording`, i.analysis_error ? 'The video was not downloaded. Analyze it again later, or add a screen recording.' : 'Add a screen recording for the video analysis.', `/radar/${i.id}`, i.created_at);
    if (i.analysis_status === 'pending' && now - at(i.created_at) > 60 * 60 * 1000) add('stuck', `${who}: the analysis has run for over an hour`, i.analysis_stage || 'Queued', `/radar/${i.id}`, i.created_at);
    if (i.parts_status === 'error') add('error', `${who}: reading the 4 parts failed`, i.parts_error, `/radar/${i.id}#parts`, i.created_at);
    if (i.chat_status === 'error') add('error', `${who}: Claude's answer in the chat failed`, i.chat_error, `/radar/${i.id}#chat`, i.created_at);
  }
  // The remixes of a save not planned yet (lib/remix.js): its newest set stopped, often written by itself with no one
  // watching; or today's cap stopped the automatic ones. Both are a person's click away, on the idea's Plan tab.
  // Now shows an error row without its label's end, so the why says what stopped.
  for (const i of remixes.stopped) add('error', `Radar #${i.id}${i.author_name ? ` ${i.author_name}` : ''}: the remixes stopped`, `The remixes stopped. ${i.set.error || 'Try again.'}`, `/ideas/${i.id}?tab=plan#remix`, i.set.finished_at || i.set.created_at);
  if (remixes.capped.length) {
    const n = remixes.capped.length;
    add('waits', `Remixes: ${plural(n, 'save')} held for today`, `Automatic remixes stop at ${remixes.cap} a day (about ${usd(remixes.cap * remixes.usd)}), or at the owner's daily sum. Remix ${n === 1 ? 'it' : 'these'} by hand: about ${usd(remixes.usd)} each.`,
      `/ideas/${remixes.capped[0].id}?tab=plan#remix`, remixes.capped[0].created_at);
  }
  const replaced = p => p.radar_item_id && prods.some(q => q.id > p.id && q.status === 'done' && q.kind === p.kind
    && q.radar_item_id === p.radar_item_id && (q.adaptation ?? null) === (p.adaptation ?? null));
  for (const p of prods) {
    // A generated video in two steps (lib/production.js 1.5): its pictures are made and wait for the approver's yes before
    // its clips are paid. Nothing moves until then.
    if (p.status === 'pictures') {
      out.push({ kind: 'waits', yes: true, label: `${title(p)}: its pictures wait for a yes`, href: `/productions/${p.id}#pictures`, at: at(p.approved_at || p.created_at),
        why: `Look at them, then make the clips (about ${usd(p.estimate_usd)}), or redo the pictures. Nothing more is paid until then.` });
      continue;
    }
    if (production.canPickUp(p)) {
      add('pickup', `${title(p)}: its video may be ready in Hypit`, 'Picking it up is free: it reads the build that was paid for and exports the video.', `/productions/${p.id}`, p.approved_at || p.created_at);
      continue;
    }
    if (p.status === 'error' && !replaced(p)) {
      const charged = production.mayBeCharged(p) ? ` About ${usd(p.estimate_usd)} may have been charged.` : '';
      out.push({ kind: 'error', label: `${title(p)}: it was not made`, why: `${readable(p.error) || 'It stopped.'}${charged}`, code: codeOf(p.error), href: `/productions/${p.id}`, at: at(p.approved_at || p.created_at) });
    }
    if (p.script_status === 'error' && p.status === 'draft') add('error', `${title(p)}: the shot list was not written`, p.script_error, `/productions/${p.id}`, p.created_at);
    if (p.publish_error) add('error', `${title(p)}: the TikTok draft failed`, p.publish_error, `/productions/${p.id}#tiktok`, p.finished_at || p.created_at);
    if (p.queue_note === batch.RESTARTED && p.status === 'draft') add('waits', `${title(p)}: approved, not started`, batch.RESTARTED, '/productions#ready', p.created_at);
  }
  // The latest picture of each slot, when it failed.
  for (const j of all(`SELECT * FROM picture_jobs j WHERE j.brand_id = ? AND j.status = 'error' AND j.id = (SELECT MAX(x.id) FROM picture_jobs x WHERE x.brand_id = j.brand_id AND x.production_id = j.production_id AND x.target = j.target)`, B())) {
    add('error', `#${j.production_id}: an AI picture was not made`, j.error, `/productions/${j.production_id}`, j.approved_at);
  }
  return out;
}

// The content flow, as counts and lists. Async: lib/production.js and lib/batch.js reach lib/html.js, which imports this
// file for the sprint menu, so they are loaded when Home asks, not when this file loads.
export async function contentFlow({ now = Date.now() } = {}) {
  const production = await import('./production.js');
  const batch = await import('./batch.js');
  const posted = await import('./posted.js');
  const footage = await import('./footage.js');
  const { deepOf } = await import('./adapt.js');
  // An archived save is put away (lib/radar-archive.js): not counted, not to adapt, its errors not asked about.
  const items = all(`SELECT * FROM radar_items WHERE brand_id = ? AND signal != 'study' AND status != 'archived' ORDER BY id`, B());
  const prods = all('SELECT * FROM productions WHERE brand_id = ? ORDER BY id', B());

  const plans = openPlans(items, prods, a => deepOf(a));
  // Drafts whose shot list is written and passes its checks, not in the generate queue: the approver approves them. The same
  // list as "Ready to generate" on /productions.
  const approvable = batch.readyDrafts().map(p => ({ id: p.id, title: firstLine(p.title) || `Production #${p.id}`, usd: batch.costOf(p) }));
  // The finished pieces with no post yet: the same list, in the same order, as "To post today" (posted.toPost), so the
  // two numbers always match. A piece marked as posted by hand is posted.
  const ready = posted.toPost().map(x => x.p);
  const marked = markedPosts();
  // The posts whose numbers at about 24 h are due (the daily log, lib/results-log.js): the flow's last step.
  const log = await import('./results-log.js');
  const numbersDue = log.due({ now });

  // The saves not planned yet (batch.adaptable, the Radar's "to adapt") and where their remixes are (lib/remix.js): a
  // set to pick from, one being written (or coming by itself once the save is read), one that stopped, or none.
  const remix = await import('./remix.js');
  const adaptable = batch.adaptable();
  const sets = new Map(all(`SELECT s.* FROM remix_sets s WHERE s.brand_id = ? AND s.id = (SELECT MAX(x.id) FROM remix_sets x WHERE x.radar_item_id = s.radar_item_id AND x.brand_id = s.brand_id)`, B())
    .map(s => [s.radar_item_id, { ...s, n: (json(s.remixes, []) || []).length }]));
  const auto = remix.autoOn();
  const coming = items.filter(i => auto && Number(i.auto_remix) === 1 && !i.duplicate_of && ['pending', 'done'].includes(i.analysis_status) && !sets.has(i.id));
  const remixes = {
    pick: adaptable.filter(i => sets.get(i.id)?.status === 'done' && sets.get(i.id).n > 0),
    writing: [...adaptable.filter(i => sets.get(i.id)?.status === 'pending'), ...coming],
    stopped: adaptable.filter(i => sets.get(i.id)?.status === 'error').map(i => ({ ...i, set: sets.get(i.id) })),
    capped: adaptable.filter(i => Number(i.auto_remix) === 2 && !sets.has(i.id)),
    cap: remix.autoCap(), usd: remix.REMIX_USD,
  };
  const brief = i => ({ id: i.id, name: i.author_name || `Radar #${i.id}` });

  const list = attention({ items, prods, production, batch, remixes, now });
  // Drafts with a shot list that does not pass its checks: they cannot be approved until it is written again.
  for (const p of prods.filter(x => x.kind === 'generate' && x.status === 'draft' && x.script_status === 'done')) {
    const why = batch.notReady(p);
    if (why?.startsWith('fix the shot list')) list.push({ kind: 'fix', label: `#${p.id} ${firstLine(p.title) || 'Untitled'}: the shot list needs a fix`, why: readable(why), href: `/productions/${p.id}`, at: at(p.created_at) });
  }
  // The cap: drafts that cannot start this month, each alone, after what is spent and running.
  const spent = production.monthSpent();
  const cap = production.MONTHLY_CAP_USD;
  const over = approvable.filter(d => d.usd > cap - spent + 1e-9);
  if (over.length) {
    list.push({ kind: 'cap', label: `${plural(over.length, 'draft')} over this month's cap`, at: now,
      why: `${usd(spent)} of the ${usd(cap)} cap is spent or running; ${over.length === 1 ? 'it needs' : 'the cheapest needs'} about ${usd(Math.min(...over.map(d => d.usd)))}. They wait for next month or a higher cap.`,
      href: '/productions#ready' });
  }
  // The team's raw clips from the phone (lib/footage.js) wait for a person to edit them: one line per person who sent
  // them, with the newest note. Sending them was free; nothing moves until someone makes a piece or sets a clip aside.
  const clips = footage.waiting();
  for (const [sender, sends] of Map.groupBy(clips.sends, s => s.sender)) {
    const n = sends.reduce((t, s) => t + s.clips.length, 0);
    const note = sends.findLast(s => s.note)?.note;
    list.push({ kind: 'footage', label: `Edit the footage: ${plural(n, 'clip')} from ${sender}`, href: `/footage#send-${sends[0].batch}`, at: at(sends[0].at),
      why: note ? `“${short(note)}”` : 'Make a piece from each, download them, or set them aside.' });
  }
  // An account with no plan card yet (lib/account-plans.js): Alina writes one per account; its pieces start from it.
  const social = await import('./social-accounts.js');
  const cards = await import('./account-plans.js');
  const unplanned = social.list().filter(a => !cards.written(cards.get(a.id)));
  if (unplanned.length) {
    list.push({ kind: 'plan', label: `How it posts: ${plural(unplanned.length, 'account')} without a card`, href: '/to-post/accounts#how-it-posts', at: 0,
      why: 'For whom, what it tests, how often. A piece for the account starts from it.' });
  }
  const ORDER = ['pickup', 'footage', 'plan', 'stuck', 'error', 'fix', 'waits', 'cap'];
  list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.at - a.at);

  return {
    saves: items.length,
    toAdapt: adaptable.map(brief),
    // Of those: remixes ready to pick, and remixes being written (or coming once the save is read).
    toPick: remixes.pick.map(brief),
    remixing: remixes.writing.map(brief),
    waiting: plans.filter(x => x.material),
    toMake: plans.filter(x => !x.material),
    drafts: { list: approvable, usd: Math.round(approvable.reduce((t, d) => t + d.usd, 0) * 100) / 100 },
    ready: ready.map(p => ({ id: p.id, title: firstLine(p.title) || `Production #${p.id}`, inDrafts: Boolean(p.publish_id) })),
    posted: prods.filter(p => p.status === 'done' && isPosted(p, marked)).length,
    numbersDue: numbersDue.map(x => ({ id: x.production_id, title: firstLine(x.title) || `Production #${x.production_id}`, platform: x.platform, hours: x.hours })),
    attention: list,
    footage: { clips: clips.clips, sends: clips.sends.map(s => ({ batch: s.batch, sender: s.sender, n: s.clips.length, at: at(s.at) })) },
    cap: { spent, cap },
  };
}

// Where the day's results are typed (the daily log, routes/posting.js).
export const NUMBERS_PAGE = '/to-post/tonight';
// ---------------------------------------------------------------- the one next step (phase 5, part 2, 8 Dec 2026)
// Vetto names one next step for a brand, worked out here and nowhere else: Now, Start, the test file, the onboarding's
// end, GET /api/v1/stages and /api/v1/insights (the MCP's vetto_test_file and vetto_insights) all read brandNext(), so
// the platform and the MCP say the same step for the same brand. The order (VETTO.md section 15, phase 5):
//   kit       the kit lacks what Vetto cannot write without (name, category, market): nothing else works until then
//   goal      no goal: nothing Vetto proposes or measures has a number to move
//   numbers   a post whose numbers are due (about 24 h old, none typed): they come before the decisions and the stages
//             because they expire (a 24 h number typed two days later is another number), take two minutes, and are
//             what the phase is proved on; the content flow already put them first (19 Oct analysis, section 7)
//   decision  an open decision waiting on a person: a stage version proposed, a piece generated, AI pictures before
//             their clips are paid, drafts to approve (the last two are an approver's)
//   stage     a stage of the test file not done (empty or vetoed)
//   piece     a piece to make or post (the content flow: ready pieces, a paid video to fetch, footage, plans, remixes)
//   read      everything is made, posted and measured: read the number against the goal
// The step is the same for everyone in the brand; when only an approver can take it, by says so ('approver').
// Each step: { branch, label, why, href, button, tool: { name, args }, by, link } — label is the step in a few words, why one
// plain sentence, href the platform page (link: the full address, in the brand), tool the MCP tool that does it.
export const NEXT_ORDER = ['kit', 'goal', 'numbers', 'decision', 'stage', 'piece', 'read'];
// VETTO.md section 7 (Dumitru's decision after the audit of 8 Dec 2026): the next step is what moves the main goal's
// number most before its deadline, read from the way of working the brand picked (lib/intake.js WAYS). What is missing
// still comes first (kit, goal, numbers due); after that the way leads, not the fixed order above:
//   - the decisions that hold pieces back from a post (a piece generated, pictures, drafts) come first: only posts move
//     the number;
//   - then the stages of the test file this way needs, in its order, and the pieces, in the order the way puts them:
//     a way that is won by posting (formats, local) puts the pieces first, the others their stages; when the goal's last
//     day is LEAD_DAYS away or less, pieces lead whatever the way;
//   - a stage the way does not need is never the next step (it stays on the test file).
// A goal already confirmed is decided: a Goals stage proposed again, or still empty, is never the next step either (it
// told Café Bica and Programo "Approve or veto Goals v2" for a goal they had confirmed). A brand with no way keeps
// NEXT_ORDER, without that Goals step.
export const WAY_PLAN = {
  format_test: { stages: ['content'], lead: 'pieces' },
  local: { stages: ['sale', 'content'], lead: 'pieces' },
  campaign_90: { stages: ['channels', 'content'], lead: 'stages' },
  outreach: { stages: ['profile', 'channels'], lead: 'stages' },
};
export const LEAD_DAYS = 14;
const tool = (name, args = {}) => ({ name, args });
const testFile = k => `/core/test?open=${k}#s-${k}`;

// A piece to make or post, from the content flow (contentFlow) and the pieces made anywhere (lib/pieces.js): closest to a
// post first, then what is half made, then a new piece. Null when nothing is in flight.
export function pieceStep(f, p = {}) {
  const toPost = p.toPost || [];
  if (f.ready.length) return { label: `Post ${plural(f.ready.length, 'ready piece')}`, why: 'They are made and checked. Numbers, and the goal, come only from posts.', href: POST_QUEUE, button: 'Open the queue', tool: tool('vetto_piece_post') };
  if (toPost.length) return { label: `Post piece ${toPost[0].code}${toPost.length > 1 ? ` and ${toPost.length - 1} more` : ''}`, why: 'It is approved. Numbers, and the goal, come only from posts.', href: `/batches/${toPost[0].batch.id}`, button: 'Open the batch', tool: tool('vetto_piece_post', { id: toPost[0].id }) };
  const pick = f.attention.find(x => x.kind === 'pickup');
  if (pick) return { label: 'Pick up a paid video', why: `${pick.label}. Free.`, href: pick.href, button: 'Fetch', tool: null };
  if (f.footage?.clips) {
    const from = [...new Set(f.footage.sends.map(s => s.sender))].join(' and ');
    return { label: `Edit the footage · ${plural(f.footage.clips, 'clip')}`, why: `From ${from}. Make a piece from each, or download them.`, href: '/footage#waiting', button: 'Edit', tool: null };
  }
  const making = p.making || [];
  if (making.length) return { label: `Finish piece ${making[0].code}`, why: `It is at "${making[0].state_label}".${making.length > 1 ? ` ${plural(making.length - 1, 'other piece')} too.` : ''}`, href: `/batches/${making[0].batch.id}`, button: 'Open the batch', tool: tool('vetto_piece_state', { id: making[0].id }) };
  if (f.toMake.length) return { label: `Make “${f.toMake[0].title}”`, why: `${plural(f.toMake.length, 'plan')} ready to make, oldest first.`, href: f.toMake[0].href, button: 'Open the plan', tool: null };
  if (f.waiting.length) return { label: `Film or send for “${f.waiting[0].title}”`, why: f.waiting[0].what, href: f.waiting[0].href, button: 'Upload', tool: null };
  const fix = f.attention.filter(x => !x.yes);
  if (fix.length) return { label: `Fix what needs attention · ${fix.length}`, why: fix[0].label, href: '/now#attention', button: 'See them', tool: null };
  // Remixes first (lib/remix.js): nothing is adapted 1:1. A new save gets its 3 by itself; the plan comes with Use.
  const toPick = f.toPick || [];
  if (toPick.length) return { label: `Pick a remix · ${plural(toPick.length, 'save')}`, why: 'Each new save got 3 remixes. Use one, and Vetto writes its plan.', href: `/ideas/${toPick[0].id}?tab=plan#remix`, button: 'See the remixes', tool: null };
  const busy = new Set((f.remixing || []).map(x => x.id));
  const toRemix = f.toAdapt.filter(x => !busy.has(x.id));
  if (toRemix.length) return { label: `Remix a save · ${toRemix.length} waiting`, why: '3 ways to make it ours: the brand, an odd mix, the audience. Pick one, and Vetto writes its plan.', href: `/ideas/${toRemix[0].id}?tab=plan#remix`, button: 'Remix it', tool: null };
  if (busy.size) return { label: `Vetto is writing remixes · ${busy.size}`, why: 'About a minute. Then pick one: its plan comes when you Use it.', href: `/ideas/${f.remixing[0].id}?tab=plan#remix`, button: 'Open it', tool: null };
  return null;
}

// The rule itself, on facts already read (nextFacts): no database, so every branch is tested on its own.
export function pickNext(x) {
  const stamp = (branch, s) => ({ branch, by: null, tool: null, ...s });
  if (x.kit?.length) return stamp('kit', { label: 'Finish the brand kit', why: `Vetto cannot write anything for the brand without its ${x.kit.map(k => k.split('.').pop()).join(', ')}.`,
    href: '/onboarding/brand', button: 'Answer the questions', tool: tool('vetto_brand_questions') });
  if (!x.goal) return stamp('goal', { label: 'Set the goal', why: 'The goal is the number Vetto works to move; without it nothing can be measured.',
    href: testFile('goals'), button: 'Open Goals', tool: tool('vetto_method', { stage: 'goals' }) });

  const due = x.numbers || [];
  if (due.length) {
    const first = due[0];
    return stamp('numbers', { label: `Type the numbers of ${plural(due.length, 'post')}`, why: 'They are about 24 h old. Views, likes, comments, shares and saves, from each app: about 2 minutes.',
      href: NUMBERS_PAGE, button: 'Add numbers', tool: first.piece ? tool('vetto_piece_state', { id: first.piece, state: 'measured_24h' }) : null });
  }

  const d = x.decisions || {};
  // A goal is confirmed from here on: its Goals stage is decided, never the next step (see WAY_PLAN).
  const open = s => s && s.stage !== 'goals';
  const plan = x.way ? WAY_PLAN[x.way.key] || null : null;
  const days = Number.isFinite(x.goal?.days_left) ? x.goal.days_left : null;
  const left = days === null ? '' : days < 0 ? ` The goal's last day has passed.` : ` ${plural(days, 'day')} left to the goal's last day.`;
  const ofPlan = plan ? ` Your way of working, "${x.way.label}", needs it.` : '';
  const stageDecision = s => open(s) && stamp('decision', { label: `Approve or veto ${s.label} v${s.version}`, why: `Vetto proposed it; the next stage builds on your yes, and a veto with its reason teaches the next version.${ofPlan}`,
    href: testFile(s.stage), button: 'Decide', tool: tool('vetto_decide', { stage: s.stage, version: s.version }) });
  const pieceDecision = () => { if (!d.pieces?.length) return null; const p = d.pieces[0];
    return stamp('decision', { label: `Approve or send back piece ${p.code}`, why: `It is generated and waits for a person's yes before it can be posted.${p.proposal ? ' An agent proposed to approve it.' : ''}${d.pieces.length > 1 ? ` ${plural(d.pieces.length - 1, 'other piece')} too.` : ''}`,
      href: `/batches/${p.batch.id}`, button: 'Open the batch', tool: tool('vetto_piece_state', { id: p.id, state: 'approved' }) }); };
  const picturesDecision = () => d.pictures?.length && stamp('decision', { label: `Look at the pictures · ${d.pictures.length}`, why: `${d.pictures[0].label}. The clips are paid only after a yes.`, href: d.pictures[0].href, button: 'Look', by: 'approver' });
  const draftsDecision = () => d.drafts?.list?.length && stamp('decision', { label: `Approve the drafts · ${d.drafts.list.length}`, why: `About ${usd(d.drafts.usd)} in all. Nothing is spent until they are approved; archive the ones you do not want.`,
    href: '/productions#ready', button: 'Review', by: 'approver' });
  const stageStep = s => {
    if (!open(s)) return null;
    const vetoed = s.status === 'vetoed';
    return stamp('stage', { label: vetoed ? `Write ${s.label} again` : `Work ${s.label}`,
      why: `${vetoed ? `v${s.version} was vetoed${s.reason ? `: "${s.reason}"` : ''}. A new version answers that.` : s.status === 'empty' ? `Stage ${s.n} of the test file has nothing saved yet.` : `It still lacks ${s.missing[0]}.`}${ofPlan}`,
      href: testFile(s.stage), button: 'Open the stage', tool: tool(vetoed ? 'vetto_recommend' : 'vetto_method', { stage: s.stage }) });
  };
  const pieceNext = () => x.piece && stamp('piece', { ...x.piece, why: `${x.piece.why}${plan ? left : ''}`.trim() });

  if (!plan) {
    const first = stageDecision(d.stage) || pieceDecision() || picturesDecision() || draftsDecision() || stageStep(x.stage);
    if (first) return first;
  } else {
    // the stages this way needs, in its order: a version proposed is decided before the next one is worked
    const rows = (x.stages || []).filter(s => plan.stages.includes(s.stage)).sort((a, b) => plan.stages.indexOf(a.stage) - plan.stages.indexOf(b.stage));
    const planStage = () => {
      const s = rows.find(r => !['approved', 'skipped'].includes(r.status));
      return s ? (s.status === 'proposed' ? stageDecision(s) : stageStep(s)) : null;
    };
    const piecesLead = plan.lead === 'pieces' || (days !== null && days <= LEAD_DAYS);
    const first = pieceDecision() || picturesDecision() || draftsDecision()
      || (piecesLead ? pieceNext() || planStage() : planStage() || pieceNext());
    if (first) return first;
  }

  if (x.piece) return stamp('piece', x.piece);
  if (!x.posted) return stamp('piece', { label: 'Save a video to the Radar', why: 'Nothing is posted yet, and every piece starts from a save.', href: '/radar?add=1', button: 'Save a video', tool: null });
  return stamp('read', { label: `Read the number: ${x.goal.name}`, why: 'Everything made is posted and measured. Read where the goal stands, then decide the next batch.',
    href: x.goal.id ? `/core/test/goals/${x.goal.id}` : '/core/test', button: 'Read it', tool: tool('vetto_scoreboard') });
}

// What the rule reads, for the brand of the request. Async: like contentFlow, its modules are loaded when asked.
const PIECE_LIMIT = 200;
// flow: the content flow when the caller has already read it (Now), so it is not read twice.
export async function nextFacts({ now = Date.now(), flow = null } = {}) {
  const { promptMissing } = await import('./brand-kit.js');
  const goals = await import('./goals.js');
  const stages = await import('./stages.js');
  const pieces = await import('./pieces.js');
  const log = await import('./results-log.js');
  const f = flow || await contentFlow({ now });
  const safe = (fn, d) => { try { return fn(); } catch { return d; } };
  const byState = st => safe(() => pieces.list({ state: st, limit: PIECE_LIMIT }).pieces, []);
  // A piece posted by hand or from Claude has no TikTok pull: its numbers are due once its first post is about 24 h old
  // (lib/results-log.js DUE_AFTER_H) and no measured state came. Oldest first, like the posts of the daily log.
  const posted = [...byState('posted'), ...byState('boosted')];
  const dueAfter = log.DUE_AFTER_H * 60 * 60 * 1000;
  const piecesDue = posted.map(p => ({ p, at: at(p.posts[0]?.posted_at || p.state_at) }))
    .filter(x => x.at && now - x.at >= dueAfter && !f.numbersDue.some(n => x.p.posts.some(q => q.production_id === n.id)))
    .sort((a, b) => a.at - b.at).map(x => ({ piece: x.p.id, title: x.p.code }));
  // A post whose piece is already at a measured state counts as measured here too, so following the MCP's tool
  // (vetto_piece_state measured_24h) and typing the numbers on the page both close it.
  const measured = ['measured_24h', 'measured_48h', 'measured_7d'].flatMap(byState);
  const measuredPost = id => measured.some(p => p.posts.some(q => q.production_id === id));
  const intake = await import('./intake.js');
  const o = stages.overview();
  const main = goals.main() || goals.list().find(g => g.status === 'approved') || null;
  // a confirmed goal decides the Goals stage (see WAY_PLAN): it is left out of what waits
  const left = main ? o.stages.filter(s => s.stage !== 'goals') : o.stages;
  const picked = safe(() => intake.wayOf(B()), null), wayKey = typeof picked === 'string' ? picked : picked?.key;
  const today = new Date(now).toISOString().slice(0, 10);
  const daysLeft = main?.until ? Math.round((Date.parse(`${main.until}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000) : null;
  return {
    kit: promptMissing(brandCtx()),
    goal: main ? { id: main.id, name: main.name, until: main.until || null, days_left: daysLeft } : null,
    way: wayKey && intake.WAYS[wayKey] ? { key: wayKey, label: intake.WAYS[wayKey].label } : null,
    stages: left,
    // a post in the daily log that a piece made it (its post went into Numbers) names the piece, for the MCP's tool
    numbers: [...f.numbersDue.filter(n => !measuredPost(n.id)).map(n => ({ production: n.id, title: n.title, piece: posted.find(p => p.posts.some(q => q.production_id === n.id))?.id })), ...piecesDue],
    decisions: {
      stage: left.find(s => s.status === 'proposed') || null,
      pieces: byState('generated'),
      pictures: f.attention.filter(a => a.yes),
      drafts: f.drafts,
    },
    stage: left.find(s => !['approved', 'skipped', 'proposed'].includes(s.status)) || null,
    piece: pieceStep(f, { toPost: byState('approved'), making: ['script_written', 'reference_found', 'sent_to_generation'].flatMap(byState) }),
    posted: f.posted + posted.length + measured.length,
  };
}

// The one next step for the brand of the request (see the top of this section).
export async function brandNext({ now = Date.now(), flow = null } = {}) {
  const facts = await nextFacts({ now, flow });
  const step = pickNext(facts);
  const slug = one('SELECT slug FROM brands WHERE id = ?', B())?.slug;
  const { config } = await import('./config.js');
  return { ...step, link: `${config.baseUrl}${slug ? `/b/${slug}` : ''}${step.href}` };
}

// ---------------------------------------------------------------- Now: the month's target
// The target Now shows (Option B, 8 Oct 2026): the brand kit's goal.target (lib/downloads.js goalOf). A daily metric
// (downloads, sign-ups, store visits, vouchers) is read from /downloads (daily_downloads); the others (followers, taps,
// views, a goal of the brand's own) from lib/goal-metrics.js, with no days to type on Downloads.
const dayMs = d => Date.parse(`${d}T12:00:00Z`);
// "1-7 Oct" for days in a row, "1, 3 and 5 Oct" otherwise (at most 3 named, then "and N more").
export function daysText(days) {
  if (!days.length) return '';
  const n = d => Number(d.slice(8));
  const month = new Date(dayMs(days[0])).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const inRow = days.every((d, k) => !k || dayMs(d) - dayMs(days[k - 1]) === 86400000);
  if (inRow && days.length > 2) return `${n(days[0])}-${n(days.at(-1))} ${month}`;
  const named = days.slice(0, 3).map(n);
  const more = days.length - named.length;
  return `${named.slice(0, -1).join(', ')}${named.length > 1 ? (more ? ', ' : ' and ') : ''}${named.at(-1)} ${month}${more ? ` and ${more} more` : ''}`;
}
// Where the target stands today: the total, what is left, the days left (from today, or from the start when it has not
// begun; today counts until today's number is typed), what each of those days needs, and where the meter should be
// today. Counted from the target's first day (review of B, #10: the voucher test starts 9 Oct, so 23 days on 8 Oct).
// null when the brand has no goal.
export async function goalOf({ now = new Date() } = {}) {
  const downloads = await import('./downloads.js');
  const t = downloads.goalOf();
  if (!t) return null;
  const kind = t.metric, g = { ...t, kind };
  const today = downloads.todayOf(now);
  const s = downloads.summary({ now, goal: t }) || { total: downloads.progress({ now, goal: t }) ?? 0, today, todayIn: false, missing: [],
    daysLeft: Math.max(0, Math.round((dayMs(g.until) - dayMs([today, g.from].sort().pop())) / 86400000) + 1) };
  const total = s.total;
  const left = Math.max(0, g.target - total);
  const perDay = left === 0 ? 0 : s.daysLeft ? Math.ceil(left / s.daysLeft) : left;
  const span = (dayMs(g.until) - dayMs(g.from)) / 86400000 + 1;
  const gone = Math.min(span, Math.max(0, (dayMs(s.today) - dayMs(g.from)) / 86400000));
  return { ...g, total, left, perDay, daysLeft: s.daysLeft, started: s.today >= g.from, over: s.today > g.until, todayIn: s.todayIn,
    missing: kind === 'downloads' ? s.missing : [], pace: gone / span, done: total / g.target, today: s.today };
}

// ---------------------------------------------------------------- Now: "Needs you"
// One row per thing that waits for a person, each with one action (Option B): what failed, the evening's numbers, the
// paid video to fetch, the footage to edit, the plan cards to write, the plans that need footage, what to fix. The
// pictures' yes and the footage are the admin's; the cap is about the admin's drafts. `pull` is the TikTok numbers' last
// error (lib/scheduler.js), `evening` whether tonight's numbers are due and not typed.
const ROW = {
  pickup: ['Ready to fetch', 'warn', 'clock', 'Fetch'], footage: ['Footage', 'tint', 'upload', 'Edit'], plan: ['Plan card', 'tint', 'note', 'Write'],
  stuck: ['Stuck', 'warn', 'clock', 'Open'], error: ['Failed', 'bad', 'alert', 'Open'], fix: ['Fix', 'warn', 'wrench', 'Fix'],
  waits: ['Waits', 'warn', 'clock', 'Open'], yes: ['Pictures', 'warn', 'image', 'Look'], cap: ['Budget', 'warn', 'coin', 'See'],
};
// "#25 Haters Mad: it was not made" → name "#25 Haters Mad", what "it was not made" (labels are "<name>: <what>").
const splitLabel = l => { const k = String(l).lastIndexOf(': '); return k > 0 ? [l.slice(0, k), l.slice(k + 2)] : [l, '']; };
export function needsYou(f, { admin = true, pull = null, evening = false } = {}) {
  const rows = [];
  if (pull) rows.push({ kind: 'pull', chip: 'Failed', tone: 'bad', glyph: 'alert', name: `TikTok numbers failed${pull.at ? ` at ${pull.at}` : ''}`, what: '', why: readable(pull.error), href: '/connect', button: 'See', at: 0 });
  if (evening) rows.push({ kind: 'evening', chip: 'Tonight', tone: 'tint', glyph: 'clock', name: 'Tonight\'s numbers', what: '', why: 'Views per post; followers, link clicks and vouchers per account.', href: '/to-post/tonight', button: 'Add numbers', at: 0 });
  for (const x of f.attention) {
    if (!admin && (x.yes || x.kind === 'footage' || x.kind === 'cap')) continue;
    const [chip, tone, glyph, button] = ROW[x.yes ? 'yes' : x.kind] || ['', '', 'alert', 'Open'];
    const [name, what] = splitLabel(x.label);
    // The detail in a few words (vetto-brand text.md §5.1): the chip already says what kind of thing it is.
    const why = x.kind === 'pickup' ? 'Paid video may be ready. Fetching is free.'
      : x.kind === 'fix' ? readable(String(x.why).replace(/^Fix the shot list first:\s*/i, '')) : x.why;
    rows.push({ kind: x.kind, chip, tone, glyph, name, what: ['pickup', 'error', 'fix'].includes(x.kind) ? '' : what, why, code: x.code || null, href: x.href, button, at: x.at });
  }
  for (const x of f.waiting) {
    rows.push({ kind: 'material', chip: 'Needs footage', tone: 'warn', glyph: 'upload', name: x.title, what: '', why: `#${x.save.id} ${x.save.name} · ${x.what}`, href: x.href, button: 'Upload', at: x.at });   // the save's # (review of B, #20)
  }
  return rows;
}

// ---------------------------------------------------------------- the sprint loop (tests)
// For one sprint. `admin` is the brand's approver (Gate 1, rules, decisions); anyone else gets the steps they can take.
export function sprintNext(s, admin = true) {
  if (!s) return admin ? { label: 'Start a sprint', why: 'A sprint tests one Core Message from the Radar.', href: '/sprints/new' }
    : { label: 'Save a video to the Radar', why: 'The next sprint starts from what the team saves.', href: '/radar?add=1' };
  if (s.status === 'closed') return { label: 'See what it taught', why: `Sprint ${s.number} is closed.`, href: '/learnings', done: true };
  const by = st => count('SELECT COUNT(*) n FROM concepts WHERE sprint_id = ? AND brand_id = ? AND status = ?', s.id, B(), st);
  const locked = count('SELECT COUNT(*) n FROM test_rules WHERE sprint_id = ? AND brand_id = ? AND locked_at IS NOT NULL', s.id, B()) > 0;
  const total = count('SELECT COUNT(*) n FROM concepts WHERE sprint_id = ? AND brand_id = ?', s.id, B());
  const variants = count('SELECT COUNT(*) n FROM variants WHERE sprint_id = ? AND brand_id = ?', s.id, B());
  const decided = count('SELECT COUNT(*) n FROM decisions WHERE sprint_id = ? AND brand_id = ?', s.id, B());
  const openRound = count(`SELECT COUNT(*) n FROM panel_rounds WHERE sprint_id = ? AND brand_id = ? AND status = 'open'`, s.id, B()) > 0;

  if (!locked) return admin ? { label: 'Lock the test rules', why: 'Before any concept, decide how a winner is judged.', href: `/sprints/${s.id}#rules` }
    : { label: 'Save a video to the Radar', why: 'The owner is setting up this sprint.', href: '/radar?add=1' };
  if (s.concepts_status === 'pending') return { label: 'Claude is writing the concepts…', why: 'This takes about a minute.', href: `/sprints/${s.id}#concepts`, busy: true };
  if (!total) return admin ? { label: 'Generate the concepts', why: '12 ideas from the Core Message and the Radar.', href: `/sprints/${s.id}#concepts` }
    : { label: 'Save a video to the Radar', why: 'Concepts for this sprint are not written yet.', href: '/radar?add=1' };
  if (by('proposed') && admin) return { label: `Gate 1 · ${by('proposed')} waiting`, why: `Decide which ideas sound like ${brandCtx().core.name}.`, href: '/gates' };
  if (openRound) return { label: 'Gate 2 · the panel is voting', why: admin ? 'Send the links, then wait for the votes.' : 'Cast your vote on each concept.', href: '/gates/panel' };
  if (by('brand_ok')) return admin ? { label: `Open a panel round · ${by('brand_ok')} ready`, why: 'They passed Gate 1 and wait for the panel.', href: '/gates/panel' }
    : { label: 'Gate 2 · waiting for a round', why: 'The owner opens the next panel round.', href: '/gates/panel' };
  const ready = all(`SELECT c.id FROM concepts c WHERE c.sprint_id = ? AND c.brand_id = ? AND c.status = 'panel_ok' AND NOT EXISTS (SELECT 1 FROM variants v WHERE v.concept_id = c.id AND v.brand_id = c.brand_id) ORDER BY c.id`, s.id, B());
  if (ready.length && !variants) return { label: `Start a test · ${ready.length} ready`, why: 'Upload the video and start a variant.', href: `/concepts/${ready[0].id}` };
  if (variants && !decided) return { label: 'Read the Lab verdict', why: `${variants} variant${variants === 1 ? '' : 's'} in test.`, href: `/sprints/${s.id}/lab` };
  if (decided) return { label: 'Close the sprint', why: 'Write what it taught about the audience.', href: `/sprints/${s.id}/lab#close` };
  return { label: 'Back to the sprint', why: 'Nothing is waiting right now.', href: `/sprints/${s.id}` };
}

// The sprint people are working on: the newest one that is not closed, else the newest.
export const currentSprint = () => one(`SELECT * FROM sprints WHERE brand_id = ? AND status != 'closed' ORDER BY id DESC LIMIT 1`, B()) || one('SELECT * FROM sprints WHERE brand_id = ? ORDER BY id DESC LIMIT 1', B());
