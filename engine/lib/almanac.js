// The brand's almanac (phase 3, PR G): the brand brain as a set of short cards, organised like the ADC knowledge base
// (a chapter, a card, a few lines, where it comes from), so a person or Claude reads one card without reading the book.
// Six chapters: strategy and structure, the research, what people say, the place in the market, the competitors,
// cultural fluency. Nothing here is written from scratch: every card is read, each time, from what Vetto already holds
// (the test file's stages, approved first; the kit; the goals; the onboarding; the brand scan; the rulebook and its
// precedents; the team's no's; the tensions; the facts a person kept from what they sent in the talk, lib/attachments.js
// keep), and says its source. An empty chapter says what would fill it.
// Vetto looks here first, then asks (lib/stages.js method: almanac); the Core page (routes/almanac.js) and the read tool
// (GET /api/v1/almanac, vetto_almanac) show the same cards. It reads only: no money, no model.
import { one, all } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';
import * as goals from './goals.js';
import * as taste from './taste.js';
import * as scans from './brand-scan.js';
import { removedCards } from './removed.js';

export const CHAPTERS = [
  { key: 'strategy', label: 'Strategy and structure', about: 'What the brand is, what it sells, its goals, who it aims at, how it works and what the team decided.',
    fill: 'The onboarding questions, the Goals and Profile stages, the brand kit and the rulebook fill it.' },
  { key: 'research', label: 'Research', about: 'What was found about the brand and what is still unknown, each with its source.',
    fill: 'The brand scan and the Research stage fill it.' },
  { key: 'people', label: 'What people say', about: 'Their own words: desires, pains, objections, reviews, praise and complaints.',
    fill: 'The Research stage fills it (voice, reviews, competitors\' praise and complaints).' },
  { key: 'market', label: 'Place in the market', about: 'The country, the language, demand, the positioning and the openings nobody covers.',
    fill: 'The onboarding, the Research stage (market, demand, openings) and the Profile stage fill it.' },
  { key: 'competitors', label: 'Competitors', about: 'Who else sells this, at what price, with what message and which ads.',
    fill: 'The Research stage (competitors, ad messages, partners) fills it.' },
  { key: 'culture', label: 'Cultural fluency', about: 'Who the people are in their own culture: segments, codes, words, humour, red lines, tensions.',
    fill: 'The culture-and-audience research, the Profile stage and the tension radar fill it.' },
];
const CHAPTER = Object.fromEntries(CHAPTERS.map(c => [c.key, c]));

const TEXT_MAX = 420, ITEMS_MAX = 8, ITEM_MAX = 220;
const clip = (v, n) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const str = v => typeof v === 'string' && v.trim().length > 0;
const arr = v => (Array.isArray(v) ? v : []);
const parse = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };
// A part that cannot be read (a table a brand never made) leaves its card out, never the page.
const safe = (fn, d) => { try { return fn(); } catch { return d; } };
const setting = key => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), key)?.value ?? null;

// A stage as the almanac reads it: the approved version, else the latest one, said as not approved yet.
function stage(k) {
  const r = one(`SELECT version, status, body, decided_at, created_at FROM brand_stages WHERE brand_id = ? AND stage = ? AND status = 'approved' ORDER BY version DESC LIMIT 1`, B(), k)
    || one(`SELECT version, status, body, decided_at, created_at FROM brand_stages WHERE brand_id = ? AND stage = ? AND status IN ('proposed') ORDER BY version DESC LIMIT 1`, B(), k);
  if (!r) return null;
  const body = parse(r.body, {});
  if (body?.not_needed) return null;
  return { body, version: r.version, approved: r.status === 'approved', at: (r.decided_at || r.created_at || '').slice(0, 10) };
}
const LABELS = { research: 'Research', profile: 'Profile', goals: 'Goals', channels: 'Channels', sale: 'Point of sale', look: 'Visual language', system: 'System', content: 'Content' };
const fromStage = (k, s) => ({ kind: 'stage', label: `${LABELS[k]} v${s.version}${s.approved ? ', approved' : ', proposed (not approved yet)'}`, ref: `stage:${k}:v${s.version}`, at: s.at || null });
const fromKit = field => ({ kind: 'kit', label: `Brand kit, ${field}`, ref: `kit:${field}` });
const finding = f => (typeof f === 'string' ? f : `${f?.text || f?.finding || ''}${f?.source ? ` (${f.source})` : ''}`);

