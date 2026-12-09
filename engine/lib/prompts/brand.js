// vetto-brand: how the brand enters every prompt (the brand brain as precedents, the playbook, the anchor and the
// branding level), and the brand's own prompts: the swap test, "Make it more <brand>", account profiles and
// comparisons, and the brand brain's suggested updates.
import { modes } from '../config.js';
import * as swaptest from '../swaptest.js';
import { LINE_MAX_WORDS } from '../copylint.js';
import { ask } from '../claude/client.js';
import { brandCtx } from '../brand-kit-store.js';
import { demoWords } from './demo-words.js';
import { brandVersionOf, whyForBrandOf } from '../legacy-names.js';
import { mascotOf } from '../shots.js';
import * as router from '../router.js';
import { str, arr, TEAM_CHOICES, BRANDING_DEFAULT, brandingOf } from './shared.js';

// Brand first (system/CONTENT-BRAIN.md, section 2). Skills test #1 found the lines written with the slip-box more generic
// than those without: they copied its example lines, and its notes outweighed the rulebook. So the rulebook comes first
// and wins, and the playbook gives methods only. The swap test's judge keeps its own wording, so its verdicts stay
// comparable across tests.
// Branding is a choice per piece (the team, 5 Oct 2026: "Not all content needs to be branded. Not everything has to be
// unique."): a piece may carry a brand anchor, or be a relatable, human piece with little or no brand. The team decides.
// No rules for content, only precedents (the team, 7 Oct 2026): the team always tests and tries, and Vetto builds
// precedents from what was tried and how it went. A precedent can be followed, adapted or broken; breaking one is an
// experiment, not a mistake. So each entry carries its strength (lib/db.js brandText), and only the team's own guardrail
// on the mascot and the logo is fixed. The brand brain still comes before the playbook and the notes.
export const RULEBOOK = (ctx = brandCtx()) => `${ctx.core.name} brand brain (the rulebook): precedents, not rules. The team tests and experiments; each entry is what was tried so far, with its strength and its examples. [strong precedent]: the team agreed it for now, so follow it unless the piece calls for something else. [experiment]: being tried, so vary it freely. [open]: not settled yet. Breaking a precedent is an experiment, not a mistake. Fixed, and not a precedent: ${(mascotOf(ctx)?.name || '') ? `${(mascotOf(ctx)?.name || '')} and the logo appear` : 'the logo appears'} only when the team ticked or asked for them. The brand brain comes before the notes below:`;
export const PLAYBOOK = "Creative playbook (how this team writes): methods to borrow. Write new words and situations rather than its example lines. Where it and the brand brain differ, the brand brain's precedents come first.";
export const ANCHOR_SPEC = (ctx = brandCtx()) => `anchor (what only ${ctx.core.name} has that this piece is built on, when it has one, taken from the brand brain: what the app does, a code that carries meaning such as the name play, the common enemy, or a feature from the Offer section; colours and the typeface are not anchors; ${(mascotOf(ctx)?.name || '') ? `${(mascotOf(ctx)?.name || '')}, the mascot, and the logo` : 'the logo'} only when the team asked for them; "none: a human piece" when it carries no brand), anchor_words (the exact words, or the picture, in the piece that carry the anchor; empty when there is none)`;
export const ANCHOR_RULE = (ctx = brandCtx()) => `Branding is a choice per piece: some pieces carry a ${ctx.core.name} anchor, others are just relatable or funny, with little or no brand. Both are fine; mix them. Name the anchor when a piece has one.`;
export const cleanAnchor = x => ({ anchor: str(x?.anchor, 160).trim(), anchor_words: str(x?.anchor_words, 200).trim() });

