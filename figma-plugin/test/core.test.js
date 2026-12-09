// The plugin's pure part (lib/core.js) and its build: keys, roles, the look, the pieces list, sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const C = vm.runInNewContext(`${fs.readFileSync(path.join(ROOT, 'lib/core.js'), 'utf8')}; VettoCore`, {});
const plain = x => JSON.parse(JSON.stringify(x));

test('a key: trimmed, "Bearer " dropped, anything else refused; never a password field', () => {
  assert.equal(C.cleanKey('  Bearer abcdefghijklmnop1234  '), 'abcdefghijklmnop1234');
  for (const bad of ['', 'short', 'has space in it 1234567', 'x'.repeat(200), null]) assert.equal(C.cleanKey(bad), null, String(bad));
  assert.equal(C.baseOf('staging'), 'https://staging.vetto.world');
  assert.equal(C.baseOf('production'), 'https://vetto.world');
  assert.equal(C.baseOf('http://localhost:8787'), null, 'only the two Vetto addresses');
});

test('keys per brand: one per brand and place, replaced, removed; a viewer reads only (C91, C92)', () => {
  let ks = C.addKey([], { env: 'staging', key: 'k1', slug: 'bica', name: 'Café Bica', role: 'owner' });
  ks = C.addKey(ks, { env: 'staging', key: 'k2', slug: 'prog', name: 'Programo', role: 'viewer' });
  ks = C.addKey(ks, { env: 'staging', key: 'k3', slug: 'bica', name: 'Café Bica', role: 'editor' });
  assert.deepEqual(plain(ks.map(k => [k.slug, k.key])), [['bica', 'k3'], ['prog', 'k2']]);
  assert.deepEqual(plain(C.dropKey(ks, 'staging', 'bica').map(k => k.slug)), ['prog']);
  assert.deepEqual(['owner', 'editor', 'viewer', 'agent'].map(C.canWrite), [true, true, false, false]);
});

test('the look: only what was approved, colours as hex, nothing guessed', () => {
  assert.equal(C.lookOf(null).approved, false);
  assert.match(C.lookOf({ approved: null }).note, /no approved visual language/);
  const l = C.lookOf({ approved: { version: 2, body: { colours: [{ hex: '#ff2f89', role: 'accent' }, { hex: 'pink' }], fonts: [{ name: 'Lilita One', use: 'display' }],
    voice: { tone: 'Cheeky', never: ['delicious'] } } } });
  assert.deepEqual(plain([l.approved, l.version, l.colours, l.fonts.map(f => f.name), l.tone, l.never]), [true, 2, [{ hex: '#FF2F89', role: 'accent' }], ['Lilita One'], 'Cheeky', ['delicious']]);
  assert.deepEqual(plain(C.rgb('#FF0080')), { r: 1, g: 0, b: 128 / 255 });
  assert.equal(C.rgb('red'), null);
});

test('the pieces: statics and carousels only, each with its brief; ready only when approved (C96)', () => {
  const list = C.piecesOf({ pieces: [
    { id: 'pc_1', code: 'Monday #1', kind: 'static', state_label: 'script written', brief: { state: 'approved', state_label: 'brief approved' }, batch: { name: 'Monday' } },
    { id: 'pc_2', code: 'Monday #2', kind: 'carousel', state_label: 'script written', brief: { state: 'asked', state_label: 'brief asked' } },
    { id: 'pc_3', code: 'Clip #1', kind: 'video', state_label: 'generated', brief: null },
    { id: 'pc_4', code: 'Old #1', kind: 'static', state_label: 'generated' },
  ] });
  assert.deepEqual(plain(list.map(p => [p.id, p.ready, p.brief_label])), [['pc_1', true, 'brief approved'], ['pc_2', false, 'brief asked'], ['pc_4', false, 'brief missing']]);
  assert.deepEqual(plain(C.sizeOf('1080x1350')), { w: 1080, h: 1350 });
  assert.equal(C.sizeOf('A4'), null);
});

test('the manifest reaches only Vetto, and the built files are up to date', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.deepEqual(m.networkAccess.allowedDomains, ['https://staging.vetto.world', 'https://vetto.world']);
  assert.deepEqual([m.main, m.ui], ['code.js', 'ui.html']);
  execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--check'], { stdio: 'pipe' });
  const ui = fs.readFileSync(path.join(ROOT, 'ui.html'), 'utf8');
  assert.ok(ui.includes('var VettoCore') && !ui.includes('/*CORE*/'), 'the panel carries the core');
  assert.doesNotMatch(ui, /type="password"[^>]*id="password"|localStorage|document\.cookie/, 'no password, no browser storage, no cookies');
  assert.match(ui, /credentials: 'omit'/);
});
