// The test file (26 Nov 2026): a brand's way from research to content in eight stages, kept in Vetto while the team
// works in Claude (routes/api.js, tools/vetto-mcp). Claude does the work in the chat; Vetto holds every version, says
// what each stage still lacks, gives the method to follow (its own questions and rules, the ADC notes for the step, what
// the team said no to before), records the team's yes or veto with the reason, and counts the money: what the chat
// paid for (outside_costs, under the brand's cap) and, for each batch, what its ad arm spent (lib/experiments.js).
//   1 research   brand, market, competitors, partners, product, service, niche: the ones the test needs, each with its sources
//   2 profile    product, audience segments, positioning, message, ideas: from what research found
//   3 goals      one main goal with its number, the secondary ones, recommendations that each name the goal they serve
//   4 channels   organic and paid, each with its account and whether Vetto sees its numbers
//   5 sale       where the sale happens (landing, affiliate link, in the app, shop, waitlist, lead form) and its end-to-end check
//   6 look       the visual language and the voice: found in what the brand has, or picked by the owner; Vetto never invents one
//   7 system     the funnel (customer journey), the tools the brand already has (email; SMS only if it uses it) and what to add
//   8 content    the batches: funnel stage, channel, dates, organic or paid, budget and days, the arm that counts them
// The team decides: a version is proposed, then approved or vetoed by a person (a veto always says why). Gates advise:
// a stage saved before the ones above it are approved is kept, with a warning. A stage the brand does not need (a B2B
// brand with no shop, a café with no system to build) is marked skipped by its owner, with why (phase 3, PR F).
// An approved stage hands off (lib/stage-handoff.js): Look's colours and fonts reach the pieces, Profile's chosen segment
// reaches the prompts, Content's batches become batches on the Board.
import { db, one, all, run, addColumn } from './db.js';
import { B } from './brand-context.js';
import * as spend from './spend.js';
import * as router from './router.js';
import * as ledger from './ledger.js';
import * as taste from './taste.js';
import * as decisions from './decisions.js';
import * as knowledge from './knowledge.js';
import * as ex from './experiments.js';
import * as scans from './brand-scan.js';
import * as writer from './prompts/stage.js';
import * as goals from './goals.js';
import * as handoff from './stage-handoff.js';
import * as almanac from './almanac.js';
import { getBrandContext } from './brand-kit-store.js';
import { languageName } from './market.js';

db.exec(`CREATE TABLE IF NOT EXISTS brand_stages (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), stage TEXT NOT NULL, version INTEGER NOT NULL,
  summary TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '{}', sources TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'proposed', reason TEXT NOT NULL DEFAULT '', cost_usd REAL,
  author TEXT NOT NULL DEFAULT 'chat', vetto TEXT NOT NULL DEFAULT '{}',
  made_by INTEGER, decided_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, decided_at TEXT,
  UNIQUE (brand_id, stage, version))`);
