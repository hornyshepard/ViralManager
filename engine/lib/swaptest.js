// The swap test, after the quality gates of the Content Strategist kit (creative/SOURCES.md): copy that another brand
// could post unchanged is generic. Claude judges it in a call of its own (claude.swapTest), every item the same way and
// without being told who wrote it or how, so the skills test can compare its sides on it.
// It measures how branded a piece is; it does not judge it (the owner, 5 Oct 2026: "Not all content needs to be branded").
// The pages show the verdict as "How branded", and nothing is rewritten unless a person clicks "Make it more <brand>".
// The judge reads the brand's name as [brand]: brand codes can be put on anything, so they do not make an idea ours.
// Three verdicts: only the brand could post it, any app in its category could, any brand could. Like the hook audit, a "category" or
// "anyone" verdict counts only with the quoted words that cause it; without them, or outside the list, it is "unclear".
import { html } from './html.js';
import { pick } from './playbook.js';
import { brandCtx } from './brand-kit-store.js';

export const VERDICTS = ['ours', 'category', 'anyone'];
export const labels = (ctx = brandCtx()) => ({ ours: `only ${ctx.core.name}`, category: ctx.words.domain ? `any ${ctx.words.domain} app` : 'any app in its field', anyone: 'any brand', unclear: 'unclear' });
// Neutral colours: a piece any brand could post is not a problem, only a measure.
const PILL = { ours: '', category: '', anyone: '', unclear: 'muted' };
export const LEAD = 'How branded';

