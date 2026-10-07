// The next step, read from the data: what the person in front of the screen should do now.
// - The content flow (Home, 6 Oct 2026): a Radar save becomes a plan, the plan a piece, the piece a post. contentFlow
//   counts what waits at each step and what needs attention; flowNext picks the one step for Dumitru or Alina.
// - The sprint loop (the tests): sprintNext and currentSprint, on the sprint pages and in their menu. Off Home's main path.
import { one, all, json, today } from './db.js';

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
// The proof for FeedMe (ECHIPA.md): 1,500 downloads by 31 Oct 2026. Downloads are not recorded in the platform yet:
// vetto-publish adds the daily table, and `downloads` reads it then. After the date the line goes.
export const GOAL = { downloads: 1500, by: '2026-10-31' };
export function goal(now = new Date()) {
  const daysLeft = Math.round((Date.parse(GOAL.by) - Date.parse(today(now))) / 86400000);
  return { target: GOAL.downloads, by: GOAL.by, daysLeft, downloads: null };
}

// ---------------------------------------------------------------- the content flow
// Where the ready pieces go to be posted. vetto-publish's "To post today" queue takes this place once it is live.
export const POST_QUEUE = '/productions';
// A piece is posted once its post is linked (lib/posted.js). One place, so a "marked as posted" for Instagram joins here.
export const isPosted = p => Boolean(p?.tiktok_video_id);
const hasMedia = p => json(p.outputs, []).some(o => o.kind === 'video' || o.kind === 'image');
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
function openPlans(items, prods, deepOf) {
  const bySave = Map.groupBy(prods.filter(p => p.radar_item_id), p => p.radar_item_id);
  const lastMsg = new Map(all(`SELECT m.* FROM adapt_messages m WHERE m.role = 'assistant' AND m.plan IS NOT NULL
    AND m.id = (SELECT MAX(x.id) FROM adapt_messages x WHERE x.radar_item_id = m.radar_item_id AND x.role = 'assistant' AND x.plan IS NOT NULL)`)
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

const KIND = { pickup: 'Free pick-up', error: 'Error', cap: 'Cap', waits: 'Waits', stuck: 'Stuck', fix: 'Fix' };
export const attentionKind = k => KIND[k] || k;
const short = t => { const s = firstLine(t); return s.length > 160 ? `${s.slice(0, 157)}…` : s; };
// An error in a few readable words: a provider's refusal by its code (Cloudflare's JSON is long), else its first line.
export const readable = e => {
  const code = /"code"\s*:\s*"([^"]+)"/.exec(String(e || ''))?.[1];
  const s = code ? `The provider refused it: ${code}.` : short(e);
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

// Everything that stopped and will not move by itself: errors, paid builds waiting to be picked up for free, drafts the
// cap stops, a save whose analysis is stuck. Each says what happened and links to where it is fixed. An error that a
// newer piece from the same save and adaptation has replaced is left out; so is a column no code writes any more
// (radar_items.adapt_status, from the "Adapt in detail" removed on 6 Oct 2026).
function attention({ items, prods, production, batch, now }) {
  const out = [];
  const add = (kind, label, why, href, when) => out.push({ kind, label, why: readable(why), href, at: at(when) });
  const title = p => `#${p.id} ${firstLine(p.title) || 'Untitled'}`;
  for (const i of items) {
    const who = `Radar #${i.id}${i.author_name ? ` ${i.author_name}` : ''}`;
    if (i.analysis_status === 'error') add('error', `${who}: the analysis failed`, i.analysis_error || 'Analyze it again.', `/radar/${i.id}`, i.created_at);
    if (i.analysis_status === 'waiting') add('waits', `${who}: needs a screen recording`, i.analysis_error ? 'The video was not downloaded. Analyze it again later, or add a screen recording.' : 'Add a screen recording for the video analysis.', `/radar/${i.id}`, i.created_at);
    if (i.analysis_status === 'pending' && now - at(i.created_at) > 60 * 60 * 1000) add('stuck', `${who}: the analysis has run for over an hour`, i.analysis_stage || 'Queued', `/radar/${i.id}`, i.created_at);
    if (i.parts_status === 'error') add('error', `${who}: reading the 4 parts failed`, i.parts_error, `/radar/${i.id}#parts`, i.created_at);
    if (i.chat_status === 'error') add('error', `${who}: Claude's answer in the chat failed`, i.chat_error, `/radar/${i.id}#chat`, i.created_at);
  }
  const replaced = p => p.radar_item_id && prods.some(q => q.id > p.id && q.status === 'done' && q.kind === p.kind
    && q.radar_item_id === p.radar_item_id && (q.adaptation ?? null) === (p.adaptation ?? null));
  for (const p of prods) {
    if (production.canPickUp(p)) {
      add('pickup', `${title(p)}: its video may be ready in Hypit`, 'Picking it up is free: it reads the build that was paid for and exports the video.', `/productions/${p.id}`, p.approved_at || p.created_at);
      continue;
    }
    if (p.status === 'error' && !replaced(p)) {
      const charged = production.mayBeCharged(p) ? ` About ${usd(p.estimate_usd)} may have been charged.` : '';
      out.push({ kind: 'error', label: `${title(p)}: it was not made`, why: `${readable(p.error) || 'It stopped.'}${charged}`, href: `/productions/${p.id}`, at: at(p.approved_at || p.created_at) });
    }
    if (p.script_status === 'error' && p.status === 'draft') add('error', `${title(p)}: the shot list was not written`, p.script_error, `/productions/${p.id}`, p.created_at);
    if (p.publish_error) add('error', `${title(p)}: the TikTok draft failed`, p.publish_error, `/productions/${p.id}#tiktok`, p.finished_at || p.created_at);
    if (p.queue_note === batch.RESTARTED && p.status === 'draft') add('waits', `${title(p)}: approved, not started`, batch.RESTARTED, '/productions#ready', p.created_at);
  }
  // The latest picture of each slot, when it failed.
  for (const j of all(`SELECT * FROM picture_jobs j WHERE j.status = 'error' AND j.id = (SELECT MAX(x.id) FROM picture_jobs x WHERE x.production_id = j.production_id AND x.target = j.target)`)) {
    add('error', `#${j.production_id}: an AI picture was not made`, j.error, `/productions/${j.production_id}`, j.approved_at);
  }
  return out;
}

// The content flow, as counts and lists. Async: lib/production.js and lib/batch.js reach lib/html.js, which imports this
// file for the sprint menu, so they are loaded when Home asks, not when this file loads.
export async function contentFlow({ now = Date.now() } = {}) {
  const production = await import('./production.js');
  const batch = await import('./batch.js');
  const { deepOf } = await import('./adapt.js');
  const items = all(`SELECT * FROM radar_items WHERE signal != 'study' ORDER BY id`);
  const prods = all('SELECT * FROM productions ORDER BY id');

  const plans = openPlans(items, prods, a => deepOf(a));
  // Drafts whose shot list is written and passes its checks, not in the generate queue: Dumitru approves them. The same
  // list as "Ready to generate" on /productions.
  const approvable = batch.readyDrafts().map(p => ({ id: p.id, title: firstLine(p.title) || `Production #${p.id}`, usd: batch.costOf(p) }));
  const pieces = prods.filter(p => p.status === 'done' && hasMedia(p));
  const ready = pieces.filter(p => !isPosted(p));

  const list = attention({ items, prods, production, batch, now });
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
  const ORDER = ['pickup', 'stuck', 'error', 'fix', 'waits', 'cap'];
  list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.at - a.at);

  return {
    saves: items.length,
    toAdapt: batch.adaptable().map(i => ({ id: i.id, name: i.author_name || `Radar #${i.id}` })),
    waiting: plans.filter(x => x.material),
    toMake: plans.filter(x => !x.material),
    drafts: { list: approvable, usd: Math.round(approvable.reduce((t, d) => t + d.usd, 0) * 100) / 100 },
    ready: ready.map(p => ({ id: p.id, title: firstLine(p.title) || `Production #${p.id}`, inDrafts: Boolean(p.publish_id) })),
    posted: pieces.filter(isPosted).length,
    attention: list,
    cap: { spent, cap },
  };
}

