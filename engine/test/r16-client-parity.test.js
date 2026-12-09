// Brand 1 parity of the round 16 client copy (PR2b task 12): the space files and r5charts as they were before the brand
// block (git db1c4cf) and now are run under node against the same brand 1 data with stubbed browser globals; every
// block render, status, ask and section output is compared byte for byte. Skips when the old commit is not in the clone.
// (An /i regex written with different letter case counts as equal.) Allowed differences (PO decision 4): r5charts topic labels (territory `short`), onboarding placeholders (not run here).
// And each brand's own goal (25 Nov 2026): Signal's new goal block (goalset, on the Downloads tab) and the asks that no
// longer match "1,500" (a brand's goal is its own number).
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

Object.assign(process.env, { ENGINE_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'engine-r16-parity-')) });
const { liveData } = await import('../lib/r16-data.js');

const OLD = 'db1c4cf';
const root = path.resolve(import.meta.dirname, '..');
const oldSrc = f => { try { return execFileSync('git', ['show', `${OLD}:engine/public/r16/${f}`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return null; } };
const newSrc = f => fs.readFileSync(path.join(root, 'public/r16', f), 'utf8');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => Number(n).toLocaleString('en-GB');
const recorder = name => new Proxy(function () {}, { get: (_, k) => recorder(`${name}.${String(k)}`), apply: (_, __, a) => `<<${name}(${JSON.stringify(a)})>>` });

function data() {
  const D = liveData();
  D.accounts = [{ id: 1, name: 'FMPT2', platform: 'tiktok', handle: '@a', daily_target: 2 }, { id: 2, name: 'Fred Mey (PS2)', platform: 'tiktok', handle: '@b', daily_target: 2 }, { id: 3, name: 'Frank May (Real)', platform: 'tiktok', handle: '@c', daily_target: 3 }];
  D.batches = [{ id: 1, account: 2, letter: 'A', level: 'TOF', subject: 's' }, { id: 2, account: 3, letter: 'B', level: 'MOF', subject: 't' }];
  D.proposals = [{ id: 1, section: 'Audience context: Jane', text: 'x' }, { id: 2, section: 'Offer: what only FeedMe does', text: 'y' }];
  D.radar = { saves: 5, archived: 0, last: '2026-11-10', topics: D.brand.territories.map((t, i) => [t.label, i + 1]), recent: [{ author: 'ann', topic: D.brand.territories[1].label, day: '2026-11-10' }] };
  D.metrics = { postsMeasured: 2, downloads: 40, goal: 1500, goalDay: '2026-12-31' };
  D.tables = { ...D.tables, character_swaps: 3 };
  D.savesByDay = [['2026-11-09', 2], ['2026-11-10', 3]]; D.thumbs = []; D.downloadDays = [['2026-11-09', 4]];
  D.nativeShare = null;   // the native share line is new in PR3 (Task 15), so the old files have none to compare with; tested below
  return D;
}

function run(src, D, file, raw = false) {
  let def;
  const base = { D, FULL: false, T: recorder('T'), CH: recorder('CH'), esc, num, count: (n, t = 'b') => `<${t}>${n}</${t}>`, svg: n => `<svg ${n}>`, icon: n => `<i ${n}>`, space: (_, d) => { def = d; }, bus: recorder('bus'), css() {} };
  const R16 = new Proxy(base, { get: (t, k) => (k in t ? t[k] : recorder(`R16.${String(k)}`)) });
  new Function('R16', 'window', 'document', 'localStorage', 'matchMedia', src)(R16, {}, { body: { classList: { contains: () => false } } }, { getItem: () => null, setItem() {} }, () => ({ matches: false }));
  const out = { file };
  const ctx = { state: {}, save() {}, rerender() {}, go() {}, open() {}, asOf: D.asOf };
  const call = (k, f, ...a) => { try { out[k] = typeof f === 'function' ? f(...a) : f; } catch (e) { out[k] = `ERR ${e.message}`; } };
  if (def) {
    for (const [id, b] of Object.entries(def.blocks || {})) { call(`block ${id} sub`, b.sub, ctx); call(`block ${id} render`, b.render, ctx); }
    call('status', def.status, ctx);
    out.ask = JSON.stringify((def.ask || []).map(a => [String(a[0]).toLowerCase(), ...a.slice(1)]));
    out.suggest = JSON.stringify(def.suggest); out.sections = JSON.stringify(def.sections); out.tabs = JSON.stringify(def.tabs);
  }
  return JSON.stringify(raw ? out : allowed(out), (_, v) => (v instanceof RegExp ? String(v).toLowerCase() : v));
}
// The brand goal's differences, taken out of both sides: the goalset block, its place in the tabs and sections, "1,?500|" in an ask.
function allowed(out) {
  for (const k of Object.keys(out)) if (k.startsWith('block goalset ')) delete out[k];
  const drop = x => (Array.isArray(x) ? x.filter(v => v !== 'goalset').map(drop) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, drop(v)])) : x);
  for (const k of ['tabs', 'sections']) if (out[k]) out[k] = JSON.stringify(drop(JSON.parse(out[k])));
  if (out.ask) out.ask = out.ask.replace(/1,\?500\|/g, '');
  // phase 3, PR C: no person's name in the app's words
  for (const k of Object.keys(out)) if (typeof out[k] === 'string') out[k] = out[k].replace(/Dumitru or Alina approves; the other/g, 'The owner or an approver approves; another').replace(/Dumitru or Alina approves/g, 'The owner or an approver approves');
  // 8 Dec 2026: no batch letters; the studio board groups batches by TOF / MOF / BOF (as r16-data writes the levels) and shows their names (its own test below)
  if (out.file === 'studio') delete out['block batches render'];
  // 9 Dec 2026: the Hub's "one thing" is the brand's one next step (brandNext), no list of its own (its own test below)
  if (out.file === 'hub') { delete out['block next render']; delete out.status; }
  // 9 Dec 2026 (phase 6 PR-11, M11): Signal's tonight and Downloads blocks show the goal's number and link to the goal's
  // page, the one place to type it, instead of a field of their own (test/goal-page.test.js, test/goal-metrics.test.js)
  if (out.file === 'signal') { delete out['block tonight render']; delete out['block byday render']; }
  if (out.sections) out.sections = out.sections.replace('P, C and A on each account', 'TOF, MOF and BOF on each account');
  // 9 Dec 2026 (the FeedMe audit, group C): Lens's quick reason for a no is "off topic", not "not food"
  for (const k of Object.keys(out)) if (typeof out[k] === 'string') out[k] = out[k].replace(/not food/g, 'off topic');
  return out;
}

