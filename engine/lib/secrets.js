// Secrets at rest: AES-256-GCM with a key from the environment, ENGINE_SECRET_KEY (32 bytes in base64, made with
// `openssl rand -base64 32`). A sealed value reads "enc:v1:<iv>:<tag>:<data>" (base64url). The field name goes in as
// additional data, so a sealed access token cannot be moved into the refresh token's place.
// Without the key the app keeps working: values stay in clear, and the start-up log and the doctor say so.
// The key is read on every call, so a test (or a restart with a new .env) sees the current value.
import crypto from 'node:crypto';
import './config.js'; // loads .env before the key is read

const PREFIX = 'enc:v1:';

export class SecretError extends Error {}

// 'set', 'missing', or 'invalid' (set, but not 32 bytes once decoded). Never the value.
export function keyStatus() {
  const v = String(process.env.ENGINE_SECRET_KEY || '').trim();
  if (!v) return 'missing';
  return Buffer.from(v, 'base64').length === 32 ? 'set' : 'invalid';
}

function key() {
  const status = keyStatus();
  if (status === 'invalid') throw new SecretError('ENGINE_SECRET_KEY must be 32 bytes in base64. Make one with: openssl rand -base64 32');
  return status === 'set' ? Buffer.from(String(process.env.ENGINE_SECRET_KEY).trim(), 'base64') : null;
}

export const isSealed = v => typeof v === 'string' && v.startsWith(PREFIX);

// Seals a value for one field. Empty values, sealed values and (without a key) everything else come back unchanged.
export function seal(plain, field) {
  if (plain === null || plain === undefined || plain === '' || isSealed(plain)) return plain;
  const k = key();
  if (!k) return plain;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  c.setAAD(Buffer.from(field));
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `${PREFIX}${iv.toString('base64url')}:${c.getAuthTag().toString('base64url')}:${data.toString('base64url')}`;
}

// Opens a sealed value. A value in clear (written before the key was set) comes back as it is.
export function open(value, field) {
  if (!isSealed(value)) return value;
  const k = key();
  if (!k) throw new SecretError('The TikTok tokens are encrypted, but ENGINE_SECRET_KEY is not set. Put the same key back in .env and restart, or connect TikTok again.');
  try {
    const [iv, tag, data] = value.slice(PREFIX.length).split(':').map(p => Buffer.from(p || '', 'base64url'));
    if (iv.length !== 12 || tag.length !== 16) throw new Error('malformed');
    const d = crypto.createDecipheriv('aes-256-gcm', k, iv, { authTagLength: 16 });
    d.setAAD(Buffer.from(field));
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch {
    throw new SecretError('A stored secret cannot be read with this ENGINE_SECRET_KEY (a different key, or the value was changed). Connect TikTok again.');
  }
}
