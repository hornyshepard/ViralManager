// test/setup.js, loaded before every test file by `npm test`: the folders are temp folders, the keys are blank, the real
// Hypit command is out of reach, and a test that points Hypit or the data folder at the real ones is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const setup = await import('./setup.js');
const ENGINE = path.resolve(import.meta.dirname, '..');
const REPO = path.dirname(ENGINE);
const real = p => fs.realpathSync(p);
const underTmp = p => !path.relative(real(os.tmpdir()), real(p)).startsWith('..');

test('every folder is a temp folder, the keys are blank, and engine/.env is never read', () => {
  const env = process.env;
  assert.ok(underTmp(path.dirname(env.ENGINE_DATA_DIR)) && underTmp(path.dirname(env.ENGINE_HYPIT_DIR)), 'data and Hypit live in the temp folder');
  assert.ok(underTmp(path.dirname(env.ENGINE_KB_DIR)));
  assert.notEqual(path.resolve(env.ENGINE_ENV_FILE), path.join(ENGINE, '.env'));
  assert.equal(fs.existsSync(env.ENGINE_ENV_FILE), false);
  for (const k of ['ANTHROPIC_API_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'ENGINE_SECRET_KEY']) {
    assert.equal(env[k], '', `${k} is blank`);
  }
  assert.equal(env.ENGINE_KB_SYNC, 'off');
  assert.equal(env.ENGINE_OEMBED, 'off');
  assert.equal(env.ENGINE_TUNNEL, 'off');
});

test('the app sees the same: demo mode, temp folders, and no real Hypit to build with', async () => {
  const { modes, DATA_DIR } = await import('../lib/config.js');
  const production = await import('../lib/production.js');
  assert.deepEqual(modes, { tiktok: 'demo', tiktokBiz: 'demo', claude: 'demo' });
  assert.ok(underTmp(DATA_DIR));
  assert.ok(underTmp(path.dirname(production.HYPIT_DIR)));
  assert.equal(production.defaultRunner.available(), false, 'a test that needs Hypit hands production.setRunner a fake');
});

test('the check: unset Hypit, the real production/hypit or engine/data, or a folder inside them, are refused', () => {
  const tmp = { ENGINE_HYPIT_DIR: path.join(os.tmpdir(), 'x', 'hypit'), ENGINE_DATA_DIR: path.join(os.tmpdir(), 'x', 'data') };
  assert.equal(setup.unsafe(tmp), null);
  assert.match(setup.unsafe({ ...tmp, ENGINE_HYPIT_DIR: '' }), /not set, so Hypit would use the real production\/hypit/);
  assert.match(setup.unsafe({ ...tmp, ENGINE_HYPIT_DIR: path.join(REPO, 'production', 'hypit') }), /inside the real/);
  assert.match(setup.unsafe({ ...tmp, ENGINE_HYPIT_DIR: path.join(REPO, 'production', 'hypit', 'productions', 'engine') }), /inside the real/);
  assert.match(setup.unsafe({ ...tmp, ENGINE_HYPIT_DIR: path.join(REPO, 'production', 'hypit', '..', 'hypit') }), /inside the real/);
  assert.match(setup.unsafe({ ...tmp, ENGINE_DATA_DIR: path.join(ENGINE, 'data') }), /inside the real/);
  assert.match(setup.unsafe({ ...tmp, ENGINE_DATA_DIR: '' }), /ENGINE_DATA_DIR is not set/);
  assert.equal(setup.unsafe({ ...tmp, ENGINE_HYPIT_DIR: path.join(REPO, 'production', 'hypit-copy') }), null, 'a sibling folder is not inside');
  assert.ok(setup.REAL_HYPIT.includes(path.join(REPO, 'production', 'hypit')));
});

test('a test file that points Hypit at the real production/hypit is refused before its test runs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-setup-refuse-'));
  const marker = path.join(dir, 'ran');
  const file = path.join(dir, 'real-hypit.test.js');
  fs.writeFileSync(file, `import { test } from 'node:test';
import fs from 'node:fs';
process.env.ENGINE_HYPIT_DIR = ${JSON.stringify(path.join(REPO, 'production', 'hypit'))};
test('would delete production folders', () => { fs.writeFileSync(${JSON.stringify(marker)}, 'x'); });
`);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;   // a test run of its own, not a child of this one
  const out = await new Promise(resolve => execFile(process.execPath, ['--test', '--import', path.join(ENGINE, 'test', 'setup.js'), file],
    { cwd: ENGINE, env, timeout: 60000 }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, text: stdout + stderr })));
  try {
    assert.notEqual(out.code, 0, 'the run fails');
    assert.match(out.text, /refuses to run this test: ENGINE_HYPIT_DIR \(.*\) is inside the real/);
    assert.equal(fs.existsSync(marker), false, 'the test body never ran');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
