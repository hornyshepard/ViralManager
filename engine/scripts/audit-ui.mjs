// The UI audit in a browser (vetto-design, 15 Oct 2026; sizes and layout checks 25 Nov 2026): opens pages of a running
// Vetto in headless Chrome at several screen sizes (width x height: a phone upright and on its side, a tablet, a small
// laptop, a laptop), runs scripts/audit-ui-page.js in each and prints what a person meets there:
//   - targets under 44 px, words under AA contrast, fields under 16 px or with no label, field edges under 3:1;
//   - the layout (window.__lay, added after the layout audit of 25 Nov 2026, which found pages the old 375/1440 tape
//     called fine): a sideways scroll, or a page that grew wider than the phone; content cut at the right edge by main's overflow-x: clip, which hides a sideways
//     scroll; words one per line; words split in the middle; text over text or over a control; a scroll box with its
//     scrollbar hidden and content out of view; how much of the first screen the fixed bars take;
//   - and how many screens long the page is.
// It is the measuring tape of the Tuesday pass and of the monthly test; it is not part of `npm test` (it needs Chrome
// and a running app). No packages: Node's own WebSocket talks to Chrome over the DevTools protocol.
//
//   npm run audit:ui --prefix engine -- [--base http://127.0.0.1:8860] [--cookie name=value]
//                                       [--sizes 390x844,844x390,820x1180,1024x768,1440x900] [--widths 375,1440]
//                                       [--pages /,/radar?add=1] [--json out.json] [--list]
//
// --base: a running app; use a preview on a copy of the database (REGULI §4), never to change anything: it only reads.
// --cookie: the session cookie of that app (name=value), to see the pages as someone logged in.
// --sizes: width x height; under 1024 px wide the screen is a touch screen ((pointer: coarse), (hover: none)), as on a
//   phone or a tablet; 1024 and up a mouse. A height of 560 or less is "short" (DESIGN.md, Layout).
// --widths: the old form (a height of 812 for a phone, 900 otherwise); --sizes wins when both are given.
// --list: every finding under its line, not only the counts.
// Chrome: CHROME=/path/to/chrome, or the usual macOS place.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = arg('base', process.env.AUDIT_BASE || 'http://127.0.0.1:8860').replace(/\/$/, '');
const COOKIE = arg('cookie', process.env.AUDIT_COOKIE || '');
const SIZES = (arg('sizes', '') || (arg('widths', '') ? arg('widths').split(',').map(w => `${w}x${Number(w) < 768 ? 812 : 900}`).join(',') : '390x844,844x390,820x1180,1024x768,1440x900'))
  .split(',').map(s => { const [w, h] = s.toLowerCase().split('x').map(Number); return { w, h: h || 900 }; })
  .filter(s => s.w > 0 && s.h > 0);
