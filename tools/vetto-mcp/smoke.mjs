#!/usr/bin/env node
// Every tool of the Vetto MCP against a real Vetto, through the server itself (30 Nov 2026), on a THROWAWAY brand: it
// writes a stage, a veto and an approval, a scan, a link, an experiment with two arms and their days, and a $0 cost.
// Nothing paid: vetto_recommend runs only with --paid (one Claude call in Vetto, a few cents) and the scan is the free
// one. vetto_create_brand runs only with --create (it makes a brand owned by the key's person, and keeps its key in
// VETTO_KEYS_FILE).
//
//   VETTO_URL=https://staging.vetto.world VETTO_KEYS="smoke-x=KEY" node tools/vetto-mcp/smoke.mjs --throwaway smoke-x [--paid] [--create] [--account <handle>]
//
// It prints one line per tool: works or not, and what it answered. Keys are never printed.
import { spawn } from 'node:child_process';
import path from 'node:path';

const args = process.argv.slice(2);
const slug = args[args.indexOf('--throwaway') + 1];
if (!args.includes('--throwaway') || !slug) {
  console.error('Name the throwaway brand: --throwaway <slug>. It writes test data into that brand.');
  process.exit(2);
}
const paid = args.includes('--paid'), create = args.includes('--create');
const child = spawn(process.execPath, [path.join(import.meta.dirname, 'server.mjs')], { env: process.env, stdio: ['pipe', 'pipe', 'inherit'] });
const seen = new Map();
let buf = '', n = 0, wake = null;
child.stdout.on('data', d => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) { const m = JSON.parse(l); seen.set(m.id, m); } }
  wake?.();
});
async function ask(method, params) {
  const id = ++n;
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  for (const end = Date.now() + 120000; Date.now() < end;) {
    if (seen.has(id)) return seen.get(id);
    await new Promise(r => { wake = r; setTimeout(r, 200); });
  }
  throw new Error('no answer in 2 minutes');
}
const rows = [];
async function tool(name, a = {}, pick = x => x) {
  const t0 = Date.now();
  try {
    const r = (await ask('tools/call', { name, arguments: { brand: slug, ...a } })).result;
    const text = r.content[0].text;
    if (r.isError) { rows.push([name, 'NO', text.slice(0, 160)]); return null; }
    const out = JSON.parse(text);
    rows.push([name, 'yes', `${String(pick(out) ?? '').slice(0, 120)} (${Date.now() - t0} ms)`]);
    return out;
  } catch (e) { rows.push([name, 'NO', e.message]); return null; }
}

