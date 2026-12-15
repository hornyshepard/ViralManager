// The Brand brain: the brand's precedents (the team, 7 Oct 2026: for content there are no rules, only precedents; 5 Oct:
// the brand is found over time, and people decide). Every entry has a strength (Strong precedent, Experiment, Open,
// Didn't work), the words the prompts use too, and any of them can change at any time.
// Read, not edited (Option B, 8 Oct 2026; vetto-brand text.md §4): 8 groups with plain names, one on screen; each entry
// reads as plain text with "Edit" in place; the Audience's persons as small cards; Yes and No on one line each, a No's
// reason as a label; where an entry comes from, when it changed and how its suggestions went sit under an "i"; empty
// examples stay out. Names and text are display only (lib/brandview.js): the database and the prompts keep every word.
// Under an entry: what the pieces show for it (lib/precedents.js), then the suggestions waiting to be used, edited or
// dismissed (lib/proposals.js). "What our pieces show" is what was tried on the finished and posted pieces, one line per
// thing, with a strength the team sets; "What we're learning" (lib/decisions.js) shows what the team chose, and one paid
// click turns it into suggestions.
// Tests (12 Oct 2026): the content method's small experiments (method/TESTS.md) as proposed precedents, each with its
// question, what changes, the notes it feeds, its cost and a place to record what came out (lib/methodtests.js).
// One name (proposed 7 Oct 2026; the brand owner can change it): the page is the Brand brain; the brand's own book is the Brand book.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { one, all, run, tx, snapshotBrand, brandVersion, strengthOf } from '../lib/db.js';
import { B } from '../lib/brand-context.js';
import { modes, ROOT } from '../lib/config.js';
import { html, raw, page, pageHead, flash, tabs, BRAND_TABS } from '../lib/html.js';
import * as book from '../lib/brandbook.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { requireUser, requireApprover, requireEditor } from '../lib/auth.js';
import * as proposals from '../lib/proposals.js';
import * as decisions from '../lib/decisions.js';
import * as precedents from '../lib/precedents.js';
import * as view from '../lib/brandview.js';
import * as audience from '../lib/audience.js';
import * as tests from '../lib/methodtests.js';
import * as taste from '../lib/taste.js';
import * as ledger from '../lib/ledger.js';
import { endClipCard, endClipRoutes } from './end-clip.js';
import { canApprove, canEdit } from '../lib/brand-request.js';

export const brand = Router();
brand.use(endClipRoutes);
const STATUSES = ['to fill', 'to confirm', 'to create', 'fixed', 'ok', 'did not work'];
// The database keeps its status values; people see the four strengths, the same words the prompts use. Nothing on the
// page asks them to confirm or fill an entry.
const STRONG = ['ok', 'fixed'];
const OPEN = ['to fill', 'to create'];
export const strengthLabel = status => precedents.STRENGTH_LABELS[strengthOf(status)];
export const LEAD = 'Precedents, not rules: what we tried, on which pieces, and how it went. Follow one, adapt it, or break it to try something new. Vetto suggests updates from your choices and results; nothing changes without you.';
const day = s => (s ? new Date(`${String(s).replace(' ', 'T')}${String(s).includes('Z') ? '' : 'Z'}`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const fmt = n => Number(n).toLocaleString('en');
const groupParam = g => (view.GROUP_IDS.includes(String(g)) ? String(g) : '');
// why: the taste row of a no (lib/taste.js), so the page asks "Why? (optional)".
const back = (res, msg, { bad = false, g = '', at = '', why = null } = {}) =>
  res.redirect(`/brand?${g ? `g=${g}&` : ''}${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${why ? `&why=${Number(why)}` : ''}${at}`);
const groupOfRule = id => { const r = id ? one('SELECT section, rule FROM brand_rules WHERE id = ? AND brand_id = ?', Number(id), B()) : null; return r ? view.place(r.section, r.rule).group : ''; };
// The page's own look and its small script (group switching, the strength menus, the "i" notes). Versioned per start.
// To move into style.css with the visual system (vetto-design): the tint, the "i", the pill.
// The version follows the files, so a browser that keeps them (?v= is cached for good) picks up an edit at once.
const OWN = ['brand.css', 'brand.js'].map(f => path.join(ROOT, 'public', f));
const ownV = () => Math.max(...OWN.map(f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } })).toString(36).replace('.', '');
const assets = () => { const v = ownV(); return raw(`<link rel="stylesheet" href="/static/brand.css?v=${v}"><script src="/static/brand.js?v=${v}" defer></script>`); };

// ---------------------------------------------------------------- small parts
// An "i": a short note one tap away (minimal; the shared "i" is vetto-design's).
const info = (label, body) => (body ? html`<details class="bb-i"><summary aria-label="${label}"><span aria-hidden="true">i</span></summary><div class="bb-note">${body}</div></details>` : '');
const CHECK = raw('<svg class="bb-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>');

// The four strengths; each keeps the row's own status when it already is one of its kind.
function strengthOptions(r) {
  const now = strengthOf(r.status);
  const value = { strong: STRONG.includes(r.status) ? r.status : 'ok', experiment: 'to confirm', open: OPEN.includes(r.status) ? r.status : 'to fill', didnt_work: 'did not work' };
  return precedents.STRENGTH_ORDER.map(k => html`<option value="${value[k]}" ${k === now ? raw('selected') : ''}>${precedents.STRENGTH_LABELS[k]}</option>`);
}
// The approver changes a strength in one step (the script sends it on change; without it, "Set"); anyone else sees the word.
function ruleStrength(r, name, admin, g) {
  if (!admin) return html`<span class="pill">${strengthLabel(r.status)}</span>`;
  return html`<form method="post" action="/brand/rules/${r.id}/strength" class="bb-strength"><input type="hidden" name="g" value="${g}">
    <select name="status" aria-label="Strength of ${name}">${strengthOptions(r)}</select><button class="small bb-set">Set</button></form>`;
}
function pieceStrength(v, admin) {
  if (!admin) return html`<span class="pill">${v.strengthLabel}</span>`;
  return html`<form method="post" action="/brand" class="bb-strength"><input type="hidden" name="g" value="shows">
    <select name="pstrength_${v.id}" aria-label="Strength of ${v.label}">${precedents.STRENGTH_ORDER.map(k =>
    html`<option value="${k}" ${k === v.strength ? raw('selected') : ''}>${precedents.STRENGTH_LABELS[k]}</option>`)}</select><button class="small bb-set">Set</button></form>`;
}

