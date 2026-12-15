// Studio · Batches, the board (9 Nov 2026): the team's redesign of Batches (the prototype reviewed on 6-9 Nov),
// drawn from GET /batches/api into a shadow root of #vb-board (its styles: batches-board.css). Every video is a card on
// Idea · Scripted · Made · Posted, or on a day of the week. A new batch takes two short steps. A card opens a sheet that
// shows only what its stage needs; tapping a stage moves the card there. A post link is checked against the account and
// gives the publish time (a TikTok video's id holds it). Each change shows at once and is sent to POST /batches/api/…;
// what is typed is sent after a short pause. Removing is undone with Undo, never asked twice. A card dropped on a card of
// another batch of the same account joins that batch (12 Nov 2026), with Undo too.
(() => {
  const host = document.getElementById('vb-board');
  if (!host) return;
  const R = host.attachShadow({ mode: 'open' });
  const css = document.querySelector('script[src*="batches-board.js"]')?.src.replace(/batches-board\.js/, 'batches-board.css') || '/static/r16/batches-board.css';
  R.innerHTML = `<link rel="stylesheet" href="${css}"><p class="meta">Loading the board…</p>`;

  // ---------------------------------------------------------------- talking to the engine
  const call = (path, body, form) => fetch(`/batches/api${path}`, {
    method: body || form ? 'POST' : 'GET', credentials: 'same-origin',
    headers: form ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' },
    body: form || (body ? JSON.stringify(body) : undefined),
  }).then(async r => {
    const j = await r.json().catch(() => ({ ok: false, error: r.status === 401 || r.redirected ? 'You are signed out. Sign in again.' : 'The engine did not answer. Try again.' }));
    if (!r.ok || j.ok === false) throw new Error(j.error || 'Could not save.');
    return j;
  });
  // one queue per batch, so its changes land in the order they were made
  const queues = new Map();
  const send = (id, path, body, form) => {
    const q = (queues.get(id) || Promise.resolve()).then(() => call(path, body, form));
    queues.set(id, q.catch(() => {}));
    return q.catch(e => { toast(e.message, { bad: true }); throw e; });
  };

  let D, S;
  const $ = id => R.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A re-render that morphs: cards with the same view-transition-name glide to their new place.
  function vt(fn) {
    if (!document.startViewTransition || REDUCED || document.hidden) return fn();
    let done = false;
    const run = () => { if (!done) { done = true; fn(); } };
    const t = document.startViewTransition(run);
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => {});
    setTimeout(() => { if (!done) { t.skipTransition?.(); run(); } }, 250);
  }
  function toast(text, { undo, bad } = {}) {
    let t = R.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); R.append(t); }
    t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button class="toast-undo">Undo</button>' : ''}`;
    t.classList.toggle('act', Boolean(undo));
    t.classList.toggle('bad', Boolean(bad));
    if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('on'); };
    t.classList.add('on');
    clearTimeout(t.hideAfter);
    t.hideAfter = setTimeout(() => t.classList.remove('on'), undo || bad ? 6000 : 2400);
  }
  const ICON = {
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 16V5M7 10l5-5 5 5"/><path d="M5 19h14"/></svg>',
    x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  // ---------------------------------------------------------------- the data, as the board uses it
  const WORD = { TOFU: 'Know', MOFU: 'Like', BOFU: 'Love' };
  // a level is stored TOFU / MOFU / BOFU and written TOF / MOF / BOF (lib/board.js LEVEL_LABEL)
  const lvl = k => D.levels?.[k]?.label || k;
  const account = id => D.accounts.find(a => a.id === id) || { name: 'Account', handle: '' };
  const person = id => D.people.find(p => p.id === id) || { name: 'Unassigned', i: '–' };
  const personIndex = id => D.people.findIndex(p => p.id === id) % 2;
  // A batch's name (lib/board.js batchName): its subject, else the name the engine gave it (an old code such as P4, or
  // "Batch 9 Dec"); a piece is the batch's name and its number, "Ce mâncăm? #2". The level stays a label of its own.
  const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
  const bname = b => cut(String(b.subject || '').trim().replace(/\s+/g, ' '), 60) || b.name || 'Batch';
  const code = (b, u) => `${bname(b)} #${u.n}`;
  const statusLabel = s => D.statuses.find(([k]) => k === s)?.[1] || 'Idea';
  const stageIndex = s => D.statuses.findIndex(([k]) => k === s);
  const label = (list, k) => list.find(([v]) => v === k)?.[1] || '';
  // A piece's state in Vetto's words (lib/pieces.js) and what it cost, for a card that is a piece; '' for one that is not.
  const MADE = { engine: 'Vetto', claude: 'Claude', figma: 'Figma', hand: 'by hand' };
  // null (no cost recorded) shows nothing; a cost recorded at 0 shows "$0"
  const usd = n => (typeof n !== 'number' || !Number.isFinite(n) || n < 0 ? '' : n === 0 ? '$0' : `$${n < 1 ? n.toFixed(2) : n.toFixed(n < 10 ? 2 : 0)}`);
  // the links to a piece's files (lib/pieces.js files): a picture kept with the brand shows as the picture, a web link opens, a path on a Mac or a Figma address shows as words
  const ROLE = { final: 'Final', reference: 'Reference', source: 'Source', other: 'File' };
  const fileName = f => f.name || String(f.url).replace(/^https?:\/\/(www\.)?/, '').split(/[?#]/)[0];
  const pieceFiles = u => (u.piece?.files?.length ? `<div class="fl"><span>Files</span>${u.piece.files.map(f => (f.url.startsWith('/brand/pictures/') ? `<a class="fl-pic" href="${esc(f.url)}" target="_blank" rel="noopener" title="${esc(fileName(f))}"><img src="${esc(f.url)}" alt="${esc(`${ROLE[f.role] || 'File'}: ${fileName(f)}`)}" loading="lazy"></a>` : `<div class="m-link"><span class="m-host">${ICON.link}${esc(ROLE[f.role] || 'File')}</span>${isUrl(f.url)
    ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(fileName(f))}</a>` : `<a title="${esc(f.url)}">${esc(fileName(f))}</a>`}</div>`)).join('')}</div>` : '');
  const pieceLine = u => (u.piece ? [u.piece.label, usd(u.piece.cost)].filter(Boolean).join(' · ') : '');
  // A person decides a piece here (8 Dec 2026): approve with their own words, veto with the reason (it goes back to
  // script written), or move it to another state before it is posted. An agent's proposal to approve shows above; only
  // a person's yes approves. Posting stays the board's own (the post link); creating a piece stays in Claude.
  const BEFORE_POST = ['script_written', 'reference_found', 'sent_to_generation', 'generated', 'approved'];
  const rankOf = k => (D.pieceStates || []).findIndex(([s]) => s === k);
  function decideField(u) {
    const p = u.piece;
    if (!p || rankOf(p.state) > rankOf('approved') || rankOf(p.state) < 0) return '';
    const words = S.dw[u.uid] || '', approved = p.state === 'approved';
    const prop = p.proposal ? `<div class="check warn"><span class="w">Proposed to approve${p.proposal.by ? ` by an agent with ${esc(p.proposal.by)}'s key` : ' by an agent'}${p.proposal.words ? `: “${esc(p.proposal.words)}”` : ''}. It is approved only when a person says yes.</span></div>` : '';
    const moves = (D.pieceStates || []).filter(([k]) => BEFORE_POST.includes(k) && k !== p.state && k !== 'approved');
    return `<div class="words decide"><label class="wl"><span>Decide · now ${esc(p.label)}</span>
      <textarea class="field" data-dw rows="2" maxlength="500" placeholder="Your words: what you say yes to, or why not">${esc(words)}</textarea></label>${prop}
      <div class="acts">${approved ? '' : '<button type="button" class="btn small" data-pa>Approve</button>'}${rankOf(p.state) > 0 ? '<button type="button" class="btn quiet small danger" data-pv>Veto</button>' : ''}
        ${moves.length ? `<select data-pm aria-label="Move the piece to another state"><option value="">Move to…</option>${moves.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>` : ''}</div>
      <span class="fl-note">Approve needs your words; a veto or a step back needs the reason. Both go into the decision log as yours.</span></div>`;
  }
  // the move, saved by the engine (lib/pieces.js move, said in the page): the batch comes back as it is now
  function decide(uid, state) {
    const { b, u } = byUid(uid);
    if (!u?.piece) return;
    const words = String(S.dw[uid] || '').trim();
    const back = rankOf(state) < rankOf(u.piece.state);
    if (state === 'approved' && !words) return toast('Write your words first: what you say yes to.', { bad: true });
    if (back && !words) return toast('Write the reason first: why it goes back.', { bad: true });
    send(b.id, `/piece/${encodeURIComponent(u.piece.uid)}/state`, { state, ...(back ? { reason: words } : { words }) }).then(j => {
      merge(j); delete S.dw[uid];
      toast(`${code(b, u)} is ${u.piece.label}.`);
      if (S.open === uid) openSheet(uid);
      vt(render);
    }, () => {});
  }
  // ---------------------------------------------------------------- a design piece's brief (9 Dec 2026, VETTO.md §4)
  // A static or a carousel is made only after its brief is approved. The sheet asks one thing at a time (the engine's
  // `next`), with taps where the answer is a choice; references are picked with the shared picker (public/fx/picker.js)
  // from what Vetto already holds, or pasted as a Pinterest link (kept as a link, never fetched); "Approve the brief"
  // takes the person's words. Everything is said in the page (lib/briefs.js write, lib/references.js recordPick).
  const MARK_WORDS = { logo: 'Logo', face: 'Face', mascot: 'Mascot', character: 'A character' };
  const BLOCK_WORDS = { headline: 'Headline', body: 'Body', picture: 'Picture', product: 'Product', price: 'Price', offer: 'Offer', cta: 'CTA', logo: 'Logo', person: 'Person', list: 'List', number: 'Number' };
  const shown = v => (v === true ? 'yes' : v === false ? 'no' : Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? x.ref : x)).join(', ')
    : v && typeof v === 'object' ? (v.none ? `none: ${v.none}` : Object.entries(v).map(([k, x]) => `${MARK_WORDS[k] || k} ${x ? 'yes' : 'no'}`).join(', ')) : String(v ?? ''));
  function briefAsk(br) {
    const n = br.next, k = n.key, f = br.fields || {}, d = S.bd[br.target_id] || (S.bd[br.target_id] = {});
    const q = `<p class="bq"><span class="meta">${esc(n.group || '')}</span>${esc(n.ask)}</p>`;
    if (k === 'references') {
      const have = Array.isArray(f.references) ? f.references : [];
      return `${q}${have.length ? `<p class="meta">${have.length} picked: ${esc(have.map(x => x.words || x.ref).join(' · '))}</p>` : ''}
        <div data-bref-pick></div>
        <div class="acts">${d.cards ? '' : '<button type="button" class="btn small" data-bref-show>Show references</button>'}</div>
        <div class="brow"><input class="field" data-bin="pin" placeholder="Or paste a Pinterest pin or board link" inputmode="url" autocomplete="off" spellcheck="false" aria-label="Pinterest link"><button type="button" class="btn small" data-bgo="pin">Add</button></div>
        <div class="brow"><input class="field" data-bin="none" placeholder="No references, because…" maxlength="300" autocomplete="off" aria-label="Why no references"><button type="button" class="btn small" data-bgo="none">Save</button></div>`;
    }
    if (k === 'marks') {
      const m = { ...(f.marks || {}), ...(d.marks || {}) };
      return `${q}<div class="bmarks">${n.options.map(x => `<div class="bmark"><span>${esc(MARK_WORDS[x] || x)}</span><span class="chips">
        <button type="button" data-bmark="${x}:yes" aria-pressed="${m[x] === true}">Yes</button><button type="button" data-bmark="${x}:no" aria-pressed="${m[x] === false}">No</button></span></div>`).join('')}</div>`;
    }
    if (k === 'blocks') {
      const on = d.blocks || [];
      return `${q}<div class="chips">${n.options.map(x => `<button type="button" data-bblock="${x}" aria-pressed="${on.includes(x)}">${on.includes(x) ? `${on.indexOf(x) + 1} · ` : ''}${esc(BLOCK_WORDS[x] || x)}</button>`).join('')}</div>
        <div class="acts"><button type="button" class="btn small" data-bgo="blocks" ${on.length ? '' : 'disabled'}>Save the order</button></div>`;
    }
    if (n.options) return `${q}<div class="chips">${n.options.map(x => `<button type="button" data-bopt="${esc(x)}">${esc(x === 'figma-hand' ? 'Figma by hand' : x === 'figma-claude' ? 'Figma by Claude' : x === 'engine' ? 'Vetto' : x)}</button>`).join('')}</div>`;
    const long = ['copy', 'facts', 'purpose'].includes(k);
    return `${q}<div class="brow">${long ? `<textarea class="field" data-bin="${k}" rows="3" maxlength="2000" aria-label="${esc(n.ask)}"></textarea>`
      : `<input class="field" data-bin="${k}" ${k === 'slides' ? 'type="number" min="1" max="20" inputmode="numeric"' : 'maxlength="500"'} autocomplete="off" aria-label="${esc(n.ask)}">`}<button type="button" class="btn small" data-bgo="${k}">Save</button></div>`;
  }
  function briefField(u) {
    const line = u.piece?.brief;
    if (!line) return '';
    const br = S.briefs[u.uid];
    if (!br) return `<div class="fl brief" data-brief><span>Brief · ${esc(String(line.state_label).replace(/^brief /, ''))}</span><p class="meta">Loading the brief…</p></div>`;
    if (br.error) return `<div class="fl brief" data-brief><span>Brief</span><div class="check bad"><span class="w">${esc(br.error)}</span></div></div>`;
    const answered = Object.entries(br.fields || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
    const list = answered.length ? `<details class="bdone"><summary>Answered (${answered.length})</summary><dl>${answered.map(([k, v]) => `<div><dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(shown(v))}${br.from?.[k] ? ` <i class="meta">from ${esc(br.from[k])}</i>` : ''}</dd></div>`).join('')}</dl></details>` : '';
    const left = br.missing?.length ? `${br.missing.length} left` : '';
    let body;
    if (br.state === 'approved') body = `<p class="byes">Approved${br.approved?.words ? `: “${esc(br.approved.words)}”` : ''}${br.approved?.by ? ` · ${esc(br.approved.by)}` : ''}. The piece may be made.</p>${figmaPart(u.uid)}`;
    else if (br.next) body = briefAsk(br);
    else body = `<label class="wl"><span>The brief is complete. Your yes, in your words</span><textarea class="field" data-bin="words" rows="2" maxlength="500" placeholder="What you say yes to"></textarea></label>
      <div class="acts"><button type="button" class="btn small" data-bgo="approve">Approve the brief</button></div>`;
    return `<div class="fl brief" data-brief><span>Brief · ${esc(String(br.state_label).replace(/^brief /, ''))}${left ? ` <i class="meta">${left}</i>` : ''}</span>${body}${list}
      <span class="fl-note">A static or a carousel is made only after its brief is approved.</span></div>`;
  }
  // "Make it in Figma" (route A, 14 Dec 2026): a job the person's own Claude builds with the Vetto MCP and the Figma MCP,
  // then links back. The page only asks for it and shows where it stands; nothing is built here.
  function figmaPart(uid) {
    const job = (S.fj || {})[uid];
    if (job && (job.state === 'open' || job.state === 'taken')) return `<p class="meta" data-bfig-state>In Figma: ${esc(job.state_label)} (job ${job.id}). In Claude, with the Vetto MCP and Figma connected, say “build my Vetto Figma jobs”.</p>`;
    const made = job?.state === 'done' && job.frames?.[0]?.url;
    return `${made ? `<p class="meta">Built in Figma: <a href="${esc(job.frames[0].url)}" target="_blank" rel="noopener">open the frame${job.frames.length > 1 ? `s (${job.frames.length})` : ''}</a>.</p>` : ''}
      <div class="brow"><input class="field" data-bin="figma" maxlength="500" autocomplete="off" placeholder="The brand's Figma file link (optional)" aria-label="The brand's Figma file link, optional"><button type="button" class="btn small" data-bgo="figma">${made ? 'Make it in Figma again' : 'Make it in Figma'}</button></div>
      <span class="fl-note">Claude builds it in your Figma file with the Vetto MCP and the Figma MCP, then links the frames here.</span>`;
  }
  // the block alone is drawn again (the rest of the sheet keeps what is typed)
  function drawBrief(uid) {
    if (S.open !== uid) return;
    const el = sheet().querySelector('[data-brief]'), u = byUid(uid).u;
    if (!el || !u) return;
    el.outerHTML = briefField(u);
    const d = S.bd[u.piece.uid];
    if (d?.cards) mountPicker(uid, d.cards);
    const br = S.briefs[uid];
    if (br?.next && br.next.key !== 'references') sheet().querySelector('[data-brief] [data-bin]')?.focus({ preventScroll: true });
  }
  function loadBrief(uid) {
    const u = byUid(uid).u;
    if (!u?.piece?.brief || S.briefs[uid]) return;
    call(`/piece/${encodeURIComponent(u.piece.uid)}/brief`).then(j => { S.briefs[uid] = j.brief; (S.fj || (S.fj = {}))[uid] = j.figma_job || null; }, e => { S.briefs[uid] = { error: e.message }; }).finally(() => drawBrief(uid));
  }
  function briefSaved(uid, j) {
    const { b, u } = byUid(uid);
    if (j.brief) S.briefs[uid] = j.brief;
    if (u?.piece && j.piece) u.piece.brief = j.piece;
    else if (u?.piece && j.brief) u.piece.brief = { id: j.brief.id, state: j.brief.state, state_label: j.brief.state_label, missing: j.brief.missing.length };
    drawBrief(uid);
    if (b) vt(render);
  }
  function answer(uid, fields, extra = {}) {
    const { b, u } = byUid(uid);
    return send(b.id, `/piece/${encodeURIComponent(u.piece.uid)}/brief`, { fields, ...extra }).then(j => { delete S.bd[u.piece.uid]; briefSaved(uid, j); return j; });
  }
  const ensurePicker = () => (window.VettoPicker ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = '/static/fx/picker.js'; s.onload = ok; s.onerror = () => no(new Error('The picker did not load. Reload the page.')); document.head.append(s);
  }));
  function mountPicker(uid, cards) {
    const el = sheet().querySelector('[data-bref-pick]'), br = S.briefs[uid];
    if (!el || !br) return;
    const have = Array.isArray(br.fields?.references) ? br.fields.references.length : 0;
    if (!cards.length) { el.innerHTML = '<p class="meta">Vetto holds no references for this brand yet. Paste a Pinterest link, or say why none.</p>'; return; }
    window.VettoPicker.picker(el, { mode: 'grid', cards, pick: Math.max(1, Math.min(3 - have, cards.length)), label: 'Pick the references that feel right', onPick: ({ cards: chosen }) => pickRefs(uid, chosen) });
    el.querySelector('[data-done]')?.classList.add('btn', 'small');   // the board draws in a shadow root: its own button
  }
  async function pickRefs(uid, chosen) {
    const { b, u } = byUid(uid), br = S.briefs[uid];
    let last = null;
    try {
      for (const c of chosen) last = await send(b.id, '/references/picks', { brief: br.id, card_id: c.id, source: c.source, url: c.url, thumb: c.thumb, verdict: 'yes', ask: 'Pick the references that feel right' });
    } catch { return; }
    delete S.bd[u.piece.uid];
    if (last?.brief) briefSaved(uid, { brief: last.brief });
    toast(`${chosen.length} reference${chosen.length === 1 ? '' : 's'} kept.`);
  }
  function briefClick(e) {
    const u = byUid(S.open).u;
    if (!u?.piece?.brief || !e.target.closest('[data-brief]')) return false;
    const br = S.briefs[u.uid], pid = u.piece.uid, d = S.bd[pid] || (S.bd[pid] = {}), val = k => sheet().querySelector(`[data-bin="${k}"]`)?.value.trim() || '';
    const opt = e.target.closest('[data-bopt]');
    if (opt) { answer(u.uid, { [br.next.key]: opt.dataset.bopt }).catch(() => {}); return true; }
    const mk = e.target.closest('[data-bmark]');
    if (mk) {
      const [m, v] = mk.dataset.bmark.split(':');
      d.marks = { ...(br.fields.marks || {}), ...(d.marks || {}), [m]: v === 'yes' };
      if (br.next.options.every(x => typeof d.marks[x] === 'boolean')) answer(u.uid, { marks: d.marks }).catch(() => {}); else drawBrief(u.uid);
      return true;
    }
    const bl = e.target.closest('[data-bblock]');
    if (bl) { const x = bl.dataset.bblock, on = d.blocks || []; d.blocks = on.includes(x) ? on.filter(y => y !== x) : [...on, x]; drawBrief(u.uid); return true; }
    if (e.target.closest('[data-bref-show]')) {
      Promise.all([ensurePicker(), call(`/references?brief=${encodeURIComponent(br.id || '')}`)]).then(([, j]) => { d.cards = j.cards || []; drawBrief(u.uid); }, err => toast(err.message, { bad: true }));
      return true;
    }
    const go = e.target.closest('[data-bgo]');
    if (!go) return false;
    const k = go.dataset.bgo;
    if (k === 'blocks') { answer(u.uid, { blocks: d.blocks }).catch(() => {}); return true; }
    if (k === 'pin') {
      const link = val('pin');
      if (!link) return true;
      send(byUid(u.uid).b.id, '/references/picks', { brief: br.id, url: link, verdict: 'yes', ask: 'A Pinterest link' }).then(j => { if (j.brief) briefSaved(u.uid, { brief: j.brief }); toast('Kept as a link.'); }, () => {});
      return true;
    }
    if (k === 'figma') {
      send(byUid(u.uid).b.id, `/piece/${encodeURIComponent(pid)}/figma-job`, { file: val('figma') }).then(j => {
        (S.fj || (S.fj = {}))[u.uid] = j.figma_job; drawBrief(u.uid);
        toast(j.figma_job?.again ? 'It is already waiting for Claude.' : 'Sent to Claude: ask it to build your Vetto Figma jobs.');
      }, () => {});
      return true;
    }
    if (k === 'none') { const why = val('none'); if (!why) { toast('Say why no references first.', { bad: true }); return true; } answer(u.uid, { references: { none: why } }).catch(() => {}); return true; }
    if (k === 'approve') {
      const words = val('words');
      if (!words) { toast('Write your words first: what you say yes to.', { bad: true }); return true; }
      answer(u.uid, {}, { approve: true, words }).then(() => toast('The brief is approved.'), () => {});
      return true;
    }
    const v = val(k);
    if (!v) return true;
    answer(u.uid, { [k]: v }).catch(() => {});
    return true;
  }
  const day = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); };
  const fmt = (d, o = { weekday: 'short', day: 'numeric' }) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', o);
  const findB = id => D.batches.find(x => x.id === id);
  const byUid = uid => { for (const b of D.batches) { const u = b.units.find(x => x.uid === uid); if (u) return { b, u }; } return {}; };
  const ofAcc = b => !S.acc || b.account === S.acc;
  const units = () => D.batches.filter(ofAcc).flatMap(b => b.units.map(u => ({ b, u })));
  const tactics = () => [...new Set([...Object.values(D.tactics).flat(), ...S.ownTactics])];
  const host2 = v => { try { const h = new URL(v).hostname.replace(/^www\./, ''); return /tiktok/.test(h) ? 'TikTok' : /instagram/.test(h) ? 'Instagram' : h; } catch { return ''; } };
  const isUrl = v => /^https?:\/\/\S+\.\S+/i.test(String(v || '').trim());
  // the post a link points at: its platform, its @handle, its id and, for TikTok, the time it went out
  function parsePost(v) {
    const s = String(v || '').trim();
    let m = s.match(/^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@([\w.]+)\/(?:video|photo)\/(\d+)/i);
    if (m) {
      let at = '';
      try { const sec = Number(BigInt(m[2]) >> 32n); if (sec > 1.4e9 && sec < 2.1e9) at = new Date(sec * 1000).toISOString(); } catch { /* not a number */ }
      return { platform: 'TikTok', handle: m[1].toLowerCase(), id: m[2], at, found: m[2].length >= 15 };
    }
    m = s.match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:([\w.]+)\/)?(reel|reels|p|tv)\/([\w-]+)/i);
    if (m) return { platform: 'Instagram', handle: (m[1] || '').toLowerCase(), id: m[3], at: '', found: m[3].length >= 8 };
    return null;
  }
  // an ISO time as this browser's local day and time
  const local = iso => { const d = new Date(iso); const s = new Date(d - d.getTimezoneOffset() * 6e4).toISOString(); return { day: s.slice(0, 10), time: s.slice(11, 16) }; };
  const when = u => (u.postedOn ? new Date(`${u.postedOn}T${u.postAt || '12:00'}`).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(u.postAt ? { hour: '2-digit', minute: '2-digit' } : {}) }) : '');
  // is this the post of this account?
  function checkLink(b, link) {
    const a = account(b.account), p = parsePost(link);
    if (!p) return { level: 'bad', msg: 'Paste the link of a TikTok or Instagram post.' };
    if (!p.found) return { level: 'bad', msg: `${p.platform} post not found. Check the link.`, p };
    const handle = String(a.handle || '').toLowerCase();
    if (handle && p.handle && p.handle !== handle) return { level: 'warn', msg: `This post is from @${p.handle}, not ${a.name} (@${handle}).`, p };
    const note = !p.handle ? 'An Instagram link does not say whose post it is; it is checked when its numbers come in.' : !handle ? `${a.name} has no handle yet, so the account is not checked.` : '';
    return { level: 'ok', msg: note, p };
  }

  // ---------------------------------------------------------------- saving
  const FIELD = { tactic: 'tactic', type: 'type', format: 'format', status: 'status', owner: 'owner', plan: 'plan_on', postAt: 'post_at', postedOn: 'posted_on',
    script: 'script', caption: 'caption', ref: 'ref_link', final: 'final_link', place: 'place', onCamera: 'on_camera', prep: 'prep_items' };
  const lists = j => {
    if (j.angles) D.angles = j.angles;
    if (j.ownAngles) D.ownAngles = j.ownAngles;
    if (j.tactics) D.tactics = j.tactics;
  };
  // What only the engine knows comes back into the cards: the files it keeps, the day it filled in, the post in Numbers.
  function merge(j) {
    lists(j);
    const b = j.batch && findB(j.batch.id);
    if (!b) return;
    for (const su of j.batch.units) {
      const u = b.units.find(x => x.n === su.n);
      if (!u) continue;
      Object.assign(u, { counted: su.counted, refFile: su.refFile, finalFile: su.finalFile, piece: su.piece });
      if (!u.postedOn) u.postedOn = su.postedOn;
    }
    if (j.errors) for (const [n, e] of Object.entries(j.errors)) toast(`${code(b, { n })} is not in Numbers: ${e}`, { bad: true });
  }
  // A batch as the engine has it now (a new one, a copy, a unit added or brought back).
  function replace(sb, at = 0) {
    lists(sb);
    const i = D.batches.findIndex(x => x.id === sb.batch.id);
    if (i >= 0) D.batches[i] = sb.batch; else D.batches.splice(at, 0, sb.batch);
    return sb.batch;
  }
  const saveUnit = (b, u, keys) => {
    const body = {};
    for (const k of keys) body[`u${u.n}_${FIELD[k]}`] = k === 'prep' ? JSON.stringify(u.prep) : (u[k] ?? '');
    return send(b.id, `/${b.id}`, body).then(merge, () => {});
  };
  // a change to one unit: shown now, saved now (or, for what is typed, after a short pause)
  function setUnit(uid, patch, { draw = true } = {}) {
    const { b, u } = byUid(uid);
    if (!u) return;
    Object.assign(u, patch);
    if (draw) vt(render);
    saveUnit(b, u, Object.keys(patch).filter(k => FIELD[k]));
  }
  const typing = new Map();
  function typed(uid, k) {
    const key = `${uid}:${k}`;
    clearTimeout(typing.get(key)?.t);
    typing.set(key, { uid, k, t: setTimeout(() => flushOne(key), 700) });
  }
  function flushOne(key) {
    const x = typing.get(key);
    if (!x) return;
    clearTimeout(x.t);
    typing.delete(key);
    const { b, u } = byUid(x.uid);
    if (u) saveUnit(b, u, [x.k]);
  }
  const flush = () => [...typing.keys()].forEach(flushOne);
  // leaving the page sends what is still waiting
  addEventListener('pagehide', () => {
    for (const x of typing.values()) {
      const { b, u } = byUid(x.uid);
      if (u) fetch(`/batches/api/${b.id}`, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ [`u${u.n}_${FIELD[x.k]}`]: x.k === 'prep' ? JSON.stringify(u.prep) : u[x.k] }) });
    }
  });
  const saveBatch = (b, body) => send(b.id, `/${b.id}`, body).then(merge, () => {});
  const pick = () => call('/pick', { who: S.who || '', tab: S.acc || S.lastAcc || '' }).catch(() => {});

  // Pasting a posted link marks the unit Posted, with the time the link says it went out (and a day, if it had none).
  function postedPatch(u, link) {
    const p = parsePost(link), patch = { final: link.trim(), status: 'posted' };
    if (p?.at) { const t = local(p.at); patch.postedOn = t.day; patch.postAt = t.time; } else if (!u.postedOn) patch.postedOn = D.today;
    if (!u.plan) patch.plan = patch.postedOn || u.postedOn || D.today;
    return patch;
  }

  // ---------------------------------------------------------------- cards
  function card({ b, u }) {
    const late = u.plan && u.plan < D.today && u.status !== 'posted';
    const media = [u.finalFile, u.refFile].find(f => f && /^video/.test(f.type));
    const off = (S.who && u.owner !== S.who) || (S.focus && S.focus !== b.id);
    const week = S.view === 'week';
    const tail = u.status === 'posted'
      ? (u.final ? `<span class="when">${u.postedOn ? when(u) : 'Posted'}</span>` : '<span class="pill-warn">No post link</span>')
      : week ? `<span class="stage st-${u.status}">${statusLabel(u.status)}</span>` : `<span class="when${late ? ' late' : ''}">${u.plan ? (late ? 'Late · ' : '') + fmt(u.plan) : 'No day'}</span>`;
    const early = u.status === 'idea' || u.status === 'scripted';
    const place = u.place || b.film.place;
    return `<button class="card tcard${S.fresh.has(u.uid) ? ' new' : ''}${off ? ' dim' : ''}" draggable="true" data-uid="${u.uid}" style="view-transition-name:c${u.uid}">
      <span class="main"><span class="top">${week ? '' : `<span class="lvl">${lvl(b.level)}</span>`}<span class="code">${S.acc ? '' : `${esc(account(b.account).name)} · `}${esc(code(b, u))}</span>${u.owner ? `<span class="avatar" data-p="${personIndex(u.owner)}" title="${esc(person(u.owner).name)}">${esc(person(u.owner).i)}</span>` : ''}</span>
      <span class="name">${esc(u.script || u.tactic || 'No script yet')}</span>
      <span class="tags">${u.tactic ? `<span class="chip">${esc(u.tactic)}</span>` : ''}${u.piece ? `<span class="chip" title="State of the piece">${esc(pieceLine(u))}</span>` : ''}${u.piece?.brief && u.piece.brief.state !== 'approved' ? `<span class="chip" title="A static or a carousel is made only after its brief is approved">${esc(u.piece.brief.state_label)}</span>` : ''}${tail}${u.prep.length && early ? `<span class="when">Prep ${u.prep.filter(x => x.done).length}/${u.prep.length}</span>` : ''}${place && early ? `<span class="when" title="Location">· ${esc(place)}</span>` : ''}</span></span>
      ${media ? `<video class="thumb" src="${esc(media.url)}#t=0.5" muted playsinline preload="metadata" aria-hidden="true"></video>` : ''}
    </button>`;
  }

  // A batch's filming on its day of the week: the whole batch, in one session. Tap it to change it, drag it to another day.
  function filmCard(b) {
    const off = (S.who && !b.units.some(u => u.owner === S.who)) || (S.focus && S.focus !== b.id);
    const meta = [S.acc ? '' : account(b.account).name, b.film.at, b.film.place, b.film.by].filter(Boolean).map(esc).join(' · ');
    return `<button class="card fcard${off ? ' dim' : ''}" draggable="true" data-film-b="${b.id}" style="view-transition-name:f${b.id}">
      <span class="k">Filming · ${b.units.length} ${b.units.length === 1 ? 'video' : 'videos'}</span><span class="name">${esc(bname(b))}</span>${meta ? `<span class="when">${meta}</span>` : ''}</button>`;
  }

  // ---------------------------------------------------------------- the composer: two short steps
  function counter(n) {
    return `<div class="counter" role="group" aria-label="How many videos"><button type="button" data-count="-1" ${n <= 1 ? 'disabled' : ''} aria-label="One less">−</button>
      <output aria-live="polite"><b>${n}</b> ${n === 1 ? 'video' : 'videos'}</output><button type="button" data-count="1" ${n >= D.unitsNew ? 'disabled' : ''} aria-label="One more">+</button></div>`;
  }
  function angleChips(chosen) {
    return `<div class="chips" role="group" aria-label="Angle">${D.angles.map(a => (D.ownAngles.includes(a)
      ? `<span class="own" aria-pressed="${a === chosen}"><button type="button" data-angle="${esc(a)}">${esc(a)}</button><button type="button" class="x" data-delangle="${esc(a)}" aria-label="Delete the angle ${esc(a)}">×</button></span>`
      : `<button type="button" data-angle="${esc(a)}" aria-pressed="${a === chosen}">${esc(a)}</button>`)).join('')}${S.newAngle ? '<input id="newangle" maxlength="60" placeholder="New angle, Enter" autocomplete="off">' : '<button type="button" class="newc" data-newangle>+ New angle</button>'}</div>`;
  }
  const tacticSelect = (attr, chosen) => `<select ${attr}>${chosen && !tactics().includes(chosen) ? `<option selected>${esc(chosen)}</option>` : ''}${tactics().map(t => `<option ${t === chosen ? 'selected' : ''}>${esc(t)}</option>`).join('')}<option value="__new">+ New tactic…</option></select>`;
  function composer() {
    const d = S.d, L = D.levels[d.level];
    if (S.step === 1) return `<div class="card compose" id="compose"><div class="stepin ${S.dir}">
      <span class="lbl"><span>New batch · 1 of 2</span><span>${esc(account(S.acc).name)}</span></span>
      <input class="subj" id="subj" placeholder="Subject, e.g. Midnight cravings" maxlength="120" autocomplete="off" value="${esc(d.subject)}" aria-label="Subject">
      <div class="lvls" role="group" aria-label="Level">${Object.keys(D.levels).map(k => `<button type="button" data-l="${k}" aria-pressed="${k === d.level}">${lvl(k)} · ${WORD[k] || ''}</button>`).join('')}</div>
      ${counter(d.count)}
      <div class="row"><button type="button" class="btn quiet small" data-x>Cancel</button><button type="button" class="btn small" data-next>Next</button></div></div></div>`;
    while (d.tactics.length < d.count) d.tactics.push(L.tactics[d.tactics.length % 3]);
    d.tactics.length = d.count;
    return `<div class="card compose" id="compose"><div class="stepin ${S.dir}">
      <span class="lbl"><span>New batch · 2 of 2</span><span>${esc(d.subject)} · ${lvl(d.level)}</span></span>
      <span class="lbl"><span>Angle (optional)</span></span>
      ${angleChips(d.angle)}
      <span class="lbl"><span>Tactics</span></span>
      <div class="trows">${d.tactics.map((t, i) => `<div class="trow"><b>#${i + 1}</b>${S.newTactic === i ? `<input data-newt="${i}" placeholder="New tactic, Enter" maxlength="60" autocomplete="off">` : tacticSelect(`data-t="${i}" aria-label="Tactic of #${i + 1}"`, t)}</div>`).join('')}</div>
      <div class="row"><button type="button" class="btn quiet small" data-back>Back</button><button type="button" class="btn small" data-go>Add ${d.count} ${d.count === 1 ? 'card' : 'cards'}</button></div></div></div>`;
  }
  function startNew() {
    if (!S.acc) S.acc = S.lastAcc || D.accounts[0].id;
    Object.assign(S, { step: 1, dir: '', d: { subject: '', level: 'TOFU', count: 3, angle: '', tactics: [] }, newAngle: false, newTactic: null, focus: null });
    if (S.view !== 'board') setView('board'); else render();
    setTimeout(() => $('subj')?.focus(), 40);
  }

  // ---------------------------------------------------------------- the page
  function shell() {
    R.innerHTML = `<link rel="stylesheet" href="${css}"><link rel="stylesheet" href="/static/picker.css">
      <div class="tools">
        <div class="seg" id="accs" role="group" aria-label="Accounts"></div><span class="sp"></span>
        <div class="seg" id="who" role="group" aria-label="Show the work of"></div>
        <div class="seg" id="view" role="group" aria-label="View"><button aria-pressed="${S.view === 'board'}" data-v="board">Stages</button><button aria-pressed="${S.view === 'week'}" data-v="week">Calendar</button></div>
        <button class="btn primary" id="new">New batch</button>
      </div>
      <div class="strip" id="strip" aria-label="Batches"></div>
      <div id="focus"></div>
      <div id="tray"></div>
      <div class="cols" id="cols"></div>
      <div class="scrim" id="scrim"></div>
      <aside class="sheet" id="sheet" aria-label="Video" aria-hidden="true"></aside>`;
  }
  const count = list => list.reduce((n, b) => n + b.units.length, 0);
  function render() {
    $('accs').innerHTML = (S.view === 'week' ? `<button aria-pressed="${!S.acc}" data-a="0">All <span class="n">${count(D.batches)}</span></button>` : '')
      + D.accounts.map(a => `<button aria-pressed="${a.id === S.acc}" data-a="${a.id}">${esc(a.name)} <span class="n">${count(D.batches.filter(b => b.account === a.id))}</span></button>`).join('');
    $('who').innerHTML = [[0, 'Everyone'], ...D.people.map(p => [p.id, p.name])].map(([id, n]) => `<button data-w="${id}" aria-pressed="${S.who === id}">${esc(n)}</button>`).join('');
    const bs = D.batches.filter(ofAcc);
    if (S.focus && !bs.some(b => b.id === S.focus)) S.focus = null;
    $('strip').innerHTML = bs.map(b => `<button class="bchip${b.id === S.freshB ? ' fresh' : ''}" data-fb="${b.id}" aria-pressed="${S.focus === b.id}" style="view-transition-name:s${b.id}">
      <span class="t">${esc(bname(b))}</span><span class="bar">${b.units.map(u => `<i class="st-${u.status}"></i>`).join('')}</span>
      <span class="m">${S.acc ? '' : `${esc(account(b.account).name)} · `}${lvl(b.level)}${b.angle ? ` · ${esc(b.angle)}` : ''} · ${b.units.filter(u => u.status === 'posted').length}/${b.units.length} posted</span></button>`).join('')
      || `<span class="meta">No batch yet${S.acc ? ` on ${esc(account(S.acc).name)}. Start one with New batch.` : '.'}</span>`;
    const fb = S.focus && findB(S.focus);
    const film = fb && [fb.film.on && fmt(fb.film.on, { weekday: 'short', day: 'numeric', month: 'short' }), fb.film.at, fb.film.place].filter(Boolean).join(' · ');
    const others = fb ? D.accounts.filter(a => a.id !== fb.account && !a.brand) : [];
    $('focus').innerHTML = fb ? `<div class="focusbar"><span class="w">Only <b>${esc(fb.subject || 'Untitled')}</b> · ${fb.units.length} ${fb.units.length === 1 ? 'video' : 'videos'}</span>
      <button class="btn small" data-fa="film">${film ? `Filming · ${esc(film)}` : 'Set the filming'}</button>
      <button class="btn small" data-fa="add" ${fb.units.length >= D.unitsMax ? 'disabled' : ''}>+ Add a video</button><button class="btn small" data-fa="posted">Add posted links</button>
      ${others.length ? `<label><span class="sr-only">Copy this batch to another account</span><select data-fa-copy><option value="">Copy to…</option>${others.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>` : ''}
      <button class="btn quiet small danger" data-fa="del">Delete batch</button><button class="btn quiet small" data-fa="all">Show all</button></div>` : '';
    const all = units(), cols = $('cols');
    cols.className = `cols${S.view === 'week' ? ' week' : ''}`;
    if (S.view === 'board') {
      $('tray').innerHTML = '';
      cols.innerHTML = D.statuses.map(([s, name]) => {
        const here = all.filter(x => x.u.status === s);
        return `<section class="col st-${s}" data-drop="status:${s}"><div class="col-h"><span class="ring${s === 'posted' ? ' full' : ''}"></span>${name}<span class="n">${here.length}</span><span class="sp"></span>${s === 'idea' ? '<button class="add" data-add aria-label="New batch">+</button>' : ''}</div>
          <div class="stack">${s === 'idea' && S.step ? composer() : ''}${here.map(card).join('') || (s === 'idea' && S.step ? '' : `<div class="empty-col">${s === 'posted' ? 'Drop a card here, then paste its post link' : 'Drag a card here'}</div>`)}</div></section>`;
      }).join('');
    } else {
      const start = day(D.today, S.week * 7), days = Array.from({ length: 7 }, (_, i) => day(start, i));
      const none = all.filter(x => !x.u.plan && x.u.status !== 'posted');
      $('tray').innerHTML = `<section class="tray" data-drop="day:"><div class="col-h">Not planned yet<span class="n">${none.length}</span><span class="meta">Drag a card onto a day</span><span class="sp"></span>
        <span class="weeknav"><button class="btn quiet small" data-wk="-1" aria-label="The week before">‹</button><span class="meta">${fmt(days[0], { day: 'numeric', month: 'short' })} – ${fmt(days[6], { day: 'numeric', month: 'short' })}</span><button class="btn quiet small" data-wk="1" aria-label="The week after">›</button>${S.week ? '<button class="btn quiet small" data-wk="0">Today</button>' : ''}</span></div>
        <div class="stack">${none.map(card).join('') || '<div class="empty-col">Everything has a day.</div>'}</div></section>`;
      cols.innerHTML = days.map(d => {
        const here = all.filter(x => x.u.plan === d), films = D.batches.filter(b => ofAcc(b) && b.film.on === d);
        return `<section class="col${d === D.today ? ' today' : ''}" data-drop="day:${d}"><div class="col-h">${d === D.today ? 'Today' : fmt(d, { weekday: 'short' })} <span class="d">${fmt(d, { day: 'numeric', month: 'short' })}</span><span class="sp"></span><span class="n">${here.length}</span></div><div class="stack">${films.map(filmCard).join('')}${here.map(card).join('')}</div></section>`;
      }).join('');
    }
    S.fresh.clear(); S.freshB = null; S.dir = '';
  }
  function setView(v) {
    S.view = v;
    if (v === 'board' && !S.acc) S.acc = S.lastAcc || D.accounts[0].id;
    R.querySelectorAll('#view button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v));
    vt(render);
  }

  function wire() {
    $('accs').onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; S.acc = Number(b.dataset.a); if (S.acc) S.lastAcc = S.acc; S.focus = null; vt(render); pick(); };
    $('who').onclick = e => { const b = e.target.closest('[data-w]'); if (!b) return; S.who = Number(b.dataset.w); render(); pick(); };
    $('view').onclick = e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); };
    $('new').onclick = startNew;
    $('strip').onclick = e => { const c = e.target.closest('[data-fb]'); if (c) { S.focus = S.focus === Number(c.dataset.fb) ? null : Number(c.dataset.fb); render(); } };
    $('cols').addEventListener('click', e => { const f = e.target.closest('[data-film-b]'); if (f) openFilm(findB(Number(f.dataset.filmB))); });
    $('tray').onclick = e => { const w = e.target.closest('[data-wk]'); if (w) { S.week = w.dataset.wk === '0' ? 0 : S.week + Number(w.dataset.wk); vt(render); } };
    $('focus').onclick = e => {
      const a = e.target.closest('[data-fa]'); if (!a) return;
      const b = findB(S.focus);
      if (a.dataset.fa === 'all') { S.focus = null; render(); }
      if (a.dataset.fa === 'film') openFilm(b);
      if (a.dataset.fa === 'posted') openPosted(b);
      if (a.dataset.fa === 'add') addVideo(b);
      if (a.dataset.fa === 'del') {
        const i = D.batches.indexOf(b);
        D.batches.splice(i, 1); S.focus = null; vt(render);
        send(b.id, `/${b.id}/delete`, {}).then(() => toast(`${bname(b)} deleted.`, {
          undo: () => send(b.id, `/${b.id}/restore`, {}).then(j => { replace(j, i); vt(render); }, () => {}),
        }), () => { D.batches.splice(i, 0, b); vt(render); });
      }
    };
    $('focus').onchange = e => {
      const s = e.target.closest('[data-fa-copy]'); if (!s?.value) return;
      const b = findB(S.focus), to = account(Number(s.value));
      send(b.id, `/${b.id}/copy`, { to: s.value }).then(j => { const nb = replace(j); S.freshB = nb.id; render(); toast(`Copied to ${to.name}. Adapt each script to its voice.`); }, () => { s.value = ''; });
    };
  }
  function addVideo(b) {
    send(b.id, `/${b.id}/unit/add`, {}).then(j => {
      const nb = replace(j), u = nb.units.find(x => x.n === j.n);
      if (S.focus === b.id) S.focus = nb.id;
      S.fresh.add(u.uid); vt(render); openSheet(u.uid, null, 'fwd');
      toast(`${code(nb, u)} added.`);
    }, () => {});
  }

  // the composer's clicks and keys
  const keepSubject = () => { if ($('subj')) S.d.subject = $('subj').value; };
  const reCompose = focus => { render(); if (focus) setTimeout(() => R.querySelector(focus)?.focus(), 30); };
  function composeClick(e) {
    if (e.target.closest('[data-add]')) return startNew();
    if (!e.target.closest('#compose')) return;
    const d = S.d;
    const l = e.target.closest('[data-l]'); if (l) { keepSubject(); d.level = l.dataset.l; d.tactics = []; return reCompose(); }
    const c = e.target.closest('[data-count]'); if (c) { keepSubject(); d.count = Math.min(D.unitsNew, Math.max(1, d.count + Number(c.dataset.count))); return reCompose(); }
    if (e.target.closest('[data-x]')) { S.step = 0; return render(); }
    if (e.target.closest('[data-next]')) return next();
    if (e.target.closest('[data-back]')) { S.step = 1; S.dir = 'back'; return reCompose('#subj'); }
    const ag = e.target.closest('[data-angle]'); if (ag) { d.angle = d.angle === ag.dataset.angle ? '' : ag.dataset.angle; return reCompose(); }
    const da = e.target.closest('[data-delangle]');
    if (da) {
      const name = da.dataset.delangle;
      return call('/angle/delete', { name }).then(j => {
        lists(j); if (d.angle === name) d.angle = '';
        reCompose();
        toast(`Angle “${name}” deleted.`, { undo: () => call('/angle', { name }).then(k => { lists(k); if (S.step) reCompose(); }) });
      }, err => toast(err.message, { bad: true }));
    }
    if (e.target.closest('[data-newangle]')) { S.newAngle = true; return reCompose('#newangle'); }
    if (e.target.closest('[data-go]')) add();
  }
  function next() {
    keepSubject();
    if (!S.d.subject.trim()) { $('subj').focus(); return toast('Type the subject first.'); }
    S.step = 2; S.dir = ''; reCompose();
  }
  function add() {
    const d = S.d, go = R.querySelector('[data-go]');
    if (go) go.disabled = true;
    call('/new', { account: S.acc, level: d.level, subject: d.subject.trim(), angle: d.angle, tactics: d.tactics.slice(0, d.count) }).then(j => {
      const b = replace(j);
      b.units.forEach(u => S.fresh.add(u.uid)); S.freshB = b.id; S.step = 0; S.ownTactics = [];
      render();
      toast(`${bname(b)}: ${b.units.length > 1 ? `#1–#${b.units.length}` : '#1'} added to Idea.`);
    }, err => { if (go) go.disabled = false; toast(err.message, { bad: true }); });
  }
  function composeKey(e) {
    const t = e.composedPath()[0];
    if (t.id === 'subj' && e.key === 'Enter') { e.preventDefault(); return next(); }
    if (t.id === 'newangle') {
      if (e.key === 'Escape') { S.newAngle = false; return reCompose(); }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = t.value.trim().replace(/\s+/g, ' ');
      S.newAngle = false;
      if (!v) return reCompose();
      const have = D.angles.find(a => a.toLowerCase() === v.toLowerCase());
      if (have) { S.d.angle = have; toast(`“${have}” was already there.`); return reCompose(); }
      return call('/angle', { name: v }).then(j => { lists(j); S.d.angle = j.name; toast(`Angle “${j.name}” added.`); reCompose(); }, err => { toast(err.message, { bad: true }); reCompose(); });
    }
    const nt = t.closest?.('[data-newt]');
    if (nt) {
      if (e.key === 'Escape') { S.newTactic = null; return reCompose(); }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = nt.value.trim().replace(/\s+/g, ' ');
      if (v) { const have = tactics().find(x => x.toLowerCase() === v.toLowerCase()); if (!have) S.ownTactics.push(v); S.d.tactics[Number(nt.dataset.newt)] = have || v; if (!have) toast(`Tactic “${v}” added.`); }
      S.newTactic = null; return reCompose();
    }
    if (e.key === 'Escape') { if (S.open || S.sheetMode !== 'unit') closeSheet(); else if (S.step) { S.step = 0; render(); } }
  }

  // ---------------------------------------------------------------- drag to a stage or a day
  let dragUid = null, dragFilm = null;
  function wireDrag() {
    R.addEventListener('dragstart', e => {
      const f = e.target.closest?.('.fcard');
      if (f) { dragFilm = Number(f.dataset.filmB); f.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.dataset.filmB); return; }
      const c = e.target.closest?.('.tcard'); if (!c) return; dragUid = Number(c.dataset.uid); c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.dataset.uid); });
    R.addEventListener('dragend', () => { R.querySelectorAll('.drag, .over, .join').forEach(x => x.classList.remove('drag', 'over', 'join')); dragUid = dragFilm = null; });
    R.addEventListener('dragover', e => {
      const j = joinTarget(e);
      R.querySelectorAll('.join').forEach(x => x !== j?.card && x.classList.remove('join'));
      if (j) { e.preventDefault(); R.querySelectorAll('.over').forEach(x => x.classList.remove('over')); j.card.classList.add('join'); return; }
      const z = e.target.closest?.('[data-drop]'); if (!z || !(dragUid || (dragFilm && /^day:./.test(z.dataset.drop)))) return; e.preventDefault(); R.querySelectorAll('.over').forEach(x => x !== z && x.classList.remove('over')); z.classList.add('over'); });
    R.addEventListener('drop', e => {
      const z = e.target.closest?.('[data-drop]'); if (!z) return;
      if (dragFilm) return dropFilm(e, z);
      if (!dragUid) return;
      const j = joinTarget(e);
      if (j) { e.preventDefault(); dragUid = null; return joinCard(j.src, j.dst); }
      e.preventDefault();
      const uid = dragUid, { b, u } = byUid(uid), [kind, v] = z.dataset.drop.split(':');
      dragUid = null;
      if (kind === 'status' && u.status !== v) {
        if (v === 'posted' && !u.final) { openSheet(uid, 'posted'); toast(`Paste the post link of ${code(b, u)} to move it to Posted.`); return vt(render); }
        const was = u.status;
        setUnit(uid, { status: v });
        return toast(`${code(b, u)} → ${statusLabel(v)}`, { undo: () => setUnit(uid, { status: was }) });
      }
      if (kind === 'day' && u.plan !== v) {
        const was = u.plan;
        setUnit(uid, { plan: v });
        return toast(v ? `${code(b, u)} planned for ${fmt(v, { weekday: 'long', day: 'numeric' })}` : `${code(b, u)} has no day`, { undo: () => setUnit(uid, { plan: was }) });
      }
      vt(render);
    });
  }

  // A card held over a card of another batch of the same account: dropping it there joins that batch.
  function joinTarget(e) {
    const card = e.target.closest?.('.tcard');
    if (!card || !dragUid || Number(card.dataset.uid) === dragUid) return null;
    const src = byUid(dragUid), dst = byUid(Number(card.dataset.uid));
    if (!src.b || !dst.b || src.b.id === dst.b.id || src.b.account !== dst.b.account || dst.b.units.length >= D.unitsMax) return null;
    card.dataset.join = `Join ${bname(dst.b)}`;
    return { card, src, dst };
  }
  const takeBoth = j => {
    const i = D.batches.findIndex(x => x.id === j.moved.from);
    if (j.from) replace({ batch: j.from }); else if (i >= 0) D.batches.splice(i, 1);
    replace({ batch: j.to });
    if (S.focus === j.moved.from && !j.from) S.focus = j.to.id;
  };
  function joinCard({ b, u }, { b: to }) {
    flush();
    if (S.open === u.uid) closeSheet();
    const was = code(b, u), at = D.batches.indexOf(b);
    send(b.id, `/${b.id}/unit/join`, { n: u.n, to: to.id }).then(j => {
      takeBoth(j);
      const nu = j.to.units.find(x => x.n === j.moved.at);
      S.fresh.add(nu.uid); vt(render);
      toast(`${was} joined ${bname(j.to)} as ${code(j.to, nu)}${j.moved.emptied ? `; ${b.subject || 'its batch'} had no other video, so it is gone` : ''}.`, {
        undo: () => send(to.id, '/unit/unjoin', { moved: j.moved }).then(k => { replace({ batch: k.to }); replace({ batch: k.from }, at); vt(render); }, () => {}),
      });
    }, () => vt(render));
  }

  // a filming dropped on a day moves the whole batch's session there
  function dropFilm(e, z) {
    const b = findB(dragFilm), v = z.dataset.drop.replace(/^day:/, '');
    dragFilm = null;
    if (!b || !v) return;
    e.preventDefault();
    if (b.film.on === v) return vt(render);
    const was = b.film.on, move = to => { b.film.on = to; saveBatch(b, { film_on: to }); vt(render); };
    move(v);
    toast(`Filming of ${bname(b)} moved to ${fmt(v, { weekday: 'long', day: 'numeric' })}`, { undo: () => move(was) });
  }

  // ---------------------------------------------------------------- the sheet: each stage shows only what it needs
  const scriptField = u => `<div class="words"><label class="wl"><span>Script</span><textarea class="field" data-w="script" rows="6" maxlength="6000" placeholder="What happens and what is said, in the account’s voice">${esc(u.script)}</textarea></label></div>`;
  const prepField = u => {
    const done = u.prep.filter(x => x.done).length;
    return `<div class="fl"><span>To prepare ${u.prep.length ? `<i class="meta">${done}/${u.prep.length} ready</i>` : ''}</span><div class="prep">
      ${u.prep.map((x, i) => `<label class="pi${x.done ? ' done' : ''}"><input type="checkbox" data-prep-i="${i}" ${x.done ? 'checked' : ''}><span>${esc(x.t)}</span><button type="button" class="m-x" data-prep-rm="${i}" aria-label="Remove ${esc(x.t)}">${ICON.x}</button></label>`).join('')}
      <input class="addp" data-prep-add placeholder="Add a prop, an outfit, a person… Enter" maxlength="80" autocomplete="off" aria-label="Add something to prepare"></div></div>`;
  };
  const usedPlaces = () => [...new Set(D.batches.flatMap(b => [b.film.place, ...b.units.map(x => x.place)]).filter(Boolean))];
  const locationField = (b, u) => `<label class="fl"><span>Location</span><input data-f="place" list="places" value="${esc(u.place)}" placeholder="${b.film.place ? `The batch’s place: ${esc(b.film.place)}` : 'Where it is filmed, e.g. kitchen at home'}" maxlength="120" autocomplete="off">
    <datalist id="places">${usedPlaces().map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>`;
  const captionField = (b, u, copy) => `<div class="words"><label class="wl"><span>Caption <i class="meta" data-cc>${u.caption.length}/2200</i></span><textarea class="field" data-w="caption" rows="3" maxlength="2200" placeholder="The words under the post, with its hashtags">${esc(u.caption)}</textarea>
    ${D.captionHint[b.level] ? `<span class="hint">${esc(D.captionHint[b.level])}</span>` : ''}</label>${copy && u.caption ? '<div><button type="button" class="btn small" data-copy>Copy caption</button></div>' : ''}</div>`;
  const frame = (f, kind) => (f ? `<figure class="m-frame">${/^video/.test(f.type) ? `<video src="${esc(f.url)}" muted loop playsinline autoplay preload="metadata"></video>` : /^image/.test(f.type) ? `<img src="${esc(f.url)}" alt="">` : `<a class="doc" href="${esc(f.url)}" target="_blank" rel="noopener">Open</a>`}
    <button type="button" class="m-x" data-m-rmfile="${kind}" aria-label="Remove ${esc(f.name)}">${ICON.x}</button><figcaption>${esc(f.name)}</figcaption></figure>` : '');
  const drop = (kind, u) => (S.uploading === `${u.uid}:${kind}` ? '<span class="m-drop busy">Uploading…</span>'
    : `<label class="m-drop">${ICON.up}<span>${kind === 'ref' ? 'Upload or drop the reference video' : 'Upload or drop the final video'}</span><input type="file" accept="${esc(D.accept)}" data-m-file="${kind}" class="sr-only"></label>`);
  function refSlot(u) {
    const link = u.ref;
    const linkView = link ? `<div class="m-link"><span class="m-host">${ICON.link}${esc(host2(link) || (/^#\d+$/.test(link) ? 'Radar' : 'Link'))}</span>${isUrl(link) ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(link.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : `<a>${esc(link)}</a>`}
      <button type="button" class="m-x" data-m-rmlink aria-label="Remove the link">${ICON.x}</button></div>` : '';
    return `<div class="mslot" data-mslot="ref"><div class="m-head"><span class="m-l">Reference</span></div>
      <div class="m-body">${frame(u.refFile, 'ref')}<div class="m-side">${linkView}
        ${link ? '' : '<input class="field m-in" data-m-link placeholder="Paste a TikTok or Instagram link, or #72 for a Radar save" inputmode="url" autocomplete="off" spellcheck="false" aria-label="Reference link">'}
        ${u.refFile ? '' : drop('ref', u)}</div></div></div>`;
  }
  function piece(b, u, withLink) {
    const f = u.finalFile;
    let link = '';
    if (withLink) {
      if (u.final) {
        const c = checkLink(b, u.final), p = c.p || {};
        link = `<div class="post${c.level === 'warn' ? ' warn' : ''}">${f && /^video/.test(f.type) ? `<video class="pth" src="${esc(f.url)}#t=0.5" muted preload="metadata"></video>` : '<span class="pth">▶</span>'}
          <span class="pw"><b>${esc(p.platform || 'Post')}${p.handle ? ` · @${esc(p.handle)}` : ''}</b><span>${u.postedOn ? `Published ${when(u)}` : 'Publish time not known'}${u.counted === 'counted' ? ' · in Numbers' : ''}</span><a href="${esc(u.final)}" target="_blank" rel="noopener">Open the post ↗</a></span>
          <button type="button" class="m-x" data-rmpost aria-label="Remove the post link">${ICON.x}</button></div>${c.level === 'warn' ? `<div class="check warn"><span class="w">${esc(c.msg)}</span></div>` : ''}`;
      } else {
        const pend = S.pending && S.pending.uid === u.uid ? S.pending : null;
        link = `<input class="field m-in" data-post-link placeholder="Paste the TikTok or Instagram post link" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(pend?.link || '')}" aria-label="Post link">
          ${pend ? `<div class="check ${pend.c.level}"><span class="w">${esc(pend.c.msg)}</span>${pend.c.level === 'warn' ? '<button type="button" class="btn small" data-useanyway>Use anyway</button>' : ''}</div>` : '<p class="meta m-hint">It must be a post of this account. The video becomes Posted and its numbers come into Posting → Numbers.</p>'}`;
      }
    }
    return `<div class="mslot" data-mslot="final"><div class="m-head"><span class="m-l">The piece</span></div>
      <div class="m-body">${frame(f, 'final')}<div class="m-side">${f ? '' : drop('final', u)}${link}</div></div></div>`;
  }
  function stageBody(b, u, stage) {
    if (stage === 'idea') return `${refSlot(u)}${scriptField(u)}${captionField(b, u)}${prepField(u)}${locationField(b, u)}`;
    if (stage === 'scripted') return `${scriptField(u)}${piece(b, u, false)}`;
    if (stage === 'made') return `${piece(b, u, true)}${captionField(b, u, true)}`;
    const fromLink = u.final && parsePost(u.final)?.at;
    return `${piece(b, u, true)}<div class="fl"><span>Published</span><div class="fl2">
      <input type="date" data-f="postedOn" value="${esc(u.postedOn)}" aria-label="Day published"><input type="time" data-f="postAt" value="${esc(u.postAt)}" aria-label="Time published"></div>
      <span class="fl-note">${fromLink ? 'Read from the TikTok link. Change it only if it is wrong.' : 'Set it by hand if the link does not say.'}</span></div>`;
  }
  const sheet = () => $('sheet');
  function openSheet(uid, look, dir) {
    const { b, u } = byUid(uid);
    if (!u) return closeSheet();
    S.open = uid; S.sheetMode = 'unit';
    const i = b.units.indexOf(u);
    if (S.lastUid !== uid) S.pending = null;
    S.look = look || (S.lastUid === uid ? S.look : null);
    if (S.look === u.status) S.look = null;
    S.lastUid = uid;
    const stage = S.look || u.status, si = stageIndex(stage);
    sheet().innerHTML = `<header><div class="meta"><span class="lvl">${lvl(b.level)}</span><span>${esc(code(b, u))} · ${i + 1} of ${b.units.length}${b.angle ? ` · ${esc(b.angle)}` : ''} · ${esc(account(b.account).name)}</span>${u.piece ? `<span>${esc(pieceLine(u))} · made in ${esc(MADE[u.piece.madeIn] || u.piece.madeIn || 'Vetto')}${u.piece.madeWith ? ` (${esc(u.piece.madeWith)})` : ''}</span>` : ''}</div>
        <div class="row"><h2>${esc(b.subject || 'Untitled')}</h2><button type="button" class="btn quiet" data-walk="-1" ${i ? '' : 'disabled'} aria-label="Previous video">‹</button><button type="button" class="btn quiet" data-walk="1" ${i < b.units.length - 1 ? '' : 'disabled'} aria-label="Next video">›</button></div></header>
      <div class="body">
        <div class="stagebar" role="group" aria-label="Stage"><span class="knob" style="transform:translateX(calc(${si} * (100% + 4px)))"></span>${D.statuses.map(([s, l]) => `<button type="button" class="st-${s}" data-s="${s}" aria-pressed="${s === stage}">${l}</button>`).join('')}</div>
        <div class="stagebody ${dir || ''}">${stageBody(b, u, stage)}</div>
        ${pieceFiles(u)}
        ${briefField(u)}
        ${decideField(u)}
        <details class="more"><summary>More: tactic, type, format, owner, day</summary><div class="grid2">
          <label>Tactic${tacticSelect('data-f="tactic"', u.tactic)}</label>
          <label>Type<select data-f="type"><option value="">Choose a type</option>${D.types.map(([k, l]) => `<option value="${k}" ${k === u.type ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label>Format<select data-f="format"><option value="">Choose a format</option>${D.formats.map(([k, l]) => `<option value="${k}" ${k === u.format ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label>Owner<select data-f="owner"><option value="">Unassigned</option>${D.people.map(p => `<option value="${p.id}" ${p.id === u.owner ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
          <label>Planned for<input type="date" data-f="plan" value="${esc(u.plan)}"></label>
          <label>Posts at<input type="time" data-f="postAt" value="${esc(u.postAt)}"></label>
          <label>On camera<input data-f="onCamera" value="${esc(u.onCamera)}" maxlength="200" autocomplete="off" placeholder="Who is in the video"></label></div></details>
      </div>
      <footer><button type="button" class="btn quiet small danger" data-rm ${b.units.length <= 1 ? 'disabled' : ''}>Remove ${esc(code(b, u))}</button><button type="button" class="btn quiet small" data-more ${b.units.length >= D.unitsMax ? 'disabled' : ''}>+ Video</button><span class="sp"></span><span class="meta">Saves as you type</span><button type="button" class="btn" data-close>Done</button></footer>`;
    showSheet();
    if (u.piece?.brief && !S.briefs[uid]) loadBrief(uid); else if (S.bd[u.piece?.uid]?.cards) mountPicker(uid, S.bd[u.piece.uid].cards);
    if (S.look === 'posted' && !u.final) setTimeout(() => sheet().querySelector('[data-post-link]')?.focus(), 380);
  }
  function showSheet() { sheet().classList.add('on'); $('scrim').classList.add('on'); sheet().setAttribute('aria-hidden', 'false'); }
  function closeSheet() {
    flush();
    Object.assign(S, { open: null, look: null, pending: null, lastUid: null, sheetMode: 'unit' });
    sheet().classList.remove('on'); $('scrim').classList.remove('on'); sheet().setAttribute('aria-hidden', 'true');
  }
  const sheetUnit = () => byUid(S.open).u;
  // a post link: checked, then Posted (or asked first, when it is another account's post)
  function takeLink(uid, link, force) {
    const { b, u } = byUid(uid), c = checkLink(b, link);
    if (c.level === 'bad' || (c.level === 'warn' && !force)) { S.pending = { uid, link, c }; return openSheet(uid, 'posted'); }
    S.pending = null; S.look = null; S.fresh.add(uid);
    u.before = u.status;
    setUnit(uid, postedPatch(u, link));
    openSheet(uid, null, 'fwd');
    toast(`${code(b, u)} is Posted${u.postedOn ? `, published ${when(u)}` : ''}.${c.msg && c.level === 'ok' ? ` ${c.msg}` : ''}`);
  }
  // a file for the reference or the piece: shown at once, then kept by the engine
  function putFile(kind, f) {
    const { b, u } = byUid(S.open);
    if (!u) return;
    if (f.size > D.fileMaxMb * 1048576) return toast(`That file is over ${D.fileMaxMb} MB. Upload a shorter cut, or paste a link.`, { bad: true });
    const form = new FormData();
    form.append(`u${u.n}_${kind}_file`, f);
    const made = kind === 'final' && (u.status === 'idea' || u.status === 'scripted');
    if (made) form.append(`u${u.n}_status`, 'made');
    S.uploading = `${u.uid}:${kind}`; openSheet(u.uid);
    send(b.id, `/${b.id}/file`, null, form).then(j => {
      merge(j);
      if (made) { u.status = 'made'; S.look = null; toast(`${code(b, u)} is Made.`); } else toast('File uploaded.');
    }, () => {}).finally(() => { S.uploading = null; vt(render); if (S.open === u.uid) openSheet(u.uid, null, made ? 'fwd' : ''); });
  }
  function wireSheet() {
    const sh = sheet();
    $('scrim').onclick = closeSheet;
    R.addEventListener('click', e => { const c = e.target.closest?.('.tcard'); if (c && !c.closest('.sheet')) openSheet(Number(c.dataset.uid)); });
    sh.addEventListener('input', e => {
      if (e.target.matches?.('[data-dw]')) { S.dw[S.open] = e.target.value; return; }
      const el = e.target.closest?.('[data-w]');
      if (el) {
        const u = sheetUnit(); u[el.dataset.w] = el.value;
        if (el.dataset.w === 'caption') { const c = el.closest('.words').querySelector('[data-cc]'); if (c) c.textContent = `${el.value.length}/2200`; }
        typed(u.uid, el.dataset.w); render(); return;
      }
      if (e.target.matches?.('[data-f="place"], [data-f="onCamera"]')) { const u = sheetUnit(); u[e.target.dataset.f] = e.target.value; typed(u.uid, e.target.dataset.f); render(); }
    });
    sh.addEventListener('paste', e => {
      const el = e.target.closest?.('[data-post-link]');
      if (el) setTimeout(() => el.value.trim() && takeLink(S.open, el.value), 0);
      const r = e.target.closest?.('[data-m-link]');
      if (r) setTimeout(() => { if (r.value.trim()) { setUnit(S.open, { ref: r.value.trim() }); openSheet(S.open); } }, 0);
      if (S.sheetMode === 'posted' && e.target.matches?.('[data-pl]')) setTimeout(() => { const id = e.target.dataset.pl; openPosted(findB(S.postedB), plRows()); sh.querySelector(`[data-pl="${id}"]`)?.closest('.r').nextElementSibling?.querySelector('[data-pl]')?.focus(); }, 0);
    });
    sh.addEventListener('keydown', e => {
      const el = e.target.closest?.('[data-post-link]');
      if (el && e.key === 'Enter') { e.preventDefault(); if (el.value.trim()) takeLink(S.open, el.value); return; }
      const r = e.target.closest?.('[data-m-link]');
      if (r && e.key === 'Enter') { e.preventDefault(); if (r.value.trim()) { setUnit(S.open, { ref: r.value.trim() }); openSheet(S.open); } return; }
      const bi = e.target.closest?.('[data-brief] input[data-bin]');
      if (bi && e.key === 'Enter') { e.preventDefault(); sheet().querySelector(`[data-bgo="${bi.dataset.bin}"]`)?.click(); return; }
      const p = e.target.closest?.('[data-prep-add]');
      if (p && e.key === 'Enter') {
        e.preventDefault();
        const v = p.value.trim().replace(/\s+/g, ' '); if (!v) return;
        const u = sheetUnit();
        setUnit(u.uid, { prep: [...u.prep, { t: v, done: false }] }, { draw: false });
        render(); openSheet(u.uid); sh.querySelector('[data-prep-add]')?.focus();
      }
    });
    sh.addEventListener('change', e => {
      const el = e.target;
      if (S.sheetMode === 'posted') { if (el.matches('[data-pl]')) openPosted(findB(S.postedB), plRows()); return; }
      if (S.sheetMode === 'film') { if (el.dataset.film) { const b = findB(S.filmB); b.film[el.dataset.film] = el.value; saveBatch(b, { [`film_${el.dataset.film}`]: el.value }); render(); } return; }
      if (el.matches('[data-post-link]')) { if (el.value.trim()) takeLink(S.open, el.value); return; }
      if (el.matches('[data-m-link]')) { if (el.value.trim()) { setUnit(S.open, { ref: el.value.trim() }); openSheet(S.open); } return; }
      if (el.matches('[data-m-file]') && el.files[0]) return putFile(el.dataset.mFile, el.files[0]);
      if (el.matches('[data-pm]')) { if (el.value) decide(S.open, el.value); return; }
      const c = el.closest('[data-prep-i]');
      if (c) { const u = sheetUnit(), prep = u.prep.map((x, i) => (i === Number(c.dataset.prepI) ? { ...x, done: c.checked } : x)); setUnit(u.uid, { prep }, { draw: false }); render(); return openSheet(u.uid); }
      const f = el.dataset.f; if (!f) return;
      const { b, u } = byUid(S.open);
      if (f === 'place' || f === 'onCamera') { flushOne(`${u.uid}:${f}`); return; }
      if (f === 'tactic' && el.value === '__new') {
        const v = (prompt('New tactic') || '').trim().replace(/\s+/g, ' ');
        if (!v) { el.value = u.tactic; return; }
        u.tactic = v; render();
        send(b.id, `/${b.id}`, { [`u${u.n}_tactic_new`]: v }).then(merge, () => {});
        return openSheet(u.uid);
      }
      setUnit(u.uid, { [f]: f === 'owner' ? Number(el.value) || 0 : el.value });
      if (f === 'postedOn' || f === 'postAt') openSheet(u.uid);
    });
    sh.addEventListener('dragover', e => { const d = e.target.closest?.('.mslot'); if (d && e.dataTransfer.types.includes('Files')) { e.preventDefault(); d.classList.add('over'); } });
    sh.addEventListener('dragleave', e => { e.target.closest?.('.mslot')?.classList.remove('over'); });
    sh.addEventListener('drop', e => { const d = e.target.closest?.('.mslot'); if (!d || !e.dataTransfer.files[0]) return; e.preventDefault(); d.classList.remove('over'); putFile(d.dataset.mslot, e.dataTransfer.files[0]); });
    sh.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) return closeSheet();
      if (S.sheetMode === 'posted') return postedClick(e);
      if (S.sheetMode === 'film') return;
      const { b, u } = byUid(S.open);
      if (!u) return;
      if (briefClick(e)) return;
      if (e.target.closest('[data-pa]')) return decide(u.uid, 'approved');
      if (e.target.closest('[data-pv]')) return decide(u.uid, 'script_written');
      const pr = e.target.closest('[data-prep-rm]');
      if (pr) {
        e.preventDefault();
        const i = Number(pr.dataset.prepRm), was = u.prep, gone = was[i];
        setUnit(u.uid, { prep: was.filter((_, k) => k !== i) }, { draw: false }); render(); openSheet(u.uid);
        return toast(`“${gone.t}” removed.`, { undo: () => { setUnit(u.uid, { prep: was }); if (S.open === u.uid) openSheet(u.uid); } });
      }
      const s = e.target.closest('[data-s]');
      if (s) {
        const to = s.dataset.s, from = S.look || u.status, dir = stageIndex(to) > stageIndex(from) ? 'fwd' : 'back';
        if (to === u.status && !S.look) return;
        if (to === 'posted' && !u.final) return openSheet(u.uid, 'posted', dir); // shows the link field; Posted once a link is in
        S.pending = null; S.look = null; S.fresh.add(u.uid);
        setUnit(u.uid, { status: to });
        return openSheet(u.uid, null, dir);
      }
      if (e.target.closest('[data-useanyway]')) return takeLink(u.uid, S.pending.link, true);
      if (e.target.closest('[data-rmpost]')) {
        const old = { final: u.final, postedOn: u.postedOn, postAt: u.postAt, status: u.status };
        setUnit(u.uid, { final: '', postedOn: '', postAt: '', status: u.before && u.before !== 'posted' ? u.before : u.finalFile ? 'made' : 'scripted' });
        openSheet(u.uid, null, 'back');
        return toast('Post link removed.', { undo: () => { setUnit(u.uid, old); if (S.open === u.uid) openSheet(u.uid); } });
      }
      if (e.target.closest('[data-m-rmlink]')) {
        const old = u.ref;
        setUnit(u.uid, { ref: '' }); openSheet(u.uid);
        return toast('Link removed.', { undo: () => { setUnit(u.uid, { ref: old }); if (S.open === u.uid) openSheet(u.uid); } });
      }
      const rf = e.target.closest('[data-m-rmfile]');
      if (rf) {
        const kind = rf.dataset.mRmfile;
        u[`${kind}File`] = null; vt(render); openSheet(u.uid);
        return send(b.id, `/${b.id}/file/remove`, { slot: `u${u.n}_${kind}` }).then(j => { merge(j); toast('File removed.'); }, () => {});
      }
      if (e.target.closest('[data-copy]')) { navigator.clipboard?.writeText(u.caption); return toast('Caption copied.'); }
      const w = e.target.closest('[data-walk]');
      if (w) { flush(); return openSheet(b.units[b.units.indexOf(u) + Number(w.dataset.walk)].uid, null, Number(w.dataset.walk) > 0 ? 'fwd' : 'back'); }
      if (e.target.closest('[data-more]')) { flush(); return addVideo(b); }
      if (e.target.closest('[data-rm]')) {
        flush();
        const i = b.units.indexOf(u);
        b.units.splice(i, 1); closeSheet(); vt(render);
        send(b.id, `/${b.id}/unit/remove`, { n: u.n }).then(() => toast(`${code(b, u)} removed.`, {
          undo: () => send(b.id, `/${b.id}/unit/restore`, { n: u.n }).then(j => { replace(j); vt(render); }, () => {}),
        }), () => { b.units.splice(i, 0, u); vt(render); });
      }
    });
  }

  // ---------------------------------------------------------------- the filming of a batch: day, time, place, who films
  function openFilm(b) {
    S.sheetMode = 'film'; S.open = null; S.filmB = b.id;
    sheet().innerHTML = `<header><div class="meta"><span class="lvl">${lvl(b.level)}</span><span>${esc(account(b.account).name)}</span></div><div class="row"><h2>${esc(b.subject || 'Untitled')}: filming</h2></div>
      <p class="meta">The whole batch is filmed in one session. A video filmed somewhere else says so in its own Location.</p></header>
      <div class="body"><div class="fl"><span>When</span><div class="fl2"><input type="date" data-film="on" value="${esc(b.film.on)}" aria-label="Filming day"><input type="time" data-film="at" value="${esc(b.film.at)}" aria-label="Filming time"></div></div>
        <label class="fl"><span>Place</span><input data-film="place" list="places" value="${esc(b.film.place)}" maxlength="120" autocomplete="off" placeholder="Where it is filmed">
          <datalist id="places">${usedPlaces().map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
        <label class="fl"><span>Who films</span><input data-film="by" list="people" value="${esc(b.film.by)}" maxlength="60" autocomplete="off" placeholder="A name">
          <datalist id="people">${D.people.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist></label></div>
      <footer><span class="sp"></span><span class="meta">Saves as you type</span><button type="button" class="btn" data-close>Done</button></footer>`;
    showSheet();
  }

  // ---------------------------------------------------------------- a batch already out: its links, each checked
  function openPosted(b, rows = {}) {
    S.sheetMode = 'posted'; S.open = null; S.postedB = b.id;
    const a = account(b.account);
    sheet().innerHTML = `<header><div class="meta"><span class="lvl">${lvl(b.level)}</span><span>${esc(a.name)}</span></div><div class="row"><h2>${esc(b.subject || 'Untitled')}: posted links</h2></div>
      <p class="meta">Already out? Paste each post’s link. Each one is checked, and its video moves to Posted with its publish time.</p></header>
      <div class="body"><div class="plist">${b.units.map(u => {
        if (u.status === 'posted' && u.final) return `<div class="r"><div class="rh"><b>${esc(code(b, u))}</b><span class="stage st-posted">Posted</span><span class="meta">${u.postedOn ? when(u) : ''}</span></div></div>`;
        const r = rows[u.uid] || {};
        return `<div class="r"><div class="rh"><b>${esc(code(b, u))}</b><input class="field m-in" data-pl="${u.uid}" value="${esc(r.link || '')}" placeholder="https://www.tiktok.com/@${esc(a.handle || 'account')}/video/…" inputmode="url" aria-label="Post link of ${esc(code(b, u))}"><span class="stage st-${u.status}">${statusLabel(u.status)}</span></div>
          ${r.c ? `<div class="check ${r.c.level}"><span class="w">${esc(r.c.level === 'ok' ? `${r.c.p.platform}${r.c.p.handle ? ` · @${r.c.p.handle}` : ''}${r.c.p.at ? ` · published ${new Date(r.c.p.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${r.c.msg ? `. ${r.c.msg}` : ''}` : r.c.msg)}</span>${r.c.level === 'warn' ? `<label><input type="checkbox" data-force="${u.uid}" ${r.force ? 'checked' : ''}> Use anyway</label>` : ''}</div>` : ''}</div>`;
      }).join('')}</div></div>
      <footer><span class="sp"></span><button type="button" class="btn quiet" data-close>Close</button><button type="button" class="btn" data-savepl>Mark them Posted</button></footer>`;
    showSheet();
  }
  const plRows = () => {
    const rows = {}, b = findB(S.postedB);
    sheet().querySelectorAll('[data-pl]').forEach(f => { const v = f.value.trim(); rows[f.dataset.pl] = { link: v, c: v ? checkLink(b, v) : null, force: Boolean(sheet().querySelector(`[data-force="${f.dataset.pl}"]`)?.checked) }; });
    return rows;
  };
  function postedClick(e) {
    if (!e.target.closest('[data-savepl]')) return;
    const b = findB(S.postedB), rows = plRows();
    let n = 0, wait = 0;
    for (const [uid, r] of Object.entries(rows)) {
      if (!r.c) continue;
      if (r.c.level === 'ok' || (r.c.level === 'warn' && r.force)) { const x = byUid(Number(uid)).u; x.before = x.status; setUnit(x.uid, postedPatch(x, r.link), { draw: false }); n++; delete rows[uid]; } else wait++;
    }
    vt(render); openPosted(b, rows);
    toast(n ? `${n} ${n === 1 ? 'video' : 'videos'} moved to Posted${wait ? `; ${wait} still need a look` : ''}.` : wait ? 'Check the links marked in colour.' : 'Paste at least one link.');
  }

  // ---------------------------------------------------------------- start
  call('').then(data => {
    D = data;
    const who = Number(D.pick?.who) || 0;
    const acc = Number(host.dataset.acc) || D.accounts[0]?.id || 0;
    S = { dw: {}, briefs: {}, bd: {}, acc, lastAcc: acc, view: host.dataset.view === 'week' ? 'week' : 'board', who: D.people.some(p => p.id === who) ? who : 0, focus: null, step: 0, dir: '', d: null, newAngle: false, newTactic: null,
      fresh: new Set(), freshB: null, open: null, sheetMode: 'unit', look: null, pending: null, lastUid: null, week: 0, ownTactics: [], uploading: null };
    // a link to one batch (/batches/<account>#b-<id>) opens its account with only that batch
    const m = location.hash.match(/^#b-(\d+)$/), fb = m && findB(Number(m[1]));
    if (fb) { S.acc = S.lastAcc = fb.account; S.focus = fb.id; }
    shell(); wire(); wireDrag(); wireSheet();
    R.addEventListener('click', composeClick);
    R.addEventListener('change', e => {
      const t = e.target.closest?.('#compose [data-t]'); if (!t) return;
      const i = Number(t.dataset.t);
      if (t.value === '__new') { S.newTactic = i; return reCompose(`[data-newt="${i}"]`); }
      S.d.tactics[i] = t.value;
    });
    R.addEventListener('keydown', composeKey);
    render();
  }, e => { R.innerHTML = `<link rel="stylesheet" href="${css}"><p class="meta">The board did not load: ${esc(e.message)} Reload the page.</p>`; });
})();
