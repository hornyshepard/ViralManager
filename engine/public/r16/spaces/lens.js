// Lens, round 16 (2 Nov 2026): what does our audience already see. Its own first row: today's pick In focus beside the
// fan of saves on Radar; then the last saves by day, saves over time, topics (Patterns), feelings found (Feelings),
// who we saved from (Accounts), the ads library. No shared hero + KPI bento here (correction 3).
// Data: VETTO_DATA.radar, savesByDay, thumbs and the engine's table counts; what the team decides here is kept in
// ctx.state (localStorage vetto-r16-state-lens). Nothing is invented: a zero is said as zero.
// Honesty notes: the snapshot's pictures (thumbs) carry no author or topic, so they are shown only as pictures, never
// next to a named save; the named saves (radar.recent) are shown as words only.
(() => {
  const { D, T, CH, esc, num, count } = R16;
  const R = D.radar || {}, tb = D.tables || {};
  const open = +R.saves || 0, archived = +R.archived || 0, total = open + archived;
  const topics = (R.topics || []).slice().sort((a, b) => b[1] - a[1]);
  const named = topics.reduce((a, t) => a + (+t[1] || 0), 0);
  const byDay = D.savesByDay || [];
  const byDaySum = byDay.reduce((a, r) => a + (+r[1] || 0), 0);
  const thumbs = D.thumbs || [];
  const recent = (R.recent || []).map((r, i) => ({ ...r, i, id: `${r.day}|${r.author}|${i}` }));
  const day = (d, o = { day: 'numeric', month: 'short' }) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', o) : '—');
  const daysSince = (d) => (d && D.asOf ? Math.max(0, Math.round((new Date(D.asOf + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5)) : null);
  const quiet = daysSince(R.last);
  // the named saves can stop before the newest save on Radar (the ?data=full sample): then they are not "the newest"
  const namedTo = recent.length ? recent.reduce((m, r) => (r.day > m ? r.day : m), recent[0].day) : null;
  const behind = !!(R.last && namedTo && R.last > namedTo);
  // short names for the topics, so a chart's label fits; the full name stays in the title attribute and Focus
  const SHORT = { 'Food as mood / identity': 'Food as mood', 'Exams and deadlines': 'Exams', 'Indecision: what do we eat?': 'What do we eat?', 'Life in Amsterdam / NL': 'Amsterdam' };
  const sh = (t) => SHORT[t] || t;
  const author = (a) => (!a || a === 'unknown' ? 'Unknown author' : '@' + a);
  const and = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

  // what the team did on this page: { v: {id: 'adapt'|'veto'}, why: {id}, at: {id} }
  const st = (ctx) => { const s = ctx.state; s.v ||= {}; s.why ||= {}; s.at ||= {}; return s; };
  const facts = (ctx) => { const s = st(ctx); const waiting = recent.filter((r) => !s.v[r.id]);
    return { s, waiting, adapted: recent.filter((r) => s.v[r.id] === 'adapt'), vetoed: recent.filter((r) => s.v[r.id] === 'veto'), pick: waiting[0] }; };
  const topicShare = (t) => { const row = topics.find((x) => x[0] === t); return row ? row[1] : 0; };
  // where the pick's topic stands; a tie for the most is said as a tie
  const whyOf = (r) => { const n = topicShare(r.topic);
    if (!n) return 'Its topic is not one of the named ones yet: a new pattern, or noise.';
    const most = topics[0] ? topics[0][1] : 0, level = topics.filter((t) => t[1] === n && t[0] !== r.topic).map((t) => sh(t[0]));
    const rank = n === most ? (level.length ? `, level with ${and(level)} for the most` : ', the most of any') : '';
    return `${sh(r.topic)} holds ${num(n)} of the ${num(named)} saves read into a topic${rank}.`; };
  const WHYS = ['not our audience', 'too loud', 'seen it before', 'not food', 'looks cheap'];

  function decide(ctx, r, verdict, why = '') {
    const s = st(ctx); s.v[r.id] = verdict; s.at[r.id] = Date.now(); if (why) s.why[r.id] = why; else delete s.why[r.id]; ctx.save();
    ctx.rerender();
    ctx.toast(verdict === 'adapt' ? `Marked to adapt: ${author(r.author)} · ${sh(r.topic)}. Studio picks it up.` : `Vetoed ${author(r.author)}${why ? ` · ${why}` : ''}. It stays as taste.`,
      [{ label: 'Undo', run: () => { delete s.v[r.id]; delete s.at[r.id]; delete s.why[r.id]; ctx.save(); ctx.rerender(); } }]);
  }

  R16.css('lens', `
    .lens-pick { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 28px; flex: 1; align-items: stretch; }
    .lens-side { display: flex; flex-direction: column; min-width: 0; }
    .lens-side > small { color: var(--mute); font: 400 13px var(--sans); }
    .lens-side h4 { margin: 6px 0 8px; font: 300 44px/1.05 var(--display); letter-spacing: -.02em; }
    .lens-side > p { margin: 0 0 16px; font: 400 15px/1.45 var(--sans); }
    .lens-rows { list-style: none; margin: 0; padding: 0; align-self: start; }
    .lens-rows li { display: grid; grid-template-columns: 70px 1fr; gap: 10px; padding: 11px 0; border-top: 1px solid rgba(28,26,27,.08); font: 400 14px/1.35 var(--sans); }
    .lens-rows li:first-child { border-top: 0; }
    .lens-rows li b { font-weight: 500; } .lens-rows li span { color: var(--mute); }
    .lens-acts { display: flex; gap: 8px; margin-top: auto; flex-wrap: wrap; }
    .lens-why { margin-top: 12px; } .lens-why > small { display: block; margin-bottom: 8px; color: var(--mute); font: 400 13px var(--sans); }
    .lens-why .b-chips span { cursor: pointer; height: 34px; } .lens-why .b-chips span:hover { background: rgba(28,26,27,.1); }
    .lens-why form { display: flex; gap: 8px; margin-top: 10px; } .lens-why input { flex: 1; height: 40px; padding: 0 14px; border-radius: 20px; border: 1.5px solid rgba(28,26,27,.12); font: 400 15px var(--sans); outline: none; }
    .lens-why form button { height: 40px; padding: 0 14px; border-radius: 20px; background: rgba(28,26,27,.06); font: 500 14px var(--sans); }
    .lens-note { margin: 10px 0 0; color: var(--mute); font: 400 13px/1.4 var(--sans); }
    .lens-note b { color: #1C1A1B; font-weight: 500; }
    .lens-fanfoot { display: flex; justify-content: space-between; gap: 10px; margin-top: 12px; font: 400 13px/1.35 var(--sans); color: var(--mute); }
    .lens-fanfoot b { color: #1C1A1B; font-weight: 500; white-space: nowrap; }
    .lens-days { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; margin-top: 4px; flex: 1; }
    .lens-day { padding: 14px 16px; border-radius: 14px; background: rgba(255,255,255,.55); min-width: 0; }
    .lens-day > header { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
    .lens-day > header b { font: 300 40px/1 var(--display); letter-spacing: -.02em; }
    .lens-day > header span { color: var(--mute); font: 400 13px var(--sans); }
    .lens-day ul { list-style: none; margin: 0; padding: 0; }
    .lens-day li { padding: 7px 0; border-top: 1px solid rgba(28,26,27,.07); font: 400 13px/1.3 var(--sans); }
    .lens-day li b { display: block; font-weight: 500; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lens-day li span { color: var(--mute); }
    .lens-day li.done b, .lens-day li.done span { opacity: .5; }
    .lens-day li em { display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 10px; background: rgba(28,26,27,.06); font: 500 12px var(--sans); font-style: normal; color: #1C1A1B; }
    .lens-who { list-style: none; margin: 0; padding: 0; }
    .lens-who li { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto auto; gap: 14px; align-items: center; height: 56px; border-top: 1px solid rgba(28,26,27,.07); }
    .lens-who li:first-child { border-top: 0; }
    .lens-who .b-av { width: 34px; height: 34px; background: rgba(28,26,27,.07); color: #1C1A1B; }
    .lens-who b { font: 500 15px var(--sans); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lens-who span.t { padding: 5px 12px; border-radius: 14px; background: rgba(28,26,27,.06); font: 400 13px var(--sans); color: #1C1A1B; }
    .lens-who small { color: var(--mute); font: 400 13px var(--sans); width: 52px; text-align: right; }
    .lens-big { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; }
    .lens-big > div { padding: 14px 16px; border-radius: 14px; background: rgba(255,255,255,.55); }
    .lens-big small { display: block; color: var(--mute); font: 400 13px var(--sans); }
    .lens-big b { display: block; margin-top: 6px; font: 300 52px/1 var(--display); letter-spacing: -.02em; }
    .lens-big em { display: block; margin-top: 6px; color: var(--mute); font: 400 13px/1.35 var(--sans); font-style: normal; }
    .lens-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 24px; align-items: center; flex: 1; }
    .lens-topics .b-chips { margin-top: 10px; } .lens-topics .b-chips span { cursor: pointer; }
    .lens-libgo { text-decoration: none; flex: none; }
  `);

  // shared pieces
  const bigCells = (cells) => `<div class="lens-big">${cells.map(([l, v, e]) => `<div><small>${esc(l)}</small>${count(v)}${e ? `<em>${esc(e)}</em>` : ''}</div>`).join('')}</div>`;
  // an axis label that names the month on the first point and wherever the month turns, so "1" is never a bare day
  const axis = (rows) => rows.map(([d, n], i) => { const m = d.slice(0, 7), turn = !i || m !== rows[i - 1][0].slice(0, 7);
    return [day(d, turn ? { day: 'numeric', month: 'short' } : { day: 'numeric' }), n]; });

  R16.space('lens', {
    line: 'See what your audience already sees.',
    fact: () => `${num(open)} saves wait for a direction${quiet != null ? `; the newest is from ${day(R.last)}${quiet ? `, ${num(quiet)} ${quiet === 1 ? 'day' : 'days'} ago` : ', today'}` : ''}.`,
    // the real app's Lens tabs (engine/lib/html.js RADAR_TABS)
    tabs: [['Saves', ['focus', 'fan', 'recent', 'noticed']], ['Patterns', ['topics', 'overtime', 'read', 'noticed']], ['Feelings', ['feelings']],
      ['Accounts', ['who', 'brands']], ['Ads library', ['ads']]],
    sections: [
      { id: 'saves', title: 'Saves', line: 'The one to look at first, and what lands on Radar.', blocks: ['focus', 'fan', 'recent', 'noticed'] },
      { id: 'patterns', title: 'Patterns', line: 'What the saves are about, and when they came in.', blocks: ['topics', 'overtime', 'read'] },
      { id: 'feelings', title: 'Feelings', line: 'The lived problems that keep coming back.', blocks: ['feelings'] },
      { id: 'accounts', title: 'Accounts', line: 'Who we save from: brands and creators.', blocks: ['who', 'brands'] },
      { id: 'ads', title: 'Ads library', line: 'Winning ads to learn from, by pattern.', blocks: ['ads'] },
    ],
    figures: () => [['Saved in all', total, 'on Radar'], ['Waiting', open, 'for a direction'], ['Archived', archived], ['Topics', topics.length, `${num(named)} saves read into one`],
      ['Days since the last save', quiet ?? '—', R.last ? `newest ${day(R.last)}` : 'no save yet']],
    status: (ctx) => { const f = facts(ctx);
      return [['idle', `${num(open)} saves wait for a direction`], ['searching', `Reading Radar: ${num(topics.length)} topics, ${num(tb.tensions || 0)} feelings`],
        ...(quiet != null && quiet > 6 ? [['speaking', `No save in ${num(quiet)} days`]] : []), ...(f.pick ? [['speaking', `In focus: ${author(f.pick.author)}`]] : [])]; },
    suggest: ['What should I adapt?', 'What are the saves about?', 'Who do we save from?'],
    ask: [[/adapt|focus|next|pick/i, 'In focus', 'Today’s pick waits: adapt it or veto it.', { label: 'Show it', block: 'focus' }],
      [/topic|about|pattern/i, 'Patterns', 'The saves, by topic.', { label: 'Open Patterns', tab: 'Patterns' }],
      [/feel|tension|problem/i, 'Feelings', `${num(tb.tensions || 0)} feelings found so far.`, { label: 'Open Feelings', tab: 'Feelings' }],
      [/who|account|creator|brand/i, 'Accounts', 'Who the last saves came from.', { label: 'Open Accounts', tab: 'Accounts' }],
      [/ad|library|spyglass|winning/i, 'Ads library', 'Winning ads to learn from, with the ads themselves.', { label: 'Open the Ads library', href: R16.pageHref('lens', 'library') }]],

    blocks: {
      // Saves: today's pick In focus (words only: the snapshot has no picture of a named save), the fan of pictures
      // on Radar (no author on them), the last named saves by day, what Vetto noticed
      focus: { title: 'In focus', sub: (ctx) => { const n = facts(ctx).waiting.length; return n ? `Today’s pick · 1 of ${num(n)} left to decide` : 'Nothing left to pick'; }, w: 8, h: 5,
        render: (ctx) => { const f = facts(ctx), p = f.pick;
          if (!p) return T.empty({ bold: `The ${num(recent.length)} named saves all have a direction.`, line: `${num(f.adapted.length)} marked to adapt, ${num(f.vetoed.length)} vetoed. The other saves wait on Radar.` });
          const rows = [['Saved', day(p.day, { weekday: 'short', day: 'numeric', month: 'short' })], ['From', author(p.author)], ['Topic', p.topic], ['After it', f.waiting.length > 1 ? `${num(f.waiting.length - 1)} more named ${f.waiting.length - 1 === 1 ? 'save' : 'saves'} to decide` : 'The last one to decide']];
          return `<div class="lens-pick"><div class="lens-side"><small>Saved ${esc(day(p.day))} · ${esc(author(p.author))}</small><h4>${esc(p.topic)}</h4><p>${esc(whyOf(p))}</p>
            <div class="lens-acts">${T.pill('Veto', { ic: 'veto', attrs: 'data-lens-veto' })}${T.pill('Adapt it', { solid: true, ic: 'arrow', attrs: 'data-lens-adapt' })}</div>
            <div class="lens-why" hidden><small>Why no? It becomes taste.</small>${T.chips(WHYS.map((w) => [w, f.vetoed.filter((r) => f.s.why[r.id] === w).length]), -1)}<form><input placeholder="Or say it in your words" aria-label="Why you veto it"><button type="submit">Veto</button><button type="button" data-lens-nowhy>Without a why</button></form></div></div>
            <ul class="lens-rows">${rows.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul></div>`; },
        mount: (el, ctx) => { const p = facts(ctx).pick; if (!p) return;
          const why = el.querySelector('.lens-why'), acts = el.querySelector('.lens-acts');
          el.querySelector('[data-lens-adapt]').onclick = () => decide(ctx, p, 'adapt');
          el.querySelector('[data-lens-veto]').onclick = () => { why.hidden = false; acts.hidden = true; why.querySelector('input').focus({ preventScroll: true }); };
          why.querySelectorAll('.b-chips span').forEach((c) => (c.onclick = () => decide(ctx, p, 'veto', c.firstChild.textContent.trim())));
          why.querySelector('form').onsubmit = (e) => { e.preventDefault(); decide(ctx, p, 'veto', why.querySelector('input').value.trim().toLowerCase()); };
          why.querySelector('[data-lens-nowhy]').onclick = () => decide(ctx, p, 'veto'); } },
      fan: { title: 'On Radar', sub: () => `${num(thumbs.length)} ${thumbs.length === 1 ? 'picture' : 'pictures'}`, w: 4, h: 5,
        extra: () => `<a class="b-pill sm lens-libgo" href="${R16.pageHref('lens', 'radar')}">${R16.svg('arrow')}Open Radar</a>`,
        render: () => (thumbs.length ? T.fan(thumbs) + `<div class="lens-fanfoot"><span>Pictures only: this snapshot does not say whose save each one is.</span><span>Newest save <b>${esc(day(R.last))}</b></span></div>`
          : T.empty({ bold: 'No picture yet.', line: open ? 'The saves on Radar have no picture in this snapshot.' : 'Paste a TikTok or Instagram link on Radar.' })) },
      recent: { title: 'The last saves', sub: () => (behind ? `By day · the named ones, up to ${day(namedTo)}` : 'By day'), w: 9, h: 4,
        render: (ctx) => { const s = st(ctx);
          if (!recent.length) return T.empty({ bold: 'No named save yet.', line: 'The saves land here, newest first, with who they came from.' });
          const days = []; recent.forEach((r) => { const g = days.find((x) => x.day === r.day); g ? g.rows.push(r) : days.push({ day: r.day, rows: [r] }); });
          return `<div class="lens-days">${days.slice(0, 4).map((g) => { const d = new Date(g.day + 'T12:00:00');
            return `<section class="lens-day"><header><b>${d.getDate()}</b><span>${esc(d.toLocaleDateString('en-GB', { weekday: 'short', month: 'short' }))} · ${num(g.rows.length)} ${g.rows.length === 1 ? 'save' : 'saves'}</span></header>
              <ul>${g.rows.map((r) => { const v = s.v[r.id]; return `<li class="${v ? 'done' : ''}"><b>${esc(author(r.author))}</b><span>${esc(sh(r.topic))}</span>${v ? `<em>${v === 'adapt' ? 'To adapt' : 'Vetoed'}</em>` : ''}</li>`; }).join('')}</ul></section>`; }).join('')}</div>`
            + (behind ? `<p class="lens-note">The newest save on Radar is from ${esc(day(R.last))}; this snapshot names the author of the last ${num(recent.length)} up to ${esc(day(namedTo))} only.</p>` : ''); } },
      noticed: { title: 'Vetto noticed', head: false, w: 3, h: 4,
        render: () => { const a = topics[0], lead = a ? topics.filter((t) => t[1] === a[1]) : [];
          const text = !topics.length ? 'No save is read into a topic yet.'
            : `${lead.length > 1 ? `${and(lead.map((t) => sh(t[0])))} lead, ${num(a[1])} each` : `${sh(a[0])} leads with ${num(a[1])}`} of the ${num(named)} saves read.${quiet != null && quiet > 6 ? ` No new save in ${num(quiet)} days.` : ''}`;
          return T.insight({ title: 'Vetto noticed', small: 'From Radar', text }); } },

      // Patterns: topics, saves over time, how much is read
      topics: { title: 'Topics', sub: 'In the saves read so far', w: 5, h: 5, cls: 'lens-topics',
        render: (ctx) => { if (!topics.length) return T.empty({ bold: 'No topic yet.', line: 'Topics appear once Vetto reads the saves.' });
          const s = st(ctx), on = Math.min(s.topic ?? 0, topics.length - 1);
          const hits = recent.filter((r) => r.topic === topics[on][0]);
          return CH.dots(topics.map(([t, n]) => [sh(t), n])) + T.chips(topics.map(([t, n]) => [sh(t), n]), on)
            + `<p class="lens-note"><b>${esc(topics[on][0])}</b>: ${num(topics[on][1])} saves${hits.length ? `; among the last named saves, from ${esc(and(hits.map((h) => author(h.author)).slice(0, 3)))}` : '; none among the last named saves'}.</p>`; },
        mount: (el, ctx) => el.querySelectorAll('.b-chips span').forEach((c, i) => (c.onclick = () => { st(ctx).topic = i; ctx.save(); ctx.rerender(); })) },
      overtime: { title: 'Saves over time', sub: () => (byDaySum === total ? `${num(byDaySum)} on ${num(byDay.length)} days` : `${num(byDaySum)} of ${num(total)} have a day`), w: 4, h: 5,
        render: () => { if (!byDay.length) return T.empty({ bold: 'No save yet.', line: 'Zero so far.' });
          const top = byDay.reduce((m, r) => (r[1] > m[1] ? r : m), byDay[0]);
          return CH.lolli(axis(byDay), { sel: byDay.indexOf(top) })
            + `<p class="lens-note"><b>${num(top[1])}</b> on ${esc(day(top[0]))}, the most in one day. Newest on ${esc(day(byDay[byDay.length - 1][0]))}.${byDaySum !== total ? ` The other ${num(Math.abs(total - byDaySum))} saves have no day in this ${window.VETTO_DATA_STATE === 'full' ? 'sample' : 'snapshot'}.` : ''}</p>`; } },
      read: { title: 'Read into a topic', sub: 'Of all saved', w: 3, h: 5,
        render: () => CH.ticks(total ? Math.min(1, named / total) : 0, { big: num(named), label: `of ${num(total)} saved` })
          + `<p class="lens-note">${named ? 'Counted over every save on Radar, waiting and archived together.' : 'No save is read into a topic yet. Zero so far.'}</p>` },

      // Feelings: the engine counts the tensions it found; their words live in the app, not in this snapshot
      feelings: { title: 'Feelings found', sub: () => `In ${num(tb.tension_runs || 0)} readings of the saves`, w: 12, h: 3,
        render: () => `<div class="lens-row">${bigCells([['Feelings', tb.tensions || 0, 'Lived problems that keep coming back'], ['Readings', tb.tension_runs || 0, 'Times Vetto read the saves for them']])}
          ${(tb.tensions || 0) ? `<div>${T.insight({ title: 'Their words', small: 'In the app', text: `The ${num(tb.tensions)} feelings are written out in Lens · Feelings, with the saves that show them. This snapshot holds only their count.` })}</div>` : T.empty({ bold: 'No feeling found yet.', line: 'Zero so far. A reading of the saves finds them.' })}</div>` },

      // Accounts: who the named saves came from, and the brands Vetto profiled
      who: { title: 'Who we saved from', sub: () => (behind ? `${num(recent.length)} named saves, up to ${day(namedTo)}` : `The last ${num(recent.length)} saves`), w: 7, h: 5,
        render: () => { if (!recent.length) return T.empty({ bold: 'No save yet.', line: 'The authors of what you save land here.' });
          return `<ol class="lens-who">${recent.map((r) => `<li><span class="b-av lens-av">${esc(r.author && r.author !== 'unknown' ? r.author[0].toUpperCase() : '?')}</span><b>${esc(author(r.author))}</b><span class="t">${esc(sh(r.topic))}</span><small>${esc(day(r.day))}</small></li>`).join('')}</ol>`; } },
      brands: { title: 'Brands and creators', sub: 'How they win', w: 5, h: 5,
        render: () => bigCells([['Profiled', tb.brand_profiles || 0, 'Brands read part by part'], ['Compared', tb.brand_comparisons || 0, 'Side by side with FeedMe'], ['Remix sets', tb.remix_sets || 0, 'What FeedMe can remake']])
          + `<p class="lens-note">${(tb.brand_profiles || 0) ? `${num(tb.brand_profiles)} brands are profiled; the profiles open in the app, Lens · Accounts.` : 'No brand profiled yet.'}</p>` },

      // Ads library: honest zeros; nothing pinned or imported yet. The ads themselves are on the adjacent page
      // (pages/lens-library.js), linked from the title row and from the empty state
      ads: { title: 'Ads library', sub: 'Winning ads to learn from', w: 12, h: 3,
        extra: () => `<a class="b-pill sm lens-libgo" href="${R16.pageHref('lens', 'library')}">${R16.svg('arrow')}Open the Ads library</a>`,
        render: () => { const pins = tb.library_pins || 0, imports = tb.library_imports || 0, sugg = tb.ad_suggestions || 0;
          return `<div class="lens-row">${bigCells([['Pinned', pins, 'Ads the team kept to learn from'], ['Imported', imports, 'Ads brought in by hand'], ['Ad ideas made', sugg, 'Suggestions grounded in the library']])}
            ${pins || imports ? `<div>${CH.split([['Pinned', pins], ['Imported', imports]])}</div>` : T.empty({ bold: 'Nothing pinned yet.', line: `Zero pins and zero imports. ${sugg ? `${num(sugg)} ${sugg === 1 ? 'ad idea was' : 'ad ideas were'} still made from the winning ads.` : ''}` })}</div>`; } },
    },
  });
})();