// ---------------------------------------------------------------- a suggestion, as a difference
// Only what it adds (green) or takes out (struck); what stays folds into one "…" line. Use still writes the whole text
// (lib/proposals.js), Edit puts the whole text in the entry's form, Dismiss leaves the entry as it is.
const SR = { add: 'Added: ', del: 'Taken out: ', ctx: 'Unchanged: ' };
const wordParts = parts => parts.map(q => (q.op === 'eq' ? `${q.text} ` : q.op === 'add' ? html`<ins>${q.text}</ins> ` : html`<del>${q.text}</del> `));
function diffRow(x) {
  const k = x.label ? html`<span class="k">${x.label}</span>` : '';
  if (x.op === 'chg') return html`<p class="chg"><span class="sr-only">Changed: </span>${k}<span>${wordParts(x.parts)}</span></p>`;
  const words = x.op === 'add' ? html`<ins>${x.text}</ins>` : x.op === 'del' ? html`<del>${x.text}</del>` : x.text;
  return html`<p class="${x.op}"><span class="sr-only">${SR[x.op]}</span>${k}<span>${words}${x.tag ? html` <span class="pill">${x.tag}<span class="sr-only">: ${x.reason}</span></span>` : ''}</span></p>`;
}
function suggestionCard(p, rule) {
  const fresh = rule ? null : view.place(p.section, p.text);
  const name = rule ? rule.place.name : fresh.name;
  const summary = p.kind === 'summary';
  const where = summary ? 'Summary for the page' : rule ? view.groupOf(rule.place.group)?.name
    : fresh.group === 'more' ? 'New precedent' : `New precedent · ${view.groupOf(fresh.group).name}`;
  const rows = view.suggestionDiff(p, rule);
  const why = [p.why, p.evidence && `Based on: ${p.evidence}`, summary && 'It shows above the full text; the AI still reads the full text.'].filter(Boolean).join(' ');
  return html`<article class="bb-sugg" id="proposal-${p.id}">
    <div class="s-head"><h3>${rule ? html`<a href="/brand?g=${rule.place.group}#rule-${rule.id}">${name}</a>` : name}</h3><span class="muted">${where}</span></div>
    <div class="s-from"><span>${view.suggestionSource(p)}</span>${info('Why Vetto suggests it', why)}</div>
    <div class="bb-diff${rows.some(x => x.label && !['Yes', 'No'].includes(x.label)) ? ' wide' : ''}">${rows.length ? rows.map(diffRow) : html`<p class="muted">Nothing to change: it says what the entry says.</p>`}</div>
    <form method="post" action="/brand/proposals/${p.id}" class="s-acts">
      <button class="primary" name="do" value="use">Use</button>
      <a class="button" href="/brand?edit=${p.id}#rule-${p.rule_id ?? 'new'}">Edit</a>
      <button name="do" value="dismiss">Dismiss</button>
    </form>
  </article>`;
}
// Under an entry: one line, the suggestions are in Review.
const suggestLine = (list, admin) => (admin && list.length ? html`<p class="bb-sugg-line"><span class="dot" aria-hidden="true"></span>${list.length} suggestion${list.length === 1 ? '' : 's'}
  <a href="/brand?g=review#proposal-${list[0].id}">Review</a></p>` : '');

// ---------------------------------------------------------------- an entry, read
const LONG = 45; // words: a longer text shows its first lines, with "Read all"
const readAll = n => html`<details class="bb-more"><summary><span class="o">Read all · ${n} words</span><span class="c">Show less</span></summary></details>`;
function textBlock(body, summed = false) {
  const n = view.words(body);
  const ps = view.paragraphs(body).map(p => html`<p>${p}</p>`);
  if (summed) return html`<div class="bb-text" data-folded>${ps}</div>${readAll(n)}`;
  return n > LONG ? html`<div class="bb-text" data-long>${ps}</div>${readAll(n)}` : html`<div class="bb-text">${ps}</div>`;
}
// A summary the approver used (or wrote): one line on top; the full text one tap away. Said when the text changed after it.
const summaryLine = r => (r.summary ? html`<p class="bb-summary">${r.summary}${proposals.summaryStale(r) ? html` <span class="pill">may be out of date</span>` : ''}</p>` : '');
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
// The Audience: one small card per person, their own words in it.
const peopleBlock = p => html`<div class="bb-people">${p.people.map(x => html`<div class="bb-person">
    <p class="who"><span class="av" aria-hidden="true">${x.name[0]}</span><span><b>${x.name}, ${x.age}</b><span>${[cap(x.role), x.channel].filter(Boolean).join(' · ')}</span></span></p>
    <dl>${x.fields.map(f => html`<dt>${f.label}</dt><dd>${f.value}</dd>`)}</dl></div>`)}</div>
  ${p.rest.length ? html`<div class="bb-text">${p.rest.map(l => html`<p>${l}</p>`)}</div>` : ''}`;
