// studio: the judge blind test. Each candidate model scores the cover of the brand's past posts from the picture and the
// caption alone (never a number); Spearman's rho between its score and the real views says how well it orders posts the way
// people did. The model with the best rho wins, the cheapest within 0.05 of the best. A run is one brand, one account's
// posts, paid by ask() (counted as text by lib/spend.js, from the generation log), and refused before any call when the brand
// is at its cap (spend.guard('text')). Each call asks the cap again in ask(), so a run that reaches it ends its calls there.
// Two sources: 'own', the brand's own posts against their views; 'radar', the brand's radar saves with trend numbers against
// their outperformance, plays ÷ max(followers, 1000) (the brief's formula). Radar is the default until own posts reach MIN_POSTS.
import fs from 'node:fs';
import path from 'node:path';
import { one, all, run as sql, addColumn } from './db.js';
import { B, withBrand } from './brand-context.js';
import * as spend from './spend.js';
import * as production from './production.js';
import * as carousel from './carousel.js';
import * as tiktok from './tiktok.js';
import { judgePost } from './prompts/carousel-ai.js';
import { rubricScore } from './hard-rules.js';
import { spearman, engagement, pickWinner } from './judge.js';
import { MIN_FOLLOWERS } from './trends.js';   // also makes trend_videos and trend_snapshots
import * as shelf from './radar-archive.js';
import { coverFile } from './radar-focus.js';
import * as router from './router.js';
import './tiktok-store.js';   // tiktok_videos and their snapshots

sql(`CREATE TABLE IF NOT EXISTS judge_runs (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'error')), models TEXT, n INTEGER, result TEXT,
  cost_usd REAL DEFAULT 0, error TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT
)`);
sql(`CREATE TABLE IF NOT EXISTS judge_scores (
  run_id INTEGER NOT NULL, brand_id INTEGER NOT NULL REFERENCES brands(id), model TEXT NOT NULL, video_id TEXT NOT NULL, score REAL,
  scores TEXT, notes TEXT, had_image INTEGER, ok INTEGER, error TEXT, cost_usd REAL, ms INTEGER, PRIMARY KEY (run_id, model, video_id)
)`);
addColumn('judge_runs', 'source', "TEXT NOT NULL DEFAULT 'own'");

export const MIN_POSTS = 10;
export const PARALLEL = 4;
export const CALL_USD = 0.004;   // one judge call, for the estimate and for a call with no price
export const COVER_MAX = 8 * 1024 * 1024;
const MEDIA = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

// The models the person may test: the list in ENGINE_JUDGE_MODELS, or the configured one alone.
export const CANDIDATES = () => {
  const list = String(process.env.ENGINE_JUDGE_MODELS || '').split(',').map(s => s.trim()).filter(Boolean);
  return list.length ? [...new Set(list)] : [router.route('judge', { asked: true }).model];
};

export const SOURCES = ['own', 'radar'];
export const TARGET_LABEL = { own: 'ρ views', radar: 'ρ outperformance' };

// The posts of a source, each with `target`, the number the model's score is ranked against.
// own: the brand's posts that were not boosted, each with its latest numbers that have views; the target is the views.
// radar: the brand's saves (not archived, not a study, not a duplicate) whose TikTok video has trend numbers with plays;
// views are the plays, and the target is the outperformance. One row per video.
export function postsFor({ source = 'own' } = {}) {
  if (source === 'radar') return radarPosts();
  return ownPosts().map(p => ({ ...p, target: p.views }));
}
const ownPosts = () => all(`SELECT v.video_id, v.caption, v.production_id, v.account_ref, s.views, s.likes, s.comments, s.shares
  FROM tiktok_videos v JOIN metric_snapshots s ON s.id = (
    SELECT id FROM metric_snapshots WHERE brand_id = v.brand_id AND video_id = v.video_id AND views IS NOT NULL AND source IN ('business', 'display', 'demo', 'tiktok')
    ORDER BY source = 'tiktok', taken_at DESC, id DESC LIMIT 1)
  WHERE v.brand_id = ? AND v.boosted = 0 ORDER BY v.video_id`, B());

