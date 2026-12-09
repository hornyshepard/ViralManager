// The sprint tests (Sprints, Gates, Learnings): tensions from the Radar, concepts and their iterations, campaign
// lines. Not part of the content flow; no agent owns them (lib/prompts/README.md).
import { modes } from '../config.js';
import * as playbook from '../playbook.js';
import { ask } from '../claude/client.js';
import { str, arr, clampScore, kbBlock, validRefs, teamBlock, outputLanguage } from './shared.js';
import { brandCtx } from '../brand-kit-store.js';
import * as router from '../router.js';
import { RULEBOOK, PLAYBOOK, ANCHOR_SPEC, ANCHOR_RULE, cleanAnchor } from './brand.js';

// ---------------------------------------------------------------- tensions
export async function groupTensions(items, brand, ctx = brandCtx()) {
  if (modes.claude === 'demo') {
    const by = {};
    items.forEach(i => { (by[i.territory || 'Other'] ||= []).push(i.id); });
    return Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([label, ids]) => ({
      label: `[demo] ${label}`, summary: `[demo] ${ids.length} saves on this theme.`, item_ids: ids, strength: ids.length,
    }));
  }
  const list = items.map(i => {
    const a = i.analysis ? JSON.parse(i.analysis) : {};
    return `#${i.id} | territory: ${i.territory || '-'} | format: ${a.format_name || i.mechanism || '-'} | why: ${i.why || '-'} | caption: ${(i.title || '').slice(0, 160)}`;
  }).join('\n');
  const r = await ask(`${ctx.core.name} rulebook:
${brand}

The curator's saves from the last weeks:
${list}

Group them into 2-6 tensions: lived situations or pains that keep coming back and could become a Core Message.
A tension is a lived problem ("the group chat never decides"), not a topic ("food").
Return a JSON array of objects with keys: label (max 8 words), summary (1-2 sentences), item_ids (array of #id numbers), strength (how many saves support it).`,
  { model: router.route('tensions', { asked: true }).model, maxTokens: 3000, task: 'tensions' });
  const valid = new Set(items.map(i => i.id));
  return (Array.isArray(r) ? r : r.tensions || []).map(t => ({
    label: str(t.label, 120), summary: str(t.summary),
    item_ids: (t.item_ids || []).map(Number).filter(id => valid.has(id)),
    strength: Number(t.strength) || (t.item_ids || []).length,
  })).filter(t => t.label);
}

// ---------------------------------------------------------------- concepts and iterations
// The slip-box notes for the task (creative/, `use: concepts` or `use: iterate`) go into the prompt,
// and every concept comes back tagged so tests can be compared by angle, hook type and awareness.
const TAGS_SPEC = `angle_type (one of: ${playbook.ANGLE_TYPES.join(', ')}), hook_type (one of: ${playbook.HOOK_TYPES.join(', ')}),
awareness_stage (one of: ${playbook.AWARENESS.join(', ')}), hook_checks (an object with true or false for each of: ${playbook.HOOK_TESTS.join(', ')}; be strict, a false is useful),
hook_audit (the four hook killers: an object with each of ${playbook.HOOK_KILLERS.join(', ')} as {flag: true when the hook dies that way, words: the exact words from the hook that cause it, empty when it passes}; a flag without quoted words does not count)`;

function cleanTags(c, parent) {
  return {
    angle_type: playbook.pick(c.angle_type, playbook.ANGLE_TYPES),
    hook_type: playbook.pick(c.hook_type, playbook.HOOK_TYPES),
    awareness_stage: playbook.pick(c.awareness_stage, playbook.AWARENESS),
    hook_checks: playbook.hookChecks(c.hook_checks),
    hook_audit: playbook.hookAudit(c.hook_audit),
    changed: parent ? [...new Set(arr(c.changed, 2).map(x => playbook.pick(x, playbook.ELEMENTS)).filter(Boolean))] : [],
    kept: parent ? str(c.kept, 300) : '',
  };
}