// An audience's context (lib/audience.js): one row per field, the first three on view, the rest under "Read all";
// the saves it names link to them.
const CONTEXT_SHOWN = 3;
const withSaves = t => String(t).split(/(#\d+\b)/).map(x => (/^#\d+$/.test(x) ? html`<a href="/radar/${x.slice(1)}">${x}</a>` : x));
function contextBlock(body) {
  const s = audience.parse(body);
  const rows = audience.FIELDS.filter(([k]) => s.fields[k]).map(([k, label]) => html`<dt>${label}</dt><dd>${k === 'saves' ? withSaves(s.fields[k]) : s.fields[k]}</dd>`);
  const more = rows.slice(CONTEXT_SHOWN);
  return html`<dl class="bb-ctx">${rows.slice(0, CONTEXT_SHOWN)}</dl>
    ${s.rest.length ? html`<div class="bb-text">${s.rest.map(l => html`<p>${l}</p>`)}</div>` : ''}
    ${more.length ? html`<dl class="bb-ctx" data-folded>${more}</dl>${readAll(view.words(body))}` : ''}`;
}
// Yes and No, one line each (the whole line on a tap); a No's reason as a label.
export const exampleRow = (k, x, cls = '') => html`<p class="${cls}"><span class="k">${k}</span><span class="clip" tabindex="0">${x.text}</span>${x.tag
  ? html`<span class="pill">${x.tag}<span class="sr-only">: ${x.reason}</span></span>` : ''}</p>`;
function examples(r) {
  const rows = [];
  if (r.yes_example?.trim()) rows.push(exampleRow('Yes', { text: r.yes_example.trim() }));
  if (r.no_example?.trim()) rows.push(exampleRow('No', view.example(r.no_example)));
  return rows.length ? html`<div class="bb-yn">${rows}</div>` : '';
}
// What the pieces show for this entry, one line each, with a way to the pieces.
const proof = list => list.map(ev => html`<p class="bb-proof">${CHECK}<span><b>${ev.label}:</b> ${ev.summary} <a href="/brand?g=shows#pieces-${ev.kind}">The pieces</a></span></p>`);
// Under the "i": where it comes from, since when it is here, its last change, how its suggestions went.
function aboutEntry(e, from) {
  const took = e ? Object.entries(e.reactions).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`) : [];
  return [from.length && `From: ${from.join(', ')}.`, e?.since && `Since ${day(e.since)}.`,
    e?.changed && e.changedVersion !== e.sinceVersion && `Last changed ${day(e.changed)} (version ${e.changedVersion}).`,
    took.length && `Suggestions: ${took.join(', ')}.`].filter(Boolean).join(' ');
}

function entryRead(r, ctx) {
  const { admin, byRule, open } = ctx;
  const g = r.place.group;
  const { body, from } = view.splitSource(r.rule);
  const e = byRule.get(r.id);
  const name = r.place.name;
  const ppl = /^icp\b/i.test(r.section) ? view.people(body) : null;
  const sheet = audience.isContext(r.section) && Object.keys(audience.parse(body).fields).length;
  return html`<article class="bb-entry" id="rule-${r.id}">
    <div class="bb-head"><h3>${name}</h3>${ruleStrength(r, name, admin, g)}
      ${info(`About ${name}`, aboutEntry(e, from))}
      ${admin ? html`<a class="button small bb-edit-btn" href="/brand?g=${g}&amp;entry=${r.id}#rule-${r.id}" aria-label="Edit ${name}">Edit</a>` : ''}</div>
    ${summaryLine(r)}
    ${!body ? html`<p class="muted">Nothing written yet.</p>` : ppl ? peopleBlock(ppl) : sheet ? contextBlock(body) : textBlock(body, Boolean(r.summary))}
    ${examples(r)}
    ${e?.evidence?.length ? proof(e.evidence) : ''}
    ${suggestLine(open.get(r.id) || [], admin)}
  </article>`;
}

// Edit in place: the entry becomes its form; Save makes a new version. With a suggestion (?edit=), its words are in it.
function entryEdit(r, ctx, from = null) {
  const sum = from?.kind === 'summary';
  const v = (key, col) => (from && !sum && from[key] ? from[key] : r[col]);
  const name = r.place.name;
  return html`<form method="post" action="/brand" class="bb-entry bb-edit" id="rule-${r.id}" data-dirty>
    <input type="hidden" name="g" value="${r.place.group}">
    ${from ? html`<input type="hidden" name="from_proposal" value="${from.id}"><p class="bb-editing">The suggestion's words are in${sum ? ', in the summary' : ''}. Saving uses it.</p>` : ''}
    <div class="bb-fields"><label>Name${name !== r.section ? html` <span class="muted">· shows as ${name}</span>` : ''}<input name="section_${r.id}" value="${r.section}" maxlength="120"></label>
      <label>Strength<select name="status_${r.id}">${strengthOptions(r)}</select></label></div>
    <label>What it means<textarea name="rule_${r.id}" rows="6" placeholder="${r.guide || `What it means for ${ctx.name}`}">${v('text', 'rule')}</textarea></label>
    <div class="grid2"><label>Yes<textarea name="yes_${r.id}" rows="2" placeholder="A yes example">${v('yes_example', 'yes_example')}</textarea></label>
      <label>No<textarea name="no_${r.id}" rows="2" placeholder="A no example">${v('no_example', 'no_example')}</textarea></label></div>
    <label>Summary for the page <span class="muted">· up to ${proposals.SUMMARY_MAX} words; the AI reads the full text</span>
      <input name="summary_${r.id}" value="${sum ? from.text : r.summary || ''}" maxlength="400"></label>
    <div class="row"><button class="primary">Save</button><a class="button" href="/brand?g=${r.place.group}#rule-${r.id}">Cancel</a></div>
  </form>`;
}

// ---------------------------------------------------------------- what our pieces show
const pieceLinks = list => (list.length ? html`<span class="bb-pieces">${list.slice(0, 12).map(x => html` <a href="${x.href}" title="${x.title}">#${x.id}</a>`)}${list.length > 12 ? ` +${list.length - 12}` : ''}</span>` : '');
function postLinks(list) {
  const posts = [...new Set(list.flatMap(x => x.posts))];
  return posts.length ? html`<span class="bb-pieces">${posts.slice(0, 6).map((u, i) => html` <a href="${u}" target="_blank" rel="noopener">post ${i + 1} ↗</a>`)}</span>` : '';
}
const notes = v => v.notes.map(n => html`<p class="small muted">“${n.note || n.reaction}” (${n.source}, ${day(n.at)})</p>`);
function showsGroup(o, admin, approver = false) {
  const rows = view.shows(o.kinds);
  return html`<p class="bb-lede">Read from every ${o.basis} piece. You set how strong each one is.</p>
    ${rows.length ? html`<ol class="bb-shows">${rows.map(x => html`<li id="pieces-${x.kind}">
      <details><summary><span class="what">${x.what}</span><span class="val"><b>${x.value}</b> <span>· ${x.count} of ${x.total} pieces${x.median !== null ? ` · median ${x.median}` : ''}${x.bestViews !== null ? ` · best ${fmt(x.bestViews)} views` : ''}</span></span></summary>
        <div class="bb-shows-more">
          <p class="small">On:${pieceLinks(x.top.pieces)}${postLinks(x.top.pieces)}${x.top.others ? html` <span class="muted">and ${x.top.others} more not ${x.basis} yet</span>` : ''}</p>${notes(x.top)}
          ${x.others.length ? html`<p class="small muted">Also tried:</p><ul class="bb-also">${x.others.map(v => html`<li><span><b>${v.label}</b> <span class="muted">· ${v.count} piece${v.count === 1 ? '' : 's'}</span>${pieceLinks(v.pieces)}</span>${pieceStrength(v, admin)}</li>`)}</ul>` : ''}
        </div></details>
      ${pieceStrength(x.top, admin)}</li>`)}</ol>`
    : html`<p class="muted">Nothing yet. It fills in as pieces are finished and posted.</p>`}
    ${learningCard(approver)}
    ${vetoCard(admin)}
    ${learnedCard()}`;
}

// ---------------------------------------------------------------- the method's tests
const usd = n => `$${Number(n).toFixed(2)}`;
// "#412, #413" in a result link to the pieces.
const withPieces = t => String(t).split(/(#\d+\b)/).map(x => (/^#\d+$/.test(x) ? html`<a href="/productions/${x.slice(1)}">${x}</a>` : x));
const noteLink = n => (n.found ? html`<a href="/brand/method/${n.id}">${n.title}</a>${n.status ? html` <span class="muted">· ${n.status}</span>` : ''}` : html`${n.id} <span class="muted">· not in the method yet</span>`);
const RESULT_ROWS = [['tried', 'Tried'], ['pieces', 'Pieces'], ['result', 'Result'], ['cost', 'Cost'], ['next', 'Next']];
function testResult(r) {
  const rows = RESULT_ROWS.filter(([k]) => r[k]).map(([k, label]) => html`<dt>${label}</dt><dd>${k === 'pieces' ? withPieces(r[k]) : r[k]}</dd>`);
  return html`<li><dl class="bb-ctx">${rows}</dl><p class="small muted">${[r.by, day(r.at)].filter(Boolean).join(', ')}</p></li>`;
}
function recordForm(t) {
  return html`<details class="bb-record"><summary>Record result</summary>
    <form method="post" action="/brand/tests/${t.key}/result" data-dirty>
      <label>What we tried<input name="tried" value="${t.change}" maxlength="140"></label>
      <label>Pieces<input name="pieces" placeholder="#412, #413, or where it was rendered" maxlength="100"></label>
      <label>How it came out<textarea name="result" rows="3" maxlength="180" required placeholder="Numbers, and what the team said"></textarea></label>
      <div class="bb-record-row"><label>Cost, USD<input name="cost" inputmode="decimal" placeholder="${t.cost ? String(t.cost) : '0'}" maxlength="8"></label>
        <label>Strength<select name="strength" required><option value="" disabled selected>Choose</option>${tests.RESULT_STRENGTHS.map(k => html`<option value="${k}">${tests.STATES[k]}</option>`)}</select></label>
        <label>Next<select name="next"><option value="">Not yet</option>${Object.entries(tests.NEXT).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label></div>
      <div class="row"><button class="primary">Record</button><span class="small muted">Costs nothing. You set the strength.</span></div>
    </form></details>`;
}
function testCard(t, admin) {
  return html`<article class="bb-entry bb-test" id="test-${t.key}">
    <div class="bb-head"><span class="bb-test-id">${t.key}</span><h3>${t.question}</h3></div>
    <p class="bb-test-meta"><span class="pill${{ strong: ' ok', experiment: ' tint' }[t.strength] || ''}">${t.state}</span>
      <span class="pill">${t.cost ? `About ${usd(t.cost)}` : 'No generation cost'} · needs a yes</span>
      ${t.priority ? html`<span class="pill">${t.priority === 1 ? 'First' : `No. ${t.priority}`} if money is tight</span>` : ''}</p>
    <dl class="bb-ctx">${t.change ? html`<dt>Change</dt><dd>${t.change}</dd>` : ''}
      ${t.notes.length ? html`<dt>Feeds</dt><dd class="bb-feeds">${t.notes.map(n => html`<span>${noteLink(n)}</span>`)}</dd>` : ''}</dl>
    ${t.results.length ? html`<ol class="bb-results" aria-label="Results">${t.results.map(testResult)}</ol>` : ''}
    ${admin ? recordForm(t) : ''}
  </article>`;
}
function testsGroup(t, admin) {
  if (t.error) return html`<p class="bad-text">${t.error}</p>`;
  return html`<p class="bb-lede">${view.groupOf('tests').lede}</p>
    ${t.tests.map(x => testCard(x, admin))}
    ${t.gone.length ? html`<section class="bb-learning"><h3>No longer in TESTS.md</h3><ul class="plain small">${t.gone.map(x => html`<li><b>${x.key}</b> ${x.description} <span class="muted">· ${x.state}, ${x.results.length} result${x.results.length === 1 ? '' : 's'}</span></li>`)}</ul></section>` : ''}`;
}

function learningCard(admin) {
  const lines = decisions.learning();
  const { running, last } = proposals.suggestState();
  return html`<section class="bb-learning" id="learning">
    <h3>What we're learning</h3>
    ${lines.length ? html`<ul class="plain small">${lines.map(l => html`<li>${l.head ? html`<b>${l.text}</b>` : l.href ? html`<a href="${l.href}">${l.text}</a>` : l.text}</li>`)}</ul>`
    : html`<p class="muted small">Nothing yet. It fills in as you develop, judge and post pieces.</p>`}
    ${admin ? html`<form method="post" action="/brand/suggest" class="row">
      <button ${running ? raw('disabled') : ''}>Suggest updates from our choices</button>
      <span class="small muted">${modes.claude === 'demo' ? 'Test mode: a placeholder, at no cost.' : `One Claude call, ${proposals.SUGGEST_COST}.`}</span>
      ${info('About suggestions', `Up to ${proposals.SUGGEST_MAX} suggestions, each with what it is based on. Nothing changes until you use one.`)}</form>` : ''}
    ${running ? html`<p class="warn-text" role="status">Claude is reading your choices. The page updates by itself.</p>` : ''}
    ${!running && last?.status === 'error' ? html`<p class="bad-text small">The last try failed: ${last.error}</p>` : ''}
    ${!running && last?.status === 'done' ? html`<p class="small muted">The last try added ${last.added} suggestion${last.added === 1 ? '' : 's'}.</p>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- what you vetoed
// Every no with a why (lib/taste.js), stacked by its reason, the tallest first. From 3 nos for one reason, Vetto offers
// what it would learn: a proposal only. The team's rule (2 Nov 2026): a no to X means Vetto never does X; it may propose
// X once more at most; it never applies a rule by itself. The approver's yes makes it a precedent under "Where we stop", as an
// experiment (lib/proposals.js: propose, then use, as a suggestion's Use does). One proposal per reason, ever.
export const VETO_SOURCE = 'learned from your vetoes';
export const VETO_MIN = 3;
const vetoSection = s => `Red line: ${s.reason}`.slice(0, 120);
const vetoAsked = s => all('SELECT section FROM brand_proposals WHERE brand_id = ? AND source = ?', B(), VETO_SOURCE).some(p => p.section.toLowerCase() === vetoSection(s).toLowerCase());
const vetoText = s => `Vetto stops proposing what the team said no to because "${s.reason}" (${s.n} nos). It may name such a thing once more, as a question; it never makes it.`;
function vetoCard(admin) {
  const list = taste.stacks();
  const top = list[0];
  const learn = top && top.n >= VETO_MIN && !vetoAsked(top) ? top : null;
  return html`<section class="bb-learning vt" id="vetoes">
    <h3>What you vetoed</h3>
    ${list.length ? html`<div class="vt-wrap">
      <ol class="vt-stacks" aria-label="Nos by reason, the most first">${list.map((s, i) => html`<li class="vt-col${i === 0 ? ' top' : ''}">
        <ul class="vt-stack">${s.items.map(x => html`<li class="vt-item">${x}</li>`)}</ul>
        <b class="vt-n">${s.n}</b><span class="vt-why">${s.reason}</span></li>`)}</ol>
      ${learn ? html`<aside class="vt-learn" aria-labelledby="vt-learn-h">
        <p class="vt-kicker" id="vt-learn-h">Learned · from the tallest stack</p>
        <p>${vetoText(learn)}</p>
        <p class="small muted">Like: ${learn.items.join(' · ')}</p>
        ${admin ? html`<form method="post" action="/brand/vetoes/learn"><input type="hidden" name="reason" value="${learn.key}">
          <button>Yes, learn it</button><span class="small muted">A precedent under Where we stop, as an experiment. Nothing changes without this yes.</span></form>`
        : html`<p class="small muted">A proposal: say yes in the Brand brain.</p>`}
      </aside>` : ''}
    </div>` : html`<p class="muted small">Nothing vetoed yet. Every no you give, with a why, lands here.</p>`}
  </section>`;
}

// ---------------------------------------------------------------- what Vetto learned (piece 2c, 24 Nov 2026)
// What Vetto reads before it writes, from your nos: each reason, where it came from (how many nos, from when to when,
// the newest few things), and whether it became a precedent. Forget: Vetto stops reading it (the prompts, the chips,
// the stacks); the nos stay, and Bring back undoes it. Anyone on the team who says no can forget a reason.
const dayRange = (a, b) => { const d = x => new Date(String(x).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(x)) ? '' : 'Z'));
  const f = x => d(x).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return f(a) === f(b) ? f(a) : `${f(a)} – ${f(b)}`; };
function learnedCard() {
  const list = taste.learned(), gone = taste.forgotten();
  const rules = new Set(all('SELECT section FROM brand_proposals WHERE brand_id = ? AND source = ? AND status = ?', B(), VETO_SOURCE, 'used').map(p => p.section.toLowerCase()));
  const asRule = s => rules.has(vetoSection(s).toLowerCase());
  const from = s => `From ${s.n} ${s.n === 1 ? 'no' : 'nos'} · ${dayRange(s.first, s.last)} · like ${s.items.join(' · ')}`;
  return html`<section class="bb-learning lr" id="learned">
    <h3>What Vetto learned</h3>
    <p class="small muted">The reasons Vetto reads before it writes, from your nos. Forget one and Vetto stops reading it; the nos stay.</p>
    ${list.length ? html`<ul class="lr-list">${list.map(s => html`<li class="lr-row">
        <span class="lr-what"><b>${s.reason}</b>${asRule(s) ? html` <span class="pill">A precedent too</span>` : ''}<small>${from(s)}</small></span>
        <form method="post" action="/brand/learned/forget"><input type="hidden" name="reason" value="${s.key}"><button class="small">Forget</button></form></li>`)}</ul>`
    : html`<p class="muted small">Nothing yet. Say what's off when you say no, and it shows here.</p>`}
    ${gone.length ? html`<details class="lr-gone"><summary>Forgotten (${gone.length})</summary><ul class="lr-list">${gone.map(s => html`<li class="lr-row">
        <span class="lr-what"><s>${s.reason}</s><small>${from(s)}</small></span>
        <form method="post" action="/brand/learned/remember"><input type="hidden" name="reason" value="${s.key}"><button class="small">Bring back</button></form></li>`)}</ul></details>` : ''}
  </section>`;
}
brand.post('/brand/learned/forget', requireUser, (req, res) => {
  const n = taste.forget(req.body?.reason, { userId: req.user.id });
  back(res, n ? `Forgotten. Vetto stops reading it; the ${n === 1 ? 'no stays' : `${n} nos stay`}.` : 'Nothing to forget with that reason.', { bad: !n, g: 'shows', at: '#learned' });
});
brand.post('/brand/learned/remember', requireUser, (req, res) => {
  const n = taste.remember(req.body?.reason);
  back(res, n ? 'Back. Vetto reads it again.' : 'Nothing forgotten with that reason.', { bad: !n, g: 'shows', at: '#learned' });
});

// The suggestions in the order of the page: by group, then by entry; a new precedent by the group its name goes to.
function reviewOrder(list, rules = all('SELECT * FROM brand_rules WHERE brand_id = ? ORDER BY position', B()).map(r => ({ ...r, place: view.place(r.section, r.rule) }))) {
  const byId = new Map(rules.map(r => [r.id, r]));
  const key = p => { const r = byId.get(p.rule_id); const pl = r ? r.place : view.place(p.section, p.text); return [view.GROUP_IDS.indexOf(pl.group), pl.rank, r ? r.position : 1e9, p.id]; };
  const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  return list.map(p => ({ p, k: key(p) })).sort((a, b) => cmp(a.k, b.k)).map(x => x.p);
}
// Where to go after a suggestion is decided: the one after it in Review (before: the order as it was), then the first
// one left, or the entry when none is left.
function afterDecided(res, msg, ruleId, decided = null, before = [], why = null) {
  const rest = reviewOrder(proposals.pending());
  const at = before.findIndex(x => x.id === Number(decided));
  const next = rest.find(x => before.findIndex(y => y.id === x.id) > at) || rest[0];
  if (next) return back(res, msg, { g: 'review', at: `#proposal-${next.id}`, why });
  back(res, msg, { g: groupOfRule(ruleId), at: ruleId ? `#rule-${ruleId}` : '', why });
}

// ---------------------------------------------------------------- the page
brand.get('/brand', requireUser, (req, res) => {
  const admin = canEdit(req);
  const rules = all('SELECT * FROM brand_rules WHERE brand_id = ? ORDER BY position', B()).map(r => ({ ...r, place: view.place(r.section, r.rule) }));
  const open = proposals.pendingByRule();
  const o = precedents.overview();
  const t = tests.list();
  const byRule = new Map(o.entries.map(e => [e.ruleId, e]));
  // Editing: one entry (?entry=), or a suggestion's words in its entry (?edit=, a suggestion's id).
  const asked = admin && req.query.edit ? proposals.get(req.query.edit) : null;
  const from = asked?.status === 'pending' ? asked : null;
  const editing = admin ? rules.find(r => r.id === (from ? from.rule_id : Number(req.query.entry))) || null : null;
  const fresh = (open.get(null) || []).map(p => ({ p, group: view.place(p.section, p.text).group }));
  const pending = admin ? reviewOrder(proposals.pending(), rules) : [];
  // An editor reads (vetto-brand text.md 4.7): the groups, no fields, no suggestions; only how many wait for the approver.
  const waitFor = admin ? 0 : proposals.pending().length;
  const g = editing?.place.group || (from && from.rule_id === null ? view.place(from.section, from.text).group : '')
    || (req.query.g === 'review' && pending.length ? 'review' : '') || groupParam(req.query.g) || (o.kinds.length ? 'shows' : 'are');
  // An editor reads: an entry with nothing written stays out for them.
  const byGroup = new Map(view.GROUPS.map(x => [x.id, []]));
  for (const r of rules.filter(x => admin || x.rule.trim()).sort((a, b) => a.place.rank - b.place.rank || a.position - b.position)) byGroup.get(r.place.group).push(r);
  const waiting = new Set([...rules.filter(r => open.get(r.id)?.length).map(r => r.place.group), ...fresh.map(x => x.group)]);
  const groups = view.GROUPS.filter(x => x.id !== 'more' || byGroup.get('more').length);
  const count = id => (id === 'shows' ? o.kinds.filter(k => k.values.length).length : id === 'tests' ? t.tests.length : byGroup.get(id).length);
  const meta = id => (id === 'tests' ? `${count(id)} tests · about ${usd(t.total)}` : `${count(id)} entr${count(id) === 1 ? 'y' : 'ies'}`);
  const ctx = { admin, byRule, open, name: brandCtx().core.name };
  const v = brandVersion();

  const section = gr => html`<section class="bb-group" id="g-${gr.id}" data-group="${gr.id}" aria-labelledby="h-${gr.id}" ${gr.id === g ? '' : raw('hidden')}>
    <div class="bb-group-h"><h2 id="h-${gr.id}">${gr.name}</h2>${gr.id === 'shows' ? '' : html`<span class="bb-meta">${meta(gr.id)}</span>`}</div>
    ${gr.id === 'shows' ? showsGroup(o, admin, canApprove(req)) : gr.id === 'tests' ? testsGroup(t, admin) : html`<p class="bb-lede">${gr.lede}</p>
      ${byGroup.get(gr.id).length ? byGroup.get(gr.id).map(r => (editing?.id === r.id ? entryEdit(r, ctx, from) : entryRead(r, ctx))) : html`<p class="muted">Nothing here yet.</p>`}`}
    ${gr.id === 'look' ? endClipCard() : ''}
  </section>`;
  // Review: every suggestion as a difference, one after another, in the order of the page.
  const review = () => html`<section class="bb-group" id="g-review" data-group="review" aria-labelledby="h-review" ${g === 'review' ? '' : raw('hidden')}>
    <div class="bb-group-h"><h2 id="h-review">Suggestions</h2><span class="bb-meta">${pending.length} waiting</span></div>
    <p class="bb-lede">Only what changes: green is added, struck is taken out. Use writes the whole text.</p>
    ${pending.map(p => suggestionCard(p, rules.find(r => r.id === p.rule_id) || null))}
  </section>`;

  res.send(page(req, 'Brand brain', html`
    ${assets()}
    ${tabs(BRAND_TABS, req.path)}
    ${flash(req)}
    ${pageHead({ title: 'Core', pill: info('What is the brand brain?', `${LEAD} Every save keeps a version (now ${v}); an empty entry stays out of the AI.${admin ? '' : ' The owner or an editor edits this page.'}`),
      actions: html`<a class="button" href="/brand/book">Brand book</a>` })}
    ${waitFor ? html`<p class="bb-wait"><span class="dot" aria-hidden="true"></span>${waitFor} suggestion${waitFor === 1 ? '' : 's'} wait${waitFor === 1 ? 's' : ''} for the owner or an editor.</p>` : ''}
    ${pending.length && g !== 'review' ? html`<div class="bb-review"><p><b>${pending.length} suggestion${pending.length === 1 ? '' : 's'}</b></p><a class="button primary" href="/brand?g=review">Review</a></div>` : ''}
    <div class="bb-layout">
      <nav class="bb-groups" aria-label="Brand brain groups">${pending.length ? html`<a href="/brand?g=review" data-g="review" ${g === 'review' ? raw('aria-current="true"') : ''}><span class="t">Suggestions</span><span class="dot" aria-hidden="true"></span><span class="n">${pending.length}</span></a><hr>` : ''}${groups.map(gr => html`${['are', 'tests'].includes(gr.id) ? raw('<hr>') : ''}<a href="/brand?g=${gr.id}" data-g="${gr.id}" ${gr.id === g ? raw('aria-current="true"') : ''}>
        <span class="t">${gr.name}</span>${admin && waiting.has(gr.id) ? html`<span class="dot" title="Suggestions waiting"><span class="sr-only">, suggestions waiting</span></span>` : ''}<span class="n">${count(gr.id)}</span></a>`)}</nav>
      <div class="bb-content">
        ${pending.length ? review() : ''}
        ${groups.map(section)}
        ${admin ? html`<details class="bb-add" ${from && from.rule_id === null ? raw('open') : ''}><summary>Add a precedent</summary>
          <form method="post" action="/brand" class="stack" data-dirty><input type="hidden" name="g" value="${g}">
            <input name="new_section" placeholder="Name, e.g. Code: recurring format" aria-label="New precedent's name" value="${from && from.rule_id === null ? from.section : ''}">
            <textarea name="new_rule" rows="3" placeholder="What it means" aria-label="What it means">${from && from.rule_id === null ? from.text : ''}</textarea>
            <div class="grid2"><textarea name="new_yes" rows="2" placeholder="A yes example" aria-label="Yes">${from && from.rule_id === null ? from.yes_example : ''}</textarea>
              <textarea name="new_no" rows="2" placeholder="A no example" aria-label="No">${from && from.rule_id === null ? from.no_example : ''}</textarea></div>
            ${from && from.rule_id === null ? html`<input type="hidden" name="from_proposal" value="${from.id}">` : ''}
            <button class="primary">Add</button></form></details>` : ''}
      </div>
    </div>
    `,
  { refresh: proposals.suggestState().running ? 5 : 0 }));
});

// Save: the entries in the form (one, after Edit), the pieces' strengths, a new precedent. A new version only when an
// entry changed.
brand.post('/brand', requireUser, requireEditor, (req, res) => {
  const b = req.body;
  const saved = [];
  const before = b.from_proposal ? reviewOrder(proposals.pending()) : [];
  const long = Object.entries(b).find(([k, v]) => /^summary_\d+$/.test(k) && view.words(v) > proposals.SUMMARY_MAX);
  if (long) return back(res, `A summary has ${proposals.SUMMARY_MAX} words or fewer.`, { bad: true, g: groupOfRule(long[0].slice(8)), at: `#rule-${long[0].slice(8)}` });
  let added = null;
  const moved = [];   // strength changes, recorded after the tx
  tx(() => {
    for (const r of all('SELECT id, status, section, rule FROM brand_rules WHERE brand_id = ?', B())) {
      if (b[`section_${r.id}`] === undefined) continue;
      run('UPDATE brand_rules SET section = ?, rule = ?, yes_example = ?, no_example = ?, status = ? WHERE id = ? AND brand_id = ?',
        String(b[`section_${r.id}`]).slice(0, 120), String(b[`rule_${r.id}`] || '').slice(0, 2000),
        String(b[`yes_${r.id}`] || '').slice(0, 2000), String(b[`no_${r.id}`] || '').slice(0, 2000),
        STATUSES.includes(b[`status_${r.id}`]) ? b[`status_${r.id}`] : 'to fill', r.id, B());
      const to = STATUSES.includes(b[`status_${r.id}`]) ? b[`status_${r.id}`] : 'to fill';
      if (to !== r.status) moved.push({ id: r.id, from: r.status, to, what: `${String(b[`section_${r.id}`]).slice(0, 120)}: ${String(b[`rule_${r.id}`] || '').slice(0, 2000)}`.slice(0, 300) });
      if (b[`summary_${r.id}`] !== undefined) proposals.setSummary(r.id, b[`summary_${r.id}`]);
      saved.push(r.id);
    }
    // The strengths of the pieces' precedents, set by this person.
    for (const [k, s] of Object.entries(b)) {
      const m = /^pstrength_(\d+)$/.exec(k);
      if (m && precedents.STRENGTH_LABELS[s] && one('SELECT id FROM precedents WHERE id = ? AND brand_id = ?', Number(m[1]), B())) precedents.setStrength(m[1], s, req.user.id);
    }
    if (b.new_section?.trim()) {
      const pos = one('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM brand_rules WHERE brand_id = ?', B()).p;
      // From a suggestion it is an experiment, as Use makes it; a new one of a person's own starts open.
      added = Number(run('INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (?, ?, ?, ?, ?, ?, ?)', B(), pos,
        b.new_section.trim().slice(0, 120), String(b.new_rule || '').slice(0, 2000), String(b.new_yes || '').slice(0, 2000),
        String(b.new_no || '').slice(0, 2000), b.from_proposal ? 'to confirm' : 'to fill').lastInsertRowid);
    }
    // Saved after "Edit": the suggestion is used, through this person's own edit.
    if (b.from_proposal) proposals.editedIn(b.from_proposal, req.user.id);
  });
  for (const m of moved) ledger.record({ userId: req.user.id }, { kind: 'decide', action: 'approve', subject: { type: 'brand_rule', id: m.id },
    payload: { what: m.what, from: strengthOf(m.from), to: strengthOf(m.to), taste_kind: 'brand_rule' } });
  const one1 = saved.length === 1 ? saved[0] : added;
  if (b.from_proposal && (saved.length || added)) return afterDecided(res, `Saved as version ${snapshotBrand(req.user.id)}`, one1, b.from_proposal, before);
  const g = one1 ? groupOfRule(one1) : groupParam(b.g);
  const at = one1 ? `#rule-${one1}` : '';
  if (!saved.length && !added) return back(res, 'Saved.', { g: g || 'shows', at });
  back(res, `Saved as version ${snapshotBrand(req.user.id)}`, { g, at });
});

// One entry's strength, from its menu on the page.
brand.post('/brand/rules/:id/strength', requireUser, requireEditor, (req, res, next) => {
  const r = /^\d+$/.test(req.params.id) ? one('SELECT * FROM brand_rules WHERE id = ? AND brand_id = ?', Number(req.params.id), B()) : null;
  if (!r) return next();
  const g = view.place(r.section, r.rule).group;
  if (!STATUSES.includes(req.body.status)) return back(res, 'Choose a strength.', { bad: true, g, at: `#rule-${r.id}` });
  if (req.body.status === r.status) return back(res, 'Saved.', { g, at: `#rule-${r.id}` });
  run('UPDATE brand_rules SET status = ? WHERE id = ? AND brand_id = ?', req.body.status, r.id, B());
  ledger.record({ userId: req.user.id }, { kind: 'decide', action: 'approve', subject: { type: 'brand_rule', id: r.id },
    payload: { what: `${r.section}: ${r.rule}`.slice(0, 300), from: strengthOf(r.status), to: strengthOf(req.body.status), taste_kind: 'brand_rule' } });
  back(res, `${view.place(r.section, r.rule).name}: ${strengthLabel(req.body.status)}. Saved as version ${snapshotBrand(req.user.id)}`, { g, at: `#rule-${r.id}` });
});

brand.post('/brand/proposals/:id', requireUser, requireEditor, (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const p = proposals.get(req.params.id);
  const g = p ? (p.rule_id ? groupOfRule(p.rule_id) : view.place(p.section, p.text).group) : '';
  const at = p ? `#rule-${p.rule_id ?? 'new'}` : '';
  const before = reviewOrder(proposals.pending());
  try {
    if (req.body.do === 'use') {
      const r = proposals.use(req.params.id, req.user.id);
      return afterDecided(res, r.kind === 'summary' ? 'Used. The summary is on the page; the AI still reads the full text.'
        : `Used. It is in the brand brain as an experiment (version ${r.version}).`, r.ruleId, p.id, before);
    }
    if (req.body.do === 'dismiss') {
      const why = proposals.dismiss(req.params.id, req.user.id);
      return afterDecided(res, 'Dismissed.', p.rule_id, p.id, before, why);
    }
    back(res, 'Choose Use, Edit or Dismiss.', { bad: true, g, at });
  } catch (e) { back(res, e.message, { bad: true, g, at }); }
});

brand.post('/brand/suggest', requireUser, requireApprover, (req, res) => {
  try {
    proposals.startSuggest(req.user.id);
    back(res, 'Claude is reading your choices. The suggestions appear under their precedents.', { g: 'shows', at: '#learning' });
  } catch (e) { back(res, e.message, { bad: true, g: 'shows', at: '#learning' }); }
});

// "Yes, learn it": the tallest stack's proposal, with the approver's yes. Checked again here, so it is made once.
brand.post('/brand/vetoes/learn', requireUser, requireEditor, (req, res) => {
  const at = { g: 'shows', at: '#vetoes' };
  try {
    const s = taste.stacks().find(x => x.key === String(req.body.reason ?? '').trim().toLowerCase());
    if (!s || s.n < VETO_MIN) throw new Error(`Vetto learns from ${VETO_MIN} nos with the same why.`);
    if (vetoAsked(s)) throw new Error('Vetto already proposed this one.');
    const id = proposals.propose({ section: vetoSection(s), text: vetoText(s), no: s.items.join(' · '),
      why: `${s.n} nos with the why "${s.reason}".`, evidence: s.items.join('; '), source: VETO_SOURCE });
    const r = proposals.use(id, req.user.id);
    back(res, `Learned. It is under Where we stop as an experiment (version ${r.version}).`, at);
  } catch (e) { back(res, e.message, { bad: true, ...at }); }
});

// A test's result, from its card: what we tried, on which pieces, how it came out, and the strength this person sets.
brand.post('/brand/tests/:key/result', requireUser, requireEditor, (req, res) => {
  const key = String(req.params.key).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const b = req.body;
  try {
    const r = tests.recordResult({ test: key, tried: b.tried, pieces: b.pieces, result: b.result, cost: b.cost, next: b.next, strength: b.strength, userId: req.user.id });
    back(res, `${r.test}: recorded. ${tests.STATES[r.strength]}.`, { g: 'tests', at: `#test-${r.test}` });
  } catch (e) { back(res, e.message, { bad: true, g: 'tests', at: `#test-${key}` }); }
});

// A note of the content method (method/notes, method/playbooks), to read where a test links to it. Read-only.
const INLINE = /(\*\*[^*]+\*\*|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\)|`[^`]+`)/;
const noteTitle = id => tests.note(id)?.title;
function inline(text) {
  return String(text).split(INLINE).map(x => {
    if (/^\*\*[^*]+\*\*$/.test(x)) return html`<b>${x.slice(2, -2)}</b>`;
    if (/^`[^`]+`$/.test(x)) return html`<code>${x.slice(1, -1)}</code>`;
    const ref = /^\[\[([^\]]+)\]\]$/.exec(x);
    if (ref) return noteTitle(ref[1]) ? html`<a href="/brand/method/${ref[1]}">${noteTitle(ref[1])}</a>` : ref[1];
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x);
    if (link) return /^https?:\/\//.test(link[2]) ? html`<a href="${link[2]}" target="_blank" rel="noopener">${link[1]}</a>` : link[1];
    return x;
  });
}
const ITEM = /^(\d+\.|-|\*)\s+/;
function noteBlocks(body) {
  return String(body).split(/\n\s*\n/).map(block => {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    if (lines.every(l => ITEM.test(l))) {
      const items = lines.map(l => html`<li>${inline(l.replace(ITEM, ''))}</li>`);
      return /^\d+\./.test(lines[0]) ? html`<ol>${items}</ol>` : html`<ul>${items}</ul>`;
    }
    return html`<p>${lines.map((l, i) => html`${i ? raw('<br>') : ''}${inline(l)}`)}</p>`;
  });
}
brand.get('/brand/method/:id', requireUser, (req, res, next) => {
  const n = tests.note(req.params.id);
  if (!n) return next();
  const by = tests.feeding(n.id);
  const also = n.links.filter(noteTitle);
  res.send(page(req, n.title, html`
    ${assets()}
    ${pageHead({ back: ['/brand?g=tests', 'Tests'], title: n.title, lead: [n.status && `Status: ${n.status}`, n.stage].filter(Boolean).join(' · ') })}
    <article class="bb-method">${noteBlocks(n.body)}
      ${by.length ? html`<p class="small">Tests that feed it: ${by.map((k, i) => html`${i ? ', ' : ''}<a href="/brand?g=tests#test-${k}">${k}</a>`)}</p>` : ''}
      ${also.length ? html`<p class="small">Read also: ${also.map((id, i) => html`${i ? ' · ' : ''}<a href="/brand/method/${id}">${noteTitle(id)}</a>`)}</p>` : ''}
      <p class="small muted">method/${n.file}</p></article>`));
});

