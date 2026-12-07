#!/usr/bin/env node
// The parity list (phase 2, PR C, 7 Dec 2026): every action of the app (POST/PUT/PATCH/DELETE) and whether Claude can do
// it too, through a tool of the Vetto MCP. It only reads the code: the app's routes (engine/routes, engine/server.js),
// the MCP's tools (tools/vetto-mcp/server.mjs) and the pairs of app form ↔ API route that do the same (TWINS in
// engine/lib/step-words.js). It builds nothing: the gaps are for the team to pick from at phase 6.
//
//   node tools/parity.mjs                 the summary
//   node tools/parity.mjs --json <file>   the whole list as JSON
//   node tools/parity.mjs --html <file>   the page for the team, by space and page
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { TWINS, say } = await import(path.join(ROOT, 'engine/lib/step-words.js'));
const { pageSpace } = await import(path.join(ROOT, 'engine/lib/space-pages.js'));

const ACTION = /\b\w+\.(post|put|patch|delete)\(\s*(['`])([^'`]+)\2/g;

// Routes made by a helper (`${path}/:id/…` inside `const helper = (path, …) =>`) take the paths the helper is called with;
// a route under a constant (`${HERE}/invite`) takes the constant's value.
function expand(src, route) {
  const m = route.match(/^\$\{(\w+)\}(.*)$/);
  if (!m) return [route];
  const [, name, rest] = m;
  const konst = src.match(new RegExp(`const ${name} = '([^']+)'`));
  if (konst) return [konst[1] + rest];
  const outs = [];
  for (const h of src.matchAll(new RegExp(`const (\\w+) = \\(${name}\\b`, 'g')))
    for (const c of src.matchAll(new RegExp(`\\b${h[1]}\\('([^']+)'`, 'g'))) outs.push(c[1] + rest);
  return outs.length ? outs : [route];
}

export function appActions(root = ROOT) {
  const dir = path.join(root, 'engine/routes');
  const files = [...fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => path.join(dir, f)), path.join(root, 'engine/server.js')];
  const out = new Map();
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(ACTION)) {
      const method = m[1].toUpperCase();
      for (const route of expand(src, m[3])) {
        if (!route.startsWith('/') || route.startsWith('/api/v1/')) continue; // the API itself is the other side; not a route
        const key = `${method} ${route}`;
        if (!out.has(key)) out.set(key, { method, route, file: path.relative(root, file) });
      }
    }
  }
  return [...out.values()];
}

// A template literal from `start` (the opening backtick), nested ${ … `…` … } included; returns [text, end].
function literal(src, start) {
  let i = start + 1, depth = 0, text = '';
  while (i < src.length) {
    const c = src[i];
    if (depth === 0 && c === '`') return [text, i + 1];
    if (c === '$' && src[i + 1] === '{') { depth++; text += '${'; i += 2; continue; }
    if (c === '}' && depth > 0) { depth--; text += '}'; i++; continue; }
    if (c === '`' && depth > 0) { const [inner, end] = literal(src, i); text += '`' + inner + '`'; i = end; continue; }
    text += c; i++;
  }
  return [text, i];
}
// '/stages/${stage}/decide' → '/stages/:p/decide'; a trailing ${…} that is a query (no '/' before it) goes.
function pattern(p) {
  let out = '', depth = 0;
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '$' && p[i + 1] === '{') { if (depth++ === 0) out += '\u0000'; i++; continue; }
    if (depth) { if (p[i] === '{') depth++; else if (p[i] === '}') depth--; continue; }
    out += p[i];
  }
  return out.split('?')[0].replace(/([^/])\u0000/g, '$1').replace(/\u0000/g, ':p').replace(/\/$/, '') || '/';
}

