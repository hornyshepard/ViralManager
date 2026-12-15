// In-memory rate limits for the routes that are reachable from the internet through the tunnel.
const buckets = new Map();

// Tests only: every test starts with no calls counted (a test file that calls many tools passes the fences otherwise).
export function clearLimits() { buckets.clear(); }

// `onLimit(req, res, seconds)` answers instead of the plain 429 (a form that sends the person back with a message).
export function limit({ name, max, windowMs, key = req => req.ip, message = 'Too many attempts. Wait a few minutes and try again.', onLimit = null }) {
  return (req, res, next) => {
    const k = `${name}:${key(req)}`;
    const now = Date.now();
    const b = buckets.get(k);
    if (!b || b.reset <= now) buckets.set(k, { n: 1, reset: now + windowMs });
    else if (++b.n > max) {
      const wait = Math.ceil((b.reset - now) / 1000);
      res.set('Retry-After', String(wait));
      if (onLimit) return onLimit(req, res, wait);
      // originalUrl: under a router mounted on a path (routes/api.js), req.path has lost its /api/ start
      return (req.originalUrl || req.path).startsWith('/api/') ? res.status(429).json({ ok: false, error: message }) : res.status(429).send(message);
    }
    next();
  };
}

// Only failed logins count, so a normal day of logging in never hits the limit. Two fences: a few wrong passwords for
// one person from one address lock that pair for a short while; many from one address, whoever they try, lock the
// address. A good login clears only its own pair, so knowing one password does not reset the address's count.
export function loginGuard({ max = 5, lockMs = 10 * 60 * 1000, ipMax = 20, windowMs = 15 * 60 * 1000 } = {}) {
  const keys = (req, uid) => [[`login:${req.ip}|${Number(uid) || 0}`, max, lockMs], [`login:${req.ip}`, ipMax, windowMs]];
  return {
    // Seconds until the next try is allowed, or 0.
    blocked(req, uid) {
      const now = Date.now();
      return Math.max(0, ...keys(req, uid).map(([k, m]) => {
        const b = buckets.get(k);
        return b && b.reset > now && b.n >= m ? Math.ceil((b.reset - now) / 1000) : 0;
      }));
    },
    fail(req, uid) {
      const now = Date.now();
      for (const [k, m, lock] of keys(req, uid)) {
        const old = buckets.get(k);
        const b = old && old.reset > now ? old : { n: 0, reset: now + windowMs };
        if (++b.n >= m) b.reset = now + lock;   // locked from the last try; afterwards the count starts again
        buckets.set(k, b);
      }
    },
    clear(req, uid) { buckets.delete(keys(req, uid)[0][0]); },
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k);
}, 60 * 1000).unref();
