/* Onboarding, the steps (routes/onboarding.js, lib/onboarding.js). Ported from the approved prototype
   creative/brand-book/round16/start.js (3 Nov 2026), with its words and its order:
     account: your name · a photo (optional) · your role at the brand (read-only) ("what will you do" left on 24 Nov
              2026: the brand's needs screen asks it better, piece 1d)
     brand:   its name · the logo (optional) · ten questions, one per screen (lib/onboarding.js QUESTIONS, the plan of
              24 Nov 2026, piece 1a) · what we understood: six plain lines, each with "Not right" (piece 1c) · what
              Vetto would start with: Brand, Content, Growth, each Start here, Later or Not needed (piece 1d)
              Since 25 Nov 2026, between those two: what we found. The website and accounts of question 7 are scanned
              in the background from the moment the person goes past it (lib/brand-scan.js); each line of what was
              found can be said to be off, like the lines of what we understood. No website, no scan, no step.
   One question per screen (17 Nov 2026, his ask: the card was too full, more steps are fine).
   One primary action per screen; every step can be taken back (Back, the browser's Back, Undo on a veto). The answers
   wait in this tab (sessionStorage) until the last step sends them; nothing is saved before. A preview (?preview=1)
   sends nothing that is kept. The data the steps start from is in #onb-data.
   In place (25 Nov 2026): "+ Add a brand" opens these steps as a card over the page you are on (public/fx/add-brand.js
   calls window.vettoOnboarding with the data and a signal that ends them). Then the address never changes (Back still
   walks the steps), the brand is made when its name is given (POST /onboarding/new-brand), and each call names it. */
