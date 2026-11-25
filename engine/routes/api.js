// The brand's API for Claude (and any agent), 25 Nov 2026: what a person does on Signal → Links and Signal → Experiments,
// as JSON, so the three tests run through Vetto while the team works in Claude (tools/vetto-mcp wraps it as MCP tools).
// A key is a membership's own token (memberships.api_token): it names one person in one brand, so every call reads and
// writes that brand only. The key is made on Signal → Experiments ("Claude's key"); making a new one ends the old.
//   GET  /api/v1/brand                    who the key is, the brand, its money, the A/B rule
//   GET  /api/v1/links                    the tracked links with their taps;  POST /api/v1/links  a new link
//   GET  /api/v1/experiments              every experiment with its arms, rounds, A/B call, weeks and totals
//   POST /api/v1/experiments              a new one;  POST /api/v1/experiments/:id  its settings
//   POST /api/v1/experiments/:id/arms     a new arm (with its link code);  POST /api/v1/arms/:id/stop
//   POST /api/v1/days                     one arm (id or link code), one day: spend, impressions, clicks, outcomes, revenue
// Viewers read; owners and editors write. Nothing here spends, posts or starts an ad.
// Cloudflare Access must let /api/v1/* through (system/CLOUDFLARE.md, the public paths): the key is the lock.
import { Router } from 'express';
import { one, today } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { limit } from '../lib/ratelimit.js';
import * as links from '../lib/links.js';
import * as ex from '../lib/experiments.js';
import { shortUrl } from './links.js';

export const apiRouter = Router();

const keyOf = req => /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1]?.trim() || null;
// The member a key names, in the brand the request runs for (lib/brand-request.js keyBrand chose it from the same key).
export function keyMember(req) {
  const t = keyOf(req);
  if (!t) return null;
  return one(`SELECT m.user_id, m.role, u.name FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.api_token = ? AND m.brand_id = ? AND m.removed_at IS NULL AND u.disabled_at IS NULL`, t, B()) || null;
}
const WRITERS = new Set(['owner', 'editor']);

apiRouter.use('/api/v1', limit({ name: 'api-v1', max: 120, windowMs: 60 * 1000, message: 'Too many calls: at most 120 a minute.' }), (req, res, next) => {
  let m = null;
  try { m = keyMember(req); } catch { m = null; }  // no brand for the key: lib/brand-request.js let it through without one
  if (!m) return res.status(401).json({ ok: false, error: 'No valid key. Make one on Signal → Experiments, then send it as Authorization: Bearer <key>.' });
  if (req.method !== 'GET' && !WRITERS.has(m.role)) return res.status(403).json({ ok: false, error: `A ${m.role} reads only; an owner or an editor writes.` });
  req.member = m;
  res.set('Cache-Control', 'no-store');
  next();
});

