// Keeps a brand page's own addresses inside its brand (D6, lib/brand-request.js). A page under /b/<slug>/ has links,
// forms and fetches written as /productions/5: before each one leaves, it becomes /b/<slug>/productions/5. Addresses
// that are never a brand's (sign-in, files, public pages) come from the server in data-skip and stay as they are.
// Loaded in the head, before any other script, so the first fetch is already covered. Without it the server still sends
// an old address to the last-used brand; this keeps two tabs on two brands apart.
(() => {
  const meta = document.querySelector('meta[name="vetto-brand"]');
  if (!meta) return;
  const prefix = meta.content;
  const skip = new RegExp(meta.dataset.skip);
  const fix = u => (typeof u === 'string' && u[0] === '/' && u[1] !== '/' && !skip.test(u) ? prefix + u : u);
  window.vettoPath = fix;
  // this page's own address without the prefix (/b/<slug>/core → /core), for scripts that ask which page they are on
  window.vettoHere = () => (location.pathname.startsWith(prefix) ? location.pathname.slice(prefix.length) || '/' : location.pathname);

  const own = u => { try { const x = new URL(u, location.href); return x.origin === location.origin ? x.pathname + x.search + x.hash : null; } catch { return null; } };
  const fetch0 = window.fetch;
  window.fetch = (input, init) => {
    if (typeof input === 'string') input = fix(input);
    else if (input instanceof URL && own(input) !== null) input = fix(own(input));
    return fetch0.call(window, input, init);
  };
  const open0 = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return open0.call(this, method, fix(url), ...rest); };

  // links and forms: the attribute is rewritten just before the browser follows it
  const link = e => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const h = a.getAttribute('href'), n = fix(h);
    if (n !== h) a.setAttribute('href', n);
  };
  addEventListener('click', link, true);
  addEventListener('auxclick', link, true);
  addEventListener('submit', e => {
    const f = e.target, s = e.submitter;
    for (const [el, attr] of [[f, 'action'], [s, 'formaction']]) {
      const v = el?.getAttribute?.(attr);
      if (v && fix(v) !== v) el.setAttribute(attr, fix(v));
    }
  }, true);
})();
