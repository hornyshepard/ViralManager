// The brand scan (lib/brand-scan.js has the why and the rules), JSON only: piece 1 has no page. The onboarding
// (piece 2) and the Core view (piece 4) call these; until then, staging can try them by hand.
//   POST /core/scan            { link, handles?, paid? } → the scan, at once ({ scan } or { error }); it runs in the background
//   GET  /core/scan.json       the latest scan with its summary, the past ones, and whether the paid part can run
//   GET  /core/scan/:id.json   one scan with its whole evidence bundle
// Starting one: an owner or an editor (or Vetto staff). The paid part (Scrape Creators credits) is money: an owner or staff.
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { B } from '../lib/brand-context.js';
import * as scans from '../lib/brand-scan.js';

export const brandScanRouter = Router();

const roleOf = req => req.membership?.role ?? null;
const canStart = req => ['owner', 'editor', 'staff'].includes(roleOf(req));
const canPay = req => ['owner', 'staff'].includes(roleOf(req));

brandScanRouter.post('/core/scan', requireUser, async (req, res) => {
  if (!canStart(req)) return res.status(403).json({ error: 'Only the brand\'s owner or an editor starts a scan.' });
  const b = req.body || {};
  if (b.paid && !canPay(req)) return res.status(403).json({ error: 'Only the brand\'s owner turns on the paid part of a scan.' });
  try {
    res.json({ scan: await scans.start(B(), { link: b.link, handles: b.handles, paid: Boolean(b.paid), userId: req.user.id }) });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : 'The scan could not start.' });
  }
});

brandScanRouter.get('/core/scan.json', requireUser, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ latest: scans.latest(B()), past: scans.list(B()), stages: scans.STAGES, paidReady: scans.paidReady(), maxCredits: scans.maxCredits() });
});

brandScanRouter.get('/core/scan/:id.json', requireUser, (req, res) => {
  const s = scans.scan(req.params.id, B(), { bundle: true });
  if (!s) return res.status(404).json({ error: 'No such scan.' });
  res.set('Cache-Control', 'no-store');
  res.json({ scan: s });
});
