#!/usr/bin/env node
// Vetto as MCP tools for Claude (25 Nov 2026; the test file, money and the scan on 26 Nov): the brand API
// (engine/routes/api.js) over stdio, no dependencies.
// Claude makes the tracked links, starts the experiments and their arms, writes each evening's numbers and reads the one
// number (ROAS) for every test, all into Vetto, while the team works in a Claude chat.
//
// Setup (README.md next to this file):
//   VETTO_URL   https://staging.vetto.world (default) or https://vetto.world
//   VETTO_KEYS  one key per brand, "slug=key,slug=key" (Signal → Experiments → Claude's key, in each brand)
//   CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET  optional: a Cloudflare Access service token, when /api/v1/* is not
//               a public path of the Access application
// Keys never go into a tool's answer or an error.
import readline from 'node:readline';

const BASE = (process.env.VETTO_URL || 'https://staging.vetto.world').replace(/\/+$/, '');
const KEYS = Object.fromEntries(String(process.env.VETTO_KEYS || process.env.VETTO_KEY && `default=${process.env.VETTO_KEY}` || '')
  .split(',').map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf('='); return [s.slice(0, i).trim(), s.slice(i + 1).trim()]; })
  .filter(([k, v]) => k && v));
const SLUGS = Object.keys(KEYS);

async function call(brand, method, path, body) {
  const slug = brand || (SLUGS.length === 1 ? SLUGS[0] : null);
  if (!slug) throw new Error(`Name the brand: one of ${SLUGS.join(', ') || '(no key set: add VETTO_KEYS)'}.`);
  const key = KEYS[slug];
  if (!key) throw new Error(`No key for "${slug}". Brands with a key: ${SLUGS.join(', ') || 'none'}.`);
  const headers = { authorization: `Bearer ${key}`, accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (process.env.CF_ACCESS_CLIENT_ID) Object.assign(headers, { 'cf-access-client-id': process.env.CF_ACCESS_CLIENT_ID, 'cf-access-client-secret': process.env.CF_ACCESS_CLIENT_SECRET || '' });
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  if (res.status >= 300 && res.status < 400) throw new Error(`Vetto sent a redirect (${res.status}): Cloudflare Access is asking for a sign-in. Make /api/v1/* a public path, or set CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET.`);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`Vetto answered ${res.status} with no JSON (${text.slice(0, 120).replace(/\s+/g, ' ')}).`); }
  if (!res.ok || data.ok === false) throw new Error(data.error || `Vetto answered ${res.status}.`);
  return { slug, ...data };
}

