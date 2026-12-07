// When the Worker wakes the engine for a scheduled post. The engine writes the time of the next due post to a small
// object in its bucket (engine/lib/publish.js writeNextDue; the container links data/next-due.json to files/data/ in
// the bucket, container/start.sh). The 5-minute cron reads that object and wakes the container only when a post is due,
// so a sleeping engine costs nothing until then. The 6-hourly cron always wakes it (the engine's own scheduler).
export const NEXT_DUE_KEY = 'files/data/next-due.json';
export const SIX_HOURLY = '17 */6 * * *';

// True when a post is due at `now` (ms). A missing, unreadable or empty object means no wake: never wake by guessing.
export async function postDue(bucket, now = Date.now()) {
  if (!bucket) return false;
  try {
    const obj = await bucket.get(NEXT_DUE_KEY);
    if (!obj) return false;
    const at = Date.parse((await obj.json())?.next_due_at);
    return Number.isFinite(at) && at <= now;
  } catch { return false; }
}

// Whether this cron run wakes the engine.
export async function shouldWake(cron, env, now = Date.now()) {
  if (cron === SIX_HOURLY) return true;
  return postDue(env.ENGINE_FILES, now);
}
