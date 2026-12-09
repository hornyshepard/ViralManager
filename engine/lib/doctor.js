// What this machine has and lacks, for `npm run doctor` and /admin/doctor: every tool and its version, the env names
// that are set or missing (never their values), whether the data folders are writable, Hypit's readiness, Chrome for
// carousels, Whisper, and how logins and the TikTok tokens are protected. Read-only: it starts no build, makes no
// paid call and changes nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { config, DATA_DIR } from './config.js';
import { db, all } from './db.js';
import * as brandMigrate from './brand-migrate.js';
import { listConnections } from './connections.js';
import { bin, toolStatus, MODEL } from './videopack.js';
import { BRANDS_DIR } from './brand-files.js';
import * as carousel from './carousel.js';
import * as production from './production.js';
import { mascotOf } from './shots.js';
import { currentBrand } from './brand-context.js';
import { getBrandContext } from './brand-kit-store.js';
import { KitError } from './brand-kit.js';
import * as secrets from './secrets.js';
import './publish.js'; // makes the publications table on every start, until the send routes import it themselves
import './checkpoints.js'; // makes post_checkpoints and copies result_checkpoints into it on every start (the scheduler loads it only at the 6-hour pull)
import { tokensInClear } from './tiktok.js';
import { sharedPasswordOn } from './auth.js';
import * as kb from './knowledge.js';
import * as picker from './kb-pick.js';
import { LIBRARY_FILE } from './winning.js';

