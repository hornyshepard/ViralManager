// Your account, the people on this machine, and the machine check: Account for everyone, Users and This machine for a
// platform admin. Sign-in is an email code or Access (PR4): no passwords to set here. A brand's people and their roles
// are on Settings → Members (routes/members.js).
import { Router } from 'express';
import { all } from '../lib/db.js';
import { html, page, pageHead, localTime } from '../lib/html.js';
import { requireUser, requireOwnLogin, liveSessions } from '../lib/auth.js';
import { requirePlatformAdmin } from '../lib/brand-request.js';
import * as doctor from '../lib/doctor.js';
import * as spaces from '../lib/spaces.js';

export const admin = Router();
const HOW = { code: 'an email code', access: 'Cloudflare Access' };

// ---------------------------------------------------------------- your account
admin.get('/account', requireUser, (req, res) => {
  const n = liveSessions(req.user.id).length;
  res.send(page(req, 'Your account', html`
    ${pageHead({ title: 'Your account', lead: `You sign in with a one-time code sent to ${req.user.email || 'your email'}. No password to remember.` })}
    <section class="card narrow"><p>${req.user.name}${req.user.email ? html` · <span class="muted">${req.user.email}</span>` : ''}</p>
      <p class="small muted">This time you signed in with ${HOW[req.session.method] || 'an email code'}. You are signed in on ${n} ${n === 1 ? 'device' : 'devices'}.</p>
      <form method="post" action="/logout/everywhere"><button>Log out everywhere</button></form></section>`));
});

// ---------------------------------------------------------------- people on this machine (platform admin)
admin.get('/admin/users', requireUser, requirePlatformAdmin, requireOwnLogin, (req, res) => {
  const users = all('SELECT id, name, email, platform_admin, last_login_at, disabled_at FROM users ORDER BY id');
  res.send(page(req, 'Users', html`
    ${pageHead({ title: 'Users', lead: 'Everyone with an account on this machine. People sign in with an email code or Access; a brand\'s owner invites and removes its people on Settings → Members.' })}
    <section class="card"><div class="table-wrap"><table class="tbl"><tbody>
      ${users.map(u => html`<tr><td><b>${u.name}</b><br><span class="small muted">${u.email || 'no email'}</span></td>
        <td>${u.platform_admin ? html`<span class="pill ok">platform admin</span>` : ''}${u.disabled_at ? html`<span class="pill bad">disabled</span>` : ''}</td>
        <td class="small muted">${u.last_login_at ? `last sign-in ${localTime(u.last_login_at)}` : 'never signed in'}</td></tr>`)}
    </tbody></table></div></section>`));
});

// ---------------------------------------------------------------- this machine (the same list as npm run doctor)
const PILL = { ok: ['ok', 'ok'], warn: ['warn', 'look at it'], bad: ['bad', 'missing'], info: ['muted', 'info'] };
admin.get('/admin/doctor', requireUser, requirePlatformAdmin, async (req, res) => {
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
admin.get('/admin/spaces.json', requireUser, requirePlatformAdmin, (req, res) => res.json(spaces.counts()));
