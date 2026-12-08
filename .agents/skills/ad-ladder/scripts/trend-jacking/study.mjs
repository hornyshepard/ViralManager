// Collect the last N posts of one or more Instagram accounts for a trend-jacking study.
// node study.mjs --out <dir> --brand SLUG --cap 1.0 --n 30 --pages 3 --top-pages 8 [--estimate] handle1 handle2 ...
// The comments are paid (treg). Before any of them Vetto is asked whether the brand's cap allows --cap (the most this
// run may spend); after the run, success or failure, what it spent is written into Vetto (tools/vetto-cost/vetto_cost.py,
// system/COST-RECORD.md). --brand SLUG, or VETTO_BRAND. VETTO_COST=off runs without the check (the cost waits for flush).
// Steps: posts grid + reels tab (merged, newest first) -> manifest -> media download (free) -> comments (paid, capped).
// Then run: python3 -I process.py <dir>/<handle>/posts/*   (frames, cuts, loudness, Whisper, Shazam; free, local)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { client } from './sc.mjs';
const a = process.argv.slice(2); const opt = k => { const i = a.indexOf('--' + k); if (i < 0) return null; const v = a[i + 1]; a.splice(i, 2); return v; };
const flag = k => { const i = a.indexOf('--' + k); if (i < 0) return false; a.splice(i, 1); return true; };
const out = path.resolve(opt('out') || 'trend-study'), cap = Number(opt('cap') || 1), N = Number(opt('n') || 30);
const pages = Number(opt('pages') || 3), topPages = Number(opt('top-pages') || 8), estimate = flag('estimate');
const brand = opt('brand') || process.env.VETTO_BRAND || '';
const handles = a;
if (!handles.length) { console.error('usage: node study.mjs --out DIR [--cap 1] [--n 30] [--estimate] handle ...'); process.exit(1); }
const PER = 0.00188; // USD per treg call that returns data (Nov 2026)
if (estimate) {
  const calls = handles.length * (Math.ceil((N + 3) / 12) * 2 + N * pages + 5 * (topPages - pages));
  console.log(`~${calls} calls x ${PER} USD = ~${(calls * PER).toFixed(2)} USD (cap ${cap}). Media, frames, transcript, song ID are free.`); process.exit(0);
}
const { sc, spend } = client(out, cap);
// Vetto's money gate: the one cost record (tools/vetto-cost), from the repo this skill was read from, else the main checkout.
const here = path.dirname(fileURLToPath(import.meta.url));
const costPy = [path.join(here, '../../../../../tools/vetto-cost/vetto_cost.py'), '/Users/dumitrubabara/Downloads/ViralManager/tools/vetto-cost/vetto_cost.py'].find(f => fs.existsSync(f));
const vettoCost = (...args) => execFileSync('python3', ['-I', costPy, ...args], { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
if (!costPy) { console.error('STOP: tools/vetto-cost/vetto_cost.py is missing: update the checkout before a paid study.'); process.exit(2); }
if (!brand) { console.error('STOP: name the brand that pays (--brand SLUG or VETTO_BRAND).'); process.exit(2); }
try { vettoCost('check', '--brand', brand, '--usd', String(cap)); } catch { console.error(`STOP, not run: the brand's cap does not allow up to ${cap} USD (see above).`); process.exit(2); }
const startUsd = spend().usd;
let failed = false;
process.on('exit', code => {   // success or failure: what this run spent goes into Vetto (treg bills failed calls too)
  const usd = Math.round((spend().usd - startUsd) * 1e4) / 1e4;
  if (usd <= 0) return;
  try { vettoCost('record', '--brand', brand, '--usd', String(usd), '--provider', 'treg', '--what', `ad-ladder: trend study ${handles.join(', ')}`.slice(0, 180), ...(failed || code ? ['--failed'] : [])); }
  catch { console.error(`Vetto: ${usd} USD not written: run vetto_cost.py record by hand.`); }
});
process.on('uncaughtException', e => { failed = true; console.error(e); process.exit(1); });
process.on('unhandledRejection', e => { failed = true; console.error(e); process.exit(1); });
const get = (u, f) => { if (!u || fs.existsSync(f)) return; try { execFileSync('curl', ['-sSL', '--max-time', '120', '-o', f, u]); } catch { console.error('download failed', f); } };
for (const h of handles) {
  const items = [];
  let cursor = '';
  while (items.length < N + 3) { const p = { handle: h }; if (cursor) p.next_max_id = cursor; const j = await sc('/v2/instagram/user/posts', p); items.push(...j.items); cursor = j.next_max_id; if (!j.more_available || !cursor) break; }
  let max = '', reels = [];
  while (reels.length < N + 3) { const p = { handle: h }; if (max) p.max_id = max; const j = await sc('/v1/instagram/user/reels', p); reels.push(...j.items.map(x => x.media || x)); if (!j.paging_info?.more_available) break; max = j.paging_info.max_id; }
  const m = new Map(); for (const x of [...items, ...reels]) if (!m.has(x.code)) m.set(x.code, x);
  const posts = [...m.values()].sort((x, y) => y.taken_at - x.taken_at).slice(0, N).map((x, i) => {
    const cm = x.clips_metadata || {}, mi = cm.music_info?.music_asset_info, os = cm.original_sound_info;
    return { n: i + 1, code: x.code, url: `https://www.instagram.com/${x.product_type === 'clips' ? 'reel' : 'p'}/${x.code}/`, type: x.product_type,
      date: new Date(x.taken_at * 1000).toISOString().slice(0, 16), views: x.ig_play_count || x.play_count || null, likes: x.like_count, comments: x.comment_count,
      duration: x.video_duration || null, slides: x.carousel_media_count || 0, caption: x.caption?.text || '',
      audio: { type: cm.audio_type || null, music: mi ? { title: mi.title, artist: mi.display_artist } : null, original: os ? { title: os.original_audio_title, by: os.ig_artist?.username } : null },
      coauthors: (x.coauthor_producers || []).map(u => u.username), usertags: (x.usertags?.in || []).map(t => t.user?.username),
      _video: x.video_url || x.video_versions?.[0]?.url || null, _thumb: x.image_versions2?.candidates?.[0]?.url || x.display_uri || null,
      _carousel: (x.carousel_media || []).map(c => ({ img: c.image_versions2?.candidates?.[0]?.url, video: c.video_versions?.[0]?.url || null })) };
  });
  const top = new Set([...posts].sort((p, q) => (q.views || q.likes * 20) - (p.views || p.likes * 20)).slice(0, 5).map(p => p.code));
  for (const p of posts) {
    const d = path.join(out, h, 'posts', `${String(p.n).padStart(2, '0')}-${p.code}`); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('_'))), null, 1));
    get(p._video, path.join(d, 'video.mp4')); get(p._thumb, path.join(d, 'cover.jpg'));
    p._carousel.forEach((c, i) => { const s = String(i + 1).padStart(2, '0'); get(c.img, path.join(d, `slide-${s}.jpg`)); if (c.video) get(c.video, path.join(d, `slide-${s}.mp4`)); });
    if (fs.existsSync(path.join(d, 'comments.json'))) continue;
    let all = [], cur = '';
    for (let i = 0; i < (top.has(p.code) ? topPages : pages); i++) {
      const q = { url: p.url }; if (cur) q.cursor = cur;
      try { const j = await sc('/v2/instagram/post/comments', q); all.push(...(j.comments || [])); cur = j.cursor; if (!cur || !j.comments?.length) break; }
      catch (e) { console.error(p.code, e.message.slice(0, 100)); if (/cap/.test(e.message)) break; else break; }
    }
    const seen = new Set();
    fs.writeFileSync(path.join(d, 'comments.json'), JSON.stringify(all.filter(c => !seen.has(c.id) && seen.add(c.id)).map(c => ({ text: c.text, likes: c.comment_like_count, replies: c.child_comment_count, at: c.created_at, user: c.user?.username })), null, 1));
  }
  const med = v => { v = v.filter(Boolean).sort((x, y) => x - y); return v[Math.floor(v.length / 2)] || null; };
  const vids = posts.filter(p => p.views);
  fs.writeFileSync(path.join(out, h, 'baseline.json'), JSON.stringify({ handle: h, posts: posts.length, reels: vids.length, median_views: med(vids.map(p => p.views)),
    median_like_view_pct: med(vids.map(p => p.likes / p.views * 100)), median_comment_view_pct: med(vids.map(p => p.comments / p.views * 100)),
    from: posts.at(-1)?.date, to: posts[0]?.date }, null, 1));
  console.log(h, posts.length, 'posts; spent', spend().usd.toFixed(4), 'USD');
}
