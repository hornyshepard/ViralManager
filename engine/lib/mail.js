// Transactional email: login codes now, invitations later (stage S6). One function, send(), through Resend's HTTPS API
// (PLAN-CONTURI-BRANDURI.md section 4; decision of 3 Nov 2026: Resend, from mail.vetto.world). Switching provider changes
// this file only.
//
// Settings, per environment (Cloudflare secrets and vars, never a file in the repository):
//   EMAIL_API_KEY  the provider's sending-only key. Without it nothing is sent: the caller logs the code instead.
//   EMAIL_FROM     the sender, e.g. "Vetto <login@mail.vetto.world>".
//   EMAIL_API_URL  only for tests: where the request goes (default Resend's /emails).
const RESEND = 'https://api.resend.com/emails';

export const mailConfigured = () => Boolean(process.env.EMAIL_API_KEY);
export const mailFrom = () => process.env.EMAIL_FROM || 'Vetto <login@mail.vetto.world>';

// Sends one email. Resolves to { sent: true, id } or { sent: false, reason }; never throws, so a mail problem never
// changes what the login page answers (the answer stays neutral).
export async function send({ to, subject, text, html }) {
  if (!mailConfigured()) return { sent: false, reason: 'no EMAIL_API_KEY' };
  try {
    const r = await fetch(process.env.EMAIL_API_URL || RESEND, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.EMAIL_API_KEY}`, 'content-type': 'application/json' },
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
