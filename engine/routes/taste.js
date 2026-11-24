// The taste log's route (lib/taste.js): "What's off?" after a no (whyToast() in lib/html.js). A route that
// says no records it (taste.record) and answers with askWhy(its address, the row's id); the page then asks why, once.
// The answer comes back here: in the background (public/fx/toast.js, JSON) or as a plain form post (back to the page).
import { Router } from 'express';
import { requireUser } from '../lib/auth.js';
import * as taste from '../lib/taste.js';

export const tasteRouter = Router();

// The address a no answers with: its own, plus ?why=<the taste row>. The #part stays at the end.
export function askWhy(url, id) {
  if (!id) return url;
  const [path, hash] = String(url).split('#');
  return `${path}${path.includes('?') ? '&' : '?'}why=${Number(id)}${hash ? `#${hash}` : ''}`;
}

// Only a page of this app: "/radar?x=1", never "//elsewhere" or a full address.
const localBack = b => (/^\/(?![/\\])\S*$/.test(String(b ?? '')) ? String(b) : '/');
export const NOTED = 'Noted. Vetto reads it as a precedent, not a rule.';

tasteRouter.post('/taste/:id', requireUser, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  // the set reasons tapped (pick, one or more), a reason the team gave before (chip), and the words typed (reason)
  const picked = [].concat(req.body?.pick ?? [], req.body?.chip ?? []);
  const reason = taste.compose(picked, req.body?.reason);
  const saved = reason ? taste.explain(req.params.id, reason, { userId: req.user.id }) : false;
  if (req.get('X-Vetto-Why')) return res.json({ ok: saved, text: saved ? NOTED : reason ? 'It was not saved: this no has a reason already, or it is not yours.' : '' });
  const back = new URL(localBack(req.body?.back), 'http://x');
  for (const k of ['why', 'ok', 'err']) back.searchParams.delete(k);
  if (saved) back.searchParams.set('ok', NOTED);
  res.redirect(`${back.pathname}${back.search}`);
});
