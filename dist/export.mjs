#!/usr/bin/env node
// Copies one built package into the checkout of its own repository, ready to commit there. It never commits or pushes.
//
//   node dist/export.mjs open-source <folder>   the public marketplace (one plugin per skill)
//   node dist/export.mjs prosus <folder>        the Prosus plugin `vetto`, with a marketplace.json at its root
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
const [pkg, target] = process.argv.slice(2);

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

const P = PACKAGES[pkg];
if (!P || !target) die('usage: node dist/export.mjs <open-source|prosus> <folder>');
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
const versions = typeof v === 'string' ? `vetto ${v}` : Object.entries(v).map(([n, m]) => `${n} ${m.version}`).join(', ');
fs.writeFileSync(path.join(dst, 'RELEASE.md'),
  `# Release\n\nGenerated, do not edit. Built from the team's source at commit \`${commit.slice(0, 12)}\`.\n\n${versions}\n`);
console.log(`export: dist/${pkg} → ${dst} (${versions}). Nothing is committed or pushed: review the diff there first.`);