const PAGES = arg('pages', '/,/radar?add=1,/units,/to-post,/to-post/accounts,/characters/put,/productions,/library,/brand,/light').split(',');
const OUT = arg('json', '');
const LIST = process.argv.includes('--list');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE_SCRIPT = fs.readFileSync(new URL('./audit-ui-page.js', import.meta.url), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Findings the layout checks make that are not faults (checked by eye on 25 Nov 2026): the sign-in's button inside its
// own field pill; the Light page's ghost text under its field; a big figure's line box over its caption; the drop page's
// hidden spam-trap field; the landing page's marquee, its letters drawn larger than their box and the dark pool under
// its last statement (cut to the plate on purpose); a long path or address (it may break anywhere) in a wide cell.
const FALSE_POSITIVES = {
  overlaps: /si-full "Email me|hz-ghost|^b "\d+"  x  (p|small)|^small "[^"]*"  x  b "\d+"|^span "0"  x  span "1× usual"/,
  pastEdge: /label\.hp/,
  clipped: /kt-m|l-marquee|l-cta-plate|^button|^summary|main#main/,
};
const clean = r => {
  for (const [k, re] of Object.entries(FALSE_POSITIVES)) if (Array.isArray(r[k])) r[k] = r[k].filter(x => !re.test(x));
  r.wordPerLine = (r.wordPerLine || []).filter(x => +(/(\d+) px wide/.exec(x) || [0, 0])[1] < 300);
  return r;
};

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
// still pages: the shots and the numbers do not depend on where an animation was
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const origin = new URL(BASE).origin;
const setCookie = async () => { if (COOKIE) { const [name, ...v] = COOKIE.split('='); await send('Network.setCookie', { name, value: v.join('='), url: BASE }); } };
await setCookie();

const rows = [];
const n = a => (Array.isArray(a) ? a.length : 0);
console.log(`${BASE}: targets under 44 px matter on a touch screen (under 1024 px wide); on a mouse they are for information.`);
for (const { w, h } of SIZES) {
  const touch = w < 1024; // a phone or a tablet: (pointer: coarse) and (hover: none) hold, as on a team member's iPhone
  const label = `${w}x${h}${h <= 560 ? ' short' : ''}`;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: touch ? 2 : 1, mobile: touch, screenWidth: w, screenHeight: h });
  await send('Emulation.setTouchEmulationEnabled', touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  for (const p of PAGES) {
    // each page starts clean: a tour card or a choice kept in storage on one page must not cover the next
    try { await send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage,session_storage' }); } catch {}
    const loaded = once('Page.loadEventFired');
    await send('Page.navigate', { url: BASE + p });
    await Promise.race([loaded, sleep(15000)]); await sleep(1000);
    try { await evaluate('document.fonts.ready.then(() => 1)'); } catch {}
    let r;
    try { await evaluate(PAGE_SCRIPT); r = await evaluate('__aud({ n: 60 })'); r.layout = clean(await evaluate('window.__lay()')); } catch (e) { r = { error: e.message }; }
    rows.push({ size: label, width: w, height: h, page: p, ...r });
    if (r.error) { console.log(`${label.padStart(14)}  ${p}  error: ${r.error}`); continue; }
    if (r.path !== p && /\/login/.test(r.path)) console.log(`${label.padStart(14)}  ${p}  → the login page: pass --cookie`);
    const L = r.layout;
    // on a phone something wider than the screen widens the whole page instead of scrolling it (the fixed bars move off
    // the screen); innerWidth then differs from the width asked for, and the sideways check alone stays green
    const lay = [touch && L.W !== w && `WIDER PAGE ${L.W} px`, L.hscroll && 'SIDEWAYS', n(L.cutByMain) && `cut by main ${n(L.cutByMain)}`, n(L.pastEdge) && `past edge ${n(L.pastEdge)}`,
      n(L.wordPerLine) && `word/line ${n(L.wordPerLine)}`, n(L.midWord) && `split word ${n(L.midWord)}`, n(L.overlaps) && `overlap ${n(L.overlaps)}`,
      n(L.unreachable) && `hidden scroll ${n(L.unreachable)}`, L.layerShare > 0.25 && `bars ${Math.round(L.layerShare * 100)}%`].filter(Boolean).join(' · ') || 'layout ok';
    console.log(`${label.padStart(14)}  ${p.padEnd(22)} <44px ${String(touch ? r.under44 : '-').padStart(3)}  contrast ${String(r.contrastFails).padStart(2)}  fields<16 ${r.fieldsUnder16.length}  no label ${r.fieldsNoLabel.length}  edges<3:1 ${r.edgeFails}  screens ${r.screens}  ${lay}`);
    if (LIST) for (const x of [...(touch ? r.under44List : []), ...r.contrastList, ...r.fieldsNoLabel, ...r.edgeList,
      ...(L.cutByMain || []), ...(L.pastEdge || []), ...(L.wordPerLine || []), ...(L.midWord || []), ...(L.overlaps || []), ...(L.unreachable || []), ...(L.layerShare > 0.25 ? L.layers : [])]) console.log(`        ${x}`);
  }
}
if (OUT) { fs.writeFileSync(OUT, `${JSON.stringify(rows, null, 1)}\n`); console.log(`written ${OUT}`); }
ws.close();
await done(0);
