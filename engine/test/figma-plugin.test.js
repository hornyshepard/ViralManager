// The Vetto plugin for Figma (figma-plugin/, research/figma-plugin/PLAN.md §1.7) has its own tests; the repository has no
// CI test step, so `npm test` here runs them too. They need nothing but Node: no Figma, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'figma-plugin');

test('the Figma plugin\'s own tests pass, and its built files are up to date', () => {
  // NODE_TEST_CONTEXT is dropped so the inner run prints its own report instead of passing it to this runner.
  const { NODE_TEST_CONTEXT, NODE_OPTIONS, ...env } = process.env;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'test/'], { cwd: PLUGIN, encoding: 'utf8', env });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /^# pass [1-9]/m);
  assert.match(r.stdout, /^# fail 0$/m);
});
