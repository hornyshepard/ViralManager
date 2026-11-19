// What the team chose (5 Oct 2026: the brand is found over time, and people decide). Read from what the platform
// already records, with no tracking of its own:
// - the adaptations they developed, filmed or made a carousel from (productions by save and adaptation; not the
//   shot lists written automatically when a save arrives), and the plans they saved from the chat;
// - what they wrote in the adaptation chat; Gate 1 yes and no, with the reason;
// - the words they changed on carousels and statics, against what was proposed;
// - the warnings they went past (the overrides table, when it exists);
// - what they said no to, and why (the taste log, lib/taste.js): a suggestion dismissed, a save archived, a remix passed
//   over…, with the one line of why they gave;
// - what they posted, and how it did (metric_snapshots): a TikTok video linked to its piece, a post marked by hand or
//   made outside Vetto (manual_posts, the daily log in lib/results-log.js), a test variant; with its account and its
//   format when they are known. The posts with numbers, ranked by share rate, are the results.
// teamChoices() is the short text the prompts get, as preference and never as a rule; learning() is the Brand brain's
// "What we're learning"; proposals.suggest() turns it into rule changes a person can use or dismiss.
import { one, all, json } from './db.js';
import { B } from './brand-context.js';
import { postFormatStats, FORMAT_KIND } from './learnings.js';
import * as taste from './taste.js';
import { memoryLines } from './learning/memory.js';

const KIND = { generate: 'AI footage', carousel: 'a carousel', static: 'a static', variant: 'variants' };
const cut = (s, n = 70) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const hasTable = name => Boolean(one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, name));
// Demo text never reaches a prompt or the rulebook.
const real = list => list.filter(x => !x.text.includes('[demo]'));
const madeAs = (p, ad) => (p.kind !== 'upload' ? KIND[p.kind] || p.kind : p.upload_source === 'outside' ? 'a post made outside Vetto'
  : ad?.route === 'original' ? 'the original video' : p.upload_kind === 'photo' ? 'their own photo' : 'their own footage');

const hasColumn = (table, column) => hasTable(table) && all(`PRAGMA table_info(${table})`).some(c => c.name === column);
// The latest numbers of a posted piece, as words: "1,200 views, share rate 1.50%". Each is its last known value: a
// snapshot typed in the evening may hold only some of them.
function numbers(column, id) {
  const last = k => one(`SELECT ${k} AS v FROM metric_snapshots WHERE ${column === 'variant' ? 'variant_id' : 'production_id'} = ? AND brand_id = ? AND ${k} IS NOT NULL
    ORDER BY taken_at DESC, id DESC LIMIT 1`, id, B())?.v ?? null;
  const views = last('views');
  if (!views) return { views: 0, rate: null, text: '' };
  const rate = (last('shares') || 0) / views;
  return { views, rate, text: `${views.toLocaleString('en')} views, share rate ${(rate * 100).toFixed(2)}%` };
}
// Where a post is and what it is, in a few words: " on Meme, format "skit"", or ''.
function postFacts(accountId, productionId) {
  const on = accountId && hasTable('social_accounts') ? one('SELECT name FROM social_accounts WHERE id = ? AND brand_id = ?', accountId, B())?.name : null;
  const format = productionId && hasTable('precedents') ? one(`SELECT p.value FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id
    WHERE p.brand_id = ? AND p.kind = ? AND e.production_id = ? ORDER BY e.id DESC LIMIT 1`, B(), FORMAT_KIND, productionId)?.value : null;
  return `${on ? ` on ${on}` : ''}${format ? `${on ? ',' : ''} format "${cut(format, 40)}"` : ''}`;
}

