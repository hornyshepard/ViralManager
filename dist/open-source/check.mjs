#!/usr/bin/env node
// Leak check for the open-source plugin. Fails (exit 1) when any file under dist/open-source (outside overrides/,
// which holds the scrub rules themselves) contains:
//   - a banned term from check.config.json (team, brand, client and internal names), outside its allow list;
//   - an absolute Mac path (/Users/..., /Volumes/...);
//   - an image that is a copy of one in the source skills (same bytes, or the same file name as a source example);
//   - a string that looks like a key or token.
//   node dist/open-source/check.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'check.config.json'), 'utf8'));
const IMG = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?|heic|svg|mp4|mov|webm)$/i;
const SKIPDIR = new Set(['.git', 'node_modules', '__pycache__']);

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return SKIPDIR.has(e.name) ? [] : walk(p);
  return [p];
});
const rel = (p) => path.relative(HERE, p).split(path.sep).join('/');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const files = walk(HERE).filter((p) => !(cfg.exclude || []).some((x) => rel(p) === x || rel(p).startsWith(x + '/')));

// Images in the source skills: none of them may ship.
const srcImages = new Map();
for (const dir of cfg.sourceImageDirs) {
  const abs = path.join(REPO, dir);
  if (!fs.existsSync(abs)) continue;
  for (const p of walk(abs)) if (IMG.test(p)) srcImages.set(sha(p), path.relative(REPO, p));
}
const srcNames = new Set([...srcImages.values()].map((p) => path.basename(p).toLowerCase()));

const terms = cfg.banned.map((t) => ({ t, re: new RegExp(`(?<![A-Za-z0-9])${esc(t)}${/[A-Za-z0-9]$/.test(t) ? '(?![A-Za-z0-9])' : ''}`, 'i') }));
const paths = cfg.absolutePaths.map((s) => new RegExp(s));
const keys = cfg.keyPatterns.map((k) => ({ name: k.name, re: new RegExp(k.re, k.flags || '') }));
const problems = [];
const say = (file, line, what) => problems.push(`${rel(file)}${line ? `:${line}` : ''}  ${what}`);

for (const f of files) {
  const r = rel(f);
  if (IMG.test(f)) {
    const h = sha(f);
    if (srcImages.has(h)) say(f, 0, `image copied from the source: ${srcImages.get(h)}`);
    else if (srcNames.has(path.basename(f).toLowerCase())) say(f, 0, 'image with the name of a source example picture');
    if (!/\.svg$/i.test(f)) continue;
  }
  const buf = fs.readFileSync(f);
  if (buf.includes(0)) { say(f, 0, 'binary file: only text and checked images may ship'); continue; }
  const allow = new Set(Object.entries(cfg.allow || {}).filter(([k]) => r === k || r.startsWith(k + '/')).flatMap(([, v]) => v.map((x) => x.toLowerCase())));
  buf.toString('utf8').split('\n').forEach((line, i) => {
    for (const { t, re } of terms) if (!allow.has(t.toLowerCase()) && re.test(line)) say(f, i + 1, `banned term "${t}": ${line.trim().slice(0, 120)}`);
    for (const re of paths) if (re.test(line)) say(f, i + 1, `absolute path: ${line.trim().slice(0, 120)}`);
    for (const { name, re } of keys) if (re.test(line)) say(f, i + 1, `looks like a key (${name})`);
  });
}

if (problems.length) {
  console.error(`check: ${problems.length} problem(s) in dist/open-source:\n` + problems.map((p) => '  ' + p).join('\n'));
  process.exit(1);
}
console.log(`check: ${files.length} files clean (${terms.length} banned terms, ${srcImages.size} source images, ${keys.length} key patterns)`);
