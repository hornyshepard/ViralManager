// The two editions of the ADC knowledge base (lib/knowledge.js): the English one read by default, the Romanian one while
// the English one cannot be cloned, the GitHub token kept out of the clone. GitHub is replaced by local repositories
// (git's insteadOf), so nothing leaves the machine.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-kb-editions-'));
const remote = path.join(dir, 'remote');
const zettel = (lang, id, skill, title, idea, apply) => `---\nid: ${id}\ntitle: ${title}\ntype: zettel\nkind: principle\nskill: ${skill}\nlevel: 1\ntags: [t]\nstatus: seed\n---\n\n# ${title}\n\n`
  + (lang === 'en' ? `> **The idea in one sentence:** ${idea}\n\n## Explanation\n\nText.\n\n## Application\n\n- ${apply}\n\n## Example\n\nA case.\n`
    : `> **Ideea în o frază:** ${idea}\n\n## Explicație\n\nText.\n\n## Aplicare\n\n- ${apply}\n\n## Exemplu\n\nUn caz.\n`);
// A repository like the base, in one language, at remote/hornyshepard/<name>.git.
function base(name, lang) {
  const work = path.join(dir, 'work', name);
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(work, rel)), { recursive: true }); fs.writeFileSync(path.join(work, rel), text); };
  const en = lang === 'en';
  put('20-skills/creative-ideation/notes/IDE-003-x.md', zettel(lang, 'IDE-003', 'creative-ideation', en ? 'The Big Idea joins strategy and surprise' : 'Big Idea îmbină strategia cu surpriza',
    en ? 'The big idea.' : 'Ideea mare.', en ? 'Write the idea in one line.' : 'Scrie ideea într-un rând.'));
  put('20-skills/creative-ideation/notes/IDE-023-x.md', zettel(lang, 'IDE-023', 'creative-ideation', en ? 'Idea evaluation grids' : 'Grilele de evaluare a ideilor',
    en ? 'Three questions.' : 'Trei întrebări.', en ? 'Ask the three questions.' : 'Pune cele trei întrebări.'));
  put('20-skills/creative-ideation/SKILL.md', en
    ? '## How an AI agent uses this skill\n\n1. **When you are asked to generate ideas** [[IDE-003-x|IDE-003]]\n2. **When you evaluate concepts** [[IDE-023-x|IDE-023]]\n5. **Big Idea** [[IDE-003-x|IDE-003]]\n'
    : '## Cum folosește un agent AI acest skill\n\n1. **Când ți se cere să generezi idei** [[IDE-003-x|IDE-003]]\n2. **Când evaluezi concepte** [[IDE-023-x|IDE-023]]\n5. **Big Idea** [[IDE-003-x|IDE-003]]\n');
  put('30-maps/MAP-001-x.md', `---\nid: MAP-001\ntitle: ${en ? 'The flow' : 'Fluxul'}\ntype: map\n---\n\n## 5. ${en ? 'The idea' : 'Ideea'}\n\n- [[IDE-023-x|IDE-023]]\n`);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { cwd: work, stdio: 'ignore' });
  git('init', '--quiet', '-b', 'main'); git('add', '.'); git('commit', '--quiet', '-m', 'base');
  execFileSync('git', ['clone', '--quiet', '--bare', work, path.join(remote, 'hornyshepard', `${name}.git`)], { stdio: 'ignore' });
}

// github.com is this folder for every git the engine starts; no system or user git config is read.
fs.writeFileSync(path.join(dir, 'gitconfig'), `[url "file://${remote}/"]\n\tinsteadOf = https://github.com/\n`);
const TOKEN = 'github_pat_test_never_saved';
const env = { ENGINE_DATA_DIR: path.join(dir, 'data'), GIT_CONFIG_GLOBAL: path.join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', ENGINE_KB_TOKEN: TOKEN };
Object.assign(process.env, env);
delete process.env.ENGINE_KB_DIR;
delete process.env.ENGINE_KB_LANG;
base('adc-knowledge-base', 'ro');

const kb = await import('../lib/knowledge.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('sync: the Romanian edition while the English one cannot be cloned, then the English one, the token never saved', async () => {
  assert.equal(kb.KB_LANG, 'en');
  const r1 = await kb.sync();
  assert.equal(r1.lang, 'ro');
  assert.equal(kb.status().lang, 'ro');
  assert.match(kb.status().error, /adc-knowledge-base-en could not be cloned .* Romanian edition is read/);
  assert.equal(kb.note('IDE-003').idea, 'Ideea mare.');
  assert.deepEqual(kb.forStep('big_idea').map(n => n.id), ['IDE-023', 'IDE-003']);

  base('adc-knowledge-base-en', 'en');
  const r2 = await kb.sync();
  assert.equal(r2.lang, 'en');
  const st = kb.status();
  assert.equal(st.repo, 'hornyshepard/adc-knowledge-base-en');
  assert.equal(st.cloned, true);
  assert.equal(st.error, null);
  assert.equal(kb.note('IDE-003').idea, 'The big idea.');
  assert.match(kb.note('IDE-003').application, /Write the idea in one line/);
  // The same curated notes per step from the English SKILL.md and MAP-001.
  assert.deepEqual(kb.forStep('big_idea').map(n => n.id), ['IDE-023', 'IDE-003']);
  assert.deepEqual(kb.forStep('idea_evaluation').map(n => n.id), ['IDE-023']);

  const config = fs.readFileSync(path.join(kb.edition().dir, '.git', 'config'), 'utf8');
  assert.match(config, /url = https:\/\/github\.com\/hornyshepard\/adc-knowledge-base-en\.git/);
  assert.doesNotMatch(config, new RegExp(`${TOKEN}|${Buffer.from(`x-access-token:${TOKEN}`).toString('base64')}|extraheader`));
  // A later pull of a clone that exists keeps the English edition.
  assert.equal((await kb.sync()).lang, 'en');
});
