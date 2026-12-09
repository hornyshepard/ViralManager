// Signal, round 16 (2 Nov 2026): did it work. Posts measured (an honest zero today), the numbers to type tonight, what
// went out against each account's daily target, downloads toward the brand's own goal (none until the team sets one
// here, 25 Nov 2026: never another brand's number). Sprints and Learnings left on 2 Nov.
// The measuring loop (3 Nov 2026): what the team types here goes into the engine (POST /signal/numbers.json: the day's
// downloads, each account's followers and vouchers), never only into this browser. "What came back" reads the week from
// lib/measure.js, the worst row first; Links shows the taps on the tracked links (lib/links.js).
// Data: VETTO_DATA from GET /r16/data.json. Nothing is invented: a zero is said as zero, an unknown as unknown.
(() => {
  const { D, FULL, T, CH, esc, num, count, svg } = R16;
  const BN = (D.brand && D.brand.name) || '';
  const M = D.metrics || {}, U = D.units || {}, TB = D.tables || {}, ACC = D.accounts || [];
  const posted = U.posted || 0, measured = M.postsMeasured || 0;
  // the brand's own goal (lib/downloads.js goalOf): null until the team sets one in the goal block below
  const goal = M.goal > 0 ? M.goal : null, HAS = goal != null;
  const downloads = typeof M.downloads === 'number' ? M.downloads : null; // null: nobody has typed them into the engine
  // what the goal counts (lib/goal-metrics.js; an older snapshot without it counts downloads) and where it stands:
  // prog null = nothing has come in yet. Downloads keep their own tab; any other goal gets a Goal tab.
  const GM = M.goalMetric || 'downloads', IS_DL = GM === 'downloads', OWN = GM === 'custom', UNIT = M.goalUnit || 'downloads';
  const prog = !HAS ? null : 'progress' in M ? (typeof M.progress === 'number' ? M.progress : null) : downloads;
  const GMS = D.goalMetrics || [{ key: 'downloads', label: 'Downloads', unit: 'downloads', from: '' }];
  const howOf = (k) => (GMS.find((m) => m.key === k) || {}).from || '', GTAB = IS_DL ? 'Downloads' : 'Goal';
  // what the team types is filed under the day it is typed on; the snapshot (asOf) only says what the engine held
  const today = new Date().toLocaleDateString('en-CA'), asOf = D.asOf || today, isSnap = today === asOf;
  const goalDay = HAS ? M.goalDay : null;
  const DAY = 864e5, dt = (s) => new Date(s + 'T12:00:00');
  const fmt = (s, o = { day: 'numeric', month: 'short' }) => dt(s).toLocaleDateString('en-GB', o);
  const daysLeft = HAS ? Math.round((dt(goalDay) - dt(asOf)) / DAY) : 0;
  const monthEnd = (s) => { const d = dt(s); return new Date(d.getFullYear(), d.getMonth() + 1, 0).toLocaleDateString('en-CA'); };
  const target = ACC.reduce((a, x) => a + (x.daily_target || 0), 0);
  const postDays = [...new Set(D.postedOn || [])].sort();
  // paid ads show only when the snapshot says they are on (it does not today)
  const PAID = !!(D.paid && D.paid.on);
  // Downloads and Links only for a brand whose kit counts them (capabilities, lib/r16-data.js); an older snapshot without
  // capabilities keeps both
  const CAP = (D.brand && D.brand.capabilities) || {}, DL = CAP.downloads !== false, LINKS = CAP.tracked_links !== false, VOUCH = CAP.vouchers !== false;
  // tonight as the engine holds it, what came back this week, the tracked links
  const TN = D.tonight || { day: today, downloads: null, accounts: {}, posted: {} };
  // what tonight asks for the goal (the audit of 8 Dec 2026): the brand's own goal metric, never downloads by default. A
  // downloads goal (or, with no goal, a brand that counts downloads) asks the day's downloads; another daily goal asks
  // its own count of the day; a goal of the brand's own asks its total so far; a goal Vetto reads by itself asks nothing.
  const ASK = HAS ? (IS_DL ? 'downloads' : OWN ? 'total' : M.goalDaily ? 'daily' : null) : CAP.downloads === true ? 'downloads' : null;
  const ASKS = { downloads: 'Type the downloads from App Store Connect', daily: `Type the ${UNIT} of today`, total: `Type ${UNIT} so far` };
  TN.accounts ||= {}; TN.posted ||= {};
  const MS = D.measure || { rows: [], red: 0, first: null }, LK = D.links || { count: 0, clicks7: 0, byDay: [], rows: [] };
  const DLD = D.downloadDays || [];

  // ---------- tonight: as the engine holds it (posts marked as posted, the numbers typed here or on Numbers) ----------
  // ctx.state keeps only this page's own choices: the week's span and "something worked tonight"
  const st = (ctx) => ctx.state;
  const typed = () => { const posted = Object.values(TN.posted).reduce((a, v) => a + (+v || 0), 0);
    return { posted, downloads: typeof TN.downloads === 'number' ? TN.downloads : null, any: TN.downloads != null || Object.keys(TN.accounts).length > 0 }; };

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
    .sig-night input, .sig-dl input, .sig-dl select { width: 100%; max-width: 120px; height: 38px; padding: 0 12px; border-radius: 19px; border: 1.5px solid rgba(28,26,27,.12); background: rgba(255,255,255,.7); font: 400 15px var(--sans); outline: none; }
    .sig-night input:focus, .sig-dl input:focus, .sig-dl select:focus { border-color: #1C1A1B; }
    .sig-dl { display: flex; align-items: center; gap: 12px; margin-top: 14px; flex-wrap: wrap; }
    .sig-dl label { font: 500 15px var(--sans); } .sig-dl label small { display: block; color: var(--mute); font: 400 12px var(--sans); }
    .sig-dl .b-pill { margin-left: auto; }
    .sig-goal input[type=date] { max-width: none; width: auto; }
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
    .sig-back td:first-child b { display: block; } .sig-back td small { display: block; color: var(--mute); font: 400 12px var(--sans); }
    .sig-back td:last-child { text-align: right; white-space: nowrap; }
    .sig-byday .sig-dl { margin-top: 10px; } .sig-byday .sig-dl input { max-width: 110px; } .sig-byday .sig-dl .b-pill { margin-left: 0; }
  `);

  // tonight's numbers go into the engine (lib/downloads.js, lib/account-numbers.js); an empty field keeps what was there
  const val = (inp) => { const v = inp.value.trim().replace(/[ ,.]/g, ''); return v === '' || !/^\d+$/.test(v) ? null : +v; };
  async function send(ctx, body, apply, said) {
    try {
      const r = await fetch('/signal/numbers.json', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ day: TN.day, ...body }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Not saved. Try again.');
      apply(); ctx.rerender(); ctx.toast(said);
    } catch (e) { ctx.toast(e.message || 'Not saved. Try again.'); }
  }
  function saveNight(ctx, el) {
    const accounts = {}; let downloads = null, own = null, daily = null;
    el.querySelectorAll('[data-sig-in]').forEach((inp) => { const [kind, id] = inp.dataset.sigIn.split(':'), v = val(inp);
      if (kind === 'downloads') downloads = v; else if (kind === 'goal') own = v; else if (kind === 'daily') daily = v; else if (v != null) (accounts[id] ||= {})[kind] = v; });
    if (downloads == null && own == null && daily == null && !Object.keys(accounts).length) return ctx.toast('Nothing to save: type at least one number.');
    const note = (el.querySelector('[data-sig-note]')?.value || '').trim();
    send(ctx, { downloads: downloads ?? '', ...(own != null ? { goal: own } : {}), ...(daily != null ? { daily } : {}), ...(note && (own != null || daily != null) ? { note } : {}), accounts }, () => { if (downloads != null) TN.downloads = downloads; if (own != null) TN.goal = own; if (daily != null) TN.daily = daily; for (const [id, v] of Object.entries(accounts)) TN.accounts[id] = { ...(TN.accounts[id] || {}), ...v }; },
      `Saved in Vetto for ${fmt(TN.day)}: ${Object.keys(accounts).length} ${Object.keys(accounts).length === 1 ? 'account' : 'accounts'}${downloads != null ? `, ${num(downloads)} downloads` : ''}${daily != null ? `, ${num(daily)} ${UNIT}` : ''}${own != null ? `, ${num(own)} ${UNIT} so far` : ''}.`);
  }
  // the Downloads tab's own place to type: the day's downloads, straight into the engine
  function saveDownloads(ctx, el) {
    const v = val(el.querySelector('[data-sig-dl]'));
    if (v == null) return ctx.toast('Type the downloads of today (0 if there were none).');
    send(ctx, { downloads: v }, () => { TN.downloads = v; }, `Saved in Vetto: ${num(v)} downloads on ${fmt(TN.day)}.`);
  }
  // the brand's goal, into the brand's own kit (POST /signal/goal.json); every number on the page hangs on it, so the
  // page loads again with it
  async function setGoal(ctx, body, said) {
    try {
      const r = await fetch('/signal/goal.json', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Not saved. Try again.');
      ctx.toast(said); setTimeout(() => location.reload(), 700);
    } catch (e) { ctx.toast(e.message || 'Not saved. Try again.'); }
  }
  // what came back this week, worst first: a row per thing that should come back after a post
  const STATE = { red: ['error', 'Needs you'], orange: ['', 'Partly'], none: ['', 'Nothing out'], green: ['done', 'Came back'] };
  const backTable = (rows) => `<table class="b-tbl sig-back"><thead><tr><th>What</th><th>This week</th><th>State</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr>
    <td><b>${esc(r.label)}</b><small>${esc(r.line)}</small></td><td>${esc(r.value)}</td><td><span class="b-st ${STATE[r.state][0]}">${esc(STATE[r.state][1])}</span></td>
    <td>${r.state === 'green' || r.state === 'none' ? '' : `<a class="b-pill" href="${esc(r.href)}">${esc(r.action)}</a>`}</td></tr>`).join('')}</tbody></table>`;

  const blocks = {
    // ---------- Today: did it work ----------
    back: { title: 'What came back', sub: () => `${fmt(MS.from || asOf)} to ${fmt(MS.until || asOf)}`, w: 12, h: 5,
      render: () => (MS.rows.length ? backTable(MS.rows) + `<p class="sig-note">${MS.first ? `<b>Start with: ${esc(MS.first.label.toLowerCase())}.</b> ` : '<b>Everything came back this week.</b> '}Vetto learns only from what comes back after a post.</p>`
        : T.empty({ bold: 'Nothing to read yet.', line: 'The week is read from the posts, the numbers and the links.' })) },
    hero: { title: 'Where Signal stands', shell: 'flush', cls: 'r5-hero', w: 5, h: 6,
      render: () => T.hero({ big: measured ? `${num(measured)} ${measured === 1 ? 'post is' : 'posts are'} measured` : 'No post is measured yet',
        status: !HAS ? 'No goal set yet' : prog == null ? `The ${num(goal)} goal cannot be read yet` : `${num(prog)} of ${num(goal)} ${UNIT}`,
        p: posted ? Math.min(1, measured / posted) : 0, toLabel: 'measuring for', tag: BN,
        line: posted ? `${num(posted)} posts went out${postDays.length ? `, the last on ${fmt(postDays[postDays.length - 1])}` : ''}` : 'Nothing posted yet' }) },
    kpis: { title: 'Measured so far', shell: 'bare', w: 7, h: 6,
      render: (ctx) => { const t = typed(ctx);
        return T.kpis([['Posts measured', measured, posted ? measured / posted : 0, '', measured ? 'Vetto learns from every measured post.' : `0 of ${num(posted)} posted pieces have numbers. Vetto only learns from what is measured.`],
          ['Posted', posted, U.made + posted ? posted / (U.made + posted) : 0],
          ASK === 'downloads' ? [downloads == null ? 'Downloads · not typed' : 'Downloads', downloads == null ? '—' : downloads, downloads && HAS && IS_DL ? downloads / goal : 0]
            : HAS ? [prog == null ? `${M.goalLabel || 'The goal'} · nothing in yet` : M.goalLabel || 'The goal', prog == null ? '—' : prog, prog ? Math.min(1, prog / goal) : 0] : ['Goal', '—', 0, '', 'No goal yet.'],
          ['Daily target', target, 1],
          ['Posted today', t.posted, target ? Math.min(1, t.posted / target) : 0]]); } },

    // ---------- Tonight: the numbers to type ----------
    tonight: { title: 'Numbers to type tonight', sub: () => fmt(today, { weekday: 'long', day: 'numeric', month: 'short' }), w: 7, h: 6,
      render: () => { const v = (id, k) => (TN.accounts[id] && TN.accounts[id][k] != null ? TN.accounts[id][k] : '');
        return `<table class="sig-night"><thead><tr><th>Account</th><th>Posted today</th><th>Followers</th>${VOUCH ? '<th>Vouchers</th>' : ''}</tr></thead><tbody>${ACC.map((a) => `<tr><td><b>${esc(a.name)}</b><small>${esc(a.platform === 'tiktok' ? 'TikTok' : a.platform || '')} · ${num(a.daily_target)} a day</small></td>
          <td>${num(TN.posted[a.id] || 0)}</td>
          <td><input inputmode="numeric" data-sig-in="followers:${a.id}" value="${esc(v(a.id, 'followers'))}" placeholder="—" aria-label="Followers tonight on ${esc(a.name)}"></td>
          ${VOUCH ? `<td><input inputmode="numeric" data-sig-in="vouchers:${a.id}" value="${esc(v(a.id, 'vouchers'))}" placeholder="—" aria-label="Vouchers used today from ${esc(a.name)}"></td>` : ''}</tr>`).join('')}</tbody></table>
          <form class="sig-dl">${ASK === 'downloads' ? `<label>Downloads in the ${esc(BN)} app<small>Today, from App Store Connect</small></label><input inputmode="numeric" data-sig-in="downloads" value="${esc(TN.downloads ?? '')}" placeholder="—" aria-label="Downloads today">` : ''}${ASK === 'daily' ? `<label>${esc(M.goalLabel || 'The goal')} today<small>The day's count</small></label><input inputmode="numeric" data-sig-in="daily" value="${esc(TN.daily ?? '')}" placeholder="—" aria-label="${esc(M.goalLabel || 'The goal')} today"><input type="text" maxlength="120" data-sig-note placeholder="note, e.g. test value" aria-label="A note on this number, for example that it is a test value">` : ''}${ASK === 'total' ? `<label>${esc(M.goalLabel || 'The goal')} so far<small>The total, today</small></label><input inputmode="numeric" data-sig-in="goal" value="${esc(TN.goal ?? '')}" placeholder="—" aria-label="${esc(M.goalLabel || 'The goal')} so far"><input type="text" maxlength="120" data-sig-note placeholder="note, e.g. test value" aria-label="A note on this number, for example that it is a test value">` : ''}${T.pill('Save tonight', { solid: true, ic: 'keep', attrs: 'type="submit"' })}</form>
          <p class="sig-note">Saved in Vetto under ${esc(fmt(TN.day))}. Posted today counts the posts marked as posted; views come from TikTok on their own. Empty keeps what was there.</p>`; },
      mount: (el, ctx) => { el.querySelector('.sig-dl').onsubmit = (e) => { e.preventDefault(); saveNight(ctx, el); };
        el.querySelectorAll('[data-sig-in]').forEach((i) => (i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveNight(ctx, el); } })); } },
    routine: { title: 'Tonight', shell: 'flush', cls: 'sig-check', w: 5, h: 6,
      render: (ctx) => { const t = typed(), s = st(ctx);
        const allPosted = ACC.length && ACC.every((a) => (TN.posted[a.id] || 0) >= (a.daily_target || 0)), allFollowers = ACC.length && ACC.every((a) => TN.accounts[a.id] && TN.accounts[a.id].followers != null);
        const goalTyped = ASK === 'downloads' ? t.downloads != null : ASK === 'daily' ? TN.daily != null : TN.goal != null;
        return T.checklist({ title: 'Before you sleep', line: `${ASK ? 'Five' : 'Four'} steps, so tomorrow Vetto can read what worked.`,
          items: [[`Post on every account (${num(t.posted)} of ${num(target)})`, allPosted], ['Type the followers of each account', allFollowers], ...(ASK ? [[ASKS[ASK], goalTyped]] : []),
            ['Link each post to its unit', measured > 0 && measured >= posted], ['Say what worked, if anything did', !!s.worked]] }); },
      mount: (el, ctx) => { const lis = el.querySelectorAll('li'), typing = ASK ? 3 : 2;
        lis.forEach((li, i) => (li.onclick = () => { if (i < typing) return ctx.go('tonight'); if (i === typing) return ctx.go('funnel');
          const s = st(ctx); s.worked = !s.worked; ctx.save(); ctx.rerender(); ctx.toast(s.worked ? 'Noted: something worked tonight. Say which in the chat.' : 'Unticked.', [{ label: 'Undo', run: () => { s.worked = !s.worked; ctx.save(); ctx.rerender(); } }]); })); } },

    // ---------- Posted ----------
    week: { title: 'Posted', sub: (ctx) => `${(ctx.state.span || 7) === 14 ? 'Two weeks' : 'Seven days'} to ${fmt(asOf)}${isSnap ? '' : ', the snapshot'}`, w: 7, h: 4,
      extra: (ctx) => `<span class="b-seg">${[[7, 'Week'], [14, 'Two weeks']].map(([n, l]) => `<button data-sig-span="${n}" class="${(ctx.state.span || 7) === n ? 'on' : ''}">${l}</button>`).join('')}</span>`,
      render: (ctx) => { const span = ctx.state.span || 7, days = perDay(span), tot = days.reduce((a, d) => a + d[1], 0), on = days.filter((d) => d[1]).length;
        const note = !tot ? `<b>Nothing posted in these ${span} days.</b> <span>The targets ask for ${num(target)} a day.</span>`
          : on === 1 ? `<b>${num(tot)} posted, all on ${fmt(days.find((d) => d[1])[0], { weekday: 'long' })}.</b> <span>The targets ask for ${num(target)} a day, ${num(target * span)} in ${span} days.</span>`
          : `<b>${num(tot)} posted on ${on} of ${span} days.</b> <span>The targets ask for ${num(target * span)}.</span>`;
        return `<div class="sig-week ${span === 14 ? 'two' : ''}">${days.map(([d, n], i) => `<div class="${n ? 'on' : ''} ${d === asOf ? 'today' : ''}"><i style="--i:${i}">${n || ''}</i><span>${span === 14 ? dt(d).getDate() : fmt(d, { weekday: 'short' })}</span></div>`).join('')}</div><p class="b-note">${note}</p>`; },
      mount: (el, ctx) => el.querySelectorAll('[data-sig-span]').forEach((b) => (b.onclick = () => { ctx.state.span = +b.dataset.sigSpan; ctx.save(); ctx.rerender(); })) },
    targets: { title: 'Against the daily target', sub: () => `${fmt(TN.day || today, { weekday: 'short', day: 'numeric', month: 'short' })} · posts marked as posted`, w: 5, h: 4,
      render: () => bullet(ACC.map((a) => [a.name, TN.posted[a.id] || 0, a.daily_target || 0]))
        + `<p class="sig-note">A post counts here once it is marked as posted on its account.</p>` },

    // ---------- Numbers ----------
    funnel: { title: 'From posted to learned', sub: 'Where it stops', w: 5, h: 5,
      render: () => funnel([['Posted', posted], ['Measured', measured], ['With a result', TB.piece_results || 0]])
        + `<p class="sig-note">${measured ? `<b>${num(TB.piece_results || 0)} pieces</b> have a result linked.` : `<b>It stops at measuring.</b> ${num(TB.metric_snapshots || 0)} metric snapshots in the engine.`}</p>` },
    engine: { title: 'What the engine holds', sub: 'Counted, not typed here', w: 3, h: 5,
      render: () => `<ul class="sig-tests">${[[TB.metric_snapshots, 'Metric snapshots'], [TB.daily_downloads, 'Days of downloads'], [TB.account_days, 'Account days'], [TB.manual_posts, 'Posts typed by hand']]
        .map(([n, l]) => `<li>${count(n || 0)}<span>${esc(l)}</span></li>`).join('')}</ul>` },
    nights: { title: 'Downloads, day by day', sub: 'The last days typed into Vetto', w: 4, h: 5,
      render: () => { const rows = DLD.slice(-5).reverse();
        return rows.length ? `<ul class="sig-tests">${rows.map(([d, n]) => `<li>${count(n)}<span>${esc(fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><small>downloads</small></li>`).join('')}</ul>`
          + '<p class="sig-note">From App Store Connect, one number a day.</p>'
          : T.empty({ bold: 'No day typed yet.', line: 'Zero days in Vetto. The first one starts tonight.', action: 'Type tonight', attrs: 'data-sig-go="tonight"' }); },
      mount: (el, ctx) => el.querySelectorAll('[data-sig-go]').forEach((b) => (b.onclick = () => ctx.go(b.dataset.sigGo))) },

    // ---------- Downloads ----------
    gauge: { title: IS_DL ? 'Downloads' : M.goalLabel || 'The goal', sub: () => `Toward ${num(goal)} by ${fmt(goalDay)}`, w: 5, h: 5,
      render: () => (prog == null ? gaugeUnknown(IS_DL || OWN || M.goalDaily ? 'Not typed into the engine yet' : 'Nothing read yet') : CH.gauge(prog, goal, { label: `of ${num(goal)}` })) },
    pace: { title: 'The goal', sub: 'Read honestly', w: 4, h: 5,
      render: () => { const t = typed(), togo = prog == null ? null : Math.max(0, goal - prog);
        const pace = togo == null ? (IS_DL ? 'Unknown until downloads are typed' : `Unknown until ${UNIT} come in`) : daysLeft > 0 ? `${num(Math.ceil(togo / daysLeft))} a day` : togo ? 'The goal day has come' : 'Reached';
        return `<dl class="sig-facts"><div><dt>Goal</dt><dd>${count(goal)}</dd></div><div><dt>To go</dt><dd>${togo == null ? '—' : count(togo)}</dd></div>
          <div><dt>Goal day</dt><dd>${esc(fmt(goalDay))}</dd></div><div><dt>Days left at the snapshot</dt><dd>${count(Math.max(0, daysLeft))}</dd></div>
          <div style="grid-column:span 2"><dt>Pace needed</dt><dd class="w">${esc(pace)}</dd></div></dl>
          <p class="sig-note">As of ${esc(fmt(asOf))}.${t.downloads != null ? ` <b>${num(t.downloads)} downloads today.</b>` : ''}</p>`; } },
    byday: { title: 'Downloads by day', sub: () => `${num(TB.daily_downloads || 0)} days in Vetto`, cls: 'sig-byday', w: 3, h: 5,
      render: () => { const t = typed();
        return (TB.daily_downloads ? '' : `<p class="b-empty"><b>Zero days recorded.</b> <span>One number a day, from App Store Connect.</span></p>`)
          + `<form class="sig-dl"><label>${esc(fmt(TN.day || today, { weekday: 'short', day: 'numeric', month: 'short' }))}<small>Downloads today</small></label><input inputmode="numeric" data-sig-dl value="${esc(t.downloads ?? '')}" placeholder="—" aria-label="Downloads today">${T.pill('Save', { solid: true, ic: 'keep', attrs: 'type="submit"' })}</form>`
          + `<p class="sig-note">${t.downloads != null ? `<b>${num(t.downloads)} today</b>, saved in Vetto.` : 'Saved in Vetto, under today.'} <a href="/downloads">All days</a></p>`; },
      mount: (el, ctx) => { el.querySelector('.sig-dl').onsubmit = (e) => { e.preventDefault(); saveDownloads(ctx, el); }; } },

    // ---------- the goal: each brand sets its own (what it counts, a number and a last day), or has none ----------
    // what it counts: a number Vetto reads (D.goalMetrics, lib/goal-metrics.js) or the brand's own, named and typed
    goalset: { title: HAS ? 'Change the goal' : 'Set the goal', sub: () => (HAS ? `${num(goal)} ${UNIT} from ${fmt(M.goalFrom || asOf)} to ${fmt(goalDay)}` : `${BN} has none yet`), w: 7, h: 4,
      render: () => { const pick = HAS ? GM : 'downloads', unitOf = (k) => (k === 'custom' ? 'your number' : (GMS.find((m) => m.key === k) || {}).unit || '');
        return `<p class="sig-note">${HAS ? `Counted from ${esc(fmt(M.goalFrom || asOf))}. A new number or day replaces this one.` : 'Each brand has its own goal: what it counts, how many, and by which day. It is counted from today.'}</p>
        <form class="sig-dl sig-goal"><label>What it counts<small>Read by Vetto, or your own</small></label><select data-sig-goal="metric" aria-label="What the goal counts">${GMS.map((m) => `<option value="${esc(m.key)}"${m.key === pick ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
          <label data-sig-own${pick === 'custom' ? '' : ' hidden'}>Its name<small>Such as newsletter sign-ups</small></label><input data-sig-goal="name" data-sig-own${pick === 'custom' ? '' : ' hidden'} maxlength="60" value="${OWN ? esc(M.goalLabel || '') : ''}" placeholder="—" aria-label="What your goal counts">
          <label>How many<small data-sig-unit>${esc(unitOf(pick))}</small></label><input inputmode="numeric" data-sig-goal="value" value="${HAS ? esc(goal) : ''}" placeholder="—" aria-label="How many">
          <label>Last day<small>Counted too</small></label><input type="date" data-sig-goal="until" min="${esc(today)}" value="${esc(goalDay && goalDay >= today ? goalDay : monthEnd(today))}" aria-label="The last day of the goal">
          ${T.pill(HAS ? 'Save the goal' : 'Set the goal', { solid: true, ic: 'keep', attrs: 'type="submit"' })}</form>
        <p class="sig-note" data-sig-how>${esc(howOf(pick) ? `How it is counted: ${howOf(pick)}.` : '')}</p>
        ${HAS ? `<div class="b-empty-act">${T.pill('Remove the goal', { attrs: 'type="button" data-sig-goal-clear' })}</div>` : ''}`; },
      mount: (el, ctx) => {
        const f = el.querySelector('.sig-goal'), pickEl = f.querySelector('[data-sig-goal="metric"]');
        const show = () => { const k = pickEl.value, m = GMS.find((x) => x.key === k) || {};
          f.querySelectorAll('[data-sig-own]').forEach((x) => (x.hidden = k !== 'custom'));
          f.querySelector('[data-sig-unit]').textContent = k === 'custom' ? 'your number' : m.unit || '';
          el.querySelector('[data-sig-how]').textContent = m.from ? `How it is counted: ${m.from}.` : ''; };
        pickEl.onchange = show;
        f.onsubmit = (e) => { e.preventDefault();
          const metric = pickEl.value, name = f.querySelector('[data-sig-goal="name"]').value.trim();
          const v = val(f.querySelector('[data-sig-goal="value"]')), until = f.querySelector('[data-sig-goal="until"]').value;
          if (metric === 'custom' && name.length < 2) return ctx.toast('Name what the goal counts, such as newsletter sign-ups.');
          if (!v) return ctx.toast('Type the goal as a whole number above 0.');
          if (!until) return ctx.toast('Pick the last day of the goal.');
          const unit = metric === 'custom' ? name.toLowerCase() : (GMS.find((x) => x.key === metric) || {}).unit || '';
          setGoal(ctx, { metric, ...(metric === 'custom' ? { name } : {}), value: v, until }, `Goal saved for ${BN}: ${num(v)} ${unit} by ${fmt(until)}.`); };
        const c = el.querySelector('[data-sig-goal-clear]'); if (c) c.onclick = () => setGoal(ctx, { clear: true }, `${BN} has no goal now.`); } },

    // ---------- Links: the taps on the tracked links (lib/links.js) ----------
    taps: { title: 'Taps on the tracked links', sub: 'People only, the last 14 days', w: 7, h: 5,
      render: () => { const days = LK.byDay || [], tot = days.reduce((a, d) => a + d[1], 0);
        if (!LK.count) return T.empty({ bold: 'No tracked link yet.', line: 'One link per account bio and per ad, so a tap and a download name where they came from.', action: 'Make the links', attrs: 'data-sig-href="/links"' });
        return `<div class="sig-week two">${days.map(([d, n], i) => `<div class="${n ? 'on' : ''} ${d === today ? 'today' : ''}"><i style="--i:${i}">${n || ''}</i><span>${dt(d).getDate()}</span></div>`).join('')}</div>`
          + `<p class="b-note">${tot ? `<b>${num(tot)} ${tot === 1 ? 'tap' : 'taps'} in 14 days</b> <span>on ${num(LK.count)} ${LK.count === 1 ? 'link' : 'links'}.</span>` : `<b>No tap in 14 days.</b> <span>Are the links in the bios and the ads?</span>`}</p>`; },
      mount: (el) => el.querySelectorAll('[data-sig-href]').forEach((b) => (b.onclick = () => (location.href = b.dataset.sigHref))) },
    linkrows: { title: 'Per link', sub: 'Taps this week, downloads from App Store Connect', w: 5, h: 5,
      render: () => (LK.rows.length ? T.table({ cols: ['Link', 'Taps', 'Downloads'], rows: LK.rows.map((l) => [l.code, num(l.clicks7), l.downloads == null ? '—' : num(l.downloads)]) })
        + '<p class="sig-note"><a href="/links">All links</a> · the addresses to paste, and the downloads per link.</p>'
        : T.empty({ bold: 'Zero links.', line: 'Make them on Links.', action: 'Open Links', attrs: 'data-sig-href="/links"' })),
      mount: (el) => el.querySelectorAll('[data-sig-href]').forEach((b) => (b.onclick = () => (location.href = b.dataset.sigHref))) },
  };

  // paid ads: only when they are on (never today), from the snapshot's own numbers
  if (PAID) blocks.paid = { title: 'Paid ads', sub: 'Boosted posts', w: 12, h: 4,
    render: () => T.table({ cols: ['Ad', 'Spend', 'Views', 'Follows'], rows: (D.paid.ads || []).map((a) => [a.name, a.spend ?? '—', a.views ?? '—', a.follows ?? '—']) }) };

  R16.space('signal', {
    line: 'Stop counting posts. Start counting ideas.',
    fact: () => (measured ? `${num(measured)} of ${num(posted)} posted pieces are measured.` : HAS ? `0 of ${num(posted)} posted pieces are measured, so the ${num(goal)} goal cannot be read.` : `0 of ${num(posted)} posted pieces are measured. ${BN} has no goal yet.`),
    // the real app's Signal tabs (engine/lib/html.js, 2 Nov): Posted, Numbers, Downloads (+ Paid ads when on); Sprints and Learnings are gone from Signal (Dumitru dropped sprints, 2 Nov)
    // Posted = what went out; Numbers = tonight's numbers in one go plus what is measured; Downloads = one number a day
    // with no goal the goal block stands next to the hero, and in place of the gauge on Downloads; a goal that is not
    // downloads has a Goal tab of its own, and Downloads keeps only the days
    tabs: [['Posted', ['week', 'targets']], ['Numbers', ['back', 'hero', ...(HAS ? [] : ['goalset']), 'kpis', 'tonight', 'routine', 'funnel', 'engine', 'nights']],
      ...(HAS && !IS_DL ? [['Goal', ['gauge', 'pace', 'goalset']]] : []),
      ...(DL ? [['Downloads', HAS && IS_DL ? ['gauge', 'pace', 'byday', 'goalset'] : HAS ? ['byday'] : ['goalset', 'byday']]] : []),
      ...(LINKS ? [['Links', ['taps', 'linkrows']]] : []), ...(PAID ? [['Paid ads', ['paid']]] : [])],
    sections: [
      { id: 'today', title: 'Today', line: 'Did it work? Only what comes back can say.', blocks: ['back', 'hero', ...(HAS ? [] : ['goalset']), 'kpis'] },
      { id: 'tonight', title: 'Tonight', line: 'Type the numbers before you sleep. Tomorrow Vetto reads them.', blocks: ['tonight', 'routine'] },
      { id: 'posted', title: 'Posted', line: 'What went out, against what each account aims for.', blocks: ['week', 'targets'] },
      { id: 'numbers', title: 'Numbers', line: 'Where the measuring stops, and what the engine holds.', blocks: ['funnel', 'engine', 'nights'] },
      ...(HAS && !IS_DL ? [{ id: 'goal', title: 'The goal', line: `${num(goal)} ${UNIT} by ${fmt(goalDay)}, read as it is.`, blocks: ['gauge', 'pace', 'goalset'] }] : []),
      ...(DL ? [{ id: 'downloads', title: 'Downloads', line: HAS && IS_DL ? `${num(goal)} by ${fmt(goalDay)}, read as it is.` : 'One number a day. The goal is the brand’s own.', blocks: HAS && IS_DL ? ['gauge', 'pace', 'byday', 'goalset'] : ['byday'] }] : []),
      ...(LINKS ? [{ id: 'links', title: 'Links', line: 'Every tap on a bio or an ad, and the downloads it brought.', blocks: ['taps', 'linkrows'] }] : []),
      ...(PAID ? [{ id: 'paid', title: 'Paid ads', line: 'Money only on winners.', blocks: ['paid'] }] : []),
    ],
    figures: () => [['Posts measured', measured, `of ${num(posted)} posted`], HAS && !IS_DL ? [M.goalLabel || 'The goal', prog == null ? '—' : prog, `${prog == null ? 'nothing in yet · ' : ''}goal ${num(goal)} by ${fmt(goalDay)}`]
      : ASK === 'downloads' ? ['Downloads', downloads == null ? '—' : downloads, `${downloads == null ? 'not typed yet · ' : ''}${HAS ? `goal ${num(goal)} by ${fmt(goalDay)}` : 'no goal yet'}`]
      : ['Goal', '—', 'no goal yet'],
      ['Daily target', target, `${num(ACC.length)} accounts`], ['Metric snapshots', TB.metric_snapshots || 0, 'in the engine']],
    status: () => { const t = typed();
      return [['idle', MS.first ? `First to fix: ${MS.first.label.toLowerCase()}` : measured ? `${num(measured)} posts measured` : `0 of ${num(posted)} posts measured`],
        ['searching', t.any ? `Tonight: ${num(t.posted)} posted${t.downloads != null ? `, ${num(t.downloads)} downloads` : ''}` : `Waiting for tonight's numbers on ${num(ACC.length)} accounts`],
        ['speaking', !HAS ? `${BN} has no goal yet` : prog == null ? `The ${num(goal)} goal cannot be read without ${IS_DL ? 'downloads' : UNIT}` : `${num(Math.max(0, goal - prog))} ${UNIT} to go`]]; },
    suggest: ['What do I type tonight?', HAS ? `Are we on track for ${num(goal)}?` : 'How do I set the goal?'],
    ask: [[/tonight|type|number|enter/i, 'Tonight’s numbers', `Followers and vouchers per account${ASK === 'downloads' ? ', and the day’s downloads' : ASK === 'daily' ? `, and the day’s ${UNIT}` : ASK === 'total' ? `, and ${UNIT} so far` : ''}.`, { label: 'Type them', block: 'tonight' }],
      [/back|missing|loop|measure/i, 'What came back', MS.first ? `Start with ${MS.first.label.toLowerCase()}.` : 'Everything came back this week.', { label: 'Show it', block: 'back' }],
      [/link|tap|click|bio/i, 'Tracked links', LK.count ? `${num(LK.clicks7)} taps this week on ${num(LK.count)} links.` : 'No tracked link yet.', { label: 'Open Links', tab: 'Links' }],
      [/goal|download|track/i, 'The goal', !HAS ? `${BN} has no goal yet: what it counts, a number and a last day.` : prog == null ? (IS_DL ? 'Downloads are not typed yet, so the goal cannot be read.' : `No ${UNIT} have come in yet, so the goal cannot be read.`) : `${num(prog)} of ${num(goal)}.`, HAS ? { label: `Open ${GTAB}`, tab: GTAB } : { label: 'Set it', block: 'goalset' }],
      [/post|account|target/i, 'Posted', `${num(posted)} posts against ${num(target)} a day.`, { label: 'Show it', block: 'week' }]].filter(([, , , go]) => (go.tab !== 'Links' || LINKS) && (go.tab !== 'Downloads' || DL)),
    blocks,
  });
})();
