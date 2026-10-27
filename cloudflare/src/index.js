// The Worker in front of the Vetto engine. Every request goes to one Container that runs the engine and the Hypit
// worker (Dockerfile at the repository root). The engine keeps its data on the container's disk for now, so there is
// exactly one instance; D1 and R2 replace that disk later (system/CLOUDFLARE.md).
import { Container, getContainer } from '@cloudflare/containers';

// The engine reads its settings and secrets from its environment: every plain value of the Worker (vars and
// secrets) goes in; bindings (objects such as the Container itself) stay here.
export const engineEnv = env => Object.fromEntries(Object.entries(env).filter(([, v]) => typeof v === 'string'));

// A short hash of those values: a changed secret or var gives another one, so a container that started with older
// values is restarted (VettoEngine.fetch). No value is stored, only the hash.
export async function fingerprint(vars) {
  const text = JSON.stringify(Object.keys(vars).sort().map(k => [k, vars[k]]));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class VettoEngine extends Container {
  defaultPort = 8787;
  // A container asleep costs nothing, but it loses its disk and processes: it sleeps after 30 minutes without
  // requests, and only when the engine says nothing runs.
  sleepAfter = '30m';
  enableInternet = true;

  constructor(ctx, env) {
    super(ctx, env);
    this.envVars = engineEnv(env);
  }

  async onStart() {
    await this.ctx.storage.put('envFingerprint', await fingerprint(this.envVars));
  }

  // `wrangler secret put` and every deploy make a new Worker version, but a running container keeps the values it
  // started with. The first request of a new version checks them once; when they changed and the engine is idle,
  // the container stops and this request starts it again with the new values. A busy engine is checked again next time.
  async fetch(request) {
    if (!this.envChecked && this.ctx.container?.running) {
      const started = await this.ctx.storage.get('envFingerprint');
      if (started === await fingerprint(this.envVars)) this.envChecked = true;
      else if (!(await this.busy())) {
        await this.stop();
        for (let i = 0; i < 30 && this.ctx.container.running; i++) await new Promise(r => setTimeout(r, 500));
        if (this.ctx.container.running) await this.destroy();
        this.envChecked = true;
      }
    } else this.envChecked = true;
    return super.fetch(request);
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

// The engine trusts one proxy hop (ENGINE_TRUST_PROXY=1): this Worker. It sets the visitor's address and scheme
// itself, so nothing a visitor sends in those headers reaches the engine.
export function forwarded(request) {
  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') || '');
  headers.set('X-Forwarded-Proto', 'https');
  headers.set('X-Forwarded-Host', new URL(request.url).host);
  return new Request(request, { headers });
}

export default {
  async fetch(request, env) {
    return getContainer(env.ENGINE).fetch(forwarded(request));
  },

  // Wakes the engine every 6 hours so its own scheduler runs (TikTok metrics, the knowledge base, Monday tensions);
  // it sleeps again once idle.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(getContainer(env.ENGINE).fetch('http://engine/health'));
  },
};
