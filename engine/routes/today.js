// The Hub's "Today's options" card: the daily set (lib/daily-set.js) and the person's pick.
//   POST /today/pick { set, k, why }  → records the pick (owners and editors) and goes to the picked carousel's covers.
//        An unknown set or option is a 404 (another brand's set is unknown too); a second pick is a 400.
//   POST /today/build                  → admin only, "Make today's set now": builds today's set. The spend cap is checked
//        inside build; its refusal is shown as it is. The cover rounds go on in the background.
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import { requireRole } from '../lib/brand-request.js';
import { membershipOf } from '../lib/onboarding.js';
import * as daily from '../lib/daily-set.js';

export const todayRouter = Router();
const canEdit = m => Boolean(m && ['owner', 'editor'].includes(m.role));

todayRouter.post('/today/pick', requireUser, (req, res) => {
  if (!canEdit(membershipOf(req.user, req.session))) return res.status(403).send('Only a brand owner or editor can pick.');
  const { set, k, why, why_chip: chip } = req.body || {};   // the typed reason wins over a ticked quick answer
  try {
    const r = daily.pick(set, k, { userId: req.user.id, why: String(why || '').trim() || chip });
    res.redirect(`/productions/${r.productionId}#covers`);
  } catch (e) {
    res.status(/does not exist/.test(e.message) ? 404 : 400).send(e.message);
  }
});

todayRouter.post('/today/build', requireUser, requireRole('owner'), async (req, res, next) => {
  try {
    const r = await daily.build(new Date(), { userId: req.user.id });
    // No new options: the set was there already (said so), or it failed (the card says why).
    const made = !r.options && daily.today()?.set.status !== 'error';
    res.redirect(`/?ok=${encodeURIComponent(r.options ? `Today's set has ${r.options} ${r.options === 1 ? 'option' : 'options'}.` : made ? 'Today\'s set is already made.' : 'Today\'s set was not made. The card says why.')}`);
  } catch (e) {
    if (/no daily options/.test(e.message)) return res.status(400).send(e.message);
    next(e);
  }
});
