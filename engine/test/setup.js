// Loaded before every test file: `npm test` runs `node --test --import ./test/setup.js test/`.
// It keeps the tests away from the live app's data, the real Hypit project and the paid APIs:
// - every ENGINE_* folder points at a fresh temp folder, made for this test process and removed when it ends;
// - the API keys are blank, so Claude, TikTok and Cloudflare run in demo mode unless a test stubs fetch;
// - the real Hypit command is out of reach: a test that needs Hypit hands production.setRunner a fake;
// - no network by default: no oEmbed, no video pack downloads, no knowledge base pull or note picking, no ngrok.
// A test file can still set its own values (Object.assign(process.env, {...})) before it imports lib/.
// Before each test, the setup refuses to go on if Hypit or the data folder points at the real ones.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach } from 'node:test';

const ENGINE = path.resolve(import.meta.dirname, '..');
const REPO = path.dirname(ENGINE);

// This checkout, and the main checkout when this is a git worktree (its .git is a file: "gitdir: <main>/.git/worktrees/<name>").
function checkouts() {
  const list = [REPO];
  try {
    const dotGit = path.join(REPO, '.git');
    if (fs.statSync(dotGit).isFile()) {
      const gitdir = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1]?.trim();
      const main = gitdir && /[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.test(gitdir) ? path.resolve(REPO, gitdir, '..', '..', '..') : null;
      if (main && main !== REPO) list.push(main);
    }
  } catch { /* not a git checkout: this folder only */ }
  return list;
}

const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const inside = (p, root) => { const rel = path.relative(real(root), real(p)); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
export const REAL_HYPIT = checkouts().map(c => path.join(c, 'production', 'hypit'));
export const REAL_DATA = checkouts().map(c => path.join(c, 'engine', 'data'));

// Why a test may not go on, or null. Hypit unset means lib/production.js falls back to the real production/hypit.
export function unsafe(env = process.env) {
  const hypit = String(env.ENGINE_HYPIT_DIR || '').trim();
  if (!hypit) return 'ENGINE_HYPIT_DIR is not set, so Hypit would use the real production/hypit.';
  const h = REAL_HYPIT.find(r => inside(hypit, r));
  if (h) return `ENGINE_HYPIT_DIR (${hypit}) is inside the real ${h}.`;
  const data = String(env.ENGINE_DATA_DIR || '').trim();
  if (!data) return 'ENGINE_DATA_DIR is not set, so the tests would use the real engine/data.';
  const d = REAL_DATA.find(r => inside(data, r));
  if (d) return `ENGINE_DATA_DIR (${data}) is inside the real ${d}.`;
  return null;
}

// A clean, known environment: nothing from the shell or engine/.env reaches the tests, except where Chrome is
// (machine setup) and ENGINE_KEEP_TEST_DATA (flow.test.js keeps its data when asked).
const KEEP = new Set(['ENGINE_CHROME', 'ENGINE_CHROME_NO_SANDBOX', 'ENGINE_KEEP_TEST_DATA']);
for (const k of Object.keys(process.env)) {
  if (KEEP.has(k)) continue;
  if (/^(ENGINE_|CLAUDE_|ANTHROPIC_|OPENROUTER_|CLOUDFLARE_|TIKTOK_)/.test(k)) delete process.env[k];
}
for (const k of ['APP_PASSWORD', 'SESSION_SECRET', 'PUBLIC_BASE_URL', 'PORT', 'WHISPER_MODEL']) delete process.env[k];

export const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-test-setup-'));
Object.assign(process.env, {
  ENGINE_DATA_DIR: path.join(TMP, 'data'),
  ENGINE_ENV_FILE: path.join(TMP, 'none.env'),     // never engine/.env: it holds the real keys
  ENGINE_HYPIT_DIR: path.join(TMP, 'hypit'),
  ENGINE_HYPIT_BIN: path.join(TMP, 'no-hypit'),    // no real Hypit build can start, so nothing is paid
  ENGINE_KB_DIR: path.join(TMP, 'kb'),
  ENGINE_CHARACTERS_DIR: path.join(TMP, 'characters'),   // never system/characters: a test brings its own sheets
  ENGINE_KB_SYNC: 'off',
  ENGINE_KB_PICK: 'off',   // Claude picking the ADC notes is one more call: word matching, unless a test turns it on
  ENGINE_BRAND_GUARD: 'throw',   // a statement on a brand table that names no brand stops the test (lib/db.js)
  ENGINE_OEMBED: 'off',
  ENGINE_VIDEO_PACK: 'off',
  ENGINE_CREATOR_BASELINE: 'off',
  ENGINE_TUNNEL: 'off',
  ENGINE_ALLOW_SLEEP: '1',
  APP_PASSWORD: 'test-password-only',
  PUBLIC_BASE_URL: 'http://localhost:0',
  ANTHROPIC_API_KEY: '',
  OPENROUTER_API_KEY: '',
  SCRAPECREATORS_API_KEY: '',
  SCRAPE_CREATORS_API_KEY: '',
  TREG_TOKEN: '',
  REM_NO_CACHE: '1',
  CLOUDFLARE_API_TOKEN: '',
  CLOUDFLARE_ACCOUNT_ID: '',
  TIKTOK_CLIENT_KEY: '',
  TIKTOK_CLIENT_SECRET: '',
  ENGINE_SECRET_KEY: '',
});

const why = unsafe();
if (why) throw new Error(`test/setup.js refuses to run: ${why}`);

process.on('exit', () => {
  if (path.basename(TMP).startsWith('engine-test-setup-') && inside(TMP, os.tmpdir())) fs.rmSync(TMP, { recursive: true, force: true });
});

// A test file may point the folders elsewhere after this setup; each test checks again before it runs.
beforeEach(() => {
  const no = unsafe();
  if (no) throw new Error(`test/setup.js refuses to run this test: ${no}`);
});
