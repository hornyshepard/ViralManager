// The UI audit in a browser (vetto-design, 15 Oct 2026): opens pages of a running Vetto in headless Chrome, as a phone
// (touch, 375 px) and as a laptop (1440 px), runs scripts/audit-ui-page.js in each and prints what a person meets there:
// targets under 44 px, words under AA contrast, fields under 16 px or with no label, field edges under 3:1, a sideways
// scroll, and how many screens long the page is. It is the measuring tape of the Tuesday pass and of the monthly test;
// it is not part of `npm test` (it needs Chrome and a running app). No packages: Node's own WebSocket talks to Chrome.
//
//   npm run audit:ui --prefix engine -- [--base http://127.0.0.1:8860] [--cookie name=value] [--widths 375,1440]
//                                       [--pages /,/radar?add=1] [--json out.json] [--list]
//
// --base: a running app; use a preview on a copy of the database (REGULI §4), never to change anything: it only reads.
// --cookie: the session cookie of that app (name=value), to see the pages as someone logged in.
// Chrome: CHROME=/path/to/chrome, or the usual macOS place.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = arg('base', process.env.AUDIT_BASE || 'http://127.0.0.1:8860').replace(/\/$/, '');
const COOKIE = arg('cookie', process.env.AUDIT_COOKIE || '');
const WIDTHS = arg('widths', '375,1440').split(',').map(Number);
const PAGES = arg('pages', '/,/radar?add=1,/units,/to-post,/characters/put,/productions,/library,/brand').split(',');
const OUT = arg('json', '');
const LIST = process.argv.includes('--list');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE_SCRIPT = fs.readFileSync(new URL('./audit-ui-page.js', import.meta.url), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!fs.existsSync(CHROME)) { console.error(`Chrome not found at ${CHROME}: set CHROME=/path/to/chrome`); process.exit(2); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vetto-audit-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--remote-allow-origins=*', 'about:blank'], { stdio: 'ignore' });
const done = async code => {
  const gone = new Promise(r => chrome.once('exit', r));
  try { chrome.kill(); } catch {}
  await Promise.race([gone, sleep(3000)]);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} // a scratch profile; the OS clears tmp anyway
  process.exit(code);
};
process.on('SIGINT', () => done(130));

let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(200); try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
if (!targets) { console.error('Chrome did not start'); await done(2); }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map(), waiters = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  else if (m.method) for (const w of [...waiters]) if (w.method === m.method) { waiters.splice(waiters.indexOf(w), 1); w.res(m.params); }
});
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const once = method => new Promise(res => waiters.push({ method, res }));
const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error'); return r.result.value; };

await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
if (COOKIE) { const [name, ...v] = COOKIE.split('='); await send('Network.setCookie', { name, value: v.join('='), url: BASE }); }

const rows = [];
console.log(`${BASE}: targets under 44 px matter on a touch screen (the phone widths); on a laptop they are for information.`);
for (const w of WIDTHS) {
  const phone = w < 768; // a phone: touch, so (pointer: coarse) and (hover: none) hold, as on an editor's iPhone
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: phone ? 812 : 900, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
  await send('Emulation.setTouchEmulationEnabled', phone ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  for (const p of PAGES) {
    const loaded = once('Page.loadEventFired');
    await send('Page.navigate', { url: BASE + p });
    await Promise.race([loaded, sleep(15000)]); await sleep(1000);
    let r;
    try { await evaluate(PAGE_SCRIPT); r = await evaluate('__aud({ n: 60 })'); } catch (e) { r = { error: e.message }; }
    rows.push({ width: w, page: p, ...r });
    if (r.error) { console.log(`${String(w).padStart(4)}  ${p}  error: ${r.error}`); continue; }
    if (r.path !== p && /\/login/.test(r.path)) console.log(`${String(w).padStart(4)}  ${p}  → the login page: pass --cookie`);
    console.log(`${String(w).padStart(4)}  ${p.padEnd(22)} <44px ${String(r.under44).padStart(3)}  contrast ${String(r.contrastFails).padStart(2)}  fields<16 ${r.fieldsUnder16.length}  no label ${r.fieldsNoLabel.length}  edges<3:1 ${r.edgeFails}  sideways ${r.overflowX ? 'YES' : 'no'}  screens ${r.screens}`);
    if (LIST) for (const x of [...r.under44List, ...r.contrastList, ...r.fieldsNoLabel, ...r.edgeList]) console.log(`        ${x}`);
  }
}
if (OUT) { fs.writeFileSync(OUT, `${JSON.stringify(rows, null, 1)}\n`); console.log(`written ${OUT}`); }
ws.close();
await done(0);
