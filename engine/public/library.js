// The Ads library's viewer (routes/library.js): a click on an ad opens it on this page, playing, with what it is and what
// to do with it beside it. Nothing is downloaded. The arrows (and ← →) step through the ads on the page, Esc or × closes,
// and the address keeps #ex-<id>, so a link to an ad opens it. With a mouse, a video plays silently while it is pointed at.
(() => {
  const view = document.getElementById('adview');
  if (!view) return;
  const cards = [...document.querySelectorAll('article.ex')];
  const stage = view.querySelector('[data-stage]');
  const info = view.querySelector('[data-info]');
  const prev = view.querySelector('[data-prev]');
  const next = view.querySelector('[data-next]');
  let current = null;

  // The ad itself, from the card's data attributes.
  const mediaOf = card => {
    const { kind, src, embed, poster } = card.dataset;
    if (kind === 'video') {
      const v = Object.assign(document.createElement('video'), { src, controls: true, playsInline: true, loop: true, preload: 'auto' });
      if (poster) v.poster = poster;
      return v;
    }
    if (kind === 'embed') return Object.assign(document.createElement('iframe'), { src: embed, allow: 'autoplay; fullscreen', title: 'The ad' });
    if (kind === 'image') return Object.assign(document.createElement('img'), { src, alt: 'The ad', referrerPolicy: 'no-referrer' });
    return Object.assign(document.createElement('p'), { className: 'av-none', textContent: 'No picture or video for this ad.' });
  };

  // The detail moves into the viewer and back to its card, so its forms keep working as they are.
  const putBack = () => {
    stage.querySelector('video')?.pause();
    stage.replaceChildren();
    const d = info.querySelector('.ex-detail');
    if (current && d) current.append(d);
  };
  const show = card => {
    putBack();
    current = card;
    const media = mediaOf(card);
    stage.replaceChildren(media);
    const d = card.querySelector('.ex-detail');
    if (d) info.replaceChildren(d);
    info.scrollTop = 0;
    const i = cards.indexOf(card);
    prev.disabled = i <= 0;
    next.disabled = i >= cards.length - 1;
    history.replaceState(null, '', `#${card.id}`);
    // A click lets the video play with its sound; when the browser refuses, it plays silently.
    if (media.tagName === 'VIDEO') media.play().catch(() => { media.muted = true; media.play().catch(() => {}); });
  };
  const open = card => {
    show(card);
    if (!view.open) view.showModal();
  };
  const step = by => {
    const card = cards[cards.indexOf(current) + by];
    if (card) show(card);
  };

  view.addEventListener('close', () => {
    const was = current;
    putBack();
    current = null;
    history.replaceState(null, '', location.pathname + location.search);
    was?.querySelector('[data-open]')?.focus({ preventScroll: true });
  });
  view.querySelector('[data-close]').addEventListener('click', () => view.close());
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  // A click on the dark area around the viewer closes it.
  view.addEventListener('click', e => { if (e.target === view) view.close(); });
  // Before the video gets them (it would seek): ← and → step through the ads, except while typing.
  document.addEventListener('keydown', e => {
    if (!view.open || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.target.closest?.('input, textarea, select')) return;
    e.preventDefault();
    e.stopPropagation();
    step(e.key === 'ArrowLeft' ? -1 : 1);
  }, true);

  for (const card of cards) {
    card.querySelector('[data-open]')?.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      open(card);
    });
  }

  // A link to one ad (#ex-<id>, from the patterns or a unit page) opens it.
  const linked = location.hash.startsWith('#ex-') ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (linked && cards.includes(linked)) open(linked);

  // With a mouse: a video plays silently in its tile while it is pointed at, and stops when the pointer leaves.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    for (const card of cards.filter(c => c.dataset.kind === 'video')) {
      const frame = card.querySelector('.ex-frame');
      let wait = null;
      let clip = null;
      card.querySelector('[data-open]').addEventListener('pointerenter', () => {
        wait = setTimeout(() => {
          clip = Object.assign(document.createElement('video'), { src: card.dataset.src, muted: true, loop: true, playsInline: true, autoplay: true, className: 'ex-live' });
          clip.setAttribute('aria-hidden', 'true');
          clip.addEventListener('playing', () => clip?.classList.add('on'));
          frame.append(clip);
        }, 250);
      });
      card.querySelector('[data-open]').addEventListener('pointerleave', () => {
        clearTimeout(wait);
        clip?.pause();
        clip?.remove();
        clip = null;
      });
    }
  }
})();
