// "What works, by tag": shares over views for tested organic variants, grouped by the concept's tags.
// Signal, not proof: organic reach is not controlled (creative/6-connect/connect-learnings.md).
import { all } from './db.js';
import { latestMetrics } from './evaluate.js';

const ORGANIC = ['TikTok organic', 'Instagram'];
const DIMENSIONS = [['hook_type', 'hook type'], ['angle_type', 'angle'], ['awareness_stage', 'awareness'], ['format', 'format']];

export function tagStats({ minViews = 500 } = {}) {
  const rows = all(`SELECT v.id, c.hook_type, c.angle_type, c.awareness_stage, c.format FROM variants v
                    JOIN concepts c ON c.id = v.concept_id WHERE v.channel IN (${ORGANIC.map(() => '?').join(',')})`, ...ORGANIC)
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

// The table as prompt text for concept generation; empty without evidence (the prompt says so in its own words).
export function learningsText(stats = tagStats()) {
  if (!stats.length) return '';
  return stats.map(s => `- ${s.dimension} = ${s.value}: share rate ${(s.rate * 100).toFixed(2)}% over ${s.variants} variant${s.variants === 1 ? '' : 's'} (${s.views.toLocaleString('en')} views)`).join('\n')
    + '\nThis is organic signal, not proof: lean toward what works, keep testing the rest.';
}
