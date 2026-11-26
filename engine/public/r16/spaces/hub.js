// Hub, round 16 (2 Nov 2026): everything in one place. Today (what moved since your last visit, the one thing to do),
// what needs you across the spaces, the piece in progress, the goal and the week, and the six doors with one real
// number each. Tabs are the real app's hub sections (Today, Veto, Make, Measure). Data: VETTO_DATA only (today's
// snapshot; ?data=full is the sample). The deck decides Core's proposals: it reads and writes Core's own saved state
// (localStorage vetto-r16-state-core), so a verdict given here is the same verdict on Core. Nothing is invented: zero is said as zero.
(() => {
  const { D, T, CH, esc, num, count, svg, icon } = R16;
  const BN = (D.brand && D.brand.name) || '';
  const SP = R16.SPACES;
  const U = D.units || {}, P = (D.productions && D.productions.status) || {}, M = D.metrics || {}, TB = D.tables || {};
  const posted = U.posted || 0, measured = M.postsMeasured || 0;
  // the brand's own goal (lib/downloads.js goalOf): null until the team sets one on Signal, never another brand's
  const goal = M.goal > 0 ? M.goal : null, HAS = goal != null;
  const downloads = typeof M.downloads === 'number' ? M.downloads : 0;   // null = nothing typed yet: said as zero
  // what the goal counts (lib/goal-metrics.js; an older snapshot without it counts downloads), where it stands (nothing
  // in yet is said as zero, as for downloads) and the words after "N of M"
  const GM = M.goalMetric || 'downloads', IS_DL = GM === 'downloads', UNIT = M.goalUnit || 'downloads';
  const prog = IS_DL ? downloads : typeof M.progress === 'number' ? M.progress : 0, GW = IS_DL ? 'downloads typed' : UNIT;
  const day = (s) => new Date(`${s}T12:00:00`);
  const fmt = (s) => (s ? day(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—');
  const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
  const lastOf = (rows) => rows.map((r) => (Array.isArray(r) ? r[0] : r)).sort().pop();
  const href = (k) => (k === 'hub' ? '/' : `/${k}`);
  // open another space with the space switch: the switcher's own link plays it; the plain link is the fallback
  const open = (k) => { const a = document.querySelector(`#r16-sw [data-portal="${k}"]`); if (a) a.click(); else location.href = href(k); };

  // ---------- Core's verdicts, read fresh (the same key the Core page saves under) ----------
  const CKEY = 'vetto-r16-state-core';
  const core = () => { let s = {}; try { s = JSON.parse(localStorage.getItem(CKEY) || '{}') || {}; } catch (e) { /* private window */ }
    s.v ||= {}; s.why ||= {}; s.at ||= {}; s.learned ||= []; s.notyet ||= []; return s; };
  const saveCore = (s) => { try { localStorage.setItem(CKEY, JSON.stringify(s)); } catch (e) { /* this view only */ } };
  const proposals = () => { const s = core(), v = s.v;
    return { s, kept: D.proposals.filter((p) => v[p.id] === 'kept'), vetoed: D.proposals.filter((p) => v[p.id] === 'vetoed'), waiting: D.proposals.filter((p) => !v[p.id]) }; };
  const short = (p) => p.section.replace(' context', '').replace(/^(Audience|Offer|Content|Code): /, '');
  const firstLine = (p, n = 150) => { const t = p.text.split('\n')[0].replace(/^Who: /, ''); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };
  const WHYS = ['too loud', 'not human', 'looks cheap', 'not our audience', 'reads like an ad', 'not true'];

  // ---------- what waits for a person, space by space (the loop's order: measure, decide, make, read, scale) ----------
  // the 6th field says whether the row really waits for a person. Saves on Radar do not: nothing in the snapshot says
  // which saves still lack a direction (ideas and scripts already exist), so they are shown as what they are and left
  // out of every 'waiting' total.
  const needs = () => { const w = proposals().waiting.length;
    return [
      ['signal', Math.max(0, posted - measured), 'posts wait to be measured', 'post', 'Without a number the goal cannot be read.', true],
      ['signal', (D.measure && D.measure.red) || 0, 'measures came back empty this week', 'measure', D.measure && D.measure.first ? `Start with ${D.measure.first.label.toLowerCase()}, on Signal.` : 'Downloads, links and numbers.', true],
      ['core', w, 'brand proposals wait for a yes or a no', 'proposal', 'What you keep becomes the brand.', true],
      ['studio', P.error || 0, 'productions stopped with an error', 'production', 'Restart or drop them.', true],
      ['studio', P.draft || 0, 'drafts wait for a yes', 'draft', 'A yes sends them to make.', true],
      ['lens', D.radar.saves || 0, 'saves on Radar', 'save', 'Pick one to adapt.', false],
      ['stage', TB.content_worked || 0, 'posts are marked “it worked”', 'post', 'A campaign starts from one.', false],
    ]; };
  const waiting = () => needs().filter((r) => r[5]);

  // ---------- the one thing: the first step of the loop that is not done ----------
  const steps = () => { const pr = proposals();
    return [
      [!posted ? 'Post the first piece' : measured >= posted ? `Measure every post that went out` : measured ? `Measure the ${plural(Math.max(0, posted - measured), 'post')} still without a number` : `Measure the ${plural(posted, 'post')} that went out`, posted > 0 && measured >= posted, posted ? 'signal' : 'studio',
        `${num(measured)} of ${num(posted)} measured. Until a post has a number, ${HAS ? `the ${num(goal)} goal cannot be read` : 'Vetto cannot learn from it'}.`],
      HAS && IS_DL ? ['Type the downloads', downloads > 0 || (TB.daily_downloads || 0) > 0, 'signal', `No day's downloads are typed yet. The goal is ${num(goal)} by ${fmt(M.goalDay)}.`]
        : HAS ? ['Get the goal moving', prog > 0, 'signal', `No ${UNIT} have come in yet. The goal is ${num(goal)} by ${fmt(M.goalDay)}.`]
        : ['Set the goal', false, 'signal', `${BN} has no goal yet. Pick what it counts, the number and the last day on Signal.`],
      [`Decide ${plural(pr.waiting.length, 'brand proposal')}`, pr.waiting.length === 0, 'core', `${num(pr.waiting.length)} of ${num(D.proposals.length)} wait. What you keep becomes the brand.`],
      [`Restart ${plural(P.error || 0, 'stopped production')}`, !(P.error > 0), 'studio', `${num(P.error || 0)} stopped with an error in Studio.`],
      ['Mark a post that worked', (TB.content_worked || 0) > 0 || D.campaigns > 0, 'stage', 'A campaign starts from a post the team marks “it worked”. None is marked.'],
    ]; };

  // ---------- the native share (lib/r16-data.js nativeShare): pieces not in the brand look, against the kit's target ----------
  const nativeLine = () => { const n = D.nativeShare; if (!n) return '';
    const pc = (x) => `${Math.round(x * 100)}%`;
    return `<p class="hub-foot">${n.actual === null ? `No pieces yet in the last 30 days. The target is ${pc(n.target)} native.`
      : `${pc(n.actual)} native of ${plural(n.pieces, 'piece')} in the last 30 days, against a target of ${pc(n.target)}.`}</p>`; };

  // ---------- the week of the snapshot (Monday to Sunday) ----------
  const week = () => { const today = day(D.asOf), mon = new Date(today); mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { iso, letter: d.toLocaleDateString('en-GB', { weekday: 'narrow' }), name: d.toLocaleDateString('en-GB', { weekday: 'long' }), n: D.postedOn.filter((x) => x === iso).length, today: iso === D.asOf }; }); };
  const target = D.accounts.reduce((a, b) => a + (b.daily_target || 0), 0);

  // ---------- since your last visit (VETTO_DATA.lastSeen), per space ----------
  const moved = () => { const since = D.lastSeen, pr = proposals();
    const postsNew = D.postedOn.filter((d) => d >= since), savesNew = D.savesByDay.filter(([d]) => d >= since).reduce((a, r) => a + r[1], 0),
      prodNew = D.prodByDay.filter(([d]) => d >= since).reduce((a, r) => a + r[1], 0), dec = pr.kept.length + pr.vetoed.length;
    return [
      ['signal', postsNew.length, postsNew.length ? `${plural(postsNew.length, 'post')} went out` : 'No post went out', postsNew.length ? (new Set(postsNew).size === 1 ? `on ${fmt(postsNew[0])}` : `last on ${fmt(lastOf(postsNew))}`) : `last on ${fmt(lastOf(D.postedOn))}`],
      ['signal', measured, measured ? `${plural(measured, 'post')} measured` : 'No post measured', 'the loop waits'],
      ['lens', savesNew, savesNew ? `${plural(savesNew, 'save')} on Radar` : 'No new save', `last on ${fmt(D.radar.last)}`],
      ['studio', prodNew, prodNew ? `${plural(prodNew, 'production')} made` : 'No new production', `last on ${fmt(lastOf(D.prodByDay))}`],
      ['core', dec, dec ? `${plural(dec, 'proposal')} decided` : 'No proposal decided', `${num(pr.waiting.length)} still wait`],
      ['stage', D.campaigns || 0, D.campaigns ? `${plural(D.campaigns, 'campaign')}` : 'No campaign', D.campaigns ? 'running' : 'none started'],
    ]; };

  R16.css('hub', `
    .hub-next .b-check p, .hub-next .b-check li.now, .hub-next .b-check li { color: var(--ink); }
    .hub-next .b-check li.now { box-shadow: inset 0 0 0 1.5px var(--ink); }
    .hub-next .b-check li { cursor: pointer; } .hub-next .b-check li:hover { background: rgba(255,255,255,.75); }
    .hub-next .b-check li em { margin-left: auto; color: var(--mute); font: 400 13px var(--sans); font-style: normal; }
    .hub-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; flex: 1; }
    .hub-rows li { display: grid; grid-template-columns: 34px 64px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 10px 4px; border-top: 1px solid rgba(28,26,27,.07); }
    .hub-rows li:first-child { border-top: 0; }
    .hub-rows img { width: 30px; height: 30px; display: block; }
    .hub-rows li > b { font: 300 34px/1 var(--display); letter-spacing: -.02em; color: var(--ink); text-align: right; }
    .hub-rows li > b b { font: inherit; }
    .hub-rows span strong { display: block; font: 500 15px/1.3 var(--sans); color: var(--ink); }
    .hub-rows span small { display: block; margin-top: 2px; font: 400 13px/1.3 var(--sans); color: var(--mute); }
    .hub-rows li.zero > b, .hub-rows li.zero strong { color: var(--mute); }
    .hub-rows .b-pill { height: 34px; }
    .hub-moved li { grid-template-columns: 34px 52px minmax(0, 1fr) 110px; padding: 9px 4px; }
    .hub-moved li > b { font-size: 30px; }
    .hub-moved li > em { font-style: normal; text-align: right; color: var(--mute); font: 400 13px var(--sans); }
    .hub-doors { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; flex: 1; }
    .hub-door { display: flex; flex-direction: column; gap: 10px; padding: 18px 18px 16px; border-radius: 14px; background: rgba(255,255,255,.55); color: var(--ink); text-decoration: none; transition: background 200ms var(--ease), transform 300ms var(--rise); }
    .hub-door:hover { background: #fff; transform: translateY(-2px); }
    .hub-door header { display: flex; align-items: center; gap: 10px; } .hub-door img { width: 34px; height: 34px; }
    .hub-door header b { font: 500 16px var(--sans); } .hub-door header i { margin-left: auto; width: 18px; height: 18px; color: var(--mute); } .hub-door header i svg { width: 18px; height: 18px; }
    .hub-door > b { margin-top: auto; font: 300 46px/1 var(--display); letter-spacing: -.03em; } .hub-door > b b { font: inherit; }
    .hub-door small { font: 400 13px/1.3 var(--sans); color: var(--mute); }
    .hub-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-top: 6px; }
    .hub-week div { display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .hub-week i { width: 100%; max-width: 42px; aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; font: 500 15px var(--sans); font-style: normal; color: var(--ink);
      background: repeating-linear-gradient(90deg, rgba(28,26,27,.14) 0 1px, transparent 1px 5px); opacity: 0; transform: scale(.6); transition: opacity 500ms var(--rise), transform 700ms var(--rise); transition-delay: calc(var(--k) * 70ms + 250ms); }
    .in .hub-week i { opacity: 1; transform: none; }
    .hub-week .on i { background: linear-gradient(135deg, var(--dark)); color: #fff; }
    .hub-week .today i { box-shadow: inset 0 0 0 1.5px var(--ink); }
    .hub-week span { color: var(--mute); font: 400 13px var(--sans); } .hub-week .today span { color: var(--ink); font-weight: 500; }
    .hub-week-note { margin: 18px 0 0; font: 500 16px/1.4 var(--sans); color: var(--ink); } .hub-week-note span { font-weight: 400; color: var(--mute); }
    .hub-tbl .b-st, .hub-tbl .b-st.done, .hub-tbl .b-st.error { background: rgba(28,26,27,.06); color: var(--ink); font-weight: 500; }
    .hub-tbl .b-st.error { background: none; box-shadow: inset 0 0 0 1.5px var(--ink); }
    .hub-tbl td:first-child { max-width: 0; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hub-deck .b-dcard { transition: transform 240ms cubic-bezier(.5,0,.75,0), opacity 240ms ease; }
    .hub-deck .b-dcard p { display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
    .hub-out-r { transform: translateX(60px) rotate(5deg); opacity: 0; } .hub-out-l { transform: translateX(-60px) rotate(-5deg); opacity: 0; }
    .hub-why { margin-top: 14px; } .hub-why > small { display: block; margin-bottom: 8px; color: var(--mute); font: 400 13px var(--sans); }
    .hub-why .b-chips span { cursor: pointer; height: 34px; } .hub-why .b-chips span:hover { background: rgba(28,26,27,.1); }
    .hub-why .b-chips span em { display: none; }
    .hub-why button.hub-nowhy { margin-top: 10px; color: var(--mute); font: 400 13px var(--sans); border-bottom: 1px solid rgba(28,26,27,.2); }
    .hub-flow .b-canvas { min-height: 0; padding: 26px 26px 30px; }
    .hub-flow .b-step { flex: 1 1 0; width: auto; min-width: 0; padding: 0 10px; gap: 10px; }
    .hub-flow .b-step .b-grow { min-width: 0; } .hub-flow .b-step small { overflow: hidden; text-overflow: ellipsis; }
    .hub-flow .b-link { padding: 0 4px; gap: 4px; } .hub-flow .b-link > i { width: 5px; height: 5px; } .hub-flow .b-nd { display: none; } .hub-flow .b-ok { display: none; }
    .hub-hero .r5-hero-body > b, .hub-hero .r5-tag { color: var(--ink); }
    .hub-deck .b-dcard small { color: var(--ink); }
    .hub-flow .b-now { background: rgba(28,26,27,.06); color: var(--ink); font-weight: 700; }
    .hub-deck .b-pill.solid.r16-chromed { border: 0; }
    .hub-today-note { margin: 0 0 16px; font: 400 16px/1.5 var(--sans); color: var(--ink); } .hub-today-note a { color: var(--ink); border-bottom: 1px solid rgba(28,26,27,.25); text-decoration: none; margin-left: 8px; }
    .hub-today { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin: 0; padding: 0; list-style: none; }
    .hub-today-tile { display: flex; flex-direction: column; gap: 8px; } .hub-today-tile > b { font: 600 16px/1.3 var(--sans); color: var(--ink); }
    .hub-today-tile img, .hub-today-nocover { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 8px; background: rgba(28,26,27,.06); }
    .hub-today-nocover { display: flex; align-items: center; justify-content: center; color: var(--mute); font: 400 13px var(--sans); }
    .hub-today-tags { display: flex; flex-wrap: wrap; gap: 8px; } .hub-today-tags em { font: 500 13px/1 var(--sans); font-style: normal; padding: 8px; border-radius: 8px; background: rgba(28,26,27,.06); color: var(--ink); }
    .hub-today-tags .hub-today-new { box-shadow: inset 0 0 0 1px var(--ink); } .hub-today-tags .hub-today-flag { background: none; box-shadow: inset 0 0 0 1px var(--ink); }
    .hub-today-tile form { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
    .hub-today-chips { display: flex; flex-wrap: wrap; gap: 8px; } .hub-today-chips label { font: 400 13px var(--sans); color: var(--mute); cursor: pointer; }
    .hub-today-tile input[type=text] { font: 400 16px var(--sans); padding: 8px; border: 1px solid rgba(28,26,27,.25); border-radius: 8px; background: none; color: var(--ink); }
    .hub-today-tile button { font: 600 16px var(--sans); padding: 8px 16px; border: 1px solid var(--ink); border-radius: 8px; background: none; color: var(--ink); cursor: pointer; }
    .hub-foot { margin: 12px 0 0; color: var(--mute); font: 400 13px var(--sans); } .hub-foot a { color: var(--ink); border-bottom: 1px solid rgba(28,26,27,.25); text-decoration: none; }
  `);

  // rows of [space, n, words, small, action]: a space's ink drawing, the number in Koh, the words in ink
  const rows = (items, cls = '') => `<ol class="hub-rows ${cls}">${items.map(([k, n, words, small, act]) => `<li class="${n ? '' : 'zero'}"><img src="${icon(k)}" alt="${esc(SP[k].name)}"><b>${count(n)}</b><span><strong>${esc(words)}</strong>${small ? `<small>${esc(small)}</small>` : ''}</span>${act || ''}</li>`).join('')}</ol>`;
  const openPill = (k, label = 'Open') => T.pill(label, { ic: 'right', attrs: `data-hub-open="${k}"` });
  const wireOpen = (el) => el.querySelectorAll('[data-hub-open]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); open(b.dataset.hubOpen); }));

  // decide one of Core's proposals from the hub; Undo puts it back
  function decide(ctx, el, p, verdict, why = '') {
    const s = core(); s.v[p.id] = verdict; s.at[p.id] = Date.now(); if (why) s.why[p.id] = why; else delete s.why[p.id]; saveCore(s);
    const card = el && el.querySelector('.b-dcard'); if (card) card.classList.add(verdict === 'kept' ? 'hub-out-r' : 'hub-out-l');
    setTimeout(ctx.rerender, card ? 240 : 0);
    ctx.toast(verdict === 'kept' ? `Kept “${short(p)}”. Core has it too.` : `Vetoed “${short(p)}”${why ? ` · ${why}` : ''}. It stays as taste.`,
      [{ label: 'Undo', run: () => { const t = core(); delete t.v[p.id]; delete t.at[p.id]; delete t.why[p.id]; saveCore(t); ctx.rerender(); } }]);
  }

  // Today's options (lib/daily-set.js hubCard): only a brand that makes daily options has the card (D.today, else null).
  const TODAY = D.today ? ['today'] : [];
  const todayCard = () => { const t = D.today, picked = t.options.find((o) => o.k === t.picked);
    const note = t.note ? `<p class="hub-today-note">${esc(t.note)}</p>` : '';
    if (picked) return `<p class="hub-today-note"><b>Picked: ${esc(picked.title)}</b> <a href="${esc(picked.href)}">Open the editor</a></p>`;
    const chips = (t.chips || []).map((w) => `<label><input type="radio" name="why_chip" value="${esc(w)}"> ${esc(w)}</label>`).join('');
    const tile = (o) => `<li class="hub-today-tile">
        ${o.cover ? `<img src="${esc(o.cover)}" alt="${esc(o.title)}" loading="lazy">` : `<div class="hub-today-nocover">${esc(o.nocover || 'No cover drafts')}</div>`}
        <b>${esc(o.title || 'Untitled carousel')}</b>
        <span class="hub-today-tags">${o.exploration ? '<em class="hub-today-new">New angle</em>' : ''}${o.label && !o.exploration ? `<em>${esc(o.label)}</em>` : ''}${o.flag ? `<em class="hub-today-flag">${esc(o.flag)}</em>` : ''}</span>
        <form method="post" action="/today/pick"><input type="hidden" name="set" value="${esc(t.set)}"><input type="hidden" name="k" value="${esc(o.k)}">
          ${chips ? `<div class="hub-today-chips">${chips}</div>` : ''}
          <input type="text" name="why" maxlength="200" placeholder="Why this one? (optional)" aria-label="Why this one? (optional)">
          <button type="submit">Pick this</button></form></li>`;
    return note + (t.options.length ? `<ul class="hub-today">${t.options.map(tile).join('')}</ul>` : ''); };

  // What Vetto learned (lib/learning/hub.js): only a brand with learning on has D.learning, and only then the Learn tab,
  // its section and its two blocks. A yes or a no goes to POST /learning/proposals/:id; the card drops it here.
  const L = D.learning || null;
  const LEARN = L ? ['learned', 'yes'] : [];
  const gone = new Set();
  const waitingYes = () => (L ? L.proposals.filter((p) => !gone.has(p.id)) : []);
  const pctOf = (x) => `${Math.round(x * 100)}%`;
  const learnedCard = () => { const c = L.calibration || {}, tm = c.topMatch || {};
    const lines = [...(L.report ? L.report.lines : ['No night has run yet. The first report comes after one.']),
      c.n ? `Scored ${plural(c.n, 'pick')} at 7 days; the lower the Brier score (${c.brier}), the better the guesses.` : 'No pick is scored at 7 days yet.',
      ...(L.replay ? [L.replay.line] : []), ...(L.ladder ? [L.ladder.line] : [])];
    return T.insight({ title: (L.report && L.report.title) || 'What I learned today', small: L.report ? `Night of ${fmt(L.report.day)}` : 'From your picks', glyph: 'measure',
      text: lines.join(' '), split: [['Scored', c.n || 0], ['Top was your pick', tm.n ? pctOf(tm.rate) : '—'], ['Wait for a yes', waitingYes().length]] }); };
  const decideYes = (ctx, p, decision) => {
    fetch(`/learning/proposals/${encodeURIComponent(p.id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) })
      .then((r) => { if (!r.ok && r.status !== 409) throw new Error(String(r.status)); gone.add(p.id); ctx.toast(decision === 'approve' ? `Approved “${p.title}”.` : `Rejected “${p.title}”.`); ctx.rerender(); })
      .catch(() => ctx.toast('Not saved. Try again.')); };

  const waitingTotal = () => waiting().reduce((a, r) => a + r[1], 0);

  R16.space('hub', {
    line: 'Taste is a veto.',
    fact: () => { const n = steps().find((s) => !s[1]); return n ? `The one thing today: ${n[0].charAt(0).toLowerCase() + n[0].slice(1)}.` : 'Every step of the loop has moved.'; },
    // the real app's hub sections (engine: the hub page): Today, Veto, Make, Measure
    tabs: [['Today', [...TODAY, 'hero', 'kpis', 'next', 'moved', 'doors']], ['Veto', ['needs', 'where', 'deck', 'taste']], ['Make', ['flow', 'units', 'prods']], ['Measure', ['goal', 'week', 'measured', 'tiktok']],
      ...(L ? [['Learn', LEARN]] : [])],
    sections: [
      { id: 'today', title: 'Today', line: 'What moved since your last visit, and the one thing to do.', blocks: [...TODAY, 'hero', 'kpis', 'next', 'moved'] },
      { id: 'doors', title: 'Spaces', line: 'Six doors, one real number each.', blocks: ['doors'] },
      { id: 'veto', title: 'Veto', line: 'What needs you, across the spaces. A no stays a no.', blocks: ['needs', 'where', 'deck', 'taste'] },
      { id: 'make', title: 'Make', line: 'From a save to a posted piece, and where the pieces are.', blocks: ['flow', 'units', 'prods'] },
      { id: 'measure', title: 'Measure', line: 'The goal and the week. Zero is said as zero.', blocks: ['goal', 'week', 'measured', 'tiktok'] },
      ...(L ? [{ id: 'learn', title: 'Learn', line: 'What Vetto learned from your picks, and what waits for your yes.', blocks: LEARN }] : []),
    ],
    figures: () => [[IS_DL ? 'Downloads typed' : M.goalLabel || 'The goal', prog, HAS ? `of ${num(goal)} by ${fmt(M.goalDay)}` : 'no goal yet'], ['Posts out', posted, `${num(measured)} measured`],
      ['Wait for you', waitingTotal(), 'across the spaces'], ['Last here', fmt(D.lastSeen), `snapshot of ${fmt(D.asOf)}`]],
    status: () => { const n = steps().find((s) => !s[1]);
      return [['idle', `${num(waitingTotal())} things wait for you across the spaces`], ['searching', 'Reading every space'], ...(n ? [['speaking', `The one thing: ${n[0].charAt(0).toLowerCase() + n[0].slice(1)}`]] : [])]; },
    suggest: ['What should I do first?', 'What waits for me?', 'How far is the goal?'],
    ask: [[/first|next|do|one thing/i, 'The one thing', 'The first step of the loop that has not moved.', { label: 'Show it', block: 'next' }],
      [/wait|need|veto|decide/i, 'What waits for you', 'Space by space, with the number that waits.', { label: 'Show it', block: 'needs' }],
      [/goal|download|measure/i, 'The goal', `${HAS ? `${num(prog)} of ${num(goal)} ${GW}.` : `${BN} has no goal yet.`} ${num(measured)} of ${num(posted)} posts measured.`, { label: 'Open Measure', tab: 'Measure' }],
      [/week|post/i, 'This week', 'Posts per day, against the daily targets.', { label: 'Show it', block: 'week' }],
      [/space|door|where/i, 'The spaces', 'Six doors, one number each.', { label: 'Show them', block: 'doors' }]],

    blocks: {
      // ---------- Today ----------
      ...(D.today ? { today: { title: `Today's ${D.today.count} ${D.today.count === 1 ? 'option' : 'options'}`, sub: D.today.picked === null ? 'Pick one' : 'Picked', w: 12, h: 6, render: todayCard } } : {}),
      hero: { title: 'Since your last visit', shell: 'flush', cls: 'r5-hero hub-hero', w: 5, h: 6,
        render: () => { const p = D.postedOn.filter((d) => d >= D.lastSeen).length;
          return T.hero({ big: p ? `${plural(p, 'post')} went out since ${fmt(D.lastSeen)}` : `Nothing went out since ${fmt(D.lastSeen)}`,
            status: measured ? `${num(measured)} of ${num(posted)} posts measured` : 'No post is measured yet', p: HAS ? Math.min(1, prog / goal) : 0,
            toLabel: 'working for', tag: BN, line: HAS ? `${num(prog)} of ${num(goal)} ${GW} · goal day ${fmt(M.goalDay)}` : 'No goal set yet' }); } },
      kpis: { title: 'Across the spaces', shell: 'bare', w: 7, h: 6,
        render: () => { const pr = proposals(), all = (U.idea || 0) + (U.scripted || 0) + (U.made || 0) + posted;
          return T.kpis([IS_DL || !HAS ? ['Downloads typed', downloads, HAS ? downloads / goal : 0, '', !HAS ? `${BN} has no goal yet; set one on Signal.` : downloads ? `${num(downloads)} of the ${num(goal)} ${BN} asked for by ${fmt(M.goalDay)}.` : `None typed yet. The goal is ${num(goal)} by ${fmt(M.goalDay)}; it is read from typed days.`]
              : [M.goalLabel || 'The goal', prog, prog / goal, '', prog ? `${num(prog)} of the ${num(goal)} ${UNIT} ${BN} aims for by ${fmt(M.goalDay)}.` : `None in yet. The goal is ${num(goal)} ${UNIT} by ${fmt(M.goalDay)}.`],
            ['Proposals waiting', pr.waiting.length, D.proposals.length ? pr.waiting.length / D.proposals.length : 0],
            ['Saves on Radar', D.radar.saves, (D.radar.saves + D.radar.archived) ? D.radar.saves / (D.radar.saves + D.radar.archived) : 0],
            ['Units posted', posted, all ? posted / all : 0],
            ['Posts measured', measured, posted ? measured / posted : 0]]); } },
      next: { title: 'The one thing to do', shell: 'flush', cls: 'hub-next', w: 5, h: 5,
        render: () => { const s = steps(), now = s.find((x) => !x[1]);
          return T.checklist({ title: now ? now[0] : 'Every step has moved', line: now ? now[3] : 'Nothing in the loop is stuck. Open a space to go on.', items: s.map(([l, d]) => [l, d]) }); },
        mount: (el) => { const s = steps(); el.querySelectorAll('.b-check li').forEach((li, i) => { const k = s[i] && s[i][2]; if (!k) return;
          li.title = `Open ${SP[k].name}`; li.tabIndex = 0; const g = li.querySelector('.b-grow'); if (g) g.insertAdjacentHTML('afterend', `<em>${esc(SP[k].name)}</em>`);
          li.onclick = () => open(k); li.onkeydown = (e) => e.key === 'Enter' && open(k); }); } },
      moved: { title: 'What moved', sub: () => `Since ${fmt(D.lastSeen)}`, w: 7, h: 5,
        render: () => rows(moved().map(([k, n, words, when]) => [k, n, words, SP[k].name, `<em>${esc(when)}</em>`]), 'hub-moved') },

      // ---------- Spaces: the six doors, one real number each ----------
      doors: { title: 'The six spaces', sub: 'One number each', w: 12, h: 3,
        render: () => { const pr = proposals();
          const D6 = [['core', pr.waiting.length, 'proposals wait for your veto'], ['lens', D.radar.saves, `saves on Radar · ${num(D.radar.archived)} archived`], ['studio', U.scripted || 0, `scripts ready · ${num(P.draft || 0)} drafts`],
            ['signal', measured, `posts measured of ${num(posted)}`], ['stage', D.campaigns || 0, D.campaigns ? 'campaigns running' : 'campaigns · none yet'], ['atlas', D.batches.length, `batches on ${plural(new Set(D.batches.map((b) => b.account)).size, 'account')}`]];
          return `<div class="hub-doors">${D6.map(([k, n, s]) => `<a class="hub-door" href="${href(k)}" data-portal="${k}"><header><img src="${icon(k)}" alt=""><b>${esc(SP[k].name)}</b><i>${svg('right')}</i></header>${count(n)}<small>${esc(s)}</small></a>`).join('')}</div>`; } },

      // ---------- Veto ----------
      needs: { title: 'What needs you', sub: 'Across the spaces', w: 8, h: 5,
        render: () => rows(needs().map(([k, n, words, , line, wait]) => [k, n, words, `${SP[k].name} · ${!wait ? (n ? `${line} Not counted as waiting.` : 'none yet') : n ? line : 'nothing waits'}`, n ? openPill(k) : ''])),
        mount: wireOpen },
      where: { title: 'Where the waiting is', sub: 'By space', w: 4, h: 5,
        render: () => { const by = {}; waiting().forEach(([k, n]) => (by[k] = (by[k] || 0) + n)); const r = Object.entries(by).map(([k, n]) => [SP[k].name, n]).sort((a, b) => b[1] - a[1]);
          const tot = r.reduce((a, x) => a + x[1], 0);
          return tot ? CH.dots(r) + `<p class="hub-foot">${num(tot)} in all. The biggest pile is not always the first thing to do.</p>` : T.empty({ bold: 'Nothing waits.', line: 'Every space is clear.' }); } },
      deck: { title: 'Veto, one at a time', sub: () => { const n = proposals().waiting.length; return n ? `Core · 1 of ${num(n)}` : 'Nothing waiting'; }, cls: 'hub-deck', w: 8, h: 5,
        render: () => { const pr = proposals(), p = pr.waiting[0];
          if (!p) return T.empty({ bold: 'Every proposal has a verdict.', line: `${num(pr.kept.length)} kept, ${num(pr.vetoed.length)} vetoed. New ones arrive on Core.` });
          return T.deck({ small: p.section, text: firstLine(p), actions: `${T.pill('Veto', { ic: 'veto', attrs: 'data-hub-veto' })}${T.pill('Keep', { solid: true, ic: 'keep', attrs: 'data-hub-keep' })}` })
            + `<div class="hub-why" hidden><small>Why no? It becomes taste.</small>${T.chips(WHYS.map((w) => [w, 0]), -1)}<button class="hub-nowhy" data-hub-nowhy>Veto without a why</button></div>`
            + `<p class="hub-foot">A verdict here is the same on <a href="${href('core')}" data-portal="core">Core</a>.</p>`; },
        mount: (el, ctx) => { const p = proposals().waiting[0]; if (!p) return;
          const why = el.querySelector('.hub-why'), act = el.querySelector('.b-deck-act');
          el.querySelector('[data-hub-keep]').onclick = () => decide(ctx, el, p, 'kept');
          el.querySelector('[data-hub-veto]').onclick = () => { why.hidden = false; act.hidden = true; };
          why.querySelectorAll('.b-chips span').forEach((c) => (c.onclick = () => decide(ctx, el, p, 'vetoed', c.firstChild.textContent.trim())));
          why.querySelector('[data-hub-nowhy]').onclick = () => decide(ctx, el, p, 'vetoed'); } },
      taste: { title: 'Vetto noticed', head: false, w: 4, h: 5,
        render: () => { const pr = proposals(), withWhy = pr.vetoed.filter((p) => pr.s.why[p.id]).length;
          const text = pr.vetoed.length ? `${plural(pr.vetoed.length, 'no')} so far, ${num(withWhy)} with a why. Only a no with a why can be learned.`
            : `No veto yet. ${num(D.proposals.length)} brand proposals and ${num(P.draft || 0)} drafts wait; taste is learned from the nos you give, with a why.`;
          return T.insight({ title: 'Vetto noticed', small: 'From your verdicts', glyph: 'veto', text, split: [['Kept', pr.kept.length], ['Vetoed', pr.vetoed.length], ['With a why', withWhy]] }); } },

      // ---------- Make ----------
      flow: { title: 'From a save to a number', sub: 'The loop today', cls: 'hub-flow', w: 12, h: 3,
        render: () => { const S = [['save', 'Saved', D.radar.saves, 'on Radar'], ['adapt', 'Ideas', U.idea || 0, 'on the board'], ['decide', 'Scripted', U.scripted || 0, 'ready'],
            ['make', 'Made', U.made || 0, 'final'], ['post', 'Posted', posted, 'out'], ['measure', 'Measured', measured, 'counted']];
          const stop = S.findIndex((x) => !x[2]);
          return T.flow(S.map(([g, t, n, s], i) => [g, t, `${num(n)} ${s}`, stop < 0 || i < stop ? (n ? 'done' : '') : i === stop ? 'now' : 'sleep'])); } },
      units: { title: 'Where the units are', sub: () => `${num((U.idea || 0) + (U.scripted || 0) + (U.made || 0) + posted)} on the board`, w: 4, h: 5,
        render: () => CH.hatch([['Ideas', U.idea || 0], ['Scripted', U.scripted || 0], ['Made', U.made || 0], ['Posted', posted]]) },
      prods: { title: 'Productions', sub: () => `${num(P.done || 0)} of ${num(D.productions.all || 0)} done · ${num(P.error || 0)} stopped`, cls: 'hub-tbl', w: 8, h: 5,
        render: () => { const r = (D.productions.recent || []).slice(0, 5);
          if (!r.length) return T.empty({ bold: 'No production yet.', line: 'Studio makes the pieces.' });
          return T.table({ cols: ['Production', 'Status'], rows: r.map((x) => [x.title, x.status]), status: 1, labels: { done: 'Done', draft: 'Draft', error: 'Stopped' } })
            + `<p class="hub-foot">The newest five. All of them are on <a href="${href('studio')}" data-portal="studio">Studio</a>.</p>`; } },

      // ---------- Measure ----------
      goal: { title: 'The goal', sub: () => (HAS ? `${num(goal)} ${IS_DL ? 'downloads' : UNIT} by ${fmt(M.goalDay)}` : 'None yet'), w: 4, h: 5,
        render: () => (HAS ? CH.gauge(prog, goal, { label: `${GW}, of ${num(goal)}` })
          : T.empty({ bold: 'No goal yet.', line: `Each brand sets its own. ${BN}: what does it count, how many, by which day?`, action: 'Set it on Signal', attrs: 'data-hub-open="signal"' })),
        mount: wireOpen },
      week: { title: 'This week', sub: 'Posted per day', w: 4, h: 5,
        render: () => { const w = week(), n = w.reduce((a, d) => a + d.n, 0), days = w.filter((d) => d.n), all = days.length === 1 ? `all on ${days[0].name}` : days.length ? `on ${plural(days.length, 'day')}` : 'none yet';
          return `<div class="hub-week">${w.map((d, i) => `<div class="${d.n ? 'on' : ''} ${d.today ? 'today' : ''}" style="--k:${i}"><i>${d.n || ''}</i><span>${d.letter}</span></div>`).join('')}</div>
            <p class="hub-week-note">${n ? `${plural(n, 'post')} ${all}.` : 'No post this week.'} <span>The targets ask for ${num(target)} a day across ${plural(D.accounts.length, 'account')}.</span></p>`; } },
      measured: { title: 'Posts measured', sub: 'Of the posts out', w: 4, h: 5,
        render: () => CH.ticks(posted ? measured / posted : 0, { big: `${num(measured)} of ${num(posted)}`, label: 'measured' }) + nativeLine() },
      // TikTok this week (lib/tiktok-dashboard.js hubCard): views against the week before and the top post. Unknown is a
      // dash, never 0; the whole dashboard is on /tiktok.
      tiktok: { title: 'TikTok this week', sub: () => (D.tiktok && D.tiktok.demo ? 'Demo data' : 'Views, last 7 days'), w: 12, h: 4,
        render: () => { const t = D.tiktok, foot = `<p class="hub-foot"><a href="${esc((t && t.href) || '/tiktok')}">Open the TikTok dashboard</a></p>`;
          const v = t && t.views ? t.views : null;
          if (!v || (v.value === null && !t.top)) return T.empty({ bold: 'No TikTok numbers yet.', line: 'They arrive once TikTok is connected.' }) + foot;
          const change = v.change === null || v.change === undefined ? 'no comparison with last week' : `${v.change > 0 ? '+' : v.change < 0 ? '−' : ''}${Math.round(Math.abs(v.change) * 100)}% vs last week`;
          const views = v.value === null ? 'Views this week are not available.' : `${num(v.value)} views this week, ${change}.`;
          const top = t.top ? ` Top post: “${t.top.caption || 'Untitled post'}”, ${t.top.views === null ? 'views not available' : `${num(t.top.views)} views`}${t.top.label === 'hit' ? ', a hit' : t.top.label === 'miss' ? ', a miss' : ''}.` : ' No post this week.';
          const val = (n) => (typeof n === 'number' ? n : '—');
          return T.insight({ title: 'TikTok this week', small: t.demo ? 'Demo data' : 'From TikTok', glyph: 'measure', text: views + top,
            split: [['This week', val(v.value)], ['Last week', val(v.previous)], ['Top post', t.top ? val(t.top.views) : '—']] }) + foot; } },

      // ---------- Learn (only with learning on) ----------
      ...(L ? {
        learned: { title: 'What I learned today', head: false, w: 6, h: 5, render: learnedCard },
        yes: { title: 'Waits for your yes', sub: () => { const n = waitingYes().length; return n ? `1 of ${num(n)}` : 'Nothing waiting'; }, w: 6, h: 5,
          render: () => { const p = waitingYes()[0];
            if (!p) return T.empty({ bold: 'Nothing waits for your yes.', line: 'Vetto asks here before it changes how it ranks your picks.' });
            return T.deck({ small: p.title, text: p.body, actions: `${T.pill('Reject', { ic: 'veto', attrs: 'data-learn-reject' })}${T.pill('Approve', { solid: true, ic: 'keep', attrs: 'data-learn-approve' })}` }); },
          mount: (el, ctx) => { const p = waitingYes()[0]; if (!p) return;
            el.querySelector('[data-learn-approve]').onclick = () => decideYes(ctx, p, 'approve');
            el.querySelector('[data-learn-reject]').onclick = () => decideYes(ctx, p, 'reject'); } },
      } : {}),
    },
  });
})();