// ---------------------------------------------------------------- the brand book (knowledge, not rules)
const fontUrl = f => f.url;
// The upload of the brand's own logo and fonts (routes/brand-files.js), for an owner or editor of the brand.
const UPLOADS = [['logo-face', 'Logo', '.svg,.png,.jpg,.webp'], ['app-icon', 'App icon', '.svg,.png,.jpg,.webp'],
  ['font-display', 'Display font', '.ttf,.otf,.woff,.woff2'], ['font-reading', 'Reading font', '.ttf,.otf,.woff,.woff2'], ['font-reading-bold', 'Bold reading font', '.ttf,.otf,.woff,.woff2']];
const uploadCard = req => (['owner', 'editor'].includes(req.membership?.role) ? html`<section class="card"><h2>Upload the logo and fonts</h2>
  <p class="muted small">One file each, up to 2 MB. A font counts when all three are uploaded.</p>
  ${UPLOADS.map(([kind, label, accept]) => html`<form method="post" action="/brand/files/${kind}" enctype="multipart/form-data" class="row">
    <label>${label} <input type="file" name="file" accept="${accept}" required></label>
    ${kind.startsWith('font-') ? html`<label>Family <input type="text" name="family" maxlength="60" placeholder="Font family name"></label>` : ''}
    <button class="button small" type="submit">Upload</button></form>`)}</section>` : '');
