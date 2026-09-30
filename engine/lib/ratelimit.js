// In-memory rate limits for the routes that are reachable from the internet through the tunnel.
const buckets = new Map();

export function limit({ name, max, windowMs, key = req => req.ip, message = 'Too many attempts. Wait a few minutes and try again.' }) {
  return (req, res, next) => {
    const k = `${name}:${key(req)}`;
    const now = Date.now();
    const b = buckets.get(k);
    if (!b || b.reset <= now) buckets.set(k, { n: 1, reset: now + windowMs });
    else if (++b.n > max) {
      res.set('Retry-After', String(Math.ceil((b.reset - now) / 1000)));
      return req.path.startsWith('/api/') ? res.status(429).json({ ok: false, error: message }) : res.status(429).send(message);
    }
    next();
  };
}

// Only failed logins count, so a normal day of logging in never hits the limit.
export function loginGuard({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  return {
    blocked(req) {
      const b = buckets.get(`login:${req.ip}`);
      return b && b.reset > Date.now() && b.n >= max;
    },
    fail(req) {
      const k = `login:${req.ip}`;
      const now = Date.now();
      const b = buckets.get(k);
      if (!b || b.reset <= now) buckets.set(k, { n: 1, reset: now + windowMs });
      else b.n++;
    },
    clear(req) { buckets.delete(`login:${req.ip}`); },
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k);
}, 60 * 1000).unref();
