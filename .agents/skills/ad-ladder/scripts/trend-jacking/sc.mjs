// Scrape Creators through treg: disk cache (a repeat call is free) + hard USD cap per study folder.
// Needs TREG_TOKEN in engine/.env of the main checkout (or in the environment).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';

export function client(outDir, capUsd) {
  const raw = path.join(outDir, 'raw'); fs.mkdirSync(raw, { recursive: true });
  let token = process.env.TREG_TOKEN || '';
  if (!token) {
    for (const f of [process.env.VETTO_ENV, '/Users/dumitrubabara/Downloads/ViralManager/engine/.env', path.resolve('engine/.env')].filter(Boolean)) {
      if (fs.existsSync(f)) { token = (fs.readFileSync(f, 'utf8').match(/^TREG_TOKEN=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '') || ''; if (token) break; }
    }
  }
  if (!token) throw new Error('No TREG_TOKEN (engine/.env of the main checkout).');
  const spendFile = path.join(outDir, process.env.TJ_SPEND || 'spend.json');
  const spend = () => (fs.existsSync(spendFile) ? JSON.parse(fs.readFileSync(spendFile)) : { usd: 0, calls: 0 });
  async function sc(p, params) {
    const qs = new URLSearchParams(params).toString();
    const file = path.join(raw, crypto.createHash('sha1').update(p + '?' + qs).digest('hex').slice(0, 16) + '.json');
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file));
    const s = spend(); if (s.usd >= capUsd) throw new Error(`cap ${capUsd} USD reached (${s.usd.toFixed(4)})`);
    const res = await fetch(`https://treg.to/call/scrapecreators${p}?${qs}`, { headers: { 'X-Treg-Token': token, 'X-Treg-Route-Max-Cost': '0.02', accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
    const s2 = spend(); s2.usd += Number(res.headers.get('x-treg-cost-micro') || 0) / 1e6; s2.calls++; fs.writeFileSync(spendFile, JSON.stringify(s2));
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.success === false) throw new Error(`${p} ${res.status} ${JSON.stringify(json)?.slice(0, 200)}`);
    fs.writeFileSync(file, JSON.stringify({ _req: { p, params }, ...json }));
    return json;
  }
  return { sc, spend };
}