function card(chapter, id, title, text, items, source) {
  const list = arr(items).map(x => clip(x, ITEM_MAX)).filter(Boolean).slice(0, ITEMS_MAX);
  const t = clip(text, TEXT_MAX);
  if (!t && !list.length) return null;
  return { id: `${chapter}.${id}`, chapter, title: clip(title, 120), text: t, ...(list.length ? { items: list } : {}), source };
}

// ---------------------------------------------------------------- the chapters
function strategy(ctx) {
  const out = [];
  const w = ctx.words || {};
  out.push(card('strategy', 'brand', ctx.identity?.full_name || ctx.core?.name || 'The brand',
    [w.category, w.descriptor].filter(str).join(': '), [w.consumer_line && `How it talks to people: ${w.consumer_line}`, ctx.identity?.site && `Site: ${ctx.identity.site}`], fromKit('words')));
  const offer = arr(ctx.offer?.verified_features).map(f => `${f.text}${f.checked ? ` (checked ${f.checked})` : ''}`);
  out.push(card('strategy', 'offer', 'What it can claim', offer.length ? `${offer.length} checked ${offer.length === 1 ? 'claim' : 'claims'}.` : '', offer, fromKit('offer')));
  const gs = safe(() => goals.list(), []);
  out.push(card('strategy', 'goals', 'Goals', '',
    gs.map(g => `${g.main ? 'Main: ' : ''}${g.name}: ${g.label}, from ${g.baseline ?? 'unknown'} to ${g.target} by ${g.until}`), { kind: 'goals', label: 'Goals (Core → Test file)', ref: 'goals' }));
  const p = stage('profile');
  if (p) {
    const b = p.body;
    out.push(card('strategy', 'positioning', 'Positioning and message', b.positioning, [b.message && `Message: ${b.message}`, b.product && `Product: ${b.product}`, b.service && `Service: ${b.service}`, ...arr(b.ideas).map(i => `Idea: ${typeof i === 'string' ? i : i?.text || ''}`)], fromStage('profile', p)));
  }
  if (str(ctx.audience?.focus) || str(ctx.audience?.primary)) {
    out.push(card('strategy', 'aim', 'Who the test aims at', ctx.audience.focus || ctx.audience.primary, arr(ctx.audience.not_for).map(x => `Not for: ${x}`), fromKit('audience')));
  }
  const way = setting('way');
  const g = stage('goals');
  // a confirmed goal decides the Goals stage, as the test file and the next rule read it (routes/api.js stagesView): its
  // version still "proposed" reads as approved here too (round 1 of the phase-6 test set: "Goals v2, proposed")
  const goalsDone = g && !g.approved && safe(() => Boolean(goals.main() || goals.list().find(x => x.status === 'approved')), false);
  const goalsSource = g && (goalsDone ? { ...fromStage('goals', g), label: `Goals v${g.version}, approved by the confirmed goal` } : fromStage('goals', g));
  if (g && arr(g.body.recommendations).length) out.push(card('strategy', 'recommendations', 'What the goals stage recommends', '', arr(g.body.recommendations).map(r => r?.text), goalsSource));
  const ch = stage('channels');
  if (ch) out.push(card('strategy', 'channels', 'Channels', '', [...arr(ch.body.organic).map(c => `Organic: ${c.channel}, ${c.account}${c.connected ? '' : ' (not connected)'}`), ...arr(ch.body.paid).map(c => `Paid: ${c.channel}, ${c.account}`)], fromStage('channels', ch)));
  const sale = stage('sale');
  if (sale) out.push(card('strategy', 'sale', 'Where the sale happens', '', arr(sale.body.places).map(x => `${String(x.kind || '').replace('_', ' ')}: ${x.url}, counts ${x.counts}${x.checked?.ok ? ', checked' : ', not checked yet'}`), fromStage('sale', sale)));
  const sys = stage('system');
  if (sys) out.push(card('strategy', 'funnel', 'The funnel', '', arr(sys.body.funnel).map(r => `${r.stage}: ${r.person_does || ''} → ${r.next_step || ''}`), fromStage('system', sys)));
  const look = stage('look');
  if (look) out.push(card('strategy', 'look', 'Look and voice', look.body.voice?.tone ? `Voice: ${look.body.voice.tone}` : '',
    [...arr(look.body.colours).map(c => `${c.hex} ${c.role || c.name || ''}`), ...arr(look.body.fonts).map(f => `${f.name} (${f.use || ''})`)], fromStage('look', look)));
  const w8 = parse(way, null);
  if (way) out.push(card('strategy', 'way', 'Way of working', typeof w8 === 'object' && w8 ? `${w8.label || w8.key}${w8.why ? `: ${w8.why}` : ''}` : String(way).replace(/_/g, ' '), [], { kind: 'onboarding', label: 'Onboarding, the way picked', ref: 'brand_settings:way' }));
  // the rulebook, one card per section, with how strong each entry is (lib/precedents.js)
  // a rule still to fill or to create is the template's prompt, not the brand's own words: it stays out
  const rules = all("SELECT section, rule, status FROM brand_rules WHERE brand_id = ? AND TRIM(rule) != '' AND status NOT IN ('to fill', 'to create') ORDER BY position, id", B())
    .filter(r => !r.rule.includes('___'));
  const sections = new Map();
  for (const r of rules) { if (!sections.has(r.section)) sections.set(r.section, []); sections.get(r.section).push(`${r.rule}${/^to /.test(r.status || '') ? ` (${r.status})` : ''}`); }
  for (const [section, list] of sections) out.push(card('strategy', `rules-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, `Rulebook: ${section}`, '', list, { kind: 'rulebook', label: `Rulebook (Core → Brain), ${section}`, ref: `rules:${section}` }));
  const prec = all("SELECT kind, value, strength FROM precedents WHERE brand_id = ? AND strength IN ('strong', 'didnt_work') ORDER BY updated_at DESC LIMIT 8", B());
  if (prec.length) out.push(card('strategy', 'precedents', 'Precedents', 'What worked strongly, and what did not.', prec.map(x => `${x.strength === 'strong' ? 'Worked' : 'Did not work'}: ${x.value} (${String(x.kind).replace(/_/g, ' ')})`), { kind: 'precedents', label: 'Precedents (Core → Brain)', ref: 'precedents' }));
  const no = taste.lines({ limit: 8, verdict: 'no' });
  if (no.length) out.push(card('strategy', 'said-no', 'What the team said no to', '', no, { kind: 'taste', label: 'Taste log', ref: 'taste' }));
  return out;
}

function research() {
  const out = [];
  const s = scans.latest(B());
  if (s && s.status === 'done') {
    const f = scans.found(s);
    out.push(card('research', 'scan', 'What the brand scan found', f.verdict, f.lines.map(l => `${l.label}: ${l.text}`), { kind: 'scan', label: `Brand scan ${s.id} (Core → What we found)`, ref: `scan:${s.id}`, at: String(s.finishedAt || s.createdAt || '').slice(0, 10) || null }));
  }
  const r = stage('research');
  if (!r) return out;
  const b = r.body;
  if (str(b.why_scope)) out.push(card('research', 'scope', 'What was looked at', b.why_scope, arr(b.scope).map(x => `Scope: ${x}`), fromStage('research', r)));
  for (const sc of ['brand', 'product', 'service']) {
    const fs = arr(b.findings?.[sc]);
    if (fs.length) out.push(card('research', `findings-${sc}`, `Findings: ${sc}`, '', fs.map(finding), fromStage('research', r)));
  }
  const pb = b.market_brand?.playbook;
  if (pb) out.push(card('research', 'playbook', 'How the brand gets customers', '', [...arr(pb.channels).map(c => `${c.channel}: ${c.status}`), ...arr(pb.steal).map(x => `Steal: ${x}`)], fromStage('research', r)));
  const unknowns = arr(b.unknowns).map(u => (typeof u === 'string' ? u : `${u.what}${u.check ? ` (check: ${u.check})` : ''}`));
  if (unknowns.length) out.push(card('research', 'unknowns', 'Still unknown', 'Not found, and not guessed.', unknowns, fromStage('research', r)));
  return out;
}

function people() {
  const out = [];
  const r = stage('research');
  if (!r) return out;
  const b = r.body;
  arr(b.voice).forEach((v, i) => out.push(card('people', `voice-${i + 1}`, `${v.type ? `${v.type[0].toUpperCase()}${v.type.slice(1)}` : 'They say'}: ${clip(v.finding, 80)}`, v.finding,
    arr(v.quotes).map(q => `“${q.text}”${q.source ? ` (${q.source})` : ''}`), fromStage('research', r))));
  const rv = b.market_brand?.reviews;
  if (rv) out.push(card('people', 'reviews', 'Reviews', rv.count ? `${rv.count} reviews read.` : '', arr(rv.themes).map(t => `${t.theme}: ${t.count}`), fromStage('research', r)));
  const said = arr(b.competitors).filter(c => arr(c.praise).length || arr(c.complaints).length);
  if (said.length) out.push(card('people', 'about-competitors', 'What people say about the competitors', '', said.flatMap(c => [...arr(c.praise).map(x => `${c.name}, praised: ${x}`), ...arr(c.complaints).map(x => `${c.name}, complaint: ${x}`)]), fromStage('research', r)));
  const ms = arr(b.findings?.market).filter(f => f?.kind === 'voice');
  if (ms.length) out.push(card('people', 'market-voice', 'In the market\'s own words', '', ms.map(finding), fromStage('research', r)));
  return out;
}

function market(ctx) {
  const out = [];
  const m = ctx.market || {};
  if (str(m.country)) out.push(card('market', 'where', 'Where', [m.place, m.country_name || m.country].filter(str).join(', '), [m.currency && `Currency: ${m.currency}`, m.language && `Language of the posts: ${m.language}`, ctx.words?.peers && `Compared with: ${ctx.words.peers}`], fromKit('market')));
  const r = stage('research');
  if (r) {
    const b = r.body;
    const fs = arr(b.findings?.market).filter(f => f?.kind !== 'voice');
    if (fs.length) out.push(card('market', 'findings', 'Findings: market', '', fs.map(finding), fromStage('research', r)));
    if (arr(b.demand).length) out.push(card('market', 'demand', 'Demand', '', arr(b.demand).map(d => `${d.signal}${d.country ? ` (${d.country})` : ''}${d.source ? ` (${d.source})` : ''}`), fromStage('research', r)));
    if (arr(b.openings).length) out.push(card('market', 'openings', 'Openings nobody covers', '', arr(b.openings).map(o => (typeof o === 'string' ? o : o.opening)), fromStage('research', r)));
  }
  const p = stage('profile');
  if (p && str(p.body.positioning)) out.push(card('market', 'positioning', 'The place it takes', p.body.positioning, [], fromStage('profile', p)));
  return out;
}

function competitors(ctx) {
  const out = [];
  const r = stage('research');
  if (r) {
    const b = r.body;
    arr(b.competitors).filter(c => str(c?.name)).forEach((c, i) => out.push(card('competitors', `c${i + 1}`, c.name, [c.offer, c.positioning].filter(str).join(' · '),
      [c.url, c.price && `Price: ${c.price}`, c.message && `Message: “${c.message}”`, c.channels && `Channels: ${c.channels}`, ...arr(c.ads).slice(0, 3).map(a => `Ad: ${a}`)], fromStage('research', r))));
    if (arr(b.ad_messages).length) out.push(card('competitors', 'ad-messages', 'Their ads, word for word', '', arr(b.ad_messages).map(a => `${a.brand}: “${a.text}”${a.source ? ` (${a.source})` : ''}`), fromStage('research', r)));
    if (arr(b.partners).length) out.push(card('competitors', 'partners', 'Partners', '', arr(b.partners).map(p => `${p.name}${p.terms ? `: ${p.terms}` : ''}${p.url ? ` (${p.url})` : ''}`), fromStage('research', r)));
    if (arr(b.vetoed_competitors).length) out.push(card('competitors', 'vetoed', 'Not competitors, the team said', '', arr(b.vetoed_competitors).map(v => `${v.name}: ${v.reason}`), fromStage('research', r)));
  }
  const w = ctx.words || {};
  if (!out.length && (str(w.competitor) || str(w.competitors))) out.push(card('competitors', 'kit', 'Competitors named in the kit', [w.competitor, w.competitors].filter(str).join('; '), [], fromKit('words')));
  return out;
}

function culture(ctx) {
  const out = [];
  const r = stage('research');
  const ca = r?.body?.culture_audience;
  if (ca) {
    arr(ca.segments).forEach((s, i) => {
      const code = ca.code?.[s.id] || {};
      out.push(card('culture', `segment-${i + 1}`, s.name || `Segment ${i + 1}`, s.one_line || s.who,
        [s.pain && `What hurts: ${s.pain}`, s.trigger && `What makes them act: ${s.trigger}`, s.where && `Where: ${s.where}`, code.uniform && `Uniform: ${code.uniform}`,
          arr(code.words).length && `Their words: ${arr(code.words).map(x => x.w).join(', ')}`, arr(code.humour).length && `Humour: ${arr(code.humour).join('; ')}`,
          arr(code.cringe).length && `Cringe: ${arr(code.cringe).join('; ')}`, arr(code.sacred).length && `Sacred: ${arr(code.sacred).join('; ')}`], fromStage('research', r)));
    });
    if (ca.humour) out.push(card('culture', 'humour', 'Humour', '', [...arr(ca.humour.lessons), ...arr(ca.humour.red_lines).map(x => `Red line: ${x}`)], fromStage('research', r)));
  } else if (r && arr(r.body.findings?.niche).length) {
    out.push(card('culture', 'niche', 'Findings: niche', '', arr(r.body.findings.niche).map(finding), fromStage('research', r)));
  }
  const p = stage('profile');
  if (p && !ca && arr(p.body.segments).length) out.push(card('culture', 'segments', 'Segments', '', arr(p.body.segments).map(s => `${s.name}: ${s.who || ''}${s.pain ? `; what hurts: ${s.pain}` : ''}`), fromStage('profile', p)));
  const terr = arr(ctx.content?.territories);
  if (terr.length) out.push(card('culture', 'territories', 'Territories the brand posts in', '', terr.map(t => `${t.label}${t.hint ? `: ${t.hint}` : ''}`), fromKit('content')));
  const run = one(`SELECT id, created_at FROM tension_runs WHERE brand_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1`, B());
  if (run) {
    const ts = all('SELECT label, summary FROM tensions WHERE run_id = ? AND brand_id = ? ORDER BY strength DESC, id LIMIT 6', run.id, B());
    if (ts.length) out.push(card('culture', 'tensions', 'Tensions the radar sees', '', ts.map(t => `${t.label}${t.summary ? `: ${t.summary}` : ''}`), { kind: 'radar', label: 'Tension radar', ref: `tensions:${run.id}`, at: String(run.created_at || '').slice(0, 10) || null }));
  }
  return out;
}

// What a person sent in the talk and kept (Start PR 4, research/start-chat/PLAN.md §1.3): one card per file and chapter,
// each fact with its place ("page 4"), the source "You sent: brief.pdf, 10 Dec". Only kept facts: a fact not ticked stays
// in the talk; a file taken out takes its facts with it.
const SENT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayOf = at => { const d = new Date(String(at || '').replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(String(at || '')) ? '' : 'Z')); return Number.isNaN(d.getTime()) ? '' : `${d.getUTCDate()} ${SENT_MONTHS[d.getUTCMonth()]}`; };
function sentCards() {
  const rows = all(`SELECT id, n, name, kind, url, kept, kept_at FROM attachments WHERE brand_id = ? AND kept_as = 'fact' AND kept IS NOT NULL AND removed_at IS NULL ORDER BY kept_at DESC, id DESC`, B());
  const out = [];
  for (const r of rows) {
    const facts = parse(r.kept, []);
    const name = r.kind === 'site' ? r.url : r.name;
    for (const ch of CHAPTERS.map(c => c.key)) {
      const mine = facts.filter(f => (f.chapter || 'strategy') === ch);
      if (!mine.length) continue;
      const day = dayOf(r.kept_at);
      out.push(card(ch, `sent-${r.id}`, `You sent: ${name}`, '', mine.map(f => `${f.text}${f.where ? ` (${f.where})` : ''}`),
        { kind: 'sent', label: `You sent: ${name}${day ? `, ${day}` : ''}`, ref: `attachment:${r.id}`, at: String(r.kept_at || '').slice(0, 10) || null }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- reads
// Every chapter with its cards, in order. An empty chapter keeps its place and says what would fill it.
// What the person removed on the brand page (lib/removed.js) is left out, unless { withRemoved: true } (the page itself shows
// removed cards, with a way back). A removal is by the card's id, so a later scan or stage save does not bring it back.
export function chapters({ withRemoved = false } = {}) {
  const gone = withRemoved ? new Set() : removedCards();
  const ctx = safe(() => brandCtx(), {});
  const build = { strategy: () => strategy(ctx), research, people, market: () => market(ctx), competitors: () => competitors(ctx), culture: () => culture(ctx) };
  const sent = safe(sentCards, []).filter(Boolean);
  return CHAPTERS.map(c => ({ ...c, cards: [...safe(build[c.key], []).filter(Boolean), ...sent.filter(x => x.chapter === c.key)].filter(x => !gone.has(x.id)) }));
}
// How many cards the person removed (still in the almanac, hidden from every read), and whether one card is among them.
export const removedCount = () => { const gone = removedCards(); return gone.size ? chapters({ withRemoved: true }).reduce((t, c) => t + c.cards.filter(x => gone.has(x.id)).length, 0) : 0; };
export const isRemoved = id => removedCards().has(String(id));
export const cards = () => chapters().flatMap(c => c.cards);
export const count = () => cards().length;

// Words in a question that say something (two letters or more, no small words).
const SMALL = new Set(['the', 'and', 'for', 'with', 'what', 'who', 'how', 'are', 'is', 'of', 'to', 'in', 'on', 'a', 'an', 'do', 'does', 'our', 'their', 'they', 'it']);
const termsOf = q => String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !SMALL.has(w));
// Cards that answer a question: by its words in the title, the text and the lines, the title counting most.
export function search(q, { chapter = null, limit = 8 } = {}) {
  const words = termsOf(q);
  const pool = cards().filter(c => !chapter || c.chapter === chapter);
  if (!words.length) return pool.slice(0, limit);
  return pool.map(c => {
    const title = c.title.toLowerCase(), body = `${c.text} ${(c.items || []).join(' ')}`.toLowerCase();
    const score = words.reduce((t, w) => t + (title.includes(w) ? 3 : 0) + (body.includes(w) ? 1 : 0), 0);
    return { c, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map(x => x.c);
}
export const read = id => cards().find(c => c.id === String(id)) || null;

// The chapters a stage of the test file reads first (lib/stages.js method), before it asks the person anything.
export const FOR_STAGE = {
  research: ['research', 'people', 'market', 'competitors', 'culture'], profile: ['research', 'people', 'market', 'culture', 'strategy'],
  goals: ['strategy', 'market'], channels: ['strategy', 'culture'], sale: ['strategy'], look: ['strategy', 'culture'],
  system: ['strategy'], content: ['strategy', 'people', 'culture', 'competitors'],
};
export function forStage(stage, { limit = 24 } = {}) {
  const keys = FOR_STAGE[stage] || CHAPTERS.map(c => c.key);
  return chapters().filter(c => keys.includes(c.key)).flatMap(c => c.cards).slice(0, limit);
}
export const chapterLabel = k => CHAPTER[k]?.label || k;
