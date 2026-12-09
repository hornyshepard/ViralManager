import { Router } from 'express';
import { config } from '../lib/config.js';
import { one, all, run, tx, token, json, snapshotBrand } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { html, raw, page, pageHead, flash, statusLabel, logoUrl, localTime, tabs, gateTabs, copyField } from '../lib/html.js';
import { requireUser, requireApprover } from '../lib/auth.js';
import { limit } from '../lib/ratelimit.js';
import * as skilltests from '../lib/skilltests.js';
import { itemCard } from './skilltests.js';
import * as swaptest from '../lib/swaptest.js';
import * as conceptProduction from '../lib/concept-production.js';
import * as ledger from '../lib/ledger.js';
import * as decisions from '../lib/decisions.js';
import { canApprove } from '../lib/brand-request.js';

export const gates = Router();
const back = (res, url, msg, bad = false) => res.redirect(`${url}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

// ---------------------------------------------------------------- Gate 1: brand (approver)
gates.get('/gates', requireUser, (req, res) => {
  const queue = all(`SELECT c.*, s.number, s.core_message FROM concepts c JOIN sprints s ON s.id = c.sprint_id AND s.brand_id = c.brand_id
                     WHERE c.brand_id = ? AND c.status = 'proposed' AND s.status != 'closed' ORDER BY c.id`, B());
  // Agreement between Claude's pre-score (>= 4 means "yes") and the approver's vote, on the last 50 judged concepts.
  const judged = all(`SELECT c.prescore, g.vote FROM gate_votes g JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id
                      WHERE g.brand_id = ? AND g.gate = 1 AND c.prescore IS NOT NULL ORDER BY g.id DESC LIMIT 50`, B());
  const agree = judged.filter(j => (j.prescore >= 4) === (j.vote === 1)).length;
  // Does the swap test see what the approver sees? Of the last 50 judged concepts it checked: what it flagged, and what was rejected.
  const swapped = all(`SELECT c.swap_test, g.vote FROM gate_votes g JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id
                       WHERE g.brand_id = ? AND g.gate = 1 AND c.swap_test IS NOT NULL ORDER BY g.id DESC LIMIT 50`, B())
    .map(j => ({ verdict: json(j.swap_test, {}).verdict, vote: j.vote })).filter(j => swaptest.VERDICTS.includes(j.verdict));
  const flaggedSwap = swapped.filter(j => j.verdict !== 'ours');
  const passedSwap = swapped.filter(j => j.verdict === 'ours');
  const rules = all('SELECT id, section FROM brand_rules WHERE brand_id = ? ORDER BY position', B());
  const admin = canApprove(req);
  const undoable = admin ? lastUndoable(req.user.id) : null;
  const c = queue[0];
  const { name } = brandCtx().core;
  res.send(page(req, 'Gates', html`
    ${flash(req)}
    ${pageHead({ title: 'Gate 1', lead: admin ? `Is this ${name}? Give each idea a score from 1 to 5, then swipe right for yes or left for no. A no needs a reason: the reasons are what Vetto learns from.`
      : `Gate 1 is where the owner or an approver decides if each idea sounds like ${name}. Your vote is at Gate 2.` })}
    ${tabs(gateTabs(), req.path)}
    ${judged.length ? html`<p class="small">Claude–approver agreement: <b>${Math.round(agree / judged.length * 100)}%</b> over the last ${judged.length} concepts
      ${judged.length >= 50 && agree / judged.length >= 0.8 ? '(above the 80% bar: Claude may pre-filter)' : '(the bar for pre-filtering: 80% over 50 concepts)'}</p>` : ''}
    ${swapped.length ? html`<p class="small">Swap test against your votes, over the last ${swapped.length} concepts it checked: of the ${flaggedSwap.length} it said another brand could post,
      you rejected <b>${flaggedSwap.filter(j => !j.vote).length}</b>; of the ${passedSwap.length} it called only ${name}, you rejected ${passedSwap.filter(j => !j.vote).length}.</p>` : ''}
    ${undoable ? html`<form method="post" action="/gates/1/undo" class="row small"><span class="muted">Last: ${undoable.vote ? '✓' : '✕'} "${undoable.hook}"</span><button class="small">Undo</button></form>` : ''}
    ${!c ? (() => {
      const waiting = one(`SELECT COUNT(*) n FROM concepts WHERE brand_id = ? AND status = 'brand_ok'`, B()).n;
      return html`<div class="empty"><p><b>Nothing waiting at Gate 1.</b></p>${waiting
        ? html`<p>${waiting} concept${waiting === 1 ? '' : 's'} passed and ${waiting === 1 ? 'waits' : 'wait'} for the panel.</p><a class="button primary" href="/gates/panel">Go to Gate 2</a>`
        : html`<p>New ideas come from a sprint.</p><a class="button" href="/sprints">Open the sprints</a>`}</div>`;
    })()
    : html`<section class="swipe-wrap">
      <article class="swipe-card" data-swipe>
        <p class="small muted">Sprint ${c.number} · ${c.angle || ''} · ${c.format || ''}</p>
        <h2 class="hook">${c.hook}</h2>
        <p><b>Mechanism:</b> ${c.mechanism || '–'}</p>
        <p><b>Codes:</b> ${c.codes_used || '–'}</p>
        ${c.anchor ? html`<p><b>Only ${name} because:</b> ${swaptest.anchorText(c)}</p>` : ''}
        ${c.message_link ? html`<p><b>Core Message link:</b> ${c.message_link}</p>` : ''}
        <p class="small muted">Core Message: "${c.core_message}"</p>
      </article>
      ${admin ? html`<form method="post" action="/gates/1/${c.id}" class="stack gate-form" id="gate1">
        <label>Your score against the rulebook <span class="muted">(pick one before you swipe)</span>
          <span class="scores">${[1, 2, 3, 4, 5].map(n => html`<label><input type="radio" name="score" value="${n}" required><span>${n}</span></label>`)}</span></label>
        <label>Reason (required for "no") <input name="reason" maxlength="300" placeholder="e.g. too generic, could be any brand"></label>
        <details class="a-more"><summary>Also add the hook to the rulebook</summary>
          <label class="check"><input type="checkbox" name="as_example" value="1"> Add it as an example, under
            <select name="rule_id">${rules.map(r => html`<option value="${r.id}">${r.section}</option>`)}</select></label></details>
        <div class="row swipe-buttons">
          <button class="no" name="vote" value="0">✕ Not ${name}</button>
          <button class="yes primary" name="vote" value="1">✓ This is us</button>
        </div>
      </form>` : html`<p class="muted">Gate 1 belongs to the owner and the approvers. You can see the queue.</p>`}
    </section>`}
    ${queue.length > 1 ? html`<details class="card up-next"><summary>Up next <span class="muted">· ${queue.length - 1}</span></summary><ol>${queue.slice(1, 12).map(x => html`<li>${x.hook}</li>`)}</ol></details>` : ''}`));
});

gates.post('/gates/1/:id', requireUser, requireApprover, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const c = one('SELECT * FROM concepts WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  if (!c || c.status !== 'proposed') return back(res, '/gates', 'The concept is no longer in the queue', true);
  const vote = req.body.vote === '1' ? 1 : req.body.vote === '0' ? 0 : null;
  const score = Math.min(5, Math.max(1, Number(req.body.score) || 3));
  const reason = String(req.body.reason || '').trim().slice(0, 300);
  if (vote === null) return back(res, '/gates', 'Choose yes or no', true);
  if (vote === 0 && !reason) return back(res, '/gates', 'For a "no", write the reason', true);
  tx(() => {
    const voteId = Number(run('INSERT INTO gate_votes (brand_id, concept_id, gate, user_id, vote, score, reason) VALUES (?, ?, 1, ?, ?, ?, ?)', B(), c.id, req.user.id, vote, score, reason).lastInsertRowid);
    // the one decision log (lib/decisions.js), as migrate() reads a Gate 1 vote
    decisions.record({ about: 'proposal', kind: 'gate1', subject: { type: 'gate1', id: c.id }, what: c.hook || '', verdict: vote ? 'yes' : 'no',
      reason: reason || '', words: reason || null, userId: req.user.id, origin: `gate_votes:${voteId}` });
    run('UPDATE concepts SET status = ? WHERE id = ? AND brand_id = ?', vote ? 'brand_ok' : 'brand_no', c.id, B());
    // Demo text never goes into the rulebook: it would reach every prompt.
    if (req.body.as_example && !c.hook.includes('[demo]')) {
      const col = vote ? 'yes_example' : 'no_example';
      run(`UPDATE brand_rules SET ${col} = TRIM(${col} || char(10) || ?) WHERE id = ? AND brand_id = ?`, c.hook.slice(0, 300), Number(req.body.rule_id), B());
    }
  });
  if (req.body.as_example && !c.hook.includes('[demo]')) snapshotBrand(req.user.id);
  // gate_votes ids are reused after an undo (no AUTOINCREMENT): the key carries how many Gate 1 undos came before.
  const voteId = one('SELECT id FROM gate_votes WHERE concept_id = ? AND gate = 1 AND user_id = ? AND brand_id = ?', c.id, req.user.id, B())?.id;
  ledger.record({ userId: req.user.id }, { kind: 'decide', action: vote ? 'keep' : 'veto', subject: { type: 'gate1', id: c.id },
    dedupeKey: `gate_votes:${voteId}:${ledger.countSafe({ kind: 'decide', action: 'undo', subjectType: 'gate1' })}`,
    payload: { what: c.hook, verdict_label: vote ? 'this is us' : 'not us', taste_kind: 'gate1', score, ...(reason && { reason }) } });
  const swap = json(c.swap_test, null);
  const claudeSaid = `${c.prescore ? ` Claude had given it ${c.prescore}/5.` : ''}${swap ? ` Swap test: ${swaptest.text(swap)}.` : ''}`;
  back(res, '/gates', (vote ? 'Passed. It waits for the next panel round (Gate 2).' : 'Rejected, with a reason.') + claudeSaid);
});

// A mis-swipe can be taken back while the concept has not moved on to the panel.
function lastUndoable(userId) {
  return one(`SELECT g.id, g.vote, c.id AS concept_id, c.hook FROM gate_votes g JOIN concepts c ON c.id = g.concept_id AND c.brand_id = g.brand_id
              WHERE g.brand_id = ? AND g.gate = 1 AND g.user_id = ? AND c.status IN ('brand_ok', 'brand_no') ORDER BY g.id DESC LIMIT 1`, B(), userId);
}

gates.post('/gates/1/undo', requireUser, requireApprover, (req, res) => {
  const u = lastUndoable(req.user.id);
  if (!u) return back(res, '/gates', 'Nothing to undo', true);
  tx(() => {
    run('DELETE FROM gate_votes WHERE id = ? AND brand_id = ?', u.id, B());
    run(`UPDATE concepts SET status = 'proposed' WHERE id = ? AND brand_id = ?`, u.concept_id, B());
  });
  // Points at the newest keep/veto of this concept, found by lookup (its key carries a generation).
  const voted = one(`SELECT id, dedupe_key FROM learning_events WHERE brand_id = ? AND subject_type = 'gate1' AND subject_id = ? AND kind = 'decide' AND action IN ('keep', 'veto') AND actor_id = ? ORDER BY id DESC LIMIT 1`, B(), String(u.concept_id), req.user.id);
  ledger.record({ userId: req.user.id }, { kind: 'decide', action: 'undo', subject: { type: 'gate1', id: u.concept_id }, parent: voted?.id ?? null,
    dedupeKey: `${voted?.dedupe_key ?? `gate_votes:${u.id}:${ledger.countSafe({ kind: 'decide', action: 'undo', subjectType: 'gate1' })}`}:undo`, payload: { undid: u.vote ? 'keep' : 'veto' } });
  back(res, '/gates', 'Undone. The concept is back in the queue.');
});

// ---------------------------------------------------------------- Gate 2: culture (Alina + panel)
function closeExpired() {
  for (const r of all(`SELECT * FROM panel_rounds WHERE brand_id = ? AND status = 'open' AND closes_at <= datetime('now')`, B())) closeRound(r.id);
}

export function tally(conceptId) {
  const v = one('SELECT COUNT(*) AS n, COALESCE(SUM(vote), 0) AS yes FROM gate_votes WHERE concept_id = ? AND brand_id = ? AND gate = 2', conceptId, B());
  return { n: v.n, yes: v.yes, share: v.n ? v.yes / v.n : 0 };
}

function closeRound(roundId) {
  const r = one('SELECT * FROM panel_rounds WHERE id = ? AND brand_id = ?', roundId, B());
  tx(() => {
    for (const c of all(`SELECT * FROM concepts WHERE round_id = ? AND brand_id = ? AND status = 'panel'`, roundId, B())) {
      const t = tally(c.id);
      // No vote is not a "no": the concept goes back to the queue for the next round.
      if (!t.n) run(`UPDATE concepts SET status = 'brand_ok', round_id = NULL WHERE id = ? AND brand_id = ?`, c.id, B());
      else run('UPDATE concepts SET status = ? WHERE id = ? AND brand_id = ?', t.share >= r.pass_share ? 'panel_ok' : 'panel_no', c.id, B());
    }
    run(`UPDATE panel_rounds SET status = 'closed' WHERE id = ? AND brand_id = ?`, roundId, B());
  });
}

// The finished video or image of a concept (lib/concept-production.js), where it is voted on. The team sees it through the
// production's own file route; a panel member through their link (/p/:token/concepts/:id/media).
function mediaOf(shown, src) {
  if (!shown) return '';
  return html`${shown.kind === 'video' ? html`<video class="kit" src="${src}" width="1080" height="1920" controls playsinline preload="metadata"></video>`
    : html`<img class="kit" src="${src}" width="1080" height="1920" alt="The finished picture">`}${shown.ai ? html`<p class="small muted">Made with AI.</p>` : ''}`;
}
const teamMedia = conceptId => {
  const shown = conceptProduction.shownFile(conceptId);
  return shown ? html`<details><summary class="small">See the ${shown.kind}</summary>${mediaOf(shown, `/productions/${shown.production.id}/file/${shown.n}`)}</details>` : '';
};

gates.get('/gates/panel', requireUser, (req, res) => {
  const { words } = brandCtx();
  closeExpired();
  skilltests.closeExpired();
  const members = all('SELECT * FROM panel_members WHERE brand_id = ? ORDER BY id', B());
  const ready = all(`SELECT c.*, s.number FROM concepts c JOIN sprints s ON s.id = c.sprint_id AND s.brand_id = c.brand_id WHERE c.brand_id = ? AND c.status = 'brand_ok' ORDER BY c.sprint_id, c.id`, B());
  // Gate 2 waits for the video: the production of each concept whose video is still being made.
  const making = new Map(ready.map(c => [c.id, conceptProduction.videoInProduction(c.id)]).filter(([, p]) => p));
  const rounds = all('SELECT r.*, s.number FROM panel_rounds r JOIN sprints s ON s.id = r.sprint_id AND s.brand_id = r.brand_id WHERE r.brand_id = ? ORDER BY r.id DESC LIMIT 10', B());
  const myVotes = new Set(all('SELECT concept_id FROM gate_votes WHERE brand_id = ? AND gate = 2 AND user_id = ?', B(), req.user.id).map(x => x.concept_id));
  const links = members.map(m => `${m.first_name}: ${config.baseUrl}/p/${m.token}`).join('\n');
  res.send(page(req, 'Gate 2', html`
    ${flash(req)}
    ${pageHead({ title: 'Gate 2', lead: 'The panel votes: would they send this to their group chat? Open a round with the concepts that passed Gate 1, then send each member their link.' })}
    ${tabs(gateTabs(), req.path)}
    ${all(`SELECT id, closes_at FROM skill_tests WHERE brand_id = ? AND status = 'voting'`, B()).map(t => html`<p class="small">Skills test <a href="/skill-tests/${t.id}">#${t.id}</a> is open until ${localTime(t.closes_at)}: the members' links include its items, after any open concepts.</p>`)}
    <section class="card"><h2>Open a round</h2>
      ${ready.length ? html`<form method="post" action="/gates/panel/rounds" class="stack">
        ${ready.map(c => html`<label class="check"><input type="checkbox" name="concept_ids" value="${c.id}" ${making.has(c.id) ? raw('disabled') : raw('checked')}> <span>S${c.number} · ${c.hook}${making.has(c.id)
          ? html` <a class="pill warn" href="/productions/${making.get(c.id).id}">video in production</a>` : conceptProduction.shownFile(c.id) ? html` <span class="pill ok">video ready</span>` : ''}</span></label>`)}
        ${making.size ? html`<p class="small muted">A concept whose video is still being made joins a round once the video is finished.</p>` : ''}
        <details class="a-more"><summary>Round settings: closes after 24 h, passes with 60% yes</summary>
        <div class="grid-form"><label>Closes after (hours) <input name="hours" type="number" min="1" max="168" value="24"></label>
        <label>Passes with at least (% "yes") <input name="pass" type="number" min="1" max="100" value="60"></label></div></details>
        <button class="primary">Open the round</button></form>`
      : html`<p class="muted">No concept is waiting for the panel. Concepts come here after they pass <a href="/gates">Gate 1</a>.</p>`}
    </section>
    ${rounds.map(r => {
      const cs = all('SELECT * FROM concepts WHERE round_id = ? AND brand_id = ? ORDER BY id', r.id, B());
      return html`<section class="card"><div class="card-head"><h2>Round ${r.id} · sprint ${r.number}</h2>
        <span class="pill ${r.status === 'open' ? 'warn' : 'ok'}">${r.status === 'open' ? `open until ${localTime(r.closes_at)}` : 'closed'}</span></div>
        ${r.status === 'open' && members.length ? html`<label class="small">Send each member their link ${copyField(html`<textarea class="copy" readonly rows="${Math.min(6, members.length)}">${links}</textarea>`)}</label>` : ''}
        ${cs.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Hook</th><th>Votes</th><th>% yes</th><th>Status</th><th></th></tr></thead><tbody>
        ${cs.map(c => { const t = tally(c.id); return html`<tr><td><a href="/concepts/${c.id}">${c.hook}</a>${teamMedia(c.id)}</td><td>${t.yes}/${t.n}</td>
          <td>${t.n ? Math.round(t.share * 100) : 0}%</td><td>${statusLabel(c.status)}</td>
          <td>${r.status === 'open' && !myVotes.has(c.id) ? html`<form method="post" action="/gates/2/${c.id}" class="row">
            <button name="vote" value="1" class="small">Yes</button><button name="vote" value="0" class="small">No</button></form>` : ''}</td></tr>`; })}
        </tbody></table></div>` : html`<p class="small muted">Its concepts with no votes went back to the queue.</p>`}
        <p class="small muted">Bar: ${Math.round(r.pass_share * 100)}% "yes". A concept with no votes goes back to the queue.</p>
        ${r.status === 'open' ? html`<form method="post" action="/gates/panel/rounds/${r.id}/close" onsubmit="return confirm('Close this round now? Concepts with votes are decided; concepts with no votes go back to the queue.')"><button>Close the round now</button></form>` : ''}
      </section>`;
    })}
    <details class="card" ${members.length ? '' : raw('open')}><summary>The panel <span class="muted">· ${members.length} member${members.length === 1 ? '' : 's'}</span></summary>
      <p class="small muted">${words.panel_note || 'Members of the panel.'} We store only their first name, email and votes, with their consent. Each one gets a personal link, no account needed.</p>
      ${members.length ? html`<table class="tbl"><tbody>${members.map(m => html`<tr><td>${m.first_name}</td><td class="small">${m.email || ''}</td>
        <td>${copyField(html`<input class="copy small" readonly value="${config.baseUrl}/p/${m.token}">`)}</td>
        <td><form method="post" action="/gates/panel/members/${m.id}/delete" onsubmit="return confirm('Delete ${m.first_name}\'s name and email? Their votes stay, anonymous. This cannot be undone.')"><button class="link danger">Delete their data</button></form></td></tr>`)}</tbody></table>` : ''}
      <form method="post" action="/gates/panel/members" class="grid-form">
        <label>First name <input name="first_name" required maxlength="60"></label>
        <label>Email (optional) <input name="email" type="email" maxlength="120"></label>
        <label class="check span2"><input type="checkbox" name="consent" value="1" required> This person agreed to vote and to us storing their first name and email.</label>
        <button>Add to the panel</button>
      </form>
    </details>`));
});

