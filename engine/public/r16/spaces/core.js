// Core, round 16 (2 Nov 2026): who we are. The worked example for the other space files: one R16.space() call with
// tabs, sections, blocks, figures, status lines and answers. Data: VETTO_DATA (today's snapshot: 30 proposals, nothing
// decided) plus what the team decides on this page, kept per space in ctx.state (localStorage vetto-r16-state-core).
// Nothing is invented: a zero is said as zero; ?data=full only adds the sample nos of the motion lab, for the compare.
(() => {
  const { D, FULL, T, CH, esc, num, count, svg } = R16;
  const BN = (D.brand && D.brand.name) || '';
  // the brand's characters (D.brand.characters, from the kit): a field the kit leaves empty is hidden, never filled with text
  const CAST = (D.brand && D.brand.characters) || [];
  const total = D.proposals.length;

  // ---------- facts ----------
  // the kind of a proposal, from its section in the brain ("Audience context: Jane" → Audience)
  const KIND = [[/^Audience|^ICP/, 'Audience'], [/^Personality|^Trait|^Voice|^Humour/, 'Voice'], [/^Offer/, 'Offer'], [/^Code/, 'Codes'],
    [/^Content/, 'Content'], [/^Territories|^Real life/, 'Territories'], [/^Red line/, 'Red lines']];
  const kindOf = (p) => (KIND.find(([re]) => re.test(p.section)) || [0, 'Other'])[1];
  const KINDS = [...new Set(D.proposals.map(kindOf))];
  // the reasons offered when you veto; your own words are kept as they are
  const WHYS = ['too loud', 'not human', 'looks cheap', 'not our audience', 'reads like an ad', 'not true'];
  // what a stack of three would become, if the team says yes: a rule in Vetto's words
  const RULE = { 'too loud': 'Nothing too loud', 'not human': 'Always human', 'looks cheap': 'Nothing that looks cheap', 'not our audience': 'Only our audience',
    'reads like an ad': 'Never read like an ad', 'not true': 'Only what is true' };
  const ruleOf = (w) => RULE[w] || `No more “${w}”`;
  // the motion lab's sample nos, only with ?data=full (cards5-alive.js): never mixed into what the team saved
  const SAMPLE = FULL ? [['Brand look', 'too loud'], ['Logo in frame', 'too loud'], ['Discount first', 'too loud'], ['AI voiceover', 'not human'], ['Stock footage', 'not human'],
    ['Green screen', 'looks cheap'], ['Split screen', 'looks cheap'], ['Rewrite for another audience', 'not our audience'], ['Hook read like an ad', 'reads like an ad']] : [];

  // the verdicts on this page: { v: {id: 'kept'|'vetoed'}, why: {id: text}, at: {id: time}, learned: [why], notyet: [why] }
  const st = (ctx) => { const s = ctx.state; s.v ||= {}; s.why ||= {}; s.at ||= {}; s.learned ||= []; s.notyet ||= []; return s; };
  const facts = (ctx) => { const s = st(ctx), v = s.v;
    const kept = D.proposals.filter((p) => v[p.id] === 'kept'), vetoed = D.proposals.filter((p) => v[p.id] === 'vetoed'), waiting = D.proposals.filter((p) => !v[p.id]);
    const nos = [...vetoed.map((p) => [p.section, s.why[p.id] || '', p.id]), ...SAMPLE.map(([n, w]) => [n, w, null])];
    const stacks = Object.entries(nos.filter((n) => n[1]).reduce((o, n) => ((o[n[1]] ||= []).push(n), o), {})).sort((a, b) => b[1].length - a[1].length);
    const last = Object.entries(s.at).sort((a, b) => b[1] - a[1])[0];
    return { s, kept, vetoed, waiting, nos, stacks, last: last && D.proposals.find((p) => String(p.id) === last[0]) };
  };
  const firstLine = (p, n = 170) => { const t = p.text.split('\n')[0].replace(/^Who: /, ''); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };
  const short = (p) => p.section.replace(' context', '').replace('Audience: ', '').replace('Offer: ', '').replace('Content: ', '').replace('Code: ', '');

  // decide one: the card leaves to its side, the verdict is saved, Undo brings it back
  function decide(ctx, el, p, verdict, why = '') {
    const s = st(ctx); s.v[p.id] = verdict; s.at[p.id] = Date.now(); if (why) s.why[p.id] = why; else delete s.why[p.id]; ctx.save();
    const card = el && el.querySelector('.b-dcard'); if (card) card.classList.add(verdict === 'kept' ? 'core-out-r' : 'core-out-l');
    setTimeout(ctx.rerender, card ? 240 : 0);
    ctx.toast(verdict === 'kept' ? `Kept “${short(p)}”. It is part of the brand now.` : `Vetoed “${short(p)}”${why ? ` · ${why}` : ''}. It stays as taste.`,
      [{ label: 'Undo', run: () => { delete s.v[p.id]; delete s.at[p.id]; delete s.why[p.id]; ctx.save(); ctx.rerender(); } }]);
  }

  R16.css('core', `
    .core-deck .b-dcard { transition: transform 240ms cubic-bezier(.5,0,.75,0), opacity 240ms ease; }
    .core-deck .b-dcard p { display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
    .core-out-r { transform: translateX(60px) rotate(5deg); opacity: 0; } .core-out-l { transform: translateX(-60px) rotate(-5deg); opacity: 0; }
    .core-why { margin-top: 14px; } .core-why > small { display: block; margin-bottom: 8px; color: var(--mute); font: 400 13px var(--sans); }
    .core-why .b-chips span { cursor: pointer; height: 36px; } .core-why .b-chips span:hover { background: rgba(28,26,27,.1); }
    .core-why form { display: flex; gap: 8px; margin-top: 10px; } .core-why input { flex: 1; height: 40px; padding: 0 14px; border-radius: 20px; border: 1.5px solid rgba(28,26,27,.12); font: 400 15px var(--sans); outline: none; }
    .core-why form button { height: 40px; padding: 0 14px; border-radius: 20px; background: rgba(28,26,27,.06); font: 500 14px var(--sans); }
    .core-keys { margin: 10px 0 0; color: var(--mute); font: 400 13px var(--sans); }
    .core-stacks { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 16px; align-items: end; flex: 1; }
    .core-stacks .al-stacks { align-items: end; } .core-stacks .al-stack span { cursor: pointer; } .core-stacks .al-stack span:hover { border-color: rgba(28,26,27,.4); }
    .core-stacks .al-stack.al-tall span { border-color: var(--g2); }
    .core-stacks .al-rule h4 { font-size: 28px; } .core-stacks .al-rule .core-acts { display: flex; gap: 6px; margin-top: 12px; } .core-stacks .al-rule .core-acts button { margin: 0; }
    .core-stacks .al-rule.learned { border-color: #421DFC; }
    .core-chars { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; flex: 1; }
    .core-char { display: grid; grid-template-columns: 200px 1fr; gap: 20px; padding: 12px; border-radius: 14px; background: rgba(255,255,255,.55); }
    .core-char img { width: 200px; height: 230px; object-fit: cover; border-radius: 12px; display: block; }
    .core-char h4 { margin: 6px 0 2px; font: 300 40px/1 var(--display); letter-spacing: -.02em; } .core-char > div > small { color: var(--mute); font: 400 14px var(--sans); }
    .core-char ul { list-style: none; margin: 16px 0 0; padding: 0; } .core-char li { display: grid; grid-template-columns: 120px 1fr; gap: 10px; padding: 9px 0; border-top: 1px solid rgba(28,26,27,.08); font: 400 14px var(--sans); }
    .core-char li b { font-weight: 500; } .core-char li span { color: var(--mute); }
    .core-kept { list-style: none; margin: 0; padding: 0; } .core-kept li { display: flex; gap: 14px; align-items: baseline; padding: 12px 0; border-top: 1px solid rgba(28,26,27,.07); }
    .core-kept li:first-child { border-top: 0; } .core-kept b { flex: none; width: 130px; font: 500 14px var(--sans); } .core-kept span { color: var(--mute); font: 400 14px/1.35 var(--sans); }
    .core-kept button { margin-left: auto; flex: none; color: var(--mute); font: 400 13px var(--sans); border-bottom: 1px solid rgba(28,26,27,.2); }
  `);

  R16.space('core', {
    line: 'Know who you are before you post.',
    fact: (ctx) => { const f = facts(ctx); return f.waiting.length ? `${num(f.waiting.length)} of ${num(total)} proposals wait for a yes or a no.` : `All ${num(total)} proposals have a verdict.`; },
    // the real app's Core tabs (engine/lib/html.js BRAND_TABS: Brain, Characters) plus Vetoes, as Core shows "What you vetoed"
    tabs: [['Brain', ['hero', 'kpis', 'deck', 'kinds', 'insight', 'brain', 'kept']], ['Characters', ['characters']], ['Vetoes', ['vetoes', 'taste']]],
    sections: [
      { id: 'today', title: 'Today', line: 'What waits, and how much of the brand is decided.', blocks: ['hero', 'kpis'] },
      { id: 'decide', title: 'Decide', line: 'One proposal at a time. Keep it, or veto it with a why.', blocks: ['deck', 'kinds', 'insight'] },
      { id: 'vetoes', title: 'What you vetoed', line: 'Every no, stacked by its why. A stack of three becomes a proposal, never a rule on its own.', blocks: ['vetoes', 'taste'] },
      { id: 'brain', title: 'Brain', line: 'What is decided, part by part.', blocks: ['brain', 'kept'] },
      { id: 'characters', title: 'Characters', line: 'Our AI people, and the accounts they post on.', blocks: ['characters'] },
    ],
    // the engine's own counts (VETTO_DATA.tables), not the page's: they do not move when you decide here
    figures: () => [['Brand rules', D.tables.brand_rules, 'in the brain'], ['Versions of the brain', D.tables.brand_versions], ['Precedents', D.tables.precedents, `${num(D.tables.precedent_evidence)} pieces of evidence`], ['Notes in the knowledge base', D.tables.kb_notes]],
    status: (ctx) => { const f = facts(ctx), ready = f.stacks.find(([w, n]) => n.length >= 3 && !f.s.learned.includes(w) && !f.s.notyet.includes(w));
      return [['idle', f.waiting.length ? `${num(f.waiting.length)} proposals wait for your veto` : 'Every proposal has a verdict'], ['searching', `Reading the brain: ${num(D.tables.brand_rules)} rules, ${num(D.tables.precedents)} precedents`],
        ...(ready ? [['speaking', `A stack of three is ready: “${ready[0]}”`]] : [])]; },
    suggest: ['What is next to decide?', 'What have we vetoed?', 'Show the characters'],
    ask: [[/next|decide|proposal/i, 'The next proposal', 'It waits on the deck, one at a time.', { label: 'Show it', block: 'deck' }],
      [/veto|no|taste|rule|learn/i, 'What you vetoed', 'Stacked by the why you gave. Three of a kind become a proposal.', { label: 'Show it', block: 'vetoes' }],
      ...(CAST.length ? [[new RegExp(['character', ...CAST.map((c) => c.name.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))].join('|'), 'i'), 'Characters', `${CAST.map((c) => c.name).join(' and ')}.`, { label: 'Open Characters', tab: 'Characters' }]] : [])],

    blocks: {
      // Today: the hero says the one thing; its line of dots is how much is decided
      hero: { title: 'Where the brand stands', shell: 'flush', cls: 'r5-hero', w: 5, h: 6,
        render: (ctx) => { const f = facts(ctx), dec = f.kept.length + f.vetoed.length;
          return T.hero({ big: f.waiting.length ? `${num(f.waiting.length)} proposals wait for your veto` : 'Every proposal has a verdict', status: dec ? `${num(f.kept.length)} kept, ${num(f.vetoed.length)} vetoed` : 'Nothing decided yet',
            p: total ? dec / total : 0, toLabel: 'deciding for', tag: BN, line: `${KINDS.length} kinds: ${KINDS.slice(0, 4).map((k) => k.toLowerCase()).join(', ')} and more` }); } },
      kpis: { title: 'Decided so far', shell: 'bare', w: 7, h: 6,
        render: (ctx) => { const f = facts(ctx);
          return T.kpis([['Waiting', f.waiting.length, total ? f.waiting.length / total : 0, '', 'Every proposal waits for a yes or a no. What you keep becomes the brand.'],
            ['Kept', f.kept.length, total ? f.kept.length / total : 0], ['Vetoed', f.vetoed.length, total ? f.vetoed.length / total : 0],
            ['Rules learned', f.s.learned.length, f.stacks.length ? f.s.learned.length / f.stacks.length : 0], ['Kinds', KINDS.length, 1]]); } },

      // Decide: the deck, one at a time; Veto asks why (a reason or your words), Keep keeps it
      deck: { title: 'Decide, one at a time', sub: (ctx) => { const n = facts(ctx).waiting.length; return n ? `1 of ${num(n)} waiting` : 'Nothing waiting'; }, cls: 'core-deck', w: 5, h: 5,
        render: (ctx) => { const f = facts(ctx), p = f.waiting[0];
          if (!p) return T.empty({ bold: 'Everything is decided.', line: `${num(f.kept.length)} kept, ${num(f.vetoed.length)} vetoed. New proposals arrive here one at a time.` });
          const who = f.last ? `<p class="al-wholine"><i class="al-who" style="background:linear-gradient(135deg, var(--g2), var(--g4))">${esc(R16.me[0])}</i> <b>${esc(R16.me)}</b> ${f.s.v[f.last.id] === 'kept' ? 'kept' : 'vetoed'} the last one · ${esc(short(f.last))}</p>` : '';
          return T.deck({ small: `${kindOf(p)} · ${p.section}`, text: firstLine(p), actions: `${T.pill('Veto', { ic: 'veto', attrs: 'data-core-veto' })}${T.pill('Keep', { solid: true, ic: 'keep', attrs: 'data-core-keep' })}` })
            + `<div class="core-why" hidden><small>Why no? It becomes taste.</small>${T.chips(WHYS.map((w) => [w, f.stacks.find((s) => s[0] === w)?.[1].length || 0]), -1)}<form><input placeholder="Or say it in your words" aria-label="Why you veto it"><button type="submit">Veto</button><button type="button" data-core-nowhy>Without a why</button></form></div>`
            + who + '<p class="core-keys">← veto · → keep</p>'; },
        mount: (el, ctx) => { const p = facts(ctx).waiting[0]; if (!p) return;
          const why = el.querySelector('.core-why'), act = el.querySelector('.b-deck-act');
          const veto = () => { why.hidden = false; act.hidden = true; why.querySelector('input').focus({ preventScroll: true }); };
          el.querySelector('[data-core-keep]').onclick = () => decide(ctx, el, p, 'kept');
          el.querySelector('[data-core-veto]').onclick = veto;
          why.querySelectorAll('.b-chips span').forEach((c) => (c.onclick = () => decide(ctx, el, p, 'vetoed', c.firstChild.textContent.trim())));
          why.querySelector('form').onsubmit = (e) => { e.preventDefault(); const t = why.querySelector('input').value.trim().toLowerCase(); decide(ctx, el, p, 'vetoed', t); };
          why.querySelector('[data-core-nowhy]').onclick = () => decide(ctx, el, p, 'vetoed');
          // the arrow keys decide while the deck is on screen and nothing is being typed
          removeEventListener('keydown', window.__coreKeys || (() => {}));
          window.__coreKeys = (e) => { if (/INPUT|TEXTAREA/.test(document.activeElement.tagName) || !el.isConnected || document.body.classList.contains('arranging')) return;
            const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
            if (e.key === 'ArrowRight') decide(ctx, el, p, 'kept'); if (e.key === 'ArrowLeft') veto(); };
          addEventListener('keydown', window.__coreKeys); } },
      kinds: { title: 'Proposals by kind', sub: 'Still waiting', w: 4, h: 5,
        render: (ctx) => { const f = facts(ctx), rows = KINDS.map((k) => [k, f.waiting.filter((p) => kindOf(p) === k).length]).sort((a, b) => b[1] - a[1]);
          return CH.dots(rows); } },
      insight: { title: 'Vetto noticed', head: false, w: 3, h: 5,
        render: (ctx) => { const f = facts(ctx), by = KINDS.map((k) => [k, D.proposals.filter((p) => kindOf(p) === k).length]).sort((a, b) => b[1] - a[1]);
          const offer = D.proposals.filter((p) => kindOf(p) === 'Offer'), offerDone = offer.filter((p) => f.s.v[p.id]).length;
          return T.insight({ title: 'Vetto noticed', small: 'From the proposals', text: `${by[0][0]} leads with ${by[0][1]} of ${total}. ${offerDone ? `${offerDone} of ${offer.length} offer proposals have a verdict.` : `None of the ${offer.length} offer proposals has a verdict yet.`}`,
            split: [['Kept', f.kept.length], ['Vetoed', f.vetoed.length], ['Waiting', f.waiting.length]] }); } },

      // What you vetoed (D of cards14): stacks by reason; the stack that reaches three is offered as a rule, and only
      // becomes one when the team says "Yes, learn it" (a no stays a no; a rule can be undone)
      vetoes: { title: 'What you vetoed', sub: 'Stacked by why', w: 8, h: 4,
        render: (ctx) => { const f = facts(ctx);
          if (!f.nos.length) return T.empty({ bold: 'Nothing vetoed yet.', line: 'Every no you give, with a why, lands here and becomes taste. Three of a kind become a proposal.', action: 'Decide the first one', attrs: 'data-core-go="deck"' });
          const offer = f.stacks.find(([w, n]) => n.length >= 3 && !f.s.learned.includes(w) && !f.s.notyet.includes(w)), learned = f.stacks.filter(([w]) => f.s.learned.includes(w));
          const noWhy = f.nos.filter((n) => !n[1]).length;
          const side = offer ? `<div class="al-rule"><small>A STACK OF ${offer[1].length} · “${esc(offer[0])}”</small><h4>${esc(ruleOf(offer[0]))}?</h4><p>Only a proposal until you say yes. Then Vetto follows it.</p><div class="core-acts"><button data-core-learn="${esc(offer[0])}">Yes, learn it</button><button data-core-notyet="${esc(offer[0])}">Not yet</button></div></div>`
            : learned.length ? `<div class="al-rule learned"><small>LEARNED · VETTO FOLLOWS IT</small><h4>${esc(ruleOf(learned[0][0]))}</h4><p>From ${learned[0][1].length} nos: ${esc(learned[0][1].slice(0, 3).map((n) => short({ section: n[0] })).join(', '))}.</p><div class="core-acts"><button data-core-unlearn="${esc(learned[0][0])}">Undo this rule</button></div></div>`
            : `<div class="al-rule"><small>NO STACK OF THREE YET</small><h4>${esc(f.stacks[0] ? `${f.stacks[0][1].length} of 3` : 'Give a why')}</h4><p>${f.stacks[0] ? `“${esc(f.stacks[0][0])}” is the tallest stack.` : 'A no without a why cannot be learned.'}</p></div>`;
          return `<div class="core-stacks"><div class="al-stacks">${f.stacks.slice(0, 5).map(([w, ns], gi) => `<div class="al-stack ${ns.length > 2 ? 'al-tall' : ''}">${ns.slice(0, 3).map((n, i) => `<span ${n[2] != null ? `data-core-back="${n[2]}" title="Bring it back to the deck"` : 'title="Sample"'} style="animation-delay:${(gi * 0.12 + i * 0.18).toFixed(2)}s">${esc(short({ section: n[0] }))}</span>`).join('')}<em>${count(ns.length)}${esc(w)}</em></div>`).join('')}</div>${side}</div>`
            + (noWhy ? `<p class="core-keys">${num(noWhy)} ${noWhy === 1 ? 'no was' : 'nos were'} given without a why; they are kept, not stacked.</p>` : ''); },
        mount: (el, ctx) => { const s = st(ctx);
          el.querySelectorAll('[data-core-go]').forEach((b) => (b.onclick = () => ctx.go(b.dataset.coreGo)));
          el.querySelectorAll('[data-core-learn]').forEach((b) => (b.onclick = () => { const w = b.dataset.coreLearn; s.learned.push(w); ctx.save(); ctx.rerender();
            ctx.toast(`Learned: ${ruleOf(w)}.`, [{ label: 'Undo', run: () => { s.learned = s.learned.filter((x) => x !== w); ctx.save(); ctx.rerender(); } }]); }));
          el.querySelectorAll('[data-core-notyet]').forEach((b) => (b.onclick = () => { const w = b.dataset.coreNotyet; s.notyet.push(w); ctx.save(); ctx.rerender();
            ctx.toast('Not yet. The stack stays; it will not ask again.', [{ label: 'Undo', run: () => { s.notyet = s.notyet.filter((x) => x !== w); ctx.save(); ctx.rerender(); } }]); }));
          el.querySelectorAll('[data-core-unlearn]').forEach((b) => (b.onclick = () => { const w = b.dataset.coreUnlearn; s.learned = s.learned.filter((x) => x !== w); ctx.save(); ctx.rerender();
            ctx.toast(`Vetto no longer follows “${ruleOf(w)}”.`, [{ label: 'Undo', run: () => { s.learned.push(w); ctx.save(); ctx.rerender(); } }]); }));
          el.querySelectorAll('[data-core-back]').forEach((b) => (b.onclick = () => { const id = b.dataset.coreBack, p = D.proposals.find((x) => String(x.id) === id), old = [s.v[id], s.why[id], s.at[id]];
            delete s.v[id]; delete s.why[id]; delete s.at[id]; ctx.save(); ctx.rerender();
            ctx.toast(`“${short(p)}” is back on the deck.`, [{ label: 'Undo', run: () => { [s.v[id], s.why[id], s.at[id]] = old; ctx.save(); ctx.rerender(); } }]); })); } },
      taste: { title: 'Your taste', sub: 'Why you said no', w: 4, h: 4,
        render: (ctx) => { const f = facts(ctx), rows = f.stacks.map(([w, n]) => [w, n.length]);
          if (!rows.length) return T.empty({ bold: 'No why yet.', line: 'The reasons you give when you veto build this. Zero so far.' });
          return CH.split(rows) + `<div class="r5-split">${[['Nos', f.nos.length], ['With a why', f.nos.filter((n) => n[1]).length], ['Rules', f.s.learned.length]].map(([l, v]) => `<div><small>${l}</small>${count(v)}</div>`).join('')}</div>`; } },

      // Brain: each part of the brain, how much of it has a verdict
      brain: { title: 'The brain', sub: 'Decided, part by part', w: 7, h: 5,
        render: (ctx) => { const f = facts(ctx);
          return T.progress(KINDS.map((k) => { const all = D.proposals.filter((p) => kindOf(p) === k); return [k, all.filter((p) => f.s.v[p.id]).length, all.length]; })); } },
      kept: { title: 'Kept by you', sub: 'What stays', w: 5, h: 5,
        render: (ctx) => { const f = facts(ctx), rows = f.kept.sort((a, b) => (f.s.at[b.id] || 0) - (f.s.at[a.id] || 0)).slice(0, 6);
          if (!rows.length) return T.empty({ bold: 'Nothing is kept yet.', line: 'What you keep becomes the brand.', action: 'Decide the first one', attrs: 'data-core-go="deck"' });
          return `<ol class="core-kept">${rows.map((p) => `<li><b>${esc(short(p))}</b><span>${esc(firstLine(p, 90))}</span><button data-core-unkeep="${p.id}">undo</button></li>`).join('')}</ol>${f.kept.length > 6 ? `<p class="core-keys">and ${num(f.kept.length - 6)} more</p>` : ''}`; },
        mount: (el, ctx) => { const s = st(ctx); el.querySelectorAll('[data-core-go]').forEach((b) => (b.onclick = () => ctx.go(b.dataset.coreGo)));
          el.querySelectorAll('[data-core-unkeep]').forEach((b) => (b.onclick = () => { const id = b.dataset.coreUnkeep; delete s.v[id]; delete s.at[id]; ctx.save(); ctx.rerender(); })); } },

      // Characters (the app's Core → Characters): the brand's characters, with the accounts named after their looks
      characters: { title: 'Characters', sub: () => `${num(D.tables.character_swaps)} character swaps made in the engine`, w: 12, h: 5,
        render: () => { if (!CAST.length) return '';
          return `<div class="core-chars">${CAST.map((c) => { const key = (c.tag || '').split(/\s+/)[0], re = key ? new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : null, a = re ? D.accounts.find((x) => re.test(x.name)) : null, b = a ? D.batches.filter((x) => x.account === a.id).length : 0;
            return `<div class="core-char">${c.image ? `<img src="/static/r16/img/${esc(c.image)}" alt="${esc(c.name)}${c.look ? ', ' + esc(c.look) : ''}">` : ''}<div>${c.look ? `<small>${esc(c.look)}</small>` : ''}<h4>${esc(c.name)}</h4>
              <ul><li><b>Account</b><span>${a ? esc(a.name) + ' on TikTok' : 'none yet'}</span></li><li><b>Target</b><span>${a ? `${num(a.daily_target)} a day` : '—'}</span></li><li><b>Batches</b><span>${num(b)} on the board</span></li></ul></div></div>`; }).join('')}</div>`; } },
    },
  });
})();