const brandProp = { brand: { type: 'string', description: 'The brand slug, as in VETTO_KEYS. Optional when only one brand has a key.' } };
const num = d => ({ type: ['number', 'null'], description: d });
const STAGE = { type: 'string', enum: ["research", "profile", "goals", "channels", "sale", "look", "system", "content"], description: 'The stage of the test file' };
const TOOLS = [
  { name: 'vetto_brands', description: 'The brands Claude has a key for: name, money, your role, whether tracked links are on, and the A/B rule.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => Promise.all(SLUGS.map(s => call(s, 'GET', '/brand').then(({ ok, ...d }) => d).catch(e => ({ slug: s, error: e.message })))) },
  { name: 'vetto_scoreboard', description: 'The one number for every experiment of every brand: ROAS (revenue ÷ ad spend) in total, this week and last week, spend, revenue, and the A/B call of each round. This is the report to Floris.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => Promise.all(SLUGS.map(s => call(s, 'GET', '/experiments').then(d => d.experiments.map(e => ({ brand: s, experiment: e.name, id: e.id, status: e.status,
      roas: e.totals.roas, spend: e.totals.spend, revenue: e.totals.revenue, outcomes: e.totals.outcomes, clicks_per_dollar: e.totals.clicks_per_dollar,
      this_week: { roas: e.this_week.roas, spend: e.this_week.spend, revenue: e.this_week.revenue }, last_week: { roas: e.last_week.roas, spend: e.last_week.spend, revenue: e.last_week.revenue },
      rounds: e.rounds.map(r => ({ round: r.round, verdict: r.call.verdict, why: r.call.why })) }))).catch(e => [{ brand: s, error: e.message }]))).then(x => x.flat()) },
  { name: 'vetto_experiments', description: 'Every experiment of a brand in full: arms with their link codes, per-day numbers, totals, rounds and the A/B call, weeks.',
    inputSchema: { type: 'object', properties: { ...brandProp } }, run: a => call(a.brand, 'GET', '/experiments') },
  { name: 'vetto_start_experiment', description: 'Start an experiment in a brand: what counts as revenue (outcome) and what one is worth (value_each, in the brand money).',
    inputSchema: { type: 'object', required: ['name'], properties: { ...brandProp, name: { type: 'string' }, question: { type: 'string', description: 'The research question' },
      outcome: { type: 'string', description: 'What counts, e.g. "Buy with an email", "Sale", "Start Plus tap"' }, value_each: num('Worth of one outcome') } },
    run: ({ brand, ...b }) => call(brand, 'POST', '/experiments', b) },
  { name: 'vetto_update_experiment', description: 'Change an experiment: name, question, outcome, value_each, status (running, paused, stopped).',
    inputSchema: { type: 'object', required: ['id'], properties: { ...brandProp, id: { type: 'integer' }, name: { type: 'string' }, question: { type: 'string' }, outcome: { type: 'string' },
      value_each: num('Worth of one outcome'), status: { type: 'string', enum: ['running', 'paused', 'stopped'] } } },
    run: ({ brand, id, ...b }) => call(brand, 'POST', `/experiments/${Number(id)}`, b) },
  { name: 'vetto_add_arm', description: 'Add an arm (A, B…) to a round of an experiment, with its own tracked link code (made if new). kind "ad" is in the A/B, "organic" counts revenue only. Put the returned url in the ad or post.',
    inputSchema: { type: 'object', required: ['experiment_id', 'label', 'code'], properties: { ...brandProp, experiment_id: { type: 'integer' }, label: { type: 'string' },
      round: { type: 'integer' }, kind: { type: 'string', enum: ['ad', 'organic'] }, code: { type: 'string', description: 'Lower-case letters, digits, _ (max 30), e.g. hr_r1_a' },
      target: { type: 'string', description: 'Where the link sends (https), for a new code; empty = the brand default' } } },
    run: ({ brand, experiment_id, ...b }) => call(brand, 'POST', `/experiments/${Number(experiment_id)}/arms`, b) },
  { name: 'vetto_stop_arm', description: 'Stop an arm (the loser of a round). Its days stay.',
    inputSchema: { type: 'object', required: ['arm_id'], properties: { ...brandProp, arm_id: { type: 'integer' } } },
    run: ({ brand, arm_id }) => call(brand, 'POST', `/arms/${Number(arm_id)}/stop`, {}) },
  { name: 'vetto_save_day', description: "Write one arm's numbers for one day (the arm by id or by its link code). Spend and impressions from the ads report, outcomes and revenue from the shop, partner or app. Clicks only to replace Vetto's own link taps. A field left out keeps what was there; null is unknown.",
    inputSchema: { type: 'object', properties: { ...brandProp, arm: { type: 'integer' }, code: { type: 'string' }, day: { type: 'string', description: 'YYYY-MM-DD, default today' },
      spend: num('Ad spend that day'), impressions: num('Impressions'), clicks: num('Only to replace the link taps'), outcomes: num('Outcomes that day'), revenue: num('Revenue that day; empty = outcomes × value_each') } },
    run: ({ brand, ...b }) => call(brand, 'POST', '/days', b) },
  { name: 'vetto_links', description: 'The tracked links of a brand with their taps (people only).',
    inputSchema: { type: 'object', properties: { ...brandProp } }, run: a => call(a.brand, 'GET', '/links') },
  { name: 'vetto_make_link', description: 'Make a tracked link /go/<code> in a brand: kind bio, ad or other; target = where it sends (https).',
    inputSchema: { type: 'object', required: ['code'], properties: { ...brandProp, code: { type: 'string' }, label: { type: 'string' }, kind: { type: 'string', enum: ['bio', 'ad', 'other'] }, target: { type: 'string' } } },
    run: ({ brand, ...b }) => call(brand, 'POST', '/links', b) },

  // ---------------------------------------------------------------- the test file: eight stages, research to content
  { name: 'vetto_test_file', description: 'Where a brand\'s test stands: each of the eight stages (research, profile, goals, channels, sale, look, system, content) with its state (empty, proposed, approved, vetoed) and what it still lacks, the next stage to work on, the content money (planned budget against what each batch\'s arm spent) and this month\'s spend against the cap. Start every session here.',
    inputSchema: { type: 'object', properties: { ...brandProp } }, run: a => call(a.brand, 'GET', '/stages') },
  { name: 'vetto_method', description: 'Vetto\'s method for one stage, to follow before doing it: what to ask the person, the rules the work is checked against, the shape to save, the approved stages it builds on, what the team said no to before, and the ADC notes for the step. Recommendations rest on this, not on general knowledge.',
    inputSchema: { type: 'object', required: ['stage'], properties: { ...brandProp, stage: STAGE } }, run: ({ brand, stage }) => call(brand, 'GET', `/stages/${stage}/method`) },
  { name: 'vetto_stage', description: 'One stage in full: the latest version, the approved one, what it lacks, the history with the reasons of every veto.',
    inputSchema: { type: 'object', required: ['stage'], properties: { ...brandProp, stage: STAGE } }, run: ({ brand, stage }) => call(brand, 'GET', `/stages/${stage}`) },
  { name: 'vetto_save_stage', description: 'Save a new version of a stage, as a proposal for the team. body follows the stage\'s shape (vetto_method); sources are the links and scan ids it rests on; notes are the ADC note ids used; cost_usd is what making it cost in the chat (counted in the brand\'s spend). Vetto answers with what is still missing.',
    inputSchema: { type: 'object', required: ['stage', 'summary', 'body'], properties: { ...brandProp, stage: STAGE, summary: { type: 'string', description: 'Two or three plain lines for the team' },
      body: { type: 'object' }, sources: { type: 'array', items: { type: 'string' } }, notes: { type: 'array', items: { type: 'string' } }, cost_usd: num('What the chat paid to make it') } },
    run: ({ brand, stage, ...b }) => call(brand, 'POST', `/stages/${stage}`, b) },
  { name: 'vetto_decide', description: 'Record the person\'s word on a stage: approved, or vetoed with the reason in their own words. Only when the person said it in the chat; never decide for them.',
    inputSchema: { type: 'object', required: ['stage', 'verdict'], properties: { ...brandProp, stage: STAGE, verdict: { type: 'string', enum: ['approved', 'vetoed'] },
      reason: { type: 'string', description: 'Required for a veto: why, in the person\'s words' }, version: { type: 'integer', description: 'Optional: a version other than the latest' } } },
    run: ({ brand, stage, ...b }) => call(brand, 'POST', `/stages/${stage}/decide`, b) },

  { name: 'vetto_insights', description: 'What Vetto sees in its own data, worst first, free: A/B calls (a loser to stop), arms spending with nothing back, missing evening numbers, ROAS week on week, the next stage and its gap, money planned before the sale is checked, a veto to answer, batches over budget or idle, the scan\'s verdict, the cap, what the team keeps saying no to. Each with its numbers, what to do and the tool. Call it at the start of every conversation about a brand and say them to the person as Vetto\'s, before anything else.',
    inputSchema: { type: 'object', properties: { ...brandProp, about: { type: 'string', enum: ['experiments', 'stages', 'content', 'scan', 'spend', 'taste'] } } },
    run: ({ brand, about }) => call(brand, 'GET', `/insights${about ? `?about=${about}` : ''}`) },
  { name: 'vetto_recommend', description: 'Vetto writes a stage itself, with its own brain: from the stage\'s method, the approved stages before it, the onboarding answers, the brand scan, the last veto, what the team said no to, the ADC notes, and the material the chat brings (searches, competitor ads, the person\'s words). It saves a new version as Vetto\'s, with its recommendations (each with why and what it rests on), insights and questions. One Claude call in Vetto (a few cents), counted under the brand\'s cap. Use it for Vetto\'s view; present its words as Vetto\'s, then ask the person.',
    inputSchema: { type: 'object', required: ['stage'], properties: { ...brandProp, stage: STAGE, ask: { type: 'string', description: 'The person\'s question or wish, in their words' },
      material: { type: 'string', description: 'What the chat found for this stage: findings with sources, competitor ads, notes. Up to ~40,000 characters.' } } },
    run: ({ brand, stage, ...b }) => call(brand, 'POST', `/stages/${stage}/recommend`, b) },

  // ---------------------------------------------------------------- money
  { name: 'vetto_spend', description: 'This month\'s spend of a brand against its cap, by part (text, media, trend data, what the chat paid), and the chat\'s costs.',
    inputSchema: { type: 'object', properties: { ...brandProp } }, run: a => call(a.brand, 'GET', '/spend') },
  { name: 'vetto_spend_check', description: 'Before any paid call (a picture, a clip, a paid scan, data): does the brand\'s cap allow this much? Then show the estimate to the person and wait for a yes.',
    inputSchema: { type: 'object', required: ['usd'], properties: { ...brandProp, usd: { type: 'number' } } }, run: ({ brand, usd }) => call(brand, 'POST', '/spend/check', { usd }) },
  { name: 'vetto_cost', description: 'After a paid call made from the chat: write what it was, who was paid and how much, so Vetto counts it under the brand\'s cap.',
    inputSchema: { type: 'object', required: ['what', 'usd'], properties: { ...brandProp, what: { type: 'string' }, provider: { type: 'string', description: 'e.g. cloudflare, replicate, treg' }, usd: { type: 'number' }, stage: STAGE } },
    run: ({ brand, ...b }) => call(brand, 'POST', '/costs', b) },

  // ---------------------------------------------------------------- the brand scan
  { name: 'vetto_scan_start', description: 'Start Vetto\'s brand scan (website, pixels, SEO, app stores, ad libraries, socials, founders) in the background. link defaults to the onboarding website; name is what the brand goes by. paid: true reads ads and social numbers (about $0.10, the owner only): ask the person first.',
    inputSchema: { type: 'object', properties: { ...brandProp, link: { type: 'string' }, name: { type: 'string' }, handles: { type: 'object', description: 'e.g. { "tiktok": "name", "instagram": "name" }' }, paid: { type: 'boolean' } } },
    run: ({ brand, ...b }) => call(brand, 'POST', '/scan', b) },
  { name: 'vetto_scan', description: 'The latest brand scan and what it found (or one scan by id, with all its evidence). A running scan says so: ask again in a minute.',
    inputSchema: { type: 'object', properties: { ...brandProp, id: { type: 'integer' } } }, run: ({ brand, id }) => call(brand, 'GET', id ? `/scan/${Number(id)}` : '/scan') },
  { name: 'vetto_scan_mark', description: 'The person\'s yes or veto on one finding of a scan (a channel, a post or ad by its url, a founder by name). Then vetto_scan_update.',
    inputSchema: { type: 'object', required: ['id', 'kind', 'key', 'mark'], properties: { ...brandProp, id: { type: 'integer' }, kind: { type: 'string', enum: ['channel', 'item', 'founder'] },
      key: { type: 'string' }, mark: { type: 'string', enum: ['yes', 'veto', ''] }, label: { type: 'string' } } },
    run: ({ brand, id, ...b }) => call(brand, 'POST', `/scan/${Number(id)}/mark`, b) },
  { name: 'vetto_scan_update', description: 'Vetto writes what the scan found again, without what was vetoed.',
    inputSchema: { type: 'object', required: ['id'], properties: { ...brandProp, id: { type: 'integer' } } }, run: ({ brand, id }) => call(brand, 'POST', `/scan/${Number(id)}/update`, {}) },
];

