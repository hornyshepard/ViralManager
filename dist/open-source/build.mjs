#!/usr/bin/env node
// Builds the open-source marketplace from the team's source of truth, .agents/skills on main: one plugin per skill,
// plugins/<name>/ (plugin.json, LICENSE, README, skills/<name>/), and .claude-plugin/marketplace.json, from plugins.json.
//
//   node dist/open-source/build.mjs            rebuild dist/open-source/plugins/ and the marketplace, then run check.mjs
//   node dist/open-source/build.mjs --no-check rebuild only
//
// Never edit dist/open-source/plugins/ or .claude-plugin/ by hand: the next build overwrites it. To change a skill, change the source in
// .agents/skills (a PR in the main repo), or the scrub for this distribution in overrides/<skill>/:
//   overrides/<skill>/rules.json   which files to drop, exact text edits per file, text replaced in every file
//   overrides/<skill>/files/...    whole files that replace the source file at the same path (or add a new one)
// An edit whose text is no longer in the source stops the build, so a changed source is never published half-scrubbed.
// No dependencies beyond Node 18+ (and python3 for ad-ladder's generated framework.md).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SRC = path.join(REPO, '.agents/skills');
const OUT = path.join(HERE, 'plugins');
const OVR = path.join(HERE, 'overrides');
const CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'plugins.json'), 'utf8'));
const SKILLS = Object.keys(CFG.plugins);
const README = fs.readFileSync(path.join(HERE, 'README.md'), 'utf8');
const TEXT = /\.(md|txt|json|jsonl|py|mjs|js|sh|swift|html|css|yml|yaml|toml)$|(^|\/)LICENSE$/i;
const SKIP = /(^|\/)(\.DS_Store|__pycache__|node_modules|history\.jsonl)(\/|$)|\.pyc$/;

