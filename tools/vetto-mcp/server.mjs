#!/usr/bin/env node
// Vetto as MCP tools for Claude (25 Nov 2026): the brand API (engine/routes/api.js) over stdio, no dependencies.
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
];

// ---------------------------------------------------------------- JSON-RPC over stdio, one message per line
const send = m => process.stdout.write(`${JSON.stringify(m)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function handle(m) {
  if (m.id === undefined) return;   // a notification (initialized, cancelled): nothing to answer
  if (m.method === 'initialize') {
    return reply(m.id, { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} },
      serverInfo: { name: 'vetto', version: '0.1.0' },
      instructions: 'Vetto holds the brands, tracked links, experiments and their numbers. Write every number into Vetto with these tools; read the one number with vetto_scoreboard. Nothing here spends money.' });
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
