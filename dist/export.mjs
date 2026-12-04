#!/usr/bin/env node
// Copies one built package into the checkout of its own repository, ready to commit there. It never commits or pushes.
//
//   node dist/export.mjs open-source <folder>   the public marketplace (one plugin per skill)
//   node dist/export.mjs prosus <folder>        the Prosus plugin `vetto`, with a marketplace.json at its root
//   node dist/export.mjs skill <name> <folder>  one skill as its own repository (hornyshepard/<name>, private)
//
// <folder> is a clone of the target repository (or an empty folder). Everything in it except .git is replaced by the
// package, so the target repository holds only what was built here: never the scrub rules (overrides/, edits/), the
// leak-check lists (check.config.json, banned.json: they name the clients) or the build scripts.
// It refuses to run when the package's leak check fails or when dist/<package> has changes not committed, so every
// release is one commit of this repository, written into RELEASE.md in the target.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const die = (msg) => { console.error(`export: ${msg}`); process.exit(1); };
const pkg = process.argv[2];

const PACKAGES = {
  'open-source': {
    root: path.join(HERE, 'open-source'),
    ship: ['.claude-plugin', 'plugins', 'README.md', 'LICENSE', 'CONTRIBUTING.md'],
    check: [path.join(HERE, 'open-source/check.mjs')],
    version: () => JSON.parse(fs.readFileSync(path.join(HERE, 'open-source/plugins.json'), 'utf8')).plugins,
  },
  prosus: {
    root: path.join(HERE, 'prosus/plugin'),
    ship: null,                                   // everything in dist/prosus/plugin/
    check: [path.join(HERE, 'prosus/build.mjs'), '--check'],
    version: () => JSON.parse(fs.readFileSync(path.join(HERE, 'prosus/plugin/.claude-plugin/plugin.json'), 'utf8')).version,
    // The plugin is the repository root, so the repository is also a one-plugin marketplace (the shape vetto-creative has).
    extra: { '.claude-plugin/marketplace.json': JSON.stringify({
      name: 'vetto',
      owner: { name: 'Vetto team, Prosus' },
      metadata: { description: 'The Vetto team\'s creative skills for Prosus colleagues, generated from the Vetto repository.' },
      plugins: [{ name: 'vetto', source: './', description: 'Vetto\'s creative skills for Prosus colleagues.' }],
    }, null, 2) + '\n' },
  },
};