// An anchor that says there is none ("none: a human piece") is no anchor.
const noAnchor = a => !a.anchor || /^none\b/i.test(a.anchor);
// The anchor in the piece itself, for the shot list and the words over an upload, at the piece's branding level.
// Found on 5 Oct 2026: production #7 had nothing of the brand in the frame. That is fine for a human piece and wrong for a
// branded one, so the team picks. The mascot is a code only when a person ticked it.
export const BRAND_CODES = (ctx = brandCtx()) => ctx.identity.codes;
export function anchorRule(anchor, { mascot = false, branding = BRANDING_DEFAULT, ctx = brandCtx() } = {}) {
  const a = cleanAnchor(anchor);
  const name = ctx.core.name;
  const m = mascot ? (mascotOf(ctx)?.name || '') : '';
  const codes = [...BRAND_CODES(ctx), ...(m ? [m] : [])];
  const list = codes.join(', ');
  const level = brandingOf(branding);
  const named = noAnchor(a) ? '' : `Its anchor (what only ${name} has): ${a.anchor}${a.anchor_words ? ` ("${a.anchor_words}")` : ''}.`;
  if (level === 'human') return `Branding: human, no brand. Make it a relatable, human piece about these people's lives: no ${name} codes${codes.length ? ` (${list})` : ''}, no app and no slogan. The end card may be a plain line, or empty.${m ? ` ${m} stays, since a person ticked it.` : ''}`;
  if (level === 'branded') return `Branding: branded. ${named || 'Pick its anchor from the brand brain first.'} Show or say the anchor within the piece, through ${name}'s real codes${codes.length ? `: ${list}` : ''}.`;
  return `Branding: light. ${named ? `${named} ` : ''}Use at most one ${name} code, only where it fits naturally${codes.length ? ` (${list})` : ''}; none is fine. The piece works first as a human, relatable piece.`;
}

// ---------------------------------------------------------------- the swap test (lib/swaptest.js)
// Could another brand post this unchanged? Items are { kind: 'concept' | 'line', text, format, mechanism, family },
// judged in numbered batches with nothing about who wrote them. Returns one cleaned verdict per item, in order,
// or null where Claude gave none. A failed batch leaves its items unchecked: the check never costs the work it checks.
const SWAP_BATCH = 20;
const DEMO_SWAP = [
  (t) => ({ verdict: 'ours', anchor: `[demo] ${t.replace(/^\[demo\]\s*/, '').split(/\s+/).slice(0, 3).join(' ')}` }),
  (t, w) => ({ verdict: 'category', who: `[demo] ${w.peers}`, words: t.split(/\s+/).slice(0, 3).join(' ') }),
  (t) => ({ verdict: 'anyone', who: '[demo] a gym', words: t.split(/\s+/).slice(0, 2).join(' ') }),
];
export async function swapTest(items, brand, ctx = brandCtx()) {
  const name = ctx.core.name;
  const domain = ctx.words.domain || 'its field';
  if (modes.claude === 'demo') return items.map((x, i) => swaptest.clean(DEMO_SWAP[i % DEMO_SWAP.length](String(x.text), demoWords(ctx))));
  const out = items.map(() => null);
  for (let start = 0; start < items.length; start += SWAP_BATCH) {
    const batch = items.slice(start, start + SWAP_BATCH);
    const list = batch.map((x, i) => {
      const kind = x.kind === 'line' ? `line, ${String(x.family || 'campaign').replace(/_/g, ' ')}` : `concept${x.format ? `, ${x.format}` : ''}`;
      return `${i + 1}. [${kind}] "${swaptest.unbrand(x.text, ctx)}"${x.mechanism ? ` | mechanism: ${swaptest.unbrand(x.mechanism, ctx)}` : ''}`;
    }).join('\n');
    try {
      const r = await ask(`${name} rulebook:
${brand}

THE SWAP TEST. Below are ${batch.length} pieces of copy. For each one, imagine ${name}'s name, logo, mascot, colours, typeface and slogan taken out and another brand's put in.
Brand codes can be put on anything, so they do not make an idea ours: the situation, the idea and the words have to.
Could another brand post it unchanged, and would it work as well for them?
- "anyone": a brand outside ${domain} could post it (a bank, a gym, a phone network, a streaming service).
- "category": ${ctx.words.peers} could post it, but a brand outside ${domain} could not.
- "ours": only ${name} could post it, because of what ${name} is or does for these people.
Be strict. Most generic copy fits more than one brand, and a "category" or "anyone" verdict is useful.
Judge each item on its own. You are not told who wrote them or how. The brand's name is shown as [brand].

${list}

Return a JSON array with one object per item: n (its number), verdict ("ours", "category" or "anyone"),
who (for "category" or "anyone": a brand that could post it unchanged), words (for "category" or "anyone": the exact words from the item that would work for that brand; a verdict without quoted words does not count),
anchor (for "ours": the exact words that only ${name} could say).`, { maxTokens: 4000, task: 'swap' });
      for (const a of Array.isArray(r) ? r : r.items || []) {
        const n = Number(a?.n);
        if (Number.isInteger(n) && n >= 1 && n <= batch.length) out[start + n - 1] ??= swaptest.clean(a);
      }
    } catch (e) { console.log('[swap test]', e.message); }
  }
  return out;
}