(() => {
function start(DATA, { signal } = {}) {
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
  // in place, per brand: a brand not made yet always starts empty
  const keyOf = () => `vetto-onb-${DATA.kind}${DATA.preview ? '-preview' : ''}-${DATA.email || ''}${DATA.inPlace ? `-${DATA.id || 'new'}` : ''}`;
  let KEY = keyOf();
  const fresh = () => (DATA.kind === 'account'
    ? { name: DATA.name || '', photo: DATA.photo || '' }
    : { name: DATA.name || '', logo: DATA.logo ? { data: DATA.logo, name: 'The logo' } : null, answers: DATA.answers || {}, fixes: DATA.fixes || {}, needs: {}, scan: null, foundOff: {}, plan: {}, way: '' });
  let D = (() => { if (DATA.inPlace && !DATA.id) return fresh(); try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') || fresh(); } catch (e) { return fresh(); } })();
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
  const setHint = (el, text = '', kind = '') => { const f = el && el.closest('.onb-field'); if (!f) return; const h = $(':scope > .onb-hint', f);
    if (h) { h.textContent = text; h.className = `onb-hint${kind && text ? ` is-${kind}` : ''}`; } f.classList.toggle('has-error', kind === 'error' && !!text); };
  const primary = (label, attrs = '') => `<button type="submit" class="primary onb-primary" ${attrs}>${esc(label)}</button>`;
  const back = (label, attrs) => `<button type="button" class="onb-quiet onb-back" ${attrs}>${svg('left')}<span>${esc(label)}</span></button>`;
  const quiet = (label, attrs = '') => `<button type="button" class="onb-quiet" ${attrs}><span>${esc(label)}</span></button>`;
  // who is signed in, one quiet line at the bottom (it was a field of its own)
  const signedAs = () => `<form class="onb-foot onb-who" method="post" action="/logout">${DATA.email ? `Signed in as <b>${esc(DATA.email)}</b>. ` : ''}Not you? <button class="onb-quiet"><span>Log out</span></button></form>`;
  // the step, for screen readers only; the eye reads the dots beside "vetto" (stepDots, below)
  const rail = (step) => { const w = walked(), i = w.indexOf(step), t = DATA.kind === 'account' ? 'Your account' : 'Your brand';
    return `<span class="sr-only">${t}, step ${i + 1} of ${w.length}</span>`; };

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
  // the ten questions (lib/onboarding.js QUESTIONS): a step each, named q-<key>
  const QS = DATA.questions || [];
  const QSTEP = (q) => `q-${q.key}`;
  const qOf = (step) => QS.find((q) => QSTEP(q) === step);
  const ans = (key) => ((D.answers || {})[key]) || { pick: [], text: '' };
  // when: one option or a list of them (lib/onboarding.js)
  const whenOn = (when, pick) => !when || [].concat(when).some((w) => (pick || []).includes(w));
  const textShown = (q, a) => !!q.text && whenOn(q.text.when, a.pick);
  // the questions branch (phase 3, PR E): one with show is asked only when an earlier answer picked one of show.any
  const shownQ = (q) => !q.show || [].concat(q.show).some((c) => (ans(c.q).pick || []).some((k) => c.any.includes(k)));
  // at most 8 are shown (the team's decision of 9 Dec 2026; lib/onboarding.js SHOWN_MAX): of those this road asks, the 8 that change the
  // plan most (rank); the rest wait behind "More questions", optional, and are walked only when the person asks for them
  const SHOWN_MAX = DATA.shownMax || 8;
  const split = () => { const asked = QS.filter(shownQ), top = new Set([...asked].sort((x, y) => (x.rank || 99) - (y.rank || 99)).slice(0, SHOWN_MAX));
    return { first: asked.filter((q) => top.has(q)), more: asked.filter((q) => !top.has(q)) }; };
  // the steps of the questions, in the order walked: the first ones, "More questions" when there are more, then those asked for
  const walk = () => { const w = split(); return [...w.first.map(QSTEP), ...(w.more.length ? ['more'] : []), ...(D.more ? w.more.map(QSTEP) : [])]; };
  const after = (step) => { const w = walk(), i = w.indexOf(step); return i >= 0 && i < w.length - 1 ? w[i + 1] : 'understood'; };
  const before = (step) => { const w = walk(), i = w.indexOf(step); return i > 0 ? w[i - 1] : 'logo'; };
  // the button whose click is the person's yes to the goal, the caps and the way (lib/intake.js YES_BUTTONS)
  const YES = 'Yes, confirm';
  const answered = (q) => { const a = ans(q.key); return (a.pick || []).length > 0 || !!(textShown(q, a) && (a.text || '').trim()); };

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
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary(DATA.preview ? 'Finish the preview' : 'Continue')}</div></form>`;
      const ownerOfNew = DATA.role === 'owner' && b.empty;
      return `${back('Back', 'data-go="photo"')}${rail('role')}<h1>Your role at ${esc(b.name)}</h1>
        <p class="onb-line">${ownerOfNew ? `You are the <b>owner</b> of ${esc(b.name)}. You set it up next, and can invite your team.` : `You are <b>${esc(role)}</b>. An owner can change it later.`}</p>
        <div class="onb-inv"><span class="onb-mono">${esc(initial(b.name))}</span><span><b>${esc(b.name)}</b><small>${esc(b.line || (b.empty ? 'Not set up yet' : ROLE.line))}</small></span><span class="onb-role">${esc(role)}</span></div>
        <div class="onb-field"><span class="onb-label">As ${DATA.role === 'owner' ? 'the owner' : `an ${esc(role.toLowerCase())}`}, you</span><ul class="onb-can">${ROLE.can.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary(DATA.preview ? 'Finish the preview' : 'Continue')}</div></form>`;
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
    // More questions (9 Dec 2026): what is left after the first 8, all optional; Continue goes on without them
    more() {
      const m = split().more, n = m.length;
      return `${back('Back', `data-go="${before('more')}"`)}${rail('more')}<p class="onb-eyebrow">Optional</p><h1>That is enough to start</h1>
        <p class="onb-line">${n} more question${n === 1 ? '' : 's'} can sharpen the plan: ${esc(m.map((q) => q.short.toLowerCase()).join(', '))}. You can skip ${n === 1 ? 'it' : 'them'}.</p>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary('Continue')}${quiet(`Answer ${n} more`, 'data-more')}</div></form>`;
    },
    // What we understood (piece 1c): the answers said back as six plain lines (the server writes them, lib/onboarding.js
    // understood); a line that is off gets "Not right", and the person writes it their way, or goes back to the answer.
    understood() {
      const w = walk(), last = w.length ? w[w.length - 1] : 'logo';
      return `${back('Back', `data-go="${last}"`)}${rail('understood')}<h1>What we understood</h1>
        <p class="onb-line">From your answers. If a line is off, tap <b>Not right</b> and write it your way.</p>
        <ul class="onb-sum onb-und" id="onb-und" aria-live="polite"><li class="empty"><span>Reading your answers…</span></li></ul>
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary('Continue')}</div></form>
        <p class="onb-foot">Vetto starts from these lines. You can change every one later, in Core.</p>`;
    },
    // What we found (25 Nov 2026): what the brand's website and accounts already show, while the scan runs and after
    found() {
      return `${back('Back', 'data-go="understood"')}${rail('found')}<h1>What we found</h1>
        <p class="onb-line">${haveNow().link ? `On your website${haveNow().accounts ? ' and accounts' : ''}` : 'On your accounts'}, public data only. If a line is off, tap <b>Not right</b>.</p>
        <p class="onb-line" id="onb-found-verdict" hidden></p>
        <ul class="onb-sum onb-und" id="onb-found" aria-live="polite"><li class="empty"><span>Looking…</span></li></ul>
        <p class="onb-hint" id="onb-found-more" aria-live="polite"></p>
        <p class="onb-tip" id="onb-tip" hidden></p>
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary('Continue')}</div></form>
        <p class="onb-foot">Vetto keeps every source behind these lines. Nothing here changes your answers.</p>`;
    },
    // What Vetto would start with (piece 1d): Brand, Content, Growth, each with its state and why; a tap moves it on
    needs() {
      return `${back('Back', 'data-go="found"')}${rail('needs')}<h1>Here’s what we’d start with</h1>
        <p class="onb-line">You don’t need all three. Tap one to change it.</p>
        <div class="onb-needs" id="onb-needs" role="list" aria-live="polite"><p class="onb-hint">Reading your answers…</p></div>
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        ${DATA.preview ? '' : `<label class="onb-taste"><input type="checkbox" id="onb-taste"${D.taste ? ' checked' : ''}>
          <span>After this, a 2-minute game so Vetto learns your taste: pick the card that feels more like you. Free, and you can skip it.</span></label>`}
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary('Continue')}</div></form>
        <p class="onb-foot">You can turn any of them on or off later.</p>`;
    },
    // What Vetto proposes (phase 3, PR E): the number to move, where it starts, the target, the last day and the two
    // caps, each with its reason (lib/intake.js); the person keeps or changes each. They become the brand's first goal.
    plan() {
      return `${back('Back', 'data-go="needs"')}${rail('plan')}<h1>Your goal, and the money</h1>
        <p class="onb-line">What Vetto proposes, and why. Change any number.</p>
        <form class="onb-form" id="onb-f" novalidate><div id="onb-plan" aria-live="polite"><p class="onb-hint">Reading your answers…</p></div>
          <small class="onb-hint" id="onb-err" aria-live="polite"></small>
          <div class="onb-acts">${primary(DATA.preview ? 'Continue' : YES, 'disabled')}</div></form>
        <p class="onb-foot">${DATA.preview ? '' : `“${YES}” is your yes: Vetto keeps it with your name and the time. `}The goal and both caps can change later: the goal on Signal, the caps on Stage → Spend.</p>`;
    },
    // 1 to 3 ways of working for that goal, each with why; one is picked
    ways() {
      return `${back('Back', 'data-go="plan"')}${rail('ways')}<h1>How we work on it</h1>
        <p class="onb-line">Vetto proposes these for your goal. Pick one.</p>
        <div class="onb-needs" id="onb-ways" role="radiogroup" aria-label="How we work on it" aria-live="polite"><p class="onb-hint">Reading your answers…</p></div>
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <form class="onb-form" id="onb-f"><div class="onb-acts">${primary(DATA.preview ? 'Finish the preview' : YES, 'disabled')}</div></form>
        <p class="onb-foot">${DATA.preview ? '' : `“${YES}” is your yes to this way. `}You can change the way of working later.</p>`;
    },
  };
  // One question: why it is asked, its options (one, a few, or any; a lone option like "Not sure yet" stands alone), its
  // words (optional), then Continue, or Skip for now while nothing is given.
  function question(step) {
    const i = QS.findIndex((q) => QSTEP(q) === step), q = QS[i], a = ans(q.key), pick = a.pick || [];
    const prev = before(step), one = q.max === 1, lb = uid('q'), sp = split(), extra = sp.more.includes(q), shown = extra ? sp.more : sp.first;
    const opts = q.options.length ? `<div class="onb-opts" role="${one ? 'radiogroup' : 'group'}" aria-labelledby="${lb}">${q.options.map(([v, l]) => {
      const on = pick.includes(v), soft = (q.exclusive || []).includes(v) ? ' is-soft' : '';
      return one ? `<button type="button" class="onb-opt${soft}" role="radio" data-v="${esc(v)}" aria-checked="${on}" tabindex="${on || (!pick.length && v === q.options[0][0]) ? 0 : -1}">${esc(l)}</button>`
        : `<button type="button" class="onb-opt${soft}" data-v="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`; }).join('')}</div>` : '';
    const t = q.text, adds = t && t.adds ? `<div class="onb-adds">${t.adds.map((w) => `<button type="button" class="onb-add" data-add="${esc(w)}">+ ${esc(w.toLowerCase())}</button>`).join('')}</div>` : '';
    const words = t ? `<div data-q-text ${textShown(q, a) ? '' : 'hidden'}>${field(t.label, (t.long ? textarea({ name: 'text', value: a.text || '', placeholder: t.placeholder, rows: 3, max: t.max })
      : input({ name: 'text', value: a.text || '', placeholder: t.placeholder, max: t.max, spell: !t.link })) + adds, t.hint || '', { aside: q.options.length ? 'Optional' : '' })}</div>` : '';
    // a second field, shown with its own option (question 7: the accounts, with "Social accounts")
    const m = q.more, more = m ? `<div data-q-more ${whenOn(m.when, pick) ? '' : 'hidden'}>${field(m.label, input({ name: 'more', value: a[m.key] || '', placeholder: m.placeholder, max: m.max, spell: false }), m.hint || '', { aside: 'Optional' })}</div>` : '';
    return `${back('Back', `data-go="${prev}"`)}${rail(step)}<p class="onb-eyebrow">${extra ? 'More, optional' : q.road ? 'First' : 'Then'} · question ${shown.indexOf(q) + 1} of ${shown.length}</p>
      <h1 id="${lb}">${esc(q.q)}</h1><p class="onb-line">Why we ask: ${esc(q.why)}</p>
      <form class="onb-form" id="onb-f" novalidate>${q.max > 1 ? `<span class="onb-label">Up to ${q.max}</span>` : ''}${opts}${words}${more}
        <small class="onb-hint" id="onb-err" aria-live="polite"></small>
        <div class="onb-acts">${primary(answered(q) ? 'Continue' : 'Skip for now')}</div></form>`;
  }

  // ---------- the brand scan (25 Nov 2026): the website and accounts of question 7, looked at in the background ----------
  const haveNow = () => { const h = ans('have'), p = h.pick || [];
    return { link: p.includes('website') || p.includes('app') ? (h.text || '').trim() : '', accounts: p.includes('social') ? (h.accounts || '').trim() : '' }; };
  // a website, an app link, or only an Instagram or a TikTok is enough to look (phase 3, PR E)
  const scanWanted = () => { const h = haveNow(); return !!(h.link || h.accounts); };
  // in place, the brand being set up is named (it is not the page's brand); it is made at the name, before question 7
  const preQ = () => (DATA.preview ? '?preview=1' : DATA.inPlace && DATA.id ? `?brand=${encodeURIComponent(DATA.id)}` : '');
  // Starts a scan when the website or the accounts changed since the last one (paid: the owner's tap). Resolves to D.scan.
  function startScan(paid = false) {
    const k = JSON.stringify([haveNow(), D.name || '']);
    if (!scanWanted()) { if (D.scan) { D.scan = null; D.foundOff = {}; keep(); } return Promise.resolve(null); }
    if (!paid && D.scan && D.scan.key === k) return Promise.resolve(D.scan);
    return fetch('/onboarding/scan', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ answers: D.answers || {}, name: D.name || '', paid, preview: !!DATA.preview, ...(DATA.inPlace ? { brand: DATA.id } : {}) }) })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || 'Vetto could not look at the website.');
        D.scan = j.scan ? { id: j.scan.id, key: k } : null; D.foundOff = {}; keep(); return D.scan; }));
  }

  // ---------- each step's behaviour ----------
  const WIRE = {
    more() {
      $('[data-more]', card).onclick = () => { D.more = true; keep(); go(after('more')); };
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); D.more = false; keep(); go('understood'); };
    },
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
    // the last account step: it sends (what you will do is no longer asked, piece 1d)
    role() { const f = $('#onb-f', card); f.onsubmit = (e) => { e.preventDefault(); send({ name: D.name, photo: D.photo || '' }, $('.onb-primary', f)); }; },
    brand() {
      const f = $('#onb-f', card), btn = $('.onb-primary', f), name = $('input[name=name]', f);
      const check = () => { btn.disabled = !name.value.trim(); D.name = name.value; keep(); };
      name.oninput = check; check();
      f.onsubmit = async (e) => { e.preventDefault(); if (btn.disabled) return;
        if (DATA.inPlace && !DATA.id && !(await make(name, btn))) return;
        go('logo'); };
      setTimeout(() => name.focus({ preventScroll: true }), 60);
    },
    logo() {
      const f = $('#onb-f', card), err = $('#onb-err', card);
      $('input[name=logo]', f).onchange = async (e) => { const img = await readImage(e.target.files[0], { png: true }); if (img && img.error) { err.textContent = img.error; err.className = 'onb-hint is-error'; return; } if (img) { D.logo = img; keep(); } draw('logo'); };
      const nl = $('[data-nologo]', card); if (nl) nl.onclick = () => { D.logo = null; keep(); draw('logo'); };
      f.onsubmit = (e) => { e.preventDefault(); go(QS.length ? QSTEP(QS[0]) : 'understood'); };
    },
    understood() {
      const list = $('#onb-und', card), err = $('#onb-err', card);
      let rows = [], editing = null, off = [];
      // a line's correction: { text, why } (a plain string from an older draft is the text)
      const fixOf = (k) => { const f = (D.fixes || {})[k]; return f && typeof f === 'object' ? { text: (f.text || '').trim(), why: f.why || [] } : { text: (f || '').trim(), why: [] }; };
      const paint = () => {
        list.innerHTML = rows.map((r) => {
          const fix = fixOf(r.key), text = fix.text || r.text, q = qOf(`q-${r.step}`), changed = fix.text || fix.why.length;
          // What's off (piece 2a): a tap on what is wrong, and/or the line written your way
          if (editing === r.key) return `<li class="editing"><b>${esc(r.label)}</b><span>
            <span class="onb-label">What's off?</span><span class="onb-opts" role="group" aria-label="What's off?">${(DATA.lineOff || []).map((x) => `<button type="button" class="onb-opt" data-off="${esc(x)}" aria-pressed="${off.includes(x)}">${esc(x)}</button>`).join('')}</span>
            ${textarea({ name: 'fix', value: text, rows: 3, max: 400, label: `${r.label}, in your words` })}
            <span class="onb-und-acts">${quiet('Save', 'data-save')}${quiet('Cancel', 'data-cancel')}${q ? quiet('Change the answer instead', `data-go="q-${r.step}"`) : ''}</span></span></li>`;
          const note = [fix.text ? 'Your words' : '', fix.why.length ? `Off: ${fix.why.join(', ').toLowerCase()}` : ''].filter(Boolean).join(' · ');
          return `<li class="${text ? '' : 'empty'}"><b>${esc(r.label)}</b><span>${text ? esc(text) : 'Nothing yet.'}${note ? `<small>${esc(note)}</small>` : ''}</span>
            <em>${changed ? quiet('Undo', `data-undo="${r.key}"`) : quiet(text ? 'Not right' : 'Add', `data-fix="${r.key}"`)}</em></li>`;
        }).join('');
        $$('[data-go]', list).forEach((b) => (b.onclick = () => go(b.dataset.go)));
        $$('[data-fix]', list).forEach((b) => (b.onclick = () => { editing = b.dataset.fix; off = [...fixOf(editing).why]; paint(); const t = $('textarea', list); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }));
        $$('[data-off]', list).forEach((b) => (b.onclick = () => { const x = b.dataset.off; off = off.includes(x) ? off.filter((y) => y !== x) : [...off, x]; b.setAttribute('aria-pressed', String(off.includes(x))); }));
        $$('[data-undo]', list).forEach((b) => (b.onclick = () => { const f = { ...(D.fixes || {}) }; delete f[b.dataset.undo]; D.fixes = f; keep(); paint(); }));
        const t = $('textarea', list);
        if (t) {
          const row = rows.find((r) => r.key === editing);
          $('[data-save]', list).onclick = () => { const v = t.value.trim(), f = { ...(D.fixes || {}) }, own = v && v !== row.text ? v : '';
            if (own || off.length) f[editing] = { text: own, why: off }; else delete f[editing];
            D.fixes = f; keep(); editing = null; off = []; paint(); };
          $('[data-cancel]', list).onclick = () => { editing = null; paint(); };
          t.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); editing = null; paint(); } };
        }
      };
      fetch('/onboarding/understood', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ answers: D.answers || {}, ...(DATA.inPlace ? { brand: DATA.id } : {}) }) })
        .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || 'Vetto could not read the answers.'); rows = j.rows || []; paint(); }))
        .catch((e) => { list.innerHTML = '<li class="empty"><span>The lines could not be read. Vetto still starts from your answers.</span></li>'; err.textContent = e.message; err.className = 'onb-hint is-error'; });
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); go('found'); };
    },
    // What we found: the parts of the scan while it runs, then the lines; each line can be said to be off (reasons and/or
    // words, kept with the brand). Continue never waits for the scan: it goes on in the background either way.
    found() {
      const list = $('#onb-found', card), more = $('#onb-found-more', card), err = $('#onb-err', card), verdict = $('#onb-found-verdict', card);
      const say = (m) => { err.textContent = m; err.className = `onb-hint${m ? ' is-error' : ''}`; };
      const STATE = { start: 'Looking…', done: 'Done', error: 'Could not read' };
      let data = null, editing = null, off = [], timer = null, t0 = Date.now(), retried = false;
      const offOf = (k) => { const o = (D.foundOff || {})[k]; return o && typeof o === 'object' && !Array.isArray(o) ? { why: o.why || [], text: o.text || '' } : { why: [], text: '' }; };
      // while it looks: a tip at a time, as a game shows while it loads (phase 3, PR E)
      const tipEl = $('#onb-tip', card);
      const tip = () => { if (!tipEl || !tipEl.isConnected) return; const n = Math.floor((Date.now() - t0) / 6000) % TIPS.length; tipEl.hidden = false; tipEl.textContent = `Tip: ${TIPS[n]}`; };
      const running = () => {
        tip();
        const st = data.scan.stages || {};
        list.innerHTML = data.stages.map(([k, l]) => { const x = st[k];
          return `<li><b>${esc(l)}</b><span><small>${esc(x ? STATE[x.state] || x.state : 'Waiting')}</small></span></li>`; }).join('');
        more.textContent = Date.now() - t0 > 60000 ? 'Still looking. You can go on: Vetto keeps looking and keeps what it finds.'
          : data.found.writing ? 'Putting it in plain words…' : '';
      };
      const paint = () => {
        const f = data.found, sc = data.scan;
        if (tipEl) tipEl.hidden = true;
        // how the brand seems to get customers, in a sentence or two (piece 3), when Vetto could write it
        verdict.textContent = f.verdict || ''; verdict.hidden = !f.verdict;
        if (sc.status !== 'done') {
          list.innerHTML = `<li class="empty"><span>We could not read ${esc(sc.input || 'your accounts')}. Some sites keep robots out. Vetto starts from your answers.</span></li>`;
          more.textContent = ''; return;
        }
        list.innerHTML = !f.lines.length ? '<li class="empty"><span>Your website does not show much from outside. Vetto starts from your answers.</span></li>'
          : f.lines.map((l) => {
            const o = offOf(l.key), isOff = o.why.length || o.text;
            if (editing === l.key) return `<li class="editing"><b>${esc(l.label)}</b><span>
              <span class="onb-label">What's off?</span><span class="onb-opts" role="group" aria-label="What's off?">${(DATA.foundReasons || []).map((x) => `<button type="button" class="onb-opt" data-off="${esc(x)}" aria-pressed="${off.includes(x)}">${esc(x)}</button>`).join('')}</span>
              ${textarea({ name: 'fix', value: o.text, rows: 2, max: 300, label: `${l.label}: what is right, in your words` })}
              <span class="onb-und-acts">${quiet('Save', 'data-save')}${quiet('Cancel', 'data-cancel')}</span></span></li>`;
            const note = [l.likely ? 'Likely, not sure' : '', isOff ? `Off: ${[...o.why.map((x) => x.toLowerCase()), o.text].filter(Boolean).join(', ')}` : ''].filter(Boolean).join(' · ');
            return `<li><b>${esc(l.label)}</b><span>${esc(l.text)}${note ? `<small>${esc(note)}</small>` : ''}</span>
              <em>${isOff ? quiet('Undo', `data-undo="${esc(l.key)}"`) : quiet('Not right', `data-fix="${esc(l.key)}"`)}</em></li>`;
          }).join('');
        $$('[data-fix]', list).forEach((b) => (b.onclick = () => { editing = b.dataset.fix; off = [...offOf(editing).why]; paint(); $('textarea', list)?.focus(); }));
        $$('[data-off]', list).forEach((b) => (b.onclick = () => { const x = b.dataset.off; off = off.includes(x) ? off.filter((y) => y !== x) : [...off, x]; b.setAttribute('aria-pressed', String(off.includes(x))); }));
        $$('[data-undo]', list).forEach((b) => (b.onclick = () => { const o = { ...(D.foundOff || {}) }; delete o[b.dataset.undo]; D.foundOff = o; keep(); paint(); }));
        const t = $('textarea', list);
        if (t) {
          const close = () => { editing = null; off = []; paint(); };
          $('[data-save]', list).onclick = () => { const o = { ...(D.foundOff || {}) }, v = t.value.trim();
            if (off.length || v) o[editing] = { why: off, text: v }; else delete o[editing]; D.foundOff = o; keep(); close(); };
          $('[data-cancel]', list).onclick = close;
          t.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
        }
        // what could not be seen from outside; the paid look (ad libraries, account numbers) only when the owner taps it
        if (!f.paidChecked && data.paidReady) {
          more.innerHTML = `${esc(f.unseenText || `${f.unseen} things could not be checked from outside, like your ads and the numbers of your accounts.`)} ${quiet(`Check them too · ${data.paidNote || `up to ${data.maxCredits} credits`}`, 'data-paid')}`;
          const pb = $('[data-paid]', more);
          pb.onclick = () => { pb.disabled = true; startScan(true).then(() => { t0 = Date.now(); poll(); }).catch((e) => { pb.disabled = false; say(e.message); }); };
        } else more.textContent = f.unseenText || (f.unseen ? `${f.unseen} things could not be checked from outside. Vetto keeps the list.` : '');
      };
      const poll = () => {
        if (!list.isConnected) return;
        if (!D.scan) { startScan().then((sc) => (sc ? poll() : go('needs', true))).catch((e) => say(e.message)); return; }
        const id = D.scan.id;
        fetch(`/onboarding/scan/${encodeURIComponent(id)}.json${preQ()}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
          .then((r) => r.json().then((j) => {
            if (!list.isConnected || !D.scan || D.scan.id !== id) return;
            // a scan the server no longer has (a preview's, after a restart): look again, once
            if (r.status === 404 && !retried) { retried = true; D.scan = null; keep(); poll(); return; }
            if (!r.ok) throw new Error(j.error || 'Vetto could not read what it found.');
            data = j;
            if (j.scan.status === 'running' || j.found.writing) { running(); timer = setTimeout(poll, 1200); } else paint();
          }))
          .catch((e) => say(e.message));
      };
      poll();
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); clearTimeout(timer); go('needs'); };
    },
    needs() {
      const box = $('#onb-needs', card), btn = $('.onb-primary', card), err = $('#onb-err', card);
      let rows = [], states = [];
      const stateOf = (n) => (D.needs || {})[n.key] || n.state;
      const label = (s) => (states.find(([k]) => k === s) || [s, s])[1];
      const paint = () => {
        box.innerHTML = rows.map((n) => { const s = stateOf(n), mine = s !== n.state;
          return `<button type="button" class="onb-need is-${esc(s)}" role="listitem" data-need="${esc(n.key)}" aria-label="${esc(n.label)}: ${esc(label(s))}. Tap to change.">
            <span class="onb-need-h"><b>${esc(n.label)}</b><i class="onb-state is-${esc(s)}">${esc(label(s))}</i></span>
            <small>${esc(mine ? (s === 'start' ? 'You picked it to start with.' : s === 'later' ? 'You put it for later.' : 'You said it is not needed now.') : n.why)}</small>
            <span class="onb-need-what">${esc(n.line)}</span></button>`; }).join('');
        const none = !rows.some((n) => stateOf(n) === 'start');
        btn.disabled = none; err.textContent = none ? 'Pick at least one to start with.' : ''; err.className = `onb-hint${none ? ' is-error' : ''}`;
        $$('[data-need]', box).forEach((b) => (b.onclick = () => { const n = rows.find((x) => x.key === b.dataset.need), order = states.map(([k]) => k);
          const nextState = order[(order.indexOf(stateOf(n)) + 1) % order.length], v = { ...(D.needs || {}) };
          if (nextState === n.state) delete v[n.key]; else v[n.key] = nextState;
          D.needs = v; keep(); paint(); $(`[data-need="${n.key}"]`, box).focus(); }));
      };
      btn.disabled = true;
      fetch('/onboarding/understood', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ answers: D.answers || {}, ...(DATA.inPlace ? { brand: DATA.id } : {}) }) })
        .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || 'Vetto could not read the answers.'); rows = j.needs || []; states = j.states || []; paint(); }))
        .catch((e) => { box.innerHTML = ''; err.textContent = e.message; err.className = 'onb-hint is-error'; });
      // the taste game (research/visual-onboarding/PLAN.md, decision 5): optional, offered once here; ticked, the person
      // lands on it when the onboarding is done
      const taste = $('#onb-taste', card);
      if (taste) taste.onchange = () => { D.taste = taste.checked; keep(); };
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); if (btn.disabled) return;
        D.needsPicked = Object.fromEntries(rows.map((n) => [n.key, stateOf(n)])); keep(); go('plan'); };
    },
    plan() {
      const box = $('#onb-plan', card), btn = $('.onb-primary', card), err = $('#onb-err', card);
      const say = (m) => { err.textContent = m; err.className = `onb-hint${m ? ' is-error' : ''}`; };
      proposal().then((p) => {
        const P = { ...planOf(p), ...(D.plan || {}) }, w = p.why;
        const num = (name, label, why, o = {}) => field(label, `<input class="onb-input" type="${o.type || 'number'}" name="${name}" value="${esc(P[name] ?? '')}" ${o.type === 'date' ? `min="${esc(p.goal.from)}"` : 'min="0" step="any" inputmode="decimal"'} ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''} aria-labelledby="{{lb}}">`, why);
        box.innerHTML = `<div class="onb-field"><span class="onb-label">The number</span><p class="onb-plan-n"><b>${esc(p.goal.label)}</b></p><small class="onb-hint">${esc(w.metric)}</small></div>
          ${num('baseline', `Where it is today, in ${p.goal.unit || p.goal.label}`, w.baseline, { placeholder: 'Not known yet' })}
          ${num('target', 'The target', w.target)}
          ${num('until', 'By', w.until, { type: 'date' })}
          ${num('monthly_usd', 'Monthly cap for making the content, USD', w.monthly)}
          ${num('ads_usd', 'Ads cap, USD a month', w.ads)}`;
        const check = () => { const t = Number(P.target), m = Number(P.monthly_usd);
          const bad = !(t > 0) ? 'The target is a number above 0.' : !P.until ? 'Pick the last day.' : !(m > 0) ? 'The monthly cap is above 0.' : !(Number(P.ads_usd) >= 0) ? 'The ads cap is 0 or more.' : '';
          btn.disabled = !!bad; say(bad); };
        $$('input', box).forEach((i) => (i.oninput = () => { P[i.name] = i.value; D.plan = { ...(D.plan || {}), [i.name]: i.value }; keep(); check(); }));
        check();
      }).catch((e) => { box.innerHTML = ''; say(e.message); });
      // the click is the person's yes to the goal and the caps: its time goes with the answers, sent at the last step
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); if (btn.disabled) return; if (!DATA.preview) { D.planYes = new Date().toISOString(); keep(); } go('ways'); };
    },
    ways() {
      const box = $('#onb-ways', card), btn = $('.onb-primary', card), err = $('#onb-err', card);
      let ways = [];
      const paint = () => {
        if (!ways.some((x) => x.key === D.way)) D.way = '';
        box.innerHTML = ways.map((x, k) => `<button type="button" class="onb-need${D.way === x.key ? ' is-start' : ''}" role="radio" aria-checked="${D.way === x.key}" data-way="${esc(x.key)}">
          <span class="onb-need-h"><b>${esc(x.label)}</b>${k === 0 ? '<i class="onb-state is-later">Best fit</i>' : ''}</span><small>${esc(x.why)}</small><span class="onb-need-what">${esc(x.line)}</span></button>`).join('');
        btn.disabled = !D.way;
        $$('[data-way]', box).forEach((b) => (b.onclick = () => { D.way = b.dataset.way; keep(); paint(); $(`[data-way="${D.way}"]`, box).focus(); }));
      };
      proposal().then((p) => { ways = p.ways || []; paint(); }).catch((e) => { box.innerHTML = ''; err.textContent = e.message; err.className = 'onb-hint is-error'; });
      $('#onb-f', card).onsubmit = (e) => { e.preventDefault(); if (btn.disabled) return;
        proposal().then((p) => { const P = { ...planOf(p), ...(D.plan || {}) }, n = (v) => (v === '' || v == null ? null : Number(v));
          send({ name: (D.name || '').trim(), logo: D.logo ? D.logo.data : '', answers: D.answers || {}, fixes: D.fixes || {}, needs: D.needsPicked || {},
            found: D.scan && /^\d+$/.test(String(D.scan.id)) ? { scan: D.scan.id, off: D.foundOff || {} } : null,
            goal: { ...p.goal, baseline: n(P.baseline), target: n(P.target), until: P.until },
            caps: { monthly_usd: n(P.monthly_usd), ads_usd: n(P.ads_usd) }, way: D.way,
            yes: { goal: { button: YES, at: D.planYes }, caps: { button: YES, at: D.planYes }, way: { button: YES, at: new Date().toISOString() } },
            ...(DATA.again ? { again: true } : {}) }, btn); }); };
    },
  };
  // What Vetto proposes from the answers (POST /onboarding/proposal, free, nothing saved), once per set of answers
  let PROP = null;
  function proposal() {
    const k = JSON.stringify(D.answers || {});
    if (PROP && PROP.k === k) return PROP.p;
    const p = fetch('/onboarding/proposal', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ answers: D.answers || {}, ...(DATA.inPlace ? { brand: DATA.id } : {}) }) })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || 'Vetto could not read the answers.'); return j; }));
    PROP = { k, p }; p.catch(() => { PROP = null; });
    return p;
  }
  const planOf = (p) => ({ baseline: p.goal.baseline ?? '', target: p.goal.target, until: p.goal.until, monthly_usd: p.caps.monthly_usd, ads_usd: p.caps.ads_usd });
  // the tips shown while the scan looks (a game's loading screen)
  const TIPS = ['Every yes and every no you give is kept: Vetto learns your taste from them.',
    'Nothing paid starts by itself until the owner gives a daily sum on Stage → Spend.',
    'A save from TikTok or Instagram, sent with the iOS Shortcut, lands in Lens in seconds.',
    'Vetto counts what happens through tracked links: taps, sign-ups, orders.',
    'Two versions side by side beat one guess: experiments live on Signal.',
    'The goal can change any time. Vetto keeps the old one, ended, not deleted.'];
  function wireQuestion(step) {
    const i = QS.findIndex((q) => QSTEP(q) === step), q = QS[i];
    // the next question this road asks, read when leaving: an answer here can bring one in or leave it out
    const nextStep = () => after(step);
    const f = $('#onb-f', card), btn = $('.onb-primary', f), err = $('#onb-err', card), box = $('[data-q-text]', f), t = box && $('[name=text]', box);
    const ex = q.exclusive || [];
    const save = (p) => { D.answers = { ...(D.answers || {}), [q.key]: { ...ans(q.key), ...p } }; keep(); btn.textContent = answered(q) ? 'Continue' : 'Skip for now'; };
    const say = (m) => { err.textContent = m; err.className = `onb-hint${m ? ' is-error' : ''}`; };
    const mbox = $('[data-q-more]', f), mt = mbox && $('[name=more]', mbox);
    const paint = (pick) => { $$('.onb-opt', f).forEach((b) => { const on = pick.includes(b.dataset.v); b.setAttribute(q.max === 1 ? 'aria-checked' : 'aria-pressed', String(on)); if (q.max === 1) b.tabIndex = on ? 0 : -1; });
      if (box) box.hidden = !textShown(q, { pick }); if (mbox) mbox.hidden = !whenOn(q.more.when, pick); };
    const toggle = (v) => {
      let pick = [...(ans(q.key).pick || [])];
      if (q.max === 1) pick = [v];
      else if (pick.includes(v)) pick = pick.filter((x) => x !== v);
      else if (ex.includes(v)) pick = [v];
      else { pick = pick.filter((x) => !ex.includes(x)); if (q.max && pick.length >= q.max) { say(`Up to ${q.max}. Unpick one first.`); return; } pick.push(v); }
      say(''); save({ pick }); paint(pick);
      // a field that has just appeared ("Something else", "Website") is where the words go next
      if (t && q.text.when && [].concat(q.text.when).includes(v) && pick.includes(v)) setTimeout(() => t.focus({ preventScroll: true }), 30);
      else if (mt && [].concat(q.more.when).includes(v) && pick.includes(v)) setTimeout(() => mt.focus({ preventScroll: true }), 30);
    };
    $$('.onb-opt', f).forEach((b) => (b.onclick = () => toggle(b.dataset.v)));
    const group = $('[role=radiogroup]', f);
    if (group) { const items = $$('.onb-opt', f);
      group.onkeydown = (e) => { const k = items.indexOf(document.activeElement); if (k < 0) return;
        const to = { ArrowRight: k + 1, ArrowDown: k + 1, ArrowLeft: k - 1, ArrowUp: k - 1 }[e.key]; if (to === undefined) return; e.preventDefault();
        const b = items[(to + items.length) % items.length]; b.focus(); toggle(b.dataset.v); }; }
    if (t) t.oninput = () => save({ text: t.value });
    if (mt) mt.oninput = () => save({ [q.more.key]: mt.value });
    // "+ age", "+ job", "+ city": a new line that starts with the word, the cursor after it
    $$('[data-add]', f).forEach((b) => (b.onclick = () => { const v = t.value.replace(/\s+$/, '');
      t.value = `${v}${v ? '\n' : ''}${b.dataset.add}: `; save({ text: t.value }); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }));
    f.onsubmit = (e) => { e.preventDefault(); if (q.more) startScan(); go(nextStep()); };
    const first = q.options.length ? $('.onb-opt[aria-checked="true"], .onb-opt[aria-pressed="true"], .onb-opt', f) : t;
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 60);
  }

  // in place: the brand is made when its name is given; closed after this, it waits in the account menu
  async function make(name, btn) {
    const was = btn.textContent;
    btn.disabled = true; btn.textContent = 'Making the brand…';
    try {
      const r = await fetch('/onboarding/new-brand', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ name: name.value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The brand was not made. Try again.');
      forget(); DATA.id = j.id; KEY = keyOf(); keep();
      document.dispatchEvent(new CustomEvent('vetto:brand-made', { detail: { id: j.id, name: j.name } }));
      return true;
    } catch (e) { setHint(name, e.message, 'error'); return false; }
    finally { btn.disabled = false; btn.textContent = was; }
  }

  // the last step of a part: send it; the server says where to go next (the brand steps, or the Hub)
  async function send(body, btn) {
    const err = $('#onb-err', card), was = btn.textContent;
    btn.disabled = true; btn.textContent = DATA.preview ? 'Finishing…' : 'Saving…';
    try {
      const r = await fetch(`/onboarding/${DATA.kind}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...body, preview: !!DATA.preview, ...(DATA.inPlace ? { brand: DATA.id } : {}) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'That did not save. Try again.');
      const taste = DATA.kind === 'brand' && !DATA.preview && D.taste;
      forget(); location.href = taste ? '/core/taste' : j.next || '/light';
    } catch (e) { btn.disabled = false; btn.textContent = was; if (err) { err.textContent = e.message; err.className = 'onb-hint is-error'; } }
  }

  // ---------- routing: ?step=…, with the browser's Back ----------
  const ORDER = DATA.kind === 'account' ? ['you', 'photo', 'role'] : ['brand', 'logo', ...QS.map(QSTEP), 'more', 'understood', 'found', 'needs', 'plan', 'ways'];
  const TITLES = { you: 'Your name', photo: 'Your photo', role: 'Your role', brand: 'Your brand', logo: 'The logo', understood: 'What we understood', found: 'What we found', needs: 'Where we start', plan: 'Your goal', ways: 'How we work', more: 'More questions',
    ...Object.fromEntries(QS.map((q) => [QSTEP(q), q.short])) };
  // ---------- the dots beside "vetto" (17 Nov 2026, his ask): done and now full, the rest faint. Going to the next step a
  // drop runs from one dot to the next and fills it; going back, it runs back ----------
  const top = document.querySelector('.onb-top');
  const strip = top ? (() => {
    const el = document.createElement('span');
    el.className = 'onb-steps';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<b class="onb-flow"></b>';
    top.insertBefore(el, $('.onb-preview', top));
    return el;
  })() : null;
  let at = -1;
  // a dot for each step this person walks (9 Dec 2026): the questions of their road, not every question there is, so
  // the row fits a phone; when an answer brings a question in or leaves it out, the row is drawn again
  const walked = () => (DATA.kind === 'account' ? ORDER : ['brand', 'logo', ...walk(), 'understood', ...(scanWanted() ? ['found'] : []), 'needs', 'plan', 'ways']);
  function stepDots(step) {
    if (!strip) return;
    const list = walked(), i = Math.max(0, list.indexOf(step));
    if (strip.dataset.steps !== list.join()) {
      strip.innerHTML = list.map(() => '<i></i>').join('') + '<b class="onb-flow"></b>';
      strip.dataset.steps = list.join(); at = -1;
    }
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

  let here = null;   // the step drawn now, for go(): which way the person is going
  function draw(step) {
    here = step;
    stepDots(step);
    card.classList.toggle('wide', ['understood', 'found', 'needs', 'plan', 'ways'].includes(step));
    const q = qOf(step);
    card.innerHTML = q ? question(step) : STEPS[step]();
    if (!STILL) { card.classList.remove('onb-in'); void card.offsetWidth; card.classList.add('onb-in'); }
    $$('[data-go]', card).forEach((b) => (b.onclick = () => go(b.dataset.go)));
    if (q) wireQuestion(step); else WIRE[step]();
    // "Back" sits in the top row, beside the dots (his ask): the step's own Back moves there, the last one goes
    if (top) {
      $('.onb-back', top)?.remove();
      const b = $('.onb-back', card);
      if (b) top.insertBefore(b, strip || $('.onb-preview', top));
    }
    document.title = `${TITLES[step]} · Vetto`;
  }
  function go(step, replace = false) {
    // no website, nothing was looked at: "What we found" is stepped over, both ways
    if (step === 'found' && !scanWanted()) step = ORDER.indexOf(here) > ORDER.indexOf('found') ? 'understood' : 'needs';
    // a question this road does not ask (opened by a link or the browser's Back) is stepped over the same way
    const q = qOf(step);
    // (and one behind "More questions" not asked for, or "More questions" when there are none)
    const w = walk();
    if ((q || step === 'more') && !w.includes(step)) { const k = ORDER.indexOf(step), fw = ORDER.indexOf(here) < k;
      step = fw ? (w.find((s) => ORDER.indexOf(s) > k) || 'understood') : ([...w].reverse().find((s) => ORDER.indexOf(s) < k) || 'logo'); }
    const u = new URL(location.href); if (!DATA.inPlace) u.searchParams.set('step', step);
    history[replace ? 'replaceState' : 'pushState']({ step }, '', u); draw(step);
  }
  addEventListener('popstate', (e) => { if (DATA.inPlace && !(e.state && e.state.step)) return;
    const s = (e.state && e.state.step) || new URLSearchParams(location.search).get('step'); draw(ORDER.includes(s) ? s : ORDER[0]); }, { signal });
  const asked = DATA.inPlace ? null : new URLSearchParams(location.search).get('step');
  // a later step opened straight (a reload) needs the steps before it: the name first
  const first = ORDER.includes(asked) && (asked === ORDER[0] || (D.name || '').trim()) ? asked : ORDER[0];
  go(first, true);
}
window.vettoOnboarding = start;
const tag = document.getElementById('onb-data');
if (tag) start(JSON.parse(tag.textContent || '{}'));
})();