// Every environment variable the engine reads, with what it does. "server": needed on a public server; "keys": real work
// instead of demo mode; "optional": has a sensible default. system/DEPLOY.md lists the same names.
export const ENV = [
  ['PUBLIC_BASE_URL', 'server', 'The public https address. TikTok sends people back here; the login cookie is Secure when it is https.'],
  ['ENGINE_SECRET_KEY', 'server', 'Encrypts the TikTok tokens in the database: 32 bytes in base64 (openssl rand -base64 32).'],
  ['ENGINE_HOST', 'server', 'The address the app listens on: 127.0.0.1 on a server, so only Caddy reaches it. Empty: every interface.'],
  ['SESSION_SECRET', 'server', 'Signs the login cookie. Without it, a random one is kept in data/.session-secret.'],
  ['EMAIL_API_KEY', 'server', 'Sends the sign-in codes (Resend, sending-only key). Without it the code is only written to the log.'],
  ['EMAIL_FROM', 'optional', 'The sender of the sign-in codes (Vetto <login@mail.vetto.world>).'],
  ['ACCESS_AUD', 'optional', 'The Cloudflare Access application\'s audience tag: a valid Access header signs the person in. Empty: the bridge is off.'],
  ['ACCESS_TEAM_DOMAIN', 'optional', 'The Access team address (https://flumeai.cloudflareaccess.com), whose keys sign the Access header.'],
  ['APP_PASSWORD', 'optional', 'The team\'s shared password, only for someone without a password of their own.'],
  ['ENGINE_SHARED_PASSWORD', 'optional', '"off" ends the shared password, once everyone has their own.'],
  ['ANTHROPIC_API_KEY', 'keys', 'Claude. Without it, Claude runs in demo mode.'],
  ['OPENROUTER_API_KEY', 'keys', 'Sends the text calls through OpenRouter instead of the Anthropic API, on OPENROUTER_MODEL. Also makes the carousel and cover pictures.'],
  ['ENGINE_IMAGE_MODEL', 'optional', 'The OpenRouter model that makes the pictures (black-forest-labs/flux-3-image-klein).'],
  ['TIKTOK_CLIENT_KEY', 'keys', 'TikTok Login Kit. Without it and the secret, TikTok runs in demo mode.'],
  ['TIKTOK_CLIENT_SECRET', 'keys', 'TikTok Login Kit secret.'],
  ['TREG_TOKEN', 'keys', 'Trend radar search (treg)'],
  ['CLOUDFLARE_API_TOKEN', 'keys', 'Paid video generation through Hypit\'s Cloudflare Provider. The Hypit worker needs it in its own environment.'],
  ['CLOUDFLARE_ACCOUNT_ID', 'keys', 'The Cloudflare account the videos are billed to.'],
  ['PORT', 'optional', 'The app\'s port (8787).'],
  ['ENGINE_TRUST_PROXY', 'optional', 'Which proxy may set the client address (loopback: Caddy or ngrok on the same machine).'],
  ['ENGINE_TUNNEL', 'optional', '"off" stops npm run up from starting ngrok.'],
  ['ENGINE_ALLOW_SLEEP', 'optional', '"1" lets the Mac sleep while npm run up runs.'],
  ['ENGINE_SESSION_COOKIE', 'optional', 'The login cookie\'s name (fm_session), for a second copy of the app on one host.'],
  ['ENGINE_ENV_FILE', 'optional', 'Another .env file to read.'],
  ['ENGINE_DATA_DIR', 'optional', 'Where the database, uploads and packs live (engine/data).'],
  ['TIKTOK_SCOPES', 'optional', 'The TikTok scopes asked for.'],
  ['CLAUDE_MODEL', 'optional', 'Leave unset: it overrides the model of the talk and writing (default Sonnet 5.5, lib/router.js).'],
  ['CLAUDE_SYNTH_MODEL', 'optional', 'Leave unset: it overrides the model of thinking, such as profiles, tensions and strategy (default Opus 5.5).'],
  ['OPENROUTER_MODEL', 'optional', 'The one model the text calls use through OpenRouter (anthropic/claude-haiku-5.5).'],
  ['CLAUDE_RETRY_MS', 'optional', 'The first wait before Claude is asked again after a busy answer.'],
  ['ENGINE_CHROME', 'optional', 'The Chrome that draws carousel slides, when it is not found by itself.'],
  ['ENGINE_CHROME_NO_SANDBOX', 'optional', '"1" starts that Chrome without its sandbox, on a host that cannot give it one.'],
  ['WHISPER_MODEL', 'optional', 'The Whisper model file (data/models/ggml-small.bin).'],
  ['ENGINE_VIDEO_PACK', 'optional', '"off" turns the Radar video pack off.'],
  ['ENGINE_INSTAGRAM_DOWNLOAD', 'optional', '"off" stops Instagram downloads.'],
  ['ENGINE_IG_PAUSE_MS', 'optional', 'The pause after each Instagram download (4000).'],
  ['ENGINE_CREATOR_BASELINE', 'optional', '"off" skips the creator\'s usual views.'],
  ['ENGINE_COMPRESSION', 'optional', '"off" sends pages and files uncompressed (gzip and Brotli are on by default).'],
  ['ENGINE_OEMBED', 'optional', '"off" skips TikTok\'s public oEmbed lookups.'],
  ['ENGINE_KB_SYNC', 'optional', '"off" stops pulling the ADC knowledge base.'],
  ['ENGINE_CAP_200_MOVE', 'optional', '"on" moves brands at the old $30 default cap to $200 once (staging and dev only).'],
  ['ENGINE_KB_LANG', 'optional', 'The edition of the ADC knowledge base: en (default; the Romanian one until the English one is cloned) or ro.'],
  ['ENGINE_KB_TOKEN', 'optional', 'A read-only GitHub token for the English edition (a private repository), where git has no GitHub login of its own.'],
  ['ENGINE_KB_REPO', 'optional', 'Another knowledge base repository.'],
  ['ENGINE_KB_DIR', 'optional', 'Another knowledge base folder.'],
  ['ENGINE_HYPIT_DIR', 'optional', 'The Hypit project (production/hypit).'],
  ['ENGINE_HYPIT_BIN', 'optional', 'The Hypit command, when it is not on PATH.'],
  ['HYPIT_SPEND', 'optional', '"engine" where only the engine runs Hypit (the Container): the engine counts its builds, so the Cloudflare Provider\'s own money gate stands aside. Never on the Mac for Hypit used by hand.'],
  ['POSTING_MODE', 'optional', '"inbox" lets a finished carousel or video be sent to the TikTok inbox as a draft; "direct" posts it (and asks TikTok for video.publish). Anything else: posting is off.'],
  ['TIKTOK_AUDITED', 'optional', '"on" once TikTok has audited the app. Until then a direct post is private (only the account sees it).'],
  ['PUBLIC_MEDIA_BASE', 'optional', 'The public https address TikTok pulls slide images from when a post is sent.'],
  ['ENGINE_PRODUCE_MONTHLY_USD', 'optional', 'The monthly cap on paid videos (30).'],
  ['ENGINE_PICKUP_POLL_MS', 'optional', 'How often a picked-up Hypit build is checked.'],
  ['ENGINE_ADS_COUNT', 'optional', 'How many ad suggestions are written.'],
  ['ENGINE_WINNING_ADS', 'optional', 'Another winning ads library file (data/winning-ads.json).'],
  ['ENGINE_CREATIVE_DIR', 'optional', 'Another creative slip-box folder (creative/).'],
];