// ---------------------------------------------------------------- JSON-RPC over stdio, one message per line
const send = m => process.stdout.write(`${JSON.stringify(m)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function handle(m) {
  if (m.id === undefined) return;   // a notification (initialized, cancelled): nothing to answer
  if (m.method === 'initialize') {
    return reply(m.id, { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} },
      serverInfo: { name: 'vetto', version: '0.3.0' },
      instructions: 'Vetto holds the brands, their test file (eight stages from research to content), the tracked links, experiments and their numbers, and counts the money. Vetto speaks in the chat: open every conversation about a brand with vetto_insights and say them as Vetto\'s ("Vetto: …"); after every write, pass on the vetto_says in its answer; for Vetto\'s own view of a stage use vetto_recommend. Then vetto_test_file; before working a stage read vetto_method and follow its asks and rules; save every result with vetto_save_stage; record the person\'s yes or veto with vetto_decide (only their own words). Before a paid call: vetto_spend_check, the estimate, a yes; after it: vetto_cost. Write every number into Vetto; read the one number with vetto_scoreboard.' });
  }
  if (m.method === 'ping') return reply(m.id, {});
  if (m.method === 'tools/list') return reply(m.id, { tools: TOOLS.map(({ run, ...t }) => t) });
  if (m.method === 'tools/call') {
    const tool = TOOLS.find(t => t.name === m.params?.name);
    if (!tool) return fail(m.id, -32602, `No tool ${m.params?.name}.`);
    try {
      const out = await tool.run(m.params?.arguments || {});
      return reply(m.id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
    } catch (e) {
      return reply(m.id, { content: [{ type: 'text', text: e.message }], isError: true });
    }
  }
  return fail(m.id, -32601, `No method ${m.method}.`);
}

readline.createInterface({ input: process.stdin }).on('line', line => {
  if (!line.trim()) return;
  let m;
  try { m = JSON.parse(line); } catch { return fail(null, -32700, 'Not JSON.'); }
  handle(m).catch(e => fail(m.id ?? null, -32603, e.message));
});