export function mcpTools(root = ROOT) {
  const src = fs.readFileSync(path.join(root, 'tools/vetto-mcp/server.mjs'), 'utf8');
  const starts = [...src.matchAll(/\bname: '((?:vetto|lens)_\w+)'/g)];
  return starts.map((s, n) => {
    const block = src.slice(s.index, n + 1 < starts.length ? starts[n + 1].index : src.length);
    const calls = [];
    for (const c of block.matchAll(/call\([^,]+, '([A-Z]+)', /g)) {
      // The path argument, a literal or a choice between literals (id ? `/scan/${id}` : '/scan'): every path it can be.
      let i = c.index + c[0].length, depth = 0;
      while (i < block.length) {
        const ch = block[i];
        if (ch === '`') { const [p, end] = literal(block, i); if (p.startsWith('/')) calls.push(`${c[1]} /api/v1${pattern(p)}`); i = end; continue; }
        if (ch === "'") { const end = block.indexOf("'", i + 1); const p = block.slice(i + 1, end); if (p.startsWith('/')) calls.push(`${c[1]} /api/v1${pattern(p)}`); i = end + 1; continue; }
        if (ch === '(') depth++;
        if (ch === ')' || (ch === ',' && depth === 0)) { if (depth-- === 0) break; }
        i++;
      }
    }
    return { tool: s[1], calls: [...new Set(calls)] };
  });
}

const norm = key => key.replace(/:\w+/g, ':p');
const area = route => route.split('/').filter(Boolean)[0] || '/';
// Pages the space map does not list (old internal paths, helpers): their space by their first part.
const AREA_SPACE = { api: 'studio', batch: 'studio', statics: 'studio', lines: 'signal', learning: 'signal', taste: 'core', onboarding: 'hub', logout: 'hub' };
// Signing in, an account's own settings and public pages: a person's own door, not work Claude would do for a brand.
const NOT_FOR_CLAUDE = /^\/(login|logout|join|p|d|account|admin\/users)(\/|$)|^\/onboarding\/(account|understood)$/;
const SPACES = { hub: 'Hub', core: 'Core', lens: 'Lens', studio: 'Studio', signal: 'Signal', stage: 'Stage', atlas: 'Atlas' };

export function parity(root = ROOT) {
  const tools = mcpTools(root);
  const byCall = new Map();
  for (const t of tools) for (const c of t.calls) byCall.set(norm(c), [...(byCall.get(norm(c)) || []), t.tool]);
  const actions = appActions(root).map(a => {
    const key = `${a.method} ${a.route}`, twin = TWINS[key] || null;
    const tools = twin ? byCall.get(norm(twin)) || [] : [];
    return {
      ...a, space: SPACES[pageSpace(a.route.replace(/:\w+/g, 'x')) || AREA_SPACE[area(a.route)]] || 'Other', area: area(a.route), says: say({ method: a.method, action: a.route, status: 'done' }),
      api: twin, tools, claude: tools.length ? 'tool' : twin ? 'api only' : NOT_FOR_CLAUDE.test(a.route) ? 'not for claude' : 'missing',
    };
  }).sort((x, y) => x.space.localeCompare(y.space) || x.area.localeCompare(y.area) || x.route.localeCompare(y.route));
  const twinned = new Set(Object.values(TWINS).map(norm));
  const onlyClaude = tools.filter(t => t.calls.some(c => !c.startsWith('GET ')) && t.calls.every(c => c.startsWith('GET ') || !twinned.has(norm(c))))
    .map(t => ({ tool: t.tool, calls: t.calls }));
  const count = k => actions.filter(a => a.claude === k).length;
  return { made: new Date().toISOString(), totals: { actions: actions.length, tool: count('tool'), api_only: count('api only'), missing: count('missing'), not_for_claude: count('not for claude'), tools: tools.length }, actions, tools, only_claude: onlyClaude };
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function page(p) {
  const t = p.totals;
  const spaces = [...new Set(p.actions.map(a => a.space))];
  const mark = a => a.claude === 'tool' ? `<span class="yes">${a.tools.map(esc).join(', ')}</span>`
    : a.claude === 'api only' ? `<span class="half">doar API, fără unealtă</span>` : a.claude === 'not for claude' ? '<span class="na">nu e pentru Claude (cont, intrare, pagină publică)</span>' : '<span class="no">lipsește</span>';
  const section = s => {
    const rows = p.actions.filter(a => a.space === s);
    const areas = [...new Set(rows.map(a => a.area))];
    const has = rows.filter(a => a.claude === 'tool').length;
    return `<section id="${esc(s.toLowerCase())}"><h2>${esc(s)} <small>${has} din ${rows.length} se pot face din Claude</small></h2>
${areas.map(ar => { const rs = rows.filter(a => a.area === ar); return `<details${rs.some(a => a.claude !== 'missing') ? ' open' : ''}><summary><b>/${esc(ar)}</b> · ${rs.length} ${rs.length === 1 ? 'acțiune' : 'acțiuni'} · ${rs.filter(a => a.claude === 'tool').length} în Claude</summary>
<table><thead><tr><th>Ce face</th><th>Ruta</th><th>Din Claude</th></tr></thead><tbody>
${rs.map(a => `<tr class="${a.claude.replace(/ /g, '-')}"><td>${esc(a.says)}</td><td><code>${esc(a.method)} ${esc(a.route)}</code></td><td>${mark(a)}</td></tr>`).join('\n')}
</tbody></table></details>`; }).join('\n')}</section>`;
  };
  return `<!DOCTYPE html>
<html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Paritate platformă ↔ Claude</title>
<style>
:root{--ink:#1d1b19;--muted:#6f6a64;--line:#e6e1da;--bg:#fbfaf8;--yes:#1f7a4d;--half:#9a6a00;--no:#b0322a}
@media (prefers-color-scheme:dark){:root{--ink:#eeeae4;--muted:#a49d95;--line:#34302c;--bg:#181614;--yes:#6fcf9b;--half:#e3b341;--no:#f08a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif}
main{max-width:1040px;margin:0 auto;padding:40px 24px 80px}h1{font-size:28px;margin:0 0 6px}h2{font-size:20px;margin:40px 0 10px}h2 small{font-weight:400;color:var(--muted);font-size:14px;margin-left:8px}
.lead{color:var(--muted);max-width:720px}.nums{display:flex;gap:28px;flex-wrap:wrap;margin:24px 0}.nums div{min-width:120px}.nums b{display:block;font-size:30px;font-variant-numeric:tabular-nums}.nums span{color:var(--muted);font-size:13px}
nav{display:flex;gap:14px;flex-wrap:wrap;font-size:14px}nav a{color:inherit}
details{border-top:1px solid var(--line);padding:8px 0}summary{cursor:pointer;padding:4px 0}summary b{font-weight:600}
table{width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:14px}th{text-align:left;color:var(--muted);font-weight:500;font-size:12px;padding:4px 8px}td{padding:6px 8px;border-top:1px solid var(--line);vertical-align:top}
td:first-child{width:42%}code{font-size:12px;color:var(--muted);word-break:break-all}.yes{color:var(--yes);font-weight:600}.half{color:var(--half)}.no{color:var(--no)}.na{color:var(--muted)}
ul.claude{padding-left:18px}
</style></head><body><main>
<h1>Ce poate face Claude din ce face platforma</h1>
<p class="lead">Fiecare acțiune din Vetto (un buton, un formular), pe spații și pagini, și dacă o poate face și Claude prin MCP. Lista e citită din cod de <code>tools/parity.mjs</code>, nu scrisă de mână. Uneltele care lipsesc <b>nu se construiesc acum</b>: înghețarea ține până la faza 6. Lista doar arată golurile, iar voi alegeți care contează. Comentați direct pe rânduri.</p>
<div class="nums"><div><b>${t.actions}</b><span>acțiuni în platformă</span></div><div><b class="yes">${t.tool}</b><span>se pot face din Claude</span></div><div><b class="half">${t.api_only}</b><span>au rută API, dar nu și unealtă</span></div><div><b class="no">${t.missing}</b><span>lipsesc din Claude</span></div><div><b>${t.not_for_claude}</b><span>nu sunt pentru Claude</span></div><div><b>${t.tools}</b><span>unelte MCP</span></div></div>
<nav>${spaces.map(s => `<a href="#${esc(s.toLowerCase())}">${esc(s)}</a>`).join('')}<a href="#doar-claude">Doar în Claude</a></nav>
${spaces.map(section).join('\n')}
<section id="doar-claude"><h2>Doar în Claude <small>unelte care schimbă ceva și n-au un buton pereche în platformă</small></h2>
<ul class="claude">${p.only_claude.map(o => `<li><b>${esc(o.tool)}</b> · <code>${o.calls.map(esc).join(', ')}</code></li>`).join('')}</ul></section>
<p class="lead">Făcută ${esc(p.made.slice(0, 10))}. „Se pot face din Claude” înseamnă că formularul din platformă și ruta API fac același lucru (lista de perechi <code>TWINS</code> din <code>engine/lib/step-words.js</code>) și o unealtă MCP cheamă ruta.</p>
</main></body></html>
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const p = parity();
  const at = flag => { const i = process.argv.indexOf(flag); return i > 0 ? process.argv[i + 1] : null; };
  if (at('--json')) fs.writeFileSync(at('--json'), JSON.stringify(p, null, 2));
  if (at('--html')) fs.writeFileSync(at('--html'), page(p));
  const t = p.totals;
  console.log(`${t.actions} app actions: ${t.tool} through an MCP tool, ${t.api_only} API only, ${t.missing} missing, ${t.not_for_claude} not for Claude. ${t.tools} MCP tools.`);
  for (const s of [...new Set(p.actions.map(a => a.space))]) {
    const rs = p.actions.filter(a => a.space === s);
    console.log(`  ${s.padEnd(7)} ${String(rs.filter(a => a.claude === 'tool').length).padStart(3)} / ${rs.length}`);
  }
}
