// Email from the engine, through Cloudflare Email Sending. The engine runs in the Container, but the send_email binding
// (EMAIL) lives here in the Worker. With EMAIL_VIA=cloudflare the engine posts { from, to: [one address], subject, text,
// html } to http://mail.vetto.internal/send (engine/lib/mail.js, MAIL_RELAY). That hostname exists only inside the
// container network: VettoEngine.outboundByHost (index.js) hands the request to relayMail, so nothing outside the
// container can call it. Kept apart from index.js (no Cloudflare imports), so test/mail-relay.test.js runs in plain Node.
export const MAIL_HOST = 'mail.vetto.internal';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// "Vetto <login@mail.vetto.world>" -> { email, name }; a bare address -> { email }.
export function parseFrom(value) {
  const m = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value || '');
  if (m) return m[1] ? { email: m[2], name: m[1].replace(/^"|"$/g, '') } : { email: m[2] };
  return { email: String(value || '').trim() };
}

export async function relayMail(request, env) {
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/send') return json(404, { message: 'not found' });
  if (!env.EMAIL) return json(503, { message: 'no send_email binding on this Worker' });
  let m;
  try { m = await request.json(); } catch { return json(400, { message: 'the body is not JSON' }); }
  const to = Array.isArray(m?.to) ? m.to : [m?.to];
  if (to.length !== 1 || typeof to[0] !== 'string' || !to[0].includes('@')) return json(400, { message: 'one recipient address' });
  if (typeof m.subject !== 'string' || !m.subject || (typeof m.text !== 'string' && typeof m.html !== 'string')) {
    return json(400, { message: 'subject and text or html' });
  }
  const from = parseFrom(m.from || env.EMAIL_FROM);
  try {
    const sent = await env.EMAIL.send({
      to: to[0], from, subject: m.subject,
      ...(typeof m.text === 'string' ? { text: m.text } : {}),
      ...(typeof m.html === 'string' ? { html: m.html } : {}),
    });
    return json(200, { id: sent?.messageId ?? null });
  } catch (e) {
    console.error(`[mail-relay] ${e.code || 'error'}: ${e.message}`);
    return json(502, { message: `${e.code || 'error'}: ${e.message}` });
  }
}
