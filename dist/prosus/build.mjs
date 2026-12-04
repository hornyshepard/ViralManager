#!/usr/bin/env node
// The Prosus-internal Vetto plugin, generated from .agents/skills (the one source, VETTO.md rule).
//
//   node dist/prosus/build.mjs           rebuild dist/prosus/plugin/ from .agents/skills, then run the leak check
//   node dist/prosus/build.mjs --check   only the leak check, on what is in dist/prosus/plugin/ now
//
// Inputs (dist/prosus/build/, never shipped):
//   skills.json      the skills, their tier, files to drop, files to add from elsewhere in the repo, steps after copying
//   replace.json     ordered replacements for every text file of every skill (team names, paths, internal brands)
//   edits/<skill>.json  exact edits per file: {file, find, replace, regex?, count?}; a find that no longer matches
//                    stops the build, so a change in the source is seen, never silently skipped
//   overrides/<skill>/<path>  a whole file rewritten for colleagues; overrides.lock.json keeps the sha256 of the
//                    source file it was written against, and the build stops when the source changed since
//                    (read the source diff, update the override, then: node dist/prosus/build.mjs --relock)
//   banned.json      the leak check: terms, paths, key shapes; images and other binaries are refused
//   static/          the plugin's own files (plugin.json, .mcp.json, README, NOTICE, config.example.env)
//
// Output: dist/prosus/plugin/, the plugin root (what gets published). Never edit it by hand: edit the source skill on
// main, or an input above, and build again. No dependencies: Node 18 or later, plus python3 for ad-ladder's md step.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const IN = path.join(HERE, 'build');
const OUT = path.join(HERE, 'plugin');
const SRC = path.join(REPO, '.agents/skills');
const TEXT = new Set(['.md', '.json', '.jsonl', '.py', '.mjs', '.js', '.sh', '.html', '.txt', '.css', '.svg', '.env', '']);
const SKIP = new Set(['.DS_Store', '__pycache__', 'node_modules', '.git']);

const args = process.argv.slice(2);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const die = (msg) => { console.error(`build: ${msg}`); process.exit(1); };
const isText = (f) => TEXT.has(path.extname(f).toLowerCase()) || path.basename(f) === 'LICENSE' || path.basename(f) === 'NOTICE';

