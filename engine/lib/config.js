import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = process.env.ENGINE_ENV_FILE || path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// The Login Kit scopes asked at sign-in. user.info.stats (followers) is asked only with TIKTOK_REQUEST_STATS=1, once the app
// is approved for it: an unapproved scope can make every sign-in fail. TIKTOK_SCOPES, when set, is used as it is, except
// video.publish: it is asked only when POSTING_MODE=direct (a direct post is the only thing that needs it).
export function tiktokScopes(e) {
  const base = (e.TIKTOK_SCOPES || 'user.info.basic,video.list,video.upload').replace(/\s/g, '');
  const withStats = e.TIKTOK_REQUEST_STATS === '1' && !e.TIKTOK_SCOPES && !base.includes('user.info.stats') ? base.replace('user.info.basic', 'user.info.basic,user.info.stats') : base;
  const list = withStats.split(',').filter(s => s && s !== 'video.publish');
  if (e.POSTING_MODE === 'direct') list.push('video.publish');
  return list.join(',');
}

export const DATA_DIR = path.resolve(process.env.ENGINE_DATA_DIR || path.join(ROOT, 'data'));
// A brand's files are under DATA_DIR/brands/<id>/ (lib/brand-files.js, the only module that builds their paths).
fs.mkdirSync(DATA_DIR, { recursive: true });

function persistentSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const file = path.join(DATA_DIR, '.session-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

// Express "trust proxy": which hops may set X-Forwarded-For. 'loopback' fits a proxy on the same machine (Caddy, or the
// ngrok agent on the Mac); a number counts hops, anything else is a list of addresses or subnets.
const trustProxy = v => (/^\d+$/.test(v) ? Number(v) : v);

const env = process.env;
export const config = {
  port: Number(env.PORT || 8787),
  // Empty: every interface (the Mac answers on Wi-Fi). On a server: 127.0.0.1, so only the reverse proxy reaches the app.
  host: env.ENGINE_HOST || undefined,
  trustProxy: trustProxy(env.ENGINE_TRUST_PROXY || 'loopback'),
  baseUrl: (env.PUBLIC_BASE_URL || `http://localhost:${env.PORT || 8787}`).replace(/\/$/, ''),
  // The team's shared password, for whoever has no password of their own yet. ENGINE_SHARED_PASSWORD=off ends it.
  appPassword: env.APP_PASSWORD || '',
  sharedPassword: env.ENGINE_SHARED_PASSWORD !== 'off',
  sessionSecret: persistentSecret(),
  tiktok: {
    clientKey: env.TIKTOK_CLIENT_KEY || '',
    clientSecret: env.TIKTOK_CLIENT_SECRET || '',
    scopes: tiktokScopes(env),
  },
  // TikTok for Business (business-api.tiktok.com): one developer app for the ad accounts and the TikTok accounts that
  // brands connect (lib/connections.js). Not the Login Kit app above.
  tiktokBiz: {
    appId: env.TIKTOK_BIZ_APP_ID || '',
    appSecret: env.TIKTOK_BIZ_APP_SECRET || '',
  },
  // Instagram API with Instagram Login (lib/instagram.js): the Meta app's Instagram app id and secret.
  instagram: {
    appId: env.INSTAGRAM_APP_ID || '',
    appSecret: env.INSTAGRAM_APP_SECRET || '',
  },
  claude: {
    apiKey: env.ANTHROPIC_API_KEY || '',
    model: env.CLAUDE_MODEL || 'claude-sonnet-5-5',
    synthModel: env.CLAUDE_SYNTH_MODEL || 'claude-opus-5-5',
  },
  // With a key, the text calls go through OpenRouter on this one model instead of the Anthropic API (lib/claude/openrouter.js).
  openrouter: {
    apiKey: env.OPENROUTER_API_KEY || '',
    model: env.OPENROUTER_MODEL || 'anthropic/claude-haiku-5.5',
  },
  oembed: env.ENGINE_OEMBED !== 'off',
  // "off" sends pages and files uncompressed: the way back from lib/compress.js without a code change (needs a restart).
  compression: env.ENGINE_COMPRESSION !== 'off',
};

export const modes = {
  tiktok: config.tiktok.clientKey && config.tiktok.clientSecret ? 'real' : 'demo',
  tiktokBiz: config.tiktokBiz.appId && config.tiktokBiz.appSecret ? 'real' : 'demo',
  claude: config.claude.apiKey || config.openrouter.apiKey ? 'real' : 'demo',
};

export const redirectUri = () => `${config.baseUrl}/auth/tiktok/callback`;
export const instagramRedirectUri = () => `${config.baseUrl}/auth/instagram/callback`;
export const bizRedirectUri = kind => `${config.baseUrl}/connections/${kind.replace('_', '-')}/callback`;