const ok = (res, body) => res.json({ ok: true, ...body });
const wrap = fn => (req, res) => {
  try { fn(req, res); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
};

// ---------------------------------------------------------------- what the numbers look like outside
const linkOut = l => ({ id: l.id, code: l.code, url: shortUrl(l.code), label: l.label, kind: l.kind, sends_to: links.targetOf(l),
  taps_7_days: l.clicks7 ?? undefined, taps: l.clicks ?? undefined, last_tap: l.lastClick ?? undefined });
const totalsOut = t => ({ spend: t.spend, impressions: t.impressions, clicks: t.clicks, clicks_per_dollar: t.clicksPerUsd, outcomes: t.outcomes,
  revenue: t.revenue, roas: t.roas, cost_per_outcome: t.costPerOutcome });
const armOut = a => ({ id: a.id, round: a.round, label: a.label, kind: a.kind, code: a.code, url: a.code ? shortUrl(a.code) : null,
  stopped: Boolean(a.stopped_at), totals: totalsOut(a.t),
  days: a.days.map(d => ({ day: d.day, spend: d.spend, impressions: d.impressions, clicks: d.clicks, clicks_from: d.clicksFrom, outcomes: d.outcomes, revenue: d.revenue })) });
export const reportOut = r => ({
  id: r.experiment.id, name: r.experiment.name, question: r.experiment.question, outcome: r.experiment.outcome,
  value_each: r.experiment.value_each, status: r.experiment.status,
  totals: totalsOut(r.total), this_week: totalsOut(r.thisWeek), last_week: totalsOut(r.lastWeek),
  weeks: r.weeks.map(w => ({ week_of: w.week, ...totalsOut(w.t) })),
  rounds: r.rounds.map(x => ({ round: x.round, call: { verdict: x.call.verdict, winner_arm: x.call.winner ?? null, keep_arm: x.call.keep ?? null, ratio: x.call.ratio ?? null, why: x.call.why },
    arms: x.arms.map(armOut) })),
});

// ---------------------------------------------------------------- the calls
apiRouter.get('/api/v1/brand', (req, res) => {
  const ctx = brandCtx();
  ok(res, { brand: { id: B(), slug: req.brand?.slug, name: req.brand?.name, currency: ctx.market?.currency || 'USD', today: today() },
    you: { name: req.member.name, role: req.member.role },
    tracked_links: Boolean(ctx.capabilities?.tracked_links), default_link_target: ctx.links?.target || null,
    ab_rule: { min_impressions_per_arm: ex.RULE.minImpressions, clicks_per_dollar_ratio: ex.RULE.ratio } });
});

apiRouter.get('/api/v1/links', (req, res) => ok(res, { links: links.list().map(linkOut) }));
apiRouter.post('/api/v1/links', wrap((req, res) => {
  const l = links.add(req.body || {}, req.member.user_id);
  ok(res, { link: linkOut(l) });
}));

apiRouter.get('/api/v1/experiments', (req, res) => ok(res, { experiments: ex.reports().map(reportOut) }));
apiRouter.post('/api/v1/experiments', wrap((req, res) => {
  const e = ex.create(req.body || {}, req.member.user_id);
  ok(res, { experiment: reportOut(ex.report(e.id)) });
}));
apiRouter.post('/api/v1/experiments/:id/arms', wrap((req, res) => {
  const a = ex.addArm(req.params.id, req.body || {}, req.member.user_id);
  ok(res, { arm: { id: a.id, round: a.round, label: a.label, kind: a.kind, code: a.code, url: a.code ? shortUrl(a.code) : null } });
}));
apiRouter.post('/api/v1/experiments/:id', wrap((req, res) => {
  const e = ex.update(req.params.id, req.body || {});
  if (!e) return res.status(404).json({ ok: false, error: 'That experiment is not in Vetto.' });
  ok(res, { experiment: reportOut(ex.report(e.id)) });
}));
apiRouter.post('/api/v1/arms/:id/stop', wrap((req, res) => {
  const a = ex.arm(req.params.id);
  if (!a) return res.status(404).json({ ok: false, error: 'That arm is not in Vetto.' });
  ok(res, { stopped: ex.stopArm(a.id) });
}));
// One arm, one day. The arm by its id, or by its link code (the ct in the ad). A field left out keeps what was there.
apiRouter.post('/api/v1/days', wrap((req, res) => {
  const b = req.body || {};
  const a = b.arm ? ex.arm(b.arm) : b.code ? ex.armByCode(b.code) : null;
  if (!a) return res.status(404).json({ ok: false, error: 'Name the arm: arm (its id) or code (its link code).' });
  const pick = Object.fromEntries(['day', 'spend', 'impressions', 'clicks', 'outcomes', 'revenue'].filter(k => k in b).map(k => [k, b[k]]));
  const d = ex.saveDay(a.id, pick, { userId: req.member.user_id, source: 'api' });
  ok(res, { saved: d, experiment: reportOut(ex.report(a.experiment_id)) });
}));

apiRouter.use('/api/v1', (req, res) => res.status(404).json({ ok: false, error: `No call ${req.method} ${req.originalUrl}.` }));