gates.post('/gates/panel/members', requireUser, (req, res) => {
  if (!req.body.consent) return back(res, '/gates/panel', 'Without consent we do not add anyone', true);
  run(`INSERT INTO panel_members (brand_id, first_name, email, consent_at, token) VALUES (?, ?, ?, datetime('now'), ?)`,
    B(), String(req.body.first_name).trim().slice(0, 60), String(req.body.email || '').trim().slice(0, 120) || null, token(18));
  back(res, '/gates/panel', 'Added. Send them their personal link.');
});

gates.post('/gates/panel/members/:id/delete', requireUser, (req, res) => {
  tx(() => {
    run('UPDATE gate_votes SET panel_member_id = NULL WHERE panel_member_id = ? AND brand_id = ?', Number(req.params.id), B());
    run('UPDATE skill_test_votes SET panel_member_id = NULL WHERE panel_member_id = ? AND brand_id = ?', Number(req.params.id), B());
    run('DELETE FROM panel_members WHERE id = ? AND brand_id = ?', Number(req.params.id), B());
  });
  back(res, '/gates/panel', "The person's data was deleted; their votes stay, anonymous.");
});

gates.post('/gates/panel/rounds', requireUser, (req, res) => {
  const ids = [].concat(req.body.concept_ids || []).map(Number).filter(Boolean);
  const asked = ids.map(id => one(`SELECT * FROM concepts WHERE id = ? AND brand_id = ? AND status = 'brand_ok'`, id, B())).filter(Boolean);
  // Gate 2 waits for the video: a concept whose video is still being made stays in the queue (lib/concept-production.js).
  const busy = asked.filter(c => conceptProduction.videoInProduction(c.id));
  const cs = asked.filter(c => !busy.includes(c));
  const waiting = busy.length;
  const wait = waiting ? ` ${waiting === 1 ? 'One concept waits for its video' : `${waiting} concepts wait for their videos`}.` : '';
  if (!cs.length) return back(res, '/gates/panel', waiting ? `${waiting === 1 ? 'Its video is' : 'Their videos are'} still being made: a concept joins a round once its video is finished.` : 'Choose at least one concept', true);
  const hours = Math.min(168, Math.max(1, Number(req.body.hours) || 24));
  const pass = Math.min(1, Math.max(0.01, (Number(req.body.pass) || 60) / 100));
  // One round per sprint, so concepts from different sprints are never silently dropped.
  const bySprint = Map.groupBy(cs, c => c.sprint_id);
  tx(() => {
    for (const [sprintId, list] of bySprint) {
      const r = run(`INSERT INTO panel_rounds (brand_id, sprint_id, closes_at, pass_share) VALUES (?, ?, datetime('now', ?), ?)`, B(), sprintId, `+${hours} hours`, pass);
      for (const c of list) run(`UPDATE concepts SET status = 'panel', round_id = ? WHERE id = ? AND brand_id = ?`, Number(r.lastInsertRowid), c.id, B());
    }
  });
  back(res, '/gates/panel', (bySprint.size > 1 ? `${bySprint.size} rounds are open, one per sprint. Copy the links below and send them to the panel.` : 'The round is open. Copy the links below and send them to the panel.') + wait);
});

