// The brand API's keys for people outside the team (30 Nov 2026, the MCP for Toqan): a cap on what one key may spend
// in a month, and a brand made through the API with its onboarding answers, so a restaurant starts without the pages.
//
// A key is a membership's own token (memberships.api_token, routes/api.js). memberships.api_cap_usd is that key's
// own monthly cap in USD, on top of the brand's cap (lib/spend.js): NULL is none (the team's keys), a number stops the
// key's paid calls once what this person spent in this brand this month, plus the call, would pass it. What they
// spent is counted from the rows that name them: what the chat paid for (outside_costs.made_by, with a stage's
// cost_usd), the stages Vetto wrote at their ask (brand_stages, author vetto, made_by), and the brand scans they
// started (brand_scans.started_by). The month is UTC, like the brand cap.
//
// A brand made through the API: the key's person owns it. They may do it when they own the key's brand or are a team
// admin. Someone who is not an admin makes at most API_BRANDS_MAX brands this way, and each starts with a low brand
// cap and a key with its own cap (both API_CAP_USD), which only the team raises (the brand's Spend page, the SQL).
import { one, all, run, addColumn, token, tx } from './db.js';
import * as spend from './spend.js';
import './stages.js';        // brand_stages, outside_costs
import './brand-scan.js';    // brand_scans
import { addOwnBrand, NAME_MAX } from './invitations.js';
import { liveUserByEmail, normEmail } from './auth.js';
import { setUpBrand, answers as cleanAnswers, QUESTIONS } from './onboarding.js';
import * as intake from './intake.js';
import * as steps from './steps.js';

addColumn('memberships', 'api_cap_usd', 'REAL');

const envUsd = (v, d) => { const n = Number(v); return v !== undefined && v !== '' && Number.isFinite(n) && n > 0 ? n : d; };
export const API_CAP_USD = () => envUsd(process.env.VETTO_API_CAP_USD, 10);
export const API_BRANDS_MAX = () => Math.max(0, Math.floor(envUsd(process.env.VETTO_API_BRANDS_MAX, 3)));
const r2 = x => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- the key's own cap
// What one person spent in one brand this month, in USD.
export function spent(userId, brandId) {
  const [c, ca] = spend.inMonth('created_at');
  return r2(one(`SELECT COALESCE(SUM(usd), 0) AS usd FROM outside_costs WHERE brand_id = ? AND made_by = ? AND ${c}`, brandId, userId, ...ca).usd
    + one(`SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM brand_stages WHERE brand_id = ? AND made_by = ? AND author = 'vetto' AND ${c}`, brandId, userId, ...ca).usd
    + one(`SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM brand_scans WHERE brand_id = ? AND started_by = ? AND ${c}`, brandId, userId, ...ca).usd);
}

// { cap_usd, spent_usd, left_usd } for a key's membership, or null when the key has no cap of its own.
export function keyCap(membershipId) {
  const m = one('SELECT user_id, brand_id, api_cap_usd FROM memberships WHERE id = ?', Number(membershipId));
  if (!m || m.api_cap_usd === null || m.api_cap_usd === undefined) return null;
  const s = spent(m.user_id, m.brand_id);
  return { cap_usd: m.api_cap_usd, spent_usd: s, left_usd: r2(Math.max(0, m.api_cap_usd - s)) };
}

// Before a paid call through a key: throws a 402 when the call would pass the key's own cap. usd is the estimate.
export function guard(membershipId, usd = 0) {
  const c = keyCap(membershipId);
  if (!c) return;
  if (c.spent_usd + Number(usd || 0) > c.cap_usd + 1e-9) {
    const head = c.spent_usd >= c.cap_usd - 1e-9 ? `This key's own cap is reached: $${c.spent_usd.toFixed(2)} of $${c.cap_usd.toFixed(2)} this month`
      : `This call (~$${Number(usd).toFixed(2)}) is over what is left of this key's own cap: $${(c.cap_usd - c.spent_usd).toFixed(2)} of $${c.cap_usd.toFixed(2)} left this month`;
    throw Object.assign(new Error(`${head}. Ask the Vetto team to raise it.`),
      { status: 402, name: 'KeyCapError' });
  }
}