// Every post, newest first, `limit` of each kind: { name, href, at, n (numbers), facts, text }.
function posts(limit) {
  const acct = hasColumn('productions', 'account_id') ? 'p.account_id' : 'NULL';
  const linked = all(`SELECT p.id, p.title, COALESCE(p.tiktok_linked_at, p.finished_at, p.created_at) AS at, ${acct} AS account_id FROM productions p
    WHERE p.brand_id = ? AND p.tiktok_video_id IS NOT NULL ORDER BY p.id DESC LIMIT ?`, B(), limit);
  const marked = hasTable('manual_posts') ? all(`SELECT p.id, p.title, MAX(m.posted_at) AS at, COALESCE(${acct}, MAX(m.account_id)) AS account_id
    FROM manual_posts m JOIN productions p ON p.id = m.production_id AND p.brand_id = m.brand_id WHERE p.brand_id = ? AND p.tiktok_video_id IS NULL GROUP BY p.id ORDER BY at DESC LIMIT ?`, B(), limit) : [];
  return [
    ...[...linked, ...marked].map(p => ({ n: numbers('production', p.id), href: `/productions/${p.id}`, name: cut(p.title, 60), at: String(p.at || ''), facts: postFacts(p.account_id, p.id) })),
    ...all(`SELECT v.id, v.sprint_id, v.created_at, c.hook FROM variants v JOIN concepts c ON c.id = v.concept_id AND c.brand_id = v.brand_id WHERE v.brand_id = ? AND v.tiktok_video_id IS NOT NULL ORDER BY v.id DESC LIMIT ?`, B(), limit)
      .map(v => ({ n: numbers('variant', v.id), href: `/sprints/${v.sprint_id}/lab`, name: cut(v.hook, 60), at: String(v.created_at || ''), facts: '' })),
  ].sort((a, b) => b.at.localeCompare(a.at)).map(x => ({ ...x, text: `posted "${x.name}"${x.facts}${x.n.text ? ` (${x.n.text})` : ''}` }));
}

// The results: the posts with numbers (at least MIN_VIEWS views, so a handful of views is no rate), best share rate
// first, and the weakest when there are more than three. Signal, not proof: organic reach is not controlled.
export const MIN_VIEWS = 100;
function results(pool) {
  const measured = pool.filter(x => x.n.rate !== null && x.n.views >= MIN_VIEWS).sort((a, b) => b.n.rate - a.n.rate || b.n.views - a.n.views);
  const said = x => `"${x.name}"${x.facts}: ${(x.n.rate * 100).toFixed(2)}% shared, ${x.n.views.toLocaleString('en')} views`;
  return [...measured.slice(0, 3).map(x => ({ ...x, text: said(x) })),
    ...(measured.length > 3 ? [{ ...measured.at(-1), weakest: true, text: `weakest ${said(measured.at(-1))}` }] : [])];
}

// Every kind of choice, newest first, `limit` of each. Each entry is { text, href, ... }.
export function collect({ limit = 6 } = {}) {
  // One entry per adaptation, with every way it was made (a carousel and their own footage).
  const byAdaptation = new Map();
  const source = hasColumn('productions', 'upload_source') ? 'p.upload_source' : 'NULL';
  for (const p of all(`SELECT p.id, p.kind, p.upload_kind, ${source} AS upload_source, p.radar_item_id, p.adaptation, p.title, p.variant_axis, p.parent_id, r.analysis
    FROM productions p LEFT JOIN radar_items r ON r.id = p.radar_item_id AND r.brand_id = ?
    WHERE p.brand_id = ? AND COALESCE(p.auto, 0) = 0 AND p.radar_item_id IS NOT NULL ORDER BY p.id DESC LIMIT ?`, B(), B(), limit * 4)) {
    const key = `${p.radar_item_id}:${p.adaptation ?? `p${p.parent_id ?? p.id}`}:${p.kind === 'variant' ? p.variant_axis : ''}`;
    const ad = p.adaptation !== null ? json(p.analysis, null)?.adaptations?.[p.adaptation] : null;
    const e = byAdaptation.get(key) || byAdaptation.set(key, { href: `/productions/${p.id}`, name: cut(ad?.title || p.title, 60), variant: p.kind === 'variant' ? p.variant_axis || 'new' : null, ways: [] }).get(key);
    if (!e.variant && !e.ways.includes(madeAs(p, ad))) e.ways.push(madeAs(p, ad));
  }
  const developed = [...byAdaptation.values()].map(e => ({ ...e,
    text: e.variant ? `made ${e.variant} variants of "${e.name}"` : `developed "${e.name}" as ${e.ways.join(' and ')}` }));
  const saved = all(`SELECT id, radar_item_id, plan FROM adapt_messages WHERE brand_id = ? AND role = 'assistant' AND saved_as IS NOT NULL ORDER BY id DESC LIMIT ?`, B(), limit)
    .map(m => ({ href: `/radar/${m.radar_item_id}`, text: `saved the chat plan "${cut(json(m.plan, {})?.title, 60)}"` }));
  const asked = all(`SELECT id, radar_item_id, text FROM adapt_messages WHERE brand_id = ? AND role = 'user' ORDER BY id DESC LIMIT ?`, B(), limit)
    .map(m => ({ href: `/radar/${m.radar_item_id}`, text: `wrote "${cut(m.text, 90)}"` }));
  const gate = all(`SELECT g.vote, g.reason, c.id, c.hook FROM gate_votes g JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id WHERE g.brand_id = ? AND g.gate = 1 ORDER BY g.id DESC LIMIT ?`, B(), limit)
    .map(g => ({ yes: g.vote === 1, reason: g.reason || '', href: `/concepts/${g.id}`,
      text: g.vote ? `passed "${cut(g.hook, 60)}" at Gate 1` : `rejected "${cut(g.hook, 60)}" at Gate 1${g.reason ? ` because ${cut(g.reason, 80)}` : ''}` }));
  // The results are ranked over the last 30 posts of each kind, not only the newest few.
  const pool = real(posts(Math.max(limit, 30)));
  return { developed: real(developed).slice(0, limit), saved: real(saved), asked: real(asked), gate: real(gate), edits: real(edits(limit)),
    overrides: real(overrides(limit)), posted: pool.slice(0, limit), results: results(pool), pool, saidNo: saidNo(limit) };
}

