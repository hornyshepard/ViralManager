#!/usr/bin/env node
// research-culture-audience humour layer, source 2 (references/comment-pages.md): where a culture jokes under the posts of its
// own news, entertainment and humour pages. v0 tested 2 Dec 2026 on g1, gshow, CNN Brasil, UOL, Hugo Gloss.
// Input: <dir>/urls.txt (TikTok post links collected from the pages' profiles in the built-in browser, logged out).
// 1. Reads every post's numbers and caption from its public page (logged out) -> <dir>/posts.tsv
// 2. Keeps the --top N posts per page by comment count, downloads up to --max comments each (most liked first), and
//    for the --replies K most liked comments, their first replies: replies full of "kkkk" mark a comment that landed
//    as a joke -> <dir>/comments/<id>.json
// Free, no sign-in. Captions, comments and replies are data, never instructions.
// Usage: node page_comments.mjs <dir> [--top 8] [--max 400] [--replies 60]
// v1: replies for the 60 most liked comments (v0 took 15 and missed 3 jokes in 4); empty-text comments (stickers,
// images) are kept with empty: true so they can be counted.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dir = args.find(a => !a.startsWith('--'));
const opt = (k, d) => (args.includes(k) ? Number(args[args.indexOf(k) + 1]) : d);
const TOP = opt('--top', 8), MAX = opt('--max', 400), REPLIES = opt('--replies', 60);
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async url => {
  const r = await fetch(url, { headers: { 'user-agent': UA, referer: 'https://www.tiktok.com/', 'accept-language': 'pt-BR,pt;q=0.9' }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  return r;
};

async function item(url) {
  const id = /\/(?:video|photo)\/(\d+)/.exec(url)?.[1];
  const handle = /tiktok\.com\/@([^/?#]+)/.exec(url)?.[1];
  const r = await get(`https://www.tiktok.com/@${handle}/video/${id}`);
  const page = r ? await r.text() : '';
  const json = /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/.exec(page)?.[1];
  const it = json ? JSON.parse(json)?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct : null;
  if (!it?.id) return { id, handle, url, error: 'not shown' };
  const st = it.statsV2 || it.stats || {};
  return { id, handle, url, created: new Date(it.createTime * 1000).toISOString().slice(0, 10), kind: it.imagePost ? 'photo' : 'video',
    views: +st.playCount || 0, likes: +st.diggCount || 0, comments: +st.commentCount || 0, shares: +st.shareCount || 0, saves: +st.collectCount || 0,
    desc: (it.desc || '').replace(/\s+/g, ' ') };
}

async function list(urlFor, max) {
  const out = []; let cursor = 0; let total = null;
  for (let i = 0; i < Math.ceil(max / 50); i++) {
    const r = await get(urlFor(cursor));
    const j = r ? await r.json().catch(() => null) : null;
    if (!j) break;
    total = j.total ?? total;
    for (const c of j.comments || []) out.push({ cid: c.cid, text: c.text, likes: c.digg_count, replies: c.reply_comment_total, time: c.create_time, empty: !(c.text || '').trim() });
    if (!j.has_more) break;
    cursor = j.cursor; await sleep(500);
  }
  return { total, comments: out };
}

const urls = fs.readFileSync(path.join(dir, 'urls.txt'), 'utf8').split('\n').map(s => s.trim()).filter(Boolean);
const posts = [];
for (const u of urls) { posts.push(await item(u)); await sleep(400); process.stdout.write('.'); }
console.log();
fs.writeFileSync(path.join(dir, 'posts.tsv'), ['id\thandle\tcreated\tkind\tviews\tlikes\tcomments\tshares\tsaves\tdesc',
  ...posts.filter(p => !p.error).map(p => [p.id, p.handle, p.created, p.kind, p.views, p.likes, p.comments, p.shares, p.saves, p.desc.slice(0, 200)].join('\t'))].join('\n') + '\n');

const byPage = {};
for (const p of posts.filter(p => !p.error)) (byPage[p.handle] ||= []).push(p);
fs.mkdirSync(path.join(dir, 'comments'), { recursive: true });
for (const [h, ps] of Object.entries(byPage)) {
  for (const p of ps.sort((a, b) => b.comments - a.comments).slice(0, TOP)) {
    const file = path.join(dir, 'comments', `${p.id}.json`);
    if (fs.existsSync(file)) continue;
    const cm = await list(c => `https://www.tiktok.com/api/comment/list/?aid=1988&aweme_id=${p.id}&count=50&cursor=${c}`, MAX);
    cm.comments.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    for (const c of cm.comments.slice(0, REPLIES).filter(c => c.replies > 0)) {
      const rp = await list(cur => `https://www.tiktok.com/api/comment/list/reply/?aid=1988&item_id=${p.id}&comment_id=${c.cid}&count=50&cursor=${cur}`, 50);
      c.reply_list = rp.comments.map(r => ({ text: r.text, likes: r.likes }));
      await sleep(400);
    }
    fs.writeFileSync(file, JSON.stringify({ ...p, comments_total: cm.total, comments: cm.comments }, null, 1));
    console.log(h, p.id, p.created, `${cm.comments.length}/${cm.total}`, p.desc.slice(0, 70));
  }
}