const tiktokIdOf = i => i.video_id || String(i.source || '').match(/^trend:(\d+)$/)?.[1] || String(i.url || '').match(/\/(?:video|photo)\/(\d+)/)?.[1] || null;
function radarPosts() {
  const items = all(`SELECT id, url, video_id, source, title, pack FROM radar_items WHERE brand_id = ? AND signal != 'study' AND ${shelf.NOT_ARCHIVED}
    AND duplicate_of IS NULL ORDER BY id`, B());
  const byVideo = new Map();
  for (const i of items) { const t = tiktokIdOf(i); if (t && !byVideo.has(String(t))) byVideo.set(String(t), i); }
  const ids = [...byVideo.keys()];
  const out = [];
  for (let k = 0; k < ids.length; k += 400) {
    const part = ids.slice(k, k + 400);
    const rows = all(`SELECT v.id, v."desc" AS caption, s.plays, s.likes, s.comments, s.shares, s.followers
      FROM trend_videos v JOIN trend_snapshots s ON s.brand_id = v.brand_id AND s.video_id = v.id AND s.rowid =
        (SELECT x.rowid FROM trend_snapshots x WHERE x.brand_id = v.brand_id AND x.video_id = v.id AND x.plays IS NOT NULL ORDER BY x.taken_at DESC, x.rowid DESC LIMIT 1)
      WHERE v.brand_id = ? AND v.id IN (${part.map(() => '?').join(',')})`, B(), ...part);
    for (const r of rows) {
      const item = byVideo.get(String(r.id));
      out.push({ video_id: String(r.id), caption: r.caption || item.title || '', radar_item: item, views: r.plays, likes: r.likes,
        comments: r.comments, shares: r.shares, target: r.plays / Math.max(r.followers ?? 0, MIN_FOLLOWERS) });
    }
  }
  return out.sort((a, b) => (a.video_id < b.video_id ? -1 : 1));
}
// Radar when the brand's own posts are too few for the test.
export const defaultSource = () => (ownPosts().length >= MIN_POSTS ? 'own' : 'radar');

export const estimate = (models, n) => Math.round((Array.isArray(models) ? models.length : Number(models)) * n * CALL_USD * 1e4) / 1e4;

export const runs = () => all('SELECT * FROM judge_runs WHERE brand_id = ? ORDER BY id DESC LIMIT 20', B());
export const latest = () => one("SELECT * FROM judge_runs WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1", B()) || null;

// Refuses before any money is spent. The run itself is run(id), started by launch() in the background.
export function start({ models, userId = null, source = defaultSource() } = {}) {
  if (!SOURCES.includes(source)) throw new Error(`Not a source: ${source}`);
  const asked = [...new Set((models || []).map(m => String(m).trim()).filter(Boolean))];
  if (asked.length < 2) throw new Error('The test needs at least 2 models.');
  const known = CANDIDATES();
  const unknown = asked.find(m => !known.includes(m));
  if (unknown) throw new Error(`Not a model on the list: ${unknown}`);
  const n = postsFor({ source }).length;
  if (n < MIN_POSTS) throw new Error(source === 'radar' ? `Only ${n} radar saves have plays; the test needs ${MIN_POSTS}.` : `Only ${n} posts have views; the test needs ${MIN_POSTS}.`);
  if (one("SELECT id FROM judge_runs WHERE brand_id = ? AND status = 'running'", B())) throw new Error('A test is already running.');
  spend.guard('text', estimate(asked, n));
  return Number(sql('INSERT INTO judge_runs (brand_id, status, models, n, created_by, source) VALUES (?, ?, ?, ?, ?, ?)', B(), 'running', JSON.stringify(asked), n, userId, source).lastInsertRowid);
}

// In the background, as this brand. Errors end the run with its message.
export function launch(runId) {
  const brand = B();
  return withBrand(brand, () => run(runId)).catch(e => console.error('[judge-run]', e.message));
}

// A restart ends a run: it was kept in memory only, so it is marked as an error and the person may start again.
export const recover = () => sql(`UPDATE judge_runs /* every brand */ SET status = 'error', error = 'Interrupted by a restart.', finished_at = CURRENT_TIMESTAMP WHERE status = 'running'`).changes;