// ---------------------------------------------------------------- "Make it more <brand>"
// The swap test measures; it never rewrites by itself (the team, 5 Oct 2026). When the team asks for a piece to be more
// the brand's, its hook or line goes back once, with the words the judge quoted when there are any, to be rebuilt on the
// brand's anchor (system/CONTENT-BRAIN.md, layer 6). The idea, the job and the length stay; the caller keeps the original for
// "Undo". Items are { kind, text, family, format, words, who }.
const DEMO_REWRITE = (x, w) => ({ text: `[demo] ${w.name}: ${String(x.text).replace(/^\[demo\]\s*/, '').split(/\s+/).slice(0, 2).join(' ')}`, anchor: `[demo] ${w.name}`, anchor_words: `[demo] ${w.name}`, changed: `[demo] Built on ${w.name}.` });
export async function rewriteGeneric(items, brand, ctx = brandCtx()) {
  const name = ctx.core.name;
  const clean = r => (r && str(r.text, 400).trim() ? { text: str(r.text, 400).trim(), ...cleanAnchor(r), changed: str(r.changed, 300) } : null);
  if (modes.claude === 'demo') return items.map(x => clean(DEMO_REWRITE(x, demoWords(ctx))));
  const list = items.map((x, i) => {
    const what = x.kind === 'line' ? `line, ${String(x.family || 'campaign').replace(/_/g, ' ')}, at most ${LINE_MAX_WORDS[x.family] || 8} words` : `concept hook${x.format ? ` for a ${x.format}` : ''}, one on-screen hook`;
    return `${i + 1}. [${what}] "${x.text}"${x.words ? ` | ${x.who || 'another brand'} could post it, because of: "${x.words}"` : ''}`;
  }).join('\n');
  const r = await ask(`${RULEBOOK(ctx)}
${brand}

The team asked to make these pieces more ${name} ("Make it more ${name}"). Rewrite each one so that only ${name} could post it.
- Keep its idea, its job and its length.
- Rebuild the quoted words around a ${name} anchor from the rulebook: what the app does, the name play, the common enemy, or a feature from the Offer section. Putting the name or the logo on it is not enough, and never add ${(mascotOf(ctx)?.name || '') ? `${(mascotOf(ctx)?.name || '')} or the logo` : 'the logo'}: a person decides when they appear.
- Write in the rulebook's Voice. Claim nothing the rulebook does not.

${list}

Return a JSON array with one object per piece: n (its number), text (the new version), ${ANCHOR_SPEC(ctx)}, changed (one sentence: what you changed).`, { maxTokens: 4000, task: 'rewrite' });
  const out = items.map(() => null);
  for (const a of Array.isArray(r) ? r : r.items || []) {
    const n = Number(a?.n);
    if (Number.isInteger(n) && n >= 1 && n <= items.length) out[n - 1] ??= clean(a);
  }
  return out;
}

