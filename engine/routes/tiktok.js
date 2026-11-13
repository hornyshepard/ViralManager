// The TikTok statistics dashboard's routes, read by the dashboard page's script (page and GET routes: Task 7 adds them here).
//   POST /tiktok/target.json { month: 'YYYY-MM', views }  → the brand's views-per-month target. Owners and editors only.
// A target is a whole number, 0 or more; no target is null (lib/tiktok-store.js), and no default number lives in code.
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { membershipOf } from '../lib/onboarding.js';
import * as store from '../lib/tiktok-store.js';

export const tiktokRouter = Router();

tiktokRouter.post('/tiktok/target.json', requireUser, (req, res) => {
  const m = membershipOf(req.user, req.session);
  if (!m || !['owner', 'editor'].includes(m.role)) return res.status(403).json({ error: 'Only a brand owner or editor can set the target.' });
  const { month, views } = req.body || {};
  try { store.setTarget(m.brand_id, 'views', month, views, req.user.id); }
  catch (e) { return res.status(400).json({ error: e.message }); }   // setTarget's sentences: "A month looks like 2026-11." / "A target is a whole number, 0 or more."
  res.json({ ok: true, month, views: Number(views) });
});
