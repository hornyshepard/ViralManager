/* Side by side, in time (vetto-design, 11 Oct 2026): an original and what Vetto made from it play together, at the same
   size, with one sound. Made for "Put a character in" (routes/characters-view.js), usable by any page:
     <div class="compare" data-compare>
       <figure>… <video src="…" controls muted playsinline preload="metadata"></video></figure>
       <figure>… <video src="…" controls muted playsinline preload="metadata" data-voice></video></figure>
       <div class="playbar" hidden><button type="button" data-play>…</button><button type="button" data-sound aria-pressed="false">…</button><span class="t" data-time></span></div>
     </div>
   - The first video leads; the others follow it (within 0.15 s). "Play both" / "Pause" drives them all.
   - One sound: only the video marked data-voice is ever heard (the result carries the original sound), so it never
     plays twice. Sound starts off; the button turns it on.
   - They start by themselves, muted, when the block is on screen, and stop when it leaves; not with reduced motion.
   - Without this script the videos keep their own controls. A live update (public/fx/swap.js) wires the new block. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ICON = { play: '<path d="M8 5.5v13l10-6.5Z"/>', pause: '<path d="M9 6v12M15 6v12"/>',
    speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>' };
  const ico = n => `<svg class="ico s16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[n]}</svg>`;
  const fmt = t => { const s = Math.max(0, Math.floor(t || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  const wired = new WeakSet();
  // a live update merges the server's copy, which still has the controls and a hidden bar: shape it like this script did
  const shape = root => root.querySelectorAll('[data-compare]').forEach(box => {
    if (box.querySelectorAll('video').length < 2) return;
    box.querySelectorAll('video').forEach(v => v.removeAttribute('controls'));
    box.querySelectorAll('.playbar').forEach(b => b.removeAttribute('hidden'));
  });
  function wire(box) {
    if (wired.has(box)) return;
    const vids = [...box.querySelectorAll('video')];
    if (vids.length < 2) return;
    wired.add(box);
    const [lead, ...rest] = vids;
    const voice = vids.find(v => v.hasAttribute('data-voice')) || vids[vids.length - 1];
    const bar = box.querySelector('.playbar');
    const play = box.querySelector('[data-play]');
    const sound = box.querySelector('[data-sound]');
    const time = box.querySelector('[data-time]');
    vids.forEach(v => { v.removeAttribute('controls'); v.muted = true; v.loop = true; v.playsInline = true; });
    if (bar) bar.hidden = false;
    const setPlay = on => { if (!play) return; play.innerHTML = `${ico(on ? 'pause' : 'play')}<span>${on ? 'Pause' : 'Play both'}</span>`; play.setAttribute('aria-label', on ? 'Pause both' : 'Play both'); };
    const setSound = on => { if (!sound) return; voice.muted = !on; sound.setAttribute('aria-pressed', String(on)); sound.innerHTML = `${ico(on ? 'speaker' : 'mute')}<span>${on ? 'Original sound' : 'Sound off'}</span>`; };
    // `want` is what the person (or the screen) asked for; the videos follow it. A browser may pause or stall one: the
    // lead is asked again, and the others are put back on its time and played at each of its ticks.
    let want = false;
    const start = () => { want = true; rest.forEach(v => { try { v.currentTime = lead.currentTime; } catch {} }); vids.forEach(v => v.play().catch(() => {})); setPlay(true); };
    const stop = () => { want = false; vids.forEach(v => v.pause()); setPlay(false); };
    lead.addEventListener('timeupdate', () => {
      rest.forEach(v => {
        if (Math.abs(v.currentTime - lead.currentTime) > 0.15) { try { v.currentTime = lead.currentTime; } catch {} }
        if (want && v.paused) v.play().catch(() => {});
      });
      if (time) time.textContent = `${fmt(lead.currentTime)} / ${fmt(lead.duration)}`;
    });
    lead.addEventListener('pause', () => { if (want) setTimeout(() => { if (want && lead.paused) lead.play().catch(() => {}); }, 300); });
    lead.addEventListener('loadedmetadata', () => { if (time) time.textContent = `0:00 / ${fmt(lead.duration)}`; });
    play?.addEventListener('click', () => (lead.paused ? start() : stop()));
    sound?.addEventListener('click', () => { setSound(voice.muted); if (!voice.muted && lead.paused) start(); });
    setPlay(false); setSound(false);
    if (!reduce && 'IntersectionObserver' in window) {
      let touched = false;
      play?.addEventListener('click', () => { touched = true; });
      new IntersectionObserver(es => { if (touched) return; es[0].isIntersecting ? start() : stop(); }, { threshold: 0.5 }).observe(box);
    }
  }
  const all = (root = document) => root.querySelectorAll('[data-compare]').forEach(wire);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => all()); else all();
  document.addEventListener('vetto:swapped', () => all());
  window.VettoSwap?.prepare?.(shape);
})();