// How an output ties back to the brief: the sprint angle it serves, one sentence on how it carries the Core Message,
// and the rulebook sections it leans on. The 1 Oct review asked for this link to be visible next to every concept and line.
// The rulebook's section names are listed: with the slip-box in the prompt, Claude otherwise cites slip-box notes as "rules".
const linkSpec = (sections, ctx) => `message_link (one sentence: how it carries the Core Message), rules_used (array of the ${ctx.core.name} rulebook sections it leans on, each exactly one of: ${sections.join(' | ') || '-'}; never a creative playbook note)`;
// An angle written with other case or spacing goes back to the sprint's own words; anything else is kept as Claude wrote it.
const matchAngle = (v, angles) => { const s = str(v, 200).trim(); return angles.find(a => a.trim().toLowerCase() === s.toLowerCase()) || s; };
// A rule may come back with words after its name ("Voice: lowercase, short"): the longest section name it starts with counts.
const pickRules = (v, sections) => {
  const match = x => {
    const t = String(x).trim().toLowerCase();
    return sections.filter(s => t === s.toLowerCase() || (t.startsWith(s.toLowerCase()) && /^[^\p{L}\p{N}]/u.test(t.slice(s.length))))
      .sort((a, b) => b.length - a.length)[0];
  };
  return [...new Set(arr(v, 6).map(match).filter(Boolean))];
};
const cleanLink = (c, angles, sections) => ({ angle: matchAngle(c.angle, angles), message_link: str(c.message_link, 300), rules_used: pickRules(c.rules_used, sections) });

