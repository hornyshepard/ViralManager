// What the team chose (5 Oct 2026: the brand is found over time, and people decide). Read from what the platform
// already records, with no tracking of its own:
// - the adaptations they developed, filmed or made a carousel from (productions by save and adaptation; not the
//   shot lists written automatically when a save arrives), and the plans they saved from the chat;
// - what they wrote in the adaptation chat; Gate 1 yes and no, with the reason;
// - the words they changed on carousels and statics, against what was proposed;
// - the warnings they went past (the overrides table, when it exists);
// - what they posted, and how it did (metric_snapshots).
// teamChoices() is the short text the prompts get, as preference and never as a rule; learning() is the Brand brain's
// "What we're learning"; proposals.suggest() turns it into rule changes a person can use or dismiss.
import { one, all, json } from './db.js';

const KIND = { generate: 'AI footage', carousel: 'a carousel', static: 'a static', variant: 'variants' };
const cut = (s, n = 70) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const hasTable = name => Boolean(one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, name));
// Demo text never reaches a prompt or the rulebook.
const real = list => list.filter(x => !x.text.includes('[demo]'));
const madeAs = (p, ad) => (p.kind !== 'upload' ? KIND[p.kind] || p.kind : ad?.route === 'original' ? 'the original video'
  : p.upload_kind === 'photo' ? 'their own photo' : 'their own footage');

// The latest numbers of a posted piece, as words: "1,200 views, share rate 1.50%".
function numbers(column, id) {
  const m = one(`SELECT views, shares FROM metric_snapshots WHERE ${column === 'variant' ? 'variant_id' : 'production_id'} = ? ORDER BY id DESC LIMIT 1`, id);
  if (!m?.views) return { views: 0, rate: null, text: '' };
  const rate = (m.shares || 0) / m.views;
  return { views: m.views, rate, text: `${m.views.toLocaleString('en')} views, share rate ${(rate * 100).toFixed(2)}%` };
}

// Every kind of choice, newest first, `limit` of each. Each entry is { text, href, ... }.
export function collect({ limit = 6 } = {}) {
  // One entry per adaptation, with every way it was made (a carousel and their own footage).
  const byAdaptation = new Map();
  for (const p of all(`SELECT p.id, p.kind, p.upload_kind, p.radar_item_id, p.adaptation, p.title, p.variant_axis, p.parent_id, r.analysis
    FROM productions p LEFT JOIN radar_items r ON r.id = p.radar_item_id
    WHERE COALESCE(p.auto, 0) = 0 AND p.radar_item_id IS NOT NULL ORDER BY p.id DESC LIMIT ?`, limit * 4)) {
    const key = `${p.radar_item_id}:${p.adaptation ?? `p${p.parent_id ?? p.id}`}:${p.kind === 'variant' ? p.variant_axis : ''}`;
    const ad = p.adaptation !== null ? json(p.analysis, null)?.adaptations?.[p.adaptation] : null;
    const e = byAdaptation.get(key) || byAdaptation.set(key, { href: `/productions/${p.id}`, name: cut(ad?.title || p.title, 60), variant: p.kind === 'variant' ? p.variant_axis || 'new' : null, ways: [] }).get(key);
    if (!e.variant && !e.ways.includes(madeAs(p, ad))) e.ways.push(madeAs(p, ad));
  }
  const developed = [...byAdaptation.values()].map(e => ({ ...e,
    text: e.variant ? `made ${e.variant} variants of "${e.name}"` : `developed "${e.name}" as ${e.ways.join(' and ')}` }));
  const saved = all(`SELECT id, radar_item_id, plan FROM adapt_messages WHERE role = 'assistant' AND saved_as IS NOT NULL ORDER BY id DESC LIMIT ?`, limit)
    .map(m => ({ href: `/radar/${m.radar_item_id}`, text: `saved the chat plan "${cut(json(m.plan, {})?.title, 60)}"` }));
  const asked = all(`SELECT id, radar_item_id, text FROM adapt_messages WHERE role = 'user' ORDER BY id DESC LIMIT ?`, limit)
    .map(m => ({ href: `/radar/${m.radar_item_id}`, text: `wrote "${cut(m.text, 90)}"` }));
  const gate = all(`SELECT g.vote, g.reason, c.id, c.hook FROM gate_votes g JOIN concepts c ON c.id = g.concept_id WHERE g.gate = 1 ORDER BY g.id DESC LIMIT ?`, limit)
    .map(g => ({ yes: g.vote === 1, reason: g.reason || '', href: `/concepts/${g.id}`,
      text: g.vote ? `passed "${cut(g.hook, 60)}" at Gate 1` : `rejected "${cut(g.hook, 60)}" at Gate 1${g.reason ? ` because ${cut(g.reason, 80)}` : ''}` }));
  const posted = [
    ...all(`SELECT id, title FROM productions WHERE tiktok_video_id IS NOT NULL ORDER BY id DESC LIMIT ?`, limit)
      .map(p => ({ n: numbers('production', p.id), href: `/productions/${p.id}`, name: cut(p.title, 60) })),
    ...all(`SELECT v.id, v.sprint_id, c.hook FROM variants v JOIN concepts c ON c.id = v.concept_id WHERE v.tiktok_video_id IS NOT NULL ORDER BY v.id DESC LIMIT ?`, limit)
      .map(v => ({ n: numbers('variant', v.id), href: `/sprints/${v.sprint_id}/lab`, name: cut(v.hook, 60) })),
  ].map(x => ({ ...x, text: `posted "${x.name}"${x.n.text ? ` (${x.n.text})` : ''}` })).slice(0, limit);
  return { developed: real(developed).slice(0, limit), saved: real(saved), asked: real(asked), gate: real(gate), edits: real(edits(limit)),
    overrides: real(overrides(limit)), posted: real(posted) };
}