// ---------------------------------------------------------------- brands (lib/brands.js)
// One account's profile from its analysed videos. Every claim cites the #ids it rests on; ids outside the account are dropped.
export async function brandProfile(acct, videos, mix, brand, ctx = brandCtx()) {
  const name = ctx.core.name;
  const ids = new Set(acct.ids);
  // Claude may write 49, "49" or "#49".
  const refs = v => [...new Set(arr(v, 12).map(x => Number(String(x).replace(/\D/g, ''))).filter(id => ids.has(id)))];
  const confidence = acct.ids.length >= 12 ? 'solid' : acct.ids.length >= 5 ? 'some' : 'thin';
  if (modes.claude === 'demo') {
    return {
      summary: `[demo] ${acct.name} on ${acct.platform}, ${acct.ids.length} video(s) analysed.`,
      how_they_win: [{ claim: '[demo] Opens on a relatable moment.', ids: acct.ids.slice(0, 2), evidence: '[demo] –' }],
      playbook: [{ structure: '[demo] Setup → twist', how_it_goes: '[demo] premise, turn, payoff', brand_version: '[demo] the group chat version', ids: acct.ids.slice(0, 1) }],
      signature: '[demo] –', never_do: '[demo] –', confidence,
    };
  }
  const mixText = Object.entries(mix).map(([k, l]) => `${k}: ${l.map(([v, n]) => `${v} ${n}`).join(', ')}`).join('\n');
  const r = await ask(`${name} rulebook:
${brand}

An account in ${name}'s Radar: ${acct.name} (${acct.platform} @${acct.handle}), ${acct.ids.length} analysed video(s).
Each video: #id | format | hook | labels (given without seeing the numbers) | numbers (when known).
${videos.join('\n')}

How often each label appears:
${mixText || '-'}

Write this account's profile from these videos only. Every claim cites the #ids it rests on and, where it helps, their numbers. Describe what they do, not what you assume about their strategy. With fewer than 5 videos, say plainly that the profile is thin.
Return a JSON object with keys:
summary (2 sentences: who this account is and how it shows up),
how_they_win (array of 3-6 {claim, ids (array of #id), evidence (the numbers or what is seen)}),
playbook (array of 2-4 {structure (a short name), how_it_goes (the beats), brand_version (how ${name} could use the structure with its own situation and codes, never their footage, sound or characters), ids}),
signature (what only this account does),
never_do (what they never try: white space ${name} could own).`, { model: router.route('profile', { asked: true }).model, maxTokens: 8000, task: 'profile' });
  return {
    summary: str(r.summary, 500),
    how_they_win: arr(r.how_they_win, 6).map(x => ({ claim: str(x.claim, 300), ids: refs(x.ids), evidence: str(x.evidence, 300) })).filter(x => x.claim),
    playbook: arr(r.playbook, 4).map(x => ({ structure: str(x.structure, 120), how_it_goes: str(x.how_it_goes, 400), brand_version: str(brandVersionOf(x), 400), ids: refs(x.ids) })).filter(x => x.structure),
    signature: str(r.signature, 400), never_do: str(r.never_do, 400), confidence,
  };
}

// Two to four profiles side by side: what they share, where they split, what only one does, what the brand takes.
export async function compareBrands(profiles, brand, ctx = brandCtx()) {
  const name = ctx.core.name;
  const keys = new Set(profiles.map(p => p.key));
  const ks = v => arr(v, 4).map(String).filter(k => keys.has(k));
  if (modes.claude === 'demo') {
    return {
      shared: [{ pattern: '[demo] relatable openings', accounts: [...keys] }],
      divergences: [{ topic: '[demo] where the brand sits', positions: profiles.map(p => ({ account: p.key, stance: '[demo] –' })) }],
      unique: profiles.map(p => ({ account: p.key, move: '[demo] –' })),
      take: [{ move: '[demo] the setup → twist shape', from: [...keys].slice(0, 1), why_for_brand: '[demo] –' }],
    };
  }
  const text = profiles.map(p => `ACCOUNT ${p.key} (${p.name})
summary: ${p.profile.summary || '-'}
how they win: ${(p.profile.how_they_win || []).map(x => x.claim).join(' | ') || '-'}
playbook: ${(p.profile.playbook || []).map(x => `${x.structure}: ${x.how_it_goes}`).join(' | ') || '-'}
signature: ${p.profile.signature || '-'} · never do: ${p.profile.never_do || '-'} · evidence: ${p.profile.confidence || '-'}
label mix: ${Object.entries(p.mix).map(([k, l]) => `${k} ${l.slice(0, 3).map(([v, n]) => `${v}×${n}`).join('/')}`).join('; ')}`).join('\n\n');
  const r = await ask(`${name} rulebook:
${brand}

Profiles of accounts in ${name}'s Radar:
${text}

Compare them for ${name}. Use the account keys exactly as given. Say where a profile's evidence is thin.
Return a JSON object with keys:
shared (array of {pattern, accounts}: what several of them do),
divergences (array of {topic, positions: array of {account, stance}}: where they deliberately differ),
unique (array of {account, move}: what only one of them does),
take (array of 2-4 {move, from (array of account keys), why_for_brand}: the strongest moves for ${name}, remade, never copied).`, { model: router.route('compare', { asked: true }).model, maxTokens: 6000, task: 'compare' });
  return {
    shared: arr(r.shared, 8).map(x => ({ pattern: str(x.pattern, 300), accounts: ks(x.accounts) })).filter(x => x.pattern),
    divergences: arr(r.divergences, 6).map(x => ({ topic: str(x.topic, 200), positions: arr(x.positions, 4).map(p => ({ account: ks([p.account])[0] || '', stance: str(p.stance, 300) })).filter(p => p.account) })).filter(x => x.topic),
    unique: arr(r.unique, 8).map(x => ({ account: ks([x.account])[0] || '', move: str(x.move, 300) })).filter(x => x.account && x.move),
    take: arr(r.take, 4).map(x => ({ move: str(x.move, 300), from: ks(x.from), why_for_brand: str(whyForBrandOf(x), 400) })).filter(x => x.move),
  };
}

