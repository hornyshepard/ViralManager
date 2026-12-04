#!/usr/bin/env node
// Crawl a brand's site and keep everything the identity skills need:
//   pages/      full-page screenshots, desktop (1440) and phone (390)
//   fonts/      every font file the site loads (the real brand fonts), css/ every stylesheet, svg/ every SVG
//   images/     the larger pictures the pages show
//   styles.json computed styles of buttons (with hover), links, headings, inputs, cards and badges, grouped by look
//   text.json   every visible text block with its role (for reverse-brand-identity's words part)
// Then registers pages and images in the manifest.
// Usage: node collect_site.mjs https://www.brand.nl <brand dir> [--pages 25] [--extra url ...] [--no-mobile]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.VETTO_HOME || path.join(process.env.HOME || '.', 'Vetto'));   // your work folder; playwright-core in its external/design-tools               // Vetto main checkout
const require = createRequire(path.join(ROOT, 'external/design-tools/package.json'));
const { chromium } = require('playwright-core');

const args = process.argv.slice(2);
const start = args[0], B = args[1];
if (!start || !B) { console.error('usage: collect_site.mjs <url> <brand dir> [--pages 25] [--extra url] [--no-mobile]'); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : d; };
const MAXP = +opt('--pages', 25);
const extra = args.flatMap((a, i) => a === '--extra' ? [args[i + 1]] : []);
const MOBILE = !args.includes('--no-mobile');
const origin = new URL(start).origin;
const out = path.join(B, 'corpus/site');
for (const d of ['pages', 'fonts', 'css', 'svg', 'images']) fs.mkdirSync(path.join(out, d), { recursive: true });

const slug = u => { const p = new URL(u).pathname.replace(/\/+$/, '') || '/home'; return p.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 60) || 'home'; };
const h8 = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);

async function sitemapUrls(ctx) {
  const urls = new Set();
  const seen = new Set();
  async function read(u, depth = 0) {
    if (seen.has(u) || depth > 2) return; seen.add(u);
    try {
      const r = await ctx.request.get(u, { timeout: 20000 });
      if (!r.ok()) return;
      const x = await r.text();
      for (const m of x.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        const v = m[1].trim().replace(/&amp;/g, '&');
        if (/sitemap[^/]*\.xml/.test(v)) await read(v, depth + 1); else if (v.startsWith(origin)) urls.add(v);
      }
    } catch {}
  }
  await read(origin + '/sitemap.xml');
  return [...urls];
}