// A cover picture from a URL: images only, 8 MB at most, held in memory and never stored. Null when it is not usable.
export async function fetchCover(url) {
  if (!/^https:\/\//i.test(String(url || ''))) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
  if (Number(res.headers.get('content-length')) > COVER_MAX) return null;
  const chunks = [];
  let size = 0;
  for await (const c of res.body) {
    size += c.length;
    if (size > COVER_MAX) { try { await res.body.cancel(); } catch { /* already closed */ } return null; }
    chunks.push(c);
  }
  return { media_type: type, data: Buffer.concat(chunks).toString('base64') };
}

// The picture of a post: the first slide of its production, else TikTok's cover (urls from one lookup per account).
function slideImage(productionId) {
  const p = productionId ? production.get(productionId) : null;
  const file = p?.kind === 'carousel' ? carousel.slidesOf(p)[0]?.file : null;
  const full = file && production.fileOf(p, file);
  if (!full || !fs.existsSync(full)) return null;
  return { media_type: MEDIA[path.extname(full).toLowerCase()] || 'image/png', data: fs.readFileSync(full).toString('base64') };
}
// A radar save's cover (radarFocus.coverFile), at most COVER_MAX. Null when it has none.
async function radarImage(item) {
  const file = item ? await coverFile(item) : null;
  if (!file || !fs.existsSync(file) || fs.statSync(file).size > COVER_MAX) return null;
  return { media_type: MEDIA[path.extname(file).toLowerCase()] || 'image/jpeg', data: fs.readFileSync(file).toString('base64') };
}
async function coverUrls(posts) {
  const urls = new Map();
  const byAccount = new Map();
  for (const p of posts) if (!slideImage(p.production_id)) byAccount.set(p.account_ref ?? '', [...(byAccount.get(p.account_ref ?? '') || []), p.video_id]);
  for (const [ref, ids] of byAccount) {
    for (let i = 0; i < ids.length; i += 20) {
      try { for (const v of await tiktok.queryVideos(ids.slice(i, i + 20), ref || undefined)) if (v?.id) urls.set(String(v.id), v.cover_image_url); } catch { /* no cover: caption only */ }
    }
  }
  return urls;
}

export async function run(runId) {
  const row = one('SELECT * FROM judge_runs WHERE id = ? AND brand_id = ?', Number(runId), B());
  if (!row) throw new Error('This test does not exist.');
  try {
    const models = JSON.parse(row.models);
    const source = row.source || 'own';
    const posts = postsFor({ source });
    const urls = source === 'own' ? await coverUrls(posts) : new Map();
    const images = new Map();   // one picture per post, read once for every model
    const imageOf = p => {
      if (!images.has(p.video_id)) images.set(p.video_id, (async () => {
        try { return source === 'radar' ? await radarImage(p.radar_item) : slideImage(p.production_id) || await fetchCover(urls.get(p.video_id)); } catch { return null; }
      })());
      return images.get(p.video_id);
    };
    const summary = [];
    for (const model of models) {
      const from = one('SELECT COALESCE(MAX(id), 0) AS id FROM generations /* every brand */').id;
      const put = (p, f) => sql(`INSERT OR REPLACE INTO judge_scores (run_id, brand_id, model, video_id, score, scores, notes, had_image, ok, error, ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, row.id, B(), model, p.video_id, f.score ?? null, f.scores ? JSON.stringify(f.scores) : null,
      f.notes ?? null, f.image ? 1 : 0, f.ok ? 1 : 0, f.error ?? null, f.ms);
      let next = 0;
      const worker = async () => {
        while (next < posts.length) {
          const p = posts[next++];
          const t0 = Date.now();
          const image = await imageOf(p);
          try {
            const r = await judgePost({ image, caption: p.caption || '', askOpts: { model, routeModel: model } });
            const score = rubricScore(r.scores);
            if (score === null) put(p, { image, ok: false, error: 'The model gave no usable scores.', ms: Date.now() - t0 });
            else put(p, { image, ok: true, score, scores: r.scores, notes: r.notes, ms: Date.now() - t0 });
          } catch (e) { put(p, { image, ok: false, error: String(e.message).slice(0, 300), ms: Date.now() - t0 }); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, posts.length) }, worker));
      // What this model's calls cost: read from the generation log (a call without a price counts at CALL_USD).
      const g = one(`SELECT COUNT(*) AS calls, SUM(cost_usd) AS usd FROM generations WHERE brand_id = ? AND task = 'judge' AND model = ? AND id > ?`, B(), model, from);
      const cost = g.calls ? (g.usd || g.calls * CALL_USD) : 0;
      sql('UPDATE judge_scores SET cost_usd = ? WHERE run_id = ? AND brand_id = ? AND model = ?', g.calls ? cost / g.calls : 0, row.id, B(), model);
      const okRows = all('SELECT video_id, score FROM judge_scores WHERE run_id = ? AND brand_id = ? AND model = ? AND ok = 1', row.id, B(), model);
      const byId = new Map(posts.map(p => [p.video_id, p]));
      const scored = okRows.map(r => ({ score: r.score, p: byId.get(r.video_id) })).filter(x => x.p);
      const eng = scored.filter(x => engagement(x.p) !== null);
      const rhoTarget = spearman(scored.map(x => x.score), scored.map(x => x.p.target));
      summary.push({
        model, rho_target: rhoTarget, ...(source === 'own' ? { rho_views: rhoTarget } : {}),
        rho_engagement: spearman(eng.map(x => x.score), eng.map(x => engagement(x.p))),
        n: scored.length, failed: posts.length - scored.length, cost_usd: Math.round(cost * 1e6) / 1e6,
      });
    }
    const result = { source, target: TARGET_LABEL[source], models: summary, winner: pickWinner(summary.map(m => ({ ...m, rho_views: m.rho_target }))), cost_usd: Math.round(summary.reduce((s, m) => s + m.cost_usd, 0) * 1e6) / 1e6 };
    sql(`UPDATE judge_runs SET status = 'done', result = ?, cost_usd = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, JSON.stringify(result), result.cost_usd, row.id, B());
  } catch (e) {
    sql(`UPDATE judge_runs SET status = 'error', error = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND brand_id = ?`, String(e.message).slice(0, 300), row.id, B());
  }
}
