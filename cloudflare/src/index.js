// The Worker in front of the Vetto engine. Every request goes to one Container that runs the engine and the Hypit
// worker (Dockerfile at the repository root). The database is SQLite on the container's disk, streamed to R2 by
// Litestream, so there is exactly one instance: one writer (system/CLOUDFLARE.md).
import { Container, getContainer } from '@cloudflare/containers';
import { mediaHost } from './media-host.js';
import { MAIL_HOST, relayMail } from './mail-relay.js';
import { engineEnv, fingerprint, forwarded, outdated, sendToEngine, WANT, OUTDATED } from './engine-fetch.js';

export class VettoEngine extends Container {
  defaultPort = 8787;
  // A container asleep costs nothing, but it loses its disk and processes: it sleeps after 30 minutes without
  // requests, and only when the engine says nothing runs.
  sleepAfter = '30m';
  enableInternet = true;

  constructor(ctx, env) {
    super(ctx, env);
    this.envVars = engineEnv(env);
    this.version = env.VERSION?.timestamp;
  }

  async onStart() {
    await this.ctx.storage.put('envFingerprint', await fingerprint(this.envVars));
  }

  // `wrangler secret put` and every deploy make a new Worker version, but a running container keeps the values it
  // started with. The first request of a new version checks them once; when they changed and the engine is idle,
  // the container stops and this request starts it again with the new values. A busy engine is checked again next time.
  // An object still on an older version does not see the new values at all: the Worker's version time (WANT) tells
  // it, and it asks to be reset (src/engine-fetch.js, sendToEngine).
  async fetch(request) {
    const want = request.headers.get(WANT);
    if (want) {
      if (outdated(this.version, want) && !(await this.busy())) {
        return new Response('The engine restarts with new settings.', { status: 503, headers: { [OUTDATED]: '1', 'Retry-After': '5' } });
      }
      const headers = new Headers(request.headers);
      headers.delete(WANT);
      request = new Request(request, { headers });
    }
    if (!this.envChecked && this.ctx.container?.running) {
      const started = await this.ctx.storage.get('envFingerprint');
      if (started === await fingerprint(this.envVars)) this.envChecked = true;
      else if (!(await this.busy())) {
        console.log('vetto: the settings changed, the engine restarts');
        await this.stop();
        for (let i = 0; i < 30 && this.ctx.container.running; i++) await new Promise(r => setTimeout(r, 500));
        if (this.ctx.container.running) await this.destroy();
        this.envChecked = true;
      }
    } else this.envChecked = true;
    return super.fetch(request);
  }

  // Ends this object (not the container): the next request makes a new one on the Worker's current version.
  reset() {
    this.ctx.abort('the settings changed');
  }

  // What the engine says at /health; no answer counts as idle.
  async busy() {
    try { return Boolean((await (await this.containerFetch('http://engine/health')).json()).busy); }
    catch { return false; }
  }

  async onActivityExpired() {
    if (await this.busy()) return; // not stopped: the timer starts again
    await this.stop();
  }
}

// The engine's email goes out through this Worker's send_email binding (src/mail-relay.js). Only this hostname is
// intercepted; everything else the container calls still goes to the internet.
// Assigned here, not as `static outboundByHost = ...` in the class: a static class field makes an own property and
// skips Container's setter, so ContainerProxy finds no handler and every mail request fails with 530.
VettoEngine.outboundByHost = { [MAIL_HOST]: relayMail };

// Required by @cloudflare/containers for outbound interception (outboundByHost above).
export { ContainerProxy } from '@cloudflare/containers';

export default {
  async fetch(request, env) {
    const m = await mediaHost(request, env, r => sendToEngine(() => getContainer(env.ENGINE), forwarded(r), env.VERSION?.timestamp)); if (m) return m;
    return sendToEngine(() => getContainer(env.ENGINE), forwarded(request), env.VERSION?.timestamp);
  },

  // Wakes the engine every 6 hours so its own scheduler runs (TikTok metrics, the knowledge base, Monday tensions);
  // it sleeps again once idle.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendToEngine(() => getContainer(env.ENGINE), new Request('http://engine/health'), env.VERSION?.timestamp));
  },
};

// Required by @cloudflare/containers whenever a container has outbound interception, including a configuration that
// an earlier deploy saved in the Durable Object (25 Nov 2026: staging kept the one from the email-sending branch, and
// without this export the container refused to start). Harmless when nothing is intercepted.
export { ContainerProxy } from '@cloudflare/containers';
