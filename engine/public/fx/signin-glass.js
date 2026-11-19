// The sign-in background (17 Nov 2026, his reference): five clips that follow each other with a calm cross-fade, seen
// through the animated glass (fx/glass.js). Between two sign-in steps the clip and its second go on (fx/glass.js keeps
// the place). Without WebGL 2 the page keeps its still poster; with reduced motion the first clip stays on one frame.
// glass.js with this file's own version (?v=…), so a deploy never pairs a new page with an old glass from the cache
const { startGlass, lastPlace, still } = await import(`/static/fx/glass.js${new URL(import.meta.url).search}`);

const CLIPS = [1, 2, 3, 4, 5].map(i => `/static/signin/bg-${i}.mp4`);
const FADE = 2.5;          // seconds of cross-fade between two clips

function clipSource() {
  const clips = CLIPS.map(src => Object.assign(document.createElement('video'), { src, muted: true, playsInline: true, preload: 'auto' }));
  clips.forEach(v => v.setAttribute('muted', ''));
  let now = 0;                 // the clip on screen
  let next = null;             // the clip fading in, while a fade runs

  // where the last sign-in page left off
  const was = lastPlace();
  if (was?.kind === 'clips') {
    now = was.i % clips.length;
    const v = clips[now];
    v.addEventListener('loadedmetadata', () => { const at = was.t + was.gone; if (at < v.duration - FADE) v.currentTime = at; }, { once: true });
  }

  const cover = (mx, mix, v, alpha) => {
    if (v.readyState < 2) return false;
    const s = Math.max(mix.width / v.videoWidth, mix.height / v.videoHeight);
    const w = v.videoWidth * s, h = v.videoHeight * s;
    mx.globalAlpha = alpha;
    mx.drawImage(v, (mix.width - w) / 2, (mix.height - h) / 2, w, h);
    return true;
  };
  const ease = t => t * t * (3 - 2 * t);

  if (still()) clips[0].addEventListener('loadeddata', () => (clips[0].currentTime = 0.5), { once: true });
  else clips[now].play().catch(() => {});
  // a tab in the background stops the clips; back in front, the one on screen plays on
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !still()) clips[now].play().catch(() => {}); });

  return {
    kind: 'clips',
    paint(mx, mix) {
      const cur = clips[now];
      if (!still()) {
        const left = cur.duration - cur.currentTime;
        if (next === null && Number.isFinite(left) && left < FADE) {
          next = (now + 1) % clips.length;
          clips[next].currentTime = 0;
          clips[next].play().catch(() => {});
        }
      }
      if (!cover(mx, mix, cur, 1)) return false;
      if (next !== null) {
        const t = Math.min(1, 1 - (cur.duration - cur.currentTime) / FADE);
        cover(mx, mix, clips[next], ease(Math.max(0, t)));
        if (t >= 1 || cur.ended) { cur.pause(); now = next; next = null; }
      }
      return true;
    },
    save() { const i = next ?? now; return { i, t: clips[i].currentTime }; },
  };
}

const root = document.getElementById('signin');
const canvas = root?.querySelector('.si-bg');
if (canvas) {
  try { startGlass(root, canvas, clipSource()); } catch (e) { console.warn('[signin] the glass background did not start:', e.message); }
}
