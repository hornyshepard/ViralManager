// Signal, round 16 (2 Nov 2026): did it work. Posts measured (an honest zero today), the numbers to type tonight, what
// went out against each account's daily target, downloads toward 1,500 by 31 Oct, the sprint loop, what we learned.
// Data: VETTO_DATA (the 31 Oct snapshot) plus what the team types on this page, kept per space in ctx.state
// (localStorage vetto-r16-state-signal) under the REAL date it was typed on (not the snapshot's), and always named as
// "typed here", never mixed into the engine's numbers. Nothing is invented: a zero is said as zero, an unknown as unknown.
(() => {
  const { D, FULL, T, CH, esc, num, count, svg } = R16;
  const M = D.metrics || {}, U = D.units || {}, TB = D.tables || {}, ACC = D.accounts || [];
  const posted = U.posted || 0, measured = M.postsMeasured || 0, goal = M.goal || 1500;
  const downloads = typeof M.downloads === 'number' ? M.downloads : null; // null: nobody has typed them into the engine
  const goalDay = M.goalDay || '2026-10-31', asOf = D.asOf || goalDay;
  const DAY = 864e5, dt = (s) => new Date(s + 'T12:00:00');
  const fmt = (s, o = { day: 'numeric', month: 'short' }) => dt(s).toLocaleDateString('en-GB', o);
  const daysLeft = Math.round((dt(goalDay) - dt(asOf)) / DAY);
  // what the team types is filed under the day it is typed on; the snapshot (asOf) only says what the engine held
  const today = new Date().toLocaleDateString('en-CA'), isSnap = today === asOf;
  const target = ACC.reduce((a, x) => a + (x.daily_target || 0), 0);
  const postDays = [...new Set(D.postedOn || [])].sort();
  // paid ads show only when the snapshot says they are on (it does not today)
  const PAID = !!(D.paid && D.paid.on);
  // the sprint loop, in the words of the strategy proposal ("analyse the results every 3 days: analyse, adapt, change, create, scale")
  const LOOP = [['measure', 'Analyse', 'Read the last three days'], ['adapt', 'Adapt', 'Change what did not land'], ['decide', 'Change', 'One part at a time'], ['make', 'Create', 'The next batch'], ['boost', 'Scale', 'Money only on winners']];
  const loopFrom = (D.proposals || []).find((p) => /every 3 days/i.test(p.text));

  // ---------- tonight: what the team types on this page ----------
  // { nights: { 'YYYY-MM-DD': { posted: {accId: n}, views: {accId: n}, downloads: n|null, at } }, worked: bool }
  const st = (ctx) => { const s = ctx.state; s.nights ||= {}; return s; };
  const night = (ctx) => st(ctx).nights[today] || { posted: {}, views: {}, downloads: null };
  const typed = (ctx) => { const n = night(ctx), sum = (o) => Object.values(o || {}).reduce((a, v) => a + (+v || 0), 0);
    return { n, posted: sum(n.posted), views: sum(n.views), downloads: typeof n.downloads === 'number' ? n.downloads : null, any: !!n.at }; };

  // posts per day for the last `span` days up to the snapshot
  const perDay = (span) => Array.from({ length: span }, (_, i) => { const d = new Date(dt(asOf) - (span - 1 - i) * DAY).toISOString().slice(0, 10);
    return [d, (D.postedOn || []).filter((x) => x === d).length]; });

  // ---------- Signal's own charts where the shared ones would not be honest ----------
  const INK = '#1C1A1B', H1 = 'rgba(28,26,27,.34)', H2 = 'rgba(28,26,27,.14)', MUTE = '#77726D', G = 'url(#cD)';
  const tx = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 11}" fill="${o.hi || o.ink ? INK : MUTE}" font-weight="${o.hi ? 700 : o.w || 400}" text-anchor="${o.a || 'start'}">${esc(s)}</text>`;
  const ln = (x1, y1, x2, y2, c = INK, w = 1, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
  const box = (w, h, body) => `<div class="r5ch"><svg class="ch" viewBox="0 0 ${w} ${h}" fill="none">${body}</svg></div>`;
  const dl = (i, step = 0.05, base = 0.1) => `style="--dl:${(base + i * step).toFixed(2)}s"`;
  // downloads not typed: the ticks only, no needle and no value (an unknown is not a zero reading)
  const gaugeUnknown = (label) => { const cx = 180, cy = 160, n = 31; let out = '';
    for (let i = 0; i < n; i++) { const a = Math.PI + (i / (n - 1)) * Math.PI, bg = i % 5 === 0; out += ln(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112, cx + Math.cos(a) * (bg ? 132 : 124), cy + Math.sin(a) * (bg ? 132 : 124), bg ? INK : H1, bg ? 1.5 : 1, `class="pop" ${dl(i, 0.015)}`); }
    return box(360, 200, out + `<text x="${cx}" y="${cy - 30}" text-anchor="middle" font-family="Koh Santepheap, serif" font-size="48" font-weight="300" fill="${INK}">—</text>${tx(cx, cy - 6, label, { a: 'middle', ink: true, w: 500 })}${tx(40, cy + 22, '0')}${tx(320, cy + 22, num(goal), { a: 'end' })}`); };
  // posted → measured → with a result: a zero stage has no bar (a dotted empty lane and "0"); the one value in the
  // space's gradient is where it stops (the last stage that has anything), or the narrowest when nothing is zero
  const funnel = (rows) => { const H = 10 + rows.length * 52, max = Math.max(1, ...rows.map((r) => r[1])), cx = 220, z = rows.findIndex((r) => !(r[1] > 0));
    const on = z > 0 ? z - 1 : z === -1 ? rows.reduce((m, f, i) => (f[1] < rows[m][1] ? i : m), 0) : -1;
    return box(360, H, `<defs><pattern id="sigfh" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0V4" stroke="${H1}" stroke-width="1"/></pattern></defs>` + rows.map(([l, v], i) => { const y = 10 + i * 52, hi = i === on;
      const bar = v > 0 ? `<rect class="growx" x="${cx - ((v / max) * 270) / 2}" y="${y}" width="${(v / max) * 270}" height="34" rx="4" fill="${hi ? G : 'url(#sigfh)'}" stroke="${hi ? G : INK}" stroke-width="1.2" filter="url(#inkf)" style="transform-origin:center;--dl:${(0.1 + i * 0.1).toFixed(2)}s"/>`
        : ln(cx - 135, y + 17, cx + 135, y + 17, H1, 1.2, 'stroke-dasharray="1 4"');
      return `${bar}${tx(0, y + 15, l, { ink: true, size: 12, w: 500 })}${tx(0, y + 30, num(v), { hi })}`; }).join('')); };
  // done against the daily target per account: the goal an ink tick, what is done a stroke in the space's gradient;
  // the "done / goal" words sit in their own column to the right, so the tick never covers them
  const bullet = (rows) => { const W = 360, H = 12 + rows.length * 46, max = Math.max(1, ...rows.map((r) => Math.max(r[1], r[2]))), x0 = 118, wd = 180;
    return box(W, H, rows.map(([n, done, g], i) => { const y = 24 + i * 46, gx = x0 + (g / max) * wd;
      return `${tx(0, y + 4, n, { ink: true, size: 12, w: 500 })}${ln(x0, y, x0 + wd, y, H2, 1)}${g ? ln(gx, y - 10, gx, y + 10, INK, 1.6, `class="grow" ${dl(i, 0.1, 0.4)}`) : ''}${done ? ln(x0, y, x0 + (Math.min(done, max) / max) * wd, y, G, 5, `class="growx" ${dl(i, 0.1, 0.6)}`) : `<circle cx="${x0}" cy="${y}" r="2.5" fill="${INK}"/>`}${tx(W, y + 4, `${num(done)} / ${num(g)}`, { a: 'end', ink: !!done, w: done ? 500 : 400 })}`; }).join('')); };

  R16.css('signal', `
    .sig-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
    .sig-week.two { grid-template-columns: repeat(14, 1fr); gap: 4px; }
    .sig-week div { display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .sig-week i { width: 100%; aspect-ratio: 1; max-width: 44px; border-radius: 50%; background: rgba(28,26,27,.06); display: grid; place-items: center; font: 700 15px var(--sans); font-style: normal; color: var(--ink);
      opacity: 0; transform: scale(.6); animation: sig-pop .5s cubic-bezier(.2,.8,.2,1) forwards; animation-delay: calc(var(--i) * 40ms + 200ms); }
    .sig-week .on i { background: linear-gradient(135deg, var(--deepduo)); color: #fff; }
    .sig-week .today i { background: none; box-shadow: inset 0 0 0 1.5px #1C1A1B; }
    .sig-week span { color: var(--mute); font: 400 13px var(--sans); }
    .still .sig-week i { opacity: 1; transform: none; animation: none; }
    @keyframes sig-pop { to { opacity: 1; transform: none; } }
    .sig-night { width: 100%; border-collapse: collapse; font: 400 15px var(--sans); }
    .sig-night th { text-align: left; font: 400 13px var(--sans); color: var(--mute); padding: 0 8px 10px 0; border-bottom: 1px solid rgba(28,26,27,.08); }
    .sig-night td { padding: 8px 8px 8px 0; border-bottom: 1px solid rgba(28,26,27,.05); }
    .sig-night td b { font-weight: 500; } .sig-night td small { display: block; color: var(--mute); font: 400 12px var(--sans); }
    .sig-night input, .sig-dl input { width: 100%; max-width: 120px; height: 38px; padding: 0 12px; border-radius: 19px; border: 1.5px solid rgba(28,26,27,.12); background: rgba(255,255,255,.7); font: 400 15px var(--sans); outline: none; }
    .sig-night input:focus, .sig-dl input:focus { border-color: #1C1A1B; }
    .sig-dl { display: flex; align-items: center; gap: 12px; margin-top: 14px; flex-wrap: wrap; }
    .sig-dl label { font: 500 15px var(--sans); } .sig-dl label small { display: block; color: var(--mute); font: 400 12px var(--sans); }
    .sig-dl .b-pill { margin-left: auto; }
    .sig-note { margin: 12px 0 0; color: var(--mute); font: 400 13px/1.4 var(--sans); }
    .sig-note b { color: var(--ink); font-weight: 600; }
    .sig-facts { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; margin: 0; }
    .sig-facts div { padding: 12px 0; border-top: 1px solid rgba(28,26,27,.07); }
    .sig-facts div:nth-child(-n+2) { border-top: 0; }
    .sig-facts dt { color: var(--mute); font: 400 13px var(--sans); } .sig-facts dd { margin: 4px 0 0; font: 300 30px/1.1 var(--display); letter-spacing: -.01em; }
    .sig-facts dd.w { font: 500 15px/1.3 var(--sans); letter-spacing: 0; }
    .sig-tests { list-style: none; margin: 0; padding: 0; } .sig-tests li { display: flex; align-items: baseline; gap: 12px; padding: 11px 0; border-top: 1px solid rgba(28,26,27,.07); }
    .sig-tests li:first-child { border-top: 0; } .sig-tests b { font: 300 30px/1 var(--display); min-width: 54px; } .sig-tests span { font: 500 15px var(--sans); } .sig-tests small { margin-left: auto; color: var(--mute); font: 400 13px var(--sans); }
    .sig-check li { cursor: pointer; }
    .sig-split { grid-template-columns: repeat(4, 1fr); }
    /* the sprint loop: five steps share the row (no fixed 220px), the badge sits in the step's corner so no line runs
       under it, and the canvas is only as tall as the steps, so the four figures follow without a gap */
    .sig-loop .b-canvas { flex: none; min-height: 0; margin: 4px -26px 0; padding: 22px 26px; border-radius: 0; }
    .sig-loop .b-step { flex: 1 1 0; width: auto; min-width: 0; height: auto; flex-direction: column; align-items: flex-start; gap: 10px; padding: 14px; }
    .sig-loop .b-step .b-grow { width: 100%; }
    .sig-loop .b-step small { white-space: normal; }
    .sig-loop .b-now, .sig-loop .b-zz, .sig-loop .b-ok { position: absolute; top: 14px; right: 14px; }
    .sig-loop .b-link { padding: 0 4px; gap: 0; } .sig-loop .b-link > i { display: none; }
    .sig-loop .r5-split { margin-top: 18px; }
    .sig-byday .sig-dl { margin-top: 10px; } .sig-byday .sig-dl input { max-width: 110px; } .sig-byday .sig-dl .b-pill { margin-left: 0; }
  `);

  // the numbers typed tonight, saved with Undo; the other blocks read them back as "typed here"
  function saveNight(ctx, el) {
    const s = st(ctx), old = s.nights[today] ? JSON.parse(JSON.stringify(s.nights[today])) : null, n = { posted: {}, views: {}, downloads: null, at: Date.now() };
    const val = (inp) => { const v = inp.value.trim().replace(/[ ,.]/g, ''); return v === '' || !/^\d+$/.test(v) ? null : +v; };
    el.querySelectorAll('[data-sig-in]').forEach((inp) => { const [kind, id] = inp.dataset.sigIn.split(':'), v = val(inp);
      if (kind === 'downloads') n.downloads = v; else if (v != null) n[kind][id] = v; });
    s.nights[today] = n; ctx.save(); ctx.rerender();
    const t = typed(ctx);
    ctx.toast(`Saved tonight: ${num(t.posted)} posted, ${num(t.views)} views${t.downloads != null ? `, ${num(t.downloads)} downloads` : ''}.`,
      [{ label: 'Undo', run: () => { if (old) s.nights[today] = old; else delete s.nights[today]; ctx.save(); ctx.rerender(); } }]);
  }
  // the Downloads tab's own place to type: one number a day, filed under today next to tonight's other numbers
  function saveDownloads(ctx, el) {
    const s = st(ctx), inp = el.querySelector('[data-sig-dl]'), raw = inp.value.trim().replace(/[ ,.]/g, ''), v = raw === '' || !/^\d+$/.test(raw) ? null : +raw;
    const old = s.nights[today] ? JSON.parse(JSON.stringify(s.nights[today])) : null;
    s.nights[today] = { posted: {}, views: {}, ...(old || {}), downloads: v, at: Date.now() }; ctx.save(); ctx.rerender();
    ctx.toast(v == null ? 'Downloads cleared for today.' : `Saved: ${num(v)} downloads today.`, [{ label: 'Undo', run: () => { if (old) s.nights[today] = old; else delete s.nights[today]; ctx.save(); ctx.rerender(); } }]);
  }

  const blocks = {
    // ---------- Today: did it work ----------
    hero: { title: 'Where Signal stands', shell: 'flush', cls: 'r5-hero', w: 5, h: 6,
      render: () => T.hero({ big: measured ? `${num(measured)} ${measured === 1 ? 'post is' : 'posts are'} measured` : 'No post is measured yet',
        status: downloads == null ? `The ${num(goal)} goal cannot be read yet` : `${num(downloads)} of ${num(goal)} downloads`,
        p: posted ? Math.min(1, measured / posted) : 0, toLabel: 'measuring for', tag: 'FeedMe',
        line: posted ? `${num(posted)} posts went out${postDays.length ? `, the last on ${fmt(postDays[postDays.length - 1])}` : ''}` : 'Nothing posted yet' }) },
    kpis: { title: 'Measured so far', shell: 'bare', w: 7, h: 6,
      render: (ctx) => { const t = typed(ctx);
        return T.kpis([['Posts measured', measured, posted ? measured / posted : 0, '', measured ? 'Vetto learns from every measured post.' : `0 of ${num(posted)} posted pieces have numbers. Vetto only learns from what is measured.`],
          ['Posted', posted, U.made + posted ? posted / (U.made + posted) : 0],
          [downloads == null ? 'Downloads · not typed' : 'Downloads', downloads == null ? '—' : downloads, downloads ? downloads / goal : 0],
          ['Daily target', target, 1],
          ['Typed tonight', t.posted, target ? Math.min(1, t.posted / target) : 0]]); } },

    // ---------- Tonight: the numbers to type ----------
    tonight: { title: 'Numbers to type tonight', sub: () => fmt(today, { weekday: 'long', day: 'numeric', month: 'short' }), w: 7, h: 6,
      render: (ctx) => { const n = night(ctx), v = (o, id) => (o && o[id] != null ? o[id] : '');
        return `<table class="sig-night"><thead><tr><th>Account</th><th>Target</th><th>Posted today</th><th>Views</th></tr></thead><tbody>${ACC.map((a) => `<tr><td><b>${esc(a.name)}</b><small>${esc(a.platform === 'tiktok' ? 'TikTok' : a.platform || '')}</small></td><td>${num(a.daily_target)} a day</td>
          <td><input inputmode="numeric" data-sig-in="posted:${a.id}" value="${esc(v(n.posted, a.id))}" placeholder="0" aria-label="Posted today on ${esc(a.name)}"></td>
          <td><input inputmode="numeric" data-sig-in="views:${a.id}" value="${esc(v(n.views, a.id))}" placeholder="—" aria-label="Views today on ${esc(a.name)}"></td></tr>`).join('')}</tbody></table>
          <form class="sig-dl"><label>Downloads in the FeedMe app<small>All accounts, from the tracked links</small></label><input inputmode="numeric" data-sig-in="downloads" value="${esc(n.downloads ?? '')}" placeholder="—" aria-label="Downloads today">${T.pill('Save tonight', { solid: true, ic: 'keep', attrs: 'type="submit"' })}</form>
          <p class="sig-note">${n.at ? `<b>Saved at ${new Date(n.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.</b> ` : ''}Typed here, on this page only, under ${esc(fmt(today))}. The engine's numbers${isSnap ? '' : ` (its snapshot of ${esc(fmt(asOf))})`} do not change.</p>`; },
      mount: (el, ctx) => { el.querySelector('.sig-dl').onsubmit = (e) => { e.preventDefault(); saveNight(ctx, el); };
        el.querySelectorAll('[data-sig-in]').forEach((i) => (i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveNight(ctx, el); } })); } },
    routine: { title: 'Tonight', shell: 'flush', cls: 'sig-check', w: 5, h: 6,
      render: (ctx) => { const t = typed(ctx), n = t.n, s = st(ctx);
        const allPosted = ACC.length && ACC.every((a) => (n.posted[a.id] || 0) >= (a.daily_target || 0)), allViews = ACC.length && ACC.every((a) => n.views[a.id] != null);
        return T.checklist({ title: 'Before you sleep', line: 'Five steps, so tomorrow Vetto can read what worked.',
          items: [[`Post on every account (${num(t.posted)} of ${num(target)})`, allPosted], ['Type the views of each account', allViews], ['Type the downloads from FeedMe', t.downloads != null],
            ['Link each post to its unit', measured > 0 && measured >= posted], ['Say what worked, if anything did', !!s.worked]] }); },
      mount: (el, ctx) => { const lis = el.querySelectorAll('li');
        lis.forEach((li, i) => (li.onclick = () => { if (i < 3) return ctx.go('tonight'); if (i === 3) return ctx.go('funnel');
          const s = st(ctx); s.worked = !s.worked; ctx.save(); ctx.rerender(); ctx.toast(s.worked ? 'Noted: something worked tonight. Say which under Learnings.' : 'Unticked.', [{ label: 'Undo', run: () => { s.worked = !s.worked; ctx.save(); ctx.rerender(); } }]); })); } },

    // ---------- Posted ----------
    week: { title: 'Posted', sub: (ctx) => `${(ctx.state.span || 7) === 14 ? 'Two weeks' : 'Seven days'} to ${fmt(asOf)}${isSnap ? '' : ', the snapshot'}`, w: 7, h: 4,
      extra: (ctx) => `<span class="b-seg">${[[7, 'Week'], [14, 'Two weeks']].map(([n, l]) => `<button data-sig-span="${n}" class="${(ctx.state.span || 7) === n ? 'on' : ''}">${l}</button>`).join('')}</span>`,
      render: (ctx) => { const span = ctx.state.span || 7, days = perDay(span), tot = days.reduce((a, d) => a + d[1], 0), on = days.filter((d) => d[1]).length;
        const note = !tot ? `<b>Nothing posted in these ${span} days.</b> <span>The targets ask for ${num(target)} a day.</span>`
          : on === 1 ? `<b>${num(tot)} posted, all on ${fmt(days.find((d) => d[1])[0], { weekday: 'long' })}.</b> <span>The targets ask for ${num(target)} a day, ${num(target * span)} in ${span} days.</span>`
          : `<b>${num(tot)} posted on ${on} of ${span} days.</b> <span>The targets ask for ${num(target * span)}.</span>`;
        return `<div class="sig-week ${span === 14 ? 'two' : ''}">${days.map(([d, n], i) => `<div class="${n ? 'on' : ''} ${d === asOf ? 'today' : ''}"><i style="--i:${i}">${n || ''}</i><span>${span === 14 ? dt(d).getDate() : fmt(d, { weekday: 'short' })}</span></div>`).join('')}</div><p class="b-note">${note}</p>`; },
      mount: (el, ctx) => el.querySelectorAll('[data-sig-span]').forEach((b) => (b.onclick = () => { ctx.state.span = +b.dataset.sigSpan; ctx.save(); ctx.rerender(); })) },
    targets: { title: 'Against the daily target', sub: (ctx) => `${fmt(today, { weekday: 'short', day: 'numeric', month: 'short' })} · ${typed(ctx).any ? 'as typed tonight' : 'nothing typed yet'}`, w: 5, h: 4,
      render: (ctx) => { const n = night(ctx);
        return bullet(ACC.map((a) => [a.name, n.posted[a.id] || 0, a.daily_target || 0]))
          + `<p class="sig-note">The snapshot counts ${num(posted)} posts in all but does not say which account they went out on.</p>`; } },

    // ---------- Numbers ----------
    funnel: { title: 'From posted to learned', sub: 'Where it stops', w: 5, h: 5,
      render: () => funnel([['Posted', posted], ['Measured', measured], ['With a result', TB.piece_results || 0]])
        + `<p class="sig-note">${measured ? `<b>${num(TB.piece_results || 0)} pieces</b> have a result linked.` : `<b>It stops at measuring.</b> ${num(TB.metric_snapshots || 0)} metric snapshots in the engine.`}</p>` },
    engine: { title: 'What the engine holds', sub: 'Counted, not typed here', w: 3, h: 5,
      render: () => `<ul class="sig-tests">${[[TB.metric_snapshots, 'Metric snapshots'], [TB.daily_downloads, 'Days of downloads'], [TB.account_days, 'Account days'], [TB.manual_posts, 'Posts typed by hand']]
        .map(([n, l]) => `<li>${count(n || 0)}<span>${esc(l)}</span></li>`).join('')}</ul>` },
    nights: { title: 'Typed here, night by night', sub: 'Posted, views and downloads as the team typed them', w: 4, h: 5,
      render: (ctx) => { const rows = Object.entries(st(ctx).nights).filter(([, n]) => n && n.at).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 5);
        const sum = (o) => Object.values(o || {}).reduce((a, v) => a + (+v || 0), 0);
        return rows.length ? `<ul class="sig-tests">${rows.map(([d, n]) => `<li>${count(sum(n.posted))}<span>${esc(fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><small>${num(sum(n.views))} views · ${typeof n.downloads === 'number' ? `${num(n.downloads)} downloads` : 'downloads not typed'}</small></li>`).join('')}</ul>`
          + '<p class="sig-note">Typed on this page, not yet in the engine.</p>'
          : T.empty({ bold: 'No night typed yet.', line: 'Zero nights on this page. The first one starts tonight.', action: 'Type tonight', attrs: 'data-sig-go="tonight"' }); },
      mount: (el, ctx) => el.querySelectorAll('[data-sig-go]').forEach((b) => (b.onclick = () => ctx.go(b.dataset.sigGo))) },

    // ---------- Downloads ----------
    gauge: { title: 'Downloads', sub: () => `Toward ${num(goal)} by ${fmt(goalDay)}`, w: 5, h: 5,
      render: () => (downloads == null ? gaugeUnknown('Not typed into the engine yet') : CH.gauge(downloads, goal, { label: `of ${num(goal)}` })) },
    pace: { title: 'The goal', sub: 'Read honestly', w: 4, h: 5,
      render: (ctx) => { const t = typed(ctx), togo = downloads == null ? null : Math.max(0, goal - downloads);
        const pace = togo == null ? 'Unknown until downloads are typed' : daysLeft > 0 ? `${num(Math.ceil(togo / daysLeft))} a day` : togo ? 'The goal day has come' : 'Reached';
        return `<dl class="sig-facts"><div><dt>Goal</dt><dd>${count(goal)}</dd></div><div><dt>To go</dt><dd>${togo == null ? '—' : count(togo)}</dd></div>
          <div><dt>Goal day</dt><dd>${esc(fmt(goalDay))}</dd></div><div><dt>Days left at the snapshot</dt><dd>${count(Math.max(0, daysLeft))}</dd></div>
          <div style="grid-column:span 2"><dt>Pace needed</dt><dd class="w">${esc(pace)}</dd></div></dl>
          <p class="sig-note">Snapshot of ${esc(fmt(asOf))}.${t.downloads != null ? ` <b>${num(t.downloads)} downloads typed here tonight</b>, not yet in the engine.` : ''}</p>`; } },
    byday: { title: 'Downloads by day', sub: () => `${num(TB.daily_downloads || 0)} days in the engine`, cls: 'sig-byday', w: 3, h: 5,
      render: (ctx) => { const t = typed(ctx);
        return (TB.daily_downloads ? CH.spark([], { value: TB.daily_downloads, line: 'days with downloads' }) : `<p class="b-empty"><b>Zero days recorded.</b> <span>One number a day, from FeedMe’s tracked links.</span></p>`)
          + `<form class="sig-dl"><label>${esc(fmt(today, { weekday: 'short', day: 'numeric', month: 'short' }))}<small>Downloads today</small></label><input inputmode="numeric" data-sig-dl value="${esc(t.downloads ?? '')}" placeholder="—" aria-label="Downloads today">${T.pill('Save', { solid: true, ic: 'keep', attrs: 'type="submit"' })}</form>`
          + `<p class="sig-note">${t.downloads != null ? `<b>${num(t.downloads)} typed here today</b>, not yet in the engine.` : 'Typed here, on this page only.'}</p>`; },
      mount: (el, ctx) => { el.querySelector('.sig-dl').onsubmit = (e) => { e.preventDefault(); saveDownloads(ctx, el); }; } },

    // ---------- Sprints ----------
    loop: { title: 'The sprint loop', sub: 'Every three days', cls: 'sig-loop', w: 12, h: 4,
      render: () => T.flow(LOOP.map(([g, t, s], i) => [g, t, i === 0 && !measured ? 'Waits: 0 measured' : s, i === 0 ? 'now' : 'sleep']))
        + `<div class="r5-split sig-split">${[['Sprints', TB.sprints || 0], ['Test rules', TB.test_rules || 0], ['Skill tests', TB.skill_tests || 0], ['Votes on test items', TB.skill_test_votes || 0]].map(([l, v]) => `<div><small>${esc(l)}</small>${count(v)}</div>`).join('')}</div>`
        + `<p class="sig-note">${loopFrom ? `From the brain: “${esc(loopFrom.section)}”, still a proposal in Core. ` : ''}Counts from the engine; ${num(TB.skill_test_items || 0)} test items in all.</p>` },

    // ---------- Learnings ----------
    noticed: { title: 'Vetto noticed', head: false, w: 4, h: 5,
      render: () => { const text = !posted ? 'Nothing is posted yet, so there is nothing to read.'
          : postDays.length === 1 ? `All ${num(posted)} posts went out on one day, ${fmt(postDays[0])}. Spread them across days to read what worked.`
          : `${num(posted)} posts went out on ${num(postDays.length)} days. ${measured ? `${num(measured)} have numbers.` : 'None has numbers yet.'}`;
        return T.insight({ glyph: 'measure', title: 'Vetto noticed', small: 'From the posting days', text, split: [['Posted', posted], ['Measured', measured], ['Worked', TB.content_worked || 0]] }); } },
    worked: { title: 'What worked', sub: 'Posted pieces with a result', w: 4, h: 5,
      render: () => T.ring(posted ? (TB.piece_results || 0) / posted : 0, { line: TB.piece_results ? `${num(TB.piece_results)} of ${num(posted)} posted pieces have a result.` : `None of the ${num(posted)} posted pieces has a result yet. Marking one “it worked” starts a campaign in Stage.`,
        center: TB.content_worked || 0, centerSmall: 'marked “it worked”' }) },
    precedents: { title: 'Precedents', head: false, w: 4, h: 5,
      render: () => T.insight({ glyph: 'keep', title: 'Precedents', small: 'Not rules: what a test showed once', text: `${num(TB.precedents || 0)} precedents hold ${num(TB.precedent_evidence || 0)} pieces of evidence. ${TB.piece_results ? '' : 'None of them comes from a measured post yet.'}`,
        split: [['Precedents', TB.precedents || 0], ['Evidence', TB.precedent_evidence || 0], ['From posts', TB.piece_results || 0]] }) },
  };

  // paid ads: only when they are on (never today), from the snapshot's own numbers
  if (PAID) blocks.paid = { title: 'Paid ads', sub: 'Boosted posts', w: 12, h: 4,
    render: () => T.table({ cols: ['Ad', 'Spend', 'Views', 'Follows'], rows: (D.paid.ads || []).map((a) => [a.name, a.spend ?? '—', a.views ?? '—', a.follows ?? '—']) }) };

  R16.space('signal', {
    line: 'Stop counting posts. Start counting ideas.',
    fact: () => (measured ? `${num(measured)} of ${num(posted)} posted pieces are measured.` : `0 of ${num(posted)} posted pieces are measured, so the ${num(goal)} goal cannot be read.`),
    // the real app's Signal tabs (engine/lib/html.js, 2 Nov): Posted, Numbers, Downloads (+ Paid ads when on); Sprints and Learnings left the tabs and stay on Overview
    // Posted = what went out; Numbers = tonight's numbers in one go plus what is measured; Downloads = one number a day
    tabs: [['Posted', ['week', 'targets']], ['Numbers', ['hero', 'kpis', 'tonight', 'routine', 'funnel', 'engine', 'nights']], ['Downloads', ['gauge', 'pace', 'byday']],
      ...(PAID ? [['Paid ads', ['paid']]] : [])],
    sections: [
      { id: 'today', title: 'Today', line: 'Did it work? Only measured posts can say.', blocks: ['hero', 'kpis'] },
      { id: 'tonight', title: 'Tonight', line: 'Type the numbers before you sleep. Tomorrow Vetto reads them.', blocks: ['tonight', 'routine'] },
      { id: 'posted', title: 'Posted', line: 'What went out, against what each account aims for.', blocks: ['week', 'targets'] },
      { id: 'numbers', title: 'Numbers', line: 'Where the measuring stops, and what the engine holds.', blocks: ['funnel', 'engine', 'nights'] },
      { id: 'downloads', title: 'Downloads', line: `${num(goal)} by ${fmt(goalDay)}, read as it is.`, blocks: ['gauge', 'pace', 'byday'] },
      { id: 'sprints', title: 'Sprints', line: 'Analyse, adapt, change, create, scale.', blocks: ['loop'] },
      { id: 'learnings', title: 'Learnings', line: 'What a measured post taught us. Precedents, not rules.', blocks: ['noticed', 'worked', 'precedents'] },
      ...(PAID ? [{ id: 'paid', title: 'Paid ads', line: 'Money only on winners.', blocks: ['paid'] }] : []),
    ],
    figures: () => [['Posts measured', measured, `of ${num(posted)} posted`], ['Downloads', downloads == null ? '—' : downloads, `${downloads == null ? 'not typed yet · ' : ''}goal ${num(goal)} by ${fmt(goalDay)}`],
      ['Daily target', target, `${num(ACC.length)} accounts`], ['Metric snapshots', TB.metric_snapshots || 0, 'in the engine']],
    status: (ctx) => { const t = typed(ctx);
      return [['idle', measured ? `${num(measured)} posts measured` : `0 of ${num(posted)} posts measured`],
        ['searching', t.any ? `Reading tonight: ${num(t.posted)} posted, ${num(t.views)} views` : `Waiting for tonight's numbers on ${num(ACC.length)} accounts`],
        ['speaking', downloads == null ? `The ${num(goal)} goal cannot be read without downloads` : `${num(Math.max(0, goal - downloads))} downloads to go`]]; },
    suggest: ['What do I type tonight?', 'Are we on track for 1,500?', 'What worked?'],
    ask: [[/tonight|type|number|enter/i, 'Tonight’s numbers', 'Posted, views per account, and the downloads from FeedMe.', { label: 'Type them', block: 'tonight' }],
      [/1,?500|goal|download|track/i, 'The goal', downloads == null ? 'Downloads are not typed yet, so the goal cannot be read.' : `${num(downloads)} of ${num(goal)}.`, { label: 'Open Downloads', tab: 'Downloads' }],
      [/work|learn|winner/i, 'What worked', 'Nothing is marked as worked yet. A measured post comes first.', { label: 'Open Learnings', tab: 'Learnings' }],
      [/post|account|target/i, 'Posted', `${num(posted)} posts against ${num(target)} a day.`, { label: 'Show it', block: 'week' }],
      [/sprint|loop|test/i, 'Sprints', 'Every three days: analyse, adapt, change, create, scale.', { label: 'Open Sprints', tab: 'Sprints' }]],
    blocks,
  });
})();
