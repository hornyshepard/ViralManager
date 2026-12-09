/* The reference picker (9 Dec 2026): ONE piece that shows references and takes the person's picks, shared by the taste
   game (routes/references.js) and the visual brief (the brief page). It knows nothing about where cards come from
   (lib/references.js gathers them) or where picks go (the page sends them): it draws, and calls onPick.

     const p = VettoPicker.picker(el, { mode: 'pair' | 'grid', cards, pick: 3, neither: ['Too loud', …], onPick });
     p.destroy();

   - pair: two cards side by side (stacked on a phone). A tap on a card picks it: onPick({ pick: 'left'|'right', card }).
     With `neither` (a list of reasons), a third button asks why first: onPick({ pick: 'neither', reason }). The keys
     1 and 2 pick a card.
   - grid: the cards in a grid, each a toggle; "Done" works once exactly `pick` are on: onPick({ cards: [...] }).
   A card is the shared shape of lib/references.js: { id, source, title, thumb, url, credit, licence, why, draw? }.
     draw: { bg, ink, accent, font, layout, text, line }  a card drawn here from our own fonts and colours (no image);
     thumb                                                a picture, shown as it is, linked to its original (url);
     url only                                             a link the person gave (a Pinterest pin): shown as a link,
                                                          the page may add the site's own embed; never fetched here.
   Colours and the font of a drawn card are data, so they go in as CSS variables on the card; picker.css draws it. */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const HEX = /^#[0-9a-f]{6}$/i;
  const LAYOUTS = new Set(['airy-centre', 'airy-corner', 'dense-stack', 'dense-bleed']);

  function face(card) {
    const d = card.draw;
    if (d) {
      const layout = LAYOUTS.has(d.layout) ? d.layout : 'airy-centre';
      return `<span class="pk-drawn pk-${layout}" data-draw>`
        + `<span class="pk-name">${esc(d.text)}</span>${d.line ? `<span class="pk-line">${esc(d.line)}</span>` : ''}<span class="pk-mark" aria-hidden="true"></span></span>`;
    }
    if (card.thumb) return `<img class="pk-img" src="${esc(card.thumb)}" alt="${esc(card.title || '')}" loading="lazy" referrerpolicy="no-referrer">`;
    return `<span class="pk-link"><span>${esc(card.title || 'A reference')}</span><span class="pk-host">${esc(host(card.url))}</span></span>`;
  }
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const credit = card => (card.url && !card.draw
    ? `<a class="pk-credit" href="${esc(card.url)}" target="_blank" rel="noopener noreferrer">${esc(card.credit || host(card.url) || 'Original')}</a>`
    : card.credit && !card.draw ? `<span class="pk-credit">${esc(card.credit)}</span>` : '');
  // the drawn card's data: colours (checked as #RRGGBB) and its font family, as CSS variables
  function paint(root, cards) {
    root.querySelectorAll('[data-card]').forEach(btn => {
      const d = cards[Number(btn.dataset.card)]?.draw, box = btn.querySelector('[data-draw]');
      if (!d || !box) return;
      for (const [k, v] of [['--pk-bg', d.bg], ['--pk-ink', d.ink], ['--pk-accent', d.accent]]) if (HEX.test(String(v))) box.style.setProperty(k, v);
      if (d.font) box.style.setProperty('--pk-font', `'${String(d.font).replace(/['\\]/g, '')}'`);
    });
  }

  function picker(el, { mode = 'pair', cards = [], pick = 3, neither = null, onPick = () => {}, label = '' } = {}) {
    if (!el) throw new Error('picker: no element');
    const ac = new AbortController(), on = { signal: ac.signal };
    el.classList.add('pk', `pk-${mode}`);
    if (mode === 'pair') {
      const [a, b] = cards;
      el.innerHTML = `<div class="pk-cards" role="group" aria-label="${esc(label || 'Which feels more like you?')}">`
        + [a, b].map((c, i) => `<figure class="pk-card"><button type="button" class="pk-pick" data-card="${i}" aria-label="${esc(`${i ? 'Right' : 'Left'}: ${c?.title || ''}`)}">${face(c || {})}</button>${c?.why ? `<figcaption class="pk-why">${esc(c.why)}</figcaption>` : ''}${credit(c || {})}</figure>`).join('')
        + '</div>'
        + (Array.isArray(neither) && neither.length ? `<div class="pk-neither"><button type="button" class="quiet" data-neither aria-expanded="false">Neither</button>
          <div class="pk-reasons" hidden><span class="pk-ask">Why neither?</span>${neither.map(r => `<button type="button" class="small" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}
          <form class="pk-own" data-own><input name="reason" maxlength="120" placeholder="Or in your words" aria-label="Why neither, in your words"><button type="submit" class="small">Send</button></form></div></div>` : '');
      paint(el, cards);
      const choose = i => onPick({ pick: i ? 'right' : 'left', card: cards[i] });
      el.querySelectorAll('[data-card]').forEach(btn => btn.addEventListener('click', () => choose(Number(btn.dataset.card)), on));
      const nb = el.querySelector('[data-neither]'), box = el.querySelector('.pk-reasons');
      nb?.addEventListener('click', () => { box.hidden = !box.hidden; nb.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) box.querySelector('button')?.focus(); }, on);
      el.querySelectorAll('[data-reason]').forEach(btn => btn.addEventListener('click', () => onPick({ pick: 'neither', reason: btn.dataset.reason }), on));
      el.querySelector('[data-own]')?.addEventListener('submit', e => { e.preventDefault(); const r = e.target.reason.value.trim(); if (r) onPick({ pick: 'neither', reason: r }); }, on);
      document.addEventListener('keydown', e => {
        if (e.target.closest?.('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === '1' || e.key === '2') { e.preventDefault(); choose(Number(e.key) - 1); }
      }, on);
    } else {
      const chosen = new Set();
      el.innerHTML = `<div class="pk-cards" role="group" aria-label="${esc(label || `Pick the ${pick} you would post`)}">`
        + cards.map((c, i) => `<figure class="pk-card"><button type="button" class="pk-pick" data-card="${i}" aria-pressed="false" aria-label="${esc(c.title || `Card ${i + 1}`)}">${face(c)}</button>${c.why ? `<figcaption class="pk-why">${esc(c.why)}</figcaption>` : ''}${credit(c)}</figure>`).join('')
        + `</div><div class="pk-done"><span class="pk-count" aria-live="polite">0 of ${pick}</span><button type="button" class="primary" data-done disabled>Done</button></div>`;
      paint(el, cards);
      const done = el.querySelector('[data-done]'), count = el.querySelector('.pk-count');
      const sync = () => { count.textContent = `${chosen.size} of ${pick}`; done.disabled = chosen.size !== pick; };
      el.querySelectorAll('[data-card]').forEach(btn => btn.addEventListener('click', () => {
        const i = Number(btn.dataset.card);
        if (chosen.has(i)) chosen.delete(i); else if (chosen.size < pick) chosen.add(i); else return;
        btn.setAttribute('aria-pressed', String(chosen.has(i)));
        sync();
      }, on));
      done.addEventListener('click', () => { if (chosen.size === pick) onPick({ cards: [...chosen].sort((x, y) => x - y).map(i => cards[i]) }); }, on);
    }
    return { destroy() { ac.abort(); el.innerHTML = ''; el.classList.remove('pk', `pk-${mode}`); } };
  }
  window.VettoPicker = { picker };
})();
