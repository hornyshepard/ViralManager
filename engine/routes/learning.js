// The learning proposals that wait for a yes (lib/learning/store.js), decided on the Hub.
//   POST /learning/proposals/:id { decision: 'approve' | 'reject' }  → admin only. Records decide/keep or decide/veto in the
//        ledger and, on approve, runs the kind's apply hook (store.APPLY). An unknown id (another brand's too) is a 404, an
//        already decided proposal a 409. Answers { ok, proposal }.
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { requireRole } from '../lib/brand-request.js';
import * as ledger from '../lib/ledger.js';
import * as store from '../lib/learning/store.js';

export const learningRouter = Router();
const DECISIONS = { approve: ['approved', 'keep'], reject: ['rejected', 'veto'] };

learningRouter.post('/learning/proposals/:id', requireUser, requireRole('owner'), (req, res, next) => {
  const d = DECISIONS[req.body?.decision];
  if (!d) return res.status(400).json({ error: 'decision must be approve or reject' });
  const p = store.proposal(req.params.id);
  if (!p) return res.status(404).json({ error: 'No such proposal.' });
  if (p.status !== 'pending') return res.status(409).json({ error: `Already ${p.status}.` });
  try {
    const proposal = store.decideProposal(p.id, d[0], req.user.id);
    if (proposal.status !== d[0]) return res.status(409).json({ error: `Already ${proposal.status}.` });   // decided meanwhile
    ledger.record({ userId: req.user.id }, { kind: 'decide', action: d[1], subject: { type: 'learning_proposal', id: String(p.id) },
      dedupeKey: `learning_proposal:${p.id}`, payload: { what: p.title || p.kind, proposal_kind: p.kind } });
    if (d[0] === 'approved') store.APPLY[p.kind]?.(proposal, req.user.id);
    res.json({ ok: true, proposal: { id: proposal.id, kind: proposal.kind, status: proposal.status, decided_at: proposal.decided_at } });
  } catch (e) { next(e); }
});