// [command, version arguments, what needs it, needed for the core loop, how to read its version]
const TOOLS = [
  ['ffmpeg', ['-version'], 'Radar video packs, productions and carousels', true],
  ['ffprobe', ['-version'], 'Radar video packs and productions', true],
  ['yt-dlp', ['--version'], 'downloading Radar videos (keep it current: yt-dlp -U)', true],
  ['whisper-cli', ['--version'], 'Radar transcripts, with the model file', false],
  ['git', ['--version'], 'pulling the ADC knowledge base', true],
  ['gh', ['--version'], 'the GitHub login git uses for the private knowledge base', false],
  ['zip', ['-v'], 'the all-slides zip of a carousel', false, /This is Zip (\d+\.\d+)/],
  ['hypit', ['--version'], 'paid videos (Productions)', false],
  ['sqlite3', ['--version'], 'database copies with .backup (system/DEPLOY.md)', false],
  ['ngrok', ['version'], 'the tunnel on the Mac; not needed behind Caddy', false],
  ['caddy', ['version'], 'the HTTPS reverse proxy on a server', false],
];

// state: ok, warn (look at it), bad (missing for the core loop) or info. fix: what to do when it is not ok.
const item = (state, name, detail, fix = '', about = '') => ({ state, name, detail, fix, about });

// A tool's version, or '' when it prints none: after the word "version" if it says one (whisper-cli prints library
// paths with numbers first), else the first number. Missing tools are never run.
function version(file, args, re = null) {
  return new Promise(resolve => execFile(file, args, { timeout: 10000, env: process.env }, (err, stdout, stderr) => {
    const out = `${stdout || ''}\n${stderr || ''}`;
    resolve((re || /version[:\s]+v?(\d+\.\d+[\w.+-]*)/i).exec(out)?.[1] || /(\d+\.\d+[\w.+-]*)/.exec(out)?.[1] || '');
  }));
}

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}

const gb = n => `${(n / 1024 ** 3).toFixed(1)} GB`;

async function tools() {
  const found = await Promise.all(TOOLS.map(async ([name, args, use, core, re]) => {
    const p = bin(name);
    if (!p) return item(core ? 'bad' : 'info', name, `missing · ${use}`);
    const v = await version(p, args, re);
    return item('ok', name, `${v || 'found'} · ${p}`);
  }));
  const heic = carousel.heicTool();
  found.push(heic ? item('ok', 'HEIC pictures', `${heic} · ${bin(heic)}`)
    : item('warn', 'HEIC pictures', 'neither sips nor heif-convert', 'apt install libheif-examples libheif-plugin-libde265'));
  return found;
}

function machine() {
  const major = Number(process.versions.node.split('.')[0]);
  const items = [
    item(major >= 24 ? 'ok' : 'bad', 'Node', `${process.version} (needs 24 or newer; the Mac runs 26)`),
    item('info', 'System', `${os.type()} ${os.release()} · ${process.arch} · ${os.cpus().length} CPU · ${gb(os.totalmem())} memory`),
  ];
  if (process.platform === 'linux' && process.arch !== 'x64') items.push(item('warn', 'Processor', `${process.arch}: Google Chrome and Hypit's Chrome Headless Shell exist for x86-64 Linux only`));
  if (process.getuid?.() === 0) items.push(item('warn', 'User', 'running as root', 'Run the engine as its own user (system/DEPLOY.md). Chrome then needs no --no-sandbox.'));
  try {
    const s = fs.statfsSync(DATA_DIR);
    const free = s.bavail * s.bsize;
    items.push(item(free > 5 * 1024 ** 3 ? 'ok' : 'warn', 'Free disk', `${gb(free)} where the data lives`));
  } catch { /* statfs is missing on some file systems */ }
  return items;
}

