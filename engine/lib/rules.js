// The brand's own rules (Dec 2026, "breaks #5/#6": an owner could not set a rule without a script). One list in the kit
// group hard_rules: { id, text, kind: never|always|prefer, applies_to: all|image|video|copy, set_by, set_at }, and four switches
// (logo, wordmark, mascot, ai_people: default|on|off). The old safety lines are read into the list (rulesOf) and the "never"
// lines for pictures are kept in safety on every write, so the hard-rule checker (lib/hard-rules.js) reads what it always read.
// Generation reads them here: logoAllowed, aiPeopleAllowed, mascotAllowed and promptRules (lib/images.js, lib/shots.js,
// lib/hypit-source.js, lib/prompts/marketing.js). The checker still only flags; it does not block on these yet.
import { randomBytes } from 'node:crypto';
import { brandCtx, saveKitGroup } from './brand-kit-store.js';
import { B } from './brand-context.js';

export const KINDS = ['never', 'always', 'prefer'];
export const APPLIES = ['all', 'image', 'video', 'copy'];
export const SWITCHES = ['logo', 'wordmark', 'mascot', 'ai_people'];
export const SWITCH_VALUES = ['default', 'on', 'off'];
export const TEXT_MAX = 300;
export const RULES_MAX = 40;
export const SAFETY_MAX = 10;

export class RuleError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

// The brand's rules: the stored list, then each old safety line that is not in it (as a "never" rule for pictures).
export function rulesOf(ctx = brandCtx()) {
  const hr = ctx.hard_rules || {};
  const stored = (hr.rules || []).map(r => ({ ...r }));
  const have = new Set(stored.map(r => r.text.trim().toLowerCase()));
  const legacy = (hr.safety || []).filter(t => !have.has(t.trim().toLowerCase()))
    .map((t, i) => ({ id: `s${i + 1}`, text: t, kind: 'never', applies_to: 'image', set_by: '', set_at: '' }));
  return [...stored, ...legacy];
}
export const switchesOf = (ctx = brandCtx()) => ({ logo: 'default', wordmark: 'default', mascot: 'default', ai_people: 'default', ...(ctx.hard_rules?.switches || {}) });
export const readRules = (ctx = brandCtx()) => ({ rules: rulesOf(ctx), switches: switchesOf(ctx), kinds: KINDS, applies_to: APPLIES });

// ---------------------------------------------------------------- what generation reads
// A picture model never draws the logo unless the brand says it may (switch on); default and off keep the old ban.
export const logoAllowed = (ctx) => switchesOf(ctx).logo === 'on';
export const mascotAllowed = (ctx) => switchesOf(ctx).mascot !== 'off';
// AI-made people: the switch wins; with none set, the old ai_people setting.
export function aiPeopleAllowed(ctx) {
  const s = switchesOf(ctx).ai_people;
  return s === 'on' ? true : s === 'off' ? false : ctx.hard_rules?.ai_people === 'allowed';
}
// The brand's rules for one kind of work (image, video, copy), as a short text for a prompt ('' when there are none).
// At most PROMPT_RULE_WORDS words (copy: COPY_RULE_WORDS) so many long rules cannot flood a prompt: "never" rules first, then "always",
// then "prefer", each in the order set; a rule that does not fit is left out (the first "never" rule always stays).
export const PROMPT_RULE_WORDS = 60;
export const COPY_RULE_WORDS = 150;
const words = t => t.split(/\s+/).filter(Boolean).length;
export function promptRules(ctx, work) {
  const all = rulesOf(ctx).filter(r => r.applies_to === 'all' || r.applies_to === work);
  let left = work === 'copy' ? COPY_RULE_WORDS : PROMPT_RULE_WORDS;
  let first = true;
  const mine = KINDS.flatMap(k => all.filter(r => r.kind === k)).filter(r => {
    const n = words(r.text);
    if (n > left && !(first && r.kind === 'never')) return false;
    left -= n; first = false; return true;
  });
  const by = k => mine.filter(r => r.kind === k).map(r => r.text.trim().replace(/[.;]+$/, ''));
  const part = (label, k) => (by(k).length ? `${label}: ${by(k).join('; ')}.` : '');
  const nameOff = work !== 'copy' && switchesOf(ctx).wordmark === 'off' ? 'No brand name or wordmark in the picture.' : '';
  return [part('Brand rules, never', 'never'), part('Always', 'always'), part('Prefer', 'prefer'), nameOff].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- writes
const pick = (v, list, what) => { if (!list.includes(v)) throw new RuleError(`${what} must be one of ${list.join(', ')}.`); return v; };
function cleanText(t) {
  const v = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (!v) throw new RuleError('A rule needs its words (text).');
  if (v.length > TEXT_MAX) throw new RuleError(`A rule is at most ${TEXT_MAX} characters.`);
  return v;
}
// Writing also moves the old safety lines into the list, and keeps safety as the "never" lines for pictures.
function save(ctx, rules, switches) {
  const safety = rules.filter(r => r.kind === 'never' && (r.applies_to === 'image' || r.applies_to === 'all')).map(r => r.text).slice(0, SAFETY_MAX);
  saveKitGroup(B(), 'hard_rules', { ai_people: ctx.hard_rules.ai_people, safety, rules, switches });
}

// Add (no id), change (id) or remove (id, remove: true) one rule. A changed rule keeps what it is not given.
export function setRule({ id, text, kind, applies_to, remove } = {}, who = '') {
  const ctx = brandCtx();
  const rules = rulesOf(ctx);
  const at = new Date().toISOString();
  const by = String(who || '').slice(0, 80);
  if (id !== undefined && id !== null && id !== '') {
    const i = rules.findIndex(r => r.id === String(id));
    if (i < 0) throw new RuleError(`No rule ${String(id).slice(0, 20)} in this brand. Read the rules for the ids.`, 404);
    if (remove) { const [gone] = rules.splice(i, 1); save(ctx, rules, switchesOf(ctx)); return { removed: gone, rules }; }
    const r = rules[i];
    if (text !== undefined) r.text = cleanText(text);
    if (kind !== undefined) r.kind = pick(kind, KINDS, 'kind');
    if (applies_to !== undefined) r.applies_to = pick(applies_to, APPLIES, 'applies_to');
    Object.assign(r, { set_by: by, set_at: at });
    save(ctx, rules, switchesOf(ctx));
    return { rule: r, rules };
  }
  if (remove) throw new RuleError('Say which rule to remove (its id).');
  const rule = { id: `r${randomBytes(3).toString('hex')}`, text: cleanText(text), kind: pick(kind || 'never', KINDS, 'kind'), applies_to: pick(applies_to || 'all', APPLIES, 'applies_to'), set_by: by, set_at: at };
  const same = rules.find(r => r.text.trim().toLowerCase() === rule.text.toLowerCase() && r.kind === rule.kind && r.applies_to === rule.applies_to);
  if (same) return { rule: same, rules, unchanged: true };
  if (rules.length >= RULES_MAX) throw new RuleError(`A brand holds at most ${RULES_MAX} rules. Remove one first.`);
  rules.push(rule);
  save(ctx, rules, switchesOf(ctx));
  return { rule, rules };
}

export function setSwitch(name, value) {
  pick(name, SWITCHES, 'switch');
  pick(value, SWITCH_VALUES, 'value');
  const ctx = brandCtx();
  const switches = { ...switchesOf(ctx), [name]: value };
  save(ctx, rulesOf(ctx), switches);
  return { switches };
}
