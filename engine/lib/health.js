// Whether the engine is busy. The Cloudflare Worker asks before it lets the container sleep (cloudflare/src/index.js):
// a sleeping container loses its disk and every process, so it must not sleep under a build, a download or a Claude call.
import fs from 'node:fs';
import { one } from './db.js';
import { inFlight } from './jobs.js';

// The processes this one started (Hypit, ffmpeg, yt-dlp, Chrome, whisper-cli). Linux only: elsewhere 0.
export function children(pid = process.pid, proc = '/proc') {
  let n = 0;
  try {
    for (const d of fs.readdirSync(proc)) {
      if (!/^\d+$/.test(d)) continue;
      try {
        // Field 4 of /proc/<pid>/stat is the parent; the name in field 2 may hold spaces, so read after its ")".
        const stat = fs.readFileSync(`${proc}/${d}/stat`, 'utf8');
        if (Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]) === pid) n++;
      } catch { /* the process ended while we looked */ }
    }
  } catch { return 0; }
  return n;
}

// The whole machine: every brand's work keeps the container awake.
export function status() {
  const productions = one(`SELECT count(*) AS n FROM productions /* every brand */ WHERE status IN ('running', 'writing')`).n;
  // character_swaps is made by lib/character-swap.js, which the routes load; a bare import of this file may not have it.
  let swaps = 0;
  try { swaps = one(`SELECT count(*) AS n FROM character_swaps /* every brand */ WHERE status IN ('running', 'preparing')`).n; } catch { /* no table yet */ }
  // A TikTok post going out, or due within 10 minutes (lib/publish.js): the container must not sleep under it.
  let posts = 0;
  try {
    posts = one(`SELECT count(*) AS n FROM publications /* every brand */ WHERE status = 'sending' OR (status = 'scheduled' AND scheduled_for <= ?)`,
      new Date(Date.now() + 10 * 60000).toISOString().replace('T', ' ').slice(0, 19)).n;
  } catch { /* no table yet */ }
  const jobs = inFlight();
  const processes = children();
  return { ok: true, busy: Boolean(jobs || productions || swaps || processes || posts), jobs, productions, swaps, processes, posts };
}
