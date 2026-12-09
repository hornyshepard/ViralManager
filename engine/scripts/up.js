// One command after a laptop restart: starts the app and, if PUBLIC_BASE_URL is an ngrok address, the tunnel.
// Restarts the app if it crashes, and keeps the Mac from sleeping while it runs. Ctrl-C stops everything.
// On a server, systemd starts the app instead (system/DEPLOY.md). Here the tunnel is optional: it starts only for an
// ngrok address, and ENGINE_TUNNEL=off skips it; the stay-awake part runs on macOS only.
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = process.env.ENGINE_ENV_FILE || path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const base = process.env.PUBLIC_BASE_URL || '';
const port = process.env.PORT || '8787';
const host = (() => { try { return new URL(base).host; } catch { return ''; } })();

const children = [];
const prefix = (name, stream) => stream.on('data', d => String(d).split('\n').filter(Boolean).forEach(l => console.log(`[${name}] ${l}`)));

function startApp(attempt = 0) {
  const app = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: process.env });
  children.push(app);
  prefix('app', app.stdout); prefix('app', app.stderr);
  app.on('exit', code => {
    if (stopping) return;
    const wait = Math.min(30, 2 ** attempt);
    console.log(`[app] stopped (code ${code}). Restarting in ${wait}s…`);
    setTimeout(() => startApp(attempt + 1), wait * 1000);
  });
}

function startTunnel() {
  if (process.env.ENGINE_TUNNEL === 'off') { console.log('[tunnel] off (ENGINE_TUNNEL=off).'); return; }
  if (!/ngrok/.test(host)) { console.log('[tunnel] none: PUBLIC_BASE_URL is not an ngrok address. On a server, Caddy serves it; on the Mac, start your tunnel yourself.'); return; }
  try { execFileSync('which', ['ngrok'], { stdio: 'ignore' }); } catch { console.log('[tunnel] ngrok is not installed.'); return; }
  const t = spawn('ngrok', ['http', port, `--url=${host}`, '--log=stdout', '--log-format=logfmt'], { env: process.env });
  children.push(t);
  t.stdout.on('data', d => { for (const l of String(d).split('\n')) if (/lvl=(eror|crit)|started tunnel|url=/.test(l)) console.log(`[tunnel] ${l}`); });
  prefix('tunnel', t.stderr);
  t.on('exit', code => { if (!stopping) console.log(`[tunnel] stopped (code ${code}). Check the ngrok tab or run it again.`); });
}

// macOS: hold a "no sleep" assertion for as long as this script runs (caffeinate ends with it; no settings change).
// -i idle sleep, -m disk sleep, -s system sleep on power. A closed lid on battery still sleeps.
function stayAwake() {
  if (process.platform !== 'darwin' || process.env.ENGINE_ALLOW_SLEEP === '1') return;
  const c = spawn('caffeinate', ['-ims', '-w', String(process.pid)], { stdio: 'ignore' });
  children.push(c);
  c.on('error', () => console.log('[power] caffeinate is not available; the Mac may sleep.'));
  console.log('[power] The Mac stays awake while the Engine runs. Keep the lid open; on battery it will still sleep if the lid closes.');
}

let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopping = true; children.forEach(c => c.kill('SIGTERM')); process.exit(0); });

console.log(`Starting the Vetto engine on port ${port}${base ? ` · public address ${base}` : ''}`);
stayAwake();
startApp();
startTunnel();