// ---------------------------------------------------------------- the Brand brain learns (lib/proposals.js suggest)
// Up to five proposed rule updates from what the team chose (lib/decisions.js teamChoices). Each is a proposal a person
// uses, edits or dismisses: nothing here changes the rulebook. `rules` are the rows with their ids; `decided` are the
// proposals the team already used or dismissed, so a dismissed idea does not come back, each dismissal with its why when
// the team gave one (lib/taste.js).
export const SUGGEST_MAX = 5;
export async function suggestBrandUpdates({ rules = [], teamChoices = '', decided = [], ctx = brandCtx() }) {
  const name = ctx.core.name;
  const ids = new Set(rules.map(r => r.id));
  const clean = list => (Array.isArray(list) ? list : list?.proposals || []).slice(0, SUGGEST_MAX).map(x => ({
    rule_id: ids.has(Number(x?.rule_id)) ? Number(x.rule_id) : null, section: str(x?.section, 120).trim(),
    text: str(x?.text).trim(), yes: str(x?.yes).trim(), no: str(x?.no).trim(), why: str(x?.why, 600).trim(), evidence: str(x?.evidence, 600).trim(),
  })).filter(x => (x.rule_id || x.section) && (x.text || x.yes || x.no) && x.evidence);
  if (modes.claude === 'demo') {
    const r = rules.find(x => x.section === 'Voice') || rules[0];
    return clean(r ? [{ rule_id: r.id, text: '', yes: '[demo] a line the team kept', no: '[demo] a line the team changed',
      why: '[demo] Placeholder: no real suggestion in demo mode.', evidence: `[demo] ${String(teamChoices).split('\n')[0] || 'no choices'}` }] : []);
  }
  const book = rules.map(r => `#${r.id} ${r.section} [${['ok', 'fixed'].includes(r.status) ? 'agreed for now' : 'trying'}]: ${r.rule || '(empty)'}${r.yes_example ? ` | YES: ${r.yes_example}` : ''}${r.no_example ? ` | NO: ${r.no_example}` : ''}`).join('\n');
  const past = decided.map(d => `- ${d.status}: ${d.section}: ${String(d.text || '').slice(0, 160)}${d.why ? ` (why: ${String(d.why).slice(0, 160)})` : ''}`).join('\n');
  const r = await ask(`${name}'s rulebook is a working draft: the team finds the brand's voice, moments and messages over time, and the team decides every change. Each rule, with its id and whether the team is still trying it or agreed for now:
${book}

${TEAM_CHOICES}
${teamChoices || '-'}

Proposals the team already used or dismissed (do not propose a dismissed one again; a dismissal's why says what they did not want):
${past || '-'}

Propose at most ${SUGGEST_MAX} updates to the rulebook that follow what the team chose, the clearest first. Only propose what their choices show: a direction they keep taking, a reason they gave for a no (at Gate 1, or in what they said no to), words they changed, what did well when posted. Fewer is better than weak. Do not touch a rule their choices say nothing about.
- Change a rule's text only where the choices show it; otherwise propose only a YES or NO example from their own words.
- A YES carries one of ${name}'s own codes from the rulebook; a NO is a line any ${ctx.words.competitor} could post, with the reason in parentheses.
- Keep the rulebook's voice: short, plain sentences, no long dashes.
Return a JSON array of objects with keys: rule_id (the id of the rule it changes, or null for a new section), section (the rule's section, or the new section's name), text (the whole new text of the rule, or empty to keep it), yes (a YES example, or empty), no (a NO example, or empty), why (one sentence: what changes and why), evidence (the choices it rests on, quoted from the list above).`,
  { maxTokens: 6000, task: 'brand_suggest' });
  return clean(r);
}