// The kit's palette as [name, label, what it is for]: "tagRed" is labelled "Tag red".
const capital = x => x.replace(/^./, c => c.toUpperCase());
const swatchesOf = colours => colours.map(c => [c.name, capital(book.label(c.name)), c.note || (c.role === 'accent' ? 'accent' : `the ${c.role}`)]);
const paletteOf = ctx => Object.fromEntries(book.lookOf(ctx).colours.map(c => [c.name, c.hex]));
const refOf = (ctx, key) => ctx.book?.pages?.[key] ? `Brand book p. ${ctx.book.pages[key]}. ` : '';

brand.get('/brand/book', requireUser, (req, res) => {
  const ctx = brandCtx();
  const NAME = book.nameOf(ctx);
  if (!book.hasBook(ctx)) {
    return res.send(page(req, 'Brand book', html`
      ${pageHead({ back: ['/brand', 'Brand brain'], title: 'Brand book', lead: `${ctx.core.name} has no brand book yet.` })}
      <div class="empty"><p><b>No brand book yet.</b></p><p>When the kit gets one (colours, typefaces, the logo, the name), it shows here.</p></div>
      ${uploadCard(req)}`));
  }
  const FONTS = book.fontsOf(ctx), FACE = book.faceOf(ctx), LOGO = book.lookOf(ctx).logo, COLOURS = paletteOf(ctx), MASCOT = ctx.identity.mascot;
  const SAMPLES = ctx.book.type_samples || {}, ownFonts = book.lookOf(ctx).fonts === ctx.look?.fonts;
  const SWATCHES = swatchesOf(book.lookOf(ctx).colours);
  const noun = LOGO?.noun || 'logo', groundOf = book.lookOf(ctx).colours.find(c => c.role === 'ground'), ground = groundOf?.hex || book.NEUTRAL_LOOK.colours[0].hex;
  const ext = FACE && path.extname(FACE.file).slice(1);
  const iconAlt = LOGO?.alt && (LOGO.alt.endsWith(noun) ? `${LOGO.alt.slice(0, -noun.length)}app icon` : `${LOGO.alt} (app icon)`);
  res.send(page(req, 'Brand book', html`
    ${pageHead({ back: ['/brand', 'Brand brain'], title: 'Brand book', lead: `${ctx.core.name}'s own book: colours, typefaces, the ${noun}. Knowledge, not a precedent: a job takes only what it needs.` })}
    <style>@font-face{font-family:'${FONTS.display.family}';src:url('${fontUrl(FONTS.display)}') format('truetype');font-weight:400}
@font-face{font-family:'${FONTS.reading.family}';src:url('${fontUrl(FONTS.reading)}') format('truetype');font-weight:100 900}
.kit-swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:var(--s3)}
.kit-swatches figure{margin:0}.kit-swatches i{display:block;height:64px;border-radius:12px;border:1px solid rgba(0,0,0,.08)}
.kit-swatches figcaption{font-size:var(--fs-sm);margin-top:6px;line-height:1.35}
.kit-type b{display:block;font-family:'${FONTS.display.family}',sans-serif;font-weight:400;font-size:44px;line-height:1}
.kit-type p{font-family:'${FONTS.reading.family}',sans-serif;font-weight:500;font-size:20px;margin:8px 0 0}
.kit-face{display:flex;gap:var(--s5);align-items:center;flex-wrap:wrap}
.kit-face span{display:grid;place-items:center;background:${ground};border-radius:16px;padding:18px 22px}
.kit-face .icon{width:88px;height:88px;padding:0 16px;border-radius:22px}.kit-face img{display:block;width:100%;max-width:120px}</style>
    <div class="stack">
      <section class="card"><h2>Colours</h2><p class="muted small">${refOf(ctx, 'colours')}${ctx.book.colour_rule || ''}</p>
        <div class="kit-swatches">${SWATCHES.map(([k, label, role]) => html`<figure><i style="background:${COLOURS[k]}"></i><figcaption><b>${label}</b> ${COLOURS[k]}<br><span class="muted">${role}</span></figcaption></figure>`)}</div></section>
      <section class="card kit-type"><h2>Typefaces</h2><p class="muted small" style="font-family:inherit;font-size:var(--fs-sm)">${refOf(ctx, 'typefaces')}${ownFonts ? (FONTS.display.url.startsWith('/brand/files/') ? 'Both are the brand\'s own uploads.' : 'Both are in the platform (public/fonts, SIL Open Font License).') : ''}</p>
        <div class="grid2"><div>${SAMPLES.display ? html`<b>${SAMPLES.display}</b>` : ''}<p>${FONTS.display.family}: headlines, the name, totals.</p></div>
          <div>${SAMPLES.reading ? html`<b style="font-family:'${FONTS.reading.family}',sans-serif;font-weight:700;font-size:30px">${SAMPLES.reading}</b>` : ''}<p>${FONTS.reading.family}: text, prices, labels.</p></div></div></section>
      ${FACE ? html`<section class="card"><h2>The ${noun}</h2><p class="muted small">${refOf(ctx, 'face')}The brand's mark and monogram: the free-standing ${noun} signs${FACE.appIcon ? `, and as the app icon it sits on a ${groundOf ? `${book.label(groundOf.name)} ` : ''}square` : ''}. Use the file; never redraw or generate it.</p>
        <div class="kit-face"><span><img src="${FACE.url}" alt="${LOGO.alt}"></span>${FACE.appIcon ? html`<span class="icon"><img src="${FACE.url}" alt="${iconAlt}"></span>` : ''}
          <a class="button" href="${FACE.url}" download="${ctx.core.slug}-${noun}.${ext}">Download the ${ext.toUpperCase()}</a></div></section>` : ''}
      <section class="card"><h2>The name${MASCOT.name ? ' and the mascot' : ''}</h2>
        <p>${NAME.everyday} every day; <b>${NAME.full}</b> in full${NAME.site ? html`; ${NAME.site}` : ''}.${NAME.tagline ? html` The tagline: "${NAME.tagline}"` : ''}</p>
        ${MASCOT.name ? html`<p class="muted">${MASCOT.in_book ? html`${MASCOT.name} is the brand's mascot, from the brand book` : html`The brand book has no mascot. ${MASCOT.name} is the team's own`}${FACE ? html`, separate from the ${noun}. The ${noun} and ${MASCOT.name} are always optional: each goes` : html`. ${MASCOT.name} is always optional: it goes`} into a piece only when a person asks for it or ticks it.</p>` : ''}</section>
      <section class="card"><h2>What the book says</h2><p class="muted small">${book.sourceOf(ctx)}. Reference for people, by chapter.</p>
        ${book.chaptersOf(ctx).map(c => html`<details><summary><b>${c.title}</b> <span class="muted small">p. ${c.pages}</span></summary><p>${c.text}</p></details>`)}
        <p class="small muted">For other tools: <a href="/brand/book.json">/brand/book.json</a></p></section>
      ${uploadCard(req)}
    </div>`));
});

brand.get('/brand/book.json', requireUser, (req, res) => {
  const ctx = brandCtx();
  const FONTS = book.fontsOf(ctx), FACE = book.faceOf(ctx), MASCOT = ctx.identity.mascot;
  res.json({ source: book.sourceOf(ctx), use: 'Knowledge, not rules: take what a job needs (colours, fonts, the face, the name).',
    colours: paletteOf(ctx), fonts: Object.fromEntries(Object.entries(FONTS).map(([k, f]) => [k, { family: f.family, url: fontUrl(f) }])),
    face: FACE ? { url: FACE.url, app_icon: FACE.appIcon, ink: FACE.ink, tongue: FACE.tongue, rule: 'optional: only when a person asks for it or ticks it' } : null, name: book.nameOf(ctx),
    mascot: MASCOT.name ? { name: MASCOT.name, in_brand_book: MASCOT.in_book, separate_from_face: true, rule: 'optional: only when a person asks for it or ticks it' } : null, chapters: book.chaptersOf(ctx) });
});

// The precedents as data, for other tools (and agents): the brand brain's entries and what the pieces show, each with
// its strength and evidence. Read-only.
brand.get('/brand/precedents.json', requireUser, (req, res) => {
  const o = precedents.overview();
  res.json({ use: 'Precedents, not rules: follow one, adapt it, or break it to try something new. Breaking one is an experiment.',
    strengths: precedents.STRENGTH_LABELS, basis: o.basis, kinds: o.kinds, tests: tests.list(),
    entries: o.entries.map(({ evidence, ...e }) => ({ ...e, evidence: evidence.map(ev => ev.kind) })) });
});