// `playbook: false` leaves the slip-box out (the skills test, lib/skilltests.js): no writing rules, no tags, no hook tests.
// Iterations always use it, because "Iterate ×5" is a slip-box move.
export async function generateConcepts({ sprint, rules, angles, brand, radar, parent, count = 12, learnings = '', teamChoices = '', kbNotes = [], playbook: withPlaybook = true, sections = [], ctx = brandCtx() }) {
  const usePlaybook = withPlaybook || Boolean(parent);
  if (modes.claude === 'demo') {
    const list = angles.length ? angles : ['General angle'];
    const { ANGLE_TYPES: A, HOOK_TYPES: H, HOOK_TESTS: T, ELEMENTS: E } = playbook;
    return Array.from({ length: count }, (_, i) => ({
      ...cleanLink({ angle: parent ? parent.angle : list[i % list.length], message_link: `[demo] Carries "${sprint.core_message}" through this angle.`, rules_used: sections.slice(i % 3, i % 3 + 2) }, angles, sections),
      hook: parent ? `[demo] Variation ${i + 1}: ${parent.hook}` : `[demo] Hook ${i + 1} for "${list[i % list.length]}"`,
      mechanism: radar[i % Math.max(1, radar.length)]?.mechanism || 'Relatable pain',
      format: ['Skit 9s', 'POV on-screen text', 'Static', 'Poster'][i % 4],
      codes_used: 'mascot, pink #FF2F89',
      anchor: ['[demo] the swipe', '[demo] Surprise me', '[demo] the name play'][i % 3], anchor_words: '[demo] swipe',
      radar_item_ids: radar.length ? [radar[i % radar.length].id] : [],
      prescore: [5, 4, 4, 3, 2][i % 5],
      prescore_reason: '[demo] Test score, not a real evaluation.',
      kb_refs: kbNotes.length ? [kbNotes[i % kbNotes.length].id] : [],
      ...cleanTags(usePlaybook ? {
        angle_type: A[i % A.length], hook_type: H[i % H.length], awareness_stage: i % 3 ? 'problem-aware' : 'unaware',
        hook_checks: Object.fromEntries(T.map(t => [t, !(t === 'curiosity_gap' && i % 2)])),
        hook_audit: { disinterest: { flag: Boolean(i % 2), words: '[demo] Hook' } },
        changed: [E[i % E.length]], kept: '[demo] the tension and the mechanism',
      } : {}, parent),
    }));
  }
  const ideas = radar.map(i => {
    const a = i.analysis ? JSON.parse(i.analysis) : {};
    const adapt = (a.adaptations || []).map(x => x.hook).filter(Boolean).join(' / ');
    const p = i.pack ? JSON.parse(i.pack) : null;
    const perf = p && !p.failed ? ` | performance: ${p.creator ? `${p.creator.outlier}x creator median` : 'no baseline'}, share rate ${p.stats?.share_rate !== null && p.stats?.share_rate !== undefined ? `${(p.stats.share_rate * 100).toFixed(2)}%` : '?'}, ${p.avg_shot_s}s per shot` : '';
    return `#${i.id} | ${i.territory || '-'} | format: ${a.format_name || i.mechanism || '-'} — ${a.format_definition || ''} | keep: ${a.keep || '-'} | why: ${i.why || '-'}${perf}${adapt ? ` | earlier adaptation ideas: ${adapt}` : ''}`;
  }).join('\n');
  const task = parent
    ? `Write ${count} variations of the winning concept below, one per move of "Iterate ×5" in the playbook, in order.
Each variation changes one element (two at most) and keeps what made the winner work.
Winning concept: hook "${parent.hook}", mechanism "${parent.mechanism}", format "${parent.format}", angle "${parent.angle}" (${parent.angle_type || '-'}), hook type ${parent.hook_type || '-'}, awareness ${parent.awareness_stage || '-'}.${(() => {
  const audit = parent.hook_audit ? JSON.parse(parent.hook_audit) : null;
  const flags = playbook.killerFlags(audit);
  return flags.length ? `\nIts hook audit flagged: ${flags.map(k => `${k} ("${audit[k].words}")`).join('; ')}. Fix those first, in the variations that change the hook.` : '';
})()}`
    : `Write ${count} concepts for this Core Message, spread across the given angles${usePlaybook ? ' and at least 3 angle types' : ''}.`;
  const pb = usePlaybook ? `\n${PLAYBOOK}\n${playbook.forTask(parent ? 'iterate' : 'concepts')}\n` : '';
  const r = await ask(`${RULEBOOK(ctx)}
${brand}
${pb}
What our own tests say so far:
${learnings || (usePlaybook ? 'No test evidence yet: follow the playbook.' : 'No test evidence yet.')}
${teamBlock(teamChoices)}
Sprint ${sprint.number}
Core Message: ${sprint.core_message}
Hypothesis: ${sprint.hypothesis}
Angles (pains) to test: ${angles.join(' | ') || '-'}
Primary test metric: ${rules?.primary_metric || '-'}

Formats from the Radar you may use (take the mechanism and remake it; reusing a clip needs its rights checked first):
${ideas || '-'}
${kbBlock(kbNotes, 'the concepts')}
${task}
${ANCHOR_RULE(ctx)}
For each concept give a 1-5 score against the rulebook (5 = definitely ${ctx.core.name}) with the reason. Be honest: do not give everything a 5.
Return a JSON array of objects with keys: angle (one of the angles above, exactly as written), hook (exact on-screen text, in ${outputLanguage(ctx)}), mechanism, format, codes_used (which brand codes it uses), ${ANCHOR_SPEC(ctx)}, radar_item_ids (array of #id used), prescore (1-5), prescore_reason,
${linkSpec(sections, ctx)}${kbNotes.length ? ',\nkb_refs (array of knowledge-base ids the concept is built on)' : ''}${usePlaybook ? `,\n${TAGS_SPEC}` : ''}${parent ? `,
changed (array of 1-2 of: ${playbook.ELEMENTS.join(', ')}), kept (what this variation keeps from the winner)` : ''}.`,
  // 12 tagged concepts, each with hook tests and a hook audit, plus the thinking before them, run past 16k tokens.
  { maxTokens: 32000, timeoutMs: 420000, task: parent ? 'iterate' : 'concepts' });
  const valid = new Set(radar.map(i => i.id));
  return (Array.isArray(r) ? r : r.concepts || []).slice(0, count).map(c => ({
    ...cleanLink(c, angles, sections),
    hook: str(c.hook, 400), mechanism: str(c.mechanism, 300),
    format: str(c.format, 120), codes_used: str(c.codes_used, 300), ...cleanAnchor(c),
    radar_item_ids: (c.radar_item_ids || []).map(Number).filter(id => valid.has(id)),
    prescore: clampScore(c.prescore), prescore_reason: str(c.prescore_reason, 600),
    kb_refs: validRefs(c.kb_refs, kbNotes),
    ...cleanTags(usePlaybook ? c : {}, parent),
  })).filter(c => c.hook);
}

