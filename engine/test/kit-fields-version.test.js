// A kit field added, removed or renamed must raise KIT_FIELDS_VERSION (lib/brand-migrate.js): the version is what makes
// existing brands re-check their kit. kit-fields-version.json pins every field path of SCHEMA. After raising the version,
// regenerate it: UPDATE_KIT_PIN=1 node --test --import ./test/setup.js test/kit-fields-version.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SCHEMA } from '../lib/brand-kit.js';
import { KIT_FIELDS_VERSION } from '../lib/brand-migrate.js';

// Leaf paths of a spec: obj fields as `a.b`, list items as `a[]` (an obj item as `a[].b`), a `_list` group as `group[].b`.
function specPaths(spec, path) {
  if (spec.type === 'obj') return Object.entries(spec.fields).flatMap(([k, s]) => specPaths(s, path ? `${path}.${k}` : k));
  if (spec.type === 'list') return specPaths(spec.of, `${path}[]`);
  return [path];
}

export function kitPaths(schema) {
  const paths = Object.entries(schema).flatMap(([group, s]) => (s._list
    ? specPaths(s._list, group)
    : Object.entries(s).flatMap(([k, f]) => specPaths(f, `${group}.${k}`))));
  return paths.sort();
}

const PIN = new URL('./kit-fields-version.json', import.meta.url);
if (process.env.UPDATE_KIT_PIN) {
  const lines = kitPaths(SCHEMA).map((p) => `    ${JSON.stringify(p)}`).join(',\n');
  fs.writeFileSync(PIN, `{\n  "version": ${KIT_FIELDS_VERSION},\n  "paths": [\n${lines}\n  ]\n}\n`);
}
const pin = JSON.parse(fs.readFileSync(PIN, 'utf8'));

test('the pin carries the current KIT_FIELDS_VERSION', () => {
  assert.equal(pin.version, KIT_FIELDS_VERSION, 'update test/kit-fields-version.json');
});

test('the kit field paths match the pin', () => {
  assert.deepEqual(kitPaths(SCHEMA), pin.paths,
    'kit fields changed: raise KIT_FIELDS_VERSION in lib/brand-migrate.js, then update test/kit-fields-version.json');
});