// The one step for the person looking, closest to a post first. Approving a spend is Dumitru's (admin).
export function flowNext(f, admin = true) {
  if (f.ready.length) return { label: `Post the ready pieces · ${f.ready.length}`, why: 'They are made and checked. Downloads come from posts.', href: POST_QUEUE };
  const pick = f.attention.find(x => x.kind === 'pickup');
  if (pick) return { label: 'Pick up a paid video', why: `${pick.label}. Free.`, href: pick.href };
  if (admin && f.drafts.list.length) {
    return { label: `Approve the drafts · ${f.drafts.list.length}`, why: `About ${usd(f.drafts.usd)} in all. Nothing is spent until you approve; archive the ones you do not want.`, href: '/productions#ready' };
  }
  if (f.toMake.length) return { label: `Make “${f.toMake[0].title}”`, why: `${plural(f.toMake.length, 'plan')} ready to make, oldest first.`, href: f.toMake[0].href };
  if (f.waiting.length) return { label: `Film or send for “${f.waiting[0].title}”`, why: f.waiting[0].what, href: f.waiting[0].href };
  if (f.attention.length) return { label: `Fix what needs attention · ${f.attention.length}`, why: f.attention[0].label, href: '/#attention' };
  if (f.toAdapt.length) return { label: `Adapt a save · ${f.toAdapt.length} waiting`, why: 'Give each of its 4 parts a direction, and Claude writes the plan.', href: `/radar/${f.toAdapt[0].id}#parts` };
  return { label: 'Save a video to the Radar', why: 'Every piece starts from a save.', href: '/radar?add=1' };
}

