// Atlas, round 16 (2 Nov 2026): where does it all sit? The accounts and the funnel map (TOFU, MOFU, BOFU), the batches
// by level, the flows from analysis to scaling, and the TikTok link. The UI is neutral (paper, white, ink); the seven
// colours live only inside gradients (the hero's contour map, the selected item's border, the one value of a chart).
// Data: VETTO_DATA (accounts, batches, units, productions, metrics, tables). Nothing is invented: a zero is said as zero.
// What the team picks here (a batch, an account, a flow, a step) is kept in ctx.state (localStorage vetto-r16-state-atlas).
(() => {
  const { D, T, CH, esc, num, count } = R16;
  const LEVELS = [['TOFU', 'Top', 'they find us'], ['MOFU', 'Middle', 'they like us'], ['BOFU', 'Bottom', 'they download']];
  const accs = D.accounts || [], bats = D.batches || [];
  const of = (a) => bats.filter((b) => b.account === a.id);
  const lvl = (l) => bats.filter((b) => b.level === l).length;
  const withBatch = accs.filter((a) => of(a).length), without = accs.filter((a) => !of(a).length);
  // what only the "map in numbers" block shows: the cells of the map (account × level) left empty, the accounts that
  // cover all three levels, the subjects that run on more than one account, the batches with no subject, the busiest account
  const levelsOf = (a) => new Set(of(a).map((b) => b.level));
  const cells = accs.length * 3, filled = accs.reduce((s, a) => s + levelsOf(a).size, 0), emptyCells = cells - filled;
  const fullFunnel = accs.filter((a) => levelsOf(a).size === 3).length;
  const subjAccs = bats.filter((b) => b.subject && b.subject !== 'Untitled').reduce((m, b) => m.set(b.subject, (m.get(b.subject) || new Set()).add(b.account)), new Map());
  const sharedSubj = [...subjAccs.values()].filter((s) => s.size > 1).length;
  const untitled = bats.filter((b) => !b.subject || b.subject === 'Untitled').length;
  const busiest = accs.reduce((m, a) => (of(a).length > (m ? of(m).length : 0) ? a : m), null), busiestN = busiest ? of(busiest).length : 0;
  const planned = accs.reduce((s, a) => s + (+a.daily_target || 0), 0);
  const posted = (D.units && D.units.posted) || 0, measured = (D.metrics && D.metrics.postsMeasured) || 0, linked = (D.tables && D.tables.tiktok_accounts) || 0;
  const lastPosted = (D.postedOn || []).slice().sort().pop();
  const day = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
  const narrowest = () => { const c = LEVELS.map(([l]) => [l, lvl(l)]), m = Math.min(...c.map((x) => x[1])); return c.filter((x) => x[1] === m).map((x) => x[0]); };
  const and = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const lead = () => { const r = LEVELS.map(([l]) => [l, lvl(l)]).sort((a, b) => b[1] - a[1]); if (!r[0][1]) return 'No batch on the funnel yet';
    const top = r.filter((x) => x[1] === r[0][1]).map((x) => x[0]); return top.length === 1 ? `${top[0]} leads the funnel` : top.length === 3 ? 'The three levels are even' : `${and(top)} lead the funnel`; };

  // ---------- the steps of a flow (round15/atlas.js), each with what the data says about it today ----------
  const named = (b) => b.subject && b.subject !== 'Untitled';
  const subjects = new Set(bats.filter(named).map((b) => b.subject)).size;
  const verdicts = ((D.tables && (D.tables.decisions || 0) + (D.tables.gate_votes || 0) + (D.tables.taste_reasons || 0)) || 0);
  const STEP = {
    listen: { t: 'Listen', g: 'listen', min: 10, does: 'Picks saves from Radar and winning ads that fit the account.', fact: () => `${num(D.radar.saves)} saves in Radar`, done: () => D.radar.saves > 0 },
    analyse: { t: 'Analyse', g: 'search', min: 15, does: 'Reads every save by its four parts: style, layout, copy, strategy.', fact: () => `${num(D.radar.topics.length)} topics read`, done: () => D.radar.topics.length > 0 },
    meaning: { t: 'Meaning', g: 'decide', min: 5, does: 'Names the meaning to scale: an idea, a pain, a topic, a joke.', fact: () => `${num(subjects)} subjects on the board`, done: () => bats.length > 0 },
    // a verdict is recorded only in decisions, gate votes and the taste log; today all are zero, so a made piece is the
    // only sign that someone said yes, and the step says so ("inferred"), never "done" as a fact
    veto: { t: 'Your veto', g: 'veto', min: 5, does: `${and(D.people || [])} keep or veto, with an optional why. Every no goes to the taste log.`,
      fact: () => (verdicts ? `${num(verdicts)} verdicts recorded` : D.productions.status.done > 0 ? `no verdict recorded; ${num(D.productions.status.done)} made imply a yes` : 'no verdict recorded yet'),
      done: () => verdicts > 0 || D.productions.status.done > 0, inferred: () => !verdicts },
    adapt: { t: 'Adapt', g: 'adapt', min: 20, does: 'One direction for every part, then a script. Remix, never a copy.', fact: () => `${num(D.units.scripted)} scripted`, done: () => D.units.scripted > 0 },
    make: { t: 'Make', g: 'make', min: 45, paid: true, does: 'Video, carousel or static. Shows the cost first and waits for a yes.', fact: () => `${num(D.productions.status.done)} made`, done: () => D.productions.status.done > 0 },
    post: { t: 'Post', g: 'post', min: 10, does: 'Sends drafts to the account with its tracked link, ready to post from the phone.', fact: () => `${num(posted)} posted`, done: () => posted > 0 },
    measure: { t: 'Measure', g: 'measure', min: 5, does: 'Ties each post to its numbers: views, saves, follows, downloads from the link.', fact: () => `${num(measured)} measured`, done: () => measured > 0 },
    wait: { t: 'Wait', g: 'wait', min: 0, does: 'The flow sleeps and wakes by itself when the numbers arrive. Nothing runs meanwhile.', fact: () => (measured ? 'numbers are in' : 'no numbers to wait for yet'), done: () => measured > 0 },
    scale: { t: 'Kill or scale', g: 'approve', min: 10, does: 'Kills what did not move, raises the winner, asks for two or three iterations of it.', fact: () => `${num(D.tables.content_worked)} marked “it worked”`, done: () => D.tables.content_worked > 0 },
    boost: { t: 'Boost', g: 'boost', min: 5, paid: true, does: 'Promotes the post for views and follows. Spends money, so it always asks first.', fact: () => 'none recorded in Vetto', done: () => false },
    campaign: { t: 'Campaign', g: 'campaign', min: 30, does: 'Takes the winning meaning into the campaign room: brief, idea, routes, channels, two gates.', fact: () => `${num(D.campaigns)} campaigns`, done: () => D.campaigns > 0 },
  };
  // the three ready flows; each step sits in a stage: 0 analysis, 1 production, 2 scaling
  const FLOWS = [
    ['From Radar to post', 'Three saves become three posts, and the winner climbs.', [['listen', 0], ['analyse', 0], ['meaning', 0], ['veto', 0], ['adapt', 1], ['make', 1], ['veto', 1], ['post', 1], ['measure', 2], ['wait', 2], ['scale', 2], ['boost', 2]]],
    ['Monday batch', 'One meaning, five pieces, all boosted, the strong ones kept.', [['meaning', 0], ['listen', 0], ['analyse', 0], ['veto', 0], ['adapt', 1], ['make', 1], ['veto', 1], ['post', 1], ['measure', 2], ['boost', 2], ['wait', 2], ['scale', 2]]],
    ['Winner to campaign', 'A post that worked gets variants, a bigger budget and its own campaign.', [['measure', 0], ['meaning', 0], ['veto', 0], ['adapt', 1], ['make', 1], ['veto', 1], ['boost', 2], ['wait', 2], ['scale', 2], ['campaign', 2], ['veto', 2]]],
  ];
  const STAGES = ['Analysis', 'Production', 'Scaling'];
  // where a flow stands: every step done up to the first that is not; that one is now, the rest sleep
  const route = (fi) => { const f = FLOWS[fi] || FLOWS[0]; let stop = -1;
    const steps = f[2].map(([k, row], i) => { const d = STEP[k].done(); if (!d && stop < 0) stop = i; return { k, row, ...STEP[k], state: d && (stop < 0 || i < stop) ? 'done' : '' }; });
    steps.forEach((s, i) => { if (i === stop) s.state = 'now'; else if (s.state !== 'done') s.state = 'sleep'; });
    return { name: f[0], line: f[1], steps, stop }; };
  const st = (ctx) => { const s = ctx.state; s.flow ??= 0; return s; };
  const dur = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`);
  // a block plays its entrance once a visit; a re-render after a click keeps it still
  const played = new Set();
  const anim = (id) => (played.has(id) ? '' : 'atlas-anim');
  const mark = (id) => setTimeout(() => played.add(id), 50);

  R16.css('atlas', `
    .atlas-spec { --sp: linear-gradient(90deg, var(--spec)); }
    /* the funnel map: levels down, accounts across */
    .atlas-map { --n: 4; display: grid; grid-template-columns: 150px repeat(var(--n), minmax(0, 1fr)); flex: 1; margin-top: 4px; }
    .atlas-map > * { min-width: 0; }
    .atlas-mh { display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; padding: 0 12px 12px; border-radius: 12px 12px 0 0; text-align: left; transition: background 200ms var(--ease); }
    .atlas-mh b { font: 500 15px/1.2 var(--sans); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .atlas-mh small { color: var(--mute); font: 400 13px var(--sans); }
    button.atlas-mh:hover { background: rgba(28,26,27,.04); }
    .atlas-mh.on::after { content: ""; display: block; height: 2px; margin: 8px -12px -14px; border-radius: 1px; background: linear-gradient(90deg, var(--spec)); }
    .atlas-lv { display: flex; flex-direction: column; justify-content: center; gap: 2px; padding: 14px 12px 14px 0; border-top: 1px solid rgba(28,26,27,.09); }
    .atlas-lv b { font: 300 30px/1 var(--display); letter-spacing: -.01em; } .atlas-lv small { color: var(--mute); font: 400 13px var(--sans); } .atlas-lv small strong { color: var(--ink); font-weight: 500; }
    .atlas-cell { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 6px; padding: 12px 10px; border-top: 1px solid rgba(28,26,27,.09); border-left: 1px solid rgba(28,26,27,.06); transition: background 200ms var(--ease); }
    /* a picked account: its column is one ink-tinted strip from the name down, the other columns step back */
    .atlas-cell.col, .atlas-map.lit .atlas-mh.on { background: rgba(28,26,27,.06); }
    .atlas-cell.col.end { border-radius: 0 0 12px 12px; }
    .atlas-map.lit .atlas-cell:not(.col), .atlas-map.lit button.atlas-mh:not(.on) { opacity: .4; transition: opacity 200ms var(--ease), background 200ms var(--ease); }
    .atlas-map.lit .atlas-cell:not(.col):hover, .atlas-map.lit button.atlas-mh:not(.on):hover { opacity: .8; }
    .atlas-none { width: 100%; border-top: 1px dotted rgba(28,26,27,.3); height: 0; }
    .atlas-b { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; min-height: 32px; padding: 4px 12px 4px 5px; border-radius: 16px; border: 1.5px solid rgba(28,26,27,.12); background: #fff; font: 400 13px var(--sans); text-align: left; transition: border-color 200ms var(--ease); }
    .atlas-b:hover { border-color: rgba(28,26,27,.4); }
    .atlas-b > b { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 11px; background: #EFEEEB; font: 600 12px var(--sans); }
    .atlas-b > span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.25; }
    .atlas-b.on { border-color: transparent; background: linear-gradient(#fff, #fff) padding-box, linear-gradient(90deg, var(--spec)) border-box; font-weight: 500; }
    .atlas-mfoot { display: flex; align-items: baseline; gap: 10px; margin-top: 14px; padding-top: 14px; border-top: 1px solid rgba(28,26,27,.09); font: 400 14px/1.4 var(--sans); color: var(--mute); }
    .atlas-mfoot b { color: var(--ink); font-weight: 500; } .atlas-mfoot button { margin-left: auto; flex: none; color: var(--mute); font: 400 13px var(--sans); border-bottom: 1px solid rgba(28,26,27,.2); }
    .atlas-anim .atlas-b, .atlas-anim .atlas-none { opacity: 0; }
    .r16-b.in .atlas-anim .atlas-b { animation: atlasPop .55s cubic-bezier(.34,1.56,.64,1) both; animation-delay: calc(.25s + var(--i, 0) * 45ms); }
    .r16-b.in .atlas-anim .atlas-none { animation: atlasLine .7s var(--rise) both; animation-delay: calc(.25s + var(--i, 0) * 45ms); transform-origin: left; }
    @keyframes atlasPop { from { opacity: 0; transform: translateY(6px) scale(.9); } to { opacity: 1; transform: none; } }
    @keyframes atlasLine { from { opacity: 0; transform: scaleX(0); } to { opacity: 1; transform: none; } }
    /* accounts */
    .atlas-accs { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 12px; flex: 1; }
    /* a card is a button: the app's buttons centre what they hold, a card keeps it to the left and full width */
    .atlas-acc { display: flex; flex-direction: column; align-items: stretch; min-width: 0; white-space: normal; padding: 16px 18px; border-radius: 14px; border: 1.5px solid transparent; background: rgba(255,255,255,.6); text-align: left; transition: background 200ms var(--ease), border-color 200ms var(--ease); }
    .atlas-acc:hover { background: #fff; }
    .atlas-acc.on { background: linear-gradient(#fff, #fff) padding-box, linear-gradient(90deg, var(--spec)) border-box; }
    .atlas-acc > small { color: var(--mute); font: 400 13px var(--sans); }
    /* the name wraps inside its card: six accounts side by side leave a narrow column, and a name can be long */
    .atlas-acc h4 { margin: 6px 0 12px; font: var(--t-28); letter-spacing: -.02em; overflow-wrap: anywhere; text-wrap: balance; }
    .atlas-acc ul { list-style: none; margin: 0; padding: 0; } .atlas-acc li { display: flex; justify-content: space-between; padding: 7px 0; border-top: 1px solid rgba(28,26,27,.08); font: 400 14px var(--sans); }
    .atlas-acc li span { color: var(--mute); } .atlas-acc li b { font-weight: 500; }
    .atlas-tally { display: grid; gap: 6px; margin-top: auto; padding-top: 14px; }
    .atlas-tally div { display: grid; grid-template-columns: 44px 1fr 18px; align-items: center; gap: 8px; font: 400 12px var(--sans); color: var(--mute); }
    .atlas-tally div em { font-style: normal; text-align: right; color: var(--ink); font-weight: 500; }
    .atlas-tally i b { display: block; height: 3px; width: var(--w); border-radius: 2px; background: #1C1A1B; }
    .atlas-tally i { display: flex; align-items: center; height: 8px; background: linear-gradient(90deg, rgba(28,26,27,.3) 1px, transparent 1px) 0 50% / 4px 1px repeat-x; }
    .atlas-acc .atlas-nob { margin-top: auto; padding-top: 14px; font: 400 14px var(--sans); color: var(--mute); } .atlas-acc .atlas-nob b { color: var(--ink); font-weight: 500; }
    .atlas-anim .atlas-acc { opacity: 0; }
    .r16-b.in .atlas-anim .atlas-acc { animation: atlasRise .8s var(--rise) both; animation-delay: calc(.15s + var(--i, 0) * 90ms); }
    .r16-b.in .atlas-anim .atlas-tally b { animation: atlasLine .9s var(--rise) both; animation-delay: calc(.5s + var(--i, 0) * 90ms); transform-origin: left; }
    @keyframes atlasRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
    .atlas-note { margin: 12px 0 0; color: var(--mute); font: 400 14px/1.4 var(--sans); } .atlas-note b { color: var(--ink); font-weight: 500; }
    /* flows: one route across the three stages */
    .atlas-fl .b-chips span { cursor: pointer; height: 36px; padding: 0 16px; } .atlas-fl .b-chips span:hover { background: rgba(28,26,27,.1); }
    .atlas-fl .b-chips span.on { background: #fff; box-shadow: inset 0 0 0 1.5px #1C1A1B; }
    .atlas-fl-line { margin: 12px 0 0; color: var(--mute); font: 400 14px var(--sans); }
    .atlas-route { --n: 12; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); margin-top: 22px; }
    .atlas-stg { display: flex; flex-direction: column; gap: 6px; padding: 0 6px 14px; font: 500 13px var(--sans); }
    .atlas-stg::after { content: ""; height: 6px; border: 1px solid rgba(28,26,27,.22); border-bottom: 0; border-radius: 4px 4px 0 0; }
    .atlas-n { position: relative; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 0 2px; text-align: center; font: 400 12px/1.25 var(--sans); color: var(--mute); }
    .atlas-n::before { content: ""; position: absolute; top: 22px; left: 0; right: 0; border-top: 1px dotted rgba(28,26,27,.4); z-index: 0; }
    .atlas-n.done::before { border-top: 1.5px solid #1C1A1B; }
    .atlas-n:first-of-type::before { left: 50%; } .atlas-n:last-child::before { right: 50%; }
    .atlas-n > i { position: relative; z-index: 1; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 22px; border: 1.5px solid #1C1A1B; background: #fff; transition: transform 200ms var(--ease); }
    .atlas-n > i svg { width: 26px; height: 26px; }
    .atlas-n.sleep > i { border: 1.5px dashed rgba(28,26,27,.35); } .atlas-n.sleep > i svg { opacity: .4; }
    .atlas-n.now > i { border-color: transparent; background: linear-gradient(#fff, #fff) padding-box, conic-gradient(from var(--run, 0deg), #FF2A2A, #FF9F45, #FFD81F, #1FEA6E, #3DDCFF, #3D1CFF, #FF4CB5, #FF2A2A) border-box; border-width: 2.5px; animation: run 3.2s linear infinite; }
    .atlas-n.done, .atlas-n.now { color: var(--ink); } .atlas-n.now b { font-weight: 700; }
    .atlas-n b { font-weight: 500; } .atlas-n em { font-style: normal; font-size: 11px; color: var(--mute); }
    .atlas-n:hover > i { transform: translateY(-2px); } .atlas-n.pick b { text-decoration: underline 1.5px; text-underline-offset: 4px; }
    .atlas-anim .atlas-n { opacity: 0; }
    .r16-b.in .atlas-anim .atlas-n { animation: atlasPop .55s cubic-bezier(.34,1.56,.64,1) both; animation-delay: calc(.2s + var(--i, 0) * 70ms); }
    .atlas-fl-foot { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 20px; margin-top: auto; padding-top: 16px; border-top: 1px solid rgba(28,26,27,.09); }
    .atlas-fl-foot h4 { margin: 0; font: 300 28px/1.1 var(--display); letter-spacing: -.01em; } .atlas-fl-foot p { margin: 0; grid-column: 1; color: var(--mute); font: 400 14px/1.4 var(--sans); }
    .atlas-fl-foot dl { grid-row: 1 / span 2; grid-column: 2; display: flex; gap: 22px; margin: 0; } .atlas-fl-foot dl div { display: flex; flex-direction: column; gap: 2px; }
    .atlas-fl-foot dt { color: var(--mute); font: 400 12px var(--sans); } .atlas-fl-foot dd { margin: 0; font: 500 15px var(--sans); }
    .atlas-wrap { display: flex; flex-direction: column; flex: 1; }
    /* the TikTok link */
    .atlas-scopes .b-tbl td:nth-child(2) { color: var(--mute); font-weight: 400; font-size: 14px; }
    .atlas-scopes .b-st.off { background: none; box-shadow: inset 0 0 0 1px rgba(28,26,27,.2); color: var(--mute); font-weight: 400; }
    /* batches by level: the funnel at the top, where each level sits, the reading at the foot (no empty half card) */
    .atlas-lvls { display: flex; flex-direction: column; flex: 1; }
    .atlas-lvls .r5ch { margin-top: 0; padding-top: 6px; }
    .atlas-where { list-style: none; margin: 14px 0 0; padding: 0; }
    .atlas-where li { display: grid; grid-template-columns: 52px 1fr; gap: 10px; padding: 9px 0; border-top: 1px solid rgba(28,26,27,.08); font: 400 14px/1.35 var(--sans); }
    .atlas-where li b { font-weight: 500; } .atlas-where li span { color: var(--mute); }
    .atlas-lvls .atlas-note { margin-top: auto; padding-top: 14px; }
    /* the frame on Atlas: flat colour only on the corner drawing, so the hero's dots are ink (the line between them keeps
       the spectrum gradient); words cannot sit on the moving spectrum (white fails on yellow, ink on indigo), so the big
       number keeps the neutral dark field and its white words, and its bar carries the spectrum */
    body.space-atlas .r5-dots i.on { background: #1C1A1B; }
    .space-atlas .r5-kc.big.r16-chromed > .al-bg { display: none; }
    .space-atlas .r5-kc.big.r16-chromed .r5-line i { background: linear-gradient(90deg, var(--spec)) !important; }
    body.still .atlas-anim *, body.still .atlas-n > i { animation: none !important; opacity: 1 !important; }
  `);

  // the funnel map: one row per level, one column per account; a batch is a pill with its letter (P, C, A)
  const map = (ctx) => { const s = st(ctx);
    let k = 0;
    const head = accs.map((a) => `<button class="atlas-mh ${s.acc === a.id ? 'on' : ''}" data-atlas-acc="${a.id}" title="Show ${esc(a.name)} on the map"><b>${esc(a.name)}</b><small>${num(of(a).length)} ${of(a).length === 1 ? 'batch' : 'batches'} · ${num(a.daily_target)} a day</small></button>`).join('');
    const lit = accs.some((a) => a.id === s.acc);
    const rows = LEVELS.map(([l, pos, say], li) => `<div class="atlas-lv"><b>${l}</b><small><strong>${pos}</strong> · ${say}</small></div>${accs.map((a) => { const bs = of(a).filter((b) => b.level === l);
      return `<div class="atlas-cell ${s.acc === a.id ? `col ${li === LEVELS.length - 1 ? 'end' : ''}` : ''}">${bs.length ? bs.map((b) => `<button class="atlas-b ${s.sel === b.id ? 'on' : ''}" data-atlas-b="${b.id}" style="--i:${k++}" title="Batch ${esc(b.letter)} · ${esc(b.subject)}"><b>${esc(b.letter)}</b><span>${esc(b.subject)}</span></button>`).join('') : `<span class="atlas-none" style="--i:${k++}"></span>`}</div>`; }).join('')}`).join('');
    const b = bats.find((x) => x.id === s.sel), a = b && accs.find((x) => x.id === b.account);
    const twins = b ? bats.filter((x) => x.id !== b.id && x.subject === b.subject && b.subject !== 'Untitled') : [];
    const foot = b ? `<span><b>Batch ${esc(b.letter)} · ${esc(b.subject)}</b> sits on ${esc(a ? a.name : 'no account')}, ${esc(b.level)}.${twins.length ? ` The same subject is also on ${esc(and(twins.map((x) => `${(accs.find((y) => y.id === x.account) || {}).name || '?'} ${x.level}`)))}.` : ' No other batch has this subject.'}</span><button data-atlas-clear>clear</button>`
      : bats.length ? `<span>Pick a batch to see where else its subject sits. Pick an account name to light its column.</span>` : `<span><b>No batch on the board yet.</b> Batches arrive from Studio, each on an account and a level.</span>`;
    return `<div class="atlas-wrap ${anim('map')}"><div class="atlas-map ${lit ? 'lit' : ''}" style="--n:${accs.length}"><div class="atlas-mh"></div>${head}${rows}</div><div class="atlas-mfoot">${foot}</div></div>`; };

  // the way to the map from a toast: scroll to it when it is on the page; bring it back when it was vetoed; open the Map
  // tab when the tab filter hides it; no button at all when this page has no Atlas map to reach (Atlas blocks added elsewhere)
  const mapAction = (ctx) => {
    if (ctx.here !== 'atlas') return [];
    const q = (s) => document.querySelector(s);
    if (q('.r16-b[data-id="map"]')) return [{ label: 'Show the map', run: () => ctx.go('map') }];
    if (q('[data-restore="map"]')) return [{ label: 'Bring back the map', run: () => { const b = q('[data-restore="map"]'); if (b) b.click(); } }];
    if (q('[data-tab="Map"]')) return [{ label: 'Open the map', run: () => { const t = q('[data-tab="Map"]'); if (t) { t.click(); setTimeout(() => ctx.go('map'), 80); } } }];
    return [];
  };

  const flows = (ctx) => { const s = st(ctx), r = route(s.flow), pick = s.step != null && r.steps[s.step] ? s.step : Math.max(0, r.stop), p = r.steps[pick];
    const spans = STAGES.map((n, i) => [n, r.steps.filter((x) => x.row === i).length]).filter((x) => x[1]);
    const work = r.steps.reduce((m, x) => m + x.min, 0);
    return `<div class="atlas-wrap ${anim('flows')}">${T.chips(FLOWS.map((f, i) => [f[0], f[2].length]), s.flow)}<p class="atlas-fl-line">${esc(r.line)} Our estimate, not measured: about ${dur(work)} of work, then it sleeps until numbers come.</p>
      <div class="atlas-route" style="--n:${r.steps.length}">${spans.map(([n, c]) => `<span class="atlas-stg" style="grid-column:span ${c}">${esc(n)}</span>`).join('')}
        ${r.steps.map((x, i) => `<button class="atlas-n ${x.state} ${i === pick ? 'pick' : ''}" data-atlas-step="${i}" style="--i:${i}" aria-pressed="${i === pick}"><i>${R16.glyph(x.g)}</i><b>${esc(x.t)}</b><em>${x.state === 'now' ? 'stops here' : x.state === 'done' ? (x.inferred && x.inferred() ? 'inferred' : 'done') : 'waits'}</em></button>`).join('')}</div>
      <div class="atlas-fl-foot"><h4>${esc(p.t)}</h4><p>${esc(p.does)}</p><dl><div><dt>Today</dt><dd>${esc(p.fact())}</dd></div><div><dt>Work, estimated</dt><dd>${p.min ? dur(p.min) : 'sleeps'}</dd></div><div><dt>Money</dt><dd>${p.paid ? 'asks first' : 'none'}</dd></div></dl></div></div>`; };

  R16.space('atlas', {
    line: 'Your whole brand, on one map.',
    fact: () => `${num(accs.length)} accounts, ${num(bats.length)} batches. ${without.length ? `${and(without.map((a) => a.name))} ${without.length === 1 ? 'carries' : 'carry'} no batch yet.` : 'Every account carries a batch.'}`,
    // the real app's Atlas tabs (engine/lib/html.js ATLAS_TABS: Accounts, TikTok) plus Map and Flows from the prototype
    tabs: [['Map', ['hero', 'kpis', 'map', 'levels']], ['Accounts', ['accounts', 'targets', 'coverage']], ['Flows', ['flows', 'stops']], ['TikTok', ['link', 'scopes']]],
    sections: [
      { id: 'today', title: 'Today', line: 'Where it all sits.', blocks: ['hero', 'kpis'] },
      { id: 'map', title: 'Map', line: 'Every batch on its account and its level of the funnel.', blocks: ['map', 'levels'] },
      { id: 'accounts', title: 'Accounts', line: 'The accounts the pieces are posted on.', blocks: ['accounts', 'targets', 'coverage'] },
      { id: 'flows', title: 'Flows', line: 'From analysis to scaling, and where each flow stops today.', blocks: ['flows', 'stops'] },
      { id: 'tiktok', title: 'TikTok', line: 'The TikTok link and what it may do.', blocks: ['link', 'scopes'] },
    ],
    figures: () => [['Accounts', accs.length, 'on TikTok'], ['Batches', bats.length, 'on the board'], ['Posts a day', planned, 'planned, all accounts'],
      ['Posted', posted, lastPosted ? `last on ${day(lastPosted)}` : 'none yet'], ['Measured', measured, measured ? 'posts with numbers' : 'none yet']],
    status: (ctx) => { const r = route(st(ctx).flow), now = r.steps[r.stop];
      return [['idle', `${num(accs.length)} accounts, ${num(bats.length)} batches on the map`], ['searching', `Reading the board: ${num(lvl('TOFU'))} TOFU, ${num(lvl('MOFU'))} MOFU, ${num(lvl('BOFU'))} BOFU`],
        ...(without.length ? [['speaking', `${and(without.map((a) => a.name))} ${without.length === 1 ? 'has' : 'have'} no batch yet`]] : []),
        ...(now ? [['speaking', `${r.name} stops at ${now.t}`]] : [])]; },
    suggest: ['Where does it all sit?', 'Which account has no batch?', 'Where does the flow stop?', 'Is TikTok linked?'],
    ask: [[/map|funnel|tofu|mofu|bofu|sit|level/i, 'The funnel map', 'Every batch on its account and its level.', { label: 'Show the map', block: 'map' }],
      [/account|no batch|target/i, 'The accounts', `${without.length ? `${and(without.map((a) => a.name))} carry no batch yet.` : 'Every account carries a batch.'}`, { label: 'Open Accounts', tab: 'Accounts' }],
      [/flow|stop|scale|boost|step/i, 'Where the flow stops', 'The step in colour is where it waits.', { label: 'Show the flows', block: 'flows' }],
      [/tiktok|link|connect|scope/i, 'The TikTok link', `${num(linked)} of ${num(accs.length)} accounts linked to Vetto.`, { label: 'Open TikTok', tab: 'TikTok' }]],

    blocks: {
      // Today: the hero over the moving contour map; its dots are how many accounts carry a batch
      hero: { title: 'Where it all sits', shell: 'flush', cls: 'r5-hero', w: 5, h: 6,
        render: () => T.hero({ big: `${num(accs.length)} accounts, ${num(bats.length)} batches, one map`, status: lead(), p: accs.length ? withBatch.length / accs.length : 0,
          toLabel: 'posting on', tag: 'TikTok', line: `${num(withBatch.length)} of ${num(accs.length)} accounts carry a batch` }) },
      kpis: { title: 'The map in numbers', shell: 'bare', w: 7, h: 6,
        // figures the row above does not show; each bar is the share of the whole its label names
        render: () => { const of_ = (v, t) => (t ? v / t : 0), nSubj = subjAccs.size;
          return T.kpis([['Empty cells on the map', emptyCells, of_(emptyCells, cells), '',
              cells ? `${num(emptyCells)} of the ${num(cells)} cells (${num(accs.length)} accounts × 3 levels) carry no batch yet. The bar is that share.` : 'No account yet, so the map has no cells.'],
            ['Accounts on all 3 levels', fullFunnel, of_(fullFunnel, accs.length)], ['Subjects on 2+ accounts', sharedSubj, of_(sharedSubj, nSubj)],
            ['Batches with no subject', untitled, of_(untitled, bats.length)], ['Most on one account', busiestN, of_(busiestN, bats.length)]]); } },

      // Map: the funnel map (levels down, accounts across) and the batches by level
      map: { title: 'The funnel map', sub: () => `${num(bats.length)} batches on ${num(accs.length)} accounts`, w: 8, h: 6,
        render: (ctx) => map(ctx),
        mount: (el, ctx) => { const s = st(ctx); mark('map');
          el.querySelectorAll('[data-atlas-b]').forEach((b) => (b.onclick = () => { const id = +b.dataset.atlasB; s.sel = s.sel === id ? null : id; ctx.save(); ctx.rerender(); }));
          el.querySelectorAll('button[data-atlas-acc]').forEach((b) => (b.onclick = () => { const id = +b.dataset.atlasAcc; s.acc = s.acc === id ? null : id; ctx.save(); ctx.rerender(); }));
          const c = el.querySelector('[data-atlas-clear]'); if (c) c.onclick = () => { s.sel = null; ctx.save(); ctx.rerender(); }; } },
      // the funnel chart colours the first narrowest level; on a tie no level is the narrowest, so none is coloured
      levels: { title: 'Batches by level', w: 4, h: 6,
        sub: () => { const nw = narrowest(); return !bats.length ? 'Nothing on the funnel yet' : nw.length === 1 ? `${nw[0]} is the narrowest, in colour` : nw.length === 3 ? 'The three levels are even' : `${and(nw)} tie as the narrowest`; },
        render: () => { const rows = LEVELS.map(([l, pos]) => [`${l} · ${pos.toLowerCase()}`, lvl(l)]);
          if (!bats.length) return T.empty({ bold: 'No batch yet.', line: 'Zero on every level of the funnel.' });
          const t = lvl('TOFU'), b = lvl('BOFU');
          let chart = CH.funnel(rows);
          if (narrowest().length > 1) chart = chart.replace('fill="url(#cA)" stroke="url(#cA)"', 'fill="url(#fh)" stroke="#1C1A1B"').replace('fill="#1C1A1B" font-weight="700"', 'fill="#77726D" font-weight="400"');
          const where = LEVELS.map(([l]) => { const on = accs.filter((a) => of(a).some((x) => x.level === l));
            return `<li><b>${l}</b><span>${on.length ? `on ${esc(and(on.map((a) => a.name)))}` : 'on no account yet'}</span></li>`; }).join('');
          return `<div class="atlas-lvls">${chart}<ul class="atlas-where">${where}</ul><p class="atlas-note">${t > b ? `The top is the widest: <b>${num(t)}</b> TOFU against <b>${num(b)}</b> BOFU.` : t === b ? `The top is no wider than the bottom: <b>${num(t)}</b> TOFU, <b>${num(b)}</b> BOFU.` : `The bottom is wider than the top: <b>${num(b)}</b> BOFU, <b>${num(t)}</b> TOFU.`}</p></div>`; } },

      // Accounts: each account with its target and its batches by level; a pick lights its column on the map
      accounts: { title: 'The accounts', sub: () => `${num(accs.length)} on TikTok`, w: 12, h: 4,
        // the account's own page (pages/atlas-account.js): the one lit on the map, else the first
        extra: (ctx) => { const a = accs.find((x) => x.id === st(ctx).acc) || accs[0];
          return a ? `<a class="b-pill sm" href="${R16.pageHref('atlas', 'account')}&acct=${a.id}">${R16.svg('arrow')}Open ${esc(a.name)}</a>` : ''; },
        render: (ctx) => { const s = st(ctx), max = Math.max(1, ...accs.flatMap((a) => LEVELS.map(([l]) => of(a).filter((b) => b.level === l).length)));
          if (!accs.length) return T.empty({ bold: 'No account yet.', line: 'Accounts arrive when the team adds them.' });
          return `<div class="${anim('accounts')}" style="display:flex;flex:1"><div class="atlas-accs" style="--n:${accs.length}">${accs.map((a, i) => { const bs = of(a);
            return `<button class="atlas-acc ${s.acc === a.id ? 'on' : ''}" data-atlas-acc="${a.id}" style="--i:${i}"><small>${a.platform === 'tiktok' ? 'TikTok' : esc(a.platform)} · ${a.handle ? '@' + esc(a.handle) : 'no handle yet'}</small><h4>${esc(a.name)}</h4>
              <ul><li><span>Target</span><b>${num(a.daily_target)} a day</b></li><li><span>Batches</span><b>${num(bs.length)}</b></li></ul>
              ${bs.length ? `<div class="atlas-tally">${LEVELS.map(([l]) => { const c = bs.filter((b) => b.level === l).length; return `<div>${l}<i>${c ? `<b style="--w:${(c / max) * 100}%"></b>` : ''}</i><em>${num(c)}</em></div>`; }).join('')}</div>` : '<p class="atlas-nob"><b>No batch yet.</b> Zero on every level.</p>'}</button>`; }).join('')}</div></div>`; },
        mount: (el, ctx) => { const s = st(ctx); mark('accounts');
          el.querySelectorAll('[data-atlas-acc]').forEach((b) => (b.onclick = () => { const id = +b.dataset.atlasAcc, on = s.acc !== id; s.acc = on ? id : null; ctx.save(); ctx.rerender();
            const a = accs.find((x) => x.id === id); if (on && a) ctx.toast(`${a.name} is lit on the map.`, [...mapAction(ctx), { label: 'Open its page', run: () => { location.href = `${R16.pageHref('atlas', 'account')}&acct=${a.id}`; } }]); })); } },
      targets: { title: 'Posts a day', sub: 'The target of each account', w: 7, h: 4,
        render: () => { if (!planned) return T.empty({ bold: 'No target yet.', line: 'Zero posts a day are planned.' });
          return CH.split(accs.map((a) => [a.name, +a.daily_target || 0])) + `<div class="r5-split">${[['Planned a day', planned], ['Posted so far', posted], ['Measured', measured]].map(([l, v]) => `<div><small>${l}</small>${count(v)}</div>`).join('')}</div>`; } },
      coverage: { title: 'Accounts with a batch', sub: () => `${num(withBatch.length)} of ${num(accs.length)}`, w: 5, h: 4,
        render: () => CH.ticks(accs.length ? withBatch.length / accs.length : 0, { big: `${withBatch.length} of ${accs.length}`, label: 'accounts carry a batch' })
          + `<p class="atlas-note">${without.length ? `No batch yet on <b>${esc(and(without.map((a) => a.name)))}</b>.` : 'Every account carries at least one batch.'}</p>` },

      // Flows: the three ready flows, each step done, stopped or waiting, read from the data
      flows: { title: 'Flows', sub: (ctx) => { const r = route(st(ctx).flow); return r.stop >= 0 ? `${r.name} stops at ${r.steps[r.stop].t}` : `${r.name} runs end to end`; }, cls: 'atlas-fl', w: 8, h: 6,
        render: (ctx) => flows(ctx),
        mount: (el, ctx) => { const s = st(ctx); mark('flows');
          el.querySelectorAll('.b-chips span').forEach((c, i) => (c.onclick = () => { s.flow = i; s.step = null; ctx.save(); ctx.rerender(); }));
          el.querySelectorAll('[data-atlas-step]').forEach((b) => (b.onclick = () => { s.step = +b.dataset.atlasStep; ctx.save(); ctx.rerender(); })); } },
      stops: { title: 'Vetto noticed', head: false, w: 4, h: 6,
        render: (ctx) => { const r = route(st(ctx).flow), now = r.steps[r.stop];
          const text = !posted ? 'Nothing is posted yet, so no flow reaches the numbers. The first post opens the way to Measure.'
            : !measured ? `${num(posted)} ${posted === 1 ? 'post is' : 'posts are'} out and none is measured yet, so every flow stops at Measure. Boost, kill or scale and campaigns wait for numbers.`
            : now ? `${num(measured)} posts have numbers. ${r.name} now stops at ${now.t}: ${now.fact()}.` : `${num(measured)} posts have numbers and ${r.name} runs end to end.`;
          return T.insight({ title: 'Vetto noticed', small: 'From the flows', glyph: 'measure', text, split: [['Posted', posted], ['Measured', measured], ['Campaigns', D.campaigns || 0]] }); } },

      // TikTok: the link (how many accounts Vetto can reach) and what the link may do
      link: { title: 'TikTok link', shell: 'flush', w: 5, h: 5,
        render: () => T.checklist({ title: 'TikTok link', line: `${num(linked)} of ${num(accs.length)} accounts linked to Vetto.`,
          items: [['Link the first TikTok account', linked > 0], [`Link all ${num(accs.length)} accounts`, accs.length > 0 && linked >= accs.length],
            ['Read the first numbers', measured > 0 || D.tables.metric_snapshots > 0], ['Tie downloads to a post', (D.metrics.downloads || 0) > 0 || D.tables.daily_downloads > 0]] }) },
      scopes: { title: 'What the link may do', sub: 'Asked when an account is linked', cls: 'atlas-scopes', w: 7, h: 5,
        render: () => T.table({ cols: ['What', 'TikTok permission', ''], status: 2, labels: { done: 'asked', off: 'not asked' },
          rows: [['Read the profile', 'user.info.basic', 'done'], ['List the videos and their numbers', 'video.list', 'done'], ['Send a draft to the account', 'video.upload', 'done'], ['Post without a person', 'video.publish', 'off']] })
          + `<p class="atlas-note">Vetto sends <b>drafts</b>; a person posts them from the phone. ${num(linked)} ${linked === 1 ? 'account is' : 'accounts are'} linked today.</p>` },
    },
  });
})();