// What they said no to, and why (lib/taste.js), newest first: only the nos with a reason. Gate 1's own reasons stay in
// its line. Each links to the thing when it still has a page (a deleted variant has none).
const HREF = { radar_save: id => `/radar/${id}`, older_saves: () => '/radar?archived=1', remix: id => `/ideas/${id}`, pictures: id => `/productions/${id}`,
  character_frame: id => `/characters/swaps/${id}` };
const saidNo = limit => taste.recent({ limit, verdict: 'no' }).map(r => ({ href: r.ref_id && HREF[r.kind] ? HREF[r.kind](r.ref_id) : null,
  reason: r.reason, kind: r.kind, text: taste.sentence(r) }));

// The words a person changed: a carousel's slides against the adaptation's on-screen words, a static's headline
// against the ad suggestion's hook it was made from.
function edits(limit) {
  const out = [];
  for (const p of all(`SELECT id, brief, slides FROM productions WHERE brand_id = ? AND kind = 'carousel' AND brief IS NOT NULL ORDER BY id DESC LIMIT ?`, B(), limit)) {
    const beats = json(p.brief, {})?.timed_beats || [];
    (json(p.slides, []) || []).forEach((s, i) => {
      const was = String(beats[i]?.on_screen || '').trim(), now = String(s?.text || '').trim();
      if (was && now && was !== now) out.push({ href: `/productions/${p.id}`, text: `changed "${cut(was, 50)}" to "${cut(now, 50)}" on a carousel` });
    });
  }
  for (const p of all(`SELECT id, design FROM productions WHERE brand_id = ? AND kind = 'static' AND design IS NOT NULL ORDER BY id DESC LIMIT ?`, B(), limit)) {
    const d = json(p.design, {});
    if (!d?.ad?.set) continue;
    const hook = json(one('SELECT data FROM ad_suggestions WHERE id = ? AND brand_id = ?', d.ad.set, B())?.data, {})?.ads?.[d.ad.n]?.hook;
    const now = String(d.words?.headline || '').trim();
    if (hook && now && hook.trim() !== now) out.push({ href: `/productions/${p.id}`, text: `changed the ad hook "${cut(hook, 50)}" to "${cut(now, 50)}" on a static` });
  }
  return out.slice(0, limit);
}

// The warnings a person went past (lib/overrides.js, when it is there).
function overrides(limit) {
  if (!hasTable('overrides')) return [];
  try {
    return all('SELECT kind, ref_id, note FROM overrides WHERE brand_id = ? ORDER BY id DESC LIMIT ?', B(), limit)
      .map(o => ({ href: null, text: `went past the "${cut(String(o.kind).replace(/_/g, ' '), 40)}" warning${o.note ? `: ${cut(o.note, 80)}` : ''}` }));
  } catch { return []; }
}