// Pick pages that cover different templates: one or two per first path segment, home first.
function pickPages(all) {
  const groups = new Map();
  for (const u of all) {
    let p; try { p = new URL(u); } catch { continue; }
    if (p.origin !== origin || /\.(jpg|png|pdf|xml|zip|md|txt|json)$/i.test(p.pathname) || /^\/policies\//.test(p.pathname) || /\/(cart|account|checkout|search)/.test(p.pathname)) continue;
    const seg = p.pathname.split('/').filter(Boolean)[0] || '';
    if (!groups.has(seg)) groups.set(seg, []);
    const g = groups.get(seg); if (!g.includes(p.origin + p.pathname)) g.push(p.origin + p.pathname);
  }
  const picked = [start.replace(/\/$/, '') + '/'];
  for (let round = 0; round < 3 && picked.length < MAXP; round++)
    for (const [, g] of groups) if (g[round] && !picked.includes(g[round]) && picked.length < MAXP) picked.push(g[round]);
  return [...new Set([...picked, ...extra])];
}

const COLLECT = () => {
  const banner = el => !!el.closest('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=gdpr i],[id*=shopify-pc]');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && !banner(el); };
  const st = el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    return { font: s.fontFamily, size: s.fontSize, weight: s.fontWeight, lh: s.lineHeight, ls: s.letterSpacing, tt: s.textTransform, fstyle: s.fontStyle,
      color: s.color, bg: s.backgroundColor, bgimg: s.backgroundImage !== 'none' ? s.backgroundImage.slice(0, 120) : '',
      border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`, radius: s.borderTopLeftRadius,
      pad: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`, shadow: s.boxShadow, align: s.textAlign,
      clip: s.clipPath !== 'none' ? s.clipPath : '', mask: s.maskImage && s.maskImage !== 'none' ? s.maskImage.slice(0, 120) : '', transform: s.transform !== 'none' ? s.transform : '',
      before: (() => { const p = getComputedStyle(el, '::before'); return p.content && p.content !== 'none' ? { content: p.content.slice(0, 40), bg: p.backgroundColor, clip: p.clipPath, border: `${p.borderTopWidth} ${p.borderRightWidth} ${p.borderBottomWidth} ${p.borderLeftWidth} ${p.borderLeftColor}`, transform: p.transform, w: p.width, h: p.height } : null; })(),
      after: (() => { const p = getComputedStyle(el, '::after'); return p.content && p.content !== 'none' ? { content: p.content.slice(0, 40), bg: p.backgroundColor, clip: p.clipPath, border: `${p.borderTopWidth} ${p.borderRightWidth} ${p.borderBottomWidth} ${p.borderLeftWidth} ${p.borderLeftColor}`, transform: p.transform, w: p.width, h: p.height } : null; })(),
      w: Math.round(r.width), h: Math.round(r.height) }; };
  const pick = (sel, kind) => [...document.querySelectorAll(sel)].filter(vis).slice(0, 200).map(el => ({ kind, tag: el.tagName.toLowerCase(),
    cls: (el.className && el.className.baseVal === undefined ? el.className : '').toString().slice(0, 80), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 80), style: st(el) }));
  const unstyled = e => !e.text || (e.style.bg === 'rgba(0, 0, 0, 0)' && e.style.border.startsWith('0px') && /^Arial|^-apple|^system-ui/.test(e.style.font));
  const buttons = pick('button, [role=button], input[type=submit], input[type=button], a[class*=btn], a[class*=button], a[class*=Button], .button, .btn', 'button').filter(e => !unstyled(e));
  const links = pick('a:not([class*=btn]):not([class*=button])', 'link');
  const heads = pick('h1,h2,h3,h4,h5,h6', 'heading');
  const inputs = pick('input:not([type=hidden]):not([type=submit]), select, textarea', 'input');
  const boxes = [...document.querySelectorAll('div,section,article,li,span,aside')].filter(el => { if (!vis(el)) return false; const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    return (parseFloat(s.borderTopLeftRadius) > 0 || s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none') && s.backgroundColor !== 'rgba(0, 0, 0, 0)' && r.width < innerWidth * 0.95 && r.width > 24; })
    .slice(0, 150).map(el => ({ kind: el.getBoundingClientRect().height < 48 ? 'badge' : 'card', tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 80), text: (el.innerText || '').trim().slice(0, 60), style: st(el) }));
  const textRole = el => { const t = el.tagName.toLowerCase(); if (/^h[1-6]$/.test(t)) return t; if (el.closest('nav,header')) return 'nav'; if (el.closest('footer')) return 'footer';
    if (t === 'button' || el.matches('a[class*=btn],a[class*=button],[role=button]')) return 'button'; if (t === 'label') return 'label'; if (t === 'li') return 'list'; return 'body'; };
  const texts = []; const seenT = new Set();
  for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,button,a,label,span,blockquote,figcaption,td,dt,dd')) {
    if (!vis(el)) continue; const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    const t = (el.children.length && !own ? '' : (el.textContent || '').replace(/\s+/g, ' ').trim());   // source text, before CSS uppercase if (!t || t.length < 2 || seenT.has(t)) continue; seenT.add(t);
    texts.push({ role: textRole(el), text: t.slice(0, 600), font: getComputedStyle(el).fontFamily.split(',')[0].replace(/"/g, ''), size: getComputedStyle(el).fontSize, transform: getComputedStyle(el).textTransform });
  }
  const meta = { title: document.title, description: document.querySelector('meta[name=description]')?.content || '', og: document.querySelector('meta[property="og:description"]')?.content || '',
    alts: [...document.images].map(i => i.alt).filter(Boolean).slice(0, 80), lang: document.documentElement.lang };
  const svgs = [...document.querySelectorAll('svg')].filter(vis).filter(s => s.getBoundingClientRect().width >= 40).slice(0, 40).map(s => s.outerHTML.slice(0, 200000));
  const inlineCss = [...document.querySelectorAll('style')].map(s => s.textContent).filter(t => /@font-face|--[a-z-]+\s*:|#[0-9a-f]{3,6}/i.test(t)).join('\n/* --- */\n');
  const fontsLoaded = [...document.fonts].filter(f => f.status === 'loaded').map(f => ({ family: f.family.replace(/"/g, ''), weight: f.weight, style: f.style }));
  return { buttons, links, heads, inputs, boxes, texts, meta, svgs, fontsLoaded, inlineCss };
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'en-US' });
const saved = { fonts: {}, css: {}, svg: {}, images: {} };
ctx.on('response', async res => {
  try {
    const u = res.url(); const ct = res.headers()['content-type'] || ''; if (!res.ok()) return;
    const base = decodeURIComponent(path.basename(new URL(u).pathname)) || 'file';
    let kind = null;
    if (/font|woff|opentype|truetype/.test(ct) || /\.(woff2?|ttf|otf)$/i.test(base)) kind = 'fonts';
    else if (/text\/css/.test(ct)) kind = 'css';
    else if (/svg/.test(ct) || /\.svg$/i.test(base)) kind = 'svg';
    else if (/image\/(jpeg|png|webp|avif)/.test(ct)) kind = 'images';
    if (!kind || saved[kind][u]) return;
    const body = await res.body();
    if (kind === 'images' && (body.length < 30000 || Object.keys(saved.images).length > 300)) return;
    const name = (kind === 'fonts' ? base : `${h8(u)}-${base}`).slice(0, 120);
    fs.writeFileSync(path.join(out, kind, name), body); saved[kind][u] = name;
  } catch {}
});

const page = await ctx.newPage();
let urls = [];
try { urls = await sitemapUrls(ctx); } catch {}
await page.goto(start, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
// Cookie banners: refuse non-essential cookies when the site offers it; otherwise hide the banner, never accept.
const HIDE_BANNERS = () => { for (const el of document.querySelectorAll('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=gdpr i]')) {
  const r = el.getBoundingClientRect(); if (r.height > 40 && getComputedStyle(el).position.match(/fixed|sticky/)) el.style.setProperty('display', 'none', 'important'); } };
for (const sel of ['button:has-text("Weigeren")', 'button:has-text("Reject")', 'button:has-text("Decline")', 'button:has-text("Alleen noodzakelijk")', 'button:has-text("Only necessary")', 'button:has-text("Necessary only")']) {
  const b = page.locator(sel).first(); if (await b.count().catch(() => 0)) { await b.click({ timeout: 2000 }).catch(() => {}); break; }
}
await page.evaluate(HIDE_BANNERS).catch(() => {});
const homeLinks = await page.$$eval('a[href]', as => as.map(a => a.href)).catch(() => []);
const pages = pickPages([...homeLinks, ...urls]);
console.log(`sitemap ${urls.length} urls, home links ${homeLinks.length}; visiting ${pages.length} pages`);

const all = { site: origin, crawled: new Date().toISOString(), pages: [] };
const texts = [];
for (const u of pages) {
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(u, { waitUntil: 'networkidle', timeout: 60000 });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } scrollTo(0, 0); });
    await page.waitForTimeout(600);
    await page.evaluate(HIDE_BANNERS).catch(() => {});
    const s = slug(u);
    await page.screenshot({ path: path.join(out, 'pages', `${s}-desktop.png`), fullPage: true }).catch(() => {});
    const data = await page.evaluate(COLLECT);
    // hover state of the first buttons
    for (let i = 0; i < Math.min(3, data.buttons.length); i++) {
      try {
        const loc = page.locator('button, [role=button], a[class*=btn], a[class*=button], .button, .btn').nth(i);
        await loc.hover({ timeout: 1500 }); await page.waitForTimeout(250);
        data.buttons[i].hover = await loc.evaluate(el => { const s = getComputedStyle(el); return { color: s.color, bg: s.backgroundColor, border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`, shadow: s.boxShadow, transform: s.transform }; });
      } catch {}
    }
    data.svgs.forEach((x, i) => { const n = `inline-${s}-${i}.svg`; fs.writeFileSync(path.join(out, 'svg', n), x); });
    delete data.svgs;
    if (data.inlineCss) fs.writeFileSync(path.join(out, 'css', `inline-${s}.css`), data.inlineCss);
    delete data.inlineCss;
    if (MOBILE) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, 'pages', `${s}-phone.png`), fullPage: true }).catch(() => {});
    }
    for (const t of data.texts) texts.push({ page: u, ...t });
    all.pages.push({ url: u, slug: s, ...data, texts: undefined });
    console.log('ok', u, `${data.buttons.length} buttons, ${data.texts.length} texts`);
  } catch (e) { console.log('skip', u, String(e).slice(0, 100)); }
}
await browser.close();

// Group elements by look, so "the primary button" is one entry with a count, not 40 copies.
const sig = st => [st.font, st.size, st.weight, st.tt, st.color, st.bg, st.border, st.radius, st.pad, st.shadow, st.clip, JSON.stringify(st.after), JSON.stringify(st.before)].join('|');
function group(kind) {
  const m = new Map();
  for (const p of all.pages) for (const e of (p[kind] || [])) {
    const k = sig(e.style); if (!m.has(k)) m.set(k, { count: 0, pages: new Set(), examples: [], style: e.style, hover: e.hover });
    const g = m.get(k); g.count++; g.pages.add(p.slug); if (g.examples.length < 5 && e.text) g.examples.push(e.text); if (!g.hover && e.hover) g.hover = e.hover;
  }
  return [...m.values()].map(g => ({ ...g, pages: [...g.pages] })).sort((a, b) => b.count - a.count);
}
// @font-face rules from the saved CSS
const faces = [];
for (const f of fs.readdirSync(path.join(out, 'css'))) {
  const css = fs.readFileSync(path.join(out, 'css', f), 'utf8');
  for (const m of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const b = m[1]; const fam = (b.match(/font-family:\s*["']?([^;"']+)/) || [])[1];
    const src = [...b.matchAll(/url\(["']?([^)"']+)/g)].map(x => x[1]);
    faces.push({ family: fam, weight: (b.match(/font-weight:\s*([^;]+)/) || [])[1], style: (b.match(/font-style:\s*([^;]+)/) || [])[1],
      src, file: src.map(s => decodeURIComponent(path.basename(s.split('?')[0]))).find(n => fs.existsSync(path.join(out, 'fonts', n))) || null, css: f });
  }
}
{ const seenF = new Set(); for (let i = faces.length - 1; i >= 0; i--) { const k = [faces[i].family, faces[i].weight, faces[i].style].join('|'); if (seenF.has(k)) faces.splice(i, 1); else seenF.add(k); } }
const colours = {};
for (const p of all.pages) for (const k of ['buttons', 'links', 'heads', 'inputs', 'boxes']) for (const e of p[k] || []) for (const c of [e.style.color, e.style.bg])
  if (c && c !== 'rgba(0, 0, 0, 0)') colours[c] = (colours[c] || 0) + 1;
const styles = { site: origin, crawled: all.crawled, pages: all.pages.map(p => ({ url: p.url, slug: p.slug, meta: p.meta, fontsLoaded: p.fontsLoaded })),
  buttons: group('buttons'), links: group('links').slice(0, 15), headings: group('heads'), inputs: group('inputs'), cards: group('boxes'),
  fontFaces: faces, fontFiles: fs.readdirSync(path.join(out, 'fonts')), colours: Object.entries(colours).sort((a, b) => b[1] - a[1]) };
fs.writeFileSync(path.join(out, 'styles.json'), JSON.stringify(styles, null, 1));
fs.writeFileSync(path.join(out, 'text.json'), JSON.stringify(texts, null, 1));
console.log(`styles.json: ${styles.buttons.length} button looks, ${styles.headings.length} heading looks, ${faces.length} @font-face, fonts: ${styles.fontFiles.join(', ')}`);
console.log(`text.json: ${texts.length} text blocks`);

const py = path.join(HERE, 'manifest.py');
try {
  console.log(execFileSync('python3', [py, 'add', B, path.join(out, 'pages'), '--source', 'site', '--owner', 'brand', '--kind', 'page', '--tag', 'page', '--date', new Date().toISOString().slice(0, 10), '--url', origin], { encoding: 'utf8' }).trim());
  console.log(execFileSync('python3', [py, 'add', B, path.join(out, 'images'), '--source', 'site', '--owner', 'brand', '--tag', 'site-image', '--url', origin], { encoding: 'utf8' }).trim());
} catch (e) { console.log('manifest add failed:', String(e).slice(0, 200)); }