function env() {
  return ENV.map(([name, group, what]) => {
    const set = Boolean(String(process.env[name] ?? '').trim());
    if (name === 'ENGINE_SECRET_KEY' && secrets.keyStatus() === 'invalid') return item('bad', name, 'set, but not 32 bytes in base64', 'openssl rand -base64 32', what);
    if (name === 'PUBLIC_BASE_URL' && set && !config.baseUrl.startsWith('https://')) return item('warn', name, 'set, not https: the login cookie is not Secure', 'https://<your domain> on a server', what);
    if (name === 'ENGINE_SECRET_KEY' && !set && secrets.postingOn()) return item('bad', name, 'missing, and posting is on (nothing is sent to TikTok without it)', 'openssl rand -base64 32', what);
    if (set) return item('ok', name, 'set', '', what);
    if (group === 'optional') return item('info', name, 'not set (default)', '', what);
    return item('warn', name, group === 'server' ? 'missing (needed on a public server)' : 'missing (demo mode)', what);
  });
}

function data() {
  const dirs = [['Data folder', DATA_DIR], ['Brand files', BRANDS_DIR], ['Backups', path.join(DATA_DIR, 'backups')],
    ['Knowledge base', path.dirname(kb.edition().dir)]];
  const items = dirs.map(([name, dir]) => (fs.existsSync(dir)
    ? item(writable(dir) ? 'ok' : 'bad', name, `${writable(dir) ? 'writable' : 'not writable'} · ${dir}`)
    : item(writable(path.dirname(dir)) ? 'info' : 'bad', name, `not there yet (made on first use) · ${dir}`)));
  const file = (name, f, fix, need = 'warn') => {
    if (!fs.existsSync(f)) return item(need, name, `missing · ${f}`, fix);
    return item('ok', name, `${(fs.statSync(f).size / 1024 ** 2).toFixed(1)} MB · ${f}`);
  };
  items.push(file('Database', path.join(DATA_DIR, 'engine.db'), 'Copy it from the Mac with sqlite3 .backup (system/DEPLOY.md).'));
  items.push(file('Winning ads library', LIBRARY_FILE, 'Copy data/winning-ads.json from the Mac.'));
  return items;
}

// The mascot reference sheets: the active brand's (none for a brand without a mascot), or, from the command line where
// no brand is active, one line per brand that has a mascot, named by number; a brand whose kit does not load is a failure line.
function sheets() {
  const line = (label, found) => item(found ? 'ok' : 'info', label, found ? 'found' : 'missing (only for videos with the mascot)', 'Copy production/hypit/assets from the Mac.');
  if (currentBrand()) {
    const m = mascotOf();
    return m ? [line(`${m.name} reference sheet`, production.readiness().sheet)] : [];
  }
  return all('SELECT id FROM brands ORDER BY id').flatMap(b => {
    let ctx;
    try { ctx = getBrandContext(b.id); } catch (e) {
      if (e instanceof KitError) return [item('bad', `Brand ${b.id}: kit`, e.message, 'Fix the kit rows of this brand (brand_settings kit:*).')];
      return [];
    }
    const m = mascotOf(ctx);
    return m ? [line(`Brand ${b.id}: ${m.name} reference sheet`, fs.existsSync(production.sheetPath(ctx)))] : [];
  });
}

function hypit() {
  const r = production.readiness();
  const provider = fs.existsSync(path.join(production.HYPIT_DIR, 'node_modules', '@feedme', 'provider-cloudflare'));
  return [
    item(r.hypit ? 'ok' : 'warn', 'Hypit CLI', r.hypit ? 'found' : 'missing', 'npm install --global @hypit/hypit@0.2.17'),
    item(r.profile ? 'ok' : 'warn', 'Runtime profile', r.profile ? 'production/hypit/hypit.runtime.json' : 'missing', 'Copy hypit.runtime.example.json to hypit.runtime.json and set the account id.'),
    item(provider ? 'ok' : 'warn', 'Cloudflare Provider', provider ? 'installed in production/hypit' : 'not installed', 'npm install in production/hypit'),
    item(r.font ? 'ok' : 'warn', 'Brand fonts', r.font ? 'Lilita One and Onest, in engine/public/fonts' : 'missing', 'They are in the repository: pull it again.'),
    ...sheets(),
    item(r.cloudflare ? 'ok' : 'warn', 'Cloudflare keys', r.cloudflare ? 'CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are set' : 'missing'),
    item(r.generate ? 'ok' : 'warn', 'Paid videos', r.generate ? 'ready' : `not ready: ${r.missing.join(', ')}`),
  ];
}

