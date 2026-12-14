// "Break #2" (Dec 2026): Claude, through the Vetto MCP and the plugin, invented places in the web app ("staging.vetto.world/b/sababa
// → Studio → Batches", a video board, for pictures made in the chat). Now (1) an API answer about something the app shows
// carries app_url, built from PUBLIC_BASE_URL and the brand's slug, and only for a page that exists; (2) no plugin skill text,
// MCP tool description or server instruction names an app page that is not a real route or tab (sources and the built plugin).
import './as-feedme.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-app-links-'));
Object.assign(process.env, { ENGINE_DATA_DIR: dir, ENGINE_HYPIT_DIR: path.join(dir, 'hypit'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', PUBLIC_BASE_URL: 'https://staging.vetto.world' });

const { createApp } = await import('../server.js');
const { run, one, token } = await import('../lib/db.js');
const { APP_PAGES, appUrl } = await import('../lib/app-links.js');
const tabs = await import('../lib/html.js');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

let server, base, key, slug;
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  key = token();
  run('UPDATE memberships SET api_token = ? WHERE user_id = 1 AND brand_id = 1', key);
  slug = one('SELECT slug FROM brands WHERE id = 1').slug;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (p, body) => (await fetch(`${base}/api/v1${p}`, { method: body ? 'POST' : 'GET', redirect: 'manual',
  headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();

// The pages the app answers: every GET route of its router, and the tabs of its spaces.
const pageRoutes = () => {
  const out = new Set();
  const walk = stack => { for (const l of stack) { if (l.route?.methods?.get && typeof l.route.path === 'string') out.add(l.route.path); else if (l.handle?.stack) walk(l.handle.stack); } };
  walk(server._events.request.router.stack);
  return out;
};
const SPACES = { Core: tabs.BRAND_TABS, Lens: tabs.RADAR_TABS, Studio: tabs.STUDIO_TABS, Signal: tabs.SIGNAL_TABS, Stage: tabs.STAGE_TABS, Atlas: tabs.ATLAS_TABS };

test('an answer about something the app shows carries its full link; one with no page carries none', async () => {
  const at = p => `https://staging.vetto.world/b/${slug}${p}`;
  assert.equal((await api('/links')).app_url, at('/links'));
  assert.equal((await api('/stages')).app_url, at('/core/test'));
  assert.equal((await api('/stages/research')).app_url, at('/core/test?open=research'));
  assert.equal((await api('/experiments')).app_url, at('/experiments'));
  assert.equal((await api('/lens/trends')).app_url, at('/radar/trends'));
  assert.equal((await api('/steps')).app_url, at('/core/steps'));
  assert.equal(appUrl('/api/v1/links', null), null, 'no brand, no link');
  // chat-made pieces are not on any page the app has: no link, so Claude says it does not know where they are
  for (const p of ['/pieces', '/batches', '/generate']) assert.equal((await api(p)).app_url, undefined, p);
});

test('every page a link can point at is a real route of the app', () => {
  const routes = pageRoutes();
  const samples = ['/links', '/experiments', '/arms/1/stop', '/days', '/outreach', '/outreach/3', '/coverage', '/coverage/score', '/report', '/brand', '/stages', '/stages/research',
    '/stages/nonsense/method', '/scan', '/scan/2', '/steps', '/almanac', '/strategies', '/strategies/ideas', '/lens/trends', '/lens/saves', '/lens/saves/4', '/lens/suggest',
    '/lens/patterns', '/lens/tensions', '/lens/accounts', '/lens/accounts/x', '/lens/ads'];
  const seen = new Set();
  for (const s of samples) {
    const u = appUrl(`/api/v1${s}`, 'x');
    assert.ok(u, `${s} has a page`);
    const page = new URL(u).pathname.replace(/^\/b\/x/, '');
    seen.add(page);
    assert.ok(routes.has(page), `${s} -> ${page} is not a route of the app`);
  }
  assert.ok(APP_PAGES.length >= 20 && seen.size >= 15);
});

// The text Claude reads: the MCP server (tool descriptions and instructions), the plugin's skills and the MCP's own skills, as
// written in the repository and as built (dist/prosus/plugin).
function textFiles() {
  const out = [];
  const walk = d => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(md|py|mjs)$/.test(e.name)) out.push(p);
  } };
  walk(path.join(REPO, 'dist/prosus/plugin'));
  walk(path.join(REPO, 'tools/vetto-mcp/skill'));
  for (const f of ['tools/vetto-mcp/server.mjs', 'tools/vetto-cost/vetto_piece.py']) out.push(path.join(REPO, f));
  for (const e of fs.readdirSync(path.join(REPO, '.agents/skills'))) if (e.startsWith('vetto-')) walk(path.join(REPO, '.agents/skills', e));
  return out;
}

test('no skill text or MCP description names an app page that does not exist', () => {
  const routes = pageRoutes();
  const files = textFiles();
  assert.ok(files.length > 20);
  const bad = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const rel = path.relative(REPO, f);
    // /b/<slug>/<page>: the page is a real route (a <placeholder> or "…" slug is fine)
    for (const m of text.matchAll(/\/b\/[^\s/'"`]+(\/[^\s'"`)<>,;]*)?/g)) {
      const page = (m[1] || '/').split(/[?#]/)[0].replace(/[.:]+$/, '').replace(/\/$/, '') || '/';
      if (!routes.has(page) && ![...routes].some(r => r.includes(':') && new RegExp(`^${r.replace(/:[^/]+/g, '[^/]+')}$`).test(page))) bad.push(`${rel}: ${m[0]} (no such route)`);
    }
    // "Space → Tab": the space is one of the app's, the tab is one of its tabs (the retired names Posting, Ideas and Radar are not)
    for (const m of text.matchAll(/\b(Core|Lens|Studio|Signal|Stage|Atlas|Posting|Ideas|Radar|Brand brain|Hub)\s*(?:→|->)\s*([^\n]{0,30})/g)) {
      const known = (SPACES[m[1]] || []).map(t => t[1]);
      if (!known.some(label => m[2].startsWith(label))) bad.push(`${rel}: "${m[0].trim()}" (${m[1]} has no such tab)`);
      // Studio → Batches is the video board: a piece made in the chat is not on it, so no text may send anyone there
      if (m[1] === 'Studio' && m[2].startsWith('Batches')) bad.push(`${rel}: "${m[0].trim()}" (the video board; chat-made pieces are not on it)`);
    }
  }
  assert.deepEqual(bad, [], `invented or wrong places in the app:\n${bad.join('\n')}`);
});