// One skill as its own repository (decided 4 Dec 2026: one private repository per skill under hornyshepard). The
// repository root is a plugin named like the skill, and also a one-plugin marketplace of the same name, so it installs
// with: /plugin marketplace add hornyshepard/<skill>, then /plugin install <skill>@<skill>.
// The four open-source skills ship their open-source build (the stricter scrub, ready for a public release later);
// the others ship their Prosus build.
const firstLine = (md) => {
  const m = md.match(/^description:\s*['"]?([\s\S]*?)['"]?\s*\n(?=[a-z_-]+:|---)/m);
  const d = (m ? m[1] : '').replace(/''/g, "'").replace(/\s+/g, ' ').trim();
  const cut = d.search(/(?<=\.)\s/);
  const one = cut > 0 ? d.slice(0, cut) : d;
  return one.length <= 300 ? one : one.slice(0, 300).replace(/[\s,;:(]+\S*$/, '') + '…';
};
const marketplaceFor = (name, owner, description) => JSON.stringify({
  name, owner, metadata: { description },
  plugins: [{ name, source: './', description }],
}, null, 2) + '\n';

function skillPackage(name) {
  const os = JSON.parse(fs.readFileSync(path.join(HERE, 'open-source/plugins.json'), 'utf8'));
  if (os.plugins[name]) {
    const meta = os.plugins[name];
    return {
      root: path.join(HERE, 'open-source/plugins', name),
      ship: ['.claude-plugin', 'skills', 'LICENSE', 'README.md'],
      check: [path.join(HERE, 'open-source/check.mjs')],
      version: () => `${name} ${meta.version}`,
      extra: { '.claude-plugin/marketplace.json': marketplaceFor(name, os.marketplace.owner, meta.description) },
    };
  }
  const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'prosus/build/skills.json'), 'utf8')).skills[name];
  if (!cfg || cfg.tier === 'third-party') die(`${name} is not a skill of ours in dist/open-source or dist/prosus`);
  const root = path.join(HERE, 'prosus/plugin');
  const version = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin/plugin.json'), 'utf8')).version;
  const description = firstLine(fs.readFileSync(path.join(root, 'skills', name, 'SKILL.md'), 'utf8'));
  const account = cfg.tier === 'account';
  const owner = { name: 'Vetto team, Prosus' };
  const readme = `# ${name}\n\n${description}\n\nA Vetto skill for Prosus colleagues, generated from the Vetto repository: do not edit ` +
    `it here, ask the Vetto team for changes.\n\n## Install\n\nIn Claude Code:\n\n\`\`\`\n/plugin marketplace add hornyshepard/${name}\n` +
    `/plugin install ${name}@${name}\n\`\`\`\n\nOr copy \`skills/${name}/\` into \`~/.claude/skills/\`.\n\n` +
    `Paid steps run on your own keys, show the estimate first and wait for your yes: copy \`config.example.env\` to ` +
    `\`~/.vetto/config.env\` (\`chmod 600\`) and fill in only the keys you use.\n` +
    (account ? `\nThis skill works on a brand inside Vetto through the Vetto MCP that comes with it: ask Claude ` +
      `*"Vetto, sign me up"* to get your brand's key.\n` : '');
  return {
    root,
    ship: [`skills/${name}`, 'config.example.env', ...(account ? ['.mcp.json', 'mcp'] : [])],
    check: [path.join(HERE, 'prosus/build.mjs'), '--check'],
    version: () => `${name} ${version}`,
    extra: {
      '.claude-plugin/plugin.json': JSON.stringify({ name, version, description, author: owner, keywords: ['vetto', 'creative'] }, null, 2) + '\n',
      '.claude-plugin/marketplace.json': marketplaceFor(name, owner, description),
      'README.md': readme,
    },
  };
}

const P = pkg === 'skill' ? skillPackage(process.argv[3]) : PACKAGES[pkg];
const target = pkg === 'skill' ? process.argv[4] : process.argv[3];
if (!P || !target) die('usage: node dist/export.mjs <open-source|prosus> <folder>, or node dist/export.mjs skill <name> <folder>');
const dst = path.resolve(target);
if (dst === REPO || dst.startsWith(REPO + path.sep)) die('the target must be outside this repository');
if (!fs.existsSync(dst)) die(`${dst} does not exist: clone the target repository there first`);

const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).trim();
const dirty = git('status', '--porcelain', '--', path.relative(REPO, path.dirname(P.check[0])));
if (dirty) die(`dist/${pkg} has changes not committed:\n${dirty}\nCommit (or drop) them first, so the release is one commit.`);
try { execFileSync(process.execPath, P.check, { stdio: 'inherit' }); } catch { die('the leak check failed (above): nothing is exported'); }

for (const e of fs.readdirSync(dst)) if (e !== '.git') fs.rmSync(path.join(dst, e), { recursive: true, force: true });
const items = P.ship || fs.readdirSync(P.root);
for (const item of items) {
  const from = path.join(P.root, item);
  if (!fs.existsSync(from)) die(`${path.relative(REPO, from)} is missing: run the build first`);
  fs.cpSync(from, path.join(dst, item), { recursive: true });
}
for (const [rel, text] of Object.entries(P.extra || {})) {
  fs.mkdirSync(path.dirname(path.join(dst, rel)), { recursive: true });
  fs.writeFileSync(path.join(dst, rel), text);
}
const commit = git('rev-parse', 'HEAD');
const v = P.version();
const versions = typeof v === 'string' ? (pkg === 'prosus' ? `vetto ${v}` : v) : Object.entries(v).map(([n, m]) => `${n} ${m.version}`).join(', ');
fs.writeFileSync(path.join(dst, 'RELEASE.md'),
  `# Release\n\nGenerated, do not edit. Built from the team's source at commit \`${commit.slice(0, 12)}\`.\n\n${versions}\n`);
console.log(`export: dist/${pkg} → ${dst} (${versions}). Nothing is committed or pushed: review the diff there first.`);
