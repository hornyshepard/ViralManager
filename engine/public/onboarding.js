/* Onboarding, the steps (routes/onboarding.js, lib/onboarding.js). Ported from the approved prototype
   creative/brand-book/round16/start.js (3 Nov 2026), with its words and its order:
     account: your name · a photo (optional) · your role at the brand (read-only) · what will you do (one or more)
     brand:   its name · the logo (optional) · the link (optional) · headline · niche · audience (each written, or from
              files) · what Vetto will start from
   One question per screen (17 Nov 2026, his ask: the card was too full, more steps are fine).
   One primary action per screen; every step can be taken back (Back, the browser's Back, Undo on a veto). The answers
   wait in this tab (sessionStorage) until the last step sends them; nothing is saved before. A preview (?preview=1)
   sends nothing that is kept. The data the steps start from is in #onb-data. */
(() => {
  const DATA = JSON.parse(document.getElementById('onb-data')?.textContent || '{}');
  const card = document.getElementById('onb-card'); if (!card || !DATA.kind) return;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const I = { left: '<path d="M14.5 6l-6 6 6 6"/>', veto: '<path d="M6 6l12 12M18 6L6 18"/>', keep: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' };
  const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k] || ''}</svg>`;
  const initial = (s) => (String(s || '?').trim()[0] || '?').toUpperCase();
  const art = (k) => `/static/brand/spaces/${k}.svg`;

  // ---------- the draft: in this tab until the last step sends it ----------
  // per person: a second account signed in in the same tab never starts from the first one's draft
  const KEY = `vetto-onb-${DATA.kind}${DATA.preview ? '-preview' : ''}-${DATA.email || ''}`;
  const fresh = () => (DATA.kind === 'account'
    ? { name: DATA.name || '', photo: DATA.photo || '', work: DATA.work || [] }
    : { name: DATA.name || '', link: DATA.link || '', logo: DATA.logo ? { data: DATA.logo, name: 'The logo' } : null,
      headline: DATA.headline, niche: DATA.niche, audience: DATA.audience, vetoed: {} });
  let D = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') || fresh(); } catch (e) { return fresh(); } })();
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* a private window: this page only */ } };
  const forget = () => { try { sessionStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } };

  // ---------- the form parts (the round 16 form kit, only what these steps use) ----------
  let seq = 0; const uid = (p) => `onb-${p}-${++seq}`;
  const field = (label, control, hint = '', o = {}) => { const lb = uid('lb');
    return `<div class="onb-field"><span class="onb-label" id="${lb}">${esc(label)}${o.aside ? `<em>${esc(o.aside)}</em>` : ''}</span>
      ${String(control).split('{{lb}}').join(lb)}<small class="onb-hint" aria-live="polite">${esc(hint)}</small></div>`; };
  const named = (o) => (o.label ? `aria-label="${esc(o.label)}"` : 'aria-labelledby="{{lb}}"');
  const input = (o) => `<input class="onb-input ${o.lg ? 'lg' : ''}" type="${o.type || 'text'}" name="${esc(o.name)}" value="${esc(o.value ?? '')}" ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''} ${o.max ? `maxlength="${o.max}"` : ''} autocomplete="off" spellcheck="${o.spell === false ? 'false' : 'true'}" ${named(o)}>`;
  const textarea = (o) => `<textarea class="onb-textarea" name="${esc(o.name)}" rows="${o.rows || 4}" ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''} ${o.max ? `maxlength="${o.max}"` : ''} ${named(o)}>${esc(o.value ?? '')}</textarea>`;
  const seg = (o) => `<div class="onb-seg" role="radiogroup" data-name="${esc(o.name)}" ${named(o)}>${o.options.map(([v, l]) =>
    `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${v === o.value}" tabindex="${v === o.value ? 0 : -1}">${esc(l)}</button>`).join('')}</div>`;
  const setHint = (el, text = '', kind = '') => { const f = el && el.closest('.onb-field'); if (!f) return; const h = $(':scope > .onb-hint', f);
    if (h) { h.textContent = text; h.className = `onb-hint${kind && text ? ` is-${kind}` : ''}`; } f.classList.toggle('has-error', kind === 'error' && !!text); };
  // a radio group: arrows move and choose; onPick(value)
  const wireSeg = (root, onPick) => { const items = () => $$('[role="radio"]', root);
    const choose = (b) => { items().forEach((x) => { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; }); b.focus(); onPick(b.dataset.v); };
    root.onclick = (e) => { const b = e.target.closest('[role="radio"]'); if (b) choose(b); };
    root.onkeydown = (e) => { const it = items(), i = it.indexOf(document.activeElement); if (i < 0) return;
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1 }[e.key]; if (to !== undefined) { e.preventDefault(); choose(it[(to + it.length) % it.length]); } }; };
  const primary = (label, attrs = '') => `<button type="submit" class="primary onb-primary" ${attrs}>${esc(label)}</button>`;
  const back = (label, attrs) => `<button type="button" class="onb-quiet onb-back" ${attrs}>${svg('left')}<span>${esc(label)}</span></button>`;
  const quiet = (label, attrs = '') => `<button type="button" class="onb-quiet" ${attrs}><span>${esc(label)}</span></button>`;
  // who is signed in, one quiet line at the bottom (it was a field of its own)
  const signedAs = () => `<form class="onb-foot onb-who" method="post" action="/logout">${DATA.email ? `Signed in as <b>${esc(DATA.email)}</b>. ` : ''}Not you? <button class="onb-quiet"><span>Log out</span></button></form>`;
  // the step, for screen readers only; the eye reads the dots beside "vetto" (stepDots, below)
  const rail = (step) => { const i = ORDER.indexOf(step), t = DATA.kind === 'account' ? 'Your account' : 'Your brand';
    return `<span class="sr-only">${t}, step ${i + 1} of ${ORDER.length}</span>`; };

  // a picture made small in the browser (256 px, PNG for a logo, JPEG for a photo), so it is sent as a short data URL
  function readImage(file, { png = false } = {}) {
    return new Promise((done) => {
      if (!file) return done(null);
      if (!/^image\//.test(file.type) && !/\.svg$/i.test(file.name)) return done({ error: 'That is not a picture.' });
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { const s = Math.min(1, 256 / Math.max(img.naturalWidth || 256, img.naturalHeight || 256)), w = Math.max(1, Math.round((img.naturalWidth || 256) * s)), h = Math.max(1, Math.round((img.naturalHeight || 256) * s));
        const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
        done({ name: file.name, data: c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.86) }); };
      img.onerror = () => { URL.revokeObjectURL(url); done({ error: 'That picture could not be read. Try a PNG or a JPEG.' }); };
      img.src = url;
    });
  }

  // ---------- the steps ----------
  const ROLE = DATA.role && DATA.roles ? DATA.roles[DATA.role] : null;
  const PARTS = [['headline', 'Headline', 'What is the brand, in one line?', 'One line people would repeat. Vetto starts the brand brain from it.', 'For example: a short line about what you sell and where', 'input'],
    ['niche', 'Niche', 'Which corner of the market is it in?', 'What it sells, to whom, and what it is not.', 'For example: what it sells, to whom, and what it is not', 'textarea'],
    ['audience', 'Audience', 'Who is it for?', 'Who they are, where they scroll, what they laugh at, what makes them cringe.', 'For example: who they are, their age, where they scroll and when', 'textarea']];
  const FILE_OK = /\.(pdf|pptx?|key|docx?|png|jpe?g|webp|gif|svg|heic|mp4|mov)$/i;
  const partOf = (k) => D[k] || { mode: 'write', text: '', files: [] };

  const STEPS = {
    you() {
      return `${rail('you')}<h1>What's your name?</h1><p class="onb-line">How your team sees you in Vetto.</p>
        <form class="onb-form" id="onb-f" novalidate>${field('Your name', input({ name: 'name', value: D.name, placeholder: 'Your name', max: 60, lg: true }))}
          <div class="onb-acts">${primary('Continue', 'disabled')}</div></form>
        ${signedAs()}`;
    },
    photo() {
      return `${back('Back', 'data-go="you"')}${rail('photo')}<h1>Add a photo?</h1><p class="onb-line">Optional. Your initial stands in until you add one.</p>
        <form class="onb-form" id="onb-f" novalidate><div class="onb-pick">
          <label class="onb-photo lg" title="Add a photo">${D.photo ? `<img src="${esc(D.photo)}" alt="Your photo">` : `<span>${esc(initial(D.name))}</span>`}<input type="file" accept="image/*" name="photo" aria-label="Add a photo"></label>
          <span class="onb-photo-acts">${D.photo ? quiet('Remove the photo', 'data-nophoto') : '<small>Click the circle to choose one.</small>'}</span></div>
          <small class="onb-hint" id="onb-err" aria-live="polite"></small>
          <div class="onb-acts">${primary(D.photo ? 'Continue' : 'Skip for now')}</div></form>`;
    },
    role() {
      const b = DATA.brand, role = ROLE ? ROLE.label : null;
      if (!b || !ROLE) return `${back('Back', 'data-go="photo"')}${rail('role')}<h1>Your role</h1>
        <p class="onb-line">You are not in a brand yet. Someone on a brand's team adds you, with a role; then you see it here.</p>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary('Continue')}</div></form>`;
      const ownerOfNew = DATA.role === 'owner' && b.empty;
      return `${back('Back', 'data-go="photo"')}${rail('role')}<h1>Your role at ${esc(b.name)}</h1>
        <p class="onb-line">${ownerOfNew ? `You are the <b>owner</b> of ${esc(b.name)}. You set it up next, and can invite your team.` : `You are <b>${esc(role)}</b>. An owner can change it later.`}</p>
        <div class="onb-inv"><span class="onb-mono">${esc(initial(b.name))}</span><span><b>${esc(b.name)}</b><small>${esc(b.line || (b.empty ? 'Not set up yet' : ROLE.line))}</small></span><span class="onb-role">${esc(role)}</span></div>
        <div class="onb-field"><span class="onb-label">As ${DATA.role === 'owner' ? 'the owner' : `an ${esc(role.toLowerCase())}`}, you</span><ul class="onb-can">${ROLE.can.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary('Continue')}</div></form>`;
    },
    work() {
      const on = D.work || [];
      return `${back('Back', 'data-go="role"')}${rail('work')}<h1>What will you do?</h1>
        <p class="onb-line">One or more. Every space stays open to you.</p>
        <form class="onb-form" id="onb-f" novalidate><div class="onb-work" role="group" aria-label="Your main work">${(DATA.work_options || []).map(([k, l, q]) => `<button type="button" class="onb-wk" data-wk="${k}" aria-pressed="${on.includes(k)}"><img src="${art(k)}" alt=""><span><b>${esc(l)}</b><small>${esc(q)}</small></span><i>${svg('keep')}</i></button>`).join('')}</div>
          <small class="onb-hint" id="onb-err" aria-live="polite"></small>
          <div class="onb-acts">${primary(DATA.preview ? 'Finish the preview' : 'Continue', 'disabled')}</div></form>`;
    },
    brand() {
      return `${rail('brand')}<h1>What's the brand called?</h1>
        <p class="onb-line">You are its <b>owner</b>. You can rename it later, in Settings.</p>
        <form class="onb-form" id="onb-f" novalidate>${field('Brand name', input({ name: 'name', value: D.name, placeholder: 'The name people know it by', max: 60, lg: true }))}
          <div class="onb-acts">${primary('Continue', 'disabled')}</div></form>`;
    },
    logo() {
      return `${back('Back', 'data-go="brand"')}${rail('logo')}<h1>Add the logo?</h1><p class="onb-line">Optional. A PNG or an SVG works best.</p>
        <form class="onb-form" id="onb-f" novalidate><div class="onb-pick">
          <label class="onb-logo lg" title="Add the logo">${D.logo ? `<img src="${esc(D.logo.data)}" alt="The logo">` : `<span>${esc(initial(D.name || '+'))}</span>`}<input type="file" accept="image/*,.svg" name="logo" aria-label="Add the logo"></label>
          <span class="onb-photo-acts">${D.logo ? `<small>${esc(D.logo.name)}</small>${quiet('Remove', 'data-nologo')}` : '<small>Click the square to choose it.</small>'}</span></div>
          <small class="onb-hint" id="onb-err" aria-live="polite"></small>
          <div class="onb-acts">${primary(D.logo ? 'Continue' : 'Skip for now')}</div></form>`;
    },
    link() {
      return `${back('Back', 'data-go="logo"')}${rail('link')}<h1>Where does it live online?</h1><p class="onb-line">Optional. The website, or the app's page.</p>
        <form class="onb-form" id="onb-f" novalidate>${field('Website or app link', input({ name: 'link', value: D.link, placeholder: 'brand.com', max: 200, spell: false, lg: true }))}
          <div class="onb-acts">${primary(D.link ? 'Continue' : 'Skip for now')}</div></form>`;
    },
    headline() { return part('headline'); },
    niche() { return part('niche'); },
    audience() { return part('audience'); },
    summary() {
      const v = D.vetoed || {}, said = (k) => { const x = partOf(k); if (x.mode === 'files') return (x.files || []).length ? `${x.files.length} ${x.files.length === 1 ? 'file' : 'files'}: ${x.files.map((f) => f.name).join(', ')}` : ''; return x.text || ''; };
      const rows = [['logo', 'Logo', D.logo ? `<img class="onb-sum-logo" src="${esc(D.logo.data)}" alt="">${esc(D.logo.name)}` : ''], ['name', 'Name', esc(D.name)], ['link', 'Link', esc(D.link || '')],
        ...PARTS.map(([k, l]) => [k, l, esc(said(k))])];
      return `${back('Back', 'data-go="audience"')}${rail('summary')}<h1>Vetto starts from this</h1>
        <p class="onb-line">Veto what is wrong, edit what is close. Nothing becomes a rule without your yes.</p>
        <ul class="onb-sum">${rows.map(([k, l, val]) => { const gone = v[k], empty = !val;
          return `<li class="${gone ? 'gone' : ''} ${empty ? 'empty' : ''}"><b>${l}</b><span>${gone ? `<s>${val}</s><small>Vetoed. Vetto will not start from it.</small>` : empty ? 'Nothing yet.' : val}</span><em>${gone ? quiet('Undo', `data-unveto="${k}"`)
            : `${quiet(empty ? 'Add' : 'Edit', `data-edit="${k}"`)}${empty || k === 'name' ? '' : quiet('Veto', `data-veto="${k}"`)}`}</em></li>`; }).join('')}</ul>
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary(DATA.preview ? 'Finish the preview' : 'Start from this')}</div></form>
        <p class="onb-foot">Everything here can be changed later in Core, where the brand brain lives.${PARTS.some(([k]) => partOf(k).mode === 'files' && (partOf(k).files || []).length) ? ' Files are kept as their names and sizes for now; Vetto does not read them yet.' : ''}</p>`;
    },
  };
  function part(k) {
    const i = PARTS.findIndex((p) => p[0] === k), [, label, q, why, ph, kind] = PARTS[i], x = partOf(k), mode = x.mode || 'write', prev = i ? PARTS[i - 1][0] : 'link', next = i < PARTS.length - 1 ? PARTS[i + 1][0] : 'summary';
    const files = x.files || [];
    return `${back('Back', `data-go="${prev}"`)}${rail(k)}<h1>${esc(q)}</h1><p class="onb-line">${esc(why)}</p>
      <form class="onb-form" id="onb-f" novalidate>
        ${seg({ name: 'mode', value: mode, label: `${label}: write it or add files`, options: [['write', 'Write it'], ['files', 'From files']] })}
        <div data-pane="write" ${mode === 'write' ? '' : 'hidden'}>${kind === 'input' ? input({ name: 'text', value: x.text || '', placeholder: ph, max: 90, label }) : textarea({ name: 'text', value: x.text || '', placeholder: ph, rows: 4, max: 1200, label })}</div>
        <div data-pane="files" ${mode === 'files' ? '' : 'hidden'}><label class="onb-drop"><input type="file" multiple accept=".pdf,.ppt,.pptx,.key,.doc,.docx,image/*,video/*" aria-label="Add files">
          <b>Drop the brand book, a deck, images or PDFs</b><small>Or click to choose. For now Vetto keeps each file's name and size.</small></label>
          <ul class="onb-files">${files.map((f, j) => `<li><span>${esc(f.name)}</span><small>${Math.max(1, Math.round(f.size / 1024))} KB</small><button type="button" class="onb-x" data-rm="${j}" aria-label="Remove ${esc(f.name)}">${svg('veto')}</button></li>`).join('')}</ul></div>
        <div class="onb-acts">${primary('Continue')}</div></form>
      <p class="onb-foot">${quiet('Skip this one', `data-go="${next}"`)}</p>`;
  }

  // ---------- each step's behaviour ----------
  const WIRE = {
    you() {
      const f = $('#onb-f', card), btn = $('.onb-primary', f), name = $('input[name=name]', f);
      const check = () => { btn.disabled = !name.value.trim(); D.name = name.value; keep(); };
      name.oninput = check; check();
      f.onsubmit = (e) => { e.preventDefault(); if (btn.disabled) return; go('photo'); };
      setTimeout(() => name.focus({ preventScroll: true }), 60);
    },
    photo() {
      const f = $('#onb-f', card), err = $('#onb-err', card);
      $('input[name=photo]', f).onchange = async (e) => { const img = await readImage(e.target.files[0]); if (img && img.error) { err.textContent = img.error; err.className = 'onb-hint is-error'; return; } if (img) { D.photo = img.data; keep(); } draw('photo'); };
      const np = $('[data-nophoto]', card); if (np) np.onclick = () => { D.photo = ''; keep(); draw('photo'); };
      f.onsubmit = (e) => { e.preventDefault(); go('role'); };
    },
    role() { $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); go('work'); }; },
    work() {
      const f = $('#onb-f', card), btn = $('.onb-primary', f), picked = () => $$('.onb-wk[aria-pressed="true"]', card).map((b) => b.dataset.wk);
      const check = () => { btn.disabled = !picked().length; }; check();
      $$('.onb-wk', card).forEach((b) => (b.onclick = () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); D.work = picked(); keep(); check(); }));
      f.onsubmit = (e) => { e.preventDefault(); if (btn.disabled) return; send({ name: D.name, photo: D.photo || '', work: picked() }, btn); };
    },
    brand() {
      const f = $('#onb-f', card), btn = $('.onb-primary', f), name = $('input[name=name]', f);
      const check = () => { btn.disabled = !name.value.trim(); D.name = name.value; keep(); };
      name.oninput = check; check();
      f.onsubmit = (e) => { e.preventDefault(); if (btn.disabled) return; go('logo'); };
      setTimeout(() => name.focus({ preventScroll: true }), 60);
    },
    logo() {
      const f = $('#onb-f', card), err = $('#onb-err', card);
      $('input[name=logo]', f).onchange = async (e) => { const img = await readImage(e.target.files[0], { png: true }); if (img && img.error) { err.textContent = img.error; err.className = 'onb-hint is-error'; return; } if (img) { D.logo = img; keep(); } draw('logo'); };
      const nl = $('[data-nologo]', card); if (nl) nl.onclick = () => { D.logo = null; keep(); draw('logo'); };
      f.onsubmit = (e) => { e.preventDefault(); go('link'); };
    },
    link() {
      const f = $('#onb-f', card), btn = $('.onb-primary', f), link = $('input[name=link]', f);
      link.oninput = () => { D.link = link.value; keep(); btn.textContent = link.value.trim() ? 'Continue' : 'Skip for now'; };
      f.onsubmit = (e) => { e.preventDefault(); go('headline'); };
      setTimeout(() => link.focus({ preventScroll: true }), 60);
    },
    headline() { wirePart('headline'); }, niche() { wirePart('niche'); }, audience() { wirePart('audience'); },
    summary() {
      $$('[data-veto]', card).forEach((b) => (b.onclick = () => { D.vetoed = { ...(D.vetoed || {}), [b.dataset.veto]: true }; keep(); draw('summary'); }));
      $$('[data-unveto]', card).forEach((b) => (b.onclick = () => { const v = { ...(D.vetoed || {}) }; delete v[b.dataset.unveto]; D.vetoed = v; keep(); draw('summary'); }));
      $$('[data-edit]', card).forEach((b) => (b.onclick = () => go(b.dataset.edit === 'name' ? 'brand' : b.dataset.edit)));
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault();
        const v = D.vetoed || {}, pick = (k) => { const p = partOf(k); return { mode: p.mode || 'write', text: p.mode === 'files' ? '' : (p.text || '').trim(), files: p.mode === 'files' ? (p.files || []) : [] }; };
        send({ name: (D.name || '').trim(), link: (D.link || '').trim(), logo: D.logo ? D.logo.data : '', headline: pick('headline'), niche: pick('niche'), audience: pick('audience'), vetoed: Object.keys(v).filter((k) => v[k]) }, $('.onb-primary', card)); };
    },
  };
  function wirePart(k) {
    const f = $('#onb-f', card), i = PARTS.findIndex((p) => p[0] === k), next = i < PARTS.length - 1 ? PARTS[i + 1][0] : 'summary';
    const save = (p) => { D[k] = { ...partOf(k), ...p }; keep(); };
    wireSeg($('.onb-seg', f), (value) => { save({ mode: value }); $$('[data-pane]', f).forEach((x) => (x.hidden = x.dataset.pane !== value)); });
    const t = $('[name=text]', f); t.oninput = () => save({ text: t.value });
    const fi = $('input[type=file]', f);
    fi.onchange = () => { const add = [...fi.files].filter((x) => FILE_OK.test(x.name) || /^image\//.test(x.type)).map((x) => ({ name: x.name, size: x.size }));
      save({ files: [...(partOf(k).files || []), ...add] }); draw(k); };
    $$('[data-rm]', f).forEach((b) => (b.onclick = () => { const l = [...(partOf(k).files || [])]; l.splice(+b.dataset.rm, 1); save({ files: l }); draw(k); }));
    f.onsubmit = (e) => { e.preventDefault(); go(next); };
    if (!t.closest('[hidden]')) setTimeout(() => t.focus({ preventScroll: true }), 60);
  }

  // the last step of a part: send it; the server says where to go next (the brand steps, or the Hub)
  async function send(body, btn) {
    const err = $('#onb-err', card), was = btn.textContent;
    btn.disabled = true; btn.textContent = DATA.preview ? 'Finishing…' : 'Saving…';
    try {
      const r = await fetch(`/onboarding/${DATA.kind}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...body, preview: !!DATA.preview }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'That did not save. Try again.');
      forget(); location.href = j.next || '/';
    } catch (e) { btn.disabled = false; btn.textContent = was; if (err) { err.textContent = e.message; err.className = 'onb-hint is-error'; } }
  }

  // ---------- routing: ?step=…, with the browser's Back ----------
  const ORDER = DATA.kind === 'account' ? ['you', 'photo', 'role', 'work'] : ['brand', 'logo', 'link', 'headline', 'niche', 'audience', 'summary'];
  const TITLES = { you: 'Your name', photo: 'Your photo', role: 'Your role', work: 'Your work', brand: 'Your brand', logo: 'The logo', link: 'The link', headline: 'Headline', niche: 'Niche', audience: 'Audience', summary: 'Where Vetto starts' };
  // ---------- the dots beside "vetto" (17 Nov 2026, his ask): done and now full, the rest faint. Going to the next step a
  // drop runs from one dot to the next and fills it; going back, it runs back ----------
  const top = document.querySelector('.onb-top');
  const strip = top ? (() => {
    const el = document.createElement('span');
    el.className = 'onb-steps';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = ORDER.map(() => '<i></i>').join('') + '<b class="onb-flow"></b>';
    top.insertBefore(el, $('.onb-preview', top));
    return el;
  })() : null;
  let at = -1;
  function stepDots(i) {
    if (!strip) return;
    const dots = $$('i', strip), flow = $('.onb-flow', strip), from = at;
    at = i;
    const paint = () => dots.forEach((d, k) => d.classList.toggle('on', k <= i));
    if (from < 0 || from === i || STILL || !flow.animate) { paint(); return; }
    if (i < from) paint();   // back: the later dots empty first, the drop runs home
    const x = (k) => dots[k].offsetLeft, w = dots[0].offsetWidth, lo = Math.min(from, i), span = Math.abs(x(i) - x(from)) + w;
    flow.getAnimations().forEach((a) => a.cancel());
    flow.animate([
      { left: x(from) + 'px', width: w + 'px', opacity: 1 },
      { left: x(lo) + 'px', width: span + 'px', transform: 'scaleY(.7)', opacity: 1, offset: 0.5 },
      { left: x(i) + 'px', width: w + 'px', opacity: 1 },
    ], { duration: 650, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }).finished.then(paint, paint);
  }

  function draw(step) {
    stepDots(ORDER.indexOf(step));
    card.classList.toggle('wide', ['summary', 'work'].includes(step));
    card.innerHTML = STEPS[step]();
    if (!STILL) { card.classList.remove('onb-in'); void card.offsetWidth; card.classList.add('onb-in'); }
    $$('[data-go]', card).forEach((b) => (b.onclick = () => go(b.dataset.go)));
    WIRE[step]();
    // "Back" sits in the top row, beside the dots (his ask): the step's own Back moves there, the last one goes
    if (top) {
      $('.onb-back', top)?.remove();
      const b = $('.onb-back', card);
      if (b) top.insertBefore(b, strip || $('.onb-preview', top));
    }
    document.title = `${TITLES[step]} · Vetto`;
  }
  function go(step, replace = false) {
    const u = new URL(location.href); u.searchParams.set('step', step);
    history[replace ? 'replaceState' : 'pushState']({ step }, '', u); draw(step);
  }
  addEventListener('popstate', (e) => { const s = (e.state && e.state.step) || new URLSearchParams(location.search).get('step'); draw(ORDER.includes(s) ? s : ORDER[0]); });
  const asked = new URLSearchParams(location.search).get('step');
  // a later step opened straight (a reload) needs the steps before it: the name first
  const first = ORDER.includes(asked) && (asked === ORDER[0] || (D.name || '').trim()) ? asked : ORDER[0];
  go(first, true);
})();