const quoted = x => String(x ?? '').trim().replace(/^["“”']+|["“”']+$/g, '').slice(0, 160);

export function clean(v) {
  if (!v || typeof v !== 'object') return null;
  const verdict = pick(v.verdict, VERDICTS);
  if (verdict === 'ours') return { verdict, who: '', words: '', anchor: quoted(v.anchor) };
  const words = quoted(v.words);
  if (!verdict || !words) return { verdict: 'unclear', who: '', words: '', anchor: '' };
  return { verdict, who: String(v.who ?? '').trim().slice(0, 120), words, anchor: '' };
}

// The brand's name and handle, as the judge reads them. Brand 1's pattern is the one it always had
// (its handle, or its name with or without the space). A name form matches with at most one space where it has one; the full
// name matches with any whitespace between its words (found by lining it up with the name play: the first words that make
// a name form stay joined). The name play itself is not matched. Longest first, so the full name wins.
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function unbrandPattern(ctx = brandCtx()) {
  const { name_forms = [], full_name = '', name_play = '' } = ctx.identity;
  const forms = name_forms.map(x => String(x ?? '').trim().toLowerCase()).filter(Boolean);
  const alts = new Set(forms.map(x => x.split(/\s+/).map(esc).join('\\s?')));
  const full = String(full_name ?? '').trim().toLowerCase();
  if (full) {
    const words = String(name_play ?? '').toLowerCase().match(/[a-z0-9]+/g) || [];
    let parts = [full];
    if (words.join('') === full) {
      const joined = new Set(forms.map(x => x.replace(/\s+/g, '')));
      let k = 1;
      for (let n = words.length; n > 1; n--) if (joined.has(words.slice(0, n).join(''))) { k = n; break; }
      parts = [words.slice(0, k).join(''), ...words.slice(k)];
    }
    alts.add(parts.map(esc).join('\\s*'));
  }
  return alts.size ? new RegExp(`(?<![A-Za-z0-9_])(?:${[...alts].sort((a, b) => b.length - a.length).join('|')})(?![A-Za-z0-9_])`, 'gi') : /(?!)/g;
}
export const unbrand = (s, ctx = brandCtx()) => String(s ?? '').replace(unbrandPattern(ctx), '[brand]');

// How many of the checked items only the brand could post. Unclear verdicts are counted but left out of the share,
// and items that were never checked (null) are not counted at all.
export function rate(list) {
  const vs = list.map(v => v?.verdict).filter(Boolean);
  const count = k => vs.filter(v => v === k).length;
  const clear = vs.length - count('unclear');
  return { checked: vs.length, clear, ours: count('ours'), category: count('category'), anyone: count('anyone'),
    unclear: count('unclear'), share: clear ? count('ours') / clear : null };
}

// One verdict in words, for messages and the terminal.
export function text(v) {
  if (!v) return 'not checked';
  if (v.verdict === 'ours') return `only ${brandCtx().core.name} could post it${v.anchor ? ` ("${v.anchor}")` : ''}`;
  if (v.verdict === 'unclear') return 'unclear: no verdict with quoted words';
  return `${labels()[v.verdict]} could post it${v.who ? `, e.g. ${v.who}` : ''} ("${v.words}")`;
}

// What only the brand has that a piece is built on (claude.js ANCHOR_SPEC), in a few words.
export const anchorText = x => (x?.anchor ? `${x.anchor}${x.anchor_words ? ` ("${x.anchor_words}")` : ''}` : '');

// "Make it more <brand>" (moreBrand below): the version written on request, with the original one click away.
export const parseRecord = record => (typeof record === 'string' ? (() => { try { return JSON.parse(record); } catch { return null; } })() : record || null);
export const rewriteNote = record => {
  const r = parseRecord(record);
  if (!r || r.kept !== 'rewrite') return '';
  return html`<span class="meta">${r.by === 'request' ? `made more ${brandCtx().core.name} on request` : 'rewritten after the swap test'}, before: "${r.from}"${r.changed ? html` · ${r.changed}` : ''}</span>`;
};

// On request only, and one Claude call: `item` is { kind, text, format or family, anchor, anchor_words }, `verdict` its
// swap verdict (its quoted words help), `rewrite` claude.rewriteGeneric with the trace. Returns the new text and anchor,
// and the record that keeps the original for "Undo" (swap_rewrite). The verdict was the original's: the caller clears it.
export async function moreBrand(item, verdict, rewrite) {
  const v = verdict?.verdict === 'ours' ? null : verdict;
  const [r] = await rewrite([{ ...item, words: v?.words || '', who: v?.who || '' }]);
  if (!r?.text) throw new Error('Claude wrote no new version. Try again.');
  return { text: r.text, anchor: r.anchor, anchor_words: r.anchor_words,
    record: { kept: 'rewrite', by: 'request', from: item.text, to: r.text, changed: r.changed || '', before: verdict || null,
      anchor: item.anchor || '', anchor_words: item.anchor_words || '', at: new Date().toISOString() } };
}
export const MORE_COST = 'one Claude call, about $0.01-0.03';
// The button where a verdict shows, and "Undo" once a version was written. `action` is the form's address; "/undo" is
// added for the undo. Nothing shows while `busy`, nor on a piece only the brand could post.
export const moreButton = (action, record, verdict = null, { busy = false } = {}) => (busy ? '' : parseRecord(record)?.kept === 'rewrite'
  ? html`<form method="post" action="${action}/undo" class="row small more-brand"><button class="link">Undo</button><span class="muted">back to "${parseRecord(record).from}"</span></form>`
  : parseRecord(verdict)?.verdict === 'ours' ? '' : html`<form method="post" action="${action}" class="row small more-brand"><button class="link">Make it more ${brandCtx().core.name}</button><span class="muted">${MORE_COST}</span></form>`);

// The verdict as a pill, with the quoted words, for a concept, a line or a test item.
const pill = v => (v ? html`<span class="pill ${PILL[v.verdict]}">${labels()[v.verdict]}</span>` : '–');
export const badge = v => (!v ? '–' : v.verdict === 'ours'
  ? html`${pill(v)}${v.anchor ? html` "${v.anchor}"` : ''}`
  : v.verdict === 'unclear' ? pill(v) : html`${pill(v)} "${v.words}"${v.who ? html` <span class="small muted">e.g. ${v.who}</span>` : ''}`);
