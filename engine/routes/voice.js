// The voice of a generated video (lib/voice.js): the shot list's voice lines, a voice picked from a short list (none by
// default), and what was made. The choice changes the estimate; the approver still approves the spend with "Generate".
import { Router } from 'express';
import { json } from '../lib/db.js';
import { html, raw } from '../lib/html.js';
import { requireUser } from '../lib/auth.js';
import * as production from '../lib/production.js';
import * as voice from '../lib/voice.js';

export const voiceRouter = Router();
const back = (res, url, msg, bad = false) => {
  const [to, part] = url.split('#');
  res.redirect(`${to}${to.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${part ? `#${part}` : ''}`);
};

// What a voice costs: at $0.000025 a character, a meme's lines cost a fraction of a cent.
export const voiceCost = usd => (usd < 0.01 ? 'under $0.01' : `about $${usd.toFixed(2)}`);

// On a generated production's page, next to "Generate the video".
export function voiceCard(p, sc) {
  if (p.kind !== 'generate' || !sc) return '';
  const lines = voice.linesOf(sc);
  const made = json(p.voice, null);
  const off = voice.unavailable(production.HYPIT_DIR);
  const open = ['draft', 'error'].includes(p.status) && !production.canPickUp(p) && p.script_status === 'done';
  return html`<section class="card" id="voice"><h2>Voice</h2>
    ${lines.length ? html`<ul class="plain small">${lines.map(l => html`<li>${l.start}–${l.end} s · "${l.text}"</li>`)}</ul>`
    : html`<p class="muted">This shot list has no voice lines, so the video has no voice.</p>`}
    ${made && p.status === 'done' ? html`<p>Spoken by <b>${made.voice_id}</b> (${made.model}), ${voice.timingText(made)}. The captions follow the words, the word being said in pink.</p>` : ''}
    ${p.voice_id && !lines.length ? html`<p class="small warn-text">${p.voice_id} is picked, but there is nothing to say.</p>` : ''}
    ${open && lines.length ? html`
      ${off ? html`<p class="small muted">${off}</p>` : ''}
      <form method="post" action="/productions/${p.id}/voice#voice" class="row">
        <label class="inline">Voice <select name="voice" ${off && !p.voice_id ? raw('disabled') : ''}>
          <option value="">No voice</option>
          ${voice.VOICES.map(v => html`<option value="${v.id}" ${v.id === p.voice_id ? raw('selected') : ''}>${v.id}: ${v.note}</option>`)}</select></label>
        <button ${off && !p.voice_id ? raw('disabled') : ''}>Save the voice</button></form>
      <p class="small muted">The lines above, spoken over the shots by Cloudflare's ${voice.MODEL}: ${voice.characters(sc)} characters at $${voice.RATE} each, ${voiceCost(voice.cost(sc))}.
        Captions follow the spoken words, a few at a time, the word being said in pink. The voice is made first; the video is paid for only when the voice fits its length.</p>` : ''}
  </section>`;
}

voiceRouter.post('/productions/:id/voice', requireUser, (req, res) => {
  const id = Number(req.params.id);
  try {
    production.setVoice(id, String(req.body?.voice || ''));
    back(res, `/productions/${id}#voice`, req.body?.voice ? `The voice is ${req.body.voice}. The estimate includes it.` : 'No voice.');
  } catch (e) { back(res, `/productions/${id}#voice`, e.message, true); }
});