// ---------------------------------------------------------------- the sprint loop (tests)
// For one sprint. `admin` is Dumitru (Gate 1, rules, decisions); anyone else gets the steps they can take.
export function sprintNext(s, admin = true) {
  if (!s) return admin ? { label: 'Start a sprint', why: 'A sprint tests one Core Message from the Radar.', href: '/sprints/new' }
    : { label: 'Save a video to the Radar', why: 'The next sprint starts from what the team saves.', href: '/radar?add=1' };
  if (s.status === 'closed') return { label: 'See what it taught', why: `Sprint ${s.number} is closed.`, href: '/learnings', done: true };
  const by = st => count('SELECT COUNT(*) n FROM concepts WHERE sprint_id = ? AND status = ?', s.id, st);
  const locked = count('SELECT COUNT(*) n FROM test_rules WHERE sprint_id = ? AND locked_at IS NOT NULL', s.id) > 0;
  const total = count('SELECT COUNT(*) n FROM concepts WHERE sprint_id = ?', s.id);
  const variants = count('SELECT COUNT(*) n FROM variants WHERE sprint_id = ?', s.id);
  const decided = count('SELECT COUNT(*) n FROM decisions WHERE sprint_id = ?', s.id);
  const openRound = count(`SELECT COUNT(*) n FROM panel_rounds WHERE sprint_id = ? AND status = 'open'`, s.id) > 0;

  if (!locked) return admin ? { label: 'Lock the test rules', why: 'Before any concept, decide how a winner is judged.', href: `/sprints/${s.id}#rules` }
    : { label: 'Save a video to the Radar', why: 'Dumitru is setting up this sprint.', href: '/radar?add=1' };
  if (s.concepts_status === 'pending') return { label: 'Claude is writing the concepts…', why: 'This takes about a minute.', href: `/sprints/${s.id}#concepts`, busy: true };
  if (!total) return admin ? { label: 'Generate the concepts', why: '12 ideas from the Core Message and the Radar.', href: `/sprints/${s.id}#concepts` }
    : { label: 'Save a video to the Radar', why: 'Concepts for this sprint are not written yet.', href: '/radar?add=1' };
  if (by('proposed') && admin) return { label: `Gate 1 · ${by('proposed')} waiting`, why: 'Decide which ideas sound like FeedMe.', href: '/gates' };
  if (openRound) return { label: 'Gate 2 · the panel is voting', why: admin ? 'Send the links, then wait for the votes.' : 'Cast your vote on each concept.', href: '/gates/panel' };
  if (by('brand_ok')) return admin ? { label: `Open a panel round · ${by('brand_ok')} ready`, why: 'They passed Gate 1 and wait for the panel.', href: '/gates/panel' }
    : { label: 'Gate 2 · waiting for a round', why: 'Dumitru opens the next panel round.', href: '/gates/panel' };
  const ready = all(`SELECT c.id FROM concepts c WHERE c.sprint_id = ? AND c.status = 'panel_ok' AND NOT EXISTS (SELECT 1 FROM variants v WHERE v.concept_id = c.id) ORDER BY c.id`, s.id);
  if (ready.length && !variants) return { label: `Start a test · ${ready.length} ready`, why: 'Upload the video and start a variant.', href: `/concepts/${ready[0].id}` };
  if (variants && !decided) return { label: 'Read the Lab verdict', why: `${variants} variant${variants === 1 ? '' : 's'} in test.`, href: `/sprints/${s.id}/lab` };
  if (decided) return { label: 'Close the sprint', why: 'Write what it taught about the audience.', href: `/sprints/${s.id}/lab#close` };
  return { label: 'Back to the sprint', why: 'Nothing is waiting right now.', href: `/sprints/${s.id}` };
}

// The sprint people are working on: the newest one that is not closed, else the newest.
export const currentSprint = () => one(`SELECT * FROM sprints WHERE status != 'closed' ORDER BY id DESC LIMIT 1`) || one('SELECT * FROM sprints ORDER BY id DESC LIMIT 1');