// ---------------------------------------------------------------- a brand made through the API
// The questions of the brand onboarding, as the API shows them: the key, the question, the options and what may be
// written. They branch (phase 3, PR E): first: true are asked first, to everyone; asked_only_when names the earlier
// answer that brings a question in (any one of the values picked). An answer to a question not asked is dropped. rank:
// at most 8 are asked (lib/onboarding.js SHOWN_MAX), those of the lowest rank; the rest are optional, as on the page.
export const questions = () => QUESTIONS.map(q => ({ key: q.key, first: Boolean(q.road), rank: q.rank, question: q.q, why: q.why, pick_at_most: q.max || null,
  asked_only_when: q.show ? [].concat(q.show).map(c => ({ question: c.q, picked_any_of: c.any })) : null,
  options: q.options.map(([value, label]) => ({ value, label })), only_alone: q.exclusive || [],
  text: q.text ? { label: q.text.label, max: q.text.max, only_when: q.text.when || null, is_link: Boolean(q.text.link) } : null,
  ...(q.more ? { more: { key: q.more.key, label: q.more.label, max: q.more.max, only_when: q.more.when } } : {}) }));

// How many brands this person made through the API.
const madeByApi = userId => one(`SELECT COUNT(*) AS n FROM brand_settings s JOIN brands b ON b.id = s.brand_id
  WHERE s.key = 'made_by_api' AND s.value = ? AND b.archived_at IS NULL`, String(userId)).n;

// member: { user_id, role } in the key's brand. body: { name, answers, website?, accounts? }. Returns the new brand,
// its key (the new owner's own) and what Vetto understood from the answers.
export function createBrand(member, body = {}, { said_in = null } = {}) {
  const user = one('SELECT id, name, role FROM users WHERE id = ? AND disabled_at IS NULL', member.user_id);
  if (!user) throw Object.assign(new Error('No such person.'), { status: 401 });
  const admin = user.role === 'admin';
  if (!admin && member.role !== 'owner') throw Object.assign(new Error('Only an owner of the key\'s brand, or a Vetto admin, makes a new brand.'), { status: 403 });
  if (!admin && madeByApi(user.id) >= API_BRANDS_MAX()) {
    throw Object.assign(new Error(`You made ${API_BRANDS_MAX()} brands through the API already. Ask the Vetto team for more.`), { status: 403 });
  }
  return makeBrand(user, body, admin ? null : API_CAP_USD(), { said_in });
}

