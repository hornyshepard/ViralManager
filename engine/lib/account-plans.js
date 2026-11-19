// Each account's plan card and starting settings (the owner, 8 Oct 2026: "da la toate trei, contul se alege înainte").
// - The account is chosen before a piece is made ("Make it") and stays on the piece until it is posted. The accounts
//   are lib/social-accounts.js's (vetto-publish): the piece's account is productions.account_id (setPiece). This file
//   adds no account of its own; it fills the two columns kept for it there, `plan` and `defaults` (setPlan, setDefaults).
// - The plan card, written by the editor: for whom, what we test, formats, how often, how we measure. "How often" is the
//   account's daily_target, the pace on /to-post ("Meme 0/3"): one number, kept in one place.
// - The starting settings (branding, look, length) are precedents, not rules: a piece starts from them and may change
//   any of them; the change shows next to the piece.
import { run, json } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as social from './social-accounts.js';
import { BRANDING, brandingOf } from './claude.js';
import { isLook, look as lookNamed, lookFor, DEFAULT_LOOK } from './text-looks.js';

// The plan card. `per_day` is the account's daily_target.
export const FIELDS = [
  // the example: the brand kit's main audience, read when the form is drawn
  { key: 'audience', label: 'For whom', hint: 'Who should watch, and download.', get placeholder() { return `e.g. ${brandCtx().audience.primary || 'who they are, their age, when they watch'}`; } },
  { key: 'testing', label: 'What we test', hint: 'The one question this account answers.', placeholder: 'e.g. can an account grow with no person on camera?' },
  { key: 'formats', label: 'Formats', hint: 'What it posts, to start.', placeholder: 'e.g. food memes in native fonts, with the AI label' },
  { key: 'per_day', label: 'How often', hint: 'Posts a day: the pace in To post.', number: true },
  { key: 'measure', label: 'How we measure', hint: 'The number that says it works.', placeholder: 'e.g. views and followers until 1,000, then link clicks and vouchers' },
];
const TEXTS = FIELDS.filter(f => !f.number).map(f => f.key);
export const LENGTHS = [8, 15, 30, 60];

// What each of the four accounts of the October test starts from (PLAN-CONTURI, 8 Oct). Picked once per account;
// every value can be changed on the card, and on any piece.
export const STARTERS = {
  brand: { label: 'The brand (FMPT2)', branding: 'light', look: null, seconds: 15, per_day: 1 },
  twin: { label: 'A twin: the same footage, edited again', branding: 'human', look: DEFAULT_LOOK, seconds: 30, per_day: 2 },
  meme: { label: 'Meme: made by Vetto, no person on camera', branding: 'human', look: DEFAULT_LOOK, seconds: 8, per_day: 3 },
  person: { label: 'A person on camera (UGC)', branding: 'human', look: DEFAULT_LOOK, seconds: 60, per_day: 2 },
};
// With no card and no starter: the app's own defaults.
const NONE = { branding: brandingOf(null), look: null, seconds: null, per_day: null };

const text = (v, n = 400) => String(v ?? '').trim().slice(0, n) || null;

// An account with its card: { account, plan, defaults } (plan and defaults are {} when nothing is written).
export function get(accountId) {
  const account = social.get(accountId);
  if (!account) return null;
  return { account, plan: json(account.plan, {}) || {}, defaults: json(account.defaults, {}) || {} };
}

// What a new piece for this account starts from: the card's settings, else its starter's, else the app's defaults.
export function startsFrom(accountId) {
  const c = get(accountId);
  const s = STARTERS[c?.plan.starter] || NONE;
  const pick = k => (c && c.defaults[k] !== null && c.defaults[k] !== undefined ? c.defaults[k] : s[k]);
  return { branding: brandingOf(pick('branding')), look: isLook(pick('look')) ? pick('look') : null, seconds: pick('seconds') ?? null,
    per_day: c?.account.daily_target ?? null };
}

// How much of the card is written, of the five fields; `written`: of the editor's four in words (the pace may come from the
// Accounts page or its script).
export const written = c => (c ? TEXTS.filter(k => c.plan[k]).length : 0);
export const filled = c => written(c) + (c && c.account.daily_target !== null && c.account.daily_target !== undefined ? 1 : 0);

// Saves the card from its form. The starter fills the settings left on "as the starter" and, when "How often" is empty
// and the account has no pace yet, its posts a day. The pace itself is saved through lib/social-accounts.js.
export function save(accountId, form = {}, userId = null) {
  const c = get(accountId);
  if (!c) throw new Error('That account does not exist.');
  if (c.account.archived_at) throw new Error('That account is archived. Restore it on the Accounts page first.');
  const starter = Object.hasOwn(STARTERS, String(form.starter || '')) ? String(form.starter) : null;
  const perDay = String(form.per_day ?? '').trim();
  const pace = perDay !== '' ? perDay : c.account.daily_target === null && starter ? String(STARTERS[starter].per_day) : null;
  if (pace !== null) social.update(c.account.id, { daily_target: pace });
  const plan = { starter, ...Object.fromEntries(TEXTS.map(k => [k, text(form[k])])), by: userId, at: new Date().toISOString() };
  const defaults = {
    branding: Object.hasOwn(BRANDING, String(form.branding || '')) ? String(form.branding) : null,
    look: isLook(form.look) ? String(form.look) : null,
    seconds: LENGTHS.includes(Number(form.seconds)) ? Number(form.seconds) : null,
  };
  social.setPlan(c.account.id, plan);
  social.setDefaults(c.account.id, defaults);
  return get(c.account.id);
}

// The starting settings, in words: "Human, no brand · TikTok Classic · 30 s".
export const settingsLine = s => [BRANDING[s.branding], lookNamed(s.look || lookFor(s.branding)).label, s.seconds ? `${s.seconds} s` : ''].filter(Boolean).join(' · ');

// What a piece changed from its account's start: [{ what, piece, start }], empty when it kept everything. Only what a
// piece records itself (its branding and its look) is compared.
export function changes(p) {
  if (!p?.account_id || !social.get(p.account_id)) return [];
  const s = startsFrom(p.account_id);
  const out = [];
  const branding = brandingOf(p.branding);
  if (branding !== s.branding) out.push({ what: 'Branding', piece: BRANDING[branding], start: BRANDING[s.branding] });
  const look = isLook(p.look) ? p.look : lookFor(branding);
  const startLook = s.look || lookFor(s.branding);
  if (String(look).split('@')[0] !== String(startLook).split('@')[0]) out.push({ what: 'Look', piece: lookNamed(look).label, start: lookNamed(startLook).label });
  return out;
}

// The settings a new piece takes: the account's start, unless the "Make it" form picked a branding or a look.
export function forNewPiece(accountId, form = {}) {
  const s = startsFrom(accountId);
  const branding = Object.hasOwn(BRANDING, String(form.branding || '')) ? String(form.branding) : s.branding;
  const look = isLook(form.look) ? String(form.look) : form.branding && form.branding !== s.branding ? null : s.look;
  return { branding, look, seconds: s.seconds };
}

// After a piece is made for an account: the piece keeps the account (social.setPiece) and the look and branding it
// starts in. Called before the piece is started, so the first render already uses them. Null leaves it without one.
export function applyTo(productionId, accountId, { look = null, branding = null } = {}) {
  social.setPiece(productionId, accountId || null);
  run('UPDATE productions SET look = COALESCE(?, look), branding = COALESCE(?, branding) WHERE id = ? AND brand_id = ?',
    isLook(look) ? look : null, Object.hasOwn(BRANDING, String(branding || '')) ? branding : null, Number(productionId), B());
}
