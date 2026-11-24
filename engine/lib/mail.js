// Transactional email: login codes, invitations, request notices. One function, send(). Two ways out, per environment:
//   EMAIL_VIA=cloudflare  Cloudflare Email Sending (decision of 24 Nov 2026). The engine runs in a Container, and the
//                         Worker in front of it holds the send_email binding: the engine posts the message to
//                         MAIL_RELAY, a hostname only the container network answers, and cloudflare/src/mail-relay.js
//                         sends it. No key. mail.vetto.world is onboarded for sending in Cloudflare.
//   otherwise             Resend's HTTPS API (decision of 3 Nov 2026) with the secret EMAIL_API_KEY. Without the key and
//                         without EMAIL_VIA nothing is sent: the caller logs the code instead.
// EMAIL_FROM is the sender, e.g. "Vetto <login@mail.vetto.world>". EMAIL_API_URL is only for tests: where the request goes.
const RESEND = 'https://api.resend.com/emails';
export const MAIL_RELAY = 'http://mail.vetto.internal/send';

const viaCloudflare = () => process.env.EMAIL_VIA === 'cloudflare';
export const mailConfigured = () => viaCloudflare() || Boolean(process.env.EMAIL_API_KEY);
export const mailFrom = () => process.env.EMAIL_FROM || 'Vetto <login@mail.vetto.world>';

// Sends one email. Resolves to { sent: true, id } or { sent: false, reason }; never throws, so a mail problem never
// changes what the login page answers (the answer stays neutral).
export async function send({ to, subject, text, html }) {
  if (!mailConfigured()) return { sent: false, reason: 'no EMAIL_API_KEY' };
  const cf = viaCloudflare();
  try {
    const r = await fetch(process.env.EMAIL_API_URL || (cf ? MAIL_RELAY : RESEND), {
      method: 'POST',
      headers: cf ? { 'content-type': 'application/json' }
        : { authorization: `Bearer ${process.env.EMAIL_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: mailFrom(), to: [to], subject, text, ...(html ? { html } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error(`[mail] ${r.status} from the provider: ${body?.message || body?.name || 'no detail'}`);
      return { sent: false, reason: `HTTP ${r.status}` };
    }
    return { sent: true, id: body?.id || null };
  } catch (e) {
    console.error(`[mail] could not reach the provider: ${e.message}`);
    return { sent: false, reason: e.message };
  }
}

// The login code email: the code, how long it works, nothing else from any brand.
export function codeEmail(code) {
  const text = `Your Vetto code is ${code}\n\nIt works for 10 minutes. If you did not ask for it, ignore this email: nobody can sign in without the code.\n`;
  const html = `<div style="font-family:Helvetica Neue,Helvetica,Arial,sans-serif;color:#1c1a1b;font-size:16px;line-height:1.5">
<p>Your Vetto code is</p><p style="font-size:32px;letter-spacing:6px;margin:8px 0 16px"><b>${code}</b></p>
<p>It works for 10 minutes. If you did not ask for it, ignore this email: nobody can sign in without the code.</p></div>`;
  return { subject: `${code} is your Vetto code`, text, html };
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const wrap = body => `<div style="font-family:Helvetica Neue,Helvetica,Arial,sans-serif;color:#1c1a1b;font-size:16px;line-height:1.5">${body}</div>`;

// The invitation email (stage S6): who invited, to which brand (or to make their own), the link, how long it works.
export function inviteEmail({ inviter, brandName = null, role = null, link, days = 7 }) {
  const who = inviter || 'Someone on the Vetto team';
  const as = { owner: 'an owner', editor: 'an editor', viewer: 'a viewer' }[role];
  const what = brandName ? `to work on ${brandName} in Vetto${as ? `, as ${as}` : ''}`
    : 'to Vetto, to set up your own brand';
  const text = `${who} invited you ${what}.\n\nOpen this link to join (it works for ${days} days, once):\n${link}\n\nIf you did not expect this, ignore this email.\n`;
  const html = wrap(`<p>${esc(who)} invited you ${esc(what)}.</p>
<p style="margin:20px 0"><a href="${esc(link)}" style="background:#1c1a1b;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">Join Vetto</a></p>
<p style="font-size:14px;color:#6b6567">It works for ${days} days, once. If you did not expect this, ignore this email.</p>`);
  return { subject: brandName ? `Join ${brandName} in Vetto` : 'You are invited to Vetto', text, html };
}

// To the platform admins: someone asked for access on the sign-in page.
export function requestNoticeEmail({ name, email, note, link }) {
  const text = `${name} (${email}) asked for access to Vetto.${note ? `\n\n"${note}"` : ''}\n\nAccept or decline: ${link}\n`;
  const html = wrap(`<p><b>${esc(name)}</b> (${esc(email)}) asked for access to Vetto.</p>${note ? `<p style="color:#6b6567">“${esc(note)}”</p>` : ''}
<p><a href="${esc(link)}">Accept or decline on People</a></p>`);
  return { subject: `${name} asked for access to Vetto`, text, html };
}