gates.post('/gates/panel/rounds/:id/close', requireUser, (req, res) => {
  closeRound(Number(req.params.id));
  back(res, '/gates/panel', 'The round is closed.');
});

gates.post('/gates/2/:id', requireUser, (req, res) => {
  const c = one(`SELECT * FROM concepts WHERE id = ? AND brand_id = ? AND status = 'panel'`, Number(req.params.id), B());
  if (!c) return back(res, '/gates/panel', 'The concept is not in an open round', true);
  run('INSERT OR IGNORE INTO gate_votes (brand_id, concept_id, gate, user_id, vote) VALUES (?, ?, 2, ?, ?)', B(), c.id, req.user.id, req.body.vote === '1' ? 1 : 0);
  back(res, '/gates/panel', 'Voted');
});

// ---------------------------------------------------------------- public panel page
// The personal link shows the open concepts first, then the items of an open skills test (lib/skilltests.js).
function nextForMember(m) {
  return one(`SELECT c.* FROM concepts c JOIN panel_rounds r ON r.id = c.round_id AND r.brand_id = c.brand_id
              WHERE c.brand_id = ? AND r.status = 'open' AND c.status = 'panel'
              AND c.id NOT IN (SELECT concept_id FROM gate_votes WHERE brand_id = c.brand_id AND gate = 2 AND panel_member_id = ?)
              ORDER BY c.id LIMIT 1`, B(), m.id);
}