const day = new Date().toISOString().slice(0, 10);
const tag = Date.now().toString(36).slice(-5);
try {
  const init = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '0' } });
  const tools = (await ask('tools/list', {})).result.tools.map(t => t.name);
  console.log(`Vetto MCP ${init.result.serverInfo.version}, ${tools.length} tools, against ${process.env.VETTO_URL || 'https://staging.vetto.world'}, brand ${slug}\n`);

  await tool('vetto_brands', {}, x => x.map(b => `${b.slug}: ${b.you?.role || b.error}`).join(', '));
  await tool('vetto_insights', {}, x => x.headline);
  await tool('vetto_test_file', {}, x => `next ${x.next?.stage}, spend $${x.spend_this_month.total_usd} of $${x.spend_this_month.cap_usd}`);
  await tool('vetto_method', { stage: 'research' }, x => `${x.method.rules.length} rules`);
  await tool('vetto_save_stage', { stage: 'research', summary: `Smoke ${tag}`, body: { scope: ['brand'], why_scope: 'smoke test', findings: { brand: [{ text: 'A smoke finding', source: 'https://example.com' }] } }, sources: ['https://example.com'] }, x => `v${x.saved.version}, missing ${x.missing.length}`);
  await tool('vetto_decide', { stage: 'research', verdict: 'vetoed', reason: 'Smoke test veto' }, x => x.status || 'vetoed');
  if (paid) await tool('vetto_recommend', { stage: 'research', ask: 'A short smoke-test version, please.' }, x => `v${x.saved.version} by ${x.saved.author}`);
  else rows.push(['vetto_recommend', 'skipped', 'paid (a few cents): run with --paid after a yes']);
  await tool('vetto_decide', { stage: 'research', verdict: 'approved' }, x => x.status || 'approved');
  await tool('vetto_stage', { stage: 'research' }, x => (x.long ? 'outline' : `latest v${x.latest?.version}`));
  let scan = await tool('vetto_scan_start', { link: 'example.com', name: 'Example' }, x => `scan ${x.scan.id} ${x.scan.status}`);
  if (scan) {
    for (let i = 0; i < 24 && scan?.scan?.status === 'running'; i++) { await new Promise(r => setTimeout(r, 5000)); scan = (await ask('tools/call', { name: 'vetto_scan', arguments: { brand: slug, id: scan.scan.id } })).result; scan = scan.isError ? null : JSON.parse(scan.content[0].text); }
    await tool('vetto_scan', { id: scan?.scan?.id }, x => `scan ${x.scan.id} ${x.scan.status}`);
    const item = scan?.scan?.bundle?.content?.[0]?.url;
    const ch = scan?.scan?.found?.lines?.[0]?.key;
    if (item || ch) {
      await tool('vetto_scan_mark', { id: scan.scan.id, kind: item ? 'item' : 'channel', key: item || ch, mark: 'veto' }, () => 'marked');
      await tool('vetto_scan_update', { id: scan.scan.id }, x => `rewritten: ${x.scan?.status}`);
    } else rows.push(['vetto_scan_mark', 'skipped', 'the scan found nothing to mark'], ['vetto_scan_update', 'skipped', 'nothing marked']);
  }
  await tool('vetto_make_link', { code: `smk_${tag}`, label: 'Smoke', kind: 'other', target: 'https://example.com' }, x => x.link.url);
  await tool('vetto_links', {}, x => `${x.links.length} links`);
  const e = await tool('vetto_start_experiment', { name: `Smoke ${tag}`, outcome: 'Order', value_each: 10 }, x => `experiment ${x.experiment.id}`);
  if (e) {
    const id = e.experiment.id;
    await tool('vetto_update_experiment', { id, question: 'Does the smoke test work?', status: 'paused' }, x => x.experiment.status);
    const A = await tool('vetto_add_arm', { experiment_id: id, label: 'A', code: `smk_${tag}_a`, target: 'https://example.com' }, x => x.arm.url);
    const B = await tool('vetto_add_arm', { experiment_id: id, label: 'B', code: `smk_${tag}_b`, target: 'https://example.com' }, x => x.arm.url);
    if (A) await tool('vetto_save_day', { code: A.arm.code, day, spend: 0, impressions: 0, outcomes: 0 }, x => `saved ${x.saved.day}`);
    if (B) await tool('vetto_stop_arm', { arm_id: B.arm.id }, x => `stopped ${x.stopped}`);
    await tool('vetto_update_experiment', { id, status: 'stopped' }, x => x.experiment.status);
  }
  await tool('vetto_experiments', {}, x => `${x.experiments.length} experiments`);
  await tool('vetto_scoreboard', {}, x => `${x.length} rows`);
  await tool('vetto_spend_check', { usd: 0.01 }, x => `allowed ${x.allowed}`);
  await tool('vetto_cost', { what: `Smoke ${tag} (nothing paid)`, provider: 'none', usd: 0 }, x => `cost ${x.cost.id}`);
  await tool('vetto_spend', {}, x => `$${x.total_usd} of $${x.cap_usd}`);
  // a piece (phase 4, part A): in a new batch on the brand's account (--account <handle> when it has several), moved,
  // a file linked, a $0 cost, read back with its history
  const acc = args.includes('--account') ? args[args.indexOf('--account') + 1] : undefined;
  const np = await tool('vetto_new_piece', { kind: 'static', made_in: 'claude', made_with: 'smoke', subject: `Smoke ${tag}`, ...(acc ? { account: acc } : {}), script: 'A smoke piece' }, x => `${x.piece.id} ${x.piece.code}: ${x.piece.state_label}`);
  if (np) {
    const id = np.piece.id;
    await tool('vetto_piece_state', { id, state: 'generated' }, x => x.piece.state_label);
    await tool('vetto_piece_files', { id, files: [{ url: 'https://example.com/smoke.png', role: 'final' }] }, x => `${x.piece.files.length} file(s)`);
    await tool('vetto_piece_cost', { id, what: `Smoke ${tag} (nothing paid)`, provider: 'none', usd: 0 }, x => `$${x.piece.cost_usd}`);
    await tool('vetto_pieces', { id }, x => `${x.piece.history.length} states: ${x.piece.history.map(h => h.to).join(' → ')}`);
  }
  await tool('vetto_brand_questions', {}, x => `${x.questions.length} questions`);
  if (create) await tool('vetto_create_brand', { name: `Smoke ${tag}`, answers: { sell: { pick: ['service'], text: 'A smoke test' } } }, x => `made ${x.slug}`);
  else rows.push(['vetto_create_brand', 'skipped', 'makes a brand: run with --create']);
} finally {
  child.kill();
  const w = Math.max(...rows.map(r => r[0].length));
  for (const [t, ok, note] of rows) console.log(`${t.padEnd(w)}  ${ok.padEnd(7)}  ${note}`);
  const bad = rows.filter(r => r[1] === 'NO').length;
  console.log(`\n${rows.filter(r => r[1] === 'yes').length} work, ${bad} fail, ${rows.filter(r => r[1] === 'skipped').length} skipped.`);
  process.exitCode = bad ? 1 : 0;
}
