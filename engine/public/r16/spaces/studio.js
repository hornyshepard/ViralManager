// Studio, round 16 (2 Nov 2026): what we are making. From an idea on the board to a piece ready to post: the pipeline
// idea → scripted → made → posted, the next draft (the main action "Make it"), the productions and what
// stopped, the batches (P, C, A on each account) and today's posts. Data: VETTO_DATA (units, productions, batches,
// accounts, postedOn, prodByDay, tables) plus what the team does on this page, kept in ctx.state (vetto-r16-state-studio).
// Nothing is invented: a zero is said as zero. "Make it" never spends: it asks, and the cost is shown before a yes.
(() => {
  const { D, T, CH, esc, num, count } = R16;
  const BN = (D.brand && D.brand.name) || '';
  const U = D.units || {}, P = (D.productions && D.productions.status) || {}, RECENT = (D.productions && D.productions.recent) || [];
  const STAGES = [['Idea', U.idea || 0], ['Scripted', U.scripted || 0], ['Made', U.made || 0], ['Posted', U.posted || 0]];
  const UNITS = STAGES.reduce((a, s) => a + s[1], 0), PALL = (D.productions && D.productions.all) || 0;
  // a production's states. "Done" (a finished production) is not "Made" (a piece on the board marked made): two counts
  const ST = { done: 'Done', draft: 'Draft', error: 'Stopped' };
  // the board's batches: the snapshot holds the live ones; the table count also has the soft-deleted rows
  const BATCHES = D.batches.length, GONE = Math.max(0, (D.tables.board_batches || 0) - BATCHES);
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
  // P, C and A: the batch letters on the board, each with its level of the funnel
  const LETTERS = [['P', 'TOFU', 'Pull in'], ['C', 'MOFU', 'Convince'], ['A', 'BOFU', 'Act']];
  const accName = (id) => (D.accounts.find((a) => a.id === id) || {}).name || `Account ${id}`;
  // the snapshot's day (what was posted comes from it) and the real day (the ticks the team makes on this page)
  const TODAY = D.asOf, NOW = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const dayLabel = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trim() + '…' : s);

  // what the team did on this page: { asked: {id: time} (Make it), retry: {id: time}, posted: {'day:account': n} }
  const st = (ctx) => { const s = ctx.state; s.asked ||= {}; s.retry ||= {}; s.posted ||= {}; s.filter ||= 'All'; return s; };
  const drafts = () => RECENT.filter((p) => p.status === 'draft');
  const nextDraft = (ctx) => drafts().find((p) => !st(ctx).asked[p.id]);
  // the stage where pieces pile up: the biggest drop from one stage to the next
  // (the share lost, so 13 scripts against 1 made counts more than 25 ideas against 13 scripts)
  const stuck = () => { let at = 1, lost = -Infinity; for (let i = 1; i < STAGES.length; i++) { const a = STAGES[i - 1][1], b = STAGES[i][1], l = a ? (a - b) / a : -1; if (l > lost) { lost = l; at = i; } } return at; };
  const postedToday = (ctx, a) => st(ctx).posted[`${NOW}:${a.id}`] || 0;
  const TARGET = D.accounts.reduce((n, a) => n + (a.daily_target || 0), 0);

  R16.css('studio', `
    .studio-next { display: flex; flex-direction: column; flex: 1; }
    .studio-next h4 { margin: 4px 0 2px; font: 300 34px/1.05 var(--display); letter-spacing: -.02em; }
    .studio-next > small { color: var(--mute); font: 400 14px var(--sans); }
    .studio-next .r5ch { margin-top: 10px; }
    .studio-next .studio-acts { display: flex; gap: 8px; margin-top: auto; padding-top: 14px; align-items: center; }
    .studio-next .studio-acts span { color: var(--mute); font: 400 13px/1.3 var(--sans); }
    .studio-asked { list-style: none; margin: 12px 0 0; padding: 0; } .studio-asked li { display: flex; gap: 10px; align-items: baseline; padding: 8px 0; border-top: 1px solid rgba(28,26,27,.07); font: 400 14px var(--sans); }
    .studio-asked b { font-weight: 500; } .studio-asked span { color: var(--mute); } .studio-asked button { margin-left: auto; color: var(--mute); font: 400 13px var(--sans); border-bottom: 1px solid rgba(28,26,27,.2); }
    .studio-ftabs button { color: var(--pale); font: 500 15px var(--sans); } .studio-ftabs button.on { color: var(--ink); font-weight: 600; }
    .studio-tbl td:first-child { padding-right: 16px; } .studio-tbl td small { display: block; color: var(--mute); font: 400 12px var(--sans); }
    .studio-board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; flex: 1; margin-top: 4px; }
    .studio-col { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 14px; background: rgba(28,26,27,.035); }
    .studio-col header { display: flex; align-items: baseline; gap: 10px; padding: 2px 4px 8px; }
    .studio-col header b { font: 300 44px/.9 var(--display); letter-spacing: -.02em; } .studio-col header span { font: 500 14px var(--sans); }
    .studio-col header small { margin-left: auto; color: var(--mute); font: 400 13px var(--sans); }
    .studio-bt { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; padding: 10px 12px; border-radius: 10px; background: #fff; box-shadow: 0 1px 2px rgba(28,26,27,.05);
      font: 500 14px var(--sans); opacity: 0; transform: translateY(6px); animation: studioIn .5s var(--rise) forwards; animation-delay: var(--dl, 0s); }
    .studio-bt small { color: var(--mute); font: 400 12px var(--sans); white-space: nowrap; }
    .studio-col p { margin: 6px 4px 0; color: var(--mute); font: 400 13px var(--sans); }
    @keyframes studioIn { to { opacity: 1; transform: none; } }
    .still .studio-bt { opacity: 1; transform: none; animation: none; }
    .studio-note { margin: 12px 0 0; color: var(--mute); font: 400 13px/1.35 var(--sans); }
    .studio-stop { list-style: none; margin: 0; padding: 0; flex: 1; } .studio-stop li { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 12px 0; border-top: 1px solid rgba(28,26,27,.07); }
    .studio-stop li:first-child { border-top: 0; } .studio-stop b { font: 500 15px/1.3 var(--sans); } .studio-stop small { grid-column: 1; color: var(--mute); font: 400 13px var(--sans); }
    .studio-stop .b-pill { grid-row: 1 / span 2; grid-column: 2; align-self: center; }
    .studio-check .b-check li { cursor: pointer; }
    .studio-pipe .b-canvas { min-height: 0; flex: 1; display: flex; align-items: center; }
    .studio-pipe .b-lane { width: 100%; justify-content: space-between; } .studio-pipe .b-link { flex: 1; }
    .studio-tbl .b-st.error { background: rgba(28,26,27,.06); color: var(--ink); font-weight: 700; }
  `);

  R16.space('studio', {
    line: 'From a saved post to a posted piece.',
    fact: () => `${num(U.scripted || 0)} scripts are ready to make; ${num(P.draft || 0)} drafts wait and ${num(P.error || 0)} ${P.error === 1 ? 'production' : 'productions'} stopped.`,
    // the real app's Studio tabs (engine/lib/html.js UNIT_TABS): Ideas, Batches, Productions, To post
    tabs: [['Ideas', ['hero', 'kpis', 'pipeline', 'scripts', 'insight']], ['Batches', ['batches', 'mix']], ['Productions', ['next', 'prodTable', 'prodStatus', 'stopped', 'prodDays']],
      ['To post', ['today', 'targets', 'posted']]],
    sections: [
      { id: 'today', title: 'Today', line: 'What is ready to make, and where the pieces wait.', blocks: ['hero', 'kpis'] },
      { id: 'make', title: 'Make', line: 'The road from an idea to a post, and the next draft on it.', blocks: ['pipeline', 'next', 'scripts', 'insight'] },
      { id: 'productions', title: 'Productions', line: 'What is made, what waits, what stopped.', blocks: ['prodTable', 'prodStatus', 'stopped', 'prodDays'] },
      { id: 'batches', title: 'Batches', line: 'P, C and A on each account: pull in, convince, act.', blocks: ['batches', 'mix'] },
      { id: 'topost', title: 'To post', line: 'Today’s posts, account by account.', blocks: ['today', 'targets', 'posted'] },
    ],
    figures: () => [['Pieces on the board', UNITS, 'from idea to posted'], ['Productions', PALL, `${num(P.done || 0)} done`], ['Batches', BATCHES, `on ${new Set(D.batches.map((b) => b.account)).size} accounts${GONE ? `, ${num(GONE)} deleted not counted` : ''}`],
      ['Generations', D.tables.generations, 'pictures and clips'], ['Character swaps', D.tables.character_swaps]],
    status: (ctx) => { const n = nextDraft(ctx), asked = Object.keys(st(ctx).asked).length;
      return [['idle', `${num(U.scripted || 0)} scripts are ready to make`], ['searching', `Reading ${num(PALL)} productions and ${num(BATCHES)} batches`],
        ...(asked ? [['speaking', `${num(asked)} ${asked === 1 ? 'draft waits' : 'drafts wait'} for its cost and a yes`]] : n ? [['speaking', `Next to make: ${clip(n.title, 40)}`]] : [])]; },
    suggest: ['What should I make next?', 'What stopped?', 'What do we post today?'],
    ask: [[/next|make|draft/i, 'The next draft', `${plural(P.draft || 0, 'draft waits', 'drafts wait')} to be made. Make it asks first; the cost is shown before a yes.`, { label: 'Show it', block: 'next' }],
      [/stop|error|fail|broke/i, 'What stopped', `${plural(P.error || 0, 'production', 'productions')} stopped with an error.`, { label: 'Show them', block: 'stopped' }],
      [/post|today/i, 'To post today', `${num(TARGET)} posts a day across ${D.accounts.length} accounts.`, { label: 'Open To post', tab: 'To post' }],
      [/calendar|week|plan|due/i, 'The posting calendar', 'The week, day by day: what each account posts and what has no day yet.', { label: 'Open the calendar', href: R16.pageHref('studio', 'calendar') }],
      [/batch|funnel|\b[tmb]ofu\b|pull in|convince/i, 'Batches', `${plural(BATCHES, 'batch', 'batches')} on the board.`, { label: 'Open Batches', tab: 'Batches' }]],

    blocks: {
      // Today: the hero says what is ready; its dots are how far the pieces on the board got (past the idea)
      hero: { title: 'Where Studio stands', shell: 'flush', cls: 'r5-hero', w: 5, h: 6,
        render: (ctx) => { const n = nextDraft(ctx), past = UNITS ? (UNITS - (U.idea || 0)) / UNITS : 0;
          return T.hero({ big: U.scripted ? `${num(U.scripted)} scripts are ready to make` : 'No script is ready to make', status: n ? `${clip(n.title, 46)} is next` : 'No draft waits',
            p: past, toLabel: 'making for', tag: BN, line: `${num(P.draft || 0)} drafts, ${num(P.error || 0)} stopped, ${num(U.posted || 0)} posted` }); } },
      kpis: { title: 'The board so far', shell: 'bare', w: 7, h: 6,
        render: () => { const sh = (v) => (UNITS ? v / UNITS : 0);
          return T.kpis([['Scripts ready', U.scripted || 0, sh(U.scripted || 0), '', 'Written and waiting to be made. Each one shows its cost before it is made.'],
            ['Ideas', U.idea || 0, sh(U.idea || 0)], ['Made', U.made || 0, sh(U.made || 0)], ['Posted', U.posted || 0, sh(U.posted || 0)], ['Drafts', P.draft || 0, PALL ? (P.draft || 0) / PALL : 0]]); } },

      // Make: the road, the bottleneck in colour
      pipeline: { title: 'From idea to post', sub: () => `${num(UNITS)} pieces on the board`, cls: 'studio-pipe', w: 12, h: 3,
        render: () => { const at = stuck(), G = ['adapt', 'approve', 'make', 'post'];
          return T.flow(STAGES.map(([l, n], i) => [G[i], l, i === at - 1 ? `${num(n)} wait here` : `${num(n)} ${i === 3 ? 'posted' : 'on the board'}`, i === at - 1 ? 'now' : ''])); } },
      // the piece in progress: the next draft and the main action. Make it never spends: it asks.
      next: { title: 'The next draft', sub: () => `${plural(drafts().length, 'draft', 'drafts')} in the latest ${num(RECENT.length)}, ${num(P.draft || 0)} in all`, w: 5, h: 5,
        render: (ctx) => { const s = st(ctx), n = nextDraft(ctx), asked = RECENT.filter((p) => s.asked[p.id]);
          const list = asked.length ? `<ul class="studio-asked">${asked.map((p) => `<li><b>${esc(clip(p.title, 34))}</b><span>asked, waits for its cost and a yes</span><button data-studio-unask="${p.id}">undo</button></li>`).join('')}</ul>` : '';
          // drafts older than the latest few are in the app, not in the snapshot: say how many, never "none"
          const older = Math.max(0, (P.draft || 0) - drafts().length), olderLine = older ? `${plural(older, 'older draft waits', 'older drafts wait')} in the app, before the latest ${num(RECENT.length)}.` : '';
          if (!n) return T.empty({ bold: drafts().length ? `Every draft in the latest ${num(RECENT.length)} was asked to be made.` : `No draft in the latest ${num(RECENT.length)}.`,
            line: olderLine || (P.draft ? '' : 'Drafts land here when a script is made into a production.') }) + list;
          const also = drafts().filter((p) => p !== n && !s.asked[p.id]);
          return `<div class="studio-next"><small>Draft · production ${num(n.id)}</small><h4>${esc(clip(n.title, 60))}</h4>
            ${also.length || older ? `<p class="studio-note">${also.length ? `Then ${also.slice(0, 2).map((p) => `“${esc(clip(p.title, 30))}”`).join(' and ')}. ` : ''}${esc(olderLine)}</p>` : ''}
            <div class="studio-acts">${T.pill('Make it', { solid: true, ic: 'right', attrs: `data-studio-make="${n.id}"` })}<span>Vetto shows the cost first.<br>Nothing is paid without a yes.</span></div></div>${list}`; },
        mount: (el, ctx) => { const s = st(ctx);
          el.querySelectorAll('[data-studio-make]').forEach((b) => (b.onclick = () => { const id = b.dataset.studioMake, p = RECENT.find((x) => String(x.id) === id);
            s.asked[id] = Date.now(); ctx.save(); ctx.rerender();
            ctx.toast(`Asked to make “${clip(p.title, 30)}”. It waits for its cost and a yes.`, [{ label: 'Undo', run: () => { delete s.asked[id]; ctx.save(); ctx.rerender(); } }]); }));
          el.querySelectorAll('[data-studio-unask]').forEach((b) => (b.onclick = () => { delete s.asked[b.dataset.studioUnask]; ctx.save(); ctx.rerender(); })); } },
      scripts: { title: 'Ideas with a script', sub: 'Of the ideas not made yet', w: 3, h: 5,
        render: () => { const tot = (U.idea || 0) + (U.scripted || 0); return CH.ticks(tot ? (U.scripted || 0) / tot : 0, { big: num(U.scripted || 0), label: `of ${num(tot)} have a script` }); } },
      insight: { title: 'Vetto noticed', head: false, w: 4, h: 5,
        render: () => { const at = stuck(), [from, to] = [STAGES[at - 1], STAGES[at]];
          return T.insight({ glyph: 'make', small: 'From the board', text: `Pieces pile up between ${from[0].toLowerCase()} and ${to[0].toLowerCase()}: ${num(from[1])} against ${num(to[1])}. ${P.error ? `${num(P.error)} ${P.error === 1 ? 'production' : 'productions'} stopped; the others can still be made.` : 'No production stopped.'}`,
            split: STAGES.map(([l, n]) => [l, n]).slice(0, 3) }); } },

      // Productions: the latest, filtered by state
      prodTable: { title: 'Productions', sub: () => `The latest ${num(RECENT.length)} of ${num(PALL)}`, w: 7, h: 5,
        extra: (ctx) => `<span class="b-tabs studio-ftabs">${['All', 'Done', 'Draft', 'Stopped'].map((t) => `<button data-studio-f="${t}" class="${st(ctx).filter === t ? 'on' : ''}">${t}</button>`).join('')}</span>`,
        render: (ctx) => { const f = st(ctx).filter, key = { Done: 'done', Draft: 'draft', Stopped: 'error' }[f], rows = RECENT.filter((p) => !key || p.status === key).slice(0, 6);
          if (!rows.length) return T.empty({ bold: `No ${f.toLowerCase()} production in the latest ${num(RECENT.length)}.`, line: 'Zero here; the older ones are in the app.' });
          return `<table class="b-tbl studio-tbl"><thead><tr><th>Title</th><th class="on">Status</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${esc(clip(p.title, 52))}<small>Production ${num(p.id)}${st(ctx).asked[p.id] ? ' · asked to make' : ''}${st(ctx).retry[p.id] ? ' · asked to try again' : ''}</small></td><td><span class="b-st ${esc(p.status)}">${ST[p.status] || esc(p.status)}</span></td></tr>`).join('')}</tbody></table>`; },
        mount: (el, ctx) => el.querySelectorAll('[data-studio-f]').forEach((b) => (b.onclick = () => { st(ctx).filter = b.dataset.studioF; ctx.save(); ctx.rerender(); })) },
      prodStatus: { title: 'All productions', sub: 'By state', w: 5, h: 5,
        render: () => { const rows = [['Done', P.done || 0], ['Drafts', P.draft || 0], ['Stopped', P.error || 0]].sort((a, b) => b[1] - a[1]);
          return CH.dots(rows) + `<p class="studio-note">${plural(PALL, 'production', 'productions')} in all. Done means the production finished; a piece on the board is marked made on its own.</p>`; } },
      stopped: { title: 'What stopped', sub: () => `${num(P.error || 0)} in all`, w: 7, h: 4,
        render: (ctx) => { const s = st(ctx), rows = RECENT.filter((p) => p.status === 'error');
          if (!P.error) return T.empty({ bold: 'Nothing stopped.', line: 'Zero productions with an error.' });
          if (!rows.length) return T.empty({ bold: `${num(P.error)} stopped, none in the latest ${num(RECENT.length)}.`, line: 'They are older; the reason is on each one’s page.' });
          return `<ol class="studio-stop">${rows.map((p) => `<li><b>${esc(clip(p.title, 48))}</b><small>Production ${num(p.id)} · ${s.retry[p.id] ? 'asked to try again, waits for its cost' : 'stopped with an error; the reason is on its page'}</small>${s.retry[p.id] ? T.pill('Undo', { attrs: `data-studio-unretry="${p.id}"` }) : T.pill('Try again', { ic: 'reset', attrs: `data-studio-retry="${p.id}"` })}</li>`).join('')}</ol>
            ${P.error > rows.length ? `<p class="studio-note">${num(P.error - rows.length)} more stopped before the latest ${num(RECENT.length)}.</p>` : ''}`; },
        mount: (el, ctx) => { const s = st(ctx);
          el.querySelectorAll('[data-studio-retry]').forEach((b) => (b.onclick = () => { const id = b.dataset.studioRetry; s.retry[id] = Date.now(); ctx.save(); ctx.rerender();
            ctx.toast('Asked to try again. It waits for its cost and a yes.', [{ label: 'Undo', run: () => { delete s.retry[id]; ctx.save(); ctx.rerender(); } }]); }));
          el.querySelectorAll('[data-studio-unretry]').forEach((b) => (b.onclick = () => { delete s.retry[b.dataset.studioUnretry]; ctx.save(); ctx.rerender(); })); } },
      prodDays: { title: 'Productions started', sub: () => { const all = D.prodByDay || []; return all.length > 6 ? `By day, ${dayLabel(all[Math.max(0, all.length - 12)][0])} to ${dayLabel(all[all.length - 1][0])}` : 'By day'; }, w: 5, h: 4,
        render: () => { const all = D.prodByDay || [], rows = all.map(([d, n]) => [all.length > 6 ? String(new Date(d + 'T12:00:00').getDate()) : dayLabel(d), n]);
          if (!rows.length) return T.empty({ bold: 'None started yet.', line: 'Zero days with a production.' });
          return CH.hatch(rows.slice(-12), { sel: rows.slice(-12).length - 1 }) + `<p class="studio-note">${num(rows.length)} ${rows.length === 1 ? 'day' : 'days'} with a production, ${num(rows.reduce((a, r) => a + r[1], 0))} started in all.</p>`; } },

      // Batches: the board, P C A as columns
      batches: { title: 'The batch board', sub: () => `${plural(BATCHES, 'batch', 'batches')}${GONE ? `; ${num(GONE)} deleted, not counted` : ''}`, w: 8, h: 6,
        // the board's adjacent pages: the whole board to make and edit batches (pages/studio-batch.js), and the calendar
        extra: () => `<a class="b-pill sm" href="${R16.pageHref('studio', 'batch')}">${R16.svg('plus')}Open the board</a><a class="b-pill sm" href="${R16.pageHref('studio', 'calendar')}">${R16.svg('clock')}Open the calendar</a>`,
        render: () => `<div class="studio-board">${LETTERS.map(([L, lvl, word], ci) => { const bs = D.batches.filter((b) => b.letter === L);
          return `<div class="studio-col"><header><b>${L}</b><span>${word}</span><small>${lvl} · ${count(bs.length, 'em')}</small></header>${bs.length ? bs.slice(0, 6).map((b, i) => `<div class="studio-bt" style="--dl:${(0.15 + ci * 0.12 + i * 0.07).toFixed(2)}s"><span>${esc(b.subject || 'Untitled')}</span><small>${esc(accName(b.account))}</small></div>`).join('') + (bs.length > 6 ? `<p>and ${num(bs.length - 6)} more</p>` : '') : '<p>None yet.</p>'}</div>`; }).join('')}</div>${(() => { const o = D.batches.filter((b) => !LETTERS.some(([L]) => L === b.letter)).length; return o ? `<p class="studio-note">${num(o)} ${o === 1 ? 'batch has' : 'batches have'} a letter other than P, C or A.</p>` : ''; })()}` },
      mix: { title: 'Batches by account', sub: 'How many on each account', w: 4, h: 6,
        render: () => { const rows = D.accounts.map((a) => [a.name.replace(/ \(.*\)/, ''), D.batches.filter((b) => b.account === a.id).length]);
          const empty = rows.filter((r) => !r[1]).map((r) => r[0]);
          return CH.dots(rows.sort((a, b) => b[1] - a[1])) + `<div class="r5-split">${[['Angles', D.tables.board_angles], ['Tactics', D.tables.board_tactics], ['Planned days', D.tables.board_days]].map(([l, v]) => `<div><small>${l}</small>${count(v || 0)}</div>`).join('')}</div>`
            + (empty.length ? `<p class="studio-note">${esc(empty.join(' and '))} ${empty.length === 1 ? 'has' : 'have'} no batch yet.</p>` : ''); } },

      // To post: today's posts per account; a tick is the team saying "posted", kept on this page
      today: { title: 'To post today', shell: 'flush', cls: 'studio-check', w: 4, h: 6,
        render: (ctx) => { const done = D.accounts.reduce((n, a) => n + Math.min(postedToday(ctx, a), a.daily_target || 0), 0);
          return T.checklist({ title: `${num(done)} of ${num(TARGET)} posted`, line: `${dayLabel(NOW)}. Tick an account when its posts are up.`,
            items: D.accounts.map((a) => [`${a.name} · ${num(postedToday(ctx, a))} of ${num(a.daily_target || 0)}`, postedToday(ctx, a) >= (a.daily_target || 0) && a.daily_target > 0]) }); },
        mount: (el, ctx) => { const s = st(ctx);
          el.querySelectorAll('.b-check li').forEach((li, i) => (li.onclick = () => { const a = D.accounts[i], k = `${NOW}:${a.id}`, old = s.posted[k] || 0;
            s.posted[k] = old >= (a.daily_target || 0) ? 0 : old + 1; ctx.save(); ctx.rerender();
            ctx.toast(`${a.name}: ${num(s.posted[k])} of ${num(a.daily_target || 0)} posted today.`, [{ label: 'Undo', run: () => { s.posted[k] = old; ctx.save(); ctx.rerender(); } }]); })); } },
      targets: { title: 'Each account’s day', sub: 'Posted against the target', w: 4, h: 6,
        render: (ctx) => CH.bullet(D.accounts.map((a) => [a.name.replace(/ \(.*\)/, ''), postedToday(ctx, a), a.daily_target || 0]))
          + `<p class="studio-note">Ticked on this page. Measured numbers live in Signal.</p>` },
      posted: { title: 'Posted this week', sub: () => `Seven days to ${dayLabel(TODAY)}, the snapshot’s day`, w: 4, h: 6,
        render: () => { const end = new Date(TODAY + 'T12:00:00'), days = Array.from({ length: 7 }, (_, i) => { const d = new Date(end); d.setDate(d.getDate() - 6 + i); return d.toISOString().slice(0, 10); });
          const rows = days.map((d) => [dayLabel(d), (D.postedOn || []).filter((x) => x === d).length]), top = rows.reduce((m, r, i) => (r[1] > rows[m][1] ? i : m), 0);
          const tot = rows.reduce((a, r) => a + r[1], 0);
          return CH.lolli(rows, { sel: top }) + `<p class="studio-note">${num(tot)} posted in seven days against ${num(TARGET * 7)} planned (${num(TARGET)} a day).</p>`; } },
    },
  });
})();