// The words a person changed: a carousel's slides against the adaptation's on-screen words, a static's headline
// against the ad suggestion's hook it was made from.
function edits(limit) {
  const out = [];
  for (const p of all(`SELECT id, brief, slides FROM productions WHERE kind = 'carousel' AND brief IS NOT NULL ORDER BY id DESC LIMIT ?`, limit)) {
    const beats = json(p.brief, {})?.timed_beats || [];
    (json(p.slides, []) || []).forEach((s, i) => {
      const was = String(beats[i]?.on_screen || '').trim(), now = String(s?.text || '').trim();
      if (was && now && was !== now) out.push({ href: `/productions/${p.id}`, text: `changed "${cut(was, 50)}" to "${cut(now, 50)}" on a carousel` });
    });
  }
  for (const p of all(`SELECT id, design FROM productions WHERE kind = 'static' AND design IS NOT NULL ORDER BY id DESC LIMIT ?`, limit)) {
    const d = json(p.design, {});
    if (!d?.ad?.set) continue;
    const hook = json(one('SELECT data FROM ad_suggestions WHERE id = ?', d.ad.set)?.data, {})?.ads?.[d.ad.n]?.hook;
    const now = String(d.words?.headline || '').trim();
    if (hook && now && hook.trim() !== now) out.push({ href: `/productions/${p.id}`, text: `changed the ad hook "${cut(hook, 50)}" to "${cut(now, 50)}" on a static` });
  }
  return out.slice(0, limit);
}

// The warnings a person went past (lib/overrides.js, when it is there).
function overrides(limit) {
  if (!hasTable('overrides')) return [];
  try {
    return all('SELECT kind, ref_id, note FROM overrides ORDER BY id DESC LIMIT ?', limit)
      .map(o => ({ href: null, text: `went past the "${cut(String(o.kind).replace(/_/g, ' '), 40)}" warning${o.note ? `: ${cut(o.note, 80)}` : ''}` }));
  } catch { return []; }
}

// ---------------------------------------------------------------- for the prompts
const LINES = [['developed', 'They developed'], ['saved', 'They saved from the chat'], ['asked', 'They wrote in the chat'],
  ['gate', 'Gate 1'], ['edits', 'They changed the words'], ['overrides', 'They went past warnings'], ['posted', 'They posted']];
const strip = t => t.replace(/^(developed|saved the chat plan|wrote|posted|went past the) /, '');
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
  const best = c.posted.filter(p => p.n.rate !== null).sort((a, b) => b.n.rate - a.n.rate)[0];
  if (best) out.push({ text: `Best share rate so far: "${best.name}" (${best.n.text}).`, href: best.href });
  for (const k of ['developed', 'saved', 'asked', 'edits', 'overrides', 'posted']) {
    for (const x of c[k].slice(0, 3)) out.push({ text: `${x.text[0].toUpperCase()}${x.text.slice(1)}.`, href: x.href });
  }
  return out;
}
