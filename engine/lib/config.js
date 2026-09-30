import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = process.env.ENGINE_ENV_FILE || path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export const DATA_DIR = path.resolve(process.env.ENGINE_DATA_DIR || path.join(ROOT, 'data'));
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function persistentSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const file = path.join(DATA_DIR, '.session-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

const env = process.env;
export const config = {
  port: Number(env.PORT || 8787),
  baseUrl: (env.PUBLIC_BASE_URL || `http://localhost:${env.PORT || 8787}`).replace(/\/$/, ''),
  appPassword: env.APP_PASSWORD || '',
  sessionSecret: persistentSecret(),
  tiktok: {
    clientKey: env.TIKTOK_CLIENT_KEY || '',
    clientSecret: env.TIKTOK_CLIENT_SECRET || '',
    scopes: (env.TIKTOK_SCOPES || 'user.info.basic,video.list,video.upload').replace(/\s/g, ''),
  },
  claude: {
    apiKey: env.ANTHROPIC_API_KEY || '',
    model: env.CLAUDE_MODEL || 'claude-sonnet-5',
    synthModel: env.CLAUDE_SYNTH_MODEL || 'claude-opus-5-5',
  },
  oembed: env.ENGINE_OEMBED !== 'off',
};

export const modes = {
  tiktok: config.tiktok.clientKey && config.tiktok.clientSecret ? 'real' : 'demo',
  claude: config.claude.apiKey ? 'real' : 'demo',
};

export const redirectUri = () => `${config.baseUrl}/auth/tiktok/callback`;
