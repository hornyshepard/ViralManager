// Radar → Patterns: the saves grouped by one anatomy label, with medians and how many saves each number rests on
// (after creator-lab's research view). It describes the saves in the sample; it does not prove what made a video work.
import { all, json } from './db.js';
import { B } from './brand-context.js';
import * as anatomy from './anatomy.js';

const known = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function median(values) {
  const a = values.filter(known).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = (a.length - 1) / 2;
  return (a[Math.floor(m)] + a[Math.ceil(m)]) / 2;
}
const stat = values => ({ median: median(values), n: values.filter(known).length });

// yt-dlp gives upload_date as YYYYMMDD. Unknown stays unknown (null), never zero.
export function ageDays(stats, now = Date.now()) {
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(String(stats?.upload_date || ''));
  return d ? (now - Date.UTC(+d[1], +d[2] - 1, +d[3])) / 864e5 : null;
}

// One row per analyzed save, with what Patterns needs. A label from an older schema counts as unlabeled.
export function rows(now = Date.now()) {
  return all(`SELECT id, url, platform, signal, author_name, territory, analysis, pack, duplicate_of FROM radar_items WHERE brand_id = ? AND analysis_status = 'done' ORDER BY id`, B())
    .map(r => {
      const a = json(r.analysis, {}), p = json(r.pack, null);
      const s = p && !p.failed ? p.stats || {} : {};
      return { id: r.id, url: r.url, platform: r.platform, author: r.author_name, territory: r.territory, duplicate: Boolean(r.duplicate_of),
        anatomy: anatomy.current(a.anatomy) ? a.anatomy : null, older: anatomy.current(a.anatomy) && a.anatomy.version !== anatomy.VERSION,
        source: r.signal === 'study' ? 'study' : 'save', format: a.format_name || null,
        outlier: p?.creator?.outlier ?? null, shareRate: s.share_rate ?? null, views: s.views ?? null, likes: s.likes ?? null, age: ageDays(s, now) };
    });
}

// Groups for one dimension. Every excluded save is counted with its reason.
// source: 'save' (picked by the curator: biased toward what we like) or 'study' (an account's recent videos).
export function group(list, dimension, { platform = 'all', source = 'all', minAgeDays = 7, minConfidence = 0, dedupe = true } = {}) {
  const excluded = { platform: 0, source: 0, duplicate: 0, unlabeled: 0, older: 0, young: 0, unsure: 0 };
  const kept = [];
  for (const r of list) {
    if (platform !== 'all' && r.platform !== platform) { excluded.platform++; continue; }
    if (source !== 'all' && r.source !== source) { excluded.source++; continue; }
    if (dedupe && r.duplicate) { excluded.duplicate++; continue; }
    if (!r.anatomy) { excluded.unlabeled++; continue; }
    // A video younger than this is still gaining views; its numbers are not comparable yet.
    if (minAgeDays && r.age !== null && r.age < minAgeDays) { excluded.young++; continue; }
    const l = r.anatomy.labels[dimension];
    if (!l) { excluded.older++; continue; }   // labelled before this dimension existed
    if (l.value === 'unclear' || l.confidence < minConfidence) { excluded.unsure++; continue; }
    kept.push({ ...r, value: l.value, confidence: l.confidence });
  }
  const buckets = new Map();
  for (const r of kept) (buckets.get(r.value) || buckets.set(r.value, []).get(r.value)).push(r);
  const summary = items => ({ n: items.length, outlier: stat(items.map(i => i.outlier)), shareRate: stat(items.map(i => i.shareRate)),
    views: stat(items.map(i => i.views)), likes: stat(items.map(i => i.likes)) });
  const groups = [...buckets].map(([value, items]) => ({
    value, items: items.sort((a, b) => (b.outlier ?? -1) - (a.outlier ?? -1)), ...summary(items),
  })).sort((a, b) => b.n - a.n || (b.outlier.median ?? -1) - (a.outlier.median ?? -1));
  return { dimension, groups, all: summary(kept), excluded, ageUnknown: kept.filter(r => r.age === null).length };
}

export const outdated = list => list.filter(r => !r.anatomy).map(r => r.id);
// Labelled with v1: everything but offer, proof and objection.
export const older = list => list.filter(r => r.older).map(r => r.id);