// The brand itself, owned by user, with its key; cap null is none (the team's keys, and sign-up from the chat).
function makeBrand(user, body, cap, { said_in = null } = {}) {
  const name = String(body.name ?? '').trim();
  if (!name) throw new Error('name: the brand needs a name.');
  // the website and the accounts may come on their own; they go where the onboarding keeps them (the question "have")
  const a = { ...(body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : {}) };
  const website = String(body.website ?? '').trim(), accounts = String(body.accounts ?? '').trim();
  if (website || accounts) {
    const have = { pick: [], ...(a.have || {}) };
    const pick = new Set(Array.isArray(have.pick) ? have.pick : []);
    pick.delete('nothing');
    if (website) { pick.add('website'); have.text = website; }
    if (accounts) { pick.add('social'); have.accounts = accounts; }
    a.have = { ...have, pick: [...pick] };
  }
  cleanAnswers(a);   // throws on a wrong answer before anything is made
  // the goal, the caps and the way are the person's decisions: like a piece's approval, each keeps their words, quoted
  const unsaid = ['goal', 'caps', 'way'].filter(k => body[k] !== undefined && body[k] !== null && body[k] !== '' && !intake.wordsFor(body.words, k));
  if (unsaid.length) throw Object.assign(new Error(`words: the ${unsaid.join(', the ')} ${unsaid.length === 1 ? 'is a decision' : 'are decisions'} of the person; send what they said when they confirmed, quoted (one line, or { goal, caps, way }).`), { status: 400 });
  // each step is its own transaction (addOwnBrand, setUpBrand); a later step that fails archives the half-made brand
  if (body.said_by !== undefined && body.said_by !== null && !['person', 'agent'].includes(body.said_by)) throw Object.assign(new Error('said_by: person or agent.'), { status: 400 });
  const b = addOwnBrand(user, { open: false });
  // the request's step goes to the new brand's log, as the page's Add a brand does: its decisions carry the request id
  steps.forBrand(b.id);
  try {
    // the caps the person confirmed; a key with its own cap never makes a brand above it
    const caps = body.caps && typeof body.caps === 'object' ? { ...body.caps } : null;
    if (caps && cap !== null) caps.monthly_usd = Math.min(Number(caps.monthly_usd) > 0 ? Number(caps.monthly_usd) : cap, cap);
    const set = setUpBrand(b.id, b.slug, { name, answers: a, goal: body.goal, caps, way: body.way, words: body.words, said_by: body.said_by ?? null }, { userId: user.id, said_in });
    const key = token();
    tx(() => {
      run('UPDATE memberships SET api_token = ?, api_cap_usd = ? WHERE user_id = ? AND brand_id = ?', key, cap, user.id, b.id);
      run(`INSERT INTO brand_settings (brand_id, key, value) VALUES (?, 'made_by_api', ?)`, b.id, String(user.id));
      if (cap !== null && !set.caps) run('UPDATE brands SET monthly_cap_usd = ? WHERE id = ?', cap, b.id);
    });
    return { brand: { id: b.id, slug: set.slug, name: set.name }, key, you: { name: user.name, role: 'owner' },
      brand_cap_usd: spend.limits(b.id).cap, ads_cap_usd: spend.adsCap(b.id), key_cap_usd: cap, understood: set.understood, needs: set.needs,
      goal: set.goal, way: set.way, kit: set.kit, skipped: set.skipped };
  } catch (e) {
    run('UPDATE brands SET archived_at = CURRENT_TIMESTAMP WHERE id = ?', b.id);
    throw e;
  }
}

// ---------------------------------------------------------------- sign-up from the chat (3 Dec 2026, system/LENS-MCP.md)
// After the right sign-up code (routes/api.js): the person (made now, or the email's own account) and a key for each
// brand they are in. A brand is made when they name one, or when they are in none (a working name from the email).
// Open to any email, with no cap of its own: the tool is used by the team for now (decided 3 Dec 2026). A key a
// membership already has is kept, so a Shortcut or another chat that uses it goes on working.
// Returns { user, brands: [{ slug, name, role, key, new }] }, or null when the email belongs to a disabled account.
export function signUp(email, { name = '', brand = null } = {}) {
  const e = normEmail(email);
  let user = liveUserByEmail(e);
  if (!user) {
    if (one('SELECT id FROM users WHERE email = ? COLLATE NOCASE', e)) return null;
    // like an account made by an invitation (lib/invitations.js acceptInvitation); the pages ask for the rest at the first sign-in
    const id = run(`INSERT INTO users (name, role, api_token, email, email_verified_at, created_at) VALUES (?, 'member', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      (String(name).trim() || e.split('@')[0]).slice(0, NAME_MAX), token(), e).lastInsertRowid;
    user = one('SELECT * FROM users WHERE id = ?', id);
  } else {
    run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP) WHERE id = ?', user.id);
  }
  const mine = () => all(`SELECT m.id, m.role, m.api_token, b.slug, b.name FROM memberships m JOIN brands b ON b.id = m.brand_id
    WHERE m.user_id = ? AND m.removed_at IS NULL AND b.archived_at IS NULL ORDER BY m.id`, user.id);
  let made = null;
  const wanted = brand && String(brand.name ?? '').trim();
  if (wanted || !mine().length) {
    const domain = e.split('@')[1]?.split('.')[0] || 'my';
    made = makeBrand(user, { ...(brand || {}), name: wanted || `${domain[0].toUpperCase()}${domain.slice(1)}` }, null).brand.slug;
  }
  const brands = mine().map(m => {
    let key = m.api_token;
    if (!key) { key = token(); run('UPDATE memberships SET api_token = ? WHERE id = ?', key, m.id); }
    return { slug: m.slug, name: m.name, role: m.role, key, new: m.slug === made };
  });
  return { user: { id: user.id, name: user.name }, brands };
}