function media() {
  const t = toolStatus();
  const chrome = carousel.chromePath();
  const snap = carousel.snapChrome();
  const items = [
    item(t.enabled ? 'ok' : 'warn', 'Radar video pack', t.enabled ? 'on' : process.env.ENGINE_VIDEO_PACK === 'off' ? 'off (ENGINE_VIDEO_PACK=off)' : 'off: yt-dlp, ffmpeg or ffprobe is missing'),
    item(t.transcribe ? 'ok' : 'warn', 'Whisper transcripts', t.transcribe ? `on · model ${MODEL}` : `off: ${t.tools['whisper-cli'] ? '' : 'whisper-cli is missing; '}${t.model ? '' : `no model at ${MODEL}`}`.replace(/; $/, ''),
      'Build whisper.cpp and copy data/models/ggml-small.bin from the Mac (system/DEPLOY.md).'),
    item(chrome ? 'ok' : 'warn', 'Chrome for carousels', chrome ? `${chrome}${carousel.noSandbox() ? ' · without its sandbox' : ''}`
      : snap ? `only the snap Chromium (${snap}), which cannot read the slide pages` : 'missing', 'Install Google Chrome from its .deb (system/DEPLOY.md).'),
  ];
  return items;
}

async function chromeVersion(items) {
  const p = carousel.chromePath();
  if (!p) return items;
  const v = await version(p, ['--version']);
  if (v) items[2].detail = `${v} · ${items[2].detail}`;
  return items;
}

function security() {
  const users = all('SELECT name, password_hash IS NOT NULL AS own, password_set_at FROM users ORDER BY id');
  const without = users.filter(u => !u.own).map(u => u.name);
  const shared = sharedPasswordOn();
  const items = users.map(u => item(u.own ? 'ok' : shared ? 'warn' : 'bad', `Login: ${u.name}`,
    u.own ? `own password since ${u.password_set_at}` : shared ? 'no own password yet (the shared one still works)' : 'no own password, and the shared one is off: cannot log in',
    u.own ? '' : 'A Vetto admin sets it on the Users page, or: npm run password -- <name>'));
  items.push(item(!shared ? 'ok' : without.length ? 'info' : 'warn', 'Shared password',
    shared ? 'on' : !config.sharedPassword ? 'off (ENGINE_SHARED_PASSWORD=off)' : 'off (APP_PASSWORD is not set)',
    shared && !without.length ? 'Everyone has their own password: set ENGINE_SHARED_PASSWORD=off and restart.' : ''));
  const key = secrets.keyStatus();
  const clear = tokensInClear();
  items.push(item(key === 'set' ? 'ok' : key === 'invalid' || secrets.postingOn() ? 'bad' : 'warn', 'TikTok tokens', key === 'set'
    ? (clear ? `${clear} account row${clear === 1 ? '' : 's'} still in clear: restart the app to encrypt ${clear === 1 ? 'it' : 'them'}` : 'encrypted at rest')
    : key === 'invalid' ? 'ENGINE_SECRET_KEY is not 32 bytes in base64' : 'stored in clear (ENGINE_SECRET_KEY is not set)', key === 'set' ? '' : 'openssl rand -base64 32, into ENGINE_SECRET_KEY'));
  const https = config.baseUrl.startsWith('https://');
  items.push(item(https ? 'ok' : 'info', 'Login cookie', `HttpOnly, SameSite=Lax${https ? ', Secure' : '; not Secure, because PUBLIC_BASE_URL is not https'}`));
  items.push(item('info', 'Proxy and address', `trust proxy: ${config.trustProxy} · listens on ${config.host || 'every interface'}:${config.port}`,
    https && !config.host ? 'Behind Caddy, set ENGINE_HOST=127.0.0.1 so nobody reaches the app without https.' : ''));
  return items;
}

