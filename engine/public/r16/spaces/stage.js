// Stage, round 16 (2 Nov 2026): how do we make it bigger. A campaign starts ONLY from a posted piece the team marks by
// hand as "it worked" (engine/lib/campaigns.js: Vetto detects no winner, people decide), runs the 8 steps of the room
// with two gates that wait for a yes from an owner or an editor, then fills four channels; the merch channel becomes a drop
// (engine/lib/drops.js: a reservation page unlocked by a code from the brand's app, no money taken).
// Data: VETTO_DATA (today: 3 posted, 0 measured, 0 marked, 0 campaigns, 0 drops, 0 reservations, 1 ad suggestion) plus
// what the team does on this page, kept in ctx.state (localStorage vetto-r16-state-stage). Nothing is invented: zero is
// said as zero. ?data=full holds only a count of campaigns (D.campaigns = 3), no names, steps, marks or drops: the page
// says how many there are and that the snapshot does not describe them; it never makes up their details.
(() => {
  const { D, T, CH, esc, num, count, svg } = R16;
  const BN = (D.brand && D.brand.name) || '';
  const TB = D.tables || {};

  // ---------- the engine's own structure (engine/lib/campaigns.js, drops.js, prompts/campaign.js) ----------
  const STEPS = [
    ['proof', 'Proof', 0.08, 0, 'The winning piece, its numbers and what exactly worked.'],
    ['objective', 'Objective', 0.06, 0, 'The business problem, one KPI, the budget and the dates.'],
    ['insight', 'Insight', 0.06, 0, 'The human truth behind the winner.'],
    ['strategy', 'Strategy', 0.06, 0, 'Who it is for, one single benefit, the effect we want.'],
    ['brief', 'Brief', 0.08, 1, 'One page. An owner or an editor approves it.'],
    ['idea', 'Campaign idea', 0.3, 2, 'Many ideas, a critic, then 3 routes. The team picks one.'],
    ['channels', 'Channels', 0.12, 0, 'Each slot: role, message, format, KPI, cost, owner.'],
    ['measurement', 'Measurement', 0.08, 0, 'A KPI per slot, tracked links, the calendar, the debrief.'],
  ].map(([key, label, usd, gate, lead]) => ({ key, label, usd, gate, lead }));
  const SLOTS = [
    ['ads', 'Paid ads', 'TikTok and Meta', 'boost', 'Video ads from the winning piece, with new words, in 9:16, 4:5 and 1:1.'],
    ['organic', 'Organic series', 'More posts on our accounts', 'post', 'A series that keeps the winner’s format, on our TikTok and Instagram.'],
    ['statics', 'Banners and statics', 'Static ads and banners', 'make', 'Statics Vetto draws from a still of the winner and the campaign line.'],
    ['merch', 'Merch', `A drop, unlocked in the ${BN} app`, 'save', 'A reservation page whose product carries the campaign line.'],
  ].map(([key, label, sub, gl, what]) => ({ key, label, sub, gl, what }));
  const PARTS = ['idea', 'tension', 'line', 'format', 'character'];
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const day = (d) => new Date(d + 'T12:00:00');
  const dshort = (d) => day(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  // ---------- facts: today's data plus what the team did here ----------
  // state: { marks: {postKey: {parts: [], at}}, camps: [{id, post, name, from, done, skipped, made, at}], sel, turned: n }
  const st = (ctx) => { const s = ctx.state; s.marks ||= {}; s.camps ||= []; s.turned ||= 0; delete s.over; return s; };
  const facts = (ctx) => {
    const s = st(ctx), posted = (D.units && D.units.posted) || 0, measured = (D.metrics && D.metrics.postsMeasured) || 0;
    const posts = (D.postedOn || []).map((d, i) => ({ key: `p${i}`, day: d, n: i + 1 })).reverse();
    const camps = s.camps;
    const count0 = +D.campaigns || 0;   // campaigns the engine holds (today 0; 3 with ?data=full); their details are not in the snapshot
    const marked = (+TB.content_worked || 0) + Object.keys(s.marks).length;
    const waiting = camps.filter((c) => c.done < 8 && STEPS[c.done].gate);
    const sel = camps.find((c) => c.id === s.sel) || camps.find((c) => c.done < 8) || camps[0] || null;
    const madeMerch = camps.filter((c) => c.made && c.made.merch).length;
    const drops = (+TB.drops || 0) + madeMerch, res = +TB.reservations || 0;
    const stepsDone = camps.reduce((a, c) => a + c.done, 0) + (+TB.campaign_steps || 0);
    return { s, unknown: count0, posted, measured, posts, camps, n: count0 + camps.length, marked, waiting, sel, drops, res, stepsDone, ads: +TB.ad_suggestions || 0 };
  };
  // every change can be undone: keep the state as it was, put it back in place (the frame holds this object)
  const snap = (ctx) => JSON.stringify(st(ctx));
  const undo = (ctx, was) => ({ label: 'Undo', run: () => { const s = ctx.state; Object.keys(s).forEach((k) => delete s[k]); Object.assign(s, JSON.parse(was)); ctx.save(); ctx.rerender(); } });
  const change = (ctx, c, patch) => { Object.assign(st(ctx).camps.find((x) => x.id === c.id), patch); ctx.save(); ctx.rerender(); };
  const slotState = (c, sl) => !c ? ['later', 'Opens at step 7 of a campaign'] : c.skipped && c.skipped[sl.key] ? ['skipped', 'Skipped'] : c.made && c.made[sl.key] ? ['made', 'Made'] : c.done < 7 ? ['later', `Waits for the channels step (${Math.max(0, 7 - c.done)} to go)`] : ['ready', 'Ready to make'];
  const readyN = (c) => (c ? SLOTS.filter((sl) => slotState(c, sl)[0] === 'ready').length : 0);

  R16.css('stage', `
    .stage-posts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .stage-posts > li { display: grid; grid-template-columns: 54px minmax(0,1fr) auto; gap: 16px; align-items: center; padding: 10px 12px 10px 10px; border-radius: 14px; background: rgba(255,255,255,.55); }
    .stage-date { display: grid; place-items: center; width: 54px; height: 54px; border-radius: 12px; background: #fff; border: 1px solid rgba(28,26,27,.08); font: 400 11px var(--sans); color: var(--mute); }
    .stage-date b { display: block; margin-bottom: -4px; font: 300 26px/1 var(--display); color: var(--ink); }
    .stage-posts .b-grow > b { display: block; font: 600 16px var(--sans); } .stage-posts .b-grow > small { color: var(--mute); font: 400 13px var(--sans); }
    .stage-posts .b-chips { margin-top: 8px; } .stage-posts .b-chips span { cursor: pointer; height: 30px; font-size: 13px; } .stage-posts .b-chips span:hover { background: rgba(28,26,27,.1); }
    .stage-acts { display: flex; gap: 8px; align-items: center; }
    .stage-acts .b-pill { height: 40px; padding: 0 16px 0 13px; font-size: 14px; }
    .stage-note { margin: 10px 0 0; color: var(--mute); font: 400 13px/1.4 var(--sans); } .stage-note b { color: var(--ink); font-weight: 600; }
    .stage-lead { margin: 0 0 14px; color: var(--mute); font: 400 14px/1.4 var(--sans); } .stage-lead b { color: var(--ink); font-weight: 600; }
    .stage-link { color: var(--mute); font: 400 13px var(--sans); border-bottom: 1px solid rgba(28,26,27,.2); cursor: pointer; }
    .stage-link:hover { color: var(--ink); }

    .stage-camps { display: flex; gap: 6px; flex-wrap: wrap; margin: 0 0 18px; }
    .stage-camps button { height: 34px; padding: 0 14px; border-radius: 17px; border: 1.5px solid rgba(28,26,27,.12); background: rgba(255,255,255,.7); font: 500 14px var(--sans); color: var(--mute); }
    .stage-camps button.on { color: var(--ink); border-color: var(--ink); } .stage-camps button em { font-style: normal; font-weight: 400; margin-left: 6px; }
    .stage-room { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 12px; }
    .stage-st { position: relative; padding-top: 16px; min-width: 0; }
    .stage-st::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 1.2px; transform-origin: left; background: repeating-linear-gradient(90deg, rgba(28,26,27,.34) 0 1px, transparent 1px 5px); }
    .stage-st.done::before { height: 3px; border-radius: 2px; background: var(--ink); }
    .stage-st.now::before { height: 3px; border-radius: 2px; background: linear-gradient(90deg, var(--g2), var(--g3)); }
    body.alive .stage-st::before { animation: stage-grow 700ms cubic-bezier(.2,.7,.2,1) both; animation-delay: calc(var(--i) * 70ms + 150ms); }
    @keyframes stage-grow { from { transform: scaleX(0); } }
    .stage-st > em { display: block; font: 300 34px/1 var(--display); font-style: normal; letter-spacing: -.02em; color: var(--pale); }
    .stage-st.done > em, .stage-st.now > em { color: var(--ink); }
    .stage-st > b { display: block; margin-top: 8px; font: 600 15px var(--sans); }
    .stage-st > small { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin-top: 4px; color: var(--mute); font: 400 13px/1.35 var(--sans); }
    .stage-st > i { display: inline-flex; align-items: center; gap: 5px; margin-top: 10px; font: 500 12px var(--sans); font-style: normal; color: var(--mute); }
    .stage-st.now > i, .stage-st.done > i { color: var(--ink); } .stage-st > i svg { width: 14px; height: 14px; }
    .stage-gate { display: inline-block; margin-top: 8px; height: 22px; padding: 0 9px; border-radius: 11px; border: 1px solid rgba(28,26,27,.2); font: 500 11px/20px var(--sans); color: var(--ink); }
    .stage-do { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: auto; padding-top: 22px; }
    .stage-do p { margin: 0 0 0 6px; color: var(--mute); font: 400 13px/1.4 var(--sans); }
    .stage-roomwrap { display: flex; flex-direction: column; flex: 1; }

    .stage-slots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; flex: 1; }
    .stage-slot { display: flex; flex-direction: column; padding: 16px; border-radius: 14px; background: rgba(255,255,255,.55); border: 1px solid rgba(28,26,27,.06); min-width: 0; }
    .stage-slot.skipped { background: transparent; border-style: dashed; } .stage-slot.skipped b, .stage-slot.skipped p { color: var(--pale); }
    .stage-slot .b-gl { width: 30px; height: 30px; } .stage-slot b { display: block; margin-top: 12px; font: 600 17px var(--sans); }
    .stage-slot small { color: var(--mute); font: 400 13px var(--sans); }
    .stage-slot p { margin: 10px 0 0; font: 400 13px/1.4 var(--sans); color: var(--muted); }
    .stage-slot footer { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; margin-top: auto; padding-top: 14px; font: 500 12px var(--sans); }
    .stage-slot footer .b-pill { height: 34px; padding: 0 12px 0 10px; font-size: 13px; } .stage-slot footer .b-pill svg { width: 16px; height: 16px; }
    .stage-slotacts { display: flex; align-items: center; gap: 10px; width: 100%; justify-content: space-between; }
    .stage-slot.made footer > span { display: inline-flex; align-items: center; gap: 4px; } .stage-slot.made footer > span svg { width: 14px; height: 14px; }

    .stage-gates { list-style: none; margin: 0; padding: 0; } .stage-gates li { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid rgba(28,26,27,.07); }
    .stage-gates li:first-child { border-top: 0; } .stage-gates .b-grow b { display: block; font: 600 15px var(--sans); } .stage-gates .b-grow small { color: var(--mute); font: 400 13px var(--sans); }
    .stage-gates .stage-gate { margin: 0; flex: none; }
    .stage-total { display: flex; align-items: baseline; gap: 12px; margin: 4px 0 8px; }
    .stage-total b { font: 300 72px/.9 var(--display); letter-spacing: -.03em; font-variant-numeric: tabular-nums; color: var(--ink); }
    .stage-total small { font: 400 15px var(--sans); color: var(--mute); }
    /* words over colour: Stage's solid pills sit on #F58A1F to #A94304; white on the worst stop (#F58A1F) is 2.4:1, so ink */
    .space-stage .b-pill.solid.r16-chromed, .space-stage .b-pill.solid.r16-chromed svg { color: var(--ink); }
  `);

  R16.space('stage', {
    line: 'Your best idea deserves a bigger stage.',
    fact: (ctx) => { const f = facts(ctx);
      return f.n ? `${num(f.n)} ${f.n === 1 ? 'campaign' : 'campaigns'} in the room; ${num(f.waiting.length)} ${f.waiting.length === 1 ? 'waits' : 'wait'} for a yes.`
        : `No campaign yet: ${num(f.posted)} posted, ${num(f.measured)} measured, ${num(f.marked)} marked “it worked”.`; },
    // the real app's Stage tabs (engine/lib/html.js STAGE_TABS): Campaigns, Drops
    tabs: [['Campaigns', ['hero', 'chain', 'gates', 'worked', 'parts', 'room', 'channels', 'paid']], ['Drops', ['drop', 'dropflow', 'dropnote']]],
    sections: [
      { id: 'today', title: 'Today', line: 'Where the bigger stage stands, and what waits for a yes.', blocks: ['hero', 'chain', 'gates'] },
      { id: 'start', title: 'It worked', line: 'A campaign starts only from a posted piece the team marks by hand. Vetto detects no winner.', blocks: ['worked', 'parts'] },
      { id: 'room', title: 'The room', line: 'Eight steps. Vetto proposes each one on a click; people edit, approve or veto it.', blocks: ['room'] },
      { id: 'channels', title: 'Channels', line: 'Only what Vetto makes. Each can be skipped; nothing is published or paid by itself.', blocks: ['channels', 'paid'] },
      { id: 'drops', title: 'Drops', line: 'Merch for the winners: a reservation page, no money taken. The reservations say whether to print.', blocks: ['drop', 'dropflow', 'dropnote'] },
    ],
    figures: (ctx) => { const f = facts(ctx);
      return [['Campaigns', f.n, 'in the room'], ['Marked “it worked”', f.marked, `of ${num(f.posted)} posted`], ['Waiting for a yes', f.waiting.length, f.unknown ? 'of the campaigns started here' : 'Gate 1 and Gate 2'], ['Drops', f.drops, `${num(f.res)} reservations`]]; },
    status: (ctx) => { const f = facts(ctx);
      return [['idle', f.n ? `${num(f.n)} ${f.n === 1 ? 'campaign' : 'campaigns'} in the room` : 'No campaign yet: nothing is marked “it worked”'],
        ['searching', `Reading ${num(f.posted)} posted pieces, ${num(f.measured)} measured`],
        ...(f.waiting.length ? [['speaking', `${f.waiting[0].name}: Gate ${STEPS[f.waiting[0].done].gate} waits for a yes`]] : [])]; },
    suggest: ['How do we start a campaign?', 'What waits for a yes?', 'Is there a drop?'],
    ask: [[/start|campaign|worked|winner/i, 'Start from a post that worked', 'Mark a posted piece “it worked”, then start a campaign from it.', { label: 'Show the posts', block: 'worked' }],
      [/yes|gate|wait|approve/i, 'Waiting for a yes', 'Gate 1 is the brief, Gate 2 the campaign idea. An owner or an editor approves.', { label: 'Show it', block: 'gates' }],
      [/drop|merch|reserv|print/i, 'Drops', `A reservation page for merch, unlocked by a code from the ${BN} app.`, { label: 'Open Drops', tab: 'Drops' }],
      [/channel|ads|paid|static|organic/i, 'Channels', 'Paid ads, organic series, banners and statics, merch.', { label: 'Show them', block: 'channels' }]],

    blocks: {
      // ---------- Today ----------
      hero: { title: 'Where Stage stands', shell: 'flush', cls: 'r5-hero', w: 5, h: 6,
        render: (ctx) => { const f = facts(ctx), c = f.sel;
          return T.hero({ big: f.n ? `${num(f.n)} ${f.n === 1 ? 'campaign' : 'campaigns'} in the room` : 'No campaign yet',
            status: f.waiting.length ? `${num(f.waiting.length)} ${f.waiting.length === 1 ? 'gate waits' : 'gates wait'} for a yes` : c ? `${num(c.done)} of 8 steps approved` : 'Starts from a post that worked',
            p: c ? c.done / 8 : 0, steps: 8, toLabel: 'channels', tag: !c || c.done < 7 ? 'None ready yet' : `${num(readyN(c))} ready`, line: 'Paid ads, organic series, statics, merch' }); } },
      chain: { title: 'From posted to bigger', sub: 'Where it stops', w: 4, h: 6,
        render: (ctx) => { const f = facts(ctx), inCamp = f.n;
          return CH.funnel([['Posted', f.posted], ['Measured', f.measured], ['Marked “it worked”', f.marked], ['In a campaign', inCamp]])
            + `<p class="stage-note">${f.measured ? `<b>${num(f.measured)} of ${num(f.posted)}</b> posted pieces are measured.` : `<b>Nothing is measured yet.</b> A piece can still be marked by hand; the room shows the numbers when they exist.`}</p>`; } },
      gates: { title: 'Waiting for a yes', sub: (ctx) => { const f = facts(ctx), n = f.waiting.length; return n ? `${num(n)} ${n === 1 ? 'gate' : 'gates'}` : f.unknown ? 'Not in the snapshot' : 'Zero'; }, w: 3, h: 6,
        render: (ctx) => { const f = facts(ctx);
          if (!f.waiting.length && f.unknown) return T.empty({ bold: `${num(f.unknown)} ${f.unknown === 1 ? 'campaign is' : 'campaigns are'} in the engine.`, line: 'This snapshot does not say which step they are at, so it cannot say which gate waits.' });
          if (!f.waiting.length) return T.empty({ bold: 'Nothing waits for a yes.', line: 'Gate 1 (the brief) and Gate 2 (the campaign idea) land here. An owner or an editor approves; someone else on the team can reopen it.' });
          return `<ol class="stage-gates">${f.waiting.map((c) => { const s = STEPS[c.done];
            return `<li><span class="stage-gate">Gate ${s.gate}</span><span class="b-grow"><b>${esc(s.label)}</b><small>${esc(c.name)}</small></span><button class="stage-link" data-stage-open="${esc(c.id)}">Open</button></li>`; }).join('')}</ol>`; },
        mount: (el, ctx) => { el.querySelectorAll('[data-stage-open]').forEach((b) => (b.onclick = () => { st(ctx).sel = b.dataset.stageOpen; ctx.save(); ctx.rerender(); setTimeout(() => ctx.go('room'), 60); })); } },

      // ---------- It worked: mark a posted piece, say what worked, start a campaign ----------
      worked: { title: 'Posted pieces', sub: (ctx) => { const f = facts(ctx); return `${num(f.posted)} posted · ${num(f.measured)} measured`; }, w: 8, h: 5,
        render: (ctx) => { const f = facts(ctx), s = f.s;
          if (!f.posts.length) return T.empty({ bold: 'Nothing posted yet.', line: 'A campaign starts from a posted piece. Zero so far.' });
          const shown = f.posts.slice(0, 4);
          return `<p class="stage-lead">${f.measured ? `${num(f.measured)} of ${num(f.posted)} are measured.` : `<b>None is measured yet.</b>`} Mark one “it worked” and say what worked; then it can grow into a campaign.</p>
            <ol class="stage-posts">${shown.map((p) => { const m = s.marks[p.key], inCamp = s.camps.find((c) => c.post === p.key), d = day(p.day);
              const acts = inCamp ? `<button class="stage-link" data-stage-open="${esc(inCamp.id)}">In the room · open it</button>`
                : m ? `<button class="stage-link" data-stage-unmark="${p.key}">Unmark</button>${T.pill('Start a campaign', { solid: true, ic: 'arrow', attrs: `data-stage-start="${p.key}"` })}`
                : T.pill('It worked', { ic: 'keep', attrs: `data-stage-mark="${p.key}"` });
              return `<li><span class="stage-date"><span><b>${d.getDate()}</b>${d.toLocaleDateString('en-GB', { month: 'short' })}</span></span>
                <span class="b-grow"><b>Post ${num(p.n)}</b><small>Posted ${dshort(p.day)} · ${f.measured ? 'numbers in Signal' : 'not measured yet'}${m ? ' · marked “it worked”' : ''}</small>
                ${m && !inCamp ? `<div class="b-chips" data-stage-parts="${p.key}">${PARTS.map((x) => `<span class="${m.parts.includes(x) ? 'on' : ''}" data-part="${x}">${cap(x)}</span>`).join('')}</div>` : ''}</span>
                <span class="stage-acts">${acts}</span></li>`; }).join('')}</ol>
            ${f.posts.length > shown.length ? `<p class="stage-note">and ${num(f.posts.length - shown.length)} more posted pieces</p>` : ''}`; },
        mount: (el, ctx) => { const s = st(ctx);
          el.querySelectorAll('[data-stage-mark]').forEach((b) => (b.onclick = () => { const was = snap(ctx), k = b.dataset.stageMark; s.marks[k] = { parts: [], at: Date.now() }; ctx.save(); ctx.rerender();
            ctx.toast('Marked “it worked”. Say what worked, then start a campaign.', [undo(ctx, was)]); }));
          el.querySelectorAll('[data-stage-unmark]').forEach((b) => (b.onclick = () => { const was = snap(ctx); delete s.marks[b.dataset.stageUnmark]; ctx.save(); ctx.rerender(); ctx.toast('Unmarked.', [undo(ctx, was)]); }));
          el.querySelectorAll('[data-stage-parts] span').forEach((c) => (c.onclick = () => { const m = s.marks[c.parentNode.dataset.stageParts], x = c.dataset.part;
            m.parts = m.parts.includes(x) ? m.parts.filter((y) => y !== x) : [...m.parts, x]; ctx.save(); ctx.rerender(); }));
          el.querySelectorAll('[data-stage-start]').forEach((b) => (b.onclick = () => { const was = snap(ctx), k = b.dataset.stageStart, p = facts(ctx).posts.find((x) => x.key === k), m = s.marks[k];
            const c = { id: `c${Date.now()}`, post: k, name: `From post ${p ? p.n : ''}`.trim(), from: `Post ${p ? p.n : ''}, ${p ? dshort(p.day) : ''}${m.parts.length ? ` · ${m.parts.join(', ')}` : ''}`, done: 0, skipped: {}, made: {}, at: Date.now() };
            s.camps.push(c); s.sel = c.id; ctx.save(); ctx.rerender(); setTimeout(() => ctx.go('room'), 60);
            ctx.toast(`Campaign “${c.name}” is in the room, at step 1: Proof.`, [undo(ctx, was)]); }));
          el.querySelectorAll('[data-stage-open]').forEach((b) => (b.onclick = () => { s.sel = b.dataset.stageOpen; ctx.save(); ctx.rerender(); setTimeout(() => ctx.go('room'), 60); })); } },
      parts: { title: 'What worked', sub: 'In the pieces marked', w: 4, h: 5,
        render: (ctx) => { const f = facts(ctx), marks = Object.values(f.s.marks), rows = PARTS.map((x) => [cap(x), marks.filter((m) => m.parts.includes(x)).length]).sort((a, b) => b[1] - a[1]);
          return CH.dots(rows) + `<p class="stage-note">${marks.length ? `From ${num(marks.length)} ${marks.length === 1 ? 'piece' : 'pieces'} marked here. Every part of the campaign keeps what worked.` : f.marked ? `${num(f.marked)} marked before; none says here what worked. The idea, the tension, the line, the format or the character.` : 'Nothing marked yet. The idea, the tension, the line, the format or the character: say which one.'}</p>`; } },

      // ---------- The room: the 8 steps of one campaign ----------
      room: { title: 'The room', sub: (ctx) => { const c = facts(ctx).sel; return c ? c.name : 'Empty'; }, cls: 'stage-roomb', w: 12, h: 4,
        render: (ctx) => { const f = facts(ctx), c = f.sel;
          if (!c) return T.empty({ bold: 'No campaign in the room.', line: f.n ? 'The engine holds campaigns this snapshot does not describe.' : 'It opens when a posted piece is marked “it worked” and a campaign is started from it.', action: 'Find a post that worked', attrs: 'data-stage-go="worked"' });
          const now = STEPS[c.done];
          const cells = STEPS.map((s, i) => { const k = i < c.done ? 'done' : i === c.done ? 'now' : '';
            return `<div class="stage-st ${k}" style="--i:${i}"><em>0${i + 1}</em><b>${esc(s.label)}</b><small>${esc(s.lead)}</small>${s.gate ? `<span class="stage-gate">Gate ${s.gate}</span><br>` : ''}<i>${k === 'done' ? `${svg('keep')}Approved` : k === 'now' ? (s.gate ? 'Waits for a yes' : 'Now') : 'Later'}</i></div>`; }).join('');
          const prev = c.done ? STEPS[c.done - 1] : null;
          const act = !now ? `<p>All 8 steps approved. The channels are ready to make.</p>`
            : now.gate ? `${T.pill('Veto the ' + now.label.toLowerCase(), { ic: 'veto', attrs: 'data-stage-veto' })}${T.pill(`Yes, approve Gate ${now.gate}`, { solid: true, ic: 'keep', attrs: 'data-stage-ok' })}<p>An owner or an editor approves; someone else on the team can reopen it. Vetto writes it on a click, about ${now.usd.toFixed(2)} USD.</p>`
            : `${T.pill(`Approve ${now.label.toLowerCase()}`, { solid: true, ic: 'keep', attrs: 'data-stage-ok' })}<p>Vetto writes it on a click, about ${now.usd.toFixed(2)} USD. People edit it, then approve.</p>`;
          return `<div class="stage-roomwrap">${f.camps.length > 1 ? `<div class="stage-camps">${f.camps.map((x) => `<button data-stage-sel="${esc(x.id)}" class="${x.id === c.id ? 'on' : ''}">${esc(x.name)}<em>${num(x.done)}/8</em></button>`).join('')}</div>` : ''}
            <div class="stage-room">${cells}</div><div class="stage-do">${act}${prev ? `<button class="stage-link" data-stage-reopen>Reopen ${esc(prev.label.toLowerCase())}</button>` : ''}</div></div>`; },
        mount: (el, ctx) => { const f = facts(ctx), c = f.sel, s = f.s;
          el.querySelectorAll('[data-stage-go]').forEach((b) => (b.onclick = () => ctx.go(b.dataset.stageGo)));
          el.querySelectorAll('[data-stage-sel]').forEach((b) => (b.onclick = () => { s.sel = b.dataset.stageSel; ctx.save(); ctx.rerender(); }));
          if (!c) return;
          const ok = el.querySelector('[data-stage-ok]'), veto = el.querySelector('[data-stage-veto]'), re = el.querySelector('[data-stage-reopen]');
          if (ok) ok.onclick = () => { const was = snap(ctx), step = STEPS[c.done]; change(ctx, c, { done: c.done + 1 });
            ctx.toast(step.gate ? `Gate ${step.gate} approved: ${step.label.toLowerCase()}.` : `${step.label} approved.`, [undo(ctx, was)]); };
          if (veto) veto.onclick = () => { const was = snap(ctx), step = STEPS[c.done]; s.turned += 1; ctx.save(); ctx.rerender();
            ctx.toast(`The ${step.label.toLowerCase()} is vetoed. It goes to the taste log; Vetto writes another.`, [undo(ctx, was)]); };
          if (re) re.onclick = () => { const was = snap(ctx), step = STEPS[c.done - 1]; change(ctx, c, { done: c.done - 1 });
            ctx.toast(`${step.label} reopened.`, [undo(ctx, was)]); }; } },

      // ---------- Channels ----------
      channels: { title: 'Channels', sub: (ctx) => { const c = facts(ctx).sel; return c ? `For “${c.name}”` : 'Four slots, none open yet'; }, w: 8, h: 5,
        render: (ctx) => { const c = facts(ctx).sel;
          return `<div class="stage-slots">${SLOTS.map((sl) => { const [k, word] = slotState(c, sl);
            const btn = !c ? '' : k === 'ready' ? T.pill('Make it', { solid: true, ic: 'plus', attrs: `data-stage-make="${sl.key}"` }) : '';
            const skip = !c || k === 'made' ? '' : `<button class="stage-link" data-stage-skip="${sl.key}">${k === 'skipped' ? 'Bring back' : 'Skip'}</button>`;
            return `<div class="stage-slot ${k}">${ctx.glyph(sl.gl)}<b>${esc(sl.label)}</b><small>${esc(sl.sub)}</small><p>${esc(sl.what)}</p>
              <footer><span>${k === 'made' ? svg('keep') : ''}${esc(word)}</span>${btn || skip ? `<span class="stage-slotacts">${skip}${btn}</span>` : ''}</footer></div>`; }).join('')}</div>`; },
        mount: (el, ctx) => { const c = facts(ctx).sel; if (!c) return;
          el.querySelectorAll('[data-stage-skip]').forEach((b) => (b.onclick = () => { const was = snap(ctx), k = b.dataset.stageSkip, sk = { ...(c.skipped || {}) }, label = SLOTS.find((x) => x.key === k).label;
            if (sk[k]) delete sk[k]; else sk[k] = Date.now(); change(ctx, c, { skipped: sk });
            ctx.toast(sk[k] ? `${label} skipped for ${c.name}. The no goes to the taste log.` : `${label} is back.`, [undo(ctx, was)]); }));
          el.querySelectorAll('[data-stage-make]').forEach((b) => (b.onclick = () => { const was = snap(ctx), k = b.dataset.stageMake, label = SLOTS.find((x) => x.key === k).label;
            change(ctx, c, { made: { ...(c.made || {}), [k]: Date.now() } });
            ctx.toast(k === 'merch' ? 'A drop is made for the merch slot. It waits in Drops; no money is taken.' : `${label}: handed to the maker. Nothing is published or paid by itself.`, [undo(ctx, was)]); })); } },
      paid: { title: 'Paid ads', head: false, w: 4, h: 5,
        render: (ctx) => { const f = facts(ctx), made = f.camps.filter((c) => c.made && c.made.ads).length;
          return T.insight({ title: 'Paid ads', glyph: 'boost', small: 'Never paid without a yes',
            text: `${f.ads ? `${num(f.ads)} ad ${f.ads === 1 ? 'suggestion is' : 'suggestions are'} written.` : 'No ad suggestion yet.'} An ad goes out only after the team sees the cost and says yes.`,
            split: [['Suggested', f.ads], ['From campaigns', made]] }); } },

      // ---------- Drops ----------
      drop: { title: 'Reservations', sub: 'The total', w: 5, h: 5,
        render: (ctx) => { const f = facts(ctx);
          // the snapshot holds the total only (zero today), no split by product: one honest total, never a made-up split
          return `<div class="stage-total">${count(f.res)}<small>${f.res === 1 ? 'reservation' : 'reservations'} in all</small></div><p class="stage-note"><b>${num(f.res)} reservations</b> on ${num(f.drops)} ${f.drops === 1 ? 'drop' : 'drops'}. No money is taken; the reservations say whether to print.</p>`; } },
      dropflow: { title: 'A drop, step by step', shell: 'flush', w: 4, h: 5,
        render: (ctx) => { const f = facts(ctx), has = f.drops > 0;
          return T.checklist({ title: 'A drop, step by step', line: has ? `${num(f.drops)} ${f.drops === 1 ? 'drop' : 'drops'} made. Now the reservations.` : 'No drop yet. It comes from a campaign’s merch slot.',
            items: [['The campaign line on the product', has], ['Product and sizes', has], [`A code from the ${BN} app`, has], ['Reservations come in', f.res > 0], ['Print, or not: the team decides', false]] }); } },
      dropnote: { title: 'Vetto noticed', head: false, w: 3, h: 5,
        render: (ctx) => { const f = facts(ctx);
          return T.insight({ title: 'Vetto noticed', glyph: 'campaign', small: 'How a drop counts',
            text: `A drop is unlocked by a code shown in the ${BN} app, so every reservation needs the app: it counts toward downloads.`,
            split: [['Drops', f.drops], ['Reservations', f.res]] }); } },
    },
  });
})();
