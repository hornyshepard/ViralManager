// The parity list (VETTO.md section 11 and phase 2): every platform action that changes something, whether the MCP can
// do the same, and under which name. Read from the code, never typed by hand: the routes in routes/*.js, the /api/v1
// routes in routes/api.js, the MCP tools in tools/vetto-mcp/server.mjs, the shared names in lib/parity.js.
//   npm run parity            writes ../system/PARITY.md
//   npm run parity -- --check exits 1 when the file is not what the code says (for a check before a PR)
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS } from '../lib/parity.js';

const ENGINE = path.resolve(import.meta.dirname, '..');
const OUT = path.resolve(ENGINE, '..', 'system', 'PARITY.md');
const MCP = path.resolve(ENGINE, '..', 'tools', 'vetto-mcp', 'server.mjs');

// Routes that are not brand actions: signing in, the design demo, visitors' public pages, UI state, OAuth returns.
const NOT_ACTIONS = [/^POST \/(login|logout|signup|password|account\/password)/, /^POST \/api\/v1\/signup\//, /^POST \/admin\/(login|password)/,
  /^POST \/vetto\/(demo|design)/, /^POST \/p\/:token\//, /^POST \/d\/:slug/, /^PUT \/(dashboards|onboarding)\/(layout|state)/];
// Old flows kept working until the phase 6 clean-up: not brought into the MCP.
const LEGACY = [[/^POST \/sprints/, 'sprint tests (off the tabs since 2 Nov)'], [/more-feed/, 'one brand only'], [/^POST \/(batches)(\/|$)(?!api)/, 'board forms without script (the board uses /batches/api)'], [/^POST \/drops/, 'merch fake door']];

function routesIn(file) {
  const src = fs.readFileSync(file, 'utf8');
  const out = [];
  for (const m of src.matchAll(/\b\w+\.(post|put|patch|delete)\(\s*'([^']+)'/g)) out.push(`${m[1].toUpperCase()} ${m[2]}`);
  return out;
}

export function build() {
  const dir = path.join(ENGINE, 'routes');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
  const web = [], api = [];
  for (const f of files) for (const r of routesIn(path.join(dir, f))) {
    if (NOT_ACTIONS.some(x => x.test(r))) continue;
    (r.split(' ')[1].startsWith('/api/v1/') ? api : web).push({ route: r, file: f });
  }
  const tools = [...fs.readFileSync(MCP, 'utf8').matchAll(/name: '((?:vetto|lens)_[a-z_]+)'/g)].map(m => m[1]);
  const named = new Map();
  for (const [action, w, a, tool] of ACTIONS) for (const r of [...w, ...a]) named.set(r, { action, tool, hasWeb: w.length > 0, hasApi: a.length > 0 });

  const rows = web.map(({ route, file }) => {
    const n = named.get(route);
    const legacy = LEGACY.find(([re]) => re.test(route))?.[1] || '';
    return { route, file, action: n?.action || '', tool: n?.tool || '', legacy };
  });
  const covered = rows.filter(r => r.tool).length;
  const legacy = rows.filter(r => r.legacy).length;
  const toolsUsed = new Set(ACTIONS.map(a => a[3]));
  const mcpOnly = ACTIONS.filter(([, w, a, t]) => !w.length && a.length && t);
  const unnamedApi = api.filter(a => !named.has(a.route));

  const lines = [
    '# Parity: the platform and the MCP',
    '',
    '<!-- Written by engine/scripts/parity.js from the code (routes/*.js, routes/api.js, tools/vetto-mcp/server.mjs, lib/parity.js). Do not edit by hand: run `npm run parity --prefix engine`. -->',
    '',
    'VETTO.md section 11: everything that can be done in the platform can be done through the MCP, under the same name. This list says how far that is true today. An action has one name (lib/parity.js); the trace (lib/runs.js, Core → What Vetto did) names every request by it, whichever path it came by.',
    '',
    `- Platform actions that change something: **${rows.length}**`,
    `- Also in the MCP, under one shared action name: **${covered}**`,
    `- Old flows, left out until the phase 6 clean-up: **${legacy}**`,
    `- Still to bring into the MCP: **${rows.length - covered - legacy}**`,
    `- MCP tools that write: **${toolsUsed.size}**; MCP-only actions (no button in the platform yet): **${mcpOnly.length}**`,
    `- MCP tools in all (reads included): **${tools.length}**`,
    '',
    '## Shared actions',
    '',
    '| Action | Platform | API (/api/v1) | MCP tool |',
    '|---|---|---|---|',
    ...ACTIONS.map(([a, w, ap, t]) => `| \`${a}\` | ${w.map(x => `\`${x}\``).join('<br>') || '—'} | ${ap.map(x => `\`${x}\``).join('<br>') || '—'} | ${t ? `\`${t}\`` : '—'} |`),
    '',
    unnamedApi.length ? `API routes with no shared name yet: ${unnamedApi.map(a => `\`${a.route}\``).join(', ')}.` : 'Every API write route has a shared name.',
    '',
    '## Every platform action',
    '',
    '| Route | File | In the MCP | Note |',
    '|---|---|---|---|',
    ...rows.map(r => `| \`${r.route}\` | ${r.file} | ${r.tool ? `\`${r.tool}\` (\`${r.action}\`)` : '—'} | ${r.legacy ? `old: ${r.legacy}` : ''} |`),
    '',
  ];
  return { text: lines.join('\n'), counts: { web: rows.length, covered, legacy, tools: tools.length, mcpOnly: mcpOnly.length } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const { text, counts } = build();
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (now !== text) { console.error('system/PARITY.md is not what the code says: run npm run parity --prefix engine'); process.exit(1); }
    console.log('system/PARITY.md is current.');
  } else {
    fs.writeFileSync(OUT, text);
    console.log(`Wrote system/PARITY.md: ${counts.web} platform actions, ${counts.covered} also in the MCP, ${counts.legacy} old, ${counts.tools} MCP tools.`);
  }
}