function walk(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else if (e.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

// "assets/refs/*" or "**/TESTS.md" -> a RegExp over the skill-relative path
function globRe(g) {
  const s = g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0000').replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '[^/]*').replace(/\u0000/g, '(?:.*/)?').replace(/\u0001/g, '.*');
  return new RegExp(`^${s}$`);
}

function applyReplacements(text, rules, where) {
  for (const r of rules) {
    const re = new RegExp(r.find, r.flags ?? 'g');
    if (r.only && !r.only.some((o) => where.startsWith(o))) continue;
    text = text.replace(re, r.replace);
  }
  return text;
}

function applyEdits(text, edits, where) {
  for (const e of edits) {
    let n = 0;
    if (e.regex) {
      const re = new RegExp(e.find, e.flags ?? 'g');
      text = text.replace(re, (...m) => { n++; return e.replace.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? ''); });
    } else {
      n = text.split(e.find).length - 1;
      text = text.split(e.find).join(e.replace);
    }
    const want = e.count ?? null;
    if (n === 0 || (want !== null && n !== want)) {
      die(`edit in ${where} matched ${n} time(s)${want !== null ? `, expected ${want}` : ''}: ${JSON.stringify(e.find).slice(0, 120)}\n` +
          `  The source changed: read it, then fix dist/prosus/build/edits/.`);
    }
  }
  return text;
}

// Structured changes for files that are data, not prose.
const TRANSFORMS = {
  // ad-ladder: no reference pictures (real ads of other brands), no internal test brands; the three tests become
  // three example tests with no brand name.
  ladder(text) {
    const d = JSON.parse(text);
    const strip = (x) => {
      if (Array.isArray(x)) return x.forEach(strip);
      if (x && typeof x === 'object') { delete x.pics; Object.values(x).forEach(strip); }
    };
    strip(d);
    delete d.ref_credit;
    d.categories = {
      shop: { ro: 'Test 1 · un brand de merch (magazin, fake door)', en: 'Test 1 · a merch brand (shop, fake door)' },
      affiliate: { ro: 'Test 2 · linkuri afiliate (partener de ales)', en: 'Test 2 · Affiliate links (partner to pick)' },
      app: { ro: 'Test 3 · o aplicație (fake door pe abonament)', en: 'Test 3 · an app (fake door on a paid plan)' },
    };
    d.tests = {
      shop: { ro: 'Un brand de merch (tricouri, șepci, sacoșe) într-un drop limitat. Fake door: Cumpără → listă cu email și mărime. Metrica: înscrieri pe listă per dolar.',
              en: 'A merch brand: shirts, caps, totes in a limited drop. Fake door: Buy → list with email and size. Metric: list sign-ups per dollar.' },
      affiliate: d.tests.affiliate,
      app: { ro: 'O aplicație: o carte pe zi, o întrebare și un lucru de făcut azi, fără cont. Fake door: Start Plus. Metrica: apăsări pe Start Plus per dolar.',
             en: 'An app: one card a day, a question and one thing to do today, no account. Fake door: Start Plus. Metric: Start Plus taps per dollar.' },
    };
    return `${JSON.stringify(d, null, 2)}\n`;
  },
};

function build() {
  const cfg = readJson(path.join(IN, 'skills.json'));
  const rules = readJson(path.join(IN, 'replace.json'));
  const lockFile = path.join(IN, 'overrides.lock.json');
  const lock = fs.existsSync(lockFile) ? readJson(lockFile) : {};
  const relock = args.includes('--relock');
  const newLock = {};
  const stale = [];

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of walk(path.join(IN, 'static'))) {
    fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
    fs.copyFileSync(path.join(IN, 'static', f), path.join(OUT, f));
  }

  const counts = {};
  for (const [name, s] of Object.entries(cfg.skills)) {
    const src = path.join(SRC, name);
    if (!fs.existsSync(path.join(src, 'SKILL.md'))) die(`.agents/skills/${name}/SKILL.md is missing`);
    const dst = path.join(OUT, 'skills', name);
    const drop = (s.drop || []).map(globRe);
    const editsFile = path.join(IN, 'edits', `${name}.json`);
    const edits = fs.existsSync(editsFile) ? readJson(editsFile) : [];
    const ovDir = path.join(IN, 'overrides', name);
    const used = new Set();

    // the skill's own files, then files brought in from elsewhere in the repo
    const files = walk(src).filter((f) => !drop.some((re) => re.test(f))).map((f) => ({ rel: f, from: path.join(src, f) }));
    for (const x of s.add || []) files.push({ rel: x.to, from: path.join(REPO, x.from) });
    for (const f of walk(ovDir)) if (!files.some((x) => x.rel === f)) files.push({ rel: f, from: null });

    for (const { rel, from } of files) {
      const where = `${name}/${rel}`;
      const out = path.join(dst, rel);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const ov = path.join(ovDir, rel);
      let buf;
      if (fs.existsSync(ov)) {
        const srcSha = from && fs.existsSync(from) ? sha(fs.readFileSync(from)) : null;
        newLock[where] = srcSha;
        if (!relock && (lock[where] ?? null) !== srcSha) stale.push(where);
        buf = fs.readFileSync(ov);
      } else {
        if (!fs.existsSync(from)) die(`${where}: source ${path.relative(REPO, from)} is missing`);
        buf = fs.readFileSync(from);
      }
      if (isText(rel)) {
        let text = buf.toString('utf8');
        const mine = edits.filter((e) => e.file === rel);
        mine.forEach((e) => used.add(e));
        text = applyEdits(text, mine, where);
        text = applyReplacements(text, rules, where);
        const t = (s.transform || {})[rel];
        if (t) text = TRANSFORMS[t](text);
        fs.writeFileSync(out, text);
      } else {
        fs.writeFileSync(out, buf);
      }
      if (from && fs.existsSync(from) && (fs.statSync(from).mode & 0o111)) fs.chmodSync(out, 0o755);
    }
    const unused = edits.filter((e) => !used.has(e));
    if (unused.length) die(`edits for files not in ${name}: ${[...new Set(unused.map((e) => e.file))].join(', ')}`);
    for (const step of s.after || []) {
      execFileSync(step[0], step.slice(1), { cwd: dst, stdio: ['ignore', 'ignore', 'inherit'] });
    }
    counts[name] = walk(dst).length;
  }

  // the Vetto MCP, as it is on main (tools/vetto-mcp), through the same replacements
  for (const x of cfg.mcp || []) {
    fs.mkdirSync(path.dirname(path.join(OUT, x.to)), { recursive: true });
    const text = applyReplacements(fs.readFileSync(path.join(REPO, x.from), 'utf8'), rules, x.to);
    fs.writeFileSync(path.join(OUT, x.to), text);
  }

  // where this build came from: the git tree of .agents/skills (changes only when the skills change)
  let tree = 'unknown';
  try { tree = execFileSync('git', ['-C', REPO, 'rev-parse', 'HEAD:.agents/skills'], { encoding: 'utf8' }).trim(); } catch {}
  const plugin = readJson(path.join(OUT, '.claude-plugin/plugin.json'));
  fs.writeFileSync(path.join(OUT, 'GENERATED.md'),
    `# Generated, do not edit\n\nEvery file here is made by \`dist/prosus/build.mjs\` in the Vetto repository from its\n` +
    `\`.agents/skills\` (git tree \`${tree.slice(0, 12)}\`), plugin version ${plugin.version}. A change goes into the source\n` +
    `skill or the build's inputs, then the build runs again.\n`);

  if (relock) {
    fs.writeFileSync(lockFile, `${JSON.stringify(newLock, null, 2)}\n`);
    console.log(`overrides.lock.json written (${Object.keys(newLock).length} overrides)`);
  } else if (stale.length) {
    die(`the source changed under ${stale.length} override(s), read the diff and update them, then --relock:\n  ${stale.join('\n  ')}`);
  }
  for (const [k, n] of Object.entries(counts)) console.log(`  ${k.padEnd(26)} ${n} files`);
}

// ---------- the leak check ----------
function check() {
  const banned = readJson(path.join(IN, 'banned.json'));
  const terms = banned.terms.map((t) => ({ ...t, re: new RegExp(t.re, t.flags ?? 'gi') }));
  const allowBinary = new Set(banned.allow_binary || []);
  const problems = [];
  for (const rel of walk(OUT)) {
    const file = path.join(OUT, rel);
    if (!isText(rel)) {
      if (!allowBinary.has(rel)) problems.push(`${rel}: a binary or picture file (${path.extname(rel) || 'no extension'}); third-party pictures never ship`);
      continue;
    }
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const t of terms) {
        if ((t.skip || []).some((s) => rel.startsWith(s))) continue;
        t.re.lastIndex = 0;
        const m = t.re.exec(line);
        if (m) problems.push(`${rel}:${i + 1}: ${t.why}: "${m[0].slice(0, 60)}"`);
      }
    });
  }
  if (problems.length) {
    console.error(`leak check: ${problems.length} problem(s)\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log(`leak check: clean (${walk(OUT).length} files, ${terms.length} rules)`);
}

if (!args.includes('--check')) build();
check();
