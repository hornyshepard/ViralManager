// How the Worker reaches the engine's Durable Object. Kept apart from index.js (no Cloudflare imports), so
// test/engine-fetch.test.js runs in plain Node.

// The engine reads its settings and secrets from its environment: every plain value of the Worker (vars and
// secrets) goes in; bindings (objects such as the Container itself) stay here.
export const engineEnv = env => Object.fromEntries(Object.entries(env).filter(([, v]) => typeof v === 'string'));

// A short hash of those values: a changed secret or var gives another one. No value is stored or sent, only the hash.
export async function fingerprint(vars) {
  const text = JSON.stringify(Object.keys(vars).sort().map(k => [k, vars[k]]));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The header that carries when the calling Worker version was made, and the one the object answers with when that
// version is newer than its own.
export const WANT = 'X-Vetto-Version';
export const OUTDATED = 'X-Vetto-Outdated';

// True when the caller's version (`theirs`, from WANT) was made after the object's own (`mine`). An older caller,
// still on an edge that has not seen the last deploy, never resets a newer object.
export const outdated = (mine, theirs) => Boolean(theirs && mine) && Date.parse(theirs) > Date.parse(mine);

// The engine trusts one proxy hop (ENGINE_TRUST_PROXY=1): this Worker. It sets the visitor's address and scheme
// itself, so nothing a visitor sends in those headers reaches the engine.
export function forwarded(request) {
  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') || '');
  headers.set('X-Forwarded-Proto', 'https');
  headers.set('X-Forwarded-Host', new URL(request.url).host);
  headers.delete(WANT);
  return new Request(request, { headers });
}

// A new secret, var or deploy makes a new Worker version, but Cloudflare keeps a Durable Object with a running
// container on the version it started with (seen 28 Oct 2026), so the object never sees the new values. A request
// without a body carries the Worker's version time; an object on an older version answers OUTDATED instead of
// serving it, this resets the object, and the request goes again through a new stub (a reset breaks the old one) to
// a fresh object on the new version, which restarts the container if the values changed (VettoEngine.fetch).
// A request with a body cannot be sent twice, so it carries nothing: the next page load does it.
// `engine` makes a stub; `version` is the Worker's version time.
export async function sendToEngine(engine, request, version) {
  const replayable = request.method === 'GET' || request.method === 'HEAD';
  if (!replayable || !version) return engine().fetch(request);
  const headers = new Headers(request.headers);
  headers.set(WANT, version);
  const first = await engine().fetch(new Request(request, { headers }));
  if (!first.headers.has(OUTDATED)) return first;
  try { await engine().reset(); } catch { /* the reset ends the object, so the call itself fails */ }
  return engine().fetch(request);
}