gates.get('/p/:token', (req, res) => {
  closeExpired();
  const m = one('SELECT * FROM panel_members WHERE token = ? AND brand_id = ?', String(req.params.token), B());
  if (!m) return res.status(404).send(page(req, 'Invalid link', html`<section class="card narrow"><h1>This link is no longer valid.</h1></section>`, { bare: true }));
  const c = nextForMember(m);
  const shown = c ? conceptProduction.shownFile(c.id) : null;
  const test = skilltests.nextItem({ memberId: m.id });
  const item = c ? null : test.item;
  const left = one(`SELECT COUNT(*) n FROM concepts c JOIN panel_rounds r ON r.id = c.round_id AND r.brand_id = c.brand_id WHERE c.brand_id = ? AND r.status = 'open' AND c.status = 'panel'
                    AND c.id NOT IN (SELECT concept_id FROM gate_votes WHERE brand_id = c.brand_id AND gate = 2 AND panel_member_id = ?)`, B(), m.id).n + test.left;
  const ctx = brandCtx();
  const LOGO = logoUrl(ctx);
  res.send(page(req, `${ctx.core.name} panel`, html`
    <section class="panel">
      ${LOGO ? html`<img src="${LOGO}" alt="" class="mascot">` : ''}
      <p class="muted">Hi, ${m.first_name}. ${c || item ? `${left} left.` : ''}</p>
      ${c ? html`${mediaOf(shown, `/p/${m.token}/concepts/${c.id}/media`)}
        <article class="swipe-card" data-swipe>
          <p class="small muted">${c.format || ''}</p>
          <h1 class="hook">${c.hook}</h1>
          ${c.mechanism ? html`<p class="muted">${c.mechanism}</p>` : ''}
        </article>
        <h2>Would you send this to your group chat?</h2>
        <form method="post" action="/p/${m.token}/vote" class="stack">
          <input type="hidden" name="concept_id" value="${c.id}">
          <input name="reason" maxlength="300" placeholder="Why? (optional)">
          <div class="row swipe-buttons">
            <button class="no" name="vote" value="0">No</button>
            <button class="yes primary" name="vote" value="1">Yes, I'd send it</button>
          </div>
        </form>`
      : item ? html`${itemCard(item)}
        <h2>Would you send this to your group chat?</h2>
        <form method="post" action="/p/${m.token}/vote" class="stack">
          <input type="hidden" name="item_id" value="${item.id}">
          <input name="reason" maxlength="300" placeholder="Why? (optional)">
          <div class="row swipe-buttons">
            <button class="no" name="vote" value="0">No</button>
            <button class="yes" name="vote" value="1">Yes, I'd send it</button>
          </div>
        </form>`
      : html`<h1>Done, thank you!</h1><p class="muted">We'll let you know when the next round is up.</p>`}
    </section>`, { bare: true }));
});

// The one file the panel sees of a concept (lib/concept-production.js shownFile). Uploads are private and panel members have
// no login, so their link opens it: read-only, only for a concept in an open round, and nothing else of the production.
gates.get('/p/:token/concepts/:id/media', (req, res) => {
  const m = one('SELECT id FROM panel_members WHERE token = ? AND brand_id = ?', String(req.params.token), B());
  const c = m && one(`SELECT c.id FROM concepts c JOIN panel_rounds r ON r.id = c.round_id AND r.brand_id = c.brand_id
                      WHERE c.id = ? AND c.brand_id = ? AND c.status = 'panel' AND r.status = 'open' AND r.closes_at > datetime('now')`, Number(req.params.id), B());
  const shown = c && conceptProduction.shownFile(c.id);
  if (!shown) return res.status(404).end();
  res.set('Cache-Control', 'private, no-cache');
  res.sendFile(shown.file, { cacheControl: false });
});

// Counted per link, not per address: a panel voting together shares one Wi-Fi address, and a skills test can have 70+ items.
gates.post('/p/:token/vote', limit({ name: 'vote', max: 200, windowMs: 60 * 60 * 1000, key: req => `${req.ip}:${req.params.token}` }), (req, res) => {
  const m = one('SELECT * FROM panel_members WHERE token = ? AND brand_id = ?', String(req.params.token), B());
  if (!m) return res.status(404).end();
  if (req.body.item_id) {
    skilltests.vote(req.body.item_id, { memberId: m.id }, req.body.vote === '1', req.body.reason);
    return res.redirect(`/p/${m.token}`);
  }
  const c = one(`SELECT c.* FROM concepts c JOIN panel_rounds r ON r.id = c.round_id AND r.brand_id = c.brand_id WHERE c.id = ? AND c.brand_id = ? AND r.status = 'open' AND c.status = 'panel'`, Number(req.body.concept_id), B());
  if (c) {
    run('INSERT OR IGNORE INTO gate_votes (brand_id, concept_id, gate, panel_member_id, vote, reason) VALUES (?, ?, 2, ?, ?, ?)',
      B(), c.id, m.id, req.body.vote === '1' ? 1 : 0, String(req.body.reason || '').slice(0, 300));
  }
  res.redirect(`/p/${m.token}`);
});
