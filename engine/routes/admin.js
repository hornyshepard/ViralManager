// Own passwords and the machine check: Account → Password for everyone, Users and This machine for Dumitru.
// Managing people needs a session opened with the admin's own password, like approving a spend.
import { Router } from 'express';
import { one, all } from '../lib/db.js';
import { html, page, pageHead, flash, localTime } from '../lib/html.js';
import { requireUser, requireAdmin, requireOwnLogin, verifyLogin, setPassword, passwordProblem, sessionFor, setSession, sharedPasswordOn, PASSWORD_MIN } from '../lib/auth.js';
import { loginGuard } from '../lib/ratelimit.js';
import * as doctor from '../lib/doctor.js';
import * as spaces from '../lib/spaces.js';

export const admin = Router();
// Shares its counts with the login form: a wrong current password counts as a wrong login.
const guard = loginGuard();
const safeNext = v => (/^\/(?![/\\])/.test(String(v || '')) ? String(v) : '');
const back = (res, url, msg, bad = false) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

// ---------------------------------------------------------------- your own password
admin.get('/account', requireUser, (req, res) => {
  const next = safeNext(req.query.next);
  const own = req.user.hasPassword;
  res.send(page(req, 'Your password', html`
    ${flash(req)}
    ${pageHead({ title: 'Your password', lead: own ? `Set ${localTime(req.user.password_set_at)}. A new one logs you out everywhere else.` : 'You have no password of your own yet.' })}
    ${req.session.via !== 'own' ? html`<section class="card"><p>You logged in with the team's shared password. Set your own now: from then on only your own works for you,
      and approving a spend needs it.</p>${next ? html`<p class="small"><a href="${next}">Not now</a></p>` : ''}</section>` : ''}
    <section class="card narrow">
      <form method="post" action="/account" class="stack">
        <label>${own ? 'Current password' : 'The shared password you logged in with'} <input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password <input type="password" name="password" autocomplete="new-password" minlength="${PASSWORD_MIN}" maxlength="200" required></label>
        <label>The same again <input type="password" name="again" autocomplete="new-password" minlength="${PASSWORD_MIN}" maxlength="200" required></label>
        <p class="small muted">At least ${PASSWORD_MIN} characters. A short sentence is easier to remember than a code.</p>
        <input type="hidden" name="next" value="${next}">
        <button class="primary">Save my password</button>
      </form>
    </section>`));
});

admin.post('/account', requireUser, async (req, res) => {
  const next = safeNext(req.body.next);
  const here = `/account${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  const wait = guard.blocked(req, req.user.id);
  if (wait) return back(res, here, `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} minutes.`, true);
  const user = one('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!(await verifyLogin(user, req.body.current || ''))) { guard.fail(req, user.id); return back(res, here, 'The current password is wrong.', true); }
  const problem = passwordProblem(req.body.password);
  if (problem) return back(res, here, problem, true);
  if (req.body.password !== req.body.again) return back(res, here, 'The two new passwords differ.', true);
  guard.clear(req, user.id);
  const sv = await setPassword(user.id, req.body.password);
  setSession(req, res, sessionFor({ ...user, session_version: sv }, 'own'));
  back(res, next || '/account', 'Your password is saved. Other devices are logged out.');
});

// ---------------------------------------------------------------- people (Dumitru)
admin.get('/admin/users', requireUser, requireAdmin, requireOwnLogin, (req, res) => {
  const users = all('SELECT id, name, role, password_hash IS NOT NULL AS own, password_set_at FROM users ORDER BY id');
  const without = users.filter(u => !u.own).length;
  const shared = sharedPasswordOn();
  res.send(page(req, 'Users', html`
    ${flash(req)}
    ${pageHead({ title: 'Users', lead: 'Everyone logs in with a password of their own. Set one for someone new, or a new one when it is forgotten.' })}
    <section class="card"><p>Shared password: <b>${shared ? 'on' : 'off'}</b>.
      ${shared ? (without ? `${without} ${without === 1 ? 'person still uses' : 'people still use'} it. It stops working for each person once they have their own.`
        : html`Everyone has their own password now: set <code>ENGINE_SHARED_PASSWORD=off</code> in <code>.env</code> and restart the app.`)
        : without ? 'People without their own password cannot log in.' : ''}</p></section>
    <section class="card stack">
      ${users.map(u => html`<div class="stack">
        <div class="row"><b>${u.name}</b><span class="small muted">${u.role === 'admin' ? 'brand, approves spend' : u.role}</span>
          ${u.own ? html`<span class="pill ok">own password</span><span class="small muted">since ${localTime(u.password_set_at)}</span>`
            : html`<span class="pill ${shared ? 'warn' : 'bad'}">${shared ? 'shared password' : 'no password'}</span>`}</div>
        <form method="post" action="/admin/users/${u.id}/password" class="row">
          <input type="password" name="password" autocomplete="new-password" minlength="${PASSWORD_MIN}" maxlength="200" required aria-label="New password for ${u.name}" placeholder="New password for ${u.name}">
          <button>Set</button></form></div>`)}
    <p class="small muted">A new password logs that person out everywhere. Give it to them privately; they can change it under Account → Password.
      On the server, <code>npm run password -- &lt;name&gt;</code> does the same.</p>
    </section>`));
});

admin.post('/admin/users/:id/password', requireUser, requireAdmin, requireOwnLogin, async (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', Number(req.params.id));
  if (!u) return back(res, '/admin/users', 'This person does not exist.', true);
  try {
    const sv = await setPassword(u.id, req.body.password);
    if (u.id === req.user.id) setSession(req, res, sessionFor({ ...u, session_version: sv }, 'own'));
    back(res, '/admin/users', `${u.name} has a new password and is logged out everywhere.`);
  } catch (e) { back(res, '/admin/users', e.message, true); }
});

// ---------------------------------------------------------------- this machine (the same list as npm run doctor)
const PILL = { ok: ['ok', 'ok'], warn: ['warn', 'look at it'], bad: ['bad', 'missing'], info: ['muted', 'info'] };
admin.get('/admin/doctor', requireUser, requireAdmin, async (req, res) => {
  const r = await doctor.report();
  const count = st => r.sections.flatMap(s => s.items).filter(i => i.state === st).length;
  res.send(page(req, 'This machine', html`
    ${pageHead({ title: 'This machine', lead: `What the engine has and lacks here: ${count('bad')} missing, ${count('warn')} to look at. The same list as npm run doctor. Env values are never shown.` })}
    ${r.sections.map(s => html`<section class="card"><h2>${s.title}</h2><div class="table-wrap"><table class="tbl"><tbody>
      ${s.items.map(i => html`<tr><td><span class="pill ${PILL[i.state][0]}">${PILL[i.state][1]}</span></td><td><b>${i.name}</b>${i.about ? html`<span class="meta">${i.about}</span>` : ''}</td>
        <td style="overflow-wrap:anywhere">${i.detail}${i.fix && i.state !== 'ok' ? html`<span class="meta">${i.fix}</span>` : ''}</td></tr>`)}
    </tbody></table></div></section>`)}`));
});

// ---------------------------------------------------------------- the six spaces (rebrand, stage 1)
// Records per space and per table, read-only, so the plan's inventory (.claude/board/PLAN-REBRAND.md) can be checked on
// staging and production. A table in "unmapped" was added without a space; "missing" lists mapped tables this database lacks.
admin.get('/admin/spaces.json', requireUser, requireAdmin, (req, res) => res.json(spaces.counts()));
