// Making ads (lib/ad-video.js, lib/library-adapt.js):
// - POST /units/:id/ads/:set/:i/video: "Make the video ad" on an ad card. On its piece: a free variant with the ad's words,
//   then its 4:5 and 1:1. A new creative: the shot list (one Claude call), then the production page's approval;
// - POST /productions/:id/make-ad: "Make an ad from this" on a finished piece: a free video ad and a static draft;
// - POST /library/adapt: "Adapt this ad" on the Ads library: a Radar save from the winning ad, then its analysis.
import { Router } from 'express';
import { html, raw } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import { modes } from '../lib/config.js';
import { SCRIPT_DURATIONS } from '../lib/claude.js';
import * as adVideo from '../lib/ad-video.js';
import * as libraryAdapt from '../lib/library-adapt.js';
import { limit } from '../lib/ratelimit.js';
import { spawn } from '../lib/jobs.js';
import { brandingSelect, endClipOf } from './productions.js';
import { mascotOf } from '../lib/shots.js';
import { brandCtx } from '../lib/brand-kit-store.js';

export const adMaking = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};
// Back only to a page of this app: a unit, a production or the library.
const local = (v, fallback) => (typeof v === 'string' && /^\/(?:units\/c?\d+|productions\/\d+|library)(?:[?#][\w=&%.+:#-]*)?$/.test(v) ? v : fallback);
// The analysis is a paid Claude call: a generous cap per hour stops a runaway loop, not the team.
const adaptLimit = limit({ name: 'library-adapt', max: 60, windowMs: 60 * 60 * 1000, message: 'Too many ads adapted this hour. Try again later.' });

// ---------------------------------------------------------------- on the pages
// On an ad card (routes/units.js): free on its piece; a new creative writes its shot list first.
export function videoAdForm(unitId, setId, i, a, piece) {
  const action = `/units/${unitId}/ads/${setId}/${i}/video`;
  if (adVideo.pieceOf(a) !== null && !piece) return html`<p class="small muted">Its piece #${adVideo.pieceOf(a)} is gone, so there is no video ad to make from it.</p>`;
  if (piece) {
    return html`<form method="post" action="${action}" class="row small"><button ${piece.finished ? '' : raw('disabled')}>Make the video ad</button>
      <span class="muted">${piece.finished ? `Free: its hook and button over #${piece.id}'s footage, then 4:5 and 1:1.` : `Once #${piece.id} is finished.`}</span></form>`;
  }
  const mascot = mascotOf(brandCtx());
  return html`<form method="post" action="${action}" class="row small">
    ${mascot ? html`<label class="check" title="Only when the owner or an approver said yes to ${mascot.name} in this piece"><input type="checkbox" name="mascot" value="1"> with ${mascot.name}</label>` : ''}
    ${brandingSelect(adVideo.brandingFor(a))}
    <select name="duration" aria-label="Length">${SCRIPT_DURATIONS.map(d => html`<option value="${d}" ${d === 10 ? raw('selected') : ''}>${d} s</option>`)}</select>
    <button>Make the video ad</button>
    <span class="muted">${modes.claude === 'demo' ? 'Demo mode: the shot list is a placeholder, at no cost.' : 'One Claude call writes the shot list.'} The video is generated only after the owner or an approver approves its estimate.</span></form>`;
}

// On a finished piece's card (routes/units.js).
export const makeAdForm = (p, backTo) => html`<form method="post" action="/productions/${p.id}/make-ad" class="row small">
  <input type="hidden" name="back" value="${backTo}"><button>Make an ad from this</button>
  <span class="muted">Free: a video ad with a "${adVideo.DEFAULT_CTA}" end card, its 4:5 and 1:1, and a static draft.</span></form>`;

// On a library card (routes/library.js): the save made from it, or the button with its cost.
export function adaptView(x, adapted, here) {
  const id = adapted.get(x.id);
  if (id) return html`<p class="small ex-adapted">Adapted: <a href="/radar/${id}">Radar save #${id}</a> · <a href="/units/${id}">its content unit</a></p>`;
  return html`<form method="post" action="/library/adapt" class="ex-adapt row small" data-busy="Saving it to the Radar…">
    <input type="hidden" name="example" value="${x.id}"><input type="hidden" name="back" value="${here}#ex-${x.id}">
    <button class="small">Adapt this ad</button><span class="muted">${libraryAdapt.costLine(x)}</span></form>`;
}

// ---------------------------------------------------------------- the clicks
adMaking.post('/units/:id/ads/:set/:i/video', requireUser, async (req, res) => {
  const unitId = Number(req.params.id);
  const setId = Number(req.params.set);
  const i = Number(req.params.i);
  const to = `/units/${unitId}?set=${setId}#ad-${i + 1}`;
  try {
    const { set, ad } = adVideo.adAt(setId, i);
    if (set.radar_item_id !== unitId) throw new Error('This ad suggestion does not exist.');
    if (adVideo.pieceOf(ad) !== null) {
      const id = await adVideo.fromPiece(setId, i, { userId: req.user.id });
      spawn(adVideo.render(id));
      return back(res, to, `Making video ad #${id} on its piece, then its 4:5 and 1:1. Free; the page updates by itself.`);
    }
    const id = adVideo.develop(setId, i, { mascot: req.body.mascot === '1', duration: Number(req.body.duration), branding: req.body.branding,
      endClip: endClipOf(req.body), userId: req.user.id });
    spawn(adVideo.writeScript(id));
    res.redirect(`/productions/${id}`);
  } catch (e) { back(res, to, e.message, true); }
});

adMaking.post('/productions/:id/make-ad', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  const to = local(req.body.back, `/productions/${id}`);
  try {
    const r = await adVideo.fromAnyPiece(id, { userId: req.user.id });
    spawn(adVideo.render(r.video));
    back(res, to, `Making video ad #${r.video} with its 4:5 and 1:1, free.${r.image ? ` Static #${r.image} is a draft: open it to pick the layouts and draw.` : ''}`);
  } catch (e) { back(res, to, e.message, true); }
});

adMaking.post('/library/adapt', requireUser, adaptLimit, (req, res) => {
  const to = local(req.body.back, '/library');
  try {
    const r = libraryAdapt.adapt(String(req.body.example ?? ''), { userId: req.user.id });
    res.redirect(`/radar/${r.id}?ok=${encodeURIComponent(r.duplicate ? `Already in the Radar as #${r.id}.`
      : `Saved to the Radar${r.media ? '' : ' from the ad\'s picture and words'}. The analysis is starting and reads its 4 parts; then you choose a direction for each.`)}`);
  } catch (e) { back(res, to, e.message, true); }
});