test('the studio board groups batches by TOF / MOF / BOF, by name, with no letter note', () => {
  const html = JSON.parse(run(newSrc('spaces/studio.js'), data(), 'studio', true))['block batches render'];
  assert.deepEqual([...html.matchAll(/<header><b>(\w+)<\/b>/g)].map(m => m[1]), ['TOF', 'MOF', 'BOF']);
  assert.equal((html.match(/class="studio-bt"/g) || []).length, 2, 'both batches sit in their column');
  assert.doesNotMatch(html, /letter other than/);
});

const old = oldSrc('spaces/core.js');
for (const f of ['core', 'hub', 'lens', 'signal', 'stage', 'studio']) {
  test(`r16 ${f}.js gives brand 1 the same strings as before the brand block`, { skip: old === null && 'old commit not in this clone' }, () => {
    const a = run(oldSrc(`spaces/${f}.js`), data(), f), b = run(newSrc(`spaces/${f}.js`), data(), f);
    assert.ok(JSON.parse(b).file === f);
    assert.equal(b, a);
  });
}

test('the core characters card is real output, balanced, and matches the accounts named after the looks', () => {
  const o = JSON.parse(run(newSrc('spaces/core.js'), data(), 'core'));
  const card = o['block characters render'];
  assert.equal((card.match(/<div/g) || []).length, (card.match(/<\/div>/g) || []).length);
  assert.match(card, /Fred Mey \(PS2\) on TikTok/);
  assert.match(card, /Frank May \(Real\) on TikTok/);
  assert.match(card, /alt="Fred May, The PS2 look"/);
});

test('r5charts topic labels: only the territory short labels differ (PO 4)', () => {
  // old: first part before : or /, with Indecision -> What to eat; new: the territory short label, else the first part
  const D = data(); const SHORTS = Object.fromEntries(D.brand.territories.filter(t => t.short).map(t => [t.label, t.short]));
  const nw = D.radar.topics.map(([n]) => SHORTS[n] || n.split(/[:/]/)[0].trim());
  const ol = D.radar.topics.map(([n]) => n.split(/[:/]/)[0].trim().replace('Indecision', 'What to eat').replace('Life in Amsterdam', 'Amsterdam'));
  const diff = ol.map((v, i) => [v, nw[i]]).filter(([x, y]) => x !== y);
  assert.deepEqual(diff, [['What to eat', 'What do we eat?'], ['Food as mood', 'Food as mood'], ['Exams and deadlines', 'Exams']].filter(([x, y]) => x !== y));
});

test('the Hub says the brand\'s one next step as it came from the server, and sends to its page', () => {
  const step = { label: 'Approve or send back piece P4 #1', why: 'It is generated and waits for a person\'s yes.', href: '/batches/3', button: 'Open the batch' };
  const out = JSON.parse(run(newSrc('spaces/hub.js'), { ...data(), nextStep: step }, 'hub', true));
  assert.match(out['block next render'], /Approve or send back piece P4 #1/);
  assert.match(out['block next render'], /waits for a person's yes/);
  assert.match(JSON.stringify(out.status), /The one thing: Approve or send back piece P4 #1/);
});

test('the Hub says the native share against the kit target, and "no pieces yet" with none', () => {
  const measured = n => JSON.parse(run(newSrc('spaces/hub.js'), { ...data(), nativeShare: n }, 'hub'))['block measured render'];
  assert.match(measured({ target: 0.9, actual: 0.75, pieces: 4 }), /75% native of 4 pieces in the last 30 days, against a target of 90%\./);
  assert.match(measured({ target: 0.9, actual: null, pieces: 0 }), /No pieces yet in the last 30 days\. The target is 90% native\./);
});
