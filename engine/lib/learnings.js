// "What works, by tag": shares over views for tested organic variants, grouped by the concept's tags, and for the posts
// (the daily log, lib/results-log.js), grouped by the format the team typed.
// Signal, not proof: organic reach is not controlled (creative/6-connect/connect-learnings.md).
import { one, all, pieceRows } from './db.js';
import { B } from './brand-context.js';
import { latestMetrics } from './evaluate.js';

const ORGANIC = ['TikTok organic', 'Instagram'];
const DIMENSIONS = [['hook_type', 'hook type'], ['angle_type', 'angle'], ['awareness_stage', 'awareness'], ['format', 'format']];
const hasTable = name => Boolean(one(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, name));
// The precedent kind of the content format the team types for a post (lib/precedents.js KINDS).
export const FORMAT_KIND = 'content_format';

export function tagStats({ minViews = 500 } = {}) {
  const rows = all(`SELECT v.id, c.hook_type, c.angle_type, c.awareness_stage, c.format FROM variants v
                    JOIN concepts c ON c.id = v.concept_id AND c.brand_id = v.brand_id WHERE v.brand_id = ? AND v.channel IN (${ORGANIC.map(() => '?').join(',')})`, B(), ...ORGANIC)
    .map(r => ({ ...r, m: latestMetrics(r.id) }))
    .filter(r => (r.m.views || 0) >= minViews);
  const out = [];
  for (const [key, label] of DIMENSIONS) {
    const groups = {};
    for (const r of rows) {
      const value = r[key];
      if (!value) continue;
      const g = (groups[value] ||= { dimension: label, key, value, variants: 0, views: 0, shares: 0 });
      g.variants++; g.views += r.m.views; g.shares += r.m.shares || 0;
    }
    out.push(...Object.values(groups).map(g => ({ ...g, rate: g.views ? g.shares / g.views : 0 }))
      .sort((a, b) => b.rate - a.rate));
  }
  return out;
}

// The posts by content format: every posted piece (a linked TikTok video, or a post marked by hand or made outside Vetto)
// with a content format (FORMAT_KIND) and at least `minViews` views, its last known views and shares. Best rate first.
export function postFormatStats({ minViews = 100 } = {}) {
  if (!hasTable('precedents') || !hasTable('manual_posts')) return [];
  const last = (id, k) => one(`SELECT ${k} AS v FROM metric_snapshots WHERE production_id = ? AND brand_id = ? AND ${k} IS NOT NULL AND ${pieceRows()} ORDER BY taken_at DESC, id DESC LIMIT 1`, id, B())?.v ?? null;
  const groups = new Map();
  for (const r of all(`SELECT e.production_id AS id, (SELECT p2.value FROM precedent_evidence e2 JOIN precedents p2 ON p2.id = e2.precedent_id
      WHERE p2.brand_id = p.brand_id AND p2.kind = ? AND e2.production_id = e.production_id ORDER BY e2.id DESC LIMIT 1) AS value
    FROM precedent_evidence e JOIN precedents p ON p.id = e.precedent_id WHERE p.brand_id = ? AND p.kind = ? AND e.production_id IN
      (SELECT production_id FROM manual_posts WHERE brand_id = p.brand_id UNION SELECT id FROM productions WHERE brand_id = p.brand_id AND tiktok_video_id IS NOT NULL) GROUP BY e.production_id`, FORMAT_KIND, B(), FORMAT_KIND)) {
    const views = last(r.id, 'views');
    if (!views || views < minViews) continue;
    const g = groups.get(r.value) || groups.set(r.value, { dimension: 'post format', key: 'post_format', value: r.value, posts: 0, views: 0, shares: 0 }).get(r.value);
    g.posts++; g.views += views; g.shares += last(r.id, 'shares') || 0;
  }
  return [...groups.values()].map(g => ({ ...g, rate: g.shares / g.views })).sort((a, b) => b.rate - a.rate || b.views - a.views);
}

// The table as prompt text for concept generation; empty without evidence (the prompt says so in its own words).
export function learningsText(stats = tagStats(), posts = postFormatStats()) {
  if (!stats.length && !posts.length) return '';
  const line = (s, n, unit) => `- ${s.dimension} = ${s.value}: share rate ${(s.rate * 100).toFixed(2)}% over ${n} ${unit}${n === 1 ? '' : 's'} (${s.views.toLocaleString('en')} views)`;
  return [...stats.map(s => line(s, s.variants, 'variant')), ...posts.map(s => line(s, s.posts, 'post'))].join('\n')
    + '\nThis is organic signal, not proof: lean toward what works, keep testing the rest.';
}
