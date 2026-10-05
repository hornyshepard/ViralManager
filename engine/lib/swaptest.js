// The swap test, after the quality gates of the Content Strategist kit (creative/SOURCES.md): copy that another brand
// could post unchanged is generic. Claude judges it in a call of its own (claude.swapTest), every item the same way and
// without being told who wrote it or how, so the skills test can compare its sides on it.
// The judge reads FeedMe's name as [brand]: brand codes can be put on anything, so they do not make an idea ours.
// Three verdicts: only FeedMe could post it, any food app could, any brand could. Like the hook audit, a "category" or
// "anyone" verdict counts only with the quoted words that cause it; without them, or outside the list, it is "unclear".
import { html } from './html.js';
import { pick } from './playbook.js';

export const VERDICTS = ['ours', 'category', 'anyone'];
export const LABELS = { ours: 'only FeedMe', category: 'any food app', anyone: 'any brand', unclear: 'unclear' };
const PILL = { ours: 'ok', category: 'warn', anyone: 'bad', unclear: 'muted' };

const quoted = x => String(x ?? '').trim().replace(/^["“”']+|["“”']+$/g, '').slice(0, 160);

export function clean(v) {
  if (!v || typeof v !== 'object') return null;
  const verdict = pick(v.verdict, VERDICTS);
  if (verdict === 'ours') return { verdict, who: '', words: '', anchor: quoted(v.anchor) };
  const words = quoted(v.words);
  if (!verdict || !words) return { verdict: 'unclear', who: '', words: '', anchor: '' };
  return { verdict, who: String(v.who ?? '').trim().slice(0, 120), words, anchor: '' };
}

// FeedMe's name and handle, as the judge reads them.
export const unbrand = s => String(s ?? '').replace(/\bfeedme\s*plz\s*thanks\b|\bfeed\s?me\b/gi, '[brand]');

// How many of the checked items only FeedMe could post. Unclear verdicts are counted but left out of the share,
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
  if (v.verdict === 'ours') return `only FeedMe could post it${v.anchor ? ` ("${v.anchor}")` : ''}`;
  if (v.verdict === 'unclear') return 'unclear: no verdict with quoted words';
  return `${LABELS[v.verdict]} could post it${v.who ? `, e.g. ${v.who}` : ''} ("${v.words}")`;
}

// What only FeedMe has that a piece is built on (claude.js ANCHOR_SPEC), in a few words.
export const anchorText = x => (x?.anchor ? `${x.anchor}${x.anchor_words ? ` ("${x.anchor_words}")` : ''}` : '');

// The one rewrite after a failed swap test (jobs.js rewriteGeneric): which version was kept, and the other one.
export const rewriteNote = record => {
  const r = typeof record === 'string' ? (() => { try { return JSON.parse(record); } catch { return null; } })() : record;
  if (!r) return '';
  return r.kept === 'rewrite'
    ? html`<span class="meta">rewritten after the swap test, before: "${r.from}"${r.changed ? html` · ${r.changed}` : ''}</span>`
    : html`<span class="meta muted">a rewrite was tried and ${r.reason === 'too long' ? 'came back too long' : 'still failed the swap test'}: "${r.to}"</span>`;
};

// The one rewrite on ads and variants (lib/ads.js, lib/production.js), as on concepts and adaptations (jobs.js, adapt.js):
// the hooks any brand could post go back once, in one call for the batch, with the words the judge quoted; the judge
// then checks the new versions once, and the better verdict stays. `items` are { kind, text, format }, `verdicts` theirs,
// in order; `rewrite` and `judge` are claude.rewriteGeneric and claude.swapTest; `fits(from, to)` says whether a rewrite
// keeps the length. Returns one record per item (null where nothing was tried), in the shape rewriteNote reads.
const RANK = { anyone: 0, category: 1, ours: 2 };
export async function rewriteOnce(items, verdicts, { rewrite, judge, fits = () => true, only = ['anyone'] }) {
  const out = items.map(() => null);
  const failed = items.map((x, k) => ({ ...x, k, verdict: verdicts[k] })).filter(x => only.includes(x.verdict?.verdict));
  if (!failed.length) return out;
  const rewrites = await rewrite(failed.map(x => ({ ...x, words: x.verdict.words, who: x.verdict.who })));
  const tried = [];
  failed.forEach((x, j) => {
    const r = rewrites[j];
    if (!r) return;
    if (fits(x.text, r.text)) tried.push({ ...x, rewrite: r });
    else out[x.k] = { kept: 'original', reason: 'too long', from: x.text, to: r.text, changed: r.changed, before: x.verdict, after: null };
  });
  const again = tried.length ? await judge(tried.map(x => ({ ...x, text: x.rewrite.text }))) : [];
  tried.forEach((x, j) => {
    const after = again[j] || null;
    const better = after && RANK[after.verdict] > RANK[x.verdict.verdict];
    out[x.k] = { kept: better ? 'rewrite' : 'original', from: x.text, to: x.rewrite.text, changed: x.rewrite.changed,
      anchor: x.rewrite.anchor || '', anchor_words: x.rewrite.anchor_words || '', before: x.verdict, after };
  });
  return out;
}

// The verdict as a pill, with the quoted words, for a concept, a line or a test item.
const pill = v => (v ? html`<span class="pill ${PILL[v.verdict]}">${LABELS[v.verdict]}</span>` : '–');
export const badge = v => (!v ? '–' : v.verdict === 'ours'
  ? html`${pill(v)}${v.anchor ? html` "${v.anchor}"` : ''}`
  : v.verdict === 'unclear' ? pill(v) : html`${pill(v)} "${v.words}"${v.who ? html` <span class="small muted">e.g. ${v.who}</span>` : ''}`);