// Where a yes or a veto was said, and the person's words, quoted (phase 3, PR C): 'page' (the Test file in the app),
// 'chat' (Claude through the Vetto MCP) or 'api' (a call by hand); request is its number in the step log (lib/steps.js).
addColumn('brand_stages', 'said_in', 'TEXT');
addColumn('brand_stages', 'words', 'TEXT');
addColumn('brand_stages', 'decided_request', 'TEXT');
db.exec(`CREATE TABLE IF NOT EXISTS outside_costs (
  id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), what TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '',
  usd REAL NOT NULL, stage TEXT, made_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);

// The model it ran on and the router's task kind (lib/router.js), when the caller says them (model router, PR 3).
addColumn('outside_costs', 'model', 'TEXT');
addColumn('outside_costs', 'task', 'TEXT');

// What the chat paid for (a scan of its own, a picture, a clip): counted under the brand's cap with the media.
spend.countAlso((key, brandId) => {
  const [when, at] = spend.inMonth('created_at', key);
  return { made: one(`SELECT COALESCE(SUM(usd), 0) AS usd FROM outside_costs WHERE ${when} AND (? IS NULL OR brand_id = ?) /* every brand */`,
    ...at, ...spend.brandSql(brandId)).usd, charged: 0 };
});

// ---------------------------------------------------------------- the eight stages, Vetto's method for each
// partners: the brands an affiliate test sells through, or sells next to (phase 3, PR F)
const SCOPES = ['brand', 'market', 'competitors', 'partners', 'product', 'service', 'niche'];
const FUNNEL = ['TOFU', 'MOFU', 'BOFU', 'retention'];
const SALE_KINDS = ['landing', 'affiliate', 'in_app', 'shop', 'waitlist', 'lead_form', 'other'];
const LOOK_FROM = ['website', 'github', 'figma', 'file', 'app', 'social'];

const str = v => typeof v === 'string' && v.trim().length > 0;
const arr = v => (Array.isArray(v) ? v : []);
const num = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export const STAGES = {
  research: {
    n: 1, label: 'Research', kb: ['business_problem', 'insight'],
    asks: [
      'What is being tested, and what should Vetto look at: the brand, the market, the competitors, the partners (for an affiliate test), the product, the service, the niche? Only what the test needs.',
      'The brand\'s website and social accounts, if Vetto has not scanned them yet (vetto_scan).',
      'The competitors the owner already knows, before searching for more.',
    ],
    rules: [
      'Pick the scope and say why; every scope picked has its own findings.',
      'Every finding has a source (a link, a scan id, an ad id). No source, no finding.',
      'Start from the brand scan (vetto_scan) and the onboarding answers; the chat\'s own searches (web, Spyglass ads) add to them.',
      'Write down the messages competitors use in their ads, word for word, with the ad\'s link.',
      'What could not be found is said, not guessed.',
    ],
    shape: '{ scope: ["brand","market","competitors","partners","product","service","niche"], why_scope, findings: { <scope>: [ { text, source } ] }, competitors: [ { name, url, offer, price, message, ads: [url] } ], partners: [ { name, url, terms, commission, source } ], ad_messages: [ { brand, text, source } ], unknowns: [] }',
    check(b) {
      const m = [];
      const scope = arr(b.scope).filter(s => SCOPES.includes(s));
      if (!scope.length) m.push(`scope: one or more of ${SCOPES.join(', ')}`);
      if (!str(b.why_scope)) m.push('why_scope: why this scope for this test');
      for (const s of scope) if (!arr(b.findings?.[s]).length) m.push(`findings.${s}: at least one finding with its source`);
      for (const s of scope) if (arr(b.findings?.[s]).some(f => !str(f?.source))) m.push(`findings.${s}: every finding needs a source`);
      if (scope.includes('competitors') && !arr(b.competitors).some(c => str(c?.name))) m.push('competitors: at least one, with its name and link');
      if (scope.includes('partners') && !arr(b.partners).some(p => str(p?.name))) m.push('partners: at least one, with its name, link and terms');
      return m;
    },
  },
  profile: {
    n: 2, label: 'Profile', kb: ['insight', 'positioning'],
    asks: [
      'Does the profile sound like the brand? What is off?',
      'Which segment matters most for this test? The one the owner picks goes into every prompt Vetto writes for the brand.',
    ],
    rules: [
      'Built from the research and the onboarding answers: every line points to what it rests on (based_on).',
      'Segments are people in a situation (who, what hurts, what makes them act, where they are), not ages alone.',
      'One positioning sentence: for whom, what it is, the one reason to believe, against what.',
      'Messages and ideas come from the insight, and may borrow the mechanism of competitor ads, never their words.',
    ],
    shape: '{ product, service?, brand, segments: [ { name, who, pain, trigger, where } ], chosen_segment: "<the name of the segment the test aims at>", positioning, message, ideas: [], based_on: [ "research finding or source" ] }',
    check(b) {
      const m = [];
      if (!str(b.product) && !str(b.service)) m.push('product or service: what is sold, in one sentence');
      if (!arr(b.segments).length) m.push('segments: at least one');
      if (arr(b.segments).some(s => !str(s?.name) || !str(s?.who) || !str(s?.pain))) m.push('segments: each with name, who and pain');
      if (arr(b.segments).length > 1 && !arr(b.segments).some(s => str(s?.name) && s.name.trim().toLowerCase() === String(b.chosen_segment || '').trim().toLowerCase())) m.push('chosen_segment: the name of the segment this test aims at');
      if (!str(b.positioning)) m.push('positioning');
      if (!str(b.message)) m.push('message: the main one');
      if (!arr(b.ideas).length) m.push('ideas: at least one');
      if (!arr(b.based_on).length) m.push('based_on: what in research this rests on');
      return m;
    },
  },
  goals: {
    n: 3, label: 'Goals', kb: ['business_problem', 'measurement'],
    asks: [
      'What is the main goal of this test, and by when? What number says it worked?',
      'Any secondary goals?',
    ],
    rules: [
      'One main goal, with what it counts, where it starts today (the baseline, or "unknown" said plainly), a target and a last day.',
      'The number is whatever result the brand needs: orders, downloads, sign-ups, leads, reviews, stars, followers, revenue. ROAS only when revenue from ads is the point.',
      'A secondary goal with its own target and day (by) becomes a goal of its own when approved; without them it stays words.',
      'Every recommendation names the goal it serves; one that serves none is dropped.',
      'Recommend only what moves the goals: nothing for completeness.',
    ],
    shape: '{ primary: { what, metric, baseline, target, by }, secondary: [ { what, metric?, baseline?, target?, by? } ], recommendations: [ { text, serves: "primary" | <secondary what> } ] }  (baseline: a number or "unknown"; by: YYYY-MM-DD)',
    check(b) {
      const m = [];
      const p = b.primary || {};
      if (!str(p.what)) m.push('primary.what: the main goal');
      if (!str(p.metric)) m.push('primary.metric: what it counts');
      if (p.target === undefined || p.target === null || p.target === '') m.push('primary.target: the number');
      if (p.baseline === undefined || p.baseline === null || p.baseline === '') m.push('primary.baseline: where the number starts today, or "unknown"');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.by || ''))) m.push('primary.by: the last day, YYYY-MM-DD');
      if (!Array.isArray(b.secondary)) m.push('secondary: a list (it may be empty)');
      const goals = new Set(['primary', ...arr(b.secondary).map(s => String(s?.what || '').trim().toLowerCase()).filter(Boolean)]);
      if (!arr(b.recommendations).length) m.push('recommendations: at least one');
      const loose = arr(b.recommendations).filter(r => !goals.has(String(r?.serves || '').trim().toLowerCase()));
      if (loose.length) m.push(`recommendations: ${loose.length} serve no goal (serves must be "primary" or a secondary goal's what)`);
      return m;
    },
  },
  channels: {
    n: 4, label: 'Channels', kb: ['channel_plan', 'paid_ads'],
    asks: [
      'Where does the brand post (TikTok, Instagram, blog, LinkedIn…) and with which accounts?',
      'Where will the ads run, and with which ad account?',
      'Is each account connected, so Vetto sees its numbers?',
    ],
    rules: [
      'Organic and paid listed apart, each with its account.',
      'connected is true only when it was checked today (Vetto sees its numbers, or the account was opened).',
      'A channel nobody will post on this month is left out.',
    ],
    shape: '{ organic: [ { channel, account, connected, measured_by } ], paid: [ { channel, account, connected, pixel, measured_by } ] }',
    check(b) {
      const m = [];
      const all_ = [...arr(b.organic), ...arr(b.paid)];
      if (!all_.length) m.push('organic or paid: at least one channel');
      if (all_.some(c => !str(c?.channel) || !str(c?.account))) m.push('every channel needs its account');
      const off = all_.filter(c => c?.connected !== true).map(c => c?.channel).filter(Boolean);
      if (off.length) m.push(`not connected yet: ${off.join(', ')}`);
      return m;
    },
  },
  sale: {
    n: 5, label: 'Point of sale', kb: ['measurement'],
    asks: [
      'Where does the sale happen: a landing page, an affiliate link, in the app, a shop, a waitlist, a lead form?',
      'What counts as one sale (a buy with an email, a sale at the partner, a Start Plus tap, a name on the waitlist, a lead), and what is one worth?',
    ],
    rules: [
      'Every place is checked end to end before money goes in: ad link → /go/ link → page → the action → the count reaches Vetto.',
      'The check says what was done, when, and what came back; ok is true only when the count arrived.',
      'Every place has its tracked link (vetto_make_link) so the clicks are Vetto\'s own.',
    ],
    shape: '{ places: [ { kind: "landing"|"affiliate"|"in_app"|"shop"|"waitlist"|"lead_form"|"other", url, counts, value_each, link_code, checked: { on, steps: [], ok } } ] }',
    check(b) {
      const m = [];
      const places = arr(b.places);
      if (!places.length) m.push('places: at least one');
      if (places.some(p => !SALE_KINDS.includes(p?.kind) || !str(p?.url) || !str(p?.counts))) m.push(`places: each with kind (${SALE_KINDS.join(', ')}), url and what counts`);
      const unchecked = places.filter(p => p?.checked?.ok !== true).map(p => p?.url).filter(Boolean);
      if (unchecked.length) m.push(`not checked end to end: ${unchecked.join(', ')}`);
      if (places.some(p => !str(p?.link_code))) m.push('places: each with its tracked link code');
      return m;
    },
  },
  look: {
    n: 6, label: 'Visual language', kb: ['creative_brief', 'banners_ooh'],
    asks: [
      'Is there a visual language already? Where: the website, a GitHub repo, a Figma file, a file?',
      'If there is none: show options built from the brand\'s own material and let the owner pick, or offer the taste game (two minutes, free: vetto_taste_game, or Core → Your taste at /core/taste); its last pick proposes this stage as source picked.',
      'How does the brand talk: its tone, words it uses, words it never uses? Read it in its own posts and pages.',
      'Are the font files at hand? Fonts Vetto does not have are uploaded on the brand book, or the pieces use the native face.',
    ],
    rules: [
      'Vetto never invents a visual identity: it reads what exists, or the owner picks.',
      'Found: say where each colour and font came from.',
      'None and nothing to pick from: write what a designer would need, and stop there.',
      'The voice is read the same way: from what the brand already writes, quoted, never invented.',
      'Approved, the colours and fonts go into the brand kit, so the pieces use them; a font Vetto has no file for is asked for.',
    ],
    shape: '{ source: "found"|"picked"|"none", from: [ { kind: "website"|"github"|"figma"|"file"|"app"|"social", ref } ], colours: [ { hex, role } ], fonts: [ { name, use: "display"|"reading"|"reading bold" } ], logo, voice: { tone, says: [], never: [], source }, references: [], dos: [], donts: [], picked: { shown: [], chosen }, designer_needs: [] }',
    check(b) {
      const m = [];
      if (!['found', 'picked', 'none'].includes(b.source)) m.push('source: found, picked or none');
      if (b.source === 'found') {
        if (!arr(b.from).some(f => LOOK_FROM.includes(f?.kind) && str(f?.ref))) m.push(`from: where it was found (${LOOK_FROM.join(', ')})`);
        if (!arr(b.colours).length) m.push('colours: at least one, with its hex');
        if (!arr(b.fonts).length) m.push('fonts: at least one');
      }
      if (b.source === 'picked' && (!arr(b.picked?.shown).length || !str(b.picked?.chosen))) m.push('picked: what was shown and what the owner chose');
      if (b.source === 'none' && !arr(b.designer_needs).length) m.push('designer_needs: what a designer would need');
      if (arr(b.colours).some(c => !/^#[0-9a-f]{6}$/i.test(String(c?.hex || '').trim()))) m.push('colours: each with its hex as #RRGGBB');
      if (!str(b.voice?.tone)) m.push('voice.tone: how the brand talks, read from what it writes');
      return m;
    },
  },
  system: {
    n: 7, label: 'System', kb: ['channel_plan', 'measurement'],
    asks: [
      'Does the brand send email today? With what (Klaviyo, Mailchimp, Brevo, none)? SMS only if the brand uses it or wants it.',
      'Where does a person go after the first click, and what brings them back?',
    ],
    rules: [
      'The funnel row by row: stage, what the person does, the channel, the content, the next step, what counts it.',
      'Every tool the brand has is named; "none" is an answer. Where one is missing, propose it (what, why, what it costs).',
      'SMS is optional: leave tools.sms out when the brand does not use it, and propose it only when it serves a goal.',
      'The work plan says who does what, and how often.',
    ],
    shape: '{ funnel: [ { stage: "TOFU"|"MOFU"|"BOFU"|"retention", person_does, channels: [], content, next_step, counts } ], tools: { email, sms, crm, analytics }, proposals: [ { what, why, cost } ], plan: [ { who, does, how_often } ] }',
    check(b) {
      const m = [];
      const f = arr(b.funnel);
      if (!f.length) m.push('funnel: at least one row');
      if (f.some(r => !FUNNEL.includes(r?.stage) || !str(r?.next_step))) m.push(`funnel: each row with stage (${FUNNEL.join(', ')}) and next_step`);
      if (!str(b.tools?.email)) m.push('tools.email: the tool, or "none"');
      if (/^none$/i.test(String(b.tools?.email || '').trim()) && !arr(b.proposals).length) m.push('proposals: email is none; propose it or say why not');
      if (!arr(b.plan).length) m.push('plan: who does what, how often');
      return m;
    },
  },
  content: {
    n: 8, label: 'Content', kb: ['big_idea', 'execution', 'paid_ads'],
    asks: [
      'Make what Vetto recommends, or does the owner bring their own ideas?',
      'For each batch: which funnel stage, where, when, organic or paid, how much and for how many days?',
    ],
    rules: [
      'Every batch names its funnel stage, channel, dates, and whether it is organic or paid.',
      'A paid batch has its budget and its days, and an arm (vetto_add_arm) whose code is in the batch, so Vetto counts what it spent.',
      'origin says whether the idea came from Vetto or from the team.',
      'Approved, each batch becomes a batch on the Board of its account (the channel\'s account, or the one named), linked by its code.',
      'Before any paid generation: the estimate, then a yes (vetto_spend), then vetto_cost after it ran.',
      'Every static, carousel or banner has an approved brief before it is made (vetto_piece_brief: one question at a time, at least 3 references the person picked, then their yes in their words). Web pages: Vetto does not make them yet.',
    ],
    shape: '{ batches: [ { name, funnel, origin: "vetto"|"team", channel, account: "<@handle on Posting → Accounts>", angle, from, to, mode: "organic"|"paid"|"both", budget_usd, promo_days, code, units: [ { what, format, hook } ] } ] }',
    check(b) {
      const m = [];
      const bs = arr(b.batches);
      if (!bs.length) m.push('batches: at least one');
      bs.forEach((x, i) => {
        const at = `batches[${i}]${str(x?.name) ? ` "${x.name}"` : ''}`;
        if (!str(x?.name)) m.push(`${at}: name`);
        if (!FUNNEL.includes(x?.funnel)) m.push(`${at}: funnel (${FUNNEL.join(', ')})`);
        if (!['vetto', 'team'].includes(x?.origin)) m.push(`${at}: origin (vetto or team)`);
        if (!str(x?.channel)) m.push(`${at}: channel`);
        if (!str(x?.from)) m.push(`${at}: from (the first day)`);
        if (!['organic', 'paid', 'both'].includes(x?.mode)) m.push(`${at}: mode (organic, paid or both)`);
        if (x?.mode !== 'organic') {
          if (!num(x?.budget_usd)) m.push(`${at}: budget_usd`);
          if (!num(x?.promo_days)) m.push(`${at}: promo_days`);
          if (!str(x?.code)) m.push(`${at}: code (the arm's link code)`);
        }
        if (!arr(x?.units).length) m.push(`${at}: units (at least one piece)`);
      });
      return m;
    },
  },
};
export const ORDER = Object.keys(STAGES);
const stageOf = s => {
  const k = String(s || '').trim().toLowerCase();
  if (!STAGES[k]) throw Object.assign(new Error(`No stage "${s}". Stages: ${ORDER.join(', ')}.`), { status: 404 });
  return k;
};
const parse = (v, d) => { try { return JSON.parse(v); } catch { return d; } };
const shape = r => r && ({ id: r.id, stage: r.stage, version: r.version, status: r.status, reason: r.reason || null, summary: r.summary,
  body: parse(r.body, {}), sources: parse(r.sources, []), notes: parse(r.notes, []), cost_usd: r.cost_usd,
  author: r.author, ...(r.author === 'vetto' ? { vetto: parse(r.vetto, {}) } : {}),
  made_by: r.made_by, created_at: r.created_at, decided_by: r.decided_by, decided_at: r.decided_at,
  ...(r.decided_at ? { said_in: r.said_in || null, words: r.words || null, decided_request: r.decided_request || null } : {}) });

export const latest = stage => shape(one('SELECT * FROM brand_stages WHERE brand_id = ? AND stage = ? ORDER BY version DESC LIMIT 1', B(), stageOf(stage)));
export const approved = stage => shape(one(`SELECT * FROM brand_stages WHERE brand_id = ? AND stage = ? AND status = 'approved' ORDER BY version DESC LIMIT 1`, B(), stageOf(stage)));
export const history = stage => all('SELECT * FROM brand_stages WHERE brand_id = ? AND stage = ? ORDER BY version DESC', B(), stageOf(stage)).map(shape);
// A skipped stage (its owner said the brand does not need it) lacks nothing.
export const missing = (stage, body) => (body?.not_needed === true ? [] : STAGES[stageOf(stage)].check(body && typeof body === 'object' ? body : {}));
const isSkipped = stage => latest(stage)?.status === 'skipped';

// The stages above this one that are not approved (or skipped) yet: a warning, never a block.
const before = stage => ORDER.slice(0, STAGES[stage].n - 1).filter(s => !approved(s) && !isSkipped(s)).map(s => STAGES[s].label);

// A new version, proposed. body is the stage's own shape (STAGES[stage].shape); notes are the ADC note ids it used;
// cost_usd, what the chat paid to make it, is counted in the brand's spend (addCost below).
export function save(stage, { summary = '', body = {}, sources = [], notes = [], cost_usd = null } = {}, userId = null, { author = 'chat', vetto = null } = {}) {
  const k = stageOf(stage);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('body must be an object in the stage\'s shape.');
  const text = JSON.stringify(body);
  if (text.length > 200000) throw new Error('body is too long (200 KB at most).');
  if (cost_usd !== null && cost_usd !== undefined && !num(Number(cost_usd))) throw new Error('cost_usd must be a number of 0 or more.');
  const v = (one('SELECT MAX(version) AS v FROM brand_stages WHERE brand_id = ? AND stage = ?', B(), k)?.v || 0) + 1;
  run(`INSERT INTO brand_stages (brand_id, stage, version, summary, body, sources, notes, cost_usd, made_by, author, vetto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    B(), k, v, String(summary || '').slice(0, 2000), text, JSON.stringify(arr(sources).slice(0, 200)), JSON.stringify(arr(notes).map(String).slice(0, 50)),
    cost_usd === null || cost_usd === undefined ? null : Number(cost_usd), userId, author === 'vetto' ? 'vetto' : 'chat', JSON.stringify(vetto || {}));
  // what making this version cost in the chat (searches, a paid scan) goes to the brand's spend like any other cost
  if (author !== 'vetto' && Number(cost_usd) > 0) addCost({ what: `${STAGES[k].label} v${v}`, provider: 'chat', usd: Number(cost_usd), stage: k }, userId);
  return { saved: latest(k), missing: missing(k, body), not_approved_above: before(k) };
}

// The team's word on the latest version: approved, or vetoed with the reason (it goes to the taste log, so the next
// version and the next brand start from it); or skipped, when the brand's owner says the brand does not need the stage.
// A yes to a version Vetto wrote names that version: the person must have seen it (phase 3, PR F).
export const SAID_IN = ['page', 'chat', 'api'];
export const VERDICTS = ['approved', 'vetoed', 'skipped'];
export function decide(stage, { verdict, reason = '', version = null, said_in = null, words = null, request = null, role = null } = {}, userId = null) {
  const k = stageOf(stage);
  if (!VERDICTS.includes(verdict)) throw new Error('verdict: approved, vetoed or skipped.');
  const why = String(reason || '').trim().slice(0, 500);
  const where = SAID_IN.includes(said_in) ? said_in : null;
  const quoted = String(words ?? '').trim().slice(0, 500) || why || null;
  if (verdict === 'skipped') return skip(k, { why, where, quoted, request, role }, userId);
  const row = version ? one('SELECT * FROM brand_stages WHERE brand_id = ? AND stage = ? AND version = ?', B(), k, Number(version))
    : one('SELECT * FROM brand_stages WHERE brand_id = ? AND stage = ? ORDER BY version DESC LIMIT 1', B(), k);
  if (!row) throw Object.assign(new Error(`Nothing saved for ${STAGES[k].label} yet.`), { status: 404 });
  if (row.status === 'skipped') throw Object.assign(new Error(`${STAGES[k].label} is marked not needed. Save a version to work on it again.`), { status: 409 });
  if (verdict === 'approved' && !version && row.author === 'vetto') {
    throw Object.assign(new Error(`${STAGES[k].label} v${row.version} was written by Vetto. A yes names the version the person saw: send version ${row.version} after they have read it.`), { status: 409 });
  }
  if (verdict === 'vetoed' && !why) throw new Error('A veto says why: give the reason in the person\'s words.');
  run(`UPDATE brand_stages SET status = ?, reason = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP, said_in = ?, words = ?, decided_request = ? WHERE id = ? AND brand_id = ?`,
    verdict, why, userId, where, quoted, request ? String(request).slice(0, 64) : null, row.id, B());
  // the taste log keeps the yes or the no with its reason, and writes it to the learning ledger
  taste.record({ kind: 'brand_stage', refId: row.id, verdict: verdict === 'approved' ? 'yes' : 'no', reason: why, userId, what: `${STAGES[k].label} v${row.version}`,
    about: 'stage', words: quoted, said_in: where, request });
  const missingNow = missing(k, parse(row.body, {}));
  // an approved Goals stage becomes the brand's goals (lib/goals.js): its primary goal is the main one
  const made = verdict === 'approved' && k === 'goals' ? goals.fromStage(parse(row.body, {}), { version: row.version, userId }) : null;
  // an approved Look, Profile or Content stage changes what Vetto does next (lib/stage-handoff.js)
  const handed = verdict === 'approved' ? handoff.apply(k, parse(row.body, {}), { version: row.version, userId }) : null;
  return { decided: shape(one('SELECT * FROM brand_stages WHERE id = ? AND brand_id = ?', row.id, B())), ...(verdict === 'approved' && missingNow.length ? { approved_with_gaps: missingNow } : {}),
    ...(made ? { goals: made.made, ...(made.skipped.length ? { goals_skipped: made.skipped } : {}) } : {}),
    ...(handed ? { handed_off: handed } : {}) };
}

// The owner says the brand does not need this stage: a new version, skipped, with why. Saving a version later brings the
// stage back; the skipped one stays in the history.
const SKIPPERS = ['owner', 'staff'];
function skip(k, { why, where, quoted, request, role }, userId) {
  if (!SKIPPERS.includes(role)) throw Object.assign(new Error('Only the brand\'s owner marks a stage as not needed.'), { status: 403 });
  if (!why) throw new Error('Say why the brand does not need this stage, in the owner\'s words.');
  const v = (one('SELECT MAX(version) AS v FROM brand_stages WHERE brand_id = ? AND stage = ?', B(), k)?.v || 0) + 1;
  const id = Number(run(`INSERT INTO brand_stages (brand_id, stage, version, summary, body, status, reason, made_by, decided_by, decided_at, said_in, words, decided_request)
    VALUES (?, ?, ?, ?, ?, 'skipped', ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?)`, B(), k, v, `Not needed: ${why}`.slice(0, 2000), JSON.stringify({ not_needed: true, why }),
    why, userId, userId, where, quoted, request ? String(request).slice(0, 64) : null).lastInsertRowid);
  decisions.record({ about: 'stage', kind: 'brand_stage', subject: { type: 'brand_stage', id }, what: `${STAGES[k].label} v${v}`, verdict: 'skip',
    reason: why, words: quoted, said_in: where, request, userId, origin: `brand_stages:${id}` });
  return { decided: shape(one('SELECT * FROM brand_stages WHERE id = ? AND brand_id = ?', id, B())) };
}

// Vetto's method for a stage: what to ask the person, the rules a version is checked against, the shape to save, the
// approved stages before it (the chat builds on them), what the team said no to before, the ADC notes for the step, and
// the brand's almanac cards for it (lib/almanac.js): what Vetto already knows, read before anything is asked.
export function method(stage) {
  const k = stageOf(stage);
  const s = STAGES[k];
  let notes = [];
  try {
    const seen = new Set();
    for (const step of s.kb) for (const n of knowledge.forStep(step, { limit: 6 })) if (!seen.has(n.id)) { seen.add(n.id); notes.push(n); }
  } catch { notes = []; }
  return {
    stage: k, n: s.n, label: s.label, asks: s.asks, rules: s.rules, shape: s.shape,
    builds_on: ORDER.slice(0, s.n - 1).map(x => ({ stage: x, approved: approved(x) })).filter(x => x.approved)
      .map(x => ({ stage: x.stage, version: x.approved.version, summary: x.approved.summary, body: x.approved.body })),
    said_no_before: taste.lines({ limit: 8, verdict: 'no' }),
    notes: notes.slice(0, 12).map(n => ({ id: n.id, title: n.title, idea: n.idea || '' })),
    notes_rule: 'Use the notes that fit, and list their ids in notes when you save; a recommendation that rests on a note names it.',
    almanac: (() => { try { return almanac.forStage(k); } catch { return []; } })(),
    almanac_rule: 'Read the almanac first: what it answers is not asked again. Ask the person only what it does not hold, and cite a card by its id when you use it.',
  };
}

// What the owner said in the onboarding, and what the brand scan found: what Vetto reads before it proposes.
const setting = key => one('SELECT value FROM brand_settings WHERE brand_id = ? AND key = ?', B(), key)?.value ?? null;
export const onboarding = () => ({ answers: parse(setting('answers'), {}) || {}, understood: parse(setting('understood'), []) || [], found: parse(setting('found'), null), website: setting('link') || null });
function scanSaid() {
  const s = scans.latest(B());
  if (!s || s.status !== 'done') return null;
  const f = scans.found(s);
  return { verdict: f.verdict, lines: f.lines.map(l => ({ label: l.label, text: l.text })), unseen: f.unseenText };
}

// Vetto's own proposal for a stage (lib/prompts/stage.js): it reads the method, the stages before, the onboarding, the
// scan, the last veto, and what the chat brought (material), and saves a new version as Vetto's, with its
// recommendations, insights and questions. The Claude call is counted in the brand's spend like every other.
export const canRecommend = () => writer.canWrite();
// The language the brand speaks (its kit's market): Vetto writes the stage in it, for the team that reads it. A brand
// with no language yet gets English.
function brandLanguage() {
  try { const tag = getBrandContext(B()).market?.language; return tag ? languageName(tag) : 'English'; } catch { return 'English'; }
}

export async function recommend(stage, { ask = '', material = '' } = {}, userId = null) {
  const k = stageOf(stage);
  if (!writer.canWrite()) throw Object.assign(new Error('Vetto has no Claude key here, so it cannot write a proposal.'), { status: 503 });
  const brand = one('SELECT name FROM brands WHERE id = ?', B()) || { name: 'the brand' };
  const out = await writer.write({ brand, language: brandLanguage(), goal: goals.sentence(), method: method(k), onboarding: onboarding(), scan: scanSaid(), latest: latest(k),
    material: typeof material === 'string' ? material : JSON.stringify(material ?? ''), ask: String(ask || '') });
  const vetto = { recommendations: out.recommendations, insights: out.insights, questions: out.questions, model: out.model || null, asked: String(ask || '').slice(0, 500) };
  const saved = save(k, { summary: out.summary, body: out.body, notes: out.notes, cost_usd: out.cost_usd ?? null }, userId, { author: 'vetto', vetto });
  return { ...saved, vetto };
}

// A paid batch's money: what was planned, and what its arm spent so far (the arm's link code is the batch's code).
function batchMoney(b) {
  const out = { name: b?.name || null, mode: b?.mode || null, budget_usd: num(b?.budget_usd) ? b.budget_usd : null, code: b?.code || null, spent_usd: null, roas: null };
  if (!b?.code) return out;
  const a = ex.armByCode(String(b.code));
  if (!a) return { ...out, arm: 'no arm with this code yet' };
  const arm = ex.report(a.experiment_id)?.rounds?.flatMap(r => r.arms).find(x => x.id === a.id);
  return arm ? { ...out, spent_usd: arm.t.spend, outcomes: arm.t.outcomes, revenue: arm.t.revenue, roas: arm.t.roas } : out;
}

// The whole file: each stage's state and what it lacks, the next stage to work on, the content money, the month's spend.
export function overview() {
  const stages = ORDER.map(k => {
    const l = latest(k);
    const a = approved(k);
    return { stage: k, n: STAGES[k].n, label: STAGES[k].label, status: l ? l.status : 'empty', version: l?.version ?? null,
      approved_version: a?.version ?? null, summary: l?.summary || null, missing: l ? missing(k, l.body) : ['nothing saved yet'], updated_at: l?.decided_at || l?.created_at || null,
      ...(l?.status === 'skipped' ? { skipped_why: l.reason || null } : {}) };
  });
  const next = stages.find(s => s.status !== 'approved' && s.status !== 'skipped') || null;
  const content = approved('content') || latest('content');
  const batches = arr(content?.body?.batches).map(batchMoney);
  const s = spend.status();
  return {
    stages, next: next ? { stage: next.stage, label: next.label, status: next.status } : null,
    content_money: { planned_usd: batches.reduce((t, b) => t + (b.budget_usd || 0), 0), spent_usd: batches.reduce((t, b) => t + (b.spent_usd || 0), 0), batches },
    spend_this_month: { total_usd: Math.round(s.month.total * 100) / 100, cap_usd: s.limits.cap, level: s.level,
      parts: Object.fromEntries(Object.entries(s.month.parts).map(([k, v]) => [k, Math.round(v * 100) / 100])), from_the_chat_usd: Math.round(outsideMonth() * 100) / 100 },
  };
}

// ---------------------------------------------------------------- money the chat spends
const outsideMonth = () => {
  const [when, at] = spend.inMonth('created_at');
  return one(`SELECT COALESCE(SUM(usd), 0) AS usd FROM outside_costs WHERE brand_id = ? AND ${when}`, B(), ...at).usd;
};
// Before a paid call: does the brand's cap allow it? { allowed, after_usd, cap_usd } or { allowed: false, why }.
// kind 'ads' asks the brand's ads cap (spend.guardAds; no ads cap: allowed, cap_usd null); anything else, generation,
// asks the monthly cap (spend.guard, as media). The same two checks the engine's own paid work asks.
export function canSpend(usd, kind = 'generation') {
  const n = Number(usd);
  if (!num(n)) throw new Error('usd must be a number of 0 or more.');
  if (kind !== 'generation' && kind !== 'ads') throw new Error('kind is generation or ads.');
  const r2 = x => Math.round(x * 100) / 100;
  try {
    if (kind === 'ads') { spend.guardAds(n, B()); return { allowed: true, kind, after_usd: r2(spend.adsMonth(B()).total + n), cap_usd: spend.adsCap(B()) }; }
    spend.guard('media', n, B()); return { allowed: true, kind, after_usd: r2(spend.brandMonth(B()).total + n), cap_usd: spend.limits(B()).cap };
  } catch (e) { if (e.name === 'SpendCapError') return { allowed: false, kind, why: e.message }; throw e; }
}
// The price of a paid call from the model router (lib/router.js), so the chat quotes what the platform would: a task
// kind and what sets its price (count, seconds, characters, input), and the model when the person picked one the task
// offers. { usd, model, label, confirmed, why, offer } or a 400 for a task or model the router does not have.
export function estimate({ task, model = null, count, seconds, characters, input } = {}) {
  const bad = m => Object.assign(new Error(m), { status: 400 });
  if (!router.placed(task)) throw bad(`task: one of ${router.KINDS.join(', ')}.`);
  const opts = { count: count ?? 1, seconds: seconds ?? 0, characters: characters ?? 0, ...(input ? { input } : {}) };
  const offer = router.offer(task, opts);
  const m = model ? offer.find(x => x.model === model || x.short === model) : offer[0];
  if (!m) throw bad(`model: one of ${offer.map(x => x.model).join(', ')} for ${task}.`);
  if (m.usd === null) throw bad(`No price for ${task} without its token counts: give usd instead.`);
  return { usd: m.usd, model: m.model, label: m.label, confirmed: m.confirmed, why: m.why, offer: offer.map(({ model: id, label, usd, confirmed, why, best }) => ({ model: id, label, usd, confirmed, why, best })) };
}
// After a paid call made from the chat: what it was, who was paid, how much.
export function addCost({ what, provider = '', usd, stage = null, model = null, task = null } = {}, userId = null) {
  const n = Number(usd);
  if (!str(what)) throw new Error('what: say what was paid for.');
  if (!num(n)) throw new Error('usd must be a number of 0 or more.');
  const st = stage ? stageOf(stage) : null;
  if (task && !router.placed(task)) throw new Error(`task: one of ${router.KINDS.join(', ')}.`);
  const m = model ? String(model).slice(0, 80) : null, t = task ? router.kindOf(task) : null;
  const id = Number(run('INSERT INTO outside_costs (brand_id, what, provider, usd, stage, made_by, model, task) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    B(), String(what).slice(0, 200), String(provider || '').slice(0, 60), Math.round(n * 10000) / 10000, st, userId, m, t).lastInsertRowid);
  ledger.record({ userId }, { kind: 'cost', action: 'outside', subject: { type: 'outside_cost', id }, payload: { what: String(what).slice(0, 200), provider, usd: n, stage: st, ...(m ? { model: m } : {}), ...(t ? { task: t } : {}) } });
  return { id, month_usd: Math.round(spend.brandMonth(B()).total * 100) / 100 };
}
// The brand's costs, newest first: what the chat paid for (outside_costs, source "chat") and the talk's own thinking, each
// turn Vetto reasoned with Claude (generations, task "talk", source "talk": text, counted in the month's text part). A
// talk turn is listed like any other cost (round 1 of the phase 6 test set: it showed only in parts.text).
export const TALK_COST_WHAT = 'Vetto thinking in the chat (one talk turn)';
export function costs(limit = 50) {
  const n = Math.min(200, Number(limit) || 50);
  return all(`SELECT * FROM (
      SELECT id, ? AS what, COALESCE(model, '') AS provider, cost_usd AS usd, NULL AS stage, created_at, 'talk' AS source, model, 'text.talk' AS task FROM generations
        WHERE brand_id = ? AND task = 'talk' AND cost_usd IS NOT NULL
      UNION ALL
      SELECT id, what, provider, usd, stage, created_at, 'chat' AS source, model, task FROM outside_costs WHERE brand_id = ?)
    ORDER BY created_at DESC, id DESC LIMIT ?`, TALK_COST_WHAT, B(), B(), n);
}