// ---------------------------------------------------------------- for the prompts
// The results come first, so a long chat never pushes them out of the 1,200 characters; then what they said no to, and why.
const LINES = [['results', 'Their results, best share rate first'], ['saidNo', 'What they said no to, and why'], ['developed', 'They developed'], ['saved', 'They saved from the chat'],
  ['asked', 'They wrote in the chat'], ['gate', 'Gate 1'], ['edits', 'They changed the words'], ['overrides', 'They went past warnings'],
  ['posted', 'They posted']];
const strip = t => t.replace(/^(developed|saved the chat plan|wrote|posted|went past the|No to) /, '');
export const MAX_CHARS = 1200;

// "What the team chose recently", under 1,200 characters, or '' when there is nothing yet. Preference, not rule:
// the prompts frame it that way (claude.teamBlock).
export function teamChoices({ limit = 4 } = {}) {
  const c = collect({ limit });
  const lines = LINES.filter(([k]) => c[k].length).map(([k, label]) => `- ${label}: ${c[k].map(x => (k === 'gate' || k === 'edits' ? x.text.replace(/ at Gate 1/, '') : strip(x.text))).join('; ')}.`);
  let out = '';
  for (const l of lines) {
    const room = MAX_CHARS - out.length - 1;
    if (room < 40) break;
    out += `${out ? '\n' : ''}${l.length > room ? `${l.slice(0, room - 1).trimEnd()}…` : l}`;
  }
  // What Vetto learned (lib/learning/memory.js, its own MEMORY_MAX), only with learning on and only when there is some.
  const mem = memoryLines();
  if (mem.length) out += `${out ? '\n' : ''}${mem.join('\n')}`;
  return out;
}

// ---------------------------------------------------------------- for the Brand brain
// The patterns, as plain lines with links: what the team leans toward, then the recent choices themselves.
export function learning({ limit = 6 } = {}) {
  const c = collect({ limit });
  const out = [];
  const made = c.developed.filter(x => !x.variant);
  const ways = Map.groupBy(made.flatMap(x => x.ways.map(w => ({ w, href: x.href }))), x => x.w);
  const top = [...ways].sort((a, b) => b[1].length - a[1].length)[0];
  if (made.length >= 2 && top?.[1].length >= 2) out.push({ text: `What you develop is most often made as ${top[0]} (${top[1].length} of ${made.length}).`, href: top[1][0].href });
  if (c.gate.length) {
    const no = c.gate.filter(g => !g.yes);
    out.push({ text: `Gate 1: ${c.gate.length - no.length} yes, ${no.length} no${no.some(g => g.reason) ? `. Why no: ${no.filter(g => g.reason).map(g => cut(g.reason, 50)).join('; ')}` : ''}.`, href: '/gates' });
  }
  // What they said no to, and why: the reasons they give most (once one comes back), then the newest ones.
  if (c.saidNo.length) {
    const often = taste.chips({ limit: 3 }).filter(x => x.n >= 2);
    out.push({ text: `What you said no to, and why${often.length ? ` (most often: ${often.map(x => `"${cut(x.reason, 40)}" ${x.n} times`).join(', ')})` : ''}:`, href: null, head: true });
    for (const x of c.saidNo.slice(0, 4)) out.push({ text: `${x.text}.`, href: x.href, no: true });
  }
  const best = c.pool.filter(p => p.n.rate !== null && p.n.views >= MIN_VIEWS).sort((a, b) => b.n.rate - a.n.rate)[0];
  if (best) out.push({ text: `Best share rate so far: "${best.name}" (${best.n.text}).`, href: best.href });
  // The posts' share rate by the format the team typed (lib/learnings.js), once two formats can be compared.
  const byFormat = postFormatStats({ minViews: MIN_VIEWS });
  if (byFormat.length >= 2) out.push({ text: `By format: ${byFormat.map(f => `"${f.value}" ${(f.rate * 100).toFixed(2)}% shared over ${f.posts} ${f.posts === 1 ? 'post' : 'posts'}`).join('; ')}.`, href: '/to-post/posted' });
  for (const k of ['developed', 'saved', 'asked', 'edits', 'overrides', 'posted']) {
    for (const x of c[k].slice(0, 3)) out.push({ text: `${x.text[0].toUpperCase()}${x.text.slice(1)}.`, href: x.href });
  }
  return out;
}