// ---------------------------------------------------------------- campaign lines
// Slogans for a sprint: campaign lines, end cards and caption openers (creative/4-create/create-lines.md).
// `playbook: false` leaves the slip-box out (the skills test): no writing rules and no tags.
export async function writeLines({ sprint, brand, radar = [], learnings = '', teamChoices = '', count = 12, kbNotes = [], playbook: withPlaybook = true, sections = [], angles = JSON.parse(sprint.angles || '[]'), ctx = brandCtx() }) {
  const fams = playbook.LINE_FAMILIES;
  const clean = l => ({
    family: playbook.pick(l.family, fams) || 'campaign', text: str(l.text, 200),
    ...cleanLink(l, angles, sections),
    hook_type: withPlaybook ? playbook.pick(l.hook_type, playbook.HOOK_TYPES) : null,
    angle_type: withPlaybook ? playbook.pick(l.angle_type, playbook.ANGLE_TYPES) : null,
    why: str(l.why, 300), kb_refs: validRefs(l.kb_refs, kbNotes), ...cleanAnchor(l),
  });
  if (modes.claude === 'demo') {
    const demo = ['[demo] Stop debating. Just swipe.', '[demo] Fridge: empty. Opinions: none.', '[demo] Dinner, decided.'];
    return Array.from({ length: count }, (_, i) => clean({ family: fams[i % fams.length], text: demo[i % demo.length],
      hook_type: playbook.HOOK_TYPES[i % playbook.HOOK_TYPES.length], angle_type: playbook.ANGLE_TYPES[i % playbook.ANGLE_TYPES.length],
      angle: angles[i % Math.max(1, angles.length)], message_link: `[demo] Says "${sprint.core_message}" in fewer words.`,
      rules_used: sections.slice(i % 3, i % 3 + 2), kb_refs: kbNotes.length ? [kbNotes[i % kbNotes.length].id] : [],
      anchor: '[demo] the swipe', anchor_words: '[demo] swipe', why: '[demo] Placeholder line.' }));
  }
  const phrases = radar.map(i => `#${i.id} | ${i.territory || '-'} | why: ${i.why || '-'} | caption: ${(i.title || '').slice(0, 160)}`).join('\n');
  const per = Math.max(1, Math.round(count / fams.length));
  const pb = withPlaybook ? `\n${PLAYBOOK}\n${playbook.forTask('lines')}\n` : '';
  const r = await ask(`${RULEBOOK(ctx)}
${brand}
${pb}
What our own tests say so far:
${learnings || (withPlaybook ? 'No test evidence yet: follow the playbook.' : 'No test evidence yet.')}
${teamBlock(teamChoices)}
Sprint ${sprint.number}
Core Message: ${sprint.core_message}
Hypothesis: ${sprint.hypothesis}
Angles: ${angles.join(' | ') || '-'}

Phrases real people used (Radar saves; build on their words, never copy a creator's caption as ours):
${phrases || '-'}
${kbBlock(kbNotes, 'the lines')}
Write ${per} lines for each family: ${fams.join(', ')}.
${ANCHOR_RULE(ctx)}
Return a JSON array of objects with keys: family (one of: ${fams.join(', ')}), text, ${ANCHOR_SPEC(ctx)}, angle (one of the angles above, exactly as written),
${linkSpec(sections, ctx)},${withPlaybook ? ` hook_type (one of: ${playbook.HOOK_TYPES.join(', ')}),
angle_type (one of: ${playbook.ANGLE_TYPES.join(', ')}),` : ''} why (one sentence: what makes people repeat it)${kbNotes.length ? ',\nkb_refs (array of knowledge-base ids the line is built on)' : ''}.`,
  { maxTokens: 6000, task: 'lines' });
  return (Array.isArray(r) ? r : r.lines || []).slice(0, per * fams.length).map(clean).filter(l => l.text);
}
