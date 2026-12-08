// Scrape Creators data on YOUR OWN account: disk cache (a repeat call is free) + hard USD cap per study folder.
// Two ways in, read from the environment or from ~/.vetto/config.env (see the plugin's config.example.env):
//   TREG_TOKEN              through treg (treg.to), which bills the real cost of every call (the Vetto team's way);
//   SCRAPECREATORS_API_KEY  straight to Scrape Creators; the cost per call is an estimate (SC_USD_PER_CALL, default
//                           0.002): check your plan's price.
// treg wins when both are set. The token or key is never printed.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';

function setting(name) {
  if (process.env[name]) return process.env[name].trim();
  const f = process.env.VETTO_ENV_FILE || path.join(os.homedir(), '.vetto', 'config.env');
  if (!fs.existsSync(f)) return '';
  return (fs.readFileSync(f, 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm')) || [])[1]?.trim().replace(/^["']|["']$/g, '') || '';
}

export function client(outDir, capUsd) {
  const raw = path.join(outDir, 'raw'); fs.mkdirSync(raw, { recursive: true });
  const treg = setting('TREG_TOKEN');
  const key = treg ? '' : setting('SCRAPECREATORS_API_KEY');
  if (!treg && !key) throw new Error('No TREG_TOKEN or SCRAPECREATORS_API_KEY (set one in ~/.vetto/config.env).');
  const per = Number(process.env.SC_USD_PER_CALL || 0.002);
  const spendFile = path.join(outDir, process.env.TJ_SPEND || 'spend.json');
  const spend = () => (fs.existsSync(spendFile) ? JSON.parse(fs.readFileSync(spendFile)) : { usd: 0, calls: 0 });
  async function sc(p, params) {
    const qs = new URLSearchParams(params).toString();
    const file = path.join(raw, crypto.createHash('sha1').update(p + '?' + qs).digest('hex').slice(0, 16) + '.json');
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file));
    const s = spend(); if (s.usd >= capUsd) throw new Error(`cap ${capUsd} USD reached (${s.usd.toFixed(4)})`);
    const res = treg
      ? await fetch(`https://treg.to/call/scrapecreators${p}?${qs}`, { headers: { 'X-Treg-Token': treg, 'X-Treg-Route-Max-Cost': '0.02', accept: 'application/json' }, signal: AbortSignal.timeout(60000) })
      : await fetch(`https://api.scrapecreators.com${p}?${qs}`, { headers: { 'x-api-key': key, accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
    const s2 = spend();
    s2.usd += treg ? Number(res.headers.get('x-treg-cost-micro') || 0) / 1e6 : per;
    s2.calls++; fs.writeFileSync(spendFile, JSON.stringify(s2));
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.success === false) throw new Error(`${p} ${res.status} ${JSON.stringify(json)?.slice(0, 200)}`);
    fs.writeFileSync(file, JSON.stringify({ _req: { p, params }, ...json }));
    return json;
  }
  return { sc, spend, via: treg ? 'treg' : 'scrapecreators' };
}
