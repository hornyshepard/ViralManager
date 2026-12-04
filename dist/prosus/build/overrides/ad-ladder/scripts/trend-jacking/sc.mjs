// Scrape Creators on YOUR OWN key: disk cache (a repeat call is free) + hard USD cap per study folder.
// Needs SCRAPECREATORS_API_KEY in the environment or in ~/.vetto/config.env (see the plugin's config.example.env).
// The key is never printed. Cost per call is an estimate (SC_USD_PER_CALL, default 0.002): check your plan's price.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';

function key() {
  if (process.env.SCRAPECREATORS_API_KEY) return process.env.SCRAPECREATORS_API_KEY.trim();
  const f = process.env.VETTO_ENV_FILE || path.join(os.homedir(), '.vetto', 'config.env');
  if (!fs.existsSync(f)) return '';
  return (fs.readFileSync(f, 'utf8').match(/^SCRAPECREATORS_API_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '') || '';
}

export function client(outDir, capUsd) {
  const raw = path.join(outDir, 'raw'); fs.mkdirSync(raw, { recursive: true });
  const token = key();
  if (!token) throw new Error('No SCRAPECREATORS_API_KEY (set it in ~/.vetto/config.env; get one at scrapecreators.com).');
  const per = Number(process.env.SC_USD_PER_CALL || 0.002);
  const spendFile = path.join(outDir, process.env.TJ_SPEND || 'spend.json');
  const spend = () => (fs.existsSync(spendFile) ? JSON.parse(fs.readFileSync(spendFile)) : { usd: 0, calls: 0 });
  async function sc(p, params) {
    const qs = new URLSearchParams(params).toString();
    const file = path.join(raw, crypto.createHash('sha1').update(p + '?' + qs).digest('hex').slice(0, 16) + '.json');
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file));
    const s = spend(); if (s.usd >= capUsd) throw new Error(`cap ${capUsd} USD reached (${s.usd.toFixed(4)})`);
    const res = await fetch(`https://api.scrapecreators.com${p}?${qs}`, { headers: { 'x-api-key': token, accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
    const s2 = spend(); s2.usd += per; s2.calls++; fs.writeFileSync(spendFile, JSON.stringify(s2));
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.success === false) throw new Error(`${p} ${res.status} ${JSON.stringify(json)?.slice(0, 200)}`);
    fs.writeFileSync(file, JSON.stringify({ _req: { p, params }, ...json }));
    return json;
  }
  return { sc, spend };
}