// Brands, stage S1 (lib/brand-migrate.js): every brand table has brand_id, and no row is left without a brand.
function brands() {
  const c = brandMigrate.check(db);
  const todo = brandMigrate.pending(db);
  const bad = c.nulls || c.noColumn.length;
  return [
    item(bad ? 'bad' : 'ok', 'Rows without a brand', `${c.nulls} in ${c.tables} brand tables${c.withNulls.length ? ` (${c.withNulls.join(', ')})` : ''}${c.noColumn.length ? ` · without brand_id: ${c.noColumn.join(', ')}` : ''}`,
      'Restart the engine: the brands migration runs at start (a backup is made first).'),
    item(todo.length ? 'warn' : 'ok', 'Brands migration', todo.length ? `${todo.length} step${todo.length === 1 ? '' : 's'} left: ${todo.slice(0, 4).join(', ')}` : 'done',
      'Restart the engine: the brands migration runs at start.'),
  ];
}

// TikTok connections per brand, one line each: kind, mode, last sync, health. Brands are named by number, and the line
// holds no config, secret, account id or handle: those stay in the database.
function connections() {
  const items = [];
  for (const b of all('SELECT id FROM brands ORDER BY id')) {
    for (const c of listConnections(b.id)) {
      const h = c.health;
      items.push(item(h === 'ok' ? 'ok' : h === 'failing' ? 'bad' : 'info', `Brand ${b.id}: ${c.kind}`,
        `${c.config?.demo ? 'demo' : 'real'} · last sync ${c.last_sync_at || 'never'} · ${h}`,
        h === 'failing' ? 'Open /tiktok to see the reason, then reconnect.' : ''));
    }
  }
  return items.length ? items : [item('info', 'TikTok connections', 'none yet')];
}

function knowledge() {
  const st = kb.status();
  const fallback = st.lang !== kb.KB_LANG;
  return [item(st.cloned && !fallback ? 'ok' : 'warn', 'ADC knowledge base', `${st.cloned ? 'cloned' : 'not cloned yet'} · ${st.repo} (${st.lang === 'en' ? 'English' : 'Romanian'})${kb.syncEnabled() ? ', pulled every 6 hours' : ', sync off'}${st.error ? ` · ${st.error}` : ''}`,
    fallback ? `The English edition (${kb.EDITIONS.en}) is private: set ENGINE_KB_TOKEN to a read-only GitHub token (a secret), or give git a GitHub login (gh auth login, then gh auth setup-git).`
      : st.cloned ? '' : 'Copy data/knowledge from the Mac, or give git a GitHub login (gh auth login, then gh auth setup-git).'),
  item('ok', 'ADC note choice', picker.enabled('content') ? `${picker.MODEL} picks the notes for content and campaigns` : picker.enabled('campaign')
    ? `content: word matching; campaign room: ${picker.MODEL} picks, the curated notes if it fails` : 'word matching for content; the curated notes for the campaign room (Claude in demo mode, or ENGINE_KB_PICK=off)')];
}

export async function report() {
  return {
    at: new Date().toISOString(),
    sections: [
      { title: 'Machine', items: machine() },
      { title: 'Tools', items: await tools() },
      { title: 'Video, transcripts and carousels', items: await chromeVersion(media()) },
      { title: 'Hypit (paid videos)', items: hypit() },
      { title: 'Data', items: data() },
      { title: 'Logins and secrets', items: security() },
      { title: 'Brands', items: brands() },
      { title: 'TikTok connections', items: connections() },
      { title: 'Knowledge base', items: knowledge() },
      { title: 'Environment (names only, never values)', items: env() },
    ],
  };
}

const MARK = { ok: 'ok  ', warn: 'warn', bad: 'MISS', info: '·   ' };
export function text(r) {
  const out = [`Vetto doctor · ${r.at}`];
  for (const s of r.sections) {
    out.push('', s.title);
    for (const i of s.items) out.push(`  ${MARK[i.state]}  ${i.name}: ${i.detail}${i.fix && i.state !== 'ok' ? `\n          → ${i.fix}` : ''}`);
  }
  const n = st => r.sections.flatMap(s => s.items).filter(i => i.state === st).length;
  out.push('', `${n('bad')} missing, ${n('warn')} to look at.`);
  return out.join('\n');
}