const die = (msg) => { console.error(`build: ${msg}`); process.exit(1); };
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  const rel = path.relative(base, p).split(path.sep).join('/');
  if (SKIP.test(rel)) return [];
  return e.isDirectory() ? walk(p, base) : [rel];
});
// "a/b/**" = everything under a/b; "a/*.md" = one level; anything else is an exact path.
const globRe = (g) => new RegExp('^' + g.split('**').map((part) => part.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$');
const replaceAll = (text, find, repl) => text.split(find).join(repl);

// ad-ladder's data file: the framework stays, the reference pictures, their credits and the team's own tests go.
function scrubLadder(json, rules) {
  const data = JSON.parse(json);
  const strip = (x) => {
    if (Array.isArray(x)) return x.map(strip);
    if (x && typeof x === 'object') {
      return Object.fromEntries(Object.entries(x).filter(([k]) => !(rules.ladder.dropKeys || []).includes(k)).map(([k, v]) => [k, strip(v)]));
    }
    return x;
  };
  const out = strip(data);
  Object.assign(out, rules.ladder.set || {});
  return JSON.stringify(out, null, 1) + '\n';
}

// A plugin's README is its section of the top README ("## <name>" up to the next "## "), plus how to install it alone.
function pluginReadme(name) {
  const m = README.match(new RegExp(`^## ${name}\\n([\\s\\S]*?)(?=^## )`, 'm'));
  if (!m) die(`README.md has no "## ${name}" section`);
  const mk = CFG.marketplace.name;
  return `# ${name}\n\n${CFG.plugins[name].description}\n\n## Install\n\n` +
    `In Claude Code, after adding the marketplace (see the README at the top of this repository):\n\n` +
    '```\n' + `/plugin install ${name}@${mk}\n` + '```\n\n' +
    `Or copy \`skills/${name}/\` into \`~/.claude/skills/\`.\n\n${m[1].trim()}\n\n` +
    `## Licence\n\nMIT, see \`LICENSE\`. Generated from the team's source by a script; do not edit by hand.\n`;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.rmSync(path.join(HERE, 'skills'), { recursive: true, force: true });       // the old one-plugin layout
fs.rmSync(path.join(HERE, '.claude-plugin/plugin.json'), { force: true });
let total = 0;
for (const name of SKILLS) {
  const src = path.join(SRC, name);
  if (!fs.existsSync(path.join(src, 'SKILL.md'))) die(`${src}/SKILL.md not found`);
  const rulesFile = path.join(OVR, name, 'rules.json');
  const rules = fs.existsSync(rulesFile) ? JSON.parse(fs.readFileSync(rulesFile, 'utf8')) : {};
  const drop = (rules.drop || []).map(globRe);
  const filesDir = path.join(OVR, name, 'files');
  const overrideFiles = fs.existsSync(filesDir) ? walk(filesDir) : [];
  const used = new Set();
  const root = path.join(OUT, name);
  const dst = path.join(root, 'skills', name);
  const written = [];

  const all = new Set([...walk(src), ...overrideFiles]);
  for (const rel of [...all].sort()) {
    if (drop.some((re) => re.test(rel))) continue;
    const target = path.join(dst, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (overrideFiles.includes(rel)) {
      fs.copyFileSync(path.join(filesDir, rel), target);
      written.push(rel);
      continue;
    }
    if (!TEXT.test(rel)) { fs.copyFileSync(path.join(src, rel), target); written.push(rel); continue; }
    let text = fs.readFileSync(path.join(src, rel), 'utf8');
    for (const [find, repl] of (rules.edits || {})[rel] || []) {
      if (!text.includes(find)) die(`${name}/${rel}: the text to edit is no longer in the source, fix overrides/${name}/rules.json:\n  ${find.slice(0, 160)}`);
      text = replaceAll(text, find, repl);
    }
    if (rules.edits && rules.edits[rel]) used.add(rel);
    for (const [find, repl] of rules.replace || []) text = replaceAll(text, find, repl);
    if (rel === 'data/ladder.json' && rules.ladder) text = scrubLadder(text, rules);
    fs.writeFileSync(target, text);
    written.push(rel);
  }
  for (const rel of Object.keys(rules.edits || {})) {
    if (!used.has(rel)) die(`${name}: overrides/${name}/rules.json edits ${rel}, which is not in the output (dropped, overridden or gone)`);
  }
  // Generated files are regenerated from the scrubbed source, never copied.
  for (const cmd of rules.after || []) execFileSync(cmd[0], cmd.slice(1), { cwd: dst, stdio: 'inherit' });
  // The plugin around the skill.
  const meta = CFG.plugins[name];
  fs.mkdirSync(path.join(root, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude-plugin/plugin.json'), JSON.stringify({
    name, version: meta.version, description: meta.description, author: CFG.author, license: CFG.license, keywords: meta.keywords,
  }, null, 2) + '\n');
  fs.copyFileSync(path.join(HERE, 'LICENSE'), path.join(root, 'LICENSE'));
  fs.writeFileSync(path.join(root, 'README.md'), pluginReadme(name));
  console.log(`${name} ${meta.version}: ${written.length} files${overrideFiles.length ? ` (${overrideFiles.length} from overrides)` : ''}`);
  total += written.length;
}
fs.mkdirSync(path.join(HERE, '.claude-plugin'), { recursive: true });
fs.writeFileSync(path.join(HERE, '.claude-plugin/marketplace.json'), JSON.stringify({
  name: CFG.marketplace.name,
  owner: CFG.marketplace.owner,
  metadata: { description: CFG.marketplace.description },
  plugins: SKILLS.map((name) => ({ name, source: `./plugins/${name}`, description: CFG.plugins[name].description, version: CFG.plugins[name].version })),
}, null, 2) + '\n');
console.log(`built ${SKILLS.length} plugins, ${total} skill files, into ${path.relative(REPO, OUT)}/ and .claude-plugin/marketplace.json`);

if (!process.argv.includes('--no-check')) {
  try { execFileSync(process.execPath, [path.join(HERE, 'check.mjs')], { stdio: 'inherit' }); }
  catch { die('the leak check failed (above). Nothing in dist/open-source is safe to share until it passes.'); }
}
